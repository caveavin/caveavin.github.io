#!/usr/bin/env python3
"""Measures what the unit tests detect: introduces one error at a time in a temporary copy of the code.

    python3 scripts/mutate.py            all the logic and services
    python3 scripts/mutate.py model      one module

Needs Node.js. Takes about a minute. The project files are never changed.
An error that no test detects shows a missing check, unless it has no real effect.
"""
import os
import re
import shutil
import subprocess
import sys
import tempfile
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MODULES = ('model', 'label', 'sync', 'store', 'syncer')
ERRORS = [
    (r'===', '!=='), (r'!==', '==='), (r' < ', ' <= '), (r' <= ', ' < '), (r' > ', ' >= '), (r' >= ', ' > '),
    (r' && ', ' || '), (r' \|\| ', ' && '), (r' \+ 1', ' - 1'), (r'\?\?', '&&'), (r'if \(!', 'if ('),
    (r'\btrue\b', 'false'), (r'\bfalse\b', 'true'),
    (r'^(\s+)(stamp|repair|notify|clearTimeout)\(.*\);$', r'\1;'),  # forgotten call
    (r'^(\s+)if \(.*\) (throw|return|fail).*;$', r'\1;'),  # forgotten check
]


def mutants(module):
    for number, line in enumerate((ROOT / f'app/js/{module}.js').read_text().split('\n')):
        if line.strip().startswith(('//', '*', '/*', 'import')):
            continue
        for pattern, replacement in ERRORS:
            for found in re.finditer(pattern, line):
                yield module, number, line, line[:found.start()] + found.expand(replacement) + line[found.end():]


def detected(mutant):
    module, number, _, changed = mutant
    with tempfile.TemporaryDirectory(prefix='cave-mutant-') as folder:
        folder = Path(folder)
        for name in ('app', 'tests'):
            shutil.copytree(ROOT / name, folder / name)
        shutil.copy(ROOT / 'package.json', folder)
        path = folder / f'app/js/{module}.js'
        lines = path.read_text().split('\n')
        lines[number] = changed
        path.write_text('\n'.join(lines))
        try:
            return subprocess.run(['node', 'tests/all.js'], cwd=folder, capture_output=True, timeout=10).returncode != 0
        except subprocess.TimeoutExpired:
            return True


if __name__ == '__main__':
    chosen = sys.argv[1:] or MODULES
    if unknown := set(chosen) - set(MODULES):
        sys.exit(f'Unknown module: {", ".join(sorted(unknown))}. Choose from {", ".join(MODULES)}.')
    if subprocess.run(['node', 'tests/all.js'], cwd=ROOT, capture_output=True).returncode:
        sys.exit('The tests must pass first.')
    todo = [mutant for module in chosen for mutant in mutants(module)]
    with ThreadPoolExecutor(min(4, os.cpu_count() or 1)) as pool:
        results = list(zip(todo, pool.map(detected, todo)))
    for (module, number, line, changed), found in results:
        if not found:
            print(f'app/js/{module}.js:{number + 1}\n  - {line.strip()}\n  + {changed.strip()}')
    total, caught = (Counter(m[0] for m, found in results if found or everything) for everything in (True, False))
    for module in chosen:
        print(f'{module}: {caught[module]} of {total[module]} errors detected')
    print(f'Total: {sum(caught.values())} of {len(results)}')
