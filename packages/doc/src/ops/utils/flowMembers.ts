import { rejectIds, visitObjects } from "./objectAccess";
import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectRecord } from "../../model/objects/base/ObjectRecord";
import type { DocDefinitions } from "../../plugin/DocDefinitions";
import {
	isFlowDoc,
	isHeightDecidedByChildren,
	listFlowDecidedFields,
} from "../../rules/flow/flowPlacement";
import { holdsChildren } from "../../rules/tree/holdsChildren";
import { readChildren } from "../../rules/tree/readChildren";
import { DocOperationError } from "../errors";

/** The objects the flows of a document hold, by id. */
export type FlowMembers = {
	/** The flows' direct children, whose place their flow decides. */
	childIds: ReadonlySet<string>;
	/** The flow holding each of those children directly, by the child's id. */
	parentByChildId: ReadonlyMap<string, ObjectRecord>;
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
	isFlowDoc(object) && holdsChildren(definitions.get(object.type)?.features);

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
	const parentByChildId = new Map<string, ObjectRecord>();
	const memberIds = new Set<string>();
	for (const object of doc.root as ObjectRecord[]) {
		if (!isFlowObject(object, definitions)) {
			continue;
		}
		const children = readChildren(object, definitions);
		for (const child of children) {
			childIds.add(child.id);
			parentByChildId.set(child.id, object);
		}
		visitObjects(
			children,
			({ id }) => {
				memberIds.add(id);
			},
			definitions,
		);
	}
	return { childIds, parentByChildId, memberIds };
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

/** The flow holding `id` directly, or undefined when no flow does. */
const findFlowHolding = (
	doc: CanvasDoc,
	id: string,
	definitions: DocDefinitions,
): ObjectRecord | undefined =>
	(doc.root as ObjectRecord[]).find(
		(object) =>
			isFlowObject(object, definitions) &&
			readChildren(object, definitions).some((child) => child.id === id),
	);

/**
 * Refuse a write naming fields of `object` that a flow decides (listFlowDecidedFields):
 * a flow's `height`, and a child's place, and a text child's width, layout and rotation.
 * (layoutFlows would put them back).
 *
 * @param doc - Read for the flow holding `object`; not modified
 * @param object - The object the write is to, as it stands in `doc`
 * @param fieldNames - The fields the write would set; names no flow decides pass
 * @param definitions - Type table telling a registered flow (isFlowObject)
 */
export const rejectFlowDecidedFields = (
	doc: CanvasDoc,
	object: ObjectRecord,
	fieldNames: readonly string[],
	definitions: DocDefinitions,
): void => {
	const isFlow = isFlowObject(object, definitions);
	const parent = findFlowHolding(doc, object.id, definitions);
	if (!isFlow && parent === undefined) {
		return;
	}
	const decidedFields = listFlowDecidedFields(object, parent);
	const refusedFields = fieldNames.filter((name) =>
		decidedFields.includes(name),
	);
	if (refusedFields.length === 0) {
		return;
	}
	if (isHeightDecidedByChildren(object) && refusedFields.includes("height")) {
		throw new DocOperationError(
			`${object.id} ("${object.type}") has no height of its own to set: its height is what its children stack up to`,
		);
	}
	throw new DocOperationError(
		`${object.id} ("${object.type}") sits in a flow, which sets its ${refusedFields.join(", ")} itself; change the flow instead`,
	);
};
