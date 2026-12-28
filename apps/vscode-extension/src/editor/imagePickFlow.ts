import type { DocImageSrcList } from "@jiscribe/doc";
import type { QuickPick, QuickPickItem } from "vscode";

/** One image offered in the picker. */
export interface ImagePickItem extends QuickPickItem {
	/** What the document is to name the image by. */
	src: string;
}

/** What came of the picker, for the "imagePicked" answer. */
export type ImagePickResult =
	{ ok: true; src: string | null } | { ok: false; error: string };

export interface ImagePickFlowParams {
	/** A picker not yet shown; the flow disposes it once it hides. */
	quickPick: QuickPick<ImagePickItem>;
	/** Lists the images of the document's folder; called once, with the picker already on screen. */
	listImageSrcs: () => Promise<DocImageSrcList>;
	/** The document's own name: a diagram saved as an image (.jis.png) cannot be a picture in itself. */
	documentFileName: string;
	/** Called exactly once, whichever way the picker ends. */
	onResult: (result: ImagePickResult) => void;
	/** Tells the user there is nothing to choose from. Not waited for. */
	showMessage: (message: string) => void;
}

const PLACEHOLDER = "Select an image to add to the diagram";
const TRUNCATED_PLACEHOLDER = `${PLACEHOLDER} (some folders were not searched)`;

const NO_IMAGES_MESSAGE =
	"Jiscribe: There are no images in the diagram's folder or the folders below it. Put the image file there, then add it again.";
const NO_IMAGES_FOUND_MESSAGE =
	"Jiscribe: No images were found, but there were too many folders to search them all. Put the image file directly in the diagram's folder, then add it again.";

const toPickItem = (src: string): ImagePickItem => {
	const nameStart = src.lastIndexOf("/") + 1;
	return {
		label: src.slice(nameStart),
		description: nameStart === 0 ? undefined : src.slice(0, nameStart - 1),
		src,
	};
};

/**
 * Run the picker for an image to add to the diagram: show it at once, fill it when
 * the folder has been searched, and report what the user chose. The VSCode calls
 * around it are pickDocumentImage's.
 *
 * Closing the picker counts as choosing nothing, at whatever point; a search still
 * under way then ends without a word. Where the flow closes the picker itself, it
 * reports first, so that the hide that follows adds nothing.
 *
 * @returns settles once the search is over and never rejects; `onResult` may come
 *   before or after
 */
export const runImagePickFlow = async ({
	quickPick,
	listImageSrcs,
	documentFileName,
	onResult,
	showMessage,
}: ImagePickFlowParams): Promise<void> => {
	let isSettled = false;
	const settle = (result: ImagePickResult): void => {
		if (!isSettled) {
			isSettled = true;
			onResult(result);
		}
	};

	quickPick.onDidAccept(() => {
		// Enter with nothing to take: still searching, or the filter matches nothing
		if (quickPick.selectedItems.length === 0) {
			return;
		}
		settle({ ok: true, src: quickPick.selectedItems[0].src });
		quickPick.hide();
	});
	quickPick.onDidHide(() => {
		settle({ ok: true, src: null });
		quickPick.dispose();
	});
	quickPick.placeholder = PLACEHOLDER;
	quickPick.matchOnDescription = true;
	quickPick.busy = true;
	quickPick.show();

	let imageSrcList: DocImageSrcList;
	try {
		imageSrcList = await listImageSrcs();
	} catch (error) {
		if (!isSettled) {
			settle({
				ok: false,
				error: error instanceof Error ? error.message : String(error),
			});
			quickPick.hide();
		}
		return;
	}
	if (isSettled) {
		return;
	}

	const { isTruncated } = imageSrcList;
	const srcs = imageSrcList.srcs.filter((src) => src !== documentFileName);
	if (srcs.length === 0) {
		settle({ ok: true, src: null });
		quickPick.hide();
		showMessage(isTruncated ? NO_IMAGES_FOUND_MESSAGE : NO_IMAGES_MESSAGE);
		return;
	}
	if (isTruncated) {
		quickPick.placeholder = TRUNCATED_PLACEHOLDER;
	}
	quickPick.items = srcs.map(toPickItem);
	quickPick.busy = false;
};
