import type { FrameShapeProps } from "@jiscribe/canvas-sdk";
import { ShapeBodyPath, createFrameObject } from "@jiscribe/canvas-sdk";
import type { Rect } from "@jiscribe/geometry";
import { useId } from "react";

import { buildOutsideSheetClipPath } from "./buildOutsideSheetClipPath";
import { calcMultiDocumentSheets } from "../../schema/multiDocument/calcMultiDocumentSheets";
import type { MultiDocumentState } from "../../state/multiDocument/MultiDocumentState";
import { buildDocumentPath } from "../Document/buildDocumentPath";

/** One document sheet of the stack, painted with the shape's own stroke and fill. */
const Sheet: React.FC<{ d: string; shape: FrameShapeProps }> = ({
	d,
	shape,
}) => (
	<ShapeBodyPath
		d={d}
		strokeColor={shape.strokeColor}
		strokeAlpha={shape.strokeAlpha}
		fillColor={shape.fillColor}
		fillAlpha={shape.fillAlpha}
		strokeWidth={shape.strokeWidth}
		strokeDasharray={shape.strokeDasharray}
	/>
);

/**
 * The three stacked document sheets, each clipped to the area outside the sheets
 * in front of it. Every sheet keeps its own outline, minus the stretches a sheet
 * in front covers — so a transparent or semi-transparent fill shows what is really
 * visible instead of all three outlines through one another.
 *
 * The transform sits on the wrapping group so the clip geometry and the sheet
 * paths share one coordinate system.
 */
const StackedSheets: React.FC<{
	state: MultiDocumentState;
	shape: FrameShapeProps;
}> = ({ state, shape }) => {
	// An SVG id is global to the page, and one object can be drawn on it more than
	// once at different sizes (in the frame of a canvas object, and opened), so the
	// clips are named per drawing rather than after the object. useId's delimiters are
	// not funcIRI-safe.
	const clipIdPrefix = `multiDocument-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
	const [backSheet, middleSheet, frontSheet] = calcMultiDocumentSheets(
		-state.width / 2,
		-state.height / 2,
		state.width,
		state.height,
	);
	const toPath = (sheet: Rect): string =>
		buildDocumentPath(sheet.x, sheet.y, sheet.width, sheet.height);
	const middlePath = toPath(middleSheet);
	const frontPath = toPath(frontSheet);
	const outsideMiddleId = `${clipIdPrefix}-outside-middle`;
	const outsideFrontId = `${clipIdPrefix}-outside-front`;

	return (
		<g data-kind="object" data-id={state.id}>
			<defs>
				<clipPath id={outsideFrontId}>
					<path
						d={buildOutsideSheetClipPath(frontPath, state.width, state.height)}
						clipRule="evenodd"
					/>
				</clipPath>
				<clipPath id={outsideMiddleId}>
					<path
						d={buildOutsideSheetClipPath(middlePath, state.width, state.height)}
						clipRule="evenodd"
					/>
				</clipPath>
			</defs>
			<g transform={shape.transform}>
				<g clipPath={`url(#${outsideFrontId})`}>
					<g clipPath={`url(#${outsideMiddleId})`}>
						<Sheet d={toPath(backSheet)} shape={shape} />
					</g>
					<Sheet d={middlePath} shape={shape} />
				</g>
				<Sheet d={frontPath} shape={shape} />
			</g>
		</g>
	);
};

/**
 * Renders a multi-document as {@link StackedSheets} (Frame-family shared logic
 * lives in createFrameObject; only the shape is swapped in).
 */
export const MultiDocument = createFrameObject<MultiDocumentState>(
	(state, shape) => <StackedSheets state={state} shape={shape} />,
);
