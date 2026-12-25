import * as vscode from "vscode";

import { describeErrorDetail } from "./describeErrorDetail";
import { resolveCanvasWebview } from "./resolveCanvasWebview";
import type { DocumentEndOfLine } from "./selfWriteTracker";
import { createTextDocumentSync } from "./textDocumentSync";
import { uriFileName } from "./uriFileName";
import type { WebviewBridgeRegistry } from "./webviewBridgeRegistry";
import { toWebviewDocSource } from "../canvasDocSource";

/** The document's line ending as the string its text actually holds. */
function documentEndOfLine(document: vscode.TextDocument): DocumentEndOfLine {
	return document.eol === vscode.EndOfLine.CRLF ? "\r\n" : "\n";
}

/**
 * Custom editor provider that shows the Canvas UI when a .jis file opens.
 *
 * Data flow:
 *   file change → Extension → Webview (postMessage), stamped with the document
 *     version the text was read at
 *   canvas edit → Webview → Extension (postMessage) → write back via WorkspaceEdit,
 *     one undo step a write
 * What decides whether and when either goes is textDocumentSync; this class is
 * VSCode's side of it.
 *
 * Image documents (.jis.svg / .jis.png) can't be handled by full-text
 * replacement, so JiscribeImageEditorProvider (re-render the image at save time)
 * covers them.
 */
export class JiscribeEditorProvider implements vscode.CustomTextEditorProvider {
	/**
	 * @param context - the extension context, for the Webview bundle's root URI
	 * @param bridgeRegistry - registry every resolved panel is announced to, so
	 *   the e2e suite can act as the Webview (see webviewBridgeRegistry)
	 */
	constructor(
		private readonly context: vscode.ExtensionContext,
		private readonly bridgeRegistry: WebviewBridgeRegistry,
	) {}

	/**
	 * Called by VSCode each time a .jis file opens. Initializes the Webview
	 * and registers its event listeners.
	 *
	 * @param document  the opened file
	 * @param webviewPanel  the Webview panel hosting the UI
	 * @param _token  cancellation token (unused, required by the API)
	 */
	public async resolveCustomTextEditor(
		document: vscode.TextDocument,
		webviewPanel: vscode.WebviewPanel,
		_token: vscode.CancellationToken,
	): Promise<void> {
		const sync = createTextDocumentSync({
			document,
			readEndOfLine: () => documentEndOfLine(document),
			replaceText: (text) => this.updateTextDocument(document, text),
			postDocument: (text, version) => {
				channel.postUpdate({
					data: toWebviewDocSource(text),
					docType: "json",
					version,
				});
			},
			reportDroppedCommit: (baseVersion, forwardedVersion) =>
				this.notifyDroppedCommit(document, baseVersion, forwardedVersion),
			reportWriteFailure: (error) => this.notifySaveFailure(document, error),
		});

		// Declared before the panel is resolved, because onDispose closes over it
		// while it is still unassigned (see the registration below).
		let documentSubscriptions: vscode.Disposable | undefined = undefined;

		const channel = resolveCanvasWebview(webviewPanel, {
			extensionUri: this.context.extensionUri,
			documentUri: document.uri,
			bridgeRegistry: this.bridgeRegistry,

			// Webview is initialized; send the file's contents. One rebuilt after its
			// tab hid gets back what it had committed before.
			onReady: () => void sync.sendDocument(),

			onUpdate: (data, baseVersion, undoStepKey) =>
				sync.takeCommit({ text: data, baseVersion, undoStepKey }),

			onFlush: () => sync.flush(),

			// The Webview's own listener is disposed by resolveCanvasWebview; these
			// are ours and leak without it.
			onDispose: () => {
				documentSubscriptions?.dispose();
				sync.dispose();
			},
		});

		// Registered after the panel is resolved, so the channel the handler posts
		// through exists by the time any event can arrive.
		const documentKey = document.uri.toString();
		documentSubscriptions = vscode.Disposable.from(
			vscode.workspace.onDidChangeTextDocument((event) => {
				// Metadata-only event (no ranges): VSCode raises one when a clean
				// document turns dirty, right after the content event of the same
				// edit. The text did not move, so there is nothing to forward, and
				// letting it reach the tracker would clear the queue on every commit.
				if (
					event.document.uri.toString() === documentKey &&
					event.contentChanges.length > 0
				) {
					sync.handleContentChange();
				}
			}),
			vscode.workspace.onWillSaveTextDocument((event) => {
				if (event.document.uri.toString() === documentKey) {
					event.waitUntil(sync.flush());
				}
			}),
		);
	}

	/**
	 * Notify the user that a canvas edit was dropped. It is an edit that is lost:
	 * the canvas has been handed the file's newer state, so the edit made on the
	 * older one is gone. Like a failed write (notifySaveFailure), that has to be
	 * visible, not a console line.
	 *
	 * @param document - the edited document, named in the message
	 * @param baseVersion - the document version the edit was made on
	 * @param forwardedVersion - the version the Webview has been sent since
	 */
	private notifyDroppedCommit(
		document: vscode.TextDocument,
		baseVersion: number | undefined,
		forwardedVersion: number | undefined,
	) {
		console.warn(
			`[Jiscribe] Dropped a canvas commit built against document version ${String(baseVersion)}: the Webview has since been sent version ${String(forwardedVersion)}, changed outside the canvas.`,
		);
		vscode.window.showWarningMessage(
			`Jiscribe: A canvas edit to "${uriFileName(document.uri)}" was not written because the file changed outside the canvas meanwhile. The canvas shows the file's current state; redo the edit there.`,
		);
	}

	/**
	 * Notify the user that a canvas edit could not be written back. A console
	 * error alone goes unnoticed and the user keeps editing as if saved, so
	 * always surface a visible error message.
	 */
	private notifySaveFailure(document: vscode.TextDocument, error: unknown) {
		console.error("[Jiscribe] Failed to write to file:", error);
		const detail = describeErrorDetail(error);
		const baseName = uriFileName(document.uri);
		vscode.window.showErrorMessage(
			`Jiscribe: Failed to write canvas changes to "${baseName}"${detail}. Your latest edits are NOT saved.`,
		);
	}

	/**
	 * Write a Webview edit back to the file via WorkspaceEdit, so it participates
	 * in the Undo/Redo history.
	 *
	 * async so the Thenable<boolean> from applyEdit() (which has no .catch())
	 * becomes a Promise<boolean>, letting callers use .then(..., onRejected).
	 */
	private async updateTextDocument(
		document: vscode.TextDocument,
		text: string,
	): Promise<boolean> {
		const edit = new vscode.WorkspaceEdit();

		const lastLine = document.lineAt(document.lineCount - 1);
		edit.replace(
			document.uri,
			new vscode.Range(0, 0, document.lineCount - 1, lastLine.text.length),
			text,
		);

		return vscode.workspace.applyEdit(edit);
	}
}
