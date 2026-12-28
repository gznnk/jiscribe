import { ImageFeatures, resolveDocImageMimeType } from "@jiscribe/doc";
import type { Point } from "@jiscribe/geometry";
import { type RefObject, useEffect } from "react";

import {
	type ImageFailureMessageKey,
	type NamedImage,
	useImagePlacement,
	type UseImagePlacementParams,
} from "./useImagePlacement";
import { decodeImageAs } from "./utils/decodeImageAs";
import { mayCarryImageFiles } from "./utils/mayCarryImageFiles";
import { useLatestRef } from "../../foundation/hooks/useLatestRef";
import type { ObjectMapperRegistry } from "../../states/registry/ObjectMapperRegistry";
import { getWorldPoint } from "../gestures/recognizer/utils/getWorldPoint";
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

/**
 * Turns a dropped file into something to place, or into the message saying why
 * it is not. Never rejects.
 */
const findDroppedImage = async (
	file: File,
	findImageSrc: FindImageSrc,
): Promise<NamedImage | ImageFailureMessageKey> => {
	const mimeType = resolveDocImageMimeType(file.name);
	if (mimeType === null) {
		return "imageUnsupported";
	}
	let bytes: ArrayBuffer;
	try {
		bytes = await file.arrayBuffer();
	} catch {
		return "imagePlaceError";
	}
	const decodedImage = await decodeImageAs(bytes, mimeType);
	if (decodedImage === null) {
		return "imageUnsupported";
	}
	try {
		const src = await findImageSrc(file);
		return src === null ? "imageDropNotInFolder" : { src, ...decodedImage };
	} catch {
		return "imagePlaceError";
	}
};

type UseImageDropParams = UseImagePlacementParams & {
	/** The canvas root, chrome included: an image dropped on the chrome places nothing, but must not take the page away either. */
	rootRef: RefObject<HTMLElement | null>;
	/** The drawing region, where a drop places. */
	canvasRef: RefObject<HTMLElement | null>;
	svgRef: RefObject<SVGSVGElement | null>;
	/** Undefined leaves every drag to the page, as if the hook were not there. Read through a ref, so only adding or removing it matters. */
	findImageSrc: FindImageSrc | undefined;
	/** Tells whether `image` is a type of this canvas; one without it leaves every drag to the page too. */
	objectMapper: Pick<ObjectMapperRegistry, "hasType">;
};

/**
 * Places the image files a user drops on the canvas, where they were dropped.
 *
 * A drag that may bring images is claimed (its default prevented) all over the
 * canvas, which keeps the browser from opening the file in the page's place; one
 * known to bring only other files is left alone. In preview, and over the chrome,
 * the claimed drag is refused with the no-drop cursor.
 *
 * When and whether the images found are placed is useImagePlacement's.
 */
export const useImageDrop = ({
	rootRef,
	canvasRef,
	svgRef,
	findImageSrc,
	objectMapper,
	...placementParams
}: UseImageDropParams): void => {
	const { canvasState } = placementParams;
	const beginImagePlacement = useImagePlacement(placementParams);
	const findImageSrcRef = useLatestRef(findImageSrc);
	const canvasStateRef = useLatestRef(canvasState);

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
			const submitImageResults = beginImagePlacement(center);
			const results = await Promise.all(
				files.map((file) => findDroppedImage(file, findImageSrcNow)),
			);
			if (!isDisposed) {
				submitImageResults(results);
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
		beginImagePlacement,
	]);
};
