import { describe, expect, it } from "vitest";

import type { CanvasControllerState } from "../../../CanvasTypes";
import { isPanKeyPan } from "../panKeyState";

type PanKeyFields = Pick<CanvasControllerState, "isPanKeyHeld" | "drag">;

const HELD: PanKeyFields = { isPanKeyHeld: true, drag: null };
const NOT_HELD: PanKeyFields = { isPanKeyHeld: false, drag: null };
const dragOf = (kind: string, isPanKeyHeld = false): PanKeyFields =>
	({ isPanKeyHeld, drag: { kind } }) as unknown as PanKeyFields;

const mousePress = { button: 0, pointerType: "mouse", targetKind: "object" };

describe("isPanKeyPan", () => {
	it.each(["mouse", "pen", undefined])(
		"a %s primary-button press on any target but a menu pans while Space is held",
		(pointerType) => {
			for (const targetKind of ["canvas", "object", "control", undefined]) {
				expect(isPanKeyPan(HELD, { button: 0, pointerType, targetKind })).toBe(
					true,
				);
			}
		},
	);

	it("a press on a menu does not pan", () => {
		expect(isPanKeyPan(HELD, { ...mousePress, targetKind: "menu" })).toBe(
			false,
		);
	});

	it("a touch press does not pan", () => {
		expect(isPanKeyPan(HELD, { ...mousePress, pointerType: "touch" })).toBe(
			false,
		);
	});

	it.each([1, 2, -1])("a button-%i event does not pan", (button) => {
		expect(isPanKeyPan(HELD, { ...mousePress, button })).toBe(false);
	});

	it("does not pan while Space is not held and no pan is under way", () => {
		expect(isPanKeyPan(NOT_HELD, mousePress)).toBe(false);
		expect(isPanKeyPan(dragOf("move"), mousePress)).toBe(false);
		expect(isPanKeyPan(dragOf("inert"), mousePress)).toBe(false);
	});

	it("keeps a pan going once Space is let go", () => {
		expect(isPanKeyPan(dragOf("pan"), mousePress)).toBe(true);
		expect(
			isPanKeyPan(dragOf("pan"), { ...mousePress, targetKind: "menu" }),
		).toBe(false);
	});
});
