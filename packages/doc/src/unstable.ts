/**
 * Implementation-detail layer of `@jiscribe/doc`, exposed for plugin authors
 * building frame-family object types (#144 tier 2).
 *
 * The counterpart to `@jiscribe/canvas/unstable`, split off so the doc-side helpers
 * a plugin's `schema/**` and `doc.ts` need (doc factory / doc validator / doc-default
 * constants) carry no react / @emotion / rendering / control dependency, and
 * a Node-side consumer (VSCode DiagnosticProvider) can pull a plugin's doc entry
 * without dragging the React UI into its bundle. Like `@jiscribe/canvas/unstable`,
 * this is NOT covered by semver compatibility guarantees.
 */

export { createFrameObjectFactory } from "./model/objects/utils/createFrameObjectFactory";

// The point-geometry counterpart: a doc storing a drawn top-left position only, the
// box being measured from the content — by the factory to place the shape, and by the
// type's `contentResizer` to keep it sized in the state layer.
export { createPointObjectFactory } from "./model/objects/utils/createPointObjectFactory";
export type { PointObjectSizeCalculator } from "./model/objects/utils/createPointObjectFactory";

// What such a type turns its stored corner into a box with, in its
// `ObjectDocDefinition.bounds`: the center the corner puts the measured box at,
// and the guard that reads a coordinate the document left out — or wrote as
// something else — as the origin instead of carrying NaN into the box.
export { calcPointDocCenter } from "./model/objects/utils/pointDocDrawnTopLeft";
export { numberOverride } from "./model/objects/utils/numberOverride";

// The doc-side parts a point type's own mapper is assembled from, that family
// being refused by the shared one (createFrameMapper) and having to measure its
// box itself: the field names of the style groups its features enable, which is
// the single answer to which names pass between doc and state untouched, and the
// rounding a coordinate or a size written back to a doc goes through.
export { collectStyleKeys } from "./model/objects/utils/collectStyleKeys";
export {
	roundDocCoordinate,
	roundDocSize,
} from "./model/objects/utils/roundDocNumbers";

// The bounds+minSize guard every `createDocFromBounds` needs, for shapes that
// cannot use createFrameObjectFactory (center origin, vertex lists).
export {
	calcDrawBounds,
	DEFAULT_MIN_DRAW_SIZE,
} from "./model/objects/utils/calcDrawBounds";
export type { DrawBounds } from "./model/objects/utils/calcDrawBounds";

export { createFrameDocValidator } from "./model/objects/validators/createFrameDocValidator";
export { validateOptionalNumber } from "./model/objects/validators/validateNumberFields";
export {
	// A `text: "slots"` type validates its own slots, and their styling is the
	// same six fields the single-body form has, checked by the same rules.
	validateTextSlotStyleFields,
	// A slot whose content is one body of text validates it with these: the runs
	// it may be styled in, and the styling one run can carry.
	validateInlineTextStyleFields,
	validateRichTextContent,
} from "./model/objects/validators/validateTextFields";
export type { ObjectDocValidateFn } from "./plugin/ObjectDocValidateFn";

// The type table the parser checks a document against, for a host that has to
// ask what a type may hold without a document in hand — which is a question
// about the registration, not about any one doc (@jiscribe/doc-tools asks it of
// the shipped set). `createCanvasParser` builds the same table internally.
export { createDocValidatorRegistry } from "./registries/ObjectDocValidatorRegistry";
export type { ObjectDocValidatorRegistry } from "./registries/ObjectDocValidatorRegistry";
// The parser's own check of the names a doc carries, for the same host to hold a
// type's key declaration against a doc without parsing a whole document.
export { validateDocKeys } from "./parse/validateDocKeys";

export { AUTO_COLOR } from "./model/objects/utils/autoColor";

// The one family an unstyled slot is drawn and measured with, and the default a
// shape is created with. Nothing above can substitute another: only the shipped
// families measure faithfully (CANVAS_FONT_FAMILIES).
export { DEFAULT_FONT_FAMILY } from "./text/style/fontFamilies";
// The closed set a document may name, for a doc-side validator or a shape
// choosing its own default. Carries no UI dependency, so it belongs on this
// entry as well as the root — a plugin's `schema/**` cannot reach the root.
export { CANVAS_FONT_FAMILIES } from "./text/style/fontFamilies";
export type {
	CanvasFontFamily,
	CanvasFontFamilyId,
} from "./text/style/fontFamilies";

// What a text style field is drawn with when neither the slot nor the type
// declares one. A host resolving a slot's typography itself — a headless
// measurement is the case in hand — needs the same last resort the drawing uses,
// or it measures at a size nothing is drawn at.
export { TEXT_STYLE_FALLBACK } from "./text/style/textStyleFallback";
// What a connector label is drawn with where the doc sets none, for the same
// headless host measuring a label at the size the canvas draws it.
export { CONNECTOR_LABEL_DEFAULTS } from "./model/objects/connector/ConnectorDoc";

// The stroke / fill counterpart: the last resort ObjectShapeStyleDefaultsRegistry
// resolves to, for a host that shows a shape style with nothing selected to
// resolve it from.
export { SHAPE_STYLE_FALLBACK } from "./model/objects/utils/shapeStyleFallback";
// The order a style field is resolved in (own, then the type's, then the last
// resort), for a headless host sizing what the canvas draws from a definition.
export { resolveShapeStyle } from "./model/objects/utils/shapeStyleFallback";

// line-height shared by display (TextOverlayFrame) and editing (TextEditor). Shapes that
// carry their own per-row dimensions must derive row height from this value, or their rows
// drift from the rendered line height.
export { TEXT_LINE_HEIGHT } from "./text/layout/textLineHeight";

// Inner padding of the box the canvas draws text in. Shapes that size a text box
// themselves must reserve this much, or the padding the CSS applies eats into the
// text and clips it.
export {
	TEXT_BOX_PADDING_X,
	TEXT_BOX_PADDING_Y,
} from "./text/block/textBoxPadding";

// The slot id of a single-body type's one text (`text: "body"` / `"source"` / `"label"` / `"innerLabel"`),
// for a headless consumer resolving a type's text region
// (`ObjectDocDefinition.textRegion`), which takes a slot id as the rendering
// layer's does.
export { BODY_TEXT_SLOT_ID } from "./model/objects/types/text/TextSlot";

// Where the text-style defaults of a type come from, for a headless consumer
// that resolves a slot's styling itself: the registry the canvas fills is a
// rendering-side thing, and this is the reading that fills it.
export { extractTextSlotStyleDefaults } from "./registries/ObjectTextStyleDefaultsRegistry";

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
} from "./text/block/autoHeightComfortPadding";
export { calcAutoShapeHeight } from "./text/block/calcAutoShapeHeight";
export type { AutoHeightShape } from "./text/block/calcAutoShapeHeight";
export { calcTextContentBox } from "./text/block/calcTextContentBox";
// The one place the two vertical bases are told apart, shared so that the
// overlay, the editor, image export and the fit checks place a body alike.
export { applyTextVerticalBasis } from "./text/block/applyTextVerticalBasis";
// The box a text takes when the width is given and the height follows from the
// lines it wraps into — the one place the text padding is added to those lines. A
// shape sizing a text box from its own content (a table row's height) takes the
// box from here instead of restating the padding around calcVisualTextHeight,
// which puts the same rule in two places.
export { calcWrappedTextBlockSize } from "./text/block/calcWrappedTextBlockSize";
export { calcVisualLineCount } from "./text/layout/calcVisualLineCount";
export { calcVisualTextHeight } from "./text/layout/calcVisualTextHeight";
export { layoutVisualLines } from "./text/layout/layoutVisualLines";
export { measureTextWidth } from "./text/layout/measureTextWidth";
export type { VisualLine } from "./text/layout/VisualLine";
export type { TextMeasureFont } from "./text/measure/TextMeasureFont";
export { createEstimateTextMeasurement } from "./text/measure/TextMeasurement";
export type {
	TextMeasurement,
	TextMeasurementSource,
} from "./text/measure/TextMeasurement";
export {
	advanceTextMeasurementGeneration,
	offerTextMeasurement,
	readTextMeasurementGeneration,
	resetTextMeasurementForTests,
} from "./text/measure/textMeasurementSlot";
export type { TextWidthMeasurer } from "./text/measure/textWidthMeasurer";

// A connector's drawn path from the document alone, for a headless check that
// looks at how the line runs (`@jiscribe/doc-tools`'s diagnoseDoc): the frame each
// owner is drawn in and the path resolved through the same steps the canvas draws
// it by.
export { calcObjectTransformedFrame } from "./ops/utils/objectFrame";
export { resolveConnectorDocPath } from "./ops/utils/connectorPath";

// Shifting one object, with what a group holds, by a distance: for a host that
// moves an object of a document outside the editing ops.
export { translateObject } from "./ops/utils/objectGeometry";
export type { ObjectRecord } from "./ops/utils/objectAccess";

// How far each arrowhead runs from its tip, and the path its line is drawn and
// the head aimed along (near-identical points collapsed), which the canvas draws
// the heads and stops its lines by: for a headless check of whether a head fits
// on the end segment it is drawn along.
export {
	calcArrowHeadLength,
	readArrowExtent,
} from "./model/objects/arrow/arrowExtents";
export {
	calcArrowHeadRadians,
	resolveArrowHeadPath,
} from "./model/objects/arrow/arrowHeadAim";
export type { ArrowExtent } from "./model/objects/arrow/arrowHeadDimensions";
