# User guide

The app is available in English and French. This guide quotes the English labels.

## Choosing the language

The app follows the language of the device, and uses English if that language is not supported. To change it, open
"Settings" and use the "Language" list. The choice only applies to this device: two people sharing a cellar can each use
their own language. The light or dark theme also follows the device.

## Installing the app

Open <https://caveavin.github.io/> with an internet connection, then:

- **Android (Chrome)**: menu ⋮, then *Install app* or *Add to Home screen*.
- **iPhone (Safari)**: *Share* button, sometimes inside the ••• menu, then *Add to Home Screen*. Always use the app from
  its icon afterwards, because Safari and the installed app may keep separate data.
- **Computer (Chrome or Chromium)**: install button in the address bar.
- **Linux (Firefox)**: button that adds the tab to the taskbar, in the address bar. If it is missing, open
  `about:config`, set `browser.taskbarTabs.enabled` to `true` and restart Firefox. Confirmed with Firefox 162 on
  Fedora 45, where this setting was needed.
- **Other browsers**: use the app in a tab.

The app needs iOS 16, Chrome 108, Firefox 121 or a later version.

Once opened, the app also works offline. It updates itself when opened with a connection, or the next time if the connection is slow.
The version number is at the bottom of every page. "About", in "Settings", shows the license, privacy information and useful links.

## Finding your way around

Five tabs, at the bottom of the screen on a phone and on the left on a computer:

| Tab | Content |
|---|---|
| "Cellar" | The map of the wine shelves, with the number of bottles and those to drink soon, the bottles taken along, and the search |
| "Wines" | The wines, with their number of bottles in the cellar, their average rating, those to drink soon or taken along, and the search. Tap one for all its bottles |
| "Wishes" | The wines you would like to buy |
| "Journal" | The bottles that left the cellar, drunk or given away, and those drunk elsewhere, by month, and the search |
| "Settings" | Cellar, wine shelves, synchronization, backups, language and "About" |

## Describing your cellar

A new cellar has one wine shelf of 4 rows with 8 slots each. In "Settings", then "Wine shelves", you can:

- change the number of slots on each row, from 1 to 20, with the − and + buttons;
- add a wine shelf with "Add a wine shelf";
- remove an empty wine shelf with "Remove wine shelf".

Move the bottles first if the slots or the wine shelf you want to remove are in use.

An address such as `A-2-05` means wine shelf A, row 2 from the top, slot 5.

## Several cellars

Tap the name of the cellar, at the top of the "Cellar" tab, to see all your cellars and switch between them. "New cellar"
creates an empty one with a name of your choice, such as "Country house".

"Settings" applies to the cellar shown: "Rename this cellar" changes its name, "Delete this cellar" removes it. Your first
cellar cannot be deleted.

Each cellar has its own wine shelves, bottles, history and backups. A bottle cannot be moved from one cellar to another.

With synchronization, new cellars appear on the other devices. A deleted cellar disappears from all of them, but its
bottles stay in the history of the data repository. Without synchronization, deleting a cellar erases it for good.

Update every device before creating a cellar: an older version of the app only sees the first one.

## Managing bottles

- **Add**: tap an empty slot in "Cellar". With a quantity above 1, the bottles fill the next free slots. The
  "Add" button adds bottles without a slot: they appear under "Unplaced".
- **Buy a wine again**: in the add form, search for it under "Use a wine already known", by name, estate,
  appellation or vintage, even if it is finished. Its details are
  filled in: complete the quantity and price. For another vintage, change it in the form.
- **Photo of the label**: in the add form, tap "Take a photo of the label" or "Choose a photo". The name, estate,
  appellation, vintage and color are filled in when they are recognized: always check them. The official French
  appellations are known, even with a misread letter. Frame the label closely and straight. Printed letters are read
  best, handwriting and very curved lines are often misread. The labels of the bottles
  beside it are ignored when the edge of the photo cuts them. The photo is read on the device,
  and not sent anywhere to be read. A box, ticked at first, keeps it as the front label of the wine.
  "Add the back label" then takes a second photo, kept with the wine. The first time, about 32 MB are downloaded: prefer Wi-Fi. Afterwards, photos
  are also read without a connection: read a first one before going down to the cellar, and
  another one if the app asks for it after an update.
- **Other details on the labels**: the grape varieties, how long to keep the wine, the food pairings, the town of the estate, the
  alcohol content and the size of the bottle are read too, in French or English, on the front label and on the back one: tap "Add the back label" after the first photo. They
  fill in "More details" only where it is empty, and never replace what is already recorded for this wine: always check them. A duration, such as "keep 5 to 10 years", is counted from the
  vintage: for a 2020, drink from 2025 and before 2030. The town of a merchant or a bottler is left out.
  The name, estate, appellation, vintage and color are never taken from the back label.
- **Estimated drinking window**: when a French wine has a vintage but no drinking window, its record shows an estimate, such as
  "2024 – 2030 (estimate)", from its appellation and color, or its classification. It is only a [rough guide](aging.md): the years you
  enter always replace it, and it does not count in "Drink soon".
- **For a wine already in the cellar**: open one of its labels, then tap "Complete the wine from this label". The form is shown
  before anything is saved.
- **Suggested wines**: after a photo, or while you type the name or the estate, the app offers up to three French wines from
  a reference list. Tap one to fill in the name, estate, appellation and color, or ignore them. The list, about 0.5 MB, is
  downloaded the first time. Nothing you type is sent.
- **View or edit**: tap a bottle, then "Edit". The less common fields are under "More details".
- **Edit the other bottles of the wine too**: a box in the form, checked at first, does it, even for those drunk or given away.
  Prices and notes are only copied if you change them. Uncheck the box to change this bottle only: with another vintage,
  for example, it joins another wine.
- **Move**: tap a bottle, then "Move", then the destination. If the slot is taken, the two bottles swap places.
- **Store an unplaced bottle**: tap it, in "Cellar" or in its wine, then "Place in the cellar" and the destination.
  You can also tap an empty slot and pick the bottle from the list.
- **Take a bottle out of its slot**: tap it, then "Free the slot". It stays in the cellar, under "Unplaced".
- **Drink**: tap a bottle, then "I drank this bottle". Rating, impressions, dishes eaten with it and occasion are optional. If you drank it another day,
  change the date. The bottle moves to "Journal".
- **Give away**: tap a bottle, then "I gave this bottle away". You can note for whom, and for what occasion. The bottle moves to
  "Journal" too, marked "Given": it does not count as consumed, nor in the average rating.
  Update every device: a version before 0.15 shows it as consumed.
- **Correct**: tap the bottle in "Journal", then "Edit the tasting" for the date, place, occasion, rating, dishes and impressions, or "Edit
  the gift".
- **Undo**: tap the bottle in "Journal", then "Put back in the cellar". It comes back under "Unplaced". Its date, place, occasion,
  rating, dishes, impressions or the details of the gift are erased.
- **Delete**: "Delete" removes a record created by mistake, without counting it as consumed.

### Bottles taken along to a meal

A bottle brought to a meal leaves the cellar before it is drunk.

- **When leaving**: tap the bottle, then "I am taking this bottle along". The day of the meal, the place and the occasion are optional. Its slot
  becomes free, and it is shown in "Cellar", under "Taken along". It counts neither in the cellar nor as consumed.
- **After the meal**: tap it, then "I drank this bottle". The day, the place and the occasion are already filled in. Or "I gave this bottle
  away", if your hosts kept it, or "Put back in the cellar": it comes back under "Unplaced".
- **Correct**: tap it, then "Edit the meal". Nothing happens by itself once the day has passed.

Update every device: a version before 0.20 shows these bottles as unplaced ones of the cellar.

### Bottles drunk elsewhere

A bottle drunk at a restaurant, with friends or at a tasting can be kept in the journal, without ever being in the cellar.

- **Record**: in "Journal", tap "Add". Enter the tasting date, the place and the occasion, then the wine, by hand or with a photo of its
  label, a rating, impressions and the dishes eaten with it. Only the name of the wine and the date are required. With several cellars, the bottle goes in the journal of the one shown.
- **By the glass**: under "More details", tap "By the glass" among the sizes. It fills in 12.5 cl, which you can change, for example to 5 cl
  for a tasting. The journal then shows "By the glass".
- **Recognize**: it is marked "Elsewhere" in the journal. It counts neither in the cellar nor as consumed, and a wine that was never in the
  cellar is not in "Wines". If the wine is also one of the cellar, its rating counts in the average.
- **Correct or delete**: tap it in "Journal", then "Edit" or "Delete". A correction is only for this bottle, unless you check the box
  that applies it to the other bottles of the wine. The price and the notes always stay those of this bottle.
- **Find the wine again**: tap it, then "Add to the wishes". When you add a bottle to the cellar, "Use a wine already known" offers it too.

#### Several wines during an outing

The wines drunk on the same day, at the same place and for the same occasion make an outing, shown as one block in the journal: a band
of color with the place, then its wines, set back below it.

- **Record**: add the first wine as above, then tap "Save and add another wine" instead of "Save". The date, the place and the occasion are
  already filled in.
- **Add a wine later**: tap the outing in "Journal", then "Add a wine to this outing". For an outing with a single wine, tap this wine, then "See the
  outing".
- **Correct**: tap the outing, then "Edit the outing", to change the date, the place or the occasion of all its wines. Changing them in one wine
  takes it out of the outing.
- **Your own bottles**: a bottle taken along to a meal and drunk there joins the outing, if its day, place and occasion are the same.

Capitals and accents do not matter. Wines recorded before version 0.22 are gathered too.

Update every device: a version before 0.19 keeps these bottles, but shows them as drunk from the cellar, without the place.

## Wines

Bottles with the same name, vintage, color, estate and appellation belong to the same wine. In "Wines", tap a wine to see
its bottles, in the cellar or gone, and its average rating. From a bottle, use "See the wine".

- **Common to all the bottles**: the name, vintage, color, estate, appellation, grape varieties, drinking window, food
  pairings, town, alcohol content and "Notes about the wine".
  Tap "Edit" in the wine to change them everywhere.
- **Specific to each bottle**: the slot, size, price, notes, rating, impressions and occasion.
- **Size**: a bottle and a magnum of the same wine stay together. Tap a usual size, or type another one in cl. Bottles recorded
  before version 0.16 have none until you fill it in. The size is never copied to the other bottles: fill it in for each of them.
- **Bring two wines together**: if the same wine was typed in two ways, edit one of them to match the other.
- **Photos of the labels**: tap "Front label" or "Back label" in the wine to add a photo, see it larger, replace it or delete
  it. The app keeps a smaller copy, without the place and date recorded by the phone.
- **Label shown flat**: when the app finds the label in the photo, it crops it and flattens it. The flat label and the whole
  photo are shown side by side: the one with a frame and a tick is kept, tap the other to change. Show the whole label, without fingers on it, with
  even light and some glass around it. A slight
  view from above or below is corrected. When its edges are not clear, only the whole photo is shown and kept. A label made of several colors can
  lose a part: check the picture before saving. The label of a lying bottle is
  turned upright by reading it, which takes a few more seconds and downloads the photo reader the first time. You can save without
  waiting: the label then stays lying. What goes behind the bottle stays missing.
- **Black labels**: they are hard to tell from dark glass. Once the text is read, the app looks for
  the edges of the label around it, and flattens it. When it does not see them, it only crops the photo around the text: this is the "Cropped label". With only a few
  words on the label, the whole photo is then kept. It takes a few more seconds, during which you can
  already save: the label then replaces the whole photo once it is found, if the app stays open. A cut that is not right can be left out with "Whole photo".
- **Photos on the other devices**: with synchronization, each device downloads all the photos, about 0.1 to 0.2 MB each, after
  the cellar itself. They then show without a connection. A deleted photo goes away everywhere, but stays in the history of the
  private repository. Devices with an earlier version of the app do not show photos, and lose nothing.
- **Finished wines**: those with only bottles that left the cellar are at the end of the list. "Put back in the wishes" adds one to
  the wishlist.

## Sorting the wines

Above the list, in "Wines", choose the order. The headings follow it:

- **Color**, at first: red, white, rosé, sparkling, other. Within a color, the wines are sorted by appellation, name and vintage.
- **Drink first**: overdue, this year, next year, later, and those without a date. Only the "Drink before" year you typed counts, not the estimate.
- **Appellation** and **Name**: in alphabetical order.

Finished wines stay at the end. The choice only applies to this device.

## Finding a bottle

In "Cellar", each bottle shows the last two digits of its vintage. An orange dot marks the bottles to drink by the end of
next year at the latest.

- **Filters**: tap "Filters", next to the search, in "Cellar" or "Wines". You can filter by "Drink soon", color, appellation,
  estate, vintage, grape variety, food pairing and town. Only what is in the cellar is offered. In "Cellar", the other
  bottles fade. In "Wines", only the wines found remain.
  - Several values of the same filter add up: "Red" and "White" show both. Different filters narrow the result: "Red" and
    "2019" only show the reds of 2019.
  - The active filters are shown below the search. Tap one to remove it, or "Clear all".
  - The food pairings of a wine are split into dishes: "Lamb, game and cheese" gives three.
- **Colors**: the screen of a wine takes its color, such as yellow for a white one. So does the whole screen when a single color is filtered.
- **In "Journal"**: it has a search and filters of its own, which leave those of "Cellar" and "Wines" as they are. The search also covers the
  place, the occasion, the dishes, the impressions, whom the bottle was given to, and the date: "christmas 2024" or "lamb december". The filters
  are what became of the bottle, its rating, the year, the place, the occasion, the dishes, whom it was given to, and those of the wine.
  The bottles found stay sorted by month.
- **Grape variety**: in the form of a wine, under "More details", tap "Add a grape variety", type its first letters and
  choose it, then its percentage if you know it. A variety missing from the list can be added as typed. The main one comes
  first, and those without a percentage last, in alphabetical order.
- **Search**: in "Cellar", the other bottles fade. In "Wines", only the wines found remain. It covers the name, estate,
  appellation, vintage, grape varieties, food pairings, town and notes, and ignores accents. In "Wines", you can also tap a
  wine, then "See in the cellar" to find its bottles.

## Wishlist

"Wishes" lists the wines to buy, with a maximum price, where to buy them and the number wanted. There is one list for all
your cellars.

- **Add**: the "Add" button of this tab, or "Add to the wishes" in the record of a bottle, in the cellar or gone.
- **Buy**: tap the wine, then "I bought it". Complete the form, with the price paid and the cellar if you have several. The
  bottles join "Unplaced" and the wine leaves the list.

The list is saved and exported with your first cellar. Update every device to see it.

## Sharing the cellar between devices

You need a GitHub account.

1. Create a **private** repository for the data only, for example `cave-data`.
2. Create one token per device at <https://github.com/settings/personal-access-tokens/new>:
   - *Repository access*: *Only select repositories*, with this repository only;
   - *Permissions*: *Contents* in *Read and write*, and nothing else. GitHub adds *Metadata* on its own.
3. In the app, open "Settings", then "Synchronization". Enter the repository as `owner/name` and the token.

All your cellars are then shared. A cloud at the top of the screen shows that they are synchronized. In case of a problem, a
message appears next to it: tap it to know more. Synchronization runs when the app opens, a few seconds after each change,
when the connection returns and when you tap the cloud.

- Offline, changes stay on the device and are sent later.
- If the same record is changed on two devices, the most recent change wins for the whole record.
- If two bottles are stored in the same slot, one of them moves to "Unplaced".

Never share a token by email or text message: use a password manager. Note its expiry date.

## Backups

Backups are in "Settings" and only concern the cellar shown: with several cellars, export each of them.

"Export the cellar" saves a JSON file with your wine shelves and bottles, including those drunk, given away or drunk elsewhere but not the
deleted ones. The token and the photos of the labels are never included. An older version of the app cannot read a file exported by a newer one if the data
format has changed.

"Import a backup" **replaces** the cellar when synchronization is off, and **merges** with it when synchronization is on:
merging adds and updates, but deletes nothing. The app asks for confirmation first, and the cellar keeps its name.
