/**
 * How long to wait after the edits settle before writing out. Writing on every
 * single drag would let the AI catch a half-finished shape the moment it reads, so
 * they are buffered briefly first
 */
const SAVE_DEBOUNCE_MS = 500;

/**
 * How long an edit waits at the most while others keep following it. Someone
 * writing on a page document commits a letter at a time and may go on for minutes
 */
const MAX_SAVE_WAIT_MS = 3_000;

/**
 * How long from now the save on the debounce is to go out.
 *
 * @param firstCommitAt When the first commit the save is to carry came, on the
 *   clock of `now`; one made before that and still owed (a write that failed) does
 *   not count, or typing with the host away would send a write a letter
 * @param now The time of the commit that puts the save off, in milliseconds
 * @returns The debounce, or what is left of the longest wait when that is less;
 *   never negative
 */
export const calcSaveDelay = (firstCommitAt: number, now: number): number =>
	Math.min(
		SAVE_DEBOUNCE_MS,
		Math.max(0, firstCommitAt + MAX_SAVE_WAIT_MS - now),
	);
