// Taking and choosing the photos of the labels, in a form or for a wine already there.

import { album, errorText, store } from './context.js';
import { saysMore, withFigures } from './details.js';
import { button, el } from './dom.js';
import { t } from './i18n.js';
import { mend } from './label.js';
import * as cave from './model.js';
import { flatten, picture, readPhoto, reduce } from './photo.js';

// Two buttons, because a phone that offers to choose a photo does not always offer to take one.
/** @param {(file: File, say: (text: string) => void) => Promise<void>} work what to do with the photo. "say" shows how it goes */
export function photoButtons(work) {
  const status = el('p', { className: 'help' });
  status.setAttribute('role', 'status');
  /** @param {any} event */
  const read = async ({ target }) => {
    const [file] = target.files;
    target.value = ''; // so that the same photo can be chosen again
    if (!file) return;
    const say = (/** @type {string} */ text) => { status.textContent = text; };
    buttons.forEach((b) => { b.disabled = true; });
    say('');
    try {
      await work(file, say);
    } catch (error) {
      say(errorText(error));
    } finally {
      buttons.forEach((b) => { b.disabled = false; });
    }
  };
  const picker = () => el('input', { type: 'file', accept: 'image/*', hidden: true, onchange: read });
  const [camera, library] = [picker(), picker()];
  camera.setAttribute('capture', 'environment'); // opens the camera at the back of a phone. A computer asks for a file
  const buttons = [button(t('label.take'), () => camera.click(), 'tonal'), button(t('label.choose'), () => library.click(), 'tonal')];
  return el('div', {}, el('div', { className: 'pair' }, ...buttons), status, camera, library);
}

// The photo just taken, before it is saved: the label alone if it was found, and the whole photo. The one to be kept is marked.
export function photoChoice() {
  /** @type {{ bytes: ArrayBuffer }} */
  let chosen;
  const node = el('div', { className: 'photos choice', hidden: true });
  /**
   * @param {ArrayBuffer} bytes
   * @param {string} text
   */
  const option = async (bytes, text) => {
    const shown = el('span', { className: 'photo' }, await picture(bytes));
    const kept = { bytes };
    const tile = el('button', { type: 'button', onclick: () => {
      chosen = kept;
      for (const other of node.children) other.setAttribute('aria-pressed', String(other === tile));
    } }, shown, el('small', { textContent: text }));
    const replace = async (/** @type {ArrayBuffer} */ better) => {
      shown.replaceChildren(await picture(better));
      kept.bytes = better;
    };
    return { tile, replace };
  };
  return {
    node,
    read: () => chosen.bytes,
    // Returns the label if it was found: then, there is a choice. The node is left for the caller to show. "turn" replaces the label of a
    // lying bottle once it is upright, and returns its text. It is long: the photo can be saved meanwhile.
    offer: async (/** @type {File} */ file) => {
      node.hidden = true;
      const whole = await reduce(file);
      const found = await flatten(file).catch(() => null);
      const options = await Promise.all(found ? [option(found.photo, t('photo.flat')), option(whole, t('photo.whole'))] : [option(whole, t('photo.onlyWhole'))]);
      node.replaceChildren(...options.map(({ tile }) => tile));
      options[0].tile.click();
      if (!found) return null;
      const { photo, turn } = found;
      return { photo, turn: turn && (async () => {
        const upright = await turn().catch(() => null); // without the reader, for example offline, it stays lying
        if (upright) await options[0].replace(upright.photo);
        return upright;
      }) };
    },
  };
}

// Filled in once the photo is read on this device, or received from another one.
/** @param {string} file */
export function showPhoto(file) {
  const node = el('span', { className: 'photo' });
  const draw = async () => {
    const canvas = await album.get(file).then((bytes) => bytes && picture(bytes)).catch(() => null);
    node.replaceChildren(canvas || el('small', { textContent: t('photo.missing') }));
  };
  const forget = album.subscribe((id) => {
    if (!node.isConnected) forget();
    else if (id === file) draw();
  });
  draw();
  return node;
}

// The text of a back label is small: once the label is alone in the picture, it is read better.
/**
 * @param {BlobPart} photo
 * @param {File | null} [whole] read too if nothing is found: on a dark label, only a small sticker may have been cut out
 */
export const readBack = async (photo, whole = null) => {
  const lines = mend(await readPhoto(new Blob([photo])));
  return !whole || saysMore(lines) ? lines : withFigures(mend(await readPhoto(whole)), lines);
};

// Saving a form while one of its photos is being prepared would leave this photo out. Both can be prepared at the same time.
/**
 * @template T
 * @param {Element} part of the form
 * @param {() => Promise<T>} work
 */
export async function unsaved(part, work) {
  const save = /** @type {HTMLButtonElement | null | undefined} */ (part.closest('form')?.querySelector('.actions .primary'));
  const wait = (/** @type {number} */ change) => {
    if (!save) return;
    save.dataset.waiting = String(Number(save.dataset.waiting ?? 0) + change);
    save.disabled = save.dataset.waiting !== '0';
  };
  wait(1);
  try {
    return await work();
  } finally {
    wait(-1);
  }
}

// In the add form, the photo of the back label: only a button until it is asked for.
/** @param {(lines: LabelLine[]) => string} use what to do with its text, or with none. Returns what to say about it */
export function backPhoto(use) {
  const choice = photoChoice();
  let turn = 0; // to forget a photo that was removed while it was being read
  const open = (/** @type {boolean} */ opened) => {
    turn++;
    add.hidden = opened;
    part.hidden = !opened;
    choice.node.hidden = true;
    /** @type {HTMLElement} */ (buttons.querySelector('[role=status]')).textContent = ''; // it was about a photo that is no longer there
    use([]);
  };
  const add = button(t('photo.addBack'), () => open(true), 'tonal wide');
  const buttons = photoButtons(async (file, say) => {
    const mine = turn;
    use([]); // what the previous photo said
    say(t('label.reading'));
    const flat = await unsaved(buttons, () => choice.offer(file));
    choice.node.hidden = turn !== mine;
    // The photo is ready, and kept even if it cannot be read.
    const upright = await flat?.turn?.();
    const lines = await readBack(upright?.photo ?? flat?.photo ?? file, flat && file);
    if (part.isConnected) say(turn === mine ? use(lines) : '');
  });
  const part = el('fieldset', { hidden: true }, el('legend', { textContent: t('photo.back') }), buttons, choice.node,
    button(t('photo.withoutBack'), () => open(false), 'quiet wide'));
  return {
    node: el('div', { className: 'back', hidden: true }, add, part),
    read: () => (choice.node.hidden ? null : choice.read()),
  };
}

// The photo is kept first: the cellar never names a photo that could not be kept.
/**
 * @param {string} cellar
 * @param {string} wineId
 * @param {string} side
 * @param {ArrayBuffer} bytes
 */
export async function savePhoto(cellar, wineId, side, bytes) {
  const file = await album.add(bytes);
  store.changeIn(cellar, (state) => cave.setPhoto(state, wineId, side, file));
}
