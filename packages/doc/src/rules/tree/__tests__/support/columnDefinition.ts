import { builtinObjectDocDefinitions } from "../../../../definitions/builtin/builtinObjectDocDefinitions";
import type { ObjectDocDefinition } from "../../../../plugin/ObjectDocDefinition";

/**
 * A type holding children other than the group, the way a second built-in one would:
 * `children` among its extraKeys so a doc of it is accepted with one, and a
 * validateDoc saying nothing. Never turned (`transform: "identity"`), so a turn
 * leaves it alone. `declared: false` leaves ObjectFeatures.children out of
 * the same definition, to show that the declaration is what the walks read.
 */
const columnDefinition = (declared: boolean): ObjectDocDefinition => ({
	features: {
		type: "column",
		geometry: "point",
		transform: "identity",
		...(declared ? { children: true } : {}),
	},
	extraKeys: ["children"],
	validateDoc: () => [],
});

/**
 * The built-in types plus {@link columnDefinition}, handed in as `presetDefinitions`
 * (a plugin's type may not declare children).
 */
export const presetDefinitionsWithColumn = (
	declared: boolean,
): Record<string, ObjectDocDefinition> => ({
	...builtinObjectDocDefinitions,
	column: columnDefinition(declared),
});
