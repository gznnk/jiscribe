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
	/**
	 * The flows' direct children, texts and figures, whose place their flow decides.
	 * What a figure holds is not among them: those are ordinary objects.
	 */
	childIds: ReadonlySet<string>;
	/** The flow holding each of those children directly, by the child's id. */
	parentByChildId: ReadonlyMap<string, ObjectRecord>;
	/**
	 * The figure each object below one sits in, at any depth, by the object's id; the
	 * figures themselves have no entry, nor does anything outside a figure.
	 */
	figureByContentId: ReadonlyMap<string, ObjectRecord>;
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
 * `root` and descends into the flows and their figures alone; a document holding none
 * costs one pass over `root`.
 */
export const collectFlowMembers = (
	doc: CanvasDoc,
	definitions: DocDefinitions,
): FlowMembers => {
	const childIds = new Set<string>();
	const parentByChildId = new Map<string, ObjectRecord>();
	const figureByContentId = new Map<string, ObjectRecord>();
	for (const object of doc.root as ObjectRecord[]) {
		if (!isFlowObject(object, definitions)) {
			continue;
		}
		for (const child of readChildren(object, definitions)) {
			childIds.add(child.id);
			parentByChildId.set(child.id, object);
			if (isFigureDoc(child)) {
				visitObjects(
					readChildren(child, definitions),
					({ id }) => {
						figureByContentId.set(id, child);
					},
					definitions,
				);
			}
		}
	}
	return { childIds, parentByChildId, figureByContentId };
};

/** Why an op that moves or restacks objects among their siblings refuses a flow's child. */
export const FLOW_CHILD_REASON =
	"sits in a flow, which places its children itself; move the flow, or change what a child holds";

/**
 * Why a grouping op refuses to move an object a figure holds into a group outside that
 * figure.
 */
export const FIGURE_CONTENT_REASON =
	"sits in a figure and goes into no group outside it: take it out with remove_from_figure, or move it to another figure with place_in_figure, first";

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
 * Refuse the objects among `objects` that a flow holds directly, for an op that would
 * move them on their own (align, distribute, lay out, route): a figure with a message
 * pointing at the shapes it holds, which these ops take as anywhere, and a text with
 * {@link FLOW_CHILD_REASON}.
 *
 * @param objects - The objects the caller named, as they stand in the document
 * @param members - What the document's flows hold (collectFlowMembers)
 */
export const rejectFlowChildren = (
	objects: readonly ObjectRecord[],
	members: FlowMembers,
): void => {
	const childIds = (isFigure: boolean): string[] => [
		...new Set(
			objects
				.filter(
					(object) =>
						members.childIds.has(object.id) && isFigureDoc(object) === isFigure,
				)
				.map(({ id }) => id),
		),
	];
	rejectIds(
		childIds(true),
		"is a figure, which its flow places; name the shapes it holds instead",
	);
	rejectIds(childIds(false), FLOW_CHILD_REASON);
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
