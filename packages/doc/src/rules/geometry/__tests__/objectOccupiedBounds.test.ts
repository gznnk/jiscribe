import { describe, expect, it } from "vitest";

import { resolveDocDefinitions } from "../../../definitions/resolveDocDefinitions";
import type { ObjectRecord } from "../../../model/objects/base/ObjectRecord";
import { getObjectOccupiedBounds } from "../objectOccupiedBounds";

const definitions = resolveDocDefinitions(undefined);

// Stored values whose half-width round trip ((x + w / 2) - w / 2) leaves a float tail.
const STORED_BOX = { x: 48.8539, y: 20.1, width: 12.3457, height: 33.3333 };

const rectRecord = (transform: Record<string, unknown> = {}): ObjectRecord =>
	({ id: "r", type: "rect", ...STORED_BOX, ...transform }) as ObjectRecord;

describe("getObjectOccupiedBounds", () => {
	it("reads an unturned object's stored box back exactly", () => {
		expect(getObjectOccupiedBounds(rectRecord(), definitions)).toEqual(
			STORED_BOX,
		);
	});

	it("reads a half-turned or flipped object's stored box back exactly", () => {
		expect(
			getObjectOccupiedBounds(rectRecord({ rotation: 180 }), definitions),
		).toEqual(STORED_BOX);
		expect(
			getObjectOccupiedBounds(
				rectRecord({ flipX: true, flipY: true }),
				definitions,
			),
		).toEqual(STORED_BOX);
	});

	it("reads a group of unturned members back exactly", () => {
		const group = {
			id: "g",
			type: "group",
			rotation: 90,
			children: [rectRecord(), { ...rectRecord(), id: "r2", x: 100 }],
		} as unknown as ObjectRecord;

		expect(getObjectOccupiedBounds(group, definitions)).toEqual({
			...STORED_BOX,
			width: 100 + STORED_BOX.width - STORED_BOX.x,
		});
	});
});
