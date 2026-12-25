const NOTICE_DETAILS_ATTRIBUTE = "data-notice-details";

/**
 * Spread onto the opened details of a notice. They are text to select and copy
 * from, so they take the focus when pressed, and the keys pressed while they hold
 * it are theirs rather than the canvas's (useKeyboardShortcuts).
 */
export const NOTICE_DETAILS_PROPS = {
	[NOTICE_DETAILS_ATTRIBUTE]: "",
} as const;

/** Matches an element marked with NOTICE_DETAILS_PROPS. */
export const NOTICE_DETAILS_SELECTOR = `[${NOTICE_DETAILS_ATTRIBUTE}]`;
