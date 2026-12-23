import type { BoundingBox } from "@jiscribe/geometry";

import {
	isEntryOnScreen,
	resolveConnectorEntry,
	updateVisibilityIndex,
} from "./visibilityIndex";
import type { VisibilityIndex } from "./visibilityIndex";
import type { MovePreview } from "../../../rendering/layers/content/MovePreview";
import type { Viewport } from "../../../rendering/Viewport";
import type { ObjectState } from "../../../states/objects/base/ObjectState";
import { isConnectorState } from "../../../states/objects/connector/ConnectorState";
import type { VisualExtentRegistries } from "../../utils/extent/VisualExtentRegistries";

/**
 * Margin (world px) added around the visible rect. Absorbs extents the bbox
 * does not account for (stroke widths, text overflowing its frame), so objects
 * straddling the viewport edge never pop in late.
 */
export const VIEWPORT_CULL_MARGIN = 100;

type CalcVisibleObjectIdsParams = {
	objects: Record<string, ObjectState>;
	rootIds: string[];
	viewport: Viewport;
	/** Always kept visible so an in-progress text edit never unmounts its object. */
	textEditObjectId?: string | null;
	/**
	 * The canvas's index (createVisibilityIndex), brought up to date in place:
	 * unchanged objects keep the bbox it holds. One per canvas, handed to every call.
	 */
	index: VisibilityIndex;
	/**
	 * The canvas's registries; handing over others drops every bbox the index
	 * holds. The visual bounds keep a shape mounted while only what it draws
	 * outside its geometry box is on screen; a connector's path is resolved
	 * through the geometry registries and the cache the connector renderer reads
	 * too (resolveConnectorPointsCached), so a moved owner routes each connector
	 * once per render rather than once here and again to draw it.
	 */
	registries: VisualExtentRegistries;
	/**
	 * The move drag under way, if any. A connector it draws shifted
	 * (isConnectorShiftedWithOwners) is judged by its drag-start path moved by
	 * the delta, which is routed once for the whole drag rather than per frame.
	 */
	movePreview?: MovePreview;
};

/**
 * Computes the set of object IDs whose bbox intersects the visible world rect
 * (viewport + margin), for viewport culling in ObjectsRenderer (issue #212):
 * the visible leaves and connectors, plus the groups with a visible descendant.
 *
 * - Connectors are judged by their own bbox, not their endpoint owners
 *   (a connector can cross the screen while both owners are offscreen)
 * - Groups are never pruned as a whole: children are judged individually and
 *   the group is included when any descendant is (children can extend outside
 *   the group frame)
 * - Objects without a computable bbox are conservatively included
 * - A connector is first bounded without routing it (calcConnectorExtentBound),
 *   and routed for its exact box only when that bound reaches the screen
 */
export function calcVisibleObjectIds({
	objects,
	rootIds,
	viewport,
	textEditObjectId,
	index,
	registries,
	movePreview,
}: CalcVisibleObjectIdsParams): Set<string> {
	const { minX, minY, width, height, zoom } = viewport;
	const visibleRect: BoundingBox = {
		left: minX - VIEWPORT_CULL_MARGIN,
		top: minY - VIEWPORT_CULL_MARGIN,
		right: minX + width / zoom + VIEWPORT_CULL_MARGIN,
		bottom: minY + height / zoom + VIEWPORT_CULL_MARGIN,
	};
	const pass = { objects, registries, visibleRect, movePreview };
	updateVisibilityIndex(index, rootIds, pass);

	const visibleIds = new Set<string>();
	for (const leaf of index.leaves) {
		const shift = leaf.isShifted && movePreview ? movePreview.delta : null;
		let isOnScreen = isEntryOnScreen(leaf.entry, shift, visibleRect);
		const { obj, isBound } = leaf.entry;
		if (isOnScreen && isBound && isConnectorState(obj)) {
			// A pan can bring a bound on screen without the document changing.
			leaf.entry = resolveConnectorEntry(obj, leaf.isShifted, leaf.entry, pass);
			isOnScreen = isEntryOnScreen(leaf.entry, shift, visibleRect);
		}

		if (isOnScreen || leaf.id === textEditObjectId) {
			visibleIds.add(leaf.id);
			for (const groupId of leaf.groupIds) {
				visibleIds.add(groupId);
			}
		}
	}
	return visibleIds;
}
