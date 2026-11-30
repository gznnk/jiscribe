// Applies a canvas operation that arrived from an agent's AI tool to the
// CanvasDoc being edited. docOps changes a document destructively, so it is
// always cloned before applying and the new object is what goes back to the
// host (given the same object, Canvas never decides it has to sync).

import {
	type AddObjectEntry,
	type ConnectorRouteKeptReason,
	ConnectorRouteKeptReasons,
	DocOperationError,
	type CanvasDoc,
	type DocOps,
	type FlowOutlineEntry,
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
	formatPoint,
	formatRect,
	quoteIds,
} from "../resultText";
import type { AiDocBridge } from "./docBridge";

/** Why routeConnectors left a connector alone, as the result sentence says it */
const KEPT_CONNECTOR_REASON_TEXTS: Record<ConnectorRouteKeptReason, string> = {
	freeEnd: "an end attached to no shape",
	selfLoop: "a self loop",
	declaredConnectPoint: "an end on a connect point the shape declares",
	containerEnd: "an end on a container shape the other end stands in or around",
	transformedEnd: "an end on a rotated or flipped shape",
	unmeasurableEnd: "an end on an object with no box of its own",
	overlappingEnds: "the two ends' shapes overlap",
	unroutable: "no way around the shapes between",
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

/** The flow types of each DocOps, built once per instance rather than once per op applied */
const flowTypesByDocOps = new WeakMap<DocOps, ReadonlySet<string>>();

/** The type names whose `features.children` is "flow", as `docOps` knows them */
const readFlowTypes = (docOps: DocOps): ReadonlySet<string> => {
	const cached = flowTypesByDocOps.get(docOps);
	if (cached !== undefined) {
		return cached;
	}
	const flowTypes = new Set(
		docOps
			.listTypes()
			.filter(({ children }) => children === "flow")
			.map(({ type }) => type),
	);
	flowTypesByDocOps.set(docOps, flowTypes);
	return flowTypes;
};

/**
 * What a flow at the root reads as, by id: its derived height and the ids it stacks, in
 * order. Flows sit at the root only, so the root is the one place this looks
 */
const readRootFlows = (
	doc: CanvasDoc,
	flowTypes: ReadonlySet<string>,
): Map<string, { height: unknown; childIds: string }> => {
	const flows = new Map<string, { height: unknown; childIds: string }>();
	for (const object of doc.root as unknown as Record<string, unknown>[]) {
		if (
			typeof object.type !== "string" ||
			!flowTypes.has(object.type) ||
			typeof object.id !== "string"
		) {
			continue;
		}
		const children = Array.isArray(object.children) ? object.children : [];
		flows.set(object.id, {
			height: object.height,
			childIds: JSON.stringify(
				children.map((child: { id?: unknown }) => child.id),
			),
		});
	}
	return flows;
};

/**
 * The note naming the height of every flow an operation wrote into: one it created,
 * one whose children changed, and one whose height the edit changed (a paragraph
 * that grew). Empty when no flow was touched; the AI reads the height back here
 * because a flow derives it, never taking it as an argument
 */
const describeFlowHeights = (
	beforeDoc: CanvasDoc,
	afterDoc: CanvasDoc,
	docOps: DocOps,
): string => {
	const flowTypes = readFlowTypes(docOps);
	const beforeFlows = readRootFlows(beforeDoc, flowTypes);
	const changed = [...readRootFlows(afterDoc, flowTypes)].filter(
		([id, after]) => {
			const before = beforeFlows.get(id);
			return (
				before === undefined ||
				before.height !== after.height ||
				before.childIds !== after.childIds
			);
		},
	);
	if (changed.length === 0) {
		return "";
	}
	const heights = changed
		.map(([id, { height }]) =>
			typeof height === "number"
				? `"${id}" is now ${formatNumber(height)} px tall`
				: `"${id}" has no height yet`,
		)
		.join(", ");
	return `; flow ${heights}`;
};

/** One child of a flow, as the get_flow_outline result lists it */
const describeFlowOutlineEntry = ({
	id,
	type,
	index,
	bounds,
	text,
}: FlowOutlineEntry): string => {
	const box =
		bounds === null
			? "no box (a type this build does not know)"
			: formatRect(bounds);
	const textPart =
		text === null || text === "" ? "" : ` ${JSON.stringify(text)}`;
	return `${index}. ${type} "${id}" at ${box}${textPart}`;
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
				? `"${op.id}" has no box of its own to measure: a connector follows the objects it joins, a group holding nothing has nothing to measure, and an object of a type this build does not know is kept unread`
				: `"${op.id}" occupies ${describeRectEdges(bounds)}`;
		}
		case "getCombinedBounds": {
			const bounds = docOps.getCombinedBounds(doc, op.ids);
			if (bounds === null) {
				return op.ids === undefined
					? "the canvas is empty, so there is nothing to measure"
					: `nothing among ${quoteIds(op.ids)} has a box to measure: they are connectors, empty groups, or types this canvas cannot measure`;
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
			const parent = docOps.getParent(doc, op.id);
			if (parent === null) {
				return `"${op.id}" sits at the top level of the canvas, in no group`;
			}
			return parent.childrenKind === "flow"
				? `"${op.id}" is stacked in flow "${parent.id}"`
				: `"${op.id}" is held by group "${parent.id}"`;
		}
		case "getFlowOutline": {
			const entries = docOps.getFlowOutline(doc, op.flowId);
			return entries.length === 0
				? `flow "${op.flowId}" stacks nothing`
				: `flow "${op.flowId}" stacks ${entries.length} object(s), top to bottom:\n${entries.map(describeFlowOutlineEntry).join("\n")}`;
		}
		case "getGroupMembers": {
			const memberIds = docOps.getGroupMembers(doc, op.groupId);
			return memberIds.length === 0
				? `group "${op.groupId}" holds nothing`
				: `group "${op.groupId}" holds ${memberIds.length} object(s) directly, in drawing order (back to front): ${quoteIds(memberIds)}`;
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
			// `children` stays out: list_types does not describe it (canvasTools.ts)
			const typeSummaries = docOps
				.listTypes()
				.map(({ children: _children, ...summary }) => {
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

/**
 * The add_objects entries as docOps takes them, refusing what the tool schema cannot:
 * an entry with neither a position nor a flow, and a flow together with
 * `parentGroupId`, which ask for two different homes.
 */
const toAddObjectEntries = (
	objects: readonly AiNewObject[],
	parentGroupId: string | undefined,
): AddObjectEntry[] =>
	objects.map((entry, index) => {
		const { x, y, flow, ...rest } = entry;
		if (flow !== undefined) {
			if (parentGroupId !== undefined) {
				throw new DocOperationError(
					`objects[${index}] (${entry.type}): flow and parentGroupId ask for two different homes; give only one`,
				);
			}
			return { ...rest, flow };
		}
		if (x === undefined || y === undefined) {
			throw new DocOperationError(
				`objects[${index}] (${entry.type}): x and y are required unless flow names the flow that places it`,
			);
		}
		return { ...rest, x, y };
	});

/** The result of an operation that created objects */
type DocCreateResult = { text: string; createdIds: string[] };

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
			const addedIds = docOps.addObjects(
				draftDoc,
				toAddObjectEntries(op.objects, op.parentGroupId),
			);
			const added = op.objects
				.map((newObject, index) => `${newObject.type} "${addedIds[index]}"`)
				.join(", ");
			if (op.parentGroupId !== undefined) {
				docOps.addObjectsToGroup(draftDoc, op.parentGroupId, addedIds);
				return {
					text: `added ${addedIds.length} objects inside "${op.parentGroupId}": ${added}`,
					createdIds: addedIds,
				};
			}
			if (op.groupNewObjects === true) {
				const groupId = docOps.groupObjects(draftDoc, addedIds);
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
			const groupId = docOps.groupObjects(draftDoc, op.ids);
			return {
				text: `grouped ${quoteIds(op.ids)} as "${groupId}"`,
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
			const { deletedIds, cascadedIds } = docOps.deleteObjects(
				draftDoc,
				op.ids,
			);
			const cascadeNote =
				cascadedIds.length === 0
					? ""
					: ` (${quoteIds(cascadedIds)} went with them: a connector loses its endpoint, a group its last child)`;
			return `deleted ${quoteIds(deletedIds)}${cascadeNote}`;
		}
		case "setPositions": {
			docOps.setPositions(draftDoc, op.entries);
			const moved = op.entries
				.map(
					({ id, x, y }) =>
						`"${id}" to (${x ?? "unchanged"}, ${y ?? "unchanged"})`,
				)
				.join(", ");
			return `moved ${op.entries.length} object(s): ${moved}`;
		}
		case "translateObjects": {
			docOps.translateObjects(draftDoc, op.ids, op.deltaX, op.deltaY);
			return `moved ${quoteIds(op.ids)} by (${op.deltaX}, ${op.deltaY})`;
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
			const droppedGroupIds = docOps.addObjectsToGroup(
				draftDoc,
				op.groupId,
				op.ids,
			);
			return `moved ${quoteIds(op.ids)} into "${op.groupId}"${emptiedGroupsNote(droppedGroupIds)}`;
		}
		case "placeInFlow": {
			docOps.placeInFlow(draftDoc, {
				flowId: op.flowId,
				ids: op.ids,
				...(op.index === undefined ? {} : { index: op.index }),
			});
			const where =
				op.index === undefined ? "at the bottom" : `from index ${op.index}`;
			return `stacked ${quoteIds(op.ids)} in "${op.flowId}" ${where}`;
		}
		case "removeFromFlow": {
			docOps.removeFromFlow(draftDoc, {
				ids: op.ids,
				...(op.x === undefined ? {} : { x: op.x }),
				...(op.y === undefined ? {} : { y: op.y }),
			});
			const placed = op.ids
				.map((id) => {
					const bounds = docOps.getObjectBounds(draftDoc, id);
					return bounds === null
						? `"${id}" where it was`
						: `"${id}" to ${formatPoint(bounds)}`;
				})
				.join(", ");
			return `took ${op.ids.length} object(s) out of their flow onto the canvas: ${placed}`;
		}
		case "removeFromGroup": {
			const { releasedIds, droppedGroupIds } = docOps.removeObjectsFromGroup(
				draftDoc,
				op.ids,
			);
			return `took ${quoteIds(releasedIds)} out of their group${emptiedGroupsNote(droppedGroupIds)}`;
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

/**
 * Levels a failure during applying into an ok:false for the AI; what docOps had to say is
 * passed through as it is, a text op refusal for a type with tools of its own followed by
 * the pointer to them
 */
const toFailureOutcome = (
	error: unknown,
	toolSet: CanvasToolSet,
): AiCanvasOpOutcome => {
	if (error instanceof DocOperationError) {
		const refusal = findTextKeptInOwnFieldsError(error);
		const pointer =
			refusal === null ? null : ownToolsPointer(toolSet, refusal.objectType);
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
 * one undo step takes back the object and its connectors together.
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
		history.push(currentDoc, draftDoc);
		docBridge.replaceDoc(draftDoc);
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
 *   a clone, and only an operation that succeeded reaches replaceDoc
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
		return toFailureOutcome(error, toolSet);
	}

	const draftDoc = structuredClone(currentDoc);
	try {
		const canonicalOp = canonicalizeFontWeights(op);
		const createResult = applyDocCreate(canonicalOp, draftDoc, docOps);
		const text =
			(createResult !== null
				? createResult.text
				: applyDocChange(canonicalOp, draftDoc, docOps, toolSet)) +
			describeFlowHeights(currentDoc, draftDoc, docOps);
		history.push(currentDoc, draftDoc);
		docBridge.replaceDoc(draftDoc);
		return createResult === null
			? { ok: true, text }
			: { ok: true, text, createdIds: createResult.createdIds };
	} catch (error) {
		return toFailureOutcome(error, toolSet);
	}
};
