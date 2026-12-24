import type { Point } from "@jiscribe/geometry";
import type {
	LayoutEdgeAnchor,
	LayoutGraphEdge,
	LayoutSide,
	RoutedEdge,
} from "@jiscribe/layout";

import { buildEndpoint } from "./connectorEndpoints";
import { measureLabelBox } from "./connectorLabelBox";
import { readOwnerId } from "./layoutConnectorEnds";
import type { ObjectLocation } from "./objectAccess";
import { writeDocPoints } from "./polyFields";
import {
	ConnectorFeatures,
	type ConnectorDoc,
} from "../../model/objects/connector/ConnectorDoc";
import type { OwnedEndpointRef } from "../../model/objects/types/EndpointRef";
import type { DocDefinitions } from "../../plugin/DocDefinitions";
import type { EdgeAnchorOutlineShape } from "../../rules/connector/calcEdgeAnchorOutlineRange";
import { toAnchorRegionSidePosition } from "../../rules/connector/convertEdgeAnchorRatio";
import {
	type LayoutConnectPlacesReader,
	findLayoutConnectPlace,
	readLayoutEndFields,
} from "../../rules/connector/layoutConnectPlaces";
import {
	isRouterPathDrawnAfterReroute,
	routingAfterReroute,
} from "../../rules/connector/routingAfterReroute";
import { extractShapeStyleDefaults } from "../../rules/style/extractShapeStyleDefaults";
import { resolveShapeStyle } from "../../rules/style/shapeStyleFallback";

/**
 * The edge a connector with an owner at both ends is to the layout and to the router.
 *
 * @param placesOf - Answers the places of the ends' owners; see readLayoutEndFields
 * @param definitions - Type table the connector's style defaults, which size its arrowheads, are read from
 */
export const buildConnectorGraphEdge = (
	connector: ConnectorDoc,
	placesOf: LayoutConnectPlacesReader,
	definitions: DocDefinitions,
): LayoutGraphEdge => {
	const label = measureLabelBox(connector);
	const definition = definitions.get(connector.type);
	return {
		id: connector.id,
		sourceId: readOwnerId(connector.source) as string,
		targetId: readOwnerId(connector.target) as string,
		...(label !== undefined ? { label } : {}),
		...readLayoutEndFields(
			connector,
			placesOf,
			resolveShapeStyle(
				{
					strokeWidth: connector.strokeWidth,
					arrowScale: connector.arrowScale,
				},
				definition === undefined
					? undefined
					: extractShapeStyleDefaults(definition.features, definition.defaults),
			),
		),
	};
};

/**
 * The end to store for an end on a declared connect point, once the layout or the router
 * has chosen a side for it: the point its place has on that side, or the end as it was
 * where it belongs to no place or its place has no point there.
 *
 * @param locatedOwners - What locateObjects found for the doc, the end's owner among the ids it looked for
 * @param placesOf - Answers the places of the end's owner
 */
export const buildTurnedEndpoint = (
	locatedOwners: ReadonlyMap<string, ObjectLocation>,
	end: ConnectorDoc["source"],
	side: LayoutSide,
	placesOf: LayoutConnectPlacesReader,
	definitions: DocDefinitions,
): ConnectorDoc["source"] => {
	const point = findLayoutConnectPlace(end, placesOf)?.[side];
	return point === undefined
		? end
		: buildEndpoint(
				locatedOwners,
				readOwnerId(end) as string,
				point.id,
				definitions,
			);
};

/**
 * The end to store for an anchor the layout or the router chose: a ratio of the owner's
 * anchor region, where the anchor is one of its box.
 *
 * @param locatedOwners - What locateObjects found for the doc, `ownerId` among the ids it looked for
 * @param shape - The owner's shape as resolveLayoutAnchorShape answers it
 * @throws DocOperationError when the stored anchor's side is not one of the four or its `t` is not a finite number in 0..1 (see buildAnchor)
 */
export const buildRoutedEndpoint = (
	locatedOwners: ReadonlyMap<string, ObjectLocation>,
	ownerId: string,
	anchor: LayoutEdgeAnchor,
	shape: EdgeAnchorOutlineShape,
	definitions: DocDefinitions,
): OwnedEndpointRef =>
	buildEndpoint(
		locatedOwners,
		ownerId,
		toAnchorRegionSidePosition(anchor, shape),
		definitions,
	);

/**
 * Write a connector's new ends and corners, mutating it in place, and drop its
 * `routing` unless the corners were rounded or the line is curved (see
 * writeRoutingAfterReroute): a straight line is what a centre anchor defaults to,
 * and the right-angled route is the one that reads. A curved line takes only the new
 * ends: its vertices are emptied and its label left where it was, the route not being
 * what it is drawn along (isRouterPathDrawnAfterReroute).
 *
 * @param points - The corners in the form the op stores them; none leaves the whole route to the engine (writeDocPoints), and none are written for a curved line
 * @param labelPlacement - Where the label goes, on the line where room was found for it and beside the line when the route is too short to hold it anywhere; undefined, or with no `labelPosition`, leaves the label where it is, as does a curved line
 */
export const writeRoutedConnector = (
	connector: ConnectorDoc,
	source: ConnectorDoc["source"],
	target: ConnectorDoc["target"],
	points: readonly Point[],
	labelPlacement: Pick<RoutedEdge, "labelPosition" | "labelOffset"> | undefined,
): void => {
	connector.source = source;
	connector.target = target;
	if (!isRouterPathDrawnAfterReroute(connector.routing)) {
		writeDocPoints(connector, [], ConnectorFeatures);
		writeRoutingAfterReroute(connector);
		return;
	}
	writeDocPoints(connector, points, ConnectorFeatures);
	if (
		connector.label !== undefined &&
		labelPlacement?.labelPosition !== undefined
	) {
		connector.label.position = labelPlacement.labelPosition;
		connector.label.offset = labelPlacement.labelOffset ?? 0;
	}
	writeRoutingAfterReroute(connector);
};

/**
 * Set the connector's `routing` to what it keeps after a reroute, mutating it in place:
 * rounded corners and a curve stay, anything else is dropped (see routingAfterReroute).
 */
export const writeRoutingAfterReroute = (connector: ConnectorDoc): void => {
	const routing = routingAfterReroute(connector.routing);
	if (routing === undefined) {
		delete connector.routing;
	} else {
		connector.routing = routing;
	}
};
