// Sorting the lines read on a label. Every wine and estate is fictional.
import { mend, readLabel } from '../app/js/label.js';
import { equal, test } from './harness.js';

const lines = (text) => text.split('\n').map((line) => ({ text: line, size: 20 }));
const reads = (texts, expected) => {
  const sorted = (o) => Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1));
  equal(sorted(readLabel(lines(texts.join('\n')))), sorted(expected));
};

await test('label of an estate: the estate is also the name', () => {
  reads(['GRAND VIN DE BORDEAUX', 'CHATEAU FICTIF', '2015', 'PAUILLAC', 'APPELLATION PAUILLAC CONTRÔLÉE', 'MIS EN BOUTEILLE AU CHÂTEAU', '13,5% vol. 75 cl'],
    { name: 'Château Fictif', producer: 'Château Fictif', appellation: 'Pauillac', vintage: 2015, color: 'rouge' });
});
await test('label with a cuvée: the estate is kept apart', () => {
  reads(['Domaine Imaginaire', 'Les Trois Chouettes', 'Sancerre', 'Appellation d’Origine Contrôlée', 'Blanc 2021', 'Produit de France'],
    { name: 'Les Trois Chouettes', producer: 'Domaine Imaginaire', appellation: 'Sancerre', vintage: 2021, color: 'blanc' });
});
await test('appellation on several lines, unknown, or with a qualifier', () => {
  reads(['Domaine Imaginaire', 'APPELLATION', 'CHINON', 'CONTRÔLÉE'], { name: 'Domaine Imaginaire', producer: 'Domaine Imaginaire', appellation: 'Chinon' });
  reads(['Domaine Imaginaire', 'Appellation Val Fictif Protégée'], { name: 'Domaine Imaginaire', producer: 'Domaine Imaginaire', appellation: 'Val Fictif' });
  reads(['Domaine Imaginaire', 'SAINT EMILION GRAND CRU'], { name: 'Domaine Imaginaire', producer: 'Domaine Imaginaire', appellation: 'Saint-Émilion Grand Cru', color: 'rouge' });
  reads(['Chablis 1er Cru AOC'], { name: 'Chablis 1er Cru', appellation: 'Chablis 1er Cru', color: 'blanc' });
});
await test('official French appellations', () => {
  const found = (...texts) => { const { appellation, color } = readLabel(lines(texts.join('\n'))); return [appellation, color]; };
  equal(found('IROULEGUY'), ['Irouléguy', undefined]);
  equal(found('Vin de Savoie', 'APREMONT'), ['Vin de Savoie Apremont', undefined]);
  equal(found('COTE DE NUITS VILLAGES'), ['Côte de Nuits-Villages', undefined]);
  equal(found('Côtes du Rhône Villages', 'Séguret'), ['Côtes du Rhône Villages Séguret', undefined]);
  equal(found('Mâcon Loché'), ['Mâcon Loché', 'blanc']);
  equal(found('MOULIS EN MEDOC'), ['Moulis-en-Médoc', 'rouge']);
  // The name of a region is only used without an appellation, even misread.
  equal(found("PAYS D'OC", 'Indication Géographique Protégée')[0], "Pays d'Oc");
  equal(found('VAL DE LOIRE', 'Sancerre')[0], 'Sancerre');
  equal(found('VAUCLUSE', 'Vacqueyros')[0], 'Vacqueyras');
  equal(found('LOT', '12345')[0], undefined);
  // As close to "Mâcon Azé" as to "Mâcon Igé".
  equal(found('Mâcon Agé')[0], undefined);
});
await test('"Grand vin de Bordeaux" gives way to a more precise appellation', () => {
  reads(['Château Fictif', 'GRAND VIN DE BORDEAUX', 'PESSAC-LÉOGNAN'], { name: 'Château Fictif', producer: 'Château Fictif', appellation: 'Pessac-Léognan' });
  equal(readLabel(lines('GRAND VIN DE BORDEAUX')).appellation, 'Bordeaux');
});
await test('an estate named after an appellation or a color is not mistaken for it', () => {
  reads(['Château Margaux Fictif'], { name: 'Château Margaux Fictif', producer: 'Château Margaux Fictif' });
  reads(['Château Cheval Rouge', 'Bordeaux'], { name: 'Château Cheval Rouge', producer: 'Château Cheval Rouge', appellation: 'Bordeaux' });
});
await test('the vintage is not the founding year, a postcode or a year to come', () => {
  reads(['Maison Imaginaire', 'Depuis 1895', '2018', '20190 Ville-Fictive', 'www.example.com'], { name: 'Maison Imaginaire', producer: 'Maison Imaginaire', vintage: 2018 });
  reads(['Domaine Imaginaire', '2099'], { name: 'Domaine Imaginaire', producer: 'Domaine Imaginaire' });
});
await test('color from the words of the label', () => {
  equal(['Champagne Fictif\nBrut', 'Vin rosé', 'Pinot noir', 'Riesling', 'Rouge et blanc', 'Crémant de Loire'].map((text) => readLabel(lines(text)).color),
    ['bulles', 'rose', 'rouge', 'blanc', undefined, 'bulles']);
});
await test('capitals are softened, other spellings are kept', () => {
  equal(readLabel(lines("L'ORÉE DES BOIS")).name, "L'Orée des Bois");
  equal(readLabel(lines('Cuvée d’Été')).name, 'Cuvée d’Été');
});
await test('nothing useful in the text', () => {
  for (const text of ['', ' \n ', '75 cl', 'Contient des sulfites\n12 % vol']) equal(readLabel(lines(text)), {});
});
await test('misread letters: a close appellation is recognized, a different one is not', () => {
  equal(['BOURGOGNF', 'Côte de Brouiilly', 'Chignon', 'Appellation Val Fictif Contrólée'].map((text) => readLabel(lines(text)).appellation),
    ['Bourgogne', 'Côte de Brouilly', undefined, 'Val Fictif']);
});
await test('the largest line is the name, and cut words are ignored', () => {
  equal(readLabel([{ text: 'versaire', size: 90 }, { text: 'Paul Fictif', size: 30 }, { text: 'LA CHOUETTE', size: 60 }]), { name: 'La Chouette' });
});
await test('an appellation on two lines is not the shorter one', () => {
  reads(['Domaine Imaginaire', 'Crémant de', 'Bourgogne', 'Brut'], { name: 'Domaine Imaginaire', producer: 'Domaine Imaginaire', appellation: 'Crémant de Bourgogne', color: 'bulles' });
});
await test('text of a photo: the hidden start of "Château" is restored, and joined to the name below', () => {
  const texts = (...label) => mend(label.map(([text, size = 20]) => ({ text, size }))).map(({ text }) => text);
  equal(texts(['HATEAU FICTIF'], ['Chteau Fictif'], ['TEAU FICTIF'], ['Plateau Fictif']), ['CHÂTEAU FICTIF', 'Château Fictif', 'CHÂTEAU FICTIF', 'Plateau Fictif']);
  equal(texts(['CHÂTEAU DE', 20], ['FICTION', 40], ['2015']), ['CHÂTEAU DE FICTION', '2015']);
  equal(texts(['SAINT-ÉMILIONGRAND CRU'], ['Fictif Grand Cr'], ['GRAND C'], ['GRAND CHAI'], ['GRAND']), ['SAINT-ÉMILION GRAND CRU', 'Fictif Grand Cru', 'GRAND CRU', 'GRAND CHAI', 'GRAND']);
  // Neither the vintage, nor the usual words, nor small letters.
  equal(texts(['CHÂTEAU'], ['2015']), ['CHÂTEAU', '2015']);
  equal(texts(['CHÂTEAU'], ['GRAND CRU CLASSÉ']), ['CHÂTEAU', 'GRAND CRU CLASSÉ']);
  equal(texts(['CHÂTEAU', 40], ['Famille Fictive', 10]), ['CHÂTEAU', 'Famille Fictive']);
});
await test('small letters are neither the vintage nor the name of the wine', () => {
  const label = [['MÉDAILLE 2025', 10], ['CHÂTEAU FICTIF', 60], ['2019', 30], ['Famille Imaginaire', 20], ['Héritiers Fictifs', 50]].map(([text, size]) => ({ text, size }));
  equal(readLabel(label), { name: 'Château Fictif', producer: 'Château Fictif', vintage: 2019 });
});
await test('small letters misread among capitals do not keep the name in capitals', () => {
  equal(readLabel([{ text: 'L\'IDÉE DE CHoUETTe', size: 60 }]), { name: 'L\'Idée de Chouette' });
  equal(readLabel([{ text: 'McFictif', size: 60 }]), { name: 'McFictif' });
});
