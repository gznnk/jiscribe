/**
 * The edges a strip of grips runs along, from an axis's track edges: the outer
 * two moved out to the outer side of the table's border, so the first and last
 * grips cover it and the first meets the corner grip; the rest as they are.
 *
 * @param trackEdges - The axis's track edges in the table's local coordinates, ascending, one more than there are tracks
 * @param borderOutset - How far the table's border reaches outside its box: half its width, in world units
 */
export const calcTableGripEdges = (
	trackEdges: readonly number[],
	borderOutset: number,
): number[] => {
	const lastIndex = trackEdges.length - 1;
	return trackEdges.map((trackEdge, index) => {
		if (index === 0) {
			return trackEdge - borderOutset;
		}
		return index === lastIndex ? trackEdge + borderOutset : trackEdge;
	});
};
