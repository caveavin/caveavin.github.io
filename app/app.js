import * as cave from './model.js';
import { isRepo, synchronize } from './sync.js';
import { VERSION } from './version.js';

const KEY = 'cave-a-vin';
const PROJECT = 'https://github.com/godpo6/cave-a-vin';
const SYNC_KEY = 'cave-a-vin-synchro'; // repository and token, on this device only
const CAPACITY = 8; // slots per level on a new shelf
const $ = (selector) => document.querySelector(selector);

// Creates an element. User input always goes through textContent, never innerHTML.
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(Boolean));
  return node;
}
const button = (text, onclick, className = '') => el('button', { type: 'button', textContent: text, onclick, className });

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
    alert('Les données enregistrées sont illisibles. Une copie a été conservée ; une cave vide est affichée.');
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
  const time = sync.last?.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  if (sync.running) node.textContent = 'Synchronisation…';
  else if (blocked || sync.error?.newer) node.textContent = "⚠ Mettre l'application à jour";
  else if (sync.error) node.textContent = sync.error.offline ? 'Hors ligne' : '⚠ Synchro en échec';
  else node.textContent = time ? `Synchronisé à ${time}` : 'Synchroniser';
}

const label = (b) => [b.name, b.vintage].filter(Boolean).join(' ');
const filtering = () => filters.query || filters.color || filters.due;
const found = (b) => cave.matches(b, filters.query, filters.color, filters.due);

function render() {
  const bottles = cave.stock(state);
  $('#count').textContent = `${bottles.length} bouteille${bottles.length > 1 ? 's' : ''}`;
  for (const tab of document.querySelectorAll('nav button')) tab.classList.toggle('active', tab.dataset.view === view);
  if (moving && !bottles.some((b) => b.id === moving)) moving = null; // drunk or deleted on the other phone
  $('#filters').hidden = !['plan', 'list'].includes(view);
  $('#moving').hidden = !moving;
  if (moving) {
    const bottle = state.bottles.find((b) => b.id === moving);
    $('#moving-text').textContent = `Touchez la destination de « ${label(bottle)} »`;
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
    const card = el('section', { className: 'shelf' }, el('h2', { textContent: `Étagère ${shelf.name}` }));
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
    loose.length ? el('section', {}, el('h2', { textContent: `Non rangées (${loose.length})` }), bottleList(loose.filter(found))) : null,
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
  node.title = bottle ? `${where} : ${label(bottle)}` : `${where} : libre`;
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
  if (!bottles.length) return el('p', { className: 'empty', textContent: 'Aucune bouteille.' });
  return el('ul', {}, ...bottles.map((b) => {
    const item = button('', () => openBottle(b), 'item');
    item.append(
      el('span', { className: `dot ${b.color}` }),
      el('span', {}, el('strong', { textContent: label(b) }),
        el('small', { textContent: [b.appellation, b.producer, cave.address(state, b.position), cave.isDue(b) && 'à boire'].filter(Boolean).join(' · ') })),
    );
    return el('li', {}, item);
  }));
}

function renderList() {
  const sorted = cave.stock(state).filter(found).sort((a, b) => a.name.localeCompare(b.name, 'fr') || (a.vintage ?? 0) - (b.vintage ?? 0));
  return [bottleList(sorted)];
}

function renderHistory() {
  const drunk = cave.history(state);
  if (!drunk.length) return [el('p', { className: 'empty', textContent: "Aucune bouteille bue pour l'instant." })];
  return [el('ul', {}, ...drunk.map((b) => el('li', { className: 'item' }, el('span', { className: `dot ${b.color}` }),
    el('span', {}, el('strong', { textContent: label(b) }),
      el('small', { textContent: [new Date(b.consumedAt).toLocaleDateString('fr-FR'), b.rating && '★'.repeat(b.rating), b.comment].filter(Boolean).join(' · ') })))))];
}

function renderSettings() {
  const shelfSettings = cave.shelves(state).map((shelf) => el('fieldset', {},
    el('legend', { textContent: `Étagère ${shelf.name}` }),
    ...shelf.levels.map((capacity, level) => el('label', { textContent: `Niveau ${level + 1}` },
      el('input', {
        type: 'number', min: 1, max: cave.MAX_CAPACITY, value: capacity,
        onchange: (e) => { if (!change(() => cave.resizeLevel(state, shelf.id, level, Number(e.target.value)))) render(); },
      }))),
    button("Supprimer l'étagère", () => {
      if (confirm(`Supprimer l'étagère ${shelf.name} ?`)) change(() => cave.removeShelf(state, shelf.id));
    }, 'danger'),
  ));
  const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: importBackup });
  return [
    ...shelfSettings,
    button('Ajouter une étagère', () => change(() => cave.addShelf(state, CAPACITY))),
    el('h2', { textContent: 'Synchronisation' }),
    el('p', { textContent: syncConfig() ? `Dépôt : ${syncConfig().repo}` : 'Partagez la cave entre plusieurs appareils au moyen d\'un dépôt GitHub privé.' }),
    button(syncConfig() ? 'Changer le dépôt ou le jeton' : 'Configurer', openSyncForm),
    syncConfig() && button('Arrêter la synchronisation', () => {
      if (!confirm('Arrêter la synchronisation et effacer le jeton de cet appareil ? La cave reste enregistrée ici.')) return;
      localStorage.removeItem(SYNC_KEY);
      Object.assign(sync, { error: null, last: null });
      renderSync();
      render();
    }, 'danger'),
    el('h2', { textContent: 'Sauvegarde' }),
    el('p', { textContent: "Une copie des données reste sur cet appareil. Exportez-la régulièrement : vider les données du navigateur les efface." }),
    button('Exporter la cave', exportBackup),
    button('Importer une sauvegarde', () => file.click()),
    file,
  ].filter(Boolean);
}

function renderAbout() {
  const link = (text, path) => el('li', {}, el('a', { href: PROJECT + path, target: '_blank', rel: 'noopener noreferrer', textContent: text }));
  return [
    el('h2', { textContent: 'Cave à vin' }),
    el('p', { textContent: `Version ${VERSION}. Application libre et gratuite pour organiser une cave à vin.` }),
    el('h2', { textContent: 'Licence' }),
    el('p', { textContent: '© 2026 Vivien Godard. Distribuée sous licence MIT : vous pouvez l\'utiliser, la modifier et la partager en conservant cette mention. Elle est fournie sans aucune garantie.' }),
    el('p', { textContent: 'L\'application n\'utilise aucune bibliothèque tierce.' }),
    el('h2', { textContent: 'Vos données' }),
    el('p', { textContent: 'Elles restent sur cet appareil. Si vous activez la synchronisation, elles sont aussi enregistrées dans le dépôt GitHub privé que vous avez choisi. L\'application ne contient ni publicité ni mesure d\'audience.' }),
    el('h2', { textContent: 'Assistance IA' }),
    el('p', { textContent: 'Le code est écrit en grande partie avec Claude Code et n\'a pas fait l\'objet d\'un audit de sécurité indépendant. L\'application elle-même n\'utilise aucune IA.' }),
    el('h2', { textContent: 'Liens' }),
    el('ul', {},
      link('Texte de la licence (en anglais)', '/blob/main/LICENSE'),
      link('Guide d\'utilisation (en anglais)', '/blob/main/docs/user-guide.md'),
      link('Nouveautés de chaque version', '/releases'),
      link('Code source', ''),
      link('Signaler un problème', '/issues')),
  ];
}

function openSyncForm() {
  const repo = el('input', { value: syncConfig()?.repo ?? '', placeholder: 'propriétaire/nom', required: true, autocapitalize: 'none', autocomplete: 'off', spellcheck: false });
  const token = el('input', { type: 'password', required: true, autocomplete: 'off' });
  showDialog(el('form', {
    onsubmit: (e) => {
      e.preventDefault();
      const config = { repo: repo.value.trim(), token: token.value.trim() };
      if (!isRepo(config.repo)) { alert('Indiquez le dépôt sous la forme propriétaire/nom.'); return; }
      localStorage.setItem(SYNC_KEY, JSON.stringify(config));
      closeDialog();
      render();
      runSync();
    },
  },
  el('h2', { textContent: 'Synchronisation' }),
  el('label', { textContent: 'Dépôt GitHub privé' }, repo),
  el('label', { textContent: 'Jeton limité à ce dépôt' }, token),
  el('p', { textContent: 'Le jeton reste sur cet appareil et n\'est envoyé qu\'à GitHub.' }),
  el('div', { className: 'actions' }, el('button', { textContent: 'Enregistrer', className: 'primary' }), button('Annuler', closeDialog))));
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
      if (confirm('Fusionner cette sauvegarde avec la cave synchronisée ? Les modifications les plus récentes sont conservées.')) {
        change(() => { state = cave.merge(data, state); });
      }
    } else if (confirm('Remplacer toute la cave actuelle par cette sauvegarde ?')) change(() => { state = data; });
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
    ['Emplacement', cave.address(state, bottle.position)],
    ['Couleur', cave.COLORS[bottle.color]],
    ['Domaine', bottle.producer],
    ['Appellation', bottle.appellation],
    ['Prix', bottle.price != null && `${bottle.price} €`],
    ['À boire', (bottle.drinkFrom || bottle.drinkTo) && `${bottle.drinkFrom ?? '…'} – ${bottle.drinkTo ?? '…'}`],
    ['Notes', bottle.notes],
  ].filter(([, value]) => value);
  showDialog(
    el('h2', { textContent: label(bottle) }),
    el('dl', {}, ...rows.flatMap(([term, value]) => [el('dt', { textContent: term }), el('dd', { textContent: value })])),
    el('div', { className: 'actions' },
      button("J'ai bu cette bouteille", () => openDrink(bottle), 'primary'),
      button('Déplacer', () => { moving = bottle.id; view = 'plan'; closeDialog(); render(); }),
      bottle.position && button('Sortir du plan', () => { closeDialog(); change(() => cave.moveBottle(state, bottle.id, null)); }),
      button('Modifier', () => openForm(bottle)),
      button('Supprimer', () => {
        if (confirm('Supprimer cette fiche sans la compter comme bue ?')) { closeDialog(); change(() => cave.deleteBottle(state, bottle.id)); }
      }, 'danger'),
      button('Fermer', closeDialog)),
  );
}

function openDrink(bottle) {
  const rating = el('select', { name: 'rating' }, el('option', { value: '', textContent: 'Sans note' }),
    ...[1, 2, 3, 4, 5].map((n) => el('option', { value: n, textContent: '★'.repeat(n) })));
  const comment = el('textarea', { rows: 3 });
  const form = el('form', {
    onsubmit: (e) => {
      e.preventDefault();
      if (change(() => cave.drinkBottle(state, bottle.id, Number(rating.value), comment.value))) closeDialog();
    },
  },
  el('h2', { textContent: label(bottle) }),
  el('label', { textContent: 'Note' }, rating),
  el('label', { textContent: 'Impressions' }, comment),
  el('div', { className: 'actions' }, el('button', { textContent: 'Valider', className: 'primary' }), button('Annuler', closeDialog)));
  showDialog(form);
}

function openForm(bottle, position = null) {
  const input = (name, text, type = 'text', extra = {}) => el('label', { textContent: text },
    el('input', { name, type, value: bottle?.[name] ?? '', ...extra }));
  const color = el('select', { name: 'color' }, ...Object.entries(cave.COLORS).map(([value, textContent]) => el('option', { value, textContent })));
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
  el('h2', { textContent: bottle ? 'Modifier' : `Ajouter ${position ? `en ${cave.address(state, position)}` : 'sans emplacement'}` }),
  loose.length ? el('label', { textContent: 'Ranger ici une bouteille existante' }, el('select', {
    onchange: (e) => { if (change(() => cave.moveBottle(state, e.target.value, position))) closeDialog(); },
  }, el('option', { value: '', textContent: 'Choisir…' }), ...loose.map((b) => el('option', { value: b.id, textContent: label(b) })))) : null,
  input('name', 'Nom du vin', 'text', { required: true }),
  el('label', { textContent: 'Couleur' }, color),
  input('vintage', 'Millésime', 'number', year),
  input('producer', 'Domaine'),
  input('appellation', 'Appellation'),
  bottle ? null : input('quantity', 'Quantité', 'number', { min: 1, max: 100, value: 1, required: true }),
  input('price', 'Prix (€)', 'number', { min: 0, step: '0.01' }),
  input('drinkFrom', 'À boire à partir de', 'number', year),
  input('drinkTo', 'À boire avant', 'number', year),
  el('label', { textContent: 'Notes' }, el('textarea', { name: 'notes', rows: 3, value: bottle?.notes ?? '' })),
  el('div', { className: 'actions' }, el('button', { textContent: 'Enregistrer', className: 'primary' }), button('Annuler', closeDialog)));
  showDialog(form);
}

for (const tab of document.querySelectorAll('nav button')) tab.onclick = () => { view = tab.dataset.view; render(); };
$('#add').onclick = () => openForm(null);
$('#cancel-move').onclick = () => { moving = null; render(); };
$('#search').oninput = (e) => { filters.query = e.target.value; render(); };
$('#color').append(...Object.entries(cave.COLORS).map(([value, textContent]) => el('option', { value, textContent })));
$('#color').onchange = (e) => { filters.color = e.target.value; render(); };
$('#due').onchange = (e) => { filters.due = e.target.checked; render(); };
$('#sync').onclick = () => {
  if (blocked || sync.error?.newer) {
    if (confirm(`${blocked ?? sync.error.message}\n\nRecharger l'application maintenant ?`)) location.reload();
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
render();
renderSync();
scheduleSync();
navigator.serviceWorker?.register('sw.js');
navigator.storage?.persist?.();
