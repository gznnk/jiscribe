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
export type {
	CanvasExportIdsRegion,
	CanvasExportOptions,
	CanvasExportRegion,
	CanvasPngExportOptions,
} from "./controllers/utils/resolveExportOptions";
export type { CanvasExportImagePayload } from "./controllers/hooks/useExportDialog";
// The image side of a host integration: `<Canvas resolveImage>` reads the bytes
// of the file an `image` object names, and the rendering layer reads what came
// of it through the lookup (a shape component cannot await).
export type { ResolveImage } from "./controllers/hooks/useDocImages";
export type { TextSlotMeasurement } from "./controllers/utils/measureTextSlot";
export type { ObjectOverlap } from "./controllers/utils/findObjectOverlaps";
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
export type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
// A UI consumer reads `view` to decide whether to pass settings of its own
// (`initialConfig.viewport` overrules `view.open`, `initialConfig.scrollBounds`
// overrules `view.scroll`), so the types belong here alongside CanvasDoc rather
// than only on the headless entry.
export type {
	ViewDoc,
	ViewOpenMode,
	ViewScrollMode,
	ViewPaddingDoc,
} from "@jiscribe/doc/model/canvas/ViewDoc";
// Headless parse/build API. `createCanvasParser` and the doc-ops live on the
// `./doc` entry (UI-free); the root carries only the result types, so a UI consumer
// can type a parse result without importing the parser factory itself.
export type { SemanticDiagnostic } from "@jiscribe/doc/model/types/SemanticDiagnostic";
export type { CanvasParseResult, CanvasParser } from "@jiscribe/doc/parse";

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
export { ObjectTypes } from "@jiscribe/doc/model/objects/types/ObjectType";
export type { ObjectType } from "@jiscribe/doc/model/objects/types/ObjectType";
export type { ObjectDoc } from "@jiscribe/doc/model/objects/base/ObjectDoc";
export type { MetaDoc } from "@jiscribe/doc/model/objects/base/MetaDoc";
export type { ObjectState } from "./states/objects/base/ObjectState";
export type { MetaState } from "./states/objects/base/MetaState";
// A connector as the canvas holds it, for a plugin whose edit moves the ends
// attached to its own shape (a renumbered connect point) in the same transition.
export type { ConnectorState } from "./states/objects/connector/ConnectorState";
export { isConnectorState } from "./states/objects/connector/ConnectorState";
export type { CreateObjectType } from "@jiscribe/doc/model/objects/types/CreateObjectType";
export type { CreateObjectState } from "./states/objects/types/CreateObjectState";
export type { ObjectFeatures } from "@jiscribe/doc/model/objects/types/ObjectFeatures";
export type { GeometryType } from "@jiscribe/doc/model/objects/types/GeometryType";
export type {
	ObjectFactory,
	ObjectDimensions,
} from "@jiscribe/doc/plugin/ObjectFactory";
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
// The slot id every single-body shape (`features.text: "body"` / `"source"` / `"label"` / `"innerLabel"`)
// holds, i.e. the key its `state.text` carries. A shape with several slots names
// its own instead.
export { BODY_TEXT_SLOT_ID } from "@jiscribe/doc/model/objects/types/text/TextSlot";
export { CANVAS_FONT_FAMILIES } from "@jiscribe/doc/model/objects/types/text/CanvasFontFamily";
export type {
	CanvasFontFamily,
	CanvasFontFamilyId,
} from "@jiscribe/doc/model/objects/types/text/CanvasFontFamily";
// Where a type places its text slots: the calculators the `"textSlot"` part
// kind takes (`createTextSlotPartKindDefinition({ region | regions })`).
export type {
	ObjectTextRegionCalculator,
	ObjectTextSlotRegionsCalculator,
	TextSlotRegionCalculators,
} from "./controllers/selection/partKinds/ObjectTextRegionCalculatorTypes";
// Per-type, per-slot text-style defaults: the registry a canvas resolves an
// unset text style through, reachable as
// `CanvasRegistries["objectTextStyleDefaults"]`.
export type { TextSlotStyle } from "@jiscribe/doc/model/objects/types/text/TextSlot";
export { resolveTextSlotStyle } from "@jiscribe/doc/rules/text/style/resolveTextSlotStyle";
export type { ObjectTextStyleDefaultsRegistry } from "@jiscribe/doc/registries/ObjectTextStyleDefaultsRegistry";
export type { ObjectTextSlotStyleDefaults } from "@jiscribe/doc/plugin/ObjectTextSlotStyleDefaults";
// Per-type stroke / fill defaults: the registry a canvas resolves an unset
// stroke, width, dash or fill through, reachable as
// `CanvasRegistries["objectShapeStyleDefaults"]`.
export type { ObjectShapeStyleDefaultsRegistry } from "@jiscribe/doc/registries/ObjectShapeStyleDefaultsRegistry";
export type {
	ObjectShapeStyleDefaults,
	ResolvedShapeStyle,
} from "@jiscribe/doc/rules/style/shapeStyleFallback";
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
export type { ExtraConnectPoint } from "@jiscribe/doc/model/objects/connector/ExtraConnectPoint";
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

// PROTOTYPE (word mode): the page's tools for a `slot` item of the toolbar.
export { WordToolbarContent } from "./controllers/word/ui/WordToolbarContent";
export { WordBackButton } from "./controllers/word/ui/WordBackButton";
export { OpenReferenceIcon as WordOpenFigureIcon } from "./controllers/ui/icons/OpenReferenceIcon";
