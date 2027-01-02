import { describe, expect, it } from "vitest";

import type { CanvasControllerState } from "../../../../../CanvasTypes";
import { isFlingablePanDrag } from "../isFlingablePanDrag";

const stateWith = (
	previewOwner: "host" | "toggle" | null,
): CanvasControllerState =>
	({
		mode: { kind: "normal" },
		previewOwner,
	}) as unknown as CanvasControllerState;

const EDITING = stateWith(null);
const PREVIEWING = stateWith("toggle");

describe("isFlingablePanDrag", () => {
	it.each([1, 2])(
		"a button-%i drag flings wherever it lands, in preview or not",
		(button) => {
			for (const state of [EDITING, PREVIEWING]) {
				expect(isFlingablePanDrag(button, "mouse", "object", state)).toBe(true);
				expect(isFlingablePanDrag(button, "mouse", "menu", state)).toBe(true);
			}
		},
	);

	it("a primary-button drag does not fling while editing", () => {
		expect(isFlingablePanDrag(0, "mouse", "canvas", EDITING)).toBe(false);
		expect(isFlingablePanDrag(0, "touch", "canvas", EDITING)).toBe(false);
	});

	it.each(["mouse", "pen", undefined])(
		"in preview a %s primary-button drag flings on the background and on shapes",
		(pointerType) => {
			expect(isFlingablePanDrag(0, pointerType, "canvas", PREVIEWING)).toBe(
				true,
			);
			expect(isFlingablePanDrag(0, pointerType, "object", PREVIEWING)).toBe(
				true,
			);
			expect(
				isFlingablePanDrag(0, pointerType, "object", stateWith("host")),
			).toBe(true);
		},
	);

	it("in preview a primary-button drag on a menu does not fling", () => {
		expect(isFlingablePanDrag(0, "mouse", "menu", PREVIEWING)).toBe(false);
	});

	it("in preview a touch pan does not fling", () => {
		expect(isFlingablePanDrag(0, "touch", "canvas", PREVIEWING)).toBe(false);
	});

	describe("a Space pan", () => {
		const held = {
			...EDITING,
			isPanKeyHeld: true,
			drag: null,
		} as CanvasControllerState;
		const releasedMidPan = {
			...EDITING,
			isPanKeyHeld: false,
			drag: { kind: "pan" },
		} as unknown as CanvasControllerState;

		it.each(["mouse", "pen", undefined])(
			"flings a %s primary-button drag on shapes and the background",
			(pointerType) => {
				expect(isFlingablePanDrag(0, pointerType, "object", held)).toBe(true);
				expect(isFlingablePanDrag(0, pointerType, "canvas", held)).toBe(true);
			},
		);

		it("flings once Space is let go mid-drag", () => {
			expect(isFlingablePanDrag(0, "mouse", "object", releasedMidPan)).toBe(
				true,
			);
		});

		it("does not fling on a menu or a touch", () => {
			expect(isFlingablePanDrag(0, "mouse", "menu", held)).toBe(false);
			expect(isFlingablePanDrag(0, "touch", "canvas", held)).toBe(false);
		});
	});
});
