// Applies a canvas operation that arrived from an agent's AI tool to the
// CanvasDoc being edited. docOps changes a document destructively, so it is
// always cloned before applying and the new object is what goes back to the
// host (given the same object, Canvas never decides it has to sync).

import {
	type ConnectorRouteKeptReason,
	ConnectorRouteKeptReasons,
	batchItemError,
	DocOperationError,
	type CanvasDoc,
	type DocOps,
	type FlowChildSummary,
	FlowOrderKeptError,
	isFigureDoc,
	isFlowDoc,
	type ObjectDoc,
	type ObjectSummary,
	type RemappedConnectorEnd,
	type SetStyleResult,
	TextKeptInOwnFieldsError,
} from "@jiscribe/doc";

import { MAX_DESCRIBE_CHARS, MAX_SUMMARY_CHARS } from "../canvasOps";
import type {
	AiCanvasOpOutcome,
	AiDocOp,
	AiNewObject,
	AiPoint,
	AiViewPadding,
	AiZOrderPlacement,
} from "../canvasOps";
import { canonicalizeFontWeights } from "./canonicalFontWeight";
import type { CanvasOpHistory } from "./canvasOpHistory";
import type { CanvasToolSet } from "../canvasToolSet";
import {
	describeRectEdges,
	formatNumber,
	formatRect,
	quoteIds,
} from "../resultText";
import type { AiDocBridge } from "./docBridge";

/** Why routeConnectors left a connector alone, as the result sentence says it */
const KEPT_CONNECTOR_REASON_TEXTS: Record<ConnectorRouteKeptReason, string> = {
	freeEnd: "an end attached to no shape",
	selfLoop: "a self loop",
	flowEnd: "an end on a flow's own text",
	declaredConnectPoint: "an end on a connect point the shape declares",
	containerEnd: "an end on a container shape the other end stands in or around",
	transformedEnd: "an end on a rotated or flipped shape",
	unmeasurableEnd: "an end on an object with no box of its own",
	overlappingEnds: "the two ends' shapes overlap",
	unroutable: "no way around the shapes between",
};

/** Where a flow at the root stacks one of its own children */
type FlowPlace = {
	/** The flow's id */
	flowId: string;
	/** The child's place among the flow's children, 0 the top */
	index: number;
};

/** Each id a flow at the root holds directly, with where that flow stacks it. */
const mapFlowPlacesByChildId = (doc: CanvasDoc): Map<string, FlowPlace> => {
	const flowPlacesByChildId = new Map<string, FlowPlace>();
	for (const object of doc.root) {
		const { children } = object as { children?: unknown };
		if (isFlowDoc(object) && Array.isArray(children)) {
			(children as ObjectDoc[]).forEach((child, index) => {
				flowPlacesByChildId.set(child.id, { flowId: object.id, index });
			});
		}
	}
	return flowPlacesByChildId;
};

/** The objects `children` holds, at any depth, read as plain records. */
const visitDescendants = (
	children: unknown,
	visit: (object: ObjectDoc) => void,
): void => {
	if (!Array.isArray(children)) {
		return;
	}
	for (const child of children as ObjectDoc[]) {
		visit(child);
		visitDescendants((child as { children?: unknown }).children, visit);
	}
};

/** Each id below a figure a flow at the root holds, at any depth, with that figure's id. */
const mapFigureIdsByContentId = (doc: CanvasDoc): Map<string, string> => {
	const figureIdsByContentId = new Map<string, string>();
	for (const object of doc.root) {
		if (!isFlowDoc(object)) {
			continue;
		}
		visitDescendants((object as { children?: unknown }).children, (child) => {
			if (isFigureDoc(child)) {
				visitDescendants(
					(child as { children?: unknown }).children,
					({ id }) => {
						figureIdsByContentId.set(id, child.id);
					},
				);
			}
		});
	}
	return figureIdsByContentId;
};

/** The ids among `ids` a flow at the root holds directly, in the order given, each once. */
const findFlowPlacedIds = (
	doc: CanvasDoc,
	ids: readonly string[],
): string[] => {
	const flowPlacesByChildId = mapFlowPlacesByChildId(doc);
	return [...new Set(ids)].filter((id) => flowPlacesByChildId.has(id));
};

/** What a move result adds for the objects a flow places, empty when it moved none. */
const describeFlowPlacedNote = (
	doc: CanvasDoc,
	ids: readonly string[],
): string => {
	const placedIds = findFlowPlacedIds(doc, ids);
	return placedIds.length === 0
		? ""
		: `; a flow places ${quoteIds(placedIds)}: each keeps the place the flow stacks it at, so read the bounds for where each one is`;
};

const describeCanvas = (doc: CanvasDoc): string => {
	// The document's own fields ahead of root whatever order the file holds them
	// in, so a cut-off result still says what the document is called
	const { root, ...frame } = doc;
	const json = JSON.stringify({ ...frame, root }, null, 2);
	if (json.length <= MAX_DESCRIBE_CHARS) {
		return json;
	}
	return [
		`(document truncated: ${json.length} chars total, showing the first ${MAX_DESCRIBE_CHARS}. The rest cannot be reached this way: read list_objects for the whole canvas as summaries, find_objects to narrow it down, and get_object for one object in full.)`,
		json.slice(0, MAX_DESCRIBE_CHARS),
	].join("\n");
};

/**
 * The summary list as JSON. Over the budget it does not cut through the middle
 * of a shape: it returns as many whole entries as fit and points at narrowing
 * the search instead (keeping the result in a form the AI can read back as
 * JSON)
 */
const describeSummaries = (summaries: readonly ObjectSummary[]): string => {
	const json = JSON.stringify(summaries);
	if (json.length <= MAX_SUMMARY_CHARS) {
		return json;
	}
	let charCount = "[]".length;
	let shownCount = 0;
	for (const summary of summaries) {
		charCount += JSON.stringify(summary).length + ",".length;
		if (charCount > MAX_SUMMARY_CHARS) {
			break;
		}
		shownCount += 1;
	}
	return [
		`(showing the first ${shownCount} of ${summaries.length} objects; the whole list is ${json.length} chars. Narrow the search with find_objects — by type, by the text a shape carries, by a rect, or by group — instead of reading the rest.)`,
		JSON.stringify(summaries.slice(0, shownCount)),
	].join("\n");
};

/**
 * The note a summary list carries when some of it is of a type this build does not
 * know; empty otherwise. Without it the flag reads as one more field, and the AI goes
 * on to move or restyle an object no op can reach
 */
const unknownTypeNote = (summaries: readonly ObjectSummary[]): string => {
	const unknownCount = summaries.filter(
		(summary) => summary.unknownType === true,
	).length;
	return unknownCount === 0
		? ""
		: ` (${unknownCount} of them flagged unknownType: a type this build does not know, kept in the file as written and not drawn; deleting, reordering and grouping reach it, nothing else does)`;
};

/** The names of the plugin tools that act on objects of `objectType`, in tool-set order */
const ownToolNamesOf = (toolSet: CanvasToolSet, objectType: string): string[] =>
	[...toolSet.objectTools.values()]
		.filter((tool) => tool.objectType === objectType)
		.map((tool) => tool.name);

/**
 * The sentence pointing at the tools a type has of its own, for a result that met what
 * the generic ops cannot do on it; null for a type with none, which has nothing to point at
 */
const ownToolsPointer = (
	toolSet: CanvasToolSet,
	objectType: string,
): string | null => {
	const toolNames = ownToolNamesOf(toolSet, objectType);
	return toolNames.length === 0
		? null
		: `${objectType} has tools of its own for what the generic ops do not reach: ${toolNames.join(", ")}`;
};

/** How the getText result sentence names the text it read; with no slot given it is the body */
const textSlotLabel = (id: string, slot: string | undefined): string =>
	slot === undefined ? `"${id}"` : `slot "${slot}" of "${id}"`;

/** How a result sentence names a connector end: the id for an end attached to a shape, the coordinates for a free one */
const endpointLabel = (
	ownerId: string | undefined,
	point: AiPoint | undefined,
): string =>
	// Only called once applying has succeeded, so an end with no id always has a point
	ownerId !== undefined ? `"${ownerId}"` : `(${point?.x}, ${point?.y})`;

/** How a result sentence names what an inline decoration covers; omitting occurrence means every match */
const matchLabel = (match: string, occurrence: number | undefined): string =>
	occurrence === undefined
		? `every occurrence of "${match}"`
		: `occurrence ${occurrence} of "${match}"`;

/**
 * One line of the get_flow_outline result: index, type, id, box, and the start of a
 * text or the ids a figure holds
 */
const describeFlowChild = (
	{ id, type, bounds, text, memberIds }: FlowChildSummary,
	index: number,
): string => {
	const head = `${index}. ${type} "${id}" at ${formatRect(bounds)}`;
	if (memberIds !== undefined) {
		return memberIds.length === 0
			? `${head}, holding nothing`
			: `${head}, holding ${quoteIds(memberIds)} (back to front)`;
	}
	return text === null ? head : `${head}: ${JSON.stringify(text)}`;
};

/** The reorderObjects placement, in the wording a result sentence uses */
const PLACEMENT_PHRASES: Record<AiZOrderPlacement, string> = {
	front: "to the front",
	back: "to the back",
	forward: "one step forward",
	backward: "one step backward",
};

/** The note for groups that were emptied by moving objects in or out, and so went away */
const emptiedGroupsNote = (droppedGroupIds: readonly string[]): string =>
	droppedGroupIds.length === 0
		? ""
		: ` (${quoteIds(droppedGroupIds)} went with them: a group with nothing left in it is dropped)`;

/** The note for groups left with one member, which were dissolved with that member taking their place */
const dissolvedGroupsNote = (dissolvedGroupIds: readonly string[]): string =>
	dissolvedGroupIds.length === 0
		? ""
		: ` (${quoteIds(dissolvedGroupIds)} dissolved: a group left with one member gives its place to that member)`;

/** The note for an object already at the top or bottom of its siblings, where one reorder_objects placement would change nothing; empty otherwise */
const zOrderPlaceNote = (index: number, total: number): string => {
	if (index === total - 1) {
		return '; it is already drawn over its siblings, so reorder_objects "front" would change nothing';
	}
	if (index === 0) {
		return '; it is already behind its siblings, so reorder_objects "back" would change nothing';
	}
	return "";
};

/**
 * Applies an operation that only reads the document, and builds the result text
 * to hand back to the AI. Zero results, no match and null are not failures, so
 * they come back as a sentence that says so (docOps throws only when an id is
 * not in the document, and the caller turns that into ok:false).
 *
 * @returns The result text; null for anything that is not a read (the caller
 *   then sends it on to the changing side)
 */
const applyDocRead = (
	op: AiDocOp,
	doc: CanvasDoc,
	docOps: DocOps,
	toolSet: CanvasToolSet,
): string | null => {
	switch (op.kind) {
		case "listObjects": {
			const summaries = docOps.listObjects(doc);
			return summaries.length === 0
				? "the canvas is empty: it holds no objects at all"
				: `${summaries.length} object(s), in drawing order (back to front), each group followed by what it holds${unknownTypeNote(summaries)}:\n${describeSummaries(summaries)}`;
		}
		case "findObjects": {
			const { kind: _kind, ...filter } = op;
			const summaries = docOps.findObjects(doc, filter);
			return summaries.length === 0
				? `no object matches: the canvas holds ${docOps.listObjects(doc).length} object(s), and every condition you gave has to hold at once, so drop one of them or widen it`
				: `${summaries.length} match(es), in drawing order (back to front)${unknownTypeNote(summaries)}:\n${describeSummaries(summaries)}`;
		}
		case "getObject":
			return `"${op.id}" in full:\n${JSON.stringify(docOps.getObject(doc, op.id))}`;
		case "getObjectBounds": {
			const bounds = docOps.getObjectBounds(doc, op.id);
			return bounds === null
				? `"${op.id}" has no box of its own to measure: a connector follows the objects it joins, and an object of a type this build does not know is kept unread`
				: `"${op.id}" occupies ${describeRectEdges(bounds)}`;
		}
		case "getCombinedBounds": {
			const bounds = docOps.getCombinedBounds(doc, op.ids);
			if (bounds === null) {
				return op.ids === undefined
					? "the canvas is empty, so there is nothing to measure"
					: `nothing among ${quoteIds(op.ids)} has a box to measure: they are connectors or types this canvas cannot measure`;
			}
			return op.ids === undefined
				? `the whole drawing occupies ${describeRectEdges(bounds)}`
				: `${quoteIds(op.ids)} together occupy ${describeRectEdges(bounds)}`;
		}
		case "getText": {
			const text = docOps.getText(doc, op.id, op.slot);
			return text === ""
				? `${textSlotLabel(op.id, op.slot)} holds no text: its text is empty, not missing`
				: `the text of ${textSlotLabel(op.id, op.slot)} is "${text}"`;
		}
		case "getZOrder": {
			const { index, total } = docOps.getZOrder(doc, op.id);
			return `"${op.id}" stands at index ${index} of ${total} sibling(s), counting from the back within the parent holding it (index ${total - 1} is drawn on top)${zOrderPlaceNote(index, total)}`;
		}
		case "getParentGroup": {
			const parentId = docOps.getParentGroup(doc, op.id);
			const figureId = mapFigureIdsByContentId(doc).get(op.id);
			if (parentId !== null) {
				return figureId === undefined
					? `"${op.id}" is held by group "${parentId}"`
					: `"${op.id}" is held by group "${parentId}", inside figure "${figureId}"`;
			}
			if (figureId !== undefined) {
				return `"${op.id}" is in no group: figure "${figureId}" holds it directly`;
			}
			const flowId = mapFlowPlacesByChildId(doc).get(op.id)?.flowId;
			return flowId === undefined
				? `"${op.id}" sits at the top level of the canvas, in no group`
				: `"${op.id}" is in no group: flow "${flowId}" stacks it as one of its own children (get_flow_outline lists them)`;
		}
		case "getGroupMembers": {
			const memberIds = docOps.getGroupMembers(doc, op.groupId);
			return memberIds.length === 0
				? `group "${op.groupId}" holds nothing`
				: `group "${op.groupId}" holds ${memberIds.length} object(s) directly, in drawing order (back to front): ${quoteIds(memberIds)}`;
		}
		case "getFlowOutline": {
			const children = docOps.getFlowOutline(doc, op.flowId);
			return children.length === 0
				? `flow "${op.flowId}" stacks nothing`
				: `flow "${op.flowId}" stacks ${children.length} object(s), top to bottom:\n${children.map(describeFlowChild).join("\n")}`;
		}
		case "getConnectors": {
			const connectorIds = docOps.getConnectors(doc, op.id);
			return connectorIds.length === 0
				? `no connector has an end on "${op.id}"`
				: `${connectorIds.length} connector(s) have an end on "${op.id}", in drawing order: ${quoteIds(connectorIds)}`;
		}
		case "getConnectedObjects": {
			const connectedIds = docOps.getConnectedObjects(doc, op.id);
			return connectedIds.length === 0
				? `"${op.id}" reaches no other object: nothing is connected to it, or its connectors end at bare coordinates`
				: `"${op.id}" is connected to ${connectedIds.length} object(s): ${quoteIds(connectedIds)}`;
		}
		case "listTypes": {
			const typeSummaries = docOps.listTypes().map((summary) => {
				const toolNames = ownToolNamesOf(toolSet, summary.type);
				return toolNames.length === 0
					? summary
					: { ...summary, tools: toolNames };
			});
			return `the object types this canvas knows:\n${JSON.stringify(typeSummaries)}`;
		}
		default:
			return null;
	}
};

/** The result of an operation that created objects */
type DocCreateResult = { text: string; createdIds: string[] };

/** add_objects entries one placeInFlow puts into a flow together */
type FlowPlacementRun = {
	/** The flow they go into */
	flowId: string;
	/** The first entry's index, which the others follow on from; undefined for none given */
	index: number | undefined;
	/** Their places in the call's objects, in the order they are stacked in */
	entryIndexes: number[];
};

/**
 * Split the add_objects entries naming a flow into runs placeInFlow takes at once. An
 * entry joins the run before it when it names the same flow and either it and the run
 * give no index, or its index is the one right after the run's last; that is where
 * placing each entry in turn, counted after those before it, would put it too. An entry
 * naming no flow stays at the root and breaks no run
 */
const collectFlowPlacementRuns = (
	objects: readonly AiNewObject[],
): FlowPlacementRun[] => {
	const runs: FlowPlacementRun[] = [];
	objects.forEach(({ flow }, entryIndex) => {
		if (flow === undefined) {
			return;
		}
		const lastRun = runs.at(-1);
		const continuesLastRun =
			lastRun !== undefined &&
			lastRun.flowId === flow.flowId &&
			(lastRun.index === undefined
				? flow.index === undefined
				: flow.index === lastRun.index + lastRun.entryIndexes.length);
		if (continuesLastRun) {
			lastRun.entryIndexes.push(entryIndex);
		} else {
			runs.push({
				flowId: flow.flowId,
				index: flow.index,
				entryIndexes: [entryIndex],
			});
		}
	});
	return runs;
};

/**
 * Put one run of new objects into its flow. A refusal is reported against the entry it
 * belongs to, as placing each in turn would: on one, the run is placed again an entry at a
 * time to find it, the draft being thrown away with the failure anyway
 */
const placeFlowPlacementRun = (
	draftDoc: CanvasDoc,
	docOps: DocOps,
	objects: readonly AiNewObject[],
	addedIds: readonly string[],
	{ flowId, index, entryIndexes }: FlowPlacementRun,
): void => {
	const placeEntries = (
		runEntryIndexes: readonly number[],
		placeIndex: number | undefined,
	): void =>
		docOps.placeInFlow(
			draftDoc,
			flowId,
			runEntryIndexes.map((entryIndex) => addedIds[entryIndex]),
			placeIndex,
		);
	try {
		placeEntries(entryIndexes, index);
	} catch (runError) {
		if (!(runError instanceof DocOperationError)) {
			throw runError;
		}
		entryIndexes.forEach((entryIndex, offset) => {
			try {
				placeEntries(
					[entryIndex],
					index === undefined ? undefined : index + offset,
				);
			} catch (entryError) {
				throw entryError instanceof DocOperationError
					? batchItemError(
							"entries",
							entryIndex,
							objects[entryIndex].type,
							entryError,
						)
					: entryError;
			}
		});
		throw batchItemError(
			"entries",
			entryIndexes[0],
			objects[entryIndexes[0]].type,
			runError,
		);
	}
};

/**
 * Applies an operation that creates objects, and builds the result text to hand
 * back to the AI along with the new ids. On failure it throws DocOperationError,
 * which the caller turns into ok:false.
 *
 * @returns null for anything that does not create (the caller then sends it on
 *   to applyDocChange)
 */
const applyDocCreate = (
	op: AiDocOp,
	draftDoc: CanvasDoc,
	docOps: DocOps,
): DocCreateResult | null => {
	switch (op.kind) {
		case "addObjects": {
			if (op.groupNewObjects === true && op.parentGroupId !== undefined) {
				throw new DocOperationError(
					"groupNewObjects and parentGroupId ask for two different homes; give only one",
				);
			}
			const flowEntryIndex = op.objects.findIndex(
				(newObject) => newObject.flow !== undefined,
			);
			if (
				flowEntryIndex !== -1 &&
				(op.groupNewObjects === true || op.parentGroupId !== undefined)
			) {
				throw new DocOperationError(
					`entries[${flowEntryIndex}].flow and ${op.parentGroupId !== undefined ? "parentGroupId" : "groupNewObjects"} ask for two different homes; give only one`,
				);
			}
			const figureEntryIndex = op.objects.findIndex(
				(newObject) => newObject.figureId !== undefined,
			);
			if (figureEntryIndex !== -1 && op.parentGroupId !== undefined) {
				throw new DocOperationError(
					`entries[${figureEntryIndex}].figureId and parentGroupId ask for two different homes; to add into a group inside a figure, give parentGroupId alone`,
				);
			}
			if (
				op.groupNewObjects === true &&
				figureEntryIndex !== -1 &&
				new Set(op.objects.map(({ figureId }) => figureId)).size > 1
			) {
				throw new DocOperationError(
					"groupNewObjects puts everything this call adds in one group, so every entry names the same figureId or none does",
				);
			}
			if (op.parentGroupId !== undefined) {
				// Read first so a home that is no group is named before any entry fails
				docOps.getGroupMembers(draftDoc, op.parentGroupId);
			}
			const addedIds = docOps.addObjects(
				draftDoc,
				op.objects.map(({ flow, figureId, x, y, ...params }, index) => {
					if (flow !== undefined && figureId !== undefined) {
						throw batchItemError(
							"entries",
							index,
							params.type,
							new DocOperationError(
								"flow and figureId ask for two different homes; give only one",
							),
						);
					}
					// Judged on what the call leaves: a figure is built at the top level
					// like any entry, then put in its flow below
					if (flow === undefined && isFigureDoc(params)) {
						throw batchItemError(
							"entries",
							index,
							params.type,
							new DocOperationError(
								"a figure sits in a flow alone, so it is created only with flow given",
							),
						);
					}
					if (flow === undefined && (x === undefined || y === undefined)) {
						throw batchItemError(
							"entries",
							index,
							params.type,
							new DocOperationError(
								"x and y are required unless flow is given",
							),
						);
					}
					// The flow replaces x and decides y, so anything placed by them will do
					return { ...params, x: x ?? 0, y: y ?? 0 };
				}),
			);
			for (const run of collectFlowPlacementRuns(op.objects)) {
				placeFlowPlacementRun(draftDoc, docOps, op.objects, addedIds, run);
			}
			op.objects.forEach(({ type, figureId }, index) => {
				if (figureId === undefined) {
					return;
				}
				try {
					docOps.placeInFigure(draftDoc, figureId, [addedIds[index]]);
				} catch (error) {
					throw error instanceof DocOperationError
						? batchItemError("entries", index, type, error)
						: error;
				}
			});
			const flowPlacesByChildId = mapFlowPlacesByChildId(draftDoc);
			const added = op.objects
				.map((newObject, index) => {
					const addedId = addedIds[index];
					const entry = `${newObject.type} "${addedId}"`;
					if (newObject.flow !== undefined) {
						return `${entry} (in flow "${newObject.flow.flowId}" at index ${flowPlacesByChildId.get(addedId)?.index})`;
					}
					return newObject.figureId === undefined
						? entry
						: `${entry} (in figure "${newObject.figureId}")`;
				})
				.join(", ");
			if (op.parentGroupId !== undefined) {
				docOps.addObjectsToGroup(draftDoc, op.parentGroupId, addedIds);
				return {
					text: `added ${addedIds.length} objects inside "${op.parentGroupId}": ${added}`,
					createdIds: addedIds,
				};
			}
			if (op.groupNewObjects === true) {
				const { groupId } = docOps.groupObjects(draftDoc, addedIds);
				return {
					text: `added ${addedIds.length} objects as group "${groupId}": ${added}`,
					createdIds: [...addedIds, groupId],
				};
			}
			return {
				text: `added ${addedIds.length} objects: ${added}`,
				createdIds: addedIds,
			};
		}
		case "connectMany": {
			const newIds = docOps.connectMany(draftDoc, op.entries);
			const drawn = op.entries
				.map((entry, index) => {
					const source = endpointLabel(entry.sourceId, entry.sourcePoint);
					const target = endpointLabel(entry.targetId, entry.targetPoint);
					return `${source} → ${target} as "${newIds[index]}"`;
				})
				.join(", ");
			return {
				text: `connected ${newIds.length} connector(s): ${drawn}`,
				createdIds: newIds,
			};
		}
		case "groupObjects": {
			const { groupId, dissolvedGroupIds } = docOps.groupObjects(
				draftDoc,
				op.ids,
			);
			return {
				text: `grouped ${quoteIds(op.ids)} as "${groupId}"${dissolvedGroupsNote(dissolvedGroupIds)}`,
				createdIds: [groupId],
			};
		}
		default:
			return null;
	}
};

/**
 * Applies an operation that changes the document, and builds the result text to
 * hand back to the AI. On failure it throws DocOperationError, which the caller
 * turns into ok:false.
 */
const applyDocChange = (
	op: AiDocOp,
	draftDoc: CanvasDoc,
	docOps: DocOps,
	toolSet: CanvasToolSet,
): string => {
	switch (op.kind) {
		case "deleteObjects": {
			const { deletedIds, cascadedIds, dissolvedGroupIds } =
				docOps.deleteObjects(draftDoc, op.ids);
			const cascadeNote =
				cascadedIds.length === 0
					? ""
					: ` (${quoteIds(cascadedIds)} went with them: a connector loses its endpoint, a group its last child)`;
			return `deleted ${quoteIds(deletedIds)}${cascadeNote}${dissolvedGroupsNote(dissolvedGroupIds)}`;
		}
		case "setPositions": {
			docOps.setPositions(draftDoc, op.entries);
			const moved = op.entries
				.map(
					({ id, x, y }) =>
						`"${id}" to (${x ?? "unchanged"}, ${y ?? "unchanged"})`,
				)
				.join(", ");
			return `moved ${op.entries.length} object(s): ${moved}${describeFlowPlacedNote(
				draftDoc,
				op.entries.map(({ id }) => id),
			)}`;
		}
		case "translateObjects": {
			docOps.translateObjects(draftDoc, op.ids, op.deltaX, op.deltaY);
			return `moved ${quoteIds(op.ids)} by (${op.deltaX}, ${op.deltaY})${describeFlowPlacedNote(draftDoc, op.ids)}`;
		}
		case "resizeObjects": {
			docOps.resizeObjects(draftDoc, op.entries);
			const resized = op.entries
				.map(
					({ id, width, height }) =>
						`"${id}" to ${width ?? "unchanged"} x ${height ?? "unchanged"}`,
				)
				.join(", ");
			return `resized ${op.entries.length} object(s): ${resized}`;
		}
		case "setHeightMode": {
			if (op.mode === "auto") {
				docOps.setHeightMode(draftDoc, op.ids, { mode: "auto" });
				return `${quoteIds(op.ids)}: the height now follows the text`;
			}
			// The tool declaration leaves height optional (auto never reads it), so a
			// fixed height that has none is refused here
			if (op.height === undefined) {
				throw new DocOperationError(
					'a fixed height needs the height to write: pass height, or mode "auto" to let it follow the text',
				);
			}
			docOps.setHeightMode(draftDoc, op.ids, {
				mode: "fixed",
				height: op.height,
			});
			return `set the height of ${quoteIds(op.ids)} to ${op.height}`;
		}
		case "setRotation": {
			const { rotatedIds, ignoredIds } = docOps.setRotation(
				draftDoc,
				op.ids,
				op.rotation,
			);
			const ignoredNote =
				ignoredIds.length === 0
					? ""
					: ` (${quoteIds(ignoredIds)} stayed as they were: their type has no rotation)`;
			return rotatedIds.length === 0
				? `nothing turned: none of ${quoteIds(op.ids)} has a rotation of its own`
				: `turned ${quoteIds(rotatedIds)} to ${op.rotation}°${ignoredNote}`;
		}
		case "setPointsMany": {
			docOps.setPointsMany(draftDoc, op.entries);
			const reshaped = op.entries
				.map(({ id, points }) => `"${id}" to ${points.length} vertices`)
				.join(", ");
			return `reshaped ${op.entries.length} shape(s): ${reshaped}`;
		}
		case "reorderObjects": {
			docOps.reorderObjects(draftDoc, op.ids, op.placement);
			return `restacked ${quoteIds(op.ids)} ${PLACEMENT_PHRASES[op.placement]}`;
		}
		case "setBackground": {
			docOps.setBackground(draftDoc, op.color);
			// "painted it white" and "handed it back to the theme" are different
			// things, so the sentence returned tells them apart
			return op.color === null
				? "cleared the canvas background, so the surface follows the viewer's theme again"
				: `painted the canvas background ${op.color}`;
		}
		case "setDocumentView": {
			const declaration = docOps.setView(draftDoc, {
				...(op.padding === undefined ? {} : { padding: op.padding }),
				...(op.open === undefined ? {} : { open: op.open }),
				...(op.scroll === undefined ? {} : { scroll: op.scroll }),
			});
			// Reads back the declaration as written rather than what was asked for,
			// because some requests do not become a declaration at all, such as
			// padding that is 0 on every side
			if (declaration === null) {
				return "the document now declares nothing about how it is presented, so each host frames it its own way";
			}
			const parts = [
				declaration.padding === undefined
					? null
					: `padding ${describePadding(declaration.padding)}`,
				declaration.open === undefined
					? null
					: `framing "${declaration.open}" on open`,
				declaration.scroll === undefined
					? null
					: `scrolling "${declaration.scroll}"`,
			].filter((part) => part !== null);
			return `the document now declares ${parts.join(", ")}`;
		}
		case "setMeta": {
			const meta = docOps.setMeta(draftDoc, {
				...(op.id === undefined ? {} : { id: op.id }),
				...(op.name === undefined ? {} : { name: op.name }),
				...(op.description === undefined
					? {}
					: { description: op.description }),
			});
			const owner =
				op.id === undefined ? "the document" : JSON.stringify(op.id);
			if (meta === null) {
				return `${owner} now carries no name or description`;
			}
			const parts = [
				meta.name === undefined ? null : `named ${JSON.stringify(meta.name)}`,
				meta.description === undefined ? null : "described",
			].filter((part) => part !== null);
			return parts.length === 0
				? `${owner} now carries no name or description`
				: `${owner} is now ${parts.join(" and ")}`;
		}
		case "setStyle": {
			const { styledIds, ignored } = docOps.setStyle(
				draftDoc,
				op.ids,
				op.style,
			);
			const ignoredNote =
				ignored.length === 0
					? ""
					: ` (not supported by their type: ${describeIgnoredStyle(ignored, draftDoc, docOps, toolSet)})`;
			return styledIds.length === 0
				? `nothing to style: none of ${quoteIds(op.ids)} takes these properties${ignoredNote}`
				: `styled ${quoteIds(styledIds)}${ignoredNote}`;
		}
		case "setExtraProps": {
			const written = docOps.setExtraProps(draftDoc, op.id, op.extraProps);
			// It only comes back empty when every value was undefined; nothing was written
			return written.length === 0
				? `nothing to set on "${op.id}": every value was empty`
				: `set ${written.join(" / ")} on "${op.id}"`;
		}
		case "setTexts": {
			docOps.setTexts(draftDoc, op.entries);
			const written = op.entries
				.map(({ id, text, slot }) =>
					text === ""
						? `${textSlotLabel(id, slot)} cleared`
						: `${textSlotLabel(id, slot)} to "${text}"`,
				)
				.join(", ");
			return `set the text of ${op.entries.length} object(s): ${written}`;
		}
		case "setTextStyles": {
			docOps.setInlineTextStyles(draftDoc, op.entries);
			const styled = op.entries
				.map(
					({ id, match, occurrence, slot }) =>
						`${matchLabel(match, occurrence)} in ${textSlotLabel(id, slot)}`,
				)
				.join(", ");
			return `styled ${op.entries.length} stretch(es) of text: ${styled}`;
		}
		case "updateConnectors": {
			docOps.updateConnectors(draftDoc, op.entries);
			const updatedIds = op.entries.map(({ id }) => id);
			return `updated ${updatedIds.length} connector(s): ${quoteIds(updatedIds)}`;
		}
		case "alignObjects": {
			docOps.alignObjects(draftDoc, op.ids, op.edge);
			return `aligned ${quoteIds(op.ids)} on ${op.edge}`;
		}
		case "distributeObjects": {
			docOps.distributeObjects(draftDoc, op.ids, op.axis, op.spacing);
			return `distributed ${quoteIds(op.ids)} ${op.axis}ly`;
		}
		case "layoutObjects": {
			const { kind: _kind, ids, ...params } = op;
			const { nodeIds, connectorIds, restackedConnectorIds } =
				docOps.layoutObjects(draftDoc, ids, params);
			const laidOut =
				connectorIds.length === 0
					? `laid out ${quoteIds(nodeIds)} (no connectors between them)`
					: `laid out ${quoteIds(nodeIds)}, re-anchoring ${quoteIds(connectorIds)}`;
			return restackedConnectorIds.length === 0
				? laidOut
				: `${laidOut}; sent ${quoteIds(restackedConnectorIds)} back to just beneath the shape whose caption each runs under`;
		}
		case "routeConnectors": {
			const { connectorIds, keptConnectorIdsByReason, restackedConnectorIds } =
				docOps.routeConnectors(draftDoc, op.ids);
			const routed =
				connectorIds.length === 0
					? "redrew no connector"
					: `redrew ${quoteIds(connectorIds)}`;
			const kept = ConnectorRouteKeptReasons.flatMap((reason) => {
				const keptIds = keptConnectorIdsByReason[reason];
				return keptIds === undefined
					? []
					: [`${quoteIds(keptIds)} (${KEPT_CONNECTOR_REASON_TEXTS[reason]})`];
			});
			const restacked =
				restackedConnectorIds.length === 0
					? ""
					: `; sent ${quoteIds(restackedConnectorIds)} back to just beneath the shape whose caption each runs under`;
			return `${routed}${kept.length === 0 ? "" : `; left as they were: ${kept.join(", ")}`}${restacked}`;
		}
		case "dissolveGroups": {
			const releasedIds = docOps.dissolveGroups(draftDoc, op.ids);
			return releasedIds.length === 0
				? `dissolved ${quoteIds(op.ids)}, which held nothing to release`
				: `dissolved ${quoteIds(op.ids)}, releasing ${quoteIds(releasedIds)}`;
		}
		case "addToGroup": {
			const { droppedGroupIds, dissolvedGroupIds } = docOps.addObjectsToGroup(
				draftDoc,
				op.groupId,
				op.ids,
			);
			return `moved ${quoteIds(op.ids)} into "${op.groupId}"${emptiedGroupsNote(droppedGroupIds)}${dissolvedGroupsNote(dissolvedGroupIds)}`;
		}
		case "removeFromGroup": {
			const { releasedIds, droppedGroupIds, dissolvedGroupIds } =
				docOps.removeObjectsFromGroup(draftDoc, op.ids);
			return `took ${quoteIds(releasedIds)} out of their group${emptiedGroupsNote(droppedGroupIds)}${dissolvedGroupsNote(dissolvedGroupIds)}`;
		}
		case "placeInFlow": {
			docOps.placeInFlow(draftDoc, op.flowId, op.ids, op.index);
			const [firstId] = op.ids;
			if (firstId === undefined) {
				return `placed nothing in flow "${op.flowId}"`;
			}
			const { index, total } = docOps.getZOrder(draftDoc, firstId);
			return `placed ${quoteIds(op.ids)} in flow "${op.flowId}" from index ${index} of its ${total} children (0 is the top); the flow decides their y, so read get_flow_outline for where each one is`;
		}
		case "removeFromFlow": {
			docOps.removeFromFlow(draftDoc, op.ids);
			return op.ids.length === 1
				? `took ${quoteIds(op.ids)} out of its flow onto the top level, where it stays; the flow closes up behind it`
				: `took ${quoteIds(op.ids)} out of their flows onto the top level, each staying where it was; each flow closes up behind them`;
		}
		case "placeInFigure": {
			docOps.placeInFigure(draftDoc, op.figureId, op.ids);
			return `placed ${quoteIds(op.ids)} in figure "${op.figureId}", drawn on top of what it held, each where it was on the canvas; the flow now moves them with the figure`;
		}
		case "removeFromFigure": {
			docOps.removeFromFigure(draftDoc, op.ids);
			return op.ids.length === 1
				? `took ${quoteIds(op.ids)} out of its figure onto the top level, where it stays`
				: `took ${quoteIds(op.ids)} out of their figures onto the top level, each staying where it was`;
		}
		default:
			// describeCanvas, undo, the plugin tools, the reads and the ops that
			// create objects never reach here: applyCanvasOp deals with them first
			throw new DocOperationError(`unsupported operation: ${op.kind}`);
	}
};

/**
 * What setStyle left unwritten, object by object, followed by one pointer per type
 * that has tools of its own
 */
const describeIgnoredStyle = (
	ignored: SetStyleResult["ignored"],
	draftDoc: CanvasDoc,
	docOps: DocOps,
	toolSet: CanvasToolSet,
): string => {
	const ignoredTypes = new Set(
		ignored.map(({ id }) => docOps.getObject(draftDoc, id).type),
	);
	const pointers = [...ignoredTypes]
		.map((objectType) => ownToolsPointer(toolSet, objectType))
		.filter((pointer) => pointer !== null);
	return [
		...ignored.map(({ id, properties }) => `"${id}" ${properties.join(" / ")}`),
		...pointers,
	].join("; ");
};

/** The text op refusal behind a failure, which a batch op carries as its `cause`; null for any other failure */
const findTextKeptInOwnFieldsError = (
	error: unknown,
): TextKeptInOwnFieldsError | null => {
	if (error instanceof TextKeptInOwnFieldsError) {
		return error;
	}
	return error instanceof DocOperationError
		? findTextKeptInOwnFieldsError(error.cause)
		: null;
};

/** Whether a failure is, or wraps, a refusal to change the order a flow stacks its children in */
const isFlowOrderRefusal = (error: unknown): boolean =>
	error instanceof FlowOrderKeptError ||
	(error instanceof DocOperationError && isFlowOrderRefusal(error.cause));

/** The id an op names as the group to read or move into; undefined for an op naming none */
const groupTargetIdOf = (op: AiDocOp): string | undefined => {
	switch (op.kind) {
		case "getGroupMembers":
		case "addToGroup":
			return op.groupId;
		case "findObjects":
			return op.inGroup;
		case "addObjects":
			return op.parentGroupId;
		default:
			return undefined;
	}
};

/** Whether `id` names a flow at the root, or a figure one of them holds directly */
const findFlowOrFigureType = (
	doc: CanvasDoc,
	id: string,
): "flow" | "figure" | undefined => {
	for (const object of doc.root) {
		if (!isFlowDoc(object)) {
			continue;
		}
		if (object.id === id) {
			return "flow";
		}
		const { children } = object as { children?: unknown };
		if (
			Array.isArray(children) &&
			(children as ObjectDoc[]).some(
				(child) => child.id === id && isFigureDoc(child),
			)
		) {
			return "figure";
		}
	}
	return undefined;
};

/**
 * The sentence pointing at the flow and figure tools for a failure their rules explain:
 * a refusal to reorder a flow's children, a flow's own child or a figure's direct
 * content named to leave a group, or an op naming a flow or a figure where it wants a
 * group. Null for any other failure
 */
const flowToolsPointer = (
	op: AiDocOp,
	doc: CanvasDoc,
	error: unknown,
): string | null => {
	if (isFlowOrderRefusal(error)) {
		return "place_in_flow reorders a flow's own children and puts texts in, and remove_from_flow takes texts out";
	}
	if (op.kind === "removeFromGroup") {
		const flowPlacesByChildId = mapFlowPlacesByChildId(doc);
		if (op.ids.some((id) => flowPlacesByChildId.has(id))) {
			return "remove_from_flow takes a flow's own texts out";
		}
		const figureIdsByContentId = mapFigureIdsByContentId(doc);
		return op.ids.some((id) => figureIdsByContentId.has(id))
			? "remove_from_figure takes what a figure holds directly out of it"
			: null;
	}
	const groupId = groupTargetIdOf(op);
	const targetType =
		groupId === undefined ? undefined : findFlowOrFigureType(doc, groupId);
	if (targetType === undefined) {
		return null;
	}
	if (op.kind === "getGroupMembers" || op.kind === "findObjects") {
		return targetType === "flow"
			? "get_flow_outline lists what a flow holds"
			: "get_flow_outline lists what each figure of a flow holds";
	}
	return targetType === "flow"
		? "place_in_flow puts texts and figures into a flow, and an add_objects entry's flow creates one there"
		: "place_in_figure puts objects into a figure, and an add_objects entry's figureId creates one there";
};

/**
 * Levels a failure during applying into an ok:false for the AI; what docOps had to say is
 * passed through as it is, a text op refusal for a type with tools of its own followed by
 * the pointer to them, and a failure the flow's rules explain by the pointer to the flow
 * tools (flowToolsPointer)
 */
const toFailureOutcome = (
	error: unknown,
	toolSet: CanvasToolSet,
	flowPointer: string | null = null,
): AiCanvasOpOutcome => {
	if (error instanceof DocOperationError) {
		const refusal = findTextKeptInOwnFieldsError(error);
		const pointer =
			refusal === null
				? flowPointer
				: ownToolsPointer(toolSet, refusal.objectType);
		return {
			ok: false,
			text: pointer === null ? error.message : `${error.message}; ${pointer}`,
		};
	}
	return {
		ok: false,
		text: `internal error: ${error instanceof Error ? error.message : String(error)}`,
	};
};

/** Where one moved end now sits; an edge's `t` is the stored ratio, not rounded like a coordinate */
const describeRemappedAnchor = ({ anchor }: RemappedConnectorEnd): string => {
	if (anchor.kind === "connectPoint") {
		return anchor.id;
	}
	if (anchor.kind === "edge") {
		return `${anchor.side} edge (t=${anchor.t})`;
	}
	return "center";
};

/** The tail appended to a tool's own sentence; empty when no end moved */
const describeRemappedEnds = (
	movedEnds: readonly RemappedConnectorEnd[],
): string => {
	if (movedEnds.length === 0) {
		return "";
	}
	const ends = movedEnds
		.map(
			(movedEnd) =>
				`"${movedEnd.connectorId}" ${movedEnd.end} → ${describeRemappedAnchor(movedEnd)}`,
		)
		.join(", ");
	const noun = movedEnds.length === 1 ? "end" : "ends";
	return `; moved ${movedEnds.length} connector ${noun}: ${ends}`;
};

/**
 * Runs a plugin's object tool on the one object the op names. A read hands its text
 * straight back; a write goes through docOps.replaceObject on a clone, so a result the
 * type would refuse (or the parser drop) fails the call and leaves the document as it was.
 * Connector ends the tool's `connectPointRemap` moves are rewritten on the same clone, so
 * one undo step takes back the object and its connectors together, and the flows are
 * laid out (layoutFlows) before the step is taken, as after any other write.
 * What the tool throws is passed to the AI as it is, its message being written for it.
 */
const applyObjectTool = (
	op: Extract<AiDocOp, { kind: "objectTool" }>,
	docBridge: AiDocBridge,
	history: CanvasOpHistory,
	docOps: DocOps,
	toolSet: CanvasToolSet,
): AiCanvasOpOutcome => {
	const tool = toolSet.objectTools.get(op.tool);
	if (tool === undefined) {
		return {
			ok: false,
			text: `internal error: no plugin tool named "${op.tool}" in the tool set applying it`,
		};
	}
	const currentDoc = docBridge.getDoc();
	let target: Readonly<ObjectDoc>;
	try {
		target = docOps.getObject(currentDoc, op.id);
	} catch (error) {
		return toFailureOutcome(error, toolSet);
	}
	if (target.type !== tool.objectType) {
		return {
			ok: false,
			text: `${op.tool} acts on ${tool.objectType} objects only, but "${op.id}" is of type ${target.type}`,
		};
	}

	// Handed a copy, so a tool that writes into what it was given cannot reach the document
	const objectDoc = structuredClone(target) as ObjectDoc;
	try {
		if (tool.read !== undefined) {
			return { ok: true, text: tool.read(objectDoc, op.args) };
		}
		const change = tool.apply(objectDoc, op.args);
		const draftDoc = structuredClone(currentDoc);
		docOps.replaceObject(draftDoc, op.id, change.doc);
		const movedEnds =
			change.connectPointRemap !== undefined
				? docOps.remapConnectPoints(draftDoc, op.id, change.connectPointRemap)
				: [];
		const laidOutDoc = docOps.layoutFlows(draftDoc);
		history.push(currentDoc, laidOutDoc);
		docBridge.replaceDoc(laidOutDoc);
		return { ok: true, text: change.text + describeRemappedEnds(movedEnds) };
	} catch (error) {
		return {
			ok: false,
			text: error instanceof Error ? error.message : String(error),
		};
	}
};

/**
 * Every side of the padding. It is keyed off the type, so a side added to it
 * makes this a type error (a side left off the list would disappear without
 * ever reaching the reader)
 */
const PADDING_SIDES: Readonly<Record<keyof AiViewPadding, true>> = {
	top: true,
	right: true,
	bottom: true,
	left: true,
};

/** A side left out is 0, so every side is filled in and listed for the reader to take them all in */
const describePadding = (padding: AiViewPadding): string =>
	`${(Object.keys(PADDING_SIDES) as (keyof AiViewPadding)[])
		.map((side) => `${side} ${formatNumber(padding[side] ?? 0)}`)
		.join(" / ")} px`;

/**
 * Applies an operation and builds the result text to hand back to the AI.
 *
 * @param op - The operation the host's own tool handler built
 * @param docBridge - A handle on the document being edited; applying happens on
 *   a clone, and only an operation that succeeded reaches replaceDoc, its flows laid
 *   out (`DocOps.layoutFlows`). Where a flow holds text, the host must have offered a
 *   text measurement first, or a write fails
 * @param history - The AI's own undo history; one step is pushed for every
 *   operation that changes the document
 * @param docOps - The doc-ops applying goes through; pass one built with the
 *   same plugin set as the capabilities the tools were given
 * @param toolSet - The same set the tools were declared from
 *   (`createCanvasToolSet`); an `objectTool` op is
 *   resolved through it, and one naming a tool it does not hold fails as an internal error
 * @returns The outcome of applying; when ok=false, text is the error message
 *   written for the AI
 */
export const applyCanvasOp = (
	op: AiDocOp,
	docBridge: AiDocBridge,
	history: CanvasOpHistory,
	docOps: DocOps,
	toolSet: CanvasToolSet,
): AiCanvasOpOutcome => {
	if (op.kind === "describeCanvas") {
		return { ok: true, text: describeCanvas(docBridge.getDoc()) };
	}

	const currentDoc = docBridge.getDoc();

	if (op.kind === "undo") {
		const restoredDoc = history.pop(currentDoc);
		if (restoredDoc === null) {
			return {
				ok: false,
				text:
					history.depth() === 0
						? "nothing of yours left to undo"
						: "the canvas changed after your last edit, so undoing it would discard someone else's work; read the canvas and fix it forward instead",
			};
		}
		docBridge.replaceDoc(structuredClone(restoredDoc));
		return { ok: true, text: "undid your last change" };
	}

	if (op.kind === "objectTool") {
		return applyObjectTool(op, docBridge, history, docOps, toolSet);
	}

	// A read never replaces the document, so it needs neither a clone nor an undo entry
	try {
		const readText = applyDocRead(op, currentDoc, docOps, toolSet);
		if (readText !== null) {
			return { ok: true, text: readText };
		}
	} catch (error) {
		return toFailureOutcome(
			error,
			toolSet,
			flowToolsPointer(op, currentDoc, error),
		);
	}

	const draftDoc = structuredClone(currentDoc);
	try {
		const canonicalOp = canonicalizeFontWeights(op);
		const createResult = applyDocCreate(canonicalOp, draftDoc, docOps);
		const text =
			createResult !== null
				? createResult.text
				: applyDocChange(canonicalOp, draftDoc, docOps, toolSet);
		// What a write changed can move what a flow stacks, so the flows are laid out
		// once here rather than by every op
		const laidOutDoc = docOps.layoutFlows(draftDoc);
		history.push(currentDoc, laidOutDoc);
		docBridge.replaceDoc(laidOutDoc);
		return createResult === null
			? { ok: true, text }
			: { ok: true, text, createdIds: createResult.createdIds };
	} catch (error) {
		return toFailureOutcome(
			error,
			toolSet,
			flowToolsPointer(op, currentDoc, error),
		);
	}
};
