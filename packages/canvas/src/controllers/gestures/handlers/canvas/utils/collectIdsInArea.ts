import type { ObjectBBoxEntry } from "../../../../utils/extent/listObjectBBoxEntries";

/**
 * Collects the IDs of objects fully contained within the area-selection rectangle.
 *
 * Operates over the root-level bboxes listed once at dragStart (see
 * {@link listObjectBBoxEntries}), so the marquee drag hot path is pure O(N) containment
 * testing with no per-frame bbox recomputation. The list already excludes connectors and
 * objects without a valid extent.
 *
 * @returns The contained ids, in the order of `bboxEntries`
 */
export function collectIdsInArea(
	bboxEntries: readonly ObjectBBoxEntry[],
	areaMinX: number,
	areaMinY: number,
	areaMaxX: number,
	areaMaxY: number,
): string[] {
	const result: string[] = [];

	for (let index = 0; index < bboxEntries.length; index++) {
		const { id, bbox } = bboxEntries[index];
		// Check whether it is fully contained
		if (
			bbox.left >= areaMinX &&
			bbox.right <= areaMaxX &&
			bbox.top >= areaMinY &&
			bbox.bottom <= areaMaxY
		) {
			result.push(id);
		}
	}

	return result;
}
