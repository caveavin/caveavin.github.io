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

/**
 * @param {string} text
 * @param {() => void} onclick
 * @param {string} className
 */
export const button = (text, onclick, className = '') => el('button', { type: 'button', textContent: text, onclick, className });

/** @param {...Node} content */
export function showDialog(...content) {
  const dialog = $('dialog');
  dialog.replaceChildren(...content);
  if (!dialog.open) dialog.showModal();
}

export const closeDialog = () => $('dialog').close();
