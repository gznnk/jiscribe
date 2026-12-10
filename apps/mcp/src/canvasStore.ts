// The canvas file layer as the tools reach it. The layer itself is
// @jiscribe/doc-tools/file; runtime.ts, canvasFileLock.ts and server.ts call it
// through this module, so a test can stand in for one function with vi.mock.
//
// A tool's path names a canvas file or an image carrying its diagram (.jis.png /
// .jis.svg). toCanvasDocPath decides which, and every function here goes by the
// kind of the path it resolved: a resolved path keeps its kind, toCanvasImagePath
// refusing a link to another kind or format.

import type { CanvasDoc } from "@jiscribe/doc";
import {
	CanvasFileError,
	isCanvasImageName,
	isErrnoWithCode,
	loadCanvasFile as loadCanvasFileFromDisk,
	loadCanvasImageFile,
	readCanvasFileText as readCanvasFileTextFromDisk,
	readCanvasImageFileText,
	saveCanvasFile as saveCanvasFileWithOptions,
	saveCanvasImageFile,
	toCanvasFilePath,
	toCanvasImagePath,
	type CanvasImageFormat,
	type LoadedCanvasFile,
} from "@jiscribe/doc-tools/file";

export {
	CANVAS_FILE_EXTENSIONS,
	CANVAS_IMAGE_EXTENSIONS,
	CanvasFileError,
	createEmptyCanvasDoc,
	diagnoseImageSources,
	embedCanvasImageSource,
	ensureCanvasFile,
	IntroducedDiagnosticsError,
	isCanvasImageName,
	realpathDeepestExisting,
	serializeCanvasFile,
	writeCanvasImageFile,
	writeFileAtomically,
} from "@jiscribe/doc-tools/file";
export type {
	CanvasImageFormat,
	LoadedCanvasFile,
} from "@jiscribe/doc-tools/file";

/** The name the refusal of a write that would add a finding gives the validation */
const VALIDATOR_NAME = "diagnose_canvas";

/**
 * Check a tool's path as naming a canvas file or an image carrying its diagram,
 * and give back the form every caller works from: the lock key, the change-log
 * key and the path read and written.
 *
 * @param path The path as the AI gave it; must be absolute. One named
 *   `.jis.png` / `.jis.svg` goes through toCanvasImagePath, anything else
 *   through toCanvasFilePath
 * @returns The path resolved through its links, of the same kind as `path`
 * @throws CanvasFileError when the gate of that kind refuses the path
 */
export const toCanvasDocPath = (path: string): Promise<string> =>
	isCanvasImageName(path) ? toCanvasImagePath(path) : toCanvasFilePath(path);

/**
 * Re-throw a read failure on a path with no file behind it as one saying what
 * to do about it; any other error passes through unchanged. open_canvas creates
 * a missing file of either kind.
 */
const explainMissingFile = (filePath: string, error: unknown): never => {
	if (
		error instanceof CanvasFileError &&
		isErrnoWithCode(error.cause, "ENOENT")
	) {
		throw new CanvasFileError(
			`${filePath} does not exist yet; open_canvas creates it as an empty canvas (headless: true opens no window), then call this again`,
		);
	}
	throw error;
};

/**
 * Read and parse a canvas file, or the document embedded in an image (see
 * loadCanvasFile and loadCanvasImageFile in @jiscribe/doc-tools/file).
 *
 * @param path Absolute path as toCanvasDocPath resolved it
 * @throws CanvasFileError saying what to do when nothing is at the path
 */
export const loadCanvasFile = (path: string): Promise<LoadedCanvasFile> =>
	(isCanvasImageName(path)
		? loadCanvasImageFile(path)
		: loadCanvasFileFromDisk(path)
	).catch((error: unknown) => explainMissingFile(path, error));

/**
 * Read a canvas file's text, or the text embedded in an image, without
 * validating it (see readCanvasFileText and readCanvasImageFileText in
 * @jiscribe/doc-tools/file).
 *
 * @param path Absolute path as toCanvasDocPath resolved it
 * @throws CanvasFileError saying what to do when nothing is at the path, and
 *   for an image that carries no document
 */
export const readCanvasFileText = (path: string): Promise<string> =>
	(isCanvasImageName(path)
		? readCanvasImageFileText(path)
		: readCanvasFileTextFromDisk(path)
	).catch((error: unknown) => explainMissingFile(path, error));

/**
 * Where the document saveCanvasFile writes came from, which decides what the
 * file must still be for the write to land (see SaveCanvasFileOptions in
 * @jiscribe/doc-tools/file)
 */
export type CanvasFileWriteOrigin =
	| {
			/** The file as the document was loaded from it */
			loaded: LoadedCanvasFile;
	  }
	| {
			/**
			 * The file was found missing and is being created: the write is refused
			 * when something has appeared at the path since
			 */
			isNewFile: true;
	  };

/**
 * Validate a CanvasDoc and write it back, refusing with what `diagnose_canvas`
 * would add (see saveCanvasFile and saveCanvasImageFile in
 * @jiscribe/doc-tools/file). An image is replaced with a fresh drawing of `doc`
 * carrying `doc`, in one write.
 *
 * @param path Absolute path as toCanvasDocPath resolved it
 * @param doc The CanvasDoc to write out
 * @param origin The file as `doc` was loaded from it, or that it is being
 *   created
 * @param drawImage What draws an image; required for an image and unused for a
 *   canvas file
 * @throws Error when `path` names an image and no `drawImage` is given, which is
 *   the caller's mistake rather than the user's
 */
export const saveCanvasFile = (
	path: string,
	doc: CanvasDoc,
	origin: CanvasFileWriteOrigin,
	drawImage?: (
		doc: CanvasDoc,
		format: CanvasImageFormat,
	) => Promise<Uint8Array>,
): Promise<void> => {
	if (!isCanvasImageName(path)) {
		return saveCanvasFileWithOptions(path, doc, {
			validatorName: VALIDATOR_NAME,
			...origin,
		});
	}
	if (drawImage === undefined) {
		throw new Error(`saving ${path} needs something to draw the image with`);
	}
	return saveCanvasImageFile(path, doc, {
		validatorName: VALIDATOR_NAME,
		...origin,
		drawImage,
	});
};
