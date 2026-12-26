import {
	lstat,
	mkdtemp,
	readFile,
	rm,
	stat,
	symlink,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { CanvasDoc } from "@jiscribe/doc";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
	CanvasFileError,
	IntroducedDiagnosticsError,
} from "../canvasFileError";
import {
	embedCanvasImageSource,
	embedCanvasImageSourceText,
	loadCanvasImageFile,
	imageFormatOfPath,
	readCanvasImageDocText,
	readCanvasImageFileText,
	readCanvasImageSource,
	saveCanvasImageFile,
	toCanvasImagePath,
	writeCanvasImageFile,
	type CanvasImageFormat,
} from "../canvasImageStore";

/** A 1x1 transparent PNG (real encoder output) carrying no text chunk. */
const BLANK_PNG = new Uint8Array(
	Buffer.from(
		"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
		"base64",
	),
);

/** An SVG with the empty source element the canvas's export writes, and a drawing after it. */
const BLANK_SVG = new TextEncoder().encode(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><metadata><jiscribe:source xmlns:jiscribe="https://jiscribe.dev/ns/canvas" data-jiscribe-version="1"></jiscribe:source></metadata><rect width="1" height="1"/></svg>',
);

const BLANK_IMAGES: Record<CanvasImageFormat, Uint8Array> = {
	png: BLANK_PNG,
	svg: BLANK_SVG,
};

/** A valid document whose text needs both UTF-8 and XML escaping to survive an embedding. */
const boxDoc = (text: string): CanvasDoc =>
	JSON.parse(
		JSON.stringify({
			version: 1,
			root: [
				{ id: "box", type: "rect", x: 40, y: 40, width: 160, height: 80, text },
			],
		}),
	) as CanvasDoc;

const firstDoc = boxDoc("図 <A> & B");
const editedDoc = boxDoc("edited");

/** Stands in for a browser: a blank image of the format, with the document embedded. */
const drawBlankImage = (
	doc: CanvasDoc,
	format: CanvasImageFormat,
): Promise<Uint8Array> =>
	Promise.resolve(embedCanvasImageSource(BLANK_IMAGES[format], format, doc));

const saveOptions = { validatorName: "check_this", drawImage: drawBlankImage };

let dirPath: string;

beforeEach(async () => {
	dirPath = await mkdtemp(join(tmpdir(), "jiscribe-image-store-"));
});

afterEach(async () => {
	await rm(dirPath, { recursive: true, force: true });
});

/** Writes an image of `format` carrying `doc` and returns its path. */
const writeImage = async (
	fileName: string,
	format: CanvasImageFormat,
	doc: CanvasDoc,
): Promise<string> => {
	const imagePath = join(dirPath, fileName);
	await writeFile(imagePath, await drawBlankImage(doc, format));
	return imagePath;
};

describe("imageFormatOfPath", () => {
	it("goes by the last extension, whatever its case", () => {
		expect(imageFormatOfPath("fig.jis.png")).toBe("png");
		expect(imageFormatOfPath("dir/fig.SVG")).toBe("svg");
		expect(imageFormatOfPath("fig.jis.json")).toBeNull();
		expect(imageFormatOfPath("fig.png.jis")).toBeNull();
	});
});

describe("embedCanvasImageSource and readCanvasImageSource", () => {
	it.each(["png", "svg"] as const)(
		"embed a document in a %s and read it back as the same text",
		(format) => {
			const embedded = embedCanvasImageSource(
				BLANK_IMAGES[format],
				format,
				firstDoc,
			);
			expect(readCanvasImageSource(embedded, format)).toBe(
				JSON.stringify(firstDoc),
			);
		},
	);

	it.each(["png", "svg"] as const)(
		"replace the document a %s already carries, leaving the rest of the file alone",
		(format) => {
			const drawn = embedCanvasImageSource(BLANK_IMAGES[format], format, {
				...firstDoc,
				background: "#ffffff",
			});
			expect(embedCanvasImageSource(drawn, format, firstDoc)).toEqual(
				embedCanvasImageSource(BLANK_IMAGES[format], format, firstDoc),
			);
		},
	);

	it("read null from an image carrying no document, and from bytes of the other format", () => {
		expect(readCanvasImageSource(BLANK_PNG, "png")).toBeNull();
		expect(
			readCanvasImageSource(
				new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'),
				"svg",
			),
		).toBeNull();
		const pngWithDoc = embedCanvasImageSource(BLANK_PNG, "png", firstDoc);
		expect(readCanvasImageSource(pngWithDoc, "svg")).toBeNull();
	});

	it.each(["png", "svg"] as const)(
		"embed a text in a %s, through embedCanvasImageSourceText, as it is",
		(format) => {
			const sourceText = '  {"version":1}\n';
			const embedded = embedCanvasImageSourceText(
				BLANK_IMAGES[format],
				format,
				sourceText,
			);
			// An SVG's embedding is read back trimmed, a PNG's as stored
			expect(readCanvasImageSource(embedded, format)).toBe(
				format === "png" ? sourceText : sourceText.trim(),
			);
		},
	);

	it("throw for an SVG with no source element instead of handing back one that would not reopen", () => {
		expect(() =>
			embedCanvasImageSource(
				new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'),
				"svg",
				firstDoc,
			),
		).toThrow(/no jiscribe:source element/);
	});

	it("throw for bytes that are not a PNG", () => {
		expect(() =>
			embedCanvasImageSource(new TextEncoder().encode("nope"), "png", firstDoc),
		).toThrow(/Not a PNG/);
	});
});

describe("readCanvasImageDocText", () => {
	/**
	 * The canvas's own serialization (tab indented, one line break at the end) of
	 * a document whose text needs UTF-8, XML escaping and a CDATA end to survive
	 */
	const serializedText = `${JSON.stringify(
		boxDoc("図 <A> & B ]]> 'q' \"dq\"\nsecond line"),
		null,
		"\t",
	)}\n`;

	it.each(["png", "svg"] as const)(
		"reads a serialized text embedded trimmed in a %s back as exactly that text",
		(format) => {
			const embedded = embedCanvasImageSourceText(
				BLANK_IMAGES[format],
				format,
				serializedText.trim(),
			);
			expect(readCanvasImageDocText(embedded, format)).toBe(serializedText);
		},
	);

	it.each(["png", "svg"] as const)(
		"reads the same text out of a %s whatever whitespace the embedding has around it",
		(format) => {
			const embedded = embedCanvasImageSourceText(
				BLANK_IMAGES[format],
				format,
				`\n \t${serializedText}\n\n`,
			);
			expect(readCanvasImageDocText(embedded, format)).toBe(serializedText);
		},
	);

	it("reads null from an image carrying no document, or only whitespace", () => {
		expect(readCanvasImageDocText(BLANK_PNG, "png")).toBeNull();
		expect(readCanvasImageDocText(BLANK_SVG, "svg")).toBeNull();
		expect(
			readCanvasImageDocText(
				embedCanvasImageSourceText(BLANK_PNG, "png", " \n"),
				"png",
			),
		).toBeNull();
	});
});

describe("toCanvasImagePath", () => {
	it("refuses a relative path and a path not named as a canvas image", async () => {
		await expect(toCanvasImagePath("fig.jis.png")).rejects.toThrow(
			/must be an absolute path/,
		);
		await expect(toCanvasImagePath(join(dirPath, "fig.png"))).rejects.toThrow(
			/must name a canvas image \(\.jis\.png, \.jis\.svg\)/,
		);
		await expect(
			toCanvasImagePath(join(dirPath, "fig.jis.json")),
		).rejects.toThrow(CanvasFileError);
	});

	it("gives a path that need not exist back resolved", async () => {
		const imagePath = join(dirPath, "missing", "fig.jis.png");
		expect(await toCanvasImagePath(imagePath)).toMatch(
			/missing[\\/]fig\.jis\.png$/,
		);
	});

	it("follows a link to a canvas image of the same format", async () => {
		const targetPath = await writeImage("target.jis.png", "png", firstDoc);
		const linkPath = join(dirPath, "link.jis.png");
		await symlink(targetPath, linkPath);
		expect(await toCanvasImagePath(linkPath)).toBe(
			await toCanvasImagePath(targetPath),
		);
	});

	it("refuses a link leading to another kind of file, or to the other format", async () => {
		const textPath = join(dirPath, "secret.txt");
		await writeFile(textPath, "secret");
		const linkToText = join(dirPath, "to-text.jis.png");
		await symlink(textPath, linkToText);
		await expect(toCanvasImagePath(linkToText)).rejects.toThrow(
			/is a link to another kind of file/,
		);

		const svgPath = await writeImage("target.jis.svg", "svg", firstDoc);
		const linkToSvg = join(dirPath, "to-svg.jis.png");
		await symlink(svgPath, linkToSvg);
		await expect(toCanvasImagePath(linkToSvg)).rejects.toThrow(
			/is a link to another kind of file/,
		);
	});
});

describe("loadCanvasImageFile", () => {
	it.each(["png", "svg"] as const)(
		"reads the document embedded in a .jis.%s",
		async (format) => {
			const imagePath = await writeImage(`fig.jis.${format}`, format, firstDoc);
			const loaded = await loadCanvasImageFile(imagePath);
			expect(loaded.doc).toEqual(firstDoc);
			expect(loaded.text).toBe(JSON.stringify(firstDoc));
		},
	);

	it("refuses an image that carries no document", async () => {
		const imagePath = join(dirPath, "plain.jis.png");
		await writeFile(imagePath, BLANK_PNG);
		await expect(loadCanvasImageFile(imagePath)).rejects.toThrow(
			/no jiscribe document is embedded in this \.png/,
		);
	});

	it("refuses a document in an image the parser does not accept", async () => {
		const imagePath = await writeImage(
			"invalid.jis.png",
			"png",
			JSON.parse(
				'{"version":1,"root":[{"id":"a","type":"rect"}]}',
			) as CanvasDoc,
		);
		await expect(loadCanvasImageFile(imagePath)).rejects.toThrow(
			/embedded in the image is not a valid CanvasDoc/,
		);
	});

	it("refuses a missing file", async () => {
		await expect(
			loadCanvasImageFile(join(dirPath, "absent.jis.png")),
		).rejects.toThrow(/failed to read file: .*ENOENT/);
	});
});

describe("readCanvasImageFileText", () => {
	it("reads the embedded text as stored, a document the parser refuses included", async () => {
		const brokenText = '{"version":1,"root":[{"id":"a","type":"rect"}]}';
		const imagePath = await writeImage(
			"invalid.jis.png",
			"png",
			JSON.parse(brokenText) as CanvasDoc,
		);
		await expect(readCanvasImageFileText(imagePath)).resolves.toBe(brokenText);
	});

	it("refuses an image that carries no document, and a path not named as one", async () => {
		const imagePath = join(dirPath, "plain.jis.svg");
		await writeFile(
			imagePath,
			'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>',
		);
		await expect(readCanvasImageFileText(imagePath)).rejects.toThrow(
			/no jiscribe document is embedded in this \.svg/,
		);
		await expect(
			readCanvasImageFileText(join(dirPath, "fig.jis.json")),
		).rejects.toThrow(CanvasFileError);
	});
});

describe("saveCanvasImageFile", () => {
	it.each(["png", "svg"] as const)(
		"replaces a .jis.%s with what drawImage drew for the document",
		async (format) => {
			const imagePath = await writeImage(`fig.jis.${format}`, format, firstDoc);
			const loaded = await loadCanvasImageFile(imagePath);
			const drawImage = vi.fn(drawBlankImage);

			await saveCanvasImageFile(imagePath, editedDoc, {
				...saveOptions,
				drawImage,
				loaded,
			});

			expect(drawImage).toHaveBeenCalledExactlyOnceWith(editedDoc, format);
			expect(new Uint8Array(await readFile(imagePath))).toEqual(
				await drawBlankImage(editedDoc, format),
			);
		},
	);

	it("creates a new image, and the directory it sits in", async () => {
		const imagePath = join(dirPath, "nested", "new.jis.png");
		await saveCanvasImageFile(imagePath, firstDoc, {
			...saveOptions,
			isNewFile: true,
		});
		expect((await loadCanvasImageFile(imagePath)).doc).toEqual(firstDoc);
	});

	it("leaves the image as it was when the document cannot be drawn", async () => {
		const imagePath = await writeImage("fig.jis.png", "png", firstDoc);
		const loaded = await loadCanvasImageFile(imagePath);
		const before = await readFile(imagePath);

		await expect(
			saveCanvasImageFile(imagePath, editedDoc, {
				...saveOptions,
				loaded,
				drawImage: () => Promise.reject(new Error("no browser here")),
			}),
		).rejects.toThrow(/failed to draw the image: no browser here/);
		expect((await readFile(imagePath)).equals(before)).toBe(true);
	});

	it("refuses a drawing that carries another document, or none", async () => {
		const imagePath = await writeImage("fig.jis.png", "png", firstDoc);
		const loaded = await loadCanvasImageFile(imagePath);
		const before = await readFile(imagePath);

		for (const drawImage of [
			() => drawBlankImage(firstDoc, "png"),
			() => Promise.resolve(BLANK_PNG),
		]) {
			await expect(
				saveCanvasImageFile(imagePath, editedDoc, {
					...saveOptions,
					loaded,
					drawImage,
				}),
			).rejects.toThrow(/does not carry the document it was drawn from/);
		}
		expect((await readFile(imagePath)).equals(before)).toBe(true);
	});

	it("refuses a document that adds a finding, before anything is drawn", async () => {
		const imagePath = await writeImage("fig.jis.png", "png", firstDoc);
		const loaded = await loadCanvasImageFile(imagePath);
		const drawImage = vi.fn(drawBlankImage);
		const duplicated = {
			...firstDoc,
			root: [...firstDoc.root, ...firstDoc.root],
		} as CanvasDoc;

		await expect(
			saveCanvasImageFile(imagePath, duplicated, {
				...saveOptions,
				drawImage,
				loaded,
			}),
		).rejects.toThrow(IntroducedDiagnosticsError);
		expect(drawImage).not.toHaveBeenCalled();
	});

	it("refuses to land on an image changed since it was loaded", async () => {
		const imagePath = await writeImage("fig.jis.png", "png", firstDoc);
		const loaded = await loadCanvasImageFile(imagePath);
		const outsideWrite = await drawBlankImage(boxDoc("someone else"), "png");
		await writeFile(imagePath, outsideWrite);

		await expect(
			saveCanvasImageFile(imagePath, editedDoc, { ...saveOptions, loaded }),
		).rejects.toThrow(/was changed by something else/);
		expect(new Uint8Array(await readFile(imagePath))).toEqual(outsideWrite);
	});

	it("refuses to create over an image that appeared meanwhile", async () => {
		const imagePath = await writeImage("fig.jis.png", "png", firstDoc);
		const sizeBefore = (await stat(imagePath)).size;
		await expect(
			saveCanvasImageFile(imagePath, editedDoc, {
				...saveOptions,
				isNewFile: true,
			}),
		).rejects.toThrow(/was created by something else/);
		expect((await stat(imagePath)).size).toBe(sizeBefore);
	});
});

describe("writeCanvasImageFile", () => {
	it.each(["png", "svg"] as const)(
		"writes a new .jis.%s, and the directory it sits in, carrying the document",
		async (format) => {
			const imagePath = join(dirPath, "nested", `new.jis.${format}`);
			const drawImage = vi.fn(drawBlankImage);

			await writeCanvasImageFile(imagePath, firstDoc, drawImage);

			expect(drawImage).toHaveBeenCalledExactlyOnceWith(firstDoc, format);
			expect((await loadCanvasImageFile(imagePath)).doc).toEqual(firstDoc);
		},
	);

	it("replaces an image carrying another diagram, without asking how it was loaded", async () => {
		const imagePath = await writeImage("fig.jis.png", "png", firstDoc);

		await writeCanvasImageFile(imagePath, editedDoc, drawBlankImage);

		expect(new Uint8Array(await readFile(imagePath))).toEqual(
			await drawBlankImage(editedDoc, "png"),
		);
	});

	it("replaces a link at the path rather than writing through it", async () => {
		const linkedPath = await writeImage("elsewhere.jis.png", "png", firstDoc);
		const linkedBefore = await readFile(linkedPath);
		const imagePath = join(dirPath, "out.jis.png");
		await symlink(linkedPath, imagePath);

		await writeCanvasImageFile(imagePath, editedDoc, drawBlankImage);

		expect((await lstat(imagePath)).isSymbolicLink()).toBe(false);
		expect(await readFile(linkedPath)).toEqual(linkedBefore);
		expect((await loadCanvasImageFile(imagePath)).doc).toEqual(editedDoc);
	});

	it("writes a document carrying a finding, which saveCanvasImageFile refuses", async () => {
		const imagePath = join(dirPath, "fig.jis.png");
		const duplicated = {
			...firstDoc,
			root: [...firstDoc.root, ...firstDoc.root],
		} as CanvasDoc;

		await writeCanvasImageFile(imagePath, duplicated, drawBlankImage);

		expect(readCanvasImageSource(await readFile(imagePath), "png")).toBe(
			JSON.stringify(duplicated),
		);
	});

	it("leaves the image as it was when the document cannot be drawn, or the drawing does not carry it", async () => {
		const imagePath = await writeImage("fig.jis.png", "png", firstDoc);
		const before = await readFile(imagePath);

		await expect(
			writeCanvasImageFile(imagePath, editedDoc, () =>
				Promise.reject(new Error("no browser here")),
			),
		).rejects.toThrow(/failed to draw the image: no browser here/);
		await expect(
			writeCanvasImageFile(imagePath, editedDoc, () =>
				drawBlankImage(firstDoc, "png"),
			),
		).rejects.toThrow(/does not carry the document it was drawn from/);
		expect((await readFile(imagePath)).equals(before)).toBe(true);
	});

	it("refuses a path not named as a canvas image, drawing nothing", async () => {
		const drawImage = vi.fn(drawBlankImage);

		await expect(
			writeCanvasImageFile(join(dirPath, "plain.png"), firstDoc, drawImage),
		).rejects.toThrow(CanvasFileError);
		expect(drawImage).not.toHaveBeenCalled();
	});
});
