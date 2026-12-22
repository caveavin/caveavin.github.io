// Bottom sheets: records, forms, choices and confirmations.
import { group, icon, iconButton, row } from './components.js';
import { attempt, cellarLabel, formatPrice, label, place, store, syncer, tried, ui } from './context.js';
import { button, closeDialog, compact, el, showDialog, toast } from './dom.js';
import { t } from './i18n.js';
import * as cave from './model.js';
import { isRepo } from './sync.js';

const heading = (/** @type {string} */ title, /** @type {string} */ detail = '') => el('hgroup', {}, el('h2', { textContent: title }), detail && el('p', { textContent: detail }));
const actions = (/** @type {string} */ confirm) => el('div', { className: 'actions' }, button(t('common.cancel'), closeDialog, 'quiet'), el('button', { textContent: confirm, className: 'primary' }));

// Asks before doing something. "action" runs only if the person confirms.
/**
 * @param {string} question
 * @param {string} confirm
 * @param {() => void} action
 * @param {string} className
 */
export function ask(question, confirm, action, className = 'primary') {
  showDialog(
    el('p', { className: 'message', textContent: question }),
    el('div', { className: 'actions' },
      button(t('common.cancel'), closeDialog, 'quiet'),
      button(confirm, () => { closeDialog(); action(); }, className)),
  );
}

/** @param {string} text */
export function openMessage(text) {
  showDialog(el('p', { className: 'message', textContent: text }), el('div', { className: 'actions' }, button(t('common.close'), closeDialog, 'primary')));
}

export function openCellars() {
  showDialog(
    heading(t('cellar.choose')),
    group(
      ...store.cellars().map(({ id, name }) => row('plan', cellarLabel(name), null, () => {
        closeDialog();
        if (id === store.current) return;
        store.select(id);
        syncer.schedule();
      }, { className: 'cellar', end: id === store.current ? 'check' : null })),
      row('add', t('cellar.new'), null, () => openCellarName('', (name) => {
        store.create(name);
        ui.go('plan');
        syncer.schedule();
      }), { end: null }),
    ),
  );
}

/**
 * @param {string} current
 * @param {(name: string) => void} save
 */
export function openCellarName(current, save) {
  const name = el('input', { name: 'cellar', value: current, required: true, maxLength: 40, autocomplete: 'off' });
  showDialog(el('form', {
    onsubmit: (e) => {
      e.preventDefault();
      if (tried(() => save(name.value))) closeDialog();
    },
  },
  heading(current ? t('cellar.rename') : t('cellar.new')),
  el('label', { className: 'field', textContent: t('cellar.namePrompt') }, name),
  actions(t('common.save'))));
}

/** @param {Bottle} bottle */
export function openBottle(bottle) {
  const rows = [
    [t('bottle.location'), place(bottle.position)],
    [t('bottle.color'), t(`color.${bottle.color}`)],
    [t('bottle.window'), (bottle.drinkFrom || bottle.drinkTo) && `${bottle.drinkFrom ?? '…'} – ${bottle.drinkTo ?? '…'}`],
    [t('bottle.price'), bottle.price != null && formatPrice(bottle.price)],
    [t('bottle.notes'), bottle.notes],
  ].filter(([, value]) => value);
  const { position } = bottle;
  showDialog(...compact([
    heading(label(bottle), [bottle.producer, bottle.appellation].filter(Boolean).join(' · ')),
    el('dl', {}, ...rows.map(([term, value]) => el('div', {}, el('dt', { textContent: term }), el('dd', { textContent: value })))),
    button(t('bottle.drink'), () => openDrink(bottle), 'primary wide'),
    position && ui.view !== 'plan' && button(t('plan.show'), () => { ui.highlight = bottle.id; closeDialog(); ui.go('plan'); }, 'tonal wide'),
    el('div', { className: 'tools' },
      iconButton('move', t('bottle.move'), () => { ui.moving = bottle.id; ui.highlight = null; closeDialog(); ui.go('plan'); }),
      position && iconButton('unplace', t('bottle.unplace'), () => { closeDialog(); attempt((state) => cave.moveBottle(state, bottle.id, null)); }),
      iconButton('edit', t('common.edit'), () => openForm(bottle)),
      iconButton('remove', t('common.delete'), () => ask(t('bottle.confirmDelete'), t('common.delete'),
        () => attempt((state) => cave.deleteBottle(state, bottle.id)), 'danger'), 'danger')),
  ]));
}

/** @param {Bottle} bottle */
function openDrink(bottle) {
  const comment = el('textarea', { rows: 3 });
  /** @param {number} n */
  const star = (n) => el('label', { className: 'star' },
    el('input', { type: 'radio', name: 'rating', value: n, ariaLabel: t('drink.stars', n) }), el('span', { textContent: '★' }));
  const form = el('form', {
    onsubmit: (e) => {
      e.preventDefault();
      const rating = Number(new FormData(form).get('rating'));
      if (attempt((state) => cave.drinkBottle(state, bottle.id, rating, comment.value))) closeDialog();
    },
  },
  heading(label(bottle)),
  el('fieldset', { className: 'rating' },
    el('legend', { textContent: t('drink.rating') }),
    el('label', { className: 'chip' }, el('input', { type: 'radio', name: 'rating', value: '', checked: true }), t('drink.noRating')),
    ...[1, 2, 3, 4, 5].map(star)),
  el('label', { className: 'field', textContent: t('drink.comment') }, comment),
  actions(t('drink.confirm')));
  showDialog(form);
}

/**
 * @param {Bottle | null} bottle
 * @param {Position | null} position
 */
export function openForm(bottle, position = null) {
  /** @type {Record<string, any>} */
  const current = bottle ?? {};
  /**
   * @param {string} name
   * @param {string} text
   * @param {string} type
   * @param {Record<string, any>} extra
   */
  const input = (name, text, type = 'text', extra = {}) => el('label', { className: 'field', textContent: text },
    el('input', { name, type, value: current[name] ?? '', autocomplete: 'off', ...extra }));
  const year = { min: 1800, max: 2200, inputMode: 'numeric' };
  const loose = !bottle && position ? cave.unplaced(store.state) : [];
  const more = el('details', { open: ['producer', 'appellation', 'price', 'drinkFrom', 'drinkTo', 'notes'].some((name) => current[name]) },
    el('summary', {}, el('span', { textContent: t('form.more') }), icon('down')),
    input('producer', t('bottle.producer')),
    input('appellation', t('bottle.appellation')),
    el('div', { className: 'pair' }, input('drinkFrom', t('bottle.drinkFrom'), 'number', year), input('drinkTo', t('bottle.drinkTo'), 'number', year)),
    input('price', t('bottle.priceInput'), 'number', { min: 0, step: '0.01', inputMode: 'decimal' }),
    el('label', { className: 'field', textContent: t('bottle.notes') }, el('textarea', { name: 'notes', rows: 3, value: bottle?.notes ?? '' })));
  const form = el('form', {
    onsubmit: (e) => {
      e.preventDefault();
      const fields = Object.fromEntries(new FormData(form));
      const ok = attempt((state) => (bottle
        ? cave.updateBottle(state, bottle.id, fields)
        : cave.addBottles(state, fields, Number(fields.quantity), position)));
      if (ok) closeDialog();
    },
  },
  heading(bottle ? t('common.edit') : position ? t('form.addAt', place(position)) : t('form.addUnplaced')),
  loose.length ? el('label', { className: 'field', textContent: t('form.existing') }, el('select', {
    onchange: (e) => { if (attempt((state) => cave.moveBottle(state, e.target.value, position))) closeDialog(); },
  }, el('option', { value: '', textContent: t('form.choose') }), ...loose.map((b) => el('option', { value: b.id, textContent: label(b) })))) : null,
  input('name', t('bottle.name'), 'text', { required: true, autofocus: true }),
  el('fieldset', { className: 'choices' },
    el('legend', { textContent: t('bottle.color') }),
    ...cave.COLORS.map((color) => el('label', { className: 'chip' },
      el('input', { type: 'radio', name: 'color', value: color, checked: color === (bottle?.color ?? 'rouge') }),
      el('span', { className: `dot ${color}` }), t(`color.${color}`)))),
  el('div', { className: 'pair' },
    input('vintage', t('bottle.vintage'), 'number', year),
    bottle ? null : input('quantity', t('bottle.quantity'), 'number', { min: 1, max: 100, value: 1, required: true, inputMode: 'numeric' })),
  more,
  actions(t('common.save')));
  // An invalid field must be visible for the browser to explain the problem.
  form.addEventListener('invalid', (e) => { if (more.contains(/** @type {Node} */ (e.target))) more.open = true; }, true);
  showDialog(form);
}

export function openSyncForm() {
  const repo = el('input', { value: syncer.config?.repo ?? '', placeholder: t('sync.repoPlaceholder'), required: true, autocapitalize: 'none', autocomplete: 'off', spellcheck: false });
  const token = el('input', { type: 'password', required: true, autocomplete: 'off' });
  showDialog(el('form', {
    onsubmit: (e) => {
      e.preventDefault();
      const config = { repo: repo.value.trim(), token: token.value.trim() };
      if (!isRepo(config.repo)) { toast(t('error.repoFormat')); return; }
      closeDialog();
      syncer.configure(config);
      ui.refresh();
    },
  },
  heading(t('sync.title'), t('sync.intro')),
  el('label', { className: 'field', textContent: t('sync.repoInput') }, repo),
  el('label', { className: 'field', textContent: t('sync.tokenInput') }, token),
  el('p', { className: 'help', textContent: t('sync.tokenHelp') }),
  actions(t('common.save'))));
}
