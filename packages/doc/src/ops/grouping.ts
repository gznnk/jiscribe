import { DocOperationError } from "./errors";
import { batchItemError } from "./utils/batchErrors";
import {
	collectFlowMembers,
	FIGURE_MEMBER_REASON,
	FLOW_MEMBER_REASON,
	FLOW_SOURCE_REASON,
	type FlowMembers,
	holdsSourceText,
	isFlowObject,
	rejectFlowOrderChange,
} from "./utils/flowMembers";
import { createIdAllocator } from "./utils/ids";
import {
	collectObjectIds,
	type ObjectLocation,
	rejectIds,
	requireGroup,
	requireObject,
	requireObjects,
} from "./utils/objectAccess";
import { settleGroupStructure } from "./utils/settleGroupStructure";
import type { CanvasDoc } from "../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../model/objects/base/ObjectDoc";
import { type ObjectRecord } from "../model/objects/base/ObjectRecord";
import { GroupFeatures } from "../model/objects/primitives/GroupDoc";
import type { DocDefinitions } from "../plugin/DocDefinitions";
import { isConnectorObject } from "../rules/connector/isConnectorObject";
import { readChildren } from "../rules/tree/readChildren";

/**
 * The group holding `id` directly, or undefined when the object sits at the root or
 * in an object of another type holding children. Every holder is descended through,
 * so a group held by one is found.
 */
const findHoldingGroup = (
	doc: CanvasDoc,
	id: string,
	definitions: DocDefinitions,
): ObjectLocation | undefined => {
	const visit = (siblings: ObjectDoc[]): ObjectLocation | undefined => {
		for (const [index, object] of siblings.entries()) {
			const children = readChildren(object, definitions);
			if (children.some((child) => child.id === id)) {
				return object.type === GroupFeatures.type
					? { object: object as ObjectRecord, siblings, index }
					: undefined;
			}
			const found = visit(children);
			if (found !== undefined) {
				return found;
			}
		}
		return undefined;
	};
	return visit(doc.root);
};

/** Refuse the flows among `locations`: a flow sits at the root, never in a group. */
const rejectFlows = (
	locations: readonly ObjectLocation[],
	definitions: DocDefinitions,
): void => {
	rejectIds(
		locations
			.filter(({ object }) => isFlowObject(object, definitions))
			.map(({ object }) => object.id),
		"is a flow, which sits at the root and cannot go into a group",
	);
};

/**
 * Refuse what cannot move into `groupId`: a flow's direct child (its flow's order would
 * change), an object a group or a figure in a flow holds unless the target is inside
 * that same group or figure, and, for a target inside a flow but in no figure, an
 * object holding a body drawn from source. Nothing below a flow goes into a group
 * outside the flow's child it sits in, and what comes into a flow's child comes from
 * outside every flow.
 */
const rejectFlowMovesIntoGroup = (
	groupId: string,
	locations: readonly ObjectLocation[],
	members: FlowMembers,
	definitions: DocDefinitions,
): void => {
	const ids = locations.map(({ object }) => object.id);
	rejectFlowOrderChange(ids, members);
	const targetChildId = members.childIdByMemberId.get(groupId);
	const leavingIds = ids.filter(
		(id) =>
			members.memberIds.has(id) &&
			members.childIdByMemberId.get(id) !== targetChildId,
	);
	rejectIds(
		leavingIds.filter((id) => members.figureMemberIds.has(id)),
		FIGURE_MEMBER_REASON,
	);
	rejectIds(leavingIds, FLOW_MEMBER_REASON);
	if (targetChildId !== undefined && !members.figureMemberIds.has(groupId)) {
		rejectIds(
			locations
				.filter(({ object }) => holdsSourceText(object, definitions))
				.map(({ object }) => object.id),
			FLOW_SOURCE_REASON,
		);
	}
};

export type GroupObjectsResult = {
	/** The id assigned to the new group, `group-N` unique across the root tree. */
	groupId: string;
	/**
	 * Groups left with one member and dissolved, innermost first, that member standing in
	 * each one's place (README.md, "Groups"). Grouping every member of a group leaves it
	 * holding only the new group, so it is dissolved and the new group takes its place.
	 */
	dissolvedGroupIds: string[];
};

/**
 * Wrap several objects in a new group, mutating `doc` in place.
 *
 * The group takes the position of the earliest member in the drawing order, and the members
 * keep their order inside it. A group stores no frame of its own — it is measured from its
 * children — so grouping never moves anything.
 *
 * Connectors are left out: they already follow the objects they join, so a connector between
 * two members moves with the group without being part of it.
 *
 * @param doc - Mutated in place: the members are lifted out and the group put in their place
 * @param ids - Ids to group; at least 2 distinct ones, all existing, and all siblings of one
 *   another (a group cannot span two different parents). Repeats are counted once
 * @param definitions - Type table deciding which objects' children the lookup descends into
 * @returns The new group's id and the groups the grouping dissolved
 * @throws {@link DocOperationError} for fewer than 2 distinct ids, an id that is missing, a
 *   flow, a connector, or a set spread across different parents, and FlowOrderKeptError
 *   for a flow's direct child — before anything is moved. What a group in a flow holds
 *   groups as anywhere else
 */
export const groupObjects = (
	doc: CanvasDoc,
	ids: readonly string[],
	definitions: DocDefinitions,
): GroupObjectsResult => {
	// Counted before the minimum, so ["rect-1", "rect-1"] is one object and not a pair.
	const distinctIds = [...new Set(ids)];
	if (distinctIds.length < 2) {
		throw new DocOperationError(
			`grouping needs at least 2 objects, got ${distinctIds.length}`,
		);
	}
	const locations = requireObjects(doc, distinctIds, definitions);
	rejectFlows(locations, definitions);
	rejectFlowOrderChange(distinctIds, collectFlowMembers(doc, definitions));

	const connectorIds = locations
		.filter(({ object }) => isConnectorObject(object))
		.map(({ object }) => object.id);
	if (connectorIds.length > 0) {
		throw new DocOperationError(
			`${connectorIds.join(", ")}: a connector follows the objects it joins and cannot be grouped`,
		);
	}
	const [first, ...rest] = locations;
	if (rest.some(({ siblings }) => siblings !== first.siblings)) {
		throw new DocOperationError(
			"every object to group must sit next to the others; ungroup them first",
		);
	}

	const siblings = first.siblings;
	const orderedIndexes = [...new Set(locations.map(({ index }) => index))].sort(
		(left, right) => left - right,
	);
	const children = orderedIndexes.map((index) => siblings[index]);
	const group = {
		id: createIdAllocator(doc)(GroupFeatures.type),
		type: GroupFeatures.type,
		children,
	} as unknown as ObjectDoc;

	// Splice from the back so the earlier indexes stay valid while removing.
	for (const index of [...orderedIndexes].reverse()) {
		siblings.splice(index, 1);
	}
	siblings.splice(orderedIndexes[0], 0, group);
	return {
		groupId: group.id,
		dissolvedGroupIds: settleGroupStructure(doc, definitions).dissolvedGroupIds,
	};
};

/**
 * Dissolve a group, putting its children back where the group was. Mutates `doc` in place.
 *
 * @param doc - Mutated in place
 * @param id - Id of the group to dissolve; must exist and be a group
 * @param definitions - Type table deciding which objects' children the lookup descends into
 * @returns The ids released, in drawing order
 * @throws {@link DocOperationError} when the id is missing or is not a group, and
 *   FlowOrderKeptError when a flow holds it directly; a group inside one dissolves
 */
export const dissolveGroup = (
	doc: CanvasDoc,
	id: string,
	definitions: DocDefinitions,
): string[] => {
	const { siblings, index, children } = requireGroup(doc, id, definitions);
	rejectFlowOrderChange([id], collectFlowMembers(doc, definitions));
	siblings.splice(index, 1, ...children);
	return children.map((child) => child.id);
};

/**
 * Dissolve several groups, each putting its children back where it stood. Mutates `doc` in
 * place.
 *
 * A group and a group nested inside it may be named together: the ids are taken in the order
 * given and each is located afresh, so a nested group dissolved after its parent is taken
 * apart where the parent stood, and either order ends with both levels gone and the children
 * in the same drawing order. Such an inner group is not reported as released — its own turn
 * takes it apart — so the result only ever names objects that stand on their own once the
 * call returns.
 *
 * @param doc - Mutated in place
 * @param ids - Ids of the groups to dissolve; all must exist and be groups. Repeats are
 *   counted once, the second turn having nothing left to dissolve
 * @param definitions - Type table deciding which objects' children the lookup descends into
 * @returns The ids released, in the order their groups were given, each listed once
 * @throws {@link DocOperationError} before dissolving anything, identified as `ids[i] (id)`:
 *   when an id is missing, is not a group, or is held directly by a flow (that one's
 *   cause being a FlowOrderKeptError); a group inside one dissolves
 */
export const dissolveGroups = (
	doc: CanvasDoc,
	ids: readonly string[],
	definitions: DocDefinitions,
): string[] => {
	const dissolvedIds = new Set(ids);
	const flowMembers = collectFlowMembers(doc, definitions);
	// Check every group first: a mid-way failure would leave part of the batch broken up.
	for (const id of dissolvedIds) {
		try {
			requireGroup(doc, id, definitions);
			rejectFlowOrderChange([id], flowMembers);
		} catch (error) {
			// Reported against the caller's own array, which a repeated id makes wider than the set.
			throw batchItemError("ids", ids.indexOf(id), id, error);
		}
	}

	const releasedIds = new Set<string>();
	for (const id of dissolvedIds) {
		for (const childId of dissolveGroup(doc, id, definitions)) {
			if (!dissolvedIds.has(childId)) {
				releasedIds.add(childId);
			}
		}
	}
	return [...releasedIds];
};

export type AddObjectsToGroupResult = {
	/** Groups the move left with nothing and removed, innermost first. */
	droppedGroupIds: string[];
	/**
	 * Groups left with one member and dissolved, innermost first, that member standing in
	 * each one's place (README.md, "Groups").
	 */
	dissolvedGroupIds: string[];
};

/**
 * Move objects that are already in the doc into an existing group, mutating `doc` in place.
 *
 * They are appended in the order given, so they end up drawn on top of what the group
 * already held; an object that is already a member is moved to that end too. Nothing moves
 * unless every id passes. A group the move leaves with nothing is dropped, and one it
 * leaves with a single member is dissolved, the way a deletion does.
 *
 * @param doc - Mutated in place: the objects are lifted out of wherever they sat
 * @param groupId - Target group; must exist and be a group (a flow is not one, so it is
 *   refused as one). It may sit in a flow, at any depth
 * @param ids - Ids to move in; each must exist and be neither a connector (it follows the
 *   objects it joins), nor the target group, nor a group containing the target, nor a
 *   flow, nor a flow's direct child. An object a group or a figure in a flow holds may
 *   only move to a group inside that same group or figure; into a group in a flow,
 *   everything else comes from outside every flow and, unless the group is inside a
 *   figure, holds no body drawn from source
 * @param definitions - Type table deciding which objects' children the lookup descends into
 * @returns The groups the move dropped and the groups it dissolved
 * @throws {@link DocOperationError} for a missing target, an id that does not exist, a
 *   flow, a connector, a move out of the group or figure in a flow an object sits in, a
 *   body drawn from source going into a flow outside a figure, or a move that would put
 *   the group inside itself, and
 *   FlowOrderKeptError for a flow's direct child — before anything moves
 */
export const addObjectsToGroup = (
	doc: CanvasDoc,
	groupId: string,
	ids: readonly string[],
	definitions: DocDefinitions,
): AddObjectsToGroupResult => {
	const group = requireGroup(doc, groupId, definitions);
	// A repeated id would splice the same object twice and take a bystander with it.
	const locations = requireObjects(doc, [...new Set(ids)], definitions);
	rejectFlows(locations, definitions);
	rejectFlowMovesIntoGroup(
		groupId,
		locations,
		collectFlowMembers(doc, definitions),
		definitions,
	);

	rejectIds(
		locations
			.filter(({ object }) => isConnectorObject(object))
			.map(({ object }) => object.id),
		"a connector follows the objects it joins and cannot be grouped",
	);
	rejectIds(
		locations
			.filter(({ object }) => collectObjectIds(object).includes(groupId))
			.map(({ object }) => object.id),
		`cannot go into ${groupId}: a group cannot end up inside itself`,
	);

	// Splice by identity, since removing one object invalidates the others' indexes.
	for (const { object, siblings } of locations) {
		siblings.splice(siblings.indexOf(object), 1);
	}
	group.children.push(...locations.map(({ object }) => object));
	return settleGroupStructure(doc, definitions);
};

export type RemoveObjectsFromGroupResult = {
	/** The ids taken out, in the order they were given. */
	releasedIds: string[];
	/** Groups dropped for being left with nothing, innermost first. */
	droppedGroupIds: string[];
	/**
	 * Groups left with one member and dissolved, innermost first, that member standing in
	 * each one's place (README.md, "Groups").
	 */
	dissolvedGroupIds: string[];
};

/**
 * Take objects out of the group holding them and put them back beside it, mutating `doc`
 * in place. The reverse of {@link addObjectsToGroup}; use {@link dissolveGroup} to dissolve
 * a whole group instead.
 *
 * Each object lands directly after its former group in drawing order, so it keeps sitting
 * on top of the rest of it — except out of a group a flow holds directly, where that place
 * would be in the flow: from there it goes to the end of `doc.root`, in the order given.
 * Nothing moves on the canvas either way. A group left with nothing is dropped, which
 * makes taking every member out the same thing as ungrouping, and one left with a single
 * member is dissolved (in a flow, that member takes the group's place in it).
 *
 * @param doc - Mutated in place
 * @param ids - Ids to take out; each must exist and sit inside a group, which may sit in
 *   a flow (a flow's direct child sits in no group, and removeFromFlow takes it out)
 * @param definitions - Type table deciding which objects' children the lookup descends into
 * @returns What left the group, and which groups that emptied or dissolved
 * @throws {@link DocOperationError} for a missing id or an object that is not in a group —
 *   before anything moves
 */
export const removeObjectsFromGroup = (
	doc: CanvasDoc,
	ids: readonly string[],
	definitions: DocDefinitions,
): RemoveObjectsFromGroupResult => {
	// A repeated id would splice the same object twice and take a bystander with it.
	const locations = requireObjects(doc, [...new Set(ids)], definitions);
	const flowChildIds = collectFlowMembers(doc, definitions).childIds;
	const holders = locations.map(({ object }) => ({
		object,
		holder: findHoldingGroup(doc, object.id, definitions),
	}));

	rejectIds(
		holders
			.filter(({ holder }) => holder === undefined)
			.map(({ object }) => object.id),
		"is not inside a group, so there is nothing to take it out of",
	);
	const moves = holders.map(({ object, holder }) => ({
		object,
		holder: holder as ObjectLocation,
	}));

	// Collected per holder so members leaving the same group keep the given order.
	// The key is the group object itself: each lookup builds a fresh location record.
	const membersByHolder = new Map<
		ObjectRecord,
		{ holder: ObjectLocation; leaving: ObjectRecord[] }
	>();
	for (const { object, holder } of moves) {
		const collected = membersByHolder.get(holder.object);
		if (collected === undefined) {
			membersByHolder.set(holder.object, { holder, leaving: [object] });
		} else {
			collected.leaving.push(object);
		}
	}
	for (const { holder, leaving } of membersByHolder.values()) {
		const children = holder.object.children as ObjectDoc[];
		for (const object of leaving) {
			children.splice(children.indexOf(object), 1);
		}
		// Beside a group a flow holds would be in the flow's order, so it goes to the root.
		if (!flowChildIds.has(holder.object.id)) {
			holder.siblings.splice(
				holder.siblings.indexOf(holder.object) + 1,
				0,
				...leaving,
			);
		}
	}
	doc.root.push(
		...moves
			.filter(({ holder }) => flowChildIds.has(holder.object.id))
			.map(({ object }) => object),
	);
	return {
		releasedIds: locations.map(({ object }) => object.id),
		...settleGroupStructure(doc, definitions),
	};
};

/**
 * The group holding an object, which is what says whether an id stands on its own or is
 * carried by something bigger — a move applied to a member disturbs the group's layout.
 *
 * @param doc - Searched but not modified, group children included
 * @param id - Id of the object to look up; must exist in the root tree
 * @param definitions - Type table deciding which objects' children the lookup descends into
 * @returns The id of the group directly holding it, or null when it sits at the root
 *   or directly in a flow.
 *   One level only: pass the result back in to climb a nesting
 * @throws {@link DocOperationError} when no object carries the id
 */
export const getParentGroup = (
	doc: CanvasDoc,
	id: string,
	definitions: DocDefinitions,
): string | null => {
	requireObject(doc, id, definitions);
	return findHoldingGroup(doc, id, definitions)?.object.id ?? null;
};

/**
 * What a group holds, in drawing order — the reading behind {@link addObjectsToGroup} and
 * {@link removeObjectsFromGroup}.
 *
 * @param doc - Searched but not modified; the group is looked up anywhere in the tree, so
 *   a nested group can be asked about directly
 * @param groupId - Id of the group to read; must exist and be a group
 * @param definitions - Type table deciding which objects' children the lookup descends into
 * @returns The ids of its direct children, back to front. Grandchildren are left out — a
 *   nested group appears as the one id it is, to be passed back in for a level deeper
 * @throws {@link DocOperationError} when the id is missing or is not a group
 */
export const getGroupMembers = (
	doc: CanvasDoc,
	groupId: string,
	definitions: DocDefinitions,
): string[] =>
	requireGroup(doc, groupId, definitions).children.map((child) => child.id);
