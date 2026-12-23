#!/usr/bin/env python3
"""Writes app/js/appellations.js from the official list of INAO. Needs Python 3 only.

  appellations.py    downloads the list and writes the module again

The version is pinned: a list with another fingerprint is refused. To update it, change ADDRESS and FINGERPRINT, then read
the differences in the module: a new cheese or fruit has to be added to FOOD.
"""
import csv
import hashlib
import io
import re
import sys
import urllib.request
from collections import defaultdict
from pathlib import Path

MODULE = Path(__file__).resolve().parent.parent / 'app' / 'js' / 'appellations.js'
PAGE = 'https://www.data.gouv.fr/datasets/aires-et-produits-aoc-aop-et-igp'
LICENSE = 'https://www.etalab.gouv.fr/wp-content/uploads/2014/05/Licence_Ouverte.pdf'
ADDRESS = 'https://static.data.gouv.fr/resources/aires-et-produits-aoc-aop-et-igp/20251009-122906/2025-03-10-comagri-aires-produits.csv'
FINGERPRINT = 'cfb8bf41a8a9ff5bd5eb4888b8698a6b169b8c865a15e0247fc8eff35f5b0fc8'
DATE = '2025-03-10'

# The list does not tell wines from other products. An IGP wine always has a color or a wine word; for the AOP, what is not a wine is listed.
FOOD = re.compile(r"""^(Abondance|Abricots|Ail|Banon|Barèges|Beaufort|Beurre|Bleu|Boudin|Brie|Brocciu|Brousse|Béa|Bœuf|Camembert|Cantal|Chabichou|
  Chaource|Charolais|Chasselas|Chavignol|Chevrotin|Châtaigne|Cidre|Coco|Comté$|Coppa|Cornouaille|Crème|Dinde|Domfront|Epoisses|Euskal|Farine|Figue|
  Fin\ Gras|Foin|Fourme|Huile|Jambon|Kintoa|Laguiole|Langres|Lentille|Livarot|Lonzo|Lucques|Maine-Anjou|Maroilles|Miel|Mont\ d'Or|Morbier|Mothais|
  Moules|Munster|Neufchâtel|Noix|Oignon|Olive|Ossau|Pays\ d'Auge|Picodon|Piment|Pomme|Pont-l'|Porc|Poulet|Pouligny|Prés-salés|Pélardon|Reblochon|
  Rigotte|Rocamadour|Roquefort|Sainte-Maure|Saint-Nectaire|Salers|Selles|Taureau|Tome|Volaille)""", re.VERBOSE)
COLORS = {'rouge': 'rouge', 'blanc': 'blanc', 'rosé': 'rose'}
OTHER_COLORS = re.compile(r'\b(gris|mousseux|clairet|claret|crémant)\b', re.IGNORECASE)
# Several names given as one.
SEVERAL = {
    'Côtes de Bourg, Bourg et Bourgeais': ['Côtes de Bourg'],
    'Muscat de Frontignan ou Frontignan ou Vin de Frontignan': ['Muscat de Frontignan', 'Frontignan'],
    'Pouilly-Fumé ou Blanc Fumé de Pouilly et Pouilly-sur-Loire': ['Pouilly-Fumé', 'Blanc Fumé de Pouilly', 'Pouilly-sur-Loire'],
}


def names(area):
    """The names to look for on a label. A named place inside a cru is left out: it is more useful as the name of the wine."""
    area = re.sub(r'\s*\(.*', '', area)
    area = re.sub(r" (premier cru|grand cru|suivi d.un nom)\b.*| (blanc|mousseux|tranquille|vin de paille)$", '', area, flags=re.IGNORECASE)
    area = re.sub(r'^Corton .*', 'Corton', area)
    area = area.replace('Vin de Corse ou Corse', 'Vin de Corse').replace('Méditérranée', 'Méditerranée')
    area = re.sub(r'\bE(?=milion|chezeaux|toile|pineuil|tienne)', 'É', area)
    return SEVERAL.get(area, [area])


def only_color(products):
    """The color of an appellation that has a single one, or an empty text."""
    found = set()
    for product in products:
        words = {color for word, color in COLORS.items() if re.search(rf'\b{word}s?\b', product, re.IGNORECASE)}
        if len(words) != 1 or OTHER_COLORS.search(product):
            return ''
        found |= words
    return found.pop() if len(found) == 1 else ''


def wine_names():
    return {name for row in rows() if row['Signe UE'].strip() in ('AOP', 'IGP') for name in names(row['Aire geographique'].strip())}


def lines(values, indent='   '):
    text, line = [], indent
    for value in values:
        word = ' ' + ('"%s"' if "'" in value else "'%s'") % value + ','
        if len(line + word) > 125:
            text.append(line)
            line = indent
        line += word
    return '\n'.join([*text, line])


def rows():
    with urllib.request.urlopen(ADDRESS, timeout=60) as response:
        data = response.read()
    if hashlib.sha256(data).hexdigest() != FINGERPRINT:
        sys.exit('This is not the expected list: nothing was written.')
    return csv.DictReader(io.StringIO(data.decode('cp1252')), delimiter=';')


def main():
    products, signs = defaultdict(list), {}
    for row in rows():
        area, product, sign = (row[column].strip() for column in ('Aire geographique', 'Produit', 'Signe UE'))
        if sign not in ('AOP', 'IGP') or FOOD.match(area):
            continue
        for name in names(area):
            products[name].append(product)
            signs[name] = sign
    wines = [name for name in sorted(products) if signs[name] == 'AOP' or any(re.search(r'\b(rouge|blanc|rosé|vin|primeur)s?\b', p, re.IGNORECASE) for p in products[name])]
    aop, igp = defaultdict(list), []
    for name in wines:
        if signs[name] == 'IGP':
            igp.append(name)
        else:
            aop[only_color(products[name])].append(name)
    if any(re.search(r'["\\\n]', name) for name in wines):
        sys.exit('A name contains an unexpected character: nothing was written.')
    groups = '\n'.join(f"  {color or repr('')}: [\n{lines(aop[color])}\n  ]," for color in ('rouge', 'blanc', 'rose', '') if aop[color])
    MODULE.write_text(f"""// Written by scripts/appellations.py: do not edit.
// Source: Institut national de l'origine et de la qualité (INAO), "Aires et produits AOC/AOP et IGP", {DATE}, Licence Ouverte.
// {PAGE}
// {LICENSE}
// Changes: wines only, without the named places of the crus.

// By color, when the list gives a single one.
export const AOP = {{
{groups}
}};

export const IGP = [
{lines(igp, ' ')}
];
""", encoding='utf-8')
    print(f'{len(wines)} appellations written.')


if __name__ == '__main__':
    main()
