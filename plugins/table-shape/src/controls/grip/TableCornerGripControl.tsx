import type { SelectionControlProps } from "@jiscribe/canvas-sdk";
import { canvasThemeCssVars as theme } from "@jiscribe/canvas-sdk";
import {
	calcAffineTransformedPoint,
	degreesToRadians,
} from "@jiscribe/geometry";
import { memo } from "react";

import { calcTableGripEdges } from "./calcTableGripEdges";
import { GRIP_BORDER_WIDTH, GRIP_REACH } from "./tableGripMetrics";
import { TableGripCell, TableGripHitArea } from "./TableGripStyled";
import { readCachedTableLayout } from "../../layout/readCachedTableLayout";
import { resolveTableStrokeWidth } from "../../layout/resolveTableStrokeWidth";
import type { TableState } from "../../state/TableState";
import { calcSegmentPlacement } from "../shared/calcSegmentPlacement";

/**
 * The grip in the corner where the row and column headings meet, as a
 * spreadsheet's select-all corner: clicking it picks every cell
 * (handleTableCornerGrip). An empty heading cell the grips' reach square,
 * placed from the layout in the table's local coordinates like the grips
 * (TableTrackGrips), so it follows a rotated or flipped table.
 *
 * Never drawn selected: what it picks is the cells, and their outlines already
 * show it. Its border is closed on all four sides; the two it shares with the
 * first row's and the first column's grips fall on their borders.
 */
const TableCornerGripControlComponent: React.FC<
	SelectionControlProps<TableState>
> = ({ object, action }) => {
	const { id, cx, cy, rotation, scaleX, scaleY } = object;
	const { columnEdgeXs, rowEdgeYs } = readCachedTableLayout(object);
	const radians = degreesToRadians(rotation);
	const borderOutset = resolveTableStrokeWidth(object) / 2;
	const [leftEdge] = calcTableGripEdges(columnEdgeXs, borderOutset);
	const [topEdge] = calcTableGripEdges(rowEdgeYs, borderOutset);
	const centreX = leftEdge - GRIP_REACH / 2;
	const centreY = topEdge - GRIP_REACH / 2;
	const { transform, length } = calcSegmentPlacement(
		calcAffineTransformedPoint(
			centreX - GRIP_REACH / 2,
			centreY,
			scaleX,
			scaleY,
			radians,
			cx,
			cy,
		),
		calcAffineTransformedPoint(
			centreX + GRIP_REACH / 2,
			centreY,
			scaleX,
			scaleY,
			radians,
			cx,
			cy,
		),
	);
	const thickness = GRIP_REACH;

	return (
		<g transform={transform}>
			<TableGripCell
				x={-length / 2}
				y={-thickness / 2}
				width={length}
				height={thickness}
				strokeWidth={GRIP_BORDER_WIDTH}
				style={{ fill: theme.surface, stroke: theme.borderSubtle }}
			/>
			<TableGripHitArea
				x={-length / 2}
				y={-thickness / 2}
				width={length}
				height={thickness}
				data-kind="control"
				data-id={id}
				data-action={action}
			/>
		</g>
	);
};

export const TableCornerGripControl = memo(TableCornerGripControlComponent);
