// When the view-only state the host sends on its doc frames is put on the canvas.
//
// Turning it on cancels a drag the canvas is in the middle of, so it waits for the
// drag to be let go first; turning it off cancels nothing and is put on at once.
// Kept apart from React so that the order of values arriving can be tested alone.

/** What to do with a value the host sent */
export type ViewOnlyStep =
	/** Put false on the canvas now */
	| { kind: "turn-off" }
	/**
	 * Wait for the person's drag to be let go, then ask isTurnOnStillWanted with
	 * this id whether to put true on
	 */
	| { kind: "wait-to-turn-on"; waitId: number }
	/** Nothing changes: the same value as the last one, already put on or waited for */
	| { kind: "none" };

export type ViewOnlySwitch = {
	/**
	 * Records a value the host sent as the last one received, and says what to do
	 * with it. Whether to wait is decided against the last value received, not
	 * against what the canvas shows, so a true arriving while one is waited for
	 * starts no wait of its own (the first one's deadline stands).
	 *
	 * @param isViewOnly The value the frame carried; false for a frame without one
	 */
	receive: (isViewOnly: boolean) => ViewOnlyStep;
	/**
	 * Whether a wait that has ended is still to put true on: the last value
	 * received is true and no false has come since the wait began.
	 *
	 * @param waitId The id the `wait-to-turn-on` step carried
	 */
	isTurnOnStillWanted: (waitId: number) => boolean;
};

/**
 * Creates the switch for one page. It starts as if false had been received,
 * which is what the canvas shows before the first frame.
 */
export const createViewOnlySwitch = (): ViewOnlySwitch => {
	let lastReceived = false;
	let waitCount = 0;
	// The wait a true started, cleared by the false that cancels it
	let pendingWaitId: number | null = null;

	return {
		receive: (isViewOnly) => {
			const previous = lastReceived;
			lastReceived = isViewOnly;
			if (!isViewOnly) {
				pendingWaitId = null;
				return { kind: "turn-off" };
			}
			if (previous) {
				return { kind: "none" };
			}
			waitCount += 1;
			pendingWaitId = waitCount;
			return { kind: "wait-to-turn-on", waitId: waitCount };
		},
		isTurnOnStillWanted: (waitId) => lastReceived && pendingWaitId === waitId,
	};
};
