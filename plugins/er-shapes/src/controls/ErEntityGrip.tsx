import {
	darkCanvasTheme,
	canvasThemeCssVars as theme,
} from "@jiscribe/canvas-sdk";
import type { Point } from "@jiscribe/geometry";

import { calcErEntityGripBarLength } from "./calcErEntityGripBarLength";
import { calcSegmentPlacement } from "./calcSegmentPlacement";
import { ErEntityGripBar, ErEntityGripHitArea } from "./ErEntityGripStyled";

/**
 * How thick a grip's bar is drawn, in screen px: the grips keep their size on
 * screen at any zoom, as the canvas's handles do.
 */
const GRIP_THICKNESS = 7;

/** Width of the bar's outline, in screen px; it straddles the bar's edge. */
const GRIP_STROKE_WIDTH = 1;

/**
 * Clear space between the outer side of the entity's border and the bar's edge (its outline runs
 * half its width into it), in screen px; the pressable band runs as far again
 * past the bar's outer side, so the bar sits in the middle of what is pressed.
 */
const GRIP_GAP = 5;

/** Distance from the outer side of the entity's border to the grip's centre line, in screen px. */
export const GRIP_OFFSET = GRIP_GAP + GRIP_THICKNESS / 2;

/**
 * Distance from the outer side of the entity's border to the outer side of the
 * grips' pressable band, in screen px; the band starts at the border, so this is
 * its thickness.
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
 * Distance from the outer side of the entity's border to a connection-anchor
 * dot (ConnectionAnchorSpec.offset, which is measured from there) on an edge the
 * grips line (the top midpoint and every column's left point), in screen px;
 * the same at any zoom, the grips being sized on screen.
 */
export const CONNECTION_ANCHOR_OFFSET_PAST_GRIPS =
	GRIP_REACH + CONNECTION_ANCHOR_RADIUS + CONNECTION_ANCHOR_CONTROL_CLEARANCE;

type ErEntityGripProps = {
	/** The grip's centre line's start, in world coordinates; already offset clear of the entity's border. */
	from: Point;
	/** Its end, in world coordinates; swapping the two only turns the grip end for end. */
	to: Point;
	/** Canvas zoom (1 = 100%), which every size the grip draws or takes presses on is divided by, except its length along the row or lane. */
	zoom: number;
	/** The entity the grip belongs to, as `data-id`. */
	objectId: string;
	/** The whole `data-action`, part id included, which is what routes the click to a row or a lane. */
	action: string;
	/** Whether this row or lane is among the picked parts; swaps the bar's fill and outline. */
	selected: boolean;
};

/**
 * One row's or one lane's grip: a thin rounded bar laid beside what it stands
 * for, clear of the entity's border and a little shorter than the row or lane,
 * in the paints of the canvas's handles (SelectionControlPill): the handle fill
 * outlined in the accent, the two swapped while picked.
 * Clicking it picks that whole row or lane, and Shift or Ctrl / Meta grow or
 * trim a pick of several (createErEntityGripHandler).
 *
 * The drawn bar and the pressable region are separate elements. The bar takes
 * no pointer; an unpainted rect on top carries the control data attributes the
 * gesture layer routes on, and is larger than the bar: the full length of the
 * row or lane, so neighbours' regions abut with nothing dead between them, and
 * from the border's outer side out to GRIP_REACH on screen. The grips are drawn over the
 * selection outline and under the core handles; so the left width handle takes
 * the press where it overlaps a row grip.
 */
export const ErEntityGrip: React.FC<ErEntityGripProps> = ({
	from,
	to,
	zoom,
	objectId,
	action,
	selected,
}) => {
	const { transform, length } = calcSegmentPlacement(from, to);
	const thickness = GRIP_THICKNESS / zoom;
	const reach = GRIP_REACH / zoom;
	const barLength = calcErEntityGripBarLength(length, zoom);

	return (
		<g transform={transform}>
			<ErEntityGripBar
				x={-barLength / 2}
				y={-thickness / 2}
				width={barLength}
				height={thickness}
				rx={thickness / 2}
				strokeWidth={GRIP_STROKE_WIDTH / zoom}
				style={{
					fill: selected ? theme.handleAccent : theme.handleFill,
					stroke: selected ? theme.handleFill : theme.handleAccent,
				}}
			/>
			<ErEntityGripHitArea
				x={-length / 2}
				y={-reach / 2}
				width={length}
				height={reach}
				data-kind="control"
				data-id={objectId}
				data-action={action}
			/>
		</g>
	);
};
