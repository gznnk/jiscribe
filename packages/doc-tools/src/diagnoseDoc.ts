import type {
	CanvasDoc,
	EndpointRef,
	GeometryValueOverMax,
	ObjectDoc,
	ObjectDocDefinition,
	RichText,
	TextSlotStyle,
	TextMeasureFont,
	VisualLine,
} from "@jiscribe/doc";
import {
	collectGeometryExtentKeys,
	GEOMETRY_MAGNITUDE_MAX,
	isEmptyRichText,
	isMissingBounds,
	isOwnedEndpointRef,
	isTextVerticalBasis,
	listConnectPointIds,
	readTextSlotStyleDefaults,
	isCaptionText,
	richTextToPlain,
	supportsAutoHeight,
	BODY_TEXT_SLOT_ID,
	calcAutoShapeHeight,
	DEFAULT_FONT_FAMILY,
	extractTextSlotStyleDefaults,
	resolveAutoHeightPaddingEm,
	TEXT_LINE_HEIGHT,
	TEXT_STYLE_FALLBACK,
} from "@jiscribe/doc";
import type { Dimensions, Rect } from "@jiscribe/geometry";
import { standardObjectDocDefinitions } from "@jiscribe/standard-shapes/doc";

import { findArrowHeadsOverBends } from "./arrowHeadBends";
import {
	calcConnectorLabelFit,
	indexObjectsById,
	resolveConnectorLabel,
} from "./connectorLabelFit";
import type { Diagnostic } from "./Diagnostic";
import { findFileGeometryValuesOverMax } from "./fileGeometryValuesOverMax";
import {
	flattenFileObjects,
	flattenObjects,
	type PlacedObject,
} from "./flattenObjects";
import {
	describeLineStartProhibitions,
	findLineStartProhibitions,
} from "./lineStartProhibition";
import {
	calcWrappedTextMetrics,
	layoutTextLines,
	offerNodeTextMeasurement,
} from "./measureWrappedText";
import { resolveContentBox } from "./resolveContentBox";
import { diagnoseSvgIdCollisions } from "./svgIdCollisions";
import { diagnoseUnmeasuredFonts } from "./unmeasuredFonts";

/**
 * Height a text may exceed its content box by before a reader sees anything, in
 * local pixels.
 *
 * What clips is the text region, and what the measurement adds up is line boxes
 * — which are taller than the glyphs by the leading, `fontSize × (lineHeight - 1)`,
 * split half above the first line and half below the last. A block centred in its
 * region therefore loses leading before it loses ink. Half the leading is taken
 * here rather than all of it, both because a top-aligned block spends its whole
 * excess at the bottom and because descenders reach past the em box.
 *
 * @param fontSize - Type size of the block in local pixels
 */
const calcOverflowTolerance = (fontSize: number): number =>
	(fontSize * (TEXT_LINE_HEIGHT - 1)) / 2;

/** A single-body doc's own style fields, which sit flat on the object. */
type TextBodyDoc = ObjectDoc & {
	text?: RichText;
	textLayout?: string;
	textVerticalBasis?: string;
	verticalAlign?: string;
	width?: number;
	height?: number;
	fontSize?: number;
	fontFamily?: string;
	fontWeight?: string;
	fontStyle?: string;
};

/**
 * Text styling the type declares for its single body: its creation defaults,
 * which are its draw-time defaults for a `"body"` type
 * ({@link extractTextSlotStyleDefaults}). Undefined for a type that declares
 * none.
 */
const resolveBodyStyleDefaults = (
	definition: ObjectDocDefinition,
): TextSlotStyle | undefined =>
	readTextSlotStyleDefaults(
		extractTextSlotStyleDefaults(
			definition.features,
			definition.defaults,
			definition.textSlotStyleDefaults,
		),
		BODY_TEXT_SLOT_ID,
	);

/**
 * The font the object's body is drawn with: what the document sets, over what
 * its type declares, over the canvas-wide last resort. The family has no
 * constant last resort (an unset one follows the host theme), so the built-in
 * default stands in — which is what an unthemed canvas draws. A type's own
 * family is deliberately not among its defaults (see
 * {@link resolveBodyStyleDefaults}), so an unset family reaches that default
 * whatever the type is.
 *
 * @param typeDefaults - The type's body defaults, as {@link resolveBodyStyleDefaults} reads them
 */
const resolveBodyFont = (
	object: TextBodyDoc,
	typeDefaults: TextSlotStyle | undefined,
): TextMeasureFont => ({
	fontSize:
		object.fontSize ?? typeDefaults?.fontSize ?? TEXT_STYLE_FALLBACK.fontSize,
	fontFamily: object.fontFamily ?? DEFAULT_FONT_FAMILY,
	fontWeight:
		object.fontWeight ??
		typeDefaults?.fontWeight ??
		TEXT_STYLE_FALLBACK.fontWeight,
	fontStyle:
		object.fontStyle ??
		typeDefaults?.fontStyle ??
		TEXT_STYLE_FALLBACK.fontStyle,
});

/**
 * Where in its box the object's body sits: what the document sets, over what its
 * type declares for its body slot, over the canvas-wide last resort — the same
 * three-step resolution the overlay makes (`resolveTextSlotStyle`).
 *
 * @param typeDefaults - The type's body defaults, as {@link resolveBodyStyleDefaults} reads them
 */
const resolveBodyVerticalAlign = (
	object: TextBodyDoc,
	typeDefaults: TextSlotStyle | undefined,
): string =>
	object.verticalAlign ??
	typeDefaults?.verticalAlign ??
	TEXT_STYLE_FALLBACK.verticalAlign;

const round = (value: number): number => Math.round(value * 10) / 10;

/**
 * Box width the object's body wraps in, padding included, or null where nothing
 * wraps it and the text is drawn at whatever width it comes to.
 */
const resolveWrapBoxWidth = (
	body: TextBodyDoc,
	definition: ObjectDocDefinition,
): number | null => {
	if (typeof body.width !== "number") {
		return null;
	}
	if (definition.features.geometry === "rect") {
		return body.width;
	}
	// `text` is the one text-bearing type that stores no box, and the width it
	// does store is read in the block layout alone — the label layout is measured
	// from the text and breaks at authored newlines only (canvas TextMapper).
	return body.textLayout === "block" ? body.width : null;
};

/** What {@link resolveDrawnHeight} answers about a shape's vertical extent. */
type DrawnHeight = {
	/** Height in the shape's own px; 0 for the stand-in nobody measured. */
	height: number;
	/**
	 * False for the stand-in of a type storing no height at all (`text` in
	 * either layout): only the region's *width* is meaningful then, and a check
	 * that reads the height off the region — the decoration overlap — must not
	 * run against it, or a heightless shape reads as overflowing a 0-tall region.
	 */
	heightIsDrawn: boolean;
};

/**
 * Height the shape is drawn at: the stored one, or the one its text comes to for
 * a type allowed to leave it out — derived against the basis the shape places
 * its body on, so a derived height is the one the canvas itself would draw. A
 * type storing no height at all gets the 0 stand-in, marked `heightIsDrawn:
 * false` (see {@link DrawnHeight}). Null when a derivation ran and found no
 * fitting height, which is the finding itself: no drawn height is left to check
 * the text against.
 *
 * @param boxWidth - The width its text wraps in, as {@link resolveWrapBoxWidth} resolved it rather than the shape's own
 */
const resolveDrawnHeight = (
	body: TextBodyDoc,
	definition: ObjectDocDefinition,
	boxWidth: number,
	text: RichText,
	font: TextMeasureFont,
): DrawnHeight | null => {
	if (typeof body.height === "number") {
		return { height: body.height, heightIsDrawn: true };
	}
	// The first test narrows the type only: a "body" type always declares a
	// region (resolveDocDefinitions refuses it otherwise).
	if (definition.textRegion === undefined || !supportsAutoHeight(definition)) {
		return { height: 0, heightIsDrawn: false };
	}
	// The search lays text out through the doc layer rather than through this
	// package's measurer, so the font files have to be on offer before it runs.
	offerNodeTextMeasurement();
	const derivedHeight = calcAutoShapeHeight(
		{ ...body, width: boxWidth, height: 0 },
		text,
		font,
		definition.textRegion,
		// An unknown value reads as the default rather than as an error, the way
		// `resolveContentBox` reads it: this package also runs over documents the
		// parser has not stripped.
		isTextVerticalBasis(body.textVerticalBasis)
			? body.textVerticalBasis
			: undefined,
		resolveAutoHeightPaddingEm(definition),
	);
	return derivedHeight === null
		? null
		: { height: derivedHeight, heightIsDrawn: true };
};

/** What the drawn lines say about the text fitting the box, empty when it does. */
const diagnoseTextOverflow = (
	object: ObjectDoc,
	size: { width: number; height: number },
	box: Rect,
	font: TextMeasureFont,
	lines: readonly VisualLine[],
): Diagnostic[] => {
	const metrics = calcWrappedTextMetrics(lines);
	const diagnostics: Diagnostic[] = [];
	if (metrics.height > box.height + calcOverflowTolerance(font.fontSize)) {
		diagnostics.push({
			severity: "error",
			objectId: object.id,
			message: `text overflows ${object.type} ${size.width}x${size.height}: ${metrics.lines} line(s) need ${round(metrics.height)}px but the content box is ${round(box.height)}px tall (content box ${round(box.width)}x${round(box.height)}, font ${font.fontSize}px)`,
		});
	}
	// Wrapping cannot exceed the width it wraps at, so this only fires where a
	// single unbreakable character is wider than the box — the box being too
	// narrow for the type size at all, which no extra height would fix.
	// Half a pixel of slack for the rounding between a measured advance and the
	// subpixel width a browser lays the same glyphs out at.
	if (metrics.width > box.width + 0.5) {
		diagnostics.push({
			severity: "error",
			objectId: object.id,
			message: `text is too wide for ${object.type} ${size.width}x${size.height}: the narrowest line is ${round(metrics.width)}px but the content box is ${round(box.width)}px wide (font ${font.fontSize}px)`,
		});
	}
	return diagnostics;
};

/**
 * Top edge of the drawn text block inside its content box, in the shape's own
 * coordinates. The numeric form of what the overlay leaves to CSS
 * (`verticalAlignToAlignItems`), which is why the three cases spell out
 * flex-start / center / flex-end rather than deriving one from another.
 *
 * @param box - The content box the block is placed in, as `resolveContentBox` returns it
 * @param blockHeight - Total height of the laid-out lines, leading included
 * @param verticalAlign - The slot's resolved alignment; an unknown value is placed as the canvas-wide fallback does ("middle")
 */
const calcTextBlockTop = (
	box: Rect,
	blockHeight: number,
	verticalAlign: string,
): number => {
	if (verticalAlign === "top") {
		return box.y;
	}
	if (verticalAlign === "bottom") {
		return box.y + box.height - blockHeight;
	}
	return box.y + (box.height - blockHeight) / 2;
};

/**
 * What placing a body on the shape's whole height costs it, empty while the
 * block still sits inside the region its type declares.
 *
 * The oracle is the declared region and nothing else: a type's `textRegion` is
 * where its author promises the shape's own decoration is not — a cylinder's
 * caps, a document's wavy foot — so leaving it is exactly the fact worth
 * reporting. No outline path is intersected, deliberately: the outlines are
 * arbitrary curves per type, and a geometric test against them would answer a
 * question the region already answers, in a way each new shape would have to
 * re-earn.
 *
 * A warning rather than an error: the text is still fully drawn and still
 * readable over most decoration, and the basis was asked for on purpose.
 *
 * @param box - The content box the body is actually drawn in, the whole shape minus the padding for the basis this check exists for
 * @param declaredRegion - The type's own region, padding still on it, as `resolveContentBox` reports it beside the box
 * @param verticalAlign - The slot's resolved alignment, which decides where in `box` the block sits
 */
const diagnoseDecorationOverlap = (
	object: ObjectDoc,
	box: Rect,
	declaredRegion: Rect,
	font: TextMeasureFont,
	lines: readonly VisualLine[],
	verticalAlign: string,
): Diagnostic[] => {
	const blockHeight = calcWrappedTextMetrics(lines).height;
	const blockTop = calcTextBlockTop(box, blockHeight, verticalAlign);
	const blockBottom = blockTop + blockHeight;
	const regionBottom = declaredRegion.y + declaredRegion.height;
	// The same half-leading the overflow check allows: a block's first and last
	// line boxes carry it as whitespace, so that much past an edge is not ink.
	const tolerance = calcOverflowTolerance(font.fontSize);
	const overshoot = Math.max(
		declaredRegion.y - blockTop,
		blockBottom - regionBottom,
	);
	if (overshoot <= tolerance) {
		return [];
	}
	return [
		{
			severity: "warning",
			objectId: object.id,
			message: `text in ${object.type} is placed on the whole shape (textVerticalBasis "frame") and reaches ${round(overshoot)}px past the region ${object.type} keeps clear of its own decoration, so the two may overlap (text spans ${round(blockTop)}..${round(blockBottom)}, region ${round(declaredRegion.y)}..${round(regionBottom)}, font ${font.fontSize}px)`,
		},
	];
};

/**
 * The finding about where an object's body breaks, empty when every break falls
 * somewhere Japanese typesetting allows. One diagnostic however many lines
 * offend: they are all the same remark about the same text, and the author fixes
 * them by rewriting or resizing once.
 *
 * @param wrapWidth - Width of the content box the lines were wrapped at, or null for text nothing wraps, whose breaks are the author's newlines alone
 */
const diagnoseObjectTextLineStarts = (
	object: ObjectDoc,
	text: RichText,
	wrapWidth: number | null,
	font: TextMeasureFont,
	lines: readonly VisualLine[],
): Diagnostic[] => {
	const prohibitions = findLineStartProhibitions(text, lines);
	if (prohibitions.length === 0) {
		return [];
	}
	const wrapping =
		wrapWidth === null
			? "nothing wraps it"
			: `content box ${round(wrapWidth)}px wide`;
	return [
		{
			severity: "warning",
			objectId: object.id,
			message: `text in ${object.type} breaks a line before a character Japanese typesetting keeps off a line head: ${describeLineStartProhibitions(prohibitions)} (${wrapping}, font ${font.fontSize}px)`,
		},
	];
};

/**
 * A `"source"` body as the drawn canvas measured it, the numbers
 * {@link diagnoseDoc} words its finding from. The shape a browser's
 * `measure.textSlot` answers with, cut to what the finding reads.
 */
export type MeasuredSourceText = {
	/** The canvas's own verdict, its tolerance applied: it alone decides whether an error is reported, the sizes only word it. */
	isOverflowing: boolean;
	/** Size the laid-out body takes, padding included, in the shape's local px. */
	textSize: Dimensions;
	/** Size of the region the body is drawn in, in the shape's local px. */
	regionSize: Dimensions;
};

/** What {@link diagnoseDoc} takes beyond the document. */
export type DiagnoseDocOptions = {
	/**
	 * `"source"` bodies already measured as drawn, keyed by object id (the ids
	 * {@link listSourceTextObjects} lists). Each one is reported from its
	 * measurement and drops out of the unchecked warning; an id missing here
	 * stays in it, and an id of anything else is ignored.
	 */
	measuredSourceText?: ReadonlyMap<string, MeasuredSourceText>;
};

/** Whether the object holds a `"source"` body with any text in it. */
const isSourceTextObject = (object: ObjectDoc): boolean => {
	const definition = standardObjectDocDefinitions.get(object.type);
	const text = (object as TextBodyDoc).text;
	return (
		definition?.features.text === "source" &&
		text !== undefined &&
		!isEmptyRichText(text)
	);
};

/**
 * The objects whose body only a drawn canvas can measure: every object, group
 * children included, of a `features.text: "source"` type (Markdown) holding
 * text. What a host measures on screen to fill
 * {@link DiagnoseDocOptions.measuredSourceText}. Only the file's own document
 * is read, which is the one a canvas on screen measures as long as nobody has a
 * canvas object open there; the objects inside canvas objects stay in
 * diagnoseDoc's unchecked warning.
 *
 * @param doc - A parsed document, as `validateDoc` returns
 * @returns The objects in document order (a group before its children); empty when the document holds no such text
 */
export const listSourceTextObjects = (doc: CanvasDoc): ObjectDoc[] =>
	flattenObjects(doc.root).filter(isSourceTextObject);

/**
 * What a measured `"source"` body is short of, naming only the axes that
 * overflow (both when neither does by the sizes alone).
 */
const describeSourceTextShortfall = ({
	textSize,
	regionSize,
}: MeasuredSourceText): string => {
	const isWidthShort = textSize.width > regionSize.width;
	const isHeightShort = textSize.height > regionSize.height;
	if (isHeightShort && !isWidthShort) {
		return `needs ${round(textSize.height)}px of height but the region is ${round(regionSize.height)}px tall`;
	}
	if (isWidthShort && !isHeightShort) {
		return `needs ${round(textSize.width)}px of width but the region is ${round(regionSize.width)}px wide`;
	}
	return `needs ${round(textSize.width)}x${round(textSize.height)}px but the region is ${round(regionSize.width)}x${round(regionSize.height)}px`;
};

/**
 * The finding about a `"source"` body measured as drawn, empty when it fits or
 * was not measured.
 */
const diagnoseMeasuredSourceText = (
	object: ObjectDoc,
	measuredSourceText: ReadonlyMap<string, MeasuredSourceText> | undefined,
): Diagnostic[] => {
	const measurement = measuredSourceText?.get(object.id);
	if (
		measurement === undefined ||
		!measurement.isOverflowing ||
		!isSourceTextObject(object)
	) {
		return [];
	}
	const body = object as TextBodyDoc;
	const size =
		typeof body.width === "number" && typeof body.height === "number"
			? ` ${body.width}x${body.height}`
			: "";
	return [
		{
			severity: "error",
			objectId: object.id,
			message: `text overflows ${object.type}${size}: the rendered body ${describeSourceTextShortfall(measurement)} (measured as drawn on the open canvas)`,
		},
	];
};

/**
 * {@link diagnoseObjectTextLineStarts} for a body nothing wraps — a `text` in its
 * label layout, a caption (`features.text: "label"` / `"innerLabel"`), a label its type hangs
 * outside the box — laid out as authored, so the lines it looks at open after the
 * author's own newlines (`calcLabelTextBoxSize` sizes a caption the same way,
 * with no width to wrap at).
 */
const diagnoseUnwrappedTextLineStarts = (
	object: ObjectDoc,
	text: RichText,
	font: TextMeasureFont,
): Diagnostic[] =>
	diagnoseObjectTextLineStarts(
		object,
		text,
		null,
		font,
		layoutTextLines(text, font),
	);

/**
 * One warning per `"source"` type with text in the document that went
 * unmeasured, naming its objects, so a caller does not read the silence of
 * {@link diagnoseObjectText} as "fits". The body is laid out by the shape's own
 * renderer (Markdown as HTML), which the shared typesetting cannot reproduce, so
 * only the drawn canvas can tell.
 */
const diagnoseUncheckedSourceText = (
	objects: readonly ObjectDoc[],
	measuredSourceText: ReadonlyMap<string, MeasuredSourceText> | undefined,
): Diagnostic[] => {
	const idsByType = new Map<string, string[]>();
	for (const object of objects) {
		if (
			!isSourceTextObject(object) ||
			measuredSourceText?.has(object.id) === true
		) {
			continue;
		}
		const ids = idsByType.get(object.type) ?? [];
		ids.push(object.id);
		idsByType.set(object.type, ids);
	}
	return [...idsByType].map(([type, ids]) => ({
		severity: "warning",
		message: `text in ${type} ${ids.join(", ")} is not checked for overflow: ${type} lays its body out itself rather than with the shared typesetting this check measures, so look at the rendered canvas to see whether it fits`,
	}));
};

/**
 * Every finding about one object's text, empty when it fits and breaks well.
 * Only a `"body"` type and a caption (`"label"` / `"innerLabel"`, isCaptionText) are measured: a `"source"` body is drawn by
 * the shape's own renderer rather than by the shared typesetting these metrics
 * come from, and a `"slots"` type holds no single body to place against the
 * shape. A caption is sized from its own text, so it cannot overflow
 * and is only looked at for where its lines start.
 */
const diagnoseObjectText = (object: ObjectDoc): Diagnostic[] => {
	const definition = standardObjectDocDefinitions.get(object.type);
	const textType = definition?.features.text;
	if (
		definition === undefined ||
		(textType !== "body" && !isCaptionText(textType))
	) {
		return [];
	}
	const body = object as TextBodyDoc;
	const text = body.text;
	if (text === undefined || isEmptyRichText(text)) {
		return [];
	}
	const typeDefaults = resolveBodyStyleDefaults(definition);
	const font = resolveBodyFont(body, typeDefaults);
	if (isCaptionText(textType)) {
		return diagnoseUnwrappedTextLineStarts(object, text, font);
	}
	const boxWidth = resolveWrapBoxWidth(body, definition);
	if (boxWidth === null) {
		// A `text` in its label layout is drawn at whatever width it comes to. The
		// other ways to have no wrap width (an ellipse storing no width) are not a
		// layout that leaves the text unwrapped, and are passed over.
		return object.type === "text" && body.textLayout !== "block"
			? diagnoseUnwrappedTextLineStarts(object, text, font)
			: [];
	}
	const drawnHeight = resolveDrawnHeight(
		body,
		definition,
		boxWidth,
		text,
		font,
	);
	if (drawnHeight === null) {
		return [
			{
				severity: "error",
				objectId: object.id,
				message: `no height of ${object.type} ${boxWidth}px wide holds its text: however tall the shape is drawn, its text region cannot hold the text (font ${font.fontSize}px), so widen the shape or shorten the text`,
			},
		];
	}
	const resolution = resolveContentBox({
		...body,
		width: boxWidth,
		height: drawnHeight.height,
	});
	if (resolution.kind !== "region") {
		return [];
	}
	const box = resolution.rect;
	const lines = layoutTextLines(text, font, box.width);
	return [
		// Only a stored height can be overflowed: a shape leaving it out is drawn
		// at whatever height its text needs (calcAutoShapeHeight).
		...(typeof body.height === "number"
			? diagnoseTextOverflow(
					object,
					{ width: boxWidth, height: body.height },
					box,
					font,
					lines,
				)
			: []),
		// Only the frame basis has anything to check: a body placed on the declared
		// region is laid out inside that very region and cannot leave it. And only
		// against a height something drew — the stand-in's 0-tall region would
		// read as overflowed by any text at all (see DrawnHeight).
		...(body.textVerticalBasis === "frame" && drawnHeight.heightIsDrawn
			? diagnoseDecorationOverlap(
					object,
					box,
					resolution.declaredRegion,
					font,
					lines,
					resolveBodyVerticalAlign(body, typeDefaults),
				)
			: []),
		...diagnoseObjectTextLineStarts(object, text, box.width, font, lines),
	];
};

/**
 * What the object's type reports about content it lays out itself and the box
 * cannot hold (`ObjectDocDefinition.diagnoseOverflow`), each message an error on
 * the object. Empty for a type that declares no such check.
 */
const diagnoseDeclaredOverflow = (object: ObjectDoc): Diagnostic[] => {
	const diagnoseOverflow = standardObjectDocDefinitions.get(
		object.type,
	)?.diagnoseOverflow;
	if (diagnoseOverflow === undefined) {
		return [];
	}
	offerNodeTextMeasurement();
	return diagnoseOverflow(object).map((message) => ({
		severity: "error",
		objectId: object.id,
		message,
	}));
};

/**
 * The finding about an object of a `geometry: "point"` type that declares no box,
 * empty for every other object. Such a doc holds the corner it is drawn from and
 * nothing else, so the declaration is the only statement of its box
 * (`ObjectDocDefinition.bounds`): without one the object has no box at all, and
 * every op working off one — reporting bounds, aligning, distributing, finding
 * overlaps — passes it over.
 *
 * A warning rather than an error: the document is sound, and the gap is in the
 * shape set.
 */
const diagnoseObjectBounds = (object: ObjectDoc): Diagnostic[] => {
	const definition = standardObjectDocDefinitions.get(object.type);
	if (definition === undefined || !isMissingBounds(definition)) {
		return [];
	}
	return [
		{
			severity: "warning",
			objectId: object.id,
			message: `${object.type} stores no size and declares no box of its own, so it has no box at all: it is left out of bounds, alignment, distribution and overlap checks (ObjectDocDefinition.bounds)`,
		},
	];
};

/**
 * The finding about a shape stored with an extent of 0 on either axis, empty for
 * every other object. The parser takes 0 as a size, yet such a shape is drawn
 * as a line or as nothing, and leaves next to no box to select it by. An
 * absent field (a height autoHeight leaves out) is not a 0.
 *
 * A warning rather than an error: the document is sound, and a file someone
 * made this way still has to open.
 */
const diagnoseZeroSize = (object: ObjectDoc): Diagnostic[] => {
	const definition = standardObjectDocDefinitions.get(object.type);
	if (definition === undefined) {
		return [];
	}
	const extentFields = collectGeometryExtentKeys(definition.features.geometry);
	const storedFields = object as Record<string, unknown>;
	const zeroFields = extentFields.filter((field) => storedFields[field] === 0);
	if (zeroFields.length === 0) {
		return [];
	}
	const extentText = extentFields
		.map((field) => `${field} ${String(storedFields[field] ?? "unset")}`)
		.join(", ");
	return [
		{
			severity: "warning",
			objectId: object.id,
			message: `${object.id} (${object.type}) is stored with ${zeroFields.join(" and ")} 0 (${extentText}), so it is drawn as a line or not at all and is hard to select. resize_objects cannot scale it up from 0: ${describeRecreateFix(object, definition, "a size")}`,
		},
	];
};

/**
 * How to replace a shape no tool can resize: delete it and add it again, or,
 * for a type add_objects cannot make (an svg, an image), whose deletion would
 * lose it for good, edit the file.
 *
 * @param what - What the shape is to be given, as in "at a size"
 */
const describeRecreateFix = (
	object: ObjectDoc,
	definition: ObjectDocDefinition,
	what: string,
): string =>
	definition.factory === undefined
		? `add_objects cannot make a "${object.type}", so do not delete it: give it ${what} by editing the file (read_drawing_guide "json-format")`
		: `delete it with delete_objects and add it again with add_objects at ${what} (parentGroupId keeps it in its group), then reconnect the connectors attached to it, which are deleted with it`;

/**
 * Whether the box a shape's stored extents give is finite. Only an ellipse's
 * can fail to be, its width being twice a radius; resize_objects refuses such a
 * box (`planResize` in @jiscribe/doc's ops/place.ts).
 */
const hasFiniteStoredBox = (
	object: ObjectDoc,
	definition: ObjectDocDefinition,
): boolean => {
	if (definition.features.geometry !== "ellipse") {
		return true;
	}
	const storedFields = object as Record<string, unknown>;
	return collectGeometryExtentKeys("ellipse").every((field) => {
		const radius = storedFields[field];
		return typeof radius !== "number" || Number.isFinite(radius * 2);
	});
};

/** The update_connectors argument that brings one connector value back. */
const toConnectorFixArg = (value: GeometryValueOverMax): string => {
	switch (value.kind) {
		case "freeEnd":
			return `${value.field.startsWith("source.") ? "sourcePoint" : "targetPoint"} (its free end)`;
		case "labelOffset":
			return "labelOffset";
		default:
			return "points (its corners)";
	}
};

/**
 * The edits that bring a shape's values back within the bound, each through a
 * tool that takes it there whatever the shape holds meanwhile: the write-back
 * check judges a shape already past the bound as a whole, so the steps may pass
 * through other values past it on the way.
 */
const describeOverMaxFix = (
	object: ObjectDoc,
	definition: ObjectDocDefinition,
	values: readonly GeometryValueOverMax[],
): string => {
	const { geometry } = definition.features;
	if (!hasFiniteStoredBox(object, definition)) {
		return `resize_objects cannot scale a box that is not finite: ${describeRecreateFix(object, definition, "a size and position")}`;
	}
	if (geometry === "poly") {
		return "give it points within the bound with set_points_many (set_positions moves every vertex alike, so it cannot bring one back on its own)";
	}
	if (geometry === "route") {
		const args = [...new Set(values.map(toConnectorFixArg))];
		return `give it values within the bound with update_connectors: ${args.join(", ")}`;
	}
	const extentFields = collectGeometryExtentKeys(geometry);
	const isSizeOver = values.some(
		(value) =>
			extentFields.includes(value.field) ||
			(geometry === "point" && value.field === "width"),
	);
	return isSizeOver
		? "resize it with resize_objects, then move it with set_positions (a resize keeps the top-left of its box where it was)"
		: "move it with set_positions";
};

/**
 * The finding about a shape holding a coordinate or size past
 * `GEOMETRY_MAGNITUDE_MAX` either way, empty for every other object. The
 * parser takes such a value, yet a capture or an export of the whole canvas,
 * which has to take the shape in, draws the rest too small to read or not at all.
 *
 * A warning rather than an error: the document is sound, and a file someone
 * made this way still has to open. The tools refuse to bring a shape there
 * (checkCanvasWrite in ./file).
 *
 * @param values - What findGeometryValuesOverMax found on this object, in whichever document holds it; empty for none
 */
const diagnoseGeometryOverMax = (
	object: ObjectDoc,
	values: readonly GeometryValueOverMax[],
): Diagnostic[] => {
	const definition = standardObjectDocDefinitions.get(object.type);
	if (definition === undefined || values.length === 0) {
		return [];
	}
	const valuesText = values
		.map((value) => `${value.field} ${String(value.value)}`)
		.join(", ");
	return [
		{
			severity: "warning",
			objectId: object.id,
			message: `${object.id} (${object.type}) holds ${valuesText}, past the ${GEOMETRY_MAGNITUDE_MAX} px either way a stored coordinate or size may be, so a capture or an export of the whole canvas, which has to take it in, draws the rest too small to read or not at all: ${describeOverMaxFix(object, definition, values)}`,
		},
	];
};

/** What findGeometryValuesOverMax finds in every document of the file, by the id of the object holding it. */
const groupGeometryValuesOverMax = (
	doc: CanvasDoc,
): ReadonlyMap<string, GeometryValueOverMax[]> => {
	const valuesById = new Map<string, GeometryValueOverMax[]>();
	for (const value of findFileGeometryValuesOverMax(doc)) {
		const values = valuesById.get(value.objectId) ?? [];
		values.push(value);
		valuesById.set(value.objectId, values);
	}
	return valuesById;
};

/**
 * The finding about one connector's label, empty when it has room to be drawn in.
 *
 * A warning rather than an error: what the label runs over is the shapes' fill,
 * which leaves both readable often enough that this is a thing to look at rather
 * than a thing that is broken.
 */
const diagnoseConnectorLabel = (
	connector: ObjectDoc,
	objectsById: ReadonlyMap<string, ObjectDoc>,
): Diagnostic[] => {
	const fit = calcConnectorLabelFit(connector, objectsById);
	if (fit === null || fit.textWidth <= fit.gap) {
		return [];
	}
	return [
		{
			severity: "warning",
			objectId: connector.id,
			message: `label "${fit.text}" is ${round(fit.textWidth)}px wide but only ${round(fit.gap)}px is free between ${fit.sourceId} and ${fit.targetId}, so the label is drawn over them (font ${fit.fontSize}px); set label.offset to push it off the line, or widen the gap`,
		},
	];
};

/**
 * The finding about where a connector's label breaks, empty when it breaks
 * nowhere awkward. Nothing wraps a label, so the breaks looked at are the ones
 * the author typed — but a line still opens with whatever follows them.
 */
const diagnoseConnectorLabelLineStarts = (
	connector: ObjectDoc,
): Diagnostic[] => {
	const label = resolveConnectorLabel(connector);
	if (label === null) {
		return [];
	}
	const prohibitions = findLineStartProhibitions(
		label.text,
		layoutTextLines(label.text, label.font),
	);
	if (prohibitions.length === 0) {
		return [];
	}
	return [
		{
			severity: "warning",
			objectId: connector.id,
			// A label only reaches here by carrying a break, so the breaks are shown
			// rather than taken — a diagnostic message is one line.
			message: `label "${richTextToPlain(label.text).replace(/\n/g, "\\n")}" breaks a line before a character Japanese typesetting keeps off a line head: ${describeLineStartProhibitions(prohibitions)} (font ${label.font.fontSize}px)`,
		},
	];
};

/** The connector fields {@link diagnoseConnectorConnectPoints} reads. */
type ConnectorEndsDoc = ObjectDoc & {
	source?: EndpointRef;
	target?: EndpointRef;
};

/**
 * The findings about a connector's ends naming connect points their owners do not
 * offer (`listConnectPointIds`), one per such end; empty for any other object. An
 * end whose owner is missing or of a type outside the shipped set is passed over,
 * since what that type offers is unknown.
 *
 * A warning rather than an error: the drawing falls back to the owner's center, so
 * the line is still there, just not where the author put it.
 */
const diagnoseConnectorConnectPoints = (
	connector: ObjectDoc,
	objectsById: ReadonlyMap<string, ObjectDoc>,
): Diagnostic[] => {
	if (connector.type !== "connector") {
		return [];
	}
	const ends = connector as ConnectorEndsDoc;
	return (["source", "target"] as const).flatMap((end): Diagnostic[] => {
		const endpoint = ends[end];
		if (
			endpoint === undefined ||
			!isOwnedEndpointRef(endpoint) ||
			endpoint.anchor.kind !== "connectPoint"
		) {
			return [];
		}
		const ownerId = endpoint.owner.id;
		const owner = objectsById.get(ownerId);
		if (owner === undefined) {
			return [];
		}
		const definition = standardObjectDocDefinitions.get(owner.type);
		if (definition === undefined) {
			return [];
		}
		const connectPointId = endpoint.anchor.id;
		const offeredIds = listConnectPointIds(owner, definition);
		if (offeredIds.includes(connectPointId)) {
			return [];
		}
		const cause =
			definition.extraConnectPointIds === undefined
				? `${owner.type} offers only ${offeredIds.join(", ")}`
				: `the part of ${ownerId} it belonged to is gone (on an erEntity, a column deleted since)`;
		return [
			{
				severity: "warning",
				objectId: connector.id,
				message: `the ${end} end names connect point "${connectPointId}", which ${ownerId} (${owner.type}) does not offer, so it is drawn at the center of ${ownerId}: ${cause}; re-anchor it with update_connectors`,
			},
		];
	});
};

/** How each end a head sits on is named in a finding: a connector's by the object it leaves or enters, a polyline's by its point. */
const ARROW_END_NAMES = {
	connector: { startArrow: "source end", endArrow: "target end" },
	polyline: { startArrow: "first point", endArrow: "last point" },
} as const;

/**
 * The findings about a connector's or a polyline's arrowheads drawn over the
 * line's first bend from their end, one per such head
 * ({@link import("./arrowHeadBends").findArrowHeadsOverBends}); empty for any
 * other object.
 *
 * A warning rather than an error: the line is all there, only its head points
 * off it. The fix named is the bend's position, never redrawing the route —
 * `route_connectors` shortens an end segment in a narrow gap itself, so it can
 * be what put the bend there.
 */
const diagnoseArrowHeadBends = (
	object: ObjectDoc,
	objectsById: ReadonlyMap<string, ObjectDoc>,
): Diagnostic[] =>
	findArrowHeadsOverBends(object, objectsById).map(
		({ end, arrow, bendDistance, headLength }) => {
			const isConnector = object.type === "connector";
			const endName =
				ARROW_END_NAMES[isConnector ? "connector" : "polyline"][end];
			const headText = headLength.toFixed(1);
			const fix = isConnector
				? `move that bend at least ${headText}px from the end (update_connectors), or move the shapes further apart`
				: `move that bend at least ${headText}px from the end`;
			return {
				severity: "warning",
				objectId: object.id,
				message: `${end} (${arrow}) is drawn ${headText}px back along the line, but the line bends ${bendDistance.toFixed(1)}px from its ${endName}, so the arrowhead covers the bend: ${fix}`,
			};
		},
	);

/**
 * Each document's objects by id, keyed by the canvas object holding the document
 * (undefined for the file's own): a connector's ends are looked up in its own
 * document only, whose coordinates its route is in.
 */
const indexObjectsByDocument = (
	placedObjects: readonly PlacedObject[],
): ReadonlyMap<string | undefined, ReadonlyMap<string, ObjectDoc>> => {
	const objectsByCanvasId = new Map<string | undefined, ObjectDoc[]>();
	for (const { object, canvasId } of placedObjects) {
		const objects = objectsByCanvasId.get(canvasId) ?? [];
		objects.push(object);
		objectsByCanvasId.set(canvasId, objects);
	}
	return new Map(
		[...objectsByCanvasId].map(([canvasId, objects]) => [
			canvasId,
			indexObjectsById(objects),
		]),
	);
};

/** The finding a whole-document check keyed to this object, as a list to spread. */
const readFinding = (
	findings: ReadonlyMap<ObjectDoc, Diagnostic>,
	object: ObjectDoc,
): Diagnostic[] => {
	const finding = findings.get(object);
	return finding === undefined ? [] : [finding];
};

/**
 * Checks every object's text against the space its shape actually leaves for it:
 * the text is wrapped at
 * {@link import("./resolveContentBox").resolveContentBox}'s width with
 * {@link import("./measureWrappedText").measureWrappedText} — the canvas's own
 * line breaking, against the canvas's own font files — and the lines it comes to
 * are compared with the content box's height.
 *
 * A connector's label is checked too, against the room between the two shapes it
 * runs between rather than against a box of its own: the label is drawn over the
 * line at its own width, so one wider than the space between the shapes lands on
 * top of them ({@link import("./connectorLabelFit").calcConnectorLabelFit}, which
 * also names the arrangements too free-form to judge).
 *
 * Where the lines fall is looked at as well as how many there are: a line opening
 * with a character Japanese typesetting keeps off a line head — a full stop, a
 * closing bracket ({@link import("./lineStartProhibition").LINE_START_PROHIBITED_CHARACTERS})
 * — is a warning, one per text however many of its lines offend. The canvas
 * breaks lines the way the browser does and the browser applies no such rule, so
 * this is an appearance the author changes in the wording or the width rather
 * than a fault the drawing could fix. Text nothing wraps — a `text` in its label
 * layout, a label its type hangs outside the box — is looked at too, laid out as
 * authored, so the lines are the ones the author's newlines open.
 *
 * A body placed on the shape's whole height (`textVerticalBasis: "frame"`) is
 * additionally checked against the region its type declares: a block reaching
 * past it is a warning, the declared region being where the type's author
 * promises the shape's own decoration is not
 * ({@link diagnoseDecorationOverlap}).
 *
 * Content a type lays out by a rule of its own — a `record`'s compartments, an
 * `erEntity`'s one-line column slots — is checked by the type itself where it
 * declares how (`ObjectDocDefinition.diagnoseOverflow`), each finding an error
 * on the object ({@link diagnoseDeclaredOverflow}).
 *
 * A connector end naming a connect point its owner does not offer — a column an
 * ER entity no longer has — is drawn at the owner's center, and is a warning
 * ({@link diagnoseConnectorConnectPoints}).
 *
 * An arrowhead longer than the stretch of line it is drawn along — a connector's
 * or a polyline's end segment shorter than the head before the line bends — is
 * drawn across the bend and points off the line, and is a warning
 * ({@link diagnoseArrowHeadBends}). Passed over are a connector the canvas routes
 * itself (one with no stored `points`), an end on a connect point its owner's
 * type declares, and an end that cannot be resolved from the document alone (an
 * owner missing or outside the shipped set).
 *
 * A shape stored with a width or height of 0 — an ellipse's rx or ry — is
 * drawn as a line or not at all, and is a warning ({@link diagnoseZeroSize}).
 * So is a shape holding a coordinate or size past `GEOMETRY_MAGNITUDE_MAX`
 * either way ({@link diagnoseGeometryOverMax}).
 *
 * What a reader cannot see as drawn is a warning too: an svg whose markup
 * refers to an id an svg drawn before it also defines, the two sharing one page
 * ({@link import("./svgIdCollisions").diagnoseSvgIdCollisions}). Whether an
 * image's file is there is a matter of the disk rather than the document, and is
 * `diagnoseImageSources` in `./file`.
 *
 * Text in a font stack naming no family the canvas ships — or none installed
 * here, the default family's included — is measured by estimate, so every
 * finding above is approximate for it; each such stack is named in one
 * document-wide warning ({@link import("./unmeasuredFonts").diagnoseUnmeasuredFonts}).
 *
 * Only text that cannot be read where it is drawn is reported as an error.
 * Spacing, aspect ratio and the other matters of style are deliberately left out:
 * the errors answer "would a reader see the text cut off", which is a fact about
 * the document rather than a matter of taste.
 *
 * Objects the text checks pass over: types whose text the box does not hold (a
 * caption (`features.text: "label"` / `"innerLabel"`) sized from its own text — whose line heads
 * are still looked at — a `record`'s text-sized bands, a shape with no text), objects with no text, a
 * shape storing no width to wrap at (an `ellipse`), and types outside the
 * shipped set. Text nothing wraps (a `text` in its label layout and a
 * caption (`"label"` / `"innerLabel"`), whose boxes are measured from the text
 * itself) cannot overflow, and only its line heads are looked at. The overflow check additionally passes over an object with no stored `height`,
 * which is sized from its text on every read — but where its lines fall is still
 * looked at, the width being the author's. A `geometry: "point"` object whose
 * type declares no size is reported as a warning ({@link diagnoseObjectBounds}):
 * nothing can measure a box the type never stated, and that is a gap in the
 * shape set rather than a fact about the document. A type whose body is source its own
 * renderer lays out (`features.text: "source"`, Markdown) is not measured here
 * either: a body the caller measured on a drawn canvas
 * (`options.measuredSourceText`) is judged from that measurement, and the rest
 * of that type's objects holding text are named in one document-wide warning
 * per type, after the per-object findings and before the font warnings.
 *
 * Every document of the file is checked: the objects inside a canvas object
 * come straight after it, each finding on them carrying `canvasId`, and a
 * connector's ends are looked up in its own document. The svgs of every
 * document are drawn into one page, so their ids are compared across the file.
 *
 * @param doc - A parsed document, as `validateDoc` returns; group children and canvas objects' embedded documents are checked along with the objects at the root
 * @param options - Omitted, every `"source"` body is left unchecked; see {@link DiagnoseDocOptions}
 * @returns One error per overflowing object (a measured `"source"` body included) and per message a type's declared overflow check returns, in document order, plus a warning per text whose lines start where typesetting forbids, per frame-placed body reaching outside its type's declared region, per connector whose label does not fit between its shapes, per connector end naming a connect point its owner does not offer, per arrowhead drawn over its line's first bend, per point-geometry object whose type declares no size, per shape stored with a zero extent, per shape holding a coordinate or size past the bound, and per svg referring to an id an earlier svg defines — all of these on their object, in drawing order (a canvas object's embedded objects straight after it) — then per `"source"` type with text left unmeasured and per font stack measured by estimate (none of these with an `objectId`; the objects are listed in the message); empty when everything fits
 */
export const diagnoseDoc = (
	doc: CanvasDoc,
	options: DiagnoseDocOptions = {},
): Diagnostic[] => {
	const { measuredSourceText } = options;
	const placedObjects = flattenFileObjects(doc);
	const objects = placedObjects.map(({ object }) => object);
	const objectsByIdByCanvasId = indexObjectsByDocument(placedObjects);
	const svgIdCollisions = diagnoseSvgIdCollisions(objects);
	const geometryValuesOverMax = groupGeometryValuesOverMax(doc);
	return [
		...placedObjects.flatMap(({ object, canvasId }) => {
			const objectsById = objectsByIdByCanvasId.get(canvasId) ?? new Map();
			const findings = [
				...diagnoseObjectText(object),
				...diagnoseMeasuredSourceText(object, measuredSourceText),
				...diagnoseDeclaredOverflow(object),
				...diagnoseObjectBounds(object),
				...diagnoseZeroSize(object),
				...diagnoseGeometryOverMax(
					object,
					geometryValuesOverMax.get(object.id) ?? [],
				),
				...diagnoseConnectorLabel(object, objectsById),
				...diagnoseConnectorLabelLineStarts(object),
				...diagnoseConnectorConnectPoints(object, objectsById),
				...diagnoseArrowHeadBends(object, objectsById),
				...readFinding(svgIdCollisions, object),
			];
			return canvasId === undefined
				? findings
				: findings.map((finding) => ({ ...finding, canvasId }));
		}),
		...diagnoseUncheckedSourceText(objects, measuredSourceText),
		...diagnoseUnmeasuredFonts(objects),
	];
};
