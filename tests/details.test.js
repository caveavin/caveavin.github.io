// The town, the food pairings, the alcohol content and the bottle size of a label. Every estate and town is fictional.
import { readAlcohol, readDetails, readPairings, readSize, readTown, withFigures } from '../app/js/details.js';
import { equal, test } from './harness.js';

const lines = (text) => text.split('\n').map((line) => ({ text: line, size: 20 }));
const town = (text) => readTown(lines(text));
const food = (text) => readPairings(lines(text));

await test('label: the town of the estate, after its postcode', () => {
  equal(town('Mis en bouteille au domaine\nEARL Fictive - 84000 Ville Fictive - France'), 'Ville Fictive');
  equal(town('DOMAINE IMAGINAIRE, F-840o0 VILLE-SUR-FICTIVE FRANCE'), 'Ville-sur-Fictive');
  equal(town('Mis en bouteille au domaine - 84ooo Ville Fictive'), 'Ville Fictive');
  equal(town('Château Fictif\n33330 Saint-Fictif-de-Barbe, Gironde'), 'Saint-Fictif-de-Barbe');
  equal(town("SCEA Dupont\n21200Fictive d'Or"), "Fictive d'Or");
  equal(town("S.C.E.A. CHÂTEAU FICTIF, À VILLE D'OR. FRANCE"), "Ville d'Or");
  equal(town('Jean Fictif\nPropriétaire\nà Saint-Fictif (Gironde) - FRANCE'), 'Saint-Fictif');
  equal(town("A CHATEAU FICTIF, A VILLE D'OR FRANCE"), "Ville d'Or");
  equal(town('PROPRIÉTAIRES-RÉCOLTANTS\nA FICTIVE GIRONDE - FRANCE'), 'Fictive');
  equal(town('PROPRIETAIRE-RECOLTANT\nA VILLENEUVE DU VAL, 8423O - FRANCE'), 'Villeneuve du Val');
  equal(town('Propriétaire à 330 Saint-Fictif - France'), 'Saint-Fictif');
  equal(town('Mis en bouteille à la propriété\nJEAN FICTIF EARL\nFictive - Hérault 34000'), 'Fictive');
  equal(town('Domaine Fictif, 49000 Fictive sur Loire'), 'Fictive sur Loire');
  equal(town('Château Fictif\nPropriétaire à Fictive - 21200'), 'Fictive');
  equal(town('Production limitée\n15000 BOUTEILLES\nDomaine Fictif, 84000 Ville Fictive'), 'Ville Fictive');
  equal(town('Famille Imaginaire, vignerons à Villefictive depuis 1920'), 'Villefictive');
});
await test('label: neither a merchant nor another number gives a town', () => {
  for (const text of ['Dupont, négociant\n21200 Fictive', 'Mis en bouteille par Dupont\n21200 Fictive', 'Imported by Smith, 10001 Fictive', 'Lot 23015 Rouge', 'EMB 84007 Fictive', 'L 23015 A',
    'MIS EN BOUTEILLE A LA PROPRIETE', 'Vignerons à la main', 'L22015 ROUGE', 'ISEN BOUTEILLE PAR DUPONT À F-69000 FICTIVE. SÉLECTIONNÉ\nAUTRE - 94000 AUTREVILLE CEDEX - FRANCE', 'VENDU PAR DUPONT A FICTIVE, FRANCE', 'PROPRIETAIRE A SAINTL\nMEDOC - FRANCE', 'Dupont, négociant à Fictive - France', 'Château Fictif, mis en bouteille à la propriété. France', 'Contient 75 cl, 13,5% vol.', '12345', '']) equal([text, town(text)], [text, '']);
  // The estate of the wine is kept, and the importer left out.
  equal(town('Imported by Smith, 10001 Autreville\nMis en bouteille par EARL Domaine Fictif\n84000 Ville Fictive'), 'Ville Fictive');
});
await test('label: food pairings, as the label says them', () => {
  equal(food('Ce vin accompagne les viandes grillées et les fromages affinés. À boire frais.'), 'Viandes grillées et les fromages affinés');
  equal(food('À servir entre 16 et 18°C, sur une viande grillée ou un fro-\nmage affiné.'), 'Viande grillée ou un fromage affiné');
  equal(food('Accords mets et vins : volailles, poissons en sauce, chèvre'), 'Volailles, poissons en sauce, chèvre');
  equal(food("Idéal à l'apéritif ou avec des huîtres"), 'Apéritif ou avec des huîtres');
  equal(food('IL SE MARIE PARFAITEMENT AVEC LE GIBIER. SERVIR À 17°C'), 'Gibier');
  equal(food('Parfait avec un gigot, à servir à 18°C'), 'Gigot');
  equal(food("L'accompagnement idéal de\nvos viandes préférées, un gigot ou une entrecôte."), 'Viandes préférées, un gigot ou une entrecôte');
  equal(food('Accords mets et vins : viande\nÀ apprécier dès 2027\nAPPELLATION FICTIVE'), 'Viande');
  equal(food('Vin fruité\nApéritif, fruits de mer, poissons, fromages\nMIS EN BOUTEILLE'), 'Apéritif, fruits de mer, poissons, fromages');
  equal(food('Parfait équilibre avec des notes de chocolat. Servir avec un gigot.'), 'Gigot');
  equal(['Accompagne un rôti\n13,5% vol. 75 cl', 'Accompagne un rôti\n75 cl'].map(food), ['Rôti', 'Rôti']);
  equal(food('Accompagne un plateau de\nBrie et de chèvre'), 'Plateau de Brie et de chèvre');
  equal(food('Pairs well with grilled meats and cheese. Serve at 16°C.'), 'Grilled meats and cheese');
  equal(food(`Accompagne ${'viande grillée, '.repeat(20)}`).length <= 120, true);
});
await test('label: a sentence without food is not a pairing', () => {
  for (const text of ['Il accompagne vos moments de convivialité.', 'À servir entre 16 et 18°C', 'Arômes de fruits noirs et de chocolat.', 'Parfait équilibre avec des notes de chocolat', 'Great wine with chocolate aromas', 'Fruits rouges, chocolat, champignons', 'Ce vin se marie avec le temps.', '']) equal([text, food(text)], [text, '']);
});
await test('label: the alcohol content', () => {
  const alcohol = (text) => readAlcohol(lines(text));
  for (const text of ['13,5% vol.', '13.5 % VOL', 'ALC. 13,5% BY VOL.', 'Alc 13.5% / Vol 750 ml', '13, 5 % vol', '135% VOL', 'Alcool : 13,5 %', '13,5% Vo1', '13,5% alc./vol.', 'alc/vol 13.5%', '75 cl 13,5%vol', '13 5% vol', '13 ,5% vol', '13·5% vol', 'ALC 13 5% VOL', '13,5 °/o vol', '2019 13,5% vol', 'Merlot 60%, Syrah 40%\n13,5% vol\n13.5% alc']) equal([text, alcohol(text)], [text, 13.5]);
  equal([alcohol('12% vol'), alcohol('14° alc'), alcohol('11,85% vol'), alcohol('13 °/o vol'), alcohol('2019 13% vol')], [12, 14, 11.85, 13, 13]);
  // Neither the share of a variety, nor a value that cannot be one, nor two that disagree.
  for (const text of ['Merlot 13,5%', '100% volaille', '60% vol', '3% vol', '12% vol\n13% vol', 'Servir à 14°', '20% de vol', '113 5% vol', '']) equal([text, alcohol(text)], [text, null]);
});
await test('label: the size of the bottle', () => {
  const size = (text) => readSize(lines(text));
  for (const text of ['75 cl', '75cl e', '75CLe', '750 ml', '750ML', '0,75 l', '0.75L', '75 c1', '13,5% vol 75 cl', 'Lot 12, 75 cl', '2019, 75 cl', '75 cl\n750 ml', '75 cl - Pour un verre de 20 cl', 'Un verre (10 cl), 75 cl', 'LOT 3 L 24\n75 cl']) equal([text, size(text)], [text, 75]);
  equal(['37,5 cl', '375 ml', '1,5 L', '150 cl', '50 cl', '3 l', '1 L', '1 L 12,5% vol'].map(size), [37.5, 37.5, 150, 150, 50, 300, 100, 100]);
  for (const text of ['100 ml : 340 kJ', 'Sulfites 75 mg/l', '35 hl/ha', '12 L\'Étoile', '75 clients', '1750 ml', '75 cl ou 150 cl', '75000 Paris', 'verre de 20 cl', 'LOT 3 L 24', 'Lot 3 L', '']) equal([text, size(text)], [text, null]);
});
await test('label: the figures of the label alone complete those of the whole photo', () => {
  const read = (whole, alone) => { const all = withFigures(lines(whole), lines(alone)); return [readAlcohol(all), readSize(all)]; };
  equal(read('Domaine Fictif', '13,5% vol 75 cl'), [13.5, 75]);
  equal(read('Domaine Fictif 14% vol', '13,5% vol 75 cl'), [14, 75]);
  equal(withFigures(lines('Domaine Fictif'), []), lines('Domaine Fictif'));
});
await test('label: everything at once', () => {
  equal(readDetails(lines('Cépage : Merlot 100%\nGarde : 5 ans\nServir avec un rôti\nDomaine Fictif, 84000 Ville Fictive\n13,5% vol. - 75 cl'), { vintage: 2020 }),
    { grapes: [{ name: 'Merlot', percent: 100 }], drinkFrom: null, drinkTo: 2025, undated: false, town: 'Ville Fictive', pairings: 'Rôti', alcohol: 13.5, size: 75 });
});
