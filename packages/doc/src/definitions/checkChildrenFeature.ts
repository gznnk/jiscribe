import type { ObjectDocDefinition } from "../plugin/ObjectDocDefinition";

/**
 * The one type each `features.children` value belongs to: holding objects is
 * what every walk of the tree, the structure check and the doc ops all read off
 * the declaration, and each value comes with rules of its own (a group is never
 * left empty, a flow sits only at the root) that are written for that type.
 */
const CHILDREN_FEATURE_OWNERS = {
	free: "group",
	flow: "flow",
} as const satisfies Record<
	NonNullable<ObjectDocDefinition["features"]["children"]>,
	string
>;

/**
 * Refuses a type declaring `features.children` other than the built-in it is
 * reserved for ({@link CHILDREN_FEATURE_OWNERS}): `"free"` is the group's and
 * `"flow"` the flow's. The canvas registers its UI definitions through this too,
 * so both sides refuse the same types with the same message.
 *
 * @param type - The type name the definition is registered under; named in the error
 * @param definition - The definition being registered; only `features.children` is read, and a type declaring none passes
 * @throws When the declared value belongs to another type, naming the type, the value and its owner
 */
export const checkChildrenFeature = (
	type: string,
	definition: Pick<ObjectDocDefinition, "features">,
): void => {
	const { children } = definition.features;
	if (children === undefined) {
		return;
	}
	const owner = CHILDREN_FEATURE_OWNERS[children];
	if (type !== owner) {
		throw new Error(
			`ObjectDocDefinition "${type}": features.children "${children}" is the "${owner}" type's alone`,
		);
	}
};
