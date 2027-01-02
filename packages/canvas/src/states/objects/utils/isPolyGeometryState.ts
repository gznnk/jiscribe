import { isPoly, type Poly } from "@jiscribe/doc";

import type { ObjectState } from "../base/ObjectState";

/**
 * Whether a state is a shape held as its own vertices: one of a type whose
 * geometry is `"poly"` (a polygon, a polyline). Such a shape is framed, snapped
 * and turned by its points. A connector holds `points` too, but as the route
 * geometry, which follows its ends instead.
 *
 * @param value - The state to test; undefined (an id the object map lacks) and
 *   a state carrying no `features` (a synthetic one, such as the multi-select
 *   group) answer false, as does one whose `points` are not vertices (isPoly)
 */
export const isPolyGeometryState = <T extends ObjectState>(
	value: T | undefined,
): value is T & Poly =>
	value !== undefined && value.features?.geometry === "poly" && isPoly(value);
