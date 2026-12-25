import { useEffect } from "react";

import { toggleAction } from "../../utils/menuActions";

/**
 * Closes the open menu on a press outside it. The button that opened it counts as inside:
 * closed by the press, its click would open it again.
 *
 * The focus goes from the menu to the text first, which has the link field write what is
 * typed. Its own listener for such a press may run after this one, when the field is gone.
 *
 * @param openMenuId - The menu that is drawn; null for none
 * @param onClose - Must be stable, the effect keys on it, as on `focusText`
 * @param focusText - Puts the focus in the text
 */
export const useCloseOnOutsidePress = (
	openMenuId: string | null,
	onClose: () => void,
	focusText: () => void,
): void => {
	useEffect(() => {
		if (openMenuId === null) {
			return;
		}
		const panelSelector = '[data-action="panel"]';
		const insideSelector = `[data-action="${toggleAction(openMenuId)}"], ${panelSelector}`;
		const handlePointerDown = ({ target }: PointerEvent): void => {
			if (target instanceof Element && target.closest(insideSelector)) {
				return;
			}
			if (document.activeElement?.closest(panelSelector)) {
				focusText();
			}
			onClose();
		};
		document.addEventListener("pointerdown", handlePointerDown, true);
		return () => {
			document.removeEventListener("pointerdown", handlePointerDown, true);
		};
	}, [openMenuId, onClose, focusText]);
};
