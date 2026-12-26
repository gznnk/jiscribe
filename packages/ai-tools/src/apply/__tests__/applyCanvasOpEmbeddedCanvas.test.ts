import { createDocOps, type CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import type { AiDocOp } from "../../canvasOps";
import { createCanvasToolSet } from "../../canvasToolSet";
import { applyCanvasOp } from "../applyCanvasOp";
import { createCanvasOpHistory } from "../canvasOpHistory";
import type { AiDocBridge } from "../docBridge";

const docOps = createDocOps();

const builtinToolSet = createCanvasToolSet(null, []);

/**
 * Applies ops one after another on a document holding `rect-1` on the main
 * canvas and `canvas-1` beside it, with `rect-2` and `rect-3` inside it
 */
const createEmbeddedApplier = () => {
	let doc: CanvasDoc = { version: 1, root: [] };
	const bridge: AiDocBridge = {
		getDoc: () => doc,
		replaceDoc: (nextDoc) => {
			doc = nextDoc;
		},
	};
	const history = createCanvasOpHistory();
	const apply = (op: AiDocOp) =>
		applyCanvasOp(op, bridge, history, docOps, builtinToolSet);
	apply({
		kind: "addObjects",
		objects: [
			{ type: "rect", x: 0, y: 0, width: 100, height: 100 },
			{ type: "canvas", x: 200, y: 0, width: 400, height: 300 },
		],
	});
	apply({
		kind: "addObjects",
		parentCanvasId: "canvas-1",
		objects: [
			{ type: "rect", x: 0, y: 0, width: 100, height: 100 },
			{ type: "rect", x: 300, y: 0, width: 100, height: 100 },
		],
	});
	return { apply, readDoc: () => doc };
};

/** The ids at the root of the embedded document `canvas-1` holds */
const embeddedRootIds = (doc: CanvasDoc): string[] =>
	(
		doc.root.find(({ id }) => id === "canvas-1") as unknown as {
			doc: CanvasDoc;
		}
	).doc.root.map(({ id }) => id);

describe("applyCanvasOp on a file with an embedded canvas", () => {
	it("adds inside the canvas parentCanvasId names, saying so", () => {
		const { apply, readDoc } = createEmbeddedApplier();

		const result = apply({
			kind: "addObjects",
			parentCanvasId: "canvas-1",
			objects: [{ type: "ellipse", x: 0, y: 200 }],
		});

		expect(result).toMatchObject({
			ok: true,
			text: 'added 1 objects in canvas "canvas-1" (in its own coordinates): ellipse "ellipse-1"',
		});
		expect(embeddedRootIds(readDoc())).toEqual([
			"rect-2",
			"rect-3",
			"ellipse-1",
		]);
	});

	it("adds into a group inside a canvas without parentCanvasId", () => {
		const { apply, readDoc } = createEmbeddedApplier();
		apply({ kind: "groupObjects", ids: ["rect-2", "rect-3"] });

		const result = apply({
			kind: "addObjects",
			parentGroupId: "group-1",
			objects: [{ type: "rect", x: 0, y: 200 }],
		});

		expect(result.ok).toBe(true);
		expect(docOps.getGroupMembers(readDoc(), "group-1")).toEqual([
			"rect-2",
			"rect-3",
			"rect-4",
		]);
	});

	it("refuses parentCanvasId with a group outside that canvas, changing nothing", () => {
		const { apply, readDoc } = createEmbeddedApplier();
		apply({
			kind: "addObjects",
			objects: [{ type: "rect", x: 0, y: 400 }],
		});
		apply({ kind: "groupObjects", ids: ["rect-1", "rect-4"] });
		const before = readDoc();

		const result = apply({
			kind: "addObjects",
			parentCanvasId: "canvas-1",
			parentGroupId: "group-1",
			objects: [{ type: "rect", x: 0, y: 200 }],
		});

		expect(result).toEqual({
			ok: false,
			text: 'parentGroupId "group-1" sits on the main canvas, not inside canvas "canvas-1": give a group inside that canvas, or only one of the two',
		});
		expect(readDoc()).toBe(before);
	});

	it("groups what it adds inside the canvas parentCanvasId names", () => {
		const { apply, readDoc } = createEmbeddedApplier();

		const result = apply({
			kind: "addObjects",
			parentCanvasId: "canvas-1",
			groupNewObjects: true,
			objects: [
				{ type: "rect", x: 0, y: 200 },
				{ type: "rect", x: 200, y: 200 },
			],
		});

		expect(result.createdIds).toEqual(["rect-4", "rect-5", "group-1"]);
		expect(embeddedRootIds(readDoc())).toEqual(["rect-2", "rect-3", "group-1"]);
	});

	it("reports ids from two canvases as a tool error, changing nothing", () => {
		const { apply, readDoc } = createEmbeddedApplier();
		const before = readDoc();

		const result = apply({ kind: "deleteObjects", ids: ["rect-1", "rect-2"] });

		expect(result).toEqual({
			ok: false,
			text: "rect-1, rect-2 sit in different canvases: name objects of one canvas at a time (rect-1 on the main canvas; rect-2 in canvas canvas-1)",
		});
		expect(readDoc()).toBe(before);
	});

	it("adds a canvas inside a canvas and an object inside that", () => {
		const { apply, readDoc } = createEmbeddedApplier();

		expect(
			apply({
				kind: "addObjects",
				parentCanvasId: "canvas-1",
				objects: [{ type: "canvas", x: 0, y: 200 }],
			}),
		).toMatchObject({ ok: true });
		expect(
			apply({
				kind: "addObjects",
				parentCanvasId: "canvas-2",
				objects: [{ type: "ellipse", x: 0, y: 0 }],
			}),
		).toMatchObject({
			ok: true,
			text: 'added 1 objects in canvas "canvas-2" (in its own coordinates): ellipse "ellipse-1"',
		});
		expect(embeddedRootIds(readDoc())).toEqual([
			"rect-2",
			"rect-3",
			"canvas-2",
		]);
	});

	it("lists the embedded objects after their canvas, saying whose coordinates they are in", () => {
		const { apply } = createEmbeddedApplier();

		const result = apply({ kind: "listObjects" });

		expect(result.text).toContain(
			"each canvas object by the objects inside it (their canvasId; an object inside a canvas object sits in that canvas's own document",
		);
		expect(result.text).toContain('"id":"rect-2","type":"rect"');
		expect(result.text).toContain('"canvasId":"canvas-1"');
	});

	it("routes and measures the canvas canvasId names", () => {
		const { apply } = createEmbeddedApplier();
		apply({
			kind: "connectMany",
			entries: [
				{
					sourceId: "rect-2",
					targetId: "rect-3",
					sourceAnchor: "bottomCenter",
					targetAnchor: "bottomCenter",
				},
			],
		});

		expect(apply({ kind: "routeConnectors" }).text).toBe("redrew no connector");
		expect(apply({ kind: "routeConnectors", canvasId: "canvas-1" }).text).toBe(
			'redrew "connector-1"',
		);
		expect(
			apply({ kind: "getCombinedBounds", canvasId: "canvas-1" }).text,
		).toBe(
			'the whole drawing inside canvas "canvas-1" occupies (0, 0) 400 x 100 px, so the right edge is x 400 and the bottom edge y 100, in that canvas\'s own coordinates',
		);
	});

	it("connects a hanging end inside the canvas connect_many names", () => {
		const { apply, readDoc } = createEmbeddedApplier();

		const result = apply({
			kind: "connectMany",
			canvasId: "canvas-1",
			entries: [{ sourceId: "rect-2", targetPoint: { x: 50, y: 250 } }],
		});

		expect(result.ok).toBe(true);
		expect(embeddedRootIds(readDoc())).toContain("connector-1");
	});

	it("declares an embedded canvas's padding and refuses open there", () => {
		const { apply } = createEmbeddedApplier();

		expect(
			apply({
				kind: "setDocumentView",
				canvasId: "canvas-1",
				padding: { top: 20 },
			}).text,
		).toBe(
			'the document of canvas "canvas-1" now declares padding top 20 / right 0 / bottom 0 / left 0 px',
		);
		expect(
			apply({ kind: "setDocumentView", canvasId: "canvas-1", open: "fit-all" }),
		).toMatchObject({ ok: false, text: expect.stringMatching(/padding only/) });
	});

	it("paints and names an embedded canvas's own document", () => {
		const { apply, readDoc } = createEmbeddedApplier();

		expect(
			apply({ kind: "setBackground", canvasId: "canvas-1", color: "#eee" })
				.text,
		).toBe('painted the background of canvas "canvas-1" #eee');
		expect(
			apply({ kind: "setMeta", canvasId: "canvas-1", name: "Inner" }).text,
		).toBe('the document of canvas "canvas-1" is now named "Inner"');
		expect(readDoc().background).toBeUndefined();
	});

	it("takes back an inner edit with undo, the embedded document intact", () => {
		const { apply, readDoc } = createEmbeddedApplier();
		const before = structuredClone(readDoc());

		apply({ kind: "setPositions", entries: [{ id: "rect-2", x: 50, y: 60 }] });
		expect(apply({ kind: "undo" }).ok).toBe(true);

		expect(readDoc()).toEqual(before);
	});
});
