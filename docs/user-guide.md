# User guide

The interface is in French. Labels are quoted as they appear in the app.

## Installing the app

Open <https://godpo6.github.io/cave-a-vin/> with an internet connection, then:

- **Android (Chrome)**: menu ⋮, then *Install app* or *Add to Home screen*.
- **iPhone (Safari)**: *Share* button, then *Add to Home Screen*. Always use the app from its icon afterwards, because
  Safari and the installed app may keep separate data.
- **Computer**: Chrome and Chromium can install it. In other browsers, use it in a tab.

Once opened, the app also works offline. It updates itself when opened with a connection. The version number is at the
bottom of every page. « À propos » shows the license, privacy information and useful links.

## Describing your cellar

A new cellar has one shelf of 4 levels with 8 slots each. In « Réglages » you can:

- change the number of slots on each level, from 1 to 20;
- add a shelf with « Ajouter une étagère »;
- remove an empty shelf with « Supprimer l'étagère ».

Move the bottles first if the slots or the shelf you want to remove are in use.

An address such as `A-2-05` means shelf A, level 2 from the top, slot 5.

## Managing bottles

- **Add**: tap an empty slot in « Plan ». With a quantity above 1, the bottles fill the next free slots. The
  « + Ajouter » button adds bottles without a slot: they appear under « Non rangées ».
- **View or edit**: tap a bottle, then « Modifier ».
- **Move**: tap a bottle, then « Déplacer », then the destination. If the slot is taken, the two bottles swap places.
- **Store an unplaced bottle**: tap an empty slot and pick it from the list, or use « Déplacer ».
- **Drink**: tap a bottle, then « J'ai bu cette bouteille ». Rating and impressions are optional. The bottle moves to
  « Bues ». This cannot be undone.
- **Delete**: « Supprimer » removes a record created by mistake, without counting it as drunk.

## Finding a bottle

Search covers the name, estate, appellation, vintage and notes, and ignores accents. On the map, matching bottles are
outlined in green. An orange ring marks bottles to drink by the end of next year at the latest; « À boire bientôt » shows
only those.

## Sharing the cellar between devices

You need a GitHub account.

1. Create a **private** repository for the data only, for example `cave-data`.
2. Create one token per device at <https://github.com/settings/personal-access-tokens/new>:
   - *Repository access*: *Only select repositories*, with this repository only;
   - *Permissions*: *Contents* in *Read and write*, and nothing else. GitHub adds *Metadata* on its own.
3. In the app, open « Réglages », then « Configurer » under « Synchronisation ». Enter the repository as `owner/name` and
   the token.

The top of the screen shows « Synchronisé à » and the time. The cellar is synchronized when the app opens, a few seconds
after each change, when the connection returns and when you tap this button.

- Offline, changes stay on the device and are sent later.
- If the same record is changed on two devices, the most recent change wins for the whole record.
- If two bottles are stored in the same slot, one of them moves to « Non rangées ».

Never share a token by email or text message: use a password manager. Note its expiry date.

## Backups

« Exporter la cave » saves a JSON file. « Importer une sauvegarde » **replaces** the cellar when synchronization is off,
and **merges** with it when synchronization is on. The token is never included in the export.
