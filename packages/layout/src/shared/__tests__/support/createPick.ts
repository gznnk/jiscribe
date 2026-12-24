/**
 * A function giving a whole number from 0 up to, not including, `count`; the same row of
 * them for a seed every time.
 */
export const createPick = (seed: number): ((count: number) => number) => {
	let state = seed;
	return (count) => {
		state = (state * 1664525 + 1013904223) % 2 ** 32;
		return Math.floor((state / 2 ** 32) * count);
	};
};
