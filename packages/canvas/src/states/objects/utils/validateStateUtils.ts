import {
	isArray,
	isBoolean,
	isCssSafeValue,
	isNumber,
	isString,
} from "@jiscribe/basic-validators";
import {
	ARROW_SCALE_MAX,
	ARROW_SCALE_MIN,
	CORNER_RADIUS_MIN,
	STROKE_WIDTH_MIN,
	isArrowType,
	isOwnedEndpointRef,
	GEOMETRY_SIZE_MIN,
	isPoly,
	isRoute,
	isStrokeDashType,
	isTextAlign,
	FONT_SIZE_MIN,
	isTextRows,
	BODY_TEXT_SLOT_ID,
	isPlainText,
	isSingleBodyText,
	isTextLinkUrl,
	isVerticalAlign,
	isAutoColor,
	OPACITY_MAX,
	OPACITY_MIN,
	TEXT_RUN_MARK_KEYS,
	validateEndpointRef,
} from "@jiscribe/doc";
import type {
	ArrowStyleDoc,
	FillStyleDoc,
	RadiusStyleDoc,
	StrokeStyleDoc,
	LABEL_TEXT_KEYS,
	GeometryType,
	ObjectType,
	InlineTextStyle,
	RichText,
	TextRunMarks,
	TextRunStyle,
	TextSlot,
	TextSlotStyle,
	TextType,
	TransformFeatures,
} from "@jiscribe/doc";
import { isTransform } from "@jiscribe/geometry";

import { isCssColor } from "../../../foundation/color/isCssColor";
import { isTextStyleState } from "../base/TextStyleState";
import { isTransformState } from "../base/TransformState";
import type { TextSlots } from "../types/TextSlots";

/**
 * Shared helpers for validating clipboard-derived `ObjectState` (= arbitrary untrusted objects)
 * by type. They use the type-guard style returning boolean, consistent with the state layer's
 * existing guards (`isTransformState` / `isTextStyleState` / `isGroupState`, etc.).
 *
 * Two checks are applied to style strings, and they answer different questions.
 * `isCssSafeValue` rejects CSS injection; `isValidColorValue` additionally asks whether the
 * value is a color at all. The latter is browser-only (`CSS.supports`), which is why it can
 * be used here and not in the schema-layer guards: everything below runs behind
 * `isClipboardData`, i.e. only where a paste happens.
 *
 * That browser dependency also means a color cannot be exercised from the node test suite —
 * calling into `isCssColor` there throws. Colors are covered by the paste e2e instead; the
 * unit tests here stay on what node can reach (ranges, enums, the `"auto"` sentinel, and
 * injection strings, which `isCssSafeValue` rejects before `CSS` is ever touched).
 *
 * Which fields a style group holds is not restated here: each group's table is keyed by the
 * very type the doc-side one is (`Record<keyof StrokeStyleDoc, …>`, ...), so a field the
 * group gains has to be given a check on both sides or fails to compile on both. Only the
 * predicates differ between the two boundaries — the column of fields cannot.
 */
export type StateRecord = Record<string, unknown>;

/**
 * Validates a required numeric field: it must be a number and, when `min` is given, meet the lower bound.
 * The bound itself is never written here — it is passed in from the constant the
 * field's group declares (GEOMETRY_SIZE_MIN and friends), which the doc side reads
 * as well, so the two boundaries cannot come to hold different numbers.
 */
const isValidRequiredNumber = (value: unknown, min?: number): boolean =>
	isNumber(value) && (min === undefined || value >= min);

/** Validates that id is a non-empty string and type matches the expected value. */
export const hasValidIdAndType = (o: StateRecord, type: ObjectType): boolean =>
	isString(o.id) && o.id.length > 0 && o.type === type;

/**
 * Validates Frame geometry (cx / cy / width / height are numbers).
 * width / height have minimum: 0 in the schema (positions cx / cy have no lower bound).
 */
export const isValidFrameState = (o: StateRecord): boolean =>
	isNumber(o.cx) &&
	isNumber(o.cy) &&
	isValidRequiredNumber(o.width, GEOMETRY_SIZE_MIN) &&
	isValidRequiredNumber(o.height, GEOMETRY_SIZE_MIN);

/**
 * Validates the height-follows-the-text flag (ObjectState.autoHeight): true or
 * absent for a shape whose doc stores a `height` to leave out, absent for every
 * other geometry. This is the clipboard boundary, and the flag decides whether
 * the mapper writes a `height` at all, so a stray one would save a doc missing a
 * field its type requires.
 *
 * @param o - The state record to check
 * @param geometry - The type's declared geometry; only `"rect"` may carry the flag
 */
export const isValidAutoHeightState = (
	o: StateRecord,
	geometry: GeometryType,
): boolean =>
	o.autoHeight === undefined || (geometry === "rect" && o.autoHeight === true);

/**
 * Validates the points array of a poly or route geometry. `minPoints` is the minimum point count,
 * which each poly type declares beside its features (POLYLINE_MIN_POINTS /
 * POLYGON_MIN_POINTS) and passes to the Doc-side `validatePolyFields` as well.
 *
 * `allowHandles` is true for the poly geometry, whose vertices' handles, where
 * present, are offsets of finite numbers (isPoly); the route geometry (a
 * connector) refuses a vertex holding a handle at all, since a paste reaches the
 * state through this check alone and would otherwise put one there.
 */
export const isValidPolyState = (
	o: StateRecord,
	minPoints: number,
	allowHandles: boolean,
): boolean => {
	if (allowHandles) {
		return isPoly(o) && o.points.length >= minPoints;
	}
	return (
		isRoute(o) &&
		o.points.length >= minPoints &&
		o.points.every(
			(point: Record<string, unknown>) =>
				point.handleIn === undefined && point.handleOut === undefined,
		)
	);
};

/**
 * Connector invariant: at least one endpoint must be owned.
 * Both ends free (no owner) is equivalent to ink(polyline) and invalid as a connector.
 * Corresponds to the same-named rule in the Doc-side `validateConnectorDoc`.
 */
export const hasOwnedEndpoint = (source: unknown, target: unknown): boolean =>
	isOwnedEndpointRef(source) || isOwnedEndpointRef(target);

/**
 * Validates a value used as a color: safe to put in a CSS context, and a color the CSS
 * parser recognises. The two are independent — `"notacolor"` is safe but not a color,
 * `"red; } body {"` is a color-ish prefix but not safe — so both have to hold.
 *
 * The `"auto"` sentinel (theme-following, issue #38) is checked first: `CSS.supports` does
 * not know it, and it is what several shapes carry by default, so reaching `isCssColor`
 * with it would reject ordinary documents.
 *
 * Browser-only, through `isCssColor`. Every caller sits behind `isClipboardData`.
 *
 * @param value - Value to check; non-strings fail at `isCssSafeValue` without reaching `CSS`
 */
export const isValidColorValue = (value: unknown): boolean =>
	isCssSafeValue(value) && (isAutoColor(value) || isCssColor(value));

/** Validates TransformState (rotation / scaleX / scaleY are numbers). */
export const isValidTransformState = (o: StateRecord): boolean =>
	isTransformState(o);

/**
 * Validates the transform fields per flag the type declares
 * (readTransformFeatures): `rotation` / `scaleX` / `scaleY` (isTransform) for
 * `turnAndFlip`, `lockAspectRatio` absent or boolean for `aspectLock`. A field of a
 * flag left undeclared is not checked: the canvas reads past it
 * (readTransformedFrame) and the mapper writes none back.
 *
 * @param o - The state, read as a plain record
 * @param features - The type's readTransformFeatures
 */
export const isValidDeclaredTransformState = (
	o: StateRecord,
	features: TransformFeatures,
): boolean =>
	(!features.turnAndFlip || isTransform(o)) &&
	(!features.aspectLock ||
		o.lockAspectRatio === undefined ||
		isBoolean(o.lockAspectRatio));

/**
 * Validates the resize floors (ResizeFloorState) any frame state may carry:
 * `minWidth` / `minHeight` absent or numbers, whatever the type declares about
 * its transform.
 */
export const isValidResizeFloorState = (o: StateRecord): boolean =>
	(o.minWidth === undefined || isNumber(o.minWidth)) &&
	(o.minHeight === undefined || isNumber(o.minHeight));

/**
 * How one field's value is checked at the paste boundary: true when the value is
 * admissible. The boolean counterpart of the doc side's `DocFieldValidator`.
 */
export type StateFieldValidator = (value: unknown) => boolean;

/**
 * Builds a validator for a numeric field.
 *
 * @param min - Lower bound, inclusive — the schema's `minimum` for the field; omitted leaves the number unbounded
 * @returns A predicate true for a number meeting the bound
 */
export const numberValidator =
	(min?: number): StateFieldValidator =>
	(value) =>
		isValidRequiredNumber(value, min);

/**
 * Builds a validator for a numeric field bounded at both ends.
 *
 * @param min - Smallest admissible value, inclusive
 * @param max - Largest admissible value, inclusive
 * @returns A predicate true for a number inside the range
 */
export const numberRangeValidator =
	(min: number, max: number): StateFieldValidator =>
	(value) =>
		isNumber(value) && value >= min && value <= max;

/**
 * Validates the fields of one group, each against the validator the group's table
 * gives it — the doc side runs the same walk over a table keyed by the same type
 * (`validateFields`), which is what keeps the two boundaries covering one column
 * of fields.
 *
 * @param o - The untrusted state record to check; keys outside the table are ignored
 * @param validators - The group's table
 * @returns True when every field is unspecified (absent / undefined) or valid
 */
export const hasValidFields = (
	o: StateRecord,
	validators: Readonly<Record<string, StateFieldValidator>>,
): boolean =>
	Object.entries(validators).every(
		([key, isValid]) => o[key] === undefined || isValid(o[key]),
	);

/** The stroke group's fields; colors are held to being colors, unlike on the doc side. */
const strokeStyleValidators = {
	stroke: isValidColorValue,
	strokeWidth: numberValidator(STROKE_WIDTH_MIN),
	strokeDashType: isStrokeDashType,
	strokeOpacity: numberRangeValidator(OPACITY_MIN, OPACITY_MAX),
} as const satisfies Record<keyof StrokeStyleDoc, StateFieldValidator>;

/** The fill group's fields. */
const fillStyleValidators = {
	fill: isValidColorValue,
	fillOpacity: numberRangeValidator(OPACITY_MIN, OPACITY_MAX),
} as const satisfies Record<keyof FillStyleDoc, StateFieldValidator>;

/** A caption's own fields; its background is held to the rule a shape's `fill` is. */
const labelTextStyleValidators = {
	labelFill: fillStyleValidators.fill,
} as const satisfies Record<
	(typeof LABEL_TEXT_KEYS)[number],
	StateFieldValidator
>;

/** The corner-radius group's fields. */
const radiusStyleValidators = {
	rx: numberValidator(CORNER_RADIUS_MIN),
} as const satisfies Record<keyof RadiusStyleDoc, StateFieldValidator>;

/** The arrowhead group's fields. */
const arrowStyleValidators = {
	startArrow: isArrowType,
	endArrow: isArrowType,
	arrowScale: numberRangeValidator(ARROW_SCALE_MIN, ARROW_SCALE_MAX),
} as const satisfies Record<keyof ArrowStyleDoc, StateFieldValidator>;

/** The inline typography, which a slot and every run of its text carry alike. */
const inlineTextStyleValidators = {
	fontColor: isValidColorValue,
	fontSize: numberValidator(FONT_SIZE_MIN),
	fontFamily: isCssSafeValue,
	fontWeight: isCssSafeValue,
	fontStyle: isCssSafeValue,
	textDecoration: isCssSafeValue,
} as const satisfies Record<keyof InlineTextStyle, StateFieldValidator>;

/** A run's marks; a highlight cannot be `"auto"`, which names no color to paint. */
const textRunMarkValidators = {
	link: isTextLinkUrl,
	highlight: (value) => !isAutoColor(value) && isValidColorValue(value),
	code: (value) => value === true,
} as const satisfies Record<keyof TextRunMarks, StateFieldValidator>;

/** Everything a run carries beside its characters. */
const textRunStyleValidators = {
	...inlineTextStyleValidators,
	...textRunMarkValidators,
} as const satisfies Record<keyof TextRunStyle, StateFieldValidator>;

/** A slot's whole styling: the alignment that places the block, plus the inline half. */
const textSlotStyleValidators = {
	textAlign: isTextAlign,
	verticalAlign: isVerticalAlign,
	...inlineTextStyleValidators,
} as const satisfies Record<keyof TextSlotStyle, StateFieldValidator>;

/**
 * Validates a text slot's own styling fields (TextSlotStyle: the alignment and
 * the inline typography) when present; its text and its runs are not read.
 *
 * @param o - The untrusted slot record to check; keys outside TextSlotStyle are ignored
 */
export const isValidTextSlotStyleState = (o: StateRecord): boolean =>
	hasValidFields(o, textSlotStyleValidators);

/** Validates StrokeStyleState's optional fields for type/safety when present. */
export const isValidStrokeStyleState = (o: StateRecord): boolean =>
	hasValidFields(o, strokeStyleValidators);

/** Validates FillStyleState's fill as a color when present. */
export const isValidFillStyleState = (o: StateRecord): boolean =>
	hasValidFields(o, fillStyleValidators);

/** Validates a `text: "label"` caption's own fields (LabelTextStyleState), `labelFill` as a color, when present. */
export const isValidLabelTextStyleState = (o: StateRecord): boolean =>
	hasValidFields(o, labelTextStyleValidators);

/**
 * Validates one run's style beyond its declared types, which `isTextSlot` already
 * checked: CSS-injection safety for every string that is inlined into CSS, strict
 * color validity for fontColor and highlight, the schema's fontSize minimum, and a
 * link that may be opened. A run is inlined into the same CSS wherever it sits, so
 * it is the same boundary as the slot around it.
 */
const isValidTextRunStyle = (style: TextRunStyle): boolean =>
	hasValidFields(style, textRunStyleValidators);

/**
 * A run's style without the marks the paste boundary would refuse: a link that may
 * not be opened, a highlight that is no color. For a run read back from somewhere
 * its style may have been written by others, where the rest of it is still wanted.
 *
 * Browser-only for a run carrying a highlight, as {@link isValidColorValue} is.
 *
 * @param style - The style to read; its typography is not checked
 * @returns `style` itself when every mark it carries is valid
 */
export const omitInvalidTextRunMarks = (style: TextRunStyle): TextRunStyle => {
	const invalidKeys = TEXT_RUN_MARK_KEYS.filter(
		(key) =>
			style[key] !== undefined && !textRunMarkValidators[key](style[key]),
	);
	if (invalidKeys.length === 0) {
		return style;
	}
	const validStyle = { ...style };
	for (const key of invalidKeys) {
		delete validStyle[key];
	}
	return validStyle;
};

/** Validates the styling of every run one body of text is styled in; a plain string carries none. */
const isValidRichTextStyle = (content: RichText): boolean =>
	isString(content) || content.every(isValidTextRunStyle);

/**
 * Validates a slot's own styling and that of every run its text is styled in,
 * row-partitioned content included: a run is inlined into the same CSS wherever
 * it sits, so a row is no less of a boundary than a single body.
 *
 * The slot walks the whole slot table, alignment included. `isTextSlot` already
 * checks the two alignment fields with the same guards, so this re-checks rather
 * than widens — and it is the table, not this call site, that has to grow when
 * the slot gains a field.
 */
const isValidTextSlotStyle = (slot: TextSlot): boolean =>
	isValidTextSlotStyleState(slot) &&
	(isTextRows(slot.text)
		? slot.text.every(isValidRichTextStyle)
		: isValidRichTextStyle(slot.text));

/**
 * Whether the slot keys are the set `textType` declares. A root-form type holds
 * exactly the one `body` slot: the mapper materializes it even for a doc with
 * neither text nor styling (see TextSlotsMapper), so a state missing it, or
 * carrying a key beside it, never came through the mapper. Left unchecked, such
 * a key would be drawn and editable yet dropped on save, since `mapTextStateToDoc`
 * reads only `body`. A `"slots"` type's key set is the type's own to pin
 * (see validateRecordState), and so is a `"pathLabel"` type's
 * (validateConnectorState), so both pass here.
 */
const hasDeclaredTextSlots = (
	text: unknown,
	textType: TextType | undefined,
): boolean => {
	if (!isSingleBodyText(textType)) {
		return true;
	}
	const textSlotIds = Object.keys(text ?? {});
	return textSlotIds.length === 1 && textSlotIds[0] === BODY_TEXT_SLOT_ID;
};

/**
 * Whether every slot's content is a plain string, where the text type holds
 * nothing else (isPlainText): a source-language body, drawn by the shape's own
 * renderer, which reads no run. A run-styled text pasted onto it would be lost
 * on the next save after having been drawn as its characters alone.
 */
const hasPlainTextContent = (
	text: TextSlots | undefined,
	textType: TextType | undefined,
): boolean =>
	!isPlainText(textType) ||
	Object.values(text ?? {}).every((slot) => isString(slot.text));

/**
 * In addition to TextStyleState validity, validates the slot key set and the
 * content form against the type's declared text type, and each slot's styling
 * for CSS safety, color validity, and the fontSize minimum — the boundary checks
 * that `isTextSlot` leaves out because they need browser APIs the schema layer
 * cannot reach.
 *
 * A styling field the type cannot hold goes unreported, as every other field the
 * type's features do not imply does; the mapper drops it on save
 * (`textStyleKeysOf`).
 *
 * @param o - The untrusted state record to check
 * @param textType - The type's `features.text`; decides which slot keys are
 *   admissible (see {@link hasDeclaredTextSlots}) and which content forms are
 *   (see {@link hasPlainTextContent})
 */
export const isValidTextStyleState = (
	o: StateRecord,
	textType: TextType | undefined,
): boolean =>
	isTextStyleState(o) &&
	hasDeclaredTextSlots(o.text, textType) &&
	hasPlainTextContent(o.text, textType) &&
	Object.values(o.text ?? {}).every(isValidTextSlotStyle);

/** Validates RadiusStyleState's rx as a number (minimum: 0 in the schema) when present. */
export const isValidRadiusStyleState = (o: StateRecord): boolean =>
	hasValidFields(o, radiusStyleValidators);

/** Validates arrow ends (startArrow / endArrow) as ArrowType and arrowScale within its range when present. */
export const isValidArrowFields = (o: StateRecord): boolean =>
	hasValidFields(o, arrowStyleValidators);

/**
 * Validates that childIds is a non-empty array of strings.
 * An empty group is a degenerate state where bounds are undefined, and creation paths always
 * produce children, so an empty array is treated as corruption and rejected.
 * Whether the child IDs actually exist in `objects` (self-containedness) is cross-validated by isClipboardData.
 */
export const isValidChildIds = (o: StateRecord): boolean =>
	isArray(o.childIds) && o.childIds.length > 0 && o.childIds.every(isString);

/** Validates that a connector's endpoint reference (EndpointRef) is valid. */
export const isValidEndpointRefState = (ref: unknown): boolean =>
	validateEndpointRef(ref, "").length === 0;
