import type { Rect } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import { docOps, emptyDoc } from "./support/docFixtures";
import {
	DECLARED_BADGE_BOUNDS,
	declaredBoundsDefinition,
	unsizedPointDefinition,
} from "./support/pluginFixtures";
import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import { createDocOps } from "../createDocOps";
import { DocOperationError } from "../errors";

/** Three rects spread over x 0..500 and y 0..110. */
const threeRects = (): CanvasDoc => {
	const doc = emptyDoc();
	docOps.addObject(doc, "rect", { x: 0, y: 0, width: 100, height: 100 });
	docOps.addObject(doc, "rect", { x: 130, y: 40, width: 100, height: 60 });
	docOps.addObject(doc, "rect", { x: 400, y: 10, width: 100, height: 100 });
	return doc;
};

/** A rect pushed as the file states it, turned by `rotation` degrees when given. */
const pushRect = (
	doc: CanvasDoc,
	id: string,
	box: Rect,
	rotation?: number,
): void => {
	doc.root.push({
		id,
		type: "rect",
		...box,
		...(rotation === undefined ? {} : { rotation }),
	} as unknown as ObjectDoc);
};

/** A 160x60 rect at (100, 150) turned a quarter: on screen it covers x 150..210, y 100..260. */
const quarterTurnedRect = (): CanvasDoc => {
	const doc = emptyDoc();
	pushRect(doc, "turned", { x: 100, y: 150, width: 160, height: 60 }, 90);
	return doc;
};

/** Stored values a round trip through the frame's centre would put a float tail on. */
const STORED_BOX: Rect = {
	x: 48.8539,
	y: 20.1,
	width: 12.3457,
	height: 33.3333,
};

describe("getObjectBounds", () => {
	it("measures one object", () => {
		expect(docOps.getObjectBounds(threeRects(), "rect-2")).toEqual({
			x: 130,
			y: 40,
			width: 100,
			height: 60,
		});
	});

	it("measures a group from its children", () => {
		const doc = threeRects();
		const { groupId } = docOps.groupObjects(doc, ["rect-1", "rect-2"]);

		expect(docOps.getObjectBounds(doc, groupId)).toEqual({
			x: 0,
			y: 0,
			width: 230,
			height: 100,
		});
	});

	it("reports a quarter-turned rect by the box it occupies as drawn", () => {
		expect(docOps.getObjectBounds(quarterTurnedRect(), "turned")).toEqual({
			x: 150,
			y: 100,
			width: 60,
			height: 160,
		});
	});

	it("reports an eighth-turned rect by the box around its turned frame", () => {
		const doc = emptyDoc();
		pushRect(doc, "turned", { x: 0, y: 0, width: 100, height: 100 }, 45);

		const bounds = docOps.getObjectBounds(doc, "turned");

		const halfDiagonal = 50 * Math.SQRT2;
		expect(bounds?.x).toBeCloseTo(50 - halfDiagonal, 3);
		expect(bounds?.y).toBeCloseTo(50 - halfDiagonal, 3);
		expect(bounds?.width).toBeCloseTo(2 * halfDiagonal, 3);
		expect(bounds?.height).toBeCloseTo(2 * halfDiagonal, 3);
	});

	it("reports a turned ellipse by its frame's box, larger than its outline", () => {
		const doc = emptyDoc();
		doc.root.push({
			id: "oval",
			type: "ellipse",
			cx: 0,
			cy: 0,
			rx: 50,
			ry: 25,
			rotation: 45,
		} as unknown as ObjectDoc);

		const bounds = docOps.getObjectBounds(doc, "oval");

		expect(bounds?.width).toBeCloseTo(150 / Math.SQRT2, 3);
		expect(bounds?.height).toBeCloseTo(150 / Math.SQRT2, 3);
	});

	it("rounds the box it reports as the doc stores coordinates", () => {
		const doc = emptyDoc();
		pushRect(doc, "turned", { x: 0, y: 0, width: 100, height: 100 }, 45);

		const bounds = docOps.getObjectBounds(doc, "turned");

		expect(bounds?.width).toBe(141.4214);
	});

	it("reports a flipped rect by its stored box", () => {
		const doc = emptyDoc();
		doc.root.push({
			id: "flipped",
			type: "rect",
			...STORED_BOX,
			flipX: true,
			flipY: true,
		} as unknown as ObjectDoc);

		expect(docOps.getObjectBounds(doc, "flipped")).toEqual(STORED_BOX);
	});

	it("measures a group by its members' boxes as drawn", () => {
		const doc = quarterTurnedRect();
		docOps.addObject(doc, "rect", { x: 0, y: 0, width: 100, height: 100 });
		const { groupId } = docOps.groupObjects(doc, ["turned", "rect-1"]);

		expect(docOps.getObjectBounds(doc, groupId)).toEqual({
			x: 0,
			y: 0,
			width: 210,
			height: 260,
		});
	});

	it("returns null for a connector, which has no box of its own", () => {
		const doc = threeRects();
		const connectorId = docOps.connect(doc, {
			sourceId: "rect-1",
			targetId: "rect-3",
		});

		expect(docOps.getObjectBounds(doc, connectorId)).toBeNull();
	});

	it("throws DocOperationError for an id the doc does not hold", () => {
		expect(() => docOps.getObjectBounds(threeRects(), "nope")).toThrow(
			DocOperationError,
		);
	});
});

describe("bounds of a point-geometry shape", () => {
	/**
	 * A text as a file states it: the corner it is drawn from, its content, and
	 * nothing about its size.
	 *
	 * @param transform - Written onto the doc as it stands, so a rotation is in degrees
	 */
	const textDoc = (transform: Record<string, unknown> = {}): CanvasDoc => {
		const doc = emptyDoc();
		doc.root.push({
			id: "label",
			type: "text",
			x: 100,
			y: 200,
			text: "hello",
			...transform,
		} as unknown as ObjectDoc);
		return doc;
	};

	/** The box of the upright twin, which every case below is the same size as. */
	const uprightBounds = (): Rect => {
		const bounds = docOps.getObjectBounds(textDoc(), "label");
		expect(bounds).not.toBeNull();
		return bounds!;
	};

	it("measures an upright text from the corner it states", () => {
		expect(uprightBounds()).toMatchObject({ x: 100, y: 200 });
	});

	it("reports a quarter-turned text's box with its sides swapped", () => {
		const upright = uprightBounds();
		const rotated = docOps.getObjectBounds(textDoc({ rotation: 90 }), "label");

		expect(rotated?.width).toBeCloseTo(upright.height, 3);
		expect(rotated?.height).toBeCloseTo(upright.width, 3);
	});

	it("reports a quarter-turned text where it is drawn, the corner it states top-right", () => {
		const { height } = uprightBounds();

		const rotated = docOps.getObjectBounds(textDoc({ rotation: 90 }), "label");

		// A quarter turn draws the local top-left corner at the top-right of what
		// the text covers on screen.
		expect(rotated?.x).toBeCloseTo(100 - height, 3);
		expect(rotated?.y).toBeCloseTo(200, 3);
	});

	it("reads a flipped text's corner as the box's right edge", () => {
		const { width } = uprightBounds();

		const flipped = docOps.getObjectBounds(textDoc({ flipX: true }), "label");

		expect(flipped?.x).toBeCloseTo(100 - width, 6);
		expect(flipped?.y).toBeCloseTo(200, 6);
	});

	it("has no box for a type that declares none, nothing else stating one", () => {
		const pinDocOps = createDocOps({
			plugins: [{ id: "pin-plugin", objects: { pin: unsizedPointDefinition } }],
		});
		const doc = emptyDoc();
		doc.root.push({ id: "pin-1", type: "pin", x: 10, y: 20 } as ObjectDoc);

		expect(pinDocOps.getObjectBounds(doc, "pin-1")).toBeNull();
	});
});

describe("bounds of a type declaring its own box", () => {
	it("is measured by the declaration rather than by its geometry", () => {
		const badgeDocOps = createDocOps({
			plugins: [
				{ id: "badge-plugin", objects: { badge: declaredBoundsDefinition } },
			],
		});
		const doc = emptyDoc();
		doc.root.push({
			id: "badge-1",
			type: "badge",
			x: 10,
			y: 20,
			width: 100,
			height: 50,
		} as unknown as ObjectDoc);

		expect(badgeDocOps.getObjectBounds(doc, "badge-1")).toEqual(
			DECLARED_BADGE_BOUNDS,
		);
	});
});

describe("getCombinedBounds", () => {
	it("unions every object in the doc when no ids are given", () => {
		expect(docOps.getCombinedBounds(threeRects())).toEqual({
			x: 0,
			y: 0,
			width: 500,
			height: 110,
		});
	});

	it("measures only the ids that were given", () => {
		expect(docOps.getCombinedBounds(threeRects(), ["rect-2"])).toEqual({
			x: 130,
			y: 40,
			width: 100,
			height: 60,
		});
	});

	it("measures a group from its children", () => {
		const doc = threeRects();
		const { groupId } = docOps.groupObjects(doc, ["rect-1", "rect-2"]);

		expect(docOps.getCombinedBounds(doc, [groupId])).toEqual({
			x: 0,
			y: 0,
			width: 230,
			height: 100,
		});
	});

	it("unions the boxes turned objects occupy as drawn", () => {
		const doc = quarterTurnedRect();
		pushRect(doc, "other", { x: 300, y: 0, width: 50, height: 50 }, 90);

		expect(docOps.getCombinedBounds(doc)).toEqual({
			x: 150,
			y: 0,
			width: 200,
			height: 260,
		});
	});

	it("rounds the union once, after measuring", () => {
		const doc = emptyDoc();
		pushRect(doc, "left", { x: -100, y: 0, width: 100, height: 100 }, 45);
		pushRect(doc, "right", { x: 30.1, y: 0, width: 10.1, height: 10 });

		const bounds = docOps.getCombinedBounds(doc);

		// Rounding each box first gives 40.2 - -120.7107 = 160.91070000000002.
		expect(bounds?.x).toBe(-120.7107);
		expect(bounds?.width).toBe(160.9107);
	});

	it("returns null for an empty doc", () => {
		expect(docOps.getCombinedBounds(emptyDoc())).toBeNull();
	});

	it("returns null for a doc holding nothing but a connector", () => {
		const doc = threeRects();
		docOps.connect(doc, { sourceId: "rect-1", targetId: "rect-3" });
		// The connector is left dangling: bounds are read without validating the doc.
		doc.root = doc.root.filter((object) => object.type === "connector");

		expect(doc.root).toHaveLength(1);
		expect(docOps.getCombinedBounds(doc)).toBeNull();
	});

	it("returns null for a group with no children", () => {
		const doc = threeRects();
		const { groupId } = docOps.groupObjects(doc, ["rect-1", "rect-2"]);
		// Emptied by hand: no op leaves one behind (ops/README.md, "Groups").
		(doc.root[0] as unknown as { children: ObjectDoc[] }).children = [];

		expect(docOps.getCombinedBounds(doc, [groupId])).toBeNull();
	});

	it("throws DocOperationError for an id the doc does not hold", () => {
		expect(() =>
			docOps.getCombinedBounds(threeRects(), ["rect-1", "nope"]),
		).toThrow(DocOperationError);
	});
});
