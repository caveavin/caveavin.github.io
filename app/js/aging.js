// Estimates when to drink a wine from its vintage, appellation and color, or from its classified estate. See docs/aging.md.
import { CLASSIFIED, DURATIONS } from './agingtable.js';
import { fold } from './model.js';

/** @param {string} text */
const plain = (text) => fold(text).replace(/œ/g, 'oe').replace(/[^\p{L}\d]+/gu, ' ').trim()
  .replace(/\bst\b/g, 'saint').replace(/\bste\b/g, 'sainte').replace(/\b(1er|premiers?) crus?\b/g, '1er cru');
/** @param {string} text */
const placeName = (text) => plain(text).replace(/\b(appellation|aoc|aop|igp|controlee|protegee)\b/g, ' ').replace(/\s+/g, ' ').trim();
/** @param {string} text */
const estateName = (text) => plain(text).replace(/\b(chateaux?|domaines?|de|du|des|d|la|le|les|l)\b/g, ' ').replace(/\s+/g, ' ').trim();

// What a label adds to the name of an estate. Anything else, such as "Les Forts", is the name of another wine.
const USUAL = /\b(scea|sca|sc|earl|gfa|sas|grands?|vins?|crus?|1er|classes?|exceptionnel|superieur|bourgeois|rouge|blanc|en|1855|(19|20)\d\d)\b/g;

// How precisely a name of the table covers an appellation: 0 when it does not.
/**
 * @param {string} name
 * @param {string} place
 */
function precision(name, place) {
  const text = plain(name);
  if (name === '…') return 1;
  if (text === place) return 1000;
  if (name.startsWith('…')) return place.endsWith(` ${text}`) ? 500 + text.length : 0;
  return name.endsWith('…') && place.startsWith(`${text} `) ? 1 + text.length : 0;
}

/** @param {string} text */
const bare = (text) => estateName(text).replace(USUAL, ' ').replace(/\s+/g, ' ').trim();

/**
 * @param {{ name: string, producer: string }} wine
 * @param {string} place
 * @param {string[]} names usual names of the estate
 */
function isFrom(wine, place, names) {
  const known = names.map(bare);
  const area = bare(place);
  /** @param {string} text */
  const matching = (text) => {
    const found = bare(text);
    // "Margaux" alone is the appellation, "Château Margaux" the estate.
    if (found === area) return known.includes(area) && plain(text).includes(`chateau ${area}`);
    return known.includes(found) || (found.endsWith(` ${area}`) && known.includes(found.slice(0, -area.length - 1)));
  };
  // The producer can be a company, when the name of the wine is clearly that of an estate.
  if (matching(wine.name)) return !bare(wine.producer) || matching(wine.producer) || /^(chateau|domaine|clos) /.test(plain(wine.name));
  return matching(wine.producer) && ['', area].includes(bare(wine.name));
}

/**
 * @param {{ name: string, producer: string, appellation: string, color: string, vintage: number | null }} wine
 * @returns {[number, number] | null} the first and last years, or null when nothing is known
 */
export function estimate(wine) {
  const place = placeName(wine.appellation);
  if (!wine.vintage || !place) return null;
  const { vintage } = wine;
  /**
   * @param {[number, number]} years
   * @returns {[number, number]}
   */
  const from = ([first, last]) => [vintage + first, vintage + last];
  for (const [color, years, places, estates] of CLASSIFIED) {
    if (color === wine.color && places.some((name) => precision(name, place)) && estates.some((names) => isFrom(wine, place, names))) return from(years);
  }
  let best = 0;
  /** @type {[number, number] | null} */
  let found = null;
  for (const [colors, years, places] of DURATIONS) {
    if (!colors.includes(wine.color)) continue;
    for (const name of places) {
      const score = precision(name, place);
      if (score > best) [best, found] = [score, years];
    }
  }
  return found && from(found);
}
