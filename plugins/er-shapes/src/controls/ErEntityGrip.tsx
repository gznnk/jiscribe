import {
	darkCanvasTheme,
	canvasThemeCssVars as theme,
} from "@jiscribe/canvas-sdk";
import type { Point } from "@jiscribe/geometry";
import { memo } from "react";

import { calcSegmentPlacement } from "./calcSegmentPlacement";
import { ErEntityGripBar, ErEntityGripHitArea } from "./ErEntityGripStyled";

/**
 * How thick a grip's bar is drawn, in world units, so it grows and shrinks with
 * the entity it lines at any zoom.
 */
const GRIP_THICKNESS = 6;

/** Width of the bar's outline, in world units like the bar; it straddles the bar's edge. */
const GRIP_STROKE_WIDTH = 1;

/**
 * Clear space between the entity's edge and the bar's edge (its outline runs
 * half its width into it), in world units; the
 * pressable band runs as far again past the bar's outer side, so the bar sits
 * in the middle of what is pressed.
 */
const GRIP_GAP = 5;

/**
 * How far a bar stops short of each end of the row or lane it stands for, in
 * world units, which is what parts it from its neighbours.
 */
const GRIP_END_INSET = 2;

/** Distance from the entity's edge to the grip's centre line, in world units. */
export const GRIP_OFFSET = GRIP_GAP + GRIP_THICKNESS / 2;

/**
 * Distance from the entity's edge to the outer side of the grips' pressable
 * band, in world units; the band starts at the edge, so this is its thickness.
 */
export const GRIP_REACH = GRIP_OFFSET * 2;

/**
 * Radius of the canvas's connection-anchor dots, in screen px, read off the
 * built-in theme because a connection-anchors calculator is pure and is not
 * handed the host's; a host theme with a larger radius narrows the clearance
 * below.
 */
const CONNECTION_ANCHOR_RADIUS = darkCanvasTheme.handleDimensions.anchorRadius;

/** Clearance between a grip's pressable band's outer side and a connection-anchor dot's edge, in screen px. */
const CONNECTION_ANCHOR_CONTROL_CLEARANCE = 10;

/**
 * Distance from the entity's edge to a connection-anchor dot on an edge the
 * grips line (top and left), in screen px. The grips are sized in world units,
 * so how far they reach on screen is read at the zoom asked about.
 *
 * @param zoom - Canvas zoom (1 = 100%)
 * @returns The distance for the top midpoint and every column's left point (`col:<i>:left`)
 */
export const calcConnectionAnchorOffsetPastGrips = (zoom: number): number =>
	GRIP_REACH * zoom +
	CONNECTION_ANCHOR_RADIUS +
	CONNECTION_ANCHOR_CONTROL_CLEARANCE;

type ErEntityGripProps = {
	/** The grip's centre line's start, in world coordinates; already offset clear of the entity's edge. */
	from: Point;
	/** Its end, in world coordinates; swapping the two only turns the grip end for end. */
	to: Point;
	/** The entity the grip belongs to, as `data-id`. */
	objectId: string;
	/** The whole `data-action`, part id included, which is what routes the click to a row or a lane. */
	action: string;
	/** Whether this row or lane is among the picked parts; swaps the bar's fill and outline. */
	selected: boolean;
};

/**
 * One row's or one lane's grip: a thin rounded bar laid beside what it stands
 * for, clear of the entity's edge and a little shorter than the row or lane,
 * in the paints of the canvas's handles (SelectionControlPill): the handle fill
 * outlined in the accent, the two swapped while picked.
 * Clicking it picks that whole row or lane, and Shift or Ctrl / Meta grow or
 * trim a pick of several (createErEntityGripHandler).
 *
 * The drawn bar and the pressable region are separate elements. The bar takes
 * no pointer; an unpainted rect on top carries the control data attributes the
 * gesture layer routes on, and is larger than the bar: the full length of the
 * row or lane, so neighbours' regions abut with nothing dead between them, and
 * from the entity's edge out to GRIP_REACH. The grips are drawn under the
 * selection outline and under the core handles; so the left width handle takes
 * the press where it overlaps a row grip.
 */
const ErEntityGripComponent: React.FC<ErEntityGripProps> = ({
	from,
	to,
	objectId,
	action,
	selected,
}) => {
	const { transform, length } = calcSegmentPlacement(from, to);
	const barLength = Math.max(0, length - GRIP_END_INSET * 2);

	return (
		<g transform={transform}>
			<ErEntityGripBar
				x={-barLength / 2}
				y={-GRIP_THICKNESS / 2}
				width={barLength}
				height={GRIP_THICKNESS}
				rx={GRIP_THICKNESS / 2}
				strokeWidth={GRIP_STROKE_WIDTH}
				style={{
					fill: selected ? theme.handleAccent : theme.handleFill,
					stroke: selected ? theme.handleFill : theme.handleAccent,
				}}
			/>
			<ErEntityGripHitArea
				x={-length / 2}
				y={-GRIP_REACH / 2}
				width={length}
				height={GRIP_REACH}
				data-kind="control"
				data-id={objectId}
				data-action={action}
			/>
		</g>
	);
};

export const ErEntityGrip = memo(ErEntityGripComponent);
