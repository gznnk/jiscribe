import { expect } from "vitest";

import type { CanvasDoc } from "../../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../../model/objects/base/ObjectDoc";
import { createCanvasParser } from "../../../parse";
import { createDocOps } from "../../createDocOps";

/**
 * Doc-ops over the built-in definitions, shared by every suite: an instance closes over its
 * resolved definitions and writes only to the doc it is handed, so it carries nothing between
 * tests. A suite that needs plugin types builds its own instance instead.
 */
export const docOps = createDocOps();

/** Fresh empty CanvasDoc per call, never shared between tests. */
export const emptyDoc = (): CanvasDoc => ({ version: 1, root: [] });

/**
 * Serialize the doc, run it through validation, and assert it is valid.
 *
 * @param doc - Mutated in place by the ops under test, so pass it after the edit
 */
export const expectValid = (doc: CanvasDoc) => {
	const result = createCanvasParser().parse(
		`${JSON.stringify(doc, null, "\t")}\n`,
	);
	expect(result.kind).toBe("ok");
};

/**
 * Read one object back as a plain record, failing the test when the id is gone.
 *
 * @param doc - Searched depth-first, group children included
 * @param id - The object id; a miss fails the assertion rather than returning undefined
 */
export const readObject = (
	doc: CanvasDoc,
	id: string,
): Record<string, unknown> => {
	const find = (
		objects: readonly ObjectDoc[],
	): Record<string, unknown> | undefined => {
		for (const object of objects) {
			if (object.id === id) {
				return object as Record<string, unknown>;
			}
			const children = (object as { children?: ObjectDoc[] }).children;
			const found = Array.isArray(children) ? find(children) : undefined;
			if (found !== undefined) {
				return found;
			}
		}
		return undefined;
	};
	const found = find(doc.root);
	expect(found, `object ${id} should exist`).toBeDefined();
	return found as Record<string, unknown>;
};

/**
 * The ids at the root, in drawing order.
 *
 * @param doc - Only the top level is read; group children are not flattened in
 */
export const rootIds = (doc: CanvasDoc): string[] =>
	doc.root.map((object) => object.id);

/** Two 100x100 rects side by side, `rect-1` at the origin and `rect-2` 300px to its right. */
export const twoRects = (): CanvasDoc => {
	const doc = emptyDoc();
	docOps.addObject(doc, "rect", { x: 0, y: 0, width: 100, height: 100 });
	docOps.addObject(doc, "rect", { x: 300, y: 0, width: 100, height: 100 });
	return doc;
};

/**
 * `count` bare rects, `rect-1` to `rect-<count>` at the back first, for
 * a doc too large to build through the ops; they hold no geometry, so it does not validate.
 */
export const manyRects = (count: number): ObjectDoc[] => {
	const rects: ObjectDoc[] = [];
	for (let index = 1; index <= count; index += 1) {
		rects.push({ id: `rect-${index}`, type: "rect" });
	}
	return rects;
};

/** {@link twoRects} with `connector-1` joining them centre to centre. */
export const twoConnectedRects = (): CanvasDoc => {
	const doc = twoRects();
	docOps.connect(doc, { sourceId: "rect-1", targetId: "rect-2" });
	return doc;
};

/**
 * An object of a type no built-in definition supplies, as a newer build or an unshipped
 * plugin would have written it. `children` is part of what it holds, not objects of the doc.
 */
export const unknownObjectFields = (
	id: string,
): Record<string, unknown> & { id: string; type: string } => ({
	id,
	type: "hexagram",
	x: 500,
	y: 40,
	width: 80,
	height: 60,
	spikes: 6,
	children: [{ id: `${id}-inner`, type: "hexagram-point" }],
});

/**
 * Parse `doc` as a host would load it, so the unknown-type objects in it arrive as the
 * parser keeps them, failing the test when it does not parse.
 *
 * @param doc - Serialized and parsed; the result shares nothing with it
 */
export const parseDoc = (doc: CanvasDoc): CanvasDoc => {
	const result = createCanvasParser().parse(JSON.stringify(doc));
	expect(result.kind).toBe("ok");
	return (result as { doc: CanvasDoc }).doc;
};

/**
 * {@link twoConnectedRects} with `hexagram-1` — an unknown type — between the two rects and a
 * second connector from `rect-1` to it, as a loaded file would hold it.
 */
export const docWithUnknownObject = (): CanvasDoc => {
	const doc = twoConnectedRects();
	doc.root.splice(1, 0, unknownObjectFields("hexagram-1"));
	doc.root.push({
		id: "connector-2",
		type: "connector",
		points: [],
		source: { owner: { id: "rect-1" }, anchor: { kind: "center" } },
		target: { owner: { id: "hexagram-1" }, anchor: { kind: "center" } },
	} as ObjectDoc);
	return parseDoc(doc);
};
