import type { CanvasPlugin } from "../../../plugin/CanvasPlugin";
import { defineObject } from "../../../plugin/ObjectTypeDefinition";

/**
 * A plugin whose `checked` type's doc validator refuses an object carrying
 * `rejected: true`, so a test can tell whether a document check ran the
 * plugin's validator: with the plugin the object is refused, without it the
 * type is unknown and the object passes as an opaque one.
 */
export const checkedPlugin: CanvasPlugin = {
	id: "checked-plugin",
	objects: {
		checked: defineObject({
			features: { type: "checked", geometry: "rect" },
			validateDoc: (doc, path) =>
				doc.rejected === true
					? [
							{
								path: `${path}.rejected`,
								message: "rejected by the plugin",
								severity: "error",
							},
						]
					: [],
			mapper: {
				toDoc: (state) => ({ id: state.id, type: "checked" }),
				toState: (doc) => ({ id: doc.id, type: "checked" }),
			},
			stateValidator: () => true,
			component: () => null,
			behavior: {
				moveByDelta: (state) => state,
				transformByGroup: (state) => state,
				rotateByGroup: (state) => state,
			},
			menu: [],
		}),
	},
};

/** A `checked` object its plugin's validator refuses, as an embedded document holds it. */
export const REJECTED_CHECKED_DOC = {
	id: "inner",
	type: "checked",
	x: 0,
	y: 0,
	width: 10,
	height: 10,
	rejected: true,
};
