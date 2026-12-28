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

| Action                      | Role                                                                            | Delegates to                                                                                                                                                                                   |
| --------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GESTURE`                   | Gestures originating from pointer/wheel input                                   | `handleGesture` → [Gesture System](./04-gesture-system.md)                                                                                                                                     |
| `COMMAND`                   | Commands from shortcuts/menus/toolbar (incl. undo/redo)                         | `handleCommand` → [Command System](./05-command-system.md)                                                                                                                                     |
| `PASTE`                     | Applying clipboard data                                                         | `handlePaste`                                                                                                                                                                                  |
| `PLACE_IMAGES`              | Images dropped or picked, once the host has named them by a `src`               | `handlePlaceImages`                                                                                                                                                                            |
| `STYLE_INTENT`              | One style edit stated by the ObjectMenu / properties sidebar (preview / commit) | `applyStyleIntent` → [Style System](./10-style-properties.md)                                                                                                                                  |
| `TRANSFORM_PROPERTY_UPDATE` | Properties sidebar frame-number input (preview / commit)                        | `handleTransformPropertyUpdate` → the same resize / rotate utilities the transform drag uses                                                                                                   |
| `DOCUMENT_PROPERTY_UPDATE`  | Properties sidebar Canvas section (preview / commit)                            | `applyDocumentProperty` — writes one field of `state.meta`, `state.background` or one part of `state.view` (normalized by `mergeViewDoc`); `null` drops the setting and the host decides again |
| `META_PROPERTY_UPDATE`      | Properties sidebar input for an object's `meta` (preview / commit)              | `handleMetaPropertyUpdate`                                                                                                                                                                     |
| `SYNC_EXTERNAL`             | Importing a doc from the external host                                          | → [External Sync](./07-external-sync.md)                                                                                                                                                       |
| `LOAD_DOCUMENT`             | Loading another document (an import that drops history)                         | → [External Sync](./07-external-sync.md)                                                                                                                                                       |
| `END_TEXT_EDIT`             | Committing / cancelling a text edit                                             | A commit goes to `commitTextEditIfNeeded`; a cancel just discards the edit state                                                                                                               |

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
mapper derives those values, and the history entry is the host's own doc. Undo, redo and
reverting the history are settled, but the group's `structure` step does nothing there: the
transition adopts a history entry whole, and a group of one member in it is part of the
document recorded. Nor does it on a transition that leaves a drag's objects the ones it
opened on (`drag.objectsBeforeDrag`), as the release of an Alt drag that takes its copies back does (see "Alt-dragging a
selection copies it" in [Gesture System](./04-gesture-system.md)). How the step tells them apart
is in `groupStructureSettleStep`.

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
`rootIds`, `background`, `view`, `opaqueObjects`), shared with the state that committed
it rather than copied. Undo, redo and revert hand that `source` back as is
(`restoreHistorySnapshot`), so an object the swap leaves alone keeps its identity: the
per-object caches downstream (memoized renders, connector routes, text layout) still hit,
and the settling passes after the swap compare by reference and only touch what changed.
The camera's reveal (`calcViewportToRevealHistoryChange`) diffs the two entries' committed
object maps by reference too, so boxes a re-measure renewed since do not read as changed.

- **The Doc is a cache of the present entry only.** `readCachedSnapshotDoc` builds it on first
  read (the save, the external-sync comparison) and memoizes it on the entry. An entry leaving
  `present` is replaced by a copy without it (`dropDocCache`), never written to, so past and
  future hold state only.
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
  change become new objects.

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
Objects the change leaves alone enter the new `present` as the same references (see
[External Sync / VSCode Integration](./07-external-sync.md)).
Fold-backs of the canvas's own save are filtered out before reaching the reducer, so every
`SYNC_EXTERNAL` seen here is a genuine external change. For how fold-backs are identified, see
[External Sync / VSCode Integration](./07-external-sync.md).

Loading **another document** (`LOAD_DOCUMENT`) is the same adoption, except that
`past` is not pushed but dropped along with `future`: keeping the previous document's
entries would let an undo restore its contents under the new document's name.

## A canvas object opened over the file

A `canvas` object is display-only in the document it sits in. Opened (a double-click,
Enter, or the button of its selection menu), its document is shown on a screen of its own
and edited there as a canvas like any other. `canvasReducer` knows one document and stays
that way: `canvasDocumentsReducer` (`controllers/documents/canvasDocumentsReducer.ts`), the root reducer of
a `<Canvas>`, holds two `CanvasControllerState`s, the main document's (`main`) and the opened one
(`opened.state`), and passes each action through `canvasReducer` for the one it is for.
What needs both happens within the same action:

- **An edit in the opened canvas is one edit of the file** (`recordOpenedCommit`): the
  frame's `doc` becomes the opened document, with one history entry and one save request.
- **A canvas inside an opened one takes its place.** `opened.path` lists the `canvas` objects
  opened one in another, and only the last has a state. Those around it keep their camera
  alone: going back, one canvas at a time, builds the outer one anew from the main document,
  which every edit is already in.
- **There is one history, the file's.** The opened state carries the same `history` object,
  so undo and redo know whether they may run; running them there sets
  `CanvasControllerState.crossDocumentRequest`, and the file's history moves. So do opening and going
  back, the other things one document cannot do to itself.
- **What an undo changed is shown.** A step that changed the opened document stays in it. One
  that changed only something else goes back, one canvas at a time, to the document it
  changed, the main one at the furthest.
- **An action naming a closed screen is dropped**: each opening has its `openKey`, so a timer
  or a frame left behind never reaches the next one.

`<Canvas>` renders a `CanvasScreen` per document. The main document's stays mounted under the
opened one, `inert` and fully transparent, so coming back loads nothing again and the whole
file can still be exported. It is not hidden with `visibility` or `display`: `<defs>` drawn
under one id on both screens would resolve to hidden ones, and nothing could be measured.
While it is out of sight its drawing stands still (`useDrawnState`): an edit in the opened
canvas is drawn in its frame when the screen comes back, or when the file is exported.

The two screens do not have the same button at the same place, so a run of quick presses
that switches the screen must not go on to press what is there now. `usePressRunGuard`
continues a run on undo or redo as that command and refuses the rest of any other run.
