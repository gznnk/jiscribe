// Side-effect first: importing this package is what tells the document layer to
// measure text the way this package draws it (see the module for why it is not
// deferred to mount time).
import "./bootstrap/offerRendererTextMeasurement";

export { Canvas } from "./controllers/Canvas";
export type { CanvasGestureHandling } from "./controllers/CanvasGestureHandling";
// The imperative handle and its namespaces (controllers/handles): the whole
// surface a host drives a mounted canvas through.
export type { CanvasHandle } from "./controllers/handles/CanvasHandle";
export type {
	CanvasExportHandle,
	CanvasPngCapture,
} from "./controllers/handles/useExportHandle";
export type {
	CanvasFitOptions,
	CanvasViewportHandle,
} from "./controllers/handles/useViewportHandle";
export type { CanvasSelectionHandle } from "./controllers/handles/useSelectionHandle";
export type {
	CanvasHitTestOptions,
	CanvasMeasureHandle,
} from "./controllers/handles/useMeasureHandle";
export type {
	CanvasHistoryHandle,
	CanvasHistoryMark,
} from "./controllers/handles/useHistoryHandle";
export type {
	CanvasInteractionHandle,
	CanvasInteractionStatus,
} from "./controllers/handles/useInteractionHandle";
export type { CanvasNoticesHandle } from "./controllers/handles/useNoticesHandle";
export { MAX_NOTICE_DETAIL_LINES } from "./controllers/notices/CanvasNotice";
export type { CanvasNotice } from "./controllers/notices/CanvasNotice";
export type {
	CanvasExportIdsRegion,
	CanvasExportOptions,
	CanvasExportRegion,
	CanvasPngExportOptions,
} from "./controllers/hooks/utils/resolveExportOptions";
export type { CanvasExportImagePayload } from "./controllers/hooks/useExportDialog";
// The image side of a host integration: `<Canvas resolveImage>` reads the bytes
// of the file an `image` object names, and the rendering layer reads what came
// of it through the lookup (a shape component cannot await). `findImageSrc` goes
// the other way: the `src` a file dropped on the canvas is to be named by.
// `pickImage` opens the host's own picker and answers with a file and its `src`.
export type { ResolveImage } from "./controllers/hooks/useDocImages";
export type { FindImageSrc } from "./controllers/hooks/useImageDrop";
export type { PickedImage, PickImage } from "./controllers/hooks/useImagePick";
export type { TextSlotMeasurement } from "./controllers/handles/utils/measureTextSlot";
export type { ObjectOverlap } from "./controllers/handles/utils/findObjectOverlaps";
export type { CanvasModalKind, DragKind } from "./controllers/CanvasTypes";
export type { RequestedSelection } from "./controllers/selection/writers/selectRequestedIds";
export {
	exportCanvasToPng,
	exportCanvasToSvg,
	rasterizeSvgToPng,
	canvasToSvgString,
	buildExportSvg,
	serializeSvg,
	embedCanvasSource,
	extractCanvasSource,
	embedCanvasSourceInPng,
	extractCanvasSourceFromPng,
	downloadBlob,
} from "./rendering/export";
export type {
	ExportCanvasToPngOptions,
	ExportCanvasToSvgOptions,
	RasterizedPng,
	RasterizeSvgOptions,
	BuildExportSvgOptions,
	ResolveImageBlob,
} from "./rendering/export";
// Toolbar composition (issue #184). The sections are the single source of order
// and category metadata: each item names, in display order, a pinned preset, a
// category flyout, a command button, the zoom group, a sidebar toggle, a divider
// or a host UI slot. Pass a custom `toolbar.sections` to `<Canvas>`; the default
// bar is itself such an array, and each section is exported on its own (with the
// former shape tools and the lone properties toggle, which the default no longer
// holds) so a host can reuse what it keeps. A `StencilCategory` is the
// same object whether it becomes a flyout there or a section of the shape library
// sidebar (`stencilLibrary.sections`); core exports `basicStencilCategory` and
// plugins export their own (e.g. `containerStencilCategory`). The presets the
// default places on the stencil bar (`stencilBar`) are exported too.
export {
	DEFAULT_TOOLBAR_HELP_SECTION,
	DEFAULT_TOOLBAR_HISTORY_SECTION,
	DEFAULT_TOOLBAR_PROPERTIES_SECTION,
	DEFAULT_TOOLBAR_SECTIONS,
	DEFAULT_TOOLBAR_PER_SIDEBAR_TOGGLES_SECTION,
	DEFAULT_TOOLBAR_SIDEBARS_SECTION,
	DEFAULT_TOOLBAR_TOOLS_SECTION,
	DEFAULT_TOOLBAR_VIEW_SECTION,
	type ToolbarItem,
	type ToolbarSection,
} from "./controllers/ui/menu/Toolbar";
export {
	DEFAULT_STENCIL_BAR_PRESET_IDS,
	type StencilBarOptions,
} from "./controllers/ui/menu/StencilBar";
export {
	basicStencilCategory,
	type StencilCategory,
	type StencilCategoryBrowseGroup,
	type StencilCategorySearch,
	type StencilCategorySearchResult,
} from "./controllers/ui/objects/StencilCategory";
export { defaultCanvasMessages } from "./foundation/i18n/CanvasMessages";
export type {
	CanvasMessages,
	CanvasMessageStrings,
} from "./foundation/i18n/CanvasMessagesTypes";
export type {
	CanvasTheme,
	CanvasThemeTokens,
	CanvasHandleDimensions,
	CanvasColorScheme,
} from "./foundation/theme/CanvasTheme";
export {
	darkCanvasTheme,
	lightCanvasTheme,
} from "./foundation/theme/themePresets";
export type { Viewport } from "./rendering/Viewport";
export type {
	Camera,
	CanvasInitialSidebars,
	CanvasSidebarsState,
	ScrollBoundsConfig,
	SidebarPanelId,
	SidebarPanelState,
	SidebarSideState,
} from "./controllers/CanvasTypes";
export type {
	CanvasDoc,
	// A UI consumer reads `view` to decide whether to pass settings of its own
	// (`initialConfig.viewport` overrules `view.open`, `initialConfig.scrollBounds`
	// overrules `view.scroll`), so the types belong here alongside CanvasDoc rather
	// than only on the headless entry.
	ViewDoc,
	ViewOpenMode,
	ViewScrollMode,
	ViewPaddingDoc,
	// Headless parse/build API. `createCanvasParser` and the doc-ops live on
	// `@jiscribe/doc` (UI-free); this entry carries only the result types, so a UI
	// consumer can type a parse result without importing the parser factory itself.
	SemanticDiagnostic,
	CanvasParseResult,
	CanvasParser,
	ObjectType,
	ObjectDoc,
	MetaDoc,
	CreateObjectType,
	ObjectFeatures,
	GeometryType,
	ObjectFactory,
	ObjectDimensions,
	CanvasFontFamily,
	CanvasFontFamilyId,
	// Per-type, per-slot text-style defaults: the registry a canvas resolves an
	// unset text style through, reachable as
	// `CanvasRegistries["objectTextStyleDefaults"]`.
	TextSlotStyle,
	ObjectTextStyleDefaultsRegistry,
	ObjectTextSlotStyleDefaults,
	// Per-type stroke / fill defaults: the registry a canvas resolves an unset
	// stroke, width, dash or fill through, reachable as
	// `CanvasRegistries["objectShapeStyleDefaults"]`.
	ObjectShapeStyleDefaultsRegistry,
	ObjectShapeStyleDefaults,
	ResolvedShapeStyle,
	ExtraConnectPoint,
	VisualLine,
	TextMeasureFont,
} from "@jiscribe/doc";

// Per-canvas registry configuration (plugin-style extensibility / feature-gating).
// Pass a `CanvasConfig` (capability set + view setup) to `<Canvas initialConfig={...}>`;
// its capability subset `CanvasCapabilities` is what the lower-level factory consumes.
// The factory and the built-in object-type descriptor table are exported for advanced/custom
// setups. Plugin declarations (packages/canvas/docs/12-plugin-architecture.md)
// go through `CanvasConfig.plugins`; there is no raw-registry escape hatch.
export type {
	CanvasCapabilities,
	CanvasConfig,
	CanvasRegistries,
} from "./controllers/registries";
export {
	createCanvasRegistries,
	BUILTIN_OBJECT_DEFINITIONS,
} from "./controllers/registries";

// Shape-definition vocabulary for plugin authors (#144 Stage 1, src/plugin).
// A plugin needs only a declaration annotated `ObjectTypeDefinition<TDoc, TState>` — no
// defineObject call; only built-in records use it. Value exports are kept to the minimum
// (ObjectTypes / defineObject) and everything else is a type.
export { defineObject } from "./plugin";
export type {
	CanvasPlugin,
	ObjectTypeDefinition,
	AnyObjectTypeDefinition,
	ObjectDocDefinition,
	CanvasDocPlugin,
} from "./plugin";
export {
	ObjectTypes,
	// The slot id every single-body shape (`features.text: "body"` / `"source"` / `"label"` / `"innerLabel"`)
	// holds, i.e. the key its `state.text` carries. A shape with several slots names
	// its own instead.
	BODY_TEXT_SLOT_ID,
	CANVAS_FONT_FAMILIES,
	resolveTextSlotStyle,
	// The box a text of its own takes — the `text` object's frame, and every label a
	// shape sizes from its content rather than from its box. Laid out as authored, so
	// the box grows sideways with the longest line and breaks only where the author
	// typed a newline; nothing here wraps, and no caller has to reproduce the
	// display-side wrapping to find its height.
	calcTextBlockSize,
	// For shapes deriving a text box's size from its content: measureTextWidth gives the
	// width of one line, calcVisualLineCount the number of lines by reproducing the
	// wrapping of the display-side CSS (pre-wrap + break-word), and calcVisualTextHeight
	// what those lines add up to — which is not the count times the type size once part
	// of the text is drawn larger, or in another font family (RichText).
	calcVisualLineCount,
	calcVisualTextHeight,
	layoutVisualLines,
	measureTextWidth,
	PRECISION,
	SHAPE_STYLE_FALLBACK,
} from "@jiscribe/doc";
export type { ObjectState } from "./states/objects/base/ObjectState";
export type { MetaState } from "./states/objects/base/MetaState";
// A connector as the canvas holds it, for a plugin whose edit moves the ends
// attached to its own shape (a renumbered connect point) in the same transition.
export type { ConnectorState } from "./states/objects/connector/ConnectorState";
export { isConnectorState } from "./states/objects/connector/ConnectorState";
export type { CreateObjectState } from "./states/objects/types/CreateObjectState";
export type {
	ObjectMapperType,
	DocToStateMapper,
	StateToDocMapper,
} from "./states/objects/base/MapperTypes";
export type { ObjectStateValidator } from "./states/registry/ObjectStateValidatorRegistry";
export type {
	ObjectContentResizer,
	ObjectContentResizeContext,
	ResizedAxes,
	ResizeHeldEdge,
} from "./states/registry/ObjectContentResizerRegistry";
export type {
	ObjectBehaviorEntry,
	MoveByDeltaFunction,
	TransformByGroupFunction,
	RotateByGroupFunction,
} from "./controllers/gestures/registry/ObjectBehaviorTypes";
// What an ObjectMenu item and a sidebar row are handed as their `selection`.
export type {
	CanvasSelection,
	ObjectPartRange,
	ObjectPartSelection,
} from "./controllers/selection/CanvasSelection";
export type {
	ObjectMenuSection,
	ObjectMenuSelection,
	ObjectMenuItem,
	BuiltinItem,
	CustomItem,
	BuiltinItemKey,
	ObjectMenuItemProps,
	StyleIntentUpdater,
	OpenReferencePayload,
	OpenReferenceHandler,
} from "./controllers/ui/menu/ObjectMenu/ObjectMenuTypes";
export type {
	PropertyPanelSection,
	PropertyPanelItem,
	PropertyPanelBuiltinItem,
	PropertyPanelBuiltinItemKey,
	PropertyPanelCustomItem,
	PropertyPanelItemProps,
	PropertyPanelSelection,
	PropertyPanelTransformUpdater,
} from "./controllers/ui/menu/PropertyPanel/PropertyPanelTypes";
export type {
	SelectionControlClickEvent,
	SelectionControlContext,
	SelectionControlDefinition,
	SelectionControlDragEvent,
	SelectionControlEvent,
	SelectionControlEventType,
	SelectionControlLayer,
	SelectionControlProps,
	SelectionControlResult,
} from "./controllers/ui/controls/SelectionControlTypes";
export { DEFAULT_SELECTION_CONTROL_EVENTS } from "./controllers/gestures/registry/RegisteredSelectionControl";
export type {
	ObjectPartKindDefinition,
	ObjectPartPlacement,
	ObjectPartPlacementContext,
	ObjectPartPlacementTransform,
} from "./rendering/objects/registry/ObjectPartKindRegistry";
// The `data-part` a text slot's element carries: a shape that draws one hit
// region per slot marks each region with it, which is how a click picks that
// slot and a double click opens it for editing.
export { textSlotPart } from "./rendering/objects/utils/partAddress";
export type { Mods } from "./controllers/gestures/recognizer/GestureRecognizerTypes";
// Where a type places its text slots: the calculators the `"textSlot"` part
// kind takes (`createTextSlotPartKindDefinition({ region | regions })`).
export type {
	ObjectTextRegionCalculator,
	ObjectTextSlotRegionsCalculator,
	TextSlotRegionCalculators,
} from "./controllers/parts/kinds/ObjectTextRegionCalculatorTypes";
export type {
	ObjectTextEditOverflowResolver,
	TextEditOverflow,
} from "./controllers/ui/editors/ObjectTextEditOverflowTypes";
export type {
	ObjectTextMeasurement,
	ObjectTextMeasurer,
} from "./rendering/objects/registry/ObjectTextMeasurerRegistry";
export type {
	ObjectTextEditLineBreaksResolver,
	TextEditLineBreaks,
} from "./controllers/ui/editors/ObjectTextEditLineBreaksTypes";
export type { ObjectOutlineCalculator } from "./rendering/objects/registry/ObjectOutlineRegistry";
export type { ObjectAnchorRegionCalculator } from "./rendering/objects/registry/ObjectAnchorRegionRegistry";
export type {
	ConnectionAnchorSpec,
	ConnectionAnchors,
	ObjectConnectionAnchorsCalculator,
	ObjectConnectionAnchorsDeclaration,
} from "./rendering/objects/registry/ObjectConnectionAnchorsRegistry";
export type { ObjectExtraConnectPointsCalculator } from "./rendering/objects/registry/ObjectExtraConnectPointsRegistry";
export type { ObjectGeometryKeyCalculator } from "./rendering/objects/registry/ObjectGeometryKeyRegistry";
export type { ObjectVisualBoundsCalculator } from "./rendering/objects/registry/ObjectVisualBoundsRegistry";
export type { ObjectLabelBackdropRegion } from "./rendering/objects/registry/ObjectLabelBackdropRegistry";
export type {
	ObjectTransformHandles,
	ObjectTransformHandlesDeclaration,
} from "./controllers/ui/controls/ObjectTransformHandlesRegistry";
export type {
	Stencil,
	StencilIconProps,
} from "./controllers/ui/objects/Stencil";

// ---------------------------------------------------------------------------
// The parts a shape type's UI side is built from. Plugins reach them through
// @jiscribe/canvas-sdk, which names the ones it passes on.
// ---------------------------------------------------------------------------
export { createFrameObject } from "./rendering/objects/base/createFrameObject";
export type {
	FrameShapeProps,
	FrameTextOverlayProps,
	FrameTextOverlayRenderer,
} from "./rendering/objects/base/createFrameObject";
export type { TextEditable } from "./rendering/objects/base/TextOverlay/TextOverlay";

// Container for shapes whose body is not plain text (Markdown and the like). The display
// side and the core editing surface must share one visual contract (line-height / padding /
// placement / color and font resolution), so the container stays in core and only its
// contents are swapped. Use together with createFrameObject's renderTextOverlay.
export { TextOverlayFrame } from "./rendering/objects/base/TextOverlay/TextOverlayFrame";
export type { TextOverlayFrameProps } from "./rendering/objects/base/TextOverlay/TextOverlayFrame";

// The box a `features.text: "label"` caption is painted on in its `labelFill`,
// which createFrameObject draws ahead of the caption: for a type that hand-writes
// its component instead, which draws it itself as it draws the text.
export { LabelTextFill } from "./rendering/objects/base/LabelTextFill";

// Lays content out in that same box off screen and reports its size, for a
// type's textMeasurer (ObjectTypeDefinition) to measure the body it draws itself.
export { measureTextOverlayContent } from "./rendering/objects/base/TextOverlay/measureTextOverlayContent";

// For shapes that keep plain-text bodies but vary typography per slot (a record's title
// band, say). Pass the props from renderTextOverlay straight through and override only
// what needs to change.
export { TextOverlay } from "./rendering/objects/base/TextOverlay/TextOverlay";

// Only for a type that draws its own component instead of going through
// createFrameObject (which resolves this already): the per-canvas registry of
// text-style defaults, keyed by type and slot id. Resolve the slot through it
// before handing its fields to
// TextOverlay, or the drawn text and the editing surface — which always resolves —
// disagree wherever the type's defaults differ from TEXT_STYLE_FALLBACK.
export { useObjectTextStyleDefaultsRegistry } from "./rendering/objects/registry/ObjectTextStyleDefaultsRegistryContext";

// The stroke / fill counterpart, for the same kind of type: the per-canvas
// registry of shape-style defaults, keyed by type. Resolve stroke, width, dash
// and fill through it before drawing, or a document that omits one of them draws
// differently from the same shape the editor's factory created.
export { useObjectShapeStyleDefaultsRegistry } from "./rendering/objects/registry/ObjectShapeStyleDefaultsRegistryContext";

// The active theme, for a component that has to read the host's handle
// dimensions (zoom-adjusted geometry).
export { useCanvasTheme } from "./foundation/theme/CanvasThemeContext";

export { createFrameBehavior } from "./controllers/behaviors/base/FrameController";

export { createFrameMapper } from "./states/objects/base/FrameMapper";

// The state-side parts a `geometry: "point"` type's own mapper is assembled from,
// that family being refused by createFrameMapper above (its doc holds no box to
// convert, so it measures its own in `toState` — TextMapper is the worked
// example): the id / type / meta conversion every type shares, and the two
// directions of the transform group.
export { ObjectMapper } from "./states/objects/base/ObjectMapper";
export {
	mapTransformDocToState,
	mapTransformStateToDoc,
} from "./states/objects/base/TransformMapper";

export { createFrameStateValidator } from "./states/objects/utils/createFrameStateValidator";
export type { StateRecord } from "./states/objects/utils/validateStateUtils";

// Reading a shape's own text off its state, for a renderer or a bounds calculator
// that has to branch on whether a slot is empty. The keys of `TextSlots` are the
// authority on the slots a shape has (there is no separate declaration).
// A renderer that draws the text takes readRichTextSlot instead: readTextSlot
// flattens per-range styling away, so drawing from it silently drops the runs.
export {
	readRichTextSlot,
	readTextSlot,
} from "./states/objects/types/TextSlots";
export type { TextSlots } from "./states/objects/types/TextSlots";

// For a type that draws its own group instead of going through createFrameObject
// (the sticky's shadowed paper, say): the same two derivations createFrameObject
// makes internally. `calcTextRegion` answers the box the registered kind places
// the slot in, which is where the in-place editor opens too, so a renderer that
// places text itself must use it or the text jumps on entering edit mode. Both region readers take the type's registered
// `"textSlot"` part kind (`objectPartKind.get(type, TEXT_SLOT_PART_KIND)`).
export {
	calcTextRegion,
	calcTextSlotRegions,
	calcFullTextRegion,
} from "./rendering/objects/utils/calcTextRegion";
export { createSvgTransform } from "./rendering/objects/utils/createSvgTransform";

export { formatPolygonPoints } from "./rendering/objects/utils/formatPolygonPoints";

export { resolveAutoColor } from "./rendering/objects/utils/resolveAutoColor";
export type { AutoColorRole } from "./rendering/objects/utils/resolveAutoColor";

// The paint declarations of a styled shape element, for a type defining its own
// styled parts instead of reusing the sdk's ShapeBody*: interpolating these is
// what puts the color and the opacity beside it on one CSS route (doc 08).
export { fillPaint, strokePaint } from "./rendering/objects/utils/shapePaint";
export type {
	FillPaintProps,
	StrokePaintProps,
} from "./rendering/objects/utils/shapePaint";

// ---------------------------------------------------------------------------
// Phase A: type-specific selection control parts (packages/canvas/docs/12-plugin-architecture.md)
// ---------------------------------------------------------------------------

export { ControlStrategy } from "./controllers/gestures/registry/ControlStrategy";

export { SelectionControlPill } from "./controllers/ui/controls/SelectionControlPill";
export { getResizeCursorForRotation } from "./controllers/ui/utils";

// ---------------------------------------------------------------------------
// ObjectMenu UI kit (packages/canvas/docs/12-plugin-architecture.md)
// ---------------------------------------------------------------------------
// Grammar ObjectMenuHandler resolves for `data-action` under `data-kind="menu"`:
//   - `toggle:{sectionId}`     open/close a section
//   - `set:{property}:{value}` update the selected object's property, committing at once
//   - `command:{commandId}`    run a command
//   - `slider:{property}`      slider (drag previews; dragEnd and a track click commit)
// See packages/canvas/docs/04-gesture-system.md. Plugins should combine the shared parts
// below or call `onStyleIntent`; writing `data-action` directly couples them to internals
// and is discouraged.

export {
	ObjectMenuButton,
	ObjectMenuItemPositioner,
} from "./controllers/ui/menu/ObjectMenu/ObjectMenuStyled";

// A custom item is dropped while a picked part narrows the menu (its kind's
// `styleIntentKinds`), unless it names that kind in `pickedPartKinds`. A command
// button names its command the way the sidebar's do (resolveCommandLabel), with
// the key it answers to on this platform, as the context menu writes it.
export {
	formatShortcut,
	getPlatformShortcuts,
} from "./controllers/commands/CommandUtils";

// The swatch shown on a color menu's toggle button (a filled circle, checkered
// when transparent). Pair it with a dropdown panel of your own swatches when the
// type picks from a palette other than ObjectMenuColorPickerGrid's.
export { ColorPreviewIcon } from "./controllers/ui/icons/ColorPreviewIcon";

export { ObjectMenuDropdownPanel } from "./controllers/ui/menu/ObjectMenu/common/ObjectMenuDropdownPanel";
export { ObjectMenuColorPickerGrid } from "./controllers/ui/menu/ObjectMenu/common/ObjectMenuColorPickerGrid";
export { ObjectMenuSlider } from "./controllers/ui/menu/ObjectMenu/common/ObjectMenuSlider";

export { useSubmenuPosition } from "./controllers/ui/menu/ObjectMenu/hooks/useSubmenuPosition";
export type { SubmenuPlacement } from "./controllers/ui/menu/ObjectMenu/hooks/useSubmenuPosition";

// The current value a row of either surface states (packages/canvas/docs/10-style-properties.md).
// `useSelectionStyle(name)` answers what the whole selection says about one style
// property — the value of exactly the objects a write of the same name would
// reach, so a row cannot disagree with its own write. A core name ("fill",
// "fontSize") comes back typed; a kind a type declares for itself comes
// back `unknown` under that name alone, the engine not knowing what the
// declaration holds, so a row of the declaring type passes its table instead —
// `useSelectionStyle(CONTAINER_STYLE_ENTRIES, "headerFill")` — and the answer is typed
// from the declaration. The helpers fold the three cases into something
// drawable, and SHAPE_STYLE_FALLBACK is the last resort a row shows when nothing
// the selection reaches carries the property at all.
//
// A row writes through the mirror of that read: `onStyleIntent(intent, commit)`
// (StyleIntentUpdater), where a core name goes as its typed intent
// (`{ kind: "fill", color }`) and a type's own kind as `{ kind, value }`, the
// value either typed as the declaration holds it or left as the transport
// string. `toStyleIntent(property, value)` is there for a widget that holds a
// name and a string from the DOM instead.
export { useSelectionStyle } from "./controllers/ui/menu/SelectionStyleReaderContext";
export type {
	CoreStyleIntent,
	CoreStyleIntentKind,
	ExtraStyleIntent,
	StyleIntent,
} from "./controllers/style/StyleIntent";
export { toStyleIntent } from "./controllers/style/intent/toStyleIntent";
export type { SelectionValue } from "./controllers/style/SelectionValue";
export {
	isMixedSelectionValue,
	selectionMixedValues,
	selectionValueOr,
	selectionValueOrFirst,
} from "./controllers/style/SelectionValue";

// What a type declares about its own styles (packages/canvas/docs/10-style-properties.md).
// A type's table is `ObjectTypeDefinition.styleEntries`: one `{ apply, read }` pair per
// intent kind, composed onto the ones its `features` derive — and a kind
// declared there replaces the derived one, which is how a type whose storage
// differs from the core guess (a table whose fill lives on its cells) says where
// the edit lands. `declaredFieldEntry(path, valueType)` is the entry for a
// field of the type's own, dots being a path into a nested object;
// `objectFieldEntry` / `textSlotFieldEntry` / `runOrTextSlotEntry` are the ones
// the engine builds its own entries from, for a type replacing a derived kind. A declared table is a `DeclaredStyleTable`:
// every entry states the fields it writes (`[]` for nothing the doc stores), and
// one stating none, or a field the type's doc cannot hold (`extraKeys`), is
// refused at registration. Which slots a text write reaches is not the table's
// to say but the picked part kind's (`ObjectPartKindDefinition.textSlotIds`):
// `resolveTextSlotIds(object, pick, ctx)` is that answer, for an entry of the type's
// own that writes into the slots a pick reaches (a table's cell fill), and
// `TEXT_STYLE_INTENT_KINDS` the kinds a part reaching text lists in its
// `styleIntentKinds`.
export { declaredFieldEntry } from "./controllers/style/entries/declaredFieldEntry";
export { objectFieldEntry } from "./controllers/style/entries/objectFieldEntry";
export { runOrTextSlotEntry } from "./controllers/style/entries/runOrTextSlotEntry";
export { textSlotFieldEntry } from "./controllers/style/entries/textSlotFieldEntry";
export { resolveTextSlotIds } from "./controllers/style/entries/utils/resolveTextSlotIds";
export { TEXT_STYLE_INTENT_KINDS } from "./controllers/style/StyleIntent";
export type { StyleValueType } from "./controllers/style/intent/coerceStyleValue";
export type {
	DeclaredStyleEntry,
	DeclaredStyleTable,
	StyleContext,
	StyleEntry,
	StyleTable,
} from "./controllers/style/StyleEntry";

// ---------------------------------------------------------------------------
// Properties sidebar UI kit (packages/canvas/docs/12-plugin-architecture.md)
// ---------------------------------------------------------------------------
// A type declares its sidebar sections in `propertyPanel`, and a row it draws
// itself is a `{ type: "custom"; id; component }` item among the built-in ones.
// The component is handed PropertyPanelItemProps and nothing else: the selection
// and the objects it names, plus `onStyleIntent` for a style property and
// `onTransformUpdate` for one of the frame's five numbers. Build the row out of
// the widgets below so it lines up with the built-in ones — PropertyRow supplies
// the label column every row shares, except PropertyCheckbox, which is a row of
// its own from the section's left edge. The widgets that write do it either through
// the callback (PropertyColorField) or through the same `data-action` grammar the
// ObjectMenu uses (PropertySegmentedControl / PropertyCheckbox); writing
// `data-action` by hand is discouraged for the same reason as there.
// Custom rows are dropped while a picked part narrows the sidebar (its kind's
// `styleIntentKinds`), unless the row names that kind in `pickedPartKinds`.
// A section may also carry `isShown`, asked about the selection
// (PropertyPanelSelection) for each selected type before the types' sections are
// merged, so a section one of them turns down is not drawn: a section whose every
// row would return null uses it to take its heading away with them.

// The sections a type omitting `propertyPanel` is registered with, for a
// declaration that only adds to them.
export { createDefaultPropertyPanel } from "./controllers/ui/menu/PropertyPanel/utils/createDefaultPropertyPanel";
export { PropertyRow } from "./controllers/ui/menu/PropertyPanel/common/PropertyRow";
export { PropertyNumberField } from "./controllers/ui/menu/PropertyPanel/common/PropertyNumberField";
export type { PropertyNumberUpdater } from "./controllers/ui/menu/PropertyPanel/common/PropertyNumberField";
export { PropertyColorField } from "./controllers/ui/menu/PropertyPanel/common/PropertyColorField";
export { PropertyDropdownField } from "./controllers/ui/menu/PropertyPanel/common/PropertyDropdownField";
export { PropertySegmentedControl } from "./controllers/ui/menu/PropertyPanel/common/PropertySegmentedControl";
export type { PropertySegmentedOption } from "./controllers/ui/menu/PropertyPanel/common/PropertySegmentedControl";
export { PropertyCheckbox } from "./controllers/ui/menu/PropertyPanel/common/PropertyCheckbox";
// Command buttons, the way the Arrange section draws stacking order: a button
// per command, named by its label (resolveCommandLabel), run through
// `data-action={commandAction(id)}`, two to a row inside the grid.
export {
	PropertyCommandButton,
	PropertyCommandGrid,
} from "./controllers/ui/menu/PropertyPanel/common/PropertyControlsStyled";
export { resolveCommandLabel } from "./controllers/commands/CommandUtils";

// The `data-action` grammar the menu targets are read by (command: / toggle: /
// set: / slider:). Build the strings with these rather than spelling the
// prefixes, so a plugin's buttons and the core's are read by the same rule.
export {
	commandAction,
	setAction,
	sliderAction,
	toggleAction,
} from "./controllers/gestures/handlers/menu/utils/menuActions";

export { useCanvasMessages } from "./foundation/i18n/CanvasMessagesContext";
export { useCanvasLocale } from "./foundation/i18n/CanvasLocaleContext";
export {
	resolveLocaleMessages,
	resolveLocalizedLabel,
} from "./foundation/i18n/resolveLocaleMessages";
export type { LocaleMessages } from "./foundation/i18n/resolveLocaleMessages";

// Re-exported as `canvasThemeCssVars` because `theme` alone is too generic a name.
// The value is the `--jiscribe-*` CSS variables plus a dark-theme fallback
// (see foundation/theme/CanvasTheme.ts).
export { theme as canvasThemeCssVars } from "./foundation/theme/themeTokens";

// The selection outline's stroke width in screen px, for a plugin control drawn
// against that outline and meant to read as the same weight of line: divide it
// by the control's `zoom`, as the outline does.
export { SELECTION_OUTLINE_WIDTH } from "./controllers/ui/feedback/utils/selectionOutline";

// How much thicker a handle's stroke is drawn while its part is selected, so a
// plugin's own pick handle thickens by the same factor as the canvas's pills.
export { SELECTED_HANDLE_STROKE_SCALE } from "./controllers/ui/utils/selectedHandleStrokeScale";

// The scrollbar the canvas's own scrollable panels wear (the text editor, the shortcut
// help). A plugin panel that scrolls has no other way to match them, and a default
// browser scrollbar next to a custom one is exactly the kind of seam a plugin should not
// be introducing.
export {
	SCROLLBAR_WIDTH,
	scrollbarStyles,
} from "./foundation/theme/themeScrollbarStyles";

// What a plugin's own commands are written against (`CanvasPlugin.commands`).
// A command is a pure state transition, so its two parameter types come along:
// the controller state it reads and returns, and the registry bundle it resolves
// per-type declarations through.
export type {
	Command,
	ExecutableCommand,
	KeyBinding,
	PlatformKeyBindings,
} from "./controllers/commands/CommandTypes";
export type {
	CanvasControllerState,
	CanvasDrag,
	CanvasDragDetail,
	CanvasMode,
	DragRect,
	TextEditDraft,
} from "./controllers/CanvasTypes";
// A command that edits the document says so itself: the reducer records history
// and raises a save off `commitVersion`, and the COMMAND path does not advance it.
export { commitEdit } from "./controllers/utils/commitEdit";
// A command that renumbers an object's connect points carries the connectors on
// them along by the same rule a part kind's `delete` answers with
// (`connectPointRemap`), which core applies through this.
export { remapConnectorEnds } from "./controllers/utils/remapConnectorEnds";
// The `"textSlot"` kind core registers for a type holding text, for a type
// declaring it itself to place its slots (`region` / `regions`) or to add what
// core cannot derive (a range that is not a slice of the slot order, a Delete):
// spread the definition and add to it.
export { createTextSlotPartKindDefinition } from "./controllers/parts/kinds/textSlotPartKind";
export { isTextSlotPart } from "./controllers/selection/readers/isTextSlotPart";
export { TEXT_SLOT_PART_KIND } from "./rendering/objects/registry/ObjectPartKindRegistry";
export { collectObjectPartIds } from "./controllers/selection/readers/collectObjectPartIds";
export { readActivePartFocusId } from "./controllers/selection/readers/readActivePartFocusId";
export { getSelectedConnectorId } from "./controllers/selection/readers/getSelectedConnectorId";
export type { ICanvasRegistries } from "./controllers/registries/ICanvasRegistries";
// What a type's `settleSteps` (ObjectTypeDefinition) are written against: the
// step, the kind it runs among, and what it receives beside the state.
export type {
	SettleContext,
	SettleStep,
} from "./controllers/settle/SettleStepTypes";
export { SETTLE_KINDS } from "./controllers/settle/settleKinds";
export type { SettleKind } from "./controllers/settle/settleKinds";
