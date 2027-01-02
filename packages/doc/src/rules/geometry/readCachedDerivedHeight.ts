import { readNumber } from "./readGeometryFields";
import type { ObjectRecord } from "../../model/objects/base/ObjectRecord";
import { isRichText } from "../../model/objects/types/text/RichText";
import { isTextVerticalBasis } from "../../model/objects/types/text/TextVerticalBasis";
import type { ObjectDocDefinition } from "../../plugin/ObjectDocDefinition";
import { resolveAutoHeightPaddingEm } from "../text/block/autoHeightComfortPadding";
import { calcAutoShapeHeight } from "../text/block/calcAutoShapeHeight";
import { calcOneLineAutoHeight } from "../text/block/calcOneLineAutoHeight";
import { supportsAutoHeight } from "../text/block/supportsAutoHeight";
import type { TextMeasureFont } from "../text/measure/TextMeasureFont";
import type { TextMeasurement } from "../text/measure/TextMeasurement";
import { adoptTextMeasurement } from "../text/measure/textMeasurementSlot";
import { readBodyTextStyleDefaults } from "../text/object/readBodyTextStyleDefaults";
import { resolveDocBodyFont } from "../text/object/resolveDocBodyFont";

/**
 * Font the body of `object` is measured with: the type's own body defaults resolved
 * into whatever the object states itself ({@link resolveDocBodyFont}), the defaults
 * being the one part of it this layer has to look up.
 */
const resolveBodyFont = (
	object: ObjectRecord,
	definition: ObjectDocDefinition,
): TextMeasureFont =>
	resolveDocBodyFont(object, readBodyTextStyleDefaults(definition));

/**
 * Fields of an object that cannot move its derived height, so that changing one
 * does not throw the derivation away ({@link calcDerivationInputs}). Its position
 * is the whole list: the region a type declares is in the shape's own
 * coordinates, taken from its size and the fields its outline reads, and an op
 * that only moves the object leaves every one of those alone.
 */
const POSITION_FIELDS: ReadonlySet<string> = new Set(["x", "y"]);

/**
 * Everything about `object` the derivation reads, as one string to compare
 * against the string a cached height was derived under. Every field but its
 * position goes in, rather than the handful the shipped types happen to read:
 * `textRegion` takes the whole doc, so a type may read any field it declares,
 * and a field left out here would hand back a height derived before it changed.
 */
const calcDerivationInputs = (object: ObjectRecord): string =>
	JSON.stringify(
		Object.keys(object)
			.filter((field) => !POSITION_FIELDS.has(field))
			.sort()
			.map((field) => [field, object[field]]),
	);

/**
 * The last height derived for an object, kept against the object itself: the
 * ops mutate the objects they are given in place, so the identity that survives
 * an op is the identity to cache against. Module-level and weak, so an entry
 * lives exactly as long as the document holding the object and no doc has to be
 * closed for it to go.
 *
 * An entry is used only where every input it was derived under still reads the
 * same — the object's own fields, the type's definition, and the adopted
 * measurement — since any of them moving moves the answer. The measurement is
 * held by identity rather than by a version number: it is sealed for the life of
 * the process, so this only ever misses after a test has replaced it.
 */
const derivedHeightCache = new WeakMap<
	ObjectRecord,
	{
		definition: ObjectDocDefinition;
		measurement: TextMeasurement;
		inputs: string;
		height: number;
	}
>();

/**
 * The height the text of `object` needs ({@link calcAutoShapeHeight}), for a type
 * whose height its text decides (`supportsAutoHeight`). A function of the text,
 * the width, the styling and the basis its body is placed against, any of which
 * the op about to run may just have changed, so it is re-derived whenever any of
 * them reads differently and only then — which is what stops a batch op from
 * measuring the same untouched object once per pass.
 *
 * The last height stands while the object is the same one, its fields besides its
 * position serialise the same, and the definition and the adopted measurement are
 * the ones it was derived under. The fields are compared by content, so a write
 * in place, at any depth, is noticed.
 *
 * A text that fits at no height reads as the one-line box the canvas gives such a
 * shape before its first measurement ({@link calcOneLineAutoHeight}), so the ops
 * place and size a visible box rather than a 0-tall one.
 *
 * @param object - The object to derive for, whose identity is the cache key; its own `height` is part of the comparison and not otherwise read
 * @param definition - The definition of the object's type
 * @returns The height in px, or null for a type whose height is not the text's to decide
 */
export const readCachedDerivedHeight = (
	object: ObjectRecord,
	definition: ObjectDocDefinition,
): number | null => {
	// The region test narrows the type only: a type supportsAutoHeight accepts is
	// a "body" one, which always declares a region (resolveDocDefinitions).
	if (definition.textRegion === undefined || !supportsAutoHeight(definition)) {
		return null;
	}
	const measurement = adoptTextMeasurement();
	const inputs = calcDerivationInputs(object);
	const cached = derivedHeightCache.get(object);
	if (
		cached !== undefined &&
		cached.definition === definition &&
		cached.measurement === measurement &&
		cached.inputs === inputs
	) {
		return cached.height;
	}
	const font = resolveBodyFont(object, definition);
	const paddingEm = resolveAutoHeightPaddingEm(definition);
	const height =
		calcAutoShapeHeight(
			{ ...object, width: readNumber(object.width), height: 0 },
			isRichText(object.text) ? object.text : "",
			font,
			definition.textRegion,
			// An unknown value reads as the default rather than as an error: the ops
			// also run over objects the parser has not stripped, and the field is a
			// pure enum there too.
			isTextVerticalBasis(object.textVerticalBasis)
				? object.textVerticalBasis
				: undefined,
			paddingEm,
		) ?? calcOneLineAutoHeight(font, paddingEm);
	derivedHeightCache.set(object, {
		definition,
		measurement,
		inputs,
		height,
	});
	return height;
};
