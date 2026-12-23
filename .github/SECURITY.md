# Security

Only the latest version is maintained.

## Reporting a vulnerability

Do not open a public issue. Use *Security > Report a vulnerability* on the GitHub page of the repository.
Never attach a token or a real backup of your cellar.

## Security model

The app has no server of its own. Cellars and the photos of labels are stored on each device and, if synchronization is enabled, in a private
GitHub repository chosen by the user.

| Risk | Protection |
|---|---|
| Cellar sent to a public repository | The app checks that the repository is private before each synchronization |
| Data or token sent elsewhere | The Content-Security-Policy only allows the app's own site and `api.github.com` |
| Code injected through user input or an imported file | Files are validated, and text is never interpreted as HTML |
| Compromised dependency | The published app has a single one, which reads the photos of labels. Its files have pinned versions and fingerprints, checked before each deployment and each use, and run in a sandbox without network, storage or access to the app. Development tools have locked versions and are never published |
| Photo of a label sent elsewhere | It is read on the device, in that sandbox. If it is kept, it stays on the device and, with synchronization, in the private repository. The place and date recorded by the phone are removed |
| Token leaked with the data | The token is in neither the export nor the shared file. The export does not contain the photos either |

## Accepted risks

- **The token is stored in clear text** in the browser of each device. Anyone who can unlock the device can read it. Use
  a screen lock and a token limited to the data repository, and revoke it if the device is lost.
- **Sites of the same GitHub account share browser storage.** The app therefore belongs to the `caveavin` organization,
  reserved for it, and is served at <https://caveavin.github.io/>. Never publish another site from this organization.
- **The data is not encrypted** in the private repository: GitHub and anyone with access to it can read it.
- **The repository keeps its history**, including deleted records, photos and cellars. Delete the branch of a cellar on GitHub to
  erase it.
- The code has not been through an independent security audit.
