/**
 * The `data-action` grammar of a poly vertex's curve-handle knob:
 * `vertex-handle:<vertexIndex>:<in|out>`, the knob at the tip of that vertex's
 * `handleIn` or `handleOut` (VertexHandleControls draws it,
 * VertexHandleDragHandler takes it). Writers build the string with
 * {@link formatVertexHandleAction} and readers take it apart with
 * {@link parseVertexHandleAction}, so the grammar has one home.
 */

const VERTEX_HANDLE_PREFIX = "vertex-handle:";

/** Which of a vertex's two handles a knob is: `"in"` = `handleIn`, `"out"` = `handleOut`. */
export type VertexHandleSide = "in" | "out";

/** The vertex and the handle a `vertex-handle:` action names. */
export type VertexHandleTarget = {
	/** Index into the shape's `points` */
	vertexIndex: number;
	/** Which handle of that vertex */
	side: VertexHandleSide;
};

/** The PolyVertex field a side names. */
export const vertexHandleKeyOf = (
	side: VertexHandleSide,
): "handleIn" | "handleOut" => (side === "in" ? "handleIn" : "handleOut");

/**
 * The action of the knob at the tip of one vertex handle.
 *
 * @param vertexIndex - Index of the vertex in the shape's `points`; a
 *   non-negative integer
 * @param side - Which of its handles the knob moves
 */
export const formatVertexHandleAction = (
	vertexIndex: number,
	side: VertexHandleSide,
): string => `${VERTEX_HANDLE_PREFIX}${vertexIndex}:${side}`;

/** Whether `action` is in the `vertex-handle:` namespace, well formed or not. */
export const isVertexHandleAction = (action: string): boolean =>
	action.startsWith(VERTEX_HANDLE_PREFIX);

/**
 * Takes a `vertex-handle:` action apart.
 *
 * @param action - `event.targetAction`, untrusted DOM text
 * @returns The vertex and side, or null when the action is not
 *   `vertex-handle:<non-negative integer>:<in|out>`
 */
export const parseVertexHandleAction = (
	action: string,
): VertexHandleTarget | null => {
	if (!isVertexHandleAction(action)) {
		return null;
	}
	const [indexText, side, ...rest] = action
		.slice(VERTEX_HANDLE_PREFIX.length)
		.split(":");
	if (rest.length > 0 || (side !== "in" && side !== "out")) {
		return null;
	}
	if (!/^\d+$/.test(indexText)) {
		return null;
	}
	return { vertexIndex: Number(indexText), side };
};
