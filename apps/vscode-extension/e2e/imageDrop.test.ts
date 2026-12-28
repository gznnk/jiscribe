import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";

import type * as vscode from "vscode";

import { canvasDocJson } from "./support/canvasFixtures";
import {
	CANVAS_EDITOR_VIEW_TYPE,
	closeAllEditors,
	CANVAS_IMAGE_EDITOR_VIEW_TYPE,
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
import type { ImageSrcFoundMessage } from "../src/types/messages";

/**
 * What the Extension answers when the Webview asks after an image dropped on it:
 * the search of the document's folder through the real workspace file system. The
 * drop itself needs the Webview.
 */

/** Budget for the search of a folder holding a handful of files. */
const SEARCH_TIMEOUT_MS = 5_000;

const IMAGE_TEXT = "png-bytes";

/**
 * Ask after a dropped image holding IMAGE_TEXT, and return the answer.
 *
 * @param bridge - the Test-mode bridge, already connected
 * @param uri - the document whose folder is to be searched, open in the editor
 * @param fileName - the dropped file's name
 */
async function askImageSrc(
	bridge: WebviewBridge,
	uri: vscode.Uri,
	fileName = "logo.png",
): Promise<ImageSrcFoundMessage> {
	const recorder = recordMessagesToWebview(bridge, uri);
	const readAnswer = () =>
		recorder.messages.find(
			(message): message is ImageSrcFoundMessage =>
				message.type === "imageSrcFound" && message.requestId === "drop-1",
		);
	try {
		postAsWebview(bridge, uri, {
			type: "findImageSrc",
			requestId: "drop-1",
			image: {
				fileName,
				byteLength: IMAGE_TEXT.length,
				sha256: createHash("sha256").update(IMAGE_TEXT).digest("hex"),
			},
		});
		await waitFor(
			() => readAnswer() !== undefined,
			"the answer to findImageSrc",
			SEARCH_TIMEOUT_MS,
		);
		return readAnswer()!;
	} finally {
		recorder.dispose();
	}
}

describe("finding an image dropped on the canvas", () => {
	let fixtureDirectory: string;
	let bridge: WebviewBridge;

	before(async () => {
		bridge = await connectWebviewBridge();
	});

	beforeEach(async () => {
		fixtureDirectory = await createFixtureDirectory();
	});

	afterEach(async () => {
		await closeAllEditors();
		await removeFixtureDirectory(fixtureDirectory);
	});

	const writeFixture = async (relPath: string, text: string) => {
		await mkdir(dirname(join(fixtureDirectory, relPath)), { recursive: true });
		return writeFixtureFile(fixtureDirectory, relPath, text);
	};

	it("names the same file in a subfolder, relative to the document", async () => {
		const uri = await writeFixture("diagram.jis", canvasDocJson(["r1"]));
		await writeFixture("images/logo.png", IMAGE_TEXT);
		await openInCustomEditor(uri, CANVAS_EDITOR_VIEW_TYPE);

		assert.deepEqual(await askImageSrc(bridge, uri), {
			type: "imageSrcFound",
			requestId: "drop-1",
			ok: true,
			src: "images/logo.png",
		});
	});

	it("answers null for a file of that name with other bytes, and for one above the folder", async () => {
		const uri = await writeFixture("docs/diagram.jis", canvasDocJson(["r1"]));
		await writeFixture("docs/logo.png", "PNG-BYTES");
		await writeFixture("logo.png", IMAGE_TEXT);
		await openInCustomEditor(uri, CANVAS_EDITOR_VIEW_TYPE);

		assert.deepEqual(await askImageSrc(bridge, uri), {
			type: "imageSrcFound",
			requestId: "drop-1",
			ok: true,
			src: null,
		});
	});

	it("does not name the document itself, a diagram saved as an image", async () => {
		const uri = await writeFixture("drawing.jis.png", IMAGE_TEXT);
		await openInCustomEditor(uri, CANVAS_IMAGE_EDITOR_VIEW_TYPE);

		assert.deepEqual(await askImageSrc(bridge, uri, "drawing.jis.png"), {
			type: "imageSrcFound",
			requestId: "drop-1",
			ok: true,
			src: null,
		});
	});
});
