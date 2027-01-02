import { commitEdit } from "./commitEdit";
import type { CanvasControllerState } from "../CanvasTypes";
import { NORMAL_MODE } from "./uiState/normalMode";
import type { ICanvasRegistries } from "../registries/ICanvasRegistries";

/**
 * Ends the polyline or polygon being placed one vertex at a time: places the
 * shape `mode.path` holds, selects it, and disarms the tool, the way a draw
 * drag's dragEnd does. The path's vertices are used as they stand; a polygon
 * closes by its own type.
 *
 * @param state - The state to finish in; returned as is unless `mode` is
 *   `"draw"` holding a path
 * @param registries - `objectFactory` builds the shape from the vertices and
 *   `objectMapper` turns it into state
 * @returns The state with the shape added and committed, or, when the path
 *   holds fewer vertices than its type needs, with nothing placed and nothing
 *   committed; either way `mode` is `"normal"` and `pathPreview` null
 */
export const finishPathDraw = (
	state: CanvasControllerState,
	registries: Pick<ICanvasRegistries, "objectFactory" | "objectMapper">,
): CanvasControllerState => {
	const { mode } = state;
	if (mode.kind !== "draw" || mode.path === undefined) {
		return state;
	}

	const doc = registries.objectFactory.createDocFromPoints(
		mode.preset.objectType,
		mode.path.points,
		mode.preset.defaultOverrides,
	);
	const disarmedState: CanvasControllerState = {
		...state,
		mode: NORMAL_MODE,
		pathPreview: null,
	};
	if (doc === null) {
		return disarmedState;
	}

	const objectState = registries.objectMapper.toState(doc);
	return commitEdit({
		...disarmedState,
		objects: { ...state.objects, [objectState.id]: objectState },
		rootIds: [...state.rootIds, objectState.id],
		selection: { objectIds: [objectState.id], part: null },
		multiSelectGroup: null,
	});
};
