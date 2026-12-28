import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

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
	postAsWebview,
	recordMessagesToWebview,
	type WebviewBridge,
} from "./support/webviewBridge";
import type { ImagePickedMessage } from "../src/types/messages";

/**
 * What the Extension answers when the Webview asks for an image to add: the real
 * picker over the real workspace file system. What the picker shows, and the ways
 * it ends that no command reaches, are imagePickFlow.test's.
 */

const REQUEST_ID = "pick-1";

/** Budget for the picker to open, the folder to be searched and the command to land. */
const PICK_TIMEOUT_MS = 10_000;

/**
 * Ask for an image and work the picker with a command until the answer is in.
 *
 * Nothing tells a test that the picker is open or filled, so the command is
 * repeated; before then it does nothing.
 *
 * @param bridge - the Test-mode bridge, already connected
 * @param uri - the document to add an image to, open in the editor
 * @param command - what to run on the open picker
 * @returns every answer posted, which should be the one
 */
async function pickImageWith(
	bridge: WebviewBridge,
	uri: vscode.Uri,
	command: string,
): Promise<ImagePickedMessage[]> {
	const recorder = recordMessagesToWebview(bridge, uri);
	const readAnswers = () =>
		recorder.messages.filter(
			(message): message is ImagePickedMessage =>
				message.type === "imagePicked",
		);
	try {
		postAsWebview(bridge, uri, { type: "pickImage", requestId: REQUEST_ID });
		await waitFor(
			async () => {
				if (readAnswers().length === 0) {
					await vscode.commands.executeCommand(command);
				}
				return readAnswers().length > 0;
			},
			`the answer to pickImage after ${command}`,
			PICK_TIMEOUT_MS,
		);
		return readAnswers();
	} finally {
		recorder.dispose();
	}
}

describe("choosing an image to add to the canvas", () => {
	let fixtureDirectory: string;
	let bridge: WebviewBridge;
	let uri: vscode.Uri;

	before(async () => {
		bridge = await connectWebviewBridge();
	});

	beforeEach(async () => {
		fixtureDirectory = await createFixtureDirectory();
		uri = await writeFixtureFile(
			fixtureDirectory,
			"diagram.jis",
			canvasDocJson(["r1"]),
		);
		await mkdir(join(fixtureDirectory, "images"));
		await writeFixtureFile(fixtureDirectory, "images/logo.png", "png-bytes");
		await openInCustomEditor(uri, CANVAS_EDITOR_VIEW_TYPE);
	});

	afterEach(async () => {
		await closeAllEditors();
		await removeFixtureDirectory(fixtureDirectory);
	});

	it("answers with the image chosen, relative to the document", async () => {
		assert.deepEqual(
			await pickImageWith(
				bridge,
				uri,
				"workbench.action.acceptSelectedQuickOpenItem",
			),
			[
				{
					type: "imagePicked",
					requestId: REQUEST_ID,
					ok: true,
					src: "images/logo.png",
				},
			],
		);
	});

	it("answers null when the picker is closed", async () => {
		assert.deepEqual(
			await pickImageWith(bridge, uri, "workbench.action.closeQuickOpen"),
			[{ type: "imagePicked", requestId: REQUEST_ID, ok: true, src: null }],
		);
	});
});
