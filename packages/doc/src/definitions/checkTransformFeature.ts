import type { GeometryType } from "../model/objects/types/GeometryType";
import type { ObjectFeatures } from "../model/objects/types/ObjectFeatures";
import { readTransformMode } from "../model/objects/types/TransformMode";

/** The geometries that store a frame of their own, whose state always carries a transform. */
const FRAME_GEOMETRIES: ReadonlySet<GeometryType> = new Set([
	"rect",
	"ellipse",
	"point",
]);

/**
 * Refuses a type with a frame of its own (geometry `"rect"`, `"ellipse"` or
 * `"point"`) that does not say whether that frame turns: it must declare
 * `features.transform` `"free"` (or the older `true`) or `"identity"`. A `"poly"`
 * or `"none"` type is not held to it. Run on every definition by
 * resolveDocDefinitions, presets and plugins alike, and on every plugin
 * definition by the canvas's createCanvasRegistries.
 *
 * @param type - The type the definition is registered under, named in the error
 * @param definition - Only its `features.geometry` and `features.transform` are read
 * @throws When a frame-geometry type declares neither mode
 */
export const checkTransformFeature = (
	type: string,
	definition: { features: ObjectFeatures },
): void => {
	const { features } = definition;
	if (
		FRAME_GEOMETRIES.has(features.geometry) &&
		readTransformMode(features) === undefined
	) {
		throw new Error(
			`ObjectDocDefinition "${type}": geometry "${features.geometry}" has a frame of its own, so features.transform must say whether it turns: "free" (turned and flipped) or "identity" (never turned or flipped)`,
		);
	}
};
