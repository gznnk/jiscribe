import type { NestedCanvasFit } from "@jiscribe/doc";
import { calcNestedCanvasFit } from "@jiscribe/doc";
import type { Rect } from "@jiscribe/geometry";
import { convertFrameToRect } from "@jiscribe/geometry";

import { readNestedDocState } from "./nestedDocStateMemo";
import type { NestedCanvasState } from "../../states/objects/primitives/canvas/NestedCanvasState";
import type { DocSnapshotSource } from "../CanvasTypes";
import type { ICanvasRegistries } from "../registries/ICanvasRegistries";
import { calcPaddedContentBox } from "../utils/enteredCanvas/calcPaddedContentBox";
import { remeasureDocSourceIfStale } from "../utils/remeasureDocSourceIfStale";

/** A canvas object's document as state, and how its frame draws it. */
export type MeasuredNestedCanvas = {
	/** The nested document, measured under the current text measurement generation. */
	source: DocSnapshotSource;
	/** The box the frame shows, in the nested document's space (calcPaddedContentBox); null when nothing in it has an extent. */
	contentBox: Rect | null;
	/** How the frame draws the document as it stands: scale 0 for a frame with a side of 0 around content of that extent. */
	fit: NestedCanvasFit;
};

/**
 * The document a canvas object holds and the fit it is drawn at, as the
 * rendering layer draws it (createNestedCanvasContentReader): what entering puts
 * on the canvas.
 *
 * @param frame - The canvas object, of the outer document; its rect and its
 *   `doc` are read
 * @param registries - The canvas's registries the document is mapped, measured
 *   and its extent taken with
 */
export const measureNestedCanvas = (
	frame: NestedCanvasState,
	registries: ICanvasRegistries,
): MeasuredNestedCanvas => {
	const source = remeasureDocSourceIfStale(
		readNestedDocState(frame.doc, registries),
		registries,
	);
	const contentBox = calcPaddedContentBox(
		source.view,
		source.objects,
		registries,
	);
	return {
		source,
		contentBox,
		fit: calcNestedCanvasFit(convertFrameToRect(frame), contentBox),
	};
};
