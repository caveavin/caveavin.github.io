# Synchronization

How the cellars of several devices are shared through a private GitHub repository. What the shared file holds, and the rules that
merge two versions of it, are in [data-format.md](data-format.md).

`sync.js` exchanges with the GitHub API, and `syncer.js` decides when and in which order. Synchronization starts when the app opens,
3 seconds after a change, when the connection returns and when the person taps the cloud.

## One cellar

1. Check that the repository is private.
2. Read `cave.json` and its identifier (`sha`).
3. Merge it with the local state.
4. If the result differs from the remote file, send it with the `sha` that was read.
5. If GitHub reports that the file has changed in the meantime, start again from step 2, up to 4 attempts.

Each upload is a commit, so the repository keeps every previous state.

## What can go wrong

The cellars that have a branch, then every branch not yet known, then the cellars not shared yet, then the photos are handled one by one.
The first problem is the one shown.

| Situation | Behavior |
|---|---|
| A problem with one cellar, such as an unreadable file | The other cellars and the new branches are still handled. The message names the branch |
| A problem that would stop every request: no connection, token refused, repository not found or public, too many requests | Everything stops until the next synchronization |
| GitHub does not answer within 2 minutes | Same as no connection: a synchronization always ends |
| A change made during an exchange | It is merged with what arrives, then sent |
| A cellar deleted, or synchronization stopped, during an exchange | What arrives is ignored |
| Newer format, or unreadable file | Nothing is overwritten |

`blocked` in `store.js` also stops synchronization: when the data on the device comes from a newer app, or could not be copied before
being replaced, sending anything could erase it elsewhere.

## Several cellars

The first cellar stays in `cave.json` on the default branch, so that older versions keep working. Each other cellar is a
`cave.json` on a branch `cave/<name>`, derived from its name, with a history of its own. The *Contents* permission of the
token is enough to create a branch.

- A new branch starts from an empty history, never from another cellar. If the name is taken by another cellar, `-2`,
  `-3`… are added.
- Every synchronization handles the cellars that have a branch, then looks for new `cave/` branches. A new cellar is only sent after
  that: once a damaged list of cellars was made again, a cellar that seems new may have a branch, even under a former name.
- Renaming changes the name in the file, not the branch.
- Deleting only marks the cellar. The branch stays, with its history. To erase it for good, delete the branch on GitHub
  once every device has synchronized.
- A branch that disappeared is not created again: the device keeps its copy and reports the problem.
- A cellar is recognized by the `id` in its file, never by the name of its branch. If a branch was deleted and its name taken by
  another cellar, that one is received as a new cellar, and the old one is reported like a branch that disappeared. Two cellars are
  never merged.
- The branch of a deleted cellar is only looked at again if its content changes. It is never looked at in the synchronization that
  deletes it, as GitHub could still answer with the former content.

## Photos of the labels

Each photo is a file `photos/<fingerprint>.jpg`, on the branch of its cellar. It is reduced to 1200 pixels and drawn again, which
removes the place and date recorded by the phone. The descriptions that the browser itself may add, as Safari does, are removed
too. A name always means the same content: a photo is never changed, and what is
received is checked against its name.

The photos come after all the cellars, one by one: a slow connection never holds the cellar back, and a change of the cellar goes
before the remaining photos.

Deleting relies on two separate rules, so that it works with several devices:

1. **The record decides.** A deleted photo keeps its record with `deletedAt`, like a bottle. It is not in the record of the wine: a
   later change of the wine on another device would bring the photo back.
2. **The file follows.** A photo is sent after the cellar that uses it. So the app lists the files, then reads the cellar again: a
   file that neither this device nor that cellar uses was deleted, and can be erased. A photo that another device has just added
   cannot be mistaken for a deleted one.

If the use of a photo comes back while its file is being erased, a device that still has it sends it again. A photo is used as long
as its wine has a bottle, even drunk, given away or drunk elsewhere.

This does not replace the deletion mark of bottles. A file can go because `cave.json` still tells what is used; nothing else tells
whether a bottle missing from `cave.json` was deleted or is still unknown to it. So these records stay, for about 200 to 300 bytes each.

## Known limits

- Two devices changing different fields of the same record: only the most recent change is kept.
- A device whose clock is ahead has priority until the others catch up.
- The GitHub API used here returns the content of files up to 1 MB per cellar, enough for well over a thousand bottles.
  Beyond that, the app stops synchronizing this cellar and says so, without overwriting anything.
- Two devices creating a cellar with the same name before synchronizing: there are two cellars, on two branches, and nothing merges them.
- Two devices giving the same details to two different wines, at the same time: both are listed. Saving one of them again
  brings them together.
- An erased photo stays in the history of the data repository. Removing it for good means rewriting this history.
- The API lists up to 1000 files per folder, enough for 500 wines with two photos. Beyond that, some photos would no longer be
  received or erased.
- The records of bottles deleted, drunk, given away or drunk elsewhere are never purged. A bottle cannot be moved to another cellar.
