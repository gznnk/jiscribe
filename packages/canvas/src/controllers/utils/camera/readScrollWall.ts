import { unionBoundingBoxes } from "@jiscribe/geometry";
import type { BoundingBox } from "@jiscribe/geometry";

import { calcScrollBounds } from "./calcScrollBounds";
import { resolveScrollWallPadding } from "./resolveScrollWallPadding";
import type { CanvasControllerState } from "../../CanvasTypes";
import { mapBoundsIntoFrame } from "../enteredCanvas/mapBoundsIntoFrame";
import { calcContentBounds } from "../extent/calcContentBounds";
import type { VisualExtentRegistries } from "../extent/VisualExtentRegistries";

/**
 * The rect panning is limited to, in the space of the document being edited.
 *
 * Inside a canvas object it is still the outer document that decides: whether
 * there is a wall and where it stands come from the outer `view` and content,
 * so what could be scrolled to before entering still can. The nested content is
 * added to it, since it may reach past the outer wall.
 *
 * Walks every object of the documents it measures, so callers keep the result
 * or ask only once something has to be held inside the wall. Where nothing is
 * walled in it answers without walking anything.
 *
 * @param state - The documents to measure and the host's setting; after an edit,
 *   the edited ones
 * @param visualExtentRegistries - Measures what is drawn (see calcContentBounds)
 * @returns Null when panning is unrestricted, by setting or because the
 *   document holds nothing to bound it to
 */
export const readScrollWall = (
	{
		scrollLimit,
		objects,
		view,
		enteredCanvas,
	}: Pick<
		CanvasControllerState,
		"scrollLimit" | "objects" | "view" | "enteredCanvas"
	>,
	visualExtentRegistries: VisualExtentRegistries,
): BoundingBox | null => {
	const { hostConfig } = scrollLimit;
	if (!enteredCanvas) {
		return calcScrollBounds(
			resolveScrollWallPadding(hostConfig, view),
			objects,
			visualExtentRegistries,
		);
	}
	const { outer, fit } = enteredCanvas;
	const outerWall = calcScrollBounds(
		resolveScrollWallPadding(hostConfig, outer.view),
		outer.objects,
		visualExtentRegistries,
	);
	return outerWall === null
		? null
		: unionBoundingBoxes([
				mapBoundsIntoFrame(outerWall, fit),
				calcContentBounds(objects, visualExtentRegistries),
			]);
};
