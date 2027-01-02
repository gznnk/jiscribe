/**
 * How far a grip's bar stops short of each end of the row or lane it stands
 * for, in screen px, which is what parts it from its neighbours.
 */
const GRIP_END_INSET = 2;

/**
 * The most of a row's or lane's length the two end insets take between them,
 * so a bar keeps a length however short its row or lane is on screen.
 */
const GRIP_END_INSET_MAX_SHARE = 0.5;

/**
 * How long a grip's bar is drawn: its row's or lane's length less an inset at
 * each end that keeps its size on screen, the two insets capped at a share of
 * the length so the bar never shrinks to nothing.
 *
 * @param length - Length of the row or lane the bar stands for, in world units; 0 gives 0
 * @param zoom - Canvas zoom (1 = 100%), which the insets are divided by; must be positive
 * @returns The bar's length in world units, never less than half of `length`
 */
export const calcErEntityGripBarLength = (
	length: number,
	zoom: number,
): number =>
	length -
	Math.min((GRIP_END_INSET * 2) / zoom, length * GRIP_END_INSET_MAX_SHARE);
