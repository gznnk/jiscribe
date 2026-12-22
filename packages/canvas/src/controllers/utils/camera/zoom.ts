import { roundToDecimal } from "@jiscribe/geometry";

/**
 * Zoom configuration constants. {@link ZOOM.MIN} and {@link ZOOM.MAX} bound the
 * view of the file's own document; what bounds the view as the canvas stands is
 * readZoomRange.
 */
export const ZOOM = {
	/** Minimum zoom level (10%) */
	MIN: 0.1,
	/** Maximum zoom level (1000%) */
	MAX: 10,
	/** Zoom step factor when zooming in (continuous zoom for the mouse wheel) */
	IN_FACTOR: 1.1,
	/** Zoom step factor when zooming out (continuous zoom for the mouse wheel) */
	OUT_FACTOR: 0.9,
	/** Decimal places the zoom factor is rounded to before it enters the viewport (see roundZoom) */
	PRECISION: 4,
} as const;

/** What bounds and rounds the zoom of the document being edited (readZoomRange). */
export type ZoomRange = {
	/** Smallest zoom factor; 1 means 100%. */
	readonly min: number;
	/** Largest zoom factor. */
	readonly max: number;
	/**
	 * The zoom factor at which the file's own document shows at 100%: 1 while
	 * that is the one being edited, the scale a canvas object draws its document
	 * at while inside it. Zoom factors are rounded relative to it, so a step at a
	 * very small scale still changes something.
	 */
	readonly scale: number;
};

/** The zoom range outside every canvas object. */
export const OUTSIDE_ZOOM_RANGE: ZoomRange = {
	min: ZOOM.MIN,
	max: ZOOM.MAX,
	scale: 1,
};

/** `zoom` brought to the nearer end of the range when it is outside it. */
export const clampZoom = (zoom: number, range: ZoomRange): number =>
	Math.max(range.min, Math.min(range.max, zoom));

/**
 * `zoom` as it enters the viewport: rounded to {@link ZOOM.PRECISION} decimals
 * of `range.scale`. An end of the range comes back exactly, so a view brought to
 * it reads as being there.
 *
 * @param zoom - A zoom factor within the range (clampZoom)
 */
export const roundZoom = (zoom: number, range: ZoomRange): number =>
	zoom === range.min || zoom === range.max
		? zoom
		: clampZoom(
				roundToDecimal(zoom / range.scale, ZOOM.PRECISION) * range.scale,
				range,
			);

/**
 * Fixed zoom stops that the Zoom In / Zoom Out commands (keyboard and toolbar)
 * snap to. Like Miro, always snaps to the same values (…/75/100/125/150/…) so
 * that zooming in then out always returns to the original stop (e.g. 100%).
 *
 * Kept in ascending order. The endpoints match {@link ZOOM.MIN} / {@link ZOOM.MAX}.
 */
export const ZOOM_STOPS = [
	0.1, 0.125, 0.16, 0.25, 0.33, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8,
	10,
] as const;

/** Comparison epsilon that tolerates floating-point matches against a stop. */
const ZOOM_STEP_EPSILON = 1e-4;

/**
 * Returns the next fixed stop above the current zoom value.
 * When between stops, snaps to the nearest stop above; with none left, returns
 * `range.max`.
 */
export function stepZoomIn(currentZoom: number, range: ZoomRange): number {
	const nextStop = ZOOM_STOPS.find(
		(stop) => stop > currentZoom + ZOOM_STEP_EPSILON,
	);
	return nextStop ?? range.max;
}

/**
 * Returns the next fixed stop below the current zoom value.
 * When between stops, snaps to the nearest stop below; with none left, returns
 * `range.min`, which inside a canvas object lies below the lowest stop.
 */
export function stepZoomOut(currentZoom: number, range: ZoomRange): number {
	for (let i = ZOOM_STOPS.length - 1; i >= 0; i--) {
		if (ZOOM_STOPS[i] < currentZoom - ZOOM_STEP_EPSILON) {
			return ZOOM_STOPS[i];
		}
	}
	return range.min;
}
