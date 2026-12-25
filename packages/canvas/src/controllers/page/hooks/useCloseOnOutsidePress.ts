import { useEffect } from "react";

import { toggleAction } from "../../utils/menuActions";

/**
 * Closes the open menu on a press outside it. The button that opened it counts as inside:
 * closed by the press, its click would open it again.
 *
 * The listener is added after those of the menu's own parts, so that the link field has
 * written what is typed before it goes.
 *
 * @param openMenuId - The menu that is drawn; null for none
 * @param onClose - Must be stable, the effect keys on it
 */
export const useCloseOnOutsidePress = (
	openMenuId: string | null,
	onClose: () => void,
): void => {
	useEffect(() => {
		if (openMenuId === null) {
			return;
		}
		const insideSelector = `[data-action="${toggleAction(openMenuId)}"], [data-action="panel"]`;
		const handlePointerDown = ({ target }: PointerEvent): void => {
			if (!(target instanceof Element) || !target.closest(insideSelector)) {
				onClose();
			}
		};
		document.addEventListener("pointerdown", handlePointerDown, true);
		return () => {
			document.removeEventListener("pointerdown", handlePointerDown, true);
		};
	}, [openMenuId, onClose]);
};
