/**
 * Decides whether an undo or redo the canvas asked for is run, extracted from
 * resolveCanvasWebview so it can be unit-tested without VSCode.
 */

/** What an undo or redo needs of the editor it was asked in. */
export interface HistoryCommandSeams {
	/**
	 * Write the edits not in the document yet, false when one was not written.
	 * Undefined where there never are any: the command is then run at once.
	 */
	flush: (() => Promise<boolean>) | undefined;
	/** Whether the editor's panel is gone. */
	isDisposed(): boolean;
	/** Run VSCode's own command, which goes to whatever editor is active. */
	execute(): void;
}

/**
 * Run an undo or redo on the document as the canvas last left it.
 *
 * Not run when an edit it waited for was not written, or it would take back
 * something else; nor once the panel is gone, or it would reach another editor.
 *
 * @param seams - the editor's side; see {@link HistoryCommandSeams}
 */
export async function runHistoryCommand({
	flush,
	isDisposed,
	execute,
}: HistoryCommandSeams): Promise<void> {
	if (flush && !(await flush())) {
		return;
	}
	if (!isDisposed()) {
		execute();
	}
}
