import { describe, expect, it } from "vitest";

import { resolveDocDefinitions } from "../../../definitions/resolveDocDefinitions";
import type { ObjectRecord } from "../../../model/objects/base/ObjectRecord";
import { getObjectBounds } from "../objectBounds";

describe("getObjectBounds", () => {
	it("measures a nested canvas by its frame, whatever its document holds", () => {
		const frame = {
			id: "c1",
			type: "canvas",
			x: 100,
			y: 80,
			width: 400,
			height: 260,
			doc: {
				version: 1,
				root: [
					{ id: "far", type: "rect", x: 5000, y: 5000, width: 10, height: 10 },
				],
			},
		} as ObjectRecord;

		expect(getObjectBounds(frame, resolveDocDefinitions(undefined))).toEqual({
			x: 100,
			y: 80,
			width: 400,
			height: 260,
		});
	});
});
