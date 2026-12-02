import {
	calcBoundingBox,
	convertBoundingBoxToRect,
	type Rect,
} from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import { resolveDocDefinitions } from "../../../definitions/resolveDocDefinitions";
import type { CanvasDoc } from "../../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../../model/objects/base/ObjectDoc";
import type { ObjectRecord } from "../../../model/objects/base/ObjectRecord";
import {
	docOps,
	emptyDoc,
	readObject,
	unknownObjectFields,
} from "../../../ops/__tests__/support/docFixtures";
import { calcObjectRotatedBounds } from "../calcObjectRotatedBounds";

const definitions = resolveDocDefinitions(undefined);

/** Box an object is stacked by, failing the test when it has none. */
const boxOf = (doc: CanvasDoc, id: string): Rect => {
	const box = calcObjectRotatedBounds(
		readObject(doc, id) as ObjectDoc,
		definitions,
	);
	expect(box, `${id} should have a box`).not.toBeNull();
	return box as Rect;
};

describe("calcObjectRotatedBounds", () => {
	it("is the box around the turned frame, as calcBoundingBox gives it", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", {
			x: 10,
			y: 20,
			width: 100,
			height: 40,
			rotation: 30,
		});

		expect(boxOf(doc, "rect-1")).toEqual(
			convertBoundingBoxToRect(
				calcBoundingBox({
					cx: 60,
					cy: 40,
					width: 100,
					height: 40,
					rotation: 30,
					scaleX: 1,
					scaleY: 1,
				}),
			),
		);
	});

	it("is the union of what a group holds, each turned, the group's own turn not applied again", () => {
		const doc = emptyDoc();
		docOps.addObjects(doc, [
			{ type: "rect", x: 0, y: 0, width: 100, height: 40, rotation: 90 },
			{ type: "rect", x: 200, y: 0, width: 10, height: 10 },
		]);
		const { groupId } = docOps.groupObjects(doc, ["rect-1", "rect-2"]);
		(readObject(doc, groupId) as ObjectRecord).rotation = 45;

		const turned = boxOf(doc, "rect-1");
		expect(boxOf(doc, groupId)).toEqual({
			x: turned.x,
			y: turned.y,
			width: 210 - turned.x,
			height: turned.height,
		});
	});

	it("is a flow's own box, read off its fields, whatever it holds", () => {
		const flow = {
			id: "flow-1",
			type: "flow",
			x: 10,
			y: 20,
			width: 300,
			height: 500,
			children: [
				{ id: "r", type: "rect", x: 0, y: 0, width: 900, height: 900 },
			],
		} as unknown as ObjectDoc;

		expect(calcObjectRotatedBounds(flow, definitions)).toEqual({
			x: 10,
			y: 20,
			width: 300,
			height: 500,
		});
	});

	it("is null for a connector", () => {
		const doc = emptyDoc();
		docOps.addObjects(doc, [
			{ type: "rect", x: 0, y: 0, width: 10, height: 10 },
			{ type: "rect", x: 100, y: 0, width: 10, height: 10 },
		]);
		const connectorId = docOps.connect(doc, {
			sourceId: "rect-1",
			targetId: "rect-2",
		});

		expect(
			calcObjectRotatedBounds(
				readObject(doc, connectorId) as ObjectDoc,
				definitions,
			),
		).toBeNull();
	});

	it("is null for a type the definitions do not know", () => {
		expect(
			calcObjectRotatedBounds(
				unknownObjectFields("hexagram-1") as ObjectDoc,
				definitions,
			),
		).toBeNull();
	});
});
