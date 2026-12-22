// The five screens. Each function returns the elements to display.
import { attempt, cellarLabel, compareNames, errorText, formatDate, label, place, store, syncer, tried, ui } from './context.js';
import { openBottle, openForm, openSyncForm } from './dialogs.js';
import { button, compact, el } from './dom.js';
import { LANGUAGES, language, t } from './i18n.js';
import * as cave from './model.js';
import { VERSION } from './version.js';

const PROJECT = 'https://github.com/caveavin/caveavin.github.io';
const CAPACITY = 8; // slots per level on an added shelf

/** @type {Record<string, () => Node[]>} */
export const views = { plan: renderPlan, list: renderList, history: renderHistory, settings: renderSettings, about: renderAbout };

const filtering = () => ui.filters.query || ui.filters.color || ui.filters.due;
/** @param {Bottle} b */
const found = (b) => cave.matches(b, ui.filters.query, ui.filters.color, ui.filters.due);

function renderPlan() {
  const cellar = el('div', { className: 'shelves' });
  for (const shelf of cave.shelves(store.state)) {
    const card = el('section', { className: 'shelf' }, el('h2', { textContent: t('plan.shelf', shelf.name) }));
    shelf.levels.forEach((capacity, level) => {
      const row = el('div', { className: 'level' });
      row.style.setProperty('--slots', String(capacity));
      for (let slot = 0; slot < capacity; slot++) row.append(renderSlot({ shelfId: shelf.id, level, slot }));
      card.append(el('div', { className: 'row' }, el('span', { textContent: level + 1 }), row));
    });
    cellar.append(card);
  }
  const loose = cave.unplaced(store.state);
  return compact([
    cellar,
    loose.length ? el('section', {}, el('h2', { textContent: t('plan.unplaced', loose.length) }), bottleList(loose.filter(found))) : null,
  ]);
}

/** @param {Position} position */
function renderSlot(position) {
  const bottle = cave.bottleAt(store.state, position.shelfId, position.level, position.slot);
  const where = place(position);
  const node = button('', () => {
    const { moving } = ui;
    if (moving) {
      if (attempt((state) => cave.moveBottle(state, moving, position))) { ui.moving = null; ui.refresh(); }
    } else if (bottle) openBottle(bottle);
    else openForm(null, position);
  }, 'slot');
  node.textContent = String(position.slot + 1);
  node.title = t('plan.slot', where, bottle ? label(bottle) : t('plan.free'));
  node.setAttribute('aria-label', node.title);
  if (bottle) {
    node.classList.add('full', bottle.color);
    if (cave.isDue(bottle)) node.classList.add('due');
    if (filtering()) node.classList.add(found(bottle) ? 'found' : 'dimmed');
    if (bottle.id === ui.moving) node.classList.add('found');
  }
  return node;
}

/** @param {Bottle[]} bottles */
function bottleList(bottles) {
  if (!bottles.length) return el('p', { className: 'empty', textContent: t('list.empty') });
  return el('ul', {}, ...bottles.map((b) => {
    const item = button('', () => openBottle(b), 'item');
    item.append(
      el('span', { className: `dot ${b.color}` }),
      el('span', {}, el('strong', { textContent: label(b) }),
        el('small', { textContent: [b.appellation, b.producer, place(b.position), cave.isDue(b) && t('list.due')].filter(Boolean).join(' · ') })),
    );
    return el('li', {}, item);
  }));
}

function renderList() {
  const sorted = cave.stock(store.state).filter(found).sort(compareNames);
  return [bottleList(sorted)];
}

function renderHistory() {
  const drunk = cave.history(store.state);
  if (!drunk.length) return [el('p', { className: 'empty', textContent: t('history.empty') })];
  return [el('ul', {}, ...drunk.map((b) => el('li', { className: 'item' }, el('span', { className: `dot ${b.color}` }),
    el('span', {}, el('strong', { textContent: label(b) }),
      el('small', { textContent: [b.consumedAt && formatDate(b.consumedAt), '★'.repeat(cave.stars(b)), b.comment].filter(Boolean).join(' · ') })))))];
}

const currentName = () => cellarLabel(store.cellars().find((c) => c.id === store.current)?.name ?? null);

function renderSettings() {
  const shelfSettings = cave.shelves(store.state).map((shelf) => el('fieldset', {},
    el('legend', { textContent: t('plan.shelf', shelf.name) }),
    ...shelf.levels.map((capacity, level) => el('label', { textContent: t('settings.level', level + 1) },
      el('input', {
        type: 'number', min: 1, max: cave.MAX_CAPACITY, value: capacity,
        onchange: (e) => { if (!attempt((state) => cave.resizeLevel(state, shelf.id, level, Number(e.target.value)))) ui.refresh(); },
      }))),
    button(t('settings.removeShelf'), () => {
      if (confirm(t('settings.confirmRemoveShelf', shelf.name))) attempt((state) => cave.removeShelf(state, shelf.id));
    }, 'danger'),
  ));
  const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: importBackup });
  const languages = el('select', { onchange: (e) => ui.changeLanguage(e.target.value) },
    ...Object.entries(LANGUAGES).map(([value, textContent]) => el('option', { value, textContent, lang: value })));
  languages.value = language();
  return compact([
    el('label', { textContent: `${t('settings.language')} ` }, languages),
    el('h2', { textContent: t('cellar.title') }),
    el('p', { textContent: t('cellar.current', currentName()) }),
    button(t('cellar.new'), () => {
      const name = prompt(t('cellar.namePrompt'));
      if (name !== null && tried(() => store.create(name))) syncer.schedule();
    }),
    button(t('cellar.rename'), () => {
      const name = prompt(t('cellar.namePrompt'), currentName());
      if (name !== null) tried(() => store.rename(name));
    }),
    store.current !== 'main' && button(t('cellar.delete'), () => {
      const shared = store.entry(store.current)?.branch;
      if (confirm(shared ? t('cellar.confirmDelete', currentName()) : t('cellar.confirmErase', currentName()))) tried(() => store.remove());
    }, 'danger'),
    ...shelfSettings,
    button(t('settings.addShelf'), () => attempt((state) => cave.addShelf(state, CAPACITY))),
    el('h2', { textContent: t('sync.title') }),
    el('p', { textContent: syncer.config ? t('sync.repo', syncer.config.repo) : t('sync.intro') }),
    button(syncer.config ? t('sync.change') : t('sync.setUp'), openSyncForm),
    syncer.config && button(t('sync.stop'), () => {
      if (!confirm(t('sync.confirmStop'))) return;
      syncer.stop();
      ui.refresh();
    }, 'danger'),
    el('h2', { textContent: t('backup.title') }),
    el('p', { textContent: t('backup.help') }),
    button(t('backup.export'), exportBackup),
    button(t('backup.import'), () => file.click()),
    file,
  ]);
}

function renderAbout() {
  /**
   * @param {string} text
   * @param {string} path
   */
  const link = (text, path) => el('li', {}, el('a', { href: PROJECT + path, target: '_blank', rel: 'noopener noreferrer', textContent: text }));
  return [
    el('h2', { textContent: t('app.name') }),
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

function exportBackup() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(store.state, null, 2)], { type: 'application/json' }));
  el('a', { href: url, download: `cave-${cave.slug(store.state.cellar?.name ?? '')}-${new Date().toISOString().slice(0, 10)}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** @param {any} event */
async function importBackup(event) {
  const [file] = event.target.files;
  if (!file) return;
  try {
    const data = cave.adopt(cave.parseBackup(await file.text()), store.state);
    if (syncer.config) {
      if (confirm(t('backup.confirmMerge'))) {
        store.replace(cave.merge(data, store.state), 'user');
      }
    } else if (confirm(t('backup.confirmReplace'))) store.replace(data, 'user');
  } catch (error) {
    alert(errorText(error));
  }
}
