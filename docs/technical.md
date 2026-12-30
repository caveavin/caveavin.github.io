# Technical documentation

This page tells how the app is made and why. The other subjects have a page of their own:

| Page | Content |
|---|---|
| [Data format](data-format.md) | Records, format history, merge rules, local storage |
| [Synchronization](synchronization.md) | Exchanges with GitHub, several cellars, photos, known limits |
| [Labels](labels.md) | Reading a photo in a sandbox, appellations, suggested wines, estimates |
| [Aging](aging.md) | How long wines are kept, with the sources |
| [Maintenance](maintenance.md) | Tests, workflows, repository settings |

## Scope

- Household cellars of about a hundred bottles, shared between a few devices of the same household.
- Android (Chrome), iPhone (Safari) and Linux (Firefox). macOS is not a target, and nothing is published on app stores.
- Free to use, without a server to maintain, usable offline in the cellar. Synchronization does not have to be immediate.
- Security and privacy come first: the code is public, the cellar never is.
- Documentation lives in `docs/`, not in a wiki.

## Files

The app is a static site: HTML, CSS and JavaScript modules, with no framework and nothing to compile. The only dependency reads photos,
in a sandbox. The names of the French appellations and the list of French wines are open data, generated once and kept in the
repository. Before deploying, `scripts/vendor.py` downloads the files of this dependency. The rest of `app/` is deployed as is.

| Path | Role |
|---|---|
| `app/index.html`, `app/style.css` | Page structure, Content-Security-Policy and styles |
| `app/sw.js`, `app/files.json` | Service worker, and the files it keeps for use offline |
| `app/js/` | JavaScript modules, described below |
| `app/ocr/` | Reading of the photo of a label, in a sandbox. `vendor/` holds the only third-party code |
| `app/wines.txt` | French wines the app can suggest |
| `tests/`, `tests/e2e/` | Unit tests and end-to-end tests |
| `scripts/vendor.py` | Downloads the third-party files of `app/ocr/vendor/`, and refuses any that is not the expected one |
| `scripts/appellations.py`, `scripts/wines.py`, `scripts/aging.py` | Write `app/js/appellations.js`, `app/wines.txt` and `app/js/agingtable.js` from their sources |
| `scripts/version.py` | Checks the version numbers, or changes them for a release |
| `scripts/mutate.py` | Measures which errors the unit tests detect |
| `types/app.d.ts` | Types of the data and services, used for checking only |
| `eslint.config.js`, `tsconfig.json`, `tsconfig.sw.json` | Configuration of the development tools. The service worker has other types than a page |

## Architecture

Modules are in layers. A module uses its own layer and those below it, never those above.

### Layers

This UML class diagram has one box for each layer, with its modules. A dashed arrow is a dependency: at least one module of the first
layer imports one of the second. All of them are drawn, and all go down. Mermaid has no package symbol: «layer» tells it.

```mermaid
classDiagram
  direction TB
  class startup["Startup"] {
    <<layer>>
    main.js
  }
  class screens["Screens"] {
    <<layer>>
    views.js
    dialogs.js
    cellardialogs.js
    filterdialog.js
  }
  class parts["Parts of the screens"] {
    <<layer>>
    sheets.js
    wineform.js
    grapepicker.js
    labelphotos.js
  }
  class shared["Shared by the screens"] {
    <<layer>>
    context.js
  }
  class tools["Interface tools"] {
    <<layer>>
    dom.js
    components.js
    i18n.js
    photo.js
  }
  class services["Services"] {
    <<layer>>
    store.js
    album.js
    sync.js
    syncer.js
  }
  class logic["Logic"] {
    <<layer>>
    records.js
    model.js
    merge.js
    format.js
    filters.js
    sorting.js
    label.js
    backlabel.js
    details.js
    completion.js
    flatten.js
    darklabel.js
    wines.js
    aging.js
  }
  class base["Base"] {
    <<layer>>
    errors.js
    text.js
    version.js
    appellations.js
    grapes.js
    agingtable.js
  }
  startup ..> screens
  startup ..> parts
  startup ..> shared
  startup ..> tools
  startup ..> logic
  startup ..> base
  screens ..> parts
  screens ..> shared
  screens ..> tools
  screens ..> services
  screens ..> logic
  screens ..> base
  parts ..> shared
  parts ..> tools
  parts ..> logic
  parts ..> base
  shared ..> tools
  shared ..> services
  shared ..> logic
  shared ..> base
  tools ..> services
  tools ..> logic
  tools ..> base
  services ..> logic
  services ..> base
  logic ..> base
```

| Layer | Module | Responsibility |
|---|---|---|
| Startup | `main.js` | Language, navigation, redrawing, events |
| Screens | `views.js` | What each tab displays |
| | `dialogs.js`, `cellardialogs.js`, `filterdialog.js` | The dialogs about a bottle, a wine or a wish; about the cellars and their sharing; about the filters |
| Parts of the screens | `sheets.js` | What every dialog is made of: title, buttons, question, message |
| | `wineform.js`, `grapepicker.js`, `labelphotos.js` | The form for a wine, its grape varieties and its photos |
| Shared by the screens | `context.js` | Creates the store and the syncer, state of the interface, common texts |
| Interface tools | `dom.js`, `components.js`, `i18n.js`, `photo.js` | Building elements, icons and list rows, displayed text in each language, reading a photo |
| Services | `store.js`, `album.js` | Saving the cellars and the photos on the device |
| | `sync.js`, `syncer.js` | Exchanges with the GitHub API; when to synchronize |
| Logic | `records.js`, `model.js` | What a cellar holds and how to read it; the changes a person can make |
| | `merge.js`, `format.js` | Merging two versions; format of the saved data, migrations, import and export |
| | `filters.js`, `sorting.js` | Search and filters; order of the wines and its headings |
| | `label.js`, `backlabel.js`, `details.js`, `completion.js` | What the lines of a label say, and how they fill in a form |
| | `flatten.js`, `darklabel.js`, `wines.js`, `aging.js` | Unrolling a label; suggesting wines; estimating a drinking window |
| Base | `errors.js`, `text.js`, `version.js` | Expected errors, comparing texts, generated version number |
| | `appellations.js`, `grapes.js`, `agingtable.js` | Lists: French appellations and aging durations, both generated, and usual grape varieties |

Rules, checked by `tests/architecture.test.js`, which knows the layer of every module:

- The logic and the services know nothing about the page, the browser's storage or the language. Storage and network
  access are passed to them, which is what makes them testable. `sync.js` only holds the usual way to send a request, as a default.
- Only `sync.js` talks to GitHub. `photo.js` and `wineform.js` load large files of the app itself.
- An expected error is an `AppError` with a code, such as `shelfInUse`. Only the interface turns it into a message, from
  the `error.shelfInUse` text.
- Every change to the cellar goes through the store: it either succeeds and is saved, or changes nothing.
- Questions and errors are shown inside the app, never with `alert`, `confirm` or `prompt`.
- No circular import, no import made while the app runs, no text interpreted as HTML, and every module available offline.

### Deployment

This UML deployment diagram shows where each part runs, and what it is linked to. A link inside the browser has the name of the modules
that use it. Mermaid does not draw the raised boxes of UML: «device» and «executionEnvironment» tell them.

```mermaid
flowchart LR
  subgraph device["«device» Phone or computer"]
    subgraph browser["«executionEnvironment» Browser"]
      page["«component»<br><b>Page</b><br>index.html, js/"]
      worker["«component»<br><b>Service worker</b><br>sw.js"]
      sandbox["«component»<br><b>Photo reader</b><br>ocr/, without network or storage"]
      storage["«database»<br><b>localStorage</b><br>cellars, settings, token"]
      photos["«database»<br><b>IndexedDB</b><br>photos of the labels"]
      cache["«database»<br><b>Cache</b><br>files of the app"]
    end
  end
  subgraph pages["«executionEnvironment» GitHub Pages"]
    app["«artifact»<br><b>app/</b><br>published, public"]
  end
  subgraph api["«executionEnvironment» GitHub API"]
    data["«artifact»<br><b>cave.json, photos/</b><br>private repository"]
  end
  page ---|"store.js, syncer.js"| storage
  page ---|"album.js"| photos
  page ---|"photo.js"| sandbox
  page --- worker
  worker --- cache
  browser ---|"HTTPS"| pages
  browser ---|"HTTPS, sync.js"| api
```

### How a change travels

1. A tap in a screen or a dialog calls `attempt()` of `context.js` with a change of `model.js`, such as `drinkBottle`.
2. `store.change()` applies it to the state and saves the whole cellar on the device. If either fails, the state goes back to what it
   was and the reason is displayed.
3. The store tells its listeners. `main.js` draws the screen again, and `syncer.js` waits for 3 seconds without another change.
4. `sync.js` downloads the shared file, `merge.js` puts the two versions together record by record, and the result is sent if it differs.
5. The result is merged once more with the state, which may have changed meanwhile, and saved. The listeners are told that it comes from
   synchronization: the screen follows, and nothing is sent again.
6. The other device does steps 4 and 5 the next time it synchronizes.

The screens never write a record themselves: they give its `id` and what was typed. A form gives all its fields: what another device
changed in the same record while the form was open is replaced, as if the two devices had changed it at the same time. A dialog open on
a cellar that synchronization removes is closed.

## Use offline and updates

`sw.js` keeps the files listed in `files.json` as one version: they are downloaded together, kept together and given together.
A page never mixes the files of two versions, which could fail to start.

- Opening the app looks for a new version. If it arrives within 3 seconds, it is given at once and the older ones are erased.
  Otherwise the version kept is given, the download goes on, and the new version is given the next time.
- A version is only used once all its files are there. One that fails to arrive changes nothing.
  The next opening then downloads it again, even if the browser had not noticed the loss yet.
- The files kept are compared with those of the site: one that was changed or lost on the device is replaced too.
- The large files, which are the photo reader and `wines.txt`, are kept one by one the first time they are used. Those of the photo
  reader are [tied to the version given](labels.md#reading-the-photo-of-a-label) by their fingerprint.
- If the device has no room left for a new version, the kept one is erased and the app comes from the network until there is room: an
  old version is not kept for ever, but the app does not open offline meanwhile.
- After a deployment, the servers of GitHub can answer with old and new files for some minutes. A version downloaded then could mix
  them. It is replaced at the next opening, as it differs from what is published.

## Interface

- Five tabs. "Wine shelves" and "About" are screens inside the settings: they have an entry of their own in the browser's
  history, so that the back gesture of the phone leaves them. Tabs never add an entry.
- Records, forms, choices and questions open in the single `<dialog>` of the page, a sheet at the bottom of a phone and a
  window on a wide screen. It closes if synchronization removes the cellar it is about.
- A tap outside closes a dialog, except a form: what has been typed would be lost.
- `render()` draws the current screen again after each change. The search field stays in place, to keep the focus.
- What a bottle can be filtered by is listed once, in `VALUES` of `filters.js`. The journal has its own search and filters, in `ui.journal`. The chosen values are kept until the app is closed.
  Those that no bottle of the displayed cellar has any more are dropped.
- Icons are drawn in `components.js`. System font and colors declared once for each theme at the top of `style.css`. `data-color`, set by `paint()`
  on the page or on the dialog, chooses those of a kind of wine. `tests/colors.test.js` checks that they stay readable.
- The page needs container queries, `:has()` and `dvh` units: iOS 16, Chrome 108, Firefox 121 or later.

## Languages

To add a language, add it to `LANGUAGES`, `LOCALES` and `MESSAGES` in `app/js/i18n.js`. The tests check that every language
has the same messages with the same parameters. Color values such as `rouge` are stored identifiers: they are translated
for display only, so the language never affects the data.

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
| One version of the app at a time, given as a whole | No mix of files from two versions, opens quickly on a weak connection | A new version can wait for the next opening |
