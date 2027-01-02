import type { SelectionControlProps } from "@jiscribe/canvas-sdk";
import { getResizeCursorForRotation } from "@jiscribe/canvas-sdk";
import {
	calcAffineTransformedPoint,
	degreesToRadians,
} from "@jiscribe/geometry";
import { memo } from "react";

import { readCachedTableLayout } from "../../layout/readCachedTableLayout";
import type { TableState } from "../../state/TableState";
import { TableBoundaryStrip } from "../shared/TableBoundaryStrip";

/**
 * Handles for the boundaries between columns: one strip per vertical rule,
 * running the full height of the table. The strip's `data-action` appends the
 * boundary index, which is how one registration covers every boundary
 * (handleTableColumnBoundary reads it back).
 *
 * The inner rules alone get a strip. The table's left and right edges are its own
 * silhouette, not a boundary between two columns: the transform frame resizes the
 * whole table there, and the trailing one also carries TableTrailingEdgeControl.
 *
 * The edges come from the layout rather than from the state's box so the strips
 * sit on the rules even on the render before the content resizer has written the
 * derived size back — the same reason the drawing reads it (Table).
 */
const TableColumnBoundaryControlComponent: React.FC<
	SelectionControlProps<TableState>
> = ({ object, zoom, action }) => {
	const { id, cx, cy, rotation, scaleX, scaleY } = object;
	const { columnEdgeXs, rowEdgeYs } = readCachedTableLayout(object);
	const radians = degreesToRadians(rotation);
	const top = rowEdgeYs[0];
	const bottom = rowEdgeYs[rowEdgeYs.length - 1];

	return (
		<>
			{columnEdgeXs.slice(1, -1).map((x, boundaryIndex) => (
				<TableBoundaryStrip
					key={`column-${boundaryIndex}`}
					from={calcAffineTransformedPoint(
						x,
						top,
						scaleX,
						scaleY,
						radians,
						cx,
						cy,
					)}
					to={calcAffineTransformedPoint(
						x,
						bottom,
						scaleX,
						scaleY,
						radians,
						cx,
						cy,
					)}
					zoom={zoom}
					objectId={id}
					action={`${action}:${boundaryIndex}`}
					cursor={getResizeCursorForRotation(0, rotation, scaleX, scaleY)}
				/>
			))}
		</>
	);
};

export const TableColumnBoundaryControl = memo(
	TableColumnBoundaryControlComponent,
);
