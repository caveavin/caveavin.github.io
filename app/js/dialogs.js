// Dialogs: bottle record, forms and synchronization settings.
import { attempt, colorOptions, formatPrice, label, place, store, syncer, ui } from './context.js';
import { button, closeDialog, el, showDialog } from './dom.js';
import { t } from './i18n.js';
import * as cave from './model.js';
import { isRepo } from './sync.js';

/** @param {Bottle} bottle */
export function openBottle(bottle) {
  const rows = [
    [t('bottle.location'), place(bottle.position)],
    [t('bottle.color'), t(`color.${bottle.color}`)],
    [t('bottle.producer'), bottle.producer],
    [t('bottle.appellation'), bottle.appellation],
    [t('bottle.price'), bottle.price != null && formatPrice(bottle.price)],
    [t('bottle.window'), (bottle.drinkFrom || bottle.drinkTo) && `${bottle.drinkFrom ?? '…'} – ${bottle.drinkTo ?? '…'}`],
    [t('bottle.notes'), bottle.notes],
  ].filter(([, value]) => value);
  showDialog(
    el('h2', { textContent: label(bottle) }),
    el('dl', {}, ...rows.flatMap(([term, value]) => [el('dt', { textContent: term }), el('dd', { textContent: value })])),
    el('div', { className: 'actions' },
      button(t('bottle.drink'), () => openDrink(bottle), 'primary'),
      button(t('bottle.move'), () => { ui.moving = bottle.id; ui.view = 'plan'; closeDialog(); ui.refresh(); }),
      bottle.position && button(t('bottle.unplace'), () => { closeDialog(); attempt((state) => cave.moveBottle(state, bottle.id, null)); }),
      button(t('common.edit'), () => openForm(bottle)),
      button(t('common.delete'), () => {
        if (confirm(t('bottle.confirmDelete'))) { closeDialog(); attempt((state) => cave.deleteBottle(state, bottle.id)); }
      }, 'danger'),
      button(t('common.close'), closeDialog)),
  );
}

/** @param {Bottle} bottle */
function openDrink(bottle) {
  const rating = el('select', { name: 'rating' }, el('option', { value: '', textContent: t('drink.noRating') }),
    ...[1, 2, 3, 4, 5].map((n) => el('option', { value: n, textContent: '★'.repeat(n) })));
  const comment = el('textarea', { rows: 3 });
  const form = el('form', {
    onsubmit: (e) => {
      e.preventDefault();
      if (attempt((state) => cave.drinkBottle(state, bottle.id, Number(rating.value), comment.value))) closeDialog();
    },
  },
  el('h2', { textContent: label(bottle) }),
  el('label', { textContent: t('drink.rating') }, rating),
  el('label', { textContent: t('drink.comment') }, comment),
  el('div', { className: 'actions' }, el('button', { textContent: t('drink.confirm'), className: 'primary' }), button(t('common.cancel'), closeDialog)));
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
  const input = (name, text, type = 'text', extra = {}) => el('label', { textContent: text },
    el('input', { name, type, value: current[name] ?? '', ...extra }));
  const color = el('select', { name: 'color' }, ...colorOptions());
  color.value = bottle?.color ?? 'rouge';
  const year = { min: 1800, max: 2200 };
  const loose = !bottle && position ? cave.unplaced(store.state) : [];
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
  el('h2', { textContent: bottle ? t('common.edit') : position ? t('form.addAt', place(position)) : t('form.addUnplaced') }),
  loose.length ? el('label', { textContent: t('form.existing') }, el('select', {
    onchange: (e) => { if (attempt((state) => cave.moveBottle(state, e.target.value, position))) closeDialog(); },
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

export function openSyncForm() {
  const repo = el('input', { value: syncer.config?.repo ?? '', placeholder: t('sync.repoPlaceholder'), required: true, autocapitalize: 'none', autocomplete: 'off', spellcheck: false });
  const token = el('input', { type: 'password', required: true, autocomplete: 'off' });
  showDialog(el('form', {
    onsubmit: (e) => {
      e.preventDefault();
      const config = { repo: repo.value.trim(), token: token.value.trim() };
      if (!isRepo(config.repo)) { alert(t('error.repoFormat')); return; }
      closeDialog();
      syncer.configure(config);
      ui.refresh();
    },
  },
  el('h2', { textContent: t('sync.title') }),
  el('label', { textContent: t('sync.repoInput') }, repo),
  el('label', { textContent: t('sync.tokenInput') }, token),
  el('p', { textContent: t('sync.tokenHelp') }),
  el('div', { className: 'actions' }, el('button', { textContent: t('common.save'), className: 'primary' }), button(t('common.cancel'), closeDialog))));
}
