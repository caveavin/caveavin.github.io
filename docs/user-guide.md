# User guide

The app is available in English and French. This guide quotes the English labels.

## Choosing the language

The app follows the language of the device, and uses English if that language is not supported. To change it, open
"Settings" and use the first list. The choice only applies to this device: two people sharing a cellar can each use their
own language.

## Installing the app

Open <https://caveavin.github.io/> with an internet connection, then:

- **Android (Chrome)**: menu ⋮, then *Install app* or *Add to Home screen*.
- **iPhone (Safari)**: *Share* button, then *Add to Home Screen*. Always use the app from its icon afterwards, because
  Safari and the installed app may keep separate data.
- **Computer (Chrome or Chromium)**: install button in the address bar.
- **Linux (Firefox)**: button that adds the tab to the taskbar, in the address bar. If it is missing, open
  `about:config`, set `browser.taskbarTabs.enabled` to `true` and restart Firefox. Confirmed with Firefox 162 on
  Fedora 45, where this setting was needed.
- **Other browsers**: use the app in a tab.

Once opened, the app also works offline. It updates itself when opened with a connection. The version number is at the
bottom of every page. "About" shows the license, privacy information and useful links.

## Describing your cellar

A new cellar has one wine shelf of 4 rows with 8 slots each. In "Settings" you can:

- change the number of slots on each row, from 1 to 20;
- add a wine shelf with "Add a wine shelf";
- remove an empty wine shelf with "Remove wine shelf".

Move the bottles first if the slots or the wine shelf you want to remove are in use.

An address such as `A-2-05` means wine shelf A, row 2 from the top, slot 5.

## Several cellars

In "Settings", under "Cellars":

- "New cellar" creates an empty cellar with a name of your choice, such as "Country house", and shows it;
- "Rename this cellar" changes the name of the cellar shown;
- "Delete this cellar" removes it. This is not possible for your first cellar.

Once there are two cellars, a list at the top of the screen lets you switch between them. Each one has its own wine shelves,
bottles, history and backups. A bottle cannot be moved from one cellar to another.

With synchronization, new cellars appear on the other devices. A deleted cellar disappears from all of them, but its
bottles stay in the history of the data repository. Without synchronization, deleting a cellar erases it for good.

Update every device before creating a cellar: an older version of the app only sees the first one.

## Managing bottles

- **Add**: tap an empty slot in "Map". With a quantity above 1, the bottles fill the next free slots. The
  "+ Add" button adds bottles without a slot: they appear under "Unplaced".
- **View or edit**: tap a bottle, then "Edit".
- **Move**: tap a bottle, then "Move", then the destination. If the slot is taken, the two bottles swap places.
- **Store an unplaced bottle**: tap an empty slot and pick it from the list, or use "Move".
- **Drink**: tap a bottle, then "I drank this bottle". Rating and impressions are optional. The bottle moves to
  "Consumed bottles". This cannot be undone.
- **Delete**: "Delete" removes a record created by mistake, without counting it as consumed.

## Finding a bottle

Search covers the name, estate, appellation, vintage and notes, and ignores accents. On the map, matching bottles are
outlined in green. An orange ring marks bottles to drink by the end of next year at the latest; "Drink soon" shows
only those.

## Sharing the cellar between devices

You need a GitHub account.

1. Create a **private** repository for the data only, for example `cave-data`.
2. Create one token per device at <https://github.com/settings/personal-access-tokens/new>:
   - *Repository access*: *Only select repositories*, with this repository only;
   - *Permissions*: *Contents* in *Read and write*, and nothing else. GitHub adds *Metadata* on its own.
3. In the app, open "Settings", then "Set up" under "Synchronization". Enter the repository as `owner/name` and
   the token.

The top of the screen shows "Synchronized at" and the time. The cellar is synchronized when the app opens, a few seconds
after each change, when the connection returns and when you tap this button.

- Offline, changes stay on the device and are sent later.
- If the same record is changed on two devices, the most recent change wins for the whole record.
- If two bottles are stored in the same slot, one of them moves to "Unplaced".

Never share a token by email or text message: use a password manager. Note its expiry date.

## Backups

"Export the cellar" saves a JSON file. "Import a backup" **replaces** the cellar when synchronization is off,
and **merges** with it when synchronization is on. The token is never included in the export.
