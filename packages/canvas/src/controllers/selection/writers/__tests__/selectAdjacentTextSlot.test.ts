import { describe, expect, it } from "vitest";

import { TEXT_SLOT_PART_KIND } from "../../../../rendering/objects/registry/ObjectPartKindRegistry";
import type { CanvasControllerState } from "../../../CanvasTypes";
import { createTextSlotPartRegistry } from "../../../parts/kinds/__tests__/support/textSlotPartRegistry";
import { selectionOf } from "../../__tests__/support/selectionOf";
import {
	getTextSlotCycle,
	selectAdjacentTextSlot,
} from "../selectAdjacentTextSlot";

/** Slot order is the key order of `text`: name → attributes → operations. */
const recordObject = {
	id: "rec-1",
	type: "record",
	features: { text: "slots" },
	text: {
		name: { text: "User" },
		attributes: { text: [] },
		operations: { text: [] },
	},
};

const baseState = (
	overrides: Partial<CanvasControllerState>,
): CanvasControllerState =>
	({
		mode: { kind: "normal" },
		objects: { "rec-1": recordObject },
		selection: selectionOf(["rec-1"]),
		drag: null,
		...overrides,
	}) as unknown as CanvasControllerState;

/** Every range a Tab step writes is collapsed, so one id names the whole selection. */
const selectedSlotId = (state: CanvasControllerState): string | undefined =>
	state.selection.part?.ranges[0].anchorId;

/** The registry a canvas holds once "record" and "rect" have been applied. */
const objectPartKind = createTextSlotPartRegistry("record", "rect");

describe("getTextSlotCycle", () => {
	it("returns the sole selected object and its slot order when it lists several slots", () => {
		const cycle = getTextSlotCycle(baseState({}), objectPartKind);
		expect(cycle?.target.id).toBe("rec-1");
		expect(cycle?.textSlotIds).toEqual(["name", "attributes", "operations"]);
	});

	it("returns null for a multiple selection", () => {
		expect(
			getTextSlotCycle(
				baseState({ selection: selectionOf(["rec-1", "rec-2"]) }),
				objectPartKind,
			),
		).toBeNull();
	});

	it("returns null when nothing is selected", () => {
		expect(
			getTextSlotCycle(
				baseState({ selection: selectionOf([]) }),
				objectPartKind,
			),
		).toBeNull();
	});

	it("returns null for a shape whose text is a single body, its one slot having nowhere to step to", () => {
		const state = baseState({
			objects: {
				"rect-1": {
					id: "rect-1",
					type: "rect",
					features: { text: "body" },
					text: { body: { text: "hello" } },
				},
			} as never,
			selection: selectionOf(["rect-1"], {
				kind: TEXT_SLOT_PART_KIND,
				ranges: [{ anchorId: "body", focusId: "body" }],
			}),
		});
		expect(getTextSlotCycle(state, objectPartKind)).toBeNull();
		expect(selectAdjacentTextSlot(state, 1, objectPartKind)).toBe(state);
	});

	it("returns null during a drag", () => {
		expect(
			getTextSlotCycle(
				baseState({
					drag: {
						kind: "inert",
						foo: 1,
						snapFeedback: null,
						axisLockFeedback: null,
						edgeScrollEnabled: false,
					} as never,
				}),
				objectPartKind,
			),
		).toBeNull();
	});
});

describe("selectAdjacentTextSlot", () => {
	it("enters at the first slot going forward and the last going backward", () => {
		expect(
			selectedSlotId(selectAdjacentTextSlot(baseState({}), 1, objectPartKind)),
		).toBe("name");
		expect(
			selectedSlotId(selectAdjacentTextSlot(baseState({}), -1, objectPartKind)),
		).toBe("operations");
	});

	it("walks the slots in key order", () => {
		const first = selectAdjacentTextSlot(baseState({}), 1, objectPartKind);
		const second = selectAdjacentTextSlot(first, 1, objectPartKind);
		const third = selectAdjacentTextSlot(second, 1, objectPartKind);
		expect([first, second, third].map(selectedSlotId)).toEqual([
			"name",
			"attributes",
			"operations",
		]);
	});

	it("wraps around at either end", () => {
		const atLast = baseState({
			selection: selectionOf(["rec-1"], {
				kind: TEXT_SLOT_PART_KIND,
				ranges: [{ anchorId: "operations", focusId: "operations" }],
			}),
		});
		expect(
			selectedSlotId(selectAdjacentTextSlot(atLast, 1, objectPartKind)),
		).toBe("name");

		const atFirst = baseState({
			selection: selectionOf(["rec-1"], {
				kind: TEXT_SLOT_PART_KIND,
				ranges: [{ anchorId: "name", focusId: "name" }],
			}),
		});
		expect(
			selectedSlotId(selectAdjacentTextSlot(atFirst, -1, objectPartKind)),
		).toBe("operations");
	});

	it("collapses a range and steps off the end it is travelling towards", () => {
		const rangeOf = (anchorId: string, focusId: string) =>
			baseState({
				selection: selectionOf(["rec-1"], {
					kind: TEXT_SLOT_PART_KIND,
					ranges: [{ anchorId, focusId }],
				}),
			});
		// Forward leaves from the last of the range, backward from the first.
		expect(
			selectedSlotId(
				selectAdjacentTextSlot(
					rangeOf("name", "attributes"),
					1,
					objectPartKind,
				),
			),
		).toBe("operations");
		expect(
			selectedSlotId(
				selectAdjacentTextSlot(
					rangeOf("operations", "attributes"),
					-1,
					objectPartKind,
				),
			),
		).toBe("name");
	});

	it("leaves several ranges from their end in slot order, not in pick order", () => {
		const picked = baseState({
			selection: selectionOf(["rec-1"], {
				kind: TEXT_SLOT_PART_KIND,
				ranges: [
					{ anchorId: "attributes", focusId: "attributes" },
					{ anchorId: "name", focusId: "name" },
				],
			}),
		});
		expect(
			selectedSlotId(selectAdjacentTextSlot(picked, 1, objectPartKind)),
		).toBe("operations");
		expect(
			selectedSlotId(selectAdjacentTextSlot(picked, -1, objectPartKind)),
		).toBe("operations");
	});

	it("refuses a text-holding type no slot kind is registered for", () => {
		expect(() =>
			selectAdjacentTextSlot(baseState({}), 1, createTextSlotPartRegistry()),
		).toThrow(/no "textSlot" part kind is registered for "record"/);
	});

	it("closes an open ObjectMenu submenu, which no longer acts on the slot walked away from", () => {
		const state = baseState({ objectMenuOpenId: "alignment" });
		expect(
			selectAdjacentTextSlot(state, 1, objectPartKind).objectMenuOpenId,
		).toBeNull();
	});

	it("leaves a state whose selection does not qualify untouched", () => {
		const state = baseState({ selection: selectionOf([]) });
		expect(selectAdjacentTextSlot(state, 1, objectPartKind)).toBe(state);
	});

	it("leaves an object that declares no slot at all untouched", () => {
		const state = baseState({
			objects: {
				"rec-1": { ...recordObject, text: {} },
			} as never,
		});
		expect(selectAdjacentTextSlot(state, 1, objectPartKind)).toBe(state);
	});
});
