import type { SelectionControlProps } from "@jiscribe/canvas-sdk";
import {
	canvasThemeCssVars as theme,
	SELECTION_OUTLINE_WIDTH,
} from "@jiscribe/canvas-sdk";
import { convertFrameToRect } from "@jiscribe/geometry";
import { memo } from "react";

import { GRIP_REACH } from "./tableGripMetrics";
import { TableGripCell, TableGripHitArea } from "./TableGripStyled";
import { readCachedTableLayout } from "../../layout/readCachedTableLayout";
import type { TableState } from "../../state/TableState";

/**
 * The grip in the corner where the row and column headings meet, as a
 * spreadsheet's select-all corner: clicking it picks every cell
 * (handleTableCornerGrip). An empty heading cell the grips' reach square,
 * placed from the layout like the grips (TableTrackGrips).
 *
 * Never drawn selected: what it picks is the cells, and their outlines already
 * show it. Its border is closed on all four sides; the two it shares with the
 * first row's and the first column's grips fall on their borders.
 */
const TableCornerGripControlComponent: React.FC<
	SelectionControlProps<TableState>
> = ({ object, action }) => {
	const { id, cx, cy } = object;
	const { columnEdgeXs, rowEdgeYs } = readCachedTableLayout(object);
	const { x, y, width, height } = convertFrameToRect({
		cx: cx + columnEdgeXs[0] - GRIP_REACH / 2,
		cy: cy + rowEdgeYs[0] - GRIP_REACH / 2,
		width: GRIP_REACH,
		height: GRIP_REACH,
	});

	return (
		<>
			<TableGripCell
				x={x}
				y={y}
				width={width}
				height={height}
				strokeWidth={SELECTION_OUTLINE_WIDTH}
				style={{ fill: theme.surface, stroke: theme.borderSubtle }}
			/>
			<TableGripHitArea
				x={x}
				y={y}
				width={width}
				height={height}
				data-kind="control"
				data-id={id}
				data-action={action}
			/>
		</>
	);
};

export const TableCornerGripControl = memo(TableCornerGripControlComponent);
