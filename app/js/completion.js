// What the labels of a wine fill in a form, and take back when another photo replaces them. What a person typed always wins.
import { missing, readDetails } from './details.js';
import { readLabel } from './label.js';
import { grapesOf } from './records.js';

/**
 * What is needed from the form. "value" gives the text of a field, and "fill" writes in several of them.
 * @typedef {object} WineForm
 * @property {(name: string) => string} value
 * @property {(values: Record<string, any>) => void} fill
 * @property {() => Grape[]} grapes
 * @property {(grapes: Grape[]) => void} showGrapes
 */

/** @param {WineForm} form */
export function createCompletion(form) {
  /** What identifies the wine, from the front label or a suggestion. @type {Map<string, { previous: string, value: string }>} */
  const identity = new Map();
  // The other details fill in what is empty. Another photo, or another vintage, takes them back first.
  const read = { front: /** @type {LabelLine[]} */ ([]), back: /** @type {LabelLine[]} */ ([]) };
  /** @type {Record<string, string>} what was filled in, to know whether it was changed by hand since */
  let completed = {};
  /** @type {Set<string>} what was corrected or erased by hand: only another photo fills it in again */
  const corrected = new Set();

  const value = (/** @type {string} */ name) => (name === 'grapes' ? JSON.stringify(form.grapes()) : form.value(name));
  const same = (/** @type {string} */ name) => value(name) === completed[name];
  const untouched = () => Object.keys(completed).filter((name) => (name.startsWith('drink') ? same('drinkFrom') && same('drinkTo') : same(name)));
  const number = (/** @type {string} */ name) => Number(form.value(name)) || null;

  // Fills in the details again from what was read. "undated": a duration was found, but not the vintage it is counted from.
  const complete = (/** @type {Partial<typeof read>} */ lines = {}) => {
    Object.assign(read, lines);
    if (lines.front?.length || lines.back?.length) corrected.clear();
    else for (const name of Object.keys(completed)) if (!untouched().includes(name)) corrected.add(name);
    for (const name of untouched()) if (name === 'grapes') form.showGrapes([]); else form.fill({ [name]: '' });
    completed = {};
    let undated = false;
    // The back label first: it says more. The front one fills in what is left.
    for (const side of [read.back, read.front]) {
      const found = readDetails(side, { vintage: number('vintage'), color: form.value('color') });
      const known = { grapes: form.grapes(), drinkFrom: number('drinkFrom'), drinkTo: number('drinkTo'), town: form.value('town'), pairings: form.value('pairings'), alcohol: number('alcohol') };
      const wanted = { ...missing(known, found), ...(found.size && !form.value('size') && { size: found.size }) };
      /** @type {Partial<typeof wanted>} */
      const { grapes, ...values } = Object.fromEntries(Object.entries(wanted).filter(([name]) => !corrected.has(name)));
      undated ||= found.undated;
      if (grapes) form.showGrapes(grapes);
      form.fill(Object.fromEntries(Object.entries(values).map(([name, one]) => [name, one ?? ''])));
      for (const name of [...(grapes ? ['grapes'] : []), ...Object.keys(values)]) completed[name] = value(name);
    }
    return { filled: Object.keys(completed).length > 0, undated };
  };
  const again = () => { if (read.front.length || read.back.length) complete(); };

  return {
    // The details still as the labels gave them: they never replace what is known of the wine.
    untouched,
    // The vintage or the color changed: a duration is counted from the vintage, and "Grenache" is black or white.
    again,
    back: (/** @type {LabelLine[]} */ lines) => complete({ back: lines }),

    // Returns whether something was filled in. "details": whether the form asks for more than what identifies the wine.
    /**
     * @param {LabelLine[]} lines
     * @param {boolean} details
     */
    front(lines, details) {
      const found = Object.entries(readLabel(lines));
      // Another photo takes back what the previous one filled in, unless it was corrected by hand.
      for (const [name, { previous, value: given }] of identity) if (form.value(name) === given) form.fill({ [name]: previous });
      identity.clear();
      for (const [name, given] of found) identity.set(name, { previous: form.value(name), value: String(given) });
      form.fill(Object.fromEntries(found));
      const completion = details && complete({ front: lines });
      return identity.size > 0 || (completion && completion.filled);
    },

    // A wine of the reference list was chosen. Another photo takes it back too.
    /** @param {Record<string, string>} values */
    suggested(values) {
      for (const [name, given] of Object.entries(values)) identity.set(name, { previous: identity.get(name)?.previous ?? form.value(name), value: given });
      form.fill(values);
      again();
    },

    // A wine of the cellar was chosen: "values" is what is known of it, and what the labels say completes it.
    /**
     * @param {Record<string, any>} values
     * @param {{ grapes?: unknown }} wine
     */
    known(values, wine) {
      form.fill(values);
      form.showGrapes(grapesOf(wine));
      completed = completed.size && same('size') ? { size: completed.size } : {}; // this one is not about the wine
      corrected.clear();
      again();
    },
  };
}
