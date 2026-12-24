#!/usr/bin/env python3
"""Writes app/js/agingtable.js from the tables of docs/aging.md. Needs Python 3 only.

  aging.py           reads the page and writes the module again
  aging.py --check   only tells whether the module matches the page
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGE = ROOT / 'docs' / 'aging.md'
MODULE = ROOT / 'app' / 'js' / 'agingtable.js'
COLORS = {'Red': 'rouge', 'White': 'blanc', 'Rosé': 'rose', 'Sparkling': 'bulles'}


def tables(text):
    """Each table, as its header and its rows."""
    found, lines = [], []
    for line in [*text.split('\n'), '']:
        if line.startswith('|'):
            lines.append([cell.strip() for cell in line.strip('|').split('|')])
        elif lines:
            found.append((tuple(lines[0]), lines[2:]))
            lines = []
    return found


def the(found, *header):
    matching = [rows for columns, rows in found if columns == header]
    if len(matching) != 1:
        sys.exit(f'Expected one table with the columns {", ".join(header)}.')
    return matching[0]


def listed(cell):
    values = [value.strip() for value in cell.split(',')]
    if not all(values):
        sys.exit(f'An empty name in: {cell}')
    return values


def years(first, last):
    first, last = int(first), int(last)
    if not 0 <= first < last <= 60:
        sys.exit(f'Unexpected years: {first} to {last}.')
    return [first, last]


def convert(text):
    found = tables(text)
    durations, seen = [], set()
    for colors, places, first, last, _ in the(found, 'Color', 'Appellations', 'From', 'To', 'Compared with'):
        colors, places = [COLORS[color] for color in listed(colors)], listed(places)
        for key in ((color, place) for color in colors for place in places):
            if key in seen:
                sys.exit(f'Given twice: {key[1]}, {key[0]}.')
            seen.add(key)
        durations.append([colors, years(first, last), places])
    ranks = {name: (COLORS[color], years(first, last)) for name, color, first, last in the(found, 'Classification', 'Color', 'From', 'To')}
    estates = the(found, 'Classification', 'Appellations', 'Estates')
    if {name for name, _, _ in estates} != set(ranks):
        sys.exit('The two tables do not have the same classifications.')
    classified = [[*ranks[name], listed(places), [estate.split(' or ') for estate in listed(names)]] for name, places, names in estates]
    rows = lambda values: '\n'.join(f'  {json.dumps(value, ensure_ascii=False)},' for value in values)
    return f"""// Written by scripts/aging.py from docs/aging.md, which names the sources: do not edit.

// Colors, first and last years after the vintage, appellations.
/** @type {{[string[], [number, number], string[]][]}} */
export const DURATIONS = [
{rows(durations)}
];

// Color, first and last years, appellations, names of each classified estate.
/** @type {{[string, [number, number], string[], string[][]][]}} */
export const CLASSIFIED = [
{rows(classified)}
];
"""


def main():
    module = convert(PAGE.read_text(encoding='utf-8'))
    if sys.argv[1:] == ['--check']:
        if MODULE.read_text(encoding='utf-8') != module:
            sys.exit('app/js/agingtable.js is out of date: run python3 scripts/aging.py.')
    elif sys.argv[1:]:
        sys.exit(__doc__)
    else:
        MODULE.write_text(module, encoding='utf-8')


if __name__ == '__main__':
    main()
