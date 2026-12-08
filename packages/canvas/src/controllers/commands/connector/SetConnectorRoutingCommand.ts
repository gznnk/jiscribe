import { isOrthogonalRouting } from "@jiscribe/doc/model/objects/types/ConnectorRouting";
import type { ConnectorRouting } from "@jiscribe/doc/model/objects/types/ConnectorRouting";
import { isSelfLoopConnector } from "@jiscribe/doc/rules/connector/isSelfLoopConnector";
import { PRECISION } from "@jiscribe/doc/rules/rounding/precision";
import type { Point } from "@jiscribe/geometry";
import { roundToDecimal } from "@jiscribe/geometry";

import type { ConnectorState } from "../../../states/objects/connector/ConnectorState";
import type { CanvasControllerState } from "../../CanvasTypes";
import type { ICanvasRegistries } from "../../registries/ICanvasRegistries";
import { getSelectedConnectorId } from "../../selection/readers/getSelectedConnectorId";
import { collectConnectorVertexPoints } from "../../utils/calcConnectorBoundingBox";
import type { ExecutableCommand } from "../CommandTypes";

/**
 * Executable only when the current selection is a single connector.
 * Routing switching is only meaningful for a connector.
 */
const isConnectorSelected = (state: CanvasControllerState): boolean =>
	getSelectedConnectorId(state) !== null;

/**
 * Switching to a routing that is not right-angled (straight, rounded or not, and curved) is
 * possible only when a single connector is selected and it is not a self-loop. A self-loop breaks
 * down as a straight line or a curve, so it is treated as right-angled only.
 */
const canSetStraight = (state: CanvasControllerState): boolean => {
	const connectorId = getSelectedConnectorId(state);
	if (connectorId === null) {
		return false;
	}
	const connector = state.objects[connectorId];
	return (
		connector?.type === "connector" &&
		!isSelfLoopConnector(connector as ConnectorState)
	);
};

/**
 * The vertices to store when switching a shaped route to straight or curved: the path's vertices
 * exactly as drawn on screen. Under orthogonal the vertices next to the endpoints are re-aligned at render time
 * (alignVertexPath), so a stored list the editor never committed — an AI-written doc — can lag
 * behind the endpoints; straight draws the stored list raw, and switching on the stale one would
 * jump to a route the user is not looking at. (Lists touched by editor operations already match:
 * commits write the aligned path back, see reconcileConnectorVertices.) Null when the path cannot
 * be resolved; the stored vertices are then kept as they are.
 */
const bakeDrawnVertices = (
	connector: ConnectorState,
	state: CanvasControllerState,
	registries: ICanvasRegistries,
): Point[] | null => {
	const path = collectConnectorVertexPoints(
		connector,
		state.objects,
		registries.objectOutline,
		registries.objectAnchorRegion,
		registries.objectExtraConnectPoints,
		registries.objectGeometryKey,
	);
	if (!path) {
		return null;
	}
	return path.slice(1, -1).map((point) => ({
		x: roundToDecimal(point.x, PRECISION.COORDINATE),
		y: roundToDecimal(point.y, PRECISION.COORDINATE),
	}));
};

/**
 * Replace the line shape of the selected connector.
 *
 * `points` keeps holding the route's own vertices across the switch (see ConnectorDoc); the only
 * write is that switching from a right-angled routing to one that is not (`straight`,
 * `straightRounded` or `curved`) bakes the drawn path into it (see bakeDrawnVertices), so what is
 * on screen is what the per-vertex handles pick up — the curve then passing through the corners.
 * A connector with no vertices keeps none — straight then draws the single direct line, curved a
 * single curve. Switching back to a right-angled routing, or among the values that are not
 * right-angled, or between the rounded and unrounded value of one kind, writes nothing but
 * `routing`. Only ResetConnectorRouteCommand discards vertices.
 *
 * Since the per-vertex handles appear only under routings that are not right-angled, the selected
 * vertex is cleared when the switch crosses between those and right-angled; any other switch
 * leaves it selected.
 *
 * The chosen value is always written explicitly, `"orthogonal"` included. No-op when the
 * effective routing (`routing ?? "orthogonal"`) already is the chosen value, so a re-click adds no
 * history entry.
 */
const applyConnectorRouting = (
	state: CanvasControllerState,
	routing: ConnectorRouting,
	registries: ICanvasRegistries,
): CanvasControllerState => {
	const id = getSelectedConnectorId(state);
	if (id === null) {
		return state;
	}

	const connector = state.objects[id] as ConnectorState | undefined;
	if (!connector || connector.type !== "connector") {
		return state;
	}

	if ((connector.routing ?? "orthogonal") === routing) {
		return state;
	}

	const isOrthogonalityChanged =
		isOrthogonalRouting(connector.routing) !== isOrthogonalRouting(routing);
	const points =
		isOrthogonalityChanged &&
		!isOrthogonalRouting(routing) &&
		connector.points.length > 0
			? (bakeDrawnVertices(connector, state, registries) ?? connector.points)
			: connector.points;

	const nextConnector: ConnectorState = {
		...connector,
		routing,
		points,
	} as ConnectorState;

	return {
		...state,
		objects: {
			...state.objects,
			[id]: nextConnector,
		},
		// Switching to or from right-angled rewrites the waypoints, so a picked one is
		// dropped rather than left addressing whoever took the number over.
		selection: isOrthogonalityChanged
			? { ...state.selection, part: null }
			: state.selection,
		commitVersion: state.commitVersion + 1,
	};
};

export const SetRoutingStraightCommand: ExecutableCommand = {
	id: "setRoutingStraight",
	label: { en: "Straight Routing", ja: "直線経路" },
	category: "edit",
	canExecute: canSetStraight,
	execute: (state, registries) =>
		applyConnectorRouting(state, "straight", registries),
};

export const SetRoutingOrthogonalCommand: ExecutableCommand = {
	id: "setRoutingOrthogonal",
	label: { en: "Orthogonal Routing", ja: "直角経路" },
	category: "edit",
	canExecute: isConnectorSelected,
	execute: (state, registries) =>
		applyConnectorRouting(state, "orthogonal", registries),
};

export const SetRoutingStraightRoundedCommand: ExecutableCommand = {
	id: "setRoutingStraightRounded",
	label: { en: "Rounded Straight Routing", ja: "直線経路（角丸）" },
	category: "edit",
	canExecute: canSetStraight,
	execute: (state, registries) =>
		applyConnectorRouting(state, "straightRounded", registries),
};

export const SetRoutingOrthogonalRoundedCommand: ExecutableCommand = {
	id: "setRoutingOrthogonalRounded",
	label: { en: "Rounded Orthogonal Routing", ja: "直角経路（角丸）" },
	category: "edit",
	canExecute: isConnectorSelected,
	execute: (state, registries) =>
		applyConnectorRouting(state, "orthogonalRounded", registries),
};

export const SetRoutingCurvedCommand: ExecutableCommand = {
	id: "setRoutingCurved",
	label: { en: "Curved Routing", ja: "曲線経路" },
	category: "edit",
	canExecute: canSetStraight,
	execute: (state, registries) =>
		applyConnectorRouting(state, "curved", registries),
};
