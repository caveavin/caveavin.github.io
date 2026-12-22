# Cave à vin

Application web (PWA) pour organiser une cave : plan des étagères, fiches, recherche et suivi des bouteilles bues.
Sans dépendance ni compilation.

## Lancer en local

    python3 -m http.server 8000 --bind 127.0.0.1

Puis ouvrir <http://localhost:8000>. Les tests sont sur <http://localhost:8000/tests/>.

## Données

Elles sont enregistrées dans le navigateur (`localStorage`). Exporter régulièrement depuis « Réglages ».
Ne jamais ajouter de sauvegarde ni de jeton au dépôt.

## À venir

- Synchronisation entre deux téléphones via un dépôt GitHub privé distinct.
- Mise en ligne avec GitHub Pages.
