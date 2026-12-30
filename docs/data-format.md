# Data format

What the app saves, on the device and in the shared file, and how two versions of it are merged. How it travels between devices is
described in [synchronization.md](synchronization.md).

## Records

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
  sizes. They are optional: versions before 0.16 keep them without showing them. A missing size is unknown, not 75 cl. A bottle drunk elsewhere
  with a `size` under 18.7, the smallest usual bottle, is shown as served by the glass: versions before 0.22 only show the volume.
- A drunk bottle has `consumedAt`, and optionally `rating` (1 to 5), `comment` and `occasion`. A day chosen by the person, other than today,
  is saved at noon in UTC: devices show the same day from UTC-12 to UTC+11.
- A drunk bottle can have `dishes`, in free text: what was eaten with it, unlike the `pairings` of its wine, which are advice. It can also have
  `place`. They are optional: versions before 0.20 keep both without showing them.
- A bottle given away has the same fields, except these two, and `"given": true`, and optionally `givenTo`. Versions before 0.15 show it as
  drunk, without a rating. Putting a bottle back in the cellar removes all these fields.
- A bottle drunk elsewhere, which never was in the cellar, has the fields of a drunk bottle and `"outside": true`, and optionally `place`.
  Its `position` is `null`. Versions before 0.19 keep both fields without showing them, so they show it as drunk from the cellar. If one of
  them puts it "back" in the cellar, it is then a bottle like the others: without `consumedAt`, `outside` means nothing.
- An outing is not saved. It is made of the bottles drunk elsewhere, or drunk with a `place`, that have the same day, `place` and `occasion`, ignoring
  case and accents. Versions before 0.22 show them one by one.
- A bottle taken along to a meal, and not drunk yet, has `"away": { "day", "place", "occasion" }`, each of them possibly empty, and its `position` is
  `null`. `day` is such as `2026-12-31`, without a time. `away` means nothing with a `position` or `consumedAt`. Once drunk, the bottle keeps the
  place in `place`, without `outside`. Versions before 0.20 keep these fields without showing them, so they show the bottle as unplaced. If one of
  them places it, it is back in the cellar.
- A deleted record is kept with `deletedAt`, so that another device cannot bring it back. Exports leave these records out:
  importing one never deletes anything.
- Dates are in UTC, in ISO 8601 format with milliseconds.
- A named cellar also has `"cellar": { "id", "name", "updatedAt" }`, and `deletedAt` once deleted. The first cellar only
  gets this section when it is renamed.
- The first cellar can have a `wishes` section, the wishlist for all the cellars. Each wine has `id`, `updatedAt`, the
  fields of the add form except the drinking window, grape varieties, town, pairings, alcohol content and size, then `where` and `quantity`. `price` is the maximum price.
- A cellar can have a `photos` section. Each record is a side of a wine: `id`, `wineId`, `side` (`front` or `back`), `updatedAt`, and
  `file`, the SHA-256 fingerprint of the photo, or `deletedAt`. Versions before 0.14 keep it without showing it.

`version` is the format number, not the app version. It is `FORMAT` in `app/js/format.js`. The rules for changing it are in
[AGENTS.md](../AGENTS.md#changing-the-data-format).

| Situation | Behavior |
|---|---|
| Older format | Migrated step by step. The original is first copied to `cave-vN.json`; without that copy, nothing is sent |
| Newer format | Rejected without writing anything. The app asks to be updated |
| Unknown field or section | Kept as is |

## Format history

| Format | App versions | Change |
|---|---|---|
| 1 | Up to 0.10 | Each bottle carried all the details of its wine |
| 2 | From 0.11 | Wines have a record of their own |

From 1 to 2, bottles are grouped with the rule above. The most recently changed record gives the details, and the most
recent one with a drinking window gives the window. The date of a migrated wine is moved to January 1970, keeping the order: any
change made in format 2 then wins over a device that migrates later.

## Merge rules

- Records are matched by `id`. The one with the latest `updatedAt` wins as a whole.
- The name and the deletion of a cellar follow the same rule.
- On equal dates, the choice is arbitrary but identical on every device.
- A local change is always dated later than the version it replaces, even if the clock is behind.
- Two bottles in the same slot: the most recently changed one keeps it, the other becomes unplaced.
- A bottle on a shelf or slot that no longer exists becomes unplaced.
- Two shelves with the same name: one of them is renamed.
- Wines, those of the wishlist, and the photos are merged one by one, like bottles.

A backup is imported with the same rules. Replacing a cellar by a backup also sorts out what the file could hold twice, such as two
bottles in one slot.

## Local storage

| `localStorage` key | Content |
|---|---|
| `cave-a-vin` | The first cellar |
| `cave-a-vin:<id>` | Another cellar |
| `cave-a-vin-caves` | List of the other cellars, their branch, and the cellar displayed |
| `cave-a-vin-synchro` | Repository and token, never exported |
| `cave-a-vin-language` | Language chosen on this device |
| `cave-a-vin-sort` | Order of the wines chosen on this device |
| `cave-a-vin-vN` | Copy of the data in format N, before migration |
| `cave-a-vin-illisible` | Copy of data the app could not read |
| `cave-a-vin-caves-illisible` | Copy of a list of cellars the app could not read |

`cave-a-vin-vN` and `cave-a-vin-illisible` also exist for the other cellars, starting with `cave-a-vin:<id>`.

What cannot be read never prevents the app from starting, and is never overwritten before a copy is made. If that copy does not fit
in the storage, the original is not replaced: the app says so.

A list of cellars that cannot be read is made again from the keys `cave-a-vin:<id>`, so that no cellar is hidden, nor taken for a new
one. Only their branches are lost: synchronization finds them again.

The photos of the labels are in IndexedDB, in the database `cave-a-vin-photos`, as `localStorage` is too small. When the app
starts, those that no cellar of the device uses any more are erased. Nothing is erased on a device that holds a copy ending with
`-illisible`: it may name photos that are nowhere else.
