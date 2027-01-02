import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, describe, expect, it } from "vitest";

import { isDocImagePath, readDocText } from "../readDocText";
import {
	BLANK_PNG,
	EMBEDDED_DOC_TEXT,
	svgTextWithDoc,
	writePngWithDoc,
} from "./docImageFixtures";

const workDir = mkdtempSync(join(tmpdir(), "jiscribe-read-doc-"));

afterAll(() => {
	rmSync(workDir, { recursive: true, force: true });
});

describe("isDocImagePath", () => {
	it("goes by the last extension, whatever its case", () => {
		expect(isDocImagePath("fig.jis.png")).toBe(true);
		expect(isDocImagePath("fig.PNG")).toBe(true);
		expect(isDocImagePath("dir/fig.svg")).toBe(true);
		expect(isDocImagePath("fig.jis.json")).toBe(false);
		expect(isDocImagePath("fig.png.jis")).toBe(false);
	});
});

describe("readDocText", () => {
	it("reads any other file whole", () => {
		const file = join(workDir, "plain.jis.json");
		writeFileSync(file, EMBEDDED_DOC_TEXT);
		expect(readDocText(file)).toBe(EMBEDDED_DOC_TEXT);
	});

	it("takes the document out of a PNG", () => {
		const file = join(workDir, "fig.jis.png");
		writePngWithDoc(file, EMBEDDED_DOC_TEXT);
		expect(readDocText(file)).toBe(EMBEDDED_DOC_TEXT);
	});

	it("takes the document out of an SVG, unescaped", () => {
		const file = join(workDir, "fig.jis.SVG");
		writeFileSync(file, svgTextWithDoc(EMBEDDED_DOC_TEXT));
		expect(readDocText(file)).toBe(EMBEDDED_DOC_TEXT);
	});

	it("refuses a PNG that carries no document", () => {
		const file = join(workDir, "plain.png");
		writeFileSync(file, BLANK_PNG);
		expect(() => readDocText(file)).toThrow(
			/no jiscribe document is embedded in this \.png/,
		);
	});

	it("refuses a .png that is not a PNG, without reading it as a document", () => {
		const file = join(workDir, "renamed.png");
		writeFileSync(file, EMBEDDED_DOC_TEXT);
		expect(() => readDocText(file)).toThrow(/no jiscribe document is embedded/);
	});

	it("refuses a PNG cut off inside the chunk holding the document", () => {
		const whole = join(workDir, "whole.png");
		writePngWithDoc(whole, EMBEDDED_DOC_TEXT);
		const wholeBytes = readFileSync(whole);
		const truncated = join(workDir, "truncated.png");
		// IEND is 12 bytes, so 20 off the end stops 8 short of the iTXt chunk's own end
		writeFileSync(truncated, wholeBytes.subarray(0, wholeBytes.length - 20));
		expect(() => readDocText(truncated)).toThrow(
			/no jiscribe document is embedded/,
		);
	});

	it("refuses an SVG that carries no document", () => {
		const file = join(workDir, "plain.svg");
		writeFileSync(file, '<svg xmlns="http://www.w3.org/2000/svg"/>');
		expect(() => readDocText(file)).toThrow(
			/no jiscribe document is embedded in this \.svg/,
		);
	});

	it("lets a missing file's own error through", () => {
		expect(() => readDocText(join(workDir, "absent.png"))).toThrow(/ENOENT/);
	});
});
