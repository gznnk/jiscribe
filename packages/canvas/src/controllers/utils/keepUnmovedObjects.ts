import type { Point } from "@jiscribe/geometry";

import type { ObjectState } from "../../states/objects/base/ObjectState";

const isSamePoints = (
	left: readonly Point[],
	right: readonly Point[],
): boolean =>
	left.length === right.length &&
	left.every(
		(point, index) => point.x === right[index].x && point.y === right[index].y,
	);

/** Whether two states hold the same value in every field, a list of points compared point by point. */
const isSameStateValue = (left: ObjectState, right: ObjectState): boolean => {
	const leftRecord = left as unknown as Record<string, unknown>;
	const rightRecord = right as unknown as Record<string, unknown>;
	const keys = Object.keys(leftRecord);
	if (keys.length !== Object.keys(rightRecord).length) {
		return false;
	}
	return keys.every((key) => {
		const leftValue = leftRecord[key];
		const rightValue = rightRecord[key];
		if (leftValue === rightValue) {
			return true;
		}
		return (
			key === "points" &&
			Array.isArray(leftValue) &&
			Array.isArray(rightValue) &&
			isSamePoints(leftValue as Point[], rightValue as Point[])
		);
	});
};

/**
 * Hands back the previous object for every id a settle rewrote to the very value
 * the previous result held for it, so that only what actually moved since then is
 * a new object: the renders, the connector memos and the culling cache keyed on
 * identity hit for the rest. For a pass rebuilt from a fixed start each time (a
 * keystroke's draft, a drag frame) that would otherwise hand out new objects for
 * everything it places, however little of it moved.
 *
 * @param settledObjects - The settled result; written in place
 * @param baseObjects - What the settle started from: an id it left as it was there is not looked at
 * @param previousObjects - The previous result of the same pass, whose objects are handed back
 * @param ids - The ids the settle may have rewritten
 */
export const keepUnmovedObjects = (
	settledObjects: Record<string, ObjectState>,
	baseObjects: Readonly<Record<string, ObjectState>>,
	previousObjects: Readonly<Record<string, ObjectState>>,
	ids: Iterable<string>,
): void => {
	for (const id of ids) {
		const settledObject = settledObjects[id];
		const previousObject = previousObjects[id];
		if (
			settledObject !== undefined &&
			previousObject !== undefined &&
			settledObject !== baseObjects[id] &&
			settledObject !== previousObject &&
			isSameStateValue(settledObject, previousObject)
		) {
			settledObjects[id] = previousObject;
		}
	}
};
