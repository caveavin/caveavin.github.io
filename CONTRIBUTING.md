# Contribuer

Les signalements et propositions sont bienvenus. Pour un changement important, ouvrir d'abord une issue.

## Proposer une modification

1. Créer une branche depuis `main`.
2. Modifier le code, et ajouter un test si une règle de `model.js` change.
3. Vérifier que les tests passent (voir le [README](README.md#tests)).
4. Compléter la section « Non publié » du [CHANGELOG](CHANGELOG.md).
5. Ouvrir une pull request.

## Versions

Le projet suit [SemVer](https://semver.org/lang/fr/) : `MAJEUR.MINEUR.CORRECTIF`.

- **Correctif** : correction sans nouvelle fonction.
- **Mineur** : nouvelle fonction compatible avec les données existantes.
- **Majeur** : changement incompatible, par exemple du format des sauvegardes. Avant 1.0.0, il passe par le numéro mineur.

Pour publier, depuis `main` à jour :

    python3 scripts/version.py 0.3.0
    git commit -am "Version 0.3.0"
    git tag -a v0.3.0 -m "Version 0.3.0"
    git push origin main v0.3.0

GitHub vérifie alors les numéros, lance les tests et crée la publication avec les notes du journal.
La mise en ligne de l'application reste une étape manuelle distincte.

## Assistance IA

Elle est acceptée, à ces conditions :

- la signaler dans la pull request ;
- avoir relu, compris et testé le code proposé : son auteur en reste responsable ;
- ne transmettre à l'assistant ni jeton, ni données réelles ;
- faire respecter les consignes d'[AGENTS.md](AGENTS.md).

## Principes

- Pas de dépendance ni d'étape de compilation sans raison solide.
- Les règles de la cave vont dans `model.js`, l'interface dans `app.js`.
- Les textes saisis sont affichés avec `textContent`, jamais avec `innerHTML`.
- Un nouveau fichier de l'application s'ajoute aussi à la liste de `sw.js` et au workflow `pages.yml`.
- Aucune donnée réelle, sauvegarde ni jeton dans le dépôt : utiliser des bouteilles fictives.
