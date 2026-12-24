# Technical documentation

## Overview

The app is a static site: HTML, CSS and JavaScript modules, with no framework and
nothing to compile. The only dependency reads photos, in a sandbox. The names of the French appellations and
the list of French wines are open data, generated once and kept in the repository.
Before deploying, `scripts/vendor.py` downloads the files of this dependency. The rest of `app/` is deployed as is.

| Path | Role |
|---|---|
| `app/index.html`, `app/style.css` | Page structure, Content-Security-Policy and styles |
| `app/sw.js` | Service worker: network first, cache when offline |
| `app/js/` | JavaScript modules, described below |
| `app/ocr/` | Reading of the photo of a label, in a sandbox. `vendor/` holds the only third-party code |
| `tests/` | Unit tests, run in the browser or with Node.js |
| `tests/e2e/` | End-to-end tests in the real Chrome, Firefox and Safari. `browsers.py` drives them |
| `scripts/vendor.py` | Downloads the third-party files of `app/ocr/vendor/`, and refuses any that is not the expected one |
| `scripts/appellations.py` | Writes `app/js/appellations.js` again from the official list of INAO |
| `app/wines.txt`, `scripts/wines.py` | French wines the app can suggest, and the script that writes them from the LWIN database |
| `docs/aging.md`, `scripts/aging.py` | How long wines are kept, with the sources, and the script that converts it to `app/js/agingtable.js` |
| `scripts/mutate.py` | Measures which errors the unit tests detect |
| `types/app.d.ts` | Types of the data and services, used for checking only |
| `eslint.config.js`, `tsconfig.json` | Configuration of the development tools |

## Architecture

Modules are layered, and each one only uses the layers below it.

| Layer | Module | Responsibility |
|---|---|---|
| Startup | `main.js` | Language, navigation, redrawing, events |
| Screens | `views.js`, `dialogs.js` | What each screen and dialog displays |
| Shared by the screens | `context.js` | Creates the store and the syncer, state of the interface, common texts |
| Interface tools | `components.js`, `dom.js`, `i18n.js`, `photo.js` | Icons and list rows, building elements, displayed text in each language, reading a photo |
| Services | `store.js`, `album.js`, `syncer.js` | Saving the cellars and the photos on the device; when to synchronize |
| Logic | `model.js`, `label.js`, `backlabel.js`, `details.js`, `flatten.js`, `wines.js`, `aging.js`, `sync.js` | Cellar rules, validation, migration and merging; sorting the lines read on a front or back label; unrolling a label; suggesting wines from a list; estimating a drinking window; exchanges with the GitHub API |
| Base | `errors.js`, `version.js`, `appellations.js`, `agingtable.js`, `grapes.js` | Expected errors, generated version number, generated lists of the French appellations and of the aging durations, common grape varieties |

Rules, checked by `tests/architecture.test.js`:

- The logic and the services know nothing about the page, the browser's storage or the language. Storage and network
  access are passed to them, which is what makes them testable.
- An expected error is an `AppError` with a code, such as `shelfInUse`. Only the interface turns it into a message, from
  the `error.shelfInUse` text.
- Every change to the cellar goes through the store: it either succeeds and is saved, or changes nothing.
- Questions and errors are shown inside the app, never with `alert`, `confirm` or `prompt`.
- No circular import, no text interpreted as HTML, and every module available offline.

## Local storage

| `localStorage` key | Content |
|---|---|
| `cave-a-vin` | The first cellar |
| `cave-a-vin:<id>` | Another cellar |
| `cave-a-vin-caves` | List of the other cellars, their branch, and the cellar displayed |
| `cave-a-vin-synchro` | Repository and token, never exported |
| `cave-a-vin-language` | Language chosen on this device |
| `cave-a-vin-vN` | Copy of the data in format N, before migration |
| `cave-a-vin-illisible` | Copy of data the app could not read |

The last two also exist for the other cellars, starting with `cave-a-vin:<id>`.

The photos of the labels are in IndexedDB, in the database `cave-a-vin-photos`, as `localStorage` is too small. When the app
starts, those that no cellar of the device uses any more are erased.

## Data format

The local copy, the exports and the shared `cave.json` file use the same format, currently number 2.

```json
{
  "version": 2,
  "shelves": [
    { "id": "initiale-0", "name": "A", "levels": [8, 8, 8, 8], "updatedAt": "2026-12-01T10:00:00.000Z" }
  ],
  "wines": [
    {
      "id": "wine/fictional wine/2019/rouge//", "name": "Fictional wine", "producer": "", "appellation": "", "notes": "",
      "vintage": 2019, "drinkFrom": 2024, "drinkTo": 2030, "color": "rouge", "updatedAt": "2026-12-01T10:00:00.000Z"
    }
  ],
  "bottles": [
    {
      "id": "b1", "wineId": "wine/fictional wine/2019/rouge//", "price": 12.5, "notes": "",
      "position": { "shelfId": "initiale-0", "level": 0, "slot": 7 },
      "updatedAt": "2026-12-01T10:00:00.000Z"
    }
  ]
}
```

- Each physical bottle is one record, attached to its wine by `wineId`. The wine holds what its bottles have in common.
- Two wines are the same if their name, vintage, color, estate and appellation are, ignoring case and accents. The `id` is
  made from these fields, so that every device creates the same one. It never changes afterwards, even if the wine is
  renamed: do not read anything in it.
- A wine is never marked as deleted. Without any bottle left, it is neither shown nor exported.
- The app displays a shelf as a "wine shelf" (*casier à vin*) and a level as a "row" (*clayette*).
- `level` and `slot` start at 0. `position` is `null` for an unplaced bottle.
- `color` is `rouge`, `blanc`, `rose`, `bulles` or `autre`.
- A wine can have `grapes`, a list of `{ "name", "percent" }` where `percent` may be `null`. It is optional: versions before 0.13
  keep it without showing it. What is not valid in it is ignored.
- A wine can have `town`, the one of the estate, and `pairings`. They are optional: versions before 0.15 keep them without showing
  them.
- A wine can have `alcohol`, in % of the volume, and a bottle can have `size`, in cl: the same wine can be in the cellar in several
  sizes. They are optional: versions before 0.16 keep them without showing them. A missing size is unknown, not 75 cl.
- A drunk bottle has `consumedAt`, and optionally `rating` (1 to 5), `comment` and `occasion`. A day chosen by the person, other than today,
  is saved at noon in UTC: devices show the same day from UTC-12 to UTC+11.
- A bottle given away has the same fields and `"given": true`, and optionally `givenTo`. Versions before 0.15 show it as
  drunk, without a rating. Putting a bottle back in the cellar removes all these fields.
- A deleted record is kept with `deletedAt`, so that another device cannot bring it back. Exports leave these records out:
  importing one never deletes anything.
- Dates are in UTC, in ISO 8601 format with milliseconds.
- A named cellar also has `"cellar": { "id", "name", "updatedAt" }`, and `deletedAt` once deleted. The first cellar only
  gets this section when it is renamed.
- The first cellar can have a `wishes` section, the wishlist for all the cellars. Each wine has `id`, `updatedAt`, the
  fields of the add form except the drinking window, grape varieties, town, pairings, alcohol content and size, then `where` and `quantity`. `price` is the maximum price.
- A cellar can have a `photos` section. Each record is a side of a wine: `id`, `wineId`, `side` (`front` or `back`), `updatedAt`, and
  `file`, the SHA-256 fingerprint of the photo, or `deletedAt`. Versions before 0.14 keep it without showing it.

`version` is the format number, not the app version. The rules for changing it are in
[AGENTS.md](../AGENTS.md#changing-the-data-format).

| Situation | Behavior |
|---|---|
| Older format | Migrated step by step. The original is first copied to `cave-vN.json`; without that copy, nothing is sent |
| Newer format | Rejected without writing anything. The app asks to be updated |
| Unknown field or section | Kept as is |

### Format history

| Format | App versions | Change |
|---|---|---|
| 1 | Up to 0.10 | Each bottle carried all the details of its wine |
| 2 | From 0.11 | Wines have a record of their own |

From 1 to 2, bottles are grouped with the rule above. The most recently changed record gives the details, and the most
recent one with a drinking window gives the window. The date of a migrated wine is moved to January 1970, keeping the order: any
change made in format 2 then wins over a device that migrates later.

## Interface

- Five tabs. "Wine shelves" and "About" are screens inside the settings: they have an entry of their own in the browser's
  history, so that the back gesture of the phone leaves them. Tabs never add an entry.
- Records, forms, choices and questions open in the single `<dialog>` of the page, a sheet at the bottom of a phone and a
  window on a wide screen. It closes if synchronization removes the cellar it is about.
- A tap outside closes a dialog, except a form: what has been typed would be lost.
- `render()` draws the current screen again after each change. The search field stays in place, to keep the focus.
- What a wine can be filtered by is listed once, in `VALUES` of `model.js`. The chosen values are kept until the app is closed.
  Those that no bottle of the displayed cellar has any more are dropped.
- Icons are drawn in `components.js`. System font and colors declared once for each theme at the top of `style.css`.
- The page needs container queries, `:has()` and `dvh` units: iOS 16, Chrome 108, Firefox 121 or later.

## Reading the photo of a label

`photo.js` turns the photo into pixels, checks the SHA-256 fingerprint of each third-party file, then hands everything to
`ocr/frame.html`. The lines of text that come back are checked, then mended and sorted by `label.js`.

Bottles are often side by side, and a phone that takes wide photos also shows the labels of the next ones. A line cut by the left or
right edge of the photo, and near this edge, is left out before it is read.

Each line is stretched by half before it is read: the letters of narrow capitals were too close to each other for the model, which
skipped some of them or the whole line.

Text printed around a bottle makes an arc on the photo: `ocr/reader.js` bends each line it finds to follow this arc, and puts
together the words that continue it. On real labels, a larger photo or a finer search for the lines gave nothing more in the
form, and took longer.

The library is treated as if it could turn bad. Each layer is checked by the tests:

| Layer | Effect |
|---|---|
| Pinned versions, with fingerprints checked before deploying, then on the device | An altered file is neither published nor run. The app only loads them from its own site |
| `<iframe sandbox="allow-scripts">`, without `allow-same-origin` | An origin of its own: no access to the page, the cellar, the token or the app's offline copy |
| Policy of the frame: `default-src 'none'` | No network at all, not even the app's own site. No `eval`. Only WebAssembly is allowed, and only there |
| Worker created inside the frame | Inherits the policy above. The app stays responsive |
| Frame removed after each photo | Nothing is kept from one photo to the next |

The policy of the app itself is unchanged. A plain worker would not be enough: it does not inherit the policy of the page.

- The script of `frame.html` is allowed by its hash. After changing it, update the hash: the tests give the expected one.
- The worker is a classic one that imports the reader: Chrome refuses to start a module worker in a sandboxed frame.
- Browsers do not let a service worker answer for a frame with a `sandbox` attribute. Without a connection, `photo.js` leaves the
  attribute out, and `sw.js` gives the same sandbox in the header of its answer. The frame then has no origin, like the other one:
  `photo.js` checks it before sending anything, and gives up otherwise. The tests attack both.
- Chrome can fail to keep a file of 15 MB while it arrives. `sw.js` then asks for it again and keeps it once it is complete.
- Reading needs WebAssembly SIMD: iOS 16.4 or later. The rest of the app does not.

| File of `app/ocr/vendor/` | Origin | License |
|---|---|---|
| `ort.js`, `ort.wasm` | npm `onnxruntime-web` 1.31.1: `ort.wasm.bundle.min.mjs`, `ort-wasm-simd-threaded.wasm` | MIT |
| `detection.ort` | PaddleOCR, `PP-OCRv6_small_det.ort` | Apache 2.0 |
| `recognition.onnx`, `characters.txt` | PaddleOCR, `latin_PP-OCRv5_mobile_rec_infer.onnx`, `ppocrv5_latin_dict.txt` | Apache 2.0 |

The models were converted by the [ppu-paddle-ocr-models](https://github.com/PT-Perkasa-Pilar-Utama/ppu-paddle-ocr-models)
project, commit `60c7c79`. These files, about 32 MB, are not in the repository: `scripts/vendor.py` downloads them for the tests and the deployment.
If a source disappears, nothing can be deployed until another one is found, but the published app keeps working. To update
a file, change its address in the script and its fingerprint in `photo.js`, then try real photos again.

### Appellations

`appellations.js` holds the French wine appellations of INAO, from
[Aires et produits AOC/AOP et IGP](https://www.data.gouv.fr/datasets/aires-et-produits-aoc-aop-et-igp) (March 2025),
under the [Licence Ouverte](https://www.etalab.gouv.fr/wp-content/uploads/2014/05/Licence_Ouverte.pdf): the source and its date have to be named, which `appellations.js`, "About" and the README do.
`scripts/appellations.py` writes it from a pinned version, without the other products or the named places of the crus: a place such
as "Les Teurons" is more useful as the name of the wine.

- `label.js` adds other countries, usual spellings, and the color when an appellation has a single one, or nearly.
- A misread name gives the closest appellation, unless two are as close.
- The IGP often bear the name of a region, also found in addresses: they are only used without any other appellation.

### Other details

- `backlabel.js` looks for grape varieties and a drinking window in the sentences of both labels, in French and English. A usual
  word that is also a variety, such as "baroque", or a word that is only close to one, such as a first name, needs a percentage or
  an announced list. The alcohol content is not a percentage of a variety. A duration is counted from the vintage.
- `details.js` completes it with the town of the estate, from an address, and the food pairings. The address of a merchant or a
  bottler is left out. The alcohol content needs "alc" or "vol" next to it, and only a usual size of bottle is accepted. Two values that
  disagree give nothing. A pairing needs the name of a food: "goes with your best moments" is not one, nor are tasting notes.
- The back label is read once cropped, as its text is small. If nothing useful is found, the whole photo is read: on a dark label,
  only a sticker may have been cropped.
- What is read only fills in empty fields. `addBottles` is told which fields come from a label and were not changed by hand: they
  never replace what is known of the wine. A value corrected or erased by hand only comes back with another photo.
- The back label never gives the fields that identify a wine: name, estate, appellation, vintage and color.

### Estimated drinking window

`aging.js` estimates when to drink a wine that has no drinking window, from [this table](aging.md), which names its sources.

- The estimate is computed when a wine or a bottle is displayed. It is never saved, exported or synchronized, and does not count
  in "Drink soon": it is too rough to raise an alert.
- Without a vintage or a known appellation, nothing is displayed.
- A classified estate is recognized by its name and its appellation. Any other word in the name means another wine, such as a
  second wine: the appellation is then used.
- The page is the only place to change: `scripts/aging.py` writes the module, and a test fails when they differ.
- No free source gives a drinking window by wine: LWIN has none, and those of Liv-ex and Jancis Robinson seem reserved for paying members.

### Suggested wines

`wines.txt` holds about 63,000 French wines of 14,000 estates, from the [LWIN](https://www.liv-ex.com/lwin/) database of Liv-ex
(December 2026), under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): the source, the license and the changes have to
be named, which the file, "About" and the README do. It is about 0.5 MB once compressed, and is only downloaded when a wine is
typed or photographed, then kept by the service worker.

- `wines.js` looks for the closest estates, by groups of three letters and by number of wrong letters, then for the wine among theirs.
- A name can be spread over three lines, and large letters count more. A second wine is also looked for by its own name, in the
  appellation read on the label.
- Nothing is filled in without a tap, and nothing leaves the device.
- LWIN has no accents: `scripts/wines.py` adds those of the official places and of common words. Those typed or read are kept.
- LWIN has no grape varieties or drinking windows, and few supermarket wines.
- To update it, download the database by hand from [Liv-ex](https://www.liv-ex.com/lwin-database-download/), run
  `python3 scripts/wines.py LWINdatabase.xlsx`, then change the date in the README, in "About" and here.

## Flattening a label

`flatten.js` works on the pixels only, with no model:

1. On a copy of 400 pixels, take the areas that cover the most of the middle, above many limits of lightness, whiteness and color:
   the right limit depends on the light, the glass and the paper. The next steps tell which area is the best label.
2. Fit a straight line on each side, and an arc of ellipse at the top and at the bottom. 40 % of the points can be off: a medal or a
   reflection often hides a part of an edge. Edges are placed between two pixels, as the shape of the arc tells how far around the
   bottle the label goes.
3. Unroll this part of a cylinder. Seen from above or below, a label looks shorter, and its far end is squeezed: the arcs tell the angle
   and the sides, which get closer, tell how much. Both are undone.

The same is done with rows and columns swapped, for a lying bottle: the sides are straight and the other edges are arcs, so the right
way fits better. For a lying bottle, `photo.js` then has the
text read both ways, and keeps the way that gives the most letters: upside down, the reader finds almost nothing. This text also fills
in the form. If the reader is not available, the label stays lying.

The label is refused, and the whole photo kept, if a side is cut by the photo, if the edges are not lines and arcs, if they are not
sharp, if paper seems to go on beyond them (a reflection), or if the shape is unlikely. A wrong label would be worse than none.

The sides are less sharp: the photo shows them at an angle. Only one image is saved, the one shown.

## Languages

To add a language, add it to `LANGUAGES`, `LOCALES` and `MESSAGES` in `app/js/i18n.js`. The tests check that every language
has the same messages with the same parameters. Color values such as `rouge` are stored identifiers: they are translated
for display only, so the language never affects the data.

## Synchronization

1. Check that the repository is private.
2. Read `cave.json` and its identifier (`sha`).
3. Merge it with the local state.
4. If the result differs from the remote file, send it with the `sha` that was read.
5. If GitHub reports that the file has changed in the meantime, start again from step 2, up to 4 attempts.

Each upload is a commit, so the repository keeps every previous state.

### Several cellars

The first cellar stays in `cave.json` on the default branch, so that older versions keep working. Each other cellar is a
`cave.json` on a branch `cave/<name>`, derived from its name, with a history of its own. The *Contents* permission of the
token is enough to create a branch.

- A new branch starts from an empty history, never from another cellar. If the name is taken by another cellar, `-2`,
  `-3`… are added.
- Every synchronization handles all the cellars, then looks for new `cave/` branches.
- Renaming changes the name in the file, not the branch.
- Deleting only marks the cellar. The branch stays, with its history. To erase it for good, delete the branch on GitHub
  once every device has synchronized.
- A branch that disappeared is not created again: the device keeps its copy and reports the problem.

### Photos of the labels

Each photo is a file `photos/<fingerprint>.jpg`, on the branch of its cellar. It is reduced to 1200 pixels and drawn again, which
removes the place and date recorded by the phone. The descriptions that the browser itself may add, as Safari does, are removed
too. A name always means the same content: a photo is never changed, and what is
received is checked against its name.

The photos come after all the cellars, one by one: a slow connection never holds the cellar back, and a change of the cellar goes
before the remaining photos.

Deleting relies on two separate rules, so that it works with several devices:

1. **The record decides.** A deleted photo keeps its record with `deletedAt`, like a bottle. It is not in the record of the wine: a
   later change of the wine on another device would bring the photo back.
2. **The file follows.** A photo is sent after the cellar that uses it. So the app lists the files, then reads the cellar again: a
   file that neither this device nor that cellar uses was deleted, and can be erased. A photo that another device has just added
   cannot be mistaken for a deleted one.

If the use of a photo comes back while its file is being erased, a device that still has it sends it again. A photo is used as long
as its wine has a bottle, even drunk or given away.

This does not replace the deletion mark of bottles. A file can go because `cave.json` still tells what is used; nothing else tells
whether a bottle missing from `cave.json` was deleted or is still unknown to it. So these records stay, for about 200 to 300 bytes each.

### Merge rules

- Records are matched by `id`. The one with the latest `updatedAt` wins as a whole.
- The name and the deletion of a cellar follow the same rule.
- On equal dates, the choice is arbitrary but identical on every device.
- A local change is always dated later than the version it replaces, even if the clock is behind.
- Two bottles in the same slot: the most recently changed one keeps it, the other becomes unplaced.
- A bottle on a shelf or slot that no longer exists becomes unplaced.
- Two shelves with the same name: one of them is renamed.
- Wines, those of the wishlist, and the photos are merged one by one, like bottles.

### Known limits

- Two devices changing different fields of the same record: only the most recent change is kept.
- A device whose clock is ahead has priority until the others catch up.
- The GitHub API used here returns the content of files up to 1 MB per cellar, enough for well over a thousand bottles.
  Beyond that, the app would stop synchronizing without overwriting anything.
- Two devices giving the same details to two different wines, at the same time: both are listed. Saving one of them again
  brings them together.
- An erased photo stays in the history of the data repository. Removing it for good means rewriting this history.
- The API lists up to 1000 files per folder, enough for 500 wines with two photos. Beyond that, some photos would no longer be
  received or erased.
- The records of bottles deleted, drunk or given away are never purged. A bottle cannot be moved to another cellar.

## Scope

- Household cellars of about a hundred bottles, shared between a few devices of the same household.
- Android (Chrome), iPhone (Safari) and Linux (Firefox). macOS is not a target, and nothing is published on app stores.
- Free to use, without a server to maintain, usable offline in the cellar. Synchronization does not have to be immediate.
- Security and privacy come first: the code is public, the cellar never is.
- Documentation lives in `docs/`, not in a wiki.

## Design choices

| Choice | Reason | Drawback |
|---|---|---|
| PWA rather than a native app | Free and lasting installation on iPhone and Android, without a store | Depends on the browser, storage can be cleared |
| JavaScript checked by TypeScript, not compiled | Catches type errors while publishing the files as written | Types are written as comments |
| No framework, and no dependency outside the sandbox | Small, readable, nothing to compile, less exposed to compromised packages | More code to write by hand |
| Private GitHub repository as the shared store | Free, private, with history, no server to maintain | One token per device, no real-time updates |
| A record for each wine, and one for each bottle | Common details are typed once and stay consistent | Older versions cannot read the data |
| Label read on the device, by a library kept in a sandbox | Works with any photo, no service, key or cost, nothing leaves the device | 32 MB to publish and download, handwriting is often misread, the only third-party code of the app |
| Photos in files of their own, named after their content | No size limit for the cellar, nothing to merge, a deleted file can be told from a new one | Every device downloads all of them |
| One JSON file per cellar | Enough for a household cellar, readable and easy to back up | Size limit, whole file sent each time |

## Continuous integration

| Workflow | Trigger | Role |
|---|---|---|
| `ci.yml` | Push to `main`, pull request | Checks versions, code (ESLint and types) and unit tests |
| `chrome.yml`, `firefox.yml` | Push to `main`, pull request | Run the end-to-end tests in one browser, on Linux, with the steps of `.github/actions/e2e` |
| `safari.yml` | Push to `main`, manual | The same on macOS. GitHub gives one badge per workflow, and the README shows these three |
| `release.yml` | `v*` tag | Checks versions, code and unit tests, then creates the GitHub release |
| `pages.yml` | Manual | Runs the tests, then deploys to GitHub Pages |

CodeQL also analyzes the code on each pull request and every week. It is set up in the repository settings, without a file.

Chrome and Firefox are required checks. Since `main` only accepts tested changes and the app is only
deployed from `main`, a failure in one of them also blocks the deployment.

Safari is not required, because GitHub is short of macOS machines: a run can wait for a long time, or be cancelled without
running a test. A problem that only exists on an iPhone can therefore be published before it is seen. When Safari fails on
`main`, read the log: a real failure gets its own issue. Before merging a change that may behave differently on an iPhone, run
`gh workflow run safari.yml --ref <branch>`. A new run on a branch replaces the previous one.

Safari runs on an Intel Mac, because GitHub had no Apple silicon machine available. The version of Safari is the same, but a
bug specific to Apple processors would not be seen.

These are desktop browsers, driven directly rather than through a tool such as Playwright, whose WebKit is not Safari. They
do not replace a try on a real phone: camera, memory, installed app.

### Measuring the tests

`python3 scripts/mutate.py` introduces one error at a time in a temporary copy of the logic and services, and lists the
errors that no unit test detects. It takes about a minute and is not a required check: run it after a significant change to
these modules. Some errors have no real effect, so the goal is not 100%. There is no coverage threshold, because a line can
be run without its result being checked.

The interface is only exercised by the end-to-end tests, and is not measured.

### Repository settings

These settings are not visible in the files. Changing them requires the maintainer's approval.

| Setting | Value |
|---|---|
| Ruleset on `main` | Pull request required, no approval needed, conversations resolved. `test`, `lint`, `chrome` and `firefox` must pass on an up-to-date branch. No deletion, no force-push, no bypass |
| Ruleset on `v*` tags | No deletion, no move, no bypass |
| Security | Secret scanning with push protection, Dependabot alerts and fixes, CodeQL, private vulnerability reporting |
| Workflows | Read-only by default. Each job asks for the extra rights it needs |
| Pages | Deployed by the `pages.yml` workflow to <https://caveavin.github.io/> |
| Owner | The `caveavin` organization, reserved for this app: no other repository publishes a site there, see the [security policy](../.github/SECURITY.md) |
| Merged pull requests | Their branch is deleted automatically |
| Wiki | Disabled |

### Copying the project

To deploy a copy of the project, choose *Settings > Pages > Source > GitHub Actions*, then run the *Deploy* workflow from
the *Actions* tab.
