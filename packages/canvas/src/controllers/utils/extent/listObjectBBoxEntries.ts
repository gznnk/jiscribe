import type { BoundingBox } from "@jiscribe/geometry";

/** One object's root-level bounding box, paired with its id. */
export type ObjectBBoxEntry = {
	readonly id: string;
	readonly bbox: BoundingBox;
};

/**
 * Lists an id → bounding box map as an array, for scans that visit every box on
 * each drag event: walking an array is much cheaper than walking a map's keys.
 *
 * @param bboxes - Map of object ID → bounding box, as {@link buildObjectBBoxes} builds it
 * @returns One entry per key, in `Object.keys` order (integer-like ids first, ascending)
 */
export function listObjectBBoxEntries(
	bboxes: Record<string, BoundingBox>,
): ObjectBBoxEntry[] {
	return Object.keys(bboxes).map((id) => ({ id, bbox: bboxes[id] }));
}
