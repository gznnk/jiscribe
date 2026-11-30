import type { ObjectShapeStyleDefaults } from "./shapeStyleFallback";
import { ARROW_STYLE_KEYS } from "../../model/objects/base/ArrowStyleDoc";
import { FILL_STYLE_KEYS } from "../../model/objects/base/FillStyleDoc";
import { RADIUS_STYLE_KEYS } from "../../model/objects/base/RadiusStyleDoc";
import { STROKE_STYLE_KEYS } from "../../model/objects/base/StrokeStyleDoc";
import type { ObjectFeatures } from "../../model/objects/types/ObjectFeatures";
import { pickDefined } from "../../model/objects/utils/pickDefined";

/**
 * The draw-time shape-style defaults of one type, read out of the creation
 * defaults it already declares (`ObjectDocDefinition.defaults`), so a type gets
 * its draw-time defaults from the same place its factory materializes them from
 * and the two cannot diverge.
 *
 * Only the groups the type's features enable are read: a stroke-only type
 * contributes no fill even where its defaults happen to state one, and an
 * ellipse's `rx` — geometry rather than a corner radius — is left out for want
 * of `features.radius`. Values are taken as they stand — the doc validator is
 * what judges them.
 *
 * @param features - The type's feature flags; one enabling none of `stroke` / `fill` / `radius` / `arrow` yields undefined
 * @param defaults - The type's creation defaults (its `*_DOC_DEFAULTS`), undefined for a type that declares none
 * @returns The defaults, or undefined when nothing is declared — the value `register` is meant to be handed
 */
export const extractShapeStyleDefaults = (
	features: ObjectFeatures,
	defaults: Readonly<Record<string, unknown>> | undefined,
): ObjectShapeStyleDefaults | undefined => {
	if (defaults === undefined) {
		return undefined;
	}
	// The creation defaults spell every style group out flat on the doc, so they
	// are read as the groups' own fields.
	const shapeDefaults: ObjectShapeStyleDefaults = defaults;
	const style = pickDefined(shapeDefaults, [
		...(features.stroke ? STROKE_STYLE_KEYS : []),
		...(features.fill ? FILL_STYLE_KEYS : []),
		...(features.radius ? RADIUS_STYLE_KEYS : []),
		...(features.arrow ? ARROW_STYLE_KEYS : []),
	]);
	return Object.keys(style).length === 0 ? undefined : style;
};
