import { access, readFile } from "node:fs/promises";
import { basename, isAbsolute, resolve } from "node:path";

import type { CanvasDoc, CanvasParseResult } from "@jiscribe/doc";

import { formatDiagnostics } from "../formatDiagnostics";
import { getStandardCanvasParser } from "../standardCanvasParser";
import { readFileSnapshot, type FileIdentity } from "./atomicWrite";
import { CanvasFileError, IntroducedDiagnosticsError } from "./canvasFileError";
import { findIntroducedDiagnostics } from "./introducedDiagnostics";
import {
	findIntroducedGeometryValuesOverMax,
	formatGeometryValuesOverMax,
} from "./introducedGeometryValuesOverMax";
import { describeReadFailure } from "./readFailure";
import { realpathDeepestExisting } from "./realpathDeepestExisting";
import { writeCanvasContents } from "./writeCanvasContents";

export { CanvasFileError, IntroducedDiagnosticsError };

/**
 * The extensions a canvas document is allowed to carry. A path ending in none of
 * them is refused, so a caller handed the wrong file never rewrites it as a canvas.
 */
export const CANVAS_FILE_EXTENSIONS = [
	".jis",
	".jis.json",
	".jiscribe",
	".jiscribe.json",
] as const;

/**
 * Whether a path is named as a canvas file: its file name ends in one of
 * {@link CANVAS_FILE_EXTENSIONS} with something before it.
 *
 * The name is the whole test, the one {@link toCanvasFilePath} refuses a path by;
 * `isCanvasImageName` is the test for an image carrying a diagram.
 *
 * @param path - Path or bare file name; only its last segment is read, with case ignored (`Notes.JIS` matches), and the file need not exist. A name that is the extension alone (`.jis`) does not match, where `isCanvasImageName` takes a bare `.jis.png`
 */
export const hasCanvasFileExtension = (path: string): boolean => {
	const fileName = basename(path).toLowerCase();
	return CANVAS_FILE_EXTENSIONS.some(
		(extension) =>
			fileName.endsWith(extension) && fileName.length > extension.length,
	);
};

/**
 * Check a path as naming a canvas file and give back the form every caller works
 * from.
 *
 * This is the single gate every function here passes a path through. A relative
 * path is refused rather than resolved: the process's cwd need not be the
 * directory whoever wrote the path meant. The path is resolved through its
 * symbolic links, so anything a caller keys by it (a lock, a change log) and
 * the file actually read and written are the same string for the same file
 * however it was spelled (`/tmp` against `/private/tmp`, a linked project
 * directory).
 *
 * @param path The path as given; must be absolute and end in one of
 *   `.jis`, `.jis.json`, `.jiscribe` or `.jiscribe.json` (case is ignored). The
 *   file need not exist: the deepest existing ancestor is resolved and the rest
 *   joined back on (see realpathDeepestExisting)
 * @returns The resolved path. When the file is itself a link, this is where the
 *   link leads, so a write updates the target instead of replacing the link
 * @throws CanvasFileError when the path is relative, names another kind of file,
 *   leads through a link to another kind of file, or cannot be resolved (a link
 *   cycle, an unreadable directory)
 */
export async function toCanvasFilePath(path: string): Promise<string> {
	if (!isAbsolute(path)) {
		throw new CanvasFileError(
			`path must be an absolute path, but got: ${path}`,
		);
	}
	if (!hasCanvasFileExtension(path)) {
		throw new CanvasFileError(
			`path must name a canvas file (${CANVAS_FILE_EXTENSIONS.join(", ")}), but got: ${path}`,
		);
	}

	let canonicalPath: string;
	try {
		canonicalPath = await realpathDeepestExisting(resolve(path));
	} catch (error) {
		const reason = error instanceof Error ? error.message : String(error);
		throw new CanvasFileError(`failed to resolve path: ${reason}`);
	}
	// A link named like a canvas can lead anywhere; reading through it would put
	// the target's first line into the parse error, and writing would overwrite it.
	// The target is not named, so the refusal reveals nothing about it either
	if (!hasCanvasFileExtension(canonicalPath)) {
		throw new CanvasFileError(
			`path must name a canvas file (${CANVAS_FILE_EXTENSIONS.join(", ")}), but ${path} is a link to another kind of file`,
		);
	}
	return canonicalPath;
}

/**
 * Read the file at an absolute path as a string.
 *
 * No validation of the contents is performed, so a caller that wants to diagnose
 * a broken file uses this one.
 *
 * @param path Named as a canvas file ({@link toCanvasFilePath}); the file must
 *   exist
 * @returns The text decoded as UTF-8, exactly as stored
 * @throws CanvasFileError when the path is refused or the file cannot be read
 */
export async function readCanvasFileText(path: string): Promise<string> {
	const filePath = await toCanvasFilePath(path);

	try {
		return await readFile(filePath, "utf8");
	} catch (error) {
		throw new CanvasFileError(describeReadFailure(path, error), {
			cause: error,
		});
	}
}

/** A canvas file as {@link loadCanvasFile} read it. */
export type LoadedCanvasFile = {
	/** The document the parser made of it. */
	doc: CanvasDoc;
	/**
	 * The document's text exactly as read — the file's own text, or for an image
	 * the text embedded in it — which is what a write-back compares its result
	 * against ({@link saveCanvasFile}).
	 */
	text: string;
	/**
	 * The file as it was when read. A write-back refuses to land once the file
	 * has changed from it ({@link saveCanvasFile}).
	 */
	identity: FileIdentity;
};

/**
 * Read the `.jis` at an absolute path and return it as a validated
 * CanvasDoc, together with the text it was parsed from.
 *
 * It goes through the canvas parser loaded with the shipped shape set (the one
 * `validateDoc` runs) at load time, so no modification is let near an
 * invalid file (appending to a broken doc would only spread how it is broken).
 * Warnings do not refuse the load; `doc` is then without what they report.
 *
 * @param path Named as a canvas file ({@link toCanvasFilePath}); the file must
 *   exist
 * @throws CanvasFileError when the path is refused, the file cannot be read, or
 *   its text does not parse (the message carries {@link formatParseResult})
 */
export async function loadCanvasFile(path: string): Promise<LoadedCanvasFile> {
	const filePath = await toCanvasFilePath(path);

	let text: string;
	let identity: FileIdentity;
	try {
		const snapshot = await readFileSnapshot(filePath);
		text = snapshot.contents.toString("utf8");
		identity = snapshot.identity;
	} catch (error) {
		throw new CanvasFileError(describeReadFailure(path, error), {
			cause: error,
		});
	}

	const result = getStandardCanvasParser().parse(text);
	if (result.kind !== "ok") {
		throw new CanvasFileError(
			`file is not a valid CanvasDoc:\n${formatParseResult(result)}`,
		);
	}

	return { doc: result.doc, text, identity };
}

/** How {@link saveCanvasFile} is to treat the file it writes over. */
export type SaveCanvasFileOptions = {
	/**
	 * The name the caller's user knows the validation by (an MCP tool, a CLI
	 * command), put into the refusal message as it is: `refused to write (the edit
	 * would add this to what <validatorName> reports for the file)`.
	 */
	validatorName: string;
	/**
	 * Whether the document holds only values the file, or the image it came
	 * from, already held — an undo putting back what the file held before, an
	 * extract copying out what an image carries — so a coordinate or size past
	 * `GEOMETRY_MAGNITUDE_MAX` is not held against it. The findings check runs
	 * all the same. Omitted as false.
	 */
	skipsGeometryMaxCheck?: boolean;
} & (
	| {
			/**
			 * The file as `doc` was loaded from it ({@link loadCanvasFile}): a
			 * finding its text already carried is not held against the write, and
			 * the write is refused if the file has changed from it since. Omitted
			 * for a file being created, where any finding refuses it and whatever
			 * is there is replaced.
			 */
			loaded?: LoadedCanvasFile;
			/** Not with `loaded`: a loaded file is one that exists. */
			isNewFile?: false;
	  }
	| {
			/** Not with `isNewFile`: a new file was loaded from nothing. */
			loaded?: undefined;
			/**
			 * For a file the caller found missing and is creating: the write is
			 * refused if something has appeared at the path since, rather than
			 * replacing it.
			 */
			isNewFile: true;
	  }
);

/**
 * The checks every write-back starts with, for a canvas file and for an image
 * carrying one alike: refuses a document that adds a finding or takes a shape
 * that held no coordinate or size past `GEOMETRY_MAGNITUDE_MAX` past it
 * (findIntroducedGeometryValuesOverMax), and says what the file must still be
 * for the write to land.
 *
 * @param serialized The document as a canvas file's text
 *   ({@link serializeCanvasFile}), which is what the findings are read from
 * @param options The validator's name for the refusal message, the file as
 *   the document was loaded from it, and whether the bound on coordinates is
 *   checked
 * @returns What writeCanvasContents takes as `expectedIdentity`: the loaded
 *   file's identity, null for a file that must still be missing, undefined to
 *   replace whatever is there
 * @throws IntroducedDiagnosticsError when the document carries a finding the
 *   loaded text did not, or a shape past the bound that held none in it (with
 *   no `loaded`, any shape past it)
 */
export const checkCanvasWrite = (
	serialized: string,
	options: SaveCanvasFileOptions,
): FileIdentity | null | undefined => {
	const { loaded, validatorName, isNewFile, skipsGeometryMaxCheck } = options;
	const introduced = findIntroducedDiagnostics(loaded?.text, serialized);
	if (introduced.length > 0) {
		throw new IntroducedDiagnosticsError(
			`refused to write (the edit would add this to what ${validatorName} reports for the file):\n${formatDiagnostics(introduced)}`,
		);
	}
	if (skipsGeometryMaxCheck !== true) {
		const overMax = findIntroducedGeometryValuesOverMax(
			loaded?.text,
			serialized,
		);
		if (overMax.length > 0) {
			throw new IntroducedDiagnosticsError(
				formatGeometryValuesOverMax(overMax),
			);
		}
	}
	if (loaded !== undefined) {
		return loaded.identity;
	}
	return isNewFile === true ? null : undefined;
};

/**
 * Validate a CanvasDoc and then write it back to the file.
 *
 * The text about to be written goes through `validateDoc`, and a document
 * carrying any finding the file it was loaded from did not is refused with
 * diagnostics instead of being written. That covers an invalid document: the
 * file loaded through the same parser, so every error in the result is one the
 * edit introduced. This is what keeps a broken `.jis` from being left behind. A
 * warning is refused too: a field the parser only warns about is one it drops on
 * the next save, so a write carrying one would otherwise succeed and leave the
 * value to vanish. A finding counts as the one already there when it names the
 * same object id, property and complaint, wherever the object moved. A shape
 * taken past `GEOMETRY_MAGNITUDE_MAX` is refused as well, unless it was past it
 * already (see checkCanvasWrite).
 *
 * The replacement is atomic (prepareAtomicWrite), so a watcher and
 * outside editors never see it half written. A file written since it was loaded,
 * by a writer outside the caller's own serialisation (an editor, another
 * process), is not written over: the write is refused and that change kept. The
 * check sits right before the rename and narrows the gap to it without closing it
 * (see PreparedAtomicWrite.commitIfUnchanged).
 *
 * @param path Absolute path to write to, named as a canvas file
 *   ({@link toCanvasFilePath}). The parent directory is created when missing
 * @param doc Serialised with {@link serializeCanvasFile}; it is that text that is
 *   validated and written
 * @param options The validator's name for the refusal message, the file as
 *   `doc` was loaded from it, and whether the bound on coordinates is checked
 * @throws CanvasFileError when the document is refused (an
 *   {@link IntroducedDiagnosticsError}), the file changed after it was loaded,
 *   or the write fails; the file is left as it was
 */
export async function saveCanvasFile(
	path: string,
	doc: CanvasDoc,
	options: SaveCanvasFileOptions,
): Promise<void> {
	const filePath = await toCanvasFilePath(path);
	const serialized = serializeCanvasFile(doc);
	await writeCanvasContents(
		filePath,
		serialized,
		checkCanvasWrite(serialized, options),
	);
}

/**
 * Bring the target `.jis` into a state where it can be opened. A missing one
 * is created as an empty canvas; an existing one is only validated, its contents
 * untouched.
 *
 * Opening a broken file as it is shows nothing on screen and gives no clue why,
 * so an existing file is put through {@link loadCanvasFile} here and made to
 * throw.
 *
 * @param path Absolute path to the target file, named as a canvas file
 *   ({@link toCanvasFilePath}). The parent directory is created when missing
 * @returns true when newly created, false when it already existed
 * @throws CanvasFileError when the path is refused, the file cannot be created,
 *   or the existing file does not parse
 */
export async function ensureCanvasFile(path: string): Promise<boolean> {
	const filePath = await toCanvasFilePath(path);

	try {
		await access(filePath);
	} catch {
		// Not through saveCanvasFile: an empty canvas has nothing to validate
		await writeCanvasContents(
			filePath,
			serializeCanvasFile(createEmptyCanvasDoc()),
		);
		return true;
	}

	await loadCanvasFile(filePath);
	return false;
}

/**
 * A new, empty canvas document: what a missing file is started as. A fresh
 * object on every call, so the caller may edit the one it gets.
 */
export function createEmptyCanvasDoc(): CanvasDoc {
	return { version: 1, root: [] };
}

/**
 * Serialize a CanvasDoc into formatted JSON text (tab indentation, trailing
 * newline), the form every write here puts on disk.
 *
 * @param doc Written as `JSON.stringify` sees it, unvalidated; a key whose value
 *   is `undefined` is left out
 */
export function serializeCanvasFile(doc: CanvasDoc): string {
	return `${JSON.stringify(doc, null, "\t")}\n`;
}

/**
 * Format a parse result into text readable by a human or an AI.
 *
 * @param result What a canvas parser returned. Starts with `valid: true` for
 *   `ok` (followed by one line per warning, when there are any) and
 *   `valid: false` for every other kind
 */
export function formatParseResult(result: CanvasParseResult): string {
	switch (result.kind) {
		case "ok": {
			if (result.warnings.length === 0) {
				return "valid: true";
			}
			// Keeping unknown types unread and dropping what the parser strips pass
			// silently on the display and save routes, but are reported here so the
			// writer corrects the file itself rather than the engine doing it silently.
			const lines = result.warnings.map(
				(warning) => `- ${warning.path}: ${warning.message}`,
			);
			return `valid: true\n${result.warnings.length} warning(s):\n${lines.join("\n")}`;
		}
		case "syntax-error":
			return `valid: false\nsyntax error: ${result.message}`;
		case "structure-error":
		case "semantic-error": {
			const lines = result.diagnostics.map(
				(diagnostic) => `- ${diagnostic.path}: ${diagnostic.message}`,
			);
			return `valid: false\n${result.diagnostics.length} issue(s):\n${lines.join("\n")}`;
		}
		case "internal-error":
			return `valid: false\ninternal error: ${result.message}`;
	}
}
