import {
	isSameJsonFieldsExcept,
	isSameJsonValue,
} from "../../states/canvas/utils/isSameJsonValue";
import type { DocSnapshotSource } from "../CanvasTypes";

/**
 * Whether two committed states of the file's own document differ anywhere but in
 * the document one `canvas` object holds: what tells a step of the history that
 * happened out of sight of an opened canvas from one made in it.
 *
 * @param previous - The committed state before the step
 * @param next - The committed state after it
 * @param frameId - The canvas object whose `doc` is not looked at; its place and
 *   size are
 */
export const hasChangeOutsideFrame = (
	previous: DocSnapshotSource,
	next: DocSnapshotSource,
	frameId: string,
): boolean => {
	const isSameObject = (id: string): boolean => {
		const previousObject = previous.objects[id];
		const nextObject = next.objects[id];
		if (previousObject === nextObject) {
			return true;
		}
		if (previousObject === undefined || nextObject === undefined) {
			return false;
		}
		return id === frameId
			? isSameJsonFieldsExcept(previousObject, nextObject, "doc")
			: isSameJsonValue(previousObject, nextObject);
	};
	const nextIds = Object.keys(next.objects);
	return !(
		nextIds.length === Object.keys(previous.objects).length &&
		nextIds.every(isSameObject) &&
		isSameJsonValue(previous.rootIds, next.rootIds) &&
		isSameJsonValue(previous.meta, next.meta) &&
		previous.background === next.background &&
		isSameJsonValue(previous.view, next.view) &&
		isSameJsonValue(previous.opaqueObjects, next.opaqueObjects)
	);
};
