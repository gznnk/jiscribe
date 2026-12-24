import {
	existsSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import { runExtractCommand } from "../extractCommand";
import {
	BLANK_PNG,
	EMBEDDED_DOC_TEXT,
	svgTextWithDoc,
	writePngWithDoc,
} from "./docImageFixtures";

const workDir = mkdtempSync(join(tmpdir(), "jiscribe-extract-"));

afterAll(() => {
	rmSync(workDir, { recursive: true, force: true });
});

afterEach(() => {
	vi.restoreAllMocks();
});

const capture = async (
	body: () => Promise<number>,
): Promise<{ code: number; stdout: string; stderr: string }> => {
	let stdout = "";
	let stderr = "";
	vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
		stdout += String(chunk);
		return true;
	});
	vi.spyOn(process.stderr, "write").mockImplementation((chunk) => {
		stderr += String(chunk);
		return true;
	});
	return { code: await body(), stdout, stderr };
};

/** The form every canvas file is saved in: tab-indented, one trailing newline. */
const savedForm = (docText: string): string =>
	`${JSON.stringify(JSON.parse(docText), null, "\t")}\n`;

describe("extract", () => {
	it("writes the document in a PNG out in the saved form of a canvas file", async () => {
		const image = join(workDir, "fig.jis.png");
		const output = join(workDir, "from-png.jis.json");
		writePngWithDoc(image, EMBEDDED_DOC_TEXT);

		const { code, stdout, stderr } = await capture(() =>
			runExtractCommand([image, "-o", output]),
		);
		expect(stderr).toBe("");
		expect(code).toBe(0);
		expect(stdout).toBe(`extracted ${image} -> ${output}\n`);
		expect(readFileSync(output, "utf8")).toBe(savedForm(EMBEDDED_DOC_TEXT));
	});

	it("writes the document in an SVG out, into a directory it creates", async () => {
		const image = join(workDir, "fig.jis.svg");
		const output = join(workDir, "nested/dir/from-svg.jis");
		writeFileSync(image, svgTextWithDoc(EMBEDDED_DOC_TEXT));

		const { code } = await capture(() =>
			runExtractCommand([image, "--out", output]),
		);
		expect(code).toBe(0);
		expect(readFileSync(output, "utf8")).toBe(savedForm(EMBEDDED_DOC_TEXT));
	});

	it("reports what the parser left out of the file it wrote", async () => {
		const image = join(workDir, "unknown-property.png");
		const output = join(workDir, "unknown-property.jis.json");
		writePngWithDoc(
			image,
			JSON.stringify({ ...JSON.parse(EMBEDDED_DOC_TEXT), fromTheFuture: 1 }),
		);

		const { code, stdout } = await capture(() =>
			runExtractCommand([image, "-o", output]),
		);
		expect(code).toBe(0);
		expect(stdout).toMatch(/^warning .*fromTheFuture/m);
		expect(readFileSync(output, "utf8")).toBe(savedForm(EMBEDDED_DOC_TEXT));
	});

	it("writes out a document holding a shape past the coordinate bound, which the image already carried", async () => {
		const image = join(workDir, "far.jis.png");
		const output = join(workDir, "far.jis.json");
		const farDocText = JSON.stringify({
			version: 1,
			root: [
				{ id: "far", type: "rect", x: 2000000, y: 0, width: 40, height: 40 },
			],
		});
		writePngWithDoc(image, farDocText);

		const { code, stderr } = await capture(() =>
			runExtractCommand([image, "-o", output]),
		);
		expect(stderr).toBe("");
		expect(code).toBe(0);
		expect(readFileSync(output, "utf8")).toBe(savedForm(farDocText));
	});

	it("exits 1 and writes nothing for an image carrying no document", async () => {
		const image = join(workDir, "plain.png");
		const output = join(workDir, "from-plain.jis.json");
		writeFileSync(image, BLANK_PNG);

		const { code, stderr } = await capture(() =>
			runExtractCommand([image, "-o", output]),
		);
		expect(code).toBe(1);
		expect(stderr).toMatch(
			/cannot read .*plain\.png: no jiscribe document is embedded/,
		);
		expect(existsSync(output)).toBe(false);
	});

	it("exits 1 and writes nothing when the embedded document does not validate", async () => {
		const image = join(workDir, "invalid.png");
		const output = join(workDir, "from-invalid.jis.json");
		writePngWithDoc(image, '{"version":1,"root":[{"id":"a","type":"rect"}]}');

		const { code, stdout, stderr } = await capture(() =>
			runExtractCommand([image, "-o", output]),
		);
		expect(code).toBe(1);
		expect(stdout).toMatch(/^error /m);
		expect(stderr).toMatch(/does not validate, so nothing was written/);
		expect(existsSync(output)).toBe(false);
	});

	it("exits 2 for an input that is not an image", async () => {
		const { code, stderr } = await capture(() =>
			runExtractCommand([
				join(workDir, "doc.jis.json"),
				"-o",
				join(workDir, "copy.jis.json"),
			]),
		);
		expect(code).toBe(2);
		expect(stderr).toMatch(/extract reads a \.png or \.svg/);
		expect(stderr).toMatch(/usage: jiscribe extract/);
	});

	it("exits 2 when the output is missing", async () => {
		const { code, stderr } = await capture(() =>
			runExtractCommand([join(workDir, "fig.jis.png")]),
		);
		expect(code).toBe(2);
		expect(stderr).toMatch(/-o \/ --out is required/);
	});

	it("exits 2 rather than write the document over a file that is not a canvas file", async () => {
		const image = join(workDir, "keep.jis.png");
		writePngWithDoc(image, EMBEDDED_DOC_TEXT);
		const imageBytes = readFileSync(image);

		const { code, stderr } = await capture(() =>
			runExtractCommand([image, "-o", image]),
		);
		expect(code).toBe(2);
		expect(stderr).toMatch(/must name a canvas file/);
		expect(readFileSync(image).equals(imageBytes)).toBe(true);
	});

	it("exits 2 for no image, and for more than one", async () => {
		const none = await capture(() => runExtractCommand(["-o", "out.jis"]));
		expect(none.code).toBe(2);
		expect(none.stderr).toMatch(/extract needs one image/);
		vi.restoreAllMocks();
		const two = await capture(() =>
			runExtractCommand(["a.png", "b.png", "-o", "out.jis"]),
		);
		expect(two.code).toBe(2);
		expect(two.stderr).toMatch(/one image at a time/);
	});
});
