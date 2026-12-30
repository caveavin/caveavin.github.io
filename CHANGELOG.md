# Changelog

Format based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), versions following
[SemVer](https://semver.org/).

## Unreleased

## 0.22.0 - 2026-12-30

### Added

- The wines drunk during the same outing are gathered in the journal. After saving a wine, another one can be added without typing the date, the
  place and the occasion again, which can be corrected for all of them at once.
  ([#183](https://github.com/caveavin/caveavin.github.io/issues/183))
- The wines can be sorted by color, by the year to drink them, by appellation or by name, under headings. They are sorted by color at first. The
  choice is kept on the device.
  ([#188](https://github.com/caveavin/caveavin.github.io/issues/188))
- A wine drunk outside the cellar can be recorded as served by the glass, of 12.5 cl or any other volume.
  ([#184](https://github.com/caveavin/caveavin.github.io/issues/184))

### Changed

- The list of wines is easier to read: the name stands out, with the number of bottles in the cellar on its right. The bottles consumed, given or
  drunk elsewhere are only in the sheet of the wine.
  ([#187](https://github.com/caveavin/caveavin.github.io/issues/187))
- In Safari, a test command damaged by safaridriver, which never ran, is sent again once. One that got lost is noticed at once, not after a minute.
  A run in Safari has 20 minutes instead of 10.
  ([#179](https://github.com/caveavin/caveavin.github.io/issues/179))
- When a test fails in Safari, its log tells whether safaridriver had damaged a message, which tells a failure of the tool from one of the app.
  A search for an element is sent again too when it was damaged.
  ([#181](https://github.com/caveavin/caveavin.github.io/issues/181))

## 0.21.0 - 2026-12-26

### Changed

- The journal has a search and filters of its own: by the wine, but also by place, occasion, dishes, impressions, rating, year, and what became
  of the bottle. ([#170](https://github.com/caveavin/caveavin.github.io/issues/170))
- The buttons and highlights take the color of the wine shown, such as yellow for a white one, or that of the only color filtered.
  ([#172](https://github.com/caveavin/caveavin.github.io/issues/172))
- The end-to-end tests show each result as soon as it is known: the log of a run that was stopped tells how far it went.
  ([#177](https://github.com/caveavin/caveavin.github.io/issues/177))

## 0.20.0 - 2026-12-26

### Added

- A bottle can be taken along to a meal: it leaves its slot, without counting as drunk. After the meal, it is recorded as drunk with the day,
  the place and the occasion already filled in, given away, or put back in the cellar.
  ([#164](https://github.com/caveavin/caveavin.github.io/issues/164))
- The dishes eaten with a bottle can be recorded when it is drunk, from the cellar or elsewhere, and are shown in the journal.
  ([#165](https://github.com/caveavin/caveavin.github.io/issues/165))

### Changed

- The rating, impressions, dishes and place of a bottle drunk from the cellar can be corrected in the journal, as its date and occasion already could.
  ([#165](https://github.com/caveavin/caveavin.github.io/issues/165))

## 0.19.0 - 2026-12-26

### Added

- A bottle drunk outside the cellar, such as at a restaurant or with friends, is recorded from the journal with its wine, the photo of
  its label, the day, the place, the occasion, a rating and impressions. It never counts as a bottle of the cellar.
  ([#157](https://github.com/caveavin/caveavin.github.io/issues/157))

### Changed

- The files that read photos are asked for again when their download fails for a moment, which no longer stops the tests, a release or a
  deployment. ([#161](https://github.com/caveavin/caveavin.github.io/issues/161))

## 0.18.0 - 2026-12-25

### Changed

- When a browser stops answering during the tests, their log tells whether its driver or the page is concerned.
  A scenario is run once more only if the log proves that the driver of Safari damaged a command.
  ([#136](https://github.com/caveavin/caveavin.github.io/issues/136))
- A version is published with a button on GitHub, also from a phone.
  ([#137](https://github.com/caveavin/caveavin.github.io/issues/137))
- The changes of a version are gathered in its own branch, and reviewed together in one pull request.
  ([#141](https://github.com/caveavin/caveavin.github.io/issues/141))

### Fixed

- In the form, a black label is cropped around its text when it cannot be told from the glass, and its barcode is no longer kept in its
  place. The alcohol content and the size of the bottle are looked for again on the cropped back label when they are missing.
  ([#139](https://github.com/caveavin/caveavin.github.io/issues/139))
- A black label, on the front or on the back, is flattened like a light one, even with only a few words on it. The front one is then read
  again, which can find small or golden letters.
  ([#144](https://github.com/caveavin/caveavin.github.io/issues/144))
- A black label is also flattened when a medal goes over its edge, and when its photo is added from the screen of a wine.
  ([#146](https://github.com/caveavin/caveavin.github.io/issues/146))
- The text of a black label is level once flattened, even when a medal or a reflection hides an edge.
  ([#148](https://github.com/caveavin/caveavin.github.io/issues/148))
- While a black label is looked for, the form says so, instead of already saying that it was not found.
  ([#150](https://github.com/caveavin/caveavin.github.io/issues/150))
- The flat label of a black bottle is kept even when the wine is saved, or the photo touched, before this label is found.
  ([#152](https://github.com/caveavin/caveavin.github.io/issues/152))
- The screen of a wine shows its photo even when it is opened before this photo is saved.
  ([#154](https://github.com/caveavin/caveavin.github.io/issues/154))

## 0.17.0 - 2026-12-24

### Changed

- The app opens in about three seconds at most on a weak connection, with the version already on the device. The new version is then
  given at the next opening.
  ([#121](https://github.com/caveavin/caveavin.github.io/issues/121))
- The map of a large cellar is drawn faster.
  ([#127](https://github.com/caveavin/caveavin.github.io/issues/127))
- The technical documentation is split by subject, corrected, and describes how a change travels between devices.
  ([#132](https://github.com/caveavin/caveavin.github.io/issues/132))
- Two UML diagrams show the layers and the deployment of the app in the technical documentation.
  ([#134](https://github.com/caveavin/caveavin.github.io/issues/134))
- The code of the cellar and of the dialogs is split into smaller modules, and the tests check the layer of each one. What a photo
  fills in a form now has unit tests. The measurement of the tests, which always reported a perfect result, works again and covers all
  the logic and services.
  ([#128](https://github.com/caveavin/caveavin.github.io/issues/128), [#129](https://github.com/caveavin/caveavin.github.io/issues/129), [#130](https://github.com/caveavin/caveavin.github.io/issues/130), [#131](https://github.com/caveavin/caveavin.github.io/issues/131))

### Fixed

- A cellar created again under the name of a deleted one, on another device, could be missed or mixed with the old one. A cellar is
  now recognized by its identifier.
  ([#115](https://github.com/caveavin/caveavin.github.io/issues/115))
- A problem with one cellar no longer hides the new cellars of the other devices, and the message tells which file is concerned.
  ([#116](https://github.com/caveavin/caveavin.github.io/issues/116))
- Replacing a cellar by a backup could hide a bottle when the file placed two in the same slot. One of them is now unplaced.
  ([#117](https://github.com/caveavin/caveavin.github.io/issues/117))
- Synchronization could stay "in progress" until the app was closed, when GitHub stopped answering.
  ([#118](https://github.com/caveavin/caveavin.github.io/issues/118))
- Too many requests to GitHub are no longer reported as a problem of the token, nor a file over 1 MB as damaged.
  ([#119](https://github.com/caveavin/caveavin.github.io/issues/119))
- The app opens and explains the problem when the storage of the device is full, or when the list of cellars or the synchronization
  settings are damaged. A damaged list is made again from the cellars saved on the device. A cellar that cannot be read is no longer
  listed under the name of the first one, and can be renamed without losing its synchronization.
  ([#120](https://github.com/caveavin/caveavin.github.io/issues/120))
- After an update, the app could run with files of two versions. A version is now kept and given as a whole, with its own files to read
  photos, and the files that are no longer used are erased.
  ([#121](https://github.com/caveavin/caveavin.github.io/issues/121))
- Saving the form while the photo of the front label was being prepared lost this photo. The label of a lying bottle no longer has to be
  read before the form can be saved, and a download that stopped ends after one minute.
  ([#122](https://github.com/caveavin/caveavin.github.io/issues/122))
- A drinking window can no longer end before it starts.
  ([#123](https://github.com/caveavin/caveavin.github.io/issues/123))
- Buying a wine of the wishlist could add the bottles twice.
  ([#124](https://github.com/caveavin/caveavin.github.io/issues/124))
- The name of an exported file has the date of the device, no longer the one in UTC.
  ([#125](https://github.com/caveavin/caveavin.github.io/issues/125))
- Screen readers announce the title of each dialog.
  ([#126](https://github.com/caveavin/caveavin.github.io/issues/126))

### Security

- The page that reads the photos only works in its sandbox, and app files changed on the device are replaced at the next opening.
  ([#133](https://github.com/caveavin/caveavin.github.io/pull/133))

## 0.16.0 - 2026-12-24

### Added

- A French wine without a drinking window shows an estimate, from its vintage, its appellation and its color, or from its
  classification for the best-known estates. It is not saved and does not count in "Drink soon".
  [The durations and their sources](https://github.com/caveavin/caveavin.github.io/blob/main/docs/aging.md) can be read in the documentation.
  ([#70](https://github.com/caveavin/caveavin.github.io/issues/70))
- The alcohol content of a wine and the size of each bottle can be recorded, and are read on the front or back label.
  ([#112](https://github.com/caveavin/caveavin.github.io/issues/112))

### Changed

- The search is also in "Cellar": on the map, the bottles that match stand out and the others fade.
  ([#105](https://github.com/caveavin/caveavin.github.io/issues/105))
- The filters open from a button next to the search. Besides "Drink soon", the color and the grape variety, they cover the
  appellation, estate, vintage, food pairings and town. Several values can be chosen for each, and the active filters are
  shown below the search, to remove them one by one or all at once.
  ([#109](https://github.com/caveavin/caveavin.github.io/issues/109))

## 0.15.0 - 2026-12-23

### Added

- A bottle can leave the cellar as a gift, with a date, for whom and for what occasion. It is not counted as consumed.
  ([#96](https://github.com/caveavin/caveavin.github.io/issues/96))
- The occasion on which a bottle was drunk can be noted, apart from the impressions.
  ([#96](https://github.com/caveavin/caveavin.github.io/issues/96))
- A bottle recorded as drunk or given by mistake can be put back in the cellar.
  ([#97](https://github.com/caveavin/caveavin.github.io/issues/97))
- The photo of the back label is read too: it fills in the grape varieties and the drinking window. That of a wine already in the
  cellar can be read as well.
  ([#99](https://github.com/caveavin/caveavin.github.io/issues/99))
- Food pairings and town of the estate, read on the front or back label, and found by the search.
  ([#102](https://github.com/caveavin/caveavin.github.io/issues/102))

### Changed

- In the add form, a known wine is found by typing a few letters, instead of going through a long list.
  ([#101](https://github.com/caveavin/caveavin.github.io/issues/101))
- "Consumed" is now "Journal": it lists the bottles drunk and those given away.
  ([#96](https://github.com/caveavin/caveavin.github.io/issues/96))

## 0.14.0 - 2026-12-23

### Added

- Two photos per wine, the front and back labels, synchronized with the cellar. They can be taken in the add form, where the
  front one also fills in the fields. A deleted photo is erased from every device and from the files of the data repository, but
  stays in its history. Exports do not contain the photos.
  ([#12](https://github.com/caveavin/caveavin.github.io/issues/12))
- The label is cropped from its photo and shown flat, as if it were off the bottle. That of a lying bottle is turned upright, and
  its text is read. The whole photo can be kept instead.
  ([#93](https://github.com/caveavin/caveavin.github.io/issues/93))

### Changed

- The photo of a label is read better, above all with an iPhone: the labels of the bottles beside it are ignored, and narrow
  capitals are no longer skipped. ([#61](https://github.com/caveavin/caveavin.github.io/issues/61))

## 0.13.1 - 2026-12-23

### Changed

- Once a first photo of a label was read, the next ones are also read without a connection.
  ([#84](https://github.com/caveavin/caveavin.github.io/issues/84))
- The photo of a label is read better: lines that go around the bottle are followed, "Château" is completed when the edge hides
  its first letters, and small lines are no longer taken for the name.
  ([#61](https://github.com/caveavin/caveavin.github.io/issues/61))

## 0.13.0 - 2026-12-23

### Added

- After a photo of the label or while typing, the closest French wines are suggested, from the LWIN list of Liv-ex.
  ([#69](https://github.com/caveavin/caveavin.github.io/issues/69))
- The grape varieties of a wine, chosen from a list and sorted by percentage, and a filter by variety.
  ([#68](https://github.com/caveavin/caveavin.github.io/issues/68))

### Changed

- The photo of a label fills in the estate even when the wine bears its name, and prefers a precise appellation to "Grand vin de
  Bordeaux". ([#69](https://github.com/caveavin/caveavin.github.io/issues/69))
- The photo of a label recognizes the French appellations of the official list of INAO, about 700.
  ([#69](https://github.com/caveavin/caveavin.github.io/issues/69))
- The day a bottle was drunk can be chosen, then corrected from its record.
  ([#67](https://github.com/caveavin/caveavin.github.io/issues/67))

## 0.12.3 - 2026-12-23

There is no version 0.12.2: its tag was created by mistake, before the version was ready.

### Fixed

- On iPhone, the list of known wines no longer opens by itself when adding a bottle.
  ([#59](https://github.com/caveavin/caveavin.github.io/issues/59))
- On iPhone, the keyboard no longer hides the buttons of a form. They also stay visible in long forms, on every device.
  ([#60](https://github.com/caveavin/caveavin.github.io/issues/60))

## 0.12.1 - 2026-12-23

### Fixed

- The photo of a label is read in Chrome too, on Android and on a computer: the reader never started there.
  ([#54](https://github.com/caveavin/caveavin.github.io/issues/54))

## 0.12.0 - 2026-12-23

### Added

- The add forms, for bottles and wishes, can be filled in from a photo of the label, taken or already saved. It is read on
  the device, by a library isolated from the rest of the app and from the network.
  ([#13](https://github.com/caveavin/caveavin.github.io/issues/13))

## 0.11.1 - 2026-12-22

### Changed

- The "Bottles" tab is now called "Wines".
  ([#49](https://github.com/caveavin/caveavin.github.io/issues/49))

## 0.11.0 - 2026-12-22

**Update every device.** This version changes the data format. A device on an older version keeps its data, but stops
synchronizing until it is updated. The original data is kept, on the device and in the data repository.

### Added

- Each wine has a record of its own, with its bottles in the cellar and consumed, its average rating and its notes. Editing it
  changes all its bottles.
  ([#45](https://github.com/caveavin/caveavin.github.io/issues/45))
- Finished wines are listed in "Bottles". They can be edited, and put back in the wishes.
  ([#45](https://github.com/caveavin/caveavin.github.io/issues/45))
- When adding bottles, a wine already known can be chosen to fill in the form.
  ([#47](https://github.com/caveavin/caveavin.github.io/issues/47))

### Changed

- "Bottles" shows one line per wine, with the number of bottles in the cellar and consumed, and the average
  rating.
  ([#45](https://github.com/caveavin/caveavin.github.io/issues/45))
- The "Map" tab is now called "Cellar", and "Take off the map" is now "Free the slot".
  ([#45](https://github.com/caveavin/caveavin.github.io/issues/45))
- An unplaced bottle has a "Place in the cellar" button.
  ([#45](https://github.com/caveavin/caveavin.github.io/issues/45))
- The drinking window is common to the bottles of a wine. When they differed, the most recently changed one is kept.
  ([#45](https://github.com/caveavin/caveavin.github.io/issues/45))

## 0.10.0 - 2026-12-22

### Changed

- Editing a bottle can also change the identical ones, in one go. Only the fields that were changed are copied.
  ([#42](https://github.com/caveavin/caveavin.github.io/issues/42))

## 0.9.0 - 2026-12-22

### Added

- Wishlist, in the new "Wishes" tab: wines to buy, with maximum price, where to buy them and number wanted. Once bought, a wine
  joins the chosen cellar.
  ([#39](https://github.com/caveavin/caveavin.github.io/issues/39))
- Tapping a consumed bottle shows its record.
  ([#39](https://github.com/caveavin/caveavin.github.io/issues/39))

## 0.8.1 - 2026-12-22

### Fixed

- An export no longer contains the deleted bottles and wine shelves.
  ([#36](https://github.com/caveavin/caveavin.github.io/issues/36))

## 0.8.0 - 2026-12-22

### Added

- "See on the map" button in the record of a bottle.
  ([#33](https://github.com/caveavin/caveavin.github.io/issues/33))

### Changed

- New interface, closer to a mobile app: navigation at the bottom of the screen, records and forms in a sheet, clearer map
  and settings, light and dark themes. "About" and the wine shelves are in the settings. The name search is in "Bottles".
  The app needs iOS 16, Chrome 108, Firefox 121 or later.
  ([#33](https://github.com/caveavin/caveavin.github.io/issues/33))
- Guides updated for the new interface and for several cellars, with a way to restore any cellar.
  ([#33](https://github.com/caveavin/caveavin.github.io/issues/33))

## 0.7.1 - 2026-12-22

### Changed

- Clearer words. English: "Wine cellar", "Wine shelf", "Row" and "Consumed bottles". French: « Casier à vin »,
  « Clayette » and « Bouteilles consommées ».
  ([#16](https://github.com/caveavin/caveavin.github.io/issues/16))

## 0.7.0 - 2026-12-22

### Added

- Several cellars, each with its own bottles. They are created, renamed and deleted in "Settings", and shared through
  one branch each in the data repository.
  ([#27](https://github.com/caveavin/caveavin.github.io/issues/27))

### Changed

- Changelog entries link to their issue.
  ([#29](https://github.com/caveavin/caveavin.github.io/issues/29))

## 0.6.1 - 2026-12-22

### Added

- User guide: installing the app with Firefox on Linux.
- End-to-end test of the procedure that restores an earlier state of the cellar.
- More unit tests on dates, damaged files, GitHub errors and limits, and a script that measures what the tests detect.
  ([#19](https://github.com/caveavin/caveavin.github.io/issues/19))

### Changed

- **New address: <https://caveavin.github.io/>.** The old one no longer works. Install the app again and set up
  synchronization with a new token.
  ([#25](https://github.com/caveavin/caveavin.github.io/issues/25))
- Every change starts from an issue with a type. The project rules, scope and repository settings are documented.
  ([#9](https://github.com/caveavin/caveavin.github.io/issues/9), [#21](https://github.com/caveavin/caveavin.github.io/issues/21))

### Fixed

- An invalid rating in a damaged file no longer prevents the "History" tab from opening.
  ([#23](https://github.com/caveavin/caveavin.github.io/issues/23))

### Security

- Release workflow: third-party tools no longer run in the job that can write to the repository.
- GitHub actions are pinned to a commit.

## 0.6.0 - 2026-12-22

### Added

- English interface, in addition to French. The app follows the language of the device, and the choice can be changed in
  the settings.
- ESLint and type checking, required for each change. Development only: the published app still has no dependency.

### Changed

- The guides quote the English labels.
- App split into layered modules, with rules checked by the tests. Errors are identified by codes.
- End-to-end tests in Firefox, run on GitHub for each change.
- `main` only accepts pull requests whose tests pass.
- Prices are displayed in the format of the chosen language.

### Fixed

- Stopping synchronization during an exchange no longer lets its result through.

## 0.5.0 - 2026-12-22

### Added

- User guide, troubleshooting guide and technical documentation in `docs/`.
- Version number at the bottom of every page.
- Copyright holder shown as Vivien Godard in the license.
- « À propos » tab with the license, privacy information and links.

### Changed

- Documentation, code comments, tests and tooling are now in English. The app interface stays in French.
- App files moved to `app/`, contributing and security policies to `.github/`.

## 0.4.0 - 2026-12-22

### Added

- Automatic migration of older data formats, with a copy of the original.
- Message asking to update the app when the cellar uses a newer format.

### Fixed

- Information added by a newer version is no longer erased by an outdated device.
- App files are revalidated each time the app opens, so that two versions are never mixed.

## 0.3.0 - 2026-12-22

### Added

- Synchronization between devices through a private GitHub repository, with merging of changes.

### Changed

- A new cellar starts with one shelf of 4 levels with 8 slots each.
- GitHub Actions updated, and future updates grouped monthly.

## 0.2.0 - 2026-12-22

### Added

- Documentation, license, GitHub templates, continuous integration and deployment workflow.
- Rules and guardrails for AI assistance.
- Version management: number shown in the settings, preparation script and GitHub releases.

## 0.1.0 - 2026-12-22

### Added

- Cellar map, bottle records, search, history of drunk bottles, export and import.
- Offline support.
