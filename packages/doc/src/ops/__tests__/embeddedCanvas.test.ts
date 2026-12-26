import { describe, expect, it } from "vitest";

import { docOps, emptyDoc, readObject, rootIds } from "./support/docFixtures";
import { resolveDocDefinitions } from "../../definitions/resolveDocDefinitions";
import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import { createCanvasParser } from "../../parse/createCanvasParser";
import { collectDocImageSources } from "../query";
import { routeConnectors } from "../routing";

const definitions = resolveDocDefinitions(undefined);

/**
 * `rect-1` at the top level, and `canvas-1` beside it holding `rect-2` at the
 * embedded origin and `rect-3` 300px to its right, all 100 × 100.
 */
const embeddedFile = (): CanvasDoc => {
	const doc = emptyDoc();
	docOps.addObject(doc, "rect", { x: 0, y: 0, width: 100, height: 100 });
	docOps.addObject(doc, "canvas", { x: 200, y: 0, width: 400, height: 300 });
	docOps.addObjects(
		doc,
		[
			{ type: "rect", x: 0, y: 0, width: 100, height: 100 },
			{ type: "rect", x: 300, y: 0, width: 100, height: 100 },
		],
		"canvas-1",
	);
	return doc;
};

/** The embedded document `canvas-1` holds, the file's own object. */
const embeddedDocOf = (doc: CanvasDoc, canvasId = "canvas-1"): CanvasDoc =>
	readObject(doc, canvasId).doc as CanvasDoc;

/** One object of an embedded document's root, failing the test when it is not there. */
const readEmbeddedObject = (
	doc: CanvasDoc,
	id: string,
	canvasId = "canvas-1",
): Record<string, unknown> => {
	const found = embeddedDocOf(doc, canvasId).root.find(
		(object) => object.id === id,
	);
	expect(found).toBeDefined();
	return found as unknown as Record<string, unknown>;
};

/** Parse `doc` as a saved file and expect it kept as written: no error, no warning. */
const expectParsedAsWritten = (doc: CanvasDoc): void => {
	const result = createCanvasParser().parse(JSON.stringify(doc));
	expect(result).toMatchObject({ kind: "ok", warnings: [] });
};

/** Expect `edit` to throw `message` and leave `doc` exactly as it was. */
const expectRefusedUntouched = (
	doc: CanvasDoc,
	edit: () => unknown,
	message: RegExp,
): void => {
	const before = structuredClone(doc);
	expect(edit).toThrow(message);
	expect(doc).toEqual(before);
};

describe("an op naming objects of an embedded canvas", () => {
	it("works on that canvas's document, in its own coordinates", () => {
		const doc = embeddedFile();

		docOps.setPositions(doc, [{ id: "rect-2", x: 40, y: 20 }]);

		expect(readEmbeddedObject(doc, "rect-2")).toMatchObject({ x: 40, y: 20 });
		expect(readObject(doc, "canvas-1")).toMatchObject({ x: 200, y: 0 });
		expect(docOps.getObjectBounds(doc, "rect-2")).toEqual({
			x: 40,
			y: 20,
			width: 100,
			height: 100,
		});
		expectParsedAsWritten(doc);
	});

	it("refuses ids from two documents, naming where each sits", () => {
		const doc = embeddedFile();

		expectRefusedUntouched(
			doc,
			() => docOps.deleteObjects(doc, ["rect-1", "rect-2"]),
			/^rect-1, rect-2 sit in different canvases: name objects of one canvas at a time \(rect-1 on the main canvas; rect-2 in canvas canvas-1\)$/,
		);
		expectRefusedUntouched(
			doc,
			() => docOps.alignObjects(doc, ["rect-1", "rect-3"], "top"),
			/sit in different canvases/,
		);
	});

	it("takes a canvas's own id as an object of the document its frame is in", () => {
		const doc = embeddedFile();

		docOps.alignObjects(doc, ["rect-1", "canvas-1"], "bottom");

		expect(readObject(doc, "rect-1")).toMatchObject({ y: 200 });
	});

	it("deletes inside a canvas with the connector cascade and group settling there", () => {
		const doc = embeddedFile();
		docOps.addObject(doc, "rect", { x: 0, y: 200 }, "canvas-1");
		const connectorId = docOps.connect(doc, {
			sourceId: "rect-2",
			targetId: "rect-3",
		});
		const { groupId } = docOps.groupObjects(doc, ["rect-3", "rect-4"]);

		const result = docOps.deleteObjects(doc, ["rect-3"]);

		expect(result).toMatchObject({
			cascadedIds: [connectorId],
			dissolvedGroupIds: [groupId],
		});
		expect(embeddedDocOf(doc).root.map(({ id }) => id)).toEqual([
			"rect-2",
			"rect-4",
		]);
		expectParsedAsWritten(doc);
	});

	it("deletes a canvas with what it holds and the connectors on its frame", () => {
		const doc = embeddedFile();
		const connectorId = docOps.connect(doc, {
			sourceId: "rect-1",
			targetId: "canvas-1",
		});

		const result = docOps.deleteObjects(doc, ["canvas-1"]);

		expect(result.cascadedIds).toEqual([connectorId]);
		expect(rootIds(doc)).toEqual(["rect-1"]);
		expect(docOps.listObjects(doc).map(({ id }) => id)).toEqual(["rect-1"]);
	});

	it("groups inside a canvas under an id no document of the file uses", () => {
		const doc = embeddedFile();
		docOps.addObject(doc, "rect", { x: 0, y: 300 });
		docOps.groupObjects(doc, ["rect-1", "rect-4"]);

		const { groupId } = docOps.groupObjects(doc, ["rect-2", "rect-3"]);

		expect(groupId).toBe("group-2");
		expect(embeddedDocOf(doc).root.map(({ id }) => id)).toEqual(["group-2"]);
		expectParsedAsWritten(doc);
	});

	it("refuses a group move across documents", () => {
		const doc = embeddedFile();
		docOps.addObject(doc, "rect", { x: 0, y: 300 });
		const { groupId } = docOps.groupObjects(doc, ["rect-1", "rect-4"]);

		expectRefusedUntouched(
			doc,
			() => docOps.addObjectsToGroup(doc, groupId, ["rect-2"]),
			/sit in different canvases/,
		);
	});
});

describe("connect in a file with embedded canvases", () => {
	it("puts a connector between two inner objects into their canvas's document", () => {
		const doc = embeddedFile();

		const connectorId = docOps.connect(doc, {
			sourceId: "rect-2",
			targetId: "rect-3",
		});

		expect(rootIds(doc)).toEqual(["rect-1", "canvas-1"]);
		expect(readEmbeddedObject(doc, connectorId).type).toBe("connector");
		expectParsedAsWritten(doc);
	});

	it("refuses ends in different documents", () => {
		const doc = embeddedFile();

		expectRefusedUntouched(
			doc,
			() => docOps.connect(doc, { sourceId: "rect-1", targetId: "rect-2" }),
			/sit in different canvases/,
		);
		expectRefusedUntouched(
			doc,
			() =>
				docOps.connectMany(doc, [
					{ sourceId: "rect-2", targetId: "rect-3" },
					{ sourceId: "rect-1", targetId: "canvas-1" },
				]),
			/sit in different canvases/,
		);
	});

	it("attaches to the frame itself from the document the frame is in", () => {
		const doc = embeddedFile();

		const connectorId = docOps.connect(doc, {
			sourceId: "rect-1",
			targetId: "canvas-1",
		});

		expect(rootIds(doc)).toContain(connectorId);
		expectParsedAsWritten(doc);
	});

	it("puts a connector with no owned end where canvasId names, and checks owned ends against it", () => {
		const doc = embeddedFile();

		const hangingId = docOps.connect(
			doc,
			{ sourceId: "rect-2", targetPoint: { x: 50, y: 250 } },
			"canvas-1",
		);
		const looseId = docOps.connect(doc, {
			sourceId: "rect-1",
			targetPoint: { x: 50, y: 250 },
		});

		expect(readEmbeddedObject(doc, hangingId).type).toBe("connector");
		expect(rootIds(doc)).toContain(looseId);
		expectRefusedUntouched(
			doc,
			() =>
				docOps.connect(
					doc,
					{ sourceId: "rect-1", targetId: "canvas-1" },
					"canvas-1",
				),
			/^not in canvas canvas-1: rect-1, canvas-1 on the main canvas$/,
		);
	});
});

describe("an op given no ids", () => {
	/** {@link embeddedFile} with a connector in each document whose route is stored. */
	const fileWithConnectors = (): CanvasDoc => {
		const doc = embeddedFile();
		docOps.addObject(doc, "rect", { x: 300, y: 0, width: 100, height: 100 });
		for (const [sourceId, targetId] of [
			["rect-1", "rect-4"],
			["rect-2", "rect-3"],
		]) {
			docOps.connect(doc, {
				sourceId,
				targetId,
				sourceAnchor: "bottomCenter",
				targetAnchor: "bottomCenter",
			});
		}
		return doc;
	};

	it("routes the file's own document only, and a named canvas's on request", () => {
		const doc = fileWithConnectors();

		expect(docOps.routeConnectors(doc, undefined).connectorIds).toEqual([
			"connector-1",
		]);
		expect(
			docOps.routeConnectors(doc, undefined, "canvas-1").connectorIds,
		).toEqual(["connector-2"]);
		expect(
			routeConnectors(doc, undefined, definitions, "canvas-1").connectorIds,
		).toEqual(["connector-2"]);
	});

	it("lays out the file's own document only, and a named canvas's on request", () => {
		const doc = fileWithConnectors();
		const embeddedBefore = structuredClone(embeddedDocOf(doc));

		expect(docOps.layoutObjects(doc, undefined).nodeIds.slice().sort()).toEqual(
			["canvas-1", "rect-1", "rect-4"],
		);
		expect(embeddedDocOf(doc)).toEqual(embeddedBefore);
		expect(
			docOps.layoutObjects(doc, undefined, {}, "canvas-1").nodeIds,
		).toEqual(["rect-2", "rect-3"]);
		expectParsedAsWritten(doc);
	});

	it("measures the file's own document only, and a named canvas's on request", () => {
		const doc = embeddedFile();

		expect(docOps.getCombinedBounds(doc)).toEqual({
			x: 0,
			y: 0,
			width: 600,
			height: 300,
		});
		expect(docOps.getCombinedBounds(doc, undefined, "canvas-1")).toEqual({
			x: 0,
			y: 0,
			width: 400,
			height: 100,
		});
	});

	it("refuses a canvasId naming no canvas", () => {
		const doc = embeddedFile();

		expect(() => docOps.routeConnectors(doc, undefined, "rect-1")).toThrow(
			/^rect-1 is "rect", not a canvas$/,
		);
		expect(() => docOps.routeConnectors(doc, undefined, "canvas-9")).toThrow(
			/^canvas not found: canvas-9$/,
		);
	});
});

describe("ids across the canvas boundary", () => {
	it("hands out an id at the top level that no embedded document uses", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "canvas", { x: 0, y: 0 });
		docOps.addObject(doc, "rect", { x: 0, y: 0 }, "canvas-1");

		expect(docOps.addObject(doc, "rect", { x: 400, y: 0 })).toBe("rect-2");
		expect(
			docOps.connect(doc, { sourceId: "rect-2", targetId: "canvas-1" }),
		).toBe("connector-1");
		expectParsedAsWritten(doc);
	});

	it("hands out an id inside a canvas that the file's own document does not use", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0 });
		docOps.addObject(doc, "canvas", { x: 200, y: 0 });

		expect(
			docOps.addObjects(
				doc,
				[
					{ type: "rect", x: 0, y: 0 },
					{ type: "rect", x: 200, y: 0 },
				],
				"canvas-1",
			),
		).toEqual(["rect-2", "rect-3"]);
		expectParsedAsWritten(doc);
	});
});

describe("creating a canvas", () => {
	it("is created at 320 × 200 holding an empty document by default", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "canvas", { x: 10, y: 20 });

		expect(readObject(doc, "canvas-1")).toEqual({
			id: "canvas-1",
			type: "canvas",
			x: 10,
			y: 20,
			width: 320,
			height: 200,
			doc: { version: 1, root: [] },
		});
	});

	it("goes inside a canvas, which then takes objects by its own id", () => {
		const doc = embeddedFile();

		expect(docOps.addObject(doc, "canvas", { x: 0, y: 200 }, "canvas-1")).toBe(
			"canvas-2",
		);
		expect(docOps.addObject(doc, "rect", { x: 0, y: 0 }, "canvas-2")).toBe(
			"rect-4",
		);
		docOps.setPosition(doc, "rect-4", { x: 7, y: 8 });

		const innerCanvas = readEmbeddedObject(doc, "canvas-2");
		expect((innerCanvas.doc as CanvasDoc).root).toMatchObject([
			{ id: "rect-4", x: 7, y: 8 },
		]);
		expectParsedAsWritten(doc);
	});

	it("stores a supplied doc, and keeps every later id clear of the ids in it", () => {
		const doc = emptyDoc();
		const suppliedDoc = {
			version: 1,
			root: [
				{ id: "rect-1", type: "rect", x: 0, y: 0, width: 50, height: 50 },
				{ id: "canvas-1", type: "rect", x: 60, y: 0, width: 50, height: 50 },
			],
		};

		const ids = docOps.addObjects(doc, [
			{ type: "canvas", x: 0, y: 0, doc: suppliedDoc },
			{ type: "rect", x: 400, y: 0 },
		]);

		expect(ids).toEqual(["canvas-2", "rect-2"]);
		expect(readObject(doc, "canvas-2").doc).toEqual(suppliedDoc);
		expectParsedAsWritten(doc);
	});

	it.each<[string, unknown, RegExp]>([
		[
			"a canvas without a doc",
			{
				version: 1,
				root: [
					{ id: "inner", type: "canvas", x: 0, y: 0, width: 9, height: 9 },
				],
			},
			/cannot create "canvas": doc\.root\[0\]\.doc must be an object/,
		],
		[
			"an id the file already uses",
			{
				version: 1,
				root: [{ id: "rect-1", type: "rect", x: 0, y: 0, width: 9, height: 9 }],
			},
			/cannot create "canvas": doc\.root\[0\] ID "rect-1" is already used/,
		],
		[
			"a connector end naming an object outside it",
			{
				version: 1,
				root: [
					{ id: "inner", type: "rect", x: 0, y: 0, width: 9, height: 9 },
					{
						id: "line",
						type: "connector",
						points: [],
						source: { owner: { id: "inner" }, anchor: { kind: "center" } },
						target: { owner: { id: "rect-1" }, anchor: { kind: "center" } },
					},
				],
			},
			/cannot create "canvas": doc\.root\[1\]/,
		],
		[
			"a key the next save would drop",
			{
				version: 1,
				root: [
					{
						id: "inner",
						type: "rect",
						x: 0,
						y: 0,
						width: 9,
						height: 9,
						sparkle: true,
					},
				],
			},
			/cannot create "canvas": the next save would rewrite doc: doc\.root\[0\]/,
		],
	])(
		"refuses a supplied doc holding %s, adding nothing",
		(_, suppliedDoc, message) => {
			const doc = emptyDoc();
			docOps.addObject(doc, "rect", { x: 0, y: 0 });

			expectRefusedUntouched(
				doc,
				() =>
					docOps.addObjects(doc, [
						{ type: "rect", x: 0, y: 200 },
						{ type: "canvas", x: 200, y: 0, doc: suppliedDoc },
					]),
				message,
			);
		},
	);

	it("refuses a supplied doc repeating an id an earlier entry's doc holds", () => {
		const doc = emptyDoc();
		const suppliedDoc = () => ({
			version: 1,
			root: [{ id: "inner", type: "rect", x: 0, y: 0, width: 9, height: 9 }],
		});

		expectRefusedUntouched(
			doc,
			() =>
				docOps.addObjects(doc, [
					{ type: "canvas", x: 0, y: 0, doc: suppliedDoc() },
					{ type: "canvas", x: 400, y: 0, doc: suppliedDoc() },
				]),
			/^entries\[1\] \(canvas\): cannot create "canvas": doc\.root\[0\] ID "inner" is already used/,
		);
	});

	it("refuses a doc on a type holding none", () => {
		const doc = emptyDoc();

		expectRefusedUntouched(
			doc,
			() =>
				docOps.addObject(doc, "rect", {
					x: 0,
					y: 0,
					doc: { version: 1, root: [] },
				}),
			/object type "rect" holds no embedded document and takes no doc/,
		);
	});
});

describe("writing a canvas's doc after creation", () => {
	it("refuses doc through setExtraProps, pointing at the objects inside", () => {
		const doc = embeddedFile();

		expectRefusedUntouched(
			doc,
			() =>
				docOps.setExtraProps(doc, "canvas-1", {
					doc: { version: 1, root: [] },
				}),
			/must not carry "doc": it is the canvas's whole document, so edit the objects inside it by their ids/,
		);
	});

	it("replaces a canvas whose new doc reuses the ids it held", () => {
		const doc = embeddedFile();
		const replacement = structuredClone(
			readObject(doc, "canvas-1"),
		) as unknown as ObjectDoc & { doc: CanvasDoc };
		replacement.doc.root.reverse();

		docOps.replaceObject(doc, "canvas-1", replacement);

		expect(embeddedDocOf(doc).root.map(({ id }) => id)).toEqual([
			"rect-3",
			"rect-2",
		]);
		expectParsedAsWritten(doc);
	});

	it.each<[string, (embeddedDoc: CanvasDoc) => void, RegExp]>([
		[
			"an id used outside it, inside a canvas of its own",
			(embeddedDoc) => {
				embeddedDoc.root.push({
					id: "inner",
					type: "canvas",
					x: 0,
					y: 0,
					width: 9,
					height: 9,
					doc: {
						version: 1,
						root: [
							{ id: "rect-1", type: "rect", x: 0, y: 0, width: 9, height: 9 },
						],
					},
				} as unknown as ObjectDoc);
			},
			/cannot replace "canvas-1": doc\.root\[2\]\.doc\.root\[0\] ID "rect-1" is already used/,
		],
		[
			"an id used outside it",
			(embeddedDoc) => {
				embeddedDoc.root[0].id = "rect-1";
			},
			/cannot replace "canvas-1": doc\.root\[0\] ID "rect-1" is already used/,
		],
		[
			"a connector end naming an object outside it",
			(embeddedDoc) => {
				embeddedDoc.root.push({
					id: "line",
					type: "connector",
					points: [],
					source: { owner: { id: "rect-2" }, anchor: { kind: "center" } },
					target: { owner: { id: "rect-1" }, anchor: { kind: "center" } },
				} as unknown as ObjectDoc);
			},
			/cannot replace "canvas-1": doc\.root\[2\]/,
		],
	])("refuses a replacement doc holding %s", (_, spoil, message) => {
		const doc = embeddedFile();
		const replacement = structuredClone(
			readObject(doc, "canvas-1"),
		) as unknown as ObjectDoc & { doc: CanvasDoc };
		spoil(replacement.doc);

		expectRefusedUntouched(
			doc,
			() => docOps.replaceObject(doc, "canvas-1", replacement),
			message,
		);
	});
});

describe("replacing a canvas inside a canvas", () => {
	it("checks the new doc against the ids of the whole file", () => {
		const doc = embeddedFile();
		docOps.addObject(doc, "canvas", { x: 0, y: 200 }, "canvas-1");
		docOps.addObject(doc, "rect", { x: 0, y: 0 }, "canvas-2");
		const replacementHolding = (id: string) => {
			const replacement = structuredClone(
				readEmbeddedObject(doc, "canvas-2"),
			) as unknown as ObjectDoc & { doc: CanvasDoc };
			replacement.doc.root[0].id = id;
			return replacement;
		};

		for (const takenId of ["rect-1", "canvas-1", "rect-2"]) {
			expectRefusedUntouched(
				doc,
				() =>
					docOps.replaceObject(doc, "canvas-2", replacementHolding(takenId)),
				new RegExp(`ID "${takenId}" is already used`),
			);
		}
		docOps.replaceObject(doc, "canvas-2", replacementHolding("free"));
		expectParsedAsWritten(doc);
	});
});

describe("an embedded canvas's own fields", () => {
	it("sets the background, padding and meta of the canvas canvasId names", () => {
		const doc = embeddedFile();

		docOps.setBackground(doc, "#fafafa", "canvas-1");
		docOps.setView(doc, { padding: { top: 20 } }, "canvas-1");
		docOps.setMeta(doc, { name: "Inner" }, "canvas-1");

		expect(embeddedDocOf(doc)).toMatchObject({
			background: "#fafafa",
			view: { padding: { top: 20 } },
			meta: { name: "Inner" },
		});
		expect(doc.background).toBeUndefined();
		expect(doc.view).toBeUndefined();
		expect(doc.meta).toBeUndefined();
		expectParsedAsWritten(doc);
	});

	it("refuses open and scroll for an embedded canvas", () => {
		const doc = embeddedFile();

		expectRefusedUntouched(
			doc,
			() => docOps.setView(doc, { open: "fit-all" }, "canvas-1"),
			/canvas canvas-1 takes a view padding only/,
		);
		expectRefusedUntouched(
			doc,
			() => docOps.setView(doc, { scroll: "content" }, "canvas-1"),
			/canvas canvas-1 takes a view padding only/,
		);
	});

	it("refuses an object's meta outside the canvas canvasId names", () => {
		const doc = embeddedFile();

		expectRefusedUntouched(
			doc,
			() => docOps.setMeta(doc, { id: "rect-1", name: "x" }, "canvas-1"),
			/^not in canvas canvas-1: rect-1 on the main canvas$/,
		);
	});
});

describe("reading a file with embedded canvases", () => {
	it("lists every document, a canvas's objects following its frame", () => {
		const doc = embeddedFile();
		docOps.addObject(doc, "rect", { x: 0, y: 400 });

		expect(
			docOps
				.listObjects(doc)
				.map(({ id, parentId, canvasId }) => ({ id, parentId, canvasId })),
		).toEqual([
			{ id: "rect-1", parentId: null, canvasId: undefined },
			{ id: "canvas-1", parentId: null, canvasId: undefined },
			{ id: "rect-2", parentId: null, canvasId: "canvas-1" },
			{ id: "rect-3", parentId: null, canvasId: "canvas-1" },
			{ id: "rect-4", parentId: null, canvasId: undefined },
		]);
		expect(Object.keys(docOps.listObjects(doc)[0])).not.toContain("canvasId");
	});

	it("finds by holding canvas, and reads a rect in one document's coordinates", () => {
		const doc = embeddedFile();
		const everywhere = { x: -1, y: -1, width: 1000, height: 1000 };

		expect(
			docOps.findObjects(doc, { inCanvas: "canvas-1" }).map(({ id }) => id),
		).toEqual(["rect-2", "rect-3"]);
		expect(
			docOps.findObjects(doc, { within: everywhere }).map(({ id }) => id),
		).toEqual(["rect-1", "canvas-1"]);
		expect(
			docOps
				.findObjects(doc, { within: everywhere, inCanvas: "canvas-1" })
				.map(({ id }) => id),
		).toEqual(["rect-2", "rect-3"]);
		expect(
			docOps.findObjects(doc, { type: "rect" }).map(({ id }) => id),
		).toEqual(["rect-1", "rect-2", "rect-3"]);
		expect(() => docOps.findObjects(doc, { inCanvas: "rect-1" })).toThrow(
			/rect-1 is "rect", not a canvas/,
		);
	});

	it("lists and finds what a canvas inside a canvas holds by the nearest one", () => {
		const doc = embeddedFile();
		docOps.addObject(doc, "canvas", { x: 0, y: 200 }, "canvas-1");
		docOps.addObject(doc, "rect", { x: 0, y: 0 }, "canvas-2");

		expect(
			docOps.listObjects(doc).map(({ id, canvasId }) => ({ id, canvasId })),
		).toEqual([
			{ id: "rect-1", canvasId: undefined },
			{ id: "canvas-1", canvasId: undefined },
			{ id: "rect-2", canvasId: "canvas-1" },
			{ id: "rect-3", canvasId: "canvas-1" },
			{ id: "canvas-2", canvasId: "canvas-1" },
			{ id: "rect-4", canvasId: "canvas-2" },
		]);
		expect(
			docOps.findObjects(doc, { inCanvas: "canvas-1" }).map(({ id }) => id),
		).toEqual(["rect-2", "rect-3", "canvas-2"]);
		expect(
			docOps.findObjects(doc, { inCanvas: "canvas-2" }).map(({ id }) => id),
		).toEqual(["rect-4"]);
	});

	it("finds the members of a group inside a canvas", () => {
		const doc = embeddedFile();
		const { groupId } = docOps.groupObjects(doc, ["rect-2", "rect-3"]);

		expect(
			docOps.findObjects(doc, { inGroup: groupId }).map(({ id }) => id),
		).toEqual(["rect-2", "rect-3"]);
		expect(docOps.getParentGroup(doc, "rect-2")).toBe(groupId);
	});

	it("collects the image sources of every document", () => {
		const doc = embeddedFile();
		doc.root.push({
			id: "image-1",
			type: "image",
			x: 0,
			y: 0,
			width: 9,
			height: 9,
			src: "outer.png",
		} as ObjectDoc);
		embeddedDocOf(doc).root.push({
			id: "image-2",
			type: "image",
			x: 0,
			y: 0,
			width: 9,
			height: 9,
			src: "inner.png",
		} as ObjectDoc);

		expect(collectDocImageSources(doc, definitions)).toEqual([
			"outer.png",
			"inner.png",
		]);
	});
});
