# How long wines are kept

The app estimates when to drink a wine that has no drinking window, from this page. Only the tables are read:
after a change, run `python3 scripts/aging.py`, which writes `app/js/agingtable.js`.

**These are rough estimates, not facts about a bottle.** Two estates of the same appellation get the same years, and neither
the quality of the vintage nor the storage is taken into account.

## Where the durations come from

No official or open list of durations was found. The durations were proposed by an AI assistant from general knowledge, then
compared with the published sources below when one was found. The "Compared with" column names them. **When it is empty, no
source was found for the row.** The durations are a choice of this project: they are often more careful than the source, and a
source is never the author of a row.

Unless said otherwise, the sources were read through extracts given by a search engine in December 2026, not on the pages
themselves.

| Key | Source |
|---|---|
| H | Guide Hachette des Vins, "Tout sur le vin", page of each appellation. For example [Pauillac](https://www.hachette-vins.com/tout-sur-le-vin/appellations-vins/12/pauillac): 10 to 20 years |
| V | Vinatis, [Qu'est-ce qu'un vin de garde ?](https://www.vinatis.com/blog-qu-est-ce-qu-un-vin-de-garde) |
| L | L'Hôtellerie Restauration, [Millésime d'un vin](https://www.lhotellerie-restauration.fr/sos-experts/530-millesimes) |

What Hachette gives, in years:
[Pauillac](https://www.hachette-vins.com/tout-sur-le-vin/appellations-vins/12/pauillac),
[Saint-Julien](https://www.hachette-vins.com/tout-sur-le-vin/appellations-vins/30/saint-julien) and
[Saint-Estèphe](https://www.hachette-vins.com/tout-sur-le-vin/appellations-vins/19/saint-estephe) 10-20;
[Saint-Émilion grand cru](https://www.hachette-vins.com/tout-sur-le-vin/appellations-vins/50/saint-emilion-grand-cru) 5-20, more when classified;
[Saint-Émilion](https://www.hachette-vins.com/tout-sur-le-vin/appellations-vins/129/saint-emilion) 2-6;
[Sauternes](https://www.hachette-vins.com/tout-sur-le-vin/appellations-vins/18/sauternes) and
[Barsac](https://www.hachette-vins.com/tout-sur-le-vin/appellations-vins/17/barsac) 20 and more;
[Bourgogne](https://hachette-vins.com/tout-sur-le-vin/appellations-vins/22/bourgogne) 2-5;
[Chambertin-Clos de Bèze](https://www.hachette-vins.com/tout-sur-le-vin/appellations-vins/177/chambertin-clos-de-beze) 10-20;
[Gevrey-Chambertin](https://www.hachette-vins.com/tout-sur-le-vin/appellations-vins/175/gevrey-chambertin) 3-15;
[Pommard](https://www.hachette-vins.com/tout-sur-le-vin/appellations-vins/219/pommard) 5-10;
[Volnay](https://www.hachette-vins.com/tout-sur-le-vin/appellations-vins/220/volnay) 3-8;
[Meursault](https://www.hachette-vins.com/tout-sur-le-vin/appellations-vins/224/meursault) white 8-15, red 5-10;
[Puligny-Montrachet](https://www.hachette-vins.com/tout-sur-le-vin/appellations-vins/226/puligny-montrachet) white 5-15, red 4-12;
[Morgon](https://www.hachette-vins.com/tout-sur-le-vin/appellations-vins/108/morgon) 3-10;
[Saint-Joseph](https://www.hachette-vins.com/tout-sur-le-vin/appellations-vins/328/saint-joseph) 3-10;
[Crozes-Hermitage](https://www.hachette-vins.com/tout-sur-le-vin/appellations-vins/329/crozes-hermitage) 2-5;
[Côtes du Rhône](https://hachette-vins.com/tout-sur-le-vin/appellations-vins/323/cotes-du-rhone) red 2-4, white 1-3;
[Gigondas](https://www.hachette-vins.com/tout-sur-le-vin/appellations-vins/333/gigondas) 8-10;
[Châteauneuf-du-Pape](https://www.hachette-vins.com/tout-sur-le-vin/appellations-vins/334/chateauneuf-du-pape) red 5-20, white 1-10;
[Bandol](https://www.hachette-vins.com/tout-sur-le-vin/appellations-vins/284/bandol) red 10-15 and more, others 1-3;
[Cahors](https://www.hachette-vins.com/tout-sur-le-vin/appellations-vins/291/cahors) 4-8, 10 and more in great vintages;
[Madiran](https://www.hachette-vins.com/tout-sur-le-vin/appellations-vins/307/madiran) 5-10;
[Chinon](https://www.hachette-vins.com/tout-sur-le-vin/appellations-vins/491/chinon) red 5-10, white up to 5;
[Vouvray](https://www.hachette-vins.com/tout-sur-le-vin/appellations-vins/496/vouvray) dry 5, sweet 10 and more;
[Savennières](https://www.hachette-vins.com/tout-sur-le-vin/appellations-vins/473/savennieres) 10-20;
[Sancerre](https://www.hachette-vins.com/tout-sur-le-vin/appellations-vins/513/sancerre) 1-5;
[Muscadet](https://www.hachette-vins.com/tout-sur-le-vin/appellations-vins/402/muscadet) 2-5, more in great vintages.

## Durations

In years after the vintage: 2 to 8 for a 2022 gives 2024 to 2030. How a name is written:

- accents, capitals and hyphens do not matter;
- `Bourgogne…` also covers what follows the name, such as "Bourgogne aligoté"; `… Saint-Émilion` covers what comes before,
  and `… 1er Cru…` both;
- `…` alone covers every appellation of the other rows, whatever their color. A foreign wine is not covered;
- the villages of Champagne are there because the list of wines uses them as appellations;
- the most precise name wins: the one that reaches the furthest into the name of the appellation, then the longest.

| Color | Appellations | From | To | Compared with |
|---|---|---|---|---|
| Red | Chambertin, Chambertin-Clos de Bèze, Chapelle-Chambertin, Charmes-Chambertin, Griotte-Chambertin, Latricières-Chambertin, Mazis-Chambertin, Mazoyères-Chambertin, Ruchottes-Chambertin, Clos de la Roche, Clos Saint-Denis, Clos des Lambrays, Clos de Tart, Bonnes-Mares, Musigny, Clos de Vougeot, Clos Vougeot, Échezeaux, Grands-Échezeaux, Romanée-Conti, Romanée-Saint-Vivant, La Romanée, Richebourg, La Tâche, La Grande Rue, Corton… | 8 | 20 | H |
| White | Montrachet, Bâtard-Montrachet, Chevalier-Montrachet, Bienvenues-Bâtard-Montrachet, Criots-Bâtard-Montrachet, Corton…, Charlemagne, Musigny, Chablis Grand Cru… | 5 | 20 | |
| Red | … 1er Cru… | 5 | 14 | |
| White | … 1er Cru… | 4 | 12 | |
| White | Chablis 1er Cru… | 3 | 9 | |
| Red | Gevrey-Chambertin, Morey-Saint-Denis, Chambolle-Musigny, Vougeot, Vosne-Romanée, Nuits-Saint-Georges, Fixin, Marsannay…, Pommard, Volnay, Beaune, Aloxe-Corton, Savigny-lès-Beaune, Pernand-Vergelesses, Santenay, Meursault, Puligny-Montrachet, Chassagne-Montrachet, Blagny, Monthélie, Auxey-Duresses, Chorey-lès-Beaune, Ladoix, Saint-Aubin, Saint-Romain, Maranges, Côte de Nuits-Villages, Côte de Beaune… | 4 | 10 | H |
| White | Meursault, Puligny-Montrachet, Chassagne-Montrachet | 3 | 10 | H |
| White | Saint-Aubin, Saint-Romain, Pernand-Vergelesses, Beaune, Savigny-lès-Beaune, Santenay, Auxey-Duresses, Ladoix, Marsannay…, Nuits-Saint-Georges, Monthélie, Chorey-lès-Beaune, Maranges, Aloxe-Corton, Fixin, Morey-Saint-Denis, Côte de Nuits-Villages, Côte de Beaune… | 2 | 7 | |
| Red | Mercurey, Givry, Rully | 3 | 8 | |
| White | Chablis, Pouilly-Fuissé, Pouilly-Loché, Pouilly-Vinzelles, Saint-Véran, Viré-Clessé, Mercurey, Givry, Rully, Montagny, Bouzeron, Saint-Bris, Vézelay | 1 | 5 | L, V |
| Red | Bourgogne…, Mâcon…, Coteaux Bourguignons, Irancy | 1 | 5 | H |
| White | Bourgogne…, Mâcon…, Coteaux Bourguignons, Petit Chablis | 1 | 4 | H |
| Red | Morgon, Moulin-à-Vent | 3 | 10 | H |
| Red | Fleurie, Chénas, Juliénas, Côte de Brouilly, Brouilly, Chiroubles, Régnié, Saint-Amour | 2 | 6 | |
| Red, White | Beaujolais… | 0 | 3 | |
| Red, White | … Nouveau, … Primeur | 0 | 1 | |
| Red | Pauillac, Margaux, Saint-Julien, Saint-Estèphe, Pessac-Léognan, Saint-Émilion Grand Cru… | 5 | 15 | H |
| Red | Pomerol | 6 | 18 | |
| Red | Haut-Médoc, Médoc, Moulis, Moulis-en-Médoc, Listrac-Médoc, Graves, Lalande-de-Pomerol, Fronsac, Canon-Fronsac | 4 | 10 | |
| Red | Saint-Émilion, … Saint-Émilion | 2 | 6 | H |
| Red | Bordeaux…, Blaye, Premières Côtes de Blaye, … Côtes de Bordeaux, Côtes de Bordeaux…, Côtes de Bourg, Premières Côtes de Bordeaux…, Graves de Vayres, Sainte-Foy-Bordeaux, Sainte-Foy Côtes de Bordeaux | 2 | 6 | |
| White | Pessac-Léognan | 3 | 10 | |
| White | Bordeaux…, … Côtes de Bordeaux, Côtes de Bordeaux…, Côtes de Bourg, Graves, Graves de Vayres, Entre-deux-Mers…, Sainte-Foy-Bordeaux | 0 | 3 | |
| White | Sauternes, Barsac | 5 | 25 | H |
| White | Cadillac, Loupiac, Sainte-Croix-du-Mont, Cérons, Monbazillac, Saussignac, Jurançon, Pacherenc du Vic-Bilh, Coteaux du Layon…, Coteaux de l'Aubance, Bonnezeaux, Quarts de Chaume…, … Sélection de Grains Nobles | 4 | 20 | |
| Red | Hermitage, Ermitage, Côte Rôtie, Cornas | 6 | 18 | |
| White | Hermitage, Ermitage | 5 | 15 | |
| Red | Saint-Joseph | 3 | 10 | H |
| Red | Crozes-Hermitage, Crozes-Ermitage | 2 | 5 | H |
| White | Condrieu, Château-Grillet, Saint-Joseph, Crozes-Hermitage, Crozes-Ermitage, Saint-Péray | 1 | 6 | |
| Red | Châteauneuf-du-Pape | 5 | 20 | H |
| White | Châteauneuf-du-Pape | 1 | 10 | H |
| Red | Gigondas, Vacqueyras, Rasteau, Cairanne, Vinsobres, Lirac, Beaumes de Venise | 3 | 10 | H |
| Red | Côtes du Rhône…, Ventoux, Luberon, Costières de Nîmes, Grignan-les-Adhémar, Côtes du Vivarais, Duché d'Uzès | 1 | 4 | H |
| Red | Bandol | 6 | 16 | H |
| Red | Côtes de Provence…, Coteaux d'Aix-en-Provence, Les Baux de Provence, Coteaux Varois en Provence, Palette, Bellet, Cassis, Vin de Corse…, Patrimonio, Ajaccio | 2 | 7 | |
| Red | Cahors, Madiran | 4 | 10 | H |
| Red | Bergerac, Côtes de Bergerac, Pécharmant, Buzet, Fronton, Gaillac…, Irouléguy, Marcillac, Côtes de Duras, Côtes du Marmandais, Saint-Mont, Béarn, Tursan | 2 | 6 | |
| Red | Pic Saint-Loup, Terrasses du Larzac, La Clape, Corbières-Boutenac, Minervois-La Livinière, Faugères, Saint-Chinian…, Fitou, Côtes du Roussillon Villages…, Collioure, Maury Sec, Languedoc Montpeyroux | 3 | 8 | |
| Red | Languedoc…, Corbières, Minervois, Côtes du Roussillon, Cabardès, Limoux, Malepère | 1 | 5 | |
| White | Côtes du Rhône…, Ventoux, Luberon, Costières de Nîmes, Lirac, Vacqueyras, Cairanne, Rasteau, Vinsobres, Gigondas, Bandol, Côtes de Provence…, Coteaux d'Aix-en-Provence, Les Baux de Provence, Coteaux Varois en Provence, Palette, Bellet, Cassis, Vin de Corse…, Patrimonio, Ajaccio, Languedoc…, Picpoul de Pinet, La Clape, Corbières, Minervois, Faugères, Saint-Chinian…, Côtes du Roussillon…, Collioure, Limoux, Clairette du Languedoc…, Bergerac, Côtes de Bergerac, Buzet, Gaillac…, Irouléguy, Côtes de Duras, Saint-Mont, Tursan, Jurançon Sec, Pacherenc du Vic-Bilh Sec | 0 | 3 | H |
| Red | Chinon, Bourgueil, Saint-Nicolas-de-Bourgueil, Saumur…, Anjou… | 3 | 10 | H |
| Red | Sancerre, Menetou-Salon, Touraine…, Reuilly, Cheverny, Coteaux du Giennois, Coteaux du Loir, Valençay, Saint-Pourçain, Côte Roannaise, Côtes du Forez, Côtes d'Auvergne…, Fiefs Vendéens… | 1 | 5 | H |
| White | Savennières… | 5 | 15 | H |
| White | Vouvray, Montlouis-sur-Loire, Jasnières, Coteaux du Loir, Saumur…, Anjou… | 2 | 10 | H |
| White | Sancerre, Pouilly-Fumé, Blanc Fumé de Pouilly, Pouilly-sur-Loire, Menetou-Salon, Quincy, Reuilly, Touraine…, Cheverny, Cour-Cheverny, Coteaux du Giennois, Valençay, Chinon | 1 | 5 | H |
| White | Muscadet…, Gros Plant du Pays Nantais, Fiefs Vendéens… | 1 | 5 | H, L |
| White | Alsace Grand Cru…, Altenberg…, Brand, Eichberg, Engelberg, Florimont, Frankstein, Froehn, Furstentum, Geisberg, Gloeckelberg, Goldert, Hatschbourg, Hengst, Kaefferkopf, Kanzlerberg, Kastelberg, Kessler, Kirchberg…, Kitterlé, Mambourg, Mandelberg, Marckrain, Moenchberg, Muenchberg, Ollwiller, Osterberg, Pfersigberg, Pfingstberg, Praelatenberg, Rangen, Rosacker, Saering, Schlossberg, Schoenenbourg, Sommerberg, Sonnenglanz, Spiegel, Sporen, Steinert, Steingrubler, Steinklotz, Vorbourg, Wiebelsberg, Wineck-Schlossberg, Winzenberg, Zinnkoepflé, Zotzenberg | 4 | 14 | |
| Red, White | Alsace… | 1 | 5 | |
| White | Château-Chalon | 6 | 40 | |
| Red, White | Arbois…, Côtes du Jura, L'Étoile, Vin de Savoie…, Roussette…, Seyssel, Bugey… | 1 | 6 | |
| Red, White | Vin de France, Pays d'Oc…, Côtes Catalanes…, Côtes de Gascogne…, Ardèche…, Pays d'Hérault…, Méditerranée…, Collines Rhodaniennes, Var…, Vaucluse…, Gard, Cévennes, Aude…, Val de Loire…, Alpilles, Pays des Bouches-du-Rhône…, Île de Beauté…, Vin des Allobroges, Côtes de Thongue…, Coteaux de Béziers, Saint-Guilhem-le-Désert… | 0 | 3 | |
| Sparkling | Champagne…, Ambonnay…, Avenay…, Avize…, Ay…, Bergères-les-Vertus…, Bisseuil…, Bouzy…, Chamery…, Chigny-les-Rosés…, Chouilly…, Cramant…, Cuis…, Cumières…, Dizy…, Écueil…, Grauves…, Hautvillers…, Le Mesnil…, Les Mesneux…, Louvois…, Ludes…, Mailly-Champagne…, Mareuil-sur-Ay…, Oger…, Pierry…, Puisieulx…, Rilly-la-Montagne…, Sillery…, Taissy…, Trois-Puits…, Vertus…, Verzenay…, Verzy…, Villedommange…, Villers-Allerand…, Villers-Marmery… | 5 | 15 | |
| Sparkling | …, Crémant…, Blanquette…, Clairette de Die | 0 | 3 | H |
| Rosé | Bandol, Tavel | 1 | 4 | H |
| Rosé | …, Cabernet d'Anjou, Rosé d'Anjou, Rosé de Loire, Rosé des Riceys, Coteaux Champenois, Crémant…, Corse…, Sable de Camargue, Comté Tolosan…, Bouches-du-Rhône…, Alpes-de-Haute-Provence, Périgord…, Maures, Pierrevert, Côtes de Thau, Charentais…, Drôme…, Roussillon, Atlantique, Coteaux du Pont du Gard, Orléans, Moselle, Urfé…, Côte Vermeille, Coteaux de Narbonne, Coteaux de l'Auxois | 0 | 2 | |

## Classified estates

The estate has to be recorded, with one of the appellations of the list. These years then replace those of the appellation.
Second wines are left out: they have a name of their own.
In Margaux and Saint-Estèphe, the crus bourgeois supérieurs keep the years of the appellation, which are already longer. No duration by classification was found: these are choices
of this project.

| Classification | Color | From | To |
|---|---|---|---|
| Médoc 1855, first growths | Red | 12 | 40 |
| Médoc 1855, other growths | Red | 8 | 25 |
| Sauternes 1855, Yquem | White | 10 | 50 |
| Sauternes 1855, other growths | White | 6 | 30 |
| Graves 1959, reds | Red | 8 | 20 |
| Graves 1959, whites | White | 4 | 15 |
| Saint-Émilion 2022, premiers grands crus classés | Red | 8 | 25 |
| Saint-Émilion 2022, grands crus classés | Red | 6 | 18 |
| Crus bourgeois 2025, exceptionnels | Red | 6 | 15 |
| Crus bourgeois 2025, supérieurs | Red | 5 | 12 |
| Provence, crus classés | Red | 3 | 10 |

The estates, by classification. "or" gives another usual name of the same estate. Lists of the sources:

- 1855, reds and Sauternes: [Wine Spectator](https://www.winespectator.com/articles/the-1855-bordeaux-classification-3491),
  [BKWine](https://www.bkwine.com/features/wine-regions/the-1855-classification-of-wine-estates-in-bordeaux/).
- Graves 1959: [Conseil interprofessionnel du vin de Bordeaux](https://www.bordeaux.com/en/classifications/graves),
  [Wikipedia](https://en.wikipedia.org/wiki/Classification_of_Graves_wine) for the colors.
- Saint-Émilion 2022: [INAO](https://www.inao.gouv.fr/saint-emilion-grand-cru-classement-prochaine-decennie), read on the
  page itself. It is revised about every ten years.
- Crus bourgeois 2025: [Mentions du vin](https://www.abcduvin.com/index.php/term/,6c53aa9f5fa7b1706e53b1aaacad.xhtml) and
  [iDealwine](https://www.idealwine.net/crus-bourgeois-exceptionnels-la-locomotive-du-medoc/), from extracts. The numbers match the
  14 and 36 of the [Alliance des Crus Bourgeois du Médoc](https://www.crus-bourgeois.com/wp-content/uploads/2025/02/Liste-Classement-2025-Crus-Bourgeois-du-Medoc-web.pdf),
  whose list could not be opened. It is for the 2023 to 2027 vintages, but is used here for all of them. The next one is expected in 2030.
- Provence: [iDealwine](https://www.idealwine.net/decryptage-les-crus-classes-des-cotes-de-provence/),
  [Vinatis](https://www.vinatis.com/crus-classes-de-provence). The 18 names come from the two lists together.

| Classification | Appellations | Estates |
|---|---|---|
| Médoc 1855, first growths | Pauillac | Lafite Rothschild or Lafite, Latour, Mouton Rothschild |
| Médoc 1855, first growths | Margaux | Margaux |
| Médoc 1855, first growths | Pessac-Léognan, Graves | Haut-Brion |
| Médoc 1855, other growths | Margaux | Rauzan-Ségla, Rauzan-Gassies, Durfort-Vivens, Lascombes, Brane-Cantenac, Kirwan, d'Issan, Giscours, Malescot Saint-Exupéry, Boyd-Cantenac, Cantenac-Brown, Palmer, Desmirail, Ferrière, Marquis d'Alesme or Marquis d'Alesme Becker, Pouget, Prieuré-Lichine, Marquis de Terme, Dauzac, du Tertre |
| Médoc 1855, other growths | Saint-Julien | Léoville-Las Cases, Léoville Poyferré, Léoville Barton, Gruaud Larose, Ducru-Beaucaillou, Lagrange, Langoa Barton, Saint-Pierre, Talbot, Branaire-Ducru, Beychevelle |
| Médoc 1855, other growths | Pauillac | Pichon Baron or Pichon Longueville Baron or Pichon-Longueville, Pichon Longueville Comtesse de Lalande or Pichon Comtesse or Pichon Lalande or Pichon Comtesse de Lalande, Duhart-Milon, Pontet-Canet, Batailley, Haut-Batailley, Grand-Puy-Lacoste, Grand-Puy Ducasse, Lynch-Bages, Lynch-Moussas, d'Armailhac, Haut-Bages Libéral, Pédesclaux, Clerc Milon, Croizet-Bages |
| Médoc 1855, other growths | Saint-Estèphe | Cos d'Estournel, Montrose, Calon-Ségur, Lafon-Rochet, Cos Labory |
| Médoc 1855, other growths | Haut-Médoc | La Lagune, La Tour Carnet, Belgrave, Camensac, Cantemerle |
| Sauternes 1855, Yquem | Sauternes | d'Yquem |
| Sauternes 1855, other growths | Sauternes, Barsac | La Tour Blanche, Lafaurie-Peyraguey, Clos Haut-Peyraguey, Rayne Vigneau, Suduiraut, Coutet, Climens, Guiraud, Rieussec, Rabaud-Promis, Sigalas Rabaud, Myrat, Doisy Daëne, Doisy-Dubroca, Doisy-Védrines, d'Arche, Filhot, Broustet, Nairac, Caillou, Suau, de Malle, Romer, Romer du Hayot, Lamothe, Lamothe Guignard |
| Graves 1959, reds | Pessac-Léognan, Graves | Bouscaut, Carbonnieux, Domaine de Chevalier, Fieuzal, Haut-Bailly, La Mission Haut-Brion, La Tour Haut-Brion, Latour-Martillac, Malartic-Lagravière, Olivier, Pape Clément, Smith Haut Lafitte |
| Graves 1959, whites | Pessac-Léognan, Graves | Bouscaut, Carbonnieux, Domaine de Chevalier, Couhins, Couhins-Lurton, Latour-Martillac, Laville Haut-Brion, Malartic-Lagravière, Olivier |
| Saint-Émilion 2022, premiers grands crus classés | Saint-Émilion Grand Cru, Saint-Émilion | Figeac, Pavie, Beau-Séjour Bécot, Beauséjour or Beauséjour Duffau-Lagarrosse or Beauséjour Héritiers Duffau-Lagarrosse, Bélair-Monange, Canon, Canon la Gaffelière, Clos Fourtet, La Mondotte, Larcis Ducasse, Pavie Macquin, Troplong Mondot, Trotte Vieille or Trottevieille, Valandraud |
| Saint-Émilion 2022, grands crus classés | Saint-Émilion Grand Cru, Saint-Émilion | Badette, Balestard la Tonnelle, Barde-Haut, Bellefont-Belcier, Bellevue, Berliquet, Boutisse, Cadet-Bon, Cap de Mourlin, Chauvin, Clos de Sarpe, Corbin, Corbin Michotte, Côte de Baleau, Croix de Labrie, Dassault, de Ferrand, de Pressac, Destieux, Faugères, Fleur Cardinale, Fombrauge, Fonplégade, Fonroque, Franc Mayne, Grand Corbin, Grand Corbin-Despagne, Grand Mayne, Guadet, Haut-Sarpe, Jean Faure, La Commanderie, La Confession, La Couspaude, La Croizille, La Dominique, La Fleur Morange, La Marzelle, La Serre, La Tour Figeac, Laniote, Larmande, Laroque, Laroze, Le Châtelet, Le Prieuré, Mangot, Monbousquet, Montlabert, Montlisse, Moulin du Cadet, Péby Faugères, Petit Faurie de Soutard, Ripeau, Rochebelle, Rol Valentin, Saint-Georges Côte Pavie, Sansonnet, Soutard, Tour Baladoz, Tour Saint-Christophe, Villemaurine, Yon-Figeac, Clos Badon Thunevin, Clos de l'Oratoire, Clos des Jacobins, Clos Dubreuil, Clos Saint-Julien, Clos Saint-Martin, Couvent des Jacobins, Lassègue |
| Crus bourgeois 2025, exceptionnels | Médoc | La Cardonne, Castéra, Laujac |
| Crus bourgeois 2025, exceptionnels | Haut-Médoc | Malescasse, de Malleret, Paloumey, Reysson, du Taillan |
| Crus bourgeois 2025, exceptionnels | Listrac-Médoc | Reverdi |
| Crus bourgeois 2025, exceptionnels | Margaux | d'Arsac, Mongravey, Paveil de Luze |
| Crus bourgeois 2025, exceptionnels | Saint-Estèphe | Le Crock, Laffitte Carcasset |
| Crus bourgeois 2025, supérieurs | Médoc, Haut-Médoc, Moulis, Moulis-en-Médoc, Listrac-Médoc | Beaumont, Bel Air Gloria, Biston-Brillette, La Branne, du Cartillon, Cissac, Clos la Bohème, de Côme, Dillon, Escot, Fleur la Mothe, La Fortune, La France Delhomme, Greysac, Haut-Bana, Labadie, Lalaudey, Lamothe Bergeron, Lestage Simon, Liversan, Magnol, Meyre, du Moulin Rouge, La Mouline, Noaillac, Patache d'Aux, Peyrabon, Peyrat-Fourthon, Pierre de Montignac, Poitevin, Pontoise Cabarrus, Preuillac, Ramage la Batisse, Saint-Hilaire, Tour des Termes, Les Tuileries |
| Provence, crus classés | Côtes de Provence… | Minuty, Rimauresq, Sainte-Roseline, La Clapière, L'Aumérade, Saint-Maur, Saint-Martin, Brégançon, Clos Mireille, de Selle, Mauvanne, La Croix, Clos Cibonne, Galoupet, Sainte-Marguerite, Roubine, Noyer, Jas d'Esclans |
