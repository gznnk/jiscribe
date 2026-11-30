import {
	CONNECTOR_DOC_DEFAULTS,
	ConnectorFeatures,
} from "@jiscribe/doc/model/objects/connector/ConnectorDoc";
import type { ExtraConnectPoint } from "@jiscribe/doc/model/objects/connector/ExtraConnectPoint";
import {
	isFreeEndpointRef,
	isSameEndpoint,
} from "@jiscribe/doc/model/objects/types/EndpointRef";
import { defaultRoutingForAnchors } from "@jiscribe/doc/rules/connector/defaultRoutingForAnchors";
import { isTransformedFrame, type Point } from "@jiscribe/geometry";

import { isAnchorHandleId } from "./ConnectionAnchorTypes";
import type { AnchorSnapContext } from "./utils/calcNearestAnchor";
import { computeEditedEndpoint } from "./utils/computeEditedEndpoint";
import { findConnectableTargetAt } from "./utils/findConnectableTargetAt";
import { getEditingEndpoint } from "./utils/getEditingEndpoint";
import { isSameConnectorEndpoints } from "./utils/isSameConnectorEndpoints";
import { snapFreeEndpointStraight } from "./utils/snapFreeEndpointStraight";
import { readCachedObjectOutline } from "../../../../../rendering/objects/connector/geometry/endpoints/readCachedObjectOutline";
import { resolveEndpointOwner } from "../../../../../rendering/objects/connector/geometry/endpoints/resolveEndpointOwner";
import type { ObjectState } from "../../../../../states/objects/base/ObjectState";
import { connectorLabelToState } from "../../../../../states/objects/connector/ConnectorMapper";
import type { ConnectorState } from "../../../../../states/objects/connector/ConnectorState";
import type {
	CanvasControllerState,
	DragStartSnapshot,
} from "../../../../CanvasTypes";
import type { ICanvasRegistries } from "../../../../registries/ICanvasRegistries";
import { EMPTY_SELECTION } from "../../../../selection/CanvasSelection";
import { claimDrag } from "../../../../utils/claimDrag";
import { closeStencilPopups } from "../../../../utils/closeStencilPopups";
import { commitEdit, commitEditIfChanged } from "../../../../utils/commitEdit";
import { createCowObjects } from "../../../../utils/cowObjects";
import { isConnectableObject } from "../../../../utils/isConnectableObject";
import { ControlStrategy } from "../../../registry/ControlStrategy";
import type { CanvasEvent } from "../../../registry/GestureHandlerTypes";
import { SNAP_THRESHOLD_PX } from "../../utils/snap/findSnap";

/**
 * Handler that creates a connector by dragging from a connection anchor,
 * and re-anchors an existing connector's endpoint.
 * Registered with ControlEventHandler as a ControlStrategy.
 *
 * Target format:
 * - create: data-id=<sourceObjectId>, data-action="anchor:<anchorPosition>"
 * - edit:   data-id=<connectorId>,    data-action="endpoint:<source|target>"
 */
export class ConnectionAnchorEventHandler extends ControlStrategy {
	supports(event: CanvasEvent): boolean {
		if (event.targetKind !== "control") {
			return false;
		}

		const targetAction = event.targetAction;
		if (!targetAction) {
			return false;
		}

		// Support both anchor (create) and endpoint (edit) actions
		return (
			targetAction.startsWith("anchor:") || targetAction.startsWith("endpoint:")
		);
	}

	handle(
		state: CanvasControllerState,
		event: CanvasEvent,
		registries: ICanvasRegistries,
	): CanvasControllerState {
		if (!event.targetId || !event.targetAction) {
			return state;
		}

		// Handle based on the gesture type
		if (event.type === "dragStart") {
			return event.targetAction.startsWith("endpoint:")
				? this.handleEditDragStart(state, event)
				: this.handleCreateDragStart(state, event, registries);
		} else if (event.type === "drag") {
			return this.handleDrag(state, event, registries); // shared by create/edit
		} else if (event.type === "dragEnd") {
			return this.handleDragEnd(state, event, registries); // shared by create/edit
		}

		return state;
	}

	/**
	 * The extra connection points the shape's type declares, in local coordinates.
	 * Empty for a type that declares none, or for a shape whose state the calculator
	 * cannot read (a non-frame owner).
	 */
	private readExtraConnectPoints(
		obj: ObjectState | null | undefined,
		registries: ICanvasRegistries,
	): readonly ExtraConnectPoint[] {
		if (!obj || !isTransformedFrame(obj)) {
			return [];
		}
		return registries.objectExtraConnectPoints.get(obj.type)?.(obj) ?? [];
	}

	/**
	 * The geometry the drop position is snapped against: the shape's outline,
	 * anchor region, declared points and hidden anchors, plus the zoom the px-denominated snap
	 * distances are measured in. Empty geometry for a non-frame shape, which has
	 * no anchors to snap to in the first place.
	 */
	private readAnchorSnapContext(
		obj: ObjectState | null | undefined,
		registries: ICanvasRegistries,
		zoom: number,
	): AnchorSnapContext {
		if (!obj || !isTransformedFrame(obj)) {
			return { zoom };
		}
		return {
			outline: readCachedObjectOutline(obj, registries.objectOutline) ?? null,
			anchorRegion: registries.objectAnchorRegion.get(obj.type)?.(obj) ?? null,
			extraConnectPoints:
				registries.objectExtraConnectPoints.get(obj.type)?.(obj) ?? null,
			connectionAnchors:
				registries.objectConnectionAnchors.resolve(obj, zoom) ?? null,
			zoom,
		};
	}

	/**
	 * Handles drag start on a connection anchor (create mode).
	 * Starts creating a new connector.
	 */
	private handleCreateDragStart(
		state: CanvasControllerState,
		event: CanvasEvent,
		registries: ICanvasRegistries,
	): CanvasControllerState {
		// targetId = sourceObjectId, targetAction = "anchor:<anchorPosition>"
		const sourceObjectId = event.targetId ?? "";
		const anchorPosition = event.targetAction?.slice("anchor:".length) ?? "";
		const sourceObject = state.objects[sourceObjectId];

		// A non-connectable source shows no anchors, so reaching here means a stale
		// DOM node: starting the drag would build a connector the doc validator
		// rejects on the next load.
		if (!isConnectableObject(sourceObject, registries.objectMapper)) {
			return state;
		}

		// Validate anchor position: one of the universal handles, or a point this
		// shape's own type declares (an id no type declares is a stale DOM node).
		const isDeclaredExtra = this.readExtraConnectPoints(
			sourceObject,
			registries,
		).some((extraConnectPoint) => extraConnectPoint.id === anchorPosition);
		if (!isAnchorHandleId(anchorPosition) && !isDeclaredExtra) {
			return state;
		}

		// Generate unique ID for the new connector
		const connectorId = crypto.randomUUID();

		// Create a temporary connector with source anchor and free target
		const connector: ConnectorState = {
			id: connectorId,
			type: "connector",
			// features must be stamped on creation: the sides that read it off the
			// object rather than through a registry gate on it (which rows the style
			// menus offer, hit testing), so a connector without it is drawn but not
			// offered its own stroke.
			features: ConnectorFeatures,
			// points holds only intermediate waypoints (endpoints are held by source/target). Empty on new creation since it is a straight line
			points: [] as Point[],
			source: {
				owner: { id: sourceObjectId },
				anchor:
					anchorPosition === "center"
						? { kind: "center" }
						: { kind: "connectPoint", id: anchorPosition },
			},
			target: {
				anchor: { kind: "free", point: { x: event.last.x, y: event.last.y } },
			},
			// routing is omitted. When omitted, orthogonal (right-angle segments) is the default.
			// Specify "straight" explicitly only when segments at any angle are wanted.
			stroke: CONNECTOR_DOC_DEFAULTS.stroke,
			strokeWidth: CONNECTOR_DOC_DEFAULTS.strokeWidth,
			// The arrow head is this gesture's own choice, not a default of the type:
			// a connector created through the doc-ops (ops/connectors) gets none.
			endArrow: "ConcaveTriangle",
			// No label yet: an empty text slot (ConnectorState).
			...connectorLabelToState(undefined),
		} as ConnectorState;

		return claimDrag(
			{
				...state,
				// Clear any selection to avoid confusion
				selection: EMPTY_SELECTION,
				multiSelectGroup: null,
				objectMenuOpenId: null,
				...closeStencilPopups(),
			},
			{ kind: "connector", draft: { kind: "create", connector } },
			{ edgeScroll: true },
		);
	}

	/**
	 * Handles drag start for endpoint editing.
	 * Like polyline vertex editing, edits the entity directly without an overlay copy.
	 * Therefore objects / rootIds are left unchanged (preserving z-order), and the selection is kept
	 * so that ConnectorControls' endpoint handles follow the entity.
	 * The actual endpoint update is performed by handleDrag based on the drag's start snapshot.
	 */
	private handleEditDragStart(
		state: CanvasControllerState,
		event: CanvasEvent,
	): CanvasControllerState {
		// targetId = connectorId, targetAction = "endpoint:<source|target>"
		const connectorId = event.targetId ?? "";
		const endpoint = event.targetAction?.slice("endpoint:".length) as
			"source" | "target";

		if (endpoint !== "source" && endpoint !== "target") {
			return state;
		}

		const connector = state.objects[connectorId];
		if (!connector || connector.type !== "connector") {
			return state;
		}

		return claimDrag(
			{
				...state,
				objectMenuOpenId: null,
				...closeStencilPopups(),
			},
			{ kind: "connector", draft: { kind: "edit", connectorId, endpoint } },
			{ edgeScroll: true },
		);
	}

	/**
	 * Returns a new ConnectorState with baseConnector's edited endpoint updated
	 * according to the current cursor position and hover state.
	 * Only the hover-target resolution (which depends on state.objects / registry) is done here;
	 * the endpoint assembly is delegated to the pure function computeEditedEndpoint.
	 */
	private buildEditedConnector(
		state: CanvasControllerState,
		event: CanvasEvent,
		baseConnector: ConnectorState,
		endpointToUpdate: "source" | "target",
		registries: ICanvasRegistries,
		snapshot: DragStartSnapshot,
	): ConnectorState {
		// The fixed endpoint (the one not being edited). Passed to computeEditedEndpoint
		// to avoid the same anchor on a self-loop.
		const fixedEndpoint =
			endpointToUpdate === "source"
				? baseConnector.target
				: baseConnector.source;

		// Geometric, not DOM: a container passes its interior through so a shape inside
		// stays selectable, which would otherwise make its middle unconnectable. The boxes
		// come from the drag's start snapshot — nothing being connected to moves mid-drag.
		// The same object stays a candidate, so a self-loop can land back on its own shape.
		const hoveredTarget = findConnectableTargetAt({
			point: event.last,
			bboxes: snapshot.bboxes,
			objects: state.objects,
			rootIds: state.rootIds,
			registries,
		});

		// When the edited end lands free (no hover target), snap it onto the fixed end's exit
		// axis if nearly aligned, so a near-straight connector collapses to one straight segment.
		// Snapping the coordinate itself keeps the anchor handle, line, and arrow together.
		const fixedObj = resolveEndpointOwner(state.objects, fixedEndpoint);
		const cursor = hoveredTarget
			? event.last
			: snapFreeEndpointStraight(
					event.last,
					fixedEndpoint,
					fixedObj,
					SNAP_THRESHOLD_PX / state.viewport.zoom,
					this.readExtraConnectPoints(fixedObj, registries),
				);

		return computeEditedEndpoint(
			baseConnector,
			endpointToUpdate,
			cursor,
			hoveredTarget,
			fixedEndpoint,
			this.readAnchorSnapContext(
				hoveredTarget?.object,
				registries,
				state.viewport.zoom,
			),
		);
	}

	/**
	 * Handles dragging from a connection anchor.
	 * In edit mode, updates the entity (objects) directly; in create mode, updates the draft.
	 */
	private handleDrag(
		state: CanvasControllerState,
		event: CanvasEvent,
		registries: ICanvasRegistries,
	): CanvasControllerState {
		// Determine which endpoint is being edited from targetAction
		// Format: "anchor:<pos>" (create) or "endpoint:<source|target>" (edit)
		const endpointToUpdate = getEditingEndpoint(event.targetAction);

		// A drag this handler claimed in its dragStart. Anything else is a drag its
		// dragStart refused (no connectable source, an unknown endpoint), whose
		// frames change nothing.
		const { drag } = state;
		if (drag?.kind !== "connector") {
			return state;
		}
		const { draft: connectorDraft, startSnapshot: snapshot } = drag;

		// Edit mode: rewrite the entity directly, like polyline vertex editing (no overlay).
		// The base is the original connector from the drag's start snapshot, so the fixed side and intermediate points always keep their start-time values.
		if (connectorDraft.kind === "edit") {
			const { connectorId } = connectorDraft;
			const baseConnector = snapshot.objects[connectorId];
			if (!baseConnector || baseConnector.type !== "connector") {
				return state;
			}

			const base = baseConnector as ConnectorState;
			const updated = this.buildEditedConnector(
				state,
				event,
				base,
				endpointToUpdate,
				registries,
				snapshot,
			);

			// Re-anchor parity with creation: when the connector has no explicit routing and
			// the edited endpoint's anchor actually changed, derive routing from the new anchors
			// (onto a center → straight, onto an edge → orthogonal). Gating on an actual anchor
			// change keeps a no-op grab (or a wiggle back to the start) from silently rewriting
			// routing; an explicit straight/orthogonal choice is always left intact.
			const baseEndpoint =
				endpointToUpdate === "source" ? base.source : base.target;
			const updatedEndpoint =
				endpointToUpdate === "source" ? updated.source : updated.target;
			const routed =
				updated.routing === undefined &&
				!isSameEndpoint(baseEndpoint, updatedEndpoint)
					? this.withAnchorDerivedRouting(updated)
					: updated;

			// COW view over the previous frame's map (rebased internally, #213)
			const updatedObjects = createCowObjects(state.objects);
			updatedObjects[connectorId] = {
				...routed,
				id: connectorId,
			};

			return {
				...state,
				objects: updatedObjects,
			};
		}

		// Create mode: update the drafted connector (the entity does not exist yet).
		const updated = this.buildEditedConnector(
			state,
			event,
			connectorDraft.connector,
			endpointToUpdate,
			registries,
			snapshot,
		);

		return {
			...state,
			drag: {
				...drag,
				draft: {
					kind: "create",
					connector: this.withAnchorDerivedRouting(updated),
				},
			},
		};
	}

	/**
	 * Derives the routing default from the endpoints' anchors (center endpoint →
	 * straight, both connectPoint → orthogonal). Applied while creating a connector,
	 * and on re-anchor only when routing was never explicitly set (the caller gates
	 * on `routing === undefined`), so an explicit straight/orthogonal choice is kept.
	 * Rebuilt each drag frame so a "straight" set on a prior frame is dropped once
	 * the endpoint moves off a center anchor (orthogonal is the field's absence).
	 */
	private withAnchorDerivedRouting(connector: ConnectorState): ConnectorState {
		const routing = defaultRoutingForAnchors(
			connector.source.anchor,
			connector.target.anchor,
		);
		const { routing: _prev, ...rest } = connector;
		return (
			routing !== undefined ? { ...rest, routing } : rest
		) as ConnectorState;
	}

	/**
	 * Handles drag end on a connection anchor.
	 * If there is a hovered object, commit the connector to it; otherwise commit as a FreeAnchor.
	 */
	private handleDragEnd(
		state: CanvasControllerState,
		event: CanvasEvent,
		registries: ICanvasRegistries,
	): CanvasControllerState {
		const connectorDraft =
			state.drag?.kind === "connector" ? state.drag.draft : null;

		// Edit mode: the entity has been edited directly. Apply the final state and decide whether to commit.
		if (connectorDraft?.kind === "edit") {
			const { connectorId } = connectorDraft;
			const original = state.drag?.startSnapshot.objects[connectorId];

			const dragResult = this.handleDrag(state, event, registries);
			const finalConnector = dragResult.objects[connectorId];

			// Invariant guard: if committing the edit would make both ends free, discard the edit and revert.
			// Normally unreachable since the UI (ConnectorControls) hides the owned-end handle, but this
			// defensively guarantees a connector always has "at least one owned end".
			// The document ends as it began, so nothing is committed.
			if (
				finalConnector?.type === "connector" &&
				isFreeEndpointRef((finalConnector as ConnectorState).source) &&
				isFreeEndpointRef((finalConnector as ConnectorState).target)
			) {
				return {
					...state,
					objects:
						original?.type === "connector"
							? { ...state.objects, [connectorId]: original }
							: state.objects,
				};
			}

			// If the endpoint has not effectively changed since the start, it is a
			// no-op and nothing is committed.
			const isNoOp =
				original?.type === "connector" &&
				finalConnector?.type === "connector" &&
				isSameConnectorEndpoints(
					original as ConnectorState,
					finalConnector as ConnectorState,
				);

			if (isNoOp) {
				return state;
			}

			return commitEditIfChanged(state, dragResult);
		}

		// Create mode: commit the drafted connector.
		if (connectorDraft?.kind !== "create") {
			return state;
		}

		const dragResult = this.handleDrag(state, event, registries);
		const finalDraft =
			dragResult.drag?.kind === "connector" ? dragResult.drag.draft : null;
		if (finalDraft?.kind !== "create") {
			return dragResult;
		}
		const finalConnector = finalDraft.connector;

		return commitEdit({
			...dragResult,
			objects: {
				...dragResult.objects,
				[finalConnector.id]: finalConnector,
			},
			// Insert a new connector at the front, treated like a shape (front is the universal default for new creation).
			// rootIds is in back→front order, so append to the end.
			rootIds: [...dragResult.rootIds, finalConnector.id],
		});
	}
}
