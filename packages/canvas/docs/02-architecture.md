> 🌐 日本語版: [02-architecture.ja.md](./02-architecture.ja.md)

# Architecture

The internal structure and layer separation of `canvas`. For the rationale behind these design decisions, see
[Design Philosophy](./01-design-philosophy.md).

## Design Principles

1. **Layer separation**: Clearly separate, from the bottom up, the data layer (the Doc model in `@jiscribe/doc` plus `states/`), the rendering layer (`rendering/`), and the control layer (`controllers/`). **The control layer is the top layer** — it assembles the rendering layer's components into the screen.
2. **One-way dependency**: Higher layers depend on lower layers; dependencies in the reverse direction are forbidden.
3. **Registry pattern**: Resolve per-shape functionality dynamically to ensure extensibility.
4. **Co-location of State + Mapper**: Create a folder per shape and place the State and Mapper together as a set.

## Directory Structure

Only the main directories are shown (not an exhaustive listing).

```
packages/canvas/src/
├── index.ts                # package entry (the public API: Canvas / CanvasDoc / the parse result types, …)
├── states/                 # runtime state types (State model) + Mapper
│   ├── canvas/             # CanvasState / CanvasMapper
│   ├── objects/            # per-shape State + Mapper
│   └── registry/           # the states layer's registries (ObjectMapperRegistry, …)
├── foundation/             # the base that knows no canvas component and no @jiscribe/doc; depends only on external packages
│   ├── color/              # CSS color strings: parsing hex / rgb(), telling whether a color paints nothing, isCssColor
│   ├── theme/              # CanvasTheme / presets / CSS vars + the `theme` token object styles read
│   ├── i18n/               # CanvasMessages, the per-locale messages and the locale / messages contexts
│   └── hooks/              # hooks that know nothing of the canvas (useConstant / useLatestRef / useDevicePixelRatio)
├── controllers/            # state management + business logic
│   ├── Canvas.tsx          # the public component, which mounts CanvasFile, or PageScreen for a page document (props in CanvasProps.ts)
│   ├── CanvasFile.tsx      # one file as a canvas: the state, saving and syncing, the loaded fonts and images, and the screens over them
│   ├── CanvasScreen.tsx    # one document's screen: the drawing region, the chrome around it, pointer and keyboard
│   ├── gestures/           # gesture recognition + handlers + their registries (GestureHandlerRegistry / ObjectBehaviorRegistry)
│   ├── behaviors/          # ObjectBehavior implementations (per-type move / transform / rotate)
│   ├── commands/           # Command pattern (a subfolder per kind of operation) + CommandRegistry
│   ├── reducer/            # canvasReducer + CanvasActions
│   ├── file/               # canvasFileReducer: the file's own document and the `canvas` object opened over it, on one history
│   ├── hooks/              # useCanvasFileReducer / useSyncExternalDoc, etc.
│   ├── registries/         # building and wiring the registry bundle (createCanvasRegistries, …)
│   ├── parts/              # what an object type declares about its parts: kinds/ (core's part kinds) + utils/ (range, deletion) (see its MODULE.md)
│   ├── history/            # the undo history's entries: making one, reading it as a Doc, moving the canvas onto another (see its MODULE.md)
│   ├── selection/          # what is selected: the CanvasSelection model + readers/ / writers/
│   ├── notices/            # the notices shown over the canvas: the model, its reducer (apart from the canvas's), how they stack and how long they last
│   ├── settle/             # the settling every reducer transition goes through: settleTransition, the kinds, SettleStepRegistry, core's steps
│   ├── style/              # style intents and where they land: the intent model + intent/ / walk/ / tables/ / entries/
│   ├── textEdit/           # the open text edit session: reading it, committing it, grafting its draft for drawing (see its MODULE.md)
│   ├── ui/                 # UI control (transform controls, menus, icons) incl. StencilRegistry / ObjectMenuRegistry, among others
│   ├── page/               # the screen of a page document: its text, scrolling and handle (see Page Documents)
│   └── utils/
├── rendering/              # pure rendering components + the Viewport type + the PNG / SVG output of what they draw
│   ├── objects/registry/   # the rendering layer's registries (ObjectComponentRegistry, …)
│   ├── objects/connector/geometry/  # connector geometry (endpoint resolution, orthogonal routing, label placement); renders nothing, changes nothing, takes no value from the drawing components / controllers
│   └── export/             # PNG / SVG output of what is drawn (font embedding, and embedding the source into `.jis.png` / `.jis.svg`)
├── bootstrap/              # what runs once when the package is loaded, before any Canvas exists: offering the browser's text measurement into @jiscribe/doc's measurement slot (the measurer it offers runs on every text layout)
└── plugin/                 # extension seam (ObjectTypeDefinition / defineObject / CanvasPlugin)
```

The Doc model is **not** in this package. It lives in `@jiscribe/doc`
(`packages/doc/src/`), which canvas depends on. Its main parts are `model/` (Doc types),
`plugin/` (the contract types: `ObjectDocDefinition` / `CanvasDocPlugin`, …), `validators/`
(checks on a value), `definitions/` (the built-in types' factories and validators,
`resolveDocDefinitions`), `registries/` (`ObjectDocValidatorRegistry` /
`ObjectFactoryRegistry`, …),
`parse/` (`createCanvasParser` / `checkStructure` / `checkSemantics`, …), `ops/`
(`createDocOps`), `rules/` (the calculations canvas and headless share: text measurement, connector and arrow geometry, stacking order, …) and `file/` (`.jis.png` / `.jis.svg`
source embedding). Take all of it from `@jiscribe/doc` — see
[`packages/doc/README.md`](../../doc/README.md).

`controllers/selection/` keeps the selection model at its root (`CanvasSelection.ts`)
and splits the rest by layer: `readers/` derives values from a selection without
changing it, and `writers/` turns one state into the next (including
`reconcileSelection`, which drops a part the state no longer backs).

A folder that holds a `MODULE.md` is the home of one logical module: a concept whose
files may sit in more than one folder. That file lists the files that make up the
module, wherever they are, and says why they are placed as they are. A folder without
one is a grouping only. The folder tree above marks each one with "see its MODULE.md".

`controllers/parts/` is the controller half of the parts module (what an object type
declares about its parts); the other half sits under `rendering/objects/`. Which
files make it up, and why it is split, is in
[`src/controllers/parts/MODULE.md`](../src/controllers/parts/MODULE.md).

`controllers/style/` likewise keeps its model at the root (`StyleIntent.ts`,
`StyleEntry.ts`, `SelectionValue.ts`) and splits the rest by role: `intent/` turns a
property name and a string into an intent, `walk/` is the one walk over the selection
that applying and reading share, `tables/` holds the per-type style tables, and
`entries/` is where an intent lands in a type's data, each entry an `{ apply, read }`
pair (see [Style System](./10-style-properties.md)).

For each shape there is a corresponding `states/objects/.../<shape>/`,
a behavior (see **behaviors/** below), and `rendering/objects/...`. The list of core types is
`ObjectTypes` in `@jiscribe/doc`'s `model/objects/types/ObjectType.ts`; every other
shape comes from a plugin → [Plugin Architecture](./12-plugin-architecture.md).

## Layer Composition and Dependencies

### Data Layer (`@jiscribe/doc` + states)

- **`@jiscribe/doc`**: Type definitions for persisted data (files) — the Doc model, in its own package (`packages/doc/src/model/`). It has a tree structure (`GroupDoc` holds a `children` array).
- **states/**: Runtime state types (the State model) + Mapper. Normalized into a flat structure (`objects` is a `Record` keyed by ID) to improve the performance of editing operations.

Dependency: `states → @jiscribe/doc` (State is converted from Doc).

### Rendering Layer

Components that receive State as Props and render SVG. They neither hold nor change the document
or canvas state (local state confined to drawing is allowed), and they take no event handlers:
what can be interacted with is declared through `data-*` attributes (`data-kind` / `data-id` /
`data-part` / `data-action`, …), and the gesture system at the root receives it and dispatches it → [Rendering and Theme](./08-rendering-and-theme.md).
They are assembled by the control layer above them and know nothing of it.

Dependency: `rendering → states / @jiscribe/doc / theme` (types and pure functions from states, doc types such as `EndpointRef` and constants such as `AUTO_COLOR`, and the theme tokens). It does not depend on `controllers`.

### Control Layer

- **gestures/handlers/**: Receive gestures and update `CanvasState`. The per-target EventHandlers sit in subfolders (`objects/`, `controls/`, …), and `handleGesture.ts` dispatches to them.
- **behaviors/**: `ObjectBehavior` implementations registered in `ObjectBehaviorRegistry` (the contract is `ObjectBehaviorEntry` in `gestures/registry/ObjectBehaviorTypes.ts`). Per-type Controllers live under `primitives/` and `connector/`, for the types whose behavior is their own (e.g. text, connector). The rest have no Controller of their own: a type drawn as a frame (e.g. rect / ellipse / group) gets its behavior from `createFrameBehavior` in `base/FrameController.ts`, and a vertex-based type (e.g. polygon / polyline) from `createPolyBehavior` in `base/PolyController.ts`; `BUILTIN_OBJECT_DEFINITIONS` in `registries/applyObjectDefinition.ts` says which. The shared transform logic lives under `base/` too, including `GroupChildrenTransform.ts`, which carries a group transform or rotation down to every descendant. Consumed via the registry from `gestures`, `commands`, `reducer`, and `utils`.
- **commands/**: Operations shared by shortcuts, menus, and the toolbar → [Command System](./05-command-system.md).
- **reducer/**: Dispatches actions to the appropriate handlers → [State Update Flow](./06-state-update-flow.md).
- **file/**: Holds the file's own document and an opened `canvas` object, each through `reducer/` → "A canvas object opened over the file" in [State Update Flow](./06-state-update-flow.md).
- **ui/**: UI control logic such as transform controls and menus.

Dependencies: `controllers → rendering → states / @jiscribe/doc`. Sitting **above** the rendering layer is why a UI controller importing a rendering **component** (e.g. `PendingConnectorOverlay` → `ConnectorRenderer`, `ArrowHeadIconPreview` → `Arrow`) or a rendering-layer registry context (`RenderingRegistriesProvider`, etc.) is ordinary composition — an upper layer assembling the parts below it — not an exception.

The pure geometry that renders nothing sits beside the connector's drawing components, in `rendering/objects/connector/geometry/`. Connector endpoint resolution, orthogonal routing and label placement (`geometry/endpoints` / `routing` / `label`) are consumed by the drawing components and equally by `ui`, `gestures` (free-endpoint snapping / re-anchoring) and `utils` (freeing endpoints on delete, bounding boxes, visibility); the free-endpoint coordinates persisted on delete go through the same resolution (deliberately, to capture the on-screen position at deletion time). Within canvas, the only values the geometry imports are its own: the State types in `states/` and the registry types in `rendering/objects/registry/` are taken as types only.

### Registries (distributed — there is no single "registry" layer)

There is **no top-level `src/registry/` directory and no `ObjectRegistry` class**. Instead, per-shape functionality is resolved through several small registry **classes**, each **colocated with the layer it belongs to**.

The main ones are below. The full set is the bundle each `<Canvas>` owns (`CanvasRegistries` in `controllers/registries/CanvasRegistries.ts`, which extends the `ICanvasRegistries` contract next to it, built in `createCanvasRegistries.ts`); only the doc-validator registry lives outside it (see below).

| Main registry classes                                                                              | Location                                    | Resolves (examples)                                                                                          |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `ObjectFactoryRegistry` / `ObjectDocValidatorRegistry`, …                                          | `@jiscribe/doc`, `plugin/`                  | per-type shape factory (create Doc / bounds), Doc validator                                                  |
| `ObjectMapperRegistry` / `ObjectStateValidatorRegistry`, …                                         | `states/registry/`                          | Doc ↔ State mapper (+ features), State validator                                                             |
| `GestureHandlerRegistry` / `ObjectBehaviorRegistry`                                                | `controllers/gestures/registry/`            | gesture handlers, per-type `ObjectBehavior`                                                                  |
| `ObjectComponentRegistry` / `ObjectOutlineRegistry`, …                                             | `rendering/objects/registry/`               | render component, hit-test / snap outline                                                                    |
| `ObjectPartKindRegistry`                                                                           | `rendering/objects/registry/`               | per-type part kinds: vertices, cells, a connector's label, the text slots and where each is placed           |
| `StencilRegistry` / `ObjectMenuRegistry` / `PropertyPanelRegistry` / `SelectionControlRegistry`, … | `controllers/ui/...` (colocated per domain) | StencilLibrary presets, per-type ObjectMenu, per-type properties-sidebar sections, per-type SelectionControl |
| `ObjectStyleRegistry`                                                                              | `controllers/style/tables/`                 | per-type style tables (see [Style System](./10-style-properties.md))                                         |
| `CommandRegistry`                                                                                  | `controllers/commands/`                     | commands (see [Command System](./05-command-system.md))                                                      |

Because each per-type registry keys off the shape type (`"rect"`, `"ellipse"`, …), cross-shape processing can be written type-safely without `if (type === ...)` branching.

The `StencilRegistry` still only answers "what presets exist". Their arrangement is declared by the host: `toolbar.sections` is the **whole bar** in display order (bar the way back out of an opened `canvas` object, below), not the shape tools alone — pinned presets, category flyouts, command buttons, the zoom readout, the sidebar toggles, dividers and finished host UI (`{ type: "slot", id, node }`), grouped into sections each packed against the start or the end of the bar. A host that passes its own therefore restates what it still wants from the default, which is why the sections are exported apart (the `DEFAULT_TOOLBAR_*_SECTION` constants, and `DEFAULT_TOOLBAR_SECTIONS` for the default bar in order — history, view, help, the toggles for each sidebar and the switch for both; the source of truth is `controllers/ui/menu/Toolbar/toolbarSections.ts`). They follow layout rules a host is meant to keep, stated once in `toolbarSections.ts`; among them, the shape presets live on the **stencil bar**, not this one. The chrome has two forms, held as reducer state of its own (`isChromeExpanded`) rather than derived from the panels: the full-width bar is the expanded form, whether or not a sidebar is open; collapsed, it splits into two pills floating over the viewport's top corners, each section on the same side as on the full bar unless its `collapsedAlign` says otherwise (see `ToolbarSection`; laid out by `arrangeToolbarPills`). Canvas mounts the full-width bar above the body row and the pills inside the viewport, as it does the stencil bar, so collapsing gives the bar's row back to the canvas. Items naming a preset, category or command this canvas does not have are dropped silently, along with the dividers that strands, and a divider that would open or close the whole bar goes too, as does one that would stand beside its neighbouring section's own. The stencil bar (`stencilBar`, `controllers/ui/menu/StencilBar/`) floats as a column over the viewport's left edge, centred top to bottom in the band below the top-left pill (`TOOLBAR_PILL_BOTTOM`, `controllers/ui/menu/floatingBarLayout.ts`) and scrolling inside when the band is shorter: it is positioned inside the viewport element, so it covers the canvas rather than shrinking it, and when it shows is stated on Canvas's `stencilBar` prop. It holds the pinned presets (`presetIds`, default `DEFAULT_STENCIL_BAR_PRESET_IDS`, resolved by `resolveStencilBarPresets` on the same terms as the bar's `stencilPreset` items), a divider and an "Other shapes" button; `show: false` removes it. Its presets are the same `StencilLibraryItem` as everywhere else, so `StencilLibraryItemHandler` arms, places and drags them unchanged, and the bar itself is a `menu` target of its own (`stencil-bar`) that `ToolbarHandler` takes like the top bar's empty area. The "Other shapes" button is a target of its own too (`other-shapes-button`, `OtherShapesToggleHandler`), toggling `isOtherShapesPopoverOpen`: the popover to the right of the bar, the band's full height (`OtherShapesPopover`, mounted after the bar in `StencilBarDock`, not inside it) draws the library sidebar's search box and sections (`StencilLibraryBody`, shared with the sidebar) without its header, as its own `menu` target (`other-shapes-popover`) that `StencilLibraryPanelHandler` takes as it does the sidebar's, so a fold there moves `stencilLibraryPanel.collapsedSectionIds`. The flag closes together with `stencilLibraryOpenCategory` through `closeStencilPopups` (`controllers/utils/uiState/`), so using an item, a press outside, expanding the chrome, starting a text edit and a doc swap (`resetUiState`) close it; Escape closes it alone (`useCloseOtherShapesPopoverOnEscape`), keeping the selection. A host still pinning presets on the top bar (`DEFAULT_TOOLBAR_TOOLS_SECTION` is kept for it) hides the stencil bar, or each preset shows twice. `stencilLibrary.sections` lists the sections of the **shape library sidebar** — the panel the sidebars switch (or a `stencilLibraryToggle` item, such as the one in `DEFAULT_TOOLBAR_PER_SIDEBAR_TOGGLES_SECTION`) opens beside the viewport, which shows every registered stencil grouped and searchable. Both take the same `StencilCategory` shape, and both resolve their `presetIds` against the registry, dropping ids that name nothing and sections left empty. A host declaring no sections gets one built by `createDefaultStencilLibraryCategory`: a single section listing the first registered presets in registration order (an icon set registers thousands, and the panel draws every listed one) with a `search` reaching all of them, so there is always a library and nothing in the chrome depends on whether one was declared. Whether the panel is open and which sections are collapsed are reducer state (`stencilLibraryPanel` (`isOpen` / `collapsedSectionIds`)), driven by the `toggleSidebars` / `toggleStencilLibrary` commands from the toolbar and by `StencilLibraryPanelHandler` from the panel's own headers and close button. `toggleSidebars` is the only way to collapse: it flips `isChromeExpanded`, which is also the switch's pressed look, and leaves each panel's `isOpen` as it was, so expanding again brings back the panels the user left open (both, when that was neither). A panel is drawn only while expanded and open (`isStencilLibraryPanelShown` / `isPropertyPanelShown`); its per-edge toggle and its close button move its `isOpen` alone and never the form, so expanded with both closed is the full-width bar with no panel. A per-edge toggle pressed while collapsed (where a host's pills carry one) expands with its own panel alone open. Everything else that differs between the forms — the bar's form, the stencil bar, the floating ObjectMenu — reads `isChromeExpanded` and, for the preview, `previewOwner`, nothing else. Preview is a third form laid over either one (`previewOwner`, `controllers/utils/uiState/previewState.ts`), where a drag pans, the wheel zooms and a click on a link opens it: every chrome is hidden — the bar in either form, the stencil bar, both sidebars, the ObjectMenu and the context menu — and the only thing drawn is an exit at the top right (`PreviewExitButton`, `controllers/ui/menu/PreviewExitButton/`, its own `preview-exit` menu target that `ToolbarHandler` takes), which leaves it, as Escape does (`useExitPreviewOnEscape`). It is a faint icon that takes the floating bars' pill look while hovered or keyboard-focused, and Canvas mounts it in place of the toolbar only while the toolbar is shown (`toolbar.show`) and its sections hold the `previewToggle` item (`isPreviewToggleInBar`). The toolbar enters it from that item, which `DEFAULT_TOOLBAR_VIEW_SECTION` carries after zoom to fit (the `togglePreview` command); a host holds the canvas in it through the `viewOnly` prop instead, and then nothing at all is drawn, since only the host can end it. The prop is in the state from the first render (`createInitialControllerState`), so a canvas mounted with it never shows its chrome, and it is live: Canvas follows a change with `SET_HOST_VIEW_ONLY` after resetting the gesture recognizer, which enters over a preview the toggle had entered, committing an open text edit and cancelling a drag, and on the way out returns to editing rather than to that toggled preview. While it is set `togglePreview` is refused. Entering and leaving touch neither `isChromeExpanded` nor either panel: the helpers deciding what is drawn (`isFullWidthToolbarShown`, `isStencilBarShown`, `isStencilLibraryPanelShown`, `isPropertyPanelShown`) read the preview too, so leaving brings back the form and the panels as they were. It is not persisted: `initialConfig.sidebars` and `onSidebarsChange` do not carry it. Both panels are `SIDE_PANEL_WIDTH` wide with `SIDE_PANEL_INSET` content insets (`controllers/ui/menu/sidePanelLayout.ts`). Being persistent chrome, neither panel nor the form is part of `resetUiState`, so a doc swap leaves them as the user left them. The panel is mounted only while shown and takes its width from the viewport (no overlay, no slide). Taking that space moves the viewport's left edge, which would drag the drawing across the screen with it: `useContainerResize` reports the move as `leftEdgeShift` on `CONTAINER_RESIZE` and the reducer takes it off `minX` at the current zoom, so the drawing stays pinned and the panel merely covers and uncovers the strip beside it. The compensation is part of the camera, so the one reported through `onViewportChange` (and read back from `ref.viewport`) carries it while the panel is open: a host that stores that camera and restores it at the next mount with the panel closed sees the drawing sitting the panel's width over the zoom to the side. The toolbar row is compensated the same way on `minY`: a camera reported while the full-width bar is up and restored with the bar collapsed puts the drawing the row's height over the zoom higher, and the other way round. The chrome is restorable on the same terms: `initialConfig.sidebars` seeds the form (`isExpanded`, collapsed when omitted), both edges and each panel's collapsed sections at mount, and `onSidebarsChange` reports them as the user moves them. Store that alongside the camera and hand both back together, and the panel is open again where the camera expects it. The seed is reducer state from the first render, so the first measurement already sees the restored bar and panels and restoring moves no camera.

The one thing not left to the host is the way back out of an opened `canvas` object. On its screen the `closeCanvas` item stands where the host's sections hold it (it is part of `DEFAULT_TOOLBAR_HISTORY_SECTION`, before undo), and where none does, `resolveToolbarSections` puts a section with it first. Without a toolbar (`toolbar.show: false`) `CloseCanvasButton` floats in the top left corner. On the file's own screen the item is not drawn.

The **properties sidebar** is the same mechanism on the other edge, and all the host declares is where its toolbar control sits (in the default bar, the `sidebarsToggle` item of `DEFAULT_TOOLBAR_SIDEBARS_SECTION`, which expands the chrome with the sidebars that were open last (both the first time), and beside it the `propertyPanelToggle` item of `DEFAULT_TOOLBAR_PER_SIDEBAR_TOGGLES_SECTION`, which opens it alone and is hidden while the chrome is collapsed; `DEFAULT_TOOLBAR_PROPERTIES_SECTION` holds that toggle by itself). The panel starts closed. Whether it is open and which of its sections are collapsed are reducer state (`propertyPanel` (`isOpen` / `collapsedSectionIds`)), driven by the `toggleSidebars` command from the switch for both, and by the `togglePropertyPanel` command from its own toolbar toggle and from the panel's own close button, which routes through `PropertyPanelHandler`. While the chrome is expanded the `editLink` command opens it as well, with the section holding the link field. The floating ObjectMenu carries no way into it: it shows only while the chrome is collapsed, and opening the sidebar from it would switch the whole toolbar to its expanded form from a small contextual button. Like the shape library it is outside `resetUiState`, is mounted only while shown, and takes its width from the viewport. While the chrome is expanded the floating ObjectMenu is not rendered, the properties sidebar open or not: it is one press away there and states everything the menu does. The controls inside the panel carry only a `data-action`, so every press in it lands in `PropertyPanelHandler`, which writes `set:` / `slider:` actions through the same `applyStyleAction` as `ObjectMenuHandler`. Sitting on the right it moves the viewport's **right** edge only, so on its own account there is nothing to compensate. Expanding the chrome does bring the full-width toolbar's row back above the viewport, though, which moves its **top** edge: `useContainerResize` reports that as `topEdgeShift` and the reducer takes it off `minY` the same way. Everything has to be measured before the paint, so the hook's `layoutKey` covers whether each panel is shown and whether the full-width toolbar is shown. What it draws is per-type like the ObjectMenu: `PropertyPanelRegistry` holds each type's sections (declared as `propertyPanel`, or derived from `features` by `createDefaultPropertyPanel`), and the selection's sections are the ones every selected type offers — `mergeSectionsByKey`, shared with `getMenuSections`, down to the individual row. The connector is the one core type that states its sections by hand rather than deriving them: its Line section ends with a routing row (orthogonal / rounded orthogonal / straight / rounded straight / curved, a self-loop offered the right-angled two; the sidebar twin of the ObjectMenu's RoutingMenu, sharing its options) and a button that hands the route back to the engine (`resetConnectorRoute`, disabled rather than hidden while the route carries no hand-placed vertices) and its label takes three sections — Text for the text (the one derived from `features.text`), Label for the face and Label border for the outline, apart the way a shape's Text and Border are so that a "Width" or "Color" row says which it states — all three carrying `isShown` so the headings appear only once the label has text; every row of them would otherwise draw nothing under a standing heading. While nothing is selected it shows a "Canvas" section in place of the per-type ones, editing the document's own settings (its name and description `meta`, `background` and the display declaration `view`); the text, colour and padding fields reach the reducer as `DOCUMENT_PROPERTY_UPDATE`, and the view-mode buttons press `doc:` actions into `PropertyPanelHandler`, which applies the same `applyDocumentProperty`. While something is selected, the panel also appends sections of its own, belonging to no type, after the per-type ones, so a connector or a plugin type gets them without declaring them. "Arrange" holds the stacking-order commands as named buttons, then the align row (`alignLeft` / `alignHorizontalCenter` / `alignRight` / `alignTop` / `alignVerticalCenter` / `alignBottom`) and the distribute row (`distributeHorizontally` / `distributeVertically`) as icon buttons named by their commands' labels — disabled rather than hidden below two objects (three to distribute), by a check that counts ids and measures nothing, and a row whose commands a host's `commands` leaves out all is not drawn — followed by a group / ungroup button on the ObjectMenu's terms (`isGroupingOffered` picks whether it is offered and `resolveGroupingCommandId` which of the two it runs, for both surfaces; a picked part that narrows the panel takes the button away, as it does the menu's). The section shows whenever `isArrangeableSelection` says so (the same test the four commands gate themselves on) or the grouping button stands — grouping reaches across parents where the stacking order does not, and the stacking buttons then show disabled (`isArrangeSectionShown`). "Tidy up" follows it, and follows the Canvas section while nothing is selected, under one section id so that collapsing it holds in both states. It holds an auto layout row (the `layoutTopToBottom` / `layoutLeftToRight` buttons) and a row of its own for `routeConnectors`. With nothing selected the first arranges each part of the drawing joined by lines, and the second redraws every line around the shapes without moving any (disabled rather than hidden while no line joins two shapes). With a selection the auto layout buttons arrange the selection (a selected container shape with what lies inside it) as one graph, disabled unless the selection holds at least two objects that are not connectors, or one group or container shape (a check that measures nothing, since the panel asks on every frame of a drag; a run that then finds nothing to arrange changes nothing), and `routeConnectors` redraws what the selection stands for as the doc op's `ids` reads it (a connector named, or the connectors joining shapes named, a group or container shape standing for its shapes), disabled by a check that measures nothing either. A command a host's `commands` leaves out takes its button or row with it, and with all three left out the section is not drawn (`isTidyUpSectionShown`). "Meta" shows only while the selection names a single object (or a connector) (`isMetaSectionShown`) and edits that object's `meta.name` / `meta.description`; with the host's `onOpenReference` registered and a `meta.reference` on the object, it also carries the "open reference" button, which calls the host through React `onClick` (opted out of gestures) as the ObjectMenu's item does. Its writes reach the reducer as `META_PROPERTY_UPDATE`, one of the property routes alongside STYLE / TRANSFORM / DOCUMENT. The value draws nothing, so no re-measure follows, and with a group selected it writes the group's own meta without reaching its children.

### Per-canvas registries (`CanvasConfig`)

These registries are **not module-level singletons**. Each `<Canvas>` instance owns its own **bundle** (`CanvasRegistries` — one instance of each registry class), built by `controllers/registries/createCanvasRegistries(config?)`. This lets two canvases on the same page run with different object-type / command sets (plugin-style extensibility, feature-gating). Passing no `config` reuses a shared full default (`defaultCanvasRegistries`).

```ts
<Canvas initialConfig={{ objectTypes: ["rect", "ellipse"], commands: ["undo", "redo"] }} />
```

`initialConfig` is read **once at mount** — the capability set is part of a canvas's identity, so later `initialConfig` changes are ignored. To reconfigure at runtime, remount with a new React `key`.

The bundle reaches consumers by two paths (#165, Option B):

- **React tree** (components / hooks) → `CanvasRegistriesContext` + `useCanvasRegistries()`. The registries renderers read are distributed through rendering-layer contexts (`ObjectComponentRegistryContext` and its siblings, supplied together by `RenderingRegistriesProvider`), since the rendering layer must not import the control layer's bundle type.
- **Pure reducer/handler/util tree** (cannot read React context) → the bundle is **not** stored on `CanvasControllerState` (it is a dependency, not state). `createCanvasReducer(registries)` closes over it and threads it to each handler/command as an explicit `registries` argument (`handleGesture(state, gesture, registries)`, `command.execute(state, registries)`, …). Leaf utils without `state` receive the specific sub-registry as an argument.

`controllers/registries/createCanvasRegistries` creates the empty registries and fills **that** bundle through the `initialize*` functions (`initializeGestureHandlerRegistry`, `initializeCommands`, …) and a per-type `applyObjectDefinition` (all object types by default, or the `config` subset; the types of `config.plugins` go through the same `applyObjectDefinition`; for the order, see the `createCanvasRegistries` JSDoc). The doc-validator registry is the **exception**: it lives entirely in `@jiscribe/doc`, built per parser by `createCanvasParser` from the definition set it is given, because it is used only during parse-time validation at the input boundary (before a `<Canvas>` exists) and the headless package must pull in no UI dependency — see [Data Model](./03-data-model-and-persistence.md).

> **Semantic caveat**: when `config.objectTypes` restricts the enabled types, an object of a disabled type is treated like one of a type the canvas has never heard of: `canvasToState` holds it aside as an opaque object, which is not drawn and cannot be selected, and `canvasToDoc` writes it back unchanged in its place (see [Data Model and Persistence](./03-data-model-and-persistence.md)). The default config (all types) is backward compatible.

> **On `CanvasMapper`**: whole-document `CanvasDoc ↔ CanvasState` conversion must invoke each shape's Mapper polymorphically, so `states/canvas/CanvasMapper.ts` takes the registries it needs one by one as arguments (`ObjectMapperRegistry`, …; see `CanvasMapper.ts` for the signatures) rather than reaching for a global — the caller passes the matching ones (`registries.objectMapper`, …) from the canvas's own bundle, the one threaded through the pure tree (e.g. `createInitialControllerState`). Each of them is a states-layer registry under `states/registry/`, so this is not a cross-layer exception.

## Dependency Graph

For a Jiscribe version (layers drawn as frames, easier to read), see [02-architecture.jis.json](./02-architecture.jis.json).
Both draw only the main folders and the main dependencies (not an exhaustive graph). A solid line is a value reference, a dashed line a type-only one.

```mermaid
graph TD
    subgraph Controllers["Control Layer"]
        Gestures["gestures/handlers (+ registry/ · ObjectBehaviorEntry)"]
        Behaviors["behaviors (ObjectBehavior implementations)"]
        Commands["commands (+ CommandRegistry)"]
        Reducer["reducer"]
        UI["ui (+ menu / controls / Stencil types)"]
        CtrlUtils["utils"]
        Registries["registries (applyObjectDefinition wires definitions into all registries)"]
    end
    subgraph Rendering["Rendering Layer"]
        RenderingComponents["React Components"]
        RenderingUtils["pure logic (connector endpoint resolution / orthogonal routing, etc.)"]
        RenderingRegistryTypes["registry contracts (component / outline, etc.)"]
    end
    subgraph States["Data Layer"]
        StatesTypes["states/ (State types + Mapper + the states-layer registries)"]
        DocPackage["@jiscribe/doc (Doc types + validation + parsing / doc operations, etc.)"]
    end
    subgraph Plugin["Extension Seam (plugin)"]
        PluginVocab["ObjectTypeDefinition&lt;TDoc,TState&gt; / defineObject / CanvasPlugin"]
    end

    RenderingComponents --> StatesTypes
    RenderingUtils -.-> StatesTypes
    Gestures --> StatesTypes
    Behaviors -.-> StatesTypes
    Commands --> StatesTypes
    Reducer --> StatesTypes
    UI --> StatesTypes
    CtrlUtils --> StatesTypes
    Registries --> StatesTypes
    Gestures --> RenderingUtils
    CtrlUtils --> RenderingUtils
    UI --> RenderingUtils
    UI --> RenderingComponents
    UI --> RenderingRegistryTypes
    Registries --> RenderingComponents
    Registries --> RenderingRegistryTypes
    StatesTypes --> DocPackage

    %% plugin aggregates the type contract of every layer; registries consumes it.
    %% Registries -> Plugin plus Plugin -> Gestures/UI = controllers <-> plugin.
    Registries --> Plugin
    Plugin -.-> Gestures
    Plugin -.-> UI
    Plugin -.-> RenderingRegistryTypes
    Plugin -.-> StatesTypes
    Plugin --> DocPackage
```

Direct references to `@jiscribe/doc` types/constants (`EndpointRef`, `AUTO_COLOR`, …) and to `foundation/` (the `theme` token object, the messages) exist from nearly everywhere, so they are omitted from the graph.

**On `plugin` (the extension seam)**: `plugin/` holds the declarative vocabulary a shape/plugin author writes — `ObjectTypeDefinition<TDoc, TState>`, `defineObject`, `CanvasPlugin`. One definition **aggregates the type contract of every layer** (mapper/state from `states`, doc/features/factory from `@jiscribe/doc`, `ObjectBehaviorEntry` from `gestures/registry`, menu/controls/`Stencil` from `ui`, part kinds (the text slots' placement among them) and component/outline contracts from `rendering`, and so on), so `plugin` depends on all three layers of this package plus the doc package. Conversely `controllers/registries` depends on `plugin` to build the built-in record (`defineObject`) and apply it (`applyObjectDefinition` → the registries), and `ui`'s properties-panel derivation (`derivePropertyPanel`) calls `plugin`'s predicates as values. At the subgraph level this is a **`controllers ⇄ plugin` mutual reference** — the arrows above cross the Controllers boundary in both directions.

It is deliberately **not** a concrete import cycle: every import `plugin` makes into the other layers of this package is type-only, and none of the modules it reaches imports `plugin` back. The files that use `plugin` as values (`registries/applyObjectDefinition`, `ui`'s `derivePropertyPanel`, …) are different files, which no module `plugin` takes types from imports. So madge `dep:check` stays green even though the folders reference each other. Keeping `applyObjectDefinition` (the runtime wiring) in `registries` rather than `plugin` is what preserves this.

The dependency direction is also checked by tooling: ESLint (`eslint.config.js`) rejects value imports from `rendering` into `controllers` and, inside controllers, from a lower layer into a higher one (the order is `CONTROLLER_LAYERS`), and holds `controllers/page` to boundaries of its own ([Page Documents](./14-page-documents.md)), while madge `dep:check` rejects cycles → [Testing](./09-testing.md).

## Steps to Add a New Shape

Adding a core type. Thanks to the Registry pattern, the steps below are all it takes (to add a shape as a plugin, see [Authoring Plugins](./13-authoring-plugins.md)).

1. **Doc**: `@jiscribe/doc`'s `model/objects/primitives/<Shape>Doc.ts`, with `validate<Shape>Doc.ts` and `<Shape>ObjectFactory.ts` under `definitions/builtin/<shape>/`. Add the type to the list of core types too (`ObjectTypes` in `model/objects/types/ObjectType.ts`)
2. **State**: `states/objects/primitives/<shape>/<Shape>State.ts`
3. **Mapper**: `states/objects/primitives/<shape>/<Shape>Mapper.ts` (Doc ↔ State)
4. **Behavior**: a type drawn as a frame uses `createFrameBehavior` from `behaviors/base/FrameController.ts`, and a vertex-based type (its geometry is `points`) uses `createPolyBehavior` from `behaviors/base/PolyController.ts`. Only a type that fits neither needs its own `controllers/behaviors/primitives/<Shape>Controller.ts` (satisfying `ObjectBehaviorEntry`)
5. **Component**: `rendering/objects/primitives/<Shape>/<Shape>.tsx`
6. **Registration**: the definition comes in two tiers, headless and UI, and the UI one takes in the headless one.
   - `@jiscribe/doc`'s `definitions/builtin/builtinObjectDocDefinitions.ts` — the headless definition (Doc validator, features, factory, …). The definition set `createCanvasParser` / `createDocOps` use by default is built from it
   - `BUILTIN_OBJECT_DEFINITIONS` in `controllers/registries/applyObjectDefinition.ts` — spreads the definition above (`...builtinObjectDocDefinitions.<shape>`) and adds the UI side: mapper / component / behavior / state validator, and so on. Written on the UI side alone without the spread, the shape works in the UI but the parser keeps it as an unknown type and never validates it
7. **AI schema**: follow "図形を追加するとき" (adding a shape) in [`packages/doc-schema/README.md`](../../doc-schema/README.md) to regenerate the schema and the AI documentation

Without adding branches to existing logic, the shape joins cross-shape processing (transform, snap, rendering) simply by being registered.

## Design Prohibitions

- ❌ `states → controllers` (state definitions must not depend on logic)
- ❌ `@jiscribe/doc → states` (persistence types must not depend on runtime types; the package dependency runs canvas → doc only)
- ❌ `rendering → controllers` (the rendering layer sits below the control layer; it must not depend on the control logic above it)
- ❌ Recursive processing in a Mapper (a Mapper converts only its own properties; conversion of child elements is managed centrally by `CanvasMapper`)
- ❌ Shape discrimination in an EventHandler (avoid `if (type === "rect")`; resolve via the Registry)
