/** Knows whether a word is being composed (an IME open), until what it gave is handed over. */
export type CompositionOwner = {
	isComposing: () => boolean;
	/** A `compositionstart` or a `compositionupdate`; the second one of a word starts nothing. */
	start: () => void;
	/** A `compositionend`, or the focus gone, which WebKit sends no `compositionend` for. */
	endSoon: () => void;
	/** The person is past composing: a key or an input event outside of any composition. */
	finish: () => void;
	/** Drops the composition without its end, the page it was on being gone. */
	forget: () => void;
};

/**
 * Follows compositions by the events of the surface, to be passed on from ProseMirror's
 * `handleDOMEvents`. `view.composing` does not tell: ProseMirror keeps it for a while, and
 * in WebKit for good when a script takes the focus away.
 *
 * No timer: after a confirmed word the next composition can start within a millisecond,
 * and one that waited would always end inside the next.
 *
 * @param onEnd - Called once at each end, when ProseMirror has read what the composition
 *   left on screen
 */
export const createCompositionOwner = (onEnd: () => void): CompositionOwner => {
	// One object for each composition, for a late end to know its own.
	let composition: object | null = null;
	const end = (): void => {
		composition = null;
		onEnd();
	};
	return {
		isComposing: () => composition !== null,
		start: () => {
			composition ??= {};
		},
		endSoon: () => {
			const endedComposition = composition;
			if (endedComposition === null) {
				return;
			}
			const endIfStillOpen = (): void => {
				if (composition === endedComposition) {
					end();
				}
			};
			// ProseMirror reads the screen in the microtask after the event; its handler
			// runs after the one this is called from.
			queueMicrotask(() => {
				queueMicrotask(endIfStillOpen);
			});
		},
		finish: () => {
			if (composition !== null) {
				end();
			}
		},
		forget: () => {
			composition = null;
		},
	};
};
