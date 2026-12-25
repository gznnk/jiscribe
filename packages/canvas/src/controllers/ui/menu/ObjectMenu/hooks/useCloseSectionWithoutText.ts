import { useEffect } from "react";

/**
 * Closes a section of the ObjectMenu once the selection holds no text for it any
 * more, as when the text being edited is emptied. Its item draws nothing from then
 * on, but a section left open would come back with the next character typed.
 *
 * @param isOpen - Whether the section is the open one (`objectMenuOpenId`)
 * @param hasText - Whether there is text for the section to act on
 * @param onSectionClose - Closes the open section (CLOSE_OBJECT_MENU_SECTION); must be stable, the effect keys on it
 */
export const useCloseSectionWithoutText = (
	isOpen: boolean,
	hasText: boolean,
	onSectionClose: () => void,
): void => {
	useEffect(() => {
		if (isOpen && !hasText) {
			onSectionClose();
		}
	}, [isOpen, hasText, onSectionClose]);
};
