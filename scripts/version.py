#!/usr/bin/env python3
"""Gère le numéro de version du projet.

  version.py 0.3.0           prépare une version (package.json, version.js, CHANGELOG.md)
  version.py --check [TAG]   vérifie que tous les numéros concordent
  version.py --notes         affiche les notes de la version actuelle
"""
import datetime
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PACKAGE, MODULE, CHANGELOG = ROOT / 'package.json', ROOT / 'version.js', ROOT / 'CHANGELOG.md'
UNRELEASED = '## Non publié\n'
SEMVER = re.compile(r'(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)')


def read(path):
    return path.read_text(encoding='utf-8')


def current():
    return json.loads(read(PACKAGE))['version']


def notes(heading):
    """Texte situé sous un titre du journal, ou None si le titre est absent."""
    match = re.search(rf'^## {heading}[^\n]*\n(.*?)(?=^## |\Z)', read(CHANGELOG), re.M | re.S)
    return match and match[1].strip()


def check(tag=None):
    version = current()
    if read(MODULE) != module(version):
        sys.exit(f'version.js ne correspond pas à package.json ({version}).')
    if not notes(re.escape(version) + ' - '):
        sys.exit(f'CHANGELOG.md ne décrit pas la version {version}.')
    if tag and tag != f'v{version}':
        sys.exit(f'Le tag {tag} ne correspond pas à la version {version}.')
    print(f'Version {version} cohérente.')


def module(version):
    return f"// Généré par scripts/version.py : ne pas modifier à la main.\nexport const VERSION = '{version}';\n"


def bump(version):
    if not SEMVER.fullmatch(version):
        sys.exit('Format attendu : MAJEUR.MINEUR.CORRECTIF, par exemple 0.3.0.')
    old = current()
    if tuple(map(int, version.split('.'))) <= tuple(map(int, old.split('.'))):
        sys.exit(f'La nouvelle version doit être supérieure à {old}.')
    if not notes('Non publié'):
        sys.exit('La section « Non publié » de CHANGELOG.md est vide.')
    today = datetime.date.today().isoformat()
    changelog = read(CHANGELOG).replace(UNRELEASED, f'{UNRELEASED}\n## {version} - {today}\n', 1)
    package = read(PACKAGE).replace(f'"version": "{old}"', f'"version": "{version}"', 1)
    CHANGELOG.write_text(changelog, encoding='utf-8')
    PACKAGE.write_text(package, encoding='utf-8')
    MODULE.write_text(module(version), encoding='utf-8')
    check()


if __name__ == '__main__':
    args = sys.argv[1:]
    if args and args[0] == '--check' and len(args) <= 2:
        check(*args[1:])
    elif args == ['--notes']:
        print(notes(re.escape(current()) + ' - '))
    elif len(args) == 1 and not args[0].startswith('-'):
        bump(args[0])
    else:
        sys.exit(__doc__)
