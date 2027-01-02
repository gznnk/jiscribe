// What an edit on the canvas would drop from the file or rewrite in it, and how the
// person is told before it happens.

import type { CanvasNoticesHandle } from "@jiscribe/canvas";
import type { LossyContent } from "@jiscribe/doc";

const LOSSY_CONTENT_NOTICE_ID = "lossy-content";

/** What a file that an edit loses nothing of has. */
export const noLossyContent: LossyContent = { count: 0, details: [] };

/**
 * Whether two are the same content, for which a notice the person closed stays
 * closed. Compares the lines as collectLossyContent cut them, so a difference past
 * the cut goes unnoticed.
 */
export const isSameLossyContent = (
	left: LossyContent,
	right: LossyContent,
): boolean =>
	left.count === right.count &&
	left.details.length === right.details.length &&
	left.details.every((line, index) => line === right.details[index]);

/**
 * Puts the lossy content on the canvas as a notice that stays until the person
 * closes it, in place of the one before, or takes that one down when there is none.
 * One the person closed comes back, so call it only for content that is not the same
 * as before ({@link isSameLossyContent}).
 *
 * @param notices The canvas's notices, where the last one shown may still be up
 * @param lossyContent Its details may hold fewer lines than its count; how many are
 *   left out is then said on a line of its own
 */
export const showLossyContent = (
	notices: CanvasNoticesHandle,
	{ count, details }: LossyContent,
): void => {
	notices.clear(LOSSY_CONTENT_NOTICE_ID);
	if (count === 0) {
		return;
	}
	const unlistedCount = count - details.length;
	notices.show({
		id: LOSSY_CONTENT_NOTICE_ID,
		lifetime: "untilDismissed",
		message:
			count === 1
				? "This file has 1 item that will be lost or rewritten when you edit the canvas."
				: `This file has ${count} items that will be lost or rewritten when you edit the canvas.`,
		details:
			unlistedCount > 0 ? [...details, `${unlistedCount} more`] : details,
	});
};
