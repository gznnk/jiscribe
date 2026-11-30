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
inertial scrolling, and more.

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
- **Two-finger pinch (touch)**: A second touch pointerdown arriving before the first touch confirms a drag
  discards the pending press and enters pinch mode; `pinch` gestures carry `zoomScale` (finger-distance
  ratio) and `scrollDelta` (midpoint movement), coalesced to one per frame (`settleBatch`).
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
  background changes nothing (`selectContextMenuTarget`).
- **Inertial scrolling**: A middle-/right-button pan released while still moving leaves a fling behind. The
  recognizer records raw pointer samples in `enqueue` (`feed` sees at most one move per frame, too coarse
  to measure a flick), estimates the release velocity over `FLING_VELOCITY_WINDOW_MS` (`calcFlingVelocity`),
  and then emits one `inertialScroll` per frame from its own RAF until the exponentially decayed speed
  falls below `FLING_STOP_SPEED`. Which drags fling is the consumer's knowledge, injected as
  `shouldFlingFromDrag` (middle/right buttons) the way `shouldPinchFromDrag` is. A pointer coming to rest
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
`inertialScrollEnd` is consumed there as a state transition and routed nowhere)
and passes it to the target handler via `gestureHandlerRegistry`. Each handler uses `targetKind` to
determine whether it should process the event. The registry holds exactly one handler per
`targetKind` (`controllers/registries/initializeGestureHandlerRegistry.ts`); where a kind needs finer splitting (by `targetId`, `data-action` / `data-part`, or event type), that
handler is a router delegating to sub-handlers inside its own folder.

| Handler group | Target                                                                                                              | Main files                                                                                                                                                                                                                                                                                            |
| ------------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `canvas/`     | The entire canvas (empty-space drag = range selection, pan, zoom)                                                   | `CanvasEventHandler.ts`                                                                                                                                                                                                                                                                               |
| `controls/`   | Transform controls (resize, rotate, vertex, connection)                                                             | `ControlEventHandler.ts` (router; the strategy order is in `initializeGestureHandlerRegistry.ts`), `transform/`, `vertex/`, `connection/`                                                                                                                                                             |
| `menu/`       | Menu UI (toolbar, context menu, ObjectMenu, properties panel, stencil library, and so on)                           | `MenuEventHandler.ts` (router; `MENU_HANDLERS` in the same file is the source of truth for its sub-handlers; `StencilLibraryItemHandler.ts` routes its drag frames on to `STENCIL_DRAG_HANDLERS` in its own file), `ToolbarHandler.ts`, `ObjectMenuHandler.ts`, `PropertyPanelHandler.ts`, and others |
| `objects/`    | Shapes and connectors themselves (move, select, launch text editing, drag a connector label or one of its segments) | `ObjectEventHandler.ts`, `ConnectorEventHandler.ts` (routers; `OBJECT_HANDLERS` / `CONNECTOR_HANDLERS` in the same files are the source of truth for their sub-handlers), `ObjectClickHandler.ts`, `ConnectorClickHandler.ts`, and others                                                             |

`ObjectEventHandler` routes and does nothing else of its own beyond what every sub-handler shares:
it commits an open text edit, and at a `dragStart` it settles what the drag moves
(`handlers/objects/utils/settleDragStartSelection.ts`) and then calls `beforeDragStart` on each
sub-handler that has it, before any `supports` is asked. `beforeDragStart` is where a sub-handler
settles, once per drag, what depends on the whole document or the selection, filing it in the start
snapshot's `extras` under a key of its own (`controllers/utils/dragStartExtras.ts`); `supports` takes
the state, only reads it, and never walks the document or the selection, since it runs on every frame.
Only a router that calls `beforeDragStart` on its sub-handlers calls it, which today is
`ObjectEventHandler`, and `StencilLibraryItemHandler` for `STENCIL_DRAG_HANDLERS`. One of `ObjectEventHandler`'s sub-handlers takes the presses, clicks and double clicks, and
another the frames of a move drag that concern a flow; a move drag event none of them takes goes to
`ObjectMoveDragHandler`, the default, which is not one of them. Which drag handler takes a frame is decided frame by frame, and since each frame is
computed from the start snapshot and the pointer, a drag that changes hands midway ends as it would
have with one. The move itself (`handlers/objects/utils/moveDraggedSelection.ts`) and the release's
commit (`moveDragLifecycle.ts`) are shared, and neither knows flows.

What the canvas is in the middle of lives on two axes of `CanvasControllerState`
(`controllers/CanvasTypes.ts`). `mode` (`CanvasMode`) lasts across drags: `"normal"`, `"textEdit"` (the
open session's draft) or `"draw"` (the drawing tool armed from the StencilLibrary) — one at a time,
so a text edit and an armed tool cannot both be up. `drag` (`CanvasDrag`) lasts one drag: on `dragStart`,
`handleGesture` opens it and it is set back to `null` on `dragEnd`. `drag.startSnapshot` holds the
objects / keyPoints / snapCandidates, etc. at the start of the operation, and the drag's calculations are
measured from it; everything else that belongs to one drag rides on it too — the snap and axis-lock
guides, whether the edge scrolls, a marquee's rectangle, a connector being pulled out, a preset dragged
off the StencilLibrary, the bounds being drawn — so the close-out that drops `drag` ends all of it.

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

`dragEnd`, `click` and `doubleClick` are the gesture close-out (`EVENT_CLOSE_OUT_TYPES`): each flattens the
copy-on-write objects view and drops `drag`. The close-out never advances `commitVersion`;
the handler that edited the document does, at the event that completes the edit (`commitEdit` — see
[State Update Flow](./06-state-update-flow.md)). A drag writer advances it on its `dragEnd`, a click that
edits — a style swatch, a stencil placed by a click — on that click. A click is part of the close-out
because it is a whole gesture of its own: the copy-on-write view a swatch writes through is flattened
before history and persistence see it.

`drag.kind` (`DragKind`) says what the drag is doing. `handleGesture` opens every drag as
`"inert"`, so `drag !== null` always means "a drag is under way", and the handler the drag reaches names
it in its own `dragStart` through `claimDrag` (`"move"` from the object move drags, `"marquee"` from
`CanvasEventHandler`; the full list is `DragKind`, with what each kind holds in `CanvasDragDetail`);
one no handler takes up stays `"inert"`, and a marquee cancelled with Escape drops back to it
(`CANCEL_DRAG`), so the rest of that drag selects nothing until release. The control layers take one prop per axis, each layer taking
only the props it reads: `isTextEditing` from `mode`, and `selectionDragKind` from `drag`, narrowed to
`"move"` / `"transform"` (`controllers/ui/utils/readSelectionDragKind.ts`). The transform frame, the
connection anchors and a type's own selection controls hide while a text edit is open; the transform
frame also hides while a selection is moved, and the connection anchors, the vertex handles and a type's
own selection controls while it is moved or transformed; a drag of one of those controls is of another
kind and keeps them. The ObjectMenu
hides for any kind of drag, except while one of its dropdowns is open (`objectMenuOpenId !== null`), so
its sliders stay usable mid-drag (`controllers/ui/menu/ObjectMenu/hooks/useObjectMenuPosition.ts`).

A move drag can also change parents: drag a top-level shape into a flow, a flow's child within it, out
of it or into another flow. `FlowDropDragHandler.beforeDragStart` settles what the drag does about
flows into `FlowDragFacts` (`controllers/utils/flowDrop.ts`), once: the flows in front-to-back order,
what it does about flows (`flowEffect`, `classifyFlowDragEffect`), whether it holds a flow's child and whether a flow
stacks every moved shape. A selection of top-level shapes and children of flows, from any number of
flows, may drop (`"drop"`). A flow's child whose own flow is not selected, moved together with a flow
or a shape inside a group, moves nothing (`"blocked"`), and a flow selected with its own children, or a
shape inside a group, moves as before (`"none"`). `FlowDropDragHandler` takes every frame of a drag
holding a flow's child, and the frames a `"drop"` drag spends over a flow with Alt up (the same
`findFlowUnderPointer` that `resolveFlowDropTarget` uses, so the two never part at a flow's edge);
`ObjectMoveDragHandler` takes the rest. On a `"drop"` frame it picks the target from the raw pointer,
the frame an axis lock leaves the shapes where they were included (`resolveFlowDropTarget`): the
front-most flow whose box holds it, none while Alt is held or a moved shape cannot stand in a flow. The
index is the first child left in place whose middle is below the pointer. `drag.flowDrop` carries the
target on the frames this handler takes and is gone on the others; `FlowDropIndicator` outlines the
target flow and draws the insertion line between two children, and the snap is off while there is a
target. The flows the shapes are dragged out of keep their stack until release, whichever handler
takes the frame (`reconcileFlowLayouts` reads `FlowDragFacts` and skips them), so the line points into
a column that does not move under it. On `dragEnd`, `applyFlowDrop` writes the parents: into a flow at
the index, ordered by box top then left; out of a flow to the top level, frontmost, where the shape was
dropped; a top-level shape dropped outside a flow is a plain move. A drop that puts every child back
where it was restores the start snapshot and records no history entry. When the drop changed parents
or order, `settleTransition` rebuilds the selection frame around where the reconcile stacked the shapes
(`refitSelectionFrameAfterFlowDrop`).

A drag off the StencilLibrary drops into a flow by the same rules. `StencilLibraryItemHandler` claims
the drag and calls `beforeDragStart` on `STENCIL_DRAG_HANDLERS`, where `StencilFlowDropHandler` files
`StencilFlowDropFacts`: the flows in front-to-back order and whether a flow stacks the shape the preset
makes. It takes the frames spent over a flow with Alt up, when there is a flow and the shape is one it
stacks: the target comes from `resolveFlowDropTarget`, the ghost stays on the pointer with no snap, and
`drag.flowDrop` carries the target as it does for a move drag. Every other frame places freely and
snaps, `drag.flowDrop` cleared. On `dragEnd` it makes the shape (`controllers/utils/addStencilObject.ts`)
and `applyFlowDrop` puts it at the target's index; the reducer's settling stacks it. A click on a
library item never stacks into a flow.

`inertialScrolling` is the fling's counterpart and deliberately a separate field: no pointer is down
and no drag is open during a fling, so folding it into `drag` would break its opening and
closing as a pair on `dragStart` / `dragEnd`. Readers include the ObjectMenu, which hides for the fling
the way it hides for the pan that preceded it, and `resolveInteractionStatus`
(`controllers/handles/useInteractionHandle.ts`), which reports it as `isInertialScrolling` and `isBusy`.
Being two states, they hand over with a gap of a frame or more where neither is
set — as do a fling and the pan that interrupts it — so the menu's own condition is run through
`useLingeringFlag`: it hides at once and only comes back once the view has been still for
`REAPPEAR_DELAY_MS`, which is what keeps those handovers from flashing it.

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
  functions (`commandAction` and the like, also exported through `@jiscribe/canvas/unstable` for plugins)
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

## Repeat buttons treat click and doubleClick equivalently

For controls where you want to **repeatedly tap the same button and have it fire every time**, such as the toolbar's
zoom ± buttons, the handler uses **both** `click` and `doubleClick` as execution triggers.

```ts
const isActivation = event.type === "click" || event.type === "doubleClick";
```

The reason is the exclusivity spec described above. Since a repeat command button has no "doubleClick-specific meaning,"
picking up only `click` would skip every other tap during rapid tapping (the second event is discarded as a `doubleClick`).
Because targets are not compared, the second press of a toggle such as the Bold button (`command:toggleBold`)
arrives as a `doubleClick` too, and so does a button whose `data-action` changed between the two presses.
Because the object- and text-related handlers depend on the recognizer's exclusivity spec, we leave it unchanged and instead
**treat both events equivalently in the consuming handler**, achieving "N taps = N executions" locally and with low risk.

- Example: `controllers/gestures/handlers/menu/ToolbarHandler.ts` (other menu sub-handlers take the same form)
- Related constant: `DOUBLE_CLICK_THRESHOLD` (`controllers/gestures/recognizer/GestureRecognizerConstants.ts`)
