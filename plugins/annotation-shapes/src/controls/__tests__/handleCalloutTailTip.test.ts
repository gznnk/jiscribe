import type {
	SelectionControlContext,
	SelectionControlEvent,
	SelectionControlResult,
} from "@jiscribe/canvas-sdk";
import type { Point } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import type { CalloutState } from "../../state/callout/CalloutState";
import { handleCalloutTailTip } from "../handleCalloutTailTip";

/** Callout of 200x160 centered at (100, 100): edges x=[0,200], y=[20,180]. */
const makeCallout = (overrides: Partial<CalloutState> = {}): CalloutState =>
	({
		id: "callout-1",
		type: "callout",
		cx: 100,
		cy: 100,
		width: 200,
		height: 160,
		rotation: 0,
		scaleX: 1,
		scaleY: 1,
		...overrides,
	}) as unknown as CalloutState;

const makeContext = (
	callout: CalloutState,
): SelectionControlContext<CalloutState> => ({
	object: callout,
	startObject: callout,
	selectedPart: null,
});

const makeEvent = (
	last: Point,
	type: "drag" | "dragEnd" = "drag",
): SelectionControlEvent => ({
	type,
	start: { x: 0, y: 0 },
	last,
	delta: { x: 0, y: 0 },
	mods: { shift: false, alt: false, ctrl: false, meta: false },
});

/** The object the handler put in its result, or null for none. */
const objectOf = (
	result: SelectionControlResult<CalloutState> | null,
): CalloutState | null => result?.object ?? null;

describe("handleCalloutTailTip", () => {
	it("derives side=right and the edge projection from a rightward drag", () => {
		const next = objectOf(
			handleCalloutTailTip(
				makeContext(makeCallout()),
				makeEvent({ x: 190, y: 100 }),
			),
		);
		expect(next?.tail).toEqual({ side: "right", position: 0.5 });
	});

	it("derives side=bottom when the vertical axis dominates", () => {
		const next = objectOf(
			handleCalloutTailTip(
				makeContext(makeCallout()),
				makeEvent({ x: 40, y: 400 }),
			),
		);
		expect(next?.tail).toEqual({ side: "bottom", position: 0.2 });
	});

	it("clamps position to [0, 1] when the pointer runs past the edge", () => {
		const next = objectOf(
			handleCalloutTailTip(
				makeContext(makeCallout()),
				makeEvent({ x: 400, y: 300 }),
			),
		);
		expect(next?.tail).toEqual({ side: "right", position: 1 });
	});

	it("maps the pointer through the inverse transform for rotated callouts", () => {
		// rotation=90: world (100, 160) -> local (60, 0) -> right at 0.5
		const next = objectOf(
			handleCalloutTailTip(
				makeContext(makeCallout({ rotation: 90 })),
				makeEvent({ x: 100, y: 160 }),
			),
		);
		expect(next?.tail).toEqual({ side: "right", position: 0.5 });
	});

	it("derives side=left and side=top for the opposite drags", () => {
		const callout = makeCallout();
		expect(
			objectOf(
				handleCalloutTailTip(
					makeContext(callout),
					makeEvent({ x: -50, y: 60 }),
				),
			)?.tail,
		).toEqual({ side: "left", position: 0.25 });
		expect(
			objectOf(
				handleCalloutTailTip(
					makeContext(callout),
					makeEvent({ x: 150, y: -200 }),
				),
			)?.tail,
		).toEqual({ side: "top", position: 0.75 });
	});

	it("puts the tail at the middle of an edge of no length rather than dividing by zero", () => {
		// No width: any vertical offset wins, and the edge it picks has no length.
		expect(
			objectOf(
				handleCalloutTailTip(
					makeContext(makeCallout({ width: 0 })),
					makeEvent({ x: 300, y: 120 }),
				),
			)?.tail,
		).toEqual({ side: "bottom", position: 0.5 });
		// No height: the horizontal axis wins, and its edge has no length either.
		expect(
			objectOf(
				handleCalloutTailTip(
					makeContext(makeCallout({ height: 0 })),
					makeEvent({ x: 120, y: 300 }),
				),
			)?.tail,
		).toEqual({ side: "right", position: 0.5 });
	});

	it("returns the updated object without mutating the input", () => {
		const callout = makeCallout();
		const next = objectOf(
			handleCalloutTailTip(makeContext(callout), makeEvent({ x: 190, y: 100 })),
		);
		expect(callout.tail).toBeUndefined();
		expect(next).not.toBe(callout);
	});
});
