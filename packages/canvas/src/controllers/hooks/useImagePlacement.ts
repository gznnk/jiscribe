import type { Point } from "@jiscribe/geometry";
import { type Dispatch, useCallback, useEffect, useState } from "react";

import type { NotifyError } from "./useCanvasNotices";
import type { DecodedImage } from "./utils/decodeImageAs";
import { useLatestRef } from "../../foundation/hooks/useLatestRef";
import type { CanvasMessageStrings } from "../../foundation/i18n/CanvasMessagesTypes";
import type { CanvasControllerState } from "../CanvasTypes";
import type { CanvasAction } from "../reducer/CanvasActions";
import { isPreviewing } from "../utils/uiState/previewState";

/** One image ready to place: its bytes, and the `src` the host names it by. */
export type NamedImage = DecodedImage & { src: string };

/** The message saying why an image is not placed. */
export type ImageFailureMessageKey = Extract<
	keyof CanvasMessageStrings,
	"imageUnsupported" | "imageDropNotInFolder" | "imagePlaceError"
>;

/**
 * Hands over what became of the images asked for, bottom first: each is placed, or
 * its message shown. Does nothing once another document was loaded.
 */
export type SubmitImageResults = (
	results: readonly (NamedImage | ImageFailureMessageKey)[],
) => void;

/** One request's images, waiting for a moment the canvas can take them. */
type PendingPlacement = {
	images: readonly NamedImage[];
	center: Point;
	/** The load the images were asked for on; the srcs mean nothing in another document. */
	docLoadId: string | undefined;
};

export type UseImagePlacementParams = {
	canvasState: CanvasControllerState;
	docLoadId: string | undefined;
	dispatch: Dispatch<CanvasAction>;
	/** Shows a placed file's bytes under its src (useDocImages). */
	adoptImage: (src: string, blob: Blob) => void;
	notifyError: NotifyError;
};

/**
 * The end every way of adding an image shares: from the user asking for it to the
 * PLACE_IMAGES that places it.
 *
 * Asking the host takes time, and what it answers is placed only once no press or
 * drag is under way. By then the host may have put another document on the canvas,
 * and the images are let go of without a word; or have made it view-only, which is
 * reported. What was asked for on an opened `canvas` object's screen goes without a
 * word with that screen, whatever closes it, the host's view-only included.
 *
 * @returns The function to call as the user asks, with where the first image's center goes in world coordinates; it answers with what takes the images once they are there. Referentially stable
 */
export const useImagePlacement = ({
	canvasState,
	docLoadId,
	dispatch,
	adoptImage,
	notifyError,
}: UseImagePlacementParams): ((center: Point) => SubmitImageResults) => {
	const docLoadIdRef = useLatestRef(docLoadId);
	const [pendingPlacements, setPendingPlacements] = useState<
		readonly PendingPlacement[]
	>([]);

	const beginImagePlacement = useCallback(
		(center: Point): SubmitImageResults => {
			const askedDocLoadId = docLoadIdRef.current;
			return (results) => {
				if (docLoadIdRef.current !== askedDocLoadId) {
					return;
				}
				const images: NamedImage[] = [];
				for (const result of results) {
					if (typeof result === "string") {
						// Repeating a message shows it once (useCanvasNotices).
						notifyError(result);
					} else {
						images.push(result);
					}
				}
				if (images.length > 0) {
					setPendingPlacements((previous) => [
						...previous,
						{ images, center, docLoadId: askedDocLoadId },
					]);
				}
			};
		},
		[docLoadIdRef, notifyError],
	);

	const isPointerBusy = canvasState.drag !== null || canvasState.isPressHeld;
	const isPreviewingNow = isPreviewing(canvasState);
	useEffect(() => {
		if (pendingPlacements.length === 0 || isPointerBusy) {
			return;
		}
		setPendingPlacements([]);
		for (const placement of pendingPlacements) {
			if (placement.docLoadId !== docLoadId) {
				continue;
			}
			if (isPreviewingNow) {
				notifyError("imagePlaceError");
				continue;
			}
			for (const { src, blob } of placement.images) {
				adoptImage(src, blob);
			}
			dispatch({
				type: "PLACE_IMAGES",
				images: placement.images.map(({ src, naturalSize }) => ({
					src,
					naturalSize,
				})),
				center: placement.center,
			});
		}
	}, [
		pendingPlacements,
		isPointerBusy,
		isPreviewingNow,
		docLoadId,
		dispatch,
		adoptImage,
		notifyError,
	]);

	return beginImagePlacement;
};
