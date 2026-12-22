# Cave à vin

Application web installable (PWA) pour organiser une cave : plan des étagères, fiches des bouteilles, recherche et
suivi des bouteilles bues. Elle fonctionne hors ligne, sans compte obligatoire, sans dépendance et sans étape de compilation.

![Plan de la cave avec des bouteilles fictives](docs/plan.png)

## Fonctionnalités

- Plan visuel : étagères de 4 niveaux, avec un nombre d'emplacements réglable par niveau.
- Fiches : domaine, appellation, millésime, couleur, prix, période de garde et notes.
- Recherche par texte ou couleur, et filtre « à boire bientôt ».
- Historique des bouteilles bues, avec note et impressions.
- Export et import des données au format JSON.
- Synchronisation facultative entre plusieurs appareils, par un dépôt GitHub privé.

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
| `sync.js` | Synchronisation avec GitHub |
| `sw.js` | Fonctionnement hors ligne |
| `version.js` | Numéro de version affiché, généré |
| `scripts/version.py` | Préparation et contrôle des versions |
| `tests/` | Tests de `model.js` et de `sync.js` |

## Données et confidentialité

Les données restent dans le navigateur (`localStorage`). Sans synchronisation, elles ne sont envoyées nulle part. Vider les données du
navigateur les efface : exporter régulièrement la cave depuis « Réglages ».

## Synchronisation

1. Créer sur GitHub un dépôt **privé** réservé aux données, par exemple `cave-data`.
2. Pour chaque appareil, créer un jeton dans *Settings > Developer settings > Fine-grained tokens* :
   - *Repository access* : *Only select repositories*, avec ce seul dépôt ;
   - *Permissions* : *Contents* en *Read and write*, et rien d'autre.
3. Dans l'application, ouvrir « Réglages > Synchronisation », puis saisir le dépôt et le jeton.

La cave est synchronisée à l'ouverture, après une modification et sur demande. Hors ligne, les modifications sont gardées
sur l'appareil. Si la même fiche est modifiée des deux côtés, la version la plus récente est conservée. Si deux
bouteilles sont rangées au même endroit, l'une d'elles devient « non rangée ».

À savoir :

- L'application refuse un dépôt public.
- Le jeton est enregistré en clair dans le navigateur de l'appareil. En cas de perte, le révoquer sur GitHub.
- Les sites publiés sous le même domaine `github.io` partagent ce stockage : n'y publier que du code de confiance.
- L'historique du dépôt conserve toutes les versions de la cave, y compris les fiches supprimées.

## Évolution des données

Le fichier partagé porte un numéro de format, indépendant de la version de l'application :

- un ancien format est converti automatiquement, après copie de l'original dans `cave-vN.json` ;
- une application trop ancienne refuse un format plus récent sans rien écraser, et demande sa mise à jour ;
- les informations qu'une version ne connaît pas sont conservées.

En dernier recours, l'historique du dépôt de données contient tous les états précédents de `cave.json`.

## Mise en ligne

1. Dans les paramètres du dépôt GitHub, choisir *Pages > Source > GitHub Actions*.
2. Dans l'onglet *Actions*, lancer le workflow « Mise en ligne ».

## Assistance IA

Ce projet est écrit en grande partie avec [Claude Code](https://claude.com/claude-code), sous la direction de son
auteur. Les règles de la cave sont testées automatiquement, mais le code n'a pas fait l'objet d'un audit de sécurité
indépendant. Les consignes données aux assistants sont dans [AGENTS.md](AGENTS.md).

L'application elle-même n'utilise aucune IA et ne transmet aucune donnée à un service d'IA.

## Contribuer

Voir [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md) et [CHANGELOG.md](CHANGELOG.md).

## Licence

[MIT](LICENSE)
