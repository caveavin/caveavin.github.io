#!/usr/bin/env python3
"""End-to-end tests in a real Firefox. Needs Python 3 and Firefox, nothing else.

No external network access: GitHub is replaced by a local server.
"""
import json
import shutil
import sys
import tempfile
import time
import traceback
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from pathlib import Path

from firefox import Firefox
from servers import FakeGitHub, static

ROOT = Path(__file__).resolve().parents[2]
VERSION = json.loads((ROOT / 'package.json').read_text())['version']
HELPERS = """
const $ = (s) => document.querySelector(s);
const press = (text, root = 'dialog') => [...document.querySelectorAll(root + ' button')].find((b) => b.textContent === text).click();
const slot = (n) => document.querySelectorAll('.slot')[n];
const tab = (view) => $(`[data-view=${view}]`).click();
const add = (n, fields) => {
  slot(n).click();
  for (const [name, value] of Object.entries(fields)) $(`dialog [name=${name}]`).value = value;
  press('Enregistrer');
};
"""


def equal(actual, expected):
    if actual != expected:
        raise AssertionError(f'{actual!r} != {expected!r}')


class Page:
    """The app in Firefox, with the helpers above available to scripts."""

    def __init__(self, firefox):
        self.firefox = firefox

    def open(self, url):
        self.firefox.open(url)

    def js(self, script):
        return self.firefox.js(HELPERS + script)

    def count(self, n, what):
        self.firefox.wait(f"document.querySelector('#count').textContent.startsWith('{n} ')", what)

    def status(self, text, what):
        self.firefox.wait(f"document.querySelector('#sync').textContent.includes({json.dumps(text)})", what)


    def import_backup(self, text):
        self.js("tab('settings'); const input = $('input[type=file]'); const d = new DataTransfer();"
                f"d.items.add(new File([{json.dumps(text)}], 'backup.json')); input.files = d.files; input.dispatchEvent(new Event('change'))")
        self.firefox.accept_alert()

    def names(self):
        """Names of the bottles on the map, in slot order."""
        return self.js("tab('plan'); return [...document.querySelectorAll('.slot')].map((s) => s.title.split(' : ')[1]).filter((n) => n !== 'libre')")


SET_UP = """tab('settings'); press('Configurer', 'main'); const [repo, token] = document.querySelectorAll('dialog input');
            repo.value = 'example/cave-data'; token.value = 'fake-token'; press('Enregistrer'); tab('plan')"""


@contextmanager
def two_devices():
    """The app talking to a fake GitHub, at two addresses. Two origins have separate storage, like two phones."""
    hub = FakeGitHub()
    folder = Path(tempfile.mkdtemp(prefix='cave-e2e-app-'))
    site = None
    try:
        shutil.copytree(ROOT / 'app', folder / 'app')
        for name in ('index.html', 'js/sync.js'):
            path = folder / 'app' / name
            source = path.read_text()
            redirected = source.replace('https://api.github.com', f'http://127.0.0.1:{hub.port}')
            assert redirected != source
            path.write_text(redirected)
        site = static(folder / 'app')
        yield hub, f'http://localhost:{site.port}/', f'http://127.0.0.1:{site.port}/'
    finally:
        hub.stop()
        if site:
            site.close()
        shutil.rmtree(folder, ignore_errors=True)


def uploaded(hub, before):
    deadline = time.time() + 12
    while hub.uploads == before:
        if time.time() > deadline:
            raise AssertionError('nothing was uploaded')
        time.sleep(.1)


def unit_tests(firefox):
    site = static(ROOT)
    try:
        firefox.open(f'http://localhost:{site.port}/tests/')
        firefox.wait("document.querySelector('#results').textContent.includes('failed')", 'the unit tests')
        report = firefox.js("return document.querySelector('#results').textContent")
        print(report)
        if not report.endswith(', 0 failed'):
            raise AssertionError('unit tests failed')
    finally:
        site.close()


def everyday_use(firefox):
    site = static(ROOT / 'app')
    page, url = Page(firefox), f'http://localhost:{site.port}/'
    try:
        page.open(url)
        equal(page.js("return [$('#count').textContent, document.querySelectorAll('.slot').length]"), ['0 bouteille', 32])
        page.js("""add(0, { name: 'Domaine Fictif', vintage: '2018', quantity: '6', drinkTo: '2000', price: '12.5' });
                   add(12, { name: 'Blanc <b>Imaginaire</b>', color: 'blanc', quantity: '3' });""")
        equal(page.js("return [$('#count').textContent, document.querySelectorAll('.slot.due').length, document.querySelectorAll('.slot b').length]"),
              ['9 bouteilles', 6, 0])
        page.js("slot(0).click(); press('Déplacer'); slot(31).click()")
        equal(page.js("return [slot(0).title, slot(31).title, $('#moving').hidden]"), ['A-1-01 : libre', 'A-4-08 : Domaine Fictif 2018', True])
        page.js("slot(1).click(); press(\"J'ai bu cette bouteille\"); $('dialog select').value = '4'; press('Valider'); tab('history')")
        equal(page.js("return [$('#count').textContent, $('main').innerText.includes('★★★★')]"), ['8 bouteilles', True])
        page.js("tab('plan'); $('#search').value = 'imagin'; $('#search').dispatchEvent(new Event('input'))")
        equal(page.js("return [document.querySelectorAll('.found').length, document.querySelectorAll('.dimmed').length]"), [3, 5])

        # A rejected action explains itself and changes nothing.
        firefox.js("setTimeout(() => { document.querySelector('[data-view=settings]').click(); "
                   "const i = document.querySelector('fieldset input'); i.value = 2; i.dispatchEvent(new Event('change')); })")
        equal(firefox.accept_alert(), "Déplacez d'abord les bouteilles des emplacements à supprimer.")
        equal(page.js("return $('fieldset input').value"), '8')

        # Every tab shows the version and fits a narrow phone, in both languages.
        for code, first in (('en', 'Map'), ('fr', 'Plan')):
            page.js(f"tab('settings'); const s = $('main select'); s.value = '{code}'; s.dispatchEvent(new Event('change'))")
            page.open(url)
            equal(page.js("return [document.documentElement.lang, $('nav button').textContent]"), [code, first])
            for view in ('plan', 'list', 'history', 'settings', 'about'):
                equal(page.js(f"tab('{view}'); const v = $('#version'); return [v.textContent, v.checkVisibility()]"), [f'Version {VERSION}', True])
            page.js("document.body.style.width = '360px'")
            equal(page.js("return [...document.querySelectorAll('nav button')].every((b) => b.scrollWidth <= b.clientWidth + 1)"), True)

        # Export, erase, import.
        page.js("tab('settings'); press('Exporter la cave', 'main')")
        deadline = time.time() + 10
        while not (files := list(firefox.downloads.glob('*.json'))) and time.time() < deadline:
            time.sleep(.1)
        time.sleep(.3)
        backup = files[0].read_text()
        equal(len(json.loads(backup)['bottles']), 9)
        page.js('localStorage.clear()')
        page.open(url)
        page.count(0, 'an empty cellar')
        # An invalid rating, from a damaged file, does not prevent the history from opening.
        assert '"rating": 4' in backup
        page.import_backup(backup.replace('"rating": 4', '"rating": -1'))
        page.count(8, 'the imported cellar')
        equal(page.js("tab('history'); return [document.querySelectorAll('main li').length, $('main').innerText.includes('★')]"), [1, False])

        # Offline: the server is gone, the service worker answers.
        firefox.wait('navigator.serviceWorker.controller', 'the service worker')
        site.close()
        site = None
        page.open(url)
        page.count(8, 'the cellar offline')
    finally:
        if site:
            site.close()


def two_phones(firefox):
    page = Page(firefox)
    with two_devices() as (hub, first, second):
        page.open(first)
        equal(page.js("return $('#sync').hidden"), True)
        page.js("add(0, { name: 'Vin A' });" + SET_UP)
        page.status('Synchronisé', 'the first upload')
        page.open(second)
        page.js(SET_UP)
        page.count(1, 'the bottle of the other phone')
        before = hub.uploads
        page.js("add(5, { name: 'Vin B' })")
        uploaded(hub, before)
        page.open(first)
        page.count(2, 'the bottle added on the second phone')

        # Network failure, then recovery.
        page.status('Synchronisé', 'the end of the synchronization')
        hub.stop()
        page.js("$('#sync').click()")
        page.status('Hors ligne', 'the offline status')
        page.js("add(6, { name: 'Vin hors ligne' })")
        hub.start()
        page.open(first)
        page.status('Synchronisé', 'the recovery')
        page.open(second)
        page.count(3, 'the bottle added offline')

        before = hub.uploads
        page.js("slot(0).click(); press(\"J'ai bu cette bouteille\"); press('Valider')")
        uploaded(hub, before)
        page.open(first)
        page.count(2, 'the drunk bottle to leave')

        # A section written by a newer app survives.
        page.status('Synchronisé', 'an idle state')
        hub.data = {**hub.data, 'purchases': [{'id': 'p1'}]}
        before = hub.uploads
        page.js("add(12, { name: 'Vin C' })")
        uploaded(hub, before)
        equal(hub.data['purchases'], [{'id': 'p1'}])
        page.status('Synchronisé', 'an idle state')

        # A newer format is left alone, and local changes wait.
        good = hub.data
        hub.data = {**good, 'version': good['version'] + 1}
        frozen = hub.content
        page.js("add(13, { name: 'En attente' })")
        page.status("Mettre l'application à jour", 'the request to update')
        equal([hub.content == frozen, page.js("return $('#count').textContent")], [True, '4 bouteilles'])
        hub.data = good
        page.open(first)
        page.status('Synchronisé', 'the pending change')
        equal(sum(1 for b in hub.data['bottles'] if not b.get('consumedAt')), 4)

        # A repository that becomes public receives nothing. The message follows the language.
        hub.private, before = False, hub.uploads
        page.js("add(20, { name: 'Vin D' })")
        page.status('échec', 'the refusal')
        page.js("tab('settings'); const s = $('main select'); s.value = 'en'; s.dispatchEvent(new Event('change'))")
        firefox.js("setTimeout(() => document.querySelector('#sync').click())")
        equal(firefox.accept_alert(), 'Synchronization refused: this repository is public. Use a private one.')
        equal(hub.uploads, before)
        equal([hub.tokens, b'fake-token' in json.dumps(hub.data).encode()], [{'Bearer fake-token'}, False])

        # The published app may not contact any other server.
        real = static(ROOT / 'app')
        try:
            page.open(f'http://localhost:{real.port}/')
            blocked = firefox.command('WebDriver:ExecuteAsyncScript', args=[f'http://127.0.0.1:{hub.port}'], script="""
            const done = arguments[arguments.length - 1];
            document.addEventListener('securitypolicyviolation', (e) => done(e.effectiveDirective));
            fetch(arguments[0] + '/repos/x').then(() => done('allowed'), () => {});""")['value']
        finally:
            real.close()
        equal(blocked, 'connect-src')


def restore_earlier_state(firefox):
    """Follows "Restoring an earlier state" in docs/troubleshooting.md, step by step."""
    page = Page(firefox)
    with two_devices() as (hub, first, second):
        page.open(first)
        page.js("add(0, { name: 'Vin A' }); add(1, { name: 'Vin B' });" + SET_UP)
        page.status('Synchronisé', 'the first upload')
        page.open(second)
        page.js(SET_UP)
        page.count(2, 'the shared cellar')
        wanted = json.dumps(hub.data)

        # A mistake reaches both phones: one bottle deleted, one drunk, one added.
        before = hub.uploads
        firefox.js("setTimeout(() => { document.querySelectorAll('.slot')[0].click();"
                   "[...document.querySelectorAll('dialog button')].find((b) => b.textContent === 'Supprimer').click(); })")
        firefox.accept_alert()
        page.js("slot(1).click(); press(\"J'ai bu cette bouteille\"); press('Valider'); add(2, { name: 'Erreur' })")
        uploaded(hub, before)
        page.open(first)
        page.count(1, 'the mistake on the other phone')
        equal(page.names(), ['Erreur'])

        # Steps 1 and 3: on each device, stop synchronization, then import the earlier file.
        for url in (first, second):
            page.open(url)
            page.status('Synchronisé', 'an idle state')
            firefox.js("setTimeout(() => { document.querySelector('[data-view=settings]').click();"
                       "[...document.querySelectorAll('main button')].find((b) => b.textContent === 'Arrêter la synchronisation').click(); })")
            firefox.accept_alert()
            page.import_backup(wanted)
            page.count(2, 'the earlier cellar')

        # Step 4: delete the shared file. Step 5: set up synchronization again.
        hub.content, before = None, hub.uploads
        for url in (first, second):
            page.open(url)
            page.js(SET_UP)
            page.status('Synchronisé', 'the synchronization to resume')
            equal(page.names(), ['Vin A', 'Vin B'])
        equal([hub.uploads - before, hub.data['bottles'] == json.loads(wanted)['bottles']], [1, True])

        # Both phones keep working together.
        before = hub.uploads
        page.js("add(3, { name: 'Vin C' })")
        uploaded(hub, before)
        page.open(first)
        page.count(3, 'a change made after the restoration')
        equal(page.names(), ['Vin A', 'Vin B', 'Vin C'])


def several_cellars(firefox):
    page = Page(firefox)

    def prompt(label, answer):
        firefox.js("setTimeout(() => { document.querySelector('[data-view=settings]').click();"
                   f"[...document.querySelectorAll('main button')].find((b) => b.textContent === {json.dumps(label)}).click(); }})")
        deadline = time.time() + 5
        while True:
            try:
                firefox.command('WebDriver:SendAlertText', text=answer)
                break
            except RuntimeError:
                if time.time() > deadline:
                    raise
                time.sleep(.1)
        firefox.command('WebDriver:AcceptAlert')

    def cellars():
        return page.js("return $('#cellar').hidden ? [] : [...$('#cellar').options].map((o) => o.textContent)")

    def choose(name):
        page.js(f"const s = $('#cellar'); s.value = [...s.options].find((o) => o.textContent === {json.dumps(name)}).value;"
                "s.dispatchEvent(new Event('change')); tab('plan')")

    def wait_for(condition, what):
        deadline = time.time() + 12
        while not condition():
            if time.time() > deadline:
                raise AssertionError(f'timed out waiting for: {what}')
            time.sleep(.1)

    with two_devices() as (hub, first, second):
        page.open(first)
        page.js("add(0, { name: 'Vin maison' });" + SET_UP)
        page.status('Synchronisé', 'the first upload')
        main = hub.content
        equal(cellars(), [])
        prompt('Nouvelle cave', 'Maison de campagne')
        page.js("tab('plan')")
        page.count(0, 'the new, empty cellar')
        page.js("add(3, { name: 'Vin campagne' })")
        wait_for(lambda: 'cave/maison-de-campagne' in hub.branches
                 and len(hub.branch('cave/maison-de-campagne')['bottles']) == 1, 'the branch of the new cellar')
        # The first cellar is untouched: older versions keep using it.
        equal([hub.content == main, cellars()], [True, ['Ma cave', 'Maison de campagne']])

        page.open(second)
        page.js(SET_UP)
        wait_for(lambda: cellars() == ['Ma cave', 'Maison de campagne'], 'the other device to find the cellar')
        equal(page.names(), ['Vin maison'])
        choose('Maison de campagne')
        equal(page.names(), ['Vin campagne'])
        page.open(second)
        equal(page.names(), ['Vin campagne'])

        prompt('Renommer cette cave', 'Chalet')
        wait_for(lambda: hub.branch('cave/maison-de-campagne')['cellar']['name'] == 'Chalet', 'the new name')
        page.open(first)
        wait_for(lambda: cellars() == ['Ma cave', 'Chalet'], 'the new name on the other device')

        choose('Chalet')
        firefox.js("setTimeout(() => { document.querySelector('[data-view=settings]').click();"
                   "[...document.querySelectorAll('main button')].find((b) => b.textContent === 'Supprimer cette cave').click(); })")
        equal(firefox.accept_alert().startswith('Supprimer la cave « Chalet »'), True)
        wait_for(lambda: hub.branch('cave/maison-de-campagne')['cellar'].get('deletedAt'), 'the deletion to be sent')
        equal(cellars(), [])
        page.open(second)
        wait_for(lambda: cellars() == [], 'the deletion on the other device')
        equal(page.names(), ['Vin maison'])
        # Nothing is erased from the repository, and the deleted cellar does not come back.
        equal(len(hub.branch('cave/maison-de-campagne')['bottles']), 1)
        page.open(second)
        page.status('Synchronisé', 'another synchronization')
        equal([cellars(), page.js("return Object.keys(localStorage).filter((k) => k.startsWith('cave-a-vin:'))")], [[], []])

        # A cellar with the same name as a deleted one gets a branch of its own.
        prompt('Nouvelle cave', 'Maison de campagne')
        wait_for(lambda: 'cave/maison-de-campagne-2' in hub.branches, 'a second branch')

        # A branch removed by hand is not created again, and nothing is erased on the device.
        del hub.branches['cave/maison-de-campagne-2']
        page.open(second)
        page.status('échec', 'the missing branch')
        equal([list(hub.branches), cellars()], [['cave/maison-de-campagne'], ['Ma cave', 'Maison de campagne']])


def run(scenario):
    firefox = None
    try:
        firefox = Firefox()
        scenario(firefox)
        return f'OK     {scenario.__name__}', True
    except Exception:
        return f'FAIL   {scenario.__name__}\n{traceback.format_exc()}', False
    finally:
        if firefox:
            firefox.close()


if __name__ == '__main__':
    with ThreadPoolExecutor() as pool:
        outcomes = list(pool.map(run, (unit_tests, everyday_use, two_phones, restore_earlier_state, several_cellars)))
    for text, _ in outcomes:
        print(text)
    sys.exit(not all(ok for _, ok in outcomes))
