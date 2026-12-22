# Troubleshooting

## Synchronization messages

Tap the button at the top of the screen to read the full message.

| Message | Meaning and solution |
|---|---|
| "Offline" | GitHub cannot be reached. Changes are kept and sent later |
| "Token rejected" | The token is wrong, expired or revoked. See [Replacing a token](#replacing-a-token) |
| "Repository not found" | Wrong repository name, or the token does not cover this repository |
| "The token does not allow writing" | Set the *Contents* permission to *Read and write* on GitHub |
| "this repository is public" | Make the data repository private, then try again |
| "Access denied by GitHub" | Insufficient permissions or too many requests. Check the token, or wait |
| "The file cave.json in the repository cannot be read" | The shared file is damaged. The app leaves it untouched. See [Restoring an earlier state](#restoring-an-earlier-state) |
| "The branch of this cellar no longer exists" | The `cave/` branch was deleted on GitHub. Export the cellar if you want to keep it, then delete it in "Settings" and create it again |
| "⚠ Update the app" | See [Updating the app](#updating-the-app) |

## Replacing a token

1. Create a new token on GitHub, as described in the [user guide](user-guide.md#sharing-the-cellar-between-devices).
2. In "Settings", tap "Change the repository or token" and enter the new token.

No data is lost: pending changes are then sent.

## Lost or stolen phone

1. At <https://github.com/settings/personal-access-tokens>, revoke the token of that device.
2. On the new phone, install the app and set up synchronization with a new token. The cellar comes back on its own.

With one token per device, the other phone keeps working.

## Updating the app

Close the app completely and open it again with a connection. A new version can take about ten minutes to become
available. Check the number at the bottom of the screen.

Do not uninstall the app or clear its data to update it: changes not yet synchronized would be lost.

## The cellar is empty

- **On iPhone**: open the app from its icon rather than from Safari.
- **After clearing the browser's data**: set up synchronization again, or import a backup.
- **After the message "The saved data cannot be read"**: a copy was kept in the browser's local storage,
  under `cave-a-vin-illisible`. Do not clear the browser's data.

## Restoring an earlier state

For a single bottle, simply add it again.

To restore the whole cellar, synchronization must be stopped everywhere first. Otherwise the most recent changes would
win over the restored state.

1. On each device, export the current cellar, then tap "Stop synchronization".
2. In the data repository on GitHub, open `cave.json`, then *History*. Open the wanted version and download it.
3. On each device, import this file: it replaces the cellar.
4. On GitHub, delete `cave.json`. It remains in the history.
5. Set up synchronization again on one device, check the result, then do the others.

If the app has migrated the data to a new format, the previous file is also kept as `cave-vN.json`.

## Reporting a problem

Open an [issue](https://github.com/caveavin/caveavin.github.io/issues) with the device, the browser, the app version and the message
shown. Never include a token or a real backup.
