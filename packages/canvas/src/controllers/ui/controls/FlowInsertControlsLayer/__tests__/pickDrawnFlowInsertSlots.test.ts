import { describe, expect, it } from "vitest";

import { pickDrawnFlowInsertSlots } from "../pickDrawnFlowInsertSlots";

const everywhere = { top: -Infinity, bottom: Infinity };

const slotsAt = (...ys: number[]) => ys.map((y, index) => ({ index, y }));

describe("pickDrawnFlowInsertSlots", () => {
	it("keeps every place far enough apart", () => {
		const slots = slotsAt(0, 20, 40);
		expect(pickDrawnFlowInsertSlots(slots, 20, everywhere)).toEqual(slots);
	});

	it("leaves out a place too close below the last one kept", () => {
		expect(
			pickDrawnFlowInsertSlots(slotsAt(0, 5, 15, 25, 60), 20, everywhere),
		).toEqual([
			{ index: 0, y: 0 },
			{ index: 3, y: 25 },
			{ index: 4, y: 60 },
		]);
	});

	it("always keeps the last place, in place of the one kept before it when they collide", () => {
		expect(
			pickDrawnFlowInsertSlots(slotsAt(0, 30, 40), 20, everywhere),
		).toEqual([
			{ index: 0, y: 0 },
			{ index: 2, y: 40 },
		]);
		expect(pickDrawnFlowInsertSlots(slotsAt(0, 5), 20, everywhere)).toEqual([
			{ index: 1, y: 5 },
		]);
	});

	it("leaves out the places outside the visible range", () => {
		expect(
			pickDrawnFlowInsertSlots(slotsAt(0, 30, 60, 90), 20, {
				top: 30,
				bottom: 60,
			}),
		).toEqual([
			{ index: 1, y: 30 },
			{ index: 2, y: 60 },
		]);
	});

	it("gives nothing for no places", () => {
		expect(pickDrawnFlowInsertSlots([], 20, everywhere)).toEqual([]);
	});
});
