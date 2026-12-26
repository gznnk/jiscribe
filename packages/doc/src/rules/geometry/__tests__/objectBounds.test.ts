import type { Rect } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import { resolveDocDefinitions } from "../../../definitions/resolveDocDefinitions";
import type { ObjectRecord } from "../../../model/objects/base/ObjectRecord";
import { OVER_ARGUMENT_LIMIT } from "../../../ops/__tests__/support/overArgumentLimit";
import { getObjectBounds, unionBounds } from "../objectBounds";

describe("getObjectBounds", () => {
	it("measures an embedded canvas by its frame, whatever its document holds", () => {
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

describe("unionBounds", () => {
	it("encloses every box", () => {
		expect(
			unionBounds([
				{ x: 10, y: -5, width: 20, height: 10 },
				{ x: -30, y: 0, width: 5, height: 40 },
			]),
		).toEqual({ x: -30, y: -5, width: 60, height: 45 });
	});

	it("returns null for no boxes", () => {
		expect(unionBounds([])).toBeNull();
	});

	it("carries a NaN through on the axis it is on", () => {
		expect(
			unionBounds([
				{ x: 0, y: 0, width: 10, height: 10 },
				{ x: NaN, y: 5, width: 10, height: 10 },
				{ x: 20, y: 0, width: 10, height: 10 },
			]),
		).toEqual({ x: NaN, y: 0, width: NaN, height: 15 });
	});

	it("encloses more boxes than a call can take as arguments", () => {
		const boxes: Rect[] = [];
		for (let index = 0; index < OVER_ARGUMENT_LIMIT; index += 1) {
			boxes.push({ x: index, y: -index, width: 1, height: 1 });
		}

		expect(unionBounds(boxes)).toEqual({
			x: 0,
			y: 1 - OVER_ARGUMENT_LIMIT,
			width: OVER_ARGUMENT_LIMIT,
			height: OVER_ARGUMENT_LIMIT,
		});
	});
});
