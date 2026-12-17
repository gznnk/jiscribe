/**
 * How far (world px) the points a curved poly shape's bounds are measured from
 * may stray from its curves (collectPolyBoundsPoints). One value for every
 * reader of those bounds, so the boxes the document ops and the canvas measure
 * agree.
 */
export const POLY_BOUNDS_TOLERANCE = 0.1;
