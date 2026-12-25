import { useLayoutEffect } from "react";

import type { PageScroll } from "./utils/createPageScroll";
import { useLatestRef } from "../../../foundation/hooks/useLatestRef";
import type { CanvasProps } from "../../CanvasProps";

/**
 * Shows the page where it is first to stand, and tells the host of every scroll from
 * then on, as useNotifyViewportChange does of a canvas's camera.
 *
 * Until the fonts have come (`isContentHidden`) nothing is told: the page may stand
 * somewhere else in the fonts it is drawn in for now, and nobody has seen it there. The
 * first position is told to nobody either; the host gave it, or it is the top.
 *
 * Call it after the hook that puts the page on screen, whose length is how far this
 * can scroll.
 *
 * @param onShown - Called once the page stands where it is first seen, before the paint;
 *   the same function between renders
 */
export const useShownPageScroll = (
	pageScroll: PageScroll,
	isContentHidden: boolean,
	onViewportChange: CanvasProps["onViewportChange"],
	onShown: () => void,
): void => {
	const onViewportChangeRef = useLatestRef(onViewportChange);

	useLayoutEffect(() => {
		pageScroll.scrollAgain();
		const element = pageScroll.readElement();
		if (isContentHidden || element === null) {
			return;
		}
		onShown();
		let notifiedTop = element.scrollTop;
		const handleScroll = (): void => {
			const { scrollTop } = element;
			// The event of the scroll just above comes once this listens.
			if (scrollTop === notifiedTop) {
				return;
			}
			notifiedTop = scrollTop;
			onViewportChangeRef.current?.({ minX: 0, minY: scrollTop, zoom: 1 });
		};
		element.addEventListener("scroll", handleScroll, { passive: true });
		return () => {
			element.removeEventListener("scroll", handleScroll);
		};
	}, [pageScroll, isContentHidden, onViewportChangeRef, onShown]);
};
