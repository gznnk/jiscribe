import { rejectIds, visitObjects } from "./objectAccess";
import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectRecord } from "../../model/objects/base/ObjectRecord";
import type { DocDefinitions } from "../../plugin/DocDefinitions";
import { isPlacedByParent } from "../../rules/flow/flowPlacement";
import { holdsChildren } from "../../rules/tree/holdsChildren";
import { readChildren } from "../../rules/tree/readChildren";

/** The objects the flows of a document hold, by id. */
export type FlowMembers = {
	/** The flows' direct children, whose place their flow decides. */
	childIds: ReadonlySet<string>;
	/** Everything below a flow, its direct children included. */
	memberIds: ReadonlySet<string>;
};

/**
 * Whether `object` is a flow the definitions register, and so one whose children
 * are objects of the document rather than part of an opaque object.
 */
export const isFlowObject = (
	object: ObjectRecord,
	definitions: DocDefinitions,
): boolean =>
	isPlacedByParent(object) &&
	holdsChildren(definitions.get(object.type)?.features);

/**
 * What the flows of `doc` hold. A flow sits at the root only, so the walk reads
 * `root` and descends into the flows alone; a document holding none costs one pass
 * over `root`.
 */
export const collectFlowMembers = (
	doc: CanvasDoc,
	definitions: DocDefinitions,
): FlowMembers => {
	const childIds = new Set<string>();
	const memberIds = new Set<string>();
	for (const object of doc.root as ObjectRecord[]) {
		if (!isFlowObject(object, definitions)) {
			continue;
		}
		const children = readChildren(object, definitions);
		for (const child of children) {
			childIds.add(child.id);
		}
		visitObjects(
			children,
			({ id }) => {
				memberIds.add(id);
			},
			definitions,
		);
	}
	return { childIds, memberIds };
};

/** Why an op that moves or restacks objects among their siblings refuses a flow's child. */
export const FLOW_CHILD_REASON =
	"sits in a flow, which places its children itself; move the flow, or change what a child holds";

/** Why an op that changes which object holds which refuses an object in a flow. */
export const FLOW_MEMBER_REASON =
	"sits in a flow, whose children cannot be regrouped or taken out yet";

/**
 * Refuse the ids among `ids` that a flow holds directly, with one message naming all
 * of them.
 *
 * @param ids - Ids the caller named
 * @param members - What the document's flows hold (collectFlowMembers)
 * @param reason - What the message says after the ids
 */
export const rejectFlowChildren = (
	ids: readonly string[],
	members: FlowMembers,
	reason: string,
): void => {
	rejectIds([...new Set(ids.filter((id) => members.childIds.has(id)))], reason);
};

/**
 * Refuse the ids among `ids` that sit anywhere below a flow, with one message naming
 * all of them.
 *
 * @param ids - Ids the caller named
 * @param members - What the document's flows hold (collectFlowMembers)
 * @param reason - What the message says after the ids
 */
export const rejectFlowMembers = (
	ids: readonly string[],
	members: FlowMembers,
	reason: string,
): void => {
	rejectIds(
		[...new Set(ids.filter((id) => members.memberIds.has(id)))],
		reason,
	);
};
