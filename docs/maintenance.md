# Tests, workflows and settings

How the project is checked, published and protected. How to run the tests is in the [README](../README.md#tests), and how to publish a
version in [CONTRIBUTING.md](../.github/CONTRIBUTING.md#versions).

## Tests

| Tests | What they check |
|---|---|
| `tests/*.test.js` | The logic and the services, with a fake storage and a fake GitHub, and the structure of the code. In the browser or with Node.js |
| `tests/formats/` | Backups of every format ever published must still be read |
| `tests/e2e/` | Whole journeys in the real browsers, with a fake GitHub: `servers.py` holds it, `browsers.py` drives the browsers |

The screens are only checked by the end-to-end tests: a rule must not be written there, but in the logic, where a unit test can check it.

## Measuring the tests

`python3 scripts/mutate.py` introduces one error at a time in temporary copies of the project, in the logic and the services, and
lists the errors that no unit test detects. It takes several minutes, or much less with the name of one module, and is not a required
check: run it after a significant change to these modules.

Some errors have no real effect, so the goal is not 100%. `flatten.js` is far below the others: most of its lines are limits that
could move a little, and several of its checks refuse the same bad labels. There is no coverage threshold, because a line can be run
without its result being checked.

The interface is only exercised by the end-to-end tests, and is not measured.

## Continuous integration

| Workflow | Trigger | Role |
|---|---|---|
| `ci.yml` | Push to `main`, pull request | Checks versions, code (ESLint and types) and unit tests |
| `chrome.yml`, `firefox.yml` | Push to `main`, pull request | Run the end-to-end tests in one browser, on Linux, with the steps of `.github/actions/e2e` |
| `safari.yml` | Push to `main`, manual | The same on macOS. GitHub gives one badge per workflow, and the README shows these three |
| `release.yml` | Manual from `main`, `v*` tag | Checks versions, code and unit tests, then creates the GitHub release, and its tag if it was started by hand |
| `pages.yml` | Manual | Runs the tests, then deploys to GitHub Pages |

CodeQL also analyzes the code on each pull request and every week. It is set up in the repository settings, without a file.

Chrome and Firefox are required checks. Since `main` only accepts tested changes and the app is only
deployed from `main`, a failure in one of them also blocks the deployment.

Safari is not required, because GitHub is short of macOS machines: a run can wait for a long time, or be cancelled without
running a test. A problem that only exists on an iPhone can therefore be published before it is seen. When Safari fails on
`main`, read the log: a real failure gets its own issue. Before merging a change that may behave differently on an iPhone, run
`gh workflow run safari.yml --ref <branch>`. A new run on a branch replaces the previous one.

Safari runs on an Intel Mac. The Apple silicon machines of `macos-latest` are often not available, and Safari cannot read back the images
drawn there, which the photos need ([#176](https://github.com/caveavin/caveavin.github.io/issues/176)). The version of Safari is the same, but
a bug specific to Apple processors would not be seen.
safaridriver accepts one session at a time: unlike in the other browsers, the scenarios run one after the other. The result of each one is
shown as soon as it is known, which tells how far a run stopped by the time limit went.

Now and then, Safari stops answering in the middle of a scenario, not always the same one: the failure is a `TimeoutError`. The log then
tells whether the driver, the browser and the page still answer, what uses the processor, and how the log of safaridriver ends. A
Safari process using all the processor points to the app.

One cause is known: safaridriver sends a damaged message, Safari answers that it "must be in JSON format", and safaridriver waits
for ever. The app never received the command. As soon as the log has this answer, and only then, the scenario is run a second time,
once, and its result says so. Any other silence stays a failure, after a minute.

The damage can also be in the script of a command that Safari can read. It answers `Invalid character: '\0'`, a character that the tests never
send, and runs nothing of it. The script can also be the one that safaridriver uses to find an element: it then says `unknown error`, and only its
log has this answer. Only this command is then sent again, once, and the result of the scenario says so.

Nothing notices the damage when it falls inside a quoted text: the test then gives wrong data to the app. The log of safaridriver has the null
characters all the same. The result of each scenario, passed or failed, gives the number of damaged messages, and a failure shows them. Such
a failure stays one, but may not come from the app. Without any damaged message, look for the cause in the app or in the test.

These are desktop browsers, driven directly rather than through a tool such as Playwright, whose WebKit is not Safari. They
do not replace a try on a real phone: camera, memory, installed app.

### Copying the project

To deploy a copy of the project, choose *Settings > Pages > Source > GitHub Actions*, then run the *Deploy* workflow from
the *Actions* tab.

## Repository settings

These settings are not visible in the files. Changing them requires the maintainer's approval.

| Setting | Value |
|---|---|
| Ruleset on `main` | Pull request required, no approval needed, conversations resolved. `test`, `lint`, `chrome` and `firefox` must pass on an up-to-date branch. No deletion, no force-push, no bypass |
| `release/X.Y` branches | No ruleset: the [contributing guide](../.github/CONTRIBUTING.md#the-branch-of-a-version) says what to check before merging |
| Ruleset on `v*` tags | No deletion, no move, no bypass |
| Security | Secret scanning with push protection, Dependabot alerts and fixes, CodeQL, private vulnerability reporting |
| Workflows | Read-only by default. Each job asks for the extra rights it needs |
| Pages | Deployed by the `pages.yml` workflow to <https://caveavin.github.io/> |
| Owner | The `caveavin` organization, reserved for this app: no other repository publishes a site there, see the [security policy](../.github/SECURITY.md) |
| Merged pull requests | Their branch is deleted automatically |
| Wiki | Disabled |
