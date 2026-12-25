# Contributing

Bug reports and suggestions are welcome.

## Issues

Every feature, fix or improvement starts from an issue, which explains the need. Search the existing ones first. Each issue
has one GitHub type, and a label when the type is not precise enough:

| Type | Label | Use it for | Changelog section |
|---|---|---|---|
| `Feature` | | Something the app cannot do yet | Added |
| `Feature` | `enhancement` | Improvement of something that already exists | Changed |
| `Bug` | | Something that does not work as expected | Fixed |
| `Task` | `documentation` | Guides and technical documentation | Changed, if useful to readers |
| `Task` | `maintenance` | Tests, tooling, workflows, refactoring or hardening | Changed or Security |

The issue forms set both. On the command line: `gh issue create --type Task --label maintenance`.

The `idea` label is added when nothing is decided yet. Work only starts once the maintainer has removed it.

- An issue that changes the app goes in the milestone of the version that will contain it, and so does its pull request.
  A milestone is named after the minor version, such as `0.16`, and also covers its patches. Its description sums up the
  version in one sentence. Issues that only touch the documentation, tests or tooling have none, unless the maintainer wants
  them in this version.
- One issue per need. A problem found along the way gets its own issue, unless it blocks the current one.
- The list of open issues is the only list of planned work: do not keep another one in the documentation.
- Issues are public: no token, no real cellar data. Vulnerabilities are never reported in an issue, see the
  [security policy](SECURITY.md).
- Exception: the monthly pull requests from Dependabot need no issue.

## Submitting a change

1. Choose or open the issue, then create a branch from `release/X.Y` if the issue is in the milestone `X.Y`, or else from `main`. It is named after the kind of change and the subject, such as
   `feature/label-photo` or `fix/search-accents`.
2. Change the code, and add a unit test for any new rule. Add an end-to-end test for a new user journey.
3. Check that the tests pass (see the [README](../README.md#tests)). The pull request then runs the end-to-end tests in
   Chrome and Firefox: a failure in either blocks the merge. Safari is tested after the merge, or on demand before it when a
   change may behave differently on an iPhone: `gh workflow run safari.yml --ref <branch>`.
4. Update `docs/` if needed, and the "Unreleased" section of the [changelog](../CHANGELOG.md).
   End each entry with a full link to its issue: `([#N](https://github.com/caveavin/caveavin.github.io/issues/N))`.
   GitHub does not turn a bare `#N` into a link in a file.
5. Open a pull request to the branch you started from, with `Closes #N` in its description. The issue is closed once the change
   reaches `main`. `main` only accepts changes that way, once the automatic checks pass on an up-to-date branch. Merge with a merge commit.
   GitHub then deletes the branch. Delete the local copy with `git branch -d`, which refuses if something is not merged.

### The branch of a version

The issues of a milestone are gathered in one branch, so that the maintainer reviews the whole version at once:

1. Create `release/X.Y` from `main`, named after the milestone.
2. Merge the pull request of each issue into it, once `test`, `lint`, `chrome` and `firefox` pass. The branch has no protection on
   GitHub: check the target and the results before merging.
3. Open one draft pull request from `release/X.Y` to `main`. Its description sums up each change and has one `Closes #N` per issue,
   as GitHub only closes issues for what is merged into `main`. If `main` moves, merge it into `release/X.Y`.
4. When every issue is done, set the version with `scripts/version.py` through a last pull request to `release/X.Y`, run the tests in Safari on it, then mark the draft as ready.
5. The maintainer reviews and merges it. The version is then [published](#versions) from `main`.

## Principles

- The code is published as written: nothing is compiled or bundled. A single step comes before publishing:
  `scripts/vendor.py` downloads the third-party files that read photos, and checks them.
- The published app has no dependency outside the sandbox that reads photos. ESLint and TypeScript are development tools
  only.
- The code is JavaScript. Types are described in JSDoc comments and in `types/app.d.ts`.
- Follow the layers described in the [technical documentation](../docs/technical.md#architecture).
- User input is displayed with `textContent`, never with `innerHTML`.
- Everything in `app/` is published. A new app file must also be added to `app/files.json`, the list of the files
  kept for use offline; the tests report a missing one.
- No real data, backup or token in the repository: use fictional bottles.
- Documentation, code and comments are in English.
- Text displayed by the app goes in `app/js/i18n.js`, in every language. The tests report missing or unused messages.

## Versions

The project follows [SemVer](https://semver.org/): `MAJOR.MINOR.PATCH`.

- **Patch**: a fix with no new feature.
- **Minor**: a new feature compatible with existing data.
- **Major**: a breaking change, for example to the backup format. Before 1.0.0, it goes in the minor number.

To publish a release, first run `python3 scripts/version.py X.Y.Z` in a pull request to [the branch of the version](#the-branch-of-a-version),
or to `main` for a version without one. Once it is on `main`, open
[*Actions > Release*](https://github.com/caveavin/caveavin.github.io/actions/workflows/release.yml), choose *Run workflow*, keep
the branch `main` and enter the version, without a `v`. This also works in the browser of a phone.

GitHub then checks the version numbers, runs the tests, and creates the tag and the release with the notes from the changelog.
Do not create the release by hand before: the workflow would fail.

Pushing the tag with Git does the same:

    git switch main && git pull
    git tag -a vX.Y.Z -m "Version X.Y.Z"
    git push origin vX.Y.Z

A published version tag can be neither moved nor deleted: a mistake is fixed by a new version.

Close the milestone of the version once it is released.

Deploying the app remains a separate manual step, from `main`, with *Run workflow* in
[*Actions > Deploy*](https://github.com/caveavin/caveavin.github.io/actions/workflows/pages.yml) or:

    gh workflow run pages.yml --ref main

Then check that the *Release* and *Deploy* workflows succeeded, and that
<https://caveavin.github.io/js/version.js> shows the new version. A change that does not touch `app/` needs neither
a new version nor a deployment: it stays under "Unreleased" until the next one.

## AI assistance

It is accepted under these conditions:

- disclose it in the pull request;
- review, understand and test the submitted code: its author remains responsible for it;
- never give the assistant a token or real data;
- make sure the assistant follows [AGENTS.md](../AGENTS.md).
