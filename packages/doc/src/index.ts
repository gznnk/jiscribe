// The stable API of @jiscribe/doc — parsing, validating, and programmatically
// building and editing a CanvasDoc. The whole package is headless
// (UI-independent), so nothing here carries a React / @emotion dependency.
//
// The root entry of @jiscribe/canvas exports Canvas (a React component), so importing
// it pulls in react / @emotion / katex. Node-side consumers that only work with the
// doc model — the VSCode extension's DiagnosticProvider, the MCP server, Function
// Calling handlers — take this package instead, keeping those UI dependencies out of
// their bundle.
//
// The doc-ops are definition-driven: `createDocOps({ presetDefinitions?, plugins? })`
// resolves the same ObjectDocDefinition set as the parser. `create` is the factory prefix
// (as in createCanvasParser) — the DocOps it returns covers the whole edit vocabulary, not
// only creation: building (`addObject` / `connect`) and reworking what is already there
// (delete / move / resize / rotate / reshape / restack / style / retext / re-route /
// align / group) handle built-in and plugin types uniformly, following each type's
// `features`. Reading is covered too: `get` / `list` / `find` ops answer what is in the
// doc without handing back the whole of it.
// They take already-typed params (no zod; tool-input validation is the
// adapter's responsibility) and reuse the same ObjectFactory as the canvas, producing
// correct ObjectDocs down to the style defaults. Every editing op mutates the doc in place
// and checks its arguments first, so a call that throws leaves the doc untouched.
//
// e.g. `import { createCanvasParser, createDocOps } from "@jiscribe/doc";`
export type { CanvasDoc } from "./model/canvas/CanvasDoc";
// The document's display declaration (padding + how to frame the view on open +
// whether panning is walled in). `resolveViewPadding` is what every consumer of
// the padding shares, so the "each side defaults to 0" rule is applied in exactly
// one place.
export type {
	ViewDoc,
	ViewOpenMode,
	ViewScrollMode,
	ViewPaddingDoc,
	ResolvedViewPadding,
} from "./model/canvas/ViewDoc";
export { isViewOpenMode, isViewScrollMode } from "./model/canvas/ViewDoc";
export { resolveViewPadding } from "./rules/view/resolveViewPadding";
export type { ObjectDoc } from "./model/objects/base/ObjectDoc";
// The note a document or an object carries (`meta`), which nothing is drawn from.
export type { MetaDoc } from "./model/objects/base/MetaDoc";
// An object of a type the reader does not know, which the parser, the doc-ops and
// the canvas all keep in place and write back as it was.
export type { OpaqueObjectDoc } from "./model/objects/base/OpaqueObjectDoc";
export type { ObjectType } from "./model/objects/types/ObjectType";
export type { ObjectFeatures } from "./model/objects/types/ObjectFeatures";
// The one reading of ObjectFeatures.transform (three flags: resize, turnAndFlip,
// aspectLock), the TransformDoc field names they carry, and the per-type checks of a
// frame never resized (kept its size in a group resize) and never turned (a
// selection and a group holding one are refused a turn).
export type { TransformFeatures } from "./model/objects/types/TransformFeatures";
// A value that may be a frame (a canvas state, a connector end's owner), read as the
// TransformedFrame geometry is computed with: unturned for a type without turnAndFlip.
export { readTransformedFrame } from "./rules/geometry/readTransformedFrame";
export {
	collectTransformKeys,
	isUnresizableFrame,
	isUnturnableFrame,
	readTransformFeatures,
} from "./model/objects/types/TransformFeatures";
// What a walk over a document's object tree descends into: the children of an object
// whose type declares them (ObjectFeatures.children), never an opaque object's.
export { readChildren } from "./rules/tree/readChildren";
// The flow: a column stacking its children top to bottom, whose height and whose
// children's places a reader works out (layoutFlows) rather than reads from the file.
// isFlowDoc, isPlacedByParent, isFittedToFlowWidth, isFlowChildType and
// listFlowDecidedFields answer, without a type table, which objects a flow may hold and
// which objects and fields that working-out rewrites.
export type { FlowDoc } from "./model/objects/primitives/FlowDoc";
export {
	calcFlowMinWidth,
	FLOW_CREATED_WIDTH,
	FLOW_DEFAULT_GAP,
	FLOW_DEFAULT_PADDING,
	FLOW_EMPTY_CONTENT_HEIGHT,
	FLOW_MIN_INNER_WIDTH,
	FLOW_MIN_WIDTH,
} from "./model/objects/primitives/FlowDoc";
export { layoutFlows } from "./rules/flow/layoutFlows";
// The figure: a region a flow holds directly, whose place and width the flow decides
// and whose height is the document's, holding shapes placed freely inside it.
export type { FigureDoc } from "./model/objects/primitives/FigureDoc";
export {
	FIGURE_CREATED_HEIGHT,
	FIGURE_MIN_HEIGHT,
} from "./model/objects/primitives/FigureDoc";
export {
	isFigureDoc,
	isFittedToFlowWidth,
	isFlowChildType,
	isFlowDoc,
	isPlacedByParent,
	listFlowDecidedFields,
} from "./rules/flow/flowPlacement";
export type { CreateObjectType } from "./model/objects/types/CreateObjectType";
// The field names each style group owns, tied to its Doc type so a field added to the
// group cannot be left out. Consumers that enumerate style properties of their own —
// the AI schema generator's property table is the one outside this package — build
// their lists from these rather than spelling the names again.
export {
	DEFAULT_FILL,
	DEFAULT_FILL_OPACITY,
	FILL_STYLE_KEYS,
} from "./model/objects/base/FillStyleDoc";
export {
	DEFAULT_STROKE_OPACITY,
	DEFAULT_STROKE_WIDTH,
	STROKE_STYLE_KEYS,
	STROKE_WIDTH_MIN,
} from "./model/objects/base/StrokeStyleDoc";
// The bounds the paint fields are held to and the color that follows the theme, for
// schemas stated outside this package (the JSON schema generator, the AI tool
// declarations) to read rather than restate.
export { OPACITY_MAX, OPACITY_MIN } from "./model/objects/utils/opacity";
export { AUTO_COLOR } from "./model/objects/utils/autoColor";
export { RADIUS_STYLE_KEYS } from "./model/objects/base/RadiusStyleDoc";
export {
	ARROW_OUTLINE_THINNING_SCALE,
	ARROW_SCALE_MAX,
	ARROW_SCALE_MIN,
	ARROW_STYLE_KEYS,
	DEFAULT_ARROW_SCALE,
} from "./model/objects/base/ArrowStyleDoc";
export type { ArrowType } from "./model/objects/types/ArrowType";
export { ArrowTypes } from "./model/objects/types/ArrowType";
// Where a connector end attaches: the owner it names and the anchor on it. A
// plugin that renumbers its own connect points rewrites these ends.
export type {
	AnchorSpec,
	ConnectPointId,
	EndpointRef,
	OwnedEndpointRef,
} from "./model/objects/types/EndpointRef";
export {
	ConnectPointIds,
	isOwnedEndpointRef,
} from "./model/objects/types/EndpointRef";
export type { ConnectorRouting } from "./model/objects/types/ConnectorRouting";
export { ConnectorRoutings } from "./model/objects/types/ConnectorRouting";
export type { TextLayout } from "./model/objects/types/text/TextLayout";
export { TextLayouts } from "./model/objects/types/text/TextLayout";
export { TRANSFORM_STYLE_KEYS } from "./model/objects/base/TransformDoc";
// A text slot is the unit of text in both layers, so a type that spells out its
// own slots (features.text: "slots") declares them with this in its Doc and reuses
// the very same values in its State.
export type {
	TextSlot,
	TextSlotContent,
	TextSlotStyle,
} from "./model/objects/types/text/TextSlot";
export {
	isTextRows,
	isTextSlot,
	TEXT_BLOCK_STYLE_KEYS,
	TEXT_SLOT_STYLE_KEYS,
} from "./model/objects/types/text/TextSlot";
export { resolveTextSlotStyle } from "./rules/text/style/resolveTextSlotStyle";
// What a single-body doc carries on the object itself rather than in its slot:
// where the one body is placed against the shape. The schema generator lists
// these beside the slot's own keys.
export { TEXT_BODY_KEYS } from "./model/objects/base/TextStyleDoc";
// The narrower single-body doc forms: one for a type that renders its text from a
// source language of its own (features.text: "source"), and the caption sized from
// itself: the form both caption types share (features.text: "innerLabel" is it
// alone), and a `"label"` one with the fields it carries beyond its slot's styling.
export type {
	InnerLabelTextStyleDoc,
	LabelTextStyleDoc,
	SourceTextStyleDoc,
} from "./model/objects/base/TextStyleDoc";
export { LABEL_TEXT_KEYS } from "./model/objects/base/TextStyleDoc";
export type { TextVerticalBasis } from "./model/objects/types/text/TextVerticalBasis";
export {
	isTextVerticalBasis,
	TextVerticalBases,
} from "./model/objects/types/text/TextVerticalBasis";
// The typography a body of text is drawn with: what a slot sets for all of it,
// and what a run of it may carry on its own.
export type { TextBaseStyle } from "./model/objects/types/text/TextBaseStyle";
export { TEXT_BASE_STYLE_KEYS } from "./model/objects/types/text/TextBaseStyle";
export type { TextEmphasisStyle } from "./model/objects/types/text/TextEmphasisStyle";
export { TEXT_EMPHASIS_STYLE_KEYS } from "./model/objects/types/text/TextEmphasisStyle";
export type { InlineTextStyle } from "./model/objects/types/text/InlineTextStyle";
export { TEXT_INLINE_STYLE_KEYS } from "./model/objects/types/text/InlineTextStyle";
// One body of a slot's text: the plain string it is until part of it is styled on
// its own, and the runs it is written as once it is.
export type { RichText, TextRun } from "./model/objects/types/text/RichText";
export type {
	RichTextMatch,
	RichTextMatchStyling,
} from "./rules/text/rich/richText";
export { isRichText, isTextRun } from "./model/objects/types/text/RichText";
export {
	clearInlineStyleFromRuns,
	isEmptyRichText,
	normalizeRichText,
	remapRichText,
	richTextToPlain,
	sliceRichText,
	styleRichTextMatches,
	styleRichTextRange,
} from "./rules/text/rich/richText";
// Which of those a type's text actually accepts, whether the emphasis half is
// among them, whether it is a plain string alone, and whether it holds one body at all: the questions every side
// asking about `features.text` goes through, so what a shape may be styled with
// cannot drift from what its doc may hold.
export type { TextType } from "./model/objects/types/text/TextType";
export {
	acceptsTextEmphasisStyle,
	hasLabelFill,
	isCaptionText,
	isPlainText,
	isSingleBodyText,
	textStyleKeysOf,
} from "./model/objects/types/text/TextType";
export type { ObjectDocDefinition } from "./plugin/ObjectDocDefinition";
// The box declaration a doc definition carries, for the types whose geometry does
// not settle their box: a plugin author annotating one needs the shape of it.
export type { ObjectDocBoundsCalculator } from "./plugin/ObjectDocBounds";
// Where the core hangs a `features.text: "label"` type's caption when its UI
// definition does not place it itself, and the drawn extent that gives. The
// creation typography the types spread into their defaults.
export {
	calcLabelTextRegion,
	calcLabelTextVisualBounds,
	LABEL_TEXT_GAP,
} from "./rules/text/label/calcLabelTextRegion";
export { calcLabelTextBoxSize } from "./rules/text/label/calcLabelTextBoxSize";
export { LABEL_TEXT_STYLE_DEFAULTS } from "./rules/text/label/labelTextStyleDefaults";
// The text-region declaration a doc definition carries, and the answer most types
// give: the whole box.
export type { ObjectDocTextRegionCalculator } from "./plugin/ObjectDocTextRegion";
export { calcFullBoxTextRegion } from "./rules/text/block/calcFullBoxTextRegion";
// The silhouette and the anchor band a doc definition carries, for a type whose
// outline is not its box: a plugin author implementing one needs the shape of it.
export type { ObjectDocOutlineCalculator } from "./plugin/ObjectDocOutline";
export type { ObjectDocAnchorRegionCalculator } from "./plugin/ObjectDocAnchorRegion";
// The overflow declaration a doc definition carries, for a type that lays some of
// its content out by a rule of its own: a plugin author implementing one needs the
// shape of it.
export type { ObjectDocOverflowDiagnoser } from "./plugin/ObjectDocOverflow";
// Whether a type may leave `height` out of the document: the schema generator
// relaxes the field for exactly these types, and the doc-ops refuse to switch any
// other.
export { supportsAutoHeight } from "./rules/text/block/supportsAutoHeight";
export type { AutoHeightDeclaration } from "./rules/text/block/supportsAutoHeight";
// The rule a point-geometry type is held to: it has to declare as `bounds` the
// box its doc does not store. Read by the plugin testing kit and by the headless
// diagnostics.
export { isMissingBounds } from "./rules/geometry/isMissingBounds";
export type { BoundsDeclaration } from "./rules/geometry/isMissingBounds";
// Which connect point ids a connector end may name on an object: what the doc-ops
// hold a write to, and what the headless diagnostics hold a stored end to.
export { listConnectPointIds } from "./rules/connector/listConnectPointIds";
export type { ConnectPointDeclaration } from "./rules/connector/listConnectPointIds";
// The per-slot text-style defaults a `text: "slots"` type declares on its doc
// definition (`ObjectDocDefinition.textSlotStyleDefaults`).
export type { ObjectTextSlotStyleDefaults } from "./plugin/ObjectTextSlotStyleDefaults";
export { readTextSlotStyleDefaults } from "./rules/text/style/textSlotStyleDefaults";
// The stroke / fill defaults a type declares through its creation defaults, and
// what one shape's style resolves to once type and last resort are folded in.
export { extractShapeStyleDefaults } from "./rules/style/extractShapeStyleDefaults";
export type { ObjectShapeStyleDefaults } from "./rules/style/shapeStyleFallback";
export type { ResolvedShapeStyle } from "./rules/style/shapeStyleFallback";
export type { CanvasDocPlugin } from "./plugin/CanvasDocPlugin";
export type { ObjectDocValidator } from "./plugin/ObjectDocValidator";
export type { SemanticDiagnostic } from "./model/types/SemanticDiagnostic";
export {
	isSemanticError,
	isSemanticWarning,
} from "./model/types/SemanticDiagnostic";
export type { CanvasParser, CanvasParseResult } from "./parse";
export { createCanvasParser } from "./parse";
export { builtinObjectDocDefinitions } from "./definitions/builtin/builtinObjectDocDefinitions";
export {
	batchItemError,
	createDocOps,
	DocOperationError,
	FLOW_OUTLINE_TEXT_LENGTH,
	FlowOrderKeptError,
	TextKeptInOwnFieldsError,
	type AddObjectEntry,
	type AddObjectParams,
	type AddObjectsToGroupResult,
	type AlignEdge,
	type AnchorHandleId,
	ConnectorRouteKeptReasons,
	type ConnectorRouteKeptReason,
	type ConnectParams,
	type DeleteObjectsResult,
	type DistributeAxis,
	type DocOps,
	type GetZOrderResult,
	type GroupObjectsResult,
	type EdgeAnchorHandle,
	type EdgeAnchorSide,
	type FlowChildSummary,
	type InlineTextStyleParams,
	LAYERED_LAYOUT_DEFAULTS,
	LayoutDirections,
	type LayoutDirection,
	type LayoutObjectsParams,
	type LayoutObjectsResult,
	type ObjectFilter,
	type ObjectSummary,
	type ObjectTypeSummary,
	type Point,
	type Rect,
	type RemappedConnectorEnd,
	type RemoveObjectsFromGroupResult,
	type ResizeObjectEntry,
	type ResizeObjectParams,
	type RouteConnectorsResult,
	type SetHeightModeParams,
	type SetInlineTextStyleEntry,
	type SetPointsEntry,
	type SetPositionEntry,
	type SetPositionParams,
	type SetRotationResult,
	type SetStyleResult,
	type SetMetaParams,
	type SetViewParams,
	type SetTextEntry,
	type StyleParams,
	type UpdateConnectorEntry,
	type UpdateConnectorParams,
	type ZOrderPlacement,
} from "./ops";
// The one rule for a path a doc stores (an image `src`): relative to the `.jis`
// file's directory and inside it. Every host resolving such a path splits it here.
export { splitDocRelativePath } from "./file/docRelativePath";
// The files an image `src` may name, and which a document names at all. Hosts
// serving image bytes read the MIME type here rather than keeping a list each.
export { resolveDocImageMimeType } from "./file/docImageMimeType";
export { collectDocImageSources } from "./ops/query";
