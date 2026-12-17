import { isPoint } from "./isPoint";
import type { PolyVertex } from "../types/PolyVertex";

/**
 * Type guard for {@link PolyVertex}.
 *
 * @param value - Value to narrow; a vertex passes when its `x` / `y` are finite
 *   numbers and each of `handleIn` / `handleOut` is either undefined or itself a
 *   point of finite numbers (null is rejected). Extra properties are allowed, as
 *   {@link isPoint} allows them
 */
export const isPolyVertex = (value: unknown): value is PolyVertex => {
	if (!isPoint(value)) {
		return false;
	}
	const { handleIn, handleOut } = value as PolyVertex;
	return (
		(handleIn === undefined || isPoint(handleIn)) &&
		(handleOut === undefined || isPoint(handleOut))
	);
};
