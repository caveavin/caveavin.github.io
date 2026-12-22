# Cave à vin

Application web installable (PWA) pour organiser une cave : plan des étagères, fiches des bouteilles, recherche et
suivi des bouteilles bues. Elle fonctionne hors ligne, sans compte, sans dépendance et sans étape de compilation.

![Plan de la cave avec des bouteilles fictives](docs/plan.png)

## Fonctionnalités

- Plan visuel : étagères de 4 niveaux, avec un nombre d'emplacements réglable par niveau.
- Fiches : domaine, appellation, millésime, couleur, prix, période de garde et notes.
- Recherche par texte ou couleur, et filtre « à boire bientôt ».
- Historique des bouteilles bues, avec note et impressions.
- Export et import des données au format JSON.

## Lancer en local

Python 3 suffit :

    python3 -m http.server 8000 --bind 127.0.0.1

Puis ouvrir <http://localhost:8000>.

## Tests

Dans le navigateur, sur <http://localhost:8000/tests/>, ou avec Node.js 20 ou plus récent :

    npm run check
    npm test

## Organisation du code

| Fichier | Rôle |
|---|---|
| `model.js` | Règles de la cave, sans interface ni stockage |
| `app.js` | Interface et enregistrement local |
| `sw.js` | Fonctionnement hors ligne |
| `version.js` | Numéro de version affiché, généré |
| `scripts/version.py` | Préparation et contrôle des versions |
| `tests/` | Tests de `model.js` |

## Données et confidentialité

Les données restent dans le navigateur (`localStorage`) et ne sont envoyées nulle part. Vider les données du
navigateur les efface : exporter régulièrement la cave depuis « Réglages ».

## Mise en ligne

1. Dans les paramètres du dépôt GitHub, choisir *Pages > Source > GitHub Actions*.
2. Dans l'onglet *Actions*, lancer le workflow « Mise en ligne ».

## À venir

- Synchronisation entre deux téléphones via un dépôt GitHub privé distinct.

## Assistance IA

Ce projet est écrit en grande partie avec [Claude Code](https://claude.com/claude-code), sous la direction de son
auteur. Les règles de la cave sont testées automatiquement, mais le code n'a pas fait l'objet d'un audit de sécurité
indépendant. Les consignes données aux assistants sont dans [AGENTS.md](AGENTS.md).

L'application elle-même n'utilise aucune IA et ne transmet aucune donnée à un service d'IA.

## Contribuer

Voir [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md) et [CHANGELOG.md](CHANGELOG.md).

## Licence

[MIT](LICENSE)
