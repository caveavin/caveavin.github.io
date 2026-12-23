// Sorting the text of a back label. Every wine and estate is fictional.
import { readBackLabel } from '../app/js/backlabel.js';
import { equal, test } from './harness.js';

const lines = (text) => text.split('\n').map((line) => ({ text: line, size: 20 }));
const grapes = (text, wine) => readBackLabel(lines(text), wine).grapes.map(({ name, percent }) => (percent ? `${name} ${percent}` : name)).join(', ');
const keep = (text, vintage = 2020) => { const { drinkFrom, drinkTo } = readBackLabel(lines(text), { vintage }); return [drinkFrom, drinkTo]; };

await test('back label: grape varieties with their share, before or after the name', () => {
  equal(grapes('Cépages : 60% Merlot, 30 % Cabernet Sauvignon, 10% Cabernet-Franc'), 'Merlot 60, Cabernet sauvignon 30, Cabernet franc 10');
  equal(grapes('MERLOT 60%\nCABERNET FRANC : 25 %\nPETIT VERDOT (15%)'), 'Merlot 60, Cabernet franc 25, Petit verdot 15');
  // The last share is misread: the others stay with their own variety.
  equal(grapes('CABERNET SAUVIGNON 60 %, MERLOT 37 %, PEIIT VERDOT3'), 'Cabernet sauvignon 60, Merlot 37, Petit verdot');
  equal(grapes('Merlot 60 % - Syrah'), 'Merlot 60, Syrah');
  equal(grapes('Syrah\n70%\nViognier\n30%'), 'Syrah 70, Viognier 30');
  equal(grapes('100% Chardonnay. Alc. 13% vol.'), 'Chardonnay 100');
  equal(grapes('Syrah 13% vol.'), 'Syrah');
  equal(grapes('Merlot 52,5% Malbec 47,5%'), 'Merlot 52.5, Malbec 47.5');
});
await test('back label: grape varieties in a sentence, in two languages, cut or misread', () => {
  equal(grapes('Assemblage de Grenache, de Syrah et de Mourvèdre, ce vin\naccompagne les grillades.\nA blend of Grenache, Shiraz and Mourvedre.'), 'Grenache noir, Mourvèdre, Syrah');
  equal(grapes('Issu de Caber-\nnet Sauvignon'), 'Cabernet sauvignon');
  equal(grapes('Cabemet Sauvignon 6O °/o, Carlgnan 40%'), 'Cabernet sauvignon 60, Carignan 40');
  equal(grapes('Grenache et Roussanne', { color: 'blanc' }), 'Grenache blanc, Roussanne');
  equal(grapes('Sauvignon gris et Sauvignon'), 'Sauvignon blanc, Sauvignon gris');
  equal(grapes('Merlot 80%, Syrah 70%'), 'Merlot, Syrah');
});
await test('back label: the alcohol content is not a share, and a first name is not a variety', () => {
  equal(grapes('Alc. 13% Merlot'), 'Merlot');
  equal(grapes('Syrah 14 % by volume'), 'Syrah');
  equal(grapes('Alcool 14% Syrah 100%'), 'Syrah 100');
  equal(grapes('Merlot 60% Syrah 40% alc. 13% vol'), 'Merlot 60, Syrah 40');
  for (const text of ['Cuvée Marianne', 'Cuvée Barbara', 'Domaine des Meuniers']) equal([text, grapes(text)], [text, '']);
  equal(grapes('Cépages : Marsane, Roussane'), 'Marsanne, Roussanne');
});
await test('back label: usual words and places are not grape varieties', () => {
  equal(grapes('Côtes de Duras, un style baroque. Son Altesse et le trousseau de César.'), '');
  equal(grapes('Mis en bouteille au château. Contient des sulfites. Servir à 16°C.'), '');
  equal(grapes('Clairette 60%, Terret 40%'), 'Clairette 60, Terret 40');
  equal(grapes('Cépages : Clairette, Terret'), 'Clairette, Terret');
});
await test('back label: drinking window in years', () => {
  equal(keep('À boire entre 2025 et 2032.'), [2025, 2032]);
  equal(keep('Apogée : 2026-2034'), [2026, 2034]);
  equal(keep('À déguster dès 2024 et jusqu’en 2030'), [2024, 2030]);
  equal(keep('Drink from 2024 to 2029', null), [2024, 2029]);
  equal(keep('À conserver jusqu’en 2035'), [null, 2035]);
  equal(keep('Aapprécier dès 2027'), [2027, null]);
  equal(keep('Best after 2027'), [2027, null]);
  equal(keep('À boire entre 2032 et 2025'), [null, null]);
});
await test('back label: a duration is counted from the vintage', () => {
  equal(keep('Potentiel de garde : 5 à 10 ans'), [2025, 2030]);
  equal(keep('Ce vin peut se garder une dizaine d’années.'), [null, 2030]);
  equal(keep('À boire entre 3 et 8 ans'), [2023, 2028]);
  equal(keep('À boire dans les 3 à 5 ans'), [null, 2025]);
  equal(keep('Se conserve en cave. Vieillissement : cinq ans'), [null, 2025]);
  equal(keep('10 ans de garde'), [null, 2030]);
  equal(keep('5 à 10 ans de garde'), [2025, 2030]);
  equal(keep('Se garde jusqu’à 10 ans'), [null, 2030]);
  equal(keep('Can be cellared for 8-10 years.'), [2028, 2030]);
  equal(keep('Potentiel de garde : 5 ans à 10 ans'), [2025, 2030]);
  equal(keep('Garder 3 ans minimum'), [2023, null]);
  equal(keep('À garder 2 ans avant de boire'), [2022, null]);
  equal(keep('Keep at least 4 years'), [2024, null]);
  equal(keep('Attendre 3 ans avant de le servir'), [2023, null]);
  const { drinkTo, undated } = readBackLabel(lines('Garde : 5 ans'));
  equal([drinkTo, undated], [null, true]);
});
await test('back label: other ages and years are left alone', () => {
  for (const text of ['Made from our best vineyards, planted before 1950', 'Vieillissement en cave, mis en bouteille avant 2022', 'Vignes d’un âge moyen de 40 ans', 'À boire avant 2015', 'Un vin de garde issu de vignes de 40 ans', 'Vieillissement 12 mois en fûts', 'Vieillissement de 3 ans en foudre', 'À consommer avec modération. Interdit aux moins de 18 ans.',
    'À boire entre 16 et 18°C', 'La famille garde ce domaine depuis 1920', 'Récolte 2020. Médaille d’or 2022.', 'Vin de garde. Domaine créé il y a 50 ans.', '']) {
    const { drinkFrom, drinkTo, undated } = readBackLabel(lines(text), { vintage: 2020 });
    equal([text, drinkFrom, drinkTo, undated], [text, null, null, false]);
  }
});
