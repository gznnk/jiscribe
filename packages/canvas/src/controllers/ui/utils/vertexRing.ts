/**
 * The ring drawn around a vertex handle to mark it: the picked vertex in
 * VertexControls, and the first vertex of a path a press would close on in
 * DrawingPreviewOverlay. Screen px, divided by the zoom where drawn.
 */
export const VERTEX_RING_RADIUS = 7;

/** Stroke width of the ring ({@link VERTEX_RING_RADIUS}), in screen px */
export const VERTEX_RING_STROKE_WIDTH = 1.5;

/** Stroke opacity of the ring ({@link VERTEX_RING_RADIUS}) */
export const VERTEX_RING_OPACITY = 0.6;
