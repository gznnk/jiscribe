import * as vscode from "vscode";

import { CANVAS_EDITOR_VIEW_TYPE, openInCustomEditor } from "./customEditor";
import { waitFor } from "./timing";
import {
	latestUpdateVersion,
	postAsWebview,
	recordMessagesToWebview,
	updateMessages,
	type UpdateToWebviewMessage,
	type WebviewBridge,
} from "./webviewBridge";

/**
 * Budget for the Webview's first message. Well past the other waits here: the
 * canvas bundle is ~1MB of JS the Webview has to evaluate before it says "ready".
 */
const WEBVIEW_READY_TIMEOUT_MS = 15_000;

/** One open canvas editor, as these tests drive it. */
export interface OpenedCanvasEditor {
	/** The edited document, for the text and dirty-state assertions. */
	readonly document: vscode.TextDocument;
	/**
	 * The `update` messages posted to the Webview since the editor finished
	 * opening, so the file's initial contents are not counted as an echo.
	 */
	updatesSinceOpen(): UpdateToWebviewMessage[];
	/**
	 * The document version the Webview would quote on its next commit: the one
	 * stamped on the newest update it was sent.
	 */
	latestReceivedVersion(): number | undefined;
	/**
	 * Post a canvas commit as the Webview does, built on the document state it
	 * last received.
	 *
	 * @param text - the whole doc as the canvas commits it, with "\n" separators
	 * @param undoStepKey - the undo step the edit is in; left out, the message has
	 *   none, which makes the edit a step by itself
	 */
	commit(text: string, undoStepKey?: string): void;
	/** Release the message listener; call it before the test ends. */
	dispose(): void;
}

/**
 * Open a canvas file and wait until the exchange that opening it causes is over.
 *
 * @param bridge - the Test-mode bridge, already connected
 * @param uri - the canvas file to open; recording starts before the editor
 *   exists, so the update triggered by the Webview's "ready" cannot be missed
 */
export async function openCanvasEditor(
	bridge: WebviewBridge,
	uri: vscode.Uri,
): Promise<OpenedCanvasEditor> {
	const recorder = recordMessagesToWebview(bridge, uri);
	await openInCustomEditor(uri, CANVAS_EDITOR_VIEW_TYPE);
	await waitFor(
		() => updateMessages(recorder).length >= 1,
		`the update the Webview's "ready" asks for on opening ${uri.path}`,
		WEBVIEW_READY_TIMEOUT_MS,
	);
	const updateCountAtOpen = updateMessages(recorder).length;
	const document = await vscode.workspace.openTextDocument(uri);
	return {
		document,
		updatesSinceOpen: () => updateMessages(recorder).slice(updateCountAtOpen),
		latestReceivedVersion: () => latestUpdateVersion(recorder),
		commit: (text, undoStepKey) =>
			postAsWebview(bridge, uri, {
				type: "update",
				data: text,
				baseVersion: latestUpdateVersion(recorder),
				undoStepKey,
			}),
		dispose: () => recorder.dispose(),
	};
}
