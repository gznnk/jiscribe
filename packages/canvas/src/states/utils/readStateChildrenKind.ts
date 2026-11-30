import type { ObjectFeatures } from "@jiscribe/doc/model/objects/types/ObjectFeatures";

/**
 * How a state holds other objects, read off the features its type stamped on it:
 * "free" for a group, "flow" for a flow. A state carrying no features (a
 * synthetic one, such as the multi-select group) holds none.
 *
 * @param value - Any value; anything but an object whose `features` is an object reads as undefined
 */
export const readStateChildrenKind = (
	value: unknown,
): ObjectFeatures["children"] => {
	if (typeof value !== "object" || value === null || !("features" in value)) {
		return undefined;
	}
	const { features } = value;
	if (
		typeof features !== "object" ||
		features === null ||
		!("children" in features)
	) {
		return undefined;
	}
	const { children } = features;
	return children === "free" || children === "flow" ? children : undefined;
};
