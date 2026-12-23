import { describe, expect, it } from "vitest";

import { findOffScreenIdRefusal, findOnScreenDoc } from "../offScreenIdRefusal";
import { createNestedDrawnDoc } from "./nestedDrawnDoc";

/**
 * Which ids a screen tool may name, given the document on screen. In the drawn
 * doc rect-1 lies on the outer canvas, rect-2 inside canvas-1 and rect-3 inside
 * canvas-2.
 */

const refusalTextOf = (
	ids: readonly string[],
	enteredCanvasId: string | null,
): string | undefined =>
	findOffScreenIdRefusal(ids, createNestedDrawnDoc(), enteredCanvasId)?.text;

describe("findOffScreenIdRefusal", () => {
	it("passes the ids of the outer canvas outside, a canvas object's own among them", () => {
		expect(refusalTextOf(["rect-1", "canvas-1"], null)).toBeUndefined();
	});

	it("refuses the nested ids outside, each with the canvas holding it", () => {
		const text = refusalTextOf(["rect-1", "rect-2", "rect-3"], null);
		expect(text).toContain(
			'"rect-2" inside canvas "canvas-1", "rect-3" inside canvas "canvas-2": the canvas on screen is the outer one',
		);
		expect(text).toContain("name the canvas object itself");
		expect(text).not.toContain('"rect-1"');
	});

	it("passes the ids of the entered canvas's document inside", () => {
		expect(refusalTextOf(["rect-2"], "canvas-1")).toBeUndefined();
	});

	it("refuses the outer ids inside, the entered object's own included, and says how to reach them", () => {
		const text = refusalTextOf(["canvas-1", "rect-1", "rect-2"], "canvas-1");
		expect(text).toContain(
			'"rect-1" on the outer canvas, "canvas-1" on the outer canvas: the user is inside canvas "canvas-1"',
		);
		expect(text).toContain("get_object / get_object_bounds");
		expect(text).toContain("ask the user to leave");
		expect(text).not.toContain('"rect-2"');
	});

	it("refuses another canvas's ids inside without sending the user out, which would not put them on screen", () => {
		const text = refusalTextOf(["rect-3"], "canvas-1");
		expect(text).toContain(
			'"rect-3" inside canvas "canvas-2": the user is inside canvas "canvas-1"',
		);
		expect(text).toContain("get_object / get_object_bounds");
		expect(text).not.toContain("ask the user to leave");
	});

	it("passes an id in no document on, wherever the user is", () => {
		expect(refusalTextOf(["drawn-a-moment-ago"], null)).toBeUndefined();
		expect(refusalTextOf(["drawn-a-moment-ago"], "canvas-1")).toBeUndefined();
	});

	it("takes no document as on screen when the file holds the entered object no more", () => {
		expect(refusalTextOf(["rect-2"], "gone")).toContain(
			'"rect-2" inside canvas "canvas-1"',
		);
		expect(refusalTextOf(["was-inside-it"], "gone")).toBeUndefined();
	});
});

describe("findOnScreenDoc", () => {
	const drawnDoc = createNestedDrawnDoc();

	it("is the file's own document outside, and the entered object's inside", () => {
		expect(findOnScreenDoc(drawnDoc, null)).toBe(drawnDoc);
		expect(
			findOnScreenDoc(drawnDoc, "canvas-2")?.root.map(({ id }) => id),
		).toEqual(["rect-3"]);
	});

	it("is null for a canvas object the file does not hold", () => {
		expect(findOnScreenDoc(drawnDoc, "gone")).toBeNull();
	});
});
