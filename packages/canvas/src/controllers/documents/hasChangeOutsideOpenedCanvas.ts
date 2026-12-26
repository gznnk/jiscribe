import type { EmbeddedCanvasStateReader } from "./CanvasDocumentsTypes";
import { hasChangeOutsideEmbeddedCanvas } from "./hasChangeOutsideEmbeddedCanvas";
import { readDocAtPath } from "./readDocAtPath";
import { replaceEmbeddedDoc } from "./replaceEmbeddedDoc";
import { isSameJsonValue } from "../../states/canvas/utils/isSameJsonValue";
import type { DocSnapshotSource } from "../CanvasTypes";

/**
 * hasChangeOutsideEmbeddedCanvas for a canvas opened in others: whether two committed
 * states of the main document differ anywhere but in the document the last canvas on
 * the way holds, the documents of those around it looked at as well.
 *
 * @param previous - The committed state before the step
 * @param next - The committed state after it; both hold every canvas of `canvasIds`
 * @param canvasIds - The canvas objects opened one in another, the one on screen last
 * @param readEmbeddedState - Gives the document of a canvas on the way mapped
 */
export const hasChangeOutsideOpenedCanvas = (
	previous: DocSnapshotSource,
	next: DocSnapshotSource,
	canvasIds: readonly string[],
	readEmbeddedState: EmbeddedCanvasStateReader,
): boolean =>
	hasChangeOutsideEmbeddedCanvas(previous, next, canvasIds[0]) ||
	canvasIds.slice(1).some((canvasId, outerIndex) => {
		const outerIds = canvasIds.slice(0, outerIndex + 1);
		const readDoc = ({ objects }: DocSnapshotSource, ids: readonly string[]) =>
			readDocAtPath(objects, ids, readEmbeddedState);
		const previousOuterDoc = readDoc(previous, outerIds);
		const nextOuterDoc = readDoc(next, outerIds);
		const nextDoc = readDoc(next, [...outerIds, canvasId]);
		if (previousOuterDoc === nextOuterDoc) {
			return false;
		}
		return (
			previousOuterDoc === null ||
			nextOuterDoc === null ||
			nextDoc === null ||
			// With the same document in the frame, what is left to differ is around it.
			!isSameJsonValue(
				replaceEmbeddedDoc(previousOuterDoc, canvasId, nextDoc),
				nextOuterDoc,
			)
		);
	});
