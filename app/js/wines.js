// Suggests the wines of a list that are the closest to what was read on a label or typed. Letters may be wrong or missing.
// The estate is looked for first, then the wine among those of the closest estates: fast enough on a phone.
import { distance } from './label.js';
import { fold } from './model.js';

const MOST = 3; // suggestions
const ALIKE = 0.7; // below, two names have nothing to do with each other
// Too common to tell two estates apart.
const TITLES = /\b(chateaux?|domaines?|maison|caves?|cellier|vignobles?|famille|clos|mas|et|fils|de|du|des|la|le|les|l|d)\b/g;

// Found on many labels: says nothing about the estate.
const USUAL = /^((rouge|blanc|rose|gris|brut|sec|grand|premier|vin|cru|classe|france|bordeaux|bourgogne|de|\d+)\b ?)*$/;

/** @param {string} text */
const plain = (text) => fold(text).replace(/[^\p{L}\d]+/gu, ' ').trim();
/** @param {string} text */
const short = (text) => plain(text).replace(TITLES, ' ').replace(/\s+/g, ' ').trim() || plain(text);
// "leroy" gives " le", "ler", "ero", "roy", "oy ".
/** @param {string} text */
const pieces = (text) => new Set(Array.from({ length: text.length }, (_, i) => ` ${text} `.slice(i, i + 3)));

// Reads wines.txt: an estate, then its wines, which start with a tab.
/** @param {string} text */
export function readWines(text) {
  /** @type {{ name: string, key: string, size: number, wines: { place: string, name: string, color: string }[] }[]} */
  const estates = [];
  /** @type {Map<string, number[]>} which estates have these three letters */
  const index = new Map();
  for (const line of text.split('\n')) {
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('\t')) {
      const [, place = '', name = '', color = ''] = line.split('\t');
      estates.at(-1)?.wines.push({ place, name, color });
      continue;
    }
    estates.push({ name: line, key: '', size: 0, wines: [] });
  }
  const places = new Set([...new Set(estates.flatMap(({ wines }) => wines.map(({ place }) => place)))].map(plain));
  estates.forEach((estate, i) => {
    // "Château Margaux" is not found from "Margaux" alone, which is an appellation.
    estate.key = places.has(short(estate.name)) ? plain(estate.name) : short(estate.name);
    const letters = pieces(estate.key);
    estate.size = letters.size;
    for (const piece of letters) {
      const known = index.get(piece);
      if (known) known.push(i);
      else index.set(piece, [i]);
    }
  });
  return { estates, index, places };
}

// The texts to look for: each line, and up to three lines together, as a name is often written on several. "weight" is lower
// for small letters: the name of a wine is usually written large.
/**
 * @param {ReturnType<typeof readWines>} list
 * @param {LabelLine[]} label
 */
function candidates({ places }, label) {
  const largest = Math.max(1, ...label.map(({ size }) => size));
  const groups = [3, 2, 1].flatMap((length) => label.slice(length - 1).map((_, i) => ({ from: i, to: i + length, text: plain(label.slice(i, i + length).map(({ text }) => text).join(' ')) })));
  const named = groups.filter(({ text }) => places.has(text));
  const texts = groups
    .filter(({ from, to, text }) => !USUAL.test(text) && !named.some((place) => from < place.to && to > place.from))
    .flatMap(({ from, to, text }) => {
      const weight = 0.75 + 0.25 * Math.max(...label.slice(from, to).map(({ size }) => size)) / largest;
      return [...new Set([short(text), text])].map((key) => ({ key, weight }));
    }).filter(({ key }) => !places.has(key) && !USUAL.test(key));
  return { texts, found: new Set(named.map(({ text }) => text)) };
}

// From 0 to 1. One wrong letter changes three groups of letters: the whole words are compared too.
/**
 * @param {string} a
 * @param {string} b
 * @param {number} alike the share of the groups of letters they have in common
 */
const likeness = (a, b, alike) => Math.max(alike, 1 - distance(a, b, 5) / Math.max(a.length, b.length));

/**
 * @param {ReturnType<typeof readWines>} list
 * @param {{ key: string, weight: number }[]} texts
 */
function closestEstates({ estates, index }, texts) {
  /** @type {Map<number, number>} */
  const scores = new Map();
  for (const { key: text, weight } of texts) {
    const letters = pieces(text);
    /** @type {Map<number, number>} */
    const shared = new Map();
    for (const piece of letters) for (const i of index.get(piece) ?? []) shared.set(i, (shared.get(i) ?? 0) + 1);
    const likely = [...shared].map(([i, count]) => ({ i, count, alike: 2 * count / (estates[i].size + letters.size) }))
      .filter(({ i, count, alike }) => alike > 0.35 || count / estates[i].size > 0.8).sort((a, b) => b.alike - a.alike).slice(0, 40);
    for (const { i, count, alike } of likely) {
      const { key, size } = estates[i];
      // A long name can also be a part of the line: "Famille Fictif, Château Imaginaire".
      const score = Math.max(likeness(text, key, alike), size >= 8 ? 0.85 * count / size : 0);
      if (score >= ALIKE && score * weight > (scores.get(i) ?? 0)) scores.set(i, score * weight);
    }
  }
  return [...scores].sort((a, b) => b[1] - a[1]).slice(0, 40);
}

// The second wine of an estate often bears a name of its own, without the estate: it is looked for in the appellation read.
/**
 * @param {ReturnType<typeof readWines>} list
 * @param {{ key: string, weight: number }[]} texts
 * @param {Set<string>} found the appellations read
 */
function closestNames({ estates }, texts, found) {
  if (!found.size) return [];
  /** @type {Map<string, boolean>} */
  const wanted = new Map(); // the same appellations come back thousands of times
  const isWanted = (/** @type {string} */ place) => {
    if (!wanted.has(place)) wanted.set(place, found.has(plain(place)));
    return wanted.get(place);
  };
  const named = estates.flatMap(({ wines }, i) => wines.filter((wine) => wine.name && isWanted(wine.place)).map((wine) => ({ i, wine, key: short(wine.name) })));
  /** @type {Map<string, Set<number>>} */
  const owners = new Map();
  for (const { i, key } of named) owners.set(key, (owners.get(key) ?? new Set()).add(i));
  return named.flatMap(({ i, wine, key }) => {
    // "Vieilles Vignes" belongs to many estates: alone, it does not tell which one.
    if (key.length < 5 || (owners.get(key)?.size ?? 0) > 2) return [];
    const alike = Math.max(0, ...texts.map(({ key: text, weight }) => weight * (1 - distance(text, key, 5) / Math.max(text.length, key.length))));
    return alike >= ALIKE ? [{ i, wine, score: alike + 0.4 }] : [];
  });
}

// The share of the words of a name found in the text, whatever a few wrong letters.
/**
 * @param {string} name
 * @param {Set<string>[]} words
 * @param {string} known words that say nothing more, such as those of the estate
 */
function presence(name, words, known = '') {
  const usual = plain(known).split(' ');
  const wanted = plain(name).split(' ').filter((word) => word.length > 2 && !usual.includes(word));
  const found = wanted.filter((word) => {
    const letters = pieces(word);
    return words.some((other) => 2 * [...letters].filter((piece) => other.has(piece)).length >= 0.7 * (letters.size + other.size));
  });
  return wanted.length ? found.length / wanted.length : 0;
}

/**
 * @param {ReturnType<typeof readWines>} list
 * @param {LabelLine[]} label what was read or typed
 * @param {string} color
 */
export function suggest(list, label, color = '') {
  const lines = label.map(({ text }) => text);
  // The list has few accents: those of the text are kept.
  const spelled = new Map(lines.flatMap((line) => line.normalize('NFC').match(/\p{L}+/gu) ?? []).map((word) => [fold(word), word.toLowerCase()]));
  const accented = (/** @type {string} */ text) => text.replace(/\p{L}+/gu, (word) => {
    const right = spelled.get(fold(word));
    if (!right || fold(word) !== word.toLowerCase() || right === word.toLowerCase()) return word;
    return word[0] === word[0].toLowerCase() ? right : right[0].toUpperCase() + right.slice(1);
  });
  const words = [...new Set(lines.flatMap((line) => plain(line).split(' ')))].filter((word) => word.length > 2).map(pieces);
  const { texts, found: places } = candidates(list, label);
  const wines = closestEstates(list, texts).flatMap(([i, alike]) => list.estates[i].wines.map((wine) => ({
    i, wine, score: alike + 0.25 * presence(wine.place, words) + (wine.name ? 0.4 * presence(wine.name, words, `${list.estates[i].name} ${wine.place}`) - 0.1 : 0),
  })));
  /** @type {Map<unknown, { i: number, wine: typeof wines[number]['wine'], score: number }>} */
  const best = new Map();
  for (const one of [...wines, ...closestNames(list, texts, places)]) {
    const score = one.score - (color && one.wine.color && color !== one.wine.color ? 0.1 : 0);
    if (score > (best.get(one.wine)?.score ?? 0)) best.set(one.wine, { ...one, score });
  }
  const sorted = [...best.values()].sort((a, b) => b.score - a.score);
  return sorted.filter(({ score }) => score > sorted[0].score - 0.25).slice(0, MOST).map(({ i, wine }) => ({
    // Without a name of its own, a wine is known by its estate, as for the label of a photo.
    name: accented(wine.name || list.estates[i].name), producer: accented(list.estates[i].name), appellation: wine.place, color: wine.color,
  }));
}
