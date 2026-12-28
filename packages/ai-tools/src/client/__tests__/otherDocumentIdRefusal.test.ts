import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import {
	findOtherDocumentIdRefusal,
	findOnScreenDoc,
} from "../otherDocumentIdRefusal";
import { createEmbeddedDrawnDoc } from "./embeddedDrawnDoc";

/**
 * Which ids a screen tool may name, given the document on screen. In the drawn
 * doc rect-1 lies on the main canvas, rect-2 inside canvas-1 and rect-3 inside
 * canvas-2.
 */

const refusalTextOf = (
	ids: readonly string[],
	openCanvasId: string | null,
): string | undefined =>
	findOtherDocumentIdRefusal(ids, createEmbeddedDrawnDoc(), openCanvasId)?.text;

describe("findOtherDocumentIdRefusal", () => {
	it("passes the ids of the main canvas outside, a canvas object's own among them", () => {
		expect(refusalTextOf(["rect-1", "canvas-1"], null)).toBeUndefined();
	});

	it("refuses the embedded ids outside, each with the canvas holding it", () => {
		const text = refusalTextOf(["rect-1", "rect-2", "rect-3"], null);
		expect(text).toContain(
			'"rect-2" inside canvas "canvas-1", "rect-3" inside canvas "canvas-2": the canvas on screen is the main one',
		);
		expect(text).toContain("name the canvas object itself");
		expect(text).not.toContain('"rect-1"');
	});

	it("passes the ids of the open canvas's document", () => {
		expect(refusalTextOf(["rect-2"], "canvas-1")).toBeUndefined();
	});

	it("refuses the main ids while one is open, its own included, and says how to reach them", () => {
		const text = refusalTextOf(["canvas-1", "rect-1", "rect-2"], "canvas-1");
		expect(text).toContain(
			'"rect-1" on the main canvas, "canvas-1" on the main canvas: the user has canvas "canvas-1" open',
		);
		expect(text).toContain("get_object / get_object_bounds");
		expect(text).toContain("ask the user to go back");
		expect(text).not.toContain('"rect-2"');
	});

	it("refuses another canvas's ids without sending the user back, which would not put them on screen", () => {
		const text = refusalTextOf(["rect-3"], "canvas-1");
		expect(text).toContain(
			'"rect-3" inside canvas "canvas-2": the user has canvas "canvas-1" open',
		);
		expect(text).toContain("get_object / get_object_bounds");
		expect(text).not.toContain("ask the user to go back");
	});

	it("sends the user back for what lies in a canvas around the open one, and for nothing beside it", () => {
		const canvasObject = (id: string, root: unknown[]) => ({
			id,
			type: "canvas",
			x: 0,
			y: 0,
			width: 100,
			height: 100,
			doc: { version: 1, root },
		});
		const shape = (id: string) => ({
			id,
			type: "rect",
			x: 0,
			y: 0,
			width: 10,
			height: 10,
		});
		const drawnDoc = {
			version: 1,
			root: [
				shape("in-main"),
				canvasObject("outer", [
					shape("in-outer"),
					canvasObject("inner", [shape("in-inner")]),
					canvasObject("beside", [shape("in-beside")]),
				]),
			],
		} as CanvasDoc;
		const textOf = (ids: string[]) =>
			findOtherDocumentIdRefusal(ids, drawnDoc, "inner")?.text;

		expect(textOf(["in-inner"])).toBeUndefined();
		expect(textOf(["in-outer"])).toContain(
			'or for what is inside canvas "outer", ask the user to go back',
		);
		expect(textOf(["in-outer"])).toContain("one canvas at a time");
		expect(textOf(["in-main", "in-outer"])).toContain(
			'or for what is inside canvas "outer" or on the main canvas, ask the user to go back',
		);
		expect(textOf(["in-beside"])).not.toContain("ask the user to go back");
	});

	it("passes an id in no document on, whatever is open", () => {
		expect(refusalTextOf(["drawn-a-moment-ago"], null)).toBeUndefined();
		expect(refusalTextOf(["drawn-a-moment-ago"], "canvas-1")).toBeUndefined();
	});

	it("takes no document as on screen when the file holds the open object no more", () => {
		expect(refusalTextOf(["rect-2"], "gone")).toContain(
			'"rect-2" inside canvas "canvas-1"',
		);
		expect(refusalTextOf(["was-inside-it"], "gone")).toBeUndefined();
	});
});

describe("findOnScreenDoc", () => {
	const drawnDoc = createEmbeddedDrawnDoc();

	it("is the main document, or the open object's", () => {
		expect(findOnScreenDoc(drawnDoc, null)).toBe(drawnDoc);
		expect(
			findOnScreenDoc(drawnDoc, "canvas-2")?.root.map(({ id }) => id),
		).toEqual(["rect-3"]);
	});

	it("is null for a canvas object the file does not hold", () => {
		expect(findOnScreenDoc(drawnDoc, "gone")).toBeNull();
	});
});
