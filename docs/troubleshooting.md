# Troubleshooting

## Synchronization messages

Tap the message at the top of the screen to read it in full.

| Message | Meaning and solution |
|---|---|
| "Offline" | GitHub cannot be reached. Changes are kept and sent later |
| "Token rejected" | The token is wrong, expired or revoked. See [Replacing a token](#replacing-a-token) |
| "Repository not found" | Wrong repository name, or the token does not cover this repository |
| "The token does not allow writing" | Set the *Contents* permission to *Read and write* on GitHub |
| "this repository is public" | Make the data repository private, then try again |
| "Access denied by GitHub" | The token does not have enough permissions. Check it, as described in the [user guide](user-guide.md#sharing-the-cellar-between-devices) |
| "GitHub is limiting the number of requests" | Wait a few minutes. The token is fine, and changes are sent later |
| "The file cave.json in the repository cannot be read" | The shared file is damaged. The app leaves it untouched, and still shares the other cellars. For another cellar than the first one, the message names its branch. See [Restoring an earlier state](#restoring-an-earlier-state) |
| "This cellar is larger than what the app can share" | It reached 1 MB, which is well over a thousand bottles. It stays complete on this device but is no longer shared. Export it, and [open an issue](#reporting-a-problem) |
| "The branch of this cellar no longer exists" | The `cave/` branch was deleted on GitHub, or a new cellar with the same name took its place. Export the cellar if you want to keep it, then delete it in "Settings" and create it again |
| "This cellar was deleted on another device" | It disappeared while a window was open here. The first cellar is shown, and nothing was changed |
| "Update the app" | Another device uses a newer data format. Nothing is lost: changes are sent after the update. See [Updating the app](#updating-the-app) |

## Messages when the app opens

| Message | Meaning and solution |
|---|---|
| "The saved data cannot be read" | See [The cellar is empty](#the-cellar-is-empty) |
| "The list of the cellars of this device could not be read" | It was made again from the cellars saved on the device: check that they are all there. Those that are shared are linked to GitHub again with the next synchronization. If one is missing, do not clear the data of the browser, and [open an issue](#reporting-a-problem) |
| "Another cellar saved on this device cannot be read" | It is listed as "Unreadable cellar" and was not changed. If it is shared, it is still on GitHub |
| "The space reserved for the app on this device is full" | Nothing was saved. Free some space on the device, then open the app again. Do not clear the data of the app |

## Replacing a token

1. Create a new token on GitHub, as described in the [user guide](user-guide.md#sharing-the-cellar-between-devices).
2. In "Settings", tap "Synchronization" and enter the new token.

No data is lost: pending changes are then sent.

## Lost or stolen phone

1. At <https://github.com/settings/personal-access-tokens>, revoke the token of that device.
2. On the new phone, install the app and set up synchronization with a new token. The cellar comes back on its own.

With one token per device, the other phone keeps working.

## Updating the app

Close the app completely and open it again with a connection. A new version can take about ten minutes to become
available. When the connection is slow, the app opens with the version it has and prepares the new one: wait a little, then close and
open it once more. Check the number at the bottom of the screen.

Do not uninstall the app or clear its data to update it: changes not yet synchronized would be lost.

## The cellar is empty

- **On iPhone**: open the app from its icon rather than from Safari.
- **After clearing the browser's data**: set up synchronization again, or import a backup.
- **After the message "The saved data cannot be read"**: a copy was kept in the browser's local storage,
  under `cave-a-vin-illisible`. Do not clear the browser's data.

## Restoring an earlier state

For a single bottle, simply add it again.

### Your first cellar

Synchronization must be stopped everywhere first. Otherwise the most recent changes would win over the restored state.

1. On each device, export the current cellar, then tap "Stop synchronization".
2. In the data repository on GitHub, open `cave.json`, then *History*. Open the wanted version and download it.
3. On each device, show your first cellar and import this file: it replaces the cellar.
4. On GitHub, delete `cave.json`. It remains in the history.
5. Set up synchronization again on one device, check the result, then do the others.

### Another cellar

Do not delete its file on GitHub: the app would report a missing branch. Restore it into a new cellar instead, without
stopping synchronization:

1. In the data repository on GitHub, choose the `cave/` branch of the cellar, open `cave.json`, then *History*. Open the
   wanted version and download it.
2. In the app, create a new cellar and import this file.
3. Check the result, then delete the old cellar.

A deleted cellar is recovered the same way: its branch is still there.

### A photo of a label

`cave.json` only names the photos: they are files of the `photos` folder, next to it. A restored cellar finds those that are still
there. For one that was erased, open the history of the `photos` folder on GitHub, download the file, and add it again in the wine.

If the app has migrated the data to a new format, the previous file is also kept as `cave-vN.json`, on the same branch.

## Reporting a problem

Open an [issue](https://github.com/caveavin/caveavin.github.io/issues) with the device, the browser, the app version and the message
shown. Never include a token or a real backup.
