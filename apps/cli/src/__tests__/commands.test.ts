import {
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it, vi } from "vitest";

import { runCheckCommand } from "../checkCommand";
import { runMeasureCommand } from "../measureCommand";
import { runRenderCommand } from "../renderCommand";
import { formatDiagnosticLine, formatWarningLine } from "../reportLines";
import {
	BLANK_PNG,
	EMBEDDED_DOC_TEXT,
	writePngWithDoc,
} from "./docImageFixtures";

const fixture = (name: string): string =>
	fileURLToPath(
		new URL(
			`../../../../packages/doc-tools/src/__tests__/fixtures/${name}`,
			import.meta.url,
		),
	);

/** Runs `body` with both streams captured, and hands back what it wrote. */
const capture = (
	body: () => number,
): { code: number; stdout: string; stderr: string } => {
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
	return { code: body(), stdout, stderr };
};

/** The same capture for a command that returns its exit code as a promise. */
const captureAsync = async (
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

afterEach(() => {
	vi.restoreAllMocks();
});

describe("formatDiagnosticLine", () => {
	it("keeps the message in the fourth field, with a dash for an unnamed object", () => {
		expect(
			formatDiagnosticLine("a.jis.json", {
				severity: "error",
				message: "went wrong",
			}),
		).toBe("error a.jis.json - went wrong");
	});

	it("names the canvas object holding the object at the end of the message, the columns kept", () => {
		expect(
			formatDiagnosticLine("a.jis.json", {
				severity: "warning",
				objectId: "r1",
				canvasId: "canvas-1",
				message: "went wrong",
			}),
		).toBe("warning a.jis.json r1 went wrong (inside canvas canvas-1)");
	});
});

describe("formatWarningLine", () => {
	it("takes the same four columns as a diagnostic, so the two mix in one stream", () => {
		expect(formatWarningLine("a.jis.json", "logo.png is not there")).toBe(
			"warning a.jis.json - logo.png is not there",
		);
	});
});

describe("validate", () => {
	it("prints one ok line per file and exits 0", async () => {
		const { code, stdout } = await captureAsync(() =>
			runCheckCommand([fixture("fitting.jis.json")], false),
		);
		expect(code).toBe(0);
		expect(stdout.trim().split("\n")).toHaveLength(1);
		expect(stdout).toMatch(/^ok /);
	});

	it("prints the parser's warnings and still exits 0, the document opening without the reported fields", async () => {
		const { code, stdout } = await captureAsync(() =>
			runCheckCommand([fixture("oldForm.jis.json")], false),
		);
		expect(code).toBe(0);
		const lines = stdout.trim().split("\n");
		expect(lines.slice(0, -1).map((line) => line.split(" ")[0])).toEqual([
			"warning",
			"warning",
		]);
		expect(stdout).toMatch(/^warning .* note text was an empty list of runs/m);
		expect(stdout).toMatch(/^warning .* note Unknown property "zzUnknown"/m);
		expect(lines[lines.length - 1]).toMatch(/^ok /);
	});

	it("passes every shipped example diagram with no finding at all", async () => {
		// The real files, unmutated: a key constant a type forgot to declare, or a
		// migration misreading a current form, shows up here first.
		const diagramsDir = fileURLToPath(
			new URL("../../../canvas-examples/diagrams/", import.meta.url),
		);
		const files = readdirSync(diagramsDir)
			.filter((name) => name.endsWith(".jis.json"))
			.map((name) => join(diagramsDir, name));
		expect(files.length).toBeGreaterThan(0);
		const { code, stdout } = await captureAsync(() =>
			runCheckCommand(files, false),
		);
		expect(code).toBe(0);
		expect(stdout.trim().split("\n")).toEqual(
			files.map((file) => `ok ${file}`),
		);
	});

	it("exits 1 and names the object for a document the parser rejects", async () => {
		const { code, stdout } = await captureAsync(() =>
			runCheckCommand([fixture("broken.jis.json")], false),
		);
		expect(code).toBe(1);
		expect(stdout).toMatch(/^error .*broken\.jis\.json duplicated /m);
	});

	it("leaves overflow to diagnose", async () => {
		const { code } = await captureAsync(() =>
			runCheckCommand([fixture("overflowing.jis.json")], false),
		);
		expect(code).toBe(0);
	});

	it("reports a file it cannot read rather than throwing", async () => {
		const { code, stdout } = await captureAsync(() =>
			runCheckCommand(["no-such-file.jis.json"], false),
		);
		expect(code).toBe(1);
		expect(stdout).toMatch(/cannot read/);
	});

	it("asks for files when given none", async () => {
		const { code, stderr } = await captureAsync(() =>
			runCheckCommand([], false),
		);
		expect(code).toBe(2);
		expect(stderr).toMatch(/usage: jiscribe validate/);
	});
});

describe("a document embedded in an image", () => {
	it("is what validate reads from a .png", async () => {
		const dirPath = mkdtempSync(join(tmpdir(), "jiscribe-cli-embedded-"));
		try {
			const file = join(dirPath, "fig.jis.png");
			writePngWithDoc(file, EMBEDDED_DOC_TEXT);
			const { code, stdout } = await captureAsync(() =>
				runCheckCommand([file], false),
			);
			expect(stdout).toBe(`ok ${file}\n`);
			expect(code).toBe(0);
		} finally {
			rmSync(dirPath, { recursive: true, force: true });
		}
	});

	it("is what diagnose measures, reporting an overflow inside it", async () => {
		const dirPath = mkdtempSync(join(tmpdir(), "jiscribe-cli-embedded-"));
		try {
			const file = join(dirPath, "cramped.jis.png");
			writePngWithDoc(
				file,
				readFileSync(fixture("overflowing.jis.json"), "utf8"),
			);
			const { code, stdout } = await captureAsync(() =>
				runCheckCommand([file], true),
			);
			expect(code).toBe(1);
			expect(stdout).toMatch(/^error .* cramped text overflows rect 60x40/m);
		} finally {
			rmSync(dirPath, { recursive: true, force: true });
		}
	});

	it("is an error when the image carries none, not a JSON syntax error", async () => {
		const dirPath = mkdtempSync(join(tmpdir(), "jiscribe-cli-embedded-"));
		try {
			const file = join(dirPath, "plain.png");
			writeFileSync(file, BLANK_PNG);
			const { code, stdout } = await captureAsync(() =>
				runCheckCommand([file], false),
			);
			expect(code).toBe(1);
			expect(stdout).toMatch(
				/^error .*plain\.png - cannot read: no jiscribe document is embedded/,
			);
		} finally {
			rmSync(dirPath, { recursive: true, force: true });
		}
	});
});

describe("diagnose", () => {
	it("reports the overflow validate lets through", async () => {
		const { code, stdout } = await captureAsync(() =>
			runCheckCommand([fixture("overflowing.jis.json")], true),
		);
		expect(code).toBe(1);
		expect(stdout).toMatch(/^error .* cramped text overflows rect 60x40/m);
	});

	it("reports an image whose file is not beside the document, which validate leaves alone", async () => {
		const dirPath = mkdtempSync(join(tmpdir(), "jiscribe-cli-images-"));
		try {
			const file = join(dirPath, "photo.jis.json");
			writeFileSync(
				file,
				JSON.stringify({
					version: 1,
					root: [
						{
							id: "photo",
							type: "image",
							x: 0,
							y: 0,
							width: 80,
							height: 60,
							src: "missing.png",
						},
					],
				}),
			);
			const diagnosed = await captureAsync(() => runCheckCommand([file], true));
			expect(diagnosed.code).toBe(1);
			expect(diagnosed.stdout).toMatch(
				/^error .* photo src "missing\.png" names a file that does not exist/m,
			);
			vi.restoreAllMocks();
			const validated = await captureAsync(() =>
				runCheckCommand([file], false),
			);
			expect(validated.code).toBe(0);
		} finally {
			rmSync(dirPath, { recursive: true, force: true });
		}
	});

	it("prints one JSON object for every file under --json", async () => {
		const { code, stdout } = await captureAsync(() =>
			runCheckCommand(["--json", fixture("fitting.jis.json")], true),
		);
		expect(code).toBe(0);
		expect(JSON.parse(stdout)).toMatchObject({
			files: [{ ok: true, diagnostics: [] }],
		});
	});
});

describe("measure", () => {
	it("finds a real diagram's stadium label fits, and exits 0", () => {
		const { code, stdout } = capture(() =>
			runMeasureCommand([
				"--width",
				"240",
				"--height",
				"80",
				"--font-size",
				"13",
				"--shape",
				"stadium",
				"チャットアシスタント",
			]),
		);
		expect(code).toBe(0);
		expect(stdout).toContain("lines 1\n");
		expect(stdout).toContain("content 148x76\n");
		expect(stdout).toContain("fits yes\n");
	});

	it("exits 1 for a text the box cannot hold", () => {
		const { code, stdout } = capture(() =>
			runMeasureCommand([
				"--width",
				"60",
				"--height",
				"40",
				"--font-size",
				"14",
				"この箱には到底入りきらない長さの説明文",
			]),
		);
		expect(code).toBe(1);
		expect(stdout).toContain("fits no\n");
	});

	it("insists on a height for a shape whose outline is cut from both sides", () => {
		const { code, stderr } = capture(() =>
			runMeasureCommand([
				"--width",
				"240",
				"--font-size",
				"13",
				"--shape",
				"stadium",
				"x",
			]),
		);
		expect(code).toBe(2);
		expect(stderr).toMatch(/--height is required for --shape stadium/);
	});

	it("measures a shape that lays its text outside its box, with no verdict", () => {
		const { code, stdout } = capture(() =>
			runMeasureCommand([
				"--width",
				"40",
				"--height",
				"60",
				"--font-size",
				"14",
				"--shape",
				"actor",
				"利用者",
			]),
		);
		expect(code).toBe(0);
		expect(stdout).toContain("lines 1\n");
		expect(stdout).toContain(
			"note: shape actor draws its label outside the box; the box size does not constrain the text\n",
		);
		expect(stdout).not.toContain("content ");
		expect(stdout).not.toContain("fits ");
	});

	it("measures a markdown card as plain text with a note in place of a verdict, and exits 0", () => {
		// Far more than 120x40 holds: the plain-text numbers would say "no", but
		// they only bound the drawn body from below, so no verdict is given
		const { code, stdout } = capture(() =>
			runMeasureCommand([
				"--width",
				"120",
				"--height",
				"40",
				"--font-size",
				"14",
				"--shape",
				"markdown",
				"# 見出し\n\nこの箱には到底入りきらない長さの本文",
			]),
		);
		expect(code).toBe(0);
		expect(stdout).toMatch(/^content [\d.]+x[\d.]+$/m);
		expect(stdout).toMatch(
			/^note: shape markdown lays its body out as HTML .* lower bound .* measure_rendered_text$/m,
		);
		expect(stdout).not.toContain("fits ");
	});

	it("reports a markdown card's fit as null in the JSON, beside the note", () => {
		const { code, stdout } = capture(() =>
			runMeasureCommand([
				"--width",
				"120",
				"--height",
				"40",
				"--font-size",
				"14",
				"--shape",
				"markdown",
				"--json",
				"短い",
			]),
		);
		expect(code).toBe(0);
		const report = JSON.parse(stdout) as Record<string, unknown>;
		expect(report.fits).toBeNull();
		expect(report.note).toMatch(/lays its body out as HTML/);
		expect(typeof report.contentWidth).toBe("number");
	});

	it("still insists on a height for a markdown card", () => {
		const { code, stderr } = capture(() =>
			runMeasureCommand([
				"--width",
				"120",
				"--font-size",
				"14",
				"--shape",
				"markdown",
				"x",
			]),
		);
		expect(code).toBe(2);
		expect(stderr).toMatch(/--height is required for --shape markdown/);
	});

	it("lays a shape's outside label out as authored, wrapping at nothing", () => {
		const { stdout } = capture(() =>
			runMeasureCommand([
				"--width",
				"40",
				"--height",
				"60",
				"--font-size",
				"14",
				"--shape",
				"actor",
				"折り返しの効かない長い名前をもつ利用者",
			]),
		);
		expect(stdout).toContain("lines 1\n");
	});

	it.each(["paragraph", "page"])(
		"has nothing to measure for the %s of a page document, says so and exits 1",
		(shape) => {
			// Without --height: the answer comes before a height is asked for
			const { code, stderr, stdout } = capture(() =>
				runMeasureCommand([
					"--width",
					"600",
					"--font-size",
					"14",
					"--shape",
					shape,
					"本文",
				]),
			);
			expect(code).toBe(1);
			expect(stderr).toBe(
				`error: a ${shape} has no box to measure against: there is nothing to measure in a page document, whose text wraps to the page and makes it longer\n`,
			);
			expect(stdout).toBe("");
		},
	);

	it("reports a type outside the shipped set as unknown, and exits 1", () => {
		const { code, stderr, stdout } = capture(() =>
			runMeasureCommand([
				"--width",
				"200",
				"--height",
				"100",
				"--font-size",
				"14",
				"--shape",
				"nosuchshape",
				"x",
			]),
		);
		expect(code).toBe(1);
		expect(stderr).toBe(
			'error: unknown shape type "nosuchshape" (not in the standard set)\n',
		);
		expect(stdout).toBe("");
	});

	it("names an unknown type before insisting on a height", () => {
		const { code, stderr } = capture(() =>
			runMeasureCommand([
				"--width",
				"200",
				"--font-size",
				"14",
				"--shape",
				"nosuchshape",
				"x",
			]),
		);
		expect(code).toBe(1);
		expect(stderr).toMatch(/unknown shape type "nosuchshape"/);
	});

	it("reports the outside label in --json with no content box and no verdict", () => {
		const { code, stdout } = capture(() =>
			runMeasureCommand([
				"--json",
				"--width",
				"40",
				"--height",
				"60",
				"--font-size",
				"14",
				"--shape",
				"actor",
				"利用者",
			]),
		);
		expect(code).toBe(0);
		expect(JSON.parse(stdout)).toMatchObject({
			shape: "actor",
			lines: 1,
			contentWidth: null,
			contentHeight: null,
			fits: true,
			note: "shape actor draws its label outside the box; the box size does not constrain the text",
		});
	});

	it("rejects a width that is not a positive number", () => {
		const { code, stderr } = capture(() =>
			runMeasureCommand(["--width", "0", "--font-size", "13", "x"]),
		);
		expect(code).toBe(2);
		expect(stderr).toMatch(/--width must be a positive number/);
	});
});

describe("a misspelled option", () => {
	it("gives validate's usage instead of a stack trace", async () => {
		const { code, stderr } = await captureAsync(() =>
			runCheckCommand(["--jason", "a.jis.json"], false),
		);
		expect(code).toBe(2);
		expect(stderr).toMatch(/^error: .*--jason/);
		expect(stderr).toMatch(/usage: jiscribe validate/);
	});

	it("names diagnose in the usage it prints", async () => {
		const { code, stderr } = await captureAsync(() =>
			runCheckCommand(["--jason", "a.jis.json"], true),
		);
		expect(code).toBe(2);
		expect(stderr).toMatch(/usage: jiscribe diagnose/);
	});

	it("gives measure's usage, where the option it wanted is listed", () => {
		const { code, stdout, stderr } = capture(() =>
			runMeasureCommand([
				"--font-weight",
				"bold",
				"--width",
				"240",
				"--font-size",
				"16",
				"x",
			]),
		);
		expect(code).toBe(2);
		expect(stderr).toMatch(/^error: .*--font-weight/);
		expect(stderr).toMatch(/usage: jiscribe measure .*\[--bold\]/);
		expect(stderr).not.toMatch(/ {4}at /);
		expect(stdout).toBe("");
	});

	it("gives render's usage without reaching the file", async () => {
		const { code, stderr } = await captureAsync(() =>
			runRenderCommand(["--dpi", "2", "a.jis.json"]),
		);
		expect(code).toBe(2);
		expect(stderr).toMatch(/^error: .*--dpi/);
		expect(stderr).toMatch(/usage: jiscribe render/);
	});
});
