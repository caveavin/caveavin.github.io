// Starts the app: language, redrawing and events.
import { cellarLabel, colorOptions, errorText, formatTime, label, store, syncer, ui } from './context.js';
import { openForm } from './dialogs.js';
import { $, $$, el } from './dom.js';
import { codeOf } from './errors.js';
import { isLanguage, language, preferredLanguage, setLanguage, t } from './i18n.js';
import { stock } from './model.js';
import { VERSION } from './version.js';
import { views } from './views.js';

const LANGUAGE_KEY = 'cave-a-vin-language'; // on this device only: each person chooses their own

function renderCellars() {
  const cellars = store.cellars();
  const select = $('#cellar');
  select.hidden = cellars.length < 2;
  select.replaceChildren(...cellars.map((c) => el('option', { value: c.id, textContent: cellarLabel(c.name) })));
  select.value = store.current;
}

function render() {
  renderCellars();
  const bottles = stock(store.state);
  const moving = bottles.find((b) => b.id === ui.moving);
  if (!moving) ui.moving = null; // drunk or deleted on the other phone
  $('#count').textContent = t('header.count', bottles.length);
  for (const tab of $$('nav button')) tab.classList.toggle('active', tab.dataset.view === ui.view);
  $('#filters').hidden = !['plan', 'list'].includes(ui.view);
  $('#moving').hidden = !moving;
  if (moving) $('#moving-text').textContent = t('plan.moving', label(moving));
  const main = $('main');
  const scroll = main.querySelector('.shelves')?.scrollLeft ?? 0;
  main.replaceChildren(...views[ui.view]());
  const shelves = main.querySelector('.shelves');
  if (shelves) shelves.scrollLeft = scroll;
  renderSync();
}

const mustUpdate = () => store.blocked || codeOf(syncer.error) === 'newerShared';

function renderSync() {
  const node = $('#sync');
  node.hidden = !syncer.config && !store.blocked;
  if (syncer.running) node.textContent = t('sync.running');
  else if (mustUpdate()) node.textContent = t('sync.update');
  else if (syncer.error) node.textContent = codeOf(syncer.error) === 'unreachable' ? t('sync.offline') : t('sync.failed');
  else node.textContent = syncer.last ? t('sync.done', formatTime(syncer.last)) : t('sync.now');
}

// Translates the fixed parts of index.html, marked with data-i18n attributes.
function translatePage() {
  document.documentElement.lang = language();
  document.title = t('app.name');
  for (const node of $$('[data-i18n]')) node.textContent = t(node.dataset.i18n ?? '');
  for (const node of $$('[data-i18n-label]')) node.setAttribute('aria-label', t(node.dataset.i18nLabel ?? ''));
  $('#search').placeholder = t('filter.search');
  $('#color').replaceChildren(el('option', { value: '', textContent: t('filter.allColors') }), ...colorOptions());
  $('#color').value = ui.filters.color;
}

ui.refresh = render;
ui.changeLanguage = (code) => {
  setLanguage(code);
  localStorage.setItem(LANGUAGE_KEY, code);
  translatePage();
  render();
};

for (const tab of $$('nav button')) tab.onclick = () => { ui.view = tab.dataset.view ?? 'plan'; render(); };
$('#cellar').onchange = () => {
  store.select($('#cellar').value);
  syncer.schedule();
};
$('#add').onclick = () => openForm(null);
$('#cancel-move').onclick = () => { ui.moving = null; render(); };
$('#search').oninput = () => { ui.filters.query = $('#search').value; render(); };
$('#color').onchange = () => { ui.filters.color = $('#color').value; render(); };
$('#due').onchange = () => { ui.filters.due = $('#due').checked; render(); };
$('#sync').onclick = () => {
  if (mustUpdate()) {
    if (confirm(t('sync.confirmReload', errorText(store.problem ?? syncer.error)))) location.reload();
    return;
  }
  if (syncer.error) alert(errorText(syncer.error));
  syncer.run();
};
addEventListener('online', () => syncer.schedule());
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncer.schedule(); });
// Reload the data when another tab has changed it.
addEventListener('storage', (e) => { if (store.isSavedUnder(e.key)) store.reload(); });

store.subscribe(render);
syncer.subscribe(renderSync);

const savedLanguage = localStorage.getItem(LANGUAGE_KEY);
setLanguage(savedLanguage && isLanguage(savedLanguage) ? savedLanguage : preferredLanguage(navigator.languages));
$('#version').textContent = `Version ${VERSION}`;
translatePage();
render();
if (store.problem) alert(errorText(store.problem));
syncer.schedule();
navigator.serviceWorker?.register('sw.js');
navigator.storage?.persist?.();
