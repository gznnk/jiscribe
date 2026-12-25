> 🌐 日本語版: [08-rendering-and-theme.ja.md](./08-rendering-and-theme.ja.md)

# Rendering and Theme

The role of the rendering layer (`rendering/`) and the conventions for handling color.

## The rendering layer is pure rendering

Components under `rendering/` **receive State via Props and render SVG**. They neither hold nor
change the document or canvas state, and they take no event handlers either: what can be interacted
with is declared through the `data-kind` / `data-id` / `data-part` / `data-action` attributes, and the gesture system
at the root receives it and dispatches it to handlers ([Gesture System](./04-gesture-system.md)).
Local state confined to drawing is allowed (e.g. `CanvasView.tsx` keeps `useState` / `useLayoutEffect`
to derive the grid-line color from the background as painted).
The dependency contract is that they do not depend on `controllers` (a prohibition from
[Architecture](./02-architecture.md)); they may reference `states` (types and pure functions) and
`theme` (the theme tokens).

Main structure:

- `layers/` … the layers, one per render stacking level
- `objects/` … per-shape components and the parts they build on (e.g. `primitives/`, `connector/`, `base/TextOverlay`)
- `defs/` … the canvas-wide SVG `<defs>`; the canvas holds nothing of its own there and lists the `svgDefs` registered object types ship (filters, gradients, etc.)

By committing to pure rendering, the presentation is determined purely as a function of state, making it easy to test and reuse.

## Text too small to read is not drawn

A text whose largest type size would show below **4 CSS px on screen** (`fontSize × zoom`) is not
drawn: its foreignObject gets `display="none"`. Every text overlay is laid out by the browser on each
frame of a zoomed-out drag, and at that size there is nothing to read. The rule and the threshold live
in one hook, `useIsTextLegible` (`rendering/objects/useIsTextLegible.ts`), which `TextOverlayFrame` and
`ConnectorLabel` call.

- The zoom reaches it as a store (`CanvasZoomStoreContext`), not as a number, so a zoom step re-renders
  only the texts it moves across the threshold. `<Canvas>` owns the store (`useCanvasZoomStore`); with no
  canvas around (tests, previews) the context is null and every text is drawn.
- The element stays mounted while hidden, so zooming back in does not remount every box at once.
- An export clones the live DOM and reads the text back off it, so the store is put in its snapshot state
  inside the same `flushSync` as the export's render scope (`useSnapshotRenderScope`), and every text is
  drawn for that span whatever the zoom.
- A box whose content draws larger than its `fontSize` passes its `maxFontSize` to `TextOverlayFrame`:
  `TextOverlay` the largest run size, the Markdown plugin its largest heading.
- A text object is still picked while hidden: it is hit through computed bands, not through its overlay.
  A hidden connector label is not a target until zoomed back in; its connector's line still is.

## The runs of a text, and their marks

A body styled in part is drawn as one `<span>` per run (`RichTextContent`), whose inline CSS holds what the run
overrides and what its marks look like. `resolveTextRunCss` (`rendering/objects/utils/`) is the one place that
answers it; the text editor draws its surface with the same function (`editableTextDom`), so opening the editor
changes nothing on screen.

| Mark        | Drawn as                                                                                                                 |
| ----------- | ------------------------------------------------------------------------------------------------------------------------ |
| `link`      | An `<a>` inside the run's span: an underline beside whatever line the run draws, the color left as it is                 |
| `highlight` | The span's `background-color`, never the `background` shorthand, which would load an image the parser lets by as a color |
| `code`      | The monospace family (`resolveRunFontFamily`) on a rounded tint of the text's own color; a `highlight` replaces it       |

- None of them adds padding: the box is measured without any (`layoutVisualLines`).
- The `<a>` is nested in the span because Chrome puts what is typed at either end of an `<a href>` outside it. The
  span is where those characters land, so they leave the link and keep the rest of the run's look. Where they land
  between two runs of one link they read back as part of it, and the surface is redrawn.
- An `href` is written only after `isTextLinkUrl` said yes, at each of the three places one is: the drawing, the
  editing surface and the export.
- A link takes no press while editing: `ContentGroup` gives every `a[href]` in the drawing, a Markdown body's
  included, `pointer-events: none`, so the press lands on the shape or the label around it, and for one a nested
  canvas draws, on the frame. On the editing surface, which is outside that group, a click on a link places the caret
  and is kept from the page.
- In preview (`isLinkPressable`) a press reaches the links of `PRESSABLE_LINK_SELECTOR`, those that begin with
  `http://`, `https://` or `mailto:`, a nested canvas's among them, and a click opens one in a new tab. They are the
  schemes `isTextLinkUrl` lets a run's link have, which a test holds the two to. The others a Markdown body may hold
  (a relative path, `#heading`, `tel:`) stay without a press: a relative one would open an address of the page the
  canvas is on. How such a press is told from a drag is in [Gesture system](./04-gesture-system.md).
- The export (`foreignObjectToSvgText`) reads the marks back off the drawn spans. SVG text has no background, so a
  ground becomes a `<rect>` per run and line under the `<text>`, as tall as the run's font and cut off at the box's
  right edge; a link becomes an SVG `<a>`. Chrome computes the tint of inline code to `color(srgb …)`, which `toSvgFill`
  writes as `rgb()` and an opacity, since not every SVG viewer can be counted on to read that form.

## A move drag shifts start states instead of re-rendering

While objects are dragged, the reducer still writes their moved positions on every frame, so snapping,
the controls and every other reader of the state see the truth. Only the drawing takes a shortcut, and
viewport culling follows it for connectors (see below). The object drag handler declares what it moved as the `"move"` drag's `movePreview`
(`rendering/layers/content/MovePreview.ts`: the delta it applied, the ids whose `moveByDelta` returned a
new state, the drag-start objects), and `ObjectsRenderer` draws each of those ids from its start state
inside a `<g transform="translate(dx dy)">`. The start state keeps its identity for the whole drag, so
`ObjectRenderBoundary` bails out and a frame changes one attribute per moved object.

- Every drawn object and connector has that wrapper `<g>`, unshifted outside a drag. It sits outside the
  boundary, carries no `data-*` of its own beyond `data-canvas-export="flatten"`, and is never shared:
  a group of the moved objects would reorder the stacking and remount whatever enters or leaves it.
- The renderer never guesses. An id the preview does not list, one whose state is still its start
  state, and the object under text edit are drawn from their current state. The reducer keeps the list
  true: a drag frame drops the ids its settling rewrote, and a font landing mid-drag (`REMEASURE_TEXT`)
  drops the ids whose box it re-measured. Other edits do not outlive a move drag frame: they are
  refused, or the next frame rebuilds the objects from the start snapshot.
- A connector without stored vertices is shifted when both its owners are; one with vertices (which
  stay put while the owners move) or with one owner moved is routed live. Orthogonal routing rounds its
  crossover to whole units, so a shifted orthogonal path may sit up to 0.5 world units off the live
  route until the drop routes it.
- Viewport culling (`controllers/hooks/utils/calcVisibleObjectIds.ts`) judges a shifted connector the way it is
  drawn: the box of its start path, moved by the delta (`isConnectorShiftedWithOwners`, shared with
  `ObjectsRenderer`). The start owners keep their identities, so that box is routed once per drag. For
  every other connector culling first takes a bound that needs no routing (`calcConnectorExtentBound`:
  the endpoints, stored vertices and owner boxes grown by the router's margin, plus the label's reach);
  only a connector whose bound reaches the screen is routed for its exact box, so dragging shapes whose
  connectors run off screen does not route those connectors.
- Culling keeps the boxes in an index that lives as long as the canvas
  (`controllers/hooks/utils/visibilityIndex.ts`). A drag frame's copy-on-write objects tell it which ids
  changed (`collectCowChangedKeys`), and it re-boxes only those and the connectors hanging off them or off
  the shapes `movePreview` lists; a pan or zoom re-boxes only the connectors whose bound it brings on
  screen. Every other edit arrives as a plain record, whose changed ids are found by comparing the
  objects with the ones the index holds. The document is walked again only when its tree changed
  (`rootIds`, a group's children, an object gone or of another kind).
- Each id's element is handed back as the same object while what it is built from holds
  (`useElementReuse`), so React skips the wrapper and the boundary of every object the frame left alone.
- It rests on `moveByDelta` being a pure translation of the drawing (see `MoveByDeltaFunction`). The
  drop clears the preview in the same state that holds the final positions, so the frame that commits
  draws from the state alone.

## An object whose drawing throws is marked, not fatal

A renderer throws when an invariant is broken in its object's data (a cell with no region). Each object is
drawn inside its own `ObjectRenderBoundary` (`rendering/layers/content/`), which then draws an
`UndrawnObjectMark` in its place, warns on the console, and reports the throw (`onDrawFailure`). A connector
has no boundary: its throw still takes the canvas down.

- The mark carries the object's `data-kind` / `data-id`, so the object can be selected, moved and deleted.
  It is part of the drawing, so an exported image has it too. A state that holds no readable box gets none.
- `useDrawFailureNotice` (`controllers/hooks/`) keeps a notice up with the count and the reasons for as long
  as any object is still drawn from the state that threw. Any new state is drawn afresh, so an edit or an
  undo that mends the object takes both away.
- The notice speaks of the screen in sight: the file's own document, or the canvas object opened over it. An
  object drawn inside a frame gets the mark there, and the notice once that canvas is opened.
- What else calls the type's code on the same state must not throw either. `ObjectPartKindRegistry.resolvePlacement`
  answers null for a part whose `place` / `region` throws (the text editor then does not open), and each
  selection control sits in a `SelectionControlBoundary`.

## Choose between "presentation attribute" and "CSS" for color

The deciding factor is not emotion vs. inline style, but rather **whether a presentation attribute suffices, or whether CSS-function resolution is required**.

- Static colors that do not use CSS functions → an SVG presentation attribute is enough (`fill="currentColor"`, `stroke="#888"`, etc.).
- Using `var(--jiscribe-*)` or `color-mix()` → **these are not resolved by presentation attributes**.
  Apply them as CSS properties (`style={{ fill: ... }}` or emotion).

### Choosing between emotion and inline style

- Component chrome (containers / buttons / panels / inputs, etc.—anything with `:hover`, state, or layout) → emotion `styled`.
- Small SVG fills inside icons, where CSS is needed solely for CSS-function resolution → inline `style`.
  Since the icon set is unified around plain SVG attributes, do not mix emotion and attributes within a single icon.

Relevant code examples:

- `style={{ fill: theme.transparentChecker }}` … `controllers/ui/icons/ColorPreviewIcon.tsx`
- `style={{ stroke: theme.transparentChecker }}` … `controllers/ui/icons/BorderColorIcon.tsx`

## Distinguish UI chrome (theme tokens) from shape-data colors

There are two kinds of color with different natures, and their origins must always be kept separate.

|               | UI chrome                                         | Shape data                                   |
| ------------- | ------------------------------------------------- | -------------------------------------------- |
| Examples      | menus, toolbars, selection frames, snap guides    | a shape's `fill` / `stroke` / `fontColor`    |
| Origin        | theme tokens in `foundation/theme/themeTokens.ts` | values saved in the document (`.jis`)        |
| Follows theme | yes (follows the host-injected theme)             | no (data specified by the user) ※except auto |

### `"auto"` (theme-following color) — an exception in shape data (issue #38)

As an exception, shape-data colors permit the sentinel value `"auto"`. `"auto"` carries the
unambiguous **data-level meaning** of "no concrete color specified = follow the theme," and because
the saved value does not become theme-dependent, it does not break portability. The default `stroke` /
`fontColor` for new shapes is this `"auto"`.

- **Storage**: `.jis` and State retain `"auto"` as-is. The Mapper does not convert it.
- **Resolution**: at render time, `rendering/objects/utils/resolveAutoColor.ts` resolves it to a
  theme color **per role** (described below, along with the exception).
- **Explicit color**: once the user picks a concrete color in the color picker, it is saved as a concrete
  value at that point and thereafter displayed theme-independently as before (backward compatible).

#### auto resolves to a theme token per role

The color that `"auto"` "should follow" is determined by the field's role. Shape-data auto is resolved
by `resolveAutoColor(value, role)` (`rendering/objects/utils/resolveAutoColor.ts`). The roles and what
each resolves to are defined there (`AutoColorRole` and its token table); for example:

- Ink (`ink`) … `stroke` / `fontColor` → `theme.objectInk` (`var(--jiscribe-object-ink)`)
- Surface (`surface`) … `fill` → `theme.objectSurface` (`var(--jiscribe-object-surface)`)

`objectInk` / `objectSurface` are shape-only tokens, separate from the UI chrome's `foreground` / `surface`,
so a host can set the shape ink (e.g. pure black on a light theme) without changing its menu text color.

A label's background is the exception — a connector label's `fill`, and the `labelFill` a
`features.text: "label"` shape paints behind its caption: it bypasses `resolveAutoColor`, and
`resolveLabelFill` (`rendering/objects/utils/resolveLabelFill.ts`) resolves auto and an unspecified value
to the document surface color (so the label knocks out the line behind it). That
is the document's `background` when it is opaque, otherwise what shows through it: for the page's own
document the theme's canvas colour, `theme.canvasBg`, which stays a CSS variable and so still follows the
theme, and for the document a nested canvas holds, opened or drawn in its frame, the surface around that frame. `CanvasScreen` works it out from `state.background`
(`rendering/objects/utils/resolveDocumentSurface.ts`) and hands it down through `DocumentSurfaceContext`
(`rendering/objects/DocumentSurfaceContext.ts`), which the labels and
the label-fill swatches read; image export bakes the labels' computed style, so it follows too. Opaque means
the browser resolves it to an `rgb()` color with alpha 1. Anything else keeps the value below
(`resolveDocumentSurface`'s `surfaceBelow`), since that is what shows through it: a see-through `background` (`transparent`, alpha below 1 in any spelling), one
resolved per element (`var()`, `currentColor`), one the browser keeps in another color space (`oklch()`,
`color-mix()`), and a value it does not parse (`foundation/color/isOpaqueCssColor.ts`).
A nested canvas's labels get no backdrop layers (below), so where an outer frame's fill shows through a
nested document with no `background`, an inner auto label still knocks out in the outer document's surface.

An auto label lying on a frame is painted on that frame's fill too, so it blends into the frame rather
than standing out in the page's color. Only a type declaring `labelBackdrop` (container, awsGroup)
counts as a frame. `resolveLabelBackdrops` (`controllers/hooks/utils/resolveLabelBackdrops.ts`) walks the
objects in drawing order and tests the center of each label's box against the regions the frames drawn
before it paint, a point on a region's edge counting as inside.
`<Canvas>` works this out again whenever what it draws changes, a drag's frames included
(`useLabelBackdropStore`), and hands the result to each label through a store it subscribes to by its owner's id
(`rendering/objects/LabelBackdropStoreContext.ts`, `useLabelBackdropLayers`). The label then draws the
page's color and, over it, one rect over its whole box for each region holding that center
(`rendering/objects/base/LabelBackdropLayers.tsx`), in the region's own color and opacity, so a translucent
fill or a theme token looks the same as on the frame. A label straddling a frame's edge therefore takes the
frame's fill all over when its center is inside, and the page's color alone when it is outside; one across a
container's title band and body takes the color of the side its center is on.
While it has layers, the page's color and the layers are drawn with `shape-rendering="crispEdges"`, so their
edges land on the same pixels and no rim of the page's color shows around the box. A
frame or a label owner that is rotated or flipped answers by the same rule, the center being taken into the
frame's own space. A connector label open in the inline editor keeps its box drawn on the canvas, under
the editor, which is transparent and draws the text alone: the box and its backdrops are worked out from
the draft-grafted objects, which carry the draft text and the placement of a label being created
(`graftTextEditDraft`), so both follow each keystroke, and an empty label being created is included.

**Single rule**: "auto resolves to the role's theme token, and color is applied via CSS." Because
`var(--jiscribe-*)` is not resolved by SVG presentation attributes, **color is never applied via attributes**,
including stroke / fill / arrow color.

- Since shape elements are emotion `styled` (`RectElement`, etc.), the resolved color is **passed via the
  `strokeColor` / `fillColor` props and interpolated as CSS on the styled-definition side**. emotion
  interpolates strings into the template, but the CSS safety (injection defense) of the interpolated color
  and font values is already guaranteed at the **external-input boundary** (the parser's two-stage
  validation / clipboard state validation), so no sanitization is performed at the sink (Principle 4).
- `fillOpacity` / `strokeOpacity` follow the same route: they reach the same styled element as
  `fillColor` / `strokeColor` — as the props `fillAlpha` / `strokeAlpha`, named apart from the CSS
  properties because emotion also writes any prop that is a valid SVG attribute onto the element —
  and are interpolated as CSS `fill-opacity` / `stroke-opacity`.
  One element's paint is therefore never split between CSS and attributes. Both halves are written in
  one place (`rendering/objects/utils/shapePaint.ts`, exported to plugins through `@jiscribe/canvas`).
- An arrowhead is not a `<marker>` but an element of its own, and takes the line's `strokeOpacity` as
  its element `opacity` (the styled prop is `alpha`, for the same reason) — one rule covering the
  filled heads (which paint the line color into `fill`) and the hollow ones (which paint it into
  `stroke`) alike.
- For plain SVG elements without styled (render previews' `<rect>`, icons, etc.), apply it via inline `style`.

This makes both the kind of resolved value and the method of applying it consistent across all fields.
It does not rely on implicit resolution via `currentColor` or a `color` setting on `ContentGroup`
(eliminating the previous coexistence of two schemes: "foreground uses currentColor, surface uses a token"
and "attribute vs. style").

- The "surface + foreground" pairing (fill:auto + fontColor:auto) preserves readability, just like VSCode's
  surface↔foreground pair. The default for `fill` remains `"transparent"` (no fill), and `"auto"` is a
  separate option.
- Since Sticky has a fixed colored background, its `fontColor` is not set to `"auto"` and stays at `#000000`.
- The color previews in the UI chrome (the swatches in the ObjectMenu and the properties panel) resolve
  auto through the same functions rendering does (`resolveAutoColor`, and `resolveLabelFill` for the
  label background) and are handed the token color. The resolved value can be a `var(--jiscribe-*)`, so
  `ColorPreviewIcon` applies its fill via inline `style`.

## Host theme injection (issue #150)

Theming is host-injectable and neutral — the canvas knows nothing about VSCode.

- **Neutral tokens**: `theme` (`foundation/theme/themeTokens.ts`) references neutral `--jiscribe-*` CSS custom
  properties, each with the dark preset value as its fallback (`var(--jiscribe-foreground, #cccccc)`).
  emotion styles can stay static module-level constants because the theme resolves at CSS time.
- **Injection**: the host passes a `CanvasTheme` (`foundation/theme/CanvasTheme.ts`) via the Canvas `theme`
  prop. The Canvas root injects `theme.tokens` as `--jiscribe-*` custom properties
  (`foundation/theme/themeCssVars.ts`); custom properties inherit, so every descendant style resolves them.
- **Two delivery paths**: CSS-consumed tokens flow through the custom properties; JS-consumed values
  (e.g. handle dimensions, for zoom-adjusted geometry, and `colorScheme` below) flow through `CanvasThemeContext`
  (`useCanvasTheme()`) and must be concrete values, never `var(...)` strings.
  - **Why fonts are not on the theme**: a box derived from its content is measured in JS against the
    family the doc names (`@jiscribe/doc`'s `rules/text/layout`), so a family the canvas does not ship is one it cannot
    measure faithfully — the box comes out sized for a face the text is not drawn in. The families a
    document may name are therefore a closed set (`CANVAS_FONT_FAMILIES`, shipped by
    `@jiscribe/canvas/fonts.css`), and a slot naming none falls back to `DEFAULT_FONT_FAMILY`. That
    constant is the single fallback: every drawing and measurement site imports it directly rather
    than being handed a family from above, and it is also what a newly created shape is written with.
  - **Why a loaded font is a second signal**: the family alone does not settle what text measures.
    Web fonts arrive after the first paint, so a box derived from its content is measured against
    the stack's generic keyword and drawn moments later in a face with other metrics.
    `useFontsLoadedNonce` watches `document.fonts` (`ready` for the first layout, `loadingdone` for
    the later unicode-range fetches a JP character triggers) and returns a counter. `CanvasFile` turns
    a change in it into a `REMEASURE_TEXT` dispatch, which re-runs `reconcileObjectContentSizes` with
    its `forceRemeasure` flag — the one pass the slots cannot ask for. That covers the arrivals
    nobody waited for; the mounted document's own faces are covered by the preload gate below, which
    dispatches its own re-measure as it settles. Neither hook is reached directly: `useDocFonts`
    (`controllers/hooks/useDocFonts.ts`) is the entry point `CanvasFile` takes, with the two behind
    it — it folds them into one counter and one `onFacesChanged` callback and reports whether
    the content is still held back. Each change advances the text measurement generation first
    (`useFontsLoadedNonce` before the counter moves, the preload's settle before the callback),
    so neither the render reacting to the counter nor the dispatch reads a size cached against
    the fallback face. A dispatch only reaches boxes that live in the state, so
    the render layer is handed a counter as `FontsLoadedNonceContext` as well — this one plus the
    gate's settling, since neither says anything but "measure again". The sites
    that measure while they render (a record's bands, a connector's label box, a text object's hit
    bands) subscribe to it, and a change pierces their memo so the measurement re-runs. The faces
    themselves are opt-in: a host imports
    `@jiscribe/canvas/fonts.css` to get the ones `CANVAS_FONT_FAMILIES` names.
  - **Why the content waits for its faces**: the nonce repairs the layout, but visibly — the first
    frame is drawn against the fallback and snaps into place a moment later. So a canvas asks for
    the faces its document draws in before it shows anything. `collectDocFontRequests` walks the
    mounted state's text slots and connector labels, descending into the documents nested
    canvases hold — each slot resolved through the same type defaults the drawing side
    resolves, each run that overrides a family, weight or style, or is inline code, counted as
    its own face — and yields one request per distinct face with the characters that face has to
    draw. `useDocFontsPreload` hands each to `document.fonts.load`. The characters are the point:
    with unicode-range subsets nothing is pending until text has been laid out, so `fonts.ready`
    settles at once and says nothing, while naming the text is what makes the browser fetch exactly
    the subsets the document needs. Until they arrive the scene is hidden — `visibility: hidden` on
    the content group, so it is still laid out (a hidden group still has the browser fetching what
    it draws) and the ground below it, background and grid, keeps showing. The gate opens on
    whichever comes first: every request settled, or `FONT_PRELOAD_TIMEOUT_MS` (2 s), a blank canvas
    past which is worse than the re-flow the nonce still repairs. Settling dispatches the
    `REMEASURE_TEXT` and flips the flag in one callback, so the frame that reveals the content is
    already measured against the faces it is drawn in. Only the document mounted with is covered: a
    document swapped in later goes through the nonce path alone. A host that never imported
    `fonts.css` loses nothing — with no face to fetch, the load resolves at once.
- **Standard themes**: `darkCanvasTheme` (the default; its values double as the token fallbacks) and
  `lightCanvasTheme` are exported from the package (`foundation/theme/themePresets.ts`).
- **`colorScheme`**: a theme field shapes read as a JS value (`CanvasColorScheme`). It names the ground
  the tokens paint (`"light"` / `"dark"`) for artwork that ships a rendition per ground and cannot be
  recoloured through tokens — the AWS icons pick their official Light or Dark drawing by it
  (canvas-sdk's `IconSetArt`, `packages/canvas-sdk/src/presentation/iconSet/IconSetArt.tsx`, read
  through `useCanvasTheme()`). It is required
  rather than inferred from `canvasBg`, because a token may be a `var(...)` string the canvas cannot
  read. A host that keeps its tokens fixed but follows the editor's ground (VSCode) therefore holds one
  theme per scheme and swaps them.
- **VSCode mapping layer**: the VSCode host (not this package) maps `--vscode-*` onto the neutral
  tokens by passing `var(--vscode-..., <dark fallback>)` strings as token values
  (`apps/vscode-extension/src/webview/vscodeCanvasTheme.ts`). That is the only remaining VSCode
  coupling, and it lives host-side.

### Details

- Render-only "generic" shapes (arrows, GroupIcon, etc.) do not import `theme` directly. Auto resolution
  of shape-data colors is delegated to the rendering layer's resolvers (`resolveAutoColor` and the like),
  and shapes merely receive the resolved color via props/`style`. Within the rendering layer, `theme` is
  referenced directly only where the theme itself is the subject, such as auto resolution and the canvas's
  own styles (`CanvasViewStyled.ts`). On the other hand,
  ObjectMenu-specific color icons (ColorPreviewIcon / BorderColorIcon, etc.) are UI chrome, so referencing
  `theme` tokens is permitted.
- The checkerboard of the transparent (none) indicator is expressed with `theme.transparentChecker`
  (the foreground color lightly overlaid), so its shading automatically inverts between light and dark.
  Do not use a fixed gray.
- Short-lived accent overlays (snap guides, etc.) are UI chrome too and are painted with theme tokens
  (`controllers/ui/feedback/SnapGuides/SnapGuides.tsx` uses `theme.handleAccent`). A token can be a
  `var(--jiscribe-*)`, so apply it via inline `style`, not a presentation attribute.
