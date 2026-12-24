// Comparing and tidying texts: the names typed, the lists of the app and what is read on a label.

// Without capitals nor accents.
/** @param {string} text */
export const fold = (text) => String(text).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

// Without useless spaces.
/** @param {string | null | undefined} text */
export const spaced = (text) => String(text ?? '').trim().replace(/\s+/g, ' ');

/**
 * @param {string} x
 * @param {string} y
 */
export const compare = (x, y) => (x < y ? -1 : Number(x > y));

// The name of a cellar as part of a branch name.
/** @param {string} name */
export const slug = (name) => fold(name).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'cave';

// Letters and digits only, one space between the words.
/** @param {string} text */
export const words = (text) => fold(text).replace(/[^\p{L}\d]+/gu, ' ').trim();

const SMALL = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'lès', 'et', 'en', 'à', 'au', 'aux', 'sur', 'di', 'del', 'della']);
// Labels are often printed in capitals, which are tiring to read in a list.
/** @param {string} text */
export function tidy(text) {
  // Among capitals, a few small letters are misread ones: "CHeVALIER".
  if ((text.match(/\p{Lu}/gu) ?? []).length <= (text.match(/\p{Ll}/gu) ?? []).length) return text;
  return text.toLowerCase()
    .replace(/\p{L}+/gu, (word, at) => ((at > 0 && SMALL.has(word)) || /^[ld]$/.test(word) ? word : word[0].toUpperCase() + word.slice(1)))
    .replace(/^[ld](?=['’])/, (letter) => letter.toUpperCase())
    .replace(/\bChateau\b/, 'Château');
}

// The number of letters to add, remove or change to go from one word to the other. Stops early above "most".
/**
 * @param {string} a
 * @param {string} b
 * @param {number} most
 */
export function distance(a, b, most) {
  if (Math.abs(a.length - b.length) > most) return Infinity;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + Number(a[i - 1] !== b[j - 1]));
    row = next;
  }
  return row[b.length] <= most ? row[b.length] : Infinity;
}
