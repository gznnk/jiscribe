import type { ObjectState } from "@jiscribe/canvas-sdk";
import type { TransformedFrame } from "@jiscribe/geometry";

import type {
	GroupMarkerDirectionField,
	GroupMarkerTipPositionField,
} from "../../schema/shared/GroupMarkerFields";

/**
 * What the shared tip control and its handlers read off a group marker: the
 * placed box plus the two fields the markers add. Written structurally rather
 * than as a union of the three states, so a control registered on one type
 * still type-checks against that type's own state.
 */
export type GroupMarkerControlState = ObjectState &
	TransformedFrame &
	GroupMarkerDirectionField &
	GroupMarkerTipPositionField;
