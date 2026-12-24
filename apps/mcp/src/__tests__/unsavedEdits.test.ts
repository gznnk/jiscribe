import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { createWrittenFile, type DocFile } from "../viewer/docFile";
import {
	addUnansweredWrite,
	createUnsavedEdits,
	findUnansweredWrite,
	MAX_UNANSWERED_WRITES,
	pickMergeBaseText,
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

describe("pickMergeBaseText", () => {
	const docWith = (id: string): CanvasDoc => ({
		version: 1,
		root: [{ type: "rect", id }],
	});
	/** As the page would not write it, so that only the docs can tell it was gone back to */
	const baseFile: DocFile = {
		text: JSON.stringify(docWith("base")),
		doc: docWith("base"),
		isTextMadeHere: false,
	};
	const firstWrite = createWrittenFile(docWith("first"));
	const lastWrite = createWrittenFile(docWith("last"));
	const unsavedEdits = [firstWrite, lastWrite].reduce(
		addUnansweredWrite,
		createUnsavedEdits(baseFile.text),
	);

	it("is the last unanswered write once the edits are taken back", () => {
		expect(pickMergeBaseText(unsavedEdits, docWith("base"), baseFile)).toBe(
			lastWrite.text,
		);
	});

	it("is what the edits were made on while they stand", () => {
		expect(pickMergeBaseText(unsavedEdits, docWith("last"), baseFile)).toBe(
			baseFile.text,
		);
	});

	it("is what the edits were made on while a write of them is out", () => {
		// What is believed held is then the write, which the drawing equals with
		// nothing taken back
		expect(pickMergeBaseText(unsavedEdits, docWith("last"), lastWrite)).toBe(
			baseFile.text,
		);
	});

	it("is what the edits were made on when every write was answered", () => {
		expect(
			pickMergeBaseText(
				createUnsavedEdits(baseFile.text),
				docWith("base"),
				baseFile,
			),
		).toBe(baseFile.text);
	});
});
