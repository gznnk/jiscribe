import { enterCanvas } from "./enterCanvas";
import { leaveCanvas } from "./leaveCanvas";
import { switchCanvas } from "./switchCanvas";
import type { CanvasControllerState } from "../../CanvasTypes";
import type { CanvasRegistries } from "../../registries/CanvasRegistries";

/**
 * Carries out what a transition asked for through `pendingScopeChange`, the
 * last step of every reducer pass: the transition itself is by then settled and
 * recorded against the document it ran on, and nothing settles the swap.
 *
 * @param state - The transition's finished result
 * @param registries - The canvas's registries
 * @returns `state` itself when nothing was asked for; otherwise a state with no
 *   request left, a refused one included
 */
export const applyPendingScopeChange = (
	state: CanvasControllerState,
	registries: CanvasRegistries,
): CanvasControllerState => {
	const { pendingScopeChange } = state;
	if (pendingScopeChange === null) {
		return state;
	}
	const clearedState: CanvasControllerState = {
		...state,
		pendingScopeChange: null,
	};
	switch (pendingScopeChange.kind) {
		case "enter":
			return enterCanvas(clearedState, pendingScopeChange.frameId, registries);
		case "leave":
			return leaveCanvas(clearedState, registries);
		case "switch":
			return switchCanvas(clearedState, pendingScopeChange, registries);
	}
};
