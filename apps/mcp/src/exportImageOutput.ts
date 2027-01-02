// Where export_image may write. The output names a file on the AI's say-so, so
// it is held to the directory the viewer serves (the host's workspaceRoot, the
// one the .jis on display sits in), checked through symlinks as the file API's
// own paths are, and to the two image extensions. An output named as a diagram
// image (.jis.png / .jis.svg) is held to that directory itself, not anywhere
// under it.

import { realpath, stat } from "node:fs/promises";
import path from "node:path";

import {
	CanvasFileError,
	isCanvasImageName,
	realpathDeepestExisting,
} from "./canvasStore";
import {
	resolveWorkspacePathReal,
	WorkspacePathError,
} from "./host/workspacePaths";
import type { ExportImageOp } from "./shared/canvasHostProtocol";

/** The formats export_image writes, named by the output's extension */
export type ExportImageFormat = ExportImageOp["format"];

const FORMATS_BY_EXTENSION: Readonly<Record<string, ExportImageFormat>> = {
	".png": "png",
	".svg": "svg",
};

/**
 * Reads the format off an output path's extension.
 *
 * @param outputPath The path as the tool was given it; case does not matter
 * @returns null for an extension that is neither .png nor .svg
 */
export const readExportImageFormat = (
	outputPath: string,
): ExportImageFormat | null =>
	FORMATS_BY_EXTENSION[path.extname(outputPath).toLowerCase()] ?? null;

/**
 * Resolves export_image's output to the path to write, refusing one outside the
 * workspace (lexically or through a link) or in a directory that does not exist.
 *
 * The parent directory is resolved through its links before it is compared with
 * the workspace root, which is itself resolved: a .jis opened through a linked
 * directory has an output beside it named through the same link. The file name
 * is left as it is, so a link there is checked for where it leads and then
 * replaced by the write rather than followed (see resolveWorkspacePathReal).
 *
 * @param workspaceRoot The host's workspace root (absolute, resolved through links)
 * @param outputPath The absolute path the tool was given
 * @returns The absolute path to write
 * @throws CanvasFileError naming why the output cannot be written
 */
export async function resolveExportImageOutputPath(
	workspaceRoot: string,
	outputPath: string,
): Promise<string> {
	const absoluteOutput = path.resolve(outputPath);
	const realParentPath = await realpathDeepestExisting(
		path.dirname(absoluteOutput),
	);
	const relPath = path.relative(
		workspaceRoot,
		path.join(realParentPath, path.basename(absoluteOutput)),
	);
	let targetPath: string;
	try {
		targetPath = await resolveWorkspacePathReal(workspaceRoot, relPath);
	} catch (error) {
		if (error instanceof WorkspacePathError) {
			throw new CanvasFileError(
				`${outputPath} is not under ${workspaceRoot}, the directory of the canvas on display, which is the only place export_image writes to`,
			);
		}
		throw error;
	}
	await assertWritableFilePath(outputPath, targetPath);
	// The name given need not be the file's own: a link, or a Windows 8.3 short
	// name, can reach a .jis.png under a plain .png
	const targetRealPath = await realpath(targetPath).catch(() => null);
	if (targetRealPath !== null && isCanvasImageName(targetRealPath)) {
		throw new CanvasFileError(
			`${outputPath} leads to an editable diagram (.jis.png / .jis.svg), which an export would overwrite without its source; name a file that is not one`,
		);
	}
	return targetPath;
}

/**
 * Refuses a target whose directory is missing, or which is a directory itself.
 *
 * @param outputPath The path as the tool was given it, which the messages name
 * @param targetPath The path resolved for the write
 * @throws CanvasFileError naming why the output cannot be written
 */
async function assertWritableFilePath(
	outputPath: string,
	targetPath: string,
): Promise<void> {
	const parentStats = await stat(path.dirname(targetPath)).catch(() => null);
	if (parentStats === null || !parentStats.isDirectory()) {
		throw new CanvasFileError(
			`${path.dirname(path.resolve(outputPath))} does not exist; export_image writes into an existing directory and creates none`,
		);
	}
	const targetStats = await stat(targetPath).catch(() => null);
	if (targetStats?.isDirectory() === true) {
		throw new CanvasFileError(
			`${outputPath} is a directory; name a file inside it instead`,
		);
	}
}

/**
 * Checks export_image's output named as a diagram image (.jis.png / .jis.svg),
 * under that output's file lock, before anything is drawn. It has to sit in the
 * directory of the file the diagram is read from, which is the host's
 * workspaceRoot: image `src`s are read relative to the file carrying them, so
 * one written elsewhere would lose them. Being in that directory once both are
 * resolved through their links is also what holds it inside the workspace.
 *
 * @param sourcePath The file the diagram is read from, resolved through its
 *   links (the host's workspaceRoot joined with the file on display)
 * @param targetPath The output as the file lock resolved it
 *   (toCanvasImagePath), which is the path written
 * @param outputPath The output as the tool was given it, which the messages name
 * @throws CanvasFileError naming why the output cannot be written
 */
export async function assertCanvasImageExportTarget(
	sourcePath: string,
	targetPath: string,
	outputPath: string,
): Promise<void> {
	const sourceDirPath = path.dirname(sourcePath);
	if (path.dirname(targetPath) !== sourceDirPath) {
		throw new CanvasFileError(
			`${outputPath} is not in ${sourceDirPath}, the directory of the canvas on display: a .jis.png / .jis.svg is written only beside it, since the image files the diagram names are read relative to the file carrying it`,
		);
	}
	await assertWritableFilePath(outputPath, targetPath);
}
