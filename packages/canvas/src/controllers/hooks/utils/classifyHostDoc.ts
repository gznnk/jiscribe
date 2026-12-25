import type { createSelfSaveNonceTracker } from "./createSelfSaveNonceTracker";

/**
 * How a document the host passes relates to the one on screen.
 *
 * - `mount`: the one the screen was mounted with
 * - `load`: another document, put on a screen that stays mounted
 * - `selfSave`: a save of our own, handed back
 * - `externalEdit`: the same document edited outside, or only passed again; which
 *   of the two is for its contents to tell
 */
export type HostDocKind = "mount" | "load" | "selfSave" | "externalEdit";

type ClassifyHostDocParams = {
	/** The load the previous document came from; null on the first run after mounting. */
	previousLoad: { docLoadId: string | undefined } | null;
	/** The host's `docLoadId`; undefined throughout when the host never opts in. */
	docLoadId: string | undefined;
	/** The host's `syncNonce`. */
	syncNonce: string | undefined;
	/** The tracker the screen registers every save it delivers with. */
	selfSaveNonceTracker: ReturnType<typeof createSelfSaveNonceTracker>;
};

/**
 * Tells how a document the host passes relates to the one on screen, from what came
 * with it; its contents are not looked at.
 *
 * Call it once per run of the effect that takes documents in: a nonce it recognizes
 * is consumed, and asked again it would take the same save for an edit from outside.
 * The mount and a load are told without asking for the nonce, which stays pending
 * for its own fold-back.
 */
export const classifyHostDoc = ({
	previousLoad,
	docLoadId,
	syncNonce,
	selfSaveNonceTracker,
}: ClassifyHostDocParams): HostDocKind => {
	// The state was initialized from this doc, so it is never mistaken for a second
	// load.
	if (previousLoad === null) {
		return "mount";
	}
	// A load the host declared. Checked ahead of the nonce because a declared load
	// has to drop the history even when the fold-back or a comparison of the
	// contents would have called the doc unchanged.
	if (previousLoad.docLoadId !== docLoadId) {
		return "load";
	}
	// Our own save echoed back: the screen already holds the authoritative state, so
	// a fold-back carries no new information — and may even arrive after a newer
	// commit (issue #29), in which case adopting it would revert the screen.
	// Consuming the nonce here drains the pending set on every fold-back.
	if (selfSaveNonceTracker.consumeIfSelfSave(syncNonce)) {
		return "selfSave";
	}
	return "externalEdit";
};
