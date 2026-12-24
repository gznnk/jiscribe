import { isPoly } from "@jiscribe/doc";
import type { ObjectFeatures } from "@jiscribe/doc";
import { calcPolyBoundingBox } from "@jiscribe/geometry";
import type { TransformedFrame } from "@jiscribe/geometry";
import { memo } from "react";

import {
	UndrawnObjectFace,
	UndrawnObjectGlyph,
} from "./UndrawnObjectMarkStyled";
import { WARNING_GLYPH_SIZE, WarningGlyph } from "./WarningGlyph";
import { readTransformedFrame } from "../../../states/objects/utils/readTransformedFrame";
import { readCachedPolyBoundsPoints } from "../../../states/utils/readCachedPolyBoundsPoints";
import { createSvgTransform } from "../../objects/utils/createSvgTransform";

/** The box the mark covers. No flips: it looks the same flipped. */
type MarkBox = Pick<
	TransformedFrame,
	"cx" | "cy" | "width" | "height" | "rotation"
>;

const readPolyBox = (
	objectState: object & { features?: ObjectFeatures },
): MarkBox | null => {
	if (!isPoly(objectState)) {
		return null;
	}
	const bounds = calcPolyBoundingBox(readCachedPolyBoundsPoints(objectState));
	return (
		bounds && {
			cx: (bounds.left + bounds.right) / 2,
			cy: (bounds.top + bounds.bottom) / 2,
			width: bounds.right - bounds.left,
			height: bounds.bottom - bounds.top,
			rotation: 0,
		}
	);
};

/**
 * The box of a state whose own drawing threw, so read without trusting it: null
 * when it holds no box, or one that is no finite place on the canvas.
 */
const readMarkBox = (objectState: object): MarkBox | null => {
	const box = readTransformedFrame(objectState) ?? readPolyBox(objectState);
	return box !== null &&
		[box.cx, box.cy, box.width, box.height, box.rotation].every(Number.isFinite)
		? box
		: null;
};

type UndrawnObjectMarkProps = {
	/** The object the mark stands for: a press on the mark is a press on it. */
	objectId: string;
	/** The state whose drawing threw. */
	objectState: object;
};

/**
 * Stands in the drawing for an object that could not be drawn: a dashed frame over
 * its box with a warning triangle in it, as an image whose file cannot be had keeps
 * its place (`Image`). Drawn in an exported image too, where nothing else says that
 * the object is missing. What went wrong is in the canvas's own notice
 * (useDrawFailureNotice).
 *
 * A side shorter than the triangle is drawn as long as it, about the same center,
 * so a flat line is still seen and pressed. Draws nothing for a state that holds no
 * readable box, and must itself never throw: nothing above ObjectRenderBoundary
 * keeps an exception from the canvas.
 */
const UndrawnObjectMarkComponent: React.FC<UndrawnObjectMarkProps> = ({
	objectId,
	objectState,
}) => {
	const box = readMarkBox(objectState);
	if (box === null) {
		return null;
	}
	const width = Math.max(box.width, WARNING_GLYPH_SIZE);
	const height = Math.max(box.height, WARNING_GLYPH_SIZE);
	const halfGlyph = WARNING_GLYPH_SIZE / 2;
	return (
		<g
			data-undrawn-object=""
			transform={createSvgTransform(1, 1, box.rotation, box.cx, box.cy)}
		>
			<UndrawnObjectFace
				data-kind="object"
				data-id={objectId}
				x={-width / 2}
				y={-height / 2}
				width={width}
				height={height}
			/>
			<UndrawnObjectGlyph transform={`translate(${-halfGlyph} ${-halfGlyph})`}>
				<WarningGlyph />
			</UndrawnObjectGlyph>
		</g>
	);
};

export const UndrawnObjectMark = memo(UndrawnObjectMarkComponent);
