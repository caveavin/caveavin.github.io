// What a front or back label says besides what identifies the wine: grape varieties, drinking window, town of the estate, food
// pairings, alcohol content and size of the bottle. What is not clear is left out, and the person checks the form afterwards.

import { mendPercents, readBackLabel } from './backlabel.js';
import { grapesOf } from './records.js';
import { fold, spaced, tidy } from './text.js';

/** @param {LabelLine[]} label */
const texts = (label) => label.map(({ text }) => spaced(text.normalize('NFC').replace(/[’`´]/g, "'"))).filter(Boolean);
// The same length as the text, so that what is found in one is at the same place in the other.
/** @param {string} text */
const flat = (text) => [...text].map((letter) => (fold(letter).length === letter.length ? fold(letter) : letter)).join('');

const SELLER = /\b(negociants?|embouteilleurs?|distribue|distributed|distributeur|importe|imported|importateur|importer|conditionne|shipped|selectionne|vendu|venduto|sold)\b/;
const BOTTLED = /\b(embouteille|bouteilles?|bottled) (par|by)\b/;
const ESTATE = /\b(domaine|chateau|proprietaires?|propriete|recoltants?|vignerons?|viticulteurs?|exploitants?|vignobles?|earl|gaec|scea|estate|winery)\b/;
// "33000", even with letters read instead of the zeros, but neither the number of a batch nor the code of a packer.
const POSTCODE = /(?<![\w°.-])(?:[a-z]{1,2}-? ?)?((?=(?:o*\d){2})[\do]{5})(?=[ ,-]*[a-z])/g;
const NOT_POSTCODE = /\b(lot|emb|n°|no|l) ?:? ?$/;
const NAME = /^[ ,-]*(\p{Lu}[\p{L}']+(?:[ -](?:\p{Lu}[\p{L}']*|(?:de|du|des|la|le|les|lès|en|sur|sous|et|d'\p{Lu}\p{L}*|l'\p{Lu}\p{L}*|aux|à)(?=[ -]\p{Lu})|d'\p{Lu}\p{L}*|l'\p{Lu}\p{L}*))*)/u;
// Often written after the town. "Saint-Fictif sur Loire" is a whole name.
const DEPARTMENT = /(?<!\b(?:sur|en|de|du|la|le|les|et|sous))[ -]+(gironde|medoc|herault|aude|gard|vaucluse|var|rhone|drome|ardeche|loire|saone et loire|cote d'or|yonne|marne|aube|jura|savoie|isere|gers|lot|tarn|dordogne|landes|bas rhin|haut rhin|indre et loire|maine et loire|loir et cher|cher|bouches du rhone|pyrenees orientales|pyrenees atlantiques|corse|corsica)$/;
const COUNTRY = /[ -]+(france|cedex|italia|italie|italy|espana|espagne|spain|portugal|deutschland|allemagne|germany|produit|product|produce|tel)\b.*$/;

/** @param {string} rest what follows the postcode or the word "à" */
function townAt(rest) {
  const name = rest.match(NAME)?.[1];
  if (!name) return '';
  const local = name.slice(0, flat(name).match(COUNTRY)?.index ?? name.length);
  const town = local.slice(0, flat(local).match(DEPARTMENT)?.index ?? local.length);
  return town.length > 1 && town.length <= 45 && !/^((la|le|les|l'|notre) ?)?(propriete|main|caves?|vigne|domaine|chateau|clos|france|produit|bouteilles?|bottles?|exemplaires|magnums?|cols|rouges?|blancs?|roses?|brut|vins?|red|white)\b|^saint.?$/.test(flat(town)) ? tidy(town) : '';
}

// The town of the estate. The address of a merchant or a bottler says nothing about it.
/** @param {LabelLine[]} label */
export function readTown(label) {
  const lines = texts(label);
  // The name is on the same line or just above, down to the previous address.
  const above = (/** @type {number} */ i, /** @type {number} */ index) =>
    [...lines.slice(Math.max(0, i - 2), i).map(flat), flat(lines[i]).slice(0, index)].join(' / ').split(/\d{5}/).at(-1) ?? '';
  const sold = (/** @type {string} */ name) => SELLER.test(name) || (BOTTLED.test(name) && !ESTATE.test(name.replace(BOTTLED, '')));
  for (let i = 0; i < lines.length; i++) {
    const line = flat(lines[i]);
    for (const { index, 0: found, 1: code } of line.matchAll(POSTCODE)) {
      if (NOT_POSTCODE.test(line.slice(0, index)) || /^(l|emb)(?![a-z])/.test(found) || !code) continue;
      // "Cedex" is for the mail of a company.
      if (sold(above(i, index)) || /\bcedex\b/.test(line.slice(index))) continue;
      const town = townAt(lines[i].slice(index + found.length));
      if (town) return town;
    }
  }
  // "Château Fictif, à Ville Fictive (Gironde). France"
  for (let i = 0; i < lines.length; i++) {
    // The postcode can come after the town, or be cut.
    for (const found of flat(lines[i]).matchAll(/(?:^|[ ,])a (?:[\do]{2,5} )?(?=[^\d(]{3,45}(?:\([a-z -]+\))?(?:[ ,]+[\do]{5})?[ .,-]*france\b)/g)) {
      const name = above(i, found.index);
      const town = ESTATE.test(name) && !sold(name) && townAt(lines[i].slice(found.index + found[0].length));
      if (town) return town;
    }
    // "Ville Fictive - Hérault 34000"
    const town = /^[a-z' -]{3,45}[ ,-][\do]{5}$/.test(flat(lines[i])) && ESTATE.test(above(i, 0)) && !sold(above(i, 0)) && townAt(lines[i].replace(/^.* [àÀaA] /, ''));
    if (town) return town;
  }
  // "Vignerons à Ville Fictive"
  for (const line of lines) {
    const found = flat(line).match(/\b(?:recoltants?|vignerons?|viticulteurs?|proprietaires?|exploitants?) a (?=[a-z])/);
    const town = found && !SELLER.test(flat(line)) && townAt(line.slice((found.index ?? 0) + found[0].length));
    if (town) return town;
  }
  return '';
}

const SERVED = [
  /\baccompagnement\b([^.;!?]{0,20}?) (?:de|des|pour|d') ?/,
  /\b(?:accompagnera?|accompagnez|accompagne(?:nt)?|sublimera?|escorte|s'associe(?:ra)?|s'accorde(?:ra)?|se marie(?:ra)?|accords?(?: mets(?: (?:et|&) vins?)?)?|a servir|servir|servez|deguster|degustez|savourer|apprecier|ideale?s?|parfaite?s?)\b([^.;!?]{0,60}?) ?(?:avec|sur|pour accompagner|a l'(?=aperitif)|:) ?/,
  /\b(?:accompagnera?|accompagnez|accompagne(?:nt)?|sublimera?)\b() (?:parfaitement |idealement |volontiers |agreablement |a merveille |bien |tres bien |avec bonheur )*/,
  /\b(?:pairs?|paired|pairing|perfect|ideal|excellent|great|serve|served|enjoy|goes|delicious|food)\b([^.;!?]{0,40}?) (?:with|alongside|:) ?/,
  /\b(?:accompanies|complements)\b() /,
];
const FOOD = new RegExp(String.raw`\b(?:viandes?|b(?:oe|œ)ufs?|agneau|veau|porc|canard|volailles?|poulet|dinde|gibiers?|grillades?|barbecue|charcuteries?|poissons?|saumon|crustaces?|fruits de mer|entrecotes?|coquillages?|huitres?|sushis?|fromages?|chevre|desserts?|chocolat|tartes?|salades?|legumes|pates|pizzas?|risotto|plats?|cuisine|aperitif|foie gras|magret|gigot|rotis?|champignons?|truffes?|tapas|`
  + String.raw`meats?|beef|lamb|veal|pork|duck|poultry|chicken|game|fish|salmon|seafood|shellfish|oysters?|cheeses?|chocolate|pasta|salads?|vegetables|appetizers?|aperitif|steaks?|dishes|stews?)\b`);
const ARTICLES = /^(?:(?:une?|des|du|de|la|les?|vos|tous|toutes|toute|all|kinds of|a|an|the|with)\b ?|[ld]'|[ ,:-]+)+/;
// The smell and taste of the wine itself.
const TASTE = /\b(?:notes?|aromes?|nez|bouche|palate|aromas?|nose|flavou?rs?|finish|hints?)\b/;
const AROMA = /\b(?:fruits?(?! de mer)|epices?|spices?|vanille|vanilla|fleurs?|cerises?|cassis|mures?|berr(?:y|ies)|cuir|reglisse|tabac|cacao)\b/;
// Where the sentence moves on to something else.
const NEXT = /[ ,-]*\b(?:a boire|a deguster|a servir|servir (?:a|entre|frais)|servi (?:a|entre|frais)|potentiel|garde|temperature|contient|mis en bouteille|alc|serve at|drink|best|entre \d|a \d)\b|[ ,-]*\b\d+(?:[.,]\d+)? ?(?:%|°|[cm]?l\b)/;
const LONGEST = 120;

// The last sentence of a paragraph often has no full stop: a capital, or a line of capitals, starts another one. After "de" or a
// comma, it goes on.
/** @param {string[]} lines */
const sentences = (lines) => lines.reduce((text, line) => {
  const open = /(?:,|(?:^|[ '\n])(?:et|ou|de|du|des|la|le|les|un|une|avec|sur|and|or|with|of))$/.test(flat(text));
  const starts = /^\p{Lu}[\p{Ll} ]/u.test(line) || (/\p{Ll}/u.test(text.split('\n').at(-1) ?? '') && !/\p{Ll}/u.test(line));
  return `${text}${text && starts && !open ? '.' : ''}\n${line}`;
}, '');

// "Fruits de mer, poissons, fromages", without anything that announces it.
/** @param {string} line */
const isMenu = (line) => {
  if (TASTE.test(line) || AROMA.test(line)) return false;
  const items = line.split(/[,•·]| - /).map((item) => item.trim());
  return items.length > 2 && items.every((item) => /^[a-z' ]+$/.test(item) && item.split(' ').length < 4) && items.filter((item) => FOOD.test(item)).length >= items.length / 2;
};

// What the wine goes with, as the label says it.
/** @param {LabelLine[]} label */
export function readPairings(label) {
  const text = sentences(texts(label)).replace(/(\p{L})-\n(\p{Ll})/gu, '$1$2')
    .replace(/\n/g, ' ');
  const plain = flat(text);
  for (const pattern of SERVED) {
    for (const found of plain.matchAll(new RegExp(pattern, 'g'))) {
      const start = found.index + found[0].length;
      let rest = plain.slice(start).split(/[.;!?]/)[0];
      rest = rest.slice(0, rest.match(NEXT)?.index ?? rest.length);
      if (!FOOD.test(rest) || TASTE.test(rest)) continue;
      const skipped = rest.match(ARTICLES)?.[0].length ?? 0;
      let pairing = text.slice(start + skipped, start + rest.length).trim().replace(/[ ,:-]+$/, '');
      if (pairing.length > LONGEST) pairing = pairing.slice(0, LONGEST).replace(/[ ,][^ ,]*$/, '');
      pairing = pairing === pairing.toUpperCase() ? pairing.toLowerCase() : pairing;
      return pairing[0].toUpperCase() + pairing.slice(1);
    }
  }
  return texts(label).find((line) => isMenu(flat(line))) ?? '';
}

// "13,5" is a number, and so is "13 5%" or "13·5%" when the comma was misread, but not "Lot 12, 75 cl".
/** @param {LabelLine[]} label */
const figures = (label) => mendPercents(texts(label).map(flat).join('\n'))
  .replace(/(?<![\d.,])(\d{2}) ?[ .,'·•] ?(\d)(?= ?[%°])/g, '$1.$2').replace(/(?<!\d)(\d{1,2}),(?=\d)/g, '$1.');
// Two different values are not clear enough to choose one.
/** @param {number[]} values */
const only = (values) => (new Set(values).size === 1 ? values[0] : null);

const VOLUME = String.raw`(?:by )?(?:v[o0][l1i|]|volume)(?![a-z])`;
const DEGREE = String.raw`(\d{1,3}(?:\.\d{1,2})?) ?`;
const ALCOHOL = new RegExp(String.raw`(?<![\d.])(?:\balc[a-z]*[ .:/]*(?:vol[ .:]*)?${DEGREE}[%°]|${DEGREE}(?:[%°] ?(?:alc[a-z]*[ ./]*)?${VOLUME}|% ?alc(?![a-z])|° ?alc))`, 'g');

// The alcohol content, only when the label says what the percentage is.
/** @param {LabelLine[]} label */
export function readAlcohol(label) {
  const text = figures(label);
  const values = [...text.matchAll(ALCOHOL)]
    // The end of a number that was cut: "113 5% vol"
    .filter(({ index, 2: after }) => after?.length !== 1 || !/\d[ .,'·•]*$/.test(text.slice(0, index))).map(([, before, after]) => before ?? after)
    // "135% vol": the comma was not read.
    .map((value) => Number(value) / (/^\d{3}$/.test(value) ? 10 : 1));
  return only(values.filter((value) => value >= 5 && value <= 25));
}

// In cl. Other volumes, such as a glass or what the nutrition facts are given for, are not the size of a bottle.
const BOTTLES = new Set([18.7, 20, 25, 37.5, 50, 62, 70, 75, 100, 150, 300, 450, 500, 600, 900, 1200, 1500]);
const SIZE = /(?<![\d.])(\d{1,4}(?:\.\d{1,3})?) ?(cl|c1|ci|c\||ml|m1|l)(?: ?e)?(?![a-z\d/'])/g;

/** @param {LabelLine[]} label */
export function readSize(label) {
  const text = figures(label);
  const values = [...text.matchAll(SIZE)].filter(({ index }) => !/\b(?:verres?|glass(?:es)?|pour|per)\b[^\n\d]{0,12}$/.test(text.slice(0, index)))
    // "Lot 3 L 24"
    .filter(({ index, 0: found, 1: value, 2: unit }) => unit !== 'l' || value.includes('.')
      || !(/\b(?:lot|l|n°|no)[ :.°]*$/.test(text.slice(0, index)) || /^ ?\d+(?![\d.]| ?%)/.test(text.slice(index + found.length))))
    .map(([, value, unit]) => Number((Number(value) * (unit[0] === 'c' ? 1 : unit[0] === 'm' ? 0.1 : 100)).toFixed(1)));
  return only(values.filter((value) => BOTTLES.has(value)));
}

// The small print is read better on the label alone than on the whole photo: what only the first one gave is added to the other.
/**
 * @param {LabelLine[]} whole
 * @param {LabelLine[]} alone
 * @returns {LabelLine[]}
 */
export function withFigures(whole, alone) {
  const [alcohol, size] = [readAlcohol(whole) === null && readAlcohol(alone), readSize(whole) === null && readSize(alone)];
  return [...whole, ...(alcohol ? [{ text: `${alcohol}% vol`, size: 1 }] : []), ...(size ? [{ text: `${size} cl`, size: 1 }] : [])];
}

/**
 * @param {LabelLine[]} label
 * @param {{ vintage?: number | null, color?: string }} wine what is already known
 */
export const readDetails = (label, wine = {}) => ({ ...readBackLabel(label, wine), town: readTown(label), pairings: readPairings(label), alcohol: readAlcohol(label), size: readSize(label) });

// What a label adds to a wine: nothing that is already known is replaced.
/**
 * @param {{ grapes?: unknown, drinkFrom: number | null, drinkTo: number | null, town?: string | null, pairings?: string | null, alcohol?: number | null }} wine
 * @param {ReturnType<typeof readDetails>} found
 */
export const missing = (wine, { grapes, drinkFrom, drinkTo, town, pairings, alcohol }) => ({
  ...(grapes.length && !grapesOf(wine).length && { grapes }),
  ...((drinkFrom || drinkTo) && !wine.drinkFrom && !wine.drinkTo && { drinkFrom, drinkTo }),
  ...(town && !wine.town && { town }),
  ...(pairings && !wine.pairings && { pairings }),
  ...(alcohol && !wine.alcohol && { alcohol }),
});

// Whether these lines say something of the wine. A small sticker may well give the alcohol content and the size, and nothing else.
/** @param {LabelLine[]} lines */
export const saysMore = (lines) => Object.entries(readDetails(lines))
  .some(([name, value]) => !['alcohol', 'size'].includes(name) && (Array.isArray(value) ? value.length : value));
