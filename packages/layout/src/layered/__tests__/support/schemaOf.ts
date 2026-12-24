import type { LayoutArrowhead, LayoutEndTie } from "../../../shared/types";
import type { LayoutGraphEdge, LayoutGraphNode } from "../../types";

export type Schema = { nodes: LayoutGraphNode[]; edges: LayoutGraphEdge[] };

const HEADER_HEIGHT = 28;
const ROW_HEIGHT = 25;

/** Kept clear 45 out of its box, ARROWHEAD_CLEARANCE included. */
export const ARROWHEAD: LayoutArrowhead = { length: 37, halfWidth: 9 };

const calcTableHeight = (rowCount: number): number =>
	HEADER_HEIGHT + rowCount * ROW_HEIGHT;

/**
 * Tables, and edges between their rows, tied at either side of the row.
 *
 * @param tables - "a4 b3" for a table a of four rows and a table b of three
 * @param links - "a2>b0 a>c", which are also the edges' ids: a number ties the end to that
 *   row of its table, 0 for the first, and one left out leaves the end free
 * @param arrowhead - Drawn at both ends of every edge with a tied one; none when undefined
 */
export const schemaOf = (
	tables: string,
	links: string,
	arrowhead: LayoutArrowhead | undefined = ARROWHEAD,
): Schema => {
	const rowCounts = new Map(
		tables.split(" ").map((table) => [table[0], Number(table.slice(1))]),
	);
	const readTie = (end: string): LayoutEndTie | undefined => {
		if (end.length === 1) {
			return undefined;
		}
		const t =
			(HEADER_HEIGHT + (Number(end.slice(1)) + 0.5) * ROW_HEIGHT) /
			calcTableHeight(rowCounts.get(end[0]) as number);
		return { left: t, right: t };
	};
	return {
		nodes: [...rowCounts].map(([id, rowCount]) => ({
			id,
			width: 160,
			height: calcTableHeight(rowCount),
		})),
		edges: links.split(" ").map((id) => {
			const [source, target] = id.split(">");
			const sourceTie = readTie(source);
			const targetTie = readTie(target);
			const drawn =
				sourceTie === undefined && targetTie === undefined
					? undefined
					: arrowhead;
			return {
				id,
				sourceId: source[0],
				targetId: target[0],
				sourceTie,
				targetTie,
				sourceArrowhead: drawn,
				targetArrowhead: drawn,
			};
		}),
	};
};
