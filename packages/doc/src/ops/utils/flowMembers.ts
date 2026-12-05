import { rejectIds, visitObjects } from "./objectAccess";
import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectRecord } from "../../model/objects/base/ObjectRecord";
import type { DocDefinitions } from "../../plugin/DocDefinitions";
import {
	isFigureDoc,
	isFlowDoc,
	isHeightDecidedByChildren,
	listFlowDecidedFields,
} from "../../rules/flow/flowPlacement";
import { holdsChildren } from "../../rules/tree/holdsChildren";
import { readChildren } from "../../rules/tree/readChildren";
import { DocOperationError, FlowOrderKeptError } from "../errors";

/** The objects the flows of a document hold, by id. */
export type FlowMembers = {
	/** The flows' direct children, whose place their flow decides. */
	childIds: ReadonlySet<string>;
	/** The flow holding each of those children directly, by the child's id. */
	parentByChildId: ReadonlyMap<string, ObjectRecord>;
	/** Everything below a flow, its direct children included. */
	memberIds: ReadonlySet<string>;
	/**
	 * For everything below a flow, the flow's direct child it is or sits inside: a
	 * direct child maps to itself, and what a group or a figure in a flow holds, at any
	 * depth, to that group or figure. An id below no flow has no entry.
	 */
	childIdByMemberId: ReadonlyMap<string, string>;
	/** Everything below a figure a flow holds, at any depth; the figures themselves not. */
	figureMemberIds: ReadonlySet<string>;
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
	const childIdByMemberId = new Map<string, string>();
	const figureMemberIds = new Set<string>();
	for (const object of doc.root as ObjectRecord[]) {
		if (!isFlowObject(object, definitions)) {
			continue;
		}
		for (const child of readChildren(object, definitions)) {
			childIds.add(child.id);
			parentByChildId.set(child.id, object);
			const isFigure = isFigureDoc(child);
			visitObjects(
				[child],
				({ id }) => {
					memberIds.add(id);
					childIdByMemberId.set(id, child.id);
					if (isFigure && id !== child.id) {
						figureMemberIds.add(id);
					}
				},
				definitions,
			);
		}
	}
	return {
		childIds,
		parentByChildId,
		memberIds,
		childIdByMemberId,
		figureMemberIds,
	};
};

/** Why an op that moves or restacks objects among their siblings refuses a flow's child. */
export const FLOW_CHILD_REASON =
	"sits in a flow, which places its children itself; move the flow, or change what a child holds";

/**
 * Why a grouping op refuses to move an object a group in a flow holds anywhere but
 * into a group inside that same group.
 */
export const FLOW_MEMBER_REASON =
	"sits in a group a flow holds, and goes into no group but one inside that same group: take it out of its groups to the root first";

/**
 * Why a grouping op refuses to move an object a figure holds anywhere but into a group
 * inside that same figure.
 */
export const FIGURE_MEMBER_REASON =
	"sits in a figure, and goes into no group but one inside that same figure; nothing takes it out of the figure yet";

/**
 * Why an object holding a body drawn from source cannot go into a flow, at any depth
 * outside a figure.
 */
export const FLOW_SOURCE_REASON =
	"holds a body drawn from source, whose height a flow cannot measure to stack it, so it cannot go into a flow at any depth outside a figure";

/**
 * Whether `object` or anything it holds draws its body from source
 * (`features.text: "source"`), which no flow may hold at any depth outside a figure
 * (checkStructure). What a figure holds is not looked at, the figure's height being
 * its own.
 *
 * @param object - The object asked about; what it holds is walked through `definitions`, stopping at a figure
 * @param definitions - Type table `features.text` and `features.children` are read from; a type it does not know holds no source
 */
export const holdsSourceText = (
	object: ObjectRecord,
	definitions: DocDefinitions,
): boolean => {
	if (definitions.get(object.type)?.features.text === "source") {
		return true;
	}
	return (
		!isFigureDoc(object) &&
		readChildren(object, definitions).some((child) =>
			holdsSourceText(child, definitions),
		)
	);
};

/**
 * Refuse the ids among `ids` that a flow holds directly, for an op that would change
 * the order the flow stacks them in: restacking, grouping or ungrouping them. One
 * {@link FlowOrderKeptError} names all of them.
 *
 * @param ids - Ids the caller named; repeats are named once
 * @param members - What the document's flows hold (collectFlowMembers)
 */
export const rejectFlowOrderChange = (
	ids: readonly string[],
	members: FlowMembers,
): void => {
	const childIds = [...new Set(ids.filter((id) => members.childIds.has(id)))];
	if (childIds.length > 0) {
		throw new FlowOrderKeptError(
			`${childIds.join(", ")}: sits directly in a flow, whose order is the order it stacks its children in; restacking, grouping and ungrouping do not change it`,
			childIds,
		);
	}
};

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
 * a flow's `height`, a child's place, a text child's width, layout and rotation, and a
 * figure child's width (layoutFlows would put them back).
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
