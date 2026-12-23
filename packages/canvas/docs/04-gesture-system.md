> 🌐 日本語版: [04-gesture-system.ja.md](./04-gesture-system.ja.md)

# Gesture System

The mechanism that converts pointer/wheel events into high-level gestures and dispatches them to the appropriate handlers.
For how the state changes triggered by gestures are reflected, see [State Update Flow](./06-state-update-flow.md).

## GestureRecognizer: Recognizing gestures from pointers

Raw pointer events are received on the canvas root element (`CanvasRoot`) and wheel events on the
viewport element beneath it (`Viewport`) (`controllers/Canvas.tsx`), and
the `GestureRecognizer` (`controllers/gestures/recognizer/`) converts them into a `Gesture`.

A wheel outside the viewport never becomes a gesture, but a Ctrl-held one is still cancelled at the
root (`useBlockBrowserZoom`): over the toolbar or a sidebar the browser would otherwise zoom the
whole page, and a trackpad pinch arrives as the same event.

The kinds of gesture are defined by `GestureType` (`controllers/gestures/recognizer/GestureRecognizerTypes.ts`).
Besides press, drag start / move / end and click / doubleClick, there are wheel, pinch, longPress,
pressCancel, inertial scrolling, hover, and more. A press the recognizer took (`pressed`) is ended by
exactly one of `click` / `doubleClick` / `dragEnd` / `longPress` / `pressCancel`; `pressCancel` ends,
without a release, one that had not confirmed a drag (its pointer was cancelled, or a second touch turned
it into a pinch). The one exception is a press `cancelPendingGesture` drops, which fires nothing.

A `Gesture` carries both SVG and client coordinates (`start` / `last` / `delta`), modifier keys
(`mods`), the hovered elements (`getHovered()`, a lazy + memoized hit test), `targetId` / `targetKind`,
`inputValue` (the value of a `native-pointer` element), and more.

Key points:

- **click and doubleClick are mutually exclusive**: each pointerup emits exactly one of `click` /
  `doubleClick`. A click that follows the previous one within `DOUBLE_CLICK_THRESHOLD` (300ms) and within
  a screen-distance threshold, both with the primary button, becomes `doubleClick`
  (`controllers/gestures/recognizer/utils/isDoubleClick.ts`). **The target is not compared** — time and
  position only, as the OS / browser convention does: pressing a control the first click made appear
  still pairs, the `doubleClick` targets the second click's element, and what the pair means is up to
  the handler that receives it. Emitting a `doubleClick` drops the recorded click, so a third click is a
  `click` again (rapid tapping alternates `click` and `doubleClick`).
  This is a deliberate design for cases where you want to **change the meaning** of the interaction, such as
  "single = select / double = text editing", and object- and text-related handlers depend on it (switching to
  the DOM-standard cumulative counting model would carry a large regression risk).
- **RAF batching**: High-frequency pointermove events are batched into a single `drag` via `requestAnimationFrame`,
  so that no more than one state update per frame is triggered (see the performance priority in [Design Philosophy](./01-design-philosophy.md)).
  Each frame's gestures (the event batch, or one fling frame) are dispatched inside `flushSync` (the
  recognizer's `wrapFrameDispatch`), so they commit before that frame paints rather than one frame late.
  When consecutive frames run over budget (heavy documents), the commit goes back to React's scheduler,
  trading a frame of latency for the frame rate; a synchronous commit is probed once per probe interval and
  after an idle gap with no frame (`createAdaptiveFrameCommit`, which holds the thresholds).
- **Hover (mouse / pen)**: A pointermove that arrives with no button held (DOM `buttons` is 0) and no
  press or pinch under way is dropped, unless the consumer's injected `shouldEmitHover` returns true at
  the moment it is processed; then it fires `hover`. It rides the same thinning as `drag`, so a frame's consecutive
  moves become one `hover` at the last position. A touch move never hovers. `button` is `-1` (no
  button), `start` and `last` are both the pointer position with a zero `delta`, and the target fields
  (`target` / `targetId` / `targetKind` / `targetPart` / `targetAction`) come from that move's own
  element, resolved as a pointerdown resolves its target. A hover takes no part in the release rule
  above, nor in double-click pairing, long press or fling. `Canvas` asks for hovers only while a path is
  being drawn (`mode.path`, below), and CanvasEventHandler takes every one wherever it lands (per-target
  handlers reject it via `isPerTargetInteraction`), before anything else it does: a hover moves the
  rubber band of that path and nothing else.
- **Two-finger pinch (touch)**: A second touch pointerdown arriving before the first touch confirms a drag
  closes the pending press with `pressCancel` and enters pinch mode; `pinch` gestures carry `zoomScale`
  (finger-distance ratio) and `scrollDelta` (midpoint movement), coalesced to one per frame (`settleBatch`).
  During a canvas pan drag the second touch closes the pan with `dragEnd` and enters the pinch; during an
  object drag or shape drawing — and for mouse/pen — an extra pointerdown is simply ignored (palm
  rejection, issue #25).
- **Touch long press**: A touch press held for `LONG_PRESS_DURATION_MS` (500ms) within the touch drag slop
  fires `longPress` and consumes the gesture (the lift fires no click). It routes to CanvasEventHandler
  wherever it lands — per-target handlers reject it via `isPerTargetInteraction`, like middle/right
  buttons — and opens the context menu, mirroring the right-button click. Both
  select the shape (or connector) they landed on before opening the menu, through
  the same `determineClickSelection` the left click uses, so the menu acts on what was
  pointed at; a target already in the selection keeps the whole selection, and the
  background drops it, unless a drawing tool is armed (`selectContextMenuTarget`). The
  menu lists the canvas's own commands over an empty selection and the selection's
  otherwise (`ContextMenu`).
- **Inertial scrolling**: A middle-/right-button pan (and in preview or with Space held a mouse or pen primary-button pan) released while still moving leaves a fling behind. The
  recognizer records raw pointer samples in `enqueue` (`feed` sees at most one move per frame, too coarse
  to measure a flick), estimates the release velocity over `FLING_VELOCITY_WINDOW_MS` (`calcFlingVelocity`),
  and then emits one `inertialScroll` per frame from its own RAF until the exponentially decayed speed
  falls below `FLING_STOP_SPEED`. Which drags fling is the consumer's knowledge, injected as
  `shouldFlingFromDrag` (middle/right buttons, and in preview or as a Space pan a mouse or pen
  primary-button drag not started on a menu; `isFlingablePanDrag`) the way `shouldPinchFromDrag` is; both are given only facts the
  press fixed (the button, the pointer type, the `targetKind`). A pointer coming to rest
  before it lifts (`FLING_RELEASE_IDLE_MS`) means "stop here", and any new pointerdown or wheel stops a
  fling in progress at once.
  However it ends, the fling closes with a single `inertialScrollEnd` (every exit routes through
  `stopFling`). No frame reveals that it was the last one, so that gesture is what lets the state know:
  `handleGesture` keeps `inertialScrolling` up across the frames and takes it down there, and the
  ObjectMenu stays hidden for the whole fling instead of reappearing at `dragEnd` and flying across the
  screen with the selection.
- **Touch panning**: Gestures carry `pointerType`, and CanvasEventHandler routes a one-finger touch drag on
  the canvas background to viewport panning (the GrabScroll path) instead of area selection. Area selection
  is unavailable on touch for now. On touch, background deselection waits for the tap to resolve (`click`)
  instead of firing on `pressed`, and the per-target handlers defer the text-edit commit for a touch press
  the same way (`commitTextEditUnlessTouchPress`), so pans and pinches preserve the selection, open menus,
  and an active edit — even when a pinch finger lands on an object or control.

## Handler composition: canvas / controls / menu / objects

`handleGesture` (`controllers/gestures/handlers/handleGesture.ts`) is the router.
It converts a `Gesture` into a `CanvasEvent` (`wheel` branches into `zoom` / `scroll` depending on whether `ctrl` is held;
`inertialScroll` always becomes `scroll`; `pinch` decomposes into `zoom` followed by `scroll`;
`inertialScrollEnd` and `pressCancel` are consumed there as state transitions and routed nowhere)
and passes it to the target handler via `gestureHandlerRegistry`. Each handler uses `targetKind` to
determine whether it should process the event. The registry holds exactly one handler per
`targetKind` (`controllers/registries/initializeGestureHandlerRegistry.ts`); where a kind needs finer splitting (by `targetId`, `data-action` / `data-part`, or event type), that
handler is a router delegating to sub-handlers inside its own folder.

In preview (`previewOwner !== null`: view-only, where only panning and zooming happen), `handleGesture`
rewrites every event whose `targetKind` is not `"menu"` into one on the background (`targetKind: "canvas"`,
no `targetPart` / `targetAction`) before routing it. A press on a shape or a control arrives as a press on the
background, so the per-target handlers never need to know about preview. Menus still reach their own handler
(the one on screen in preview is the exit, `preview-exit`). `CanvasEventHandler` branches into preview right
after its `hover` / `zoom` / `scroll` handling (`handlePanOnlyGesture`): a drag with any button pans, and nothing else
(press, click, doubleClick, longPress) does anything — no selection, no context menu, no text-edit commit.
Which drags count as a pan that a second touch may turn into a pinch (`isViewportPanDrag`), and which view
scrolls the wall limits (`limitViewScroll`), follow the same rule: in preview every drag not on a menu is a pan.

Space held while the canvas has focus (`isPanKeyHeld`, kept by `usePanKeyHold`) gives a mouse or pen
primary-button press the same treatment outside preview: `handleGesture` routes it to the background and
`CanvasEventHandler` hands it to `handlePanOnlyGesture` at the same point, ahead of an armed drawing tool and
an open path, whose vertices stay as they are; its rubber band is hidden from the moment Space goes down
(`SET_PAN_KEY_HELD` clears `pathPreview`, and a hover leaves it clear) until the pointer moves after Space is let go. A pan that has started stays one to its release once Space is
let go. `isPanKeyPan` is the one place that rule is written; the router, the canvas handler, the fling
policy (`isFlingablePanDrag`) and the wall (`limitViewScroll`) read it, and the pinch policy is untouched,
since a touch press is never a Space pan. Space is raised only while no drag is open and no modal is up.

| Handler group | Target                                                                                                              | Main files                                                                                                                                                                                       |
| ------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `canvas/`     | The entire canvas (empty-space drag = range selection, pan, zoom)                                                   | `CanvasEventHandler.ts`                                                                                                                                                                          |
| `controls/`   | Transform controls (resize, rotate, vertex, connection)                                                             | `ControlEventHandler.ts` (router; the strategy order is in `initializeGestureHandlerRegistry.ts`), `transform/`, `vertex/`, `connection/`                                                        |
| `menu/`       | Menu UI (toolbar, context menu, ObjectMenu, properties panel, stencil library, and so on)                           | `MenuEventHandler.ts` (router; `MENU_HANDLERS` in the same file is the source of truth for its sub-handlers), `ToolbarHandler.ts`, `ObjectMenuHandler.ts`, `PropertyPanelHandler.ts`, and others |
| `objects/`    | Shapes and connectors themselves (move, select, launch text editing, drag a connector label or one of its segments) | `ObjectEventHandler.ts`, `ConnectorEventHandler.ts` (router; `CONNECTOR_HANDLERS` in the same file is the source of truth for its sub-handlers), `ConnectorClickHandler.ts`, and others          |

What the canvas is in the middle of lives on two axes of `CanvasControllerState`
(`controllers/CanvasTypes.ts`). `mode` (`CanvasMode`) lasts across drags: `"normal"`, `"textEdit"` (the
open session's draft) or `"draw"` (the drawing tool armed from the StencilLibrary) — one at a time,
so a text edit and an armed tool cannot both be up. `drag` (`CanvasDrag`) lasts one drag: on `dragStart`,
`handleGesture` opens it and it is set back to `null` on `dragEnd`. `drag.startSnapshot` holds the
objects / keyPoints / snapCandidates, etc. at the start of the operation, and the drag's calculations are
measured from it; everything else that belongs to one drag rides on it too — the snap and axis-lock
guides, whether the edge scrolls, a marquee's rectangle, a connector being pulled out, a preset dragged
off the StencilLibrary, the bounds being drawn — so the close-out that drops `drag` ends all of it.
`isPressHeld` spans the press around the drag: `handleGesture` raises it on `pressed` and lowers it on
the gesture that ends the press, after the handlers have run, so a command a handler runs cannot leave
it otherwise. The keyboard shortcuts read it ([Command System](./05-command-system.md)).

One rule holds across the two axes and is kept by the handlers rather than the types: a drag on
canvas content never runs beside an open text edit. The handlers whose gestures can change canvas
content commit the edit first, through `commitTextEditIntoDragSnapshot`, whose JSDoc is the one list
of which handler commits at which event. At a `dragStart` the commit lands ahead of the drag's first frame, and since
`handleGesture` froze the snapshot before routing and every frame is rebuilt from it, the committed
text is written into the snapshot too. The drags that leave the edit open — a one-finger touch pan of
the background, a drag on a menu other than a StencilLibrary item — are the ones no handler on their
path commits for. While a drag holds a session open, the reducer also refuses, as a defensive guard
no current path reaches, the text-edit actions that would write the document (a committing
`END_TEXT_EDIT`, `STEP_TEXT_EDIT`): a menu slider holds an uncommitted preview in the objects
mid-drag, which a history entry recorded then would keep as if it had been chosen. A draw drag
leaves `mode` at `"draw"` until its `dragEnd`, which disarms the tool.

`dragEnd`, `click` and `doubleClick` are the gesture close-out (`EVENT_CLOSE_OUT_TYPES`): each drops `drag`, and
the settling that follows in the reducer flattens the copy-on-write objects view
([State Update Flow](./06-state-update-flow.md), "Settling"). The close-out never advances `commitVersion`;
the handler that edited the document does, at the event that completes the edit (`commitEdit` — see
[State Update Flow](./06-state-update-flow.md)). A drag writer advances it on its `dragEnd`, a click that
edits — a style swatch, a stencil placed by a click — on that click. A click is part of the close-out
because it is a whole gesture of its own: the copy-on-write view a swatch writes through is flattened
before history and persistence see it.

`drag.kind` (`DragKind`) says what the drag is doing. `handleGesture` opens every drag as
`"inert"`, so `drag !== null` always means "a drag is under way", and the handler the drag reaches names
it in its own `dragStart` through `claimDrag` (`"move"` from `ObjectEventHandler`, `"marquee"` from
`CanvasEventHandler`; the full list is `DragKind`, with what each kind holds in `CanvasDragDetail`);
one no handler takes up stays `"inert"`, and a marquee cancelled with Escape drops back to it
(`CANCEL_DRAG`), so the rest of that drag selects nothing until release. The control layers take one prop per axis, each layer taking
only the props it reads: `isTextEditing` from `mode`, and `selectionDragKind` from `drag`, narrowed to
`"move"` / `"transform"` (`controllers/ui/utils/readSelectionDragKind.ts`). The transform frame, the
connection anchors and a type's own selection controls hide while a text edit is open; the transform
frame also hides while a selection is moved, and the connection anchors, the vertex handles and a type's
own selection controls while it is moved or transformed; a drag of one of those controls is of another
kind and keeps them. The transform layer takes two more props of its own: the angle a single polygon or polyline is framed
at (`selectionPolyRotation`, kept in the state while it stays selected; the shape stores no angle, its
vertices turning instead), and whether a vertex is dragged, which hides that shape's rotation knob since
its frame encloses its vertices (its curves, where they bend; `readPolyFrame`) and moves with them. The ObjectMenu
hides for any kind of drag, except while one of its dropdowns is open (`objectMenuOpenId !== null`), so
its sliders stay usable mid-drag (`controllers/ui/menu/ObjectMenu/hooks/useObjectMenuPosition.ts`).

`inertialScrolling` is the fling's counterpart and deliberately a separate field: no pointer is down
and no drag is open during a fling, so folding it into `drag` would break its opening and
closing as a pair on `dragStart` / `dragEnd`. Readers include the ObjectMenu, which hides for the fling
the way it hides for the pan that preceded it, and `resolveInteractionStatus`
(`controllers/handles/useInteractionHandle.ts`), which reports it as `isInertialScrolling` and `isBusy`.
Being two states, they hand over with a gap of a frame or more where neither is
set — as do a fling and the pan that interrupts it — so the menu's own condition is run through
`useLingeringFlag`: it hides at once and only comes back once the view has been still for
`REAPPEAR_DELAY_MS`, which is what keeps those handovers from flashing it.

The keyPoints and snap candidates a `dragStart` freezes into `drag.startSnapshot` come from
`resolveSnapCandidates` (`gestures/handlers/utils/snap/`), which carries them over from one call to the
next in `dragStartCaches` (what it reuses is on its JSDoc). It asks nothing of a drag, so a gesture that
snaps without opening one can take its candidates from it too, writing the caches it hands back to
`dragStartCaches` the same way.

`mode.path` (`DrawPath`) and `pathPreview` (`PathPreview`) are the state for placing a polyline's or
polygon's vertices one click at a time. The vertices placed, and the snap candidates taken once when the
first one was placed, go on `mode`, and change only when a vertex is added or removed. The end of the
rubber band, its snap and axis-lock guides, and whether a press there would close the path change on
every pointer move, so they go in a transient field of their own: on `mode`, they would make whatever keys
on the reference of `state.mode` — the property panel's latch (`usePropertyPanelState`), the text-edit
session (`useTextEditSession`), `TextEditorLayer` — recompute every frame. `pathPreview` is read only while
`mode.path` is present, and every writer that replaces `mode` sets it back to `null` together with it.

With a tool armed, a left click on the background opens a path when the type draws vertex by vertex
(`supportsPathDrawing`), and disarms the tool otherwise; a drag with no path open still draws the shape
from its bounds. Once a path is open, `CanvasEventHandler` hands every left-button event on the background
and every hover to `handlePathDrawGesture` (`canvas/utils/`, whose JSDoc lists what each event does): a
click or a drag's release places a vertex, a double click or a press on the first vertex finishes the path,
and a hover or a mouse drag moves the rubber band. Where a vertex lands — on the first vertex, or locked by
Shift to an axis through the last one and snapped — is resolved by one function for the rubber band and
the press alike. A pan (a Space pan included), a wheel scroll, a zoom and a pinch leave the path as it is and set `pathPreview`
back to `null`, which the next pointer move fills again. Finishing is `finishPathDraw`
(`controllers/utils/`): it places the shape the vertices make, selects it and disarms the tool in one
commit, or places nothing when there are fewer vertices than the type needs. It asks nothing of a gesture,
so whatever else ends a path calls it too: a StencilLibrary item used while a path is open finishes it
before it arms, disarms, places or starts dragging (`StencilLibraryItemHandler`).
The keys that finish a path or take back its last vertex are commands ("Keys while a path is open" in
[Command System](./05-command-system.md)).

What a path shows is drawn from `mode.path` and `pathPreview` alone. `DrawingPreviewOverlay` draws the
vertices placed through the end of the rubber band: the shape's own ghost once those points make one
(`createDocFromPoints`, the same ghost as a draw drag's), a line in the ghost's stroke while two points are too few for
the type (a polygon's first edge), and a marker on the first vertex, filled in while `isClosing`.
SnapGuides and AxisLockGuide draw a drag's feedback, or with none, `pathPreview`'s: the drag that places
a vertex stays inert and writes no feedback of its own. Both read `pathPreview` only while `mode.path` is
present. A hover changes `pathPreview` and nothing else, so the objects' memo holds through it.

### Double-clicks that enter and leave a `canvas` object

A `canvas` object holds a document of its own, which a double-click on the object opens for editing in
place. Two handlers ask for it (`pendingScopeChange`) and the reducer carries it out — what entering and
leaving do to the state is in [State Update Flow](./06-state-update-flow.md), "Editing Inside a Canvas
Object":

- `ObjectEventHandler` enters on a double-click on the object, whatever the click before it selected (an
  object in a group is entered although the click selected the group, as text editing opens there too) and
  whatever modifiers are held. It does so only while the `enterCanvas` command is registered, so a host that
  leaves the command out has no way in.
- `CanvasEventHandler` leaves on a double-click on empty canvas outside the frame's region
  (`calcEnteredCanvasRegion`). Inside the region, on its edge included, and on a single click it stays.
  Preview, a Space pan and an open path take the event before this, and an armed tool that draws from its
  bounds is disarmed by the first click of the pair, so the double-click leaves.

The shapes drawn dimmed around the frame take no pointer, so a double-click on one of them is a double-click
on empty canvas. Since a `doubleClick` drops the recorded click, a third click right after entering is a plain
click in the nested document. The keys that enter and leave are commands
([Command System](./05-command-system.md)).

### Alt-dragging a selection copies it

A move drag on a shape that starts with Alt held drags copies of the selection and leaves the
originals in place (`duplicateSelectionOnAltDrag`, called by `ObjectEventHandler` at `dragStart` once
the selection is settled). Only the Alt of the `dragStart` counts, so pressing or releasing it later in
the drag changes nothing; a touch drag never copies. What is copied, where the copies go and how
references are pointed at them are Duplicate's (`insertSelectionDuplicates`), but the copies start
exactly over their sources and become the selection. They are written into `startSnapshot.objects`
along with `objects`, the snapshot's selection fields are rebuilt over them, and the snap candidates
frozen before the copy are kept, so the originals are what a copy snaps to. Nothing is committed until
the `dragEnd`, which records the copy and the move as one history entry, unless the copies end where they
started: a release whose delta, after snapping and the axis lock, is zero within `EPSILON` (float error,
as a snap back onto the original leaves) takes them back instead (`discardUnmovedAltDragCopies`). The
objects return to the record the drag opened on (`drag.objectsBeforeDrag`, which every drag keeps and nothing
rewrites), and the root order, the selection and the multi-select group to what they were before the copy, kept
on the drag as `stateBeforeCopies`; nothing is committed, and the group structure settle step does nothing on a
transition that leaves a drag's objects the ones it opened on, so a group of one member it put back is not
dissolved.
Only the release counts: a drag that went far and came back copies nothing, one released a pixel off copies. A connector's own drags, a
connector label's and those of the controls (resize, rotate, vertex) never copy.

### Dragging a selection into another `canvas` object

Inside a `canvas` object, a move drag released over another one of the outer document moves the selection into
that one's document (`dropSelectionIntoFrame`, called by `ObjectEventHandler` at `dragEnd`). Released anywhere
else, it is a move like any other, wherever that is.

- **What it can go into** is collected once at `dragStart` (`collectDropFrames`, kept on the move drag as
  `dropFrames`): every `canvas` object of the outer document, one in a group included, except the one being
  edited, one with a side of 0, and one the drag was pressed over, so that nudging a shape that reaches out over
  a frame does not hand it over.
- **What it is over** is judged by the pointer alone, on every frame and again by the release from its own point
  (`findDropFrameId`): the topmost of them that holds it. The region of the one being edited lies over them all, and
  what else of the outer document lies over a frame hides nothing. There is none while the selection holds no shape,
  or, after an Alt drag, names something that was there before the copy: a host can replace the selection during a
  drag.
- **While it is over one** (`dropFrameId`), the shapes follow the pointer without snapping or the axis lock, which
  are about the shapes of the document being left, and `DropFrameOutline` marks the frame.
- **What moves** is what Copy takes (`collectSelectionSubset`): the connectors whose attached ends are all on the
  selection go along, and one to a shape that stays behind keeps a free end where it was drawn before the drag.
  The objects keep their ids, their size and their font size, and go in front of everything there with the point
  that was grabbed under the pointer; each frame draws at its own scale, so their size on screen may change.
- **Of an Alt drag** the copies go, and the document they were made in is put back by reference, as when they are
  taken back.

The person then follows the shapes into the other `canvas` object, where they are selected. How that is
requested, and what the edit leaves in the history, is in "Editing Inside a Canvas Object" of
[State Update Flow](./06-state-update-flow.md).

### Editing a polygon's or polyline's vertices and curve handles

The vertex controls of a single selected polygon, polyline or connector are handled by three
strategies under `controls/vertex/`, all of them `"vertex"` drags:

- A vertex knob (`data-part="vertex:<index>"`, `VertexControlHandler`): a click picks the vertex
  (`selection.part`); a drag moves it, its handles travelling with it, and drops the pick. On a type
  of `geometry: "poly"` (the polygon and the polyline, not the connector's `"route"`), a drag that starts with
  Alt held leaves the vertex in place and pulls a symmetric pair of handles out of it instead
  (`vertexMode: "pullHandles"` on the drag, decided at `dragStart` and held to the end). It picks the
  vertex at its start, writes no handle an open line's end does not use (dropping one it held), and
  commits only when the vertex comes out different from its start.
- A handle's knob (`data-action="vertex-handle:<index>:<in|out>"`, `VertexHandleDragHandler`; the
  grammar's one home is `vertexHandleAction.ts`): drawn only for the picked vertex, the pick staying
  through the drag. A drag moves the handle's tip, and when the two handles were in one line at the
  drag's start, turns the other one to stay opposite at its own length, except on frames with Alt held.
  A double click removes that handle.
- An insert handle (`data-action="vertex-insert:<segment>"`, `VertexInsertHandler`): drawn at the
  middle of the segment, on the curve where the segment bends. A drag splits the segment there
  (`splitPolySegment` in `@jiscribe/geometry`), so a curved one keeps its shape, and moves the new
  vertex with its handles. A connector's own insert handles are `waypoint-insert:` and take plain points.

Neither the pull nor a handle snaps to other objects (a handle is an offset, not a place on the
canvas); Shift locks either to an axis through the vertex. `VertexControlsLayer` draws, from the
bottom, the other vertices, the insert handles, the picked vertex's handles and the picked vertex, so a
handle's knob can be grabbed over another control and the picked vertex over its own handles.

## Linking attributes `data-gesture` / `data-kind` / `data-id` / `data-part` / `data-action`

DOM elements on the canvas interoperate with the gesture system through `data-*` attributes.
This convention allows **elements that should retain native browser behavior**—such as the editing surface used during
text editing or the input fields inside menus—to be handled declaratively.

### `data-gesture`

Declares how an element relates to gestures. It takes a **space-separated token list**, and each token is
**searched toward ancestors via `closest`** using `[data-gesture~="token"]`.

| Token                 | Meaning                                                                                                                                | Primary targets                                                                                                |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `none`                | Does not become the origin of a gesture. Ignores pointerdown and leaves contextmenu to the native handler                              | The wrapper of the text editing surface, numeric/color inputs inside menus, callback items in the context menu |
| `native-pointer`      | Participates in gestures but **does not perform pointer capture**. Also becomes a target for `inputValue` harvesting                   | Sliders (range input)                                                                                          |
| `native-wheel`        | If the element is scrollable (`scrollHeight > clientHeight`), leaves wheel to native scrolling (excluded while Ctrl is held, for zoom) | The text editing surface                                                                                       |
| `native-wheel-always` | Leaves every wheel inside the element to the browser, scrollable or not and Ctrl-held or not, as over the chrome outside the viewport  | The stencil bar's "Other shapes" popover                                                                       |

Combined example: `data-gesture="none native-wheel"` (excluded from gestures and uses native scrolling).

Where they are read:

- `none` → `isGestureOptedOut` (onPointerDown in `GestureRecognizer.getHandlers()`, handleContextMenu in `Canvas.tsx`)
- `native-pointer` → `isNativePointerTarget` (suppresses capture and enables `inputValue` harvesting; decided once at pointerdown and held on `Pressed`)
- `native-wheel` / `native-wheel-always` → `shouldUseNativeWheel` (`useCanvasWheel`)

All of these decision utilities are built on `findGestureElement(target, token)` and
are located in `controllers/gestures/recognizer/targeting/`.

### `data-kind` / `data-id` / `data-part` / `data-action`

Attributes that **identify the target** of a gesture. `getGestureTarget` finds the nearest element via `closest("[data-kind]")`,
resolves `{ kind, id, part, action }`, and attaches it to the event as `targetKind` / `targetId` / `targetPart` /
`targetAction`. `part` and `action` are each read from the nearest `[data-part]` / `[data-action]` **at or inside** that
element, so a shape that draws several hit regions can mark each one while still exposing a single `[data-kind]` element
(one object = one `data-kind="object"` element, which e2e's `captureObjects` counts on).

Each attribute carries exactly one axis. Routing is the two-level tree `kind` (coarse) → `action` prefix or `part` kind
(fine) (issue #81):

| Attribute     | Meaning                                                  | Grammar                                                                           |
| ------------- | -------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `data-kind`   | **Domain** — 1:1 with a registered handler               | a fixed name a handler claims in `supports()` (e.g. `object` / `canvas` / `menu`) |
| `data-id`     | **Identity** — which target                              | an entity UUID or a singleton widget name. **Never parsed — no colons**           |
| `data-part`   | **Model part** — which part of the object the press hits | `<kind>:<partId>` (`textSlot:{slotId}` / `vertex:{index}`); absent = no part      |
| `data-action` | **Action** — what pressing this element starts           | `<subtype>[:<args...>]`; absent = the target's body itself                        |

Rules:

- Routing is `kind` → handler, then `action` prefix (or `part` kind) → strategy. `id` is used only for lookup, never parsed.
- An entity's subtype (rect / connector / …) is never encoded in the DOM; resolve it via `objects[id].type`.
- `data-part` carries **only** the address of a model part: the strings `parsePartAddress` understands, which a
  click turns into `selection.part`. Everything else an element says about itself — a menu command, a resize
  handle, a connector's segment band — is a `data-action`. An element carries at most one of the two.
- `action` (args included) names the element by what pressing it starts (`set:fill:red`, `resize:topLeft`,
  `segment-move:0`); it is not a command channel beyond that press.
- `data-kind` is present only on elements that have a gesture handler. "Interactive but not a gesture
  target" is expressed with `data-gesture="none"`, not with a handler-less kind.
- The `menu` kind's action grammar (the prefixes such as `command:` and what each means) has one home,
  `controllers/gestures/handlers/menu/utils/menuActions.ts`: writers build the strings with its builder
  functions (`commandAction` and the like, also exported through `@jiscribe/canvas` for plugins)
  and the menu handlers take them apart with `parseMenuAction`, so no prefix is spelled twice.

Example: a connector's label box is `data-kind="connector" data-id={connectorId}
data-part="textSlot:label"`, a part like any other, which is also what marks it as the label box to the
connector's handlers and to image export (`isConnectorLabelPart`). A click on it (or a drag from it, or a right click) picks the label as the
connector's `"textSlot"` part, the one slot it holds (`label`), through the box's own address. Opening the label's
editor picks it too, and the pick outlasts a commit that leaves text; a press on the line (left or
right button) or a segment grabbed steps back to the connector itself.
With a committed label, only a double click on the label box (not the bare line) starts label editing,
and dragging the box moves the label along the path (`text.label.position` / `text.label.offset`). Within
`SNAP_THRESHOLD_PX`, `offset` snaps to 0 onto the line and `position` onto the middle of the path or of
one of its segments; the box then lines up with other objects the way a moved shape does, on the axes
that keep those two snaps (all bypassed by holding Ctrl).
With no label yet, a double click on the bare line creates one at the clicked point (projected onto
the path, with only `offset` snapped onto the line; no midpoint or alignment snap), carried in the
`"textEdit"` mode's draft until the edit is committed.
A multi-slot shape uses the nested form instead: for example, the `<g data-kind="object">` of the UML
`record` shape (`plugins/uml-shapes/src/presentation/RecordBox.tsx`) wraps one rect per compartment the box
has, each carrying that slot's part address as its `data-part` (`data-part="textSlot:name"`,
`data-part="textSlot:attributes"`, and so on, built with `textSlotPart`). That address is how a click picks
the slot it landed in (`selectPartByClick`) and a double click resolves the one to edit (`resolveTextSlotId`
checks the id against the keys of `state.text` and falls back to the first slot otherwise).

The part grammar of an object's own sub-parts — `<kind>:<partId>`, where `kind` is a namespace
`ObjectPartKindRegistry` answers for and `partId` is opaque to core — has one home,
`rendering/objects/utils/partAddress.ts`, the way the `menu` kind's actions have their own: writers
build the address with its per-kind builder (`textSlotPart`, also exported through `@jiscribe/canvas` for
plugins; `vertexPart`) and the click path takes it apart with `parsePartAddress` (`selectPartByClick`), so no
handler spells a kind.

#### Migration (issue #81) — completed

The grammar above is fully in effect: menu kinds are consolidated into `menu`, control ids are entity
UUIDs (with `action` or `part` carrying the sub-element), and handler-less marker kinds were removed — elements
that only need a test hook use `data-testid` instead of `data-kind` / `data-id`.

### Why we tokenized it

The old implementation scattered this "opt out of gestures" logic across three mechanisms (`e.stopPropagation()` calls
in various places, `data-interactive`, and `data-native-wheel`), and the selection criteria could not be read from the markup.
Since how an element relates to gestures is not exclusive but rather a set of concerns that can be combined (for example, a
text-editing area is both excluded from gestures and uses native wheel scrolling), we unified everything into a
space-separated token list plus `closest` search.

### When adding a new interactive element

1. An element that is fully served by standard browser interaction → `data-gesture="none"`
2. Needs to convey a value via gestures while also requiring native pointer behavior → `data-gesture="native-pointer"` + `data-action`, inside the widget that carries `data-kind` / `data-id`
3. Scrollable and you want to prioritize internal scrolling → `data-gesture="native-wheel"`
4. Chrome floating inside the viewport that should never pan or zoom the canvas under a wheel → `data-gesture="native-wheel-always"`

## Sharing gestures with the host page (`gestureHandling`)

A canvas that fills the window should keep every scroll gesture; one embedded in a document that
scrolls (a landing hero, an article figure) must not, or the reader who scrolls onto it is stranded.
The `<Canvas gestureHandling>` prop (`"greedy"` by default, `"cooperative"` to defer — after the
same-named option of embedded maps) picks between the two.

The line it draws is **scroll versus zoom**, not wheel versus everything else. Under `"cooperative"`:

- A plain wheel returns from `useCanvasWheel` before `preventDefault`, so the browser scrolls the
  host document and the recognizer never sees the event.
- Ctrl+wheel is a zoom, so it takes the normal path and zooms the canvas. A trackpad pinch arrives
  as a Ctrl-held wheel, which lands in the same branch.
- On touch the split runs by what the finger lands on. `CanvasRoot` relaxes `touch-action` from
  `none` to `pan-x pan-y`, so a one-finger background drag scrolls the host page (the handler also
  refuses to pan the viewport from it — otherwise a drag the page has no room to take would still
  move the canvas). A touch starting on a shape stays a shape drag: the working claim is the
  non-passive `touchstart` guard in `useCooperativeTouchClaim`, because Chromium and WebKit ignore
  `touch-action` on inner SVG elements. Moving the view itself takes two fingers, which neither
  `touch-action` value hands to the browser, so the pinch keeps panning and zooming the canvas.

Covered by `e2e/specs/scenario/embedded-page-scroll.spec.ts`, against the `?pageScroll` harness page.

## Repeat buttons run on doubleClick too

For controls where you want to **repeatedly tap the same button and have it fire every time**, such as the toolbar's
zoom ± buttons, the handler uses **both** `click` and `doubleClick` as execution triggers.

```ts
const isActivation =
	event.type === "click" ||
	(event.type === "doubleClick" &&
		event.firstClickAction === event.targetAction);
```

The reason is the exclusivity spec described above. Since a repeat command button has no "doubleClick-specific meaning,"
picking up only `click` would skip every other tap during rapid tapping (the second event is discarded as a `doubleClick`).
Because the object- and text-related handlers depend on the recognizer's exclusivity spec, we leave it unchanged and instead
**run on both events in the consuming handler**, achieving "N taps = N executions" locally and with low risk.

Because targets are not compared, a button whose `data-action` changed between the two presses, or one that took
the place of the button pressed first, arrives as a `doubleClick` too. The gesture carries the action of the
click that opened the pair (`firstClickAction`), and `ToolbarHandler` runs a `doubleClick` only when the two
presses landed on the same action. The bar's items move: the back button is there only inside a `canvas`
object, so once the first press of a quick pair has left, undo lies under the second, which must not take back
the last edit made inside. The other menu sub-handlers do not compare the two, so the second press of a toggle
such as the Bold button (`command:toggleBold`) runs whatever its action has become.

- Example: `controllers/gestures/handlers/menu/ToolbarHandler.ts`
- Related constant: `DOUBLE_CLICK_THRESHOLD` (`controllers/gestures/recognizer/GestureRecognizerConstants.ts`)
