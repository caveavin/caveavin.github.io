// Small helpers to build the page.
/**
 * An element that is always present, such as those of index.html.
 * @param {string} selector
 * @returns {any}
 */
export const $ = (selector) => document.querySelector(selector);

/**
 * @param {string} selector
 * @returns {NodeListOf<HTMLElement>}
 */
export const $$ = (selector) => document.querySelectorAll(selector);

/**
 * Drops the empty items of a list, for elements shown under a condition.
 * @template T
 * @param {(T | false | null | undefined | "")[]} items
 * @returns {T[]}
 */
export const compact = (items) => /** @type {T[]} */ (items.filter(Boolean));

// Creates an element. User input always goes through textContent, never innerHTML.
/**
 * @template {keyof HTMLElementTagNameMap} T
 * @param {T} tag
 * @param {ElementProperties} props
 * @param {...(Node | string | false | null | undefined | "")} children
 * @returns {HTMLElementTagNameMap[T]}
 */
export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...compact(children));
  return node;
}

// A drawing on a 24 x 24 grid. It is decorative: the text next to it says the same.
/** @param {string} path */
export function svg(path) {
  const space = 'http://www.w3.org/2000/svg';
  const node = document.createElementNS(space, 'svg');
  node.setAttribute('viewBox', '0 0 24 24');
  node.setAttribute('aria-hidden', 'true');
  const line = document.createElementNS(space, 'path');
  line.setAttribute('d', path);
  node.append(line);
  return node;
}

/**
 * @param {string} text
 * @param {() => void} onclick
 * @param {string} className
 */
export const button = (text, onclick, className = '') => el('button', { type: 'button', textContent: text, onclick, className });

// Gives a part of the page the colors of a kind of wine, or with '' those of what is around it.
/**
 * @param {HTMLElement} node
 * @param {string} color
 */
export const paint = (node, color) => { node.dataset.color = color; };

/** @param {...Node} content */
export function showDialog(...content) {
  const dialog = $('dialog');
  if (!dialog.open) paint(dialog, ''); // a question asked from the sheet of a wine keeps its color
  dialog.replaceChildren(el('div', { className: 'sheet' }, ...content));
  // What a screen reader announces: the title, or the question.
  dialog.setAttribute('aria-label', dialog.querySelector('h2, .message')?.textContent ?? '');
  if (!dialog.open) dialog.showModal();
}

export const closeDialog = () => $('dialog').close();

// A short message at the bottom of the screen, above the open dialog if there is one.
/** @type {ReturnType<typeof setTimeout> | undefined} */
let hiding;
/** @param {string} text */
export function toast(text) {
  $('#toast')?.remove();
  clearTimeout(hiding);
  const node = el('button', { type: 'button', id: 'toast', textContent: text, onclick: () => node.remove() });
  node.setAttribute('role', 'alert');
  const dialog = $('dialog');
  (dialog.open ? dialog : document.body).append(node);
  hiding = setTimeout(() => node.remove(), 8000);
}
