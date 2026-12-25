import { describe, expect, it, vi } from "vitest";

import { runHistoryCommand } from "../runHistoryCommand";

/** An undo asked for in an editor whose flush the test ends itself. */
function askWithFlush() {
	let endFlush = (_isAllWritten: boolean): void => {};
	const flushed = new Promise<boolean>((resolve) => {
		endFlush = resolve;
	});
	const editor = { isDisposed: false };
	const execute = vi.fn();
	const asked = runHistoryCommand({
		flush: () => flushed,
		isDisposed: () => editor.isDisposed,
		execute,
	});
	return { editor, execute, endFlush, asked };
}

describe("runHistoryCommand", () => {
	it("runs the command once every edit is written", async () => {
		const { execute, endFlush, asked } = askWithFlush();
		await Promise.resolve();
		expect(execute).not.toHaveBeenCalled();
		endFlush(true);
		await asked;
		expect(execute).toHaveBeenCalledTimes(1);
	});

	it("does not run it when an edit was not written", async () => {
		const { execute, endFlush, asked } = askWithFlush();
		endFlush(false);
		await asked;
		expect(execute).not.toHaveBeenCalled();
	});

	it("does not run it when the panel went during the wait", async () => {
		const { editor, execute, endFlush, asked } = askWithFlush();
		editor.isDisposed = true;
		endFlush(true);
		await asked;
		expect(execute).not.toHaveBeenCalled();
	});

	it("runs it at once in an editor that holds no edit back", () => {
		const execute = vi.fn();
		void runHistoryCommand({
			flush: undefined,
			isDisposed: () => false,
			execute,
		});
		expect(execute).toHaveBeenCalledTimes(1);
	});
});
