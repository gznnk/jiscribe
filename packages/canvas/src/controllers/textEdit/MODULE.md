> 🌐 日本語版: [MODULE.ja.md](./MODULE.ja.md)

# Text edit session

A text edit session is the time a text slot of one object is open in the editor.
While it is open, what the person types is held as a draft on the canvas mode, and
the object keeps its last committed text until the session commits. What the draft
holds and the invariants every writer of the session keeps are the JSDoc of
`TextEditDraft` and `CanvasMode` in `controllers/CanvasTypes.ts`; that is the source
of truth, and this file does not restate it.

## Where the files are

Under `controllers/textEdit/` (this folder), what reads, draws and commits a session
whoever asks:

- `readOpenTextEdit.ts` — the open session paired with what it is editing: the draft
  off `mode`, the object and slot off `selection`
- `commitTextEditIfNeeded.ts` — writes the draft into the slot and closes the
  session; a slot that does not outlive its text is deleted as a part when its
  kind's `delete` takes it
- `graftTextEditDraft.ts` — the objects map with the draft written into the edited
  slot, which is what gets drawn while the session is open
- `applySlotFieldsAlongsideText.ts` — the one merge of the draft's slot fields that
  the drawing and the commit share

Elsewhere under `controllers/` (paths below are relative to it):

- `CanvasTypes.ts` — the model: `TextEditDraft`, and the `"textEdit"` case of
  `CanvasMode`
- `utils/uiState/readTextEditDraft.ts` — the draft without its owner

## What stays with its users

Code that opens, drives or reads a session for a purpose of its own stays with that
purpose, not here. The actions and the reducer cases that update, step and end a
session are under `reducer/`, the commands (opening one among them) under
`commands/text/`, the editor and its layer under `ui/editors/`, and the hook that
wires the editor to the reducer is `hooks/useTextEditSession.ts`.
`style/walk/readOpenTextEditForStyle.ts` (the session as the style walks read it)
and `gestures/handlers/utils/commitTextEditIntoDragSnapshot.ts` (the commit the
handlers taking canvas content run, written into an open drag's start snapshot) are
two more examples, not the whole list.

## Why `readTextEditDraft` is not in this folder

`readOpenTextEdit` finds the object and the slot through
`controllers/selection/readers/`, so a value imported the other way would leave the
two folders depending on each other. `controllers/selection/writers/reconcileSelection.ts`
needs to know whether a draft is open all the same, and takes `readTextEditDraft` for
it. That reader reads `mode` alone and imports nothing from the selection, so it sits
in `controllers/utils/uiState/`, under the lowest controller layer.
