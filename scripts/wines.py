#!/usr/bin/env python3
"""Writes app/wines.txt, the French wines the app can suggest, from the LWIN database of Liv-ex. Needs Python 3 only.

  wines.py LWINdatabase.xlsx

The file has to be downloaded by hand from https://www.liv-ex.com/lwin-database-download/, as the site asks for a form.
LWIN is written without accents: those of the places come from the official list of INAO, the others from ACCENTS.
"""
import re
import sys
import unicodedata
import zipfile
from collections import Counter, defaultdict
from pathlib import Path
from xml.etree.ElementTree import iterparse

import appellations

OUTPUT = Path(__file__).resolve().parent.parent / 'app' / 'wines.txt'
SHEET = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
COLORS = {'Red': 'rouge', 'White': 'blanc', 'Rose': 'rose'}
# Words that are always written this way in the name of a French wine or estate.
ACCENTS = """Château Châteaux Cuvée Réserve Millésime Clémence Père Pères Frères Fût Fûts Chêne Chênes Étoile Étoiles Élevé Côte Côtes
  Crémant Sélection Héritage Hérédité Évidence Éclat Élégance Émotion Rosée Vallée Forêt Prélude Première Lumière Mémoire Mystère
  André Andrée Aurélien Aurélie Barthélémy Benoît Cédric Cécile Clément Désiré Édouard Émile Émilie Éric Étienne Félix Frédéric Frédérique
  François Françoise Gaël Geneviève Gérald Gérard Grégoire Grégory Hélène Hervé Honoré Irénée Jérémie Jérémy Jérôme Joël José Léo Léon Léonie
  Loïc Mickaël Michaël Michèle Moïse Noël Noëlle Raphaël Régis Rémi Rémy René Renée Sébastien Stéphane Stéphanie Théo Théodore Thérèse
  Valérie Véronique Zoé Spéciale Spécial Année Années Méditerranée""".split()


def fold(text):
    return ''.join(c for c in unicodedata.normalize('NFD', text) if not unicodedata.combining(c)).lower()


def spelling():
    """Unaccented word -> usual spelling, for the words of INAO that are always written the same way."""
    found = defaultdict(Counter)
    for row in appellations.rows():
        if row['Signe UE'].strip() in ('AOP', 'IGP') and not appellations.FOOD.match(row['Aire geographique']):
            for word in re.findall(r'[^\W\d_]+', row['Aire geographique']):
                found[fold(word)][word.lower()] += 1
    places = {key: words.most_common(1)[0][0] for key, words in found.items() if len(key) > 3 and len(words) == 1}
    return {**places, **{fold(word): word.lower() for word in ACCENTS}}


def plain(text):
    return re.sub(r"[-' ]+", ' ', fold(text))


def accented(text, words):
    def replace(match):
        word, right = match[0], words.get(fold(match[0]))
        if not right or fold(word) != word.lower():
            return word
        return right.capitalize() if word[0].isupper() else right
    return re.sub(r'[^\W\d_]+', replace, text)


def rows(path):
    """The rows of the only sheet, as column letter -> text. The texts are inside the cells."""
    with zipfile.ZipFile(path) as archive:
        created = re.search(rb'(\d{4}-\d\d-\d\d)T', archive.read('docProps/core.xml'))
        yield created[1].decode()
        for _, row in iterparse(archive.open('xl/worksheets/sheet1.xml')):
            if row.tag == SHEET + 'row':
                yield {re.match('[A-Z]+', cell.get('r'))[0]: ''.join(cell.itertext()).strip() for cell in row}
                row.clear()


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    source = rows(sys.argv[1])
    date, header = next(source), next(source)
    columns = {name: letter for letter, name in header.items()}
    places = spelling()
    official = {plain(name): name for name in appellations.wine_names()}
    official['moulis en medoc'] = 'Moulis-en-Médoc'
    names = {fold(word): word.lower() for word in ACCENTS}
    estates = defaultdict(set)
    for row in source:
        def value(column):
            text = re.sub(r'[\s\u200b]+', ' ', row.get(columns[column], '')).replace('’', "'").strip()
            return '' if text == 'NA' else text
        if value('STATUS') != 'Live' or value('COUNTRY') != 'France' or value('TYPE') not in ('Wine', 'Fortified Wine'):
            continue
        estate = accented(f"{value('PRODUCER_TITLE')} {value('PRODUCER_NAME')}".strip(), names)
        place = value('SUB_REGION') or ('Vin de France' if value('DESIGNATION') == 'VdF' else value('REGION'))
        place = {'Burgundy': 'Bourgogne', 'Rhone': '', 'Loire': '', 'Provence': '', 'Sud Ouest': '', 'Jura': '', 'Corsica': 'Vin de Corse', 'Savoie': 'Vin de Savoie'}.get(place, place)
        place = official.get(plain(place)) or accented(place, places).replace('Emilion', 'Émilion')
        rank = value('CLASSIFICATION')
        if rank == 'Premier Cru' and place != 'Champagne':
            place += ' 1er Cru'
        elif rank == 'Grand Cru' and place in ('Alsace', 'Chablis'):
            place += ' Grand Cru'
        color = 'bulles' if value('SUB_TYPE') == 'Sparkling' else COLORS.get(value('COLOUR'), '')
        # "Rouge" alone is not a name, but "Pavillon Rouge" is.
        name = ' '.join(filter(None, (value('SITE'), value('PARCEL'), value('WINE'))))
        name = re.sub(r'^(Rouge|Blanc|Rose)$|(?<=\w) (Rouge|Blanc|Rose)$(?<!Pavillon Rouge)(?<!Pavillon Blanc)', '', name) if color != 'bulles' else name
        if re.search(r'\bAssortment\b|\bMixed Case\b', name):
            continue
        estates[estate].add((place, accented(name, places), color))
    lines = [f'# French wines of LWIN by Liv-ex, {date}. License: https://creativecommons.org/licenses/by/4.0/',
             '# Source: https://www.liv-ex.com/lwin/ Changes: French wines only, fewer fields, accents added. Written by scripts/wines.py.',
             '# An estate, then its wines: appellation, name, color.']
    for estate in sorted(estates):
        lines += [estate, *('\t' + '\t'.join(wine) for wine in sorted(estates[estate]))]
    OUTPUT.write_text('\n'.join(lines) + '\n', encoding='utf-8')
    print(f'{sum(map(len, estates.values()))} wines of {len(estates)} estates written.')


if __name__ == '__main__':
    main()
