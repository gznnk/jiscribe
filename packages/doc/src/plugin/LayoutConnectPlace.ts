import type { EdgeAnchorSide } from "../model/objects/types/EndpointRef";

/** One of the points of a {@link LayoutConnectPlace}. */
export type LayoutConnectPlacePoint = {
	/**
	 * The connect point's id, one `extraConnectPointIds` answers for the same doc. With any
	 * other, an end anywhere in the place stays where it is.
	 */
	id: string;
	/**
	 * Where it sits along its side, 0..1: left to right on the top and the bottom, top to
	 * bottom on the left and the right. A ratio of the untransformed box's side, whatever
	 * `anchorRegion` the type declares. Outside that range the point is off its side, and an
	 * end anywhere in the place stays where it is.
	 */
	t: number;
};

/**
 * One place of a shape a connector belongs to (an ER entity's column): the declared
 * connect points it can be met at there, at most one per side of the box. A type answers
 * its places through `ObjectDocDefinition.layoutConnectPlaces`.
 */
export type LayoutConnectPlace = Partial<
	Record<EdgeAnchorSide, LayoutConnectPlacePoint>
>;
