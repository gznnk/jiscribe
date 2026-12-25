/**
 * Holds the commits of one editor until they are to be written, so that a word
 * typed on a page document is one undo step in VSCode, which makes one of every
 * write. Free of VSCode, like latestWriteSerializer, which it writes through.
 *
 * A held commit exists nowhere but here: the text document does not have it, a
 * save would leave it out and VSCode's own undo would go past it. So every such
 * moment calls {@link CommitHold.flush} first.
 */

/** Which undo step a commit belongs to, as the canvas names it (`CanvasCommitInfo`). */
export interface UndoStepped {
	/** Commits of one key are one step; null is a step by itself. */
	readonly undoStepKey: string | null;
}

/** How long no commit of the held step may come before it is written. */
export const HOLD_PAUSE_MS = 1000;

/** How long after the first commit of a held step it is written at the latest. */
export const MAX_HOLD_MS = 5000;

/** What the hold needs of the document it holds commits for. */
export interface CommitHoldSeams<TCommit> {
	/** Write a commit, after the ones handed over before it. */
	write(commit: TCommit): void;
	/** Whether the document is saved and no write to it is under way or waiting. */
	isAtRest(): boolean;
	/** Settle once no write is under way or waiting; false when one was not written. */
	whenIdle(): Promise<boolean>;
}

/** The hold over one editor's commits; see the module comment. */
export interface CommitHold<TCommit> {
	/**
	 * Take a commit, to be written at once or held.
	 *
	 * @param commit - the whole document, so it stands for the one held of the
	 *   same undo step. On a document at rest it is written at once, which is what
	 *   marks the tab as unsaved
	 */
	take(commit: TCommit): void;
	/**
	 * Write what is held.
	 *
	 * @returns settles once every write is over, those handed over before
	 *   included; false when one of them did not reach the document
	 */
	flush(): Promise<boolean>;
	/**
	 * Forget what is held.
	 *
	 * @returns true when there was something, which is then lost
	 */
	drop(): boolean;
}

/**
 * Create a hold over one document.
 *
 * @param seams - the document's side; see {@link CommitHoldSeams}
 * @returns the hold, with a timer of its own running while something is held
 */
export function createCommitHold<TCommit extends UndoStepped>(
	seams: CommitHoldSeams<TCommit>,
): CommitHold<TCommit> {
	let held: { commit: TCommit; heldSince: number } | null = null;
	let timer: ReturnType<typeof setTimeout> | undefined;

	function takeOut(): TCommit | null {
		clearTimeout(timer);
		const commit = held?.commit ?? null;
		held = null;
		return commit;
	}

	function writeHeld(): void {
		const commit = takeOut();
		if (commit !== null) {
			seams.write(commit);
		}
	}

	function hold(commit: TCommit, heldSince: number): void {
		held = { commit, heldSince };
		clearTimeout(timer);
		timer = setTimeout(
			writeHeld,
			Math.min(HOLD_PAUSE_MS, heldSince + MAX_HOLD_MS - Date.now()),
		);
	}

	return {
		take(commit) {
			const isAtRest = seams.isAtRest();
			const previous = held;
			const isOfHeldStep =
				commit.undoStepKey !== null &&
				previous?.commit.undoStepKey === commit.undoStepKey;
			if (!isOfHeldStep) {
				writeHeld();
			}
			if (isAtRest || commit.undoStepKey === null) {
				// Something is still held here where it was typed during a save: left to
				// its timer, it would be written over this newer one.
				takeOut();
				seams.write(commit);
				return;
			}
			hold(commit, isOfHeldStep ? previous.heldSince : Date.now());
		},

		flush() {
			writeHeld();
			return seams.whenIdle();
		},

		drop: () => takeOut() !== null,
	};
}
