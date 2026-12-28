import type { CanvasControllerState } from "../../../../CanvasTypes";
import { useMemoAcrossMoveDrag } from "../../../../hooks/useMemoAcrossMoveDrag";
import { useCanvasRegistries } from "../../../../registries/CanvasRegistriesContext";
import type { PropertyPanelSection } from "../PropertyPanelTypes";
import { getPropertyPanelSections } from "../utils/getPropertyPanelSections";

/**
 * Memoized hook wrapper around {@link getPropertyPanelSections}, recomputing
 * only when the selection or its objects change — and not for a move drag,
 * which changes where the objects are and nothing a section is chosen by
 * (useMemoAcrossMoveDrag).
 *
 * @param state - The current canvas controller state
 * @returns The sections in display order
 */
export const usePropertyPanelSections = (
	state: CanvasControllerState,
): PropertyPanelSection[] => {
	const { selection } = state;
	const { propertyPanel, objectPartKind } = useCanvasRegistries();

	return useMemoAcrossMoveDrag(
		state,
		() => getPropertyPanelSections(state, propertyPanel, objectPartKind),
		[selection, propertyPanel, objectPartKind],
	);
};
