import { reconcileFlowLayouts } from "./reconcileFlowLayouts";
import { reconcileObjectContentSizes } from "./reconcileObjectContentSizes";
import type { ObjectContentResizerRegistry } from "../../states/registry/ObjectContentResizerRegistry";
import type { CanvasControllerState } from "../CanvasTypes";

/**
 * Settles everything a transition derives from content: each box measured from
 * what it holds (reconcileObjectContentSizes), then each flow restacked around the
 * measured boxes (reconcileFlowLayouts). The one way the reducer and the history
 * restore measure, so a path that measures cannot leave a flow stacked on the old
 * boxes.
 *
 * @param state - The transition's resulting state
 * @param previousState - The state it started from; for a forced re-measure, the state being measured, which both passes are then handed on both sides of the comparison as reconcileObjectContentSizes expects
 * @param contentResizer - The per-canvas content-resizer registry
 * @param forceRemeasure - Re-measures every box though nothing it reads changed (a font face arriving); omitted = false
 * @returns The same state reference when nothing moved; a copy-on-write view stays one, as with each pass
 */
export const reconcileDerivedLayout = (
	state: CanvasControllerState,
	previousState: CanvasControllerState,
	contentResizer: ObjectContentResizerRegistry,
	forceRemeasure = false,
): CanvasControllerState =>
	reconcileFlowLayouts(
		reconcileObjectContentSizes(
			state,
			previousState,
			contentResizer,
			forceRemeasure,
		),
		previousState,
		contentResizer,
	);
