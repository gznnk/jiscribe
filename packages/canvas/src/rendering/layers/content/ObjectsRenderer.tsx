import { memo } from "react";

import { ConnectorRenderer } from "./ConnectorRenderer";
import { useElementReuse } from "./hooks/useElementReuse";
import {
	isConnectorShiftedWithOwners,
	readShiftedStartState,
} from "./MovePreview";
import type { MovePreview } from "./MovePreview";
import { ObjectRenderBoundary } from "./ObjectRenderBoundary";
import type { CanvasState } from "../../../states/canvas/CanvasState";
import { drawsOwnShape } from "../../../states/objects/base/drawsOwnShape";
import type { ObjectState } from "../../../states/objects/base/ObjectState";
import { isParentState } from "../../../states/objects/base/ParentState";
import type { ConnectorState } from "../../../states/objects/connector/ConnectorState";
import { resolveEndpointOwner } from "../../objects/connector/geometry/endpoints";
import { useObjectComponentRegistry } from "../../objects/registry/ObjectComponentRegistryContext";

type ObjectsRendererProps = Pick<CanvasState, "objects" | "rootIds"> & {
	textEditObjectId?: string | null;
	/**
	 * Slot of `textEditObjectId` the editor is over. Passed on so a multi-slot
	 * shape hides only that slot's text while the editor covers it.
	 */
	editingTextSlotId?: string | null;
	/**
	 * When set, the walk enters only these IDs and skips the rest with their
	 * whole subtree, so a parent must be in it for any of its descendants to be
	 * drawn: the objects on screen (viewport culling, issue #212), or what an
	 * export snapshot walks in their place (see resolveRenderedObjectIds). The
	 * caller keeps it a superset of `drawnObjectIds`. Omit to walk the full tree.
	 */
	walkedObjectIds?: ReadonlySet<string>;
	/**
	 * When set, only the walked IDs in it draw their own shape: a parent outside
	 * it is still walked into, so its children in it are drawn without it (an
	 * isolated export of a child does not draw the parent around it). Omit to
	 * draw every ID walked.
	 */
	drawnObjectIds?: ReadonlySet<string>;
	/**
	 * The move drag under way, as its handler declared it. Each object it
	 * translated is drawn from its start state inside a shifted wrapper, so the
	 * object's component is not re-rendered per frame. Omit outside a move drag.
	 */
	movePreview?: MovePreview;
};

/**
 * Unified renderer that traverses rootIds (in z-order) to draw content.
 * Objects and connectors are drawn in the same mixed order, so the array order
 * is the stacking order as-is.
 * - a parent drawing no shape of its own (the group, drawsOwnShape) → its
 *   children, recursively (a parent's children never include a connector)
 * - connector → drawn by the dedicated ConnectorRenderer since it needs endpoint resolution
 * - otherwise → the component from the registry, each inside its own
 *   ObjectRenderBoundary so one object's throw leaves the rest drawn; a parent
 *   drawing a shape of its own is followed by its children, which lie on top
 *   as siblings of its element, not inside it
 *
 * Every drawn object and connector sits in a wrapper `<g>` of its own, outside
 * the boundary, which carries the move preview's shift while a move drag draws
 * it from its start state (see MovePreview). The wrapper is there whether or
 * not it is shifted, so a drag that starts or ends moves no subtree; export
 * folds it away (`data-canvas-export="flatten"`).
 *
 * The element built for an id is handed back as the very same object while
 * everything it is built from holds (useElementReuse), so React bails out on it
 * without visiting the wrapper or the boundary: a frame that moves a few objects
 * costs React those few, not every object drawn.
 */
const ObjectsRendererComponent: React.FC<ObjectsRendererProps> = ({
	objects,
	rootIds,
	textEditObjectId,
	editingTextSlotId,
	walkedObjectIds,
	drawnObjectIds,
	movePreview,
}) => {
	const objectComponentRegistry = useObjectComponentRegistry();
	const shiftTransform = movePreview
		? `translate(${movePreview.delta.x} ${movePreview.delta.y})`
		: undefined;

	const reuseElement = useElementReuse();

	/** Draws an object other than a connector with its component from the registry. */
	const drawObject = (
		id: string,
		objState: ObjectState,
		result: React.ReactNode[],
	): void => {
		const ObjectComponent = objectComponentRegistry.get(objState.type);
		// A type with no component draws nothing of its own; a parent's children
		// are still drawn by the caller.
		if (!ObjectComponent) {
			return;
		}

		// When text editing, add the isEditing prop
		const isEditing = id === textEditObjectId;
		// The edited object is drawn from its draft, which its start state lacks.
		const shiftedStartState = isEditing
			? null
			: readShiftedStartState(id, movePreview, objects);
		const drawnState = shiftedStartState ?? objState;
		const transform = shiftedStartState ? shiftTransform : undefined;
		// Only the edited object receives the slot id; for the rest the prop stays
		// undefined so starting/ending an edit does not break their memo.
		const drawnSlotId = isEditing
			? (editingTextSlotId ?? undefined)
			: undefined;
		result.push(
			reuseElement(
				id,
				[drawnState, isEditing, drawnSlotId, transform, ObjectComponent],
				() => (
					<g key={id} data-canvas-export="flatten" transform={transform}>
						<ObjectRenderBoundary
							objectId={id}
							objectType={drawnState.type}
							objectState={drawnState}
							component={ObjectComponent}
							isEditing={isEditing}
							editingTextSlotId={drawnSlotId}
						/>
					</g>
				),
			),
		);
	};

	const renderObject = (id: string, result: React.ReactNode[]): void => {
		// A parent is walked whenever a descendant is to be drawn, so this single
		// check also prunes whole subtrees.
		if (walkedObjectIds && !walkedObjectIds.has(id)) {
			return;
		}

		const objState = objects[id];
		if (!objState) {
			return;
		}

		if (isParentState(objState)) {
			if (
				drawsOwnShape(objState) &&
				(!drawnObjectIds || drawnObjectIds.has(id))
			) {
				drawObject(id, objState, result);
			}
			objState.childIds.forEach((childId) => renderObject(childId, result));
			return;
		}

		if (drawnObjectIds && !drawnObjectIds.has(id)) {
			return;
		}

		// Connectors need dynamic resolution of their endpoints (source/target), so draw them with the dedicated renderer.
		if (objState.type === "connector") {
			const connectorState = objState as ConnectorState;
			// The edited connector is drawn from the draft-grafted objects like any
			// edited object; only whether its label is open is passed on.
			const isEditing = id === textEditObjectId;
			const isShifted =
				movePreview !== undefined &&
				!isEditing &&
				isConnectorShiftedWithOwners(connectorState, movePreview, objects);
			// The start owners keep their identities for the whole drag, so a shifted
			// connector's memo holds and its route is not resolved again.
			const ownerObjects = isShifted ? movePreview.startObjects : objects;
			// Extract only the endpoint owners here so ConnectorRenderer's memo works:
			// their identities are stable across commits that touch unrelated objects,
			// unlike the objects map itself.
			const sourceObj = resolveEndpointOwner(
				ownerObjects,
				connectorState.source,
			);
			const targetObj = resolveEndpointOwner(
				ownerObjects,
				connectorState.target,
			);
			const transform = isShifted ? shiftTransform : undefined;
			result.push(
				reuseElement(
					id,
					[connectorState, sourceObj, targetObj, isEditing, transform],
					() => (
						<g key={id} data-canvas-export="flatten" transform={transform}>
							<ConnectorRenderer
								connectorState={connectorState}
								sourceObj={sourceObj}
								targetObj={targetObj}
								isLabelEditing={isEditing}
							/>
						</g>
					),
				),
			);
			return;
		}

		drawObject(id, objState, result);
	};

	const renderObjects: React.ReactNode[] = [];
	rootIds.forEach((id) => renderObject(id, renderObjects));

	return <>{renderObjects}</>;
};
export const ObjectsRenderer = memo(ObjectsRendererComponent);
