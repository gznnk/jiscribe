import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import { readTransformedFrame } from "../../../../states/objects/utils/readTransformedFrame";

/**
 * Whether the object is turned off its box (rotation, a flip): the layout places it by
 * the untransformed box, so where its outline or its connect points fall along a side,
 * or what it draws past it, is no concern of it.
 */
export const isObjectTransformed = (object: ObjectState): boolean => {
	const frame = readTransformedFrame(object);
	return (
		frame !== null &&
		(frame.rotation % 360 !== 0 || frame.scaleX < 0 || frame.scaleY < 0)
	);
};
