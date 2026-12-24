import type { Point, Rect } from "@jiscribe/geometry";

import {
	type EndOnSide,
	calcClearingSlide,
	isClearOf,
} from "./calcClearingSlide";
import type { TakenEnd } from "./createTakenEnds";
import { type RowIndex, readSlotColumns } from "./RowIndex";
import { spreadSideEnds } from "./spreadSideEnds";
import type { LayoutGraphEdge, LayoutGraphNode } from "./types";
import {
	calcCentredAnchorRatio,
	intersectAnchorRanges,
	readAnchorRange,
	scaleIntoAnchorRange,
	scaleIntoBodyWithinUsable,
} from "../shared/anchorRange";
import { hasTiedEnd } from "../shared/edgeEnds";
import { EDGE_ANCHOR_FAN_RANGE, EDGE_END_SPACING } from "../shared/edgeSpacing";
import type { LayoutAxis } from "../shared/LayoutAxis";
import { toSideKey } from "../shared/layoutSides";
import {
	EDGE_ANCHOR_STRAIGHT_RANGE,
	calcSideRatio,
	calcStraightAnchorRatio,
	columnAt,
	isStraightRatio,
} from "../shared/straightAnchor";
import type {
	LayoutAnchorRange,
	LayoutEdgeAnchor,
	LayoutSide,
} from "../shared/types";

/** Least distance in px between two edges joining the same pair of boxes. */
export const EDGE_BUNDLE_SPACING = EDGE_END_SPACING;

/** Share of the shorter side a bundle of parallel edges may spread over. */
const BUNDLE_SIDE_SHARE = 0.8;

/** How far along the lines the labels of a bundle are staggered from each other. */
const BUNDLE_LABEL_STAGGER = 0.15;

/**
 * Where along a line a bundle's label may sit, so the stagger keeps clear of the ends;
 * measured on the line less the stretch an end runs through its own node's visual
 * margin, which computeLayeredLayout maps back onto the whole line.
 */
const BUNDLE_LABEL_RANGE = { min: 0.2, max: 0.8 } as const;

/** Where on a side a main line meets it: the middle, in line with the box's centre. */
const SIDE_MIDDLE = 0.5;

type Range = Readonly<LayoutAnchorRange>;

const clampRatio = (ratio: number, range: Range): number =>
	Math.min(range.max, Math.max(range.min, ratio));

/** An edge as this stage takes it: dagre's route between the two boxes it joins. */
export type EdgeToAnchor = {
	edge: LayoutGraphEdge;
	sourceBounds: Rect;
	targetBounds: Rect;
	/** The source node's usable stretch of each side; see {@link LayoutGraphNode.anchorRanges}. */
	sourceAnchorRanges?: LayoutGraphNode["anchorRanges"];
	/** The target node's, likewise. */
	targetAnchorRanges?: LayoutGraphNode["anchorRanges"];
	/** The source node's body on each side; see {@link LayoutGraphNode.anchorBodyRanges}. */
	sourceAnchorBodyRanges?: LayoutGraphNode["anchorBodyRanges"];
	/** The target node's, likewise. */
	targetAnchorBodyRanges?: LayoutGraphNode["anchorBodyRanges"];
	/** Dagre's route, container borders already dropped. */
	points: readonly Point[];
	/** True for an edge a main line runs straight along; see DagreEdge.isOnMainLine. */
	isOnMainLine?: boolean;
};

/** Where an edge meets its two boxes, and where its label goes when a bundle decides that. */
export type AnchoredEdge = {
	source: LayoutEdgeAnchor;
	target: LayoutEdgeAnchor;
	/**
	 * A position along the edge for its label, set for the labelled edges of a bundle
	 * so their labels do not stack; absent, the label is placed from the route.
	 */
	labelPosition?: number;
};

/** Which sides face each other along the rank axis, read off the two boxes' centres. */
export const calcRankFacingSides = (
	source: Rect,
	target: Rect,
	axis: LayoutAxis,
): { sourceSide: LayoutSide; targetSide: LayoutSide } => {
	const delta =
		axis.alongStart(target) +
		axis.alongExtent(target) / 2 -
		(axis.alongStart(source) + axis.alongExtent(source) / 2);
	return delta >= 0
		? { sourceSide: axis.aheadSide, targetSide: axis.behindSide }
		: { sourceSide: axis.behindSide, targetSide: axis.aheadSide };
};

/** The stretch of a side several ends fan out over (see {@link EDGE_ANCHOR_FAN_RANGE}). */
const calcFanRange = (body: Range, usable: Range): Range =>
	scaleIntoBodyWithinUsable(body, usable, EDGE_ANCHOR_FAN_RANGE);

/**
 * The anchor for one end of an edge, given where along the side the edge is headed
 * (the unclamped ratio of the column it travels in beyond that end), the side's body
 * and its usable stretch. On the column itself when the column crosses the usable
 * stretch, so the edge leaves straight; else at the body's middle when this is the
 * side's only edge, since a jog in the gap is then unavoidable and a centred one reads
 * best, or at the usable stretch's middle when the body's is off the outline; else
 * leaning toward the column within the side's fan (see calcFanRange), so the edges
 * sharing the side fan out.
 */
const calcEndAnchor = (
	side: LayoutSide,
	heading: number,
	isOnlyEdgeOnSide: boolean,
	body: Range,
	usable: Range,
): LayoutEdgeAnchor => {
	if (isStraightRatio(heading, usable)) {
		return { side, t: heading };
	}
	if (isOnlyEdgeOnSide) {
		return { side, t: calcCentredAnchorRatio(body, usable) };
	}
	return { side, t: clampRatio(heading, calcFanRange(body, usable)) };
};

/** The key that groups the edges joining one pair of boxes, whichever way they run. */
const bundleKey = (edge: LayoutGraphEdge): string =>
	[edge.sourceId, edge.targetId].sort().join("\u0000");

/** An edge with its facing sides and where along each the edge is headed. */
type HeadedEdge = EdgeToAnchor & {
	sourceSide: LayoutSide;
	targetSide: LayoutSide;
	/** Where along the source side the edge is headed, unclamped (see SideEnd). */
	sourceHeading: number;
	/** Where along the target side the edge is headed, unclamped (see SideEnd). */
	targetHeading: number;
	/** True for an edge between neighbouring ranks, which travels in no slot column. */
	isAdjacent: boolean;
	/** True for such an edge when others join the same two boxes (see spreadBundles). */
	isBundled: boolean;
	/**
	 * True for an edge a main line runs along and every edge bundled with it: they are
	 * centred on the middle of both sides, straight between the two, and the other free
	 * ends on the sides give way.
	 */
	isHeld: boolean;
	/** True when the source end is the only edge end on its side. */
	sourceAlone: boolean;
	/** True when the target end is the only edge end on its side. */
	targetAlone: boolean;
	/** The source side's usable stretch (see LayoutGraphNode.anchorRanges). */
	sourceUsable: Range;
	/** The target side's usable stretch. */
	targetUsable: Range;
	/** The source side's body (see LayoutGraphNode.anchorBodyRanges). */
	sourceBody: Range;
	/** The target side's body. */
	targetBody: Range;
	/** Where on its side the source end is tied (see LayoutEndTie); undefined for a free end. */
	sourceTied: number | undefined;
	/** Where the target end is tied, likewise. */
	targetTied: number | undefined;
};

type WorkingEdge = HeadedEdge & {
	source: LayoutEdgeAnchor;
	target: LayoutEdgeAnchor;
	labelPosition?: number;
};

/** The column an edge is headed for at one of its boxes: where the end there is tied, else the box's centre. */
const calcEndColumn = (
	bounds: Rect,
	tied: number | undefined,
	axis: LayoutAxis,
): number =>
	tied === undefined ? axis.acrossCentre(bounds) : columnAt(bounds, tied, axis);

/**
 * Every edge's facing sides and headings: toward the other box's centre, or the place
 * the end there is tied to, for an edge between neighbouring ranks, else toward the slot
 * column next to each end. A main line's edges are held (see HeadedEdge.isHeld) unless
 * an end may not sit at the middle of its side. An edge with a tied end is bundled with
 * no other.
 */
const headEnds = (
	edges: readonly EdgeToAnchor[],
	rows: RowIndex,
	axis: LayoutAxis,
): HeadedEdge[] => {
	const slotColumnsOfEdges = edges.map(({ points }) =>
		readSlotColumns(points, rows, axis),
	);
	const sided = edges.map((edge, index) => ({
		...edge,
		...calcRankFacingSides(edge.sourceBounds, edge.targetBounds, axis),
		isAdjacent: slotColumnsOfEdges[index].length === 0,
	}));
	// How many edges meet each side, which decides whether an end may sit at its midpoint.
	const edgeCountBySide = new Map<string, number>();
	for (const { edge, sourceSide, targetSide } of sided) {
		for (const key of [
			toSideKey(edge.sourceId, sourceSide),
			toSideKey(edge.targetId, targetSide),
		]) {
			edgeCountBySide.set(key, (edgeCountBySide.get(key) ?? 0) + 1);
		}
	}
	const isOnlyEdgeOnSide = (nodeId: string, side: LayoutSide): boolean =>
		edgeCountBySide.get(toSideKey(nodeId, side)) === 1;
	const bundleSizes = new Map<string, number>();
	const mainLineBundles = new Set<string>();
	for (const { edge, isAdjacent, isOnMainLine } of sided) {
		if (isAdjacent && !hasTiedEnd(edge)) {
			const key = bundleKey(edge);
			bundleSizes.set(key, (bundleSizes.get(key) ?? 0) + 1);
			if (isOnMainLine === true) {
				mainLineBundles.add(key);
			}
		}
	}

	return sided.map((working, index) => {
		const slotColumns = slotColumnsOfEdges[index];
		const {
			edge,
			sourceBounds,
			targetBounds,
			sourceSide,
			targetSide,
			isAdjacent,
		} = working;
		const sourceUsable = readAnchorRange(
			working.sourceAnchorRanges,
			sourceSide,
		);
		const targetUsable = readAnchorRange(
			working.targetAnchorRanges,
			targetSide,
		);
		const mayBeBundled = isAdjacent && !hasTiedEnd(edge);
		const isBundled =
			mayBeBundled && (bundleSizes.get(bundleKey(edge)) as number) > 1;
		const sourceTied = edge.sourceTie?.[sourceSide];
		const targetTied = edge.targetTie?.[targetSide];
		return {
			...working,
			sourceHeading: calcSideRatio(
				sourceBounds,
				isAdjacent
					? calcEndColumn(targetBounds, targetTied, axis)
					: slotColumns[0],
				axis,
			),
			targetHeading: calcSideRatio(
				targetBounds,
				isAdjacent
					? calcEndColumn(sourceBounds, sourceTied, axis)
					: slotColumns[slotColumns.length - 1],
				axis,
			),
			isBundled,
			isHeld:
				(working.isOnMainLine === true ||
					(mayBeBundled && mainLineBundles.has(bundleKey(edge)))) &&
				isStraightRatio(SIDE_MIDDLE, sourceUsable) &&
				isStraightRatio(SIDE_MIDDLE, targetUsable),
			sourceAlone: isOnlyEdgeOnSide(edge.sourceId, sourceSide),
			targetAlone: isOnlyEdgeOnSide(edge.targetId, targetSide),
			sourceUsable,
			targetUsable,
			sourceBody: readAnchorRange(working.sourceAnchorBodyRanges, sourceSide),
			targetBody: readAnchorRange(working.targetAnchorBodyRanges, targetSide),
			sourceTied,
			targetTied,
		};
	});
};

/**
 * Both ends of an edge by the column it travels in next to each end (see
 * calcEndAnchor), or at the middle of both sides for one that is held; a tied end where
 * it is tied. Two boxes in neighbouring ranks share one column when a side's only end,
 * where calcEndAnchor centres it, faces a column the other side can meet straight, both
 * ends being free.
 */
const anchorEnd = (headed: HeadedEdge, axis: LayoutAxis): WorkingEdge => {
	const {
		sourceBounds,
		targetBounds,
		sourceSide,
		targetSide,
		sourceHeading,
		targetHeading,
		sourceAlone,
		targetAlone,
		sourceUsable,
		targetUsable,
		sourceBody,
		targetBody,
		sourceTied,
		targetTied,
	} = headed;
	if (headed.isHeld) {
		return {
			...headed,
			source: { side: sourceSide, t: SIDE_MIDDLE },
			target: { side: targetSide, t: SIDE_MIDDLE },
		};
	}
	if (headed.isAdjacent && !hasTiedEnd(headed.edge)) {
		if (targetAlone) {
			const targetCentre = calcCentredAnchorRatio(targetBody, targetUsable);
			const towardTargetCentre = calcStraightAnchorRatio(
				sourceBounds,
				columnAt(targetBounds, targetCentre, axis),
				sourceUsable,
				axis,
			);
			if (towardTargetCentre !== undefined) {
				return {
					...headed,
					source: { side: sourceSide, t: towardTargetCentre },
					target: { side: targetSide, t: targetCentre },
				};
			}
		}
		if (sourceAlone) {
			const sourceCentre = calcCentredAnchorRatio(sourceBody, sourceUsable);
			const towardSourceCentre = calcStraightAnchorRatio(
				targetBounds,
				columnAt(sourceBounds, sourceCentre, axis),
				targetUsable,
				axis,
			);
			if (towardSourceCentre !== undefined) {
				return {
					...headed,
					source: { side: sourceSide, t: sourceCentre },
					target: { side: targetSide, t: towardSourceCentre },
				};
			}
		}
	}
	return {
		...headed,
		source:
			sourceTied === undefined
				? calcEndAnchor(
						sourceSide,
						sourceHeading,
						sourceAlone,
						sourceBody,
						sourceUsable,
					)
				: { side: sourceSide, t: sourceTied },
		target:
			targetTied === undefined
				? calcEndAnchor(
						targetSide,
						targetHeading,
						targetAlone,
						targetBody,
						targetUsable,
					)
				: { side: targetSide, t: targetTied },
	};
};

/** Whether that end of the edge is tied where it is, and so moved by nothing here. */
const isTiedEnd = (
	{ sourceTied, targetTied }: HeadedEdge,
	end: "source" | "target",
): boolean => (end === "source" ? sourceTied : targetTied) !== undefined;

/** Where on each side (toSideKey) an end sits that nothing here moves, as ratios of it; a side with none is left out. */
type TakenRatios = ReadonlyMap<string, readonly number[]>;

/** The places taken by the edges' tied ends, and by the ends given. */
const collectTakenRatios = (
	edges: readonly HeadedEdge[],
	takenEnds: readonly TakenEnd[],
): TakenRatios => {
	const ratiosBySide = new Map<string, number[]>();
	const take = (nodeId: string, side: LayoutSide, t: number): void => {
		const key = toSideKey(nodeId, side);
		const ratios = ratiosBySide.get(key);
		if (ratios === undefined) {
			ratiosBySide.set(key, [t]);
		} else {
			ratios.push(t);
		}
	};
	for (const {
		edge,
		sourceSide,
		targetSide,
		sourceTied,
		targetTied,
	} of edges) {
		if (sourceTied !== undefined) {
			take(edge.sourceId, sourceSide, sourceTied);
		}
		if (targetTied !== undefined) {
			take(edge.targetId, targetSide, targetTied);
		}
	}
	for (const { ownerId, side, t } of takenEnds) {
		take(ownerId, side, t);
	}
	return ratiosBySide;
};

const scaleRange = ({ min, max }: Range, factor: number): Range => ({
	min: min * factor,
	max: max * factor,
});

/**
 * Puts on one straight column each edge between neighbouring ranks whose sides are
 * both shared, which is neither bundled nor held and has no tied end: the mean of where
 * the end's rank by heading, among the side's free ends, puts it on each side's body,
 * kept where both sides' usable stretches can meet it straight. An edge keeps its ends
 * when no such column exists, a place taken lies nearer it than EDGE_END_SPACING, or
 * spreading either side's ends would move its end, or the end of an edge already put on
 * a column, off it. Edges are decided in order, each against the ends as already
 * decided. Mutates the edges.
 */
const straightenSharedEdges = (
	edges: readonly WorkingEdge[],
	takenRatios: TakenRatios,
	axis: LayoutAxis,
): void => {
	type SideEndRef = { edgeIndex: number; end: "source" | "target" };
	const endsBySide = new Map<string, SideEndRef[]>();
	edges.forEach((working, edgeIndex) => {
		for (const end of ["source", "target"] as const) {
			if (isTiedEnd(working, end)) {
				continue;
			}
			const nodeId =
				end === "source" ? working.edge.sourceId : working.edge.targetId;
			const key = toSideKey(nodeId, working[end].side);
			const ends = endsBySide.get(key);
			if (ends === undefined) {
				endsBySide.set(key, [{ edgeIndex, end }]);
			} else {
				ends.push({ edgeIndex, end });
			}
		}
	});
	const headingOf = ({ edgeIndex, end }: SideEndRef): number =>
		end === "source"
			? edges[edgeIndex].sourceHeading
			: edges[edgeIndex].targetHeading;
	for (const ends of endsBySide.values()) {
		ends.sort(
			(a, b) => headingOf(a) - headingOf(b) || a.edgeIndex - b.edgeIndex,
		);
	}

	/** The end's side ordered by heading, and the end's place in it. */
	const locateEnd = (
		working: WorkingEdge,
		edgeIndex: number,
		end: "source" | "target",
	): { ends: readonly SideEndRef[]; rank: number } => {
		const nodeId =
			end === "source" ? working.edge.sourceId : working.edge.targetId;
		const ends = endsBySide.get(toSideKey(nodeId, working[end].side)) ?? [];
		return {
			ends,
			rank: ends.findIndex(
				(ref) => ref.edgeIndex === edgeIndex && ref.end === end,
			),
		};
	};
	/**
	 * Where an end ranked among a side's ends would sit on it with all of them evenly
	 * spaced over the side's body (see LayoutGraphNode.anchorBodyRanges).
	 */
	const idealRatioOf = (
		{
			ends,
			rank,
		}: {
			ends: readonly SideEndRef[];
			rank: number;
		},
		body: Range,
	): number => {
		const share = (rank + 1) / (ends.length + 1);
		return scaleIntoAnchorRange(body, { min: share, max: share }).min;
	};
	/** Indices of the edges already put on a column. */
	const straightened = new Set<number>();
	/**
	 * Whether the end at `t`, and every end on its side already put on a column, would
	 * stay where it is when the side's ends are spread (see spreadSideEnds), the others
	 * where they stand now.
	 */
	const holdsWhenSpread = (
		ends: readonly SideEndRef[],
		rank: number,
		t: number,
		extent: number,
		body: Range,
		usable: Range,
	): boolean => {
		const positions = ends.map((ref, index) =>
			index === rank ? t : edges[ref.edgeIndex][ref.end].t,
		);
		const spread = spreadSideEnds(
			ends.map((ref, index) => ({
				t: positions[index],
				heading: headingOf(ref),
				isFixed: edges[ref.edgeIndex].isHeld,
			})),
			extent,
			EDGE_END_SPACING,
			usable,
			calcFanRange(body, usable),
		);
		return ends.every(
			(ref, index) =>
				(index !== rank && !straightened.has(ref.edgeIndex)) ||
				spread[index] === positions[index],
		);
	};
	const isClearOfTakenEnds = (
		nodeId: string,
		side: LayoutSide,
		t: number,
		extent: number,
	): boolean =>
		isClearOf(
			t * extent,
			(takenRatios.get(toSideKey(nodeId, side)) ?? []).map(
				(ratio) => ratio * extent,
			),
		);

	edges.forEach((working, edgeIndex) => {
		if (
			!working.isAdjacent ||
			working.sourceAlone ||
			working.targetAlone ||
			working.isBundled ||
			working.isHeld ||
			hasTiedEnd(working.edge)
		) {
			return;
		}
		const {
			sourceBounds,
			targetBounds,
			sourceUsable,
			targetUsable,
			sourceBody,
			targetBody,
		} = working;
		const sourceStraight = intersectAnchorRanges(
			EDGE_ANCHOR_STRAIGHT_RANGE,
			sourceUsable,
		);
		const targetStraight = intersectAnchorRanges(
			EDGE_ANCHOR_STRAIGHT_RANGE,
			targetUsable,
		);
		const shared = {
			min: Math.max(
				columnAt(sourceBounds, sourceStraight.min, axis),
				columnAt(targetBounds, targetStraight.min, axis),
			),
			max: Math.min(
				columnAt(sourceBounds, sourceStraight.max, axis),
				columnAt(targetBounds, targetStraight.max, axis),
			),
		};
		if (shared.min > shared.max) {
			return;
		}
		const sourcePlace = locateEnd(working, edgeIndex, "source");
		const targetPlace = locateEnd(working, edgeIndex, "target");
		const column = clampRatio(
			(columnAt(sourceBounds, idealRatioOf(sourcePlace, sourceBody), axis) +
				columnAt(targetBounds, idealRatioOf(targetPlace, targetBody), axis)) /
				2,
			shared,
		);
		const sourceT = calcSideRatio(sourceBounds, column, axis);
		const targetT = calcSideRatio(targetBounds, column, axis);
		const sourceExtent = axis.acrossExtent(sourceBounds);
		const targetExtent = axis.acrossExtent(targetBounds);
		if (
			isClearOfTakenEnds(
				working.edge.sourceId,
				working.sourceSide,
				sourceT,
				sourceExtent,
			) &&
			isClearOfTakenEnds(
				working.edge.targetId,
				working.targetSide,
				targetT,
				targetExtent,
			) &&
			holdsWhenSpread(
				sourcePlace.ends,
				sourcePlace.rank,
				sourceT,
				sourceExtent,
				sourceBody,
				sourceUsable,
			) &&
			holdsWhenSpread(
				targetPlace.ends,
				targetPlace.rank,
				targetT,
				targetExtent,
				targetBody,
				targetUsable,
			)
		) {
			working.source = { side: working.source.side, t: sourceT };
			working.target = { side: working.target.side, t: targetT };
			straightened.add(edgeIndex);
		}
	});
};

/**
 * Width in px a bundle may spread over: a share of the shorter side, which leaves a
 * margin at each end, and for one that is held no more than both sides can be met on
 * around their middle, so that its lines stay straight.
 */
const calcBundleRoom = (
	{
		isHeld,
		sourceBounds,
		targetBounds,
		sourceUsable,
		targetUsable,
	}: HeadedEdge,
	axis: LayoutAxis,
): number => {
	const sourceExtent = axis.acrossExtent(sourceBounds);
	const targetExtent = axis.acrossExtent(targetBounds);
	const room = BUNDLE_SIDE_SHARE * Math.min(sourceExtent, targetExtent);
	if (!isHeld) {
		return room;
	}
	const calcReach = ({ min, max }: Range): number =>
		Math.min(SIDE_MIDDLE - min, max - SIDE_MIDDLE);
	return Math.min(
		room,
		2 * calcReach(sourceUsable) * sourceExtent,
		2 * calcReach(targetUsable) * targetExtent,
	);
};

/** The edges by the pair of boxes they join, in the order given. */
const groupBundles = (edges: readonly WorkingEdge[]): WorkingEdge[][] => {
	const bundles = new Map<string, WorkingEdge[]>();
	for (const working of edges) {
		const key = bundleKey(working.edge);
		const bundle = bundles.get(key);
		if (bundle === undefined) {
			bundles.set(key, [working]);
		} else {
			bundle.push(working);
		}
	}
	return [...bundles.values()];
};

/**
 * Edges joining the same two boxes in neighbouring ranks would land on one column;
 * slide each sideways by a share of the bundle's width, labels included, so they run
 * side by side, and stagger their labels along the lines. Mutates the edges.
 *
 * @param edges - The edges to look for bundles in, each bundle whole
 */
const spreadBundles = (
	edges: readonly WorkingEdge[],
	axis: LayoutAxis,
): void => {
	const bundles = groupBundles(edges.filter(({ isAdjacent }) => isAdjacent));
	const labelExtentOf = (edge: LayoutGraphEdge): number =>
		edge.label === undefined ? 0 : axis.acrossSize(edge.label);
	for (const bundle of bundles) {
		if (bundle.length < 2) {
			continue;
		}
		const offsets: number[] = [0];
		for (let index = 1; index < bundle.length; index += 1) {
			offsets.push(
				offsets[index - 1] +
					Math.max(
						EDGE_BUNDLE_SPACING,
						(labelExtentOf(bundle[index - 1].edge) +
							labelExtentOf(bundle[index].edge)) /
							2 +
							EDGE_BUNDLE_SPACING / 2,
					),
			);
		}
		const room = calcBundleRoom(bundle[0], axis);
		const span = offsets[offsets.length - 1];
		const scale = span > room ? room / span : 1;
		const centre = span / 2;
		const labelled = bundle.filter(({ edge }) => edge.label !== undefined);
		bundle.forEach((working, index) => {
			const shift = (offsets[index] - centre) * scale;
			if (labelled.length > 1 && working.edge.label !== undefined) {
				const rank = labelled.indexOf(working);
				const position = clampRatio(
					0.5 + (rank - (labelled.length - 1) / 2) * BUNDLE_LABEL_STAGGER,
					BUNDLE_LABEL_RANGE,
				);
				// A position is measured from the edge's own source, so an edge running
				// the other way takes the mirror image to land beside the others.
				working.labelPosition =
					working.edge.sourceId === bundle[0].edge.sourceId
						? position
						: 1 - position;
			}
			const shiftAnchor = (
				anchor: LayoutEdgeAnchor,
				bounds: Rect,
				anchorRanges: LayoutGraphNode["anchorRanges"],
			): LayoutEdgeAnchor => {
				const extent = axis.acrossExtent(bounds);
				// A side with no extent has nowhere to shift an end to.
				return {
					side: anchor.side,
					t: clampRatio(
						extent === 0 ? anchor.t : anchor.t + shift / extent,
						readAnchorRange(anchorRanges, anchor.side),
					),
				};
			};
			working.source = shiftAnchor(
				working.source,
				working.sourceBounds,
				working.sourceAnchorRanges,
			);
			working.target = shiftAnchor(
				working.target,
				working.targetBounds,
				working.targetAnchorRanges,
			);
		});
	}
};

/**
 * Whether the edge runs straight between the middles of two facing sides, so that it only
 * stays straight when its two ends move alike.
 */
const isStraightWhenHeld = ({ isHeld, isAdjacent }: HeadedEdge): boolean =>
	isHeld && isAdjacent;

/**
 * Slides each main line's edge between neighbouring ranks clear of the places taken on its
 * two sides, both its ends and the edges bundled with it alike, so that the lines stay
 * straight and as far apart (see calcClearingSlide); none slides out of
 * {@link EDGE_ANCHOR_STRAIGHT_RANGE}. Mutates the edges.
 */
const slideHeldEdges = (
	edges: readonly WorkingEdge[],
	takenRatios: TakenRatios,
	axis: LayoutAxis,
): void => {
	if (takenRatios.size === 0) {
		return;
	}
	const toEndOnSide = (
		{ side, t }: LayoutEdgeAnchor,
		nodeId: string,
		bounds: Rect,
		usable: Range,
	): EndOnSide => {
		const extent = axis.acrossExtent(bounds);
		return {
			at: t * extent,
			usable: scaleRange(
				intersectAnchorRanges(EDGE_ANCHOR_STRAIGHT_RANGE, usable),
				extent,
			),
			taken: (takenRatios.get(toSideKey(nodeId, side)) ?? []).map(
				(ratio) => ratio * extent,
			),
		};
	};
	for (const bundle of groupBundles(edges.filter(isStraightWhenHeld))) {
		const slide = calcClearingSlide(
			bundle.flatMap((working) => [
				toEndOnSide(
					working.source,
					working.edge.sourceId,
					working.sourceBounds,
					working.sourceUsable,
				),
				toEndOnSide(
					working.target,
					working.edge.targetId,
					working.targetBounds,
					working.targetUsable,
				),
			]),
		);
		if (slide === 0) {
			continue;
		}
		for (const working of bundle) {
			working.source = {
				side: working.source.side,
				t: working.source.t + slide / axis.acrossExtent(working.sourceBounds),
			};
			working.target = {
				side: working.target.side,
				t: working.target.t + slide / axis.acrossExtent(working.targetBounds),
			};
		}
	}
};

/**
 * Ends that landed within {@link EDGE_END_SPACING} of each other on one side are
 * pushed apart, in the order of where their edges are headed, those of a held edge
 * staying put (see spreadSideEnds). A tied end is never moved: once spread, each end but
 * the ones slideHeldEdges has put clear gives way to the places taken on its side, to those
 * and to the ones placed before it, as far as the side has room (see calcClearingSlide).
 * Mutates the edges.
 */
const spreadEndsOnSides = (
	edges: readonly WorkingEdge[],
	takenRatios: TakenRatios,
	axis: LayoutAxis,
): void => {
	type SideEndRef = { working: WorkingEdge; end: "source" | "target" };
	const endsBySide = new Map<string, SideEndRef[]>();
	for (const working of edges) {
		for (const end of ["source", "target"] as const) {
			if (isTiedEnd(working, end)) {
				continue;
			}
			const nodeId =
				end === "source" ? working.edge.sourceId : working.edge.targetId;
			const key = toSideKey(nodeId, working[end].side);
			const ends = endsBySide.get(key);
			if (ends === undefined) {
				endsBySide.set(key, [{ working, end }]);
			} else {
				ends.push({ working, end });
			}
		}
	}
	for (const [sideKey, refs] of endsBySide) {
		const takenOnSide = takenRatios.get(sideKey);
		if (refs.length < 2 && takenOnSide === undefined) {
			continue;
		}
		const [{ working: first, end: firstEnd }] = refs;
		const [bounds, body, usable] =
			firstEnd === "source"
				? [first.sourceBounds, first.sourceBody, first.sourceUsable]
				: [first.targetBounds, first.targetBody, first.targetUsable];
		const spread = spreadSideEnds(
			refs.map(({ working, end }) => ({
				t: working[end].t,
				heading:
					end === "source" ? working.sourceHeading : working.targetHeading,
				isFixed: working.isHeld,
			})),
			axis.acrossExtent(bounds),
			EDGE_END_SPACING,
			usable,
			calcFanRange(body, usable),
		);
		if (takenOnSide !== undefined) {
			const extent = axis.acrossExtent(bounds);
			const taken = takenOnSide.map((ratio) => ratio * extent);
			// A main line's edge that found no straight way past them gives way like the rest.
			const staysPut = refs.map(
				({ working }, index) =>
					isStraightWhenHeld(working) &&
					isClearOf(spread[index] * extent, taken),
			);
			taken.push(
				...spread
					.filter((_, index) => staysPut[index])
					.map((ratio) => ratio * extent),
			);
			spread.forEach((ratio, index) => {
				if (staysPut[index]) {
					return;
				}
				const at = ratio * extent;
				const slide = calcClearingSlide([
					{ at, usable: scaleRange(usable, extent), taken },
				]);
				if (slide !== 0) {
					spread[index] = (at + slide) / extent;
				}
				taken.push(at + slide);
			});
		}
		refs.forEach(({ working, end }, index) => {
			working[end] = { side: working[end].side, t: spread[index] };
		});
	}
};

/**
 * Where every edge meets its two boxes: on the sides facing each other along the rank
 * axis, at the middle of both for an edge a main line runs straight along, or beside it,
 * straight all the same, where a tied end stands too near, and for any other straight on
 * the column the edge travels in when that crosses the side, at the midpoint for a side's
 * only edge, fanned out for several; an edge between neighbouring ranks whose two sides
 * are both shared runs on one straight column when one fits clear of its neighbours;
 * edges joining one pair of boxes run side by side, and ends that would touch are opened
 * to arrowhead width in the order their edges are headed. The midpoint and the fan are
 * measured on the side's body (`LayoutGraphNode.anchorBodyRanges`); the side's usable
 * stretch (`LayoutGraphNode.anchorRanges`) only brings back an end that would fall
 * outside it, so no end leaves it. A tied end (see LayoutEndTie) sits where it is tied,
 * the others on its side giving way to it, and the other end of its edge heads for that
 * place.
 *
 * @param edges - Dagre's routes, container borders dropped, with the boxes they join
 *   and the bodies and usable stretches of their sides; a tied end's tie has to give the
 *   side facing the other box along the rank axis (see calcRankFacingSides)
 * @param rows - Tells a slot column from a gap on a route
 * @param axis - The rank axis, which also names the facing sides
 * @param takenEnds - Ends of other edges sitting on the boxes already (a self loop's),
 *   which the free ends give way to as to a tied one
 * @returns One entry per edge, in the order given
 */
export const chooseEdgeAnchors = (
	edges: readonly EdgeToAnchor[],
	rows: RowIndex,
	axis: LayoutAxis,
	takenEnds: readonly TakenEnd[] = [],
): AnchoredEdge[] => {
	const working = headEnds(edges, rows, axis).map((headed) =>
		anchorEnd(headed, axis),
	);
	// What stays put is put in place first, for the others to be decided around it.
	spreadBundles(
		working.filter(({ isHeld }) => isHeld),
		axis,
	);
	const takenRatios = collectTakenRatios(working, takenEnds);
	slideHeldEdges(working, takenRatios, axis);
	straightenSharedEdges(working, takenRatios, axis);
	spreadBundles(
		working.filter(({ isHeld, edge }) => !isHeld && !hasTiedEnd(edge)),
		axis,
	);
	spreadEndsOnSides(working, takenRatios, axis);
	return working.map(({ source, target, labelPosition }) => ({
		source,
		target,
		...(labelPosition !== undefined ? { labelPosition } : {}),
	}));
};
