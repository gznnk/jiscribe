import { useObjectShapeStyleDefaultsRegistry } from "@jiscribe/canvas-sdk";
import {
	calcAffineTransformedPoint,
	degreesToRadians,
} from "@jiscribe/geometry";
import type { Point } from "@jiscribe/geometry";

import { ErEntityGrip, GRIP_OFFSET } from "./ErEntityGrip";
import type { ErEntityState } from "../state/ErEntityState";

/** One grip of a strip: what it stands for and where along the edge it runs. */
export type ErEntityGripStripItem = {
	/** The part id the grip's click names, appended to the control's action. */
	partId: string;
	/** Where the grip starts along the edge, in the entity's local coordinates (a y for the left edge, an x for the top). */
	start: number;
	/** Where it ends, in the same coordinate. */
	end: number;
	/** Whether its part is among the picked ones. */
	selected: boolean;
};

type ErEntityGripStripProps = {
	/** The entity the grips stand beside; its transform is what they are placed through. */
	object: ErEntityState;
	/** Canvas zoom (1 = 100%); the grips stand off the border and are sized by it so they keep their place and size on screen. */
	zoom: number;
	/** The control's `data-action`; each grip appends its own part id to it. */
	action: string;
	/** Which edge the grips line: the left one heads the rows, the top one the lanes. */
	side: "left" | "top";
	/** The entity's edge on that side, in local coordinates: an x for the left edge, a y for the top. */
	edge: number;
	/** The grips, in the order they run along the edge. */
	items: readonly ErEntityGripStripItem[];
};

/**
 * A strip of grips laid along one edge of the entity: each is handed the full
 * length of what it stands for, so neighbours' pressable regions abut. They
 * stand off the outer side of the entity's border, which is centred on the edge
 * and grows on screen with the zoom, so a thick one never runs under them. The
 * outward offset is taken in the entity's local coordinates before the
 * transform, which puts the grips outside a rotated or flipped entity too.
 */
export const ErEntityGripStrip: React.FC<ErEntityGripStripProps> = ({
	object,
	zoom,
	action,
	side,
	edge,
	items,
}) => {
	const { id, cx, cy, rotation, scaleX, scaleY } = object;
	const radians = degreesToRadians(rotation);
	const { strokeWidth } =
		useObjectShapeStyleDefaultsRegistry().resolveShapeStyle(
			object.type,
			object,
		);
	const lead = edge - strokeWidth / 2 - GRIP_OFFSET / zoom;
	const toWorld = (across: number, along: number): Point =>
		side === "left"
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
			{items.map(({ partId, start, end, selected }) => (
				<ErEntityGrip
					key={partId}
					from={toWorld(lead, start)}
					to={toWorld(lead, end)}
					zoom={zoom}
					objectId={id}
					action={`${action}:${partId}`}
					selected={selected}
				/>
			))}
		</>
	);
};
