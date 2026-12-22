# Contributing

Bug reports and suggestions are welcome. For a significant change, please open an issue first.

## Submitting a change

1. Create a branch from `main`.
2. Change the code, and add a unit test for any new rule. Add an end-to-end test for a new user journey.
3. Check that the tests pass (see the [README](../README.md#tests)).
4. Update `docs/` if needed, and the "Unreleased" section of the [changelog](../CHANGELOG.md).
5. Open a pull request. `main` only accepts changes that way, once the
   automatic checks pass.

## Principles

- The published app has no dependency and no build step. ESLint and TypeScript are development tools only.
- The code is JavaScript. Types are described in JSDoc comments and in `types/app.d.ts`.
- Follow the layers described in the [technical documentation](../docs/technical.md#architecture).
- User input is displayed with `textContent`, never with `innerHTML`.
- Everything in `app/` is published. A new app file must also be added to the list in `app/sw.js`; the tests
  report a missing module.
- No real data, backup or token in the repository: use fictional bottles.
- Documentation, code and comments are in English.
- Text displayed by the app goes in `app/js/i18n.js`, in every language. The tests report missing or unused messages.

## Versions

The project follows [SemVer](https://semver.org/): `MAJOR.MINOR.PATCH`.

- **Patch**: a fix with no new feature.
- **Minor**: a new feature compatible with existing data.
- **Major**: a breaking change, for example to the backup format. Before 1.0.0, it goes in the minor number.

To publish a release, first run `python3 scripts/version.py X.Y.Z` in a pull request. Once it is merged:

    git switch main && git pull
    git tag -a vX.Y.Z -m "Version X.Y.Z"
    git push origin vX.Y.Z

GitHub then checks the version numbers, runs the tests and creates the release with the notes from the changelog.
Deploying the app remains a separate manual step.

## AI assistance

It is accepted under these conditions:

- disclose it in the pull request;
- review, understand and test the submitted code: its author remains responsible for it;
- never give the assistant a token or real data;
- make sure the assistant follows [AGENTS.md](../AGENTS.md).
