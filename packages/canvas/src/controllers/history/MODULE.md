> 🌐 日本語版: [MODULE.ja.md](./MODULE.ja.md)

# Undo history

The undo history is the stack of committed documents a canvas can move back and
forth over. Each entry holds the state committed at that point, and one of them is
the present. What an entry holds and the invariants its holders keep are the JSDoc
of `DocSnapshot` and `HistoryState` in `controllers/CanvasTypes.ts`; when an entry
is recorded and when two edits share one are "History Recording" and "Coalescing
Consecutive Operations" in
[docs/06-state-update-flow.md](../../../docs/06-state-update-flow.md). Those are the
source of truth, and this file does not restate them.

## Where the files are

Under `controllers/history/` (this folder), what makes an entry, reads one and moves
the canvas onto another, whoever asks, and what turns the documents nested in one into
state and back:

- `resolveDocSnapshot.ts` — an entry made from a committed state
  (`createDocSnapshotFromState`), the entry read as a Doc (`resolveDocSnapshot`),
  and the entry as it is held once it leaves the present (`dropDocCache`)
- `projectSnapshotToScope.ts` — the entry read as the documents seen from outside, or
  from inside a canvas object, wherever it was committed; and as the whole file, for a save
- `nestedDocStateMemo.ts` — the state each nested document stands for, so those reads
  hand back the same objects
- `measureNestedCanvas.ts` — a canvas object's document as state, and the fit its frame
  draws it at
- `replaceNestedDocument.ts` — the outer document with another document in one of its canvas
  objects, whose state is then the one given
- `restoreHistorySnapshot.ts` — the one transition undo, redo and revert all make,
  and the two guards on it (`canOfferHistoryNavigation`, `canNavigateHistory`)
- `calcViewportToRevealHistoryChange.ts` — how far the camera pans to show what that
  transition changed

Elsewhere under `controllers/` (paths below are relative to it):

- `CanvasTypes.ts` — the model: `DocSnapshot`, `DocSnapshotSource`, `DocSnapshotScope`,
  `HistoryState`, `HistoryCoalesce`
- `utils/commitEdit.ts` — how a writer says it edited the document, which is what
  gets an entry recorded

## What stays with its users

Code that decides when the history moves stays with the one deciding, not here.
Recording an entry after a commit (`recordHistoryIfNeeded`) and the cases that adopt
a document or revert to a mark are in `reducer/canvasReducer.ts`. The commands are
`commands/history/`, and the host's handle (`ref.current.history`) is
`handles/useHistoryHandle.ts`. `hooks/useNotifySaveRequest.ts` and
`hooks/useSyncExternalDoc.ts` read the present entry as a Doc for the save and for
the comparison with the host's document; they are two more examples, not the whole
list.

## Why this folder is its own lint layer

`restoreHistorySnapshot` re-selects what the restored objects still hold, through
`controllers/selection/`, so the folder sits above the selection. Its lowest user is
`commands/history/`, so it sits just below `commands` (`CONTROLLER_LAYERS` in
`eslint.config.js`).
