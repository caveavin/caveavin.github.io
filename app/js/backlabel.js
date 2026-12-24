// Finds the grape varieties and the drinking window in the text of a back label. It is made of sentences, often in several
// languages, and letters may be wrong: what is not clear is left out, and the person checks the form afterwards.

import { GRAPES } from './grapes.js';
import { grapesOf } from './records.js';
import { distance, fold } from './text.js';

/** @type {Record<string, string>} */
const OTHER_NAMES = {
  garnacha: 'Grenache noir', shiraz: 'Syrah', vermentino: 'Rolle (Vermentino)', rolle: 'Rolle (Vermentino)', monastrell: 'Mourvèdre',
  'pinot meunier': 'Meunier', 'pinot noir': 'Pinot noir', 'pinot nero': 'Pinot noir', 'pinot grigio': 'Pinot gris', 'chenin blanc': 'Chenin', cinsaut: 'Cinsault',
  'carignan noir': 'Carignan', 'ugni': 'Ugni blanc', 'petite sirah': 'Petite sirah', 'muscat': 'Muscat', 'melon b': 'Melon de Bourgogne',
};
const words = (/** @type {string} */ text) => fold(text).replace(/[^a-z]+/g, ' ').trim();
const KNOWN = new Map([...GRAPES.map((name) => /** @type {[string, string]} */ ([words(name), name])), ...Object.entries(OTHER_NAMES)]);
const LONGEST = Math.max(...[...KNOWN.keys()].map((key) => key.split(' ').length));
// Also usual words or places: they only count with a percentage, or in a list announced as such.
const AMBIGUOUS = new Set(['altesse', 'baroque', 'cesar', 'clairette', 'courbu', 'duras', 'meunier', 'molette', 'montils', 'muscat', 'picardan', 'terret', 'trousseau']);
const ANNOUNCED = /\b(cepages?|encepagement|assemblage|grapes?|varieties|varietals?|blend|uve|uvas|vitigni)\b[^.;!?]{0,60}$/;
// The alcohol content is not the share of a variety. "13% vol", "Alc. 13%"
const ALCOHOL = /\balc[a-z]*[ .:]*\d{1,2}(?:[.,]\d)? ?%(?: ?(?:by )?vol[a-z]*)?|\b\d{1,2}(?:[.,]\d)? ?% ?(?:(?:by )?vo(?:l|i|lume)?\b|alc[a-z]*(?![ .:]*\d)[./ ]*(?:vol)?)/g;
const PERCENT = String.raw`(\d{1,3}(?:[.,]\d)?) ?%`;

// "60 °/o" is how a percent sign is often read, and "6o%" is 60%.
/** @param {string} text */
export const mendPercents = (text) => text.replace(/[°º]\/[o0]/g, '%').replace(/(\d)o(?= ?%)/g, '$10');
// One text without accents or capitals. A word cut at the end of a line is put back together.
/** @param {LabelLine[]} label */
const flow = (label) => mendPercents(fold(label.map(({ text }) => text.normalize('NFC').trim()).join('\n')).replace(/([a-z])-\n([a-z])/g, '$1$2').replace(/\s+/g, ' ')
  .replace(/[’`´]/g, "'"));

/**
 * @param {string} text
 * @param {string} color
 * @returns {Grape[]}
 */
function findGrapes(text, color) {
  const tokens = [...text.matchAll(/[a-z]+/g)].map((match) => ({ word: match[0], from: match.index, to: match.index + match[0].length }));
  /** @type {{ sure: boolean, name: string, from: number, to: number }[]} */
  const found = [];
  for (let i = 0; i < tokens.length; i++) {
    for (let count = Math.min(LONGEST, tokens.length - i); count > 0; count--) {
      const part = tokens.slice(i, i + count);
      // The words of a name follow each other: "Pinot, noir" is not a Pinot noir.
      if (part.some(({ from }, j) => j > 0 && !/^[ '-]+$/.test(text.slice(part[j - 1].to, from)))) continue;
      const key = part.map(({ word }) => word).join(' ');
      const { name, exact } = grapeNamed(key, color);
      if (!name) continue;
      // A single word close to a variety can be a first name: "Marianne" is not a Marsanne. Like the usual words, it has to be announced.
      const sure = count > 1 || (exact && !AMBIGUOUS.has(key) && !AMBIGUOUS.has(key.replace(/s$/, '')));
      found.push({ sure, name, from: part[0].from, to: part[count - 1].to });
      i += count - 1;
      break;
    }
  }
  const shares = found.map(({ from, to }) => ({
    before: text.slice(0, from).match(new RegExp(`${PERCENT}(?: de| d'| of| -)? ?$`))?.[1],
    after: text.slice(to).match(new RegExp(`^[ :(=./-]*${PERCENT}`))?.[1],
  }));
  // "60% Merlot, 40% Syrah" or "Merlot 60%, Syrah 40%": the same way for the whole label.
  const count = (/** @type {'before' | 'after'} */ side) => shares.filter((share) => share[side]).length;
  const side = count('after') > count('before') || (count('after') === count('before') && !shares[0]?.before) ? 'after' : 'before';
  /** @type {Map<string, Grape>} */
  const grapes = new Map();
  found.forEach(({ sure, name, from }, i) => {
    const share = Number(shares[i][side]?.replace(',', '.'));
    const percent = share > 0 && share <= 100 ? share : null;
    if (!sure && percent === null && !ANNOUNCED.test(text.slice(0, from))) return;
    // The same text is often in several languages.
    grapes.set(name, { name, percent: grapes.get(name)?.percent ?? percent });
  });
  const list = [...grapes.values()];
  // Above 100 %, at least one is misread, and nothing tells which one.
  const wrong = list.reduce((sum, { percent }) => sum + (percent ?? 0), 0) > 100;
  return grapesOf({ grapes: wrong ? list.map(({ name }) => ({ name, percent: null })) : list });
}

/**
 * @param {string} key
 * @param {string} color
 * @returns {{ name?: string, exact: boolean }}
 */
function grapeNamed(key, color) {
  if (key === 'grenache') return { name: color === 'blanc' ? 'Grenache blanc' : 'Grenache noir', exact: true };
  if (key === 'sauvignon') return { name: 'Sauvignon blanc', exact: true };
  const exact = KNOWN.get(key) ?? KNOWN.get(key.replace(/s$/, ''));
  if (exact || key.length < 7) return { name: exact, exact: true };
  // A letter or two can be misread in a long name. None if two names are as close.
  const close = [...KNOWN].filter(([known]) => known.length >= 7 && !AMBIGUOUS.has(known) && known.split(' ').length === key.split(' ').length)
    .map(([known, name]) => ({ name, gap: distance(key, known, known.length >= 12 ? 2 : 1) })).filter(({ gap }) => gap < Infinity).sort((a, b) => a.gap - b.gap);
  return { name: close[0]?.gap === close[1]?.gap ? undefined : close[0]?.name, exact: false };
}

/** @type {Record<string, number>} */
const NUMBERS = {
  deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, douze: 12, quinze: 15, vingt: 20, dizaine: 10, quinzaine: 15, vingtaine: 20,
  two: 2, three: 3, four: 4, five: 5, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20,
};
const YEAR = String.raw`((?:19|20)\d\d)`;
const DRINK = String.raw`boire|bu|buvez|deguster|degustez|deguste|consommer|apprecier|savourer|apogee|maturite|drink|drunk|drinking|enjoy|enjoyed|best(?= (?:before|by|from|after|until|between|within|enjoyed|drunk|consumed|served))|peak`;
const KEEP = String.raw`garde|garder|gardez|conserver|conservez|conservation|vieillir|vieillissement|potentiel|attendre|cellar|cellared|cellaring|keep|keeps|age(?= (?:for|up to|until))|ageing|aging`;
const YEARS = String.raw`(?:ans|annees|years?|yrs)\b(?! (?:en|in) (?:fut|barrique|foudre|cuve|oak|barrel|cask))`;
// Between the word that announces it and the number: the same sentence, and nothing about something else that has an age.
const GAP = String.raw`((?:(?!vignes?\b|vines?\b|vineyards?\b|plant|bati|built|construit|fond[eé]e?s?\b|founded|cree|mise? en|embouteille|bottled|eleve|futs?\b|barrique|generation|histoire|moins de|under|moderation|mois\b|months?\b)[^.;!?\d]){0,45}?)`;
const RANGE = String.raw`(\d{1,2}) ?(?:(?:ans|annees|years?|yrs) ?)?(?:a|et|ou|to|and|or|-|–|/) ?(\d{1,2})`;

/**
 * @param {string} text
 * @param {number | null} vintage
 * @returns {{ from: number | null, to: number | null, undated: boolean }}
 */
function findWindow(text, vintage) {
  const sentence = text.replace(/[a-z]+/g, (word) => String(NUMBERS[word] ?? word)).replace(/(\d) d'(?=annees)/g, '$1 ');
  let after = ''; // what follows the last match
  const match = (/** @type {string} */ pattern) => {
    const result = sentence.match(new RegExp(pattern));
    if (result) after = sentence.slice((result.index ?? 0) + result[0].length);
    return result?.slice(1);
  };
  // "À apprécier" is often read as a single word.
  const any = String.raw`\ba?(?:${DRINK}|${KEEP})\b`;
  const window = (/** @type {number | null} */ from, /** @type {number | null} */ to) => {
    // Neither reversed, nor before the vintage: it is about something else.
    const wrong = (from && to && from > to) || [from, to].some((year) => year && vintage && year < vintage);
    return wrong ? { from: null, to: null, undated: false } : { from, to, undated: false };
  };

  let found = match(`${any}${GAP}${YEAR},? ?(?:(?:et |and )?(?:a|to|jusqu'en|until|avant|before)|et|and|-|–|/) ?${YEAR}`);
  if (found) return window(Number(found[1]), Number(found[2]));
  const start = match(`${any}${GAP}\\b(?:a partir de|des|apres|from|after) ?${YEAR}`)?.[1];
  const end = match(`${any}${GAP}\\b(?:jusqu'en|jusque|jusqu'a|avant|d'ici(?: a)?|until|before|by|through) ?(?:fin )?${YEAR}`)?.[1];
  if (start || end) return window(start ? Number(start) : null, end ? Number(end) : null);

  // A duration is counted from the vintage.
  const dated = (/** @type {number} */ from, /** @type {number} */ to) =>
    (vintage ? window(from ? vintage + from : null, to ? vintage + to : null) : { from: null, to: null, undated: Boolean(from || to) });
  // "Keeps 5 to 10 years": ready after 5 years, and to drink before 10. "Within 3 to 5 years" only gives the end.
  found = match(`${any}${GAP}${RANGE} ${YEARS}`) ?? match(`()${RANGE} ${YEARS} (?:de |of )?(?:${KEEP})\\b`);
  if (found) return dated(/\b(?:dans les|within|jusqu)/.test(found[0]) ? 0 : Number(found[1]), Number(found[2]));
  found = match(`${any}${GAP}(\\d{1,2}) ${YEARS}`) ?? match(`()(\\d{1,2}) ${YEARS} (?:de |of )?(?:${KEEP})\\b`);
  if (!found) return dated(0, 0);
  // "Keep 3 years at least", "before drinking"
  const wait = /^ ?(?:minimum|au moins|at least|avant de|avant d'|before)/.test(after) || /\b(?:apres|a partir de|au moins|minimum|after|at least|attendre)\b/.test(found[0]) || new RegExp(`\\battendre\\b${GAP}${found[1]} `).test(sentence);
  return wait ? dated(Number(found[1]), 0) : dated(0, Number(found[1]));
}

/**
 * @param {LabelLine[]} label
 * @param {{ vintage?: number | null, color?: string }} wine what is already known
 * @returns {{ grapes: Grape[], drinkFrom: number | null, drinkTo: number | null, undated: boolean }} "undated": a duration was found, but not the vintage it is counted from
 */
export function readBackLabel(label, { vintage = null, color = '' } = {}) {
  const text = flow(label);
  const { from, to, undated } = findWindow(text, vintage);
  return { grapes: findGrapes(text.replace(ALCOHOL, '|'), color), drinkFrom: from, drinkTo: to, undated };
}
