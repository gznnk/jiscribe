import type { ObjectPartSelection } from "@jiscribe/canvas-sdk";
import { collectObjectPartIds } from "@jiscribe/canvas-sdk";
import {
	calcAffineTransformedPoint,
	degreesToRadians,
} from "@jiscribe/geometry";
import type { Point } from "@jiscribe/geometry";

import { calcTableGripEdges } from "./calcTableGripEdges";
import { formatTableTrackLabel } from "./formatTableTrackLabel";
import { GRIP_OFFSET } from "./tableGripMetrics";
import { TableTrackGrip } from "./TableTrackGrip";
import { parseTableTrackPartId, tableTrackPartId } from "../../grid/tableTrack";
import type { TableAxis } from "../../grid/tableTrack";
import { readCachedTableLayout } from "../../layout/readCachedTableLayout";
import { resolveTableStrokeWidth } from "../../layout/resolveTableStrokeWidth";
import { TABLE_TRACK_PART_DEFINITIONS } from "../../parts/tableTrackParts";
import type { TableState } from "../../state/TableState";

type TableTrackGripsProps = {
	/** The table the grips stand beside; its transform and layout are what they are placed from. */
	object: TableState;
	/** The control's `data-action`; each grip appends its own track index to it. */
	action: string;
	/** The part selection standing on this table, or null; a grip draws itself selected only for its own kind. */
	selectedPart: ObjectPartSelection | null;
	/** Which tracks to draw grips for — also the part kind a click on one writes. */
	axis: TableAxis;
};

/**
 * One grip per track, laid against the table's border on the leading edge like a
 * spreadsheet's headings: rows numbered down the left, columns lettered across
 * the top. Each runs the full length of its track, the first and last on over
 * the border too (calcTableGripEdges), so neighbours abut as the headings of a
 * sheet do and only their borders part them. Shared by both axes
 * because the two differ only in which layout edges run along the bar and which
 * stay fixed.
 *
 * The grips are placed from the layout rather than from the state's box, so they
 * stand beside the drawn grid even on the render before the content resizer has
 * written the derived size back (the same reason the drawing reads it, Table).
 * The outward offset is taken in the table's local coordinates before the
 * transform, which puts the grips outside a rotated or flipped table too.
 */
export const TableTrackGrips: React.FC<TableTrackGripsProps> = ({
	object,
	action,
	selectedPart,
	axis,
}) => {
	const { id, cx, cy, rotation, scaleX, scaleY } = object;
	const { columnEdgeXs, rowEdgeYs } = readCachedTableLayout(object);
	const radians = degreesToRadians(rotation);

	// The selection stores the ends of its ranges; the axis's own definition is
	// what expands them, as it does for every other reader of the pick.
	const selectedIndices = new Set(
		selectedPart?.kind === axis
			? collectObjectPartIds(
					selectedPart,
					TABLE_TRACK_PART_DEFINITIONS[axis],
					object,
				).map(parseTableTrackPartId)
			: [],
	);

	const borderOutset = resolveTableStrokeWidth(object) / 2;
	const [trackEdges, crossEdges] =
		axis === "row" ? [rowEdgeYs, columnEdgeXs] : [columnEdgeXs, rowEdgeYs];
	const gripEdges = calcTableGripEdges(trackEdges, borderOutset);
	// The coordinate the whole strip of grips is centred on: just outside the
	// border of the edge the tracks start from.
	const [crossEdge] = calcTableGripEdges(crossEdges, borderOutset);
	const lead = crossEdge - GRIP_OFFSET;
	const toWorld = (across: number, along: number): Point =>
		axis === "row"
			? calcAffineTransformedPoint(
					across,
					along,
					scaleX,
					scaleY,
					radians,
					cx,
					cy,
				)
			: calcAffineTransformedPoint(
					along,
					across,
					scaleX,
					scaleY,
					radians,
					cx,
					cy,
				);

	return (
		<>
			{trackEdges.slice(0, -1).map((trackStart, index) => {
				const trackEnd = trackEdges[index + 1];
				return (
					<TableTrackGrip
						key={`${axis}-${index}`}
						from={toWorld(lead, gripEdges[index])}
						to={toWorld(lead, gripEdges[index + 1])}
						labelPoint={toWorld(lead, (trackStart + trackEnd) / 2)}
						objectId={id}
						action={`${action}:${tableTrackPartId(index)}`}
						label={formatTableTrackLabel(axis, index)}
						selected={selectedIndices.has(index)}
					/>
				);
			})}
		</>
	);
};
