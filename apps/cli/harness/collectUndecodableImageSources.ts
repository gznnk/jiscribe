import type { CanvasDoc, ObjectDoc } from "@jiscribe/doc";
import { readChildren } from "@jiscribe/doc";
import { standardObjectDocDefinitions } from "@jiscribe/standard-shapes/doc";

// Read by the Node side's tests as well as bundled into the page, so it imports
// nothing that needs a DOM or React.

const visitImageSources = (
	objects: readonly ObjectDoc[],
	visit: (objectId: string, src: string) => void,
): void => {
	for (const object of objects) {
		const src = (object as { src?: unknown }).src;
		if (object.type === "image" && typeof src === "string") {
			visit(object.id, src);
		}
		visitImageSources(
			readChildren(object, standardObjectDocDefinitions),
			visit,
		);
	}
};

/**
 * The image files that reached the page but could not be decoded, so their
 * shapes were drawn as placeholders.
 *
 * A placeholder whose `src` the resolver never handed bytes for is left out:
 * that file was refused before the page had it, and the Node side has already
 * said why (`createDocImageHandler`).
 *
 * @param doc - The document the page drew; the `src` of each failed image is read from it, groups included
 * @param failedImageObjectIds - Ids of the image shapes whose group reads `data-image-status="error"`; ids the document does not hold are ignored
 * @param resolvedSources - Every `src` the resolver handed bytes for during the mount that was photographed
 * @returns Each such `src` once, in document order; empty when every image that arrived was drawn
 */
export const collectUndecodableImageSources = (
	doc: CanvasDoc,
	failedImageObjectIds: Iterable<string>,
	resolvedSources: ReadonlySet<string>,
): string[] => {
	const failedIds = new Set(failedImageObjectIds);
	const undecodableSources = new Set<string>();
	visitImageSources(doc.root, (objectId, src) => {
		if (failedIds.has(objectId) && resolvedSources.has(src)) {
			undecodableSources.add(src);
		}
	});
	return [...undecodableSources];
};
