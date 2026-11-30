import type { GroupFeatures } from "@jiscribe/doc/model/objects/primitives/group/GroupDoc";
import type { Frame } from "@jiscribe/geometry";
import type { Prettify } from "@jiscribe/utility-types";

import { readStateChildrenKind } from "../../../utils/readStateChildrenKind";
import type { CreateObjectState } from "../../types/CreateObjectState";

// eslint-disable-next-line @typescript-eslint/no-unused-vars
declare const GroupStateBrand: unique symbol;

export type GroupState = Prettify<
	CreateObjectState<
		typeof GroupFeatures,
		typeof GroupStateBrand,
		{
			/**
			 * List of child object IDs.
			 * The order in the array represents the rendering order (Z-index).
			 */
			childIds: string[];
		}
	> &
		Frame // Bounding frame of the group (stored in DragStartSnapshot.keyPoints when needed)
>;

/**
 * Whether a value is a group's state: its features declare children held freely
 * (`features.children: "free"`) and it has a `childIds` array.
 *
 * @param value - Any value; one carrying no features (a synthetic state, such as the multi-select group) is not a group
 */
export const isGroupState = (value: unknown): value is GroupState =>
	readStateChildrenKind(value) === "free" &&
	typeof value === "object" &&
	value !== null &&
	"childIds" in value &&
	Array.isArray(value.childIds);
