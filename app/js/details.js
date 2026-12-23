// What a front or back label says besides what identifies the wine: grape varieties, drinking window, town of the estate and
// food pairings. What is not clear is left out, and the person checks the form afterwards.

import { readBackLabel } from './backlabel.js';
import { tidy } from './label.js';
import { fold } from './model.js';

/** @param {LabelLine[]} label */
const texts = (label) => label.map(({ text }) => text.normalize('NFC').replace(/[’`´]/g, "'").replace(/\s+/g, ' ').trim()).filter(Boolean);
// The same length as the text, so that what is found in one is at the same place in the other.
/** @param {string} text */
const flat = (text) => [...text].map((letter) => (fold(letter).length === letter.length ? fold(letter) : letter)).join('');

const SELLER = /\b(negociants?|embouteilleurs?|distribue|distributed|distributeur|importe|imported|importateur|importer|conditionne|shipped)\b/;
const BOTTLED = /\b(embouteille|mis en bouteilles?|bottled) (par|by)\b/;
const ESTATE = /\b(domaine|chateau|proprietaires?|propriete|recoltants?|vignerons?|viticulteurs?|exploitants?|vignobles?|earl|gaec|scea|estate|winery)\b/;
// "33000", even with letters read instead of the zeros, but neither the number of a batch nor the code of a packer.
const POSTCODE = /(?<![\w°.-])(?:[a-z]{1,2}-? ?)?((?=(?:o*\d){2})[\do]{5})(?=[ ,-]*[a-z])/g;
const NOT_POSTCODE = /\b(lot|emb|n°|no|l) ?:? ?$/;
const NAME = /^[ ,-]*(\p{Lu}[\p{L}']+(?:[ -](?:\p{Lu}[\p{L}']*|(?:de|du|des|la|le|les|lès|en|sur|sous|et|d'\p{Lu}\p{L}*|l'\p{Lu}\p{L}*|aux|à)(?=[ -]\p{Lu})|d'\p{Lu}\p{L}*|l'\p{Lu}\p{L}*))*)/u;
const COUNTRY = /[ -]+(france|cedex|italia|italie|italy|espana|espagne|spain|portugal|deutschland|allemagne|germany|produit|product|produce|tel)\b.*$/;

/** @param {string} rest what follows the postcode or the word "à" */
function townAt(rest) {
  const name = rest.match(NAME)?.[1];
  if (!name) return '';
  const town = name.slice(0, flat(name).match(COUNTRY)?.index ?? name.length);
  return town.length > 1 && town.length <= 45 && !/^(la|le|les|l'|notre) ?(propriete|main|cave|vigne|domaine|chateau|france)|^france$/.test(flat(town)) ? tidy(town) : '';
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
      if (NOT_POSTCODE.test(line.slice(0, index)) || /^(l|emb)\b/.test(found) || !code) continue;
      if (sold(above(i, index))) continue;
      const town = townAt(lines[i].slice(index + found.length));
      if (town) return town;
    }
  }
  // "Château Fictif, à Ville Fictive (Gironde). France"
  for (let i = 0; i < lines.length; i++) {
    const found = flat(lines[i]).match(/(?:^|[ ,])a (?=[^\d(]{3,45}(?:\([a-z -]+\))?[ .,-]*france\b)/);
    const name = found && above(i, found.index ?? 0);
    const town = name && ESTATE.test(name) && !sold(name) && townAt(lines[i].slice((found.index ?? 0) + found[0].length));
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
  /\b(?:accompagnera?|accompagnez|accompagne(?:nt)?|sublimera?|escorte|s'associe(?:ra)?|s'accorde(?:ra)?|se marie(?:ra)?|accords?(?: mets(?: (?:et|&) vins?)?)?|a servir|servir|servez|deguster|degustez|savourer|apprecier|ideale?s?|parfaite?s?)\b([^.;!?]{0,60}?) ?(?:avec|sur|pour accompagner|a l'(?=aperitif)|:) ?/,
  /\b(?:accompagnera?|accompagnez|accompagne(?:nt)?|sublimera?)\b() (?:parfaitement |idealement |volontiers |agreablement |a merveille |bien |tres bien |avec bonheur )*/,
  /\b(?:pairs?|paired|pairing|perfect|ideal|excellent|great|serve|served|enjoy|goes|delicious|food)\b([^.;!?]{0,40}?) (?:with|alongside|:) ?/,
  /\b(?:accompanies|complements)\b() /,
];
const FOOD = new RegExp(String.raw`\b(?:viandes?|b(?:oe|œ)ufs?|agneau|veau|porc|canard|volailles?|poulet|dinde|gibiers?|grillades?|barbecue|charcuteries?|poissons?|saumon|crustaces?|fruits de mer|coquillages?|huitres?|sushis?|fromages?|chevre|desserts?|chocolat|tartes?|salades?|legumes|pates|pizzas?|risotto|plats?|cuisine|aperitif|foie gras|magret|gigot|rotis?|champignons?|truffes?|tapas|`
  + String.raw`meats?|beef|lamb|veal|pork|duck|poultry|chicken|game|fish|salmon|seafood|shellfish|oysters?|cheeses?|chocolate|pasta|salads?|vegetables|appetizers?|aperitif|steaks?|dishes|stews?)\b`);
const ARTICLES = /^(?:(?:une?|des|du|de|la|les?|vos|tous|toutes|toute|all|kinds of|a|an|the|with)\b ?|[ld]'|[ ,:-]+)+/;
// Where the sentence moves on to something else.
const NEXT = /[ ,-]*\b(?:a boire|a deguster|a servir|servir (?:a|entre|frais)|servi (?:a|entre|frais)|potentiel|garde|temperature|contient|mis en bouteille|alc|serve at|drink|best|entre \d|a \d)\b/;
const LONGEST = 120;

// What the wine goes with, as the label says it.
/** @param {LabelLine[]} label */
export function readPairings(label) {
  const text = texts(label).join('\n').replace(/(\p{L})-\n(\p{Ll})/gu, '$1$2')
    // The last sentence before an address often has no full stop. After "de" or a comma, it goes on.
    .replace(/(?<!,|(?:^|[ '])(?:et|ou|de|du|des|la|le|les|un|une|avec|sur|and|or|with|of))\n(?=\p{Lu}\p{Ll})/gu, '. ').replace(/\n/g, ' ');
  const plain = flat(text);
  for (const pattern of SERVED) {
    for (const found of plain.matchAll(new RegExp(pattern, 'g'))) {
      const start = found.index + found[0].length;
      let rest = plain.slice(start).split(/[.;!?]/)[0];
      rest = rest.slice(0, rest.match(NEXT)?.index ?? rest.length);
      if (!FOOD.test(rest)) continue;
      const skipped = rest.match(ARTICLES)?.[0].length ?? 0;
      let pairing = text.slice(start + skipped, start + rest.length).trim().replace(/[ ,:-]+$/, '');
      if (pairing.length > LONGEST) pairing = pairing.slice(0, LONGEST).replace(/[ ,][^ ,]*$/, '');
      pairing = pairing === pairing.toUpperCase() ? pairing.toLowerCase() : pairing;
      return pairing[0].toUpperCase() + pairing.slice(1);
    }
  }
  return '';
}

/**
 * @param {LabelLine[]} label
 * @param {{ vintage?: number | null, color?: string }} wine what is already known
 */
export const readDetails = (label, wine = {}) => ({ ...readBackLabel(label, wine), town: readTown(label), pairings: readPairings(label) });
