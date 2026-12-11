/**
 * How many equal steps of t a poly line's curved end segment is measured over
 * (calcCubicBezierArcLengths) where a length is taken along it from its end:
 * where the canvas cuts the line short under an arrowhead, and where the head
 * is aimed from (calcPolyEndAimPoints). One value for both, so the two read the
 * same curve the same way.
 */
export const POLY_CURVED_END_LENGTH_STEPS = 32;
