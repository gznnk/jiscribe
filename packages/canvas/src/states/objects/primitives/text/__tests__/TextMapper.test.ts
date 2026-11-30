import type { TextDoc } from "@jiscribe/doc/model/objects/primitives/text/TextDoc";
import { calcTextObjectFrameSize } from "@jiscribe/doc/rules/text/object/calcTextObjectFrameSize";
import { calcFrameKeyPoint } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import { resolveTextObjectFont } from "../resolveTextObjectFont";
import { textToDoc, textToState } from "../TextMapper";
import type { TextState } from "../TextState";

const doc = (overrides: Record<string, unknown> = {}): TextDoc =>
	({
		id: "t1",
		type: "text",
		x: 10,
		y: 20,
		text: "hello",
		textAlign: "left",
		verticalAlign: "top",
		fontColor: "auto",
		fontSize: 16,
		fontFamily: "Noto Sans JP",
		fontWeight: "normal",
		...overrides,
	}) as unknown as TextDoc;

describe("textToState", () => {
	it("measures the box the doc does not store", () => {
		const state = textToState(doc());
		const { width, height } = calcTextObjectFrameSize(
			"hello",
			resolveTextObjectFont({
				fontSize: 16,
				fontFamily: "Noto Sans JP",
				fontWeight: "normal",
			}),
		);

		expect(state.width).toBe(width);
		expect(state.height).toBe(height);
	});

	it("reads (x, y) as the drawn top-left, so the center follows the size", () => {
		const state = textToState(doc());

		expect(state.cx).toBe(10 + state.width / 2);
		expect(state.cy).toBe(20 + state.height / 2);
	});

	it("puts the drawn top-left on (x, y) under rotation and flip", () => {
		const state = textToState(doc({ rotation: 30, flipX: true }));
		const drawnTopLeft = calcFrameKeyPoint(state, "topLeft");

		expect(drawnTopLeft.x).toBeCloseTo(10, 9);
		expect(drawnTopLeft.y).toBeCloseTo(20, 9);
	});

	it("expands the flat text group into the one body slot", () => {
		const state = textToState(doc());

		expect(state.text).toEqual({
			body: {
				text: "hello",
				textAlign: "left",
				verticalAlign: "top",
				fontColor: "auto",
				fontSize: 16,
				fontFamily: "Noto Sans JP",
				fontWeight: "normal",
			},
		});
	});

	it("converts the transform group like any other frame shape", () => {
		const state = textToState(doc({ rotation: 45, flipX: true }));

		expect(state.rotation).toBe(45);
		expect(state.scaleX).toBe(-1);
		expect(state.scaleY).toBe(1);
	});

	it("grows the box wider for longer text, keeping the drawn top-left fixed", () => {
		const short = textToState(doc({ text: "a" }));
		const long = textToState(doc({ text: "a much longer body" }));

		expect(long.width).toBeGreaterThan(short.width);
		expect(long.cx - long.width / 2).toBe(short.cx - short.width / 2);
	});

	it("takes the stored width of a block text and measures only its height", () => {
		const blockDoc = doc({
			textLayout: "block",
			width: 120,
			text: "a much longer body that has to wrap inside the stored width",
		});
		const state = textToState(blockDoc);

		expect(state.textLayout).toBe("block");
		expect(state.width).toBe(120);
		expect(state.height).toBe(
			calcTextObjectFrameSize(
				"a much longer body that has to wrap inside the stored width",
				resolveTextObjectFont({
					fontSize: 16,
					fontFamily: "Noto Sans JP",
					fontWeight: "normal",
				}),
				120,
			).height,
		);
	});

	it("heightens a block text instead of widening it as the body grows", () => {
		const short = textToState(
			doc({ textLayout: "block", width: 120, text: "a" }),
		);
		const long = textToState(
			doc({
				textLayout: "block",
				width: 120,
				text: "a much longer body that has to wrap inside the stored width",
			}),
		);

		expect(long.width).toBe(short.width);
		expect(long.height).toBeGreaterThan(short.height);
		// The drawn top-left is the doc coordinate in either layout.
		expect(long.cy - long.height / 2).toBe(short.cy - short.height / 2);
	});

	it("measures a block text missing its width like a label", () => {
		const withoutWidth = textToState(doc({ textLayout: "block" }));

		expect(withoutWidth.width).toBe(textToState(doc()).width);
	});
});

describe("textToDoc", () => {
	it("drops the derived size and emits the drawn top-left it was measured around", () => {
		const state = textToState(doc());
		const roundTripped = textToDoc(state) as unknown as Record<string, unknown>;

		expect(roundTripped.x).toBe(10);
		expect(roundTripped.y).toBe(20);
		expect(roundTripped).not.toHaveProperty("width");
		expect(roundTripped).not.toHaveProperty("height");
	});

	it("folds the body slot back flat", () => {
		const state = textToState(doc({ rotation: 30 }));
		const roundTripped = textToDoc(state) as unknown as Record<string, unknown>;

		expect(roundTripped.text).toBe("hello");
		expect(roundTripped.fontSize).toBe(16);
		expect(roundTripped.rotation).toBe(30);
	});

	it("uses the state's own size, not the text's, to recover the drawn top-left", () => {
		// A state whose box was measured elsewhere must come back to the corner
		// that box was anchored on.
		const state = {
			...textToState(doc()),
			cx: 100,
			cy: 60,
			width: 40,
			height: 20,
		} as TextState;

		const roundTripped = textToDoc(state) as unknown as Record<string, unknown>;

		expect(roundTripped.x).toBe(80);
		expect(roundTripped.y).toBe(50);
	});

	it("returns the (x, y) it started from under rotation and flip, whatever the box measures", () => {
		const transform = { rotation: 30, flipX: true };
		const short = textToState(doc({ ...transform, text: "a" }));
		const long = textToState(doc({ ...transform, text: "a much longer body" }));
		const shortDoc = textToDoc(short) as unknown as Record<string, unknown>;
		const longDoc = textToDoc(long) as unknown as Record<string, unknown>;

		// The two boxes differ, so a coordinate that survives both is one the size
		// cannot reach — which is the whole point of anchoring on the drawn corner.
		expect(long.width).toBeGreaterThan(short.width);
		expect(long.cx).not.toBeCloseTo(short.cx, 3);
		expect(shortDoc).toMatchObject({ x: 10, y: 20 });
		expect(longDoc).toMatchObject({ x: 10, y: 20 });
	});
});

describe("doc round trip", () => {
	it("keeps the block layout and its width, which the text does not measure", () => {
		const authored = {
			id: "t1",
			type: "text",
			x: 10,
			y: 20,
			text: "a much longer body that has to wrap inside the stored width",
			textLayout: "block",
			width: 120,
		} as unknown as TextDoc;

		const roundTripped = textToDoc(textToState(authored));

		expect(JSON.parse(JSON.stringify(roundTripped))).toEqual(authored);
	});

	it("gives back a doc that gained none of the style fields its author omitted", () => {
		// The type's defaults are resolved per read (ObjectTextStyleDefaultsRegistry)
		// rather than filled into the doc, so a file keeps saying nothing about the
		// fields it said nothing about.
		const authored = {
			id: "t1",
			type: "text",
			x: 10,
			y: 20,
			text: "hello",
		} as unknown as TextDoc;

		const roundTripped = textToDoc(textToState(authored));

		// Serialized rather than compared field by field: what is written to the
		// file is what the round trip has to leave alone, and the keys the mappers
		// carry as `undefined` never reach it.
		expect(JSON.parse(JSON.stringify(roundTripped))).toEqual(authored);
	});
});
