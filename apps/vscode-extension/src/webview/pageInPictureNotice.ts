import type { CanvasNoticesHandle } from "@jiscribe/canvas";
import { PAGE_PICTURE_REFUSAL } from "@jiscribe/doc";

const PAGE_IN_PICTURE_NOTICE_ID = "page-in-picture";

/** Why a page document in a `.jis.png` / `.jis.svg` can be read and not edited. */
const PAGE_IN_PICTURE_MESSAGE = `This image can be read but not edited: ${PAGE_PICTURE_REFUSAL}, so the image would not show what you change here. Open a .jis file holding the document instead.`;

/**
 * Says over a page document in a picture why it cannot be edited, or takes that
 * down. Call it only as one takes the place of the other: said again for another
 * page in the same picture, it would put back up a notice the person minimized.
 *
 * @param notices The canvas's notices
 * @param isPageInPicture Whether such a document is on screen now
 *   (DocViewState's), one read only for another reason not counted
 */
export const showPageInPicture = (
	notices: CanvasNoticesHandle,
	isPageInPicture: boolean,
): void => {
	notices.clear(PAGE_IN_PICTURE_NOTICE_ID);
	if (isPageInPicture) {
		notices.show({
			id: PAGE_IN_PICTURE_NOTICE_ID,
			lifetime: "untilCleared",
			message: PAGE_IN_PICTURE_MESSAGE,
		});
	}
};
