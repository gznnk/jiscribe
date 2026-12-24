import { memo } from "react";

type EnterCanvasIconProps = {
	width?: number;
	height?: number;
	title?: string;
};

/**
 * Icon of the way into a canvas object: {@link LeaveCanvasIcon}'s frame with the
 * arrow turned round, going in.
 */
const EnterCanvasIconComponent: React.FC<EnterCanvasIconProps> = ({
	width = 24,
	height = 24,
	title,
}) => (
	<svg
		width={width}
		height={height}
		viewBox="0 0 24 24"
		xmlns="http://www.w3.org/2000/svg"
		fill="none"
	>
		{title !== undefined && <title>{title}</title>}
		{/* One path for the reason UndoIcon gives. */}
		<path
			d="M10 4h9a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-9M3 12h12M11 8l4 4-4 4"
			stroke="currentColor"
			strokeWidth="2"
			strokeLinecap="round"
			strokeLinejoin="round"
		/>
	</svg>
);

export const EnterCanvasIcon = memo(EnterCanvasIconComponent);
