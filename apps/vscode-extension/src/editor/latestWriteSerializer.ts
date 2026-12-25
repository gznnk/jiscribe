/**
 * Runs whole-document writes one at a time, extracted from the text editor so it
 * can be unit-tested without VSCode (the same shape as selfWriteTracker).
 *
 * `applyEdit` stamps the edit with the document version the extension host
 * knows at the call, and VSCode refuses it if the document has moved past that
 * version ("has changed in the meantime", logged as "IGNORING workspace edit").
 * The change event of a write reaches the extension host after the write is
 * issued, so a second `applyEdit` called while the first is still in flight
 * carries the version from before it and is refused outright — the user gets a
 * "not saved" error and the canvas and the file drift apart.
 *
 * A waiting write gives way to a newer one of the same undo step, because each
 * commit is the canvas' whole document: a text superseded by a newer one carries
 * nothing the newer one lacks, and writing it first would only put an extra
 * version of the file through the editor's undo history. Writes of different
 * steps all go through that history, each being a step the person can go back to.
 * Commits that are a step by themselves (`undoStepKey` null, every one of a
 * canvas) give way to each other all the same: those are the ones made faster
 * than VSCode writes.
 */

import type { UndoStepped } from "./commitHold";

/** Serializer over one document's writes; see the module comment. */
export interface LatestWriteSerializer<TWrite> {
	/**
	 * Write, after whatever is already in flight or waiting.
	 *
	 * @param write - the whole document to write, with whatever the writer needs
	 *   beside it; it takes the place of the last waiting one when that has the
	 *   same `undoStepKey`, null included. Never throws, whatever the write does
	 */
	enqueue(write: TWrite): void;
	/** Whether no write is in flight, and so none is waiting. */
	isIdle(): boolean;
	/**
	 * Settle once no write is in flight or waiting, those enqueued meanwhile
	 * included.
	 *
	 * @returns false when one of the writes waited for did not reach the document
	 */
	whenIdle(): Promise<boolean>;
}

/**
 * Create a serializer over one write function.
 *
 * @param performWrite - performs one whole-document write and answers whether the
 *   document has it; called with nothing else of its own in flight. A rejection
 *   counts as false and is otherwise swallowed (the writer reports its own
 *   failures to the user), so a failed write cannot stop the waiting ones
 * @returns the serializer; it is per editor and must not be shared between
 *   documents
 */
export function createLatestWriteSerializer<TWrite extends UndoStepped>(
	performWrite: (write: TWrite) => Promise<boolean>,
): LatestWriteSerializer<TWrite> {
	let isWriteInFlight = false;
	const waitingWrites: TWrite[] = [];
	let idleWaiters: {
		isAllWritten: boolean;
		resolve: (isAllWritten: boolean) => void;
	}[] = [];

	function startWrite(write: TWrite): void {
		isWriteInFlight = true;
		void writeThenContinue(write);
	}

	async function writeThenContinue(write: TWrite): Promise<void> {
		let isWritten = false;
		try {
			isWritten = await performWrite(write);
		} catch {
			// See `performWrite`: failures are the caller's to report, and rethrowing
			// here would leave the waiting writes unwritten.
		}
		if (!isWritten) {
			for (const waiter of idleWaiters) {
				waiter.isAllWritten = false;
			}
		}

		const nextWrite = waitingWrites.shift();
		if (nextWrite !== undefined) {
			startWrite(nextWrite);
			return;
		}
		isWriteInFlight = false;
		const settledWaiters = idleWaiters;
		idleWaiters = [];
		for (const { resolve, isAllWritten } of settledWaiters) {
			resolve(isAllWritten);
		}
	}

	return {
		enqueue(write) {
			if (!isWriteInFlight) {
				startWrite(write);
				return;
			}
			if (waitingWrites.at(-1)?.undoStepKey === write.undoStepKey) {
				waitingWrites.pop();
			}
			waitingWrites.push(write);
		},

		isIdle: () => !isWriteInFlight,

		whenIdle: () =>
			isWriteInFlight
				? new Promise((resolve) => {
						idleWaiters.push({ isAllWritten: true, resolve });
					})
				: Promise.resolve(true),
	};
}
