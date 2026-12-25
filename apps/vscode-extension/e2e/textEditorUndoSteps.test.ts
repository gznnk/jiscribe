import assert from "node:assert/strict";

import * as vscode from "vscode";

import { canvasDocJson, pageDocJson } from "./support/canvasFixtures";
import { openCanvasEditor } from "./support/canvasTextEditor";
import { closeAllEditors } from "./support/customEditor";
import { replaceWholeDocument } from "./support/documentEdits";
import {
	createFixtureDirectory,
	removeFixtureDirectory,
	writeFixtureFile,
} from "./support/fixtureDirectory";
import { delay, waitFor } from "./support/timing";
import {
	connectWebviewBridge,
	postAsWebview,
	type WebviewBridge,
} from "./support/webviewBridge";

/**
 * What VSCode's own undo, save and close find of a word being typed.
 *
 * The commits of one undo step are held until the step ends (src/editor/commitHold),
 * so each test posts letters under one key and asks VSCode for something straight
 * after, no wait in between. When a held commit is written of itself is in the unit
 * tests.
 */

/** Longer than a held commit waits for the next letter (HOLD_PAUSE_MS). */
const PAST_HOLD_MS = 1500;

/** Room for the write of a first letter, well inside the hold of the second. */
const FIRST_WRITE_MS = 200;

/** A document of either kind, one text a letter typed. */
const documentKinds = [
	{ kind: "canvas", docOf: (word: string) => canvasDocJson([`r-${word}`]) },
	{ kind: "page", docOf: pageDocJson },
];

describe("canvas editor and a word being typed", () => {
	let fixtureDirectory: string;
	let bridge: WebviewBridge;

	before(async () => {
		fixtureDirectory = await createFixtureDirectory();
		bridge = await connectWebviewBridge();
	});

	afterEach(async () => {
		await closeAllEditors();
	});

	after(async () => {
		await removeFixtureDirectory(fixtureDirectory);
	});

	/** Open a file and type "abc" on it, the "a" written and the rest held. */
	async function openAndType(
		fileName: string,
		docOf: (word: string) => string = pageDocJson,
	) {
		const uri = await writeFixtureFile(fixtureDirectory, fileName, docOf("-"));
		const editor = await openCanvasEditor(bridge, uri);
		editor.commit(docOf("a"), "k1");
		await waitFor(
			() => editor.document.getText() === docOf("a"),
			"the first letter to reach the document",
		);
		editor.commit(docOf("ab"), "k1");
		editor.commit(docOf("abc"), "k1");
		await delay(FIRST_WRITE_MS);
		assert.equal(
			editor.document.getText(),
			docOf("a"),
			"the letters after the first were not held",
		);
		return { uri, editor };
	}

	it("writes the word once the person pauses", async () => {
		const { editor } = await openAndType("typed-pause.jis");
		await delay(PAST_HOLD_MS);
		assert.equal(editor.document.getText(), pageDocJson("abc"));
		assert.deepEqual(editor.updatesSinceOpen(), []);
		editor.dispose();
		await editor.document.save();
	});

	it("puts the whole word into a save", async () => {
		const { uri, editor } = await openAndType("typed-save.jis");
		await editor.document.save();
		assert.equal(
			new TextDecoder().decode(await vscode.workspace.fs.readFile(uri)),
			pageDocJson("abc"),
		);
		assert.equal(editor.document.isDirty, false);
		editor.dispose();
	});

	for (const { kind, docOf } of documentKinds) {
		it(`undoes the word just typed, and redoes it, on a ${kind}`, async () => {
			const { uri, editor } = await openAndType(
				`typed-undo-${kind}.jis`,
				docOf,
			);
			const sentTexts = () =>
				editor.updatesSinceOpen().map((update) => update.data);

			postAsWebview(bridge, uri, { type: "undo" });
			await waitFor(() => sentTexts().length >= 1, "the update for the undo");
			assert.deepEqual(sentTexts(), [docOf("a")]);

			postAsWebview(bridge, uri, { type: "undo" });
			await waitFor(() => sentTexts().length >= 2, "the second undo's update");
			assert.deepEqual(sentTexts(), [docOf("a"), docOf("-")]);

			postAsWebview(bridge, uri, { type: "redo" });
			await waitFor(() => sentTexts().length >= 3, "the update for the redo");
			postAsWebview(bridge, uri, { type: "redo" });
			await waitFor(() => sentTexts().length >= 4, "the second redo's update");
			assert.deepEqual(sentTexts().slice(2), [docOf("a"), docOf("abc")]);

			await delay(PAST_HOLD_MS);
			assert.equal(editor.document.getText(), docOf("abc"));
			editor.dispose();
			await editor.document.save();
		});
	}

	it("writes the word when the Webview asks for it", async () => {
		const { uri, editor } = await openAndType("typed-flush.jis");
		postAsWebview(bridge, uri, { type: "flush" });
		await delay(FIRST_WRITE_MS);
		assert.equal(editor.document.getText(), pageDocJson("abc"));
		editor.dispose();
		await editor.document.save();
	});

	it("does not write the word into a document closed without saving", async () => {
		const { uri, editor } = await openAndType("typed-discard.jis");
		await vscode.commands.executeCommand(
			"workbench.action.revertAndCloseActiveEditor",
		);
		await delay(PAST_HOLD_MS);
		const document = await vscode.workspace.openTextDocument(uri);
		assert.equal(document.getText(), pageDocJson("-"));
		assert.equal(document.isDirty, false);
		editor.dispose();
	});

	it("leaves a change of the JSON made while typing as it is", async () => {
		const { editor } = await openAndType("typed-outside.jis");
		const outsideText = pageDocJson("someone else's");
		await replaceWholeDocument(editor.document, outsideText);
		await delay(PAST_HOLD_MS);
		assert.equal(editor.document.getText(), outsideText);
		assert.deepEqual(
			editor.updatesSinceOpen().map((update) => update.data),
			[outsideText],
		);
		editor.dispose();
		await editor.document.save();
	});

	it("keeps the letters typed while VSCode adds a final newline to the save", async () => {
		const files = vscode.workspace.getConfiguration("files");
		await files.update(
			"insertFinalNewline",
			true,
			vscode.ConfigurationTarget.Global,
		);
		try {
			const { uri, editor } = await openAndType("typed-newline.jis");
			const saving = editor.document.save();
			for (const word of ["abcd", "abcde", "abcdef"]) {
				editor.commit(pageDocJson(word), "k1");
				await delay(10);
			}
			await saving;
			await delay(PAST_HOLD_MS);
			assert.equal(editor.document.getText().trimEnd(), pageDocJson("abcdef"));
			assert.deepEqual(
				editor.updatesSinceOpen(),
				[],
				"the final newline came to the Webview as an outside change",
			);
			await editor.document.save();
			assert.equal(
				new TextDecoder().decode(await vscode.workspace.fs.readFile(uri)),
				`${pageDocJson("abcdef")}\n`,
			);
			editor.dispose();
		} finally {
			await files.update(
				"insertFinalNewline",
				undefined,
				vscode.ConfigurationTarget.Global,
			);
		}
	});

	it("gives the word back to a tab that was hidden and is shown again", async () => {
		const { uri, editor } = await openAndType("typed-hidden.jis");
		const otherUri = await writeFixtureFile(
			fixtureDirectory,
			"other.txt",
			"other",
		);
		await vscode.commands.executeCommand("vscode.open", otherUri, {
			preview: false,
		});
		// Its canvas is gone by now, and what it had typed is still only held.
		await delay(FIRST_WRITE_MS);
		editor.commit(pageDocJson("abcd"), "k1");
		await vscode.commands.executeCommand(
			"vscode.openWith",
			uri,
			"jiscribe.editor",
		);
		await waitFor(
			() => editor.updatesSinceOpen().length >= 1,
			"the update the Webview asks for on being shown again",
			15_000,
		);
		assert.equal(editor.updatesSinceOpen()[0].data, pageDocJson("abcd"));
		editor.dispose();
		await editor.document.save();
	});
});
