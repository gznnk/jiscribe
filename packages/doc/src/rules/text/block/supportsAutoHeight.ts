import type { ObjectFeatures } from "../../../model/objects/types/ObjectFeatures";

/**
 * Whether a type's `height` may be left out of the document, the height then
 * following the text it holds (`calcAutoShapeHeight`). The Doc type answers the
 * same question at compile time (`SupportsAutoHeight` in CreateObjectType), which
 * is what makes such a type's `height` optional there.
 *
 * True for a type that stores a `height` at all (`geometry: "rect"`), carries one
 * body of text as `"body"` — laid out inside its box, in the region the type
 * declares (`ObjectDocDefinition.textRegion`, which such a type must declare) —
 * and has not denied it (`ObjectFeatures.autoHeight: false`). A
 * caption (`"label"` / `"innerLabel"`), sized from its own text rather than the box, a type
 * dividing its box into slots, and one storing no height have nothing to derive
 * a height from, so their `height` stays required. So does a `text: "source"`
 * shape: its body is not drawn by the shared text layout, so a height measured
 * from the source as wrapped plain text is not the height it is drawn at.
 *
 * @param features - The type's features; nothing outside them is read, so the answer is a fact about the type
 * @returns True when the document may omit `height` for this type
 */
export const supportsAutoHeight = (features: ObjectFeatures): boolean =>
	features.geometry === "rect" &&
	features.text === "body" &&
	features.autoHeight !== false;
