# canvas E2E tests

Test canvas with Playwright Test, driving the UI exactly like a real user.
This document is both a layout guide and a collection of know-how for driving
canvas from Playwright.

## Layout

```
packages/canvas/
├── playwright.config.ts   # createCanvasPlaywrightConfig call. webServer auto-starts the vite dev server for e2e/harness. testDir: e2e/specs
├── e2e/
│   ├── harness/           # test-only harness (a minimal Vite app that mounts Canvas)
│   │   ├── main.tsx       # loads specShapesPlugin into mountPluginHarness (no shipped plugin)
│   │   └── vite.config.ts # createPluginHarnessViteConfig call
│   ├── plugins/           # test-only plugins this package registers in its own harness
│   │   └── specShapesPlugin.tsx  # e.g. tile (drag-drawn) / pin (click-placed) / card (<g>-rooted, text, connectable) / panel (declares its creation defaults) / memo (source-language body)
│   ├── kit/               # the shared implementation behind the testing entries
│   │   ├── createCanvasPlaywrightConfig.ts  # ephemeral-port webServer, viewport, headed ergonomics
│   │   ├── createPluginHarnessViteConfig.ts # dev-server-only vite config
│   │   ├── mountPluginHarness.tsx  # a single Canvas with an empty document, or what support/openHarness.ts says (dark theme, or the light one with ?lightTheme). ?multi and ?pageScroll switch pages; ?noStencilLibrary drops the page's library for the canvas default, ?emptyStencilLibrary declares an empty one, ?libraryOpen mounts expanded with it open, ?defaultToolbar swaps the page's top bar for the canvas default and ?viewOnly mounts with the viewOnly prop set (under ?pageScroll too). The default page publishes its CanvasHandle as window.__canvasHandle, logs every onOpenReference payload to window.__openedReferences and flips viewOnly through window.__setHarnessViewOnly
│   │   ├── MultiCanvasApp.tsx      # a 2-canvas page for verifying keyboard scope
│   │   ├── PageScrollApp.tsx       # a canvas embedded in a scrolling document, for verifying gestureHandling="cooperative"
│   │   └── harness.css
│   ├── testing.ts         # @jiscribe/canvas/testing — fixtures + driver + selectors, for spec files
│   ├── testing-playwright-config.ts  # @jiscribe/canvas/testing/playwright-config
│   ├── testing-vite-config.ts        # @jiscribe/canvas/testing/vite-config
│   ├── testing-harness.ts            # @jiscribe/canvas/testing/harness
│   ├── fixtures.ts        # the canvas fixture (injects CanvasDriver)
│   ├── support/
│   │   ├── selectors.ts   # data-kind / data-id selector constants
│   │   ├── CanvasDriver.ts # operation API (drawing, selection, text, color, connectors, the saved document)
│   │   ├── loadHarnessDoc.ts # hands the mounted canvas another document, as a host would
│   │   ├── openHarness.ts # opens the harness on a document or config of the spec's, acts as a host that echoes its commits or keeps the undo history where asked, and reads back what the canvas handed its host
│   │   └── pixelAlignment.ts # finds button icons drawn off whole pixels (blurred)
│   └── specs/             # the tests themselves (run by test:e2e)
```

The four `testing*` files are the package's e2e kit, exported so a shape plugin can
own its own suite. They are split one per consumer file — spec, Playwright config,
vite config, harness entry — because each is loaded by a different runtime, and none
of them tolerates the others' imports. Plugins take the same kit through
`@jiscribe/canvas-sdk/testing/*`; canvas itself must import it relatively, or the
`canvas → canvas-sdk → canvas` cycle comes back.

Running:

```bash
pnpm --filter @jiscribe/canvas test:e2e         # from the root, pnpm test:e2e:canvas
                                                # (pnpm test:e2e runs every package's suite)
pnpm --filter @jiscribe/canvas test:e2e:headed  # with the browser shown
pnpm --filter @jiscribe/canvas test:e2e:ui      # Playwright UI mode
pnpm --filter @jiscribe/canvas dev:harness      # start the harness manually (for visual debugging)
```

Design policy: **no retries that hide failures**. CanvasDriver synchronizes by waiting on
state rather than on time (waiting for elements to appear or for the object count to change
with `expect.poll` and friends), and when an operation does not take effect it lets the test
fail so the problem surfaces as a product problem. Recovery retries via Ctrl+Z (see the
gotchas below) are not brought into the tests.

## Basic setup

```js
import { chromium } from "playwright";

const browser = await chromium.launch({ headless: false, slowMo: 10 });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto("http://localhost:5173/", { waitUntil: "networkidle" });
```

- The dev server is `pnpm --filter @jiscribe/canvas dev:harness` (see the startup log for the port)
- On WSL2, WSLg (`DISPLAY=:0`) is available, so a headed run can show a real window
- Use `headless: false` + `slowMo` when you want to watch the motion; use headless (faster) when you only need verification
- **headless packs the operations closer together, so race conditions surface more easily**. Passing in headless implies passing in headed, but the converse may not hold

## DOM structure and selectors

The gesture system routes events by `data-kind` / `data-id`, so using the same attributes in
tests is the reliable choice.

While a `canvas` object is opened, the file's own screen stays on the page under it, `inert`,
and matches every selector a second time. The driver looks at the screen in sight only; in a
spec, use `canvas.locate(selector)` (or `inShownScreen(selector)` for an in-page query) rather
than `page.locator`, and tell the two apart by `data-canvas-screen` (`file` / `opened`).

A page document is on a screen of a third kind (`page`). Its blocks are no gesture targets
and carry neither attribute, but those of `src/controllers/page/pageDomAttributes.ts`.

How to pick between the attributes:

- **`data-kind` / `data-id`** … the product's **functional contract** (read by the gesture system). Tests use it "as a side benefit"
- **`data-testid`** … a **test-only hook**. Put it on elements that cannot be identified functionally (number inputs that do not go through gestures, decorative elements with `pointerEvents: none`, and so on). It is already enabled through `testIdAttribute: "data-testid"` in `playwright.config.ts`, and is used like `page.getByTestId("menu-number-input:strokeWidth")`. Keeping it out of the functional contract (`data-id`) separates test-driven identifiers from functional ones

### data-testid list

| data-testid                                                                                                | Element                                                                                              | Notes                                                                                                                                                                                                               |
| ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `menu-number-input:{property}`                                                                             | number input in the ObjectMenu                                                                       | a form element that does not go through gestures                                                                                                                                                                    |
| `text-editor`                                                                                              | the text editing overlay                                                                             | shared by shapes and connector labels. The surface inside it is a contenteditable DIV for both (`CanvasDriver.textEditorSurface()`)                                                                                 |
| `context-menu-callback:{id}`                                                                               | callback items of the context menu                                                                   | items such as paste that do not go through gestures                                                                                                                                                                 |
| `snap-guide:x` / `snap-guide:y`                                                                            | snap guide lines (vertical / horizontal)                                                             | decoration with `pointerEvents: none`. Present only during a drag. The aligned coordinate is held in the line's `x1` (x axis) / `y1` (y axis)                                                                       |
| `part-outline`                                                                                             | tinted box around a picked part (a text slot, a cell, a row); outline only while a text edit is open | decoration with `pointerEvents: none`, drawn in place of the owner's selection outline and the same way, so this is what tells the two apart (`selectors.partOutline`)                                              |
| `canvas-notice`                                                                                            | a notice at the bottom centre of the canvas                                                          | found through `selectors.notice`, which narrows by `data-notice-source` (`host` / `engine`), `data-notice-id`, `data-notice-lifetime` and `role`. Notices carry no `data-kind` / `data-id`, being no gesture target |
| `canvas-notice-message` / `canvas-notice-details-toggle` / `canvas-notice-details` / `canvas-notice-close` | the parts of a notice                                                                                | scope to one notice: `selectors.noticeMessage`, `noticeDetailsToggle`, `noticeDetails` (only while open), `noticeClose`                                                                                             |
| `canvas-notices-minimized`                                                                                 | the mark standing for every minimized notice                                                         | `selectors.minimizedNotices`                                                                                                                                                                                        |

| data-kind   | Meaning                                | data-id / data-part / data-action                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ----------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `canvas`    | the canvas itself (DIV)                | id: `canvas`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `object`    | a shape (rect / ellipse / polyline …)  | id: UUID. **1 object = 1 element** (what `captureObjects` counts). Shapes with sections (record) carry part: `textSlot:name` / `textSlot:rows` on their section elements                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `connector` | a connector (polyline + arrow + label) | id: UUID. The label box carries action: `label` (dragging it moves position / offset)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `control`   | handles shown while selected           | see the table below                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `menu`      | UI menus in general                    | id: `toolbar` / `stencil-bar` / `preview-exit` / `close-canvas` / `other-shapes-button` / `other-shapes-popover` / `object-menu` / `property-panel` / `context-menu` / `stencil-library` / `stencil-library-panel` / `stencil-category`. Buttons carry an action (see the table below). The toolbar's and the properties sidebar's own controls, and every ObjectMenu item (core's and a plugin's alike), carry **only** an action and take kind / id from the container, so select them as a descendant: `[data-id="toolbar"] [data-action="command:zoomIn"]` (`selectors.toolbarCommand`) |

`data-part` addresses a model part (`textSlot:<slotId>` / `vertex:<i>`, what a
click picks); `data-action` names what pressing the element starts. For the
grammar of kind / id / part / action, see
`packages/canvas/docs/04-gesture-system.md`.
Shape library buttons carry action: `item:<presetId>` (for example `item:rect`).
The shape library sidebar (`stencil-library-panel`, in the DOM only while open)
uses action: `section:<categoryId>` for a section's disclosure header and
action: `close` for the button that shuts it. The stencil bar's Other shapes
popover (`other-shapes-popover`, in the DOM only while open) holds the same
search box and `section:<categoryId>` headers without the header row.

Presets are pinned on one of two bars: the top toolbar (`data-id="toolbar"`) or
the stencil bar floating over the canvas (`data-id="stencil-bar"`), which
holds the pinned presets, a divider and an "Other shapes" button
(`data-id="other-shapes-button"`, `selectors.stencilBarOtherShapes`) that opens
and closes the Other shapes popover (`selectors.otherShapesPopover`), drawn beside
the bar and outside it. A press on either bar's empty area only dismisses the
open menus, the popover among them. A preset button can be identified by its `title`
attribute, as in `[data-id="stencil-bar"] button[title="Rectangle"]`
(Rectangle / Ellipse / Polyline / Polygon / Text / Canvas from core, plus Pin / Card /
Memo from `e2e/plugins/specShapesPlugin` — this harness pins all of them on the
stencil bar and keeps the category flyout on the top one). The stencil bar is not
always shown (see Canvas's `stencilBar` prop): draw from it while the chrome is
collapsed, or from the library (`selectors.stencilLibraryPanelItem`) while it is
expanded. No shipped plugin is
mounted here; a spec that needs one belongs in that plugin's own suite.

`selectors.toolButton` and `selectors.shapeItem` match a preset on either bar,
wherever the harness put it, and are scoped to the two bars: an open sidebar
holds a twin of every pinned preset, carrying the same `title` and the same
`item:<presetId>`, so an unscoped selector matches two elements. The sidebar's
copy is `selectors.stencilLibraryPanelItem`, and the open popover's
`selectors.otherShapesPopoverItem`. A harness pins each preset on one
bar only, which is why the kit shows the stencil bar only for a page passing
`stencilBarPresetIds` (a plugin harness pinning its presets with
`toolbarItems` gets none). `selectors.stencilBar` is the bar itself.

The toolbar's switch for both sidebars is `selectors.sidebarsToggle`
(`command:toggleSidebars`, the chrome's form on `aria-expanded`; see the
command for what a press opens). `CanvasDriver.toggleSidebars()` presses it and
re-measures the canvas origin, which moves with the shape library sidebar and
the full-width bar; `CanvasDriver.collapseSidebars()` presses it only while
expanded. A panel's own close button leaves the chrome expanded.

The preview toggle is `selectors.previewToggle` (`command:togglePreview`,
unpressed on `aria-pressed`). In preview the toolbar is not drawn, and the
only control is the exit, `selectors.previewExit` (one button carrying its own
`data-kind` / `data-id` / `data-action`); in the
preview the host's `viewOnly` holds (`?viewOnly`) not even that is drawn.
`CanvasDriver.enterPreview()` presses the toggle and waits for the exit;
`exitPreview()` presses the exit and waits for it to go and the toggle to show
unpressed. Both re-measure the origin: entering takes the full-width bar and
the shape library out of the layout, so both return a map from a content
point before to the same spot on the drawing after.

### data-id / data-part / data-action of control

| data-id / data-part / data-action                                              | Role                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| id: `transform`, action: `resize:topLeft` … `resize:bottomRight`, 8 directions | resize handles (8px square)                                                                                                                                                                                                                                                                                                                                                 |
| id: `transform`, action: `rotation`                                            | the rotation handle (around +15,-15 outside topRight)                                                                                                                                                                                                                                                                                                                       |
| id: `<uuid>`, action: `anchor:<anchorId>`                                      | the connector creation anchor. `anchorId` is `topCenter` / `bottomCenter` / `leftCenter` / `rightCenter`. Drawn **20 screen px out from the outer side of the border** at the midpoint of the edge (half the border width, times the zoom, further from the edge itself) unless the type declares another distance, and absent when the type hides it (`connectionAnchors`) |
| id: `<uuid>`, part: `vertex:<i>`, action: `vertex-insert:<seg>`                | handles for moving and inserting polyline / polygon vertices (moving a connector waypoint is also `vertex:<i>`)                                                                                                                                                                                                                                                             |
| id: `<uuid>`, action: `vertex-handle:<i>:in\|out`                              | the knob at the tip of the picked polyline / polygon vertex's `handleIn` / `handleOut` (a square as wide as a vertex handle)                                                                                                                                                                                                                                                |
| id: `<uuid>`, action: `endpoint:source\|target` / `waypoint-insert:<seg>`      | handles for reconnecting a connector endpoint and inserting a waypoint                                                                                                                                                                                                                                                                                                      |

### data-action of object-menu (data-id="object-menu")

| data-action                          | What it opens                                                                            |
| ------------------------------------ | ---------------------------------------------------------------------------------------- |
| `toggle:bg-color`                    | background color (property: `fill`)                                                      |
| `toggle:stroke-color`                | border color (`stroke`)                                                                  |
| `toggle:line-color`                  | line color (`stroke`, for lines and connectors)                                          |
| `toggle:font-color`                  | font color (`fontColor`)                                                                 |
| `toggle:line-style` / `border-style` | line type and width (and corner radius)                                                  |
| `toggle:font-size` / `alignment`     | font size / alignment                                                                    |
| `set:<property>:<value>`             | immediate-apply buttons (for example `set:strokeDashType:dashed`, preset color swatches) |

The color picker has a **text input for a CSS color** (`input[placeholder="CSS color"]`)
where any hex value or `transparent` can be typed and **confirmed with Enter**. Use it for
colors that are not in the presets.

## Coordinate systems

- By default (zoom 1, no pan) **document coordinates ≒ screen coordinates**
- Pan/zoom is implemented through the SVG `viewBox`. Reading the `viewBox` attribute of the largest `svg` tells you the current pan/zoom state (useful as an invariant check during a test)
- Shape elements carry `transform="matrix(1,0,0,1,cx,cy)"`, where **e,f are the center coordinates of the shape**. `x,y,width,height` are relative to that center origin
- A connector's `points` are in SVG coordinates. Convert to screen coordinates with `el.getScreenCTM()` + `DOMPoint.matrixTransform()`

## Semantics of the operations

| Operation        | How                                                                        | Notes                                                                                                               |
| ---------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| draw a shape     | click the tool button → drag diagonally                                    | the tool returns to select mode after drawing. **A new shape is automatically selected** and the ObjectMenu appears |
| select           | click the shape                                                            | hits the frontmost shape                                                                                            |
| multi-select     | drag from empty space (marquee)                                            |                                                                                                                     |
| move             | mousedown on the shape → move → up                                         |                                                                                                                     |
| edit text        | double click → type into the editor                                        | **Escape cancels**. Commit by **clicking outside** (starting another gesture also commits)                          |
| color and style  | from the ObjectMenu while selected                                         | see the data-id above                                                                                               |
| create connector | select the source → drag from the creation anchor to an edge of the target | **it is not selected right after creation**. To style it, click the line to select it again                         |
| rotate           | drag the rotation handle along a circular path around the center           | compute the radius from the handle position                                                                         |
| Undo / Redo      | Ctrl+Z / Ctrl+Shift+Z (modifier required)                                  | useful for recovering from a mistake                                                                                |

Drags must use `page.mouse.move(x, y, { steps: N })` so intermediate events are produced.
An instantaneous move without steps is bad for gesture recognition and for the visibility of
demos.

## Gotchas (important)

### 1. Clicks on tool buttons "sometimes" do not take effect

If the interval since the previous click is short, tool selection can be ignored because of
a collision with the double-click decision and the like. Dragging in that state
**grabs and moves an existing shape instead**, and subsequent color settings and text input
are misapplied to that shape too (the damage cascades).

Countermeasures:

- Put a **pause of about 300ms** between clicks
- **Verify that the object count increased** after drawing. If it did not, check whether the transform of an existing shape changed, and if it did, **restore with Ctrl+Z and retry**

```js
const before = await captureObjects(); // id and transform of [data-kind=object]
await page.click('[data-id="stencil-bar"] button[title="Rectangle"]');
await drag(...);
const after = await captureObjects();
if (after.length === before.length) {
	// if a shape was moved by mistake, restore it with Ctrl+Z and retry
}
```

### 2. Escape "cancels" text editing

What you typed is discarded. Commit by clicking outside
(`commitTextEditIfNeeded` runs when another gesture starts).

### 3. Color dropdowns can cover the shape

The ObjectMenu appears below the selected shape, but near the bottom edge of the screen the
dropdown **flips upward and covers the shape itself**. Double clicking in that state hits
the panel (a preset swatch), which misbehaves: the text editor does not open, an unintended
color is applied, and so on.

Countermeasure: **clear the selection to close the menu** before editing text. On top of
that, confirm with `waitForSelector` that `[data-testid=text-editor]` appeared after the
double click, and retry if it did not.

### 4. Auto-scroll (pan) within 20px of the viewport edge

If the pointer comes within `AUTO_SCROLL_THRESHOLD = 20` px of an edge during a drag, the
canvas pans (10px per step). Operations that drag right up to the edge (a rectangle filling
the screen, for example) shift the viewBox and break every coordinate assumption that
follows.

Countermeasure: keep operation coordinates **at least 25px** away from the edges. Watch for
changes to the viewBox as an invariant across the whole test.

### 5. Verify by the result, not by "having performed the operation"

- Check for the presence of text with `document.body.textContent` (`innerHTML` escapes `&` into `&amp;` and gives false negatives)
- Taking a snapshot of each object's `id / transform / fill` after every operation and **detecting unintended moves and recoloring** makes it much faster to find the cause
- Leaving screenshots (`page.screenshot`) lets you check the appearance even in headless
