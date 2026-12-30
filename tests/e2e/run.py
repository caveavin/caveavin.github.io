#!/usr/bin/env python3
"""End-to-end tests in real browsers. Needs Python 3 and the browsers, nothing else.

  run.py                 runs in every installed browser, and says which ones are missing
  run.py chrome safari   runs in these browsers: a missing one is a failure

No external network access: GitHub is replaced by a local server.
"""
import base64
import hashlib
import json
import os
import shutil
import sys
import tempfile
import threading
import time
import traceback
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing, contextmanager
from pathlib import Path

from browsers import BROWSERS
from servers import FakeGitHub, static

ROOT = Path(__file__).resolve().parents[2]
VERSION = json.loads((ROOT / 'package.json').read_text())['version']
HELPERS = """
const $ = (s) => document.querySelector(s);
const title = (button) => (button.querySelector('.name') ?? button).textContent;
const press = (text, root = 'dialog') => [...document.querySelectorAll(root + ' button')].find((b) => title(b) === text).click();
const typed = (selector, value, event) => { $(selector).value = value; $(selector).dispatchEvent(new Event(event)); };
const filter = (name, value) => { if (!$('dialog .picker')) $('#open-filters').click(); $(`dialog [name=${name}]${value ? `[value="${value}"]` : ''}`).click(); };
const slot = (n) => document.querySelectorAll('.slot')[n];
const tab = (view) => $(`[data-view=${view}]`).click();
const add = (n, fields) => {
  slot(n).click();
  for (const [name, value] of Object.entries(fields)) {
    if (name === 'color') $(`dialog [name=color][value=${value}]`).click();
    else $(`dialog [name=${name}]`).value = value;
  }
  press('Enregistrer');
};
"""


def equal(actual, expected):
    if actual != expected:
        raise AssertionError(f'{actual!r} != {expected!r}')


def wait_for(condition, what):
    deadline = time.time() + 12
    while not condition():
        if time.time() > deadline:
            raise AssertionError(f'timed out waiting for: {what}')
        time.sleep(.1)


class Page:
    """The app in a browser, with the helpers above available to scripts."""

    def __init__(self, browser):
        self.browser = browser

    def open(self, url):
        self.browser.open(url)
        # Safari can answer before the scripts of the page have run.
        self.browser.wait("document.readyState === 'complete' && document.querySelector('#count')?.textContent", 'the app to start')

    def js(self, script):
        return self.browser.js(HELPERS + script)

    def count(self, n, what):
        self.browser.wait(f"document.querySelector('#count').textContent.startsWith('{n} ')", what)

    def status(self, text, what):
        self.browser.wait(f"document.querySelector('#sync').textContent.includes({json.dumps(text)})", what)


    def import_backup(self, text):
        self.js("tab('settings'); const input = $('input[type=file]'); const d = new DataTransfer();"
                f"d.items.add(new File([{json.dumps(text)}], 'backup.json')); input.files = d.files; input.dispatchEvent(new Event('change'))")
        self.confirm('Remplacer')

    def confirm(self, label):
        """Accepts the confirmation on screen and returns its question."""
        self.browser.wait("document.querySelector('dialog[open] .message')", f'the question before "{label}"')
        return self.js(f"const text = $('dialog .message').textContent; press({json.dumps(label)}); return text")

    def names(self):
        """Names of the bottles on the map, in slot order."""
        return self.js("tab('plan'); return [...document.querySelectorAll('.slot')].map((s) => s.title.split(' : ')[1]).filter((n) => n !== 'libre')")


SET_UP = """tab('settings'); press('Synchronisation', 'main'); const [repo, token] = document.querySelectorAll('dialog input');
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


def unit_tests(browser):
    site = static(ROOT)
    try:
        browser.open(f'http://localhost:{site.port}/tests/')
        browser.wait("document.querySelector('#results').textContent.includes('failed')", 'the unit tests', 120)
        report = browser.js("return document.querySelector('#results').textContent")
        print(report)
        if not report.endswith(', 0 failed'):
            raise AssertionError('unit tests failed')
    finally:
        site.close()


# What the page knows of a tap that had no effect.
TAP = """const more = $('[data-key^=more]'), { x, y, width, height } = more.getBoundingClientRect(), hit = document.elementFromPoint(x + width / 2, y + height / 2);
  return { events, focus: document.hasFocus(), visible: document.visibilityState, reachable: more.contains(hit), window: [innerWidth, innerHeight], button: [x, y] }"""


def everyday_use(browser):
    site = static(ROOT / 'app')
    page, url = Page(browser), f'http://localhost:{site.port}/'
    try:
        page.open(url)
        equal(page.js("return [$('#count').textContent, document.querySelectorAll('.slot').length]"), ['0 bouteille', 32])
        page.js("""add(0, { name: 'Domaine Fictif', vintage: '2018', quantity: '6', drinkTo: '2000', price: '12.5' });
                   add(12, { name: 'Blanc <b>Imaginaire</b>', color: 'blanc', quantity: '3' });""")
        equal(page.js("return [$('#count').textContent, document.querySelectorAll('.slot.due').length, document.querySelectorAll('.slot b').length]"),
              ['9 bouteilles', 6, 0])
        # A screen reader announces what each dialog is about. A window that ends before it starts is refused, and the form stays.
        equal(page.js("$('#add').click(); return $('dialog').getAttribute('aria-label')"), 'Ajouter sans emplacement')
        page.js("$('dialog [name=name]').value = 'Erreur'; $('dialog [name=drinkFrom]').value = '2035'; $('dialog [name=drinkTo]').value = '2030'; press('Enregistrer')")
        equal(page.js("const kept = [$('dialog').open, $('#toast').textContent.includes('À boire avant'), $('#count').textContent]; press('Annuler'); return kept"), [True, True, '9 bouteilles'])
        page.js("slot(0).click(); press('Déplacer'); slot(31).click()")
        equal(page.js("return [slot(0).title, slot(31).title, $('#moving').hidden]"), ['A-1-01 : libre', 'A-4-08 : Domaine Fictif 2018', True])
        page.js("slot(1).click(); press(\"J'ai bu cette bouteille\"); $('dialog .star:nth-of-type(5) input').click(); press('Valider'); tab('history')")
        equal(page.js("return [$('#count').textContent, $('main').innerText.includes('★★★★')]"), ['8 bouteilles', True])

        # The day is today unless another one is chosen, and can be corrected.
        day = "$('dialog [type=date]')"
        equal(page.js("$('main .drunk').click(); press('Modifier la dégustation'); const d = new Date(); return [" + day + ".value, " + day + ".max].map((v) => v === [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'))"), [True, True])
        page.js(day + ".value = '2024-02-29'; $('dialog [name=occasion]').value = 'Noël'; press('Enregistrer')")
        equal(page.js("return $('main .drunk').textContent.includes('Noël')"), True)
        equal(page.js("return [$('dialog').open, $('main .section').textContent, $('main .drunk').textContent.includes('29 février')]"), [False, 'février 2024', True])
        page.js("$('main .drunk').click(); press('Modifier la dégustation'); " + day + ".value = '2999-01-01'; press('Enregistrer')")
        equal(page.js("return [$('dialog').open, $('main .section').textContent]"), [True, 'février 2024'])
        page.js("press('Annuler')")

        # So can the rest: the rating, what was eaten with it, and the place.
        page.js("$('main .drunk').click(); press('Modifier la dégustation'); $('dialog [name=dishes]').value = 'Gigot fictif'; $('dialog [name=place]').value = 'Au jardin'; $('dialog [name=rating][value=\"3\"]').click(); press('Enregistrer')")
        equal(page.js("return [$('main .drunk small').textContent, $('main .stars').textContent]"), ['29 février · Au jardin · Noël · Gigot fictif', '★★★'])
        page.js("$('main .drunk').click(); press('Modifier la dégustation')")
        equal(page.js("return [$('dialog [name=dishes]').value, $('dialog [name=rating]:checked').value]"), ['Gigot fictif', '3'])
        page.js("$('dialog [name=rating][value=\"4\"]').click(); press('Enregistrer')")

        # A bottle given away is in the same list, but is not counted as consumed. The date and the occasion can be corrected.
        page.js("tab('plan'); slot(2).click(); press(\"J'ai offert cette bouteille\"); $('dialog [name=to]').value = 'Camille'; $('dialog [name=occasion]').value = 'Anniversaire'; press('Valider'); tab('history')")
        given = "[...document.querySelectorAll('main .drunk')].find((r) => r.querySelector('.given'))"
        equal(page.js("const g = " + given + "; return [$('#count').textContent, g.textContent.includes('Camille · Anniversaire'), g.textContent.includes('Offerte')]"), ['7 bouteilles', True, True])
        page.js(given + ".click(); press('Modifier le cadeau'); " + day + ".value = '2024-01-31'; $('dialog [name=occasion]').value = 'Mariage'; press('Enregistrer')")
        equal(page.js("return " + given + ".textContent.includes('Camille · Mariage')"), True)
        equal(page.js("return [...document.querySelectorAll('main .section')].map((s) => s.textContent)"), ['février 2024', 'janvier 2024'])
        equal(page.js("tab('list'); const line = [...document.querySelectorAll('main .row')].find((r) => r.textContent.includes('Domaine Fictif')); return [...line.querySelectorAll('.more > *, .number')].map((n) => n.textContent)"), ['★ 4', 'à boire', '4'])

        # Drunk or given by mistake: both come back.
        for left in (1, 0):
            page.js("tab('history'); $('main .drunk').click(); press('Remettre en cave')")
            page.confirm('Remettre en cave')
            equal(page.js("return document.querySelectorAll('main .drunk').length"), left)
        equal(page.js("tab('plan'); return [$('#count').textContent, document.querySelectorAll('main .bottle').length]"), ['9 bouteilles', 2])
        # As before: one drunk, the other in its slot.
        page.js("$('main .bottle').click(); press('Ranger dans la cave'); slot(2).click(); $('main .bottle').click(); press(\"J'ai bu cette bouteille\"); $('dialog .star:nth-of-type(5) input').click(); press('Valider')")
        equal(page.js("return [$('#count').textContent, document.querySelectorAll('main .bottle').length]"), ['8 bouteilles', 0])

        # The search and the filters are in the list and on the map.
        page.js("tab('list'); typed('#search', 'imagin', 'input')")
        equal(page.js("return [document.querySelectorAll('main .row').length, $('main .sorting p').textContent]"), [1, '1 vin · 3 bouteilles en cave'])
        page.js("tab('plan')")
        marked = "[document.querySelectorAll('.found').length, document.querySelectorAll('.dimmed').length]"
        equal(page.js("return [$('#search').checkVisibility(), $('#search').value, ..." + marked + "]"), [True, 'imagin', 3, 5])
        equal(page.js("typed('#search', 'nothing like it', 'input'); return " + marked), [0, 8])
        equal(page.js("typed('#search', ' ', 'input'); return " + marked), [0, 0])
        page.js("typed('#search', '', 'input')")
        page.js("filter('color', 'blanc')")
        equal(page.js("return $('dialog .primary').textContent"), 'Voir 3 bouteilles')
        equal(page.js("return [document.querySelectorAll('.found').length, document.querySelectorAll('.dimmed').length]"), [3, 5])
        page.js("$('#due-count').click()")
        equal(page.js("return [$('#due-count strong').textContent, document.querySelectorAll('.found').length]"), ['5', 0])
        # Each active filter can be removed on its own, or all of them at once. Two values of a filter add up.
        chips = "[...document.querySelectorAll('#chips button')].map((b) => b.textContent)"
        equal(page.js("$('dialog').close(); return [$('#open-filters').textContent, " + chips + "]"), ['Filtres2', ['À boire bientôt', 'Blanc', 'Tout effacer']])
        page.js("$('#chips button').click()")
        equal(page.js("return [" + chips + ", document.activeElement.id, $('#due-count').getAttribute('aria-pressed')]"), [['Blanc'], 'open-filters', 'false'])
        page.js("filter('color', 'rouge')")
        equal(page.js("return " + marked), [8, 0])
        page.js("press('Tout effacer')")
        equal(page.js("return [$('#chips').checkVisibility(), $('#open-filters').textContent, document.querySelectorAll('dialog :checked').length, ..." + marked + "]"), [False, 'Filtres', 0, 0, 0])
        page.js("filter('vintage', [...document.querySelectorAll('dialog [name=vintage]')].at(-1).value); $('dialog .primary').click()")
        equal(page.js("const kept = " + marked + "[0]; tab('list'); return [kept > 0 && kept < 8, $('dialog').open, $('#chips').checkVisibility()]"), [True, False, True])
        page.js("$('#chips button').click(); tab('plan')")

        # Grape varieties are chosen from a list, sorted by percentage, shown in the record of the wine, and filter the bottles.
        equal(page.js("$('#open-filters').click(); const none = !$('dialog [name=grape]'); $('dialog').close(); return none"), True)
        grapes = """const search = $('dialog fieldset[name=grapes] .field input');
          const offered = (text) => { search.value = text; search.dispatchEvent(new Event('input')); return [...document.querySelectorAll('[name=grapes] .options button')].map((n) => n.textContent); };
          const choose = (text) => { offered(text); search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); };
          const rows = () => [...document.querySelectorAll('.grapes > div')].map((n) => [n.dataset.name, n.querySelector('input').value]);
          const percent = (n, value) => { document.querySelectorAll('.grapes input')[n].value = value; };
          const leave = () => $('.grapes').dispatchEvent(new FocusEvent('focusout'));"""
        equal(page.js("slot(12).click(); press('Modifier'); $('dialog details').open = true;" + grapes + """
          const lists = [offered('MOURV'), offered('blanc').slice(0, 2), offered('semi'), offered('Cépage rare')];
          choose('semil'); choose('chenin'); choose('Cépage rare'); percent(0, 12.5); percent(2, 70); const before = rows(); leave();
          return [lists, before, rows(), offered('chenin'), $('[name=grapes] .options').hidden, search.value = '']"""),
              [[['Mourvèdre', 'Ajouter « MOURV »'], ['Folle blanche', 'Grenache blanc'], ['Sémillon', 'Ajouter « semi »'], ['Ajouter « Cépage rare »']],
               [['Cépage rare', '12.5'], ['Chenin', ''], ['Sémillon', '70']], [['Sémillon', '70'], ['Cépage rare', '12.5'], ['Chenin', '']], [], True, ''])
        # With a real mouse, the list opens on the field and a tap on a name counts.
        page.js("document.getAnimations().forEach((a) => a.finish())")  # the opening of the dialog moves the field
        browser.click('dialog fieldset[name=grapes] .field input')
        browser.wait("document.querySelectorAll('[name=grapes] .options button').length > 80", 'the whole list')
        browser.click('[name=grapes] .options button:nth-child(2)')
        equal(page.js("return [$('[name=grapes] .options').hidden, document.querySelectorAll('.grapes > div').length, document.activeElement.closest('.grapes > div')?.dataset.name]"), [True, 4, 'Aligoté'])
        page.js("$('[data-name=Aligoté] button').click()")
        page.js("$('.grapes > div:nth-child(2) button').click(); press('Enregistrer'); slot(13).click()")
        equal(page.js("return [...document.querySelectorAll('dialog dd')].some((n) => n.textContent === 'Sémillon 70 %\\nChenin')"), True)
        page.js("$('dialog').close(); filter('grape', 'chenin')")
        equal(page.js("return [[...document.querySelectorAll('dialog [name=grape]')].map((o) => o.parentNode.textContent), document.querySelectorAll('.found').length, document.querySelectorAll('.dimmed').length]"),
              [['Chenin', 'Sémillon'], 3, 5])
        equal(page.js("$('dialog').close(); tab('list'); return document.querySelectorAll('main .row').length"), 1)
        page.js("tab('plan'); $('#chips button').click(); slot(12).click(); press('Modifier');" + grapes + "percent(1, 31); press('Enregistrer')")
        equal(page.js("return [$('dialog').open, $('#toast').textContent.includes('100 %'), document.querySelectorAll('.found').length]"), [True, True, 0])
        page.js("press('Annuler')")

        # From a bottle of the list to its place on the map.
        page.js("tab('list'); typed('#search', 'imagin', 'input'); $('main .row').click(); press('Voir dans la cave')")
        equal(page.js("return [document.querySelectorAll('.target').length, $('.target').title.includes('Imaginaire'), $('dialog').open]"), [3, True, False])
        page.js("$('.target').click()")
        equal(page.js("return [...document.querySelectorAll('dialog button')].some((b) => title(b) === 'Voir dans la cave')"), False)
        page.js("$('dialog').close(); typed('#search', '', 'input')")

        # A rejected action explains itself and changes nothing.
        page.js("tab('settings'); tab('shelves'); typed('fieldset input', 2, 'change')")
        equal(page.js("return [$('#toast').textContent, $('fieldset input').value]"), ["Déplacez d'abord les bouteilles des emplacements à supprimer.", '8'])
        page.js("$('[data-key^=more]').click()")
        equal(page.js("return $('fieldset input').value"), '9')
        page.js("$('[data-key^=less]').click(); $('#back').click()")
        browser.wait("document.querySelector('#title').textContent === 'Réglages'", 'the settings, after going back')

        # A tap on "+" just after typing a number, with a real mouse.
        page.js("""tab('shelves'); $('fieldset input').select(); window.events = [];
          for (const type of ['mousedown', 'mouseup', 'click', 'change', 'focusin', 'focusout']) {
            document.addEventListener(type, ({ target }) => events.push(`${type} ${target.dataset?.key ?? target.tagName} ${$('fieldset input')?.value}`), true);
          }""")
        browser.type('fieldset input', '10')
        typed = page.js("return $('fieldset input').value")
        browser.click('[data-key^=more]')
        try:
            browser.wait(f"document.querySelector('fieldset input').value === '{int(typed) + 1}'", 'the tap on "+" to count', 5)
        except AssertionError as error:
            raise AssertionError(f'{error}, after typing {typed}: {page.js(TAP)}') from None
        page.js("const i = $('fieldset input'); i.value = 8; i.dispatchEvent(new Event('change'))")

        # Leaving a screen of the settings through a tab leaves nothing behind in the browser's history.
        lengths = []
        for _ in range(3):
            page.js("tab('plan')")
            browser.wait("history.state.view === 'plan'", 'the history to follow')
            page.js("tab('settings'); tab('about')")
            lengths.append(page.js('return history.length'))
        equal(len(set(lengths)), 1)
        page.js("tab('plan')")
        browser.wait("history.state.view === 'plan'", 'the history to follow')

        # Moving an unplaced bottle does not point at the bottle shown before.
        page.js("slot(31).click(); press(\"Libérer l'emplacement\"); tab('list'); $('main .row').click(); press('Voir dans la cave')")
        page.js("$('main .row').click(); press('Ranger dans la cave')")
        equal(page.js("return [$('#moving').hidden, document.querySelectorAll('.target').length]"), [False, 0])
        page.js("slot(31).click()")
        equal(page.js("return slot(31).title"), 'A-4-08 : Domaine Fictif 2018')

        # A field hidden under "more details" is shown when it is wrong.
        page.js("tab('plan'); slot(0).click(); $('dialog [name=name]').value = 'Prix faux'; $('dialog [name=price]').value = '-1'; press('Enregistrer')")
        equal(page.js("return [$('dialog').open, $('dialog details').open]"), [True, True])
        page.js("press('Annuler')")

        # With known wines, the form opens on its title: neither the list nor the keyboard opens by itself.
        page.js("slot(0).click()")
        equal(page.js("return [$('dialog .options').hidden, document.activeElement.tagName]"), [True, 'HGROUP'])
        # A keyboard that covers the page, as on an iPhone, leaves the buttons and the field being typed in visible.
        equal(page.js("""const visible = Math.round(innerHeight / 2); $('dialog').getAnimations().forEach((a) => a.finish());
          Object.defineProperty(visualViewport, 'height', { configurable: true, get: () => visible });
          $('dialog details').open = true; $('dialog [name=notes]').focus(); visualViewport.dispatchEvent(new Event('resize'));
          const inside = (node) => { const { top, bottom } = node.getBoundingClientRect(); return top >= 0 && bottom <= visible; };
          const shown = [$('dialog'), $('dialog .primary'), $('dialog .quiet'), $('dialog [name=notes]')].map(inside);
          const covered = $('dialog [name=notes]').getBoundingClientRect().bottom > $('dialog .actions').getBoundingClientRect().top;
          delete visualViewport.height; visualViewport.dispatchEvent(new Event('resize'));
          return [...shown, covered, getComputedStyle($('dialog')).bottom]"""), [True, True, True, True, False, '0px'])
        page.js("press('Annuler')")

        # Identical bottles are edited together, unless the box is unchecked.
        page.js("slot(2).click(); press('Modifier')")
        equal(page.js("return $('dialog .check').textContent"), 'Modifier aussi les 5 autres bouteilles de ce vin (dont 1 bue ou offerte)')
        page.js("$('dialog [name=appellation]').value = 'Ici'; $('dialog [name=all]').click()")
        equal(page.js("const off = $('dialog [name=drinkTo]').disabled; press('Enregistrer'); return off"), True)
        page.js("slot(3).click(); press('Modifier'); $('dialog [name=appellation]').value = 'Partout'; press('Enregistrer')")
        lines = "tab('list'); return [...document.querySelectorAll('main .row')].map((r) => r.textContent)"
        equal([any('Ici' in line and line.endswith('1') for line in page.js(lines)), any('Partout' in line and line.endswith('4') for line in page.js(lines))], [True, True])
        page.js("tab('plan'); slot(2).click(); press('Modifier')")
        equal(page.js("return $('dialog .check')"), None)
        page.js("$('dialog [name=appellation]').value = 'Partout'; press('Enregistrer')")

        # Every tab shows the version and fits a narrow phone, in both languages.
        for code, first in (('en', 'Cellar'), ('fr', 'Cave')):
            page.js(f"tab('settings'); const s = $('main select'); s.value = '{code}'; s.dispatchEvent(new Event('change'))")
            page.open(url)
            equal(page.js("return [document.documentElement.lang, $('nav button').textContent]"), [code, first])
            for view in ('plan', 'list', 'wishes', 'history', 'settings', 'shelves', 'about'):
                equal(page.js(f"if (!$('[data-view={view}]')) tab('settings'); tab('{view}'); const v = $('#version'); return [v.textContent, v.checkVisibility()]"), [f'Version {VERSION}', True])
            page.js("document.body.style.width = '360px'")
            equal(page.js("return [...document.querySelectorAll('nav button')].every((b) => b.scrollWidth <= b.clientWidth + 1)"), True)
            page.js("tab('settings')")

        # Export, erase, import. A deleted bottle is not in the file.
        page.js("tab('plan'); add(20, { name: 'Erreur de saisie' }); slot(20).click(); press('Supprimer')")
        page.confirm('Supprimer')
        page.js("tab('settings'); press('Exporter la cave', 'main')")
        backup = browser.downloaded('*.json')
        equal([len(json.loads(backup)['bottles']), 'Erreur de saisie' in backup], [9, False])
        page.js('localStorage.clear()')
        page.open(url)
        page.count(0, 'an empty cellar')
        # An invalid rating, from a damaged file, does not prevent the history from opening.
        assert '"rating": 4' in backup
        page.import_backup(backup.replace('"rating": 4', '"rating": -1'))
        page.count(8, 'the imported cellar')
        equal(page.js("tab('history'); return [document.querySelectorAll('main .drunk').length, $('main').innerText.includes('★')]"), [1, False])

        # Offline: the server is gone, the service worker answers.
        browser.wait('navigator.serviceWorker.controller', 'the service worker')
        site.close()
        site = None
        page.open(url)
        page.count(8, 'the cellar offline')
    finally:
        if site:
            site.close()


def two_phones(browser):
    page = Page(browser)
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
        page.js("$('#sync').click()")
        equal(page.js("return $('dialog .message').textContent"), 'Synchronization refused: this repository is public. Use a private one.')
        equal(hub.uploads, before)
        equal([hub.tokens, b'fake-token' in json.dumps(hub.data).encode()], [{'Bearer fake-token'}, False])

        # The published app may not contact any other server.
        real = static(ROOT / 'app')
        try:
            page.open(f'http://localhost:{real.port}/')
            blocked = browser.js_async("""
            const done = arguments[arguments.length - 1];
            document.addEventListener('securitypolicyviolation', (e) => done(e.effectiveDirective));
            fetch(arguments[0] + '/repos/x').then(() => done('allowed'), () => {});""", f'http://127.0.0.1:{hub.port}')
        finally:
            real.close()
        equal(blocked, 'connect-src')


def restore_earlier_state(browser):
    """Follows "Restoring an earlier state" in docs/troubleshooting.md, step by step."""
    page = Page(browser)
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
        page.js("slot(0).click(); press('Supprimer')")
        page.confirm('Supprimer')
        page.js("slot(1).click(); press(\"J'ai bu cette bouteille\"); press('Valider'); add(2, { name: 'Erreur' })")
        uploaded(hub, before)
        page.open(first)
        page.count(1, 'the mistake on the other phone')
        equal(page.names(), ['Erreur'])

        # Steps 1 and 3: on each device, stop synchronization, then import the earlier file.
        for url in (first, second):
            page.open(url)
            page.status('Synchronisé', 'an idle state')
            page.js("tab('settings'); press('Arrêter la synchronisation', 'main')")
            page.confirm('Arrêter la synchronisation')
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


def several_cellars(browser):
    page = Page(browser)

    def create(name):
        page.js(f"tab('plan'); $('#cellar').click(); press('Nouvelle cave'); $('dialog input').value = {json.dumps(name)}; press('Enregistrer')")

    def cellars():
        return page.js("tab('plan'); $('#cellar').click(); const names = [...document.querySelectorAll('dialog .cellar')].map(title); $('dialog').close(); return names")

    def choose(name):
        page.js(f"tab('plan'); $('#cellar').click(); press({json.dumps(name)})")

    with two_devices() as (hub, first, second):
        page.open(first)
        page.js("add(0, { name: 'Vin maison' });" + SET_UP)
        page.status('Synchronisé', 'the first upload')
        main = hub.content
        equal(cellars(), ['Ma cave'])
        create('Maison de campagne')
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

        page.js("tab('settings'); press('Renommer cette cave', 'main'); $('dialog input').value = 'Chalet'; press('Enregistrer')")
        equal(page.js("tab('list'); return $('#subtitle').textContent"), 'Chalet')
        wait_for(lambda: hub.branch('cave/maison-de-campagne')['cellar']['name'] == 'Chalet', 'the new name')
        page.open(first)
        wait_for(lambda: cellars() == ['Ma cave', 'Chalet'], 'the new name on the other device')

        choose('Chalet')
        page.js("tab('settings'); press('Supprimer cette cave', 'main')")
        equal(page.confirm('Supprimer').startswith('Supprimer la cave « Chalet »'), True)
        wait_for(lambda: hub.branch('cave/maison-de-campagne')['cellar'].get('deletedAt'), 'the deletion to be sent')
        equal(cellars(), ['Ma cave'])
        page.open(second)
        wait_for(lambda: cellars() == ['Ma cave'], 'the deletion on the other device')
        equal(page.names(), ['Vin maison'])
        # Nothing is erased from the repository, and the deleted cellar does not come back.
        equal(len(hub.branch('cave/maison-de-campagne')['bottles']), 1)
        page.open(second)
        page.status('Synchronisé', 'another synchronization')
        equal([cellars(), page.js("return Object.keys(localStorage).filter((k) => k.startsWith('cave-a-vin:'))")], [['Ma cave'], []])

        # A cellar with the same name as a deleted one gets a branch of its own.
        create('Maison de campagne')
        wait_for(lambda: 'cave/maison-de-campagne-2' in hub.branches, 'a second branch')

        # A branch removed by hand is not created again, and nothing is erased on the device.
        del hub.branches['cave/maison-de-campagne-2']
        page.open(second)
        page.status('échec', 'the missing branch')
        equal([list(hub.branches), cellars()], [['cave/maison-de-campagne'], ['Ma cave', 'Maison de campagne']])

        # A cellar deleted elsewhere while it is being renamed here: the first cellar is not renamed instead.
        create('Grange')
        wait_for(lambda: 'cave/grange' in hub.branches, 'the branch of the third cellar')
        browser.wait("!document.querySelector('#sync').classList.contains('running')", 'an idle state')
        page.js("tab('settings'); press('Renommer cette cave', 'main'); $('dialog input').value = 'Erreur'")
        data = hub.branch('cave/grange')
        now = time.strftime('%Y-%m-%dT%H:%M:%S.999Z', time.gmtime())
        data['cellar'].update(deletedAt=now, updatedAt=now)
        hub.branches['cave/grange'] = (base64.b64encode(json.dumps(data).encode()).decode(), 99)
        page.js("$('#sync').click()")
        browser.wait("document.querySelector('#toast')?.textContent.startsWith('Cette cave a été supprimée')", 'the explanation')
        equal([page.js("return $('dialog').open && Boolean($('dialog form'))"), cellars()], [False, ['Ma cave', 'Maison de campagne']])


def damaged_storage(browser):
    """The app starts whatever it finds on the device, and says what is wrong."""
    page = Page(browser)
    site = static(ROOT / 'app')
    url = f'http://localhost:{site.port}/'
    said = "const text = $('dialog[open] .message').textContent; $('dialog').close(); return text"
    toast = "return $('#toast').textContent"
    try:
        # A cellar of the first version, and no room left to copy it before its format changes.
        page.open(url)
        old = json.dumps({'version': 1, 'shelves': [{'id': 's', 'name': 'A', 'levels': [8], 'updatedAt': '2026-12-01T10:00:00.000Z'}],
                          'bottles': [{'id': 'b', 'name': 'Vin ancien', 'color': 'rouge', 'notes': 'x' * 5000, 'updatedAt': '2026-12-01T10:00:00.000Z'}]})
        page.js(f"localStorage.setItem('cave-a-vin', {json.dumps(old)});" + """
          for (let size = 2 ** 22, n = 0; size > 100; ) { try { localStorage.setItem(`filler-${n++}`, 'x'.repeat(size)); } catch { size /= 2; } }""")
        page.open(url)
        page.count(1, 'the cellar, with a full storage')
        equal('plein' in page.js(said), True)
        page.js("$('main .bottle').click(); press('Supprimer')")
        page.confirm('Supprimer')
        equal(['plein' in page.js(toast), page.js("return JSON.parse(localStorage.getItem('cave-a-vin')).version")], [True, 1])
        page.js("localStorage.removeItem('filler-0')")
        page.open(url)
        page.js("add(0, { name: 'Vin récent' })")
        equal(page.js("return ['cave-a-vin', 'cave-a-vin-v1'].map((key) => JSON.parse(localStorage.getItem(key)).bottles.length)"), [2, 1])

        # Another cellar that became unreadable has its own name, and is left alone.
        page.js("localStorage.clear()")
        page.open(url)
        page.js("$('#cellar').click(); press('Nouvelle cave'); $('dialog input').value = 'Chalet'; press('Enregistrer'); tab('plan'); $('#cellar').click(); press('Ma cave')")
        other = page.js("const key = Object.keys(localStorage).find((k) => k.startsWith('cave-a-vin:')); localStorage.setItem(key, 'abîmé'); return key")
        page.open(url)
        equal(page.js("$('#cellar').click(); return [$('dialog').getAttribute('aria-label'), ...[...document.querySelectorAll('dialog .cellar')].map(title)]"), ['Mes caves', 'Ma cave', 'Cave illisible'])
        page.js("press('Cave illisible')")
        equal(['illisibles' in page.js(said), page.js(f"return localStorage.getItem('{other}-illisible')")], [True, 'abîmé'])

        # A damaged list of cellars, then damaged settings: every cellar is still there.
        page.js("tab('plan'); $('#cellar').click(); press('Ma cave'); add(0, { name: 'Vin' }); $('#cellar').click(); press('Nouvelle cave'); $('dialog input').value = 'Grange'; press('Enregistrer'); tab('plan'); $('#cellar').click(); press('Ma cave')")
        page.js("localStorage.setItem('cave-a-vin-caves', '[]'); localStorage.setItem('cave-a-vin-synchro', '{')")
        page.open(url)
        page.count(1, 'the first cellar')
        equal('liste des caves' in page.js(said), True)
        listed = "$('#cellar').click(); const names = [...document.querySelectorAll('dialog .cellar')].map(title).sort(); $('dialog').close(); return names"
        equal(page.js(listed), ['Cave illisible', 'Grange', 'Ma cave'])
        page.open(url)
        equal(page.js("return $('dialog').open"), False)
        equal(page.js(listed), ['Cave illisible', 'Grange', 'Ma cave'])

        # What another tab changes is read again. A problem found then never replaces a form, and is said once.
        other_tab = "dispatchEvent(new StorageEvent('storage', { key: 'cave-a-vin' }));"
        page.js("slot(1).click(); $('dialog [name=name]').value = 'Vin en cours'; localStorage.setItem('cave-a-vin', 'abîmé');" + other_tab * 2)
        equal(page.js("return [$('dialog').open, $('dialog [name=name]')?.value]"), [True, 'Vin en cours'])
        page.js("$('dialog').close()")
        browser.wait("document.querySelector('dialog[open] .message')", 'the problem to be said once the form is closed')
        equal('illisibles' in page.js(said), True)
        page.js(other_tab)
        equal(page.js("return $('dialog').open"), False)
    finally:
        site.close()


def updates(browser):
    """The app is given as a whole version, whatever happens to the connection while a new one arrives."""
    folder = Path(tempfile.mkdtemp(prefix='cave-e2e-updates-'))
    shutil.copytree(ROOT / 'app', folder / 'app')
    lost, held, released = set(), set(), threading.Event()
    late, given_up = set(), threading.Event()

    def before(path):
        if path in late:
            given_up.wait(30)
            raise ConnectionError
        if path in lost:
            raise ConnectionError
        if path in held:
            released.wait(30)

    def publish(n):
        # The first file and the last one of a page: both have to be of the same version.
        for name, old, new in (('index.html', '<html ', f'<html data-n="{n}" '), ('js/version.js', f"'{VERSION}'", f"'{VERSION}+{n}'")):
            path = folder / 'app' / name
            path.write_text((ROOT / 'app' / name).read_text().replace(old, new))
            os.utime(path, (time.time() + 60 * n,) * 2)  # the server compares dates to the second

    page, site = Page(browser), static(folder / 'app', before)
    url = f'http://localhost:{site.port}/'
    shown = "return [document.documentElement.dataset.n ?? null, document.querySelector('#version').textContent]"

    try:
        page.open(url)
        browser.wait('navigator.serviceWorker.controller', 'the service worker')
        old = [None, f'Version {VERSION}']
        equal(page.js(shown), old)

        # One file is lost: the kept version is given, not a mix.
        publish(1)
        lost.add('/js/version.js')
        page.open(url)
        equal(page.js(shown), old)

        # The loss is only noticed after a while, once the app was opened again: that opening must not count on the same download.
        lost.clear()
        late.add('/js/version.js')
        page.open(url)
        equal(page.js(shown), old)
        late.clear()

        # One file is very slow: the kept version is given after a short wait. The new one is for the next opening.
        held.add('/js/version.js')
        started = time.time()
        page.open(url)
        equal([page.js(shown), time.time() - started < 12], [old, True])
        given_up.set()
        released.set()
        held.clear()
        browser.wait("(caches.keys().then((names) => { window.names = names.filter((n) => n.startsWith('cave-a-vin-app-')); }), window.names?.length === 2)", 'the new version to arrive')
        page.open(url)
        equal(page.js(shown), ['1', f'Version {VERSION}+1'])

        # With a good connection, a new version is given at once, and the former one is erased.
        publish(2)
        page.open(url)
        equal(page.js(shown), ['2', f'Version {VERSION}+2'])
        browser.wait("(caches.keys().then((names) => { window.names = names.filter((n) => n.startsWith('cave-a-vin-app-')); }), window.names?.length === 1)", 'a single version to be kept')

        # A file changed on the device, whatever the reason, is replaced as well.
        page.js("caches.keys().then((names) => caches.open(names.find((n) => n.startsWith('cave-a-vin-app-')))).then((c) => c.put('js/version.js', new Response(\"export const VERSION = 'x';\", { headers: { 'Content-Type': 'text/javascript' } }))).then(() => { window.changed = true; })")
        browser.wait('window.changed', 'the file to be changed')
        page.open(url)
        equal(page.js(shown), ['2', f'Version {VERSION}+2'])

        # The version given keeps its own files of the photo reader, whatever is published since.
        characters = folder / 'app/ocr/vendor/characters.txt'
        first = characters.read_bytes()

        def characters_for(content):
            page.js(f"window.got = null; fetch('ocr/vendor/characters.txt?{hashlib.sha256(content).hexdigest()}').then((r) => r.arrayBuffer()).then((bytes) => {{ window.got = String(bytes.byteLength); }})")
            browser.wait('window.got', 'a file of the photo reader')
            return int(page.js('return window.got')) - len(first)

        kept = f"(caches.open('cave-a-vin-v1').then((c) => c.match('ocr/vendor/characters.txt')).then((r) => r?.arrayBuffer()).then((bytes) => {{ window.kept = (bytes?.byteLength ?? NaN) - {len(first)}; }}), window.kept)"
        equal(characters_for(first), 0)
        browser.wait(f'{kept} === 0', 'the file to be kept')
        characters.write_bytes(first + b'new')
        os.utime(characters, (time.time() + 60,) * 2)
        equal([characters_for(first), characters_for(first + b'other')], [0, 3])
        time.sleep(.5)
        browser.wait(f'{kept} === 0', 'the right file to stay')
        equal(characters_for(first + b'new'), 3)
        browser.wait(f'{kept} === 3', 'the new file to be kept once a version needs it')

        # What earlier versions of the app kept file by file is erased, except the large files.
        page.js("caches.open('cave-a-vin-v1').then((c) => Promise.all(['js/main.js', 'js/removed.js', 'wines.txt'].map((f) => c.put(f, new Response('old'))))).then(() => { window.put = true; })")
        browser.wait('window.put', 'the files of an earlier version')
        with (folder / 'app/sw.js').open('a') as file:
            file.write('// newer')
        os.utime(folder / 'app/sw.js', (time.time() + 60,) * 2)
        page.open(url)
        browser.wait("(navigator.serviceWorker.getRegistration().then((r) => { r.update(); window.next = Boolean(r.waiting); }), window.next)", 'the new service worker')
        browser.close_tab()
        time.sleep(1)  # the browser needs a moment to notice that the app is closed
        page.open(url)
        browser.wait("(caches.open('cave-a-vin-v1').then((c) => c.keys()).then((all) => { window.left = all.map((r) => new URL(r.url).pathname).sort().join(); }), window.left === '/ocr/vendor/characters.txt,/wines.txt')", 'the old files to be erased')

        # Offline, the whole version is there, reader of photos included.
        site.close()
        site = None
        page.open(url)
        equal(page.js(shown), ['2', f'Version {VERSION}+2'])
        page.js("Promise.all(['ocr/frame.html', 'ocr/reader.js', 'js/main.js'].map((f) => fetch(f))).then((all) => { window.answers = all.map((r) => r.ok); }, () => { window.answers = 'lost'; })")
        browser.wait('window.answers', 'the files of the app')
        equal(page.js('return window.answers'), [True, True, True])
    finally:
        released.set()
        given_up.set()
        if site:
            site.close()
        shutil.rmtree(folder, ignore_errors=True)


def wines(browser):
    page = Page(browser)
    at = '2026-12-01T10:00:00.000Z'

    def bottle(n, **fields):
        return {'id': f'b{n}', 'name': 'Vin ancien', 'vintage': 2015, 'color': 'rouge', 'price': 10 + n, 'updatedAt': at,
                'position': {'shelfId': 'initiale-0', 'level': 0, 'slot': n}, **fields}

    old = {'version': 1, 'shelves': [{'id': 'initiale-0', 'name': 'A', 'levels': [8, 8, 8, 8], 'updatedAt': at}],
           'bottles': [bottle(0), bottle(1, name='vin ancien'), bottle(2, position=None, consumedAt=at, rating=4),
                       bottle(3, name='Vin bu', position=None, consumedAt=at, rating=5)]}
    with two_devices() as (hub, first, second):
        # The shared file and the device are in format 1: both are converted, and both originals are kept.
        hub.content = base64.b64encode(json.dumps(old).encode()).decode()
        page.open(first)
        page.js(f"localStorage.setItem('cave-a-vin', JSON.stringify({json.dumps(old)}))")
        page.open(first)
        equal(page.js("return JSON.parse(localStorage.getItem('cave-a-vin-v1')).bottles.length"), 4)
        equal(page.js("tab('list'); return [...document.querySelectorAll('main .row .name, main .section')].map((n) => n.textContent)"),
              ['Rouge · 2 bouteilles', 'Vin ancien 2015', 'Vins épuisés', 'Vin bu 2015'])
        equal(page.js("return [...document.querySelectorAll('main .row .stars')].map((n) => n.textContent)"), ['★ 4', '★ 5'])
        page.js(SET_UP)
        page.status('Synchronisé', 'the conversion of the shared file')

        # The screen of a wine, edited for all its bottles.
        page.js("tab('list'); $('main .row').click()")
        equal(page.js("return [document.querySelectorAll('dialog .bottle').length, document.querySelectorAll('dialog .drunk').length, $('dialog dl').textContent.includes('4 sur 5 (1 note)')]"),
              [2, 1, True])
        page.js("press('Modifier'); $('dialog [name=name]').value = 'Vin corrigé'; $('dialog [name=notes]').value = 'Carafer'; press('Enregistrer')")
        equal(page.names(), ['Vin corrigé 2015'] * 2)

        # The size belongs to a single bottle: another one of the same wine keeps its own.
        page.js("tab('list'); $('main .row').click(); $('dialog .bottle').click(); press('Modifier'); [...document.querySelectorAll('dialog .size button')].at(-1).click(); $('dialog [name=alcohol]').value = '12.5'; $('dialog [name=all]').click()")
        equal(page.js("return [$('dialog [name=size]').value, $('dialog [name=alcohol]').disabled]"), ['150', True])
        page.js("press('Enregistrer'); tab('list'); $('main .row').click()")
        equal(page.js("return [...document.querySelectorAll('dialog .bottle')].map((b) => b.textContent.includes('Magnum (150 cl)'))"), [True, False])

        # The drinking window is estimated from the appellation, without being saved, until years are entered.
        window = "return [[...document.querySelectorAll('dialog dl div')].find((d) => d.textContent.startsWith('À boire'))?.querySelector('dd').textContent ?? null, $('#due-count').textContent]"
        page.js("tab('list'); $('main .row').click()")
        equal(page.js(window), [None, '0 à boire bientôt'])
        page.js("press('Modifier'); $('dialog [name=appellation]').value = 'Saint-Joseph'; press('Enregistrer'); tab('list'); $('main .row').click()")
        equal(page.js(window), ['2018 – 2025 (estimation)', '0 à boire bientôt'])
        equal(page.js("return JSON.parse(localStorage.getItem('cave-a-vin')).wines.map((w) => [w.drinkFrom ?? null, w.drinkTo ?? null])"), [[None, None]] * 2)
        page.js("$('dialog .bottle').click()")
        equal(page.js(window), ['2018 – 2025 (estimation)', '0 à boire bientôt'])
        page.js("$('dialog').close(); tab('list'); $('main .row').click(); press('Modifier'); $('dialog [name=drinkTo]').value = '2099'; press('Enregistrer'); tab('list'); $('main .row').click()")
        equal(page.js(window), ['… – 2099', '0 à boire bientôt'])
        page.js("$('dialog').close(); $('main .row').click(); press('Modifier'); $('dialog [name=drinkTo]').value = $('dialog [name=appellation]').value = ''; press('Enregistrer')")

        # Bought again: a known wine fills in the form, even a finished one, and gets the new bottles.
        page.js("tab('plan'); slot(5).click(); document.getAnimations().forEach((a) => a.finish())")
        known = "[...document.querySelectorAll('dialog .options')[0].querySelectorAll('button')].map((b) => b.textContent)"
        browser.click('dialog .field input')
        equal(page.js(f"return [{known}, document.activeElement.placeholder]"), [['Vin bu 2015', 'Vin corrigé 2015'], 'Rechercher un vin'])
        page.js("typed('dialog .field input', '2015 CORRIGE', 'input')")
        equal(page.js(f"return {known}"), ['Vin corrigé 2015'])
        browser.click('dialog .options button')
        # The choice stays in the field, and the whole list comes back with it.
        equal(page.js("return [$('dialog .field input').value, $('dialog .options').hidden, document.activeElement.tagName]"), ['Vin corrigé 2015', True, 'HGROUP'])
        browser.click('dialog .field input')
        equal(page.js(f"return {known}.length"), 2)
        page.js("$('dialog .field input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true })); $('dialog .field input').blur()")
        equal(page.js("const f = $('dialog form').elements; return [f.name.value, f.vintage.value, f.color.value, f.price.value, f.quantity.value]"), ['Vin corrigé', '2015', 'rouge', '', '1'])
        page.js("$('dialog [name=price]').value = '20'; press('Enregistrer'); tab('list')")
        equal(page.js("return [document.querySelectorAll('main .row').length, $('main .row .more').textContent, $('main .row .number').textContent]"), [2, '★ 4', '3'])
        page.js("$('main .row').click(); [...document.querySelectorAll('dialog .bottle')].find((b) => b.textContent.includes('A-1-06')).click(); press('Supprimer')")
        page.confirm('Supprimer')

        # From the wine, an unplaced bottle is put in the slot that is tapped.
        page.js("tab('plan'); slot(1).click(); press(\"Libérer l'emplacement\"); tab('list'); $('main .row').click()")
        page.js("[...document.querySelectorAll('dialog .bottle')].find((b) => b.textContent.includes('Non rangée')).click(); press('Ranger dans la cave')")
        equal(page.js("return [$('#moving').hidden, slot(9).title]"), [False, 'A-2-02 : libre'])
        page.js("slot(9).click()")
        equal(page.js("return [$('#moving').hidden, slot(9).title]"), [True, 'A-2-02 : Vin corrigé 2015'])

        # A finished wine goes back in the wishes.
        page.js("tab('list'); [...document.querySelectorAll('main .row')].at(-1).click(); press('Remettre dans les envies'); press('Enregistrer')")
        equal(page.js("tab('wishes'); return [...document.querySelectorAll('.wish')].map(title)"), ['Vin bu 2015'])
        deadline = time.time() + 12
        while b'Carafer' not in base64.b64decode(hub.content) or b'wishes' not in base64.b64decode(hub.content):
            if time.time() > deadline:
                raise AssertionError('timed out waiting for the changes to be sent')
            time.sleep(.1)

        # Another device, still holding format 1, joins without splitting the wine or undoing the correction.
        page.open(second)
        page.js(f"localStorage.setItem('cave-a-vin', JSON.stringify({json.dumps(old)}))")
        page.open(second)
        page.js(SET_UP)
        page.status('Synchronisé', 'the other device')
        equal(page.names(), ['Vin corrigé 2015'] * 2)
        equal(page.js("tab('list'); return document.querySelectorAll('main .row').length"), 2)


def wishlist(browser):
    page = Page(browser)
    wishes = "tab('wishes'); return [...document.querySelectorAll('.wish')].map(title)"
    more = "const fill = (fields) => { for (const [k, v] of Object.entries(fields)) $(`dialog [name=${k}]`).value = v; };"

    with two_devices() as (hub, first, second):
        def shared():
            return json.loads(base64.b64decode(hub.content)).get('wishes', [])

        page.open(first)
        page.js("add(0, { name: 'Vin maison', vintage: 2020 });" + SET_UP)
        page.status('Synchronisé', 'the first upload')
        page.js("tab('plan'); $('#cellar').click(); press('Nouvelle cave'); $('dialog input').value = 'Chalet'; press('Enregistrer')")

        # Typed while another cellar is displayed: saved with the first one, and shared.
        page.js(more + "tab('wishes'); $('#add').click(); fill({ name: 'Rêve', price: 30, where: 'Caviste', quantity: 3 }); press('Enregistrer')")
        equal(page.js(wishes), ['Rêve'])
        wait_for(lambda: [w['name'] for w in shared()] == ['Rêve'], 'the shared wishlist')

        # From a bottle: its details are copied, not its price.
        page.js("tab('plan'); $('#cellar').click(); press('Ma cave')")
        page.js("tab('plan'); slot(0).click(); press('Ajouter aux envies'); press('Enregistrer')")
        equal(page.js(wishes), ['Rêve', 'Vin maison 2020'])
        page.js("document.querySelectorAll('.wish')[1].click(); press('Supprimer')")
        page.confirm('Supprimer')
        equal(page.js(wishes), ['Rêve'])

        wait_for(lambda: any(w.get('deletedAt') for w in shared()), 'the removal to be sent')

        # The bottles bought are added once, even when the wish cannot be removed.
        page.js(more + "tab('wishes'); $('#add').click(); fill({ name: 'Achat' }); press('Enregistrer')")
        page.js("""let left = 1; window.save = Storage.prototype.setItem; Storage.prototype.setItem = function (key, value) {
          if (key === 'cave-a-vin' && left-- < 1) throw new Error('full'); save.call(this, key, value); };
          press('Achat', 'main'); press("Je l'ai acheté"); press('Enregistrer')""")
        equal(page.js("return [$('dialog').open, $('#toast').textContent.includes('plein')]"), [False, True])
        page.js("Storage.prototype.setItem = save; press('Achat', 'main'); press('Supprimer')")
        page.confirm('Supprimer')
        equal(page.names(), ['Vin maison 2020'])
        page.count(2, 'the bottle bought, unplaced')
        page.js("tab('plan'); $('main .bottle').click(); press('Supprimer')")
        page.confirm('Supprimer')

        # Bought on the other device, for the other cellar.
        page.open(second)
        page.js(SET_UP)
        wait_for(lambda: page.js(wishes) == ['Rêve'], 'the wishlist on the other device')
        wait_for(lambda: page.js("tab('wishes'); $('.wish').click(); press(\"Je l'ai acheté\"); return $('dialog select')?.options.length") == 2, 'the choice of the cellar')
        equal(page.js("return [$('dialog [name=quantity]').value, $('dialog [name=price]').value]"), ['3', ''])
        page.js("const s = $('dialog select'); s.value = [...s.options].find((o) => o.textContent === 'Chalet').value; press('Enregistrer')")
        equal(page.js(wishes), [])
        equal(page.names(), ['Vin maison 2020'])
        page.js("tab('plan'); $('#cellar').click(); press('Chalet')")
        page.count(3, 'the bottles bought')
        wait_for(lambda: all(w.get('deletedAt') for w in shared()), 'the purchase to be sent')
        page.open(first)
        wait_for(lambda: page.js(wishes) == [], 'the wine bought to leave the list')


def drunk_elsewhere(browser):
    """A bottle drunk at a restaurant goes in the journal, with its photo, and never counts as one of the cellar."""
    page = Page(browser)
    fill = "const fill = (fields) => { for (const [k, v] of Object.entries(fields)) $(`dialog [name=${k}]`).value = v; };"
    rows = "[...document.querySelectorAll('main .row')].map((r) => [title(r), r.querySelector('small')?.textContent ?? '', r.querySelector('.tag')?.textContent ?? '', r.querySelector('.stars')?.textContent ?? ''])"
    with two_devices() as (hub, first, second):
        def sent(read, expected):
            deadline = time.time() + 12
            while (found := read(json.loads(base64.b64decode(hub.content)))) != expected:
                if time.time() > deadline:
                    equal(found, expected)
                time.sleep(.1)

        page.open(first)
        page.js("add(0, { name: 'Vin maison', vintage: 2020, price: 10 });" + SET_UP)
        page.status('Synchronisé', 'the first upload')
        page.js(PHOTO + fill + """tab('history'); $('#add').click(); photo([['Les Trois Chouettes', 80]]);
          fill({ name: 'Vin du restaurant', vintage: 2019, day: '2024-02-28', place: 'Chez Fictif', occasion: 'Anniversaire', dishes: 'Huîtres', comment: 'Très frais' });
          $('dialog [name=rating][value="4"]').click()""")
        equal(page.js("return [$('dialog h2').textContent, Boolean($('dialog [name=quantity]'))]"), ['Bouteille bue hors de la cave', False])
        browser.wait(f"document.querySelector('dialog .choice')?.checkVisibility() && !{SAVE}.disabled", 'the photo to be ready')
        # The day, the place and the occasion come before the photo, which would push them below the screen.
        equal(page.js("return [...document.querySelectorAll('dialog input[name]')].slice(0, 4).map((n) => n.name)"), ['day', 'place', 'occasion', 'name'])
        page.js("press('Enregistrer')")
        equal(page.js(f"return {rows}"), [['Vin du restaurant 2019', '28 février · Chez Fictif · Anniversaire · Huîtres · Très frais', 'Hors cave', '★★★★']])
        browser.wait("JSON.parse(localStorage.getItem('cave-a-vin')).photos?.length === 1", 'the photo to be kept')

        # Neither in the cellar, nor among its wines, but it can be chosen again.
        equal(page.names(), ['Vin maison 2020'])
        page.count(1, 'the cellar without it')
        equal(page.js("tab('list'); return [...document.querySelectorAll('main .name, main .section')].map((n) => n.textContent)"), ['Rouge · 1 bouteille', 'Vin maison 2020'])
        page.js(fill + """tab('history'); $('#add').click(); const search = $('dialog input[placeholder]'); search.value = 'maison'; search.dispatchEvent(new Event('input'));
          [...document.querySelectorAll('dialog .options button')].find((b) => b.textContent.includes('Vin maison')).click();
          fill({ day: '2024-03-01', place: 'Bar Fictif', price: 45 }); $('dialog [name=rating][value="2"]').click(); press('Enregistrer')""")
        equal(page.js("tab('list'); return [...document.querySelectorAll('main .more, main .number')].map((n) => n.textContent)"), ['★ 2', '1'])

        # Corrected for itself only: the bottle of the cellar keeps its vintage and its price.
        page.js(fill + "tab('history'); press('Vin maison 2020', 'main'); press('Modifier'); fill({ vintage: 2018, place: 'Bar corrigé' }); $('dialog [name=rating][value=\"\"]').click()")
        equal(page.js("return [$('dialog [name=all]').checked, $('dialog [name=town]').disabled, $('dialog [name=day]').value]"), [False, True, '2024-03-01'])
        page.js("press('Enregistrer')")
        equal(page.js(f"return {rows}[0]"), ['Vin maison 2018', '1 mars · Bar corrigé', 'Hors cave', ''])
        equal(page.names(), ['Vin maison 2020'])

        # By the glass, which the form for a bottle of the cellar does not suggest.
        chips = "[...document.querySelectorAll('dialog .size button')].map((b) => b.textContent)"
        page.js("tab('history'); press('Vin maison 2018', 'main'); press('Modifier'); press('Au verre')")
        equal(page.js(f"return [$('dialog [name=size]').value, {chips}[0]]"), ['12.5', 'Au verre'])
        page.js("press('Enregistrer')")
        equal(page.js(f"return {rows}[0][1]"), '1 mars · Bar corrigé · Au verre')
        page.js("press('Vin maison 2018', 'main')")
        equal(page.js("return [...document.querySelectorAll('dialog dd')].some((d) => d.textContent === 'Au verre (12,5 cl)')"), True)
        equal(page.js(f"tab('plan'); slot(5).click(); return {chips}"), ['37,5 cl', '50 cl', '75 cl', '150 cl'])
        page.js("press('Annuler')")

        # It cannot go "back" in the cellar. Its wine can be wished for, and shows its photo.
        page.js("tab('history'); press('Vin du restaurant 2019', 'main')")
        equal(page.js("return [...document.querySelectorAll('dialog button')].map(title).filter((text) => /cave|envies/.test(text))"), ['Ajouter aux envies'])
        page.js("press('Voir le vin')")
        browser.wait("document.querySelector('dialog .photos .photo canvas')", 'the photo of the wine')
        page.js("press('Ajouter aux envies'); press('Enregistrer')")
        equal(page.js("tab('wishes'); return [...document.querySelectorAll('.wish')].map(title)"), ['Vin du restaurant 2019'])

        # Shared like the others, and deleted for everyone.
        sent(lambda data: [w['name'] for w in data.get('wishes', [])], ['Vin du restaurant'])
        sent(lambda data: sorted(b['place'] for b in data['bottles'] if b.get('outside')), ['Bar corrigé', 'Chez Fictif'])
        page.open(second)
        page.js(SET_UP + "; tab('history')")
        browser.wait("document.querySelectorAll('main .drunk .tag').length === 2", 'the bottles on the other device')
        page.js("press('Vin maison 2018', 'main'); press('Supprimer')")
        equal(page.confirm('Supprimer'), 'Supprimer cette bouteille du carnet ?')
        equal(page.js(f"return {rows}.map(([name]) => name)"), ['Vin du restaurant 2019'])
        sent(lambda data: [b['place'] for b in data['bottles'] if b.get('outside') and not b.get('deletedAt')], ['Chez Fictif'])
        page.open(first)
        page.js("tab('history')")
        browser.wait("document.querySelectorAll('main .drunk').length === 1", 'the removal on the first device')


def outing(browser):
    """Several wines drunk during a visit are recorded one after the other, shown together and corrected together."""
    page = Page(browser)
    fill = "const fill = (fields) => { for (const [k, v] of Object.entries(fields)) $(`dialog [name=${k}]`).value = v; };"
    groups = "[...document.querySelectorAll('main .group')].map((g) => [...g.querySelectorAll('.row')].map((r) => [title(r), r.querySelector('small')?.textContent ?? '']))"
    values = "['day', 'place', 'occasion', 'name'].map((k) => $(`dialog [name=${k}]`).value)"
    more = "press('Enregistrer et ajouter un autre vin')"
    with closing(static(ROOT / 'app')) as site:
        page.open(f'http://127.0.0.1:{site.port}/')
        page.js(fill + f"tab('history'); $('#add').click(); fill({{ day: '2024-02-28', place: 'Domaine Fictif', occasion: 'Visite', comment: 'Frais' }}); {more}")
        equal(page.js("return [$('dialog').open, $('dialog h2').textContent]"), [True, 'Bouteille bue hors de la cave'])  # without a name, it is refused
        page.js(fill + f"fill({{ name: 'Premier' }}); {more}")
        equal(page.js(f"return [$('dialog').open, $('dialog h2').textContent, {values}, $('dialog [name=comment]').value]"),
              [True, 'Autre vin de la même sortie', ['2024-02-28', 'Domaine Fictif', 'Visite', ''], ''])
        page.js(fill + "fill({ name: 'Deuxième' }); press('Enregistrer')")
        equal(page.js("return $('dialog').open"), False)
        equal(page.js(f"return {groups}"), [[['Domaine Fictif', '28 février · Visite · 2 vins'], ['Premier', 'Frais'], ['Deuxième', '']]])

        # A wine recorded alone stays a simple line, until another one is added to its outing.
        page.js(fill + "$('#add').click(); fill({ name: 'Seul', day: '2024-02-10', place: 'Bar Fictif' }); press('Enregistrer')")
        equal(page.js(f"return {groups}[1]"), [['Seul', '10 février · Bar Fictif']])
        page.js("press('Seul', 'main'); press('Voir la sortie'); press('Ajouter un vin à cette sortie')")
        equal(page.js(f"return {values}"), ['2024-02-10', 'Bar Fictif', '', ''])
        page.js(fill + "fill({ name: 'Suivant' }); press('Enregistrer')")
        equal(page.js(f"return {groups}[1]"), [['Bar Fictif', '10 février · 2 vins'], ['Seul', ''], ['Suivant', '']])

        # A search only leaves the wines found, and the outing still has them all.
        page.js("typed('#search', 'deuxieme', 'input')")
        equal(page.js(f"return {groups}"), [[['Domaine Fictif', '28 février · Visite · 2 vins'], ['Deuxième', '']]])
        page.js("press('Domaine Fictif', 'main')")
        equal(page.js("return [...document.querySelectorAll('dialog .row')].map(title)"), ['Premier', 'Deuxième'])

        # Corrected for all its wines.
        page.js(fill + "press('Modifier la sortie'); fill({ day: '2024-03-02', place: 'Chai Fictif' }); press('Enregistrer'); typed('#search', '', 'input')")
        equal(page.js(f"return [$('dialog').open, {groups}[0]]"), [False, [['Chai Fictif', '2 mars · Visite · 2 vins'], ['Premier', 'Frais'], ['Deuxième', '']]])


def taken_along(browser):
    """A bottle leaves the cellar for a meal, then it is told on the other device what became of it."""
    page = Page(browser)
    fill = "const fill = (fields) => { for (const [k, v] of Object.entries(fields)) $(`dialog [name=${k}]`).value = v; };"
    values = "return ['day', 'place', 'occasion'].map((k) => $(`dialog [name=${k}]`).value)"
    rows = "[...document.querySelectorAll('main .row')].map((r) => [title(r), r.querySelector('small')?.textContent ?? ''])"
    with two_devices() as (hub, first, second):
        page.open(first)
        page.js("add(0, { name: 'Vin maison', vintage: 2020 }); add(1, { name: 'Vin du dimanche' }); add(2, { name: 'Vin oublié' });" + SET_UP)
        page.status('Synchronisé', 'the first upload')
        page.js(fill + "slot(0).click(); press(\"J'emporte cette bouteille\"); fill({ day: '2024-02-28', place: 'Chez Fictif', occasion: 'Dîner' }); press('Valider')")
        page.js("slot(1).click(); press(\"J'emporte cette bouteille\"); press('Valider')")  # everything is optional
        page.js("slot(2).click(); press(\"J'emporte cette bouteille\"); press('Valider')")
        equal(page.js("return [$('dialog').open, slot(0).classList.contains('full')]"), [False, False])
        page.count(0, 'the cellar without them')
        equal(page.js(f"return [$('main > .section').textContent, {rows}[0]]"), ['Emportées (3)', ['Vin maison 2020', '28 février · Chez Fictif · Dîner']])
        equal(page.js("tab('history'); return document.querySelectorAll('main .row').length"), 0)
        equal(page.js("tab('list'); return [...document.querySelectorAll('main .sorting p, main .section, main .more, main .number')].map((n) => n.textContent)"), ['3 vins', 'Rouge'] + ['1 emportée'] * 3)

        shared = lambda: json.loads(base64.b64decode(hub.content))['bottles']
        wait_for(lambda: sum('away' in b for b in shared()) == 3, 'the bottles taken along to be sent')

        # The meal is already filled in. The place can be corrected, and stays with the bottle.
        page.open(second)
        page.js(SET_UP)
        browser.wait("document.querySelectorAll('main .away').length === 3", 'the bottles on the other device')
        page.js("press('Vin maison 2020', 'main'); press('Modifier le repas')")
        equal(page.js(values), ['2024-02-28', 'Chez Fictif', 'Dîner'])
        page.js(fill + "fill({ place: 'Chez Camille' }); press('Enregistrer'); press('Vin maison 2020', 'main'); press(\"J'ai bu cette bouteille\")")
        equal(page.js(values), ['2024-02-28', 'Chez Camille', 'Dîner'])
        page.js("$('dialog [name=rating][value=\"4\"]').click(); $('dialog [name=comment]').value = 'Parfait'; $('dialog [name=dishes]').value = 'Tarte fictive'; press('Valider'); tab('history')")
        equal(page.js(f"return {rows}"), [['Vin maison 2020', '28 février · Chez Camille · Dîner · Tarte fictive · Parfait']])
        equal(page.js("return [Boolean($('main .tag')), $('main .stars').textContent]"), [False, '★★★★'])

        # Left to the hosts, or brought back.
        page.js("tab('plan'); press('Vin du dimanche', 'main'); press(\"J'ai offert cette bouteille\"); $('dialog [name=to]').value = 'Camille'; press('Valider')")
        page.js("press('Vin oublié', 'main'); press('Remettre en cave')")
        page.count(1, 'the bottle brought back')
        equal(page.js(f"return [$('main > .section').textContent, {rows}]"), ['Non rangées (1)', [['Vin oublié', 'Non rangée']]])
        wait_for(lambda: not any('away' in b for b in shared()), 'the outcome to be sent')
        page.open(first)
        browser.wait("document.querySelectorAll('main .bottle').length === 1 && !document.querySelector('main .away')", 'the outcome on the first device')


def sorting(browser):
    """The order of the wines is chosen, told by headings, and kept on the device."""
    page = Page(browser)
    seen = "[...document.querySelectorAll('main .section, main .name')].map((n) => n.textContent)"
    sort = lambda key: page.js(f"const s = $('.sorting select'); s.focus(); s.value = '{key}'; s.dispatchEvent(new Event('change')); return {seen}")
    with closing(static(ROOT / 'app')) as site:
        address = f'http://127.0.0.1:{site.port}/'
        page.open(address)
        page.js("add(0, { name: 'Zeste', color: 'blanc', appellation: 'Chablis' }); add(1, { name: 'Rubis', drinkTo: 2020 }); add(2, { name: 'Ambre', appellation: 'Madiran', quantity: 2 }); tab('list')")
        equal(page.js(f"return {seen}"), ['Rouge · 3 bouteilles', 'Ambre', 'Rubis', 'Blanc · 1 bouteille', 'Zeste'])
        equal(sort('due'), ['En retard · 1 bouteille', 'Rubis', 'Sans date · 3 bouteilles', 'Zeste', 'Ambre'])
        equal(sort('appellation'), ['Chablis · 1 bouteille', 'Zeste', 'Madiran · 2 bouteilles', 'Ambre', 'Sans appellation · 1 bouteille', 'Rubis'])
        equal(sort('name'), ['A', 'Ambre', 'R', 'Rubis', 'Z', 'Zeste'])
        equal(page.js("return document.activeElement === $('.sorting select')"), True)  # the arrows of the keyboard still change it
        page.open(address)
        equal(page.js(f"tab('list'); return [$('.sorting select').value, {seen}]"), ['name', ['A', 'Ambre', 'R', 'Rubis', 'Z', 'Zeste']])


def journal_search(browser):
    """The journal has a search and filters of its own."""
    page = Page(browser)
    drink = "const drink = (n, button, fields) => { slot(n).click(); press(button); for (const [k, v] of Object.entries(fields)) $(`dialog [name=${k}]`).value = v; press('Valider'); };"
    rows = "[...document.querySelectorAll('main .row')].map(title)"
    sections = "[...document.querySelectorAll('main .section')].map((n) => n.textContent)"
    chips = "[...document.querySelectorAll('#chips button')].map((b) => b.textContent)"
    with closing(static(ROOT / 'app')) as site:
        page.open(f'http://127.0.0.1:{site.port}/')
        equal(page.js("tab('history'); return $('#filters').checkVisibility()"), False)  # nothing to search yet
        page.js("tab('plan'); add(0, { name: 'Vin de fête', vintage: 2010 }); add(1, { name: 'Vin offert', color: 'blanc' }); add(2, { name: 'Vin gardé' });" + drink
                + "drink(0, \"J'ai bu cette bouteille\", { day: '2023-12-25', occasion: 'Noël', dishes: 'Gigot, gratin' });"
                "drink(1, \"J'ai offert cette bouteille\", { day: '2024-03-01', to: 'Camille' })")
        page.js("tab('history'); typed('#search', 'GIGOT decembre', 'input')")
        equal(page.js(f"return [{rows}, {sections}, $('main .help').textContent]"), [['Vin de fête 2010'], ['décembre 2023'], '1 bouteille'])
        equal(page.js("typed('#search', 'rien de tel', 'input'); return $('main').textContent"), 'Aucune bouteille.')

        # The cellar and its wines keep their own search.
        equal(page.js(f"tab('list'); return [$('#search').value, {rows}.length]"), ['', 3])
        page.js("typed('#search', 'gardé', 'input'); filter('color', 'rouge'); $('dialog').close(); tab('history')")
        equal(page.js(f"return [$('#search').value, $('#search').getAttribute('aria-label'), {chips}]"), ['rien de tel', 'Rechercher dans le carnet', []])
        page.js("typed('#search', '', 'input'); $('#open-filters').click(); filter('outcome', 'given')")
        equal(page.js(f"return [$('dialog .primary').textContent, Boolean($('dialog [name=due]')), {rows}]"), ['Voir 1 bouteille', False, ['Vin offert']])
        page.js("filter('outcome', 'drunk'); filter('year', '2023'); $('dialog .primary').click()")
        equal(page.js(f"return [{rows}, {chips}]"), [['Vin de fête 2010'], ['Bue, venant de la cave', 'Offerte', '2023', 'Tout effacer']])
        equal(page.js(f"press('Tout effacer', '#chips'); return [{rows}.length, $('main .help')]"), [2, None])
        equal(page.js(f"tab('list'); return [$('#search').value, {chips}, {rows}]"), ['gardé', ['Rouge'], ['Vin gardé']])


def wine_colors(browser):
    """The display follows the color of the wine shown, or the only one filtered."""
    page = Page(browser)
    painted = "const fill = (s) => getComputedStyle($(s)).backgroundColor; const screen = () => fill('#add'); const sheet = () => fill('dialog .primary');"
    with closing(static(ROOT / 'app')) as site:
        page.open(f'http://127.0.0.1:{site.port}/')
        page.js("add(0, { name: 'Vin rouge' }); add(1, { name: 'Vin blanc', color: 'blanc' }); add(2, { name: 'Vin rosé', color: 'rose' })")
        red, white, pink = page.js(painted + "return [0, 1, 2].map((n) => { slot(n).click(); const color = sheet(); $('dialog').close(); return color; })")
        equal(len({red, white, pink}), 3)
        equal(page.js(painted + "return screen()"), red)
        # A question asked from the sheet and a form keep the color. The form follows the one being chosen.
        equal(page.js(painted + "slot(1).click(); press('Modifier'); const before = sheet(); $('dialog [name=color][value=rose]').click(); return [before, sheet(), screen()]"), [white, pink, red])
        page.js("$('dialog').close(); slot(1).click(); press('Supprimer')")
        equal(page.js("const color = $('dialog').dataset.color; $('dialog').close(); return color"), 'blanc')
        # A new bottle, or what is not about a wine, has the usual color again.
        equal(page.js(painted + "$('#add').click(); const color = sheet(); $('dialog').close(); return color"), red)

        # Filtered: the whole screen, but the sheet of a red wine stays red, and so do the other tabs.
        page.js("filter('color', 'blanc'); $('dialog').close()")
        equal(page.js(painted + "slot(0).click(); return [screen(), sheet()]"), [white, red])
        equal(page.js(painted + "$('dialog').close(); tab('wishes'); const other = screen(); tab('list'); return [other, screen()]"), [red, white])
        page.js("$('#open-filters').click(); filter('color', 'rose')")
        equal(page.js(painted + "return [screen(), sheet()]"), [red, red])  # two colors: neither


# Draws a fictional label, slightly tilted, and gives it to the form as a photo.
PHOTO = """const photo = (lines) => {
  const canvas = Object.assign(document.createElement('canvas'), { width: 900, height: 900 }), c = canvas.getContext('2d');
  c.fillStyle = '#f4efe2'; c.fillRect(0, 0, 900, 900); c.fillStyle = '#222'; c.textAlign = 'center'; c.rotate(0.06);
  lines.forEach(([text, size], i) => { c.font = size + 'px serif'; c.fillText(text, 470, 150 + i * Math.min(150, 750 / lines.length)); });
  canvas.toBlob((blob) => {
    const input = document.querySelectorAll('dialog input[type=file]')[1], data = new DataTransfer();
    data.items.add(new File([blob], 'label.png', { type: 'image/png' })); input.files = data.files; input.dispatchEvent(new Event('change'));
  });
};"""
SAVE = "document.querySelector('dialog form .actions .primary')"
STATUS = "document.querySelector('dialog [role=status]').textContent"


def two_photos(browser):
    """The photos of a wine: added, received by another phone, replaced and deleted everywhere."""
    page = Page(browser)
    # On the screen of the wine: a photo is also shown before that, while its label is looked for.
    shown = "[...document.querySelectorAll('dialog .photos:not(.choice) .photo canvas')].filter((c) => c.checkVisibility()).length"
    listed = "$('[data-view=list]').click(); $('main .row').click();"
    pixel = "const c = $('dialog .photo canvas'), [r, , b] = c.getContext('2d').getImageData(c.width / 2, 5, 1, 1).data; return [c.width, c.height, r > b]"

    def shared(count, what):
        deadline = time.time() + 12
        while len(hub.photos) != count:
            if time.time() > deadline:
                raise AssertionError(f'{what}: {len(hub.photos)} photos instead of {count}')
            time.sleep(.1)

    choose = """const send = (color, width) => {
      const canvas = Object.assign(document.createElement('canvas'), { width, height: width * 2 }), c = canvas.getContext('2d');
      c.fillStyle = color; c.fillRect(0, 0, width, width * 2);
      canvas.toBlob((blob) => { const input = document.querySelectorAll('dialog input[type=file]')[1], data = new DataTransfer();
        data.items.add(new File([blob], 'label.png', { type: 'image/png' })); input.files = data.files; input.dispatchEvent(new Event('change')); });
    };"""
    with two_devices() as (hub, first, second):
        page.open(first)
        page.js("add(0, { name: 'Vin A' });" + SET_UP)
        page.status('Synchronisé', 'the first upload')
        page.js(choose + listed + "press('Étiquette avant'); send('#c00', 900)")
        browser.wait(f"{shown} === 1", 'the photo to be shown')
        equal(page.js(pixel), [600, 1200, True])
        page.js(choose + "press('Étiquette arrière'); send('#00c', 300)")
        browser.wait(f"{shown} === 2", 'both photos to be shown')
        shared(2, 'both photos to be sent')
        deadline = time.time() + 12
        while len(hub.data['photos']) != 2 and time.time() < deadline:  # the cellar lists a photo once its file is sent
            time.sleep(.1)
        for content in hub.photos.values():
            data = base64.b64decode(content)
            equal([data[:3], b'Exif' in data], [b'\xff\xd8\xff', False])
        equal([sorted(p['side'] for p in hub.data['photos']), 'photos' in hub.data['wines'][0]], [['back', 'front'], False])

        page.open(second)
        page.js(SET_UP)
        page.count(1, 'the bottle of the other phone')
        page.js(listed)
        browser.wait(f"{shown} === 2", 'both photos to be received')

        # Replaced, then deleted: the files go away too.
        before = set(hub.photos)
        page.js(choose + "press('Étiquette avant'); send('#0a0', 200)")
        browser.wait(f"{shown} === 2", 'the new photo to be shown')
        deadline = time.time() + 12
        while len(before & set(hub.photos)) != 1 or len(hub.photos) != 2:
            if time.time() > deadline:
                raise AssertionError('the replaced photo was not erased')
            time.sleep(.1)
        page.js("press('Étiquette arrière'); press('Supprimer')")
        page.confirm('Supprimer')
        browser.wait(f"{shown} === 1", 'the photo to go away')
        shared(1, 'the photo to be erased')

        # The first phone, without a connection, still shows what it has, then follows.
        page.open(first)
        page.status('Synchronisé', 'the changes of the other phone')
        page.js(listed)
        browser.wait(f"{shown} === 1", 'the new photo to be received')
        equal(page.js(pixel)[:2], [200, 400])
        page.open(first)  # what is no longer used is erased from the phone too
        browser.wait("""(() => { if (window.kept === 1) return true;
          const q = indexedDB.open('cave-a-vin-photos'); q.onsuccess = () => { const r = q.result.transaction('photos').objectStore('photos').count(); r.onsuccess = () => { window.kept = r.result; q.result.close(); }; };
          return false; })()""", 'the old photos to be erased from the phone')
        hub.stop()
        page.open(first)
        page.js(listed)
        browser.wait(f"{shown} === 1", 'the photo to be shown without a connection')
        hub.start()

        # The photo of a bottle: its label is shown flat before it is saved, unless the whole photo is preferred.
        page.js("press('Étiquette arrière')")
        bottle = """const canvas = Object.assign(document.createElement('canvas'), { width: 900, height: 1200 }), c = canvas.getContext('2d');
          c.fillStyle = '#222'; c.fillRect(0, 0, 900, 1200); c.fillStyle = '#eee'; c.beginPath();
          c.ellipse(450, 400, 270, 60, 0, Math.PI, 0); c.ellipse(450, 900, 270, 60, 0, 0, Math.PI, true); c.fill();
          canvas.toBlob((blob) => { const input = document.querySelectorAll('dialog input[type=file]')[1], data = new DataTransfer();
            data.items.add(new File([blob], 'bottle.png', { type: 'image/png' })); input.files = data.files; input.dispatchEvent(new Event('change')); });"""
        page.js(bottle)
        corner = "const c = $('dialog [aria-pressed=true] canvas'); return [c.getContext('2d').getImageData(4, 4, 1, 1).data[0] > 180, c.width === 900]"
        browser.wait("document.querySelector('dialog .choice')?.checkVisibility() && document.querySelectorAll('dialog .choice canvas').length === 2", 'the flat label to be shown')
        equal(page.js(corner), [True, False])
        page.js("press('Photo entière')")
        equal(page.js(corner), [False, True])
        page.js("press('Étiquette à plat')")
        equal(page.js(corner), [True, False])
        equal(len(hub.photos), 1)  # nothing is sent before it is saved
        page.js("press('Enregistrer')")
        browser.wait(f"{shown} === 2", 'the flat label to be saved')
        shared(2, 'the flat label to be sent')
        # The button that reads the saved photo goes away with it: another one is about to replace it.
        completing = "return [...document.querySelectorAll('dialog button')].some((b) => title(b) === 'Compléter la fiche avec cette étiquette' && b.checkVisibility())"
        page.js("press('Étiquette arrière')")
        equal(page.js(completing), True)
        page.js(bottle)
        browser.wait("document.querySelector('dialog .choice')?.checkVisibility()", 'the other photo to be shown')
        equal(page.js(completing), False)
        page.js("press('Retour')")

        # The wine leaves with its last bottle, and so does its photo.
        page.js("$('dialog .row.bottle').click(); press('Supprimer')")
        page.confirm('Supprimer')
        shared(0, 'the photo of the deleted wine to be erased')


def back_label(browser):
    """The back label fills in the grape varieties and the drinking window."""
    page = Page(browser)
    with closing(static(ROOT / 'app')) as site:
        page.open(f'http://localhost:{site.port}/')
        page.js("add(20, { name: 'Sans détail', vintage: '2021' })")
        page.js(PHOTO + "slot(0).click(); photo([['TAVEL', 90], ['2021', 60], ['Domaine 84000 Fictive', 60]])")
        browser.wait(f"{STATUS}.startsWith('Champs remplis')", 'the front label to be read', 60)

        identity = page.js("const f = $('dialog form').elements; return ['name', 'producer', 'appellation', 'vintage', 'color'].map((n) => f[n].value)")
        # A duration is counted from the vintage, and nothing typed is replaced.
        back = PHOTO.replace("'dialog input[type=file]')[1]", "'dialog input[type=file]')[3]")
        text = "photo([['Cépages : Merlot 60%', 50], ['Cabernet Franc 40%', 50], ['Potentiel de garde : 5 à 10 ans', 50]])"
        window = "photo([['CHATEAU AUTRE CHABLIS 2015', 50], ['Cépages : Merlot 60%', 50], ['Cabernet Franc 40%', 50], ['À boire de 2025 à 2032', 50], ['Accompagne un rôti', 50], ['13,5% vol.    75 cl', 45]])"
        main = "const f = $('dialog form').elements; return ['name', 'producer', 'appellation', 'vintage', 'color'].map((n) => f[n].value)"
        said = "document.querySelectorAll('dialog [role=status]')[1].textContent"
        state = "const f = $('dialog form').elements; return [[...document.querySelectorAll('dialog .grapes > div')].map((l) => l.dataset.name + ' ' + l.querySelector('input').value), f.drinkFrom.value, f.drinkTo.value]"
        page.js(back + "press(\"Ajouter l'étiquette arrière\"); " + text)
        browser.wait(f"{said}.includes('est complété')", 'the back label to be read', 60)
        equal(page.js(state), [['Merlot 60', 'Cabernet franc 40'], '2026', '2031'])
        page.js("const v = $('dialog [name=vintage]'); v.value = '2019'; v.dispatchEvent(new Event('change', { bubbles: true }))")
        equal(page.js(state)[1:], ['2024', '2029'])
        # What was erased by hand does not come back with another vintage.
        page.js("$('dialog [name=drinkFrom]').value = $('dialog [name=drinkTo]').value = ''; const v = $('dialog [name=vintage]'); v.value = '2020'; v.dispatchEvent(new Event('change', { bubbles: true })); v.value = '2019'; v.dispatchEvent(new Event('change', { bubbles: true }))")
        equal(page.js(state), [['Merlot 60', 'Cabernet franc 40'], '', ''])
        page.js("press(\"Sans l'étiquette arrière\")")
        equal(page.js(state), [[], '', ''])
        page.js(back + "press(\"Ajouter l'étiquette arrière\"); $('dialog [name=drinkTo]').value = '2040'; " + window)
        browser.wait(f"{said}.includes('est complété')", 'the back label to be read again', 60)
        equal(page.js(state), [['Merlot 60', 'Cabernet franc 40'], '', '2040'])
        # The town was on the front label, and the food pairing is on the back one.
        extra = "const f = $('dialog form').elements; return [f.town.value, f.pairings.value, f.alcohol.value, f.size.value]"
        equal(page.js(extra), ['Fictive', 'Rôti', '13.5', '75'])
        # What identifies the wine is never touched, whatever the back label says.
        equal(page.js(main), [*identity[:3], '2019', *identity[4:]])
        # Both years are filled in once the field is empty again.
        page.js("$('dialog [name=drinkTo]').value = ''; $('dialog [name=vintage]').dispatchEvent(new Event('change', { bubbles: true }))")
        equal(page.js(state), [['Merlot 60', 'Cabernet franc 40'], '2025', '2032'])

        # The back label of a wine that is already saved can be read too. The form is shown before anything is saved.
        page.js("$('dialog [name=drinkFrom]').value = $('dialog [name=drinkTo]').value = $('dialog [name=pairings]').value = ''; while ($('dialog .grapes button')) $('dialog .grapes button').click(); press('Enregistrer')")
        browser.wait("JSON.parse(localStorage.getItem('cave-a-vin')).photos?.length === 2", 'both photos to be kept')  # after the form closes
        page.js("tab('list'); [...document.querySelectorAll('main .row')].find((r) => r.textContent.includes('Tavel')).click()")
        browser.wait("document.querySelectorAll('dialog .photo canvas').length === 2", 'both photos to be shown')
        page.js("press('Étiquette arrière'); press('Compléter la fiche avec cette étiquette')")
        browser.wait("document.querySelector('dialog form')", 'the saved label to be read', 60)
        equal(page.js(state), [['Merlot 60', 'Cabernet franc 40'], '2025', '2032'])
        equal(page.js(main), [*identity[:3], '2019', *identity[4:]])
        page.js("press('Enregistrer'); [...document.querySelectorAll('main .row')].find((r) => r.textContent.includes('Tavel')).click()")
        equal(page.js("return ['Merlot 60 %', '2025 – 2032', 'Fictive', 'Rôti', '13,5 % vol.'].map((x) => $('dialog dl').textContent.includes(x))"), [True] * 5)
        equal(page.js("return $('dialog .row.bottle').textContent.includes('75 cl')"), True)
        page.js("press('Étiquette arrière'); press('Compléter la fiche avec cette étiquette')")
        browser.wait("document.querySelector('dialog [role=status]')?.textContent.startsWith('Rien de nouveau')", 'nothing new to be found', 60)

        # A photo removed while it is being read is forgotten.
        page.js("$('dialog').close(); tab('plan'); slot(1).click()")
        page.js(PHOTO + "photo([['TAVEL', 90], ['2021', 60]])")
        browser.wait(f"{STATUS}.startsWith('Champs remplis')", 'the front label to be read', 60)
        page.js(back + "press(\"Ajouter l'étiquette arrière\"); " + text)
        browser.wait("document.querySelector('dialog .back iframe, body > iframe')", 'the reading to start')
        page.js("press(\"Sans l'étiquette arrière\"); press(\"Ajouter l'étiquette arrière\")")
        browser.wait("![...document.querySelectorAll('dialog .back input')].length || !document.querySelector('dialog .back .pair button').disabled", 'the reading to end', 60)
        equal(page.js(state)[0], [])
        equal(page.js("return $('dialog .back .choice').hidden"), True)
        page.js("press(\"Sans l'étiquette arrière\")")

        # On a dark label, a light sticker without anything useful is cut out: the whole photo is then read.
        page.js("""press("Ajouter l'étiquette arrière"); const canvas = Object.assign(document.createElement('canvas'), { width: 900, height: 1200 }), c = canvas.getContext('2d');
          c.fillStyle = '#222'; c.fillRect(0, 0, 900, 1200); c.fillStyle = '#eee'; c.beginPath();
          c.ellipse(450, 600, 270, 60, 0, Math.PI, 0); c.ellipse(450, 1000, 270, 60, 0, 0, Math.PI, true); c.fill();
          c.textAlign = 'center'; c.font = '60px serif'; c.fillText('Grenache 60%', 450, 200); c.fillText('Cabernet Franc 40%', 450, 350);
          canvas.toBlob((blob) => { const input = document.querySelectorAll('dialog input[type=file]')[3], data = new DataTransfer();
            data.items.add(new File([blob], 'dark.png', { type: 'image/png' })); input.files = data.files; input.dispatchEvent(new Event('change')); });""")
        browser.wait("document.querySelectorAll('dialog .grapes > div').length", 'the whole photo to be read', 60)
        equal(page.js(state)[0], ['Grenache noir 60', 'Cabernet franc 40'])
        # Its text is outside the sticker, and too short to tell where the label ends: the whole photo is kept.
        choices = "return [...document.querySelectorAll('dialog .back .choice button')].map((b) => [title(b), b.getAttribute('aria-pressed')])"
        equal(page.js(choices), [['Étiquette à plat', 'false'], ['Photo entière', 'true']])
        # With enough text, a black label is cropped around it.
        page.js("""press("Sans l'étiquette arrière"); press("Ajouter l'étiquette arrière"); const canvas = Object.assign(document.createElement('canvas'), { width: 900, height: 1600 }), c = canvas.getContext('2d');
          c.fillStyle = '#222'; c.fillRect(0, 0, 900, 1600); c.fillStyle = '#eee'; c.textAlign = 'center'; c.font = '44px serif';
          ['Domaine Fictif', 'Grenache 60%', 'Cabernet Franc 40%', 'Mis en bouteille au domaine', 'Contient des sulfites', 'Accompagne un rôti', 'Produit de France', '13,5% vol.    75 cl'].forEach((line, i) => c.fillText(line, 450, 500 + i * 80));
          canvas.toBlob((blob) => { const input = document.querySelectorAll('dialog input[type=file]')[3], data = new DataTransfer();
            data.items.add(new File([blob], 'black.png', { type: 'image/png' })); input.files = data.files; input.dispatchEvent(new Event('change')); });""")
        browser.wait("document.querySelectorAll('dialog .grapes > div').length", 'the black label to be read', 60)
        equal(page.js(choices), [['Étiquette recadrée', 'true'], ['Photo entière', 'false']])
        equal(page.js("const [cropped, whole] = [...document.querySelectorAll('dialog .back .choice canvas')].map((c) => c.height / c.width); return cropped < whole"), True)
        # The color tells which Grenache it is. A known wine keeps what it has, and the label completes it.
        page.js("$('dialog [name=color][value=blanc]').click()")
        equal(page.js(state)[0], ['Grenache blanc 60', 'Cabernet franc 40'])
        page.js("typed('dialog .field input', 'sans detail', 'input'); $('dialog .options button').click()")
        equal(page.js("const f = $('dialog form').elements; return [f.name.value, f.color.value]"), ['Sans détail', 'rouge'])
        equal(page.js(state)[0], ['Grenache noir 60', 'Cabernet franc 40'])

        # The form does not open by itself once the photo of a wine was closed.
        page.js("$('dialog').close(); tab('list'); [...document.querySelectorAll('main .row')].find((r) => r.textContent.includes('Tavel')).click(); press('Étiquette arrière'); press('Compléter la fiche avec cette étiquette')")
        browser.wait("document.querySelector('body > iframe')", 'the reading to start')
        page.js("$('dialog').close()")
        browser.wait("!document.querySelector('body > iframe')", 'the reading to end', 60)
        equal(page.js("return $('dialog').open"), False)


def label_photo(browser):
    folder = Path(tempfile.mkdtemp(prefix='cave-e2e-photo-'))
    shutil.copytree(ROOT / 'app', folder / 'app')
    held, released = {'/ocr/vendor/recognition.onnx'}, threading.Event()
    site = static(folder / 'app', lambda path: path.split('?')[0] in held and released.wait(60))
    page, url = Page(browser), f'http://localhost:{site.port}/'
    lying = """const canvas = Object.assign(document.createElement('canvas'), { width: 1200, height: 900 }), c = canvas.getContext('2d');
      c.fillStyle = '#222'; c.fillRect(0, 0, 1200, 900); c.translate(600, 450); c.rotate(WAY * Math.PI / 2); c.fillStyle = '#eee'; c.beginPath();
      c.ellipse(0, -200, 270, 60, 0, Math.PI, 0); c.ellipse(0, 300, 270, 60, 0, 0, Math.PI, true); c.fill();
      c.fillStyle = '#222'; c.textAlign = 'center'; c.font = '90px serif'; c.fillText('TAVEL', 0, 0); c.font = '70px serif'; c.fillText('2021', 0, 150);
      canvas.toBlob((blob) => { const input = document.querySelectorAll('dialog input[type=file]')[1], data = new DataTransfer();
        data.items.add(new File([blob], 'lying.png', { type: 'image/png' })); input.files = data.files; input.dispatchEvent(new Event('change')); });"""
    black = """const canvas = Object.assign(document.createElement('canvas'), { width: 900, height: 1200 }), c = canvas.getContext('2d');
          c.fillStyle = '#888'; c.fillRect(0, 0, 900, 1200); c.fillStyle = '#191919'; c.fillRect(180, 0, 540, 1080); c.fillStyle = '#2d2d2d'; c.beginPath();
          c.ellipse(450, 370, 240, 45, 0, Math.PI, 0); c.ellipse(450, 860, 240, 45, 0, 0, Math.PI); c.fill();
          c.fillStyle = '#eee'; c.textAlign = 'center'; c.font = '90px serif'; c.fillText('TAVEL', 450, 640);
          canvas.toBlob((blob) => { const input = document.querySelectorAll('dialog input[type=file]')[1], data = new DataTransfer();
            data.items.add(new File([blob], 'black.png', { type: 'image/png' })); input.files = data.files; input.dispatchEvent(new Event('change')); });"""
    # Upright, the vintage is low on this label, and nothing is as high.
    dark = """((from) => { const c = document.querySelector('dialog .choice canvas'); if (!c) return false;
      const { data } = c.getContext('2d').getImageData(c.width / 4, c.height * from, c.width / 2, c.height * 0.12);
      return data.filter((v, i) => i % 4 === 0 && v < 100).length > 100; })"""
    try:
        # Saving never waits for the reader, which can take minutes to arrive the first time: the photo is kept as it is.
        page.open(url)
        page.js("slot(0).click();" + lying.replace('WAY', '1'))
        browser.wait(f"document.querySelector('dialog .choice')?.checkVisibility() && !{SAVE}.disabled", 'the photo to be ready before it is read')
        equal(page.js("return [$('dialog .check input').checkVisibility(), $('dialog [name=name]').value]"), [True, ''])
        page.js("$('dialog [name=name]').value = 'Vin couché'; press('Enregistrer')")
        browser.wait("JSON.parse(localStorage.getItem('cave-a-vin')).photos?.length === 1", 'the photo to be kept')
        # The same with a black label, which is not found yet: it replaces the whole photo once it is. Touching the only picture is not a choice.
        page.js("slot(1).click();" + black)
        browser.wait(f"document.querySelector('dialog .choice')?.checkVisibility() && !{SAVE}.disabled", 'the whole photo to be ready')
        equal(page.js("$('dialog .choice button').click(); $('dialog [name=name]').value = 'Vin noir'; return [...document.querySelectorAll('dialog .choice button')].map(title)"), ["Photo entière (recherche de l'étiquette…)"])
        # The screen of the wine is opened before its photo is written, and follows it.
        page.js("press('Enregistrer'); tab('list'); [...document.querySelectorAll('main .row')].find((row) => row.textContent.includes('Vin noir')).click()")
        flat = "(document.querySelector('dialog .photos .photo canvas')?.width ?? 0) - (document.querySelector('dialog .photos .photo canvas')?.height ?? 0)"
        browser.wait(f"{flat} < 0", 'the whole photo to be kept first')
        released.set()
        held.clear()
        browser.wait(f"{flat} > 0", 'the black label to replace it', 60)

        # From the screen of the wine, the label is shown at once too, then turned upright.
        page.js("$('dialog').close(); $('main .row').click(); press('Étiquette avant');" + lying.replace('WAY', '-1'))
        browser.wait("document.querySelector('dialog .choice')?.checkVisibility()", 'the label to be shown')
        browser.wait(f"{dark}(0.72) && !{dark}(0.16) && !document.querySelector('dialog [role=status]').textContent", 'the label to be turned', 60)
        # A black label is looked for there too: the whole photo is shown at once, then the label.
        page.js("$('dialog').close(); $('main .row').click(); press('Étiquette avant');" + black)
        browser.wait("[...document.querySelectorAll('dialog .choice button')].map((b) => b.getAttribute('aria-pressed')).join() === 'true'", 'the whole photo to be shown')
        equal(page.js("return title($('dialog .choice button'))"), "Photo entière (recherche de l'étiquette…)")
        browser.wait("[...document.querySelectorAll('dialog .choice button')].map((b) => b.getAttribute('aria-pressed')).join() === 'true,false' && !document.querySelector('dialog [role=status]').textContent", 'the black label to be found', 60)
        equal(page.js("const c = $('dialog .choice canvas'); press('Enregistrer'); return [title($('dialog .choice button')), c.height < c.width]"), ['Étiquette à plat', True])
        browser.wait("!document.querySelector('dialog .choice')", 'the black label to be saved')
        page.js("localStorage.clear()")
        page.open(url)
        page.js("localStorage.setItem('secret', 'x')")
        # Each button opens its own field, and only the first one asks for the camera.
        page.js("""slot(0).click(); window.opened = [];
          for (const input of document.querySelectorAll('dialog input[type=file]')) input.addEventListener('click', (e) => { e.preventDefault(); opened.push(input.getAttribute('capture')); });
          press("Photographier l'étiquette"); press('Choisir une photo')""")
        equal(page.js('return window.opened'), ['environment', None])
        page.js(PHOTO + "$('dialog [name=quantity]').value = '2'; photo([['DOMAINE FICTIF', 60], ['Les Trois Chouettes', 80], ['CHABLIS', 70], ['2021', 60]]);"
                f"window.early = null; const until = setInterval(() => {{ if ({SAVE}.disabled) {{ window.early = true; clearInterval(until); }} }}, 1)")
        browser.wait(f"{STATUS}.startsWith('Champs remplis')", 'the photo to be read', 60)
        equal(page.js(f"return [window.early, {SAVE}.disabled]"), [True, False])  # saving waits for the photo, to keep it
        equal(page.js("const f = $('dialog form').elements; return [f.name.value, f.producer.value, f.appellation.value, f.vintage.value, f.color.value, f.quantity.value, document.querySelectorAll('iframe').length]"),
              ['Les Trois Chouettes', 'Domaine Fictif', 'Chablis', '2021', 'blanc', '2', 0])

        # Another photo takes back what the first one filled in, except what was corrected by hand.
        page.js(PHOTO + "$('dialog [name=producer]').value = 'Domaine corrigé'; photo([['TAVEL', 90]])")
        browser.wait("document.querySelector('dialog [name=name]').value === 'Tavel'", 'the second photo to be read', 60)
        equal(page.js("const f = $('dialog form').elements; return [f.producer.value, f.appellation.value, f.vintage.value, f.color.value]"),
              ['Domaine corrigé', 'Tavel', '', 'rose'])

        # The label of a lying bottle is read and shown upright, whichever way it lies.
        for way in (1, -1):
            page.js("$('dialog').close(); slot(0).click()")
            page.js(lying.replace('WAY', str(way)))
            browser.wait(f"{STATUS}.startsWith('Champs remplis')", 'the lying label to be read', 60)
            equal(page.js("const f = $('dialog form').elements; return [f.appellation.value, f.vintage.value]"), ['Tavel', '2021'])
            equal(page.js("return [...document.querySelectorAll('dialog .choice button')].map((b) => [title(b), b.getAttribute('aria-pressed')])"), [['Étiquette à plat', 'true'], ['Photo entière', 'false']])
            equal(page.js(f'return [{dark}(0.72), {dark}(0.16)]'), [True, False])

        # A black label with a single word is found around it, although it hardly differs from the glass.
        page.js("$('dialog').close(); slot(0).click();" + black)
        browser.wait(f"{STATUS}.startsWith('Champs remplis')", 'the black label to be read', 60)
        equal(page.js("return [...document.querySelectorAll('dialog .choice button')].map((b) => [title(b), b.getAttribute('aria-pressed')])"), [['Étiquette à plat', 'true'], ['Photo entière', 'false']])
        # About 480 x 580 on the photo, without the glass around it.
        equal(page.js("const c = $('dialog .choice canvas'); return [c.height < c.width, $('dialog form').elements.appellation.value]"), [True, 'Tavel'])

        # Wines of the reference list are suggested, from a photo or while typing. Only a tap fills in the form.
        rows = "[...document.querySelectorAll('.suggestions:not([hidden]) .row')]"
        page.js(PHOTO + "$('dialog').close(); slot(0).click(); photo([['CHATEAU MARGAUX', 70], ['MARGAUX', 60], ['2015', 60]])")
        browser.wait(f"{rows}.length", 'the suggestions for the photo', 60)
        page.js("$('dialog').close(); slot(0).click(); typed('dialog [name=name]', 'chateau margau', 'input')")
        # Typing does not bubble from the helper as it does from a keyboard.
        page.js("$('dialog [name=name]').dispatchEvent(new Event('input', { bubbles: true }))")
        browser.wait(f"{rows}.length", 'the suggestions while typing')
        equal(page.js(f"return [$('dialog [name=name]').value, title({rows}[0])]"), ['chateau margau', 'Château Margaux'])
        page.js(f"{rows}[0].click()")
        equal(page.js(f"const f = $('dialog form').elements; return [f.name.value, f.producer.value, f.appellation.value, f.color.value, {rows}.length]"),
              ['Château Margaux', 'Château Margaux', 'Margaux', 'rouge', 0])

        # A library that turned bad could reach nothing: neither a site, nor the storage, nor the page.
        attack = """
          const attack = `const tries = { eval: async () => (0, eval)('1'), site: () => fetch('${location.origin}/index.html'), other: () => fetch('https://api.github.com/'),
              load: () => import('${location.origin}/js/version.js'), socket: () => new Promise((y, n) => { const w = new WebSocket('ws://localhost:${location.port}'); w.onopen = y; w.onerror = n; }),
              storage: async () => localStorage.length, database: () => new Promise((y, n) => { const q = indexedDB.open('x'); q.onsuccess = y; q.onerror = n; }) };
            (async () => { const passed = []; for (const [name, run] of Object.entries(tries)) { try { await run(); passed.push(name); } catch { /* blocked */ } }
              await WebAssembly.instantiate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])); postMessage({ origin: self.origin, passed }); })();`;
          const frame = document.createElement('iframe'); if (SEALED) frame.setAttribute('sandbox', 'allow-scripts'); frame.src = 'ocr/frame.html';
          addEventListener('message', ({ source }) => { if (source !== frame.contentWindow) return; window.ready = true;
            const { port1, port2 } = new MessageChannel(); port1.onmessage = ({ data }) => { window.attack = data; };
            const empty = () => new ArrayBuffer(1);
            source.postMessage({ reader: attack, engine: '', wasm: empty(), detection: empty(), recognition: empty(), image: { data: new Uint8ClampedArray(4) } }, '*', [port2]); });
          document.body.append(frame);"""
        page.js(attack.replace('SEALED', 'true'))
        browser.wait('window.attack', 'the answer of the sandbox')
        equal(page.js('return window.attack'), {'origin': 'null', 'passed': []})

        # Shown by another site, outside any sandbox and without the service worker, the reader runs nothing.
        (folder / 'app/other.html').write_text('<!DOCTYPE html><title>Other site</title>')
        browser.open(f'{url}other.html')
        page.js(attack.replace('SEALED', 'false').replace("'ocr/frame.html'", f"'http://127.0.0.1:{site.port}/ocr/frame.html'"))
        browser.wait('window.ready', 'the reader to be shown')
        time.sleep(2)
        equal(page.js('return window.attack ?? null'), None)

        # A file that is not the expected one is refused.
        with (folder / 'app/ocr/vendor/ort.js').open('a') as file:
            file.write('// altered')
        page.open(url)
        page.js("caches.open('cave-a-vin-v1').then((c) => c.delete('ocr/vendor/ort.js')).then((found) => { window.gone = found; })")
        browser.wait('window.gone', 'the right file to be forgotten')
        page.js(PHOTO + "slot(0).click(); photo([['TAVEL', 90]])")
        browser.wait(f"{STATUS}.includes('pas celui attendu')", 'the altered file to be refused')
        equal(page.js("return [...document.querySelectorAll('dialog .choice button')].map(title).filter((text) => text.includes('recherche'))"), [])

        # Once a photo was read, the next ones are without a connection, in a sandbox that is just as closed.
        shutil.copy(ROOT / 'app/ocr/vendor/ort.js', folder / 'app/ocr/vendor/ort.js')
        os.utime(folder / 'app/ocr/vendor/ort.js', (time.time() + 60,) * 2)  # the server compares dates to the second
        page.open(url)
        page.js(PHOTO + "slot(0).click(); photo([['TAVEL', 90]])")
        browser.wait("document.querySelector('dialog [name=name]').value === 'Tavel'", 'the photo to be kept', 60)
        site.close()
        site = None
        page.open(url)
        page.js(PHOTO + "slot(0).click(); photo([['CHABLIS', 90]])")
        browser.wait("document.querySelector('dialog [name=name]').value === 'Chablis'", 'the photo to be read offline', 60)
        page.js(attack.replace('SEALED', 'false'))
        browser.wait('window.attack', 'the answer of the sandbox offline')
        equal(page.js('return window.attack'), {'origin': 'null', 'passed': []})

        # The photo that was read becomes the front label of the wine, unless the box is unticked or the wine has one.
        # The back label is kept too, unless it is given up.
        back = PHOTO.replace('[1], data', '[3], data') + "press(\"Ajouter l'étiquette arrière\"); photo([['MIS EN BOUTEILLE', 60]])"
        chosen = "[...document.querySelectorAll('dialog .choice')].filter((c) => c.checkVisibility()).length"
        page.js(back + f"; window.early = null; const until = setInterval(() => {{ if ({SAVE}.disabled) {{ window.early = true; clearInterval(until); }} }}, 1)")
        browser.wait(f"{chosen} === 2", 'the back label to be shown')
        equal(page.js(f"return [window.early, {SAVE}.disabled]"), [True, False])  # saving waits for the photo
        page.js("press(\"Sans l'étiquette arrière\")")
        equal(page.js(f"return {chosen}"), 1)
        page.js("press('Enregistrer')")
        browser.wait("JSON.parse(localStorage.getItem('cave-a-vin')).photos?.length === 1", 'the photo to be saved')
        page.js("$('[data-view=list]').click(); $('main .row').click()")
        browser.wait("document.querySelectorAll('dialog .photo canvas').length === 1", 'the photo to be kept with the wine')
        page.js("$('dialog').close(); tab('plan')")
        page.js(PHOTO + "slot(1).click(); photo([['CHABLIS', 90]])")
        browser.wait("document.querySelector('dialog [name=name]').value === 'Chablis'", 'the photo to be read again', 60)
        page.js("press('Enregistrer')")
        browser.wait("document.querySelector('#toast')?.textContent.includes('déjà une photo')", 'the first photo to be kept')
        page.js(PHOTO + "slot(2).click(); photo([['TAVEL', 90]])")
        browser.wait("document.querySelector('dialog [name=name]').value === 'Tavel'", 'the last photo to be read', 60)
        page.js(back)
        browser.wait(f"{chosen} === 2", 'the back label to be shown again')
        page.js("[...document.querySelectorAll('dialog .check input')].find((box) => box.checked).click(); press('Enregistrer')")
        browser.wait("JSON.parse(localStorage.getItem('cave-a-vin')).photos.length === 2", 'the back label to be saved')
        equal(page.js("return JSON.parse(localStorage.getItem('cave-a-vin')).photos.map((p) => p.side)"), ['front', 'back'])

        # A large file kept before an update of the app: a connection is needed, nothing was tampered with.
        page.js("caches.open('cave-a-vin-v1').then((c) => c.put('ocr/vendor/ort.js', new Response('// old'))).then(() => { window.old = true; })")
        browser.wait('window.old', 'the old file to be kept')
        page.js(PHOTO + "$('dialog').close(); slot(3).click(); photo([['TAVEL', 90]])")
        browser.wait(f"{STATUS}.startsWith('Sans connexion')", 'a connection to be asked for')
    finally:
        if site:
            site.close()
        shutil.rmtree(folder, ignore_errors=True)


def origin(browser, error):
    """What tells a failure of the app from one of the program that drives the browser."""
    said = ''
    if isinstance(error, RuntimeError):  # refused by the driver, or by the page
        said += browser.last_messages() + '\n'
    if damaged := browser.damaged():
        said += 'The driver damaged these messages, so the app may not be concerned:\n' + '\n'.join(damaged) + '\n'
    return said


def run(browser_class, scenario, again=''):
    browser, started, lost, damaged = None, time.time(), False, 0
    try:
        browser = browser_class()
        scenario(browser)
        result, ok = 'OK    ', True
    except Exception as error:
        result, ok = 'FAIL  ', False
        reason = traceback.format_exc()
        try:
            if browser:
                reason += origin(browser, error)
            if browser and isinstance(error, TimeoutError):
                lost = browser.lost_command()
                if again or not lost:  # else it starts again, and nobody would read this
                    reason += f'When it stopped answering:\n{browser.silence()}\n'
        except Exception:  # it must not hide the reason of the failure
            reason += f'Nothing more is known:\n{traceback.format_exc()}'
    finally:
        if browser:
            browser.close()
            damaged = len(browser.damaged())
    # Only once, and only with the proof that the app is not concerned: any other failure stays one.
    if lost and not again:
        return run(browser_class, scenario, ', second try: the driver had damaged a command')
    if browser and browser.sent_again:
        again += f', commands damaged by the driver and sent again: {browser.sent_again}'
    if damaged:
        again += f', messages damaged by the driver: {damaged}'
    text = f'{result} {browser_class.__name__}: {scenario.__name__} ({time.time() - started:.0f} s){again}'
    return text if ok else f'{text}\n{reason}', ok


SCENARIOS = (unit_tests, everyday_use, two_phones, restore_earlier_state, several_cellars, damaged_storage, wishlist, drunk_elsewhere, outing, taken_along, sorting, journal_search, wine_colors, updates, wines, two_photos)


def main(names):
    if unknown := set(names) - set(BROWSERS):
        sys.exit(f"Unknown browser: {', '.join(sorted(unknown))}. Choose from: {', '.join(BROWSERS)}.")
    missing = {name: reason for name in names or BROWSERS if (reason := BROWSERS[name].missing())}
    # Browsers leave files behind: a single folder holds everything, and goes away at the end.
    with tempfile.TemporaryDirectory(prefix='cave-a-vin-tests-', ignore_cleanup_errors=True) as folder:
        tempfile.tempdir = os.environ['TMPDIR'] = folder
        outcomes = []

        def tell(results):
            # At once: a run stopped by a time limit still shows how far it went.
            for text, ok in results:
                print(text, flush=True)
                outcomes.append(ok)

        for name in names or BROWSERS:
            if name in missing:
                continue
            browser = BROWSERS[name]
            with ThreadPoolExecutor(max_workers=browser.parallel) as pool:
                tell(pool.map(lambda scenario, browser=browser: run(browser, scenario), SCENARIOS))
            tell(run(browser, scenario) for scenario in (label_photo, back_label))  # reading a photo takes the whole processor: the others would time out
    tempfile.tempdir = None
    for name, reason in missing.items():
        print(f'NOT TESTED in {name}: {reason}')
    sys.exit(not outcomes or not all(outcomes) or bool(names and missing))


if __name__ == '__main__':
    main(sys.argv[1:])
