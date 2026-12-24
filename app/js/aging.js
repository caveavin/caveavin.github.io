// Estimates when to drink a wine from its vintage, appellation and color, or from its classified estate. See docs/aging.md.
import { CLASSIFIED, DURATIONS } from './agingtable.js';
import { fold } from './model.js';

/** @param {string} text */
const plain = (text) => fold(text).replace(/œ/g, 'oe').replace(/[^\p{L}\d]+/gu, ' ').trim()
  .replace(/\bst\b/g, 'saint').replace(/\bste\b/g, 'sainte').replace(/\b(1er|premiers?) crus?\b/g, '1er cru');
/** @param {string} text */
const placeName = (text) => plain(text).replace(/\b(appellation|aoc|aop|igp|controlee|protegee)\b/g, ' ').replace(/\s+/g, ' ').trim();
// "D de Dassault" is the name of a second wine: this letter is not an article.
/** @param {string} text */
const estateName = (text) => plain(text).replace(/\b([dl]) (?=(?:de|du|des|d|la|le|les|l) )/g, '$1- ')
  .replace(/\b(chateaux?|domaines?|de|du|des|la|le|les|[dl](?!-))\b/g, ' ').replace(/\s+/g, ' ').trim();

// What a label adds to the name of an estate. Anything else, such as "Les Forts", is the name of another wine.
const USUAL = '(?:scea|sca|sc|earl|gfa|sas|grands?|vins?|crus?|1er|classes?|exceptionnel|superieur|bourgeois|rouge|blanc|en|1855|(?:19|20)\\d\\d)';
const LAST = new RegExp(`(?:^| )${USUAL}$`);
/** @param {string} text */
const bare = (text) => estateName(text).replace(new RegExp(`\\b${USUAL}\\b`, 'g'), ' ').replace(/\s+/g, ' ').trim();

// How precisely a name of the table covers an appellation: 0 when it does not. The more it reaches the end, the better.
/**
 * @param {string} name
 * @param {string} place
 */
function precision(name, place) {
  const text = plain(name);
  const [before, after] = [name.startsWith('…'), name.endsWith('…')];
  const start = before ? ` ${place} `.indexOf(` ${text} `, 1) : ` ${place} `.startsWith(` ${text} `) ? 0 : -1;
  const end = start + text.length;
  return start < 0 || (!after && end < place.length) ? 0 : end * 100 + text.length;
}

// "…" covers the appellations of the other rows, whatever the color: "Rioja" is not one of them.
/** @param {string} place */
const isKnown = (place) => DURATIONS.some(([, , places]) => places.some((name) => name !== '…' && precision(name, place)));

/**
 * @param {{ name: string, producer: string }} wine
 * @param {string} place
 * @param {string[]} names usual names of the estate
 */
function isFrom(wine, place, names) {
  const known = names.map(estateName);
  const area = bare(place);
  /** @param {string} text */
  const matching = (text) => {
    // "Pavillon Rouge du Château Margaux"
    if (bare(plain(text).split(/\bchateau\b/).slice(0, -1).join(' '))) return false;
    // What the label adds is taken off word by word: "Moulin Rouge" is a name, "Palmer rouge" is not.
    let found = estateName(text).replace(/^(?:(?:scea|sca|sc|earl|gfa|sas|grands? vins?) )+/, '');
    while (found) {
      // "Margaux" alone is the appellation, "Château Margaux" the estate.
      if (known.includes(found) && (found !== area || plain(text).includes(`chateau ${area}`))) return true;
      const shorter = found.endsWith(` ${area}`) ? found.slice(0, -area.length - 1) : found.replace(LAST, '');
      if (shorter === found) return false;
      found = shorter;
    }
    return false;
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
      const score = name === '…' ? Number(isKnown(place)) : precision(name, place);
      if (score > best) [best, found] = [score, years];
    }
  }
  return found && from(found);
}
