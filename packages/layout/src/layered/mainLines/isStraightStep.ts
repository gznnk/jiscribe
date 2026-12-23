/**
 * In px. The callers put boxes and corners on whole px, so a line this little off
 * straight is drawn straight or a px off either way.
 */
const STRAIGHT_STEP_TOLERANCE = 0.5;

/** Whether a line from one place across the ranks to another counts as straight. */
export const isStraightStep = (fromAcross: number, toAcross: number): boolean =>
	Math.abs(fromAcross - toAcross) < STRAIGHT_STEP_TOLERANCE;
