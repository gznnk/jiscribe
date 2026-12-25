// The API of @jiscribe/doc — parsing, validating, and programmatically building
// and editing a CanvasDoc, and reading and writing the one a .jis.png / .jis.svg
// carries. Everything but the testing kit (./testing) is taken from here; there
// are no deeper entries. The whole package is headless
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
export { isObjectId } from "./model/objects/utils/isObjectId";
// The note a document or an object carries (`meta`), which nothing is drawn from.
export type { MetaDoc } from "./model/objects/base/MetaDoc";
// An object of a type the reader does not know, which the parser, the doc-ops and
// the canvas all keep in place and write back as it was.
export type { OpaqueObjectDoc } from "./model/objects/base/OpaqueObjectDoc";
export type { ObjectType } from "./model/objects/types/ObjectType";
export type { ObjectFeatures } from "./model/objects/types/ObjectFeatures";
// The one reading of ObjectFeatures.transform (two flags: turnAndFlip, aspectLock),
// the TransformDoc field names they carry, and the per-type check of a type never
// turned (a selection and a group holding one are refused a turn).
export type { TransformFeatures } from "./model/objects/types/TransformFeatures";
export {
	collectTransformKeys,
	isUnturnableFrame,
	readTransformFeatures,
} from "./model/objects/types/TransformFeatures";
// What a walk over a document's object tree descends into: the children of an object
// whose type declares them (ObjectFeatures.children), never an opaque object's.
export { readChildren } from "./rules/tree/readChildren";
// A file is a set of documents: its own, and the one each nested canvas holds
// (ObjectFeatures.nestedDoc), which no walk over the object tree descends into.
// What works on a document works on one of them at a time; what spans the file
// (ids, queries, the host's enumerations) lists them all.
export { readNestedDoc } from "./rules/tree/readNestedDoc";
export { readFileDocuments } from "./rules/tree/readFileDocuments";
export type { FileDocument } from "./rules/tree/readFileDocuments";
// Copying a nested canvas: its document with fresh ids, connector ends following.
export { reissueNestedDocIds } from "./rules/tree/reissueNestedDocIds";
// Where a nested canvas's document is drawn in its frame.
export { calcNestedCanvasFit } from "./rules/geometry/calcNestedCanvasFit";
export type { NestedCanvasFit } from "./rules/geometry/calcNestedCanvasFit";
// A page document: a file whose `root` is one page of paragraphs instead of a
// drawing. What tells the two apart, what a paragraph may be and how each kind of it
// is set, and the numbers and list marks, which are worked out and never stored.
export { isPageDocument } from "./rules/page/isPageDocument";
export { PAGE_PICTURE_REFUSAL } from "./rules/page/pagePictureRefusal";
export { readPage } from "./rules/page/readPage";
export type { PageDoc } from "./model/objects/primitives/PageDoc";
export { PageFeatures } from "./model/objects/primitives/PageDoc";
export { PageOnlyObjectTypes } from "./model/objects/types/ObjectType";
export type {
	ParagraphDoc,
	ParagraphKind,
} from "./model/objects/primitives/ParagraphDoc";
export {
	DEFAULT_PARAGRAPH_KIND,
	isListParagraphKind,
	isParagraphKind,
	MAX_LIST_LEVEL,
	ParagraphFeatures,
	ParagraphKinds,
} from "./model/objects/primitives/ParagraphDoc";
export { PARAGRAPH_TEXT_RUN_KEYS } from "./model/objects/types/text/RichText";
export { PARAGRAPH_LOOKS } from "./rules/text/paragraph/paragraphLooks";
export type { ParagraphLook } from "./rules/text/paragraph/paragraphLooks";
export { calcParagraphSpaceBefore } from "./rules/text/paragraph/calcParagraphSpaceBefore";
export { calcParagraphMarkers } from "./rules/text/paragraph/calcParagraphMarkers";
// The parser's check of a value about to be stored as a nested canvas's `doc`
// outside the parser (a paste, an op).
export { checkNestedDoc } from "./parse/checkNestedDoc";
export type { DocDataParseResult } from "./parse/createCanvasParser";
// Comparing documents as JSON, key order aside: a document read from a file and
// the same document written by the canvas spell an object's keys differently.
export {
	isSameJsonFieldsExcept,
	isSameJsonValue,
} from "./rules/json/isSameJsonValue";
// What changed from one document to another, object by object by id, and taking
// such a change back off a document others may have edited since.
export { diffCanvasDocs } from "./rules/diff/diffCanvasDocs";
export { revertCanvasDocDiff } from "./rules/diff/revertCanvasDocDiff";
export type {
	CanvasDocDiff,
	CanvasDocDiffContainerId,
} from "./rules/diff/diffCanvasDocs";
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
// What only a run carries beside that typography — its marks, a slot having no
// counterpart of them — and the two together, which is a run's whole style.
export type {
	TextRunMarks,
	TextRunStyle,
	TextRunStyleChange,
} from "./model/objects/types/text/TextRunMarks";
export {
	hasValidTextRunStyle,
	isSameTextRunStyle,
	TEXT_RUN_MARK_KEYS,
	TEXT_RUN_STYLE_KEYS,
} from "./model/objects/types/text/TextRunMarks";
export { pickDefinedTextRunStyle } from "./rules/text/style/pickDefinedTextRunStyle";
export { resolveRunFontFamily } from "./rules/text/style/resolveRunFontFamily";
// Which URL a link may open: the check a drawing side asks again before it makes an
// anchor of one, and the form of it a JSON schema can state.
export {
	isTextLinkUrl,
	TEXT_LINK_URL_MAX_LENGTH,
	TEXT_LINK_URL_PATTERN,
} from "./model/objects/types/text/TextLinkUrl";
// Asked before a style is written onto part of a text, by the rules the parser
// judges the document by.
export { findTextRunStyleProblem } from "./validators/fieldGroups/findTextRunStyleProblem";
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
export { readCachedLabelTextBoxSize } from "./rules/text/label/readCachedLabelTextBoxSize";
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
// How far each box moves to align or distribute: the one calculation behind the
// doc ops alignObjects / distributeObjects and the canvas's align commands.
export {
	calcAlignDeltas,
	calcDistributeDeltas,
	isHorizontalAlignEdge,
} from "./rules/geometry/arrangeDeltas";
export type { AlignEdge, DistributeAxis } from "./rules/geometry/arrangeDeltas";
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
export type { CanvasParser, CanvasParseResult, LossyContent } from "./parse";
export {
	collectLossyContent,
	createCanvasParser,
	formatDetailLine,
} from "./parse";
export { builtinObjectDocDefinitions } from "./definitions/builtin/builtinObjectDocDefinitions";
export {
	CanvasOnlyOperationError,
	createDocOps,
	describeCanvasOnlyRefusal,
	DocOperationError,
	TextKeptInOwnFieldsError,
	type AddObjectEntry,
	type AddObjectParams,
	type AddObjectsToGroupResult,
	type AnchorHandleId,
	ConnectorRouteKeptReasons,
	type ConnectorRouteKeptReason,
	type ConnectParams,
	type DeleteObjectsResult,
	type DocOps,
	type GetZOrderResult,
	type GroupObjectsResult,
	type EdgeAnchorHandle,
	type EdgeAnchorSide,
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
	type PolyVertex,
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

// ---------------------------------------------------------------------------
// The document a .jis.png / .jis.svg carries. All of it works on Blob /
// Uint8Array / plain strings only (no DOM) and runs in Node 18+ as well as
// browsers.
// ---------------------------------------------------------------------------
export {
	embedCanvasSourceInPng,
	extractCanvasSourceFromPng,
	PNG_SOURCE_KEYWORD,
} from "./file/pngCanvasSource";
// Synchronous byte-level primitives, for hosts that hold Uint8Array directly
// (e.g. VSCode extension host writing hot-exit backups synchronously).
export { insertPngTextChunk, readPngTextChunk } from "./file/pngChunks";
export {
	extractCanvasSourceFromSvgText,
	replaceCanvasSourceInSvgText,
	SVG_SOURCE_LOCAL_NAME,
	SVG_SOURCE_NS,
} from "./file/svgSourceText";

// ---------------------------------------------------------------------------
// The parts a shape type's doc side is built from. Plugins reach them through
// @jiscribe/canvas-sdk/doc, which names the ones it passes on.
// ---------------------------------------------------------------------------
export { createFrameObjectFactory } from "./definitions/factories/createFrameObjectFactory";

// The point-geometry counterpart: a doc storing a drawn top-left position only, the
// box being measured from the content — by the factory to place the shape, and by the
// type's `contentResizer` to keep it sized in the state layer.
export { createPointObjectFactory } from "./definitions/factories/createPointObjectFactory";
export type { PointObjectSizeCalculator } from "./definitions/factories/createPointObjectFactory";

// What such a type turns its stored corner into a box with, in its
// `ObjectDocDefinition.bounds`: the center the corner puts the measured box at,
// and the guard that reads a coordinate the document left out — or wrote as
// something else — as the origin instead of carrying NaN into the box.
export { calcPointDocCenter } from "./rules/geometry/pointDocDrawnTopLeft";
export { numberOverride } from "./definitions/factories/numberOverride";

// The doc-side parts a point type's own mapper is assembled from, that family
// being refused by the shared one (createFrameMapper) and having to measure its
// box itself: the field names of the style groups its features enable, which is
// the single answer to which names pass between doc and state untouched, and the
// rounding a coordinate or a size written back to a doc goes through.
export { collectStyleKeys } from "./rules/style/collectStyleKeys";
export {
	roundDocCoordinate,
	roundDocSize,
} from "./rules/rounding/roundDocNumbers";

// The bounds+minSize guard every `createDocFromBounds` needs, for shapes that
// cannot use createFrameObjectFactory (center origin, vertex lists).
export {
	calcDrawBounds,
	DEFAULT_MIN_DRAW_SIZE,
} from "./rules/geometry/calcDrawBounds";
export type { DrawBounds } from "./rules/geometry/calcDrawBounds";

export { createFrameDocValidator } from "./definitions/createFrameDocValidator";
export { validateOptionalNumber } from "./validators/fields/fieldValidators";
export {
	// A `text: "slots"` type validates its own slots, and their styling is the
	// same six fields the single-body form has, checked by the same rules.
	validateTextSlotStyleFields,
	// A slot whose content is one body of text validates it with these: the runs
	// it may be styled in, and the styling and marks one run can carry.
	validateRichTextContent,
	validateTextRunStyleFields,
} from "./validators/fieldGroups/validateTextFields";

// The type table the parser checks a document against, for a host that has to
// ask what a type may hold without a document in hand — which is a question
// about the registration, not about any one doc (@jiscribe/doc-tools asks it of
// the shipped set). `createCanvasParser` builds the same table internally.
export { createDocValidatorRegistry } from "./registries/ObjectDocValidatorRegistry";
export type { ObjectDocValidatorRegistry } from "./registries/ObjectDocValidatorRegistry";
// The parser's own check of the names a doc carries, for the same host to hold a
// type's key declaration against a doc without parsing a whole document.
export { validateDocKeys } from "./parse/validateDocKeys";

// The one family an unstyled slot is drawn and measured with, and the default a
// shape is created with. Nothing above can substitute another: only the shipped
// families measure faithfully (CANVAS_FONT_FAMILIES).
export { DEFAULT_FONT_FAMILY } from "./model/objects/types/text/CanvasFontFamily";
// The closed set a document may name, for a doc-side validator or a shape
// choosing its own default.
export { CANVAS_FONT_FAMILIES } from "./model/objects/types/text/CanvasFontFamily";
export type {
	CanvasFontFamily,
	CanvasFontFamilyId,
} from "./model/objects/types/text/CanvasFontFamily";

// What a text style field is drawn with when neither the slot nor the type
// declares one. A host resolving a slot's typography itself — a headless
// measurement is the case in hand — needs the same last resort the drawing uses,
// or it measures at a size nothing is drawn at.
export { TEXT_STYLE_FALLBACK } from "./rules/text/style/textStyleFallback";
// What a connector label is drawn with where the doc sets none, for the same
// headless host measuring a label at the size the canvas draws it.
export { CONNECTOR_LABEL_DEFAULTS } from "./model/objects/connector/ConnectorDoc";

// The stroke / fill counterpart: the last resort ObjectShapeStyleDefaultsRegistry
// resolves to, for a host that shows a shape style with nothing selected to
// resolve it from.
export { SHAPE_STYLE_FALLBACK } from "./rules/style/shapeStyleFallback";
// The order a style field is resolved in (own, then the type's, then the last
// resort), for a headless host sizing what the canvas draws from a definition.
export { resolveShapeStyle } from "./rules/style/shapeStyleFallback";

// line-height shared by display (TextOverlayFrame) and editing (TextEditor). Shapes that
// carry their own per-row dimensions must derive row height from this value, or their rows
// drift from the rendered line height.
export { TEXT_LINE_HEIGHT } from "./rules/text/layout/textLineHeight";

// Inner padding of the box the canvas draws text in. Shapes that size a text box
// themselves must reserve this much, or the padding the CSS applies eats into the
// text and clips it.
export {
	TEXT_BOX_PADDING_X,
	TEXT_BOX_PADDING_Y,
} from "./rules/text/block/textBoxPadding";

// The slot id of a single-body type's one text (`text: "body"` / `"source"` / `"label"` / `"innerLabel"` / `"paragraph"`),
// for a headless consumer resolving a type's text region
// (`ObjectDocDefinition.textRegion`), which takes a slot id as the rendering
// layer's does.
export { BODY_TEXT_SLOT_ID } from "./model/objects/types/text/TextSlot";

// Where the text-style defaults of a type come from, for a headless consumer
// that resolves a slot's styling itself: the registry the canvas fills is a
// rendering-side thing, and this is the reading that fills it.
export { extractTextSlotStyleDefaults } from "./rules/text/style/textSlotStyleDefaults";

// Text measurement, which the wrapping and the box sizes both follow from. Headless
// because it needs no DOM of its own: layoutVisualLines reproduces the display-side
// CSS (pre-wrap + break-word) from character widths alone, and where those widths
// come from is whatever a host offered (offerTextMeasurement) — @jiscribe/canvas
// offers its own offscreen canvas as it is imported, @jiscribe/doc-tools offers the
// bundled font files read through fontkit, and a host that offers neither has to
// say so with createEstimateTextMeasurement. Measuring with nothing offered throws.
// The height a shape with no `height` in the document is drawn at, and the box
// its text is laid out in once the padding is off the declared region. Both are
// headless for the same reason the measurement is.
export {
	AUTO_HEIGHT_COMFORT_PADDING_EM,
	resolveAutoHeightPaddingEm,
} from "./rules/text/block/autoHeightComfortPadding";
export { calcAutoShapeHeight } from "./rules/text/block/calcAutoShapeHeight";
export type { AutoHeightShape } from "./rules/text/block/calcAutoShapeHeight";
export { calcOneLineAutoHeight } from "./rules/text/block/calcOneLineAutoHeight";
export { calcTextContentBox } from "./rules/text/block/calcTextContentBox";
// The one place the two vertical bases are told apart, shared so that the
// overlay, the editor, image export and the fit checks place a body alike.
export { applyTextVerticalBasis } from "./rules/text/block/applyTextVerticalBasis";
// The box a text takes when the width is given and the height follows from the
// lines it wraps into — the one place the text padding is added to those lines. A
// shape sizing a text box from its own content (a table row's height) takes the
// box from here instead of restating the padding around calcVisualTextHeight,
// which puts the same rule in two places.
export { calcWrappedTextBlockSize } from "./rules/text/block/calcWrappedTextBlockSize";
export { calcVisualLineCount } from "./rules/text/layout/calcVisualLineCount";
export { calcVisualTextHeight } from "./rules/text/layout/calcVisualTextHeight";
export { layoutVisualLines } from "./rules/text/layout/layoutVisualLines";
export { measureTextWidth } from "./rules/text/layout/measureTextWidth";
export type { VisualLine } from "./rules/text/layout/VisualLine";
export type { TextMeasureFont } from "./rules/text/measure/TextMeasureFont";
export { createEstimateTextMeasurement } from "./rules/text/measure/TextMeasurement";
export type {
	TextMeasurement,
	TextMeasurementSource,
} from "./rules/text/measure/TextMeasurement";
export {
	advanceTextMeasurementGeneration,
	offerTextMeasurement,
	readTextMeasurementGeneration,
	resetTextMeasurementForTests,
} from "./rules/text/measure/textMeasurementSlot";
export type { TextWidthMeasurer } from "./rules/text/measure/textWidthMeasurer";

// A connector's drawn path from the document alone, for a headless check that
// looks at how the line runs (`@jiscribe/doc-tools`'s diagnoseDoc): the frame each
// owner is drawn in, the path resolved through the same steps the canvas draws
// it by, and whether that path is a curve's vertices rather than its line.
export { calcObjectTransformedFrame } from "./rules/geometry/calcObjectTransformedFrame";
export { isOwnTopEdgeMovedOffBoxTop } from "./rules/geometry/isOwnTopEdgeMovedOffBoxTop";
export { isConnectorDrawnCurved } from "./rules/connector/isConnectorDrawnCurved";
export { resolveConnectorDocPath } from "./rules/connector/resolveConnectorDocPath";

// How far each arrowhead runs from its tip, and the path its line is drawn and
// the head aimed along (near-identical points collapsed), which the canvas draws
// the heads and stops its lines by: for a headless check of whether a head fits
// on the end segment it is drawn along.
export {
	calcArrowHeadLength,
	readArrowExtent,
} from "./rules/arrow/arrowExtents";
export {
	calcArrowHeadRadians,
	resolveArrowHeadPath,
} from "./rules/arrow/arrowHeadAim";
export type { ArrowExtent } from "./rules/arrow/arrowHeadDimensions";

// ---------------------------------------------------------------------------
// What @jiscribe/canvas builds the built-in types' state, drawing and editing
// from: each type's Doc, and the document rules it shares with the doc-ops.
// ---------------------------------------------------------------------------
export { calcEllipseTextRegion } from "./definitions/builtin/ellipse/calcEllipseTextRegion";
export { checkPluginObjectDefinition } from "./definitions/checkPluginObjectDefinition";
export { resolveDocDefinitions } from "./definitions/resolveDocDefinitions";
export type { ArrowStyleDoc } from "./model/objects/base/ArrowStyleDoc";
export { DEFAULT_ARROW } from "./model/objects/base/ArrowStyleDoc";
export type { FillStyleDoc } from "./model/objects/base/FillStyleDoc";
export type { RadiusStyleDoc } from "./model/objects/base/RadiusStyleDoc";
export { CORNER_RADIUS_MIN } from "./model/objects/base/RadiusStyleDoc";
export type { StrokeStyleDoc } from "./model/objects/base/StrokeStyleDoc";
export type { TextStyleDoc } from "./model/objects/base/TextStyleDoc";
export type { TransformDoc } from "./model/objects/base/TransformDoc";
export type {
	ConnectorDoc,
	ConnectorLabel,
} from "./model/objects/connector/ConnectorDoc";
export {
	CONNECTOR_DOC_DEFAULTS,
	CONNECTOR_EXTRA_KEYS,
	CONNECTOR_LABEL_KEYS,
	CONNECTOR_LABEL_TEXT_SLOT_ID,
	ConnectorFeatures,
} from "./model/objects/connector/ConnectorDoc";
export type { EndpointOwnerShape } from "./model/objects/connector/EndpointOwnerShape";
export type { ExtraConnectPoint } from "./model/objects/connector/ExtraConnectPoint";
export type { EllipseDoc } from "./model/objects/primitives/EllipseDoc";
export { EllipseFeatures } from "./model/objects/primitives/EllipseDoc";
export type { GroupDoc } from "./model/objects/primitives/GroupDoc";
export { GroupFeatures } from "./model/objects/primitives/GroupDoc";
export type {
	ImageDoc,
	ImageExtraDoc,
} from "./model/objects/primitives/ImageDoc";
export {
	IMAGE_EXTRA_KEYS,
	ImageFeatures,
} from "./model/objects/primitives/ImageDoc";
export type {
	NestedCanvasDoc,
	NestedCanvasExtraDoc,
} from "./model/objects/primitives/NestedCanvasDoc";
export {
	NESTED_CANVAS_DOC_DEFAULTS,
	NESTED_CANVAS_EXTRA_KEYS,
	NestedCanvasFeatures,
} from "./model/objects/primitives/NestedCanvasDoc";
export type { PolygonDoc } from "./model/objects/primitives/PolygonDoc";
export {
	POLYGON_MIN_POINTS,
	PolygonFeatures,
} from "./model/objects/primitives/PolygonDoc";
export type { PolylineDoc } from "./model/objects/primitives/PolylineDoc";
export {
	POLYLINE_MIN_POINTS,
	PolylineFeatures,
} from "./model/objects/primitives/PolylineDoc";
export type { RectDoc } from "./model/objects/primitives/RectDoc";
export {
	RECT_DOC_DEFAULTS,
	RectFeatures,
} from "./model/objects/primitives/RectDoc";
export type { SvgDoc, SvgExtraDoc } from "./model/objects/primitives/SvgDoc";
export { SVG_EXTRA_KEYS, SvgFeatures } from "./model/objects/primitives/SvgDoc";
export type {
	TextDoc,
	TextLayoutDoc,
} from "./model/objects/primitives/TextDoc";
export { TextFeatures } from "./model/objects/primitives/TextDoc";
export { isArrowType } from "./model/objects/types/ArrowType";
export {
	isConnectorRouting,
	isOrthogonalRouting,
} from "./model/objects/types/ConnectorRouting";
export type {
	CenterAnchorSpec,
	ConnectPointAnchorSpec,
	EdgeAnchorSpec,
	FreeEndpointRef,
} from "./model/objects/types/EndpointRef";
export {
	isFreeEndpointRef,
	isOnDeclaredConnectPoint,
	isSameEndpoint,
} from "./model/objects/types/EndpointRef";
export type { GeometryType } from "./model/objects/types/GeometryType";
export {
	GEOMETRY_MAGNITUDE_MAX,
	GEOMETRY_SIZE_MIN,
	isPointsGeometry,
} from "./model/objects/types/GeometryType";
export { collectGeometryExtentKeys } from "./validators/fieldGroups/validateGeometryFields";
export { findGeometryValuesOverMax } from "./validators/canvas/findGeometryValuesOverMax";
export type {
	GeometryValueOverMax,
	GeometryValueOverMaxKind,
} from "./validators/canvas/findGeometryValuesOverMax";
export { ObjectTypes } from "./model/objects/types/ObjectType";
export type { Poly } from "./model/objects/types/Poly";
export { isPoly } from "./model/objects/types/Poly";
export type { Route } from "./model/objects/types/Route";
export { isRoute } from "./model/objects/types/Route";
export { isClosedPoly } from "./rules/geometry/isClosedPoly";
export type { StrokeDashType } from "./model/objects/types/StrokeDashType";
export { isStrokeDashType } from "./model/objects/types/StrokeDashType";
export {
	hasValidInlineTextStyle,
	isSameInlineTextStyle,
} from "./model/objects/types/text/InlineTextStyle";
export type { TextAlign } from "./model/objects/types/text/TextAlign";
export { isTextAlign } from "./model/objects/types/text/TextAlign";
export { FONT_SIZE_MIN } from "./model/objects/types/text/TextBaseStyle";
export { isTextLayout } from "./model/objects/types/text/TextLayout";
export { hasRootTextField } from "./model/objects/types/text/TextType";
export type { VerticalAlign } from "./model/objects/types/text/VerticalAlign";
export {
	isVerticalAlign,
	VerticalAligns,
} from "./model/objects/types/text/VerticalAlign";
export { isAutoColor } from "./model/objects/utils/autoColor";
export { pickDefined } from "./model/objects/utils/pickDefined";
export { routeConnectors } from "./ops/routing";
export type { ObjectDimensions, ObjectFactory } from "./plugin/ObjectFactory";
export {
	createObjectFactoryRegistry,
	ObjectFactoryRegistry,
} from "./registries/ObjectFactoryRegistry";
export {
	createObjectShapeStyleDefaultsRegistry,
	ObjectShapeStyleDefaultsRegistry,
} from "./registries/ObjectShapeStyleDefaultsRegistry";
export {
	createObjectTextStyleDefaultsRegistry,
	ObjectTextStyleDefaultsRegistry,
} from "./registries/ObjectTextStyleDefaultsRegistry";
export { calcArrowReach } from "./rules/arrow/arrowExtents";
export {
	ARROW_SIZE,
	CROSS_ARM,
	CROW_FOOT_BAR_OFFSET,
	CROW_FOOT_CIRCLE_RADIUS,
	CROW_FOOT_HALF_HEIGHT,
	CROW_FOOT_LENGTH,
	CROW_FOOT_MANY_INSET,
	CROW_FOOT_ONE_INSET,
	CROW_FOOT_ONE_MANY_BAR_DISTANCE,
	CROW_FOOT_ONE_MANY_INSET,
	CROW_FOOT_ONE_REAR_BAR_DISTANCE,
	CROW_FOOT_ZERO_MANY_CIRCLE_NEAR_EDGE,
	CROW_FOOT_ZERO_ONE_CIRCLE_NEAR_EDGE,
} from "./rules/arrow/arrowHeadDimensions";
export {
	calcArrowLineInset,
	getArrowLineInset,
} from "./rules/arrow/arrowLineInsets";
export type { ArrowLineEndWedge } from "./rules/arrow/arrowOutlineThinning";
export {
	calcArrowLineEndWedge,
	calcArrowOutlineWidth,
} from "./rules/arrow/arrowOutlineThinning";
export { alignVertexPath } from "./rules/connector/alignVertexPath";
export {
	calcConnectPoint,
	calcConnectPointDirection,
	calcEdgeAnchorDirection,
	calcEdgeAnchorPoint,
	calcExtraConnectPoint,
	calcOutwardVector,
} from "./rules/connector/calcConnectPoint";
export { calcCurvedConnectorArrowHeadRadians } from "./rules/connector/calcCurvedConnectorArrowHeadRadians";
export { CURVED_CONNECTOR_SPAN_SUBDIVISIONS } from "./rules/connector/calcCurvedConnectorSpans";
export type { EdgeAnchorOutlineShape } from "./rules/connector/calcEdgeAnchorOutlineRange";
export { calcEdgeAnchorOutlineRanges } from "./rules/connector/calcEdgeAnchorOutlineRange";
export { calcEndpointDirection } from "./rules/connector/calcEndpointDirection";
export {
	calcAnchorRegionBodyRanges,
	toAnchorRegionSidePosition,
	toBoxSidePosition,
} from "./rules/connector/convertEdgeAnchorRatio";
export { defaultRoutingForAnchors } from "./rules/connector/defaultRoutingForAnchors";
export { isConnectorDrawnOrthogonal } from "./rules/connector/isConnectorDrawnOrthogonal";
export { isConnectorDrawnRounded } from "./rules/connector/isConnectorDrawnRounded";
export { isSelfLoopConnector } from "./rules/connector/isSelfLoopConnector";
export { listEdgeAnchoredEnds } from "./rules/connector/listEdgeAnchoredEnds";
export {
	calcLocalAnchorRegion,
	clampAnchorRatio,
} from "./rules/connector/localAnchorRay";
export {
	resolveConnectorEnds,
	resolveStoredConnectorWaypoints,
} from "./rules/connector/resolveConnectorEnds";
export type { CurvedConnectorPath } from "./rules/connector/resolveCurvedConnectorPath";
export {
	resolveCurvedConnectorPath,
	resolveCurvedConnectorSpans,
} from "./rules/connector/resolveCurvedConnectorPath";
export { resolveEndpoint } from "./rules/connector/resolveEndpoint";
export {
	isLayoutRouteWritten,
	routingAfterReroute,
} from "./rules/connector/routingAfterReroute";
export { toEquivalentEdgeAnchor } from "./rules/connector/toEquivalentEdgeAnchor";
export { mergeMetaDoc } from "./rules/meta/mergeMetaDoc";
export { PRECISION } from "./rules/rounding/precision";
export {
	normalizeDocRotation,
	roundDocEllipse,
	roundDocPoints,
	roundDocPolyVertices,
	roundDocRect,
	roundDocRotation,
} from "./rules/rounding/roundDocNumbers";
export type { RestackBeneathRequest } from "./rules/stacking/restackBeneath";
export { restackBeneath } from "./rules/stacking/restackBeneath";
export { sortEdgesByEndOrder } from "./rules/stacking/sortEdgesByEndOrder";
export {
	calcTextBlockSize,
	TEXT_BLOCK_MIN_WIDTH,
} from "./rules/text/block/calcTextBlockSize";
export { TEXT_BLOCK_WIDTH_SLACK } from "./rules/text/block/textBlockWidthSlack";
export type { ConnectorUnderLabelText } from "./rules/text/label/calcLabelTextLayoutMargin";
export {
	calcLabelTextLayoutMargin,
	listConnectorsUnderLabelText,
} from "./rules/text/label/calcLabelTextLayoutMargin";
export { isSpaceCharacter } from "./rules/text/layout/isSpaceCharacter";
export { calcTextObjectFrameSize } from "./rules/text/object/calcTextObjectFrameSize";
export {
	isSameRichText,
	joinRichTextLines,
	mapRichTextRangeStyle,
	richTextEndsWithNewline,
	richTextLength,
	richTextMaxFontSize,
} from "./rules/text/rich/richText";
export {
	readTextSlotContent,
	writeTextSlotContent,
} from "./rules/text/slot/textSlotContent";
export { pickDefinedInlineTextStyle } from "./rules/text/style/pickDefinedInlineTextStyle";
export { holdsChildren } from "./rules/tree/holdsChildren";
export { holdsNestedDoc } from "./rules/tree/holdsNestedDoc";
export type { ViewParams } from "./rules/view/mergeViewDoc";
export { mergeViewDoc } from "./rules/view/mergeViewDoc";
export { validateEndpointRef } from "./validators/fieldGroups/validateEndpointRef";
