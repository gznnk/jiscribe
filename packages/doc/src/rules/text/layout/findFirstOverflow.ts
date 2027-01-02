/**
 * Finds the index of the first of `ends`, from `fromIndex` on, that `fits`
 * rejects, or `ends.length` when it accepts every one. The two implementations
 * return the same index whenever `fits` holds for a prefix of `ends` and fails
 * for the rest — for a line, whenever a longer stretch from its start never
 * measures narrower — and may differ otherwise.
 *
 * @param ends - Candidate ends in the order a scan tries them
 * @param fromIndex - First index to try; `ends.length` tries none and returns it
 * @param fits - Whether a stretch reaching the end fits; called only with entries of `ends` from `fromIndex` on
 */
export type FindFirstOverflow = (
	ends: readonly number[],
	fromIndex: number,
	fits: (end: number) => boolean,
) => number;

/** Asks `fits` once per end, in order, and stops at the first it rejects. */
export const scanFirstOverflow: FindFirstOverflow = (ends, fromIndex, fits) => {
	for (let index = fromIndex; index < ends.length; index += 1) {
		if (!fits(ends[index])) {
			return index;
		}
	}
	return ends.length;
};

/**
 * Gallops 1, 2, 4, … ahead, then bisects between the last end that fit and the
 * first that did not: O(log n) calls to `fits` where a scan makes one per end.
 */
export const searchFirstOverflow: FindFirstOverflow = (
	ends,
	fromIndex,
	fits,
) => {
	let fittingIndex = fromIndex - 1;
	let overflowIndex = ends.length;
	for (let step = 1; ; step *= 2) {
		const probeIndex = Math.min(fittingIndex + step, ends.length - 1);
		if (probeIndex <= fittingIndex) {
			break;
		}
		if (!fits(ends[probeIndex])) {
			overflowIndex = probeIndex;
			break;
		}
		fittingIndex = probeIndex;
	}
	while (overflowIndex - fittingIndex > 1) {
		const middleIndex = (fittingIndex + overflowIndex) >>> 1;
		if (fits(ends[middleIndex])) {
			fittingIndex = middleIndex;
		} else {
			overflowIndex = middleIndex;
		}
	}
	return overflowIndex;
};
