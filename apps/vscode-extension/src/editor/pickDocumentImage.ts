import { listDocImageSrcs } from "@jiscribe/doc";
import * as vscode from "vscode";

import { type ImagePickItem, runImagePickFlow } from "./imagePickFlow";
import { listDocumentFolderEntries } from "./listDocumentFolderEntries";
import { uriFileName } from "./uriFileName";
import type {
	ExtensionToWebviewMessage,
	ImageRequestId,
} from "../types/messages";

/**
 * Answer the Webview's "pickImage" request: let the user choose among the images of
 * the document's folder and post the `src` of the one chosen (the handler body for
 * that message).
 *
 * Failures are reported to the Webview as `ok: false` rather than thrown, a
 * document with no folder (an untitled one) among them, so this Promise never
 * rejects.
 *
 * @param post - the panel's channel to its Webview (`CanvasWebviewChannel.post`)
 * @param documentUri - URI of the edited document; the images offered are those of
 *   its folder and the folders below
 * @param requestId - the id the Webview sent, echoed back so it can match the answer
 */
export const pickDocumentImage = (
	post: (message: ExtensionToWebviewMessage) => void,
	documentUri: vscode.Uri,
	requestId: ImageRequestId,
): Promise<void> =>
	runImagePickFlow({
		// createQuickPick rather than showQuickPick, whose placeholder is fixed
		// before it is known whether the search was cut short.
		quickPick: vscode.window.createQuickPick<ImagePickItem>(),
		listImageSrcs: () =>
			listDocImageSrcs({
				listEntries: (directorySegments) =>
					listDocumentFolderEntries(documentUri, directorySegments),
			}),
		documentFileName: uriFileName(documentUri),
		onResult: (result) => {
			try {
				post({ type: "imagePicked", requestId, ...result });
			} catch {
				// The Webview was disposed meanwhile, so there is nobody left to answer
			}
		},
		showMessage: (message) => {
			void vscode.window.showInformationMessage(message);
		},
	});
