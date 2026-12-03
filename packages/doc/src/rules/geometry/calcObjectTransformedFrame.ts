import type { Transform, TransformedFrame } from "@jiscribe/geometry";

import { getObjectBounds } from "./objectBounds";
import { readDocTransform } from "./readDocTransform";
import type { ObjectRecord } from "../../model/objects/base/ObjectRecord";
import {
	isUnturnableFrame,
	readTransformFeatures,
} from "../../model/objects/types/TransformFeatures";
import { type DocDefinitions } from "../../plugin/DocDefinitions";

/** The transform a frame type never turned is framed by. */
const IDENTITY_TRANSFORM: Transform = { rotation: 0, scaleX: 1, scaleY: 1 };

/**
 * The frame a doc object is drawn in: its box centred where the box is, turned
 * and flipped by the doc's own transform fields — the frame the canvas holds for
 * it as its state. A frame type without `turnAndFlip` (isUnturnableFrame) is
 * framed unturned and unflipped, whatever the doc writes. A group's child is stored in world coordinates and is framed
 * on its own, the group's turn and flips not composed in, as on the canvas.
 *
 * A shape storing no `height` is framed at the height its text needs, which is
 * measured: the host must have offered a text measurement first (in
 * `@jiscribe/doc-tools`, `offerNodeTextMeasurement()`), or this throws.
 *
 * @param object - Any doc object
 * @param definitions - Type table the box declaration, `features.geometry` and `features.transform` are read from
 * @returns The frame in world coordinates, the angle in degrees and each scale
 *   -1 for a flip and 1 otherwise; null where getObjectBounds finds no box (a
 *   connector, an empty group, a type the table does not know, a
 *   `geometry: "point"` type declaring no box) and for a `"poly"` or `"none"`
 *   type without `turnAndFlip`, whose canvas state carries no frame
 */
export const calcObjectTransformedFrame = (
	object: ObjectRecord,
	definitions: DocDefinitions,
): TransformedFrame | null => {
	const definition = definitions.get(object.type);
	if (definition === undefined) {
		return null;
	}
	const { turnAndFlip } = readTransformFeatures(definition.features);
	if (!turnAndFlip && !isUnturnableFrame(definition.features)) {
		return null;
	}
	const bounds = getObjectBounds(object, definitions);
	if (bounds === null) {
		return null;
	}
	return {
		cx: bounds.x + bounds.width / 2,
		cy: bounds.y + bounds.height / 2,
		width: bounds.width,
		height: bounds.height,
		...(turnAndFlip ? readDocTransform(object) : IDENTITY_TRANSFORM),
	};
};
