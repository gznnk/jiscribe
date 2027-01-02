import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { createWrittenFile, type DocFile } from "../viewer/docFile";
import {
	addUnansweredWrite,
	createUnsavedEdits,
	findLandedWrite,
	findUnansweredWrite,
	MAX_UNANSWERED_WRITES,
} from "../viewer/unsavedEdits";

const writeOf = (text: string): DocFile => ({
	text,
	doc: { version: 1, root: [] },
	isTextMadeHere: true,
});

describe("addUnansweredWrite", () => {
	it("finds each of the writes by the text it sent", () => {
		const first = writeOf("first");
		const second = writeOf("second");
		const unsavedEdits = [first, second].reduce(
			addUnansweredWrite,
			createUnsavedEdits("base"),
		);

		expect(findUnansweredWrite(unsavedEdits, "first")).toBe(first);
		expect(findUnansweredWrite(unsavedEdits, "second")).toBe(second);
		expect(findUnansweredWrite(unsavedEdits, "base")).toBeNull();
	});

	it("notes the same text sent again once", () => {
		const unsavedEdits = [writeOf("same"), writeOf("same")].reduce(
			addUnansweredWrite,
			createUnsavedEdits("base"),
		);

		expect(unsavedEdits.unansweredWrites).toHaveLength(1);
	});

	it("keeps the oldest ones past the limit", () => {
		const texts = Array.from(
			{ length: MAX_UNANSWERED_WRITES + 1 },
			(_, index) => `write ${index}`,
		);
		const unsavedEdits = texts
			.map(writeOf)
			.reduce(addUnansweredWrite, createUnsavedEdits("base"));

		expect(unsavedEdits.unansweredWrites.map(({ text }) => text)).toEqual(
			texts.slice(0, MAX_UNANSWERED_WRITES),
		);
	});

	it("leaves what else is known of the edits as it was", () => {
		const unsavedEdits = { ...createUnsavedEdits("base"), isLossSaid: true };

		expect(addUnansweredWrite(unsavedEdits, writeOf("sent"))).toMatchObject({
			baseText: "base",
			isLossSaid: true,
		});
	});
});

describe("findUnansweredWrite", () => {
	it("finds none while no edit is owed", () => {
		expect(findUnansweredWrite(null, "base")).toBeNull();
	});
});

describe("findLandedWrite", () => {
	/** A shape's fields, or its x alone */
	type ShapeSpec = number | Record<string, unknown>;

	/** Shapes on the top level, in the order given */
	const docOf = (shapes: Record<string, ShapeSpec>): CanvasDoc => ({
		version: 1,
		root: Object.entries(shapes).map(([id, spec]) => ({
			type: "rect",
			id,
			...(typeof spec === "number" ? { x: spec } : spec),
		})),
	});

	it.each<{
		name: string;
		base: Record<string, ShapeSpec>;
		writes: Record<string, ShapeSpec>[];
		newer: Record<string, ShapeSpec>;
		landedIndex: number | null;
	}>([
		{
			name: "is the write whose change the file has, another shape added to it",
			base: { a: 0 },
			writes: [{ a: 10 }],
			newer: { a: 10, added: 5 },
			landedIndex: 0,
		},
		{
			name: "is the earlier write when the file has that one's change",
			base: { a: 0 },
			writes: [{ a: 10 }, { a: 20 }],
			newer: { a: 10, added: 5 },
			landedIndex: 0,
		},
		{
			name: "is the later write when the file has that one's change",
			base: { a: 0 },
			writes: [{ a: 10 }, { a: 20 }],
			newer: { a: 20, added: 5 },
			landedIndex: 1,
		},
		{
			name: "is the write the file has all of, not one it has a part of",
			base: { a: 0, b: 0 },
			writes: [
				{ a: 10, b: 0 },
				{ a: 10, b: 20 },
			],
			newer: { a: 10, b: 0, added: 5 },
			landedIndex: 0,
		},
		{
			name: "is the write the file has the most of",
			base: { a: 0, b: 0 },
			writes: [
				{ a: 10, b: 0 },
				{ a: 10, b: 20 },
			],
			newer: { a: 10, b: 20, added: 5 },
			landedIndex: 1,
		},
		{
			name: "is the older of two the file has as much of",
			base: { a: 0, b: 0 },
			writes: [
				{ a: 10, b: 0 },
				{ a: 10, b: 20 },
			],
			newer: { a: 10, b: 33 },
			landedIndex: 0,
		},
		{
			name: "is the write of a shape another field of which was changed since",
			base: { a: { x: 0, text: "" } },
			writes: [{ a: { x: 10, text: "" } }],
			newer: { a: { x: 10, text: "changed" } },
			landedIndex: 0,
		},
		{
			name: "is the write a part of which was changed again or deleted since",
			base: { a: 0, b: 0, c: 0 },
			writes: [{ a: 10, b: 10, c: 10 }],
			newer: { a: 10, b: 33 },
			landedIndex: 0,
		},
		{
			name: "is the write that reordered shapes, one of them deleted since",
			base: { a: 0, b: 0, c: 0 },
			writes: [{ c: 0, b: 0, a: 0 }],
			newer: { c: 0, a: 0 },
			landedIndex: 0,
		},
		{
			name: "is the write that deleted a shape, not one made with it back",
			base: { a: 0, b: 0 },
			writes: [{ b: 0 }, { a: 0, b: 20 }],
			newer: { b: 0, added: 5 },
			landedIndex: 0,
		},
		{
			name: "is the write that added shapes, one of them deleted since",
			base: { a: 0 },
			writes: [{ a: 0, b: 1, c: 2 }],
			newer: { a: 0, c: 2 },
			landedIndex: 0,
		},
		{
			name: "is the write most of whose shapes were deleted since",
			base: { a: 0, b: 0, c: 0 },
			writes: [{ a: 10, b: 10, c: 10 }],
			newer: { a: 10 },
			landedIndex: 0,
		},
		{
			name: "is the write half of which was put back since",
			base: { a: 0, b: 0 },
			writes: [{ a: 10, b: 10 }],
			newer: { a: 0, b: 10 },
			landedIndex: 0,
		},
		{
			name: "is none when no shape the write added is there",
			base: { a: 0 },
			writes: [{ a: 0, b: 1 }],
			newer: { a: 0, added: 5 },
			landedIndex: null,
		},
		{
			name: "is none when little of the write is there and the rest as it was",
			base: { a: 0, b: 0, c: 0 },
			writes: [{ a: 10, b: 10, c: 10 }],
			newer: { a: 10, b: 0, c: 0 },
			landedIndex: null,
		},
		{
			name: "is none when what the writes changed is as it was",
			base: { a: 0 },
			writes: [{ a: 10 }, { a: 20 }],
			newer: { a: 0, added: 5 },
			landedIndex: null,
		},
		{
			// Most of the write is in the file, by somebody else's hand
			name: "is none when the file still has a shape the write deleted",
			base: { a: 0, b: 0, c: 0 },
			writes: [{}],
			newer: { c: 0 },
			landedIndex: null,
		},
		{
			name: "is none when all the write changed was changed again",
			base: { a: 0 },
			writes: [{ a: 10 }],
			newer: { a: 33 },
			landedIndex: null,
		},
		{
			name: "is none when all the write changed was deleted",
			base: { a: 0, b: 0 },
			writes: [{ a: 10, b: 0 }],
			newer: { b: 0 },
			landedIndex: null,
		},
		{
			name: "is none when every write was answered",
			base: { a: 0 },
			writes: [],
			newer: { a: 10 },
			landedIndex: null,
		},
	])("$name", ({ base, writes, newer, landedIndex }) => {
		const unansweredWrites = writes.map((shapes) =>
			createWrittenFile(docOf(shapes)),
		);

		expect(findLandedWrite(unansweredWrites, docOf(base), docOf(newer))).toBe(
			landedIndex === null ? null : unansweredWrites[landedIndex],
		);
	});
});
