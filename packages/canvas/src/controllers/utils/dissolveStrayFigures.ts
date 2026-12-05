import { collectCowChangedKeys, copyObjectsRecord } from "./cowObjects";
import type { ConnectorRouteRegistries } from "./VisualExtentRegistries";
import type { ObjectState } from "../../states/objects/base/ObjectState";
import {
	isParentState,
	type ParentState,
} from "../../states/objects/base/ParentState";
import { isFigureState } from "../../states/objects/primitives/figure/FigureState";
import { isFlowState } from "../../states/objects/primitives/flow/FlowState";
import type { CanvasControllerState } from "../CanvasTypes";
import { createMultiSelectGroup } from "../selection/readers/createMultiSelectGroup";

/** Whether `object` is a figure that does not sit directly in a flow. */
const isStrayFigure = (
	object: ObjectState | undefined,
	objects: Readonly<Record<string, ObjectState>>,
): boolean =>
	isFigureState(object) &&
	(object.parentId === undefined || !isFlowState(objects[object.parentId]));

/**
 * The figures the transition changed or added (a state other than the previous
 * state's) that sit anywhere but directly in a flow.
 */
const collectChangedStrayFigureIds = (
	state: CanvasControllerState,
	previousState: CanvasControllerState,
): string[] => {
	const strayIds: string[] = [];
	const collectIfStray = (id: string): void => {
		const object = state.objects[id];
		if (
			object !== previousState.objects[id] &&
			isStrayFigure(object, state.objects)
		) {
			strayIds.push(id);
		}
	};
	// While a drag holds the map as a copy-on-write view, every untouched id is
	// the same reference in both maps, so only the overlay is read.
	const changedIds = collectCowChangedKeys(
		state.objects,
		previousState.objects,
	);
	if (changedIds) {
		changedIds.forEach(collectIfStray);
	} else {
		Object.keys(state.objects).forEach(collectIfStray);
	}
	return strayIds;
};

/**
 * Dissolves every figure the transition changed or added that does not sit directly
 * in a flow, the one place a figure may sit (checkStructure): the figure is removed
 * and what it holds takes its place in its container (the parent's `childIds`, or
 * `rootIds`), in its order, with its `parentId` set to the figure's parent. A figure
 * holding nothing simply goes. A figure inside a stray figure is stray too, and is
 * dissolved in the same call. What the figure holds stays where it lies.
 *
 * A container this rewrites gets a new `childIds`, so a group the dissolve leaves
 * with fewer than two members is one dropEmptyOrSingleGroups examines when it runs
 * on the result against the same previous state.
 *
 * The selection follows: a dissolved figure's id is replaced by the ids it released,
 * a figure that held nothing is dropped, duplicates keep their first place, and when
 * the ids changed the part pick is dropped and the multi-select frame rebuilt.
 *
 * @param state - The transition's result
 * @param previousState - The state to compare against; a figure holding the very state it held there is not looked at
 * @param registries - What the multi-select frame resolves a selected connector's route through (createMultiSelectGroup)
 * @returns `state` itself when the transition changed no figure sitting outside a flow
 */
export const dissolveStrayFigures = (
	state: CanvasControllerState,
	previousState: CanvasControllerState,
	registries: ConnectorRouteRegistries,
): CanvasControllerState => {
	if (state.objects === previousState.objects) {
		return state;
	}
	const strayIds = collectChangedStrayFigureIds(state, previousState);
	if (strayIds.length === 0) {
		return state;
	}

	// A view cannot delete a key, so the map is copied whatever it was.
	const objects = copyObjectsRecord(state.objects);
	let rootIds = state.rootIds;
	/** Each dissolved figure's id → the ids it released into its container. */
	const releasedIdsByFigureId = new Map<string, readonly string[]>();
	const pendingIds = new Set(strayIds);

	const replaceInContainer = (
		figureId: string,
		parentId: string | undefined,
		replacementIds: readonly string[],
	): void => {
		const replace = (ids: readonly string[]): string[] =>
			ids.flatMap((id) => (id === figureId ? replacementIds : [id]));
		if (parentId === undefined) {
			rootIds = replace(rootIds);
			return;
		}
		const parent = objects[parentId];
		if (isParentState(parent)) {
			objects[parentId] = {
				...parent,
				childIds: replace(parent.childIds),
			} as ParentState;
		}
	};

	for (const figureId of pendingIds) {
		pendingIds.delete(figureId);
		const figure = objects[figureId];
		if (!isFigureState(figure) || !isStrayFigure(figure, objects)) {
			continue;
		}
		const { parentId, childIds } = figure;
		delete objects[figureId];
		for (const memberId of childIds) {
			objects[memberId] = { ...objects[memberId], parentId };
			// A figure held by this one is now held by its parent, and is looked
			// at again there.
			if (isFigureState(objects[memberId])) {
				pendingIds.add(memberId);
			}
		}
		releasedIdsByFigureId.set(figureId, childIds);
		replaceInContainer(figureId, parentId, childIds);
	}

	return {
		...state,
		objects,
		rootIds,
		...followSelection(state, objects, releasedIdsByFigureId, registries),
	};
};

/**
 * The selection fields after figures were dissolved: `state`'s own when none of the
 * selected ids was among them.
 */
const followSelection = (
	state: CanvasControllerState,
	objects: Record<string, ObjectState>,
	releasedIdsByFigureId: ReadonlyMap<string, readonly string[]>,
	registries: ConnectorRouteRegistries,
): Pick<CanvasControllerState, "selection" | "multiSelectGroup"> => {
	const { selection, multiSelectGroup } = state;
	const resolveSelectedIds = (id: string): readonly string[] => {
		const releasedIds = releasedIdsByFigureId.get(id);
		return releasedIds === undefined
			? [id]
			: releasedIds.flatMap(resolveSelectedIds);
	};
	const followedIds = [
		...new Set(selection.objectIds.flatMap(resolveSelectedIds)),
	];
	if (
		followedIds.length === selection.objectIds.length &&
		followedIds.every((id, index) => id === selection.objectIds[index])
	) {
		return { selection, multiSelectGroup };
	}
	return {
		// A part pick hangs off the sole selected object, which has just changed.
		selection: { objectIds: followedIds, part: null },
		multiSelectGroup: createMultiSelectGroup(
			followedIds,
			objects,
			registries,
			multiSelectGroup,
		),
	};
};
