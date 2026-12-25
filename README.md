# Cave à vin

[![Chrome](https://github.com/caveavin/caveavin.github.io/actions/workflows/chrome.yml/badge.svg?branch=main)](https://github.com/caveavin/caveavin.github.io/actions/workflows/chrome.yml?query=branch%3Amain)
[![Firefox](https://github.com/caveavin/caveavin.github.io/actions/workflows/firefox.yml/badge.svg?branch=main)](https://github.com/caveavin/caveavin.github.io/actions/workflows/firefox.yml?query=branch%3Amain)
[![Safari](https://github.com/caveavin/caveavin.github.io/actions/workflows/safari.yml/badge.svg?branch=main)](https://github.com/caveavin/caveavin.github.io/actions/workflows/safari.yml?query=branch%3Amain)

An installable web app (PWA) to organize one or more wine cellars: map of the wine shelves, bottle records, search and
journal of the bottles drunk or given away. It works offline, with no mandatory account.

**[Open the app](https://caveavin.github.io/)** (in English or French)

![Cellar map with fictional bottles](docs/plan.png)

## Features

- Visual map: as many wine shelves as needed, of 4 rows each, with an adjustable number of slots per row.
- Several cellars, each with its own wine shelves and bottles.
- Records: estate, town, appellation, vintage, color, grape varieties, alcohol content, bottle size, price, food pairings
  and notes. The bottles of a wine are edited together.
- Drinking window of each wine, [estimated](docs/aging.md) for most French wines when it is not recorded.
- Photos of the front and back labels, read on the device to fill in the record, even without a connection after the first time.
- French wines suggested while typing, from a list kept on the device.
- Search by text, and filters by color, appellation, estate, vintage, grape variety, food pairing, town or "drink soon".
- Journal of the bottles drunk, with rating, impressions and occasion, and of those given away. A mistake can be undone.
- Bottles drunk elsewhere, such as at a restaurant, in the same journal but apart from the cellar.
- Wishlist of the wines to buy.
- JSON export and import.
- English and French interface, light and dark themes, made for phones and usable on a computer.
- Optional synchronization between devices through a private GitHub repository.

## Documentation

| Document | Content |
|---|---|
| [User guide](docs/user-guide.md) | Installing the app, managing cellars and bottles, setting up synchronization |
| [Troubleshooting](docs/troubleshooting.md) | Messages, expired token, lost phone, recovering data |
| [Technical documentation](docs/technical.md) | Scope, architecture, offline use, interface, design choices |
| [Data format](docs/data-format.md) | Records, format history, merge rules, local storage |
| [Synchronization](docs/synchronization.md) | Exchanges with GitHub, several cellars, photos, known limits |
| [Labels](docs/labels.md) | Reading a photo, suggested wines, estimated drinking window |
| [Maintenance](docs/maintenance.md) | Tests, workflows, repository settings |
| [Issues](https://github.com/caveavin/caveavin.github.io/issues) | Planned work, ideas and known problems |
| [Security](.github/SECURITY.md) | Security model, accepted risks, reporting a vulnerability |
| [Contributing](.github/CONTRIBUTING.md) | Submitting a change, publishing a release |
| [Changelog](CHANGELOG.md) | Changes in each version |

## Data and privacy

Data stays in the browser. Without synchronization, it is not sent anywhere. With synchronization, it only goes to the
private GitHub repository you choose. Clearing the browser's data erases the local copy, so export your cellar regularly.
Exports do not contain the photos of the labels: only synchronization keeps a second copy of them.

## Project layout

| Path | Content |
|---|---|
| `app/` | The app, deployed with the files that `scripts/vendor.py` downloads |
| `tests/` | Tests, and one sample file per data format |
| `docs/` | Documentation |
| `scripts/` | Version numbers, download of the photo reader, lists made from public sources, measurement of the tests |
| `types/` | Data types, for checking only |
| `.github/` | Workflows, templates, contributing and security policies |

## Running locally

Python 3 is enough:

    python3 -m http.server 8000 --bind 127.0.0.1

Then open <http://localhost:8000/app/>.

## Tests

First download the files that read the photos of labels, about 32 MB, once. The app itself runs without them, except for
this feature:

    python3 scripts/vendor.py

Then, in the browser, at <http://localhost:8000/tests/>, or with Node.js 22 or later:

    npm test

To check the code with ESLint and TypeScript, install the development tools once with `npm ci --ignore-scripts`, then:

    npm run check

The end-to-end tests drive the real Chrome, Firefox and Safari, and also run the unit tests. They need Python 3 and the
browsers:

    python3 tests/e2e/run.py

Without a name, they run in the installed browsers and end with the list of those that were not tested. With names, such as
`run.py chrome firefox`, a missing browser is a failure. Chrome also needs its `chromedriver`, of the same version. Safari
only exists on macOS, where "Allow remote automation" must be enabled and French must be the first language. Every pull
request is tested in Chrome and Firefox, and `main` in all three.

## AI assistance

This project is largely written with [Claude Code](https://claude.com/claude-code), under the direction of its author.
The cellar and synchronization rules are tested automatically, but the code has not been through an independent security
audit. The instructions given to assistants are in [AGENTS.md](AGENTS.md).

The app itself only uses AI models to read photos of labels. They run locally, on the device, and no data is sent to any AI
service.

## License

[MIT](LICENSE), except:

- The names of the French appellations, in `app/js/appellations.js`: INAO,
  [Aires et produits AOC/AOP et IGP](https://www.data.gouv.fr/datasets/aires-et-produits-aoc-aop-et-igp), March 2025,
  [Licence Ouverte](https://www.etalab.gouv.fr/wp-content/uploads/2014/05/Licence_Ouverte.pdf).
- The suggested wines, in `app/wines.txt`: [LWIN](https://www.liv-ex.com/lwin/) by Liv-ex, December 2026,
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), reduced to the French wines, with fewer fields and accents
  added. Liv-ex does not endorse this app.
- The files that read photos, published with the app: MIT and Apache 2.0, [listed here](docs/labels.md#reading-the-photo-of-a-label).
