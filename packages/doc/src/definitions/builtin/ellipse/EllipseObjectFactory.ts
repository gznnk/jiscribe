import type { ObjectDoc } from "../../../model/objects/base/ObjectDoc";
import { ELLIPSE_DOC_DEFAULTS } from "../../../model/objects/primitives/ellipse/EllipseDoc";
import type { ObjectFactory } from "../../../plugin/ObjectFactory";
import { calcDrawBounds } from "../../../rules/geometry/calcDrawBounds";
import { numberOverride } from "../../factories/numberOverride";

export const EllipseObjectFactory: ObjectFactory = {
	createDoc(position, overrides) {
		// Cloned because defaults and overrides are module-level constants: a nested
		// value shared between two created objects would let an in-place edit of one
		// rewrite the other (same rule as createFrameObjectFactory).
		return structuredClone({
			...ELLIPSE_DOC_DEFAULTS,
			...overrides,
			id: crypto.randomUUID(),
			cx: position.x,
			cy: position.y,
		} as ObjectDoc);
	},

	calcDimensions(overrides) {
		return {
			halfWidth: numberOverride(overrides?.rx, ELLIPSE_DOC_DEFAULTS.rx),
			halfHeight: numberOverride(overrides?.ry, ELLIPSE_DOC_DEFAULTS.ry),
		};
	},

	createDocFromBounds(x1, y1, x2, y2, overrides, minSize) {
		const bounds = calcDrawBounds(x1, y1, x2, y2, minSize);
		if (bounds === null) {
			return null;
		}
		const rx = bounds.width / 2;
		const ry = bounds.height / 2;
		// Cloned for the same reason as in createDoc.
		return structuredClone({
			...ELLIPSE_DOC_DEFAULTS,
			...overrides,
			id: crypto.randomUUID(),
			cx: bounds.left + rx,
			cy: bounds.top + ry,
			rx,
			ry,
		} as ObjectDoc);
	},
};
