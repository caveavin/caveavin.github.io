// The screens. Each function returns the elements to display.
import { cap, goneDetails, goneMark, group, icon, iconButton, row, rowText, shortVintage } from './components.js';
import { attempt, cellarNamed, chooseSort, chosenInJournal, compareNames, errorText, FIRST, formatDate, formatMonth, formatPrice, formatRating, isFiltering, label, mealDetails, outingDetails, outingName, place, store, syncer, tried, ui } from './context.js';
import { openCellarName, openSyncForm } from './cellardialogs.js';
import { openAway, openBottle, openForm, openGone, openOuting, openWine, openWish } from './dialogs.js';
import { ask } from './sheets.js';
import { button, compact, el, toast } from './dom.js';
import { LANGUAGES, language, t } from './i18n.js';
import { matches } from './filters.js';
import { adopt, backup, parseBackup } from './format.js';
import { merge } from './merge.js';
import * as cave from './model.js';
import * as records from './records.js';
import { SORTS, sortWines } from './sorting.js';
import { slug } from './text.js';
import { VERSION } from './version.js';

const PROJECT = 'https://github.com/caveavin/caveavin.github.io';
const CAPACITY = 8; // slots per row on an added wine shelf

/** @type {Record<string, () => Node[]>} */
export const views = { plan: renderPlan, list: renderList, wishes: renderWishes, history: renderHistory, settings: renderSettings, shelves: renderShelves, about: renderAbout };

// The search and the filters are shared by the map and the list.
/** @param {BottleView} b */
const chosen = (b) => matches(b, ui.filters.query, ui.filters);
/** @param {string} text */
const section = (text) => el('h2', { className: 'section', textContent: text });
/** @param {string} text */
const empty = (text) => el('p', { className: 'empty', textContent: text });

function renderPlan() {
  const cellar = el('div', { className: 'shelves' });
  const bottles = records.stock(store.state);
  const bottleAt = records.bottleFinder(store.state);
  for (const shelf of records.shelves(store.state)) {
    const placed = bottles.filter((b) => b.position?.shelfId === shelf.id).length;
    const slots = shelf.levels.reduce((sum, n) => sum + n, 0);
    const card = el('section', { className: 'shelf' }, el('h2', { textContent: t('plan.shelf', shelf.name) }, el('small', { textContent: `${placed} / ${slots}` })));
    shelf.levels.forEach((capacity, level) => {
      const slotsOfRow = el('div', { className: 'level' });
      slotsOfRow.style.setProperty('--slots', String(capacity));
      for (let slot = 0; slot < capacity; slot++) {
        const position = { shelfId: shelf.id, level, slot };
        slotsOfRow.append(renderSlot(position, bottleAt(position)));
      }
      card.append(el('div', { className: 'board' }, el('span', { textContent: level + 1 }), slotsOfRow));
    });
    cellar.append(card);
  }
  const loose = records.unplaced(store.state);
  const away = records.away(store.state);
  return compact([
    cellar,
    loose.length > 0 && section(t('plan.unplaced', loose.length)),
    loose.length > 0 && bottleList(loose.filter(chosen)),
    away.length > 0 && section(t('away.title', away.length)),
    away.length > 0 && awayList(away.filter(chosen)),
  ]);
}

/**
 * @param {Position} position
 * @param {BottleView | undefined} bottle
 */
function renderSlot(position, bottle) {
  const where = place(position);
  const node = button('', () => {
    const { moving } = ui;
    ui.highlight = null;
    if (moving) {
      if (attempt((state) => cave.moveBottle(state, moving, position))) { ui.moving = null; ui.refresh(); }
    } else if (bottle) openBottle(bottle);
    else openForm(null, position);
  }, 'slot');
  node.title = t('plan.slot', where, bottle ? label(bottle) : t('plan.free'));
  node.setAttribute('aria-label', node.title);
  node.append(el('span', { textContent: bottle ? shortVintage(bottle) : '' }));
  if (bottle) {
    const target = [bottle.id, bottle.wineId].includes(ui.highlight ?? '') || bottle.id === ui.moving;
    node.classList.add('full', bottle.color);
    if (records.isDue(bottle)) node.classList.add('due');
    if (target) node.classList.add('target');
    else if (isFiltering(ui.filters)) node.classList.add(chosen(bottle) ? 'found' : 'dimmed');
  }
  return node;
}

/** @param {BottleView[]} bottles */
function bottleList(bottles) {
  if (!bottles.length) return empty(t('list.empty'));
  return group(...bottles.map((b) => el('button', { type: 'button', className: 'row bottle', onclick: () => openBottle(b) },
    cap(b),
    rowText(label(b), [b.appellation, b.producer, place(b.position)].filter(Boolean).join(' · ')),
    records.isDue(b) && el('span', { className: 'tag', textContent: t('list.due') }))));
}

/** @param {BottleView[]} bottles */
function awayList(bottles) {
  if (!bottles.length) return empty(t('list.empty'));
  return group(...bottles.map((b) => el('button', { type: 'button', className: 'row away', onclick: () => openAway(b) }, cap(b), rowText(label(b), mealDetails(b)))));
}

// One line per wine: those in the cellar, then those with no bottle left.
function renderList() {
  const { due } = ui.filters;
  const all = records.wines(store.state);
  // A bottle taken along is not one to drink soon in the cellar.
  const present = all.filter(({ stock, away }) => stock.some(chosen) || (!due && away.some(chosen)));
  // A wine that was only drunk elsewhere is not one of the cellar.
  const finished = all.filter(({ stock, away, drunk, given }) => !stock.length && !away.length && !due && [...drunk, ...given].some(chosen));
  if (!present.length && !finished.length) return [empty(t('list.empty'))];
  const bottles = present.reduce((sum, { stock }) => sum + stock.length, 0);
  return compact([
    present.length > 0 && el('div', { className: 'sorting' },
      el('p', { textContent: compact([t('header.wines', present.length), bottles > 0 && t('list.stock', bottles)]).join(' · ') }), sortChoice()),
    ...sortWines(present, ui.sort).flatMap(({ key, wines }) => [section(sortHeading(key, wines)), group(...wines.map(renderWine))]),
    finished.length > 0 && section(t('wine.finished')),
    finished.length > 0 && group(...sortWines(finished, ui.sort).flatMap(({ wines }) => wines).map(renderWine)),
  ]);
}

function sortChoice() {
  const choice = el('select', { onchange: () => chooseSort(choice.value) }, ...SORTS.map((sort) => el('option', { value: sort, textContent: t(`sort.${sort}`) })));
  choice.value = ui.sort;
  choice.dataset.key = 'sort'; // it keeps the focus when the list is drawn again
  return el('label', {}, el('span', { textContent: t('sort.title') }), choice);
}

// What the wines below have in common, and how many bottles they are. A letter says enough.
/**
 * @param {string} key as given by "sortWines"
 * @param {WineView[]} wines
 */
function sortHeading(key, wines) {
  if (ui.sort === 'name') return key;
  const bottles = wines.reduce((sum, { stock }) => sum + stock.length, 0);
  const name = ui.sort === 'color' ? t(`color.${key}`) : ui.sort === 'due' ? t(`due.${key}`) : key || t('sort.noAppellation');
  return compact([name, bottles > 0 && t('header.count', bottles)]).join(' · ');
}

// Only what helps to choose a wine: what became of its other bottles is in its sheet.
/** @param {WineView} view */
function renderWine({ wine, stock, away, drunk, outside }) {
  const average = records.averageRating([...drunk, ...outside]);
  const more = compact([
    average && spoken('stars', `★ ${formatRating(average.value)}`, t('wine.averageValue', formatRating(average.value), average.count)),
    stock.length > 0 && records.isDue(wine) && el('span', { className: 'tag', textContent: t('list.due') }),
    away.length > 0 && el('span', { textContent: t('wine.away', away.length) }),
  ]);
  const text = rowText(label(wine), [wine.appellation, wine.producer !== wine.name && wine.producer].filter(Boolean).join(' · '));
  if (more.length) text.append(el('span', { className: 'more' }, ...more));
  return el('button', { type: 'button', className: 'row wine', onclick: () => openWine(wine.id) },
    cap(wine), text, stock.length > 0 && spoken('number', String(stock.length), t('wine.stock', stock.length)));
}

// A short text or a sign, and what a screen reader says instead.
/**
 * @param {string} className
 * @param {string} text
 * @param {string} said
 */
function spoken(className, text, said) {
  const node = el('span', { className, textContent: text });
  node.setAttribute('role', 'img');
  node.setAttribute('aria-label', said);
  return node;
}

function renderWishes() {
  /** @type {Wish[]} */
  let wishes;
  try {
    wishes = records.wishes(store.stateOf(FIRST));
  } catch (error) {
    return [empty(errorText(error))];
  }
  if (!wishes.length) return [empty(t('wish.empty'))];
  return [group(...wishes.sort(compareNames).map((w) => el('button', { type: 'button', className: 'row wish', onclick: () => openWish(w) },
    cap(w),
    rowText(label(w), [w.appellation, w.producer, w.where].filter(Boolean).join(' · ')),
    el('span', { className: 'amount' }, w.price != null && el('span', { textContent: `≤ ${formatPrice(w.price)}` }), w.quantity > 1 && el('span', { textContent: `× ${w.quantity}` })))))];
}

function renderHistory() {
  const gone = records.history(store.state);
  if (!gone.length) return [empty(t('history.empty'))];
  const found = gone.filter(chosenInJournal);
  if (!found.length) return [empty(t('list.empty'))];
  /** @type {Map<string, BottleView[]>} */
  const months = new Map();
  for (const b of found) {
    const month = formatMonth(b.consumedAt ?? '');
    months.set(month, [...(months.get(month) ?? []), b]);
  }
  return compact([
    isFiltering(ui.journal) && el('p', { className: 'help', textContent: t('header.count', found.length) }),
    ...[...months].flatMap(([month, bottles]) => [section(month),
      ...records.byOuting(store.state, bottles).map(({ outing, bottles: together }) => (outing
        ? group(row('history', outingName(outing), outingDetails(outing), () => openOuting(outing.key), { className: 'outing' }), ...together.map((b) => renderGone(b, true)))
        : group(...together.map((b) => renderGone(b)))))]),
  ]);
}

/**
 * @param {BottleView} b
 * @param {boolean} apart whether its day, place and occasion are already shown, for the whole outing
 */
function renderGone(b, apart = false) {
  return el('button', { type: 'button', className: 'row drunk', onclick: () => openGone(b) }, cap(b),
    rowText(label(b), [!apart && formatDate(b.consumedAt ?? ''), goneDetails(b, apart)].filter(Boolean).join(' · ')), goneMark(b));
}

const currentName = () => cellarNamed(store.current);

function renderSettings() {
  const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: importBackup });
  const languages = el('select', { onchange: (e) => ui.changeLanguage(e.target.value) },
    ...Object.entries(LANGUAGES).map(([value, textContent]) => el('option', { value, textContent, lang: value })));
  languages.value = language();
  const about = row('about', t('tab.about'), null, () => ui.go('about'));
  about.dataset.view = 'about';
  const shelves = row('plan', t('settings.shelves'), t('settings.shelfCount', records.shelves(store.state).length), () => ui.go('shelves'));
  shelves.dataset.view = 'shelves';
  return compact([
    section(t('cellar.section')),
    group(
      row('edit', t('cellar.rename'), currentName(), () => openCellarName(currentName(), (name) => store.rename(name))),
      shelves),
    section(t('sync.section')),
    group(
      row('synced', t('sync.title'), syncer.config?.repo ?? t('sync.off'), openSyncForm),
      syncer.config && row('offline', t('sync.stop'), null, () => ask(t('sync.confirmStop'), t('sync.stop'), () => { syncer.stop(); ui.refresh(); }, 'danger')),
      row('download', t('backup.export'), null, exportBackup),
      row('unplace', t('backup.import'), null, () => file.click()),
      file),
    el('p', { className: 'help', textContent: t('backup.help') }),
    section(t('settings.app')),
    group(el('label', { className: 'row' }, icon('language'), rowText(t('settings.language'), null), languages), about),
    store.current !== 'main' && group(row('remove', t('cellar.delete'), null, confirmDeleteCellar, { className: 'danger', end: null })),
  ]);
}

function confirmDeleteCellar() {
  const shared = store.entry(store.current)?.branch;
  ask(shared ? t('cellar.confirmDelete', currentName()) : t('cellar.confirmErase', currentName()), t('common.delete'), () => tried(() => store.remove()), 'danger');
}

function renderShelves() {
  return [
    el('p', { className: 'help', textContent: t('settings.shelvesHelp') }),
    ...records.shelves(store.state).map((shelf) => el('fieldset', { className: 'shelf' },
      el('legend', { textContent: t('plan.shelf', shelf.name) }),
      ...shelf.levels.map((capacity, level) => renderCapacity(shelf, capacity, level)),
      button(t('settings.removeShelf'), () => ask(t('settings.confirmRemoveShelf', shelf.name), t('common.delete'),
        () => attempt((state) => cave.removeShelf(state, shelf.id)), 'danger'), 'danger'))),
    button(t('settings.addShelf'), () => attempt((state) => cave.addShelf(state, CAPACITY)), 'tonal wide'),
  ];
}

/**
 * @param {Shelf} shelf
 * @param {number} capacity
 * @param {number} level
 */
function renderCapacity(shelf, capacity, level) {
  /** @param {number} next */
  const resize = (next) => { if (!attempt((state) => cave.resizeLevel(state, shelf.id, level, next))) ui.refresh(); };
  /** @param {number} change */
  const step = (change) => {
    field.onchange = null; // what was typed is included here
    resize(Number(field.value || capacity) + change);
  };
  const less = iconButton('less', t('settings.fewerSlots', level + 1), () => step(-1), 'step');
  const more = iconButton('add', t('settings.moreSlots', level + 1), () => step(1), 'step');
  // Leaving the field would save it and draw the screen again, before the tap on the button is complete.
  for (const node of [less, more]) node.onmousedown = (e) => e.preventDefault();
  // Keeps the keyboard focus on the button when the screen is drawn again.
  less.dataset.key = `less-${shelf.id}-${level}`;
  more.dataset.key = `more-${shelf.id}-${level}`;
  less.disabled = capacity <= 1;
  more.disabled = capacity >= records.MAX_CAPACITY;
  const field = el('input', {
    type: 'number', inputMode: 'numeric', min: 1, max: records.MAX_CAPACITY, value: capacity, onchange: (e) => resize(Number(e.target.value)),
  });
  field.setAttribute('aria-label', t('settings.row', level + 1));
  return el('div', { className: 'capacity' }, el('span', { textContent: t('settings.row', level + 1) }), less, field, more);
}

function renderAbout() {
  /**
   * @param {string} text
   * @param {string} path
   */
  const link = (text, path) => el('a', { className: 'row', href: PROJECT + path, target: '_blank', rel: 'noopener noreferrer' }, rowText(text, null), icon('next'));
  return [
    section(t('app.name')),
    el('p', { textContent: t('about.intro', VERSION) }),
    section(t('about.license')),
    el('p', { textContent: t('about.licenseText') }),
    el('p', { textContent: t('about.dependencies') }),
    section(t('about.data')),
    el('p', { textContent: t('about.dataText') }),
    section(t('about.ai')),
    el('p', { textContent: t('about.aiText') }),
    section(t('about.links')),
    group(
      link(t('about.licenseLink'), '/blob/main/LICENSE'),
      link(t('about.dataLink'), '#license'),
      link(t('about.guideLink'), '/blob/main/docs/user-guide.md'),
      link(t('about.releasesLink'), '/releases'),
      link(t('about.sourceLink'), ''),
      link(t('about.issuesLink'), '/issues')),
  ];
}

function exportBackup() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(backup(store.state), null, 2)], { type: 'application/json' }));
  el('a', { href: url, download: `cave-${slug(store.state.cellar?.name ?? '')}-${records.localDay()}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** @param {any} event */
async function importBackup(event) {
  const [file] = event.target.files;
  if (!file) return;
  event.target.value = ''; // so that the same file can be chosen again
  const replace = (/** @type {Cellar} */ next) => tried(() => store.replace(next, 'user'));
  try {
    const data = adopt(parseBackup(await file.text()), store.state);
    if (syncer.config) ask(t('backup.confirmMerge'), t('backup.merge'), () => replace(merge(data, store.state)));
    else ask(t('backup.confirmReplace'), t('backup.replace'), () => replace(data));
  } catch (error) {
    toast(errorText(error));
  }
}
