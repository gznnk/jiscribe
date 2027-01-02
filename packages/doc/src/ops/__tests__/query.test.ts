import { describe, expect, it } from "vitest";

import {
	docOps,
	docWithUnknownObject,
	emptyDoc,
	readObject,
	twoConnectedRects,
	twoRects,
	unknownObjectFields,
} from "./support/docFixtures";
import { cardDefinition } from "./support/pluginFixtures";
import { resolveDocDefinitions } from "../../definitions/resolveDocDefinitions";
import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import { presetDefinitionsWithColumn } from "../../rules/tree/__tests__/support/columnDefinition";
import { createDocOps } from "../createDocOps";
import { DocOperationError } from "../errors";
import { collectDocImageSources, type ObjectFilter } from "../query";

const slotOps = createDocOps({
	plugins: [{ id: "slot-plugin", objects: { "slot-card": cardDefinition } }],
});

/** A 160x60 rect at (100, 150) turned a quarter: on screen it covers x 150..210, y 100..260. */
const quarterTurnedRectDoc = (): CanvasDoc => {
	const doc = emptyDoc();
	doc.root.push({
		id: "turned",
		type: "rect",
		x: 100,
		y: 150,
		width: 160,
		height: 60,
		rotation: 90,
	} as unknown as ObjectDoc);
	return doc;
};

describe("getObject", () => {
	it("returns the document's own object, not a copy of it", () => {
		const doc = twoRects();

		expect(docOps.getObject(doc, "rect-1")).toBe(readObject(doc, "rect-1"));
	});

	it("reads an object out of a group", () => {
		const doc = twoRects();
		docOps.groupObjects(doc, ["rect-1", "rect-2"]);

		expect(docOps.getObject(doc, "rect-2").id).toBe("rect-2");
	});

	it("throws DocOperationError for an id the doc does not hold", () => {
		expect(() => docOps.getObject(twoRects(), "nope")).toThrow(
			DocOperationError,
		);
	});

	it("reads an object out of a type other than the group by its declaration alone", () => {
		const doc = {
			version: 1,
			root: [
				{
					id: "col",
					type: "column",
					children: [{ id: "a", type: "rect" }],
				},
			],
		} as unknown as CanvasDoc;
		const opsWith = (declared: boolean) =>
			createDocOps({
				presetDefinitions: presetDefinitionsWithColumn(declared),
			});

		expect(opsWith(true).getObject(doc, "a").id).toBe("a");
		expect(() => opsWith(false).getObject(doc, "a")).toThrow(
			"object not found: a",
		);
	});
});

describe("listObjects", () => {
	it("summarizes every object in drawing order", () => {
		const doc = twoRects();
		docOps.setText(doc, "rect-1", "Start");

		expect(docOps.listObjects(doc)).toEqual([
			{
				id: "rect-1",
				type: "rect",
				bounds: { x: 0, y: 0, width: 100, height: 100 },
				parentId: null,
				text: "Start",
			},
			{
				id: "rect-2",
				type: "rect",
				bounds: { x: 300, y: 0, width: 100, height: 100 },
				parentId: null,
				text: "",
			},
		]);
	});

	it("lists a group's children flat, right after the group itself", () => {
		const doc = twoRects();
		const { groupId } = docOps.groupObjects(doc, ["rect-1", "rect-2"]);

		expect(
			docOps.listObjects(doc).map(({ id, parentId }) => ({
				id,
				parentId,
			})),
		).toEqual([
			{ id: groupId, parentId: null },
			{ id: "rect-1", parentId: groupId },
			{ id: "rect-2", parentId: groupId },
		]);
	});

	it("reports a group's own box and no text at all", () => {
		const doc = twoRects();
		const { groupId } = docOps.groupObjects(doc, ["rect-1", "rect-2"]);

		expect(docOps.listObjects(doc)[0]).toEqual({
			id: groupId,
			type: "group",
			bounds: { x: 0, y: 0, width: 400, height: 100 },
			parentId: null,
			text: null,
		});
	});

	it("reports a connector's label, and that it has no box", () => {
		const doc = twoConnectedRects();
		docOps.setText(doc, "connector-1", "on failure");

		expect(docOps.listObjects(doc)[2]).toMatchObject({
			id: "connector-1",
			bounds: null,
			text: "on failure",
		});
	});

	it("joins every slot of a keyed type", () => {
		const doc: CanvasDoc = {
			version: 1,
			root: [
				{
					id: "card-1",
					type: "slot-card",
					x: 0,
					y: 0,
					width: 180,
					height: 90,
					text: {
						name: { text: "User" },
						attributes: { text: ["id", "email"] },
					},
				} as unknown as ObjectDoc,
			],
		};

		expect(slotOps.listObjects(doc)[0].text).toBe("User\nid\nemail");
	});

	it("drops the styling of a body styled in parts", () => {
		const doc = twoRects();
		readObject(doc, "rect-1").text = [
			{ text: "Payment " },
			{ text: "failed", fontWeight: "bold" },
		];

		expect(docOps.listObjects(doc)[0].text).toBe("Payment failed");
	});

	it("reports a turned object's box as drawn", () => {
		expect(docOps.listObjects(quarterTurnedRectDoc())[0].bounds).toEqual({
			x: 150,
			y: 100,
			width: 60,
			height: 160,
		});
	});

	it("is empty for an empty doc", () => {
		expect(docOps.listObjects(emptyDoc())).toEqual([]);
	});
});

describe("findObjects", () => {
	/** Two rects and the connector joining them, the rects labelled. */
	const labelledDoc = (): CanvasDoc => {
		const doc = twoConnectedRects();
		docOps.setText(doc, "rect-1", "Start");
		docOps.setText(doc, "rect-2", "Restart");
		return doc;
	};

	const foundIds = (doc: CanvasDoc, filter: ObjectFilter) =>
		docOps.findObjects(doc, filter).map(({ id }) => id);

	it("keeps everything when no condition is given", () => {
		const doc = labelledDoc();

		expect(docOps.findObjects(doc, {})).toEqual(docOps.listObjects(doc));
	});

	it("keeps one type, or any of several", () => {
		const doc = labelledDoc();

		expect(foundIds(doc, { type: "connector" })).toEqual(["connector-1"]);
		expect(foundIds(doc, { type: ["rect", "connector"] })).toEqual([
			"rect-1",
			"rect-2",
			"connector-1",
		]);
	});

	it("matches text case-insensitively, anywhere in it", () => {
		const doc = labelledDoc();

		expect(foundIds(doc, { text: "start" })).toEqual(["rect-1", "rect-2"]);
		expect(foundIds(doc, { text: "Re" })).toEqual(["rect-2"]);
	});

	it("keeps only what sits entirely inside the rect", () => {
		const doc = labelledDoc();

		// rect-1 is inside, rect-2 straddles the right edge, and the connector has no box.
		expect(
			foundIds(doc, { within: { x: -10, y: -10, width: 360, height: 120 } }),
		).toEqual(["rect-1"]);
		// The edges themselves count as inside.
		expect(
			foundIds(doc, { within: { x: 0, y: 0, width: 400, height: 100 } }),
		).toEqual(["rect-1", "rect-2"]);
	});

	it("tests a turned object's box as drawn against the rect", () => {
		const doc = quarterTurnedRectDoc();

		expect(
			foundIds(doc, { within: { x: 150, y: 100, width: 60, height: 160 } }),
		).toEqual(["turned"]);
		expect(
			foundIds(doc, { within: { x: 100, y: 150, width: 160, height: 60 } }),
		).toEqual([]);
	});

	it("tests the rounded box it reports against the rect", () => {
		const doc = emptyDoc();
		doc.root.push({
			id: "turned",
			type: "rect",
			// Its box as drawn starts at x -20.710648, reported rounded up to -20.7106.
			x: 0.00003,
			y: 0,
			width: 100,
			height: 100,
			rotation: 45,
		} as unknown as ObjectDoc);
		const [{ bounds }] = docOps.listObjects(doc);
		expect(bounds?.x).toBe(-20.7106);

		expect(foundIds(doc, { within: bounds! })).toEqual(["turned"]);
	});

	it("keeps a group's direct children, leaving its grandchildren to it", () => {
		const doc = twoRects();
		docOps.addObject(doc, "rect", { x: 600, y: 0, width: 100, height: 100 });
		const { groupId: innerId } = docOps.groupObjects(doc, ["rect-1", "rect-2"]);
		const { groupId: outerId } = docOps.groupObjects(doc, [innerId, "rect-3"]);

		expect(foundIds(doc, { inGroup: outerId })).toEqual([innerId, "rect-3"]);
		expect(foundIds(doc, { inGroup: innerId })).toEqual(["rect-1", "rect-2"]);
	});

	it("narrows on every condition given at once", () => {
		const doc = labelledDoc();

		expect(
			foundIds(doc, {
				type: "rect",
				text: "start",
				within: { x: 0, y: 0, width: 100, height: 100 },
			}),
		).toEqual(["rect-1"]);
	});

	it("is empty when nothing matches", () => {
		expect(foundIds(labelledDoc(), { text: "missing" })).toEqual([]);
	});

	it("throws DocOperationError when inGroup names an id the doc does not hold", () => {
		expect(() =>
			docOps.findObjects(labelledDoc(), { inGroup: "nope" }),
		).toThrow(DocOperationError);
	});

	it("throws DocOperationError when inGroup names an id that is not a group", () => {
		const doc = labelledDoc();

		expect(() => docOps.findObjects(doc, { inGroup: "rect-1" })).toThrow(
			DocOperationError,
		);
	});
});

describe("an object of a type this instance does not know", () => {
	it("is listed in its place, flagged, with the box its frame fields state", () => {
		const doc = docWithUnknownObject();

		expect(docOps.listObjects(doc).map(({ id }) => id)).toEqual([
			"rect-1",
			"hexagram-1",
			"rect-2",
			"connector-1",
			"connector-2",
		]);
		expect(
			docOps.listObjects(doc).find(({ id }) => id === "hexagram-1"),
		).toEqual({
			id: "hexagram-1",
			type: "hexagram",
			bounds: { x: 500, y: 40, width: 80, height: 60 },
			parentId: null,
			text: null,
			unknownType: true,
		});
	});

	it("reports the box its frame fields state rounded as a known type's is", () => {
		const doc = emptyDoc();
		const unroundedObject = {
			...unknownObjectFields("hexagram-1"),
			x: 0.123456,
		};
		doc.root.push(unroundedObject);

		expect(docOps.listObjects(doc)[0].bounds?.x).toBe(0.1235);
	});

	it("reports no box when its frame fields are not all numbers, and nothing it holds", () => {
		const doc = emptyDoc();
		const unmeasurableObject = {
			...unknownObjectFields("hexagram-1"),
			width: "wide",
		};
		doc.root.push(unmeasurableObject);

		expect(docOps.listObjects(doc)).toEqual([
			{
				id: "hexagram-1",
				type: "hexagram",
				bounds: null,
				parentId: null,
				text: null,
				unknownType: true,
			},
		]);
	});

	it("is found by its type and read back as written", () => {
		const doc = docWithUnknownObject();

		expect(
			docOps.findObjects(doc, { type: "hexagram" }).map(({ id }) => id),
		).toEqual(["hexagram-1"]);
		expect(docOps.getObject(doc, "hexagram-1")).toEqual(
			unknownObjectFields("hexagram-1"),
		);
	});

	it("names a group holding it as its parent", () => {
		const doc = docWithUnknownObject();
		const { groupId } = docOps.groupObjects(doc, ["rect-1", "hexagram-1"]);

		expect(docOps.getParentGroup(doc, "hexagram-1")).toBe(groupId);
		expect(
			docOps.listObjects(doc).find(({ id }) => id === "hexagram-1")?.parentId,
		).toBe(groupId);
	});
});

describe("collectDocImageSources", () => {
	const definitions = resolveDocDefinitions(undefined);
	const docWithRoot = (root: unknown[]): CanvasDoc =>
		({ version: 1, root }) as unknown as CanvasDoc;

	const imageAt = (id: string, src: string) => ({
		id,
		type: "image",
		x: 0,
		y: 0,
		width: 10,
		height: 10,
		src,
	});

	it("lists each src once, in drawing order, descending into groups", () => {
		const doc = docWithRoot([
			imageAt("a", "a.png"),
			{ id: "r", type: "rect", x: 0, y: 0, width: 10, height: 10 },
			{
				id: "g",
				type: "group",
				children: [imageAt("b", "b.png"), imageAt("a2", "a.png")],
			},
		]);

		expect(collectDocImageSources(doc, definitions)).toEqual([
			"a.png",
			"b.png",
		]);
	});

	it("returns an empty list for a document that draws no image", () => {
		expect(collectDocImageSources(docWithRoot([]), definitions)).toEqual([]);
		expect(
			collectDocImageSources(
				docWithRoot([
					{ id: "r", type: "rect", x: 0, y: 0, width: 1, height: 1 },
				]),
				definitions,
			),
		).toEqual([]);
	});
});
