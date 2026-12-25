// `op` on an image the document is embedded in. The drawing is stubbed for
// everything but the last block, so what is checked is which document reaches
// the browser, with which options, and what becomes of the file either way.

import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { CanvasDoc } from "@jiscribe/doc";
import {
	embedCanvasImageSource,
	readCanvasImageSource,
} from "@jiscribe/doc-tools/file";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
	BLANK_PNG,
	EMBEDDED_DOC_TEXT,
	PAGE_DOC_TEXT,
	svgTextWithDoc,
	writePngWithDoc,
} from "./docImageFixtures";
import { runOpCommand } from "../opCommand";
import type * as RenderDocModule from "../render/renderDoc";
import type { RenderOptions } from "../render/renderOptions";
import { runRenderCommand } from "../renderCommand";

type RenderDoc = typeof RenderDocModule.renderDoc;

const stubs = vi.hoisted(() => ({
	/** Stands in for renderDoc when set; the real one draws in a browser. */
	renderDoc: null as null | RenderDoc,
}));

vi.mock("../render/renderDoc", async (importOriginal) => {
	const actual = await importOriginal<typeof RenderDocModule>();
	return {
		...actual,
		renderDoc: (...args: Parameters<RenderDoc>) =>
			(stubs.renderDoc ?? actual.renderDoc)(...args),
	};
});

type Report = {
	ok: boolean;
	written: boolean;
	file: string;
	results: { ok: boolean; text: string }[];
	error?: { index?: number; tool?: string; message: string };
};

/** One call the stubbed renderDoc received. */
type DrawCall = { doc: CanvasDoc; docDirPath: string; options: RenderOptions };

const BLANK_SVG = Buffer.from(svgTextWithDoc(""));

/**
 * Stubs renderDoc with a blank image of the asked format carrying the document,
 * as the real one hands back for a `.jis.png` / `.jis.svg`.
 *
 * @returns The calls it received, filled in as they come
 */
const stubDrawing = (
	result: Partial<Awaited<ReturnType<RenderDoc>>> = {},
): DrawCall[] => {
	const drawCalls: DrawCall[] = [];
	stubs.renderDoc = (doc, docDirPath, options) => {
		drawCalls.push({ doc, docDirPath, options });
		return Promise.resolve({
			body: Buffer.from(
				embedCanvasImageSource(
					options.format === "png" ? BLANK_PNG : BLANK_SVG,
					options.format,
					doc,
				),
			),
			pixelSize: null,
			browserDescription: "stub",
			unsettledImageCount: 0,
			undecodableImageSources: [],
			...result,
		});
	};
	return drawCalls;
};

const runOp = async (
	argv: readonly string[],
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
	const code = await runOpCommand(argv);
	vi.restoreAllMocks();
	return { code, stdout, stderr };
};

const runOpReport = async (
	argv: readonly string[],
): Promise<{ code: number; report: Report; stderr: string }> => {
	const { code, stdout, stderr } = await runOp(argv);
	return { code, report: JSON.parse(stdout) as Report, stderr };
};

const SET_TEXT_ARGS = JSON.stringify({
	entries: [{ id: "box", text: "edited" }],
});
const ADD_RECT_ARGS = JSON.stringify({
	objects: [{ type: "rect", x: 0, y: 0, width: 100, height: 60 }],
});

/** The text of the first object of the document an image carries. */
const readEmbeddedText = (imagePath: string): unknown => {
	const format = imagePath.endsWith(".png") ? "png" : "svg";
	const docText = readCanvasImageSource(readFileSync(imagePath), format);
	return (JSON.parse(docText ?? "null") as { root: { text?: unknown }[] })
		.root[0].text;
};

let workDir: string;
let pngPath: string;

beforeEach(() => {
	workDir = realpathSync(mkdtempSync(join(tmpdir(), "jiscribe-op-image-")));
	pngPath = join(workDir, "fig.jis.png");
	writePngWithDoc(pngPath, EMBEDDED_DOC_TEXT);
});

afterEach(() => {
	stubs.renderDoc = null;
	vi.restoreAllMocks();
	rmSync(workDir, { recursive: true, force: true });
});

describe("op on an image", () => {
	it("edits the document embedded in a .jis.png and writes back a drawing of the result", async () => {
		const drawCalls = stubDrawing();
		const { code, report, stderr } = await runOpReport([
			pngPath,
			"set_texts",
			"--args",
			SET_TEXT_ARGS,
		]);
		expect(stderr).toBe("");
		expect(code).toBe(0);
		expect(report).toMatchObject({ ok: true, written: true, file: pngPath });

		expect(drawCalls).toHaveLength(1);
		expect(drawCalls[0].docDirPath).toBe(workDir);
		expect(drawCalls[0].options).toMatchObject({
			format: "png",
			scale: 1,
			region: "content",
			background: null,
			includeSource: true,
			browser: null,
		});
		expect(readEmbeddedText(pngPath)).toBe("edited");
	});

	it("does the same for a .jis.svg", async () => {
		const svgPath = join(workDir, "fig.jis.svg");
		writeFileSync(svgPath, svgTextWithDoc(EMBEDDED_DOC_TEXT));
		const drawCalls = stubDrawing();
		const { code } = await runOpReport([
			svgPath,
			"set_texts",
			"--args",
			SET_TEXT_ARGS,
		]);
		expect(code).toBe(0);
		expect(drawCalls[0].options.format).toBe("svg");
		expect(readEmbeddedText(svgPath)).toBe("edited");
	});

	it("passes --scale, --region, --background and --browser on to the drawing", async () => {
		const drawCalls = stubDrawing();
		await runOpReport([
			pngPath,
			"set_texts",
			"--args",
			SET_TEXT_ARGS,
			"--scale",
			"2",
			"--region",
			"viewbox",
			"--background",
			"transparent",
			"--browser",
			"chrome",
		]);
		expect(drawCalls[0].options).toMatchObject({
			scale: 2,
			region: "viewbox",
			background: "transparent",
			browser: "chrome",
		});
	});

	it("reads without drawing: a run that changes nothing leaves the bytes alone", async () => {
		const drawCalls = stubDrawing();
		const before = readFileSync(pngPath);
		const { code, report } = await runOpReport([pngPath, "list_objects"]);
		expect(code).toBe(0);
		expect(report).toMatchObject({ ok: true, written: false });
		expect(report.results[0].text).toMatch(/"id":"box"/);
		expect(drawCalls).toHaveLength(0);
		expect(readFileSync(pngPath).equals(before)).toBe(true);
	});

	it("fails and leaves the image as it was when it cannot be drawn", async () => {
		stubs.renderDoc = () =>
			Promise.reject(
				new Error("jiscribe render needs a Chromium-based browser"),
			);
		const before = readFileSync(pngPath);
		const { code, report } = await runOpReport([
			pngPath,
			"set_texts",
			"--args",
			SET_TEXT_ARGS,
		]);
		expect(code).toBe(1);
		expect(report).toMatchObject({ ok: false, written: false });
		expect(report.results[0].ok).toBe(true);
		expect(report.error?.index).toBeUndefined();
		expect(report.error?.message).toMatch(
			/^failed to draw the image: jiscribe render needs a Chromium-based browser/,
		);
		expect(readFileSync(pngPath).equals(before)).toBe(true);
	});

	it.each([
		["fig.jis.png", (docText: string) => writePngWithDoc(pngPath, docText)],
		[
			"fig.jis.svg",
			(docText: string) =>
				writeFileSync(join(workDir, "fig.jis.svg"), svgTextWithDoc(docText)),
		],
	])(
		"reads the page document in %s and refuses to write it back, without a browser",
		async (imageName, writeImage) => {
			const imagePath = join(workDir, imageName);
			writeImage(PAGE_DOC_TEXT);
			const drawCalls = stubDrawing();
			const before = readFileSync(imagePath);

			const read = await runOpReport([
				imagePath,
				"get_text",
				"--args",
				'{"id":"p2"}',
			]);
			expect(read.code).toBe(0);
			expect(read.report.results[0].text).toBe('the text of "p2" is "本文"');

			const { code, report } = await runOpReport([
				imagePath,
				"set_texts",
				"--args",
				JSON.stringify({ entries: [{ id: "p2", text: "edited" }] }),
			]);
			expect(code).toBe(1);
			expect(report).toMatchObject({ ok: false, written: false });
			expect(report.error?.message).toBe(
				"failed to draw the image: a page document cannot be drawn as a picture yet",
			);
			expect(drawCalls).toHaveLength(0);
			expect(readFileSync(imagePath).equals(before)).toBe(true);
		},
	);

	it("names the reason on stderr for an image file the drawing could not get", async () => {
		stubs.renderDoc = (doc, _docDirPath, options, reportImageUnavailable) => {
			reportImageUnavailable("photo.png: no such file");
			return Promise.resolve({
				body: Buffer.from(
					embedCanvasImageSource(BLANK_PNG, options.format, doc),
				),
				pixelSize: null,
				browserDescription: "stub",
				unsettledImageCount: 0,
				undecodableImageSources: [],
			});
		};
		const { code, stderr } = await runOpReport([
			pngPath,
			"set_texts",
			"--args",
			SET_TEXT_ARGS,
		]);
		expect(code).toBe(0);
		expect(stderr).toContain(pngPath);
		expect(stderr).toContain("photo.png: no such file");
	});

	it("refuses a .jis.png that is a link to another kind of file, without telling to rename it", async () => {
		const textPath = join(workDir, "notes.txt");
		writeFileSync(textPath, "not an image");
		const linkPath = join(workDir, "link.jis.png");
		symlinkSync(textPath, linkPath);
		const { code, report } = await runOpReport([linkPath, "list_objects"]);
		expect(code).toBe(1);
		expect(report.error?.message).toMatch(/is a link to another kind of file/);
		expect(report.error?.message).not.toMatch(/rename it/);
	});

	it("writes the image all the same when an image shape did not load, warning on stderr", async () => {
		stubDrawing({ unsettledImageCount: 2 });
		const { code, report, stderr } = await runOpReport([
			pngPath,
			"set_texts",
			"--args",
			SET_TEXT_ARGS,
		]);
		expect(code).toBe(0);
		expect(report.written).toBe(true);
		expect(stderr).toMatch(/2 image\(s\) did not load within/);
	});

	it("writes the image all the same when an image file did not decode, naming it on stderr", async () => {
		stubDrawing({ undecodableImageSources: ["broken.png", "photos/b.jpg"] });
		const { code, report, stderr } = await runOpReport([
			pngPath,
			"set_texts",
			"--args",
			SET_TEXT_ARGS,
		]);
		expect(code).toBe(0);
		expect(report.written).toBe(true);
		expect(stderr.trimEnd().split("\n")).toEqual([
			`warning ${pngPath} - "broken.png" is not an image the browser can decode and was drawn as a placeholder`,
			`warning ${pngPath} - "photos/b.jpg" is not an image the browser can decode and was drawn as a placeholder`,
		]);
	});

	it("creates a missing image under --create, and refuses without it", async () => {
		const newPath = join(workDir, "new.jis.png");
		const drawCalls = stubDrawing();
		const refused = await runOpReport([
			newPath,
			"add_objects",
			"--args",
			ADD_RECT_ARGS,
		]);
		expect(refused.code).toBe(1);
		expect(refused.report.error?.message).toMatch(/does not exist/);
		expect(existsSync(newPath)).toBe(false);

		const created = await runOpReport([
			newPath,
			"add_objects",
			"--args",
			ADD_RECT_ARGS,
			"--create",
		]);
		expect(created.code).toBe(0);
		expect(created.report.written).toBe(true);
		expect(drawCalls).toHaveLength(1);
		expect(readCanvasImageSource(readFileSync(newPath), "png")).toMatch(
			/"type":"rect"/,
		);
	});

	it("resolves image srcs against the directory of the path as given, and writes through a link", async () => {
		const linkDir = join(workDir, "elsewhere");
		const linkPath = join(linkDir, "link.jis.png");
		mkdirSync(linkDir);
		symlinkSync(pngPath, linkPath);
		const drawCalls = stubDrawing();
		const { code, report } = await runOpReport([
			linkPath,
			"set_texts",
			"--args",
			SET_TEXT_ARGS,
		]);
		expect(code).toBe(0);
		expect(report.file).toBe(pngPath);
		expect(drawCalls[0].docDirPath).toBe(linkDir);
		expect(readEmbeddedText(pngPath)).toBe("edited");
	});

	it("fails with a report for an image carrying no document", async () => {
		writeFileSync(pngPath, BLANK_PNG);
		const { code, report } = await runOpReport([pngPath, "list_objects"]);
		expect(code).toBe(1);
		expect(report.error?.message).toMatch(
			/no jiscribe document is embedded in this \.png/,
		);
	});

	it("rejects a redraw option it cannot use before reading the file", async () => {
		rmSync(pngPath);
		const badScale = await runOp([pngPath, "list_objects", "--scale", "0"]);
		expect(badScale.code).toBe(2);
		expect(badScale.stderr).toMatch(/--scale must be a positive number/);
		expect(badScale.stdout).toBe("");

		const svgScale = await runOp([
			join(workDir, "fig.jis.svg"),
			"list_objects",
			"--scale",
			"2",
		]);
		expect(svgScale.code).toBe(2);
		expect(svgScale.stderr).toMatch(/--scale has no meaning for an SVG/);
	});

	it.each(["--scale", "--region", "--background", "--browser"])(
		"rejects %s for a canvas file",
		async (optionName) => {
			const docPath = join(workDir, "diagram.jis.json");
			writeFileSync(docPath, EMBEDDED_DOC_TEXT);
			const { code, stderr, stdout } = await runOp([
				docPath,
				"list_objects",
				optionName,
				"1",
			]);
			expect(code).toBe(2);
			expect(stderr).toContain(
				`${optionName} says how a .jis.png / .jis.svg is redrawn`,
			);
			expect(stdout).toBe("");
		},
	);
});

const isHarnessBuilt = existsSync(
	join(
		dirname(fileURLToPath(import.meta.url)),
		"../../dist/harness/fonts.json",
	),
);

// Draws in a real browser. Skipped where the harness has not been built, and
// from inside where no Chromium can be launched.
describe.skipIf(!isHarnessBuilt)("op on an image, in a browser", () => {
	it("leaves an image whose picture is the one render draws for the edited document", async (ctx) => {
		const created = await runOpReport([
			join(workDir, "drawn.jis.png"),
			"add_objects",
			"--args",
			JSON.stringify({
				objects: [
					{ type: "rect", x: 40, y: 40, width: 160, height: 80, text: "A" },
				],
			}),
			"--create",
		]);
		if (
			/needs a Chromium-based browser/.test(created.report.error?.message ?? "")
		) {
			ctx.skip();
			return;
		}
		expect(created.report.error).toBeUndefined();
		const drawnPath = created.report.file;
		const firstImage = readFileSync(drawnPath);

		const edited = await runOpReport([
			drawnPath,
			"set_texts",
			"--args",
			JSON.stringify({ entries: [{ id: "rect-1", text: "edited" }] }),
		]);
		expect(edited.report.error).toBeUndefined();
		const editedImage = readFileSync(drawnPath);
		expect(editedImage.equals(firstImage)).toBe(false);
		expect(readCanvasImageSource(editedImage, "png")).toMatch(
			/"text":"edited"/,
		);

		// The picture is not the old one with a new document attached: drawing
		// the embedded document again gives the same bytes
		const againPath = join(workDir, "again.jis.png");
		vi.spyOn(process.stdout, "write").mockImplementation(() => true);
		expect(await runRenderCommand([drawnPath, "-o", againPath])).toBe(0);
		expect(readFileSync(againPath).equals(editedImage)).toBe(true);
	}, 180_000);

	it("names an image file that is no image once, apart from one that is missing", async (ctx) => {
		writeFileSync(join(workDir, "ok.png"), BLANK_PNG);
		writeFileSync(join(workDir, "broken.png"), "not a png");
		const imageAt = (id: string, x: number, src: string) => ({
			id,
			type: "image",
			x,
			y: 0,
			width: 80,
			height: 60,
			src,
		});
		writePngWithDoc(
			pngPath,
			JSON.stringify({
				version: 1,
				root: [
					{ id: "box", type: "rect", x: 0, y: 100, width: 80, height: 60 },
					imageAt("ok", 0, "ok.png"),
					imageAt("broken-1", 100, "broken.png"),
					imageAt("broken-2", 200, "broken.png"),
					imageAt("missing", 300, "missing.png"),
				],
			}),
		);
		const edited = await runOpReport([
			pngPath,
			"set_texts",
			"--args",
			SET_TEXT_ARGS,
		]);
		if (
			/needs a Chromium-based browser/.test(edited.report.error?.message ?? "")
		) {
			ctx.skip();
			return;
		}
		expect(edited.report.error).toBeUndefined();
		const warningLines = edited.stderr.trimEnd().split("\n");
		expect(warningLines).toHaveLength(2);
		expect(warningLines).toContain(
			`warning ${pngPath} - "broken.png" is not an image the browser can decode and was drawn as a placeholder`,
		);
		expect(warningLines.join("\n")).toMatch(/missing\.png/);
	}, 180_000);
});
