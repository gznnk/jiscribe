/** The middle one of the values, or the mean of the middle two of an even number; NaN of none. */
export const calcMedian = (values: readonly number[]): number => {
	const sorted = [...values].sort((a, b) => a - b);
	const middle = (sorted.length - 1) / 2;
	return (sorted[Math.floor(middle)] + sorted[Math.ceil(middle)]) / 2;
};
