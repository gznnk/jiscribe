import {
	BODY_TEXT_SLOT_ID,
	hasLabelFill,
	isEmptyRichText,
	readTextMeasurementGeneration,
	readTextSlotContent,
} from "@jiscribe/doc";
import {
	calcAffineTransformedPoint,
	degreesToRadians,
	isFrame,
} from "@jiscribe/geometry";
import type { Frame, Point, TransformedFrame } from "@jiscribe/geometry";

import type {
	ObjectPartKindDefinition,
	ObjectPartKindRegistry,
} from "../../../rendering/objects/registry/ObjectPartKindRegistry";
import { TEXT_SLOT_PART_KIND } from "../../../rendering/objects/registry/ObjectPartKindRegistry";
import { calcTextRegion } from "../../../rendering/objects/utils/calcTextRegion";
import { isAutoLabelFill } from "../../../rendering/objects/utils/resolveLabelFill";
import type { LabelTextStyleState } from "../../../states/objects/base/LabelTextStyleState";
import type { ObjectState } from "../../../states/objects/base/ObjectState";
import type { TextStyleState } from "../../../states/objects/base/TextStyleState";
import { readTransformedFrame } from "../../../states/objects/utils/readTransformedFrame";

/**
 * A caption's center as last worked out for one object state, which never
 * changes: still the answer while the text measurement and the part kind
 * placing the caption are the ones it was worked out under.
 */
type CaptionCenterEntry = {
	measurementGeneration: number;
	textSlotKind: ObjectPartKindDefinition | undefined;
	/** In world coordinates; null for a caption with no text, which paints no box. */
	center: Point | null;
};

const captionCenterCache = new WeakMap<ObjectState, CaptionCenterEntry>();

/** The center of a caption's box in world coordinates, from the region its part kind places it in, carried through the owner's transform. */
const calcCaptionCenter = (
	captioned: ObjectState & Frame & TextStyleState,
	frame: TransformedFrame,
	textSlotKind: ObjectPartKindDefinition | undefined,
): Point => {
	const region = calcTextRegion(captioned, BODY_TEXT_SLOT_ID, textSlotKind);
	return calcAffineTransformedPoint(
		region.x + region.width / 2,
		region.y + region.height / 2,
		frame.scaleX,
		frame.scaleY,
		degreesToRadians(frame.rotation),
		frame.cx,
		frame.cy,
	);
};

/**
 * Where the box's center of the caption of a `features.text: "label"` shape
 * with an `"auto"` background and some text lies, else null.
 *
 * The last center stands while the object is the same state, the part kind placing
 * its caption the same definition, and the text measurement generation
 * (readTextMeasurementGeneration) the same, so an object a pass did not change is
 * not placed again. A write in place to the state goes unnoticed; canvas states are
 * never written in place.
 *
 * @param obj - The object holding the caption, whose identity is the cache key
 * @param objectPartKind - Places the caption's box; the canvas's own registry
 * @returns The center in world coordinates; null for an object with no such caption
 */
export const readCachedCaptionCenter = (
	obj: ObjectState,
	objectPartKind: Pick<ObjectPartKindRegistry, "get">,
): Point | null => {
	if (!hasLabelFill(obj.features?.text) || !isFrame(obj)) {
		return null;
	}
	const captioned = obj as ObjectState &
		Frame &
		Partial<LabelTextStyleState> &
		TextStyleState;
	if (!isAutoLabelFill(captioned.labelFill)) {
		return null;
	}
	const textSlotKind = objectPartKind.get(obj.type, TEXT_SLOT_PART_KIND);
	const measurementGeneration = readTextMeasurementGeneration();
	const cached = captionCenterCache.get(obj);
	if (
		cached !== undefined &&
		cached.measurementGeneration === measurementGeneration &&
		cached.textSlotKind === textSlotKind
	) {
		return cached.center;
	}
	const bodySlot = captioned.text?.[BODY_TEXT_SLOT_ID];
	const frame = readTransformedFrame(captioned);
	const center =
		frame === null ||
		bodySlot === undefined ||
		isEmptyRichText(readTextSlotContent(bodySlot.text))
			? null
			: calcCaptionCenter(captioned, frame, textSlotKind);
	captionCenterCache.set(obj, { measurementGeneration, textSlotKind, center });
	return center;
};
