import { calcMedian } from "./calcMedian";
import { closeUpParts } from "./closeUpParts";
import type { SlotColumn } from "./createSlotColumns";
import { isStraightStep } from "./isStraightStep";
import { isAtLeast, isSameCoordinate } from "../../shared/coordinate";
import { solveSeparation } from "../../shared/solveSeparation";

/** By column, the columns its routes go on to from it, once for every route that does. */
export type SlotColumnLinks = ReadonlyMap<SlotColumn, readonly SlotColumn[]>;

/** One connected part of the drawing, by its columns; no two parts share one. */
export type SlotColumnPart = {
	/** All of its columns: those its boxes stand on and its routes pass. */
	columns: ReadonlySet<SlotColumn>;
	links: SlotColumnLinks;
	/** The columns its main lines run on; none for a part that has no main line. */
	lineColumns: ReadonlySet<SlotColumn>;
};

/** Where a column can stand and keep every gap to the columns beside it, in px across the ranks. */
type Room = { min: number; max: number };

/** @param movingAlong - Columns that hold it back nowhere, as they move together with it */
const calcRoom = (
	{ before, after }: SlotColumn,
	movingAlong?: ReadonlySet<SlotColumn>,
): Room => {
	let min = -Infinity;
	for (const [column, gap] of before) {
		if (movingAlong?.has(column) !== true) {
			min = Math.max(min, column.across + gap);
		}
	}
	let max = Infinity;
	for (const [column, gap] of after) {
		if (movingAlong?.has(column) !== true) {
			max = Math.min(max, column.across - gap);
		}
	}
	return { min, max };
};

const clampIntoRoom = (across: number, { min, max }: Room): number =>
	Math.min(max, Math.max(min, across));

/**
 * Moves the columns apart to their gaps, each as little from where it stands as that
 * takes.
 *
 * @returns How far each column was moved
 */
const openGaps = (
	columns: readonly SlotColumn[],
): ReadonlyMap<SlotColumn, number> => {
	const indexByColumn = new Map(
		columns.map((column, index) => [column, index] as const),
	);
	const solved = solveSeparation(
		columns.map(({ across }) => ({
			desired: across,
			isFixed: false,
			low: -Infinity,
			high: Infinity,
		})),
		columns.flatMap(({ after }, left) =>
			[...after].map(([column, gap]) => ({
				left,
				right: indexByColumn.get(column) as number,
				gap,
			})),
		),
	);
	return new Map(
		columns.map((column, index) => {
			const move = solved[index] - column.across;
			column.across = solved[index];
			return [column, move] as const;
		}),
	);
};

/** Whether the part still has the shape it had before its columns were moved. */
const isMovedAsOne = (
	{ links }: SlotColumnPart,
	moves: ReadonlyMap<SlotColumn, number>,
): boolean => {
	const [first, ...others] = [...links.keys()].map(
		(column) => moves.get(column) as number,
	);
	return others.every((move) => isStraightStep(first, move));
};

/** The linked columns pressed together with one, itself included: each at its least gap to the next. */
const collectPressed = (
	column: SlotColumn,
	links: SlotColumnLinks,
): ReadonlySet<SlotColumn> => {
	const pressed = new Set([column]);
	// Walking a set also yields what is added to it on the way.
	for (const { across, before, after } of pressed) {
		for (const [previous, gap] of before) {
			if (links.has(previous) && isAtLeast(previous.across, across - gap)) {
				pressed.add(previous);
			}
		}
		for (const [next, gap] of after) {
			if (links.has(next) && isAtLeast(across + gap, next.across)) {
				pressed.add(next);
			}
		}
	}
	return pressed;
};

/**
 * Lines the columns up with the ones their routes go on to: each in turn moves to the
 * middle one of those, or as near to it as its room allows. Columns pressed together
 * by then, those already moved included, move as one, and so stand around a place they
 * all want; moved one by one, the first would have it and the others stand beside it.
 */
const settleColumns = (
	columns: readonly SlotColumn[],
	links: SlotColumnLinks,
): void => {
	const settled = new Set<SlotColumn>();
	for (const column of columns) {
		if (settled.has(column)) {
			continue;
		}
		const pressed = collectPressed(column, links);
		const wantedMoves: number[] = [];
		const roomToMove = { min: -Infinity, max: Infinity };
		for (const member of pressed) {
			settled.add(member);
			const { min, max } = calcRoom(member, pressed);
			roomToMove.min = Math.max(roomToMove.min, min - member.across);
			roomToMove.max = Math.min(roomToMove.max, max - member.across);
			for (const linked of links.get(member) as readonly SlotColumn[]) {
				if (!pressed.has(linked)) {
					wantedMoves.push(linked.across - member.across);
				}
			}
		}
		if (wantedMoves.length === 0) {
			continue;
		}
		const move = clampIntoRoom(calcMedian(wantedMoves), roomToMove);
		for (const member of pressed) {
			member.across += move;
		}
	}
};

/** How well a column would stand at a place: by the routes running straight on from it, then by how far the rest go sideways. */
const ratePlace = (
	place: number,
	linked: readonly SlotColumn[],
): { straightCount: number; sidewaysLength: number } => ({
	straightCount: linked.filter(({ across }) => isStraightStep(place, across))
		.length,
	sidewaysLength: linked.reduce(
		(sum, { across }) => sum + Math.abs(across - place),
		0,
	),
});

/**
 * Moves each column in turn in line with one of the columns its routes go on to, where
 * its room holds such a place and more of the routes run straight there than where it
 * stands, or as many and shorter.
 */
const straightenRoutes = (
	columns: readonly SlotColumn[],
	links: SlotColumnLinks,
): void => {
	for (const column of columns) {
		const linked = links.get(column) as readonly SlotColumn[];
		const room = calcRoom(column);
		let bestPlace = column.across;
		let best = ratePlace(bestPlace, linked);
		for (const { across } of linked) {
			if (!isAtLeast(across, room.min) || !isAtLeast(room.max, across)) {
				continue;
			}
			const place = clampIntoRoom(across, room);
			const rate = ratePlace(place, linked);
			if (
				rate.straightCount > best.straightCount ||
				(rate.straightCount === best.straightCount &&
					rate.sidewaysLength < best.sidewaysLength &&
					!isSameCoordinate(rate.sidewaysLength, best.sidewaysLength))
			) {
				bestPlace = place;
				best = rate;
			}
		}
		column.across = bestPlace;
	}
};

const hasMainLine = ({ lineColumns }: SlotColumnPart): boolean =>
	lineColumns.size > 0;

/** The links of all the parts together. */
const mergeLinks = (parts: readonly SlotColumnPart[]): SlotColumnLinks =>
	new Map(parts.flatMap(({ links }) => [...links]));

/** The columns the containers' sides stand on. */
type ContainerColumns = {
	start: ReadonlySet<SlotColumn>;
	end: ReadonlySet<SlotColumn>;
};

/** Moves the containers' sides as near to what they hold as the gaps allow. */
const closeInContainers = (
	columns: readonly SlotColumn[],
	containerColumns: ContainerColumns,
): void => {
	// From the inside out, so an outer container closes in on where the inner one ends up.
	for (const column of [...columns].reverse()) {
		if (containerColumns.start.has(column)) {
			column.across = calcRoom(column).max;
		}
	}
	for (const column of columns) {
		if (containerColumns.end.has(column)) {
			column.across = calcRoom(column).min;
		}
	}
};

/**
 * Moves the columns to where they stand in the finished layout, every gap between them
 * kept. Changes their `across` in place.
 *
 * The steps, in order: the gaps are opened (openGaps); the columns of each part are
 * lined up with each other (settleColumns), but for a part that has no main line and
 * was not pushed out of shape; where a part has main lines, more of its other routes
 * are got straight (straightenRoutes); the parts close up to each other (closeUpParts),
 * the containers closed in on what they hold (closeInContainers) before and after.
 *
 * @param columns - Every column, each after those standing before it on some row, as
 *   createSlotColumns returns them
 * @param parts - The connected parts of the drawing
 * @param containerColumns - The columns the containers' sides stand on
 */
export const placeSlotColumns = (
	columns: readonly SlotColumn[],
	parts: readonly SlotColumnPart[],
	containerColumns: ContainerColumns,
): void => {
	const moves = openGaps(columns);
	const linksToSettle = mergeLinks(
		parts.filter((part) => hasMainLine(part) || !isMovedAsOne(part, moves)),
	);
	settleColumns(
		columns.filter((column) => linksToSettle.has(column)),
		linksToSettle,
	);
	const partsWithLines = parts.filter(hasMainLine);
	const linksToStraighten = mergeLinks(partsWithLines);
	const lineColumns = new Set(
		partsWithLines.flatMap((part) => [...part.lineColumns]),
	);
	straightenRoutes(
		columns.filter(
			(column) => linksToStraighten.has(column) && !lineColumns.has(column),
		),
		linksToStraighten,
	);
	closeInContainers(columns, containerColumns);
	closeUpParts(
		columns,
		parts.map((part) => part.columns),
	);
	closeInContainers(columns, containerColumns);
};
