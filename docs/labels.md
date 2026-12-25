# Labels and lists of wines

How the photo of a label fills in the form, and where the suggestions and the estimates come from. Everything happens on the device.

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
- The script of `frame.html` only listens in a sandbox. Opened in any other way, the page does nothing.
- With a connection, `frame.html` comes from the site even when the app was opened with an earlier version. After a change, it still has to
  work with the `photo.js` of the version before.
- `photo.js` asks for each third-party file with its fingerprint in the address. `sw.js` gives the file it keeps if it has this
  fingerprint, and only replaces it by another right one: a version of the app goes on reading photos when the next one has other files.
- `sw.js` keeps a file once it is complete: Chrome can fail to keep one of 15 MB while it arrives.
- A download ends after one minute without receiving anything. A slow one goes on.
- Reading needs WebAssembly SIMD: iOS 16.4 or later. The rest of the app does not.

| File of `app/ocr/vendor/` | Origin | License |
|---|---|---|
| `ort.js`, `ort.wasm` | npm `onnxruntime-web` 1.31.1: `ort.wasm.bundle.min.mjs`, `ort-wasm-simd-threaded.wasm` | MIT |
| `detection.ort` | PaddleOCR, `PP-OCRv6_small_det.ort` | Apache 2.0 |
| `recognition.onnx`, `characters.txt` | PaddleOCR, `latin_PP-OCRv5_mobile_rec_infer.onnx`, `ppocrv5_latin_dict.txt` | Apache 2.0 |

The models were converted by the [ppu-paddle-ocr-models](https://github.com/PT-Perkasa-Pilar-Utama/ppu-paddle-ocr-models)
project, commit `60c7c79`. These files, about 32 MB, are not in the repository: `scripts/vendor.py` downloads them for the tests and the deployment.
It asks again up to three times when a server fails for a moment.
If a source disappears, nothing can be deployed until another one is found, but the published app keeps working. To update
a file, change its address in the script and its fingerprint in `photo.js`, then try real photos again.

## What a label gives

- `backlabel.js` looks for grape varieties and a drinking window in the sentences of both labels, in French and English. A usual
  word that is also a variety, such as "baroque", or a word that is only close to one, such as a first name, needs a percentage or
  an announced list. The alcohol content is not a percentage of a variety. A duration is counted from the vintage.
- `details.js` completes it with the town of the estate, from an address, and the food pairings. The address of a merchant or a
  bottler is left out. The alcohol content needs "alc" or "vol" next to it, and only a usual size of bottle is accepted. Two values that
  disagree give nothing. A pairing needs the name of a food: "goes with your best moments" is not one, nor are tasting notes.
- The back label is read once cropped, as its text is small. If nothing useful is found, the whole photo is read: on a dark label,
  only a sticker may have been cropped. If the label is then [found around its text](#when-the-label-is-not-found) and the alcohol
  content or the size is missing, this picture is read again, only for these two. It takes a few more seconds.
- What is read only fills in empty fields. `addBottles` is told which fields come from a label and were not changed by hand: they
  never replace what is known of the wine. A value corrected or erased by hand only comes back with another photo.
- `completion.js` applies this to the form: what the labels fill in, what another photo or another vintage takes back, and what a
  person corrected.
- The back label never gives the fields that identify a wine: name, estate, appellation, vintage and color.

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
in the form. The label is shown lying until then, and the form can already be saved with it: the reader can take minutes to arrive
the first time. If the reader is not available, the label stays lying.

The label is refused, and the whole photo kept, if a side is cut by the photo, if the edges are not lines and arcs, if they are not
sharp, if paper seems to go on beyond them (a reflection), or if the shape is unlikely. A wrong label would be worse than none.

The sides are less sharp: the photo shows them at an angle. Only one image is saved, the one shown.

### When the label is not found

Black paper hardly differs from dark glass: the label is often not found, or only its white barcode is. The reader tells where each
line of text is on the photo, and `darklabel.js` uses it once the whole photo is read:

1. A label that holds less than half of the letters of the photo is only a barcode or a sticker: it is not kept.
2. The edges of the paper are looked for around the text, as very small steps of lightness. Lightness is compared as a ratio, so that a
   step in the dark counts as much as one in the light. Four edges that fit together are needed: two straight sides that the text does not cross,
   an arc above and an arc below, which bends further down. The bottom is the lowest edge above something darker: a line or a drawing on the label is
   higher, and the table below the bottle is lighter. The arcs go up to the sides, and the text is about
   in the middle: this tells the paper from the bottle.
   What is printed on a label is level, so the arcs are then bent and tilted, a little, until its lines are as sharp as possible in rows: a medal or a
   reflection may have hidden a part of an edge. The label is then unrolled like the others.
3. Without these edges, the photo is cropped around the largest group of lines, with a margin, and not flattened. With fewer than
   6 lines or 60 letters, the whole photo is kept: a name alone does not tell where the label ends.

A flattened front label is read again, as small or golden letters are read better there. Only the lines that were missed are added.

A medal is often stuck across the edge of a label: up to 15% of the text, in width, can be outside. What a line of text hides of an edge does not count.

Until the text is read, the whole photo is shown as one whose label is being looked for. It is only said not to be found at the end, also when the
reader fails. A photo saved meanwhile is replaced by the label once it is found, unless it was changed or deleted since.

A photo added from the screen of a wine is read too, only to find the label. The whole photo is shown meanwhile, and can be saved without waiting.

This is not done for a lying bottle, nor when the reader is not available.

The limits were set with nine real photos of black labels, seven of them back labels, which are not in the repository. With eight variants of each (darker, lighter,
tilted by 3°, cut, smaller or further), the four edges are within 3 % of the photo for 47 of 72. The others mostly keep a strip of glass next to the label, or lose a part of a drawing above
the text: the text itself is level.

## Appellations

`appellations.js` holds the French wine appellations of INAO, from
[Aires et produits AOC/AOP et IGP](https://www.data.gouv.fr/datasets/aires-et-produits-aoc-aop-et-igp) (March 2025),
under the [Licence Ouverte](https://www.etalab.gouv.fr/wp-content/uploads/2014/05/Licence_Ouverte.pdf): the source and its date have to be named, which `appellations.js`, "About" and the README do.
`scripts/appellations.py` writes it from a pinned version, without the other products or the named places of the crus: a place such
as "Les Teurons" is more useful as the name of the wine.

- `label.js` adds other countries, usual spellings, and the color when an appellation has a single one, or nearly.
- A misread name gives the closest appellation, unless two are as close.
- The IGP often bear the name of a region, also found in addresses: they are only used without any other appellation.

## Suggested wines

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

## Estimated drinking window

`aging.js` estimates when to drink a wine that has no drinking window, from [this table](aging.md), which names its sources.

- The estimate is computed when a wine or a bottle is displayed. It is never saved, exported or synchronized, and does not count
  in "Drink soon": it is too rough to raise an alert.
- Without a vintage or a known appellation, nothing is displayed.
- A classified estate is recognized by its name and its appellation. Any other word in the name means another wine, such as a
  second wine: the appellation is then used.
- The page is the only place to change: `scripts/aging.py` writes the module, and a test fails when they differ.
- No free source gives a drinking window by wine: LWIN has none, and those of Liv-ex and Jancis Robinson seem reserved for paying members.
