import type { CanvasControllerState } from "../../../CanvasTypes";
import type { ICanvasRegistries } from "../../../registries/ICanvasRegistries";
import { getMenuSections } from "../ObjectMenu/utils/getMenuSections";
import { getPropertyPanelSections } from "../PropertyPanel/utils/getPropertyPanelSections";

/**
 * The section holding the `textFormat` item, which is what draws the link field,
 * among those the chrome's current form offers the selection: the floating menu's
 * while collapsed, the properties sidebar's while expanded. Searched for rather
 * than named, since a shape may put the item in a section of its own.
 *
 * @returns The section's id; undefined when no section offered holds the item
 */
export const findLinkFieldSectionId = (
	state: CanvasControllerState,
	registries: ICanvasRegistries,
): string | undefined => {
	const sections = state.isChromeExpanded
		? getPropertyPanelSections(
				state,
				registries.propertyPanel,
				registries.objectPartKind,
			)
		: getMenuSections(state, registries.objectMenu, registries.objectPartKind);
	return sections.find((section) =>
		section.items.some((item) => item.type === "textFormat"),
	)?.id;
};
