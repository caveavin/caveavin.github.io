// Finds the details of a wine in the lines read on its label. Nothing is certain, letters may even be wrong: the person
// checks the form afterwards. What is not recognized is left out of the result.

import { AOP, IGP } from './appellations.js';
import { fold } from './model.js';

// The official French list rarely tells the color. This one gives it when an appellation has a single one, or nearly, and adds
// other countries and usual spellings. It comes first.
const COMMON = {
  rouge: ['Barbaresco', 'Barolo', 'Brouilly', 'Brunello di Montalcino', 'Cahors', 'Canon-Fronsac', 'Chambolle-Musigny',
    'Chénas', 'Chianti', 'Chianti Classico', 'Chiroubles', 'Cornas', 'Côte de Brouilly', 'Côte-Rôtie', 'Fleurie', 'Fronsac',
    'Gevrey-Chambertin', 'Haut-Médoc', 'Juliénas', 'Lalande-de-Pomerol', 'Madiran', 'Margaux', 'Morgon', 'Moulin-à-Vent',
    'Moulis', 'Moulis-en-Médoc', 'Pauillac', 'Pomerol', 'Pommard', 'Régnié', 'Saint-Amour', 'Saint-Émilion',
    'Saint-Estèphe', 'Saint-Julien', 'Volnay', 'Vosne-Romanée'],
  blanc: ['Barsac', 'Chablis', 'Condrieu', 'Jurançon', 'Monbazillac', 'Muscadet', 'Muscadet Sèvre et Maine', 'Petit Chablis',
    'Picpoul de Pinet', 'Pouilly-Fuissé', 'Pouilly-Fumé', 'Quincy', 'Saint-Véran', 'Sauternes', 'Savennières', 'Viré-Clessé'],
  rose: ['Tavel'],
  bulles: ['Cava', 'Champagne', 'Clairette de Die', "Crémant d'Alsace", 'Crémant de Bordeaux', 'Crémant de Bourgogne',
    'Crémant de Limoux', 'Crémant de Loire', 'Crémant du Jura', 'Prosecco'],
  '': ['Rioja', 'Vin de France'],
};

// Without accents, capitals, hyphens or apostrophes.
/** @param {string} text */
const plain = (text) => fold(text).replace(/[-'’._]/g, ' ').replace(/\s+/g, ' ').trim();

// "Vin de Savoie" is looked for as "Savoie", but "Vin de France" is a name of its own.
/** @param {string} text */
const place = (text) => plain(text).replace(/^(grand )?vin (de|du) (?!france)/, '');

/** @param {Record<string, string[]>[]} lists */
const byPlace = (...lists) => {
  /** @type {Map<string, { name: string, color: string }>} */
  const known = new Map();
  for (const [color, names] of lists.flatMap((list) => Object.entries(list))) {
    for (const name of names) if (!known.has(place(name))) known.set(place(name), { name, color });
  }
  return known;
};
const KNOWN = byPlace(COMMON, AOP);
// Many are the name of a region or a department, also found in an address: they are only used without anything better.
// "Lot" is left out, as it announces the number of a batch.
const REGIONS = byPlace({ '': IGP.filter((name) => name !== 'Lot') });

const QUALIFIER = /^(.+?)( (?:(?:premier|1er|grand) cru|villages|superieure?)(?: classe)?)?$/;
const FOUNDED = /\b(depuis|since|fondee?|founded|established|est|anno)\b/;
const ESTATE = /^(chateau|domaine|clos|mas|maison|caves?|vignobles?|champagne|bodegas?|tenuta|cantina|weingut|quinta) \S/;
const NOISE = new RegExp([
  /\b(mise?|bottled|embouteille|imbottigliato|embotellado)\b.*\b(en|au|par|by|at|da|por)\b/, /\bbouteilles?\b/,
  /\b(produit|product|produce|imported|importe|contient|contains|sulfites?|alcool|alcohol|alc)\b/, /\bvol\b|%|\d ?(cl|ml|l)\b/,
  /\b(proprietaires?|recoltants?|recolte|vignerons?|viticulteurs?|negociants?|eleveurs?|sarl|sas|scea|earl|gaec)\b/,
  /\b\d{5}\b|www|@|https?/, /^(par|by|a|au) /, /^(heritiers|societe) /, /\bciviles?\b/, /^grand$/, /^(grand vin|vin|wine|cuvee|recolte|millesime|vintage|annee)( (de|du) \S+| rouge| blanc| rose)?$/,
  /^((premier|1er|grand) )?(grand )?cru( classe)?( (en|de|du|des) \S+)?$/, /^((rouge|blanc|rose|brut|extra|demi|sec|red|white|france)\b ?)+$/, /^elabore/,
  /^appellation\b|\b(controlee|protegee|aoc|aop|igp|docg?)\b/,
].map((pattern) => pattern.source).join('|'));

/** @type {[string, RegExp][]} */
const COLOR_WORDS = [
  ['bulles', /\b(champagne|cremant|brut|mousseux|petillant|prosecco|cava|spumante|methode traditionnelle)\b/],
  ['rose', /\b(rose|rosado|rosato)\b/],
  ['rouge', /\b(rouge|red|rosso|tinto|merlot|cabernet|syrah|shiraz|malbec|gamay|pinot noir|grenache noir)\b/],
  ['blanc', /\b(blancs?|white|bianco|blanco|chardonnay|riesling|gewurztraminer|viognier|chenin|aligote)\b/],
];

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

// The known appellation a misread text is the closest to. None if two are as close: it would be a guess.
/** @param {string} text */
function closest(text) {
  const found = [...KNOWN].filter(([key]) => key.length >= 7)
    .map(([key, value]) => ({ value, gap: distance(text, key, key.length >= 12 ? 2 : 1) }))
    .filter(({ gap }) => gap < Infinity).sort((a, b) => a.gap - b.gap);
  return found[0]?.gap === found[1]?.gap ? undefined : found[0]?.value;
}

// "SAINT EMILION GRAND CRU" gives "Saint-Émilion Grand Cru". Null if the text is anything else than an appellation.
// "loose" accepts a wrong letter or two in a long name.
/**
 * @param {string} text
 * @param {boolean} loose
 */
function appellation(text, loose = false, known = KNOWN) {
  const whole = place(text);
  const [, base = '', qualifier = ''] = whole.match(QUALIFIER) ?? [];
  const named = known.get(base) ?? (loose ? closest(base) : undefined);
  if (named) return { name: named.name + tidy(qualifier.toUpperCase()).replace('1Er', '1er'), color: named.color };
  // "Côte de Nuits-Villages" does not exist without its last word.
  return known.get(whole) ?? (loose ? closest(whole) : undefined) ?? null;
}

/** @param {string[]} lines */
function findAppellation(lines) {
  // The legal wording can be spread over several lines: "Appellation / Sancerre / Contrôlée".
  const legal = lines.join(' ').match(/appellation\s+(?!d['’ ])(.{3,50}?)\s+(?:d['’ ]origine\s+)?(?:contr[oôóò]l[eé]e|prot[eé]g[eé]e)/i)?.[1];
  const short = lines.map((line) => line.replace(/[\s,-]*(appellation\b.*|\bA\.?O\.?[CP]\.?)$/i, ''));
  // Two lines first: "Crémant de / Bourgogne" is not a Bourgogne.
  const texts = [...short.slice(1).map((line, i) => ({ text: `${short[i]} ${line}`, from: [i, i + 1] })), ...short.map((text, i) => ({ text, from: [i] }))];
  // "Grand vin de Bordeaux" is often written above a more precise appellation.
  texts.sort((a, b) => Number(/^(grand )?vin d/i.test(a.text)) - Number(/^(grand )?vin d/i.test(b.text)));
  if (legal) texts.unshift({ text: legal, from: [] });
  /** @type {[boolean, typeof KNOWN][]} */
  const attempts = [[false, KNOWN], [true, KNOWN], [false, REGIONS]];
  for (const [loose, known] of attempts) {
    for (const { text, from } of texts) {
      const found = appellation(text, loose, known);
      if (found) return { ...found, lines: from.map((i) => lines[i]) };
    }
  }
  return legal ? { name: tidy(legal), color: '', lines: [] } : null;
}

// The year written the largest: a medal has its own, in small letters.
/** @param {LabelLine[]} label */
function findVintage(label) {
  const latest = new Date().getFullYear();
  const years = label.filter(({ text }) => !FOUNDED.test(plain(text)))
    .flatMap(({ text, size }) => (text.match(/(?<![\d.,])(?:19|20)\d\d(?![\d.,]*\d)/g) ?? []).map((year) => ({ year: Number(year), size })))
    .filter(({ year }) => year <= latest).sort((a, b) => b.size - a.size || b.year - a.year);
  return years[0]?.year ?? null;
}

const CUT = /^(?:ch|h?[aâ]|ch[aâ])?teau(?=\s|$)/i;
const TITLE = /^(chateau|domaine|clos)( (de|du|des|de la|d))?$/;
// The edge of the bottle often hides the first letters of "Château", and the name of the estate is often on the next line.
/**
 * @param {LabelLine[]} label what was read on a photo
 * @returns {LabelLine[]}
 */
export function mend(label) {
  /** @type {LabelLine[]} */
  const lines = [];
  for (const { text, size } of label) {
    const whole = text.normalize('NFC').replace(/\s+/g, ' ').trim().replace(CUT, (word) => (word === word.toUpperCase() ? 'CHÂTEAU' : 'Château'))
      // "Saint-Émilion Grand Cru" often goes around the bottle: its end is hidden, or its words are stuck together.
      .replace(/(\p{L})?(grand) ?(?:cru|c[rh]?$)/iu, (_, before, grand) => `${before ? `${before} ` : ''}${grand} ${grand === 'GRAND' ? 'CRU' : 'Cru'}`);
    const last = lines.at(-1);
    if (last && TITLE.test(plain(last.text)) && /\p{L}{3}/u.test(whole) && !NOISE.test(plain(whole)) && size > last.size * 0.8) {
      lines[lines.length - 1] = { text: `${last.text} ${whole}`, size: Math.max(size, last.size) };
    } else lines.push({ text: whole, size });
  }
  return lines;
}

/** @param {string[]} lines */
function findColor(lines) {
  // A name such as "Château Rouge" says nothing about the color. "Champagne Dupont" does.
  const text = lines.map(plain).filter((line) => !ESTATE.test(line) || line.startsWith('champagne')).join(' / ');
  const found = COLOR_WORDS.filter(([, words]) => words.test(text)).map(([color]) => color);
  if (found[0] === 'bulles' || found[0] === 'rose') return found[0];
  return found.length === 1 ? found[0] : '';
}

/**
 * @param {LabelLine[]} label
 * @returns {Partial<Pick<WineDetails, 'name' | 'producer' | 'appellation' | 'vintage' | 'color'>>}
 */
export function readLabel(label) {
  const read = label.map(({ text, size }) => ({ text: text.normalize('NFC').replace(/\s+/g, ' ').trim(), size })).filter(({ text }) => text);
  const lines = read.map(({ text }) => text);
  const vintage = findVintage(read);
  const origin = findAppellation(lines);
  const color = origin?.color || findColor(lines);
  const names = read
    .filter(({ text }) => !origin?.lines.includes(text))
    .map(({ text, size }) => ({ text: text.replace(String(vintage), '').replace(/^[\s,;:.·•*|–-]+|[\s,;:·•*|–-]+$/g, '').replace(/\s+/g, ' '), size }))
    // A line that starts with a small letter is the end of a word cut by the edge of the bottle.
    .filter(({ text }) => (text.match(/\p{L}/gu) ?? []).length >= 3 && !/^\p{Ll}/u.test(text))
    .filter(({ text }) => !NOISE.test(plain(text)) && !FOUNDED.test(plain(text)) && !appellation(text, true) && !appellation(text, false, REGIONS) && plain(text) !== plain(origin?.name ?? ''))
    .sort((a, b) => b.size - a.size); // the name of the wine is usually written large
  const estate = names.find(({ text }) => ESTATE.test(plain(text)));
  const producer = estate?.text;
  // Much smaller than the estate, a line is the owner or the address rather than the name of the wine.
  const cuvee = names.find(({ text, size }) => !ESTATE.test(plain(text)) && size >= (estate?.size ?? 0) / 2)?.text;
  // Without a name of its own, a wine is known by its estate, or else by its appellation.
  const name = cuvee ?? producer ?? origin?.name;
  return {
    ...(name && { name: tidy(name) }),
    ...(producer && { producer: tidy(producer) }),
    ...(origin && { appellation: origin.name }),
    ...(vintage && { vintage }),
    ...(color && { color }),
  };
}
