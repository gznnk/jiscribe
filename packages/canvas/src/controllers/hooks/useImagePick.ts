import { ImageFeatures, resolveDocImageMimeType } from "@jiscribe/doc";
import { type RefObject, useEffect, useMemo, useRef } from "react";

import {
	type ImageFailureMessageKey,
	type NamedImage,
	useImagePlacement,
	type UseImagePlacementParams,
} from "./useImagePlacement";
import { decodeImageAs } from "./utils/decodeImageAs";
import { useLatestRef } from "../../foundation/hooks/useLatestRef";
import type { ObjectMapperRegistry } from "../../states/registry/ObjectMapperRegistry";
import { getWorldPoint } from "../gestures/recognizer/utils/getWorldPoint";

/** The image file the user chose in the host's picker. */
export type PickedImage = {
	/** What the document is to name the file by: its path relative to the document's directory (`splitDocRelativePath` is the shared reading of it). Its extension says what the bytes are decoded as. */
	src: string;
	/** The file's bytes; its `type` is not read. The canvas draws them under `src`, without a `resolveImage`. */
	blob: Blob;
};

/**
 * Host implementation that lets the user choose an image file for the document.
 *
 * Called from the click on the menu item, so it may open a picker the browser
 * grants only to a user's action. The canvas keeps no track of an open picker: a
 * second call may come before the first is answered.
 *
 * @returns The chosen file; null when the user chose none, which the canvas passes over without a word. Rejecting, or throwing, reports a plain failure
 */
export type PickImage = () => Promise<PickedImage | null>;

/** Asks the host for an image and decodes it; null when the user chose none. Never rejects. */
const requestImage = async (
	pickImage: PickImage,
): Promise<NamedImage | ImageFailureMessageKey | null> => {
	let src: string;
	let bytes: ArrayBuffer;
	try {
		const pickedImage = await pickImage();
		if (pickedImage === null) {
			return null;
		}
		src = pickedImage.src;
		bytes = await pickedImage.blob.arrayBuffer();
	} catch {
		return "imagePlaceError";
	}
	const mimeType = resolveDocImageMimeType(src);
	const decodedImage =
		mimeType === null ? null : await decodeImageAs(bytes, mimeType);
	return decodedImage === null ? "imageUnsupported" : { src, ...decodedImage };
};

type UseImagePickParams = UseImagePlacementParams & {
	/** The canvas root, which takes the focus back from the menu. */
	rootRef: RefObject<HTMLElement | null>;
	svgRef: RefObject<SVGSVGElement | null>;
	/** Read through a ref, so only adding or removing it matters. */
	pickImage: PickImage | undefined;
	/** Tells whether `image` is a type of this canvas. */
	objectMapper: Pick<ObjectMapperRegistry, "hasType">;
};

/**
 * Adds the image the user chooses in the host's picker, centered where the context
 * menu was opened. When and whether it is placed is useImagePlacement's; an answer
 * is also let go of when the host took `pickImage` away while the user was choosing,
 * even if it has given one back since.
 *
 * @returns What the menu item runs while the context menu is open; undefined, which leaves the item out, without a `pickImage` or on a canvas without the `image` type. Its identity changes only between the two
 */
export const useImagePick = ({
	rootRef,
	svgRef,
	pickImage,
	objectMapper,
	...placementParams
}: UseImagePickParams): (() => void) | undefined => {
	const { canvasState, dispatch } = placementParams;
	const beginImagePlacement = useImagePlacement(placementParams);
	const pickImageRef = useLatestRef(pickImage);
	const canvasStateRef = useLatestRef(canvasState);

	const canPickImage =
		pickImage !== undefined && objectMapper.hasType(ImageFeatures.type);
	/** Aborted once the host takes `pickImage` away or the canvas unmounts. */
	const pickingRef = useRef<AbortController | null>(null);
	useEffect(() => {
		if (!canPickImage) {
			return;
		}
		const picking = new AbortController();
		pickingRef.current = picking;
		return () => {
			picking.abort();
		};
	}, [canPickImage]);

	return useMemo(() => {
		if (!canPickImage) {
			return undefined;
		}
		return () => {
			const { contextMenuPosition, viewport } = canvasStateRef.current;
			const picking = pickingRef.current;
			const pickImageNow = pickImageRef.current;
			if (
				contextMenuPosition === null ||
				picking === null ||
				pickImageNow === undefined
			) {
				return;
			}
			const submitImageResults = beginImagePlacement(
				getWorldPoint(
					svgRef.current,
					viewport,
					contextMenuPosition.clientX,
					contextMenuPosition.clientY,
				),
			);
			dispatch({ type: "CLOSE_CONTEXT_MENU" });
			// The menu item held the focus and goes with the menu. Before the picker
			// opens, so as not to take the focus from it.
			rootRef.current?.focus({ preventScroll: true });
			void requestImage(pickImageNow).then((result) => {
				if (result !== null && !picking.signal.aborted) {
					submitImageResults([result]);
				}
			});
		};
	}, [
		canPickImage,
		canvasStateRef,
		pickImageRef,
		beginImagePlacement,
		svgRef,
		dispatch,
		rootRef,
	]);
};
