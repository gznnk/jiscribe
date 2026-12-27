import { ImageFeatures, resolveDocImageMimeType } from "@jiscribe/doc";
import type { Dimensions, Point } from "@jiscribe/geometry";
import { type Dispatch, type RefObject, useEffect, useState } from "react";

import type { NotifyError } from "./useCanvasNotices";
import { decodeImageSize } from "./utils/decodeImageSize";
import { mayCarryImageFiles } from "./utils/mayCarryImageFiles";
import { useLatestRef } from "../../foundation/hooks/useLatestRef";
import type { CanvasMessageStrings } from "../../foundation/i18n/CanvasMessagesTypes";
import type { ObjectMapperRegistry } from "../../states/registry/ObjectMapperRegistry";
import type { CanvasControllerState } from "../CanvasTypes";
import { getWorldPoint } from "../gestures/recognizer/utils/getWorldPoint";
import type { CanvasAction } from "../reducer/CanvasActions";
import { isPreviewing } from "../utils/uiState/previewState";

/**
 * Host implementation that says what `src` the document names an image file by.
 *
 * A browser never tells a page where a dropped file lies, so the host works it
 * out: `findDocImageSrc` (`@jiscribe/doc`) searches the document's directory for
 * the same file. A host may as well write the file there and answer with where.
 *
 * @param image - The file as the user dropped it; its `name` is the file's own, without a directory
 * @returns The `src` of a file holding these very bytes, relative to the document's directory (the canvas draws the bytes it already has under that `src`, without a `resolveImage`); null when the document's directory has no such file, which tells the user to put it there. Rejecting, or throwing, reports a plain failure
 */
export type FindImageSrc = (image: File) => Promise<string | null>;

/** One dropped file the host has named. */
type FoundImage = {
	src: string;
	naturalSize: Dimensions;
	/** The bytes, typed by the file's extension. */
	blob: Blob;
};

/** One drop's images, waiting for a moment the canvas can take them. */
type PendingPlacement = {
	images: readonly FoundImage[];
	center: Point;
	/** The load the drop was made on; the srcs mean nothing in another document. */
	docLoadId: string | undefined;
};

type ImageDropMessageKey = Extract<
	keyof CanvasMessageStrings,
	"imageDropUnsupported" | "imageDropNotInFolder" | "imageDropError"
>;

/**
 * Turns a dropped file into something to place, or into the message saying why
 * it is not. Never rejects.
 */
const findDroppedImage = async (
	file: File,
	findImageSrc: FindImageSrc,
): Promise<FoundImage | ImageDropMessageKey> => {
	const mimeType = resolveDocImageMimeType(file.name);
	if (mimeType === null) {
		return "imageDropUnsupported";
	}
	let bytes: ArrayBuffer;
	try {
		// Read out at once: a Blob wrapping the File still refers to the file on disk,
		// and can no longer be read once that is moved or changed.
		bytes = await file.arrayBuffer();
	} catch {
		return "imageDropError";
	}
	// Typed from the name as a host serving the file does: the system may have
	// given none, and an SVG does not decode without.
	const blob = new Blob([bytes], { type: mimeType });
	const objectUrl = URL.createObjectURL(blob);
	const naturalSize = await decodeImageSize(objectUrl);
	URL.revokeObjectURL(objectUrl);
	if (naturalSize === null) {
		return "imageDropUnsupported";
	}
	try {
		const src = await findImageSrc(file);
		return src === null ? "imageDropNotInFolder" : { src, naturalSize, blob };
	} catch {
		return "imageDropError";
	}
};

type UseImageDropParams = {
	/** The canvas root, chrome included: an image dropped on the chrome places nothing, but must not take the page away either. */
	rootRef: RefObject<HTMLElement | null>;
	/** The drawing region, where a drop places. */
	canvasRef: RefObject<HTMLElement | null>;
	svgRef: RefObject<SVGSVGElement | null>;
	/** Undefined leaves every drag to the page, as if the hook were not there. Read through a ref, so only adding or removing it matters. */
	findImageSrc: FindImageSrc | undefined;
	/** Tells whether `image` is a type of this canvas; one without it leaves every drag to the page too. */
	objectMapper: Pick<ObjectMapperRegistry, "hasType">;
	canvasState: CanvasControllerState;
	docLoadId: string | undefined;
	dispatch: Dispatch<CanvasAction>;
	/** Shows a placed file's bytes under its src (useDocImages). */
	adoptImage: (src: string, blob: Blob) => void;
	notifyError: NotifyError;
};

/**
 * Places the image files a user drops on the canvas, where they were dropped.
 *
 * A drag that may bring images is claimed (its default prevented) all over the
 * canvas, which keeps the browser from opening the file in the page's place; one
 * known to bring only other files is left alone. In preview, and over the chrome,
 * the claimed drag is refused with the no-drop cursor.
 *
 * Asking the host takes time, and what is found is placed only once no press or
 * drag is under way. By then the host may have put another document on the canvas,
 * and the images are let go of without a word; or have made it view-only, which is
 * reported.
 */
export const useImageDrop = ({
	rootRef,
	canvasRef,
	svgRef,
	findImageSrc,
	objectMapper,
	canvasState,
	docLoadId,
	dispatch,
	adoptImage,
	notifyError,
}: UseImageDropParams): void => {
	const findImageSrcRef = useLatestRef(findImageSrc);
	const canvasStateRef = useLatestRef(canvasState);
	const docLoadIdRef = useLatestRef(docLoadId);
	const [pendingPlacements, setPendingPlacements] = useState<
		readonly PendingPlacement[]
	>([]);

	// A host may have left the type out (initialConfig.objectTypes).
	const takesImages =
		findImageSrc !== undefined && objectMapper.hasType(ImageFeatures.type);
	useEffect(() => {
		const root = rootRef.current;
		if (!root || !takesImages) {
			return;
		}
		let isDisposed = false;

		/** Claims the event if it may bring images; whether a drop there would place them. */
		const claimDrag = (event: DragEvent): boolean => {
			if (event.defaultPrevented || !mayCarryImageFiles(event.dataTransfer)) {
				return false;
			}
			event.preventDefault();
			const canPlace =
				!isPreviewing(canvasStateRef.current) &&
				event.target instanceof Node &&
				canvasRef.current?.contains(event.target) === true;
			if (event.dataTransfer) {
				event.dataTransfer.dropEffect = canPlace ? "copy" : "none";
			}
			return canPlace;
		};

		const placeFiles = async (
			files: readonly File[],
			center: Point,
			findImageSrcNow: FindImageSrc,
		): Promise<void> => {
			const droppedDocLoadId = docLoadIdRef.current;
			const results = await Promise.all(
				files.map((file) => findDroppedImage(file, findImageSrcNow)),
			);
			if (isDisposed || docLoadIdRef.current !== droppedDocLoadId) {
				return;
			}
			const images: FoundImage[] = [];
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
					{ images, center, docLoadId: droppedDocLoadId },
				]);
			}
		};

		const handleDrop = (event: DragEvent) => {
			const files = Array.from(event.dataTransfer?.files ?? []);
			const findImageSrcNow = findImageSrcRef.current;
			if (!claimDrag(event) || findImageSrcNow === undefined) {
				return;
			}
			const center = getWorldPoint(
				svgRef.current,
				canvasStateRef.current.viewport,
				event.clientX,
				event.clientY,
			);
			// So that Ctrl+Z or Delete straight after the drop reaches the canvas.
			root.focus({ preventScroll: true });
			void placeFiles(files, center, findImageSrcNow);
		};

		root.addEventListener("dragenter", claimDrag);
		root.addEventListener("dragover", claimDrag);
		root.addEventListener("drop", handleDrop);
		return () => {
			isDisposed = true;
			root.removeEventListener("dragenter", claimDrag);
			root.removeEventListener("dragover", claimDrag);
			root.removeEventListener("drop", handleDrop);
		};
	}, [
		takesImages,
		rootRef,
		canvasRef,
		svgRef,
		findImageSrcRef,
		canvasStateRef,
		docLoadIdRef,
		notifyError,
	]);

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
				notifyError("imageDropError");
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
};
