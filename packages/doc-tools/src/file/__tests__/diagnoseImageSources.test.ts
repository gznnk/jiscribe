import {
	chmod,
	mkdir,
	mkdtemp,
	rm,
	symlink,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { CanvasDoc } from "@jiscribe/doc";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { diagnoseImageSources } from "../diagnoseImageSources";
import { isInsideRoot } from "../isInsideRoot";
import type { TempCanvasWorkspace } from "./tempCanvasWorkspace";
import { createTempCanvasWorkspace } from "./tempCanvasWorkspace";

/** A 1x1 PNG, real encoder output. */
const PNG_BYTES = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
	"base64",
);

/** An ISOBMFF `ftyp` box of the given major and compatible brands, then nothing. */
const ftypBox = (majorBrand: string, compatibleBrands: string[]): Buffer => {
	const brands = Buffer.from(
		[majorBrand, "\0\0\0\0", ...compatibleBrands].join(""),
		"latin1",
	);
	const size = Buffer.alloc(4);
	size.writeUInt32BE(8 + brands.length);
	return Buffer.concat([size, Buffer.from("ftyp", "latin1"), brands]);
};

/** The opening bytes of each format; diagnose reads no further than a signature. */
const SIGNATURE_BYTES = {
	jpeg: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]),
	gif87: Buffer.from("GIF87a\x01\x00\x01\x00", "latin1"),
	gif89: Buffer.from("GIF89a\x01\x00\x01\x00", "latin1"),
	webp: Buffer.from("RIFF\x1a\x00\x00\x00WEBPVP8 ", "latin1"),
	bmp: Buffer.from("BM\x46\x00\x00\x00", "latin1"),
	avif: ftypBox("avif", ["mif1", "miaf"]),
	avifCompatible: ftypBox("mif1", ["miaf", "avif"]),
	heic: ftypBox("heic", ["mif1", "heic"]),
};

const SVG_TEXT =
	'<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>';

let workspace: TempCanvasWorkspace;
/** A directory beside the workspace, which a link inside it can lead to. */
let outsideDirPath: string;
let canvasFilePath: string;

beforeAll(async () => {
	workspace = await createTempCanvasWorkspace();
	outsideDirPath = await mkdtemp(join(tmpdir(), "jiscribe-doc-tools-outside-"));
	canvasFilePath = join(workspace.dirPath, "diagram.jis.json");
	await mkdir(join(workspace.dirPath, "images", "folder.png"), {
		recursive: true,
	});
	await writeFile(join(workspace.dirPath, "images", "logo.png"), PNG_BYTES);
	await writeFile(join(outsideDirPath, "secret.png"), "");
	const imageFiles: Record<string, string | Buffer> = {
		"photo.jpg": SIGNATURE_BYTES.jpeg,
		"old.gif": SIGNATURE_BYTES.gif87,
		"anim.gif": SIGNATURE_BYTES.gif89,
		"photo.webp": SIGNATURE_BYTES.webp,
		"scan.bmp": SIGNATURE_BYTES.bmp,
		"photo.avif": SIGNATURE_BYTES.avif,
		"compatible.avif": SIGNATURE_BYTES.avifCompatible,
		"jpeg-named.png": SIGNATURE_BYTES.jpeg,
		"png-named.gif": PNG_BYTES,
		"diagram.svg": SVG_TEXT,
		"declared.svg": `\ufeff \n<?xml version="1.0"?>\n<!-- drawn by hand -->\n${SVG_TEXT}`,
		"text.png": "not a png",
		"empty.png": "",
		"heic-named.avif": SIGNATURE_BYTES.heic,
		"svg-named.png": SVG_TEXT,
		"png-named.svg": PNG_BYTES,
		"text.svg": "hello",
	};
	for (const [fileName, contents] of Object.entries(imageFiles)) {
		await writeFile(join(workspace.dirPath, "images", fileName), contents);
	}
	await symlink(
		join(outsideDirPath, "secret.png"),
		join(workspace.dirPath, "images", "linked.png"),
	);
	// A link to itself, which no resolution gets through (ELOOP)
	await symlink("loop.png", join(workspace.dirPath, "images", "loop.png"));
});

afterAll(async () => {
	await workspace.remove();
	await rm(outsideDirPath, { recursive: true, force: true });
});

/** A document of one image per `src`, ids `image0`, `image1`, … */
const docOfImages = (...sources: string[]): CanvasDoc =>
	({
		version: 1,
		root: sources.map((src, index) => ({
			id: `image${index}`,
			type: "image",
			x: 0,
			y: 0,
			width: 10,
			height: 10,
			src,
		})),
	}) as CanvasDoc;

describe("diagnoseImageSources", () => {
	it("reports nothing for an image whose file is in place", async () => {
		expect(
			await diagnoseImageSources(
				docOfImages("images/logo.png"),
				canvasFilePath,
			),
		).toEqual([]);
	});

	it("reports a missing file as an error on the image, with the placeholder and the fix", async () => {
		expect(
			await diagnoseImageSources(
				docOfImages("images/missing.png"),
				canvasFilePath,
			),
		).toEqual([
			{
				severity: "error",
				objectId: "image0",
				message:
					'src "images/missing.png" names a file that does not exist, so the canvas draws a placeholder box in its place; put the file under the diagram\'s directory, or correct src to name the file there',
			},
		]);
	});

	it("reports an image inside a canvas object, with the canvas holding it", async () => {
		const doc = {
			version: 1,
			root: [
				{
					id: "canvas-1",
					type: "canvas",
					x: 0,
					y: 0,
					width: 400,
					height: 300,
					doc: docOfImages("images/missing.png"),
				},
			],
		} as unknown as CanvasDoc;

		expect(await diagnoseImageSources(doc, canvasFilePath)).toEqual([
			expect.objectContaining({
				severity: "error",
				objectId: "image0",
				canvasId: "canvas-1",
			}),
		]);
	});

	it.each([
		["a JPEG", "images/photo.jpg"],
		["a GIF87a", "images/old.gif"],
		["a GIF89a", "images/anim.gif"],
		["a WebP", "images/photo.webp"],
		["a BMP", "images/scan.bmp"],
		["an AVIF", "images/photo.avif"],
		["an AVIF whose major brand is mif1", "images/compatible.avif"],
		[
			"a JPEG named .png, which Chromium draws by its bytes",
			"images/jpeg-named.png",
		],
		["a PNG named .gif", "images/png-named.gif"],
		["an SVG", "images/diagram.svg"],
		[
			"an SVG opening with a BOM, white space, a declaration and a comment",
			"images/declared.svg",
		],
	])("reports nothing for %s", async (_label, src) => {
		expect(
			await diagnoseImageSources(docOfImages(src), canvasFilePath),
		).toEqual([]);
	});

	it("reports a file that is not an image as an error on the image, with the placeholder", async () => {
		expect(
			await diagnoseImageSources(
				docOfImages("images/text.png"),
				canvasFilePath,
			),
		).toEqual([
			{
				severity: "error",
				objectId: "image0",
				message:
					'src "images/text.png" names a file that is not a PNG, JPEG, GIF, WebP, BMP or AVIF image, so the canvas draws a placeholder box in its place; replace the file with a real image, or correct src to name one',
			},
		]);
	});

	it.each([
		["an empty file", "images/empty.png"],
		["an ftyp box of no AVIF brand", "images/heic-named.avif"],
		[
			"SVG markup not named .svg, which Chromium does not read as SVG",
			"images/svg-named.png",
		],
	])("reports %s under a raster extension", async (_label, src) => {
		const diagnostics = await diagnoseImageSources(
			docOfImages(src),
			canvasFilePath,
		);
		expect(diagnostics).toHaveLength(1);
		expect(diagnostics[0]).toMatchObject({ severity: "error" });
		expect(diagnostics[0].message).toMatch(
			/names a file that is not a PNG, JPEG, GIF, WebP, BMP or AVIF image, so the canvas draws a placeholder box/,
		);
	});

	it.each([
		["a PNG, which Chromium does not draw as an SVG", "images/png-named.svg"],
		["text that is no markup", "images/text.svg"],
	])("reports %s named .svg", async (_label, src) => {
		expect(
			await diagnoseImageSources(docOfImages(src), canvasFilePath),
		).toEqual([
			{
				severity: "error",
				objectId: "image0",
				message: `src "${src}" names a file that is not SVG markup, so the canvas draws a placeholder box in its place; replace the file with a real image, or correct src to name one`,
			},
		]);
	});

	it.skipIf(process.getuid?.() === 0)(
		"reports a file it may see but not read with the error code",
		async () => {
			const lockedPath = join(workspace.dirPath, "images", "locked.png");
			await writeFile(lockedPath, PNG_BYTES);
			await chmod(lockedPath, 0o000);
			try {
				const diagnostics = await diagnoseImageSources(
					docOfImages("images/locked.png"),
					canvasFilePath,
				);
				expect(diagnostics).toHaveLength(1);
				expect(diagnostics[0].message).toMatch(
					/^src "images\/locked\.png" cannot be read \(EACCES\), so the canvas draws a placeholder box/,
				);
			} finally {
				await chmod(lockedPath, 0o644);
			}
		},
	);

	it.each([
		["leaves the directory", "../outside.png"],
		["is absolute", "/etc/logo.png"],
		["names a scheme", "https://example.com/logo.png"],
		["uses a backslash", "images\\logo.png"],
	])("reports a src that %s, which every host refuses", async (_label, src) => {
		const diagnostics = await diagnoseImageSources(
			docOfImages(src),
			canvasFilePath,
		);
		expect(diagnostics).toHaveLength(1);
		expect(diagnostics[0]).toMatchObject({ severity: "error" });
		expect(diagnostics[0].message).toMatch(
			/is not a path relative to the diagram's own directory/,
		);
	});

	it("reports an extension no host serves as an image", async () => {
		const diagnostics = await diagnoseImageSources(
			docOfImages("images/notes.txt"),
			canvasFilePath,
		);
		expect(diagnostics).toHaveLength(1);
		expect(diagnostics[0]).toMatchObject({ severity: "error" });
		expect(diagnostics[0].message).toMatch(
			/does not end in an image file extension the hosts serve/,
		);
	});

	it("warns, without naming where it leads, about a link out of the diagram's directory", async () => {
		const diagnostics = await diagnoseImageSources(
			docOfImages("images/linked.png"),
			canvasFilePath,
		);
		expect(diagnostics).toEqual([
			{
				severity: "warning",
				objectId: "image0",
				message: expect.stringMatching(
					/the MCP viewer refuses such an image .*\(the other hosts follow the link and read it\)/,
				),
			},
		]);
		expect(diagnostics[0].message).not.toContain(outsideDirPath);
	});

	it("reports a link that cannot be resolved without naming why", async () => {
		const diagnostics = await diagnoseImageSources(
			docOfImages("images/loop.png"),
			canvasFilePath,
		);
		expect(diagnostics).toEqual([
			{
				severity: "error",
				objectId: "image0",
				message: expect.stringMatching(
					/^src "images\/loop\.png" cannot be resolved to a file, so the canvas draws a placeholder box/,
				),
			},
		]);
		expect(diagnostics[0].message).not.toContain("ELOOP");
	});

	it("reports a directory named like an image", async () => {
		const diagnostics = await diagnoseImageSources(
			docOfImages("images/folder.png"),
			canvasFilePath,
		);
		expect(diagnostics).toHaveLength(1);
		expect(diagnostics[0]).toMatchObject({ severity: "error" });
		expect(diagnostics[0].message).toMatch(/is not a regular file/);
	});

	it("checks the images inside a group, one finding each, in document order", async () => {
		const doc = {
			version: 1,
			root: [
				{
					id: "group",
					type: "group",
					children: docOfImages("images/missing.png", "images/logo.png").root,
				},
				...docOfImages("../up.png").root.map((image) => ({
					...image,
					id: "outer",
				})),
			],
		} as CanvasDoc;
		const diagnostics = await diagnoseImageSources(doc, canvasFilePath);
		expect(diagnostics.map((diagnostic) => diagnostic.objectId)).toEqual([
			"image0",
			"outer",
		]);
	});
});

describe("isInsideRoot", () => {
	it.each([
		["/work", "/work", true],
		["/work", "/work/a.png", true],
		["/work", "/work2/a.png", false],
		["/work", "/a.png", false],
		["/", "/a.png", false],
	])("answers %j containing %j with %s", (rootPath, targetPath, expected) => {
		expect(isInsideRoot(rootPath, targetPath)).toBe(expected);
	});
});
