import type { SelectionControlProps } from "@jiscribe/canvas-sdk";
import {
	getResizeCursorForRotation,
	SelectionControlPill,
} from "@jiscribe/canvas-sdk";
import {
	calcAffineTransformedPoint,
	degreesToRadians,
} from "@jiscribe/geometry";
import { memo } from "react";

import { calcContainerHeaderHeight } from "../schema/calcContainerHeaderHeight";
import type { ContainerState } from "../state/ContainerState";

/**
 * Handle for dragging the container's header divider to change headerHeight.
 * Rendered as a horizontal pill at the divider midpoint.
 *
 * data-kind="control" + data-id=<objectId> + data-action={action}
 * (action comes from the selectionControls registration via SelectionControlsLayer).
 */
const ContainerHeaderHeightControlComponent: React.FC<
	SelectionControlProps<ContainerState>
> = ({ object, zoom, action }) => {
	const { id, cx, cy, height, rotation, scaleX, scaleY } = object;

	const headerHeight = calcContainerHeaderHeight(object);
	const radians = degreesToRadians(rotation);
	// Divider midpoint (local: x=0, y=header bottom edge) in world coordinates
	const handlePoint = calcAffineTransformedPoint(
		0,
		-height / 2 + headerHeight,
		scaleX,
		scaleY,
		radians,
		cx,
		cy,
	);

	return (
		<SelectionControlPill
			cx={handlePoint.x}
			cy={handlePoint.y}
			rotation={rotation}
			zoom={zoom}
			objectId={id}
			action={action}
			cursor={getResizeCursorForRotation(90, rotation, scaleX, scaleY)}
		/>
	);
};

export const ContainerHeaderHeightControl = memo(
	ContainerHeaderHeightControlComponent,
);
