# Contributing

Bug reports and suggestions are welcome. For a significant change, please open an issue first.

## Submitting a change

1. Create a branch from `main`.
2. Change the code, and add a test if a rule in `model.js` or `sync.js` changes.
3. Check that the tests pass (see the [README](../README.md#tests)).
4. Update `docs/` if needed, and the "Unreleased" section of the [changelog](../CHANGELOG.md).
5. Open a pull request.

## Principles

- No dependency and no build step without a solid reason.
- Cellar rules go in `model.js`, synchronization in `sync.js` and the interface in `app.js`.
- User input is displayed with `textContent`, never with `innerHTML`.
- Everything in `app/` is published. A new app file must also be added to the list in `app/sw.js`.
- No real data, backup or token in the repository: use fictional bottles.
- Documentation, code and comments are in English.
- Text displayed by the app goes in `app/i18n.js`, in every language. The tests report missing or unused messages.

## Versions

The project follows [SemVer](https://semver.org/): `MAJOR.MINOR.PATCH`.

- **Patch**: a fix with no new feature.
- **Minor**: a new feature compatible with existing data.
- **Major**: a breaking change, for example to the backup format. Before 1.0.0, it goes in the minor number.

To publish a release from an up-to-date `main`:

    python3 scripts/version.py X.Y.Z
    git commit -am "Release X.Y.Z"
    git tag -a vX.Y.Z -m "Version X.Y.Z"
    git push origin main vX.Y.Z

GitHub then checks the version numbers, runs the tests and creates the release with the notes from the changelog.
Deploying the app remains a separate manual step.

## AI assistance

It is accepted under these conditions:

- disclose it in the pull request;
- review, understand and test the submitted code: its author remains responsible for it;
- never give the assistant a token or real data;
- make sure the assistant follows [AGENTS.md](../AGENTS.md).
