import type { ObjectFeatures } from "../model/objects/types/ObjectFeatures";
import { readTransformFeatures } from "../model/objects/types/TransformFeatures";

/**
 * Refuses a type declaring `aspectLock` without `resize` in
 * `features.transform`: the lock says how a resize keeps the frame's
 * proportions, and a frame that is never resized has none to keep. Run on every
 * definition by resolveDocDefinitions, presets and plugins alike, and on every
 * plugin definition by the canvas's createCanvasRegistries, so both throw the
 * same message.
 *
 * @param type - The type the definition is registered under, named in the error
 * @param definition - Only its `features.transform` is read
 * @throws When `aspectLock` is declared without `resize`
 */
export const checkTransformFeature = (
	type: string,
	definition: { features: Pick<ObjectFeatures, "transform"> },
): void => {
	const { resize, aspectLock } = readTransformFeatures(definition.features);
	if (aspectLock && !resize) {
		throw new Error(
			`ObjectDocDefinition "${type}": features.transform declares aspectLock without resize, but the aspect lock only governs a resize; declare resize: true with it, or drop aspectLock`,
		);
	}
};
