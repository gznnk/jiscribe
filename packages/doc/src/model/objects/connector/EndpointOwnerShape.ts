import type { Point, Rect, TransformedFrame } from "@jiscribe/geometry";

import type { ExtraConnectPoint } from "./ExtraConnectPoint";
import type { GeometryType } from "../types/GeometryType";

/**
 * One connector end's owner — the shape the end is attached to — together with
 * what its type declares about where an end lands on it, every part already
 * resolved: nothing here is looked up again by the functions taking it.
 */
export type EndpointOwnerShape = {
	/**
	 * The owner's frame as it is drawn: a type without `turnAndFlip` is stated
	 * unturned. null or undefined for a free end, a missing owner and an owner
	 * that is not a frame.
	 */
	frame: TransformedFrame | null | undefined;
	/**
	 * The type's `features.geometry`, which picks the outline the frame implies
	 * when no `outline` is given; undefined for an end with no owner or an owner
	 * that carries no `features`. A required key, since a frame passed without it
	 * still resolves: a connectPoint or edge anchor lands on the box, and a
	 * center anchor is not snapped to an outline.
	 */
	geometry: GeometryType | undefined;
	/**
	 * The owner's outline polygon in local, centered, untransformed coordinates
	 * (the type's `outline`); omitted = the outline its geometry implies.
	 */
	outline?: readonly Point[] | null;
	/**
	 * The band the owner's edge anchors are centered on, in the same local space
	 * (the type's `anchorRegion`); omitted = the full bounding box.
	 */
	anchorRegion?: Rect | null;
	/**
	 * The connect points the owner's type declares beyond the built-in four, in
	 * local coordinates; omitted = an end naming one of them falls back to the
	 * owner's center.
	 */
	extraConnectPoints?: readonly ExtraConnectPoint[] | null;
};
