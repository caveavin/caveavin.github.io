// Choosing the grape varieties of a wine from a list.

import { icon } from './components.js';
import { store } from './context.js';
import { button, el } from './dom.js';
import { filterChoices } from './filters.js';
import { GRAPES } from './grapes.js';
import { t } from './i18n.js';
import * as records from './records.js';
import { compare, fold } from './text.js';

// A field above a list, which only shows what matches the text.
/**
 * @param {string} placeholder
 * @param {(typed: string) => { text: string, choose: () => void }[]} find what to offer, the best first. All of it for an empty text
 */
export function searchList(placeholder, find) {
  let shown = ''; // the last choice, if it stays in the field: it is not a search
  const search = el('input', { type: 'text', autocomplete: 'off', placeholder });
  const choices = el('div', { className: 'options', hidden: true });
  const offer = () => {
    choices.replaceChildren(...find(search.value === shown ? '' : search.value.trim().replace(/\s+/g, ' ')).map((option) => button(option.text, option.choose)));
    choices.hidden = !choices.children.length;
    choices.scrollTop = 0;
  };
  search.onfocus = () => { search.select(); offer(); };
  search.oninput = offer;
  // "Enter" chooses the first one instead of saving the wine.
  search.onkeydown = (/** @type {KeyboardEvent} */ e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (search.value.trim() && search.value !== shown) /** @type {HTMLElement | null} */ (choices.firstElementChild)?.click();
  };
  // A tap on a choice must not take the focus first: the list would close before the tap counts.
  choices.onmousedown = (/** @type {MouseEvent} */ e) => e.preventDefault();
  search.onblur = () => { choices.hidden = true; };
  const close = (value = '') => {
    search.value = shown = value;
    choices.hidden = true;
  };
  return { search, choices, close };
}

// The varieties of a wine, chosen one by one from a list, each with its percentage if it is known.
/** @param {{ grapes?: unknown }} wine */
export function grapePicker(wine) {
  const rows = el('div', { className: 'grapes' });
  let drawing = false;
  /** @returns {Grape[]} */
  const read = () => [...rows.children].map((line) => {
    const percent = /** @type {HTMLInputElement} */ (line.querySelector('input')).valueAsNumber;
    return { name: /** @type {HTMLElement} */ (line).dataset.name ?? '', percent: Number.isNaN(percent) ? null : percent };
  });
  /** @param {{ grapes?: unknown }} value */
  const show = (value) => {
    const grapes = records.grapesOf(value);
    drawing = true; // removing a field that has the focus takes it away, which must not draw the previous rows again
    rows.replaceChildren(...grapes.map(({ name, percent }) => {
      const line = el('div', {}, el('span', { textContent: name }),
        el('input', { type: 'number', min: 0, max: 100, step: 'any', inputMode: 'decimal', value: percent ?? '', ariaLabel: t('grapes.percent', name) }), '%',
        el('button', { type: 'button', ariaLabel: t('grapes.remove', name), onclick: () => show({ grapes: read().filter((grape) => grape.name !== name) }) }, icon('cross')));
      line.dataset.name = name;
      return line;
    }));
    drawing = false;
  };
  /** @param {string} name */
  const add = (name) => {
    show({ grapes: [...read(), { name, percent: null }] });
    list.close();
    // Next, its percentage.
    /** @type {HTMLElement | null | undefined} */ ([...rows.children].find((line) => /** @type {HTMLElement} */ (line).dataset.name === name)?.querySelector('input'))?.focus();
  };
  // What matches the text: first the names that start with it. An unknown name can be added as it is.
  const list = searchList(t('grapes.add'), (typed) => {
    const chosen = new Set(read().map(({ name }) => fold(name)));
    // Those of the cellar that are not in the usual list are offered too.
    const names = new Map([...filterChoices(store.state).grape.map(({ name }) => name), ...GRAPES].map((name) => [fold(name), name]));
    const wanted = fold(typed);
    const found = [...names].filter(([key]) => key.includes(wanted) && !chosen.has(key))
      .sort(([x], [y]) => Number(y.startsWith(wanted)) - Number(x.startsWith(wanted)) || compare(x, y)).map(([, name]) => name);
    const unknown = /\p{L}/u.test(typed) && !names.has(wanted) && !chosen.has(wanted);
    return [...found.map((name) => ({ text: name, choose: () => add(name) })), ...(unknown ? [{ text: t('grapes.other', typed), choose: () => add(typed) }] : [])];
  });
  // Sorted again once every percentage is typed: a row must not move under the finger.
  rows.addEventListener('focusout', ({ relatedTarget }) => { if (!drawing && !rows.contains(/** @type {Node | null} */ (relatedTarget)) && rows.isConnected) show({ grapes: read() }); });
  const node = el('fieldset', { name: 'grapes' }, el('legend', { textContent: t('bottle.grapes') }), rows, el('div', { className: 'field' }, list.search), list.choices);
  list.search.ariaLabel = t('grapes.add');
  show(wine);
  return { node, read, show };
}
