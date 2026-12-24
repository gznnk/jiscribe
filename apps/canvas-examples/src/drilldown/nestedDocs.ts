import type { CanvasDoc } from "@jiscribe/canvas";

// Prototype: walks the raw document, so it knows only `children` (groups) and `doc` (canvas).
type AnyObject = {
	id: string;
	type: string;
	children?: AnyObject[];
	doc?: CanvasDoc;
};

const rootOf = (doc: CanvasDoc) => doc.root as unknown as AnyObject[];

const findIn = (
	objects: readonly AnyObject[],
	id: string,
): AnyObject | null => {
	for (const object of objects) {
		if (object.id === id) {
			return object;
		}
		const found = object.children ? findIn(object.children, id) : null;
		if (found) {
			return found;
		}
	}
	return null;
};

/** The nested document of the canvas object `id`; null when the file has no such canvas object. */
export const readNestedDoc = (
	fileDoc: CanvasDoc,
	id: string,
): CanvasDoc | null => {
	const object = findIn(rootOf(fileDoc), id);
	return object?.type === "canvas" ? (object.doc ?? null) : null;
};

const replaceIn = (
	objects: AnyObject[],
	id: string,
	doc: CanvasDoc,
): AnyObject[] =>
	objects.map((object) => {
		if (object.id === id) {
			return { ...object, doc };
		}
		return object.children
			? { ...object, children: replaceIn(object.children, id, doc) }
			: object;
	});

/** The file with the nested document of `id` replaced. */
export const replaceNestedDoc = (
	fileDoc: CanvasDoc,
	id: string,
	doc: CanvasDoc,
): CanvasDoc => ({
	...fileDoc,
	root: replaceIn(rootOf(fileDoc), id, doc) as unknown as CanvasDoc["root"],
});
