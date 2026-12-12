/**
 * Consecutive points of a drawn line closer than this distance (px) are treated
 * as identical: dedupePoints collapses them, and an arrowhead is not aimed
 * along a stretch this short.
 */
export const COINCIDENT_EPSILON = 0.5;
