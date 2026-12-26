import { describe, expect, it } from "vitest";

import { resolveDocDefinitions } from "../../../definitions/resolveDocDefinitions";
import type { CanvasDoc } from "../../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../../model/objects/base/ObjectDoc";
import { readEmbeddedDoc } from "../readEmbeddedDoc";
import { readFileDocuments } from "../readFileDocuments";
import { reissueEmbeddedDocIds } from "../reissueEmbeddedDocIds";

const builtinDefinitions = resolveDocDefinitions(undefined);

const rect = (id: string): ObjectDoc =>
	({ id, type: "rect", x: 0, y: 0, width: 10, height: 10 }) as ObjectDoc;

const group = (id: string, children: ObjectDoc[]): ObjectDoc =>
	({ id, type: "group", children }) as unknown as ObjectDoc;

const connector = (id: string, sourceId: string, targetId: string): ObjectDoc =>
	({
		id,
		type: "connector",
		points: [],
		source: { owner: { id: sourceId }, anchor: { kind: "center" } },
		target: { owner: { id: targetId }, anchor: { kind: "center" } },
	}) as unknown as ObjectDoc;

const embeddedCanvas = (id: string, root: ObjectDoc[]): ObjectDoc =>
	({
		id,
		type: "canvas",
		x: 0,
		y: 0,
		width: 100,
		height: 100,
		doc: { version: 1, root },
	}) as unknown as ObjectDoc;

describe("readEmbeddedDoc", () => {
	it("returns a canvas's own doc", () => {
		const frame = embeddedCanvas("c1", [rect("a")]);

		expect(readEmbeddedDoc(frame, builtinDefinitions)).toBe(
			(frame as unknown as { doc: CanvasDoc }).doc,
		);
	});

	it("reads nothing out of an object of a type the definitions do not know", () => {
		const opaque = {
			...embeddedCanvas("c1", []),
			type: "hexagram",
		} as ObjectDoc;

		expect(readEmbeddedDoc(opaque, builtinDefinitions)).toBeNull();
	});

	it("reads nothing out of a canvas whose doc is not an object", () => {
		const broken = { ...embeddedCanvas("c1", []), doc: [] } as ObjectDoc;

		expect(readEmbeddedDoc(broken, builtinDefinitions)).toBeNull();
	});

	it("reads nothing out of a type that does not declare one", () => {
		const stray = { ...rect("a"), doc: { version: 1, root: [] } } as ObjectDoc;

		expect(readEmbeddedDoc(stray, builtinDefinitions)).toBeNull();
	});
});

describe("readFileDocuments", () => {
	it("lists the file's own document first, then each embedded one in tree order, groups included", () => {
		const first = embeddedCanvas("c1", [rect("a")]);
		const second = embeddedCanvas("c2", [rect("b")]);
		const doc: CanvasDoc = {
			version: 1,
			root: [first, group("g1", [rect("x"), second])],
		};

		expect(readFileDocuments(doc, builtinDefinitions)).toEqual([
			{ holderId: null, doc },
			{ holderId: "c1", doc: (first as unknown as { doc: CanvasDoc }).doc },
			{ holderId: "c2", doc: (second as unknown as { doc: CanvasDoc }).doc },
		]);
	});

	it("lists the document of a canvas inside a canvas straight after the one it is in", () => {
		const doc: CanvasDoc = {
			version: 1,
			root: [
				embeddedCanvas("c1", [
					group("g1", [rect("a"), embeddedCanvas("c2", [rect("b")])]),
				]),
				embeddedCanvas("c3", []),
			],
		};

		expect(
			readFileDocuments(doc, builtinDefinitions).map(
				({ holderId }) => holderId,
			),
		).toEqual([null, "c1", "c2", "c3"]);
	});
});

describe("reissueEmbeddedDocIds", () => {
	it("gives every object a new id, through groups, and moves the connector ends with them", () => {
		const doc: CanvasDoc = {
			version: 1,
			root: [
				rect("a"),
				group("g1", [rect("b"), rect("c")]),
				connector("link", "a", "c"),
			],
		};
		const original = structuredClone(doc);
		let next = 0;

		const reissued = reissueEmbeddedDocIds(
			doc,
			(prefix) => `${prefix}-new-${(next += 1)}`,
			builtinDefinitions,
		);

		expect(doc).toEqual(original);
		expect(reissued).toEqual({
			version: 1,
			root: [
				{ ...rect("rect-new-1") },
				group("group-new-2", [rect("rect-new-3"), rect("rect-new-4")]),
				connector("connector-new-5", "rect-new-1", "rect-new-4"),
			],
		});
	});

	it("reissues the documents of the canvases in it, each document's connectors within it", () => {
		const doc: CanvasDoc = {
			version: 1,
			root: [
				rect("a"),
				embeddedCanvas("c1", [
					rect("b"),
					embeddedCanvas("c2", [rect("c")]),
					connector("inner-link", "b", "c2"),
				]),
				connector("link", "a", "c1"),
			],
		};
		let next = 0;

		const reissued = reissueEmbeddedDocIds(
			doc,
			(prefix) => `${prefix}-new-${(next += 1)}`,
			builtinDefinitions,
		);

		expect(reissued.root).toEqual([
			rect("rect-new-1"),
			embeddedCanvas("canvas-new-2", [
				rect("rect-new-3"),
				embeddedCanvas("canvas-new-4", [rect("rect-new-5")]),
				connector("connector-new-6", "rect-new-3", "canvas-new-4"),
			]),
			connector("connector-new-7", "rect-new-1", "canvas-new-2"),
		]);
	});

	it("leaves an end owned by an id outside the document as it is, and what an opaque object holds untouched", () => {
		const opaque = {
			id: "u1",
			type: "hexagram",
			children: [{ id: "u1-inner", type: "rect" }],
		} as unknown as ObjectDoc;
		const doc: CanvasDoc = {
			version: 1,
			root: [opaque, connector("link", "u1-inner", "elsewhere")],
		};

		const reissued = reissueEmbeddedDocIds(
			doc,
			(prefix) => `${prefix}-new`,
			builtinDefinitions,
		);

		expect(reissued.root).toEqual([
			{ ...opaque, id: "hexagram-new" },
			connector("connector-new", "u1-inner", "elsewhere"),
		]);
	});
});
