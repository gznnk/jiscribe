import { memo } from "react";

type LeaveCanvasIconProps = {
	width?: number;
	height?: number;
};

/**
 * Icon of the way out of a canvas object: a straight arrow going left out of a
 * frame that is open on that side. The frame spans the box SidebarIcon's does,
 * and its head-on arrow keeps it apart from {@link UndoIcon} beside it, whose
 * arrow curls back.
 *
 * Drawn at 24px with whole-number coordinates, for the reason {@link UndoIcon}
 * gives.
 */
const LeaveCanvasIconComponent: React.FC<LeaveCanvasIconProps> = ({
	width = 24,
	height = 24,
}) => {
	return (
		<svg
			width={width}
			height={height}
			viewBox="0 0 24 24"
			xmlns="http://www.w3.org/2000/svg"
			fill="none"
		>
			{/* One path for the reason UndoIcon gives. */}
			<path
				d="M10 4h9a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-9M15 12H3M7 8l-4 4 4 4"
				stroke="currentColor"
				strokeWidth="2"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
		</svg>
	);
};

export const LeaveCanvasIcon = memo(LeaveCanvasIconComponent);
