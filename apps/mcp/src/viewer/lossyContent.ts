// What an edit of the document on display would drop from its file or rewrite in it,
// and how the person is told before it happens and once it has.

import type { CanvasNoticesHandle } from "@jiscribe/canvas";
import type { LossyContent } from "@jiscribe/doc";

import { isSameDoc, type DocIdentity } from "./ownEcho";

/** What a file that an edit loses nothing of has */
export const noLossyContent: LossyContent = { count: 0, details: [] };

/** The lossy content of a document together with which document it is of */
export type DocLossyContent = {
	identity: DocIdentity;
	lossyContent: LossyContent;
};

/** Lossy content the file of the document drawn no longer has */
export type GoneLossyContent = {
	/** How many pieces there were, 1 or more */
	count: number;
	/**
	 * Whether this page's own write is what lost it, or may well be: one that failed
	 * without the page knowing if the file took it. Otherwise a newer file came
	 * without it: written by a tool, which loses it too, or put right by hand, which
	 * the page cannot tell apart
	 */
	isLostByOwnWrite: boolean;
};

/** One id for every document: showLossyContent takes the last one's notice down */
const LOSSY_CONTENT_NOTICE_ID = "lossy-content";

/** What the person is told once a newer file has none of it any more */
export const LOSSY_CONTENT_GONE_MESSAGE =
	"消えるか書き換わる内容は、ファイルの更新で無くなりました。";

/**
 * What the person is told once this page's write has lost it. Names the file, since
 * what is said of a write made on the way out of it is still up over the next one.
 *
 * @param relPath The file written
 * @param count How many pieces the file had
 */
export const formatLostContentMessage = (
	relPath: string,
	count: number,
): string =>
	`${relPath}: 読めなかった ${count} 件が、保存でファイルから消えるか書き換わりました。`;

/**
 * Whether two are the same content of the same document, for which a notice the
 * person closed stays closed. Compares the lines as they were cut
 * (collectLossyContent), so a difference past the cut goes unnoticed.
 */
export const isSameDocLossyContent = (
	left: DocLossyContent,
	right: DocLossyContent,
): boolean =>
	isSameDoc(left.identity, right.identity) &&
	left.lossyContent.count === right.lossyContent.count &&
	left.lossyContent.details.length === right.lossyContent.details.length &&
	left.lossyContent.details.every(
		(line, index) => line === right.lossyContent.details[index],
	);

/**
 * Puts the lossy content on the canvas as a notice that stays until the person closes
 * it, in place of the one before, or takes that one down when there is none. One the
 * person closed comes back, so call it only for content that is not the same as
 * before (isSameDocLossyContent).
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
		message: `このファイルには、編集すると消えるか書き換わる内容が ${count} 件あります。`,
		details:
			unlistedCount > 0 ? [...details, `ほか ${unlistedCount} 件`] : details,
	});
};
