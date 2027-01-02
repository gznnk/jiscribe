import type { CanvasMode, PathPreview } from "../../CanvasTypes";
import type { Stencil } from "../../ui/objects/Stencil";

/**
 * A `"draw"` mode holding a path of two vertices, as the click-to-place drawing
 * of a polyline leaves it.
 *
 * @param preset - The armed tool; only `id` and `objectType` are filled in
 */
export const createTestPathDrawMode = (
	preset: Pick<Stencil, "id" | "objectType"> = {
		id: "polyline",
		objectType: "polyline",
	},
): CanvasMode => ({
	kind: "draw",
	preset: preset as Stencil,
	path: {
		points: [
			{ x: 0, y: 0 },
			{ x: 100, y: 0 },
		],
		snapCandidates: { x: [], y: [] },
	},
});

/** A rubber band ending away from the first vertex, with no guide shown. */
export const createTestPathPreview = (): PathPreview => ({
	point: { x: 100, y: 50 },
	snapFeedback: null,
	axisLockFeedback: null,
	isClosing: false,
});
