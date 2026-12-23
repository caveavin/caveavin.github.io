// Suggests the wines of a list that are the closest to what was read on a label or typed. Letters may be wrong or missing.
// The estate is looked for first, then the wine among those of the closest estates: fast enough on a phone.
import { distance } from './label.js';
import { fold } from './model.js';

const MOST = 3; // suggestions
const ALIKE = 0.7; // below, two names have nothing to do with each other
// Too common to tell two estates apart.
const TITLES = /\b(chateaux?|domaines?|maison|caves?|cellier|vignobles?|famille|clos|mas|et|fils|de|du|des|la|le|les|l|d)\b/g;

const COLOR = /^(rouge|blanc|rose|gris|brut|\d*)$/;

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
  const places = new Set(estates.flatMap(({ wines }) => wines.map(({ place }) => plain(place))));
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

// How much each estate looks like the closest line, from 0 to 1.
/**
 * @param {ReturnType<typeof readWines>} list
 * @param {string[]} lines
 */
function closestEstates({ estates, index, places }, lines) {
  /** @type {Map<number, number>} */
  const scores = new Map();
  for (const line of new Set(lines.flatMap((text) => [short(text), plain(text)]))) {
    if (places.has(line) || COLOR.test(line)) continue; // says nothing about the estate
    const letters = pieces(line);
    /** @type {Map<number, number>} */
    const shared = new Map();
    for (const piece of letters) for (const i of index.get(piece) ?? []) shared.set(i, (shared.get(i) ?? 0) + 1);
    const likely = [...shared].map(([i, count]) => ({ i, count, alike: 2 * count / (estates[i].size + letters.size) }))
      .filter(({ i, count, alike }) => alike > 0.35 || count / estates[i].size > 0.8).sort((a, b) => b.alike - a.alike).slice(0, 40);
    for (const { i, count, alike } of likely) {
      const { key, size } = estates[i];
      // One wrong letter changes three groups of letters: the whole words are compared too. A long name can also be a part
      // of the line: "Famille Fictif, Château Imaginaire".
      const score = Math.max(alike, 1 - distance(line, key, 4) / Math.max(line.length, key.length), size >= 8 ? 0.85 * count / size : 0);
      if (score >= ALIKE && score > (scores.get(i) ?? 0)) scores.set(i, score);
    }
  }
  return [...scores].sort((a, b) => b[1] - a[1]).slice(0, 40);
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
 * @param {string[]} lines what was read or typed
 * @param {string} color
 */
export function suggest(list, lines, color = '') {
  // The list has few accents: those of the text are kept.
  const spelled = new Map(lines.flatMap((line) => line.normalize('NFC').match(/\p{L}+/gu) ?? []).map((word) => [fold(word), word.toLowerCase()]));
  const accented = (/** @type {string} */ text) => text.replace(/\p{L}+/gu, (word) => {
    const right = spelled.get(fold(word));
    if (!right || fold(word) !== word.toLowerCase() || right === word.toLowerCase()) return word;
    return word[0] === word[0].toLowerCase() ? right : right[0].toUpperCase() + right.slice(1);
  });
  const words = [...new Set(lines.flatMap((line) => plain(line).split(' ')))].filter((word) => word.length > 2).map(pieces);
  const found = closestEstates(list, lines).flatMap(([i, alike]) => list.estates[i].wines.map((wine) => ({
    // Without a name of its own, a wine is known by its estate, as for the label of a photo.
    wine: { name: wine.name || list.estates[i].name, producer: wine.name ? list.estates[i].name : '', appellation: wine.place, color: wine.color },
    score: alike + 0.25 * presence(wine.place, words) + (wine.name ? 0.4 * presence(wine.name, words, `${list.estates[i].name} ${wine.place}`) - 0.1 : 0) - (color && wine.color && color !== wine.color ? 0.1 : 0),
  }))).sort((a, b) => b.score - a.score);
  return found.filter(({ score }) => score > found[0].score - 0.25).slice(0, MOST).map(({ wine }) => ({ ...wine, name: accented(wine.name), producer: accented(wine.producer) }));
}
