// Starts the app: language, redrawing and events.
import { icon } from './components.js';
import { album, cellarNamed, errorText, filtersShown, formatTime, inJournal, label, storage, store, syncer, tried, ui } from './context.js';
import { openCellars } from './cellardialogs.js';
import { openForm, openOutside, openWishForm } from './dialogs.js';
import { choiceText, clearFilters, openFilters } from './filterdialog.js';
import { ask, openMessage } from './sheets.js';
import { $, $$, closeDialog, el, paint, toast } from './dom.js';
import { codeOf } from './errors.js';
import { isLanguage, language, preferredLanguage, setLanguage, t } from './i18n.js';
import { filterChoices, filteredColor } from './filters.js';
import { history as gone, isDue, stock, usedPhotos } from './records.js';
import { VERSION } from './version.js';
import { views } from './views.js';

const LANGUAGE_KEY = 'cave-a-vin-language'; // on this device only: each person chooses their own
/** @type {Record<string, () => string>} */
const TITLES = {
  list: () => t('tab.list'),
  wishes: () => t('tab.wishes'),
  history: () => t('history.title'),
  settings: () => t('tab.settings'),
  shelves: () => t('settings.shelves'),
  about: () => t('tab.about'),
};
const INSIDE_SETTINGS = ['shelves', 'about']; // screens opened from the settings, with a "back" button

function renderHeader() {
  const name = cellarNamed(store.current);
  const onPlan = ui.view === 'plan';
  $('#back').hidden = !INSIDE_SETTINGS.includes(ui.view);
  $('#cellar').hidden = !onPlan;
  $('#cellar').replaceChildren(el('span', { textContent: name }), icon('down'));
  $('#title').textContent = onPlan ? '' : TITLES[ui.view]();
  $('#subtitle').textContent = store.cellars().length > 1 && ['list', 'history'].includes(ui.view) ? name : '';
  for (const tab of $$('nav button')) {
    const active = tab.dataset.view === (INSIDE_SETTINGS.includes(ui.view) ? 'settings' : ui.view);
    if (active) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
}

function render() {
  const focused = /** @type {HTMLElement | null} */ (document.activeElement)?.dataset.key;
  renderHeader();
  const bottles = stock(store.state);
  const due = bottles.filter((b) => isDue(b)).length;
  const moving = bottles.find((b) => b.id === ui.moving);
  if (!moving) ui.moving = null; // drunk or deleted on the other phone
  const withBottles = ['plan', 'list'].includes(ui.view);
  $('#summary').hidden = ui.view !== 'plan';
  $('#count').replaceChildren(el('strong', { textContent: bottles.length }), ` ${t('summary.bottles', bottles.length)}`);
  $('#due-count').replaceChildren(el('strong', { textContent: due }), ` ${t('summary.due')}`);
  $('#filters').hidden = !(withBottles || (inJournal() && gone(store.state).length));
  $('#due-count').setAttribute('aria-pressed', String(ui.filters.due));
  renderFilters();
  paint(document.documentElement, withBottles || inJournal() ? filteredColor(filtersShown()) : '');
  $('#add').hidden = !(withBottles || ['wishes', 'history'].includes(ui.view)) || Boolean(moving);
  $('#moving').hidden = !moving;
  if (moving) $('#moving-text').textContent = t('plan.moving', label(moving));
  $('main').replaceChildren(...views[ui.view]());
  if (focused) $(`[data-key="${CSS.escape(focused)}"]`)?.focus();
  renderSync();
}

// The active filters, each with a button that removes it.
function renderFilters() {
  const filters = filtersShown();
  const choices = filterChoices(store.state, inJournal());
  const search = $('#search');
  if (search.value !== filters.query) search.value = filters.query; // the other search was shown
  search.placeholder = inJournal() ? t('filter.journalHint') : t('filter.search');
  search.setAttribute('aria-label', inJournal() ? t('filter.journalSearch') : t('filter.search'));
  /** @type {Node[]} */
  const chips = [];
  /**
   * @param {string} id
   * @param {string} text
   * @param {() => void} remove
   */
  const chip = (id, text, remove) => {
    const node = el('button', { type: 'button', ariaLabel: t('filter.remove', text), onclick: () => {
      remove();
      render();
      $('#open-filters').focus(); // the button that had the focus is gone
    } }, el('span', { textContent: text }), icon('cross'));
    node.dataset.key = `filter-${id}`;
    chips.push(node);
  };
  if (filters.due) chip('due', t('filter.due'), () => { filters.due = false; });
  for (const [filter, keys] of Object.entries(filters.values)) {
    // The last bottle with this value is gone, or another cellar is shown.
    filters.values[filter] = keys.filter((key) => choices[filter].some((choice) => choice.key === key));
    for (const choice of choices[filter].filter(({ key }) => keys.includes(key))) {
      chip(`${filter}-${choice.key}`, choiceText(filter, choice), () => { filters.values[filter] = filters.values[filter].filter((key) => key !== choice.key); });
    }
  }
  $('#open-filters').replaceChildren(icon('filter'), el('span', { textContent: t('filter.title') }), ...(chips.length ? [el('b', { textContent: chips.length })] : []));
  if (chips.length > 1) chips.push(el('button', { type: 'button', className: 'clear', textContent: t('filter.clear'), onclick: () => { clearFilters(); $('#open-filters').focus(); } }));
  $('#chips').replaceChildren(...chips);
  $('#chips').hidden = !chips.length;
}

const mustUpdate = () => codeOf(store.problem) === 'newerData' || codeOf(syncer.error) === 'newerShared';

// Only a problem is written in full. Otherwise the icon is enough, and the text is for screen readers.
function renderSync() {
  const node = $('#sync');
  node.hidden = !syncer.config && !store.blocked;
  const [glyph, text, problem] = syncState();
  node.className = [problem ? 'problem' : 'quiet', syncer.running && 'running'].filter(Boolean).join(' ');
  node.replaceChildren(icon(glyph), el('span', { textContent: text }));
}

/** @returns {[string, string, boolean]} */
function syncState() {
  if (syncer.running) return ['syncing', t('sync.running'), false];
  if (mustUpdate()) return ['warning', t('sync.update'), true];
  if (store.blocked) return ['warning', t('sync.failed'), true];
  if (codeOf(syncer.error) === 'unreachable') return ['offline', t('sync.offline'), true];
  if (syncer.error) return ['warning', t('sync.failed'), true];
  return ['synced', syncer.last ? t('sync.done', formatTime(syncer.last)) : t('sync.now'), false];
}

// Translates the fixed parts of index.html, marked with data-i18n attributes.
function translatePage() {
  document.documentElement.lang = language();
  document.title = t('app.name');
  for (const node of $$('[data-i18n]')) node.textContent = t(node.dataset.i18n ?? '');
  for (const node of $$('[data-i18n-label]')) node.setAttribute('aria-label', t(node.dataset.i18nLabel ?? ''));
  $('#add').replaceChildren(icon('add'), el('span', { textContent: t('header.add') }));
}

function toggleDue() {
  ui.filters.due = !ui.filters.due;
  render();
}

ui.refresh = render;
ui.changeLanguage = (code) => {
  setLanguage(code);
  tried(() => storage.setItem(LANGUAGE_KEY, code));
  translatePage();
  render();
};
ui.go = (view) => {
  if (view !== 'plan') ui.highlight = null;
  const leaves = INSIDE_SETTINGS.includes(ui.view) && !INSIDE_SETTINGS.includes(view);
  show(view);
  if (leaving) return; // recorded once the browser has gone back
  if (leaves) {
    leaving = true;
    history.back();
  } else record();
};

// The "back" gesture of the phone leaves the screens inside the settings, not the app. They have an entry of their own in the
// browser's history, which is removed when they are left through a tab.
let leaving = false;
function record() {
  if (INSIDE_SETTINGS.includes(ui.view)) history.pushState({ view: ui.view }, '');
  else history.replaceState({ view: ui.view }, '');
}

/** @param {string} view */
function show(view) {
  ui.view = view;
  render();
  scrollTo(0, 0);
  const target = $('.slot.target');
  target?.scrollIntoView({ block: 'center' });
  target?.focus({ preventScroll: true });
}

for (const tab of $$('nav button')) {
  const view = tab.dataset.view ?? 'plan';
  tab.prepend(icon(view));
  tab.onclick = () => ui.go(view);
}
$('#back').append(icon('back'));
$('#back').onclick = () => history.back();
addEventListener('popstate', (e) => {
  if (leaving) {
    leaving = false;
    record();
    return;
  }
  closeDialog();
  show(e.state?.view ?? 'plan');
});
$('#search-field').prepend(icon('search'));
$('#cellar').onclick = openCellars;
$('#open-filters').onclick = openFilters;
$('#add').onclick = () => (ui.view === 'wishes' ? openWishForm(null) : ui.view === 'history' ? openOutside(null) : openForm(null));
$('#due-count').onclick = toggleDue;
$('#cancel-move').onclick = () => { ui.moving = null; render(); };
$('#search').oninput = () => { filtersShown().query = $('#search').value; render(); };
$('#sync').onclick = () => {
  if (mustUpdate()) {
    ask(t('sync.confirmReload', errorText(store.problem ?? syncer.error)), t('sync.reload'), () => location.reload());
    return;
  }
  if (store.blocked || syncer.error) openMessage(errorText(store.blocked ? store.problem : syncer.error));
  syncer.run();
};
// A tap beside a dialog closes it, except a form: what has been typed would be lost.
$('dialog').onclick = (/** @type {MouseEvent} */ e) => {
  if (e.target === $('dialog') && !$('dialog form')) closeDialog();
};
$('dialog').addEventListener('close', () => tellProblem()); // what had to wait for the end of a form
addEventListener('online', () => syncer.schedule());
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncer.schedule(); });
// Reload the data when another tab has changed it.
addEventListener('storage', (e) => { if (store.isSavedUnder(e.key)) store.reload(); });

// An open dialog is about the cellar on screen. If synchronization removes that cellar, nothing may be applied to the next one.
let shown = store.current;
store.subscribe(() => {
  const removed = !store.ids().includes(shown);
  if (shown !== store.current && $('dialog').open) {
    closeDialog();
    if (removed) toast(t('cellar.removed'));
  }
  shown = store.current;
  render();
  tellProblem();
});
syncer.subscribe(renderSync);

// What is wrong with the data read on this device is said once: when the app opens, or when another cellar is chosen. The data is read
// again whenever another tab changes it: the same problem is not said again, and a form being filled in is never replaced.
let told = '';
function tellProblem() {
  const problem = store.problem ? `${codeOf(store.problem)} ${store.current}` : '';
  if (problem === told || (problem && $('dialog').open && $('dialog form'))) return;
  told = problem;
  if (store.problem) openMessage(errorText(store.problem));
}

const savedLanguage = storage.getItem(LANGUAGE_KEY);
setLanguage(savedLanguage && isLanguage(savedLanguage) ? savedLanguage : preferredLanguage(navigator.languages));
$('#version').textContent = `Version ${VERSION}`;
history.replaceState({ view: ui.view }, '');
translatePage();
render();
tellProblem();
syncer.schedule();
// The keyboard of an iPhone covers the page instead of resizing it: the open dialog is told what remains visible.
function followKeyboard() {
  const view = window.visualViewport;
  if (!view || view.scale > 1.01) return; // zoomed in: what is hidden is not the keyboard
  const { style } = document.documentElement;
  style.setProperty('--visible', `${view.height}px`);
  style.setProperty('--keyboard', `${Math.max(0, Math.round(window.innerHeight - view.height - view.offsetTop))}px`);
}
window.visualViewport?.addEventListener('resize', () => {
  followKeyboard();
  const field = document.activeElement;
  if (field?.closest('dialog form')) field.scrollIntoView({ block: 'nearest' });
});
window.visualViewport?.addEventListener('scroll', followKeyboard);

navigator.serviceWorker?.register('sw.js');
navigator.storage?.persist?.();

// Erases from this device the photos that no cellar uses any more. If something could not be read, now or before, nothing is erased:
// its copy may name photos that are nowhere else.
async function tidyAlbum() {
  const kept = await album.ids();
  if (store.problem || storage.keys().some((key) => key.endsWith('-illisible'))) return;
  const used = new Set(store.ids().flatMap((id) => [...usedPhotos(store.stateOf(id))]));
  for (const id of kept) if (!used.has(id)) await album.remove(id);
}
tidyAlbum().catch(() => {}); // tried again next time
