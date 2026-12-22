// Finds the details of a wine in the lines read on its label. Nothing is certain, letters may even be wrong: the person
// checks the form afterwards. What is not recognized is left out of the result.

import { fold } from './model.js';

// Common appellations. The color is only given when the appellation has a single one.
const APPELLATIONS = {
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
  '': ['Aloxe-Corton', 'Alsace', 'Anjou', 'Arbois', 'Bandol', 'Beaujolais', 'Beaune', 'Bergerac', 'Bordeaux', 'Bourgogne',
    'Bourgueil', 'Chassagne-Montrachet', 'Châteauneuf-du-Pape', 'Chinon', 'Corbières', 'Coteaux du Layon', 'Côtes de Bourg',
    'Côtes de Provence', 'Côtes du Jura', 'Côtes du Rhône', 'Côtes du Roussillon', 'Crozes-Hermitage', 'Entre-Deux-Mers',
    'Faugères', 'Fitou', 'Gaillac', 'Gigondas', 'Givry', 'Graves', 'Hermitage', 'Irouléguy', 'Languedoc', 'Lirac',
    'Listrac-Médoc', 'Mâcon', 'Médoc', 'Menetou-Salon', 'Mercurey', 'Meursault', 'Minervois', 'Montagny', 'Montlouis-sur-Loire',
    'Nuits-Saint-Georges', 'Patrimonio', 'Pessac-Léognan', 'Puligny-Montrachet', 'Rioja', 'Rully', 'Saint-Chinian',
    'Saint-Joseph', 'Saint-Nicolas-de-Bourgueil', 'Sancerre', 'Santenay', 'Saumur', 'Saumur-Champigny',
    'Savigny-lès-Beaune', 'Touraine', 'Vacqueyras', 'Ventoux', 'Vin de France', 'Vouvray'],
};

// Without accents, capitals, hyphens or apostrophes.
/** @param {string} text */
const plain = (text) => fold(text).replace(/[-'’._]/g, ' ').replace(/\s+/g, ' ').trim();

/** @type {Map<string, { name: string, color: string }>} */
const KNOWN = new Map(Object.entries(APPELLATIONS).flatMap(([color, names]) => names.map((name) => [plain(name), { name, color }])));

const QUALIFIER = /^(.+?)( (?:(?:premier|1er|grand) cru|villages|superieure?)(?: classe)?)?$/;
const FOUNDED = /\b(depuis|since|fondee?|founded|established|est|anno)\b/;
const ESTATE = /^(chateau|domaine|clos|mas|maison|caves?|vignobles?|champagne|bodegas?|tenuta|cantina|weingut|quinta) \S/;
const NOISE = new RegExp([
  /\b(mise?|bottled|embouteille|imbottigliato|embotellado)\b.*\b(en|au|par|by|at|da|por)\b/, /\bbouteilles?\b/,
  /\b(produit|product|produce|imported|importe|contient|contains|sulfites?|alcool|alcohol|alc)\b/, /\bvol\b|%|\d ?(cl|ml|l)\b/,
  /\b(proprietaires?|recoltants?|recolte|vignerons?|viticulteurs?|negociants?|eleveurs?|sarl|sas|scea|earl|gaec)\b/,
  /\b\d{5}\b|www|@|https?/, /^(par|by|a|au) /, /^(grand vin|vin|wine|cuvee|recolte|millesime|vintage|annee)( (de|du) \S+| rouge| blanc| rose)?$/,
  /^((premier|1er|grand) )?(grand )?cru( classe)?( en \d+)?$/, /^((rouge|blanc|rose|brut|extra|demi|sec|red|white|france)\b ?)+$/, /^elabore/,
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
function tidy(text) {
  if (text !== text.toUpperCase()) return text;
  return text.toLowerCase()
    .replace(/\p{L}+/gu, (word, at) => ((at > 0 && SMALL.has(word)) || /^[ld]$/.test(word) ? word : word[0].toUpperCase() + word.slice(1)))
    .replace(/^[ld](?=['’])/, (letter) => letter.toUpperCase())
    .replace(/\bChateau\b/, 'Château');
}

// Whether two words differ by a few letters at most.
/**
 * @param {string} a
 * @param {string} b
 * @param {number} most
 */
function near(a, b, most) {
  if (Math.abs(a.length - b.length) > most) return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + Number(a[i - 1] !== b[j - 1]));
    row = next;
  }
  return row[b.length] <= most;
}

// "SAINT EMILION GRAND CRU" gives "Saint-Émilion Grand Cru". Null if the text is anything else than an appellation.
// "loose" accepts a wrong letter or two in a long name.
/** @param {string} text */
function appellation(text, loose = false) {
  const [, base = '', qualifier = ''] = plain(text).replace(/^(grand )?vin (de|du) (?!france)/, '').match(QUALIFIER) ?? [];
  const close = () => [...KNOWN].find(([key]) => key.length >= 7 && near(base, key, key.length >= 12 ? 2 : 1))?.[1];
  const found = KNOWN.get(base) ?? (loose ? close() : undefined);
  return found ? { name: found.name + tidy(qualifier.toUpperCase()).replace('1Er', '1er'), color: found.color } : null;
}

/** @param {string[]} lines */
function findAppellation(lines) {
  // The legal wording can be spread over several lines: "Appellation / Sancerre / Contrôlée".
  const legal = lines.join(' ').match(/appellation\s+(?!d['’ ])(.{3,50}?)\s+(?:d['’ ]origine\s+)?(?:contr[oôóò]l[eé]e|prot[eé]g[eé]e)/i)?.[1];
  const short = lines.map((line) => line.replace(/[\s,-]*(appellation\b.*|\bA\.?O\.?[CP]\.?)$/i, ''));
  // Two lines first: "Crémant de / Bourgogne" is not a Bourgogne.
  const texts = [...short.slice(1).map((line, i) => ({ text: `${short[i]} ${line}`, from: [i, i + 1] })), ...short.map((text, i) => ({ text, from: [i] }))];
  if (legal) texts.unshift({ text: legal, from: [] });
  for (const loose of [false, true]) {
    for (const { text, from } of texts) {
      const found = appellation(text, loose);
      if (found) return { ...found, lines: from.map((i) => lines[i]) };
    }
  }
  return legal ? { name: tidy(legal), color: '', lines: [] } : null;
}

/** @param {string[]} lines */
function findVintage(lines) {
  const latest = new Date().getFullYear();
  const years = lines.filter((line) => !FOUNDED.test(plain(line)))
    .flatMap((line) => line.match(/(?<![\d.,])(?:19|20)\d\d(?![\d.,]*\d)/g) ?? []).map(Number).filter((year) => year <= latest);
  return years.length ? Math.max(...years) : null;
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
  const vintage = findVintage(lines);
  const place = findAppellation(lines);
  const color = place?.color || findColor(lines);
  const names = read
    .filter(({ text }) => !place?.lines.includes(text))
    .map(({ text, size }) => ({ text: text.replace(String(vintage), '').replace(/^[\s,;:.·•*|–-]+|[\s,;:·•*|–-]+$/g, '').replace(/\s+/g, ' '), size }))
    // A line that starts with a small letter is the end of a word cut by the edge of the bottle.
    .filter(({ text }) => (text.match(/\p{L}/gu) ?? []).length >= 3 && !/^\p{Ll}/u.test(text))
    .filter(({ text }) => !NOISE.test(plain(text)) && !FOUNDED.test(plain(text)) && !appellation(text, true) && plain(text) !== plain(place?.name ?? ''))
    .sort((a, b) => b.size - a.size); // the name of the wine is usually written large
  const producer = names.find(({ text }) => ESTATE.test(plain(text)))?.text;
  const cuvee = names.find(({ text }) => !ESTATE.test(plain(text)))?.text;
  // Without a name of its own, a wine is known by its estate, or else by its appellation.
  const name = cuvee ?? producer ?? place?.name;
  return {
    ...(name && { name: tidy(name) }),
    ...(cuvee && producer && { producer: tidy(producer) }),
    ...(place && { appellation: place.name }),
    ...(vintage && { vintage }),
    ...(color && { color }),
  };
}
