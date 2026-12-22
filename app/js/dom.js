// Small helpers to build the page.
export const $ = (selector) => document.querySelector(selector);

// Creates an element. User input always goes through textContent, never innerHTML.
export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(Boolean));
  return node;
}

export const button = (text, onclick, className = '') => el('button', { type: 'button', textContent: text, onclick, className });

export function showDialog(...content) {
  const dialog = $('dialog');
  dialog.replaceChildren(...content);
  if (!dialog.open) dialog.showModal();
}

export const closeDialog = () => $('dialog').close();
