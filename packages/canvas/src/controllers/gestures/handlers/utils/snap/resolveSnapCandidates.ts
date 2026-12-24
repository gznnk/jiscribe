import { calcFrameKeyPoints, calcPolyKeyPoints } from "@jiscribe/geometry";
import type { FrameKeyPoints } from "@jiscribe/geometry";

import { calcSnapCandidates } from "./calcSnapCandidates";
import { isPolyGeometryState } from "../../../../../states/objects/utils/isPolyGeometryState";
import { readTransformedFrame } from "../../../../../states/objects/utils/readTransformedFrame";
import { readCachedPolyBoundsPoints } from "../../../../../states/utils/readCachedPolyBoundsPoints";
import type {
	CanvasControllerState,
	DragStartCaches,
	KeyPointsCache,
	SnapCandidates,
} from "../../../../CanvasTypes";

/** What {@link resolveSnapCandidates} hands back. */
export type ResolvedSnapCandidates = {
	/**
	 * Object ID → keyPoints of every frame, polyline and polygon; connectors are
	 * absent. A new object on every call, so the caller may add to it
	 */
	keyPoints: Record<string, FrameKeyPoints>;
	/** Candidates over every object; exclusions are the caller's (findSnap) */
	snapCandidates: SnapCandidates;
	/** The caches to write back to `state.dragStartCaches`, so the next call reuses them */
	dragStartCaches: DragStartCaches;
};

/**
 * Snap candidates over the whole document, reusing what `dragStartCaches` holds:
 * keyPoints are recomputed only for objects whose reference changed, and the
 * candidates only when any keyPoints changed. Asks nothing of a drag, so it
 * serves wherever snapping starts, not only a dragStart.
 *
 * @param state - Reads `objects` and `dragStartCaches` only
 */
export const resolveSnapCandidates = (
	state: Pick<CanvasControllerState, "objects" | "dragStartCaches">,
): ResolvedSnapCandidates => {
	const oldCache = state.dragStartCaches.keyPoints;
	const newCache: KeyPointsCache = {};
	let cacheChanged = false;
	const keyPoints: Record<string, FrameKeyPoints> = {};

	for (const [id, obj] of Object.entries(state.objects)) {
		const cached = oldCache[id];
		if (cached && cached.stateRef === obj) {
			// Cache hit: same reference, so keyPoints are unchanged
			newCache[id] = cached;
			keyPoints[id] = cached.keyPoints;
		} else {
			// Cache miss: recompute
			let computed: FrameKeyPoints | undefined;
			const frame = readTransformedFrame(obj);
			if (frame) {
				computed = calcFrameKeyPoints(frame);
			} else if (isPolyGeometryState(obj)) {
				const kp = calcPolyKeyPoints(readCachedPolyBoundsPoints(obj));
				if (kp) {
					computed = kp;
				}
			}
			if (computed) {
				newCache[id] = { stateRef: obj, keyPoints: computed };
				keyPoints[id] = computed;
				cacheChanged = true;
			}
			// Objects without a frame (e.g. connectors) are not included in newCache
		}
	}

	// Detect deleted-object entries (newCache is built from state.objects, so they are excluded automatically)
	if (Object.keys(newCache).length !== Object.keys(oldCache).length) {
		cacheChanged = true;
	}

	const snapCandidates =
		cacheChanged || !state.dragStartCaches.snapCandidates
			? calcSnapCandidates(state.objects, keyPoints)
			: state.dragStartCaches.snapCandidates;

	return {
		keyPoints,
		snapCandidates,
		dragStartCaches: { keyPoints: newCache, snapCandidates },
	};
};
