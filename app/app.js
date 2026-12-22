import { LANGUAGES, isLanguage, language, locale, preferredLanguage, setLanguage, t } from './i18n.js';
import * as cave from './model.js';
import { isRepo, synchronize } from './sync.js';
import { VERSION } from './version.js';

const KEY = 'cave-a-vin';
const PROJECT = 'https://github.com/godpo6/cave-a-vin';
const SYNC_KEY = 'cave-a-vin-synchro'; // repository and token, on this device only
const LANGUAGE_KEY = 'cave-a-vin-language'; // on this device only: each person chooses their own
const CAPACITY = 8; // slots per level on a new shelf
const $ = (selector) => document.querySelector(selector);

// Creates an element. User input always goes through textContent, never innerHTML.
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(Boolean));
  return node;
}
const button = (text, onclick, className = '') => el('button', { type: 'button', textContent: text, onclick, className });

const savedLanguage = localStorage.getItem(LANGUAGE_KEY);
setLanguage(isLanguage(savedLanguage) ? savedLanguage : preferredLanguage(navigator.languages));

let blocked = null; // message shown when local data is newer than the app
let state = load();
let view = 'plan';
let moving = null; // id of the bottle being moved
const filters = { query: '', color: '', due: false };

function load() {
  const saved = localStorage.getItem(KEY);
  if (!saved) return cave.createCellar(1, CAPACITY);
  try {
    const data = cave.parseBackup(saved);
    const { version } = JSON.parse(saved);
    if (version < data.version) localStorage.setItem(`${KEY}-v${version}`, saved); // keep a copy before migrating
    return data;
  } catch (error) {
    if (error.newer) {
      blocked = error.message;
      return cave.createCellar(1, CAPACITY); // display only: nothing will be saved
    }
    localStorage.setItem(`${KEY}-illisible`, saved); // never lose the original
    alert(t('error.unreadableLocal'));
    return cave.createCellar(1, CAPACITY);
  }
}

// Applies a change, saves it and redraws. Returns false if the change is rejected.
function change(action) {
  if (blocked) { alert(blocked); return false; }
  const before = JSON.stringify(state);
  try {
    action();
    save();
  } catch (error) {
    state = JSON.parse(before);
    alert(error.message);
    return false;
  }
  render();
  scheduleSync(3000);
  return true;
}

const save = () => localStorage.setItem(KEY, JSON.stringify(state));

const sync = { timer: 0, running: false, again: false, error: null, last: null };
const syncConfig = () => JSON.parse(localStorage.getItem(SYNC_KEY) ?? 'null');

function scheduleSync(delay = 0) {
  if (!syncConfig()) return;
  clearTimeout(sync.timer);
  sync.timer = setTimeout(runSync, delay);
}

async function runSync() {
  const config = syncConfig();
  if (!config || blocked) return;
  if (sync.running) { sync.again = true; return; }
  sync.running = true;
  renderSync();
  try {
    const result = await synchronize(state, config);
    // The cellar may have changed during the exchange: merge instead of replacing.
    const next = cave.merge(state, result);
    if (cave.canonical(next) !== cave.canonical(state)) {
      state = next;
      save();
      render();
    }
    Object.assign(sync, { error: null, last: new Date() });
  } catch (error) {
    sync.error = error;
  }
  sync.running = false;
  renderSync();
  if (sync.again) { sync.again = false; scheduleSync(); }
}

function renderSync() {
  const node = $('#sync');
  node.hidden = !syncConfig() && !blocked;
  const time = sync.last?.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
  if (sync.running) node.textContent = t('sync.running');
  else if (blocked || sync.error?.newer) node.textContent = t('sync.update');
  else if (sync.error) node.textContent = sync.error.offline ? t('sync.offline') : t('sync.failed');
  else node.textContent = time ? t('sync.done', time) : t('sync.now');
}

const label = (b) => [b.name, b.vintage].filter(Boolean).join(' ');
const filtering = () => filters.query || filters.color || filters.due;
const found = (b) => cave.matches(b, filters.query, filters.color, filters.due);

function render() {
  const bottles = cave.stock(state);
  $('#count').textContent = t('header.count', bottles.length);
  for (const tab of document.querySelectorAll('nav button')) tab.classList.toggle('active', tab.dataset.view === view);
  if (moving && !bottles.some((b) => b.id === moving)) moving = null; // drunk or deleted on the other phone
  $('#filters').hidden = !['plan', 'list'].includes(view);
  $('#moving').hidden = !moving;
  if (moving) {
    const bottle = state.bottles.find((b) => b.id === moving);
    $('#moving-text').textContent = t('plan.moving', label(bottle));
  }
  const main = $('main');
  const scroll = main.querySelector('.shelves')?.scrollLeft ?? 0;
  main.replaceChildren(...{ plan: renderPlan, list: renderList, history: renderHistory, settings: renderSettings, about: renderAbout }[view]());
  const plan = main.querySelector('.shelves');
  if (plan) plan.scrollLeft = scroll;
}

function renderPlan() {
  const cellar = el('div', { className: 'shelves' });
  for (const shelf of cave.shelves(state)) {
    const card = el('section', { className: 'shelf' }, el('h2', { textContent: t('plan.shelf', shelf.name) }));
    shelf.levels.forEach((capacity, level) => {
      const row = el('div', { className: 'level' });
      row.style.setProperty('--slots', capacity);
      for (let slot = 0; slot < capacity; slot++) row.append(renderSlot({ shelfId: shelf.id, level, slot }));
      card.append(el('div', { className: 'row' }, el('span', { textContent: level + 1 }), row));
    });
    cellar.append(card);
  }
  const loose = cave.unplaced(state);
  return [
    cellar,
    loose.length ? el('section', {}, el('h2', { textContent: t('plan.unplaced', loose.length) }), bottleList(loose.filter(found))) : null,
  ].filter(Boolean);
}

function renderSlot(position) {
  const bottle = cave.bottleAt(state, position.shelfId, position.level, position.slot);
  const where = cave.address(state, position);
  const node = button('', () => {
    if (moving) {
      if (change(() => cave.moveBottle(state, moving, position))) { moving = null; render(); }
    } else if (bottle) openBottle(bottle);
    else openForm(null, position);
  }, 'slot');
  node.textContent = position.slot + 1;
  node.title = t('plan.slot', where, bottle ? label(bottle) : t('plan.free'));
  node.setAttribute('aria-label', node.title);
  if (bottle) {
    node.classList.add('full', bottle.color);
    if (cave.isDue(bottle)) node.classList.add('due');
    if (filtering()) node.classList.add(found(bottle) ? 'found' : 'dimmed');
    if (bottle.id === moving) node.classList.add('found');
  }
  return node;
}

function bottleList(bottles) {
  if (!bottles.length) return el('p', { className: 'empty', textContent: t('list.empty') });
  return el('ul', {}, ...bottles.map((b) => {
    const item = button('', () => openBottle(b), 'item');
    item.append(
      el('span', { className: `dot ${b.color}` }),
      el('span', {}, el('strong', { textContent: label(b) }),
        el('small', { textContent: [b.appellation, b.producer, cave.address(state, b.position), cave.isDue(b) && t('list.due')].filter(Boolean).join(' · ') })),
    );
    return el('li', {}, item);
  }));
}

function renderList() {
  const sorted = cave.stock(state).filter(found).sort((a, b) => a.name.localeCompare(b.name, locale()) || (a.vintage ?? 0) - (b.vintage ?? 0));
  return [bottleList(sorted)];
}

function renderHistory() {
  const drunk = cave.history(state);
  if (!drunk.length) return [el('p', { className: 'empty', textContent: t('history.empty') })];
  return [el('ul', {}, ...drunk.map((b) => el('li', { className: 'item' }, el('span', { className: `dot ${b.color}` }),
    el('span', {}, el('strong', { textContent: label(b) }),
      el('small', { textContent: [new Date(b.consumedAt).toLocaleDateString(locale()), b.rating && '★'.repeat(b.rating), b.comment].filter(Boolean).join(' · ') })))))];
}

function renderSettings() {
  const shelfSettings = cave.shelves(state).map((shelf) => el('fieldset', {},
    el('legend', { textContent: t('plan.shelf', shelf.name) }),
    ...shelf.levels.map((capacity, level) => el('label', { textContent: t('settings.level', level + 1) },
      el('input', {
        type: 'number', min: 1, max: cave.MAX_CAPACITY, value: capacity,
        onchange: (e) => { if (!change(() => cave.resizeLevel(state, shelf.id, level, Number(e.target.value)))) render(); },
      }))),
    button(t('settings.removeShelf'), () => {
      if (confirm(t('settings.confirmRemoveShelf', shelf.name))) change(() => cave.removeShelf(state, shelf.id));
    }, 'danger'),
  ));
  const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: importBackup });
  const languages = el('select', { onchange: (e) => changeLanguage(e.target.value) },
    ...Object.entries(LANGUAGES).map(([value, textContent]) => el('option', { value, textContent, lang: value })));
  languages.value = language();
  return [
    el('label', { textContent: `${t('settings.language')} ` }, languages),
    ...shelfSettings,
    button(t('settings.addShelf'), () => change(() => cave.addShelf(state, CAPACITY))),
    el('h2', { textContent: t('sync.title') }),
    el('p', { textContent: syncConfig() ? t('sync.repo', syncConfig().repo) : t('sync.intro') }),
    button(syncConfig() ? t('sync.change') : t('sync.setUp'), openSyncForm),
    syncConfig() && button(t('sync.stop'), () => {
      if (!confirm(t('sync.confirmStop'))) return;
      localStorage.removeItem(SYNC_KEY);
      Object.assign(sync, { error: null, last: null });
      renderSync();
      render();
    }, 'danger'),
    el('h2', { textContent: t('backup.title') }),
    el('p', { textContent: t('backup.help') }),
    button(t('backup.export'), exportBackup),
    button(t('backup.import'), () => file.click()),
    file,
  ].filter(Boolean);
}

function renderAbout() {
  const link = (text, path) => el('li', {}, el('a', { href: PROJECT + path, target: '_blank', rel: 'noopener noreferrer', textContent: text }));
  return [
    el('h2', { textContent: 'Cave à vin' }),
    el('p', { textContent: t('about.intro', VERSION) }),
    el('h2', { textContent: t('about.license') }),
    el('p', { textContent: t('about.licenseText') }),
    el('p', { textContent: t('about.dependencies') }),
    el('h2', { textContent: t('about.data') }),
    el('p', { textContent: t('about.dataText') }),
    el('h2', { textContent: t('about.ai') }),
    el('p', { textContent: t('about.aiText') }),
    el('h2', { textContent: t('about.links') }),
    el('ul', {},
      link(t('about.licenseLink'), '/blob/main/LICENSE'),
      link(t('about.guideLink'), '/blob/main/docs/user-guide.md'),
      link(t('about.releasesLink'), '/releases'),
      link(t('about.sourceLink'), ''),
      link(t('about.issuesLink'), '/issues')),
  ];
}

function openSyncForm() {
  const repo = el('input', { value: syncConfig()?.repo ?? '', placeholder: t('sync.repoPlaceholder'), required: true, autocapitalize: 'none', autocomplete: 'off', spellcheck: false });
  const token = el('input', { type: 'password', required: true, autocomplete: 'off' });
  showDialog(el('form', {
    onsubmit: (e) => {
      e.preventDefault();
      const config = { repo: repo.value.trim(), token: token.value.trim() };
      if (!isRepo(config.repo)) { alert(t('error.repoFormat')); return; }
      localStorage.setItem(SYNC_KEY, JSON.stringify(config));
      closeDialog();
      render();
      runSync();
    },
  },
  el('h2', { textContent: t('sync.title') }),
  el('label', { textContent: t('sync.repoInput') }, repo),
  el('label', { textContent: t('sync.tokenInput') }, token),
  el('p', { textContent: t('sync.tokenHelp') }),
  el('div', { className: 'actions' }, el('button', { textContent: t('common.save'), className: 'primary' }), button(t('common.cancel'), closeDialog))));
}

function exportBackup() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }));
  el('a', { href: url, download: `cave-${new Date().toISOString().slice(0, 10)}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function importBackup(event) {
  const [file] = event.target.files;
  if (!file) return;
  try {
    const data = cave.parseBackup(await file.text());
    if (syncConfig()) {
      if (confirm(t('backup.confirmMerge'))) {
        change(() => { state = cave.merge(data, state); });
      }
    } else if (confirm(t('backup.confirmReplace'))) change(() => { state = data; });
  } catch (error) {
    alert(error.message);
  }
}

function showDialog(...content) {
  const dialog = $('dialog');
  dialog.replaceChildren(...content);
  if (!dialog.open) dialog.showModal();
}
const closeDialog = () => $('dialog').close();

function openBottle(bottle) {
  const rows = [
    [t('bottle.location'), cave.address(state, bottle.position)],
    [t('bottle.color'), t(`color.${bottle.color}`)],
    [t('bottle.producer'), bottle.producer],
    [t('bottle.appellation'), bottle.appellation],
    [t('bottle.price'), bottle.price != null && bottle.price.toLocaleString(locale(), { style: 'currency', currency: 'EUR' })],
    [t('bottle.window'), (bottle.drinkFrom || bottle.drinkTo) && `${bottle.drinkFrom ?? '…'} – ${bottle.drinkTo ?? '…'}`],
    [t('bottle.notes'), bottle.notes],
  ].filter(([, value]) => value);
  showDialog(
    el('h2', { textContent: label(bottle) }),
    el('dl', {}, ...rows.flatMap(([term, value]) => [el('dt', { textContent: term }), el('dd', { textContent: value })])),
    el('div', { className: 'actions' },
      button(t('bottle.drink'), () => openDrink(bottle), 'primary'),
      button(t('bottle.move'), () => { moving = bottle.id; view = 'plan'; closeDialog(); render(); }),
      bottle.position && button(t('bottle.unplace'), () => { closeDialog(); change(() => cave.moveBottle(state, bottle.id, null)); }),
      button(t('common.edit'), () => openForm(bottle)),
      button(t('common.delete'), () => {
        if (confirm(t('bottle.confirmDelete'))) { closeDialog(); change(() => cave.deleteBottle(state, bottle.id)); }
      }, 'danger'),
      button(t('common.close'), closeDialog)),
  );
}

function openDrink(bottle) {
  const rating = el('select', { name: 'rating' }, el('option', { value: '', textContent: t('drink.noRating') }),
    ...[1, 2, 3, 4, 5].map((n) => el('option', { value: n, textContent: '★'.repeat(n) })));
  const comment = el('textarea', { rows: 3 });
  const form = el('form', {
    onsubmit: (e) => {
      e.preventDefault();
      if (change(() => cave.drinkBottle(state, bottle.id, Number(rating.value), comment.value))) closeDialog();
    },
  },
  el('h2', { textContent: label(bottle) }),
  el('label', { textContent: t('drink.rating') }, rating),
  el('label', { textContent: t('drink.comment') }, comment),
  el('div', { className: 'actions' }, el('button', { textContent: t('drink.confirm'), className: 'primary' }), button(t('common.cancel'), closeDialog)));
  showDialog(form);
}

function openForm(bottle, position = null) {
  const input = (name, text, type = 'text', extra = {}) => el('label', { textContent: text },
    el('input', { name, type, value: bottle?.[name] ?? '', ...extra }));
  const color = el('select', { name: 'color' }, ...colorOptions());
  color.value = bottle?.color ?? 'rouge';
  const year = { min: 1800, max: 2200 };
  const loose = !bottle && position ? cave.unplaced(state) : [];
  const form = el('form', {
    onsubmit: (e) => {
      e.preventDefault();
      const fields = Object.fromEntries(new FormData(form));
      const ok = change(() => (bottle
        ? cave.updateBottle(state, bottle.id, fields)
        : cave.addBottles(state, fields, Number(fields.quantity), position)));
      if (ok) closeDialog();
    },
  },
  el('h2', { textContent: bottle ? t('common.edit') : position ? t('form.addAt', cave.address(state, position)) : t('form.addUnplaced') }),
  loose.length ? el('label', { textContent: t('form.existing') }, el('select', {
    onchange: (e) => { if (change(() => cave.moveBottle(state, e.target.value, position))) closeDialog(); },
  }, el('option', { value: '', textContent: t('form.choose') }), ...loose.map((b) => el('option', { value: b.id, textContent: label(b) })))) : null,
  input('name', t('bottle.name'), 'text', { required: true }),
  el('label', { textContent: t('bottle.color') }, color),
  input('vintage', t('bottle.vintage'), 'number', year),
  input('producer', t('bottle.producer')),
  input('appellation', t('bottle.appellation')),
  bottle ? null : input('quantity', t('bottle.quantity'), 'number', { min: 1, max: 100, value: 1, required: true }),
  input('price', t('bottle.priceInput'), 'number', { min: 0, step: '0.01' }),
  input('drinkFrom', t('bottle.drinkFrom'), 'number', year),
  input('drinkTo', t('bottle.drinkTo'), 'number', year),
  el('label', { textContent: t('bottle.notes') }, el('textarea', { name: 'notes', rows: 3, value: bottle?.notes ?? '' })),
  el('div', { className: 'actions' }, el('button', { textContent: t('common.save'), className: 'primary' }), button(t('common.cancel'), closeDialog)));
  showDialog(form);
}

const colorOptions = () => cave.COLORS.map((value) => el('option', { value, textContent: t(`color.${value}`) }));

// Translates the fixed parts of index.html, marked with data-i18n attributes.
function translatePage() {
  document.documentElement.lang = language();
  for (const node of document.querySelectorAll('[data-i18n]')) node.textContent = t(node.dataset.i18n);
  for (const node of document.querySelectorAll('[data-i18n-label]')) node.setAttribute('aria-label', t(node.dataset.i18nLabel));
  $('#search').placeholder = t('filter.search');
  $('#color').replaceChildren(el('option', { value: '', textContent: t('filter.allColors') }), ...colorOptions());
  $('#color').value = filters.color;
}

function changeLanguage(code) {
  setLanguage(code);
  localStorage.setItem(LANGUAGE_KEY, code);
  translatePage();
  render();
  renderSync();
}

for (const tab of document.querySelectorAll('nav button')) tab.onclick = () => { view = tab.dataset.view; render(); };
$('#add').onclick = () => openForm(null);
$('#cancel-move').onclick = () => { moving = null; render(); };
$('#search').oninput = (e) => { filters.query = e.target.value; render(); };
$('#color').onchange = (e) => { filters.color = e.target.value; render(); };
$('#due').onchange = (e) => { filters.due = e.target.checked; render(); };
$('#sync').onclick = () => {
  if (blocked || sync.error?.newer) {
    if (confirm(t('sync.confirmReload', blocked ?? sync.error.message))) location.reload();
    return;
  }
  if (sync.error) alert(sync.error.message);
  runSync();
};
addEventListener('online', () => scheduleSync());
document.addEventListener('visibilitychange', () => { if (!document.hidden) scheduleSync(); });
// Reload the data when another tab has changed it.
addEventListener('storage', (e) => { if (e.key === KEY) { blocked = null; state = load(); render(); renderSync(); } });

$('#version').textContent = `Version ${VERSION}`;
translatePage();
render();
renderSync();
scheduleSync();
navigator.serviceWorker?.register('sw.js');
navigator.storage?.persist?.();
