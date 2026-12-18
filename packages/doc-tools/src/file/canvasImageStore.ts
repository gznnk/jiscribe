import { extname, isAbsolute, resolve } from "node:path";

import type { CanvasDoc } from "@jiscribe/doc";
import {
	extractCanvasSourceFromSvgText,
	insertPngTextChunk,
	PNG_SOURCE_KEYWORD,
	readPngTextChunk,
	replaceCanvasSourceInSvgText,
} from "@jiscribe/doc";

import { getStandardCanvasParser } from "../standardCanvasParser";
import { readFileSnapshot, type FileIdentity } from "./atomicWrite";
import { CanvasFileError } from "./canvasFileError";
import { isCanvasImageName } from "./canvasImageName";
import {
	checkCanvasWrite,
	formatParseResult,
	serializeCanvasFile,
	type LoadedCanvasFile,
	type SaveCanvasFileOptions,
} from "./canvasStore";
import { describeReadFailure } from "./readFailure";
import { realpathDeepestExisting } from "./realpathDeepestExisting";
import { writeCanvasContents } from "./writeCanvasContents";

/** The two images a document can be embedded in. */
export type CanvasImageFormat = "png" | "svg";

/**
 * Reads the image format off a path's extension.
 *
 * @param path Path or bare file name; only its last extension is read, case
 *   ignored, so the name before it need not be a canvas image's
 * @returns null for an extension that is neither `.png` nor `.svg`
 */
export const imageFormatOfPath = (path: string): CanvasImageFormat | null => {
	const extension = extname(path).toLowerCase();
	if (extension === ".png") {
		return "png";
	}
	return extension === ".svg" ? "svg" : null;
};

/**
 * Takes the document embedded in an image out as text.
 *
 * @param image The whole image file. A PNG is read for its `jiscribe` iTXt
 *   chunk, an SVG (decoded as UTF-8) for its `jiscribe:source` element
 * @param format Which of the two embeddings to look for; bytes of the other
 *   format, or of neither, yield null
 * @returns The embedded text, not parsed or validated; null when the image
 *   carries none
 */
export const readCanvasImageSource = (
	image: Uint8Array,
	format: CanvasImageFormat,
): string | null =>
	format === "png"
		? readPngTextChunk(image, PNG_SOURCE_KEYWORD)
		: extractCanvasSourceFromSvgText(new TextDecoder().decode(image));

/**
 * Takes the document embedded in an image out as the text a host compares and
 * hands out for that image: the embedded text with the whitespace around it
 * dropped and one line break after it. An SVG's embedding is read back trimmed
 * and a PNG's as stored, so this is the form both give the same, and the one a
 * text ending in one line break with nothing before it (the canvas's own
 * serialization) comes back as once embedded by {@link embedCanvasImageSourceText}.
 *
 * @param image The whole image file, read as {@link readCanvasImageSource} reads it
 * @param format Which of the two embeddings to look for
 * @returns The normalized text, not parsed or validated; null when the image
 *   carries none, or only whitespace
 */
export const readCanvasImageDocText = (
	image: Uint8Array,
	format: CanvasImageFormat,
): string | null => {
	const trimmedText = readCanvasImageSource(image, format)?.trim() ?? "";
	return trimmedText === "" ? null : `${trimmedText}\n`;
};

/**
 * Puts a text into an image as its embedded source, in place of whatever the
 * image carried.
 *
 * @param image The image to embed into. A PNG gains the chunk or has its
 *   existing one replaced; an SVG must already carry a `jiscribe:source`
 *   element, which the canvas's export writes when asked to include the source
 * @param format Which of the two embeddings `image` takes
 * @param sourceText Embedded exactly as given, neither validated nor trimmed;
 *   an SVG holds it XML-escaped, and reads it back trimmed
 * @returns A new image with the text embedded; its pixels and drawing are
 *   untouched
 * @throws Error when `image` is not a PNG, or is an SVG with no source element
 *   to rewrite
 */
export const embedCanvasImageSourceText = (
	image: Uint8Array,
	format: CanvasImageFormat,
	sourceText: string,
): Uint8Array => {
	if (format === "png") {
		return insertPngTextChunk(image, PNG_SOURCE_KEYWORD, sourceText);
	}
	const svgText = replaceCanvasSourceInSvgText(
		new TextDecoder().decode(image),
		sourceText,
	);
	if (svgText === null) {
		throw new Error(
			"the SVG carries no jiscribe:source element to write the document into",
		);
	}
	return new TextEncoder().encode(svgText);
};

/**
 * Puts a document into an image as its embedded source, in place of whatever
 * the image carried (see {@link embedCanvasImageSourceText}).
 *
 * @param image The image to embed into, as embedCanvasImageSourceText takes it
 * @param format Which of the two embeddings `image` takes
 * @param doc Embedded as `JSON.stringify` gives it, the form the canvas itself
 *   embeds
 * @returns A new image with `doc` embedded; its pixels and drawing are untouched
 * @throws Error when `image` is not a PNG, or is an SVG with no source element
 *   to rewrite
 */
export const embedCanvasImageSource = (
	image: Uint8Array,
	format: CanvasImageFormat,
	doc: CanvasDoc,
): Uint8Array => embedCanvasImageSourceText(image, format, JSON.stringify(doc));

/** The refusal of a path whose name is not a canvas image's. */
const notCanvasImageNameError = (path: string): CanvasFileError =>
	new CanvasFileError(
		`path must name a canvas image (.jis.png, .jis.svg), but got: ${path}`,
	);

/** The format a path that has passed {@link toCanvasImagePath} names. */
const formatOfCanvasImagePath = (imagePath: string): CanvasImageFormat => {
	const format = imageFormatOfPath(imagePath);
	if (format === null) {
		throw notCanvasImageNameError(imagePath);
	}
	return format;
};

/**
 * Check a path as naming an image that carries its diagram, and give back the
 * form every caller works from. The image counterpart of toCanvasFilePath, with
 * the same rules: absolute, named for what it is, resolved through its links.
 *
 * @param path The path as given; must be absolute and end in `.jis.png` or
 *   `.jis.svg` (case is ignored). The file need not exist
 * @returns The resolved path. When the file is itself a link, this is where the
 *   link leads, so a write updates the target instead of replacing the link.
 *   Its format is the one `path` names
 * @throws CanvasFileError when the path is relative, names another kind of
 *   file, leads through a link to anything but a canvas image of the same
 *   format, or cannot be resolved (a link cycle, an unreadable directory)
 */
export async function toCanvasImagePath(path: string): Promise<string> {
	if (!isAbsolute(path)) {
		throw new CanvasFileError(
			`path must be an absolute path, but got: ${path}`,
		);
	}
	if (!isCanvasImageName(path)) {
		throw notCanvasImageNameError(path);
	}

	let canonicalPath: string;
	try {
		canonicalPath = await realpathDeepestExisting(resolve(path));
	} catch (error) {
		const reason = error instanceof Error ? error.message : String(error);
		throw new CanvasFileError(`failed to resolve path: ${reason}`);
	}
	// A link named like a canvas image can lead anywhere, and to an image of the
	// other format: read or written as the format its name gives, either would
	// be taken for what it is not. The target is not named, so the refusal
	// reveals nothing about it
	if (
		!isCanvasImageName(canonicalPath) ||
		imageFormatOfPath(canonicalPath) !== imageFormatOfPath(path)
	) {
		throw new CanvasFileError(
			`path must name a canvas image (.jis.png, .jis.svg), but ${path} is a link to another kind of file`,
		);
	}
	return canonicalPath;
}

/**
 * Reads the image at a path that has passed {@link toCanvasImagePath}, and takes
 * the document embedded in it out as text, together with the file's identity.
 *
 * @param imagePath The resolved path, which is the one read
 * @param path The path as given, which the message names
 * @throws CanvasFileError when the file cannot be read or carries no document
 */
const readCanvasImageSnapshot = async (
	imagePath: string,
	path: string,
): Promise<{ text: string; identity: FileIdentity }> => {
	const format = formatOfCanvasImagePath(imagePath);

	let image: Uint8Array;
	let identity: FileIdentity;
	try {
		const snapshot = await readFileSnapshot(imagePath);
		image = snapshot.contents;
		identity = snapshot.identity;
	} catch (error) {
		throw new CanvasFileError(describeReadFailure(path, error), {
			cause: error,
		});
	}

	const text = readCanvasImageSource(image, format);
	if (text === null) {
		throw new CanvasFileError(
			`no jiscribe document is embedded in this .${format}, so there is nothing to edit: ${path}`,
		);
	}
	return { text, identity };
};

/**
 * Read the image at an absolute path and return the document embedded in it as
 * text, without validating it. The image counterpart of readCanvasFileText, for
 * a caller that diagnoses a broken document.
 *
 * @param path Named as a canvas image ({@link toCanvasImagePath}); the file
 *   must exist
 * @returns The embedded text exactly as stored, not the file's bytes
 * @throws CanvasFileError when the path is refused, the file cannot be read, or
 *   the image carries no document
 */
export async function readCanvasImageFileText(path: string): Promise<string> {
	return (await readCanvasImageSnapshot(await toCanvasImagePath(path), path))
		.text;
}

/**
 * Read the image at an absolute path and return the document embedded in it,
 * validated, together with the text it was parsed from. The image counterpart
 * of loadCanvasFile.
 *
 * @param path Named as a canvas image ({@link toCanvasImagePath}); the file
 *   must exist
 * @returns `text` is the embedded text, not the file's bytes; `identity` is the
 *   file's own, so a write-back refuses to land once the image has changed
 * @throws CanvasFileError when the path is refused, the file cannot be read,
 *   the image carries no document, or the document is not a valid CanvasDoc
 */
export async function loadCanvasImageFile(
	path: string,
): Promise<LoadedCanvasFile> {
	const { text, identity } = await readCanvasImageSnapshot(
		await toCanvasImagePath(path),
		path,
	);
	const result = getStandardCanvasParser().parse(text);
	if (result.kind !== "ok") {
		throw new CanvasFileError(
			`the document embedded in the image is not a valid CanvasDoc:\n${formatParseResult(result)}`,
		);
	}
	return { doc: result.doc, text, identity };
}

/**
 * How {@link saveCanvasImageFile} is to treat the image it writes over, and
 * what draws the new one.
 */
export type SaveCanvasImageFileOptions = SaveCanvasFileOptions & {
	/**
	 * Draws the document as an image of the given format, with that document
	 * embedded in it ({@link embedCanvasImageSource}). Drawing takes a browser,
	 * which this package does not have, so the caller brings it. An image that
	 * comes back carrying anything else as its source is refused, and a throw
	 * refuses the write.
	 */
	drawImage: (doc: CanvasDoc, format: CanvasImageFormat) => Promise<Uint8Array>;
};

/**
 * Validate a CanvasDoc, draw it, and replace the image with the drawing and the
 * document together. The image counterpart of saveCanvasFile.
 *
 * The picture and the document an image carries are only ever written as one:
 * there is no write of the document alone, so an image never shows a drawing
 * older than the document inside it. A document that cannot be drawn is not
 * written.
 *
 * The findings check, the bound on coordinates, the atomic replacement and the
 * refusal over a file changed since it was loaded are the ones saveCanvasFile applies
 * (checkCanvasWrite, writeCanvasContents).
 *
 * @param path Absolute path to write to, named as a canvas image
 *   ({@link toCanvasImagePath}). The parent directory is created when missing
 * @param doc The document to draw and embed
 * @param options The validator's name for the refusal message, the image as
 *   `doc` was loaded from it, whether the bound on coordinates is checked, and
 *   what draws the new one
 * @throws CanvasFileError when the document is refused (an
 *   {@link IntroducedDiagnosticsError}), it cannot be drawn, the drawing does
 *   not carry `doc`, the image changed after it was loaded, or the write fails;
 *   the file is left as it was
 */
export async function saveCanvasImageFile(
	path: string,
	doc: CanvasDoc,
	options: SaveCanvasImageFileOptions,
): Promise<void> {
	const imagePath = await toCanvasImagePath(path);
	const expectedIdentity = checkCanvasWrite(serializeCanvasFile(doc), options);
	await drawAndWriteCanvasImage(
		imagePath,
		path,
		doc,
		options.drawImage,
		expectedIdentity,
	);
}

/**
 * Draw a CanvasDoc and write the drawing, carrying the document, to an image,
 * replacing whatever is at the path. Unlike {@link saveCanvasImageFile} the
 * document is not checked for findings and the file is not held to one loaded
 * earlier: for writing out a document read from elsewhere, not for an edit of
 * the image itself.
 *
 * The drawing and the document land in one atomic write, and a document that
 * cannot be drawn is not written, as with saveCanvasImageFile.
 *
 * @param path Absolute path to write to, named as a canvas image and already
 *   resolved ({@link toCanvasImagePath}): it is written as given and not
 *   resolved again, so the path a caller checked is the path written, and a
 *   link put there since is replaced rather than followed. The parent
 *   directory is created when missing; a file there, an image carrying
 *   another diagram included, is replaced
 * @param doc The document to draw and embed, written as it is
 * @param drawImage What draws `doc`, as {@link SaveCanvasImageFileOptions}'s
 *   `drawImage`: the image it returns has to carry `doc` already
 * @throws CanvasFileError when the path is refused, `doc` cannot be drawn, the
 *   drawing does not carry `doc`, or the write fails; the file is left as it was
 */
export async function writeCanvasImageFile(
	path: string,
	doc: CanvasDoc,
	drawImage: SaveCanvasImageFileOptions["drawImage"],
): Promise<void> {
	if (!isCanvasImageName(path)) {
		// Resolving would say the same, but the path is taken as resolved already
		throw notCanvasImageNameError(path);
	}
	await drawAndWriteCanvasImage(path, path, doc, drawImage, undefined);
}

/**
 * The part of every image write after its checks: draws `doc`, makes sure the
 * drawing carries it, and writes the drawing.
 *
 * @param imagePath The path toCanvasImagePath resolved, which is written
 * @param path The path as given, which the messages name
 * @param expectedIdentity As writeCanvasContents takes it: what the file must
 *   still be for the write to land, undefined to replace whatever is there
 */
const drawAndWriteCanvasImage = async (
	imagePath: string,
	path: string,
	doc: CanvasDoc,
	drawImage: SaveCanvasImageFileOptions["drawImage"],
	expectedIdentity: FileIdentity | null | undefined,
): Promise<void> => {
	const format = formatOfCanvasImagePath(imagePath);
	let image: Uint8Array;
	try {
		image = await drawImage(doc, format);
	} catch (error) {
		const reason = error instanceof Error ? error.message : String(error);
		throw new CanvasFileError(`failed to draw the image: ${reason}`, {
			cause: error,
		});
	}
	if (readCanvasImageSource(image, format) !== JSON.stringify(doc)) {
		throw new CanvasFileError(
			`refused to write: the image drawn for ${path} does not carry the document it was drawn from`,
		);
	}

	await writeCanvasContents(imagePath, image, expectedIdentity);
};
