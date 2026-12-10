import type { ObjectState } from "../base/ObjectState";
import type { PolygonState } from "../primitives/polygon/PolygonState";
import type { PolylineState } from "../primitives/polyline/PolylineState";

/**
 * Whether a state is a shape its vertices alone define — a polygon or a polyline
 * — which gets vertex handles and a rotation knob that turns the vertices
 * rather than storing an angle. A connector is not one, though its geometry is
 * "poly" as well.
 *
 * `points` is checked as well as the type name: with the built-ins left out
 * (`config.objectTypes`), a plugin may register either name with a state of its
 * own.
 *
 * @param value - The state to test; only `type` and `points` are read
 */
export const isVertexShapedState = (
	value: ObjectState,
): value is PolygonState | PolylineState =>
	(value.type === "polygon" || value.type === "polyline") &&
	"points" in value &&
	Array.isArray(value.points);
