import type { Point } from "@jiscribe/geometry";

import type { ObjectDoc } from "../model/objects/base/ObjectDoc";

/** Half-size of a shape for ghost display (offset from the center). */
export type ObjectDimensions = { halfWidth: number; halfHeight: number };

/**
 * A factory that encapsulates the knowledge of how to create an object.
 * Implement one per object type and register it by type in `objectFactoryRegistry`.
 *
 * Callers create through the registry (`ObjectFactoryRegistry.createDoc`), so
 * none of them knows about every object type.
 */
export type ObjectFactory = {
	/**
	 * Create an ObjectDoc from a center-based position.
	 * Used for click-based center placement and drag-and-drop placement.
	 * Every geometry reads `position` the same way; what differs is the field it
	 * lands in — a point-geometry doc stores the drawn top-left corner the center
	 * puts its measured box at (see GeometryType).
	 */
	createDoc(position: Point, overrides?: Record<string, unknown>): ObjectDoc;

	/**
	 * Return the half-size for ghost display (after overrides are applied).
	 * Half of the box the shape is actually drawn at, so a point-geometry shape
	 * measures its content rather than reporting nothing.
	 */
	calcDimensions(overrides?: Record<string, unknown>): ObjectDimensions;

	/**
	 * Create an ObjectDoc from a two-point bounds. Returns null if below the minimum size.
	 * Implementations that draw inside an axis-aligned box get that normalize+reject
	 * step from `calcDrawBounds`.
	 *
	 * The presence of this method indicates whether the shape can be drag-drawn.
	 * Shapes without it are center-placed on click.
	 */
	createDocFromBounds?(
		x1: number,
		y1: number,
		x2: number,
		y2: number,
		overrides?: Record<string, unknown>,
		minSize?: number,
	): ObjectDoc | null;

	/**
	 * Create an ObjectDoc whose vertices are the given points, in the given order.
	 * Returns null when there are fewer points than the type's minimum.
	 *
	 * The presence of this method beside `createDocFromBounds` indicates that the
	 * shape can be drawn vertex by vertex. One without `createDocFromBounds` is
	 * not drawn that way (`ObjectFactoryRegistry.supportsPathDrawing` is false
	 * for it), since the drawing tool is armed only for a shape that has it.
	 *
	 * @param points - The vertices in drawing order, in the document's coordinate space. The doc must not share the array or its points with the caller, who goes on editing them; copy them
	 * @param overrides - Field values replacing the type's defaults; the id and the vertices are the factory's and cannot be replaced
	 */
	createDocFromPoints?(
		points: readonly Point[],
		overrides?: Record<string, unknown>,
	): ObjectDoc | null;
};
