import type { SourcedNotice } from "./CanvasNotice";
import type { NoticeEntry } from "./noticesReducer";

/** The kinds from the top of the stack down: what goes away soonest is on top. */
const LIFETIMES_FROM_TOP: readonly SourcedNotice["lifetime"][] = [
	"timed",
	"untilDismissed",
	"untilCleared",
];

/** What the stack draws, read off the notices the canvas holds. */
export type NoticeStackArrangement = {
	/** The notices drawn in full, from the top of the stack down. */
	shownFromTop: readonly NoticeEntry[];
	/** How many notices the mark at the bottom of the stack stands for; 0 draws no mark. */
	minimizedCount: number;
};

/**
 * Orders the notices by kind and, within a kind, the newest on top: the stack
 * grows upward from its bottom edge, so a new notice leaves those of its own kind
 * where they are.
 *
 * @param entries - In the order they were first shown (NoticesState.entries)
 */
export const arrangeNoticeStack = (
	entries: readonly NoticeEntry[],
): NoticeStackArrangement => ({
	shownFromTop: LIFETIMES_FROM_TOP.flatMap((lifetime) =>
		entries
			.filter(
				(entry) =>
					entry.visibility === "shown" && entry.notice.lifetime === lifetime,
			)
			.reverse(),
	),
	minimizedCount: entries.filter((entry) => entry.visibility === "minimized")
		.length,
});
