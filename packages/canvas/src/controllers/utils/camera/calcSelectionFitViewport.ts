import { calcViewportForBounds } from "./calcViewportForBounds";
import type { ZoomRange } from "./zoom";
import type { Viewport } from "../../../rendering/Viewport";
import type { ObjectState } from "../../../states/objects/base/ObjectState";
import { calcSelectionBounds } from "../extent/calcSelectionBounds";
import type { VisualExtentRegistries } from "../extent/VisualExtentRegistries";

type FitOptions = {
	/** Viewport width in screen px. */
	width: number;
	/** Viewport height in screen px. */
	height: number;
	/** Empty margin (screen px) kept around the selection on every side. */
	padding?: number;
	/** What the fitted zoom is held in; see calcViewportForBounds. */
	zoomRange: ZoomRange;
};

/**
 * Pure function that computes a Viewport fitting the given selection.
 *
 * The selection counterpart of `calcFitViewport`: shared by
 * `ZoomToSelectionCommand` (Ctrl+2) and the imperative viewport handle so the
 * fit behavior does not drift. Returns `null` when there is no extent to fit
 * (nothing selected / all degenerate).
 *
 * @param selectedIds - Ids to fit; a selected group contributes through its children
 * @param objects - Flat object map, used to resolve group children and geometry
 * @param options - Zoom range, viewport size in screen px and the margin kept around the selection
 * @param visualExtentRegistries - Per-canvas registries measuring what is drawn
 *   (see calcSelectionBounds), so nothing drawn outside the geometry is cropped
 */
export const calcSelectionFitViewport = (
	selectedIds: readonly string[],
	objects: Record<string, ObjectState>,
	{ width, height, padding = 48, zoomRange }: FitOptions,
	visualExtentRegistries: VisualExtentRegistries,
): Viewport | null => {
	const bounds = calcSelectionBounds(
		selectedIds,
		objects,
		visualExtentRegistries,
	);
	if (!bounds) {
		return null;
	}
	return calcViewportForBounds(bounds, { width, height, padding, zoomRange });
};
