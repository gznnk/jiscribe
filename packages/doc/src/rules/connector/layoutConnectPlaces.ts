import type {
	LayoutArrowhead,
	LayoutEndTie,
	LayoutGraphEdge,
	LayoutSide,
} from "@jiscribe/layout";

import { isSelfLoopConnector } from "./isSelfLoopConnector";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import type { ArrowType } from "../../model/objects/types/ArrowType";
import {
	EdgeAnchorSides,
	type EndpointRef,
	isOnDeclaredConnectPoint,
} from "../../model/objects/types/EndpointRef";
import type { LayoutConnectPlace } from "../../plugin/LayoutConnectPlace";
import type { ObjectDocDefinition } from "../../plugin/ObjectDocDefinition";
import { readArrowExtent } from "../arrow/arrowExtents";
import type { ResolvedShapeStyle } from "../style/shapeStyleFallback";

/**
 * An object's places as its type declares them, less those with a point nothing can be
 * put on, so an end there stays where it is: a point off the side it names (a `t` outside
 * 0..1: a row past the end of a box that does not grow), or one the object does not offer
 * (an id missing from `extraConnectPointIds`).
 *
 * @param object - The object's doc, which the declarations are answered for
 * @param definition - The object's type's declarations; one without `layoutConnectPlaces` answers no place
 */
export const listLayoutConnectPlaces = (
	object: ObjectDoc,
	{
		extraConnectPointIds,
		layoutConnectPlaces,
	}: Pick<ObjectDocDefinition, "extraConnectPointIds" | "layoutConnectPlaces">,
): readonly LayoutConnectPlace[] => {
	const places = layoutConnectPlaces?.(object) ?? [];
	if (places.length === 0) {
		return places;
	}
	const offeredIds = new Set(extraConnectPointIds?.(object));
	return places.filter((place) =>
		EdgeAnchorSides.every((side) => {
			const point = place[side];
			return (
				point === undefined ||
				(point.t >= 0 && point.t <= 1 && offeredIds.has(point.id))
			);
		}),
	);
};

/**
 * Answers an object's places (see {@link listLayoutConnectPlaces}): empty or undefined for
 * an object with none, and for one whose ends are to stay where they are.
 *
 * @param ownerId - Id of the object an end is on; one the reader does not know has no places
 */
export type LayoutConnectPlacesReader = (
	ownerId: string,
) => readonly LayoutConnectPlace[] | undefined;

/**
 * A reader that asks `readPlaces` once per owner and keeps the answer, since a type may
 * measure its texts to give it.
 *
 * @param readPlaces - Answers one owner's places; an undefined answer is kept as well
 */
export const createLayoutConnectPlacesReader = (
	readPlaces: LayoutConnectPlacesReader,
): LayoutConnectPlacesReader => {
	const placesById = new Map<
		string,
		readonly LayoutConnectPlace[] | undefined
	>();
	return (ownerId) => {
		if (!placesById.has(ownerId)) {
			placesById.set(ownerId, readPlaces(ownerId));
		}
		return placesById.get(ownerId);
	};
};

/**
 * The place of its owner a connector end belongs to: the one holding the connect point
 * the end is on.
 *
 * @param endpoint - The end, as stored; one on anything but a declared connect point (an edge midpoint, an edge, the centre, a coordinate) belongs to no place
 * @param placesOf - Asked for the end's owner alone, and only when the end is on a declared connect point
 * @returns Undefined for an end that belongs to none, a declared point outside every place included
 */
export const findLayoutConnectPlace = (
	endpoint: EndpointRef,
	placesOf: LayoutConnectPlacesReader,
): LayoutConnectPlace | undefined => {
	const { owner, anchor } = endpoint;
	if (
		owner === undefined ||
		anchor.kind !== "connectPoint" ||
		!isOnDeclaredConnectPoint(endpoint)
	) {
		return undefined;
	}
	return placesOf(owner.id)?.find((place) =>
		EdgeAnchorSides.some((side) => place[side]?.id === anchor.id),
	);
};

const isEndOnConnectPoint = (
	{ anchor }: EndpointRef,
	connectPointId: string,
): boolean => anchor.kind === "connectPoint" && anchor.id === connectPointId;

/**
 * Whether an automatic layout, or a reroute, leaves the end where it is: it is on a
 * declared connect point of no place. The route of a connector with such an end is left to
 * the engine.
 *
 * @param endpoint - The end, as stored
 * @param placesOf - See {@link findLayoutConnectPlace}
 */
export const isLayoutEndKept = (
	endpoint: EndpointRef,
	placesOf: LayoutConnectPlacesReader,
): boolean =>
	isOnDeclaredConnectPoint(endpoint) &&
	findLayoutConnectPlace(endpoint, placesOf) === undefined;

/**
 * The arrowhead's size as the layout takes it, or undefined where none is drawn, or one
 * no layout could keep clear (a stroke width has no upper limit, and a huge one times the
 * scale is no finite number).
 */
const readLayoutArrowhead = (
	arrow: ArrowType | undefined,
	{
		strokeWidth,
		arrowScale,
	}: Pick<ResolvedShapeStyle, "strokeWidth" | "arrowScale">,
): LayoutArrowhead | undefined => {
	const extent = readArrowExtent(arrow);
	if (extent === null) {
		return undefined;
	}
	const scale = strokeWidth * arrowScale;
	const length = extent.length * scale;
	const halfWidth = extent.halfWidth * scale;
	return Number.isFinite(length) && Number.isFinite(halfWidth)
		? { length, halfWidth }
		: undefined;
};

/**
 * What the layout, or the router, is told of a connector's ends when one is on a declared
 * connect point: an end with a place is tied to that place's points (`sourceTie`,
 * `targetTie`), one of a self loop, which neither draws, to the point it is on alone; the
 * arrowheads at both ends of a connector with a tied end are to be kept clear
 * (`sourceArrowhead`, `targetArrowhead`), which no other connector's are; and `hasKeptEnd`
 * says that some end stays where it is ({@link isLayoutEndKept}).
 *
 * @param connector - The connector before the layout, doc or state; its two ends and its own arrowheads are read
 * @param placesOf - See {@link findLayoutConnectPlace}
 * @param arrowStyle - The connector's stroke width and arrow scale with its type's defaults resolved, which its arrowheads are sized by
 * @returns The fields that say something, so `{}` for a connector with no end on a declared connect point
 */
export const readLayoutEndFields = (
	connector: {
		source: EndpointRef;
		target: EndpointRef;
		startArrow?: ArrowType;
		endArrow?: ArrowType;
	},
	placesOf: LayoutConnectPlacesReader,
	arrowStyle: Pick<ResolvedShapeStyle, "strokeWidth" | "arrowScale">,
): Pick<
	LayoutGraphEdge,
	| "sourceTie"
	| "targetTie"
	| "sourceArrowhead"
	| "targetArrowhead"
	| "hasKeptEnd"
> => {
	const isSelfLoop = isSelfLoopConnector(connector);
	const readTie = (endpoint: EndpointRef): LayoutEndTie | undefined => {
		const place = findLayoutConnectPlace(endpoint, placesOf);
		if (place === undefined) {
			return undefined;
		}
		const tie: Partial<Record<LayoutSide, number>> = {};
		for (const side of EdgeAnchorSides) {
			const point = place[side];
			if (
				point !== undefined &&
				(!isSelfLoop || isEndOnConnectPoint(endpoint, point.id))
			) {
				tie[side] = point.t;
			}
		}
		return tie;
	};
	const { source, target, startArrow, endArrow } = connector;
	const sourceTie = readTie(source);
	const targetTie = readTie(target);
	const isTied = sourceTie !== undefined || targetTie !== undefined;
	const sourceArrowhead = isTied
		? readLayoutArrowhead(startArrow, arrowStyle)
		: undefined;
	const targetArrowhead = isTied
		? readLayoutArrowhead(endArrow, arrowStyle)
		: undefined;
	return {
		...(sourceTie !== undefined ? { sourceTie } : {}),
		...(targetTie !== undefined ? { targetTie } : {}),
		...(sourceArrowhead !== undefined ? { sourceArrowhead } : {}),
		...(targetArrowhead !== undefined ? { targetArrowhead } : {}),
		...(isLayoutEndKept(source, placesOf) || isLayoutEndKept(target, placesOf)
			? { hasKeptEnd: true }
			: {}),
	};
};
