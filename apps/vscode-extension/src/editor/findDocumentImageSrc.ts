import { createHash } from "node:crypto";

import {
	type DocDirectoryEntry,
	type DocImageFingerprint,
	findDocImageSrc,
} from "@jiscribe/doc";
import * as vscode from "vscode";

import { uriFileName } from "./uriFileName";
import type {
	ExtensionToWebviewMessage,
	ImageRequestId,
	ImageSrcFoundMessage,
} from "../types/messages";

/** Symbolic links come with a bit of their own on top, which makes them "other". */
const toEntryKind = (fileType: vscode.FileType): DocDirectoryEntry["kind"] => {
	switch (fileType) {
		case vscode.FileType.File:
			return "file";
		case vscode.FileType.Directory:
			return "directory";
		default:
			return "other";
	}
};

const searchDocumentFolder = async (
	documentUri: vscode.Uri,
	image: DocImageFingerprint,
): Promise<string | null> => {
	const folderUri = vscode.Uri.joinPath(documentUri, "..");
	const documentFileName = uriFileName(documentUri);

	return findDocImageSrc(image.fileName, {
		listEntries: async (directorySegments) => {
			const entries = await vscode.workspace.fs.readDirectory(
				vscode.Uri.joinPath(folderUri, ...directorySegments),
			);
			return entries.map(([name, fileType]) => ({
				name,
				kind: toEntryKind(fileType),
			}));
		},
		isWantedFile: async (fileSegments) => {
			// A diagram saved as an image (.jis.png) cannot be a picture in itself
			if (fileSegments.length === 1 && fileSegments[0] === documentFileName) {
				return false;
			}
			const candidateUri = vscode.Uri.joinPath(folderUri, ...fileSegments);
			try {
				const { size } = await vscode.workspace.fs.stat(candidateUri);
				if (size !== image.byteLength) {
					return false;
				}
				const bytes = await vscode.workspace.fs.readFile(candidateUri);
				return (
					createHash("sha256").update(bytes).digest("hex") === image.sha256
				);
			} catch {
				// Gone since it was listed, or not readable
				return false;
			}
		},
	});
};

/**
 * Answer the Webview's "findImageSrc" request: look for a dropped image in the
 * document's folder and post the `src` it is to be named by (the handler body for
 * that message).
 *
 * Failures are reported to the Webview as `ok: false` rather than thrown, a
 * document with no folder (an untitled one) among them, so this Promise never
 * rejects.
 *
 * @param post - the panel's channel to its Webview (`CanvasWebviewChannel.post`)
 * @param documentUri - URI of the edited document; its folder and those below are searched
 * @param requestId - the id the Webview sent, echoed back so it can match the answer
 * @param image - what the Webview says of the dropped file
 */
export const findDocumentImageSrc = async (
	post: (message: ExtensionToWebviewMessage) => void,
	documentUri: vscode.Uri,
	requestId: ImageRequestId,
	image: DocImageFingerprint,
): Promise<void> => {
	let answer: ImageSrcFoundMessage;
	try {
		answer = {
			type: "imageSrcFound",
			requestId,
			ok: true,
			src: await searchDocumentFolder(documentUri, image),
		};
	} catch (error) {
		answer = {
			type: "imageSrcFound",
			requestId,
			ok: false,
			error: error instanceof Error ? error.message : String(error),
		};
	}
	try {
		post(answer);
	} catch {
		// The Webview was disposed during the search, so there is nobody left to answer
	}
};
