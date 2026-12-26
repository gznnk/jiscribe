import { open, stat } from "node:fs/promises";
import path from "node:path";

import type { CanvasDoc, ObjectDoc } from "@jiscribe/doc";
import { resolveDocImageMimeType, splitDocRelativePath } from "@jiscribe/doc";

import { isInsideRoot } from "./isInsideRoot";
import { isErrnoWithCode } from "./nodeErrors";
import { realpathDeepestExisting } from "./realpathDeepestExisting";
import type { Diagnostic } from "../Diagnostic";
import { flattenFileObjects } from "../flattenObjects";

/** What a reader sees where an image cannot be drawn, and the two ways out of it. */
const PLACEHOLDER_CONSEQUENCE =
	"so the canvas draws a placeholder box in its place; put the file under the diagram's directory, or correct src to name the file there";

/** What a reader sees where a file in place is no image, and the two ways out of it. */
const NOT_AN_IMAGE_CONSEQUENCE =
	"so the canvas draws a placeholder box in its place; replace the file with a real image, or correct src to name one";

/** How much of a file is read to tell what kind of image it holds; never the whole file. */
const IMAGE_HEAD_BYTE_COUNT = 512;

const readFileHead = async (filePath: string): Promise<Buffer> => {
	const handle = await open(filePath, "r");
	try {
		const head = Buffer.alloc(IMAGE_HEAD_BYTE_COUNT);
		const { bytesRead } = await handle.read(head, 0, IMAGE_HEAD_BYTE_COUNT, 0);
		return head.subarray(0, bytesRead);
	} finally {
		await handle.close();
	}
};

const PNG_SIGNATURE = Buffer.from([
	0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);
const JPEG_SIGNATURE = Buffer.from([0xff, 0xd8, 0xff]);
const AVIF_BRANDS = new Set(["avif", "avis"]);

const asciiAt = (head: Buffer, offset: number, length: number): string =>
	head.length < offset + length
		? ""
		: head.toString("latin1", offset, offset + length);

/** An ISOBMFF `ftyp` box naming AVIF as its major brand or as any compatible brand within `head`. */
const isAvif = (head: Buffer): boolean => {
	if (asciiAt(head, 4, 4) !== "ftyp") {
		return false;
	}
	if (AVIF_BRANDS.has(asciiAt(head, 8, 4))) {
		return true;
	}
	// Compatible brands follow the major brand and its minor version, to the box's end.
	const boxEnd = Math.min(head.readUInt32BE(0), head.length);
	for (let offset = 16; offset + 4 <= boxEnd; offset += 4) {
		if (AVIF_BRANDS.has(asciiAt(head, offset, 4))) {
			return true;
		}
	}
	return false;
};

/**
 * Whether the bytes open as one of the raster formats an image `src` may name
 * (`resolveDocImageMimeType`). Chromium picks the decoder by these bytes, not
 * by the type the file is served as, so a JPEG named `.png` still draws.
 */
const hasRasterImageSignature = (head: Buffer): boolean => {
	const gifVersion = asciiAt(head, 0, 6);
	return (
		head.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE) ||
		head.subarray(0, JPEG_SIGNATURE.length).equals(JPEG_SIGNATURE) ||
		gifVersion === "GIF87a" ||
		gifVersion === "GIF89a" ||
		(asciiAt(head, 0, 4) === "RIFF" && asciiAt(head, 8, 4) === "WEBP") ||
		asciiAt(head, 0, 2) === "BM" ||
		isAvif(head)
	);
};

const UTF8_BOM = Buffer.from([0xef, 0xbb, 0xbf]);
/** XML's white space: space, tab, carriage return and line feed. */
const XML_WHITE_SPACE_BYTES = new Set([0x20, 0x09, 0x0d, 0x0a]);

/**
 * Whether the bytes open as markup: `<` after any BOM and white space. The
 * `<svg` itself is not looked for, an XML declaration, a comment or a DOCTYPE
 * usually coming first.
 */
const opensAsMarkup = (head: Buffer): boolean => {
	let offset = head.subarray(0, UTF8_BOM.length).equals(UTF8_BOM)
		? UTF8_BOM.length
		: 0;
	while (offset < head.length && XML_WHITE_SPACE_BYTES.has(head[offset])) {
		offset += 1;
	}
	return head[offset] === "<".charCodeAt(0);
};

/**
 * Whether Chromium can draw a file of this extension with these first bytes.
 * An SVG is read as one only when served as `image/svg+xml`, i.e. named `.svg`,
 * and a `.svg` is read as nothing else.
 */
const isDrawableImageHead = (src: string, head: Buffer): boolean =>
	resolveDocImageMimeType(src) === "image/svg+xml"
		? !hasRasterImageSignature(head) && opensAsMarkup(head)
		: hasRasterImageSignature(head);

const toError = (object: ObjectDoc, message: string): Diagnostic => ({
	severity: "error",
	objectId: object.id,
	message,
});

/**
 * The finding about one image's `src`, or null when it names a regular file
 * inside the diagram's directory that opens as an image. Never names the path
 * a link resolves to: the `src` as written is all a message quotes.
 *
 * @param docDirPath - The directory the `.jis` sits in, as the caller spelled it
 * @param realDocDirPath - The same directory resolved through its links, which containment is judged against
 */
const diagnoseImageSource = async (
	object: ObjectDoc,
	src: string,
	docDirPath: string,
	realDocDirPath: string,
): Promise<Diagnostic | null> => {
	const segments = splitDocRelativePath(src);
	if (segments === null) {
		return toError(
			object,
			`src "${src}" is not a path relative to the diagram's own directory (no leading "/", no "." or ".." segment, no backslash, scheme or drive letter), which every host refuses, ${PLACEHOLDER_CONSEQUENCE}`,
		);
	}
	if (resolveDocImageMimeType(src) === null) {
		return toError(
			object,
			`src "${src}" does not end in an image file extension the hosts serve, ${PLACEHOLDER_CONSEQUENCE}`,
		);
	}
	const imagePath = path.join(docDirPath, ...segments);
	let realImagePath: string;
	try {
		realImagePath = await realpathDeepestExisting(imagePath);
	} catch {
		// No code: what made the walk fail may lie outside the diagram's directory,
		// which is not this check's to describe.
		return toError(
			object,
			`src "${src}" cannot be resolved to a file, ${PLACEHOLDER_CONSEQUENCE}`,
		);
	}
	if (!isInsideRoot(realDocDirPath, realImagePath)) {
		return {
			severity: "warning",
			objectId: object.id,
			message: `src "${src}" leads through a symbolic link to a file outside the diagram's directory: the MCP viewer refuses such an image and draws a placeholder box in its place (the other hosts follow the link and read it); move the file under the diagram's directory`,
		};
	}
	try {
		const imageStats = await stat(imagePath);
		if (!imageStats.isFile()) {
			return toError(
				object,
				`src "${src}" names something that is not a regular file (a directory, say), ${PLACEHOLDER_CONSEQUENCE}`,
			);
		}
		if (isDrawableImageHead(src, await readFileHead(imagePath))) {
			return null;
		}
		return toError(
			object,
			resolveDocImageMimeType(src) === "image/svg+xml"
				? `src "${src}" names a file that is not SVG markup, ${NOT_AN_IMAGE_CONSEQUENCE}`
				: `src "${src}" names a file that is not a PNG, JPEG, GIF, WebP, BMP or AVIF image, ${NOT_AN_IMAGE_CONSEQUENCE}`,
		);
	} catch (error) {
		if (isErrnoWithCode(error, "ENOENT")) {
			return toError(
				object,
				`src "${src}" names a file that does not exist, ${PLACEHOLDER_CONSEQUENCE}`,
			);
		}
		const code = (error as NodeJS.ErrnoException).code ?? "unknown error";
		return toError(
			object,
			`src "${src}" cannot be read (${code}), ${PLACEHOLDER_CONSEQUENCE}`,
		);
	}
};

/** The finding with the canvas object holding its image, when one does. */
const placeFinding = (
	finding: Diagnostic,
	canvasId: string | undefined,
): Diagnostic => (canvasId === undefined ? finding : { ...finding, canvasId });

/**
 * Checks that every `image` in the document names a file a host can draw, the
 * way the hosts resolve it: `src` relative to the `.jis` file's own directory
 * (`splitDocRelativePath`), an image extension (`resolveDocImageMimeType`), a
 * regular file there, and contents that open as an image Chromium draws under
 * that extension (a raster format's signature whatever the raster extension,
 * markup for a `.svg`; only the head of the file is read). An image failing any
 * of these is drawn as a placeholder box, which is an error. A file that opens
 * right and is broken further in passes: what the browser makes of the rest is
 * not judged. An image reached through a link leading out of the
 * directory is a warning: the MCP viewer refuses it, the CLI's render and
 * preview and the VSCode extension follow the link and draw it.
 *
 * Kept apart from `diagnoseDoc`, which reads no file; the CLI's `diagnose` and
 * the MCP `diagnose_canvas` run this after it on a document that validated.
 *
 * @param doc - A parsed document, as `validateDoc` returns; images inside groups and inside canvas objects' embedded documents are checked along with the ones at the root
 * @param canvasFilePath - Absolute path of the `.jis` the document was read from (as `toCanvasFilePath` resolves it, say); only its directory is used, and no message quotes it or anything resolved from it
 * @returns At most one diagnostic per image, in drawing order, each on the image's id (and the canvas object's, `canvasId`, for one inside a canvas object); empty when every image's file is in place and opens as an image
 */
export const diagnoseImageSources = async (
	doc: CanvasDoc,
	canvasFilePath: string,
): Promise<Diagnostic[]> => {
	const images = flattenFileObjects(doc).flatMap(({ object, canvasId }) => {
		const src = (object as { src?: unknown }).src;
		return object.type === "image" && typeof src === "string"
			? [{ object, src, canvasId }]
			: [];
	});
	if (images.length === 0) {
		return [];
	}
	const docDirPath = path.dirname(canvasFilePath);
	let realDocDirPath: string;
	try {
		realDocDirPath = await realpathDeepestExisting(docDirPath);
	} catch {
		return images.map(({ object, src, canvasId }) =>
			placeFinding(
				toError(
					object,
					`src "${src}" cannot be resolved to a file, ${PLACEHOLDER_CONSEQUENCE}`,
				),
				canvasId,
			),
		);
	}
	const findings = await Promise.all(
		images.map(async ({ object, src, canvasId }) => {
			const finding = await diagnoseImageSource(
				object,
				src,
				docDirPath,
				realDocDirPath,
			);
			return finding === null ? null : placeFinding(finding, canvasId);
		}),
	);
	return findings.filter((finding): finding is Diagnostic => finding !== null);
};
