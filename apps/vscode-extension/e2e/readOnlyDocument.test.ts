import assert from "node:assert/strict";

import * as vscode from "vscode";

import { canvasDocJson } from "./support/canvasFixtures";
import {
	CANVAS_EDITOR_VIEW_TYPE,
	closeAllEditors,
	openInCustomEditor,
} from "./support/customEditor";
import {
	createFixtureDirectory,
	removeFixtureDirectory,
	writeFixtureFile,
} from "./support/fixtureDirectory";
import { waitFor } from "./support/timing";
import {
	connectWebviewBridge,
	recordMessagesToWebview,
	updateMessages,
	type UpdateToWebviewMessage,
	type WebviewBridge,
} from "./support/webviewBridge";

/**
 * Whether the canvas editor tells its Webview a document is a read-only stand-in
 * (a side of a git diff), which the Webview shows view-only.
 *
 * The stand-in is served under `gitlens:` by a content provider this suite
 * registers. GitLens is not part of the test VSCode, so nothing else claims that
 * scheme, whereas `git:` may belong to the built-in Git extension; and it is one
 * the extension treats as read-only (src/readOnlyDocumentSchemes.ts).
 */

/** A scheme the extension treats as read-only, unclaimed in the test VSCode. */
const READ_ONLY_STAND_IN_SCHEME = "gitlens";

/** Budget for a freshly opened Webview to load and post "ready". */
const WEBVIEW_READY_TIMEOUT_MS = 15_000;

/**
 * Open a canvas document and return the update its Webview's "ready" asks for.
 *
 * @param bridge - the Test-mode bridge, already connected
 * @param uri - the document to open; recording starts before the editor exists
 */
async function openAndReadFirstUpdate(
	bridge: WebviewBridge,
	uri: vscode.Uri,
): Promise<UpdateToWebviewMessage> {
	const recorder = recordMessagesToWebview(bridge, uri);
	try {
		await openInCustomEditor(uri, CANVAS_EDITOR_VIEW_TYPE);
		await waitFor(
			() => updateMessages(recorder).length >= 1,
			`the update the Webview's "ready" asks for on opening ${uri.toString()}`,
			WEBVIEW_READY_TIMEOUT_MS,
		);
		return updateMessages(recorder)[0];
	} finally {
		recorder.dispose();
	}
}

describe("canvas editor and read-only documents", () => {
	let fixtureDirectory: string;
	let bridge: WebviewBridge;
	let contentProviderRegistration: vscode.Disposable;

	before(async () => {
		fixtureDirectory = await createFixtureDirectory();
		bridge = await connectWebviewBridge();
		contentProviderRegistration =
			vscode.workspace.registerTextDocumentContentProvider(
				READ_ONLY_STAND_IN_SCHEME,
				{ provideTextDocumentContent: () => canvasDocJson(["r1"]) },
			);
	});

	afterEach(async () => {
		await closeAllEditors();
	});

	after(async () => {
		contentProviderRegistration.dispose();
		await removeFixtureDirectory(fixtureDirectory);
	});

	it("marks a document under a read-only scheme as read-only", async () => {
		const uri = vscode.Uri.from({
			scheme: READ_ONLY_STAND_IN_SCHEME,
			path: "/review/diagram.jis",
		});

		const update = await openAndReadFirstUpdate(bridge, uri);

		assert.equal(update.isReadOnlyDocument, true);
		assert.equal(update.data, canvasDocJson(["r1"]));
	});

	it("leaves a file on disk editable", async () => {
		const uri = await writeFixtureFile(
			fixtureDirectory,
			"editable.jis",
			canvasDocJson(["r1"]),
		);

		const update = await openAndReadFirstUpdate(bridge, uri);

		assert.equal(update.isReadOnlyDocument, false);
	});
});
