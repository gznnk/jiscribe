import { NOTICE_DETAILS_SELECTOR } from "../../notices/noticeDetailsElement";

/**
 * Whether a keystroke on this target is meant for a notice's opened details, the
 * one place beside the text fields where text is selected in the canvas: Ctrl+C
 * there copies that text, not the selected shapes.
 *
 * @param target - A keyboard event's target, the focused element
 */
export const isNoticeDetailsTarget = (target: EventTarget | null): boolean =>
	target instanceof Element && target.closest(NOTICE_DETAILS_SELECTOR) !== null;
