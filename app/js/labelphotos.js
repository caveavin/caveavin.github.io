// Taking and choosing the photos of the labels, in a form or for a wine already there.

import { icon } from './components.js';
import { album, errorText, store } from './context.js';
import { addLines, holdsText, textArea } from './darklabel.js';
import { readAlcohol, readSize, saysMore, withFigures } from './details.js';
import { button, el } from './dom.js';
import { t } from './i18n.js';
import { mend } from './label.js';
import * as cave from './model.js';
import { flatten, flattenDark, picture, readPhoto, reduce } from './photo.js';
import { photoOf } from './records.js';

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
  /** @type {{ file: File, found: PhotoArea | null, whole: Awaited<ReturnType<typeof option>>, touched: boolean, better: Promise<ArrayBuffer | null>, end: (better: ArrayBuffer | null) => void } | null} */
  let offered = null;
  const node = el('div', { className: 'photos choice', hidden: true });
  /**
   * @param {ArrayBuffer} bytes
   * @param {string} text
   */
  const option = async (bytes, text) => {
    const shown = el('span', { className: 'photo' }, await picture(bytes));
    const kept = { bytes };
    const choose = () => {
      chosen = kept;
      for (const other of node.children) other.setAttribute('aria-pressed', String(other === tile));
    };
    const name = el('small', { textContent: text });
    const tile = el('button', { type: 'button', onclick: () => { choose(); if (offered && node.children.length > 1) offered.touched = true; } }, shown, name);
    const replace = async (/** @type {ArrayBuffer} */ better) => {
      shown.replaceChildren(await picture(better));
      kept.bytes = better;
    };
    return { tile, name, kept, choose, replace };
  };
  return {
    node,
    read: () => chosen.bytes,
    // What replaces the photo if it is saved before the search of a dark label is over: the label, or null if it is not found.
    later: () => (offered && !offered.touched ? offered.better : null),
    // Returns the label if it was found: then, there is a choice. The node is left for the caller to show. "turn" replaces the label of a
    // lying bottle once it is upright, and returns its text. It is long: the photo can be saved meanwhile.
    offer: async (/** @type {File} */ file) => {
      node.hidden = true;
      offered = null;
      const whole = await reduce(file);
      const found = await flatten(file).catch(() => null);
      const options = await Promise.all(found ? [option(found.photo, t('photo.flat')), option(whole, t('photo.whole'))] : [option(whole, t('photo.searching'))]);
      node.replaceChildren(...options.map(({ tile }) => tile));
      options[0].choose();
      let end = /** @type {(better: ArrayBuffer | null) => void} */ (() => {});
      const better = /** @type {Promise<ArrayBuffer | null>} */ (new Promise((resolve) => { end = resolve; }));
      offered = { file, found: found?.area ?? null, whole: options[options.length - 1], touched: false, better, end };
      if (!found) return null;
      const { photo, turn } = found;
      return { photo, turn: turn && (async () => {
        const upright = await turn().catch(() => null); // without the reader, for example offline, it stays lying
        if (upright) await options[0].replace(upright.photo);
        return upright;
      }) };
    },
    // Once the whole photo is read, its text tells whether the label was missed. A dark label is then looked for around it, or else the
    // photo is cropped, or kept whole if there is too little text. What the person chose meanwhile stays chosen. Returns the new picture.
    again: async (/** @type {LabelLine[]} */ lines) => {
      const mine = offered;
      if (!mine) return null;
      if (mine.found && holdsText(lines, mine.found)) {
        mine.end(null);
        return null;
      }
      const flat = await flattenDark(mine.file, lines).catch(() => null), area = flat ? null : textArea(lines);
      const photo = flat ?? (area && await reduce(mine.file, area).catch(() => null));
      mine.end(photo);
      if (offered !== mine) return null; // another photo was taken
      if (!photo) {
        if (!mine.found) mine.whole.name.textContent = t('photo.onlyWhole');
        if (!mine.touched) mine.whole.choose();
        return null;
      }
      const [better, whole] = await Promise.all([option(photo, flat ? t('photo.flat') : t('photo.cropped')), option(mine.whole.kept.bytes, t('photo.whole'))]);
      if (offered !== mine) return null;
      if (!mine.touched || chosen === mine.whole.kept) {
        node.replaceChildren(better.tile, whole.tile);
        (mine.touched ? whole : better).choose();
      }
      return { photo, flat: Boolean(flat) };
    },
  };
}

// Filled in once the photo is read on this device, or received from another one.
/** @param {string} file */
function showPhoto(file) {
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

/** @type {Set<() => void>} */
const followers = new Set(); // the photos of the wines on the screen
store.subscribe(() => followers.forEach((follow) => follow()));

// The photo of a side of the label, or a place to add one. It follows the changes of the wine: its photo can be saved, or replaced by the
// label found in it, just after the screen of the wine was opened.
/**
 * @param {string} wineId
 * @param {string} side
 */
export function sidePhoto(wineId, side) {
  let file = photoOf(store.state, wineId, side);
  const draw = () => (file ? showPhoto(file) : el('span', { className: 'photo' }, icon('add')));
  let node = draw();
  const follow = () => {
    if (!node.isConnected) return void followers.delete(follow);
    const now = photoOf(store.state, wineId, side);
    if (now === file) return;
    file = now;
    const next = draw();
    node.replaceWith(next);
    node = next;
  };
  followers.add(follow);
  return node;
}

// Reads the whole photo. If this fails, the label is not looked for any more, and the choice says so.
/**
 * @param {File} whole
 * @param {ReturnType<typeof photoChoice>} choice
 */
async function readWhole(whole, choice) {
  try {
    return await readPhoto(whole);
  } catch (error) {
    await choice.again([]);
    throw error;
  }
}

/** @param {BlobPart} photo */
export const readBack = async (photo) => mend(await readPhoto(new Blob([photo])));

// The text of a back label is small: once the label is alone in the picture, it is read better. The whole photo is read if there is no
// such picture, or if it says nothing: on a dark label, only a small sticker may have been cut out.
/**
 * @param {File} whole
 * @param {BlobPart | null} alone
 * @param {ReturnType<typeof photoChoice>} choice
 */
async function readNewBack(whole, alone, choice) {
  const first = alone ? await readBack(alone) : [];
  if (saysMore(first)) return first;
  const read = await readWhole(whole, choice);
  const lines = withFigures(mend(read), first);
  const better = await choice.again(read);
  if (!better || (readAlcohol(lines) !== null && readSize(lines) !== null)) return lines;
  // The rest is known already: it only looks for the small print, and a failure must not lose the first reading.
  return withFigures(lines, await readBack(better.photo).catch(() => []));
}

// The front label is read on the whole photo. A dark one that was flattened is read again, for what was missed.
/**
 * @param {File} whole
 * @param {ReturnType<typeof photoChoice>} choice
 */
export async function readFront(whole, choice) {
  const lines = await readWhole(whole, choice), better = await choice.again(lines);
  return better?.flat ? addLines(lines, await readPhoto(new Blob([better.photo])).catch(() => [])) : lines;
}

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
    const lines = await readNewBack(file, upright?.photo ?? flat?.photo ?? null, choice);
    if (part.isConnected) say(turn === mine ? use(lines) : '');
  });
  const part = el('fieldset', { hidden: true }, el('legend', { textContent: t('photo.back') }), buttons, choice.node,
    button(t('photo.withoutBack'), () => open(false), 'quiet wide'));
  return {
    node: el('div', { className: 'back', hidden: true }, add, part),
    read: () => (choice.node.hidden ? null : choice.read()),
    later: choice.later,
  };
}

// The photo is kept first: the cellar never names a photo that could not be kept.
/**
 * @param {string} cellar
 * @param {string} wineId
 * @param {string} side
 * @param {ArrayBuffer} bytes
 * @param {Promise<ArrayBuffer | null> | null} [later] what replaces it once ready, unless the photo was changed or deleted meanwhile
 */
export async function savePhoto(cellar, wineId, side, bytes, later = null) {
  const file = await album.add(bytes);
  store.changeIn(cellar, (state) => cave.setPhoto(state, wineId, side, file));
  later?.then(async (better) => {
    if (better && better !== bytes && photoOf(store.stateOf(cellar), wineId, side) === file) await savePhoto(cellar, wineId, side, better);
  }).catch(() => {}); // the first photo stays
}
