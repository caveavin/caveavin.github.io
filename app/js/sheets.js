// What every dialog is made of: its title, its buttons, a question, a message, a list of details.

import { $, button, closeDialog, el, paint, showDialog } from './dom.js';
import { t } from './i18n.js';

// A dialog about a wine, in its color.
/**
 * @param {{ color: string }} wine
 * @param {...Node} content
 */
export function showSheet({ color }, ...content) {
  showDialog(...content);
  paint($('dialog'), color);
}

export const heading = (/** @type {string} */ title, /** @type {string} */ detail = '') => el('hgroup', {}, el('h2', { textContent: title }), detail && el('p', { textContent: detail }));

export const actions = (/** @type {string} */ confirm) => el('div', { className: 'actions' }, button(t('common.cancel'), closeDialog, 'quiet'), el('button', { textContent: confirm, className: 'primary' }));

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

/** @param {[string, unknown][]} rows those without a value are left out */
export const terms = (rows) => el('dl', {}, ...rows.filter(([, value]) => value)
  .map(([term, value]) => el('div', {}, el('dt', { textContent: term }), el('dd', { textContent: value }))));
