/**
 * Index of the first of `ends` from `fromIndex` on that `fits` rejects, or
 * `ends.length` when it accepts every one. Gallops 1, 2, 4, … ahead, then bisects
 * between the last end that fit and the first that did not, so it asks
 * O(log n) times where a scan asks once per end. It returns what a scan would
 * only while `fits` holds for a prefix of `ends` and fails for the rest.
 *
 * @param ends - Candidate ends in the order a scan would try them
 * @param fromIndex - First index to try; `ends.length` tries none and returns it
 * @param fits - Whether a stretch reaching the end fits; called only with entries of `ends` from `fromIndex` on
 */
export const findFirstOverflow = (
	ends: readonly number[],
	fromIndex: number,
	fits: (end: number) => boolean,
): number => {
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
