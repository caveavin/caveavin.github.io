"""Drives a headless Firefox through its Marionette protocol, with the standard library only."""
import base64
import json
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


class Firefox:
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

    def js(self, script, *args):
        return self.command('WebDriver:ExecuteScript', script=script, args=list(args))['value']

    def wait(self, condition, what, timeout=15):
        deadline = time.time() + timeout
        while time.time() < deadline:
            if self.js(f'return Boolean({condition})'):
                return
            time.sleep(.1)
        raise AssertionError(f'timed out waiting for: {what}')

    def accept_alert(self):
        """Accepts the open alert or confirmation and returns its text."""
        deadline = time.time() + 5
        while True:
            try:
                text = self.command('WebDriver:GetAlertText')['value']
                break
            except RuntimeError:
                if time.time() > deadline:
                    raise
                time.sleep(.1)
        self.command('WebDriver:AcceptAlert')
        return text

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
