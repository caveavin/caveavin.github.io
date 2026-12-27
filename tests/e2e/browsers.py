"""Drives the real browsers, with the standard library only.

Firefox is driven through its Marionette protocol. Chrome and Safari come with a program that drives them, chromedriver and
safaridriver, which both speak WebDriver over HTTP.
"""
import base64
import http.client
import json
import os
import re
import select
import shutil
import socket
import subprocess
import tempfile
import time
from pathlib import Path


def free_port():
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


class Browser:
    """What the scenarios use. Each browser says how to send a command, and where its downloads go."""
    before = frozenset()  # files that were already in the download folder
    sent_again = 0  # commands that the driver had damaged
    parallel = 5  # how many can run together: more browsers starting at once can time out

    # "close_tab" closes the page for good, with an empty tab in its place. After opening another address, the browser can keep the
    # page for its "back" button: Firefox then counts it as still open.

    def js(self, script, *args):
        return self.execute('sync', script, args)

    def js_async(self, script, *args):
        """The script calls its last argument with the answer."""
        return self.execute('async', script, args)

    def wait(self, condition, what, timeout=15):
        deadline = time.time() + timeout
        while time.time() < deadline:
            if self.js(f'return Boolean({condition})'):
                return
            time.sleep(.1)
        raise AssertionError(f'timed out waiting for: {what}')

    def silence(self):
        """What can be known of a browser that stopped answering, to tell a busy page from a driver that stopped."""
        return ''

    def lost_command(self):
        """Whether the driver is proved to have lost a command by itself: the app never received it."""
        return False

    def damaged(self):
        """The messages that the driver is proved to have damaged, whether or not something noticed it."""
        return []

    def last_messages(self):
        """The end of what the driver says of its work."""
        return ''

    def downloaded(self, pattern, timeout=15):
        """The text of the file just downloaded."""
        deadline = time.time() + timeout
        while time.time() < deadline:
            for path in set(self.downloads.glob(pattern)) - self.before:
                if text := path.read_text():
                    return text
            time.sleep(.1)
        raise AssertionError(f'nothing was downloaded as {pattern}')


class Firefox(Browser):
    @staticmethod
    def missing():
        return None if shutil.which('firefox') else 'firefox is not installed'

    def __init__(self, language='fr'):
        port = free_port()
        self.profile = Path(tempfile.mkdtemp(prefix='cave-e2e-'))
        self.downloads = self.profile / 'downloads'
        self.downloads.mkdir()
        prefs = {'marionette.port': port, 'intl.accept_languages': language,
                 'browser.download.folderList': 2, 'browser.download.dir': str(self.downloads)}
        (self.profile / 'user.js').write_text(''.join(f'user_pref({json.dumps(k)}, {json.dumps(v)});\n' for k, v in prefs.items()))
        self.process = subprocess.Popen(['firefox', '--headless', '--no-remote', '--marionette', '--profile', str(self.profile)],
                                        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            self._connect(port)
            self.command('WebDriver:NewSession', capabilities={'alwaysMatch': {'unhandledPromptBehavior': 'ignore'}})
        except BaseException:
            self.close()
            raise

    def _connect(self, port):
        deadline = time.time() + 40
        while True:
            try:
                self.socket = socket.create_connection(('127.0.0.1', port), timeout=20)
                break
            except OSError:
                if time.time() > deadline or self.process.poll() is not None:
                    raise RuntimeError('Firefox did not start') from None
                time.sleep(.2)
        self.count = 0
        self._receive()

    def _receive(self):
        size = b''
        while (char := self.socket.recv(1)) != b':':
            if not char:
                raise RuntimeError('Firefox closed the connection')
            size += char
        data = b''
        while len(data) < int(size):
            data += self.socket.recv(int(size) - len(data))
        return json.loads(data)

    def command(self, name, **parameters):
        self.count += 1
        message = json.dumps([0, self.count, name, parameters]).encode()
        self.socket.sendall(str(len(message)).encode() + b':' + message)
        _, _, error, result = self._receive()
        if error:
            raise RuntimeError(f"{name}: {error['message']}")
        return result

    def open(self, url):
        self.command('WebDriver:Navigate', url=url)

    def close_tab(self):
        other = self.command('WebDriver:NewWindow', type='tab')['handle']
        self.command('WebDriver:CloseWindow')
        self.command('WebDriver:SwitchToWindow', handle=other)

    def execute(self, kind, script, args):
        name = {'sync': 'WebDriver:ExecuteScript', 'async': 'WebDriver:ExecuteAsyncScript'}[kind]
        return self.command(name, script=script, args=list(args))['value']

    def _find(self, selector):
        return next(iter(self.command('WebDriver:FindElement', using='css selector', value=selector)['value'].values()))

    def type(self, selector, text):
        self.command('WebDriver:ElementSendKeys', id=self._find(selector), text=text)

    def click(self, selector):
        self.command('WebDriver:ElementClick', id=self._find(selector))

    def screenshot(self, path):
        Path(path).write_bytes(base64.b64decode(self.command('WebDriver:TakeScreenshot', full=False)['value']))

    def close(self):
        self.process.terminate()
        try:
            self.process.wait(10)
        except subprocess.TimeoutExpired:
            self.process.kill()
            self.process.wait()
        shutil.rmtree(self.profile, ignore_errors=True)


class NotStarted(Exception):
    """The program that drives the browser stopped at once, or never answered."""


class WebDriver(Browser):
    """A browser driven by a program of its own, over HTTP."""

    patience = 60  # seconds to wait for an answer

    def __init__(self, command, capabilities):
        self.port, self.session = free_port(), None
        self.process = subprocess.Popen([*command, f'--port={self.port}'] if command[0].endswith('chromedriver') else [*command, '--port', str(self.port)],
                                        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            self._connect()
            self.session = self._request('POST', '/session', {'capabilities': {'alwaysMatch': capabilities}})['sessionId']
        except BaseException:
            self.close()
            raise

    def _connect(self):
        deadline = time.time() + 40
        while True:
            try:
                socket.create_connection(('localhost', self.port), timeout=1).close()
                return
            except OSError:
                if time.time() > deadline or self.process.poll() is not None:
                    raise NotStarted('the program that drives the browser did not start') from None
                time.sleep(.2)

    def _request(self, method, path, body=None):
        connection = http.client.HTTPConnection('localhost', self.port, timeout=self.patience)
        try:
            connection.request(method, path, None if body is None else json.dumps(body), {'Content-Type': 'application/json'})
            self._wait_for(connection)
            response = connection.getresponse()
            value = json.loads(response.read())['value']
        finally:
            connection.close()
        if response.status != 200:
            raise RuntimeError(f"{path.rpartition('/')[2]}: {value['error']}: {value['message']}")
        return value

    def _wait_for(self, connection):
        """Until the answer comes. The connection has its own time limit."""

    def command(self, method, path, body=None):
        return self._request(method, f'/session/{self.session}/{path}', body)

    def silence(self):
        self.patience = 5  # it was already given a minute
        said = []
        for what, ask in (('the driver', lambda: self._request('GET', '/status')), ('the browser', lambda: self.command('GET', 'window')),
                          ('the page', lambda: self.js('return [document.readyState, document.visibilityState, document.hasFocus()]'))):
            try:
                said.append(f'{what} answers: {ask()}')
            except Exception as error:  # whatever it is, it is what we want to know
                said.append(f'{what} does not answer: {type(error).__name__}: {error}')
        stopped = self.process.poll()
        said.append('the driver is running' if stopped is None else f'the driver stopped with the code {stopped}')
        return '\n'.join(said)

    def open(self, url):
        self.command('POST', 'url', {'url': url})

    def close_tab(self):
        other = self.command('POST', 'window/new', {'type': 'tab'})['handle']
        self.command('DELETE', 'window')
        self.command('POST', 'window', {'handle': other})

    def execute(self, kind, script, args):
        return self.command('POST', f'execute/{kind}', {'script': script, 'args': list(args)})

    def _find(self, selector):
        return next(iter(self.command('POST', 'element', {'using': 'css selector', 'value': selector}).values()))

    def type(self, selector, text):
        self.command('POST', f'element/{self._find(selector)}/value', {'text': text})

    def click(self, selector):
        # Gesture by gesture: the "click" command of safaridriver can answer without any event reaching the page.
        element = self.command('POST', 'element', {'using': 'css selector', 'value': selector})
        self.js('arguments[0].scrollIntoView({ block: "center" })', element)
        self.command('POST', 'actions', {'actions': [{'type': 'pointer', 'id': 'mouse', 'parameters': {'pointerType': 'mouse'}, 'actions': [
            {'type': 'pointerMove', 'duration': 50, 'x': 0, 'y': 0, 'origin': element},
            {'type': 'pointerDown', 'button': 0}, {'type': 'pause', 'duration': 50}, {'type': 'pointerUp', 'button': 0}]}]})

    def screenshot(self, path):
        Path(path).write_bytes(base64.b64decode(self.command('GET', 'screenshot')))

    def close(self):
        try:
            if self.session:
                self._request('DELETE', f'/session/{self.session}')
        except (OSError, RuntimeError, http.client.HTTPException):
            pass  # a browser that already stopped must not hide the reason of a failure
        finally:
            self.process.terminate()
            try:
                self.process.wait(10)
            except subprocess.TimeoutExpired:
                self.process.kill()
                self.process.wait()


class Chrome(WebDriver):
    @staticmethod
    def _program():
        # The machines of GitHub Actions give the folder of chromedriver in a variable.
        return shutil.which('chromedriver') or shutil.which('chromedriver', path=os.environ.get('CHROMEWEBDRIVER', ''))

    @classmethod
    def missing(cls):
        return None if cls._program() else 'chromedriver is not installed'

    def __init__(self, language='fr'):
        self.downloads = Path(tempfile.mkdtemp(prefix='cave-e2e-'))
        prefs = {'intl.accept_languages': language, 'download.default_directory': str(self.downloads)}
        super().__init__([self._program()], {'browserName': 'chrome', 'goog:chromeOptions': {'args': ['--headless=new'], 'prefs': prefs}})

    def close(self):
        super().close()
        shutil.rmtree(self.downloads, ignore_errors=True)


class Safari(WebDriver):
    """Needs macOS, "Allow remote automation" in the settings of Safari, and French as its first language."""
    parallel = 1  # safaridriver accepts one session at a time
    null = '\N{SYMBOL FOR NULL}'  # shown for a null character, which would make the log of the tests a binary file
    logs = Path.home() / 'Library/Logs/com.apple.WebDriver'
    # What Safari answers to a message it cannot read. safaridriver ignores this answer, and waits for another one for ever.
    unreadable = re.compile(r'^\S+ \S+ +AutomationProtocol: RECV \{"error":\{"code":-32700,', re.M)

    # What it answers to a script it cannot read. safaridriver only passes it on for a script of the tests.
    refused = re.compile(r"""^\S+ \S+ +AutomationProtocol: RECV \{"error":\{"code":-32000,"message":"JavaScriptError;Invalid character: '\\\\0'""", re.M)

    @staticmethod
    def missing():
        return None if shutil.which('safaridriver') else 'Safari only exists on macOS'

    def __init__(self):
        self.downloads = Path.home() / 'Downloads'  # Safari has no option to choose another folder
        self.before = set(self.downloads.glob('*'))
        for attempt in range(3):
            # Nothing is left of the attempt before: neither its shorter patience, nor its log, which can tell of a lost command.
            self.patience = type(self).patience
            self.older_logs = set(self.logs.glob('*'))
            try:
                super().__init__(['safaridriver', '--diagnose'], {'browserName': 'safari'})
                return
            except (OSError, http.client.HTTPException, NotStarted):  # safaridriver sometimes stops when a session follows another
                if attempt == 2:
                    raise
                time.sleep(2)

    def _wait_for(self, connection):
        # No use waiting a whole minute for a command that the log proves lost.
        deadline = time.time() + self.patience
        while not select.select([connection.sock], [], [], 1)[0]:
            if time.time() > deadline:
                raise TimeoutError('timed out')
            if self.patience > 5 and self.lost_command():
                self.patience = 5  # the session may not even end
                raise TimeoutError('safaridriver damaged a command, and waits for an answer that will not come')

    def command(self, method, path, body=None):
        try:
            return super().command(method, path, body)
        except RuntimeError as error:
            # Safari refuses to read a script with a null character, and runs nothing of it. The tests never send one: safaridriver damaged theirs,
            # or the one it uses to find an element. Such a command can be sent again, once. Not the others, which can do several things.
            alone = path == 'element' or path.startswith('execute/') and '\0' not in body['script']
            if not alone or not (str(error).endswith(r"Invalid character: '\0'") or len(self.refused.findall(self._log())) > self.sent_again):
                raise
            self.sent_again += 1
            return super().command(method, path, body)

    def silence(self):
        said = [super().silence(), f'in front: {self._front()}', 'processor, state and time of each process:']
        # Only the names: the other programs of this computer are nobody's business.
        listed = subprocess.run(['ps', '-Aco', '%cpu,state,time,comm'], capture_output=True, text=True).stdout.splitlines()
        said += [line for line in listed if 'safari' in line.lower() or 'webkit' in line.lower()]
        said.append(self.last_messages())
        return '\n'.join(said)

    def last_messages(self):
        return '\n'.join(['end of the log of safaridriver:', *(line[:300] for line in self._log().splitlines()[-40:])])

    def damaged(self):
        # The tests, the app and Safari never write this character as it is: in a message, it would be "\\u0000".
        found = []
        for line in self._log().splitlines():
            if self.null in line:
                at, count = line.index(self.null), line.count(self.null)
                # Its first letters tell when and which way it went, the others what was damaged.
                found.append(f'{line[:52]} [...] {line[max(52, at - 60):at + count + 100]} ({count} null characters)')
        return found

    def lost_command(self):
        return bool(self.unreadable.search(self._log()))

    def _log(self):
        """The log of this session only."""
        logs = sorted(set(self.logs.glob('*')) - self.older_logs, key=lambda path: path.stat().st_mtime)
        return logs[-1].read_text(errors='replace').replace('\0', self.null) if logs else ''

    @staticmethod
    def _front():
        return subprocess.run('lsappinfo info -only name "$(lsappinfo front)"', shell=True, capture_output=True, text=True).stdout.strip()

    def click(self, selector):
        # macOS keeps the first click on a window that is not in front.
        subprocess.run(['open', '-a', 'Safari'], check=True)
        try:
            self.wait('document.hasFocus()', 'the window of Safari to come to the front', 10)
        except AssertionError as error:
            raise AssertionError(f'{error}. In front: {self._front()}') from None
        super().click(selector)


BROWSERS = {'chrome': Chrome, 'firefox': Firefox, 'safari': Safari}
