/** How far a page is scrolled, as the host and the documents coming in move it. */
export type PageScroll = {
	/** The element the page scrolls in; null while it is not mounted. */
	readElement: () => HTMLElement | null;
	/**
	 * Scrolls until `top` px of the page are above the frame, or as many as the page is
	 * long enough for.
	 */
	scrollTo: (top: number) => void;
	/**
	 * Scrolls again to where the page was last told to stand, for when its length has
	 * changed since for a reason of its own (its fonts have come).
	 */
	scrollAgain: () => void;
};

/**
 * Makes the scrolling of a page.
 *
 * @param readElement - Gives the element the page scrolls in; asked at every call
 * @param firstTop - How many px of the page are above the frame at first; taken by the
 *   first `scrollAgain`
 */
export const createPageScroll = (
	readElement: () => HTMLElement | null,
	firstTop: number,
): PageScroll => {
	let askedTop = firstTop;
	const scrollAgain = (): void => {
		const element = readElement();
		if (element !== null) {
			element.scrollTop = askedTop;
		}
	};
	return {
		readElement,
		scrollTo: (top) => {
			askedTop = top;
			scrollAgain();
		},
		scrollAgain,
	};
};
