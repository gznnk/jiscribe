> 🌐 日本語版: [06-state-update-flow.ja.md](./06-state-update-flow.ja.md)

# State Update Flow (Reducer)

Every update to `CanvasState` passes through `canvasReducer`
(`controllers/reducer/canvasReducer.ts`). This is where each gesture and command is
dispatched to a pure-function handler that returns the new state.
This "assemble the entire transition in one place" policy follows principle 3 of the
[Design Philosophy](./01-design-philosophy.md).

## Action List

`CanvasAction` (`controllers/reducer/CanvasActions.ts`) is the union of every action the reducer accepts;
what each action means is documented on its type in that file. The main actions and where they are delegated:

| Action                          | Role                                                                            | Delegates to                                                                                                                                                                                   |
| ------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GESTURE`                       | Gestures originating from pointer/wheel input                                   | `handleGesture` → [Gesture System](./04-gesture-system.md)                                                                                                                                     |
| `COMMAND`                       | Commands from shortcuts/menus/toolbar (incl. undo/redo)                         | `handleCommand` → [Command System](./05-command-system.md)                                                                                                                                     |
| `PASTE`                         | Applying clipboard data                                                         | `handlePaste`                                                                                                                                                                                  |
| `STYLE_INTENT`                  | One style edit stated by the ObjectMenu / properties sidebar (preview / commit) | `applyStyleIntent` → [Style System](./10-style-properties.md)                                                                                                                                  |
| `TRANSFORM_PROPERTY_UPDATE`     | Properties sidebar frame-number input (preview / commit)                        | `handleTransformPropertyUpdate` → the same resize / rotate utilities the transform drag uses                                                                                                   |
| `DOCUMENT_PROPERTY_UPDATE`      | Properties sidebar Canvas section (preview / commit)                            | `applyDocumentProperty` — writes one field of `state.meta`, `state.background` or one part of `state.view` (normalized by `mergeViewDoc`); `null` drops the setting and the host decides again |
| `META_PROPERTY_UPDATE`          | Properties sidebar input for an object's `meta` (preview / commit)              | `handleMetaPropertyUpdate`                                                                                                                                                                     |
| `SYNC_EXTERNAL`                 | Importing a doc from the external host                                          | → [External Sync](./07-external-sync.md)                                                                                                                                                       |
| `LOAD_DOCUMENT`                 | Loading another document (an import that drops history)                         | → [External Sync](./07-external-sync.md)                                                                                                                                                       |
| `ENTER_CANVAS` / `LEAVE_CANVAS` | Editing a canvas object's nested document in place, and coming back             | → [Editing Inside a Canvas Object](#editing-inside-a-canvas-object)                                                                                                                            |
| `END_TEXT_EDIT`                 | Committing / cancelling a text edit                                             | A commit goes to `commitTextEditIfNeeded`; a cancel just discards the edit state                                                                                                               |

Other actions only swap a piece of state inside the reducer, such as setting the camera or the selection, or
updating the draft during a text edit; `RUN_PENDING_COMMAND` is the exception, running the command a press
from any entry left pending through `executeCommand` rather than `handleCommand`, so it is not deferred again. `UPDATE_TEXT_EDIT`, for instance, only replaces the draft; the commit into
the doc happens when `END_TEXT_EDIT` commits, or when the editor's Ctrl/Cmd+Enter runs the `commitTextEdit`
command, which ends in the same state and the same undo entry.

Each handler (`handleGesture` / `handleCommand` / `handlePaste`, …) is implemented as a
**pure function** that returns the new state from the state and its input (plus the canvas's registry bundle),
with no side effects.
This is the foundation that lets unit and integration tests run entirely in a node
environment ([Testing](./09-testing.md)).

## Settling

A handler writes only what was decided: where an object went, what was added. The values
derived from that — a box measured from its content, a group's frame, a connector's
vertices, the selection the objects still back — are written by the **settling** (`settleTransition`,
`controllers/settle/`), which the reducer runs once per transition, after the case has done
its work and before what the case does with the settled state (the move preview, the camera,
recording history).

The settling runs steps kind by kind, in the order `SETTLE_KINDS` (`settleKinds.ts`) holds:
`structure` → `content` → `frame` → `dependents` → `view`. Every step of a kind runs before
the next kind; within a kind no step relies on another. Core registers the `content` step
(`reconcileObjectContentSizes`) and the `view` step (`reconcileSelection`); an object type
registers its own through `ObjectTypeDefinition.settleSteps` (the group's `structure` step
looks at the groups whose members changed, removing one left empty and dissolving one left
with a single member, which takes the group's place; its `frame` step fits the frame of every
group above what the transition rewrote, added, removed or moved; the connector's
`dependents` step aligns its vertices on a transition that raised `commitVersion`). The group
frames above what a drag moves wait for its release (`groupFrameSettleStep`). Between `frame` and
`dependents` a copy-on-write objects view is flattened, while no drag is open or when the
transition raised `commitVersion`.

A transition passes the settling the state to compare against (the state it started from,
by default) and, for web fonts arriving (`REMEASURE_TEXT`), a forced re-measure. Adopting a
document whole — the first paint, `LOAD_DOCUMENT`, `SYNC_EXTERNAL` — is not settled: the
mapper derives those values, and the history entry is the host's own doc. Nor is a transition
that changes which document is being edited (see
[Editing Inside a Canvas Object](#editing-inside-a-canvas-object)). Undo, redo and
reverting the history are settled, unless they put the person outside the canvas object they
were in, but the group's `structure` step does nothing there: the
transition adopts a history entry whole, and a group of one member in it is part of the
document recorded. Nor does it on a transition that leaves a drag's objects the ones it
opened on (`drag.objectsBeforeDrag`), as the release of an Alt drag does when it takes its copies
back or drops them into another canvas object (see "Alt-dragging a selection copies it" in
[Gesture System](./04-gesture-system.md)). How the step tells them apart
is in `groupStructureSettleStep`.

## Editing Inside a Canvas Object

A `canvas` object holds a document of its own. Editing it in place swaps the document
being edited: while `state.enteredCanvas` is set, the `CanvasState` fields (`objects`,
`rootIds`, `background`, `view`, `meta`, `opaqueObjects`) are the nested document's, and
the outer document is kept aside in `enteredCanvas.outer`. Every handler, command and
settling step works on the nested document without knowing.

**Nobody swaps the document but the reducer's last step.** The two documents share no
objects, so comparing one with the other, as the settling does, would read everything as
changed. Whoever wants the swap sets `state.pendingScopeChange` — the `ENTER_CANVAS` /
`LEAVE_CANVAS` actions, or a command or gesture handler (`requestLeaveCanvas`, which first
closes a drag, an open text edit or a path in progress; `dropSelectionIntoFrame`). The transition is settled and
recorded as usual, against the document it ran on; then `applyPendingScopeChange` carries
the request out and clears it, and nothing settles the result. A person asks by a
double-click ([Gesture System](./04-gesture-system.md)), by Enter or Escape, or with the
toolbar's back button ([Command System](./05-command-system.md)); dragging shapes into another
canvas object takes the person along.

- **Entering** (`enterCanvas`) takes the outer document from the present history entry, so
  a preview nobody committed is dropped. It is refused, leaving the state as it was, when
  `canEnterCanvas` says no or the frame has a side of 0, whatever its document holds.
- **Leaving** (`leaveCanvas`) writes back the nested document of the present entry, not the
  live objects, for the same reason, and selects the frame. Entering preview, the host's
  `viewOnly` included, leaves this way.
- **Going from one canvas object into another** (`switchCanvas`) is what follows a drop
  ([Gesture System](./04-gesture-system.md), "Dragging a selection into another `canvas` object"),
  without a pass through the outer document. The request carries the fit the other one was
  drawn at before the drop, and what is selected there. So it and the outer document stay
  where they are on screen, except that a zoom beyond the range inside it is brought to its
  nearer end about the centre of the view. The one left behind is drawn as any frame seen
  from outside.
- **None of them is an edit**: no history entry, no `commitVersion`, no save request. Each ends a
  run of coalesced edits. **The drop is one**, committed in the canvas object the shapes came
  from before the swap: the edit from inside that also writes `enteredCanvas.outer`, whose other
  canvas object then holds the shapes.
- **Entering moves nothing on screen.** The view is mapped through the fit the frame is drawn at
  (`mapViewportIntoFrame`), captured when the person comes in and kept whatever is edited inside. It is
  taken again only when the frame's rect changes in the outer document under the person
  (`replaceEnteredCanvasOuter`). What is drawn around the frame is in
  [Rendering and Theme](./08-rendering-and-theme.md).
- **Leaving leaves the outer document where it is on screen** (`mapViewportOutOfFrame`), except
  that a zoom beyond the range outside is brought to its nearer end about the centre of the view.
  The frame then draws its document as any frame does, fitted to the edited content and
  clipped, so an edit that changed the content's extent or `view.padding` shows the drawing at
  another scale.
- **Zoom factors are the nested document's.** Its own size is 100%, and the view goes out as
  far as the outer document could be seen at its minimum (`readZoomRange`). Rounding is
  relative to the fit's scale, so a step still changes something in a frame drawn very small.
- **The outer document walls the view in.** Whether scrolling is limited, and how far out,
  is read from its `view` and content, mapped inside, with the nested content added
  (`readScrollWall`). The nested document's own `view` decides neither that nor the starting
  camera: `view.open` is not applied inside (`useInitialViewOpen`).
- **No canvas goes into a canvas.** While inside, `createPlaceableStencils` answers for no
  preset of a type holding a document, so nothing offers one and pressing one places nothing,
  and `PASTE` refuses a payload holding a canvas.
- **Some swaps discard instead.** Loading another document, and a sync or a history restore
  whose document lacks the canvas object, put the person outside without committing anything.

What a host hears and asks while the person is inside follows from the same fact: the
state is the nested document's, so everything on the canvas handle and the selection callback
speaks that document, in its coordinates and ids, and only what is about the file stays the
file's.

- **`onCommit` hands over the whole file**, whichever document the edit was made in.
- **`onSelectionChange`** reports `[]` on entering when something was selected, the nested
  document's ids inside, and the frame on leaving (nothing where the person did not choose to
  leave: preview, `viewOnly`, an undo or an external write that dropped the object). Shapes
  dragged into another canvas object stay selected under the same ids, so a drop reports nothing.
- **`onViewportChange` keeps silent** (`useNotifyViewportChange`). A host keeps the camera to
  restore the view of the file it opened, and the nested document's means nothing there.
  Leaving reports the outer camera once, if it is not the last one reported.
- **`interaction.getStatus()` names the canvas object** (`enteredCanvasId`). It is no part of
  `isBusy`: an external write is adopted with the person staying inside.
- **An image export draws the nested document alone and embeds the whole file**, read as a save
  reads it. With `wholeFile` it draws the file as well, for a host saving the image as the file
  itself ([Rendering and Theme](./08-rendering-and-theme.md)).
- **No handle method takes the person out** as its purpose. What does is a write, an undo, a redo
  or a `history.revertTo` onto a file without the canvas object, a newly loaded document, preview
  and `viewOnly`.

## History Recording (commitVersion)

A handler that produces a "change subject to persistence and undo" increments the
`commitVersion` of the resulting state. After the relevant action, `canvasReducer` calls
`recordHistoryIfNeeded`, which records history **if `commitVersion` has changed from the
previous state** (at the same time raising a save request: it advances `saveRequest`'s `version` and issues a
fresh `nonce`; see [External Sync / VSCode Integration](./07-external-sync.md)).

- The writer that edits the document advances `commitVersion` itself (`commitEdit`),
  and only when it wrote: a drag writer on its `dragEnd`, a command in its `execute`,
  a click that edits on that click. `handleGesture`'s close-out (`dragEnd`, `click`,
  `doubleClick` — see [Gesture System](./04-gesture-system.md)) only drops the
  drag bookkeeping; it never advances the version.
  So a gesture that produces no doc change — a drawing abandoned below the minimum
  size, a click that merely moved the selection — leaves no ghost undo entry, and
  undo / redo, which restore a snapshot without advancing it, are not recorded as
  edits of their own.
- `STYLE_INTENT` does not record history when `commit: false` (preview); it only
  advances `commitVersion` when `commit: true` (blur / Enter). The other property actions
  (`TRANSFORM_PROPERTY_UPDATE` and the like) go through the same commit tail (`commitPropertyUpdate`),
  so they behave identically.

History lives in `state.history` (`past` / `present` / `future`). `past` is trimmed to
the most recent 50 entries.

### What an entry holds

Each entry (`DocSnapshot`) holds the committed state itself (`source`: `objects`,
`rootIds`, `meta`, `background`, `view`, `opaqueObjects`), shared with the state that committed
it rather than copied. Undo, redo and revert hand that `source` back as is
(`restoreHistorySnapshot`), so an object the swap leaves alone keeps its identity: the
per-object caches downstream (memoized renders, connector routes, text layout) still hit,
and the settling passes after the swap compare by reference and only touch what changed.
The camera's reveal (`calcViewportToRevealHistoryChange`) diffs the two entries' committed
object maps by reference too, so boxes a re-measure renewed since do not read as changed.

- **Every entry stands for the whole file.** An entry committed inside a canvas object holds
  the nested document as `source`, and in `scope` which object that was and the outer
  document around it, shared by the entries of the same stay. The entry of a drop into another
  canvas object, which ends the stay, holds an outer document of its own, with what was dropped in
  it: undoing it takes the shapes out of the one and back into the other. `source` alone is therefore not
  "the document": `resolveDocSnapshot` answers the whole file, and `projectSnapshotToScope` the
  documents seen from outside or from inside a given canvas object. Undo, redo and revert
  restore the entry as seen from where the person is, so they never move the person in or out,
  except when the restored file lacks the canvas object they are in.
- **Nested objects keep their identity too.** The state of a nested document is held by the
  document's reference (`nestedDocStateMemo`), so entering again, or undoing into an earlier
  stay, hands back the objects the entries hold.
- **The Doc is a cache of the present entry only.** `resolveDocSnapshot` builds it on first
  read (the save, the external-sync comparison) and memoizes it on the entry. An entry leaving
  `present` is replaced by a copy without it (`dropDocCache`), never written to, so past and
  future hold state only. The one exception is an entry committed inside a canvas object and
  read from outside since (leaving, going into another canvas object, a restore): the frame object standing for
  it is kept with it, nested document included, so that it reads as the same object every time.
  A save and an external sync leave nothing behind.
- **An entry the host's doc created keeps that doc.** The initial entry and those
  `SYNC_EXTERNAL` / `LOAD_DOCUMENT` create hold the host's doc verbatim (`openedDoc`) for
  their whole life, so undoing back to one saves the host's own bytes, and an echo of them
  is recognized as the same content.
- **An entry's identity is its `source`.** Dropping the cache yields a new entry object, so
  a history mark (`ref.current.history.mark()`) and `REVERT_HISTORY` pin the `source`.
- **Font generation.** Each entry records the text measurement generation it was created
  under. An entry restored after the generation moved on (a web font face finished loading)
  has its content-sized boxes re-measured, as `REMEASURE_TEXT` does for the live state. A
  resizer hands back the very object whose box did not move, so only the boxes the new faces
  change become new objects. The outer document of an entry committed inside a canvas object
  has a generation of its own.

## Coalescing Consecutive Operations

To merge consecutive operations, such as repeated nudges with the arrow keys, into a
single undo entry, history recording has a coalescing mechanism.

- Each handler signals its intent that "this operation may be merged" by setting
  `state.historyCoalesce.pending` (the coalescing key).
- If the identifier of the previous commit (`recorded`) and `pending` are the **same key
  and within a fixed time window** (`HISTORY_COALESCE_WINDOW_MS = 1000ms`),
  `recordHistoryIfNeeded` replaces only `present` without growing `past`.
- The history layer consumes `pending` here and always resets it to `null`.

## SYNC_EXTERNAL and History Boundaries

External changes are treated as history boundaries. Rather than going through
`recordHistoryIfNeeded`, `past` is pushed directly (moving `present` into `past` and
setting the new doc as `present`), and `future` is cleared.
UI state such as selection and in-progress operations is also explicitly reset (only the
viewport is preserved).
Inside a canvas object the person stays there, on the new nested document, as long as the new
version still holds the object (`stayInsideAcrossSync`). The new entry is the host's whole file.
Objects the change leaves alone enter the new `present` as the same references (see
[External Sync / VSCode Integration](./07-external-sync.md)).
Fold-backs of the canvas's own save are filtered out before reaching the reducer, so every
`SYNC_EXTERNAL` seen here is a genuine external change. For how fold-backs are identified, see
[External Sync / VSCode Integration](./07-external-sync.md).

Loading **another document** (`LOAD_DOCUMENT`) is the same adoption, except that
`past` is not pushed but dropped along with `future`: keeping the previous document's
entries would let an undo restore its contents under the new document's name.
