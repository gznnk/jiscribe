import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HOLD_PAUSE_MS } from "../commitHold";
import type { DocumentEndOfLine } from "../selfWriteTracker";
import { createTextDocumentSync } from "../textDocumentSync";

/** Canvas JSON as the extension writes it: pretty-printed with "\n" separators. */
const docJson = (name: string): string =>
	JSON.stringify({ version: 1, root: [{ id: name }] }, null, 2);

const docA = docJson("a");
const docB = docJson("b");
const docC = docJson("c");
const outsideDoc = docJson("edited-by-someone-else");

/**
 * A text document that behaves as VSCode's (see e2e/vscodeTextDocumentContract):
 * a write is applied a turn after it is issued, raising its change event before it
 * is answered, and is refused when another edit moved the version in between.
 */
function setUp({
	text = docA,
	isDirty = false,
	endOfLine = "\n",
}: { text?: string; isDirty?: boolean; endOfLine?: DocumentEndOfLine } = {}) {
	const document = {
		text,
		version: 1,
		isDirty,
		getText: () => document.text,
	};
	const posted: { text: string; version: number }[] = [];
	const history: string[] = [];
	const failures: unknown[] = [];
	const reportDroppedCommit = vi.fn();
	const onWriteIssued: (() => void)[] = [];
	let isSubscribed = true;
	const unsubscribe = vi.fn(() => {
		isSubscribed = false;
	});
	const changeText = (nextText: string): void => {
		document.text = nextText;
		document.version += 1;
		document.isDirty = true;
		if (isSubscribed) {
			sync.handleContentChange();
		}
	};
	const replaceText = vi.fn(async (nextText: string): Promise<boolean> => {
		const issuedAtVersion = document.version;
		await Promise.resolve();
		onWriteIssued.shift()?.();
		if (document.version !== issuedAtVersion) {
			return false;
		}
		changeText(nextText.replaceAll("\n", endOfLine));
		history.push(nextText);
		return true;
	});
	const sync = createTextDocumentSync({
		document,
		readEndOfLine: () => endOfLine,
		replaceText,
		postDocument: (postedText, version) => {
			posted.push({ text: postedText, version });
		},
		reportDroppedCommit,
		reportWriteFailure: (error) => {
			failures.push(error);
		},
	});
	return {
		document,
		sync,
		/** What the provider hands to dispose: no change event comes after it. */
		unsubscribe,
		/** What the Webview was sent. */
		posted,
		/** The texts written, each an undo step of VSCode. */
		history,
		failures,
		reportDroppedCommit,
		replaceText,
		/** Something other than the editor changes the text. */
		changeText,
		/** Runs just before the next write is applied, its version already taken. */
		beforeNextWriteLands: (action: () => void) => {
			onWriteIssued.push(action);
		},
		/** Commit as the Webview does, on the document it was sent last. */
		commit: (
			commitText: string,
			undoStepKey: string | null = null,
			baseVersion = posted.at(-1)?.version,
		) => {
			sync.takeCommit({ text: commitText, baseVersion, undoStepKey });
		},
	};
}

/** The same, with the Webview having been sent the document. */
async function setUpReady(options?: Parameters<typeof setUp>[0]) {
	const editor = setUp(options);
	await editor.sync.sendDocument();
	editor.posted.length = 0;
	return {
		...editor,
		commit: (
			text: string,
			undoStepKey: string | null = null,
			baseVersion = editor.posted.at(-1)?.version ?? 1,
		) => {
			editor.commit(text, undoStepKey, baseVersion);
		},
	};
}

/** Lets the writes that are due happen, no time passing. */
const settle = () => vi.advanceTimersByTimeAsync(0);

describe("textDocumentSync", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	describe("commits", () => {
		it("writes the first letter at once and the rest of its step together", async () => {
			const { commit, history, posted } = await setUpReady();
			commit(docJson("1"), "k1");
			commit(docJson("12"), "k1");
			await settle();
			commit(docJson("123"), "k1");
			await settle();
			expect(history).toEqual([docJson("1")]);
			await vi.advanceTimersByTimeAsync(HOLD_PAUSE_MS);
			expect(history).toEqual([docJson("1"), docJson("123")]);
			expect(posted).toEqual([]);
		});

		it("drops a commit built on an older document than the Webview was sent", async () => {
			const { commit, changeText, document, reportDroppedCommit } =
				await setUpReady();
			changeText(outsideDoc);
			commit(docB, null, 1);
			await settle();
			expect(document.text).toBe(outsideDoc);
			expect(reportDroppedCommit).toHaveBeenCalledExactlyOnceWith(1, 2);
		});

		it("says at once that such a commit is dropped, where a current one is held", async () => {
			const { commit, changeText, reportDroppedCommit } = await setUpReady();
			changeText(outsideDoc);
			commit(docB, "k1", 1);
			expect(reportDroppedCommit).toHaveBeenCalledExactlyOnceWith(1, 2);
			await vi.advanceTimersByTimeAsync(HOLD_PAUSE_MS);
			expect(reportDroppedCommit).toHaveBeenCalledTimes(1);
		});

		it("does not write a text the document has when the write starts", async () => {
			const { commit, replaceText, sync } = await setUpReady();
			commit(docB);
			commit(docB, "k1");
			await expect(sync.flush()).resolves.toBe(true);
			expect(replaceText).toHaveBeenCalledTimes(1);
		});

		it("compares that text with the document's line ending", async () => {
			const { commit, replaceText, sync } = await setUpReady({
				text: docA.replaceAll("\n", "\r\n"),
				endOfLine: "\r\n",
			});
			commit(docA);
			await expect(sync.flush()).resolves.toBe(true);
			expect(replaceText).not.toHaveBeenCalled();
		});
	});

	describe("a write another edit gets ahead of", () => {
		it("is made once more at once, against the document as it is then", async () => {
			const editor = await setUpReady();
			editor.beforeNextWriteLands(() => editor.changeText(`${docA}\n`));
			editor.commit(docB);
			await expect(editor.sync.flush()).resolves.toBe(true);
			expect(editor.replaceText.mock.calls).toEqual([[docB], [docB]]);
			expect(editor.document.text).toBe(docB);
			expect(editor.failures).toEqual([]);
			// Its echo is known for one, though the edit before it emptied the tracker.
			expect(editor.posted).toEqual([]);
		});

		it("asks the gate again, an outside change having come in", async () => {
			const editor = await setUpReady();
			editor.beforeNextWriteLands(() => editor.changeText(outsideDoc));
			editor.commit(docB);
			await expect(editor.sync.flush()).resolves.toBe(false);
			expect(editor.document.text).toBe(outsideDoc);
			expect(editor.reportDroppedCommit).toHaveBeenCalledTimes(1);
			expect(editor.failures).toEqual([]);
		});

		it("is reported when the second try is refused too", async () => {
			const editor = await setUpReady();
			editor.beforeNextWriteLands(() => editor.changeText(`${docA}\n`));
			editor.beforeNextWriteLands(() => editor.changeText(`${docA}\n\n`));
			editor.commit(docB);
			await expect(editor.sync.flush()).resolves.toBe(false);
			expect(editor.replaceText).toHaveBeenCalledTimes(2);
			expect(editor.failures).toEqual([undefined]);
		});

		it("is reported at once where the version has not moved", async () => {
			const editor = await setUpReady();
			editor.replaceText.mockResolvedValueOnce(false);
			editor.commit(docB);
			await expect(editor.sync.flush()).resolves.toBe(false);
			expect(editor.replaceText).toHaveBeenCalledTimes(1);
			expect(editor.failures).toEqual([undefined]);
			// The text that was refused is no longer taken for an own write.
			editor.changeText(docB);
			expect(editor.posted.map(({ text }) => text)).toEqual([docB]);
		});

		it("reports what a write throws", async () => {
			const editor = await setUpReady();
			const error = new Error("disposed");
			editor.replaceText.mockRejectedValueOnce(error);
			editor.commit(docB);
			await expect(editor.sync.flush()).resolves.toBe(false);
			expect(editor.failures).toEqual([error]);
		});
	});

	describe("a change of the document", () => {
		it("sends the Webview an undo, and the redo that brings the last write back", async () => {
			const { commit, changeText, posted, sync, reportDroppedCommit } =
				await setUpReady();
			commit(docB);
			await sync.flush();
			changeText(docA);
			changeText(docB);
			expect(posted.map(({ text }) => text)).toEqual([docA, docB]);
			expect(reportDroppedCommit).not.toHaveBeenCalled();
		});

		it("keeps a change of layout from the Webview, and takes the commit made before it", async () => {
			const { commit, changeText, document, posted, reportDroppedCommit } =
				await setUpReady();
			commit(docB);
			await settle();
			commit(docC, "k1");
			changeText(`${docB}\n`);
			expect(posted).toEqual([]);
			await vi.advanceTimersByTimeAsync(HOLD_PAUSE_MS);
			expect(document.text).toBe(docC);
			expect(reportDroppedCommit).not.toHaveBeenCalled();
		});

		it("does not count a held commit for what the file says", async () => {
			const { commit, changeText, posted } = await setUpReady({
				isDirty: true,
			});
			commit(docB, "k1");
			changeText(docB);
			expect(posted.map(({ text }) => text)).toEqual([docB]);
		});

		it("always sends a text that is no JSON, and the next that is", async () => {
			const { changeText, posted } = await setUpReady();
			changeText("{ broken");
			changeText("{ broken ");
			changeText(docA);
			expect(posted.map(({ text }) => text)).toEqual([
				"{ broken",
				"{ broken ",
				docA,
			]);
		});

		it("drops what is held for a change made outside, and says so once", async () => {
			const { commit, changeText, document, posted, reportDroppedCommit } =
				await setUpReady({ isDirty: true });
			commit(docB, "k1");
			changeText(outsideDoc);
			expect(posted).toEqual([{ text: outsideDoc, version: 2 }]);
			expect(reportDroppedCommit).toHaveBeenCalledExactlyOnceWith(1, 2);
			await vi.advanceTimersByTimeAsync(HOLD_PAUSE_MS);
			expect(document.text).toBe(outsideDoc);
		});

		it("says nothing where nothing was held", async () => {
			const { changeText, reportDroppedCommit } = await setUpReady();
			changeText(outsideDoc);
			expect(reportDroppedCommit).not.toHaveBeenCalled();
		});
	});

	it("sends a Webview that comes back what it had committed before", async () => {
		const { commit, posted, sync } = await setUpReady({ isDirty: true });
		commit(docB, "k1");
		await sync.sendDocument();
		expect(posted.map(({ text }) => text)).toEqual([docB]);
	});

	describe("the end of the editor", () => {
		it("writes what is held into a document still unsaved", async () => {
			const { commit, document, sync, unsubscribe } = await setUpReady({
				isDirty: true,
			});
			commit(docB, "k1");
			sync.dispose(unsubscribe);
			expect(unsubscribe).not.toHaveBeenCalled();
			await settle();
			expect(document.text).toBe(docB);
			expect(unsubscribe).toHaveBeenCalledTimes(1);
		});

		it("drops what is held for a document put back as it was saved", async () => {
			const { commit, document, sync, unsubscribe, reportDroppedCommit } =
				await setUpReady({ isDirty: true });
			commit(docB, "k1");
			document.isDirty = false;
			sync.dispose(unsubscribe);
			await vi.advanceTimersByTimeAsync(HOLD_PAUSE_MS);
			expect(document.text).toBe(docA);
			expect(reportDroppedCommit).not.toHaveBeenCalled();
		});

		it("leaves an outside change that gets ahead of the last write, and says the edit is dropped", async () => {
			const editor = await setUpReady({ isDirty: true });
			editor.commit(docB, "k1");
			editor.beforeNextWriteLands(() => editor.changeText(outsideDoc));
			editor.sync.dispose(editor.unsubscribe);
			await settle();
			expect(editor.document.text).toBe(outsideDoc);
			expect(editor.reportDroppedCommit).toHaveBeenCalledExactlyOnceWith(1, 2);
			expect(editor.posted).toEqual([]);
			expect(editor.unsubscribe).toHaveBeenCalledTimes(1);
		});

		it("writes the last edit once more where only the layout got ahead of it", async () => {
			const editor = await setUpReady({ isDirty: true });
			editor.commit(docB, "k1");
			editor.beforeNextWriteLands(() => editor.changeText(`${docA}\n`));
			editor.sync.dispose(editor.unsubscribe);
			await settle();
			expect(editor.document.text).toBe(docB);
			expect(editor.reportDroppedCommit).not.toHaveBeenCalled();
		});

		it("sends nothing to a panel that is gone", async () => {
			const { posted, sync, unsubscribe } = await setUpReady();
			const sending = sync.sendDocument();
			sync.dispose(unsubscribe);
			await sending;
			expect(posted).toEqual([]);
		});
	});
});
