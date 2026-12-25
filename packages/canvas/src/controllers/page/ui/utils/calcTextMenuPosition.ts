import type { BoundingBox, Point } from "@jiscribe/geometry";

/** From the menu to the text, to the edges of the frame and to the pills, in px. */
const GAP = 8;

type CalcTextMenuPositionParams = {
	/** What is selected of the first and of the last line with selected letters. */
	lines: { first: BoundingBox; last: BoundingBox };
	/** What the page is seen through, without its scroll bar. */
	frame: BoundingBox;
	menuSize: { width: number; height: number };
	/** What else floats over the page (the pills). */
	obstacles: readonly BoundingBox[];
};

const isOverlapping = (a: BoundingBox, b: BoundingBox): boolean =>
	a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/**
 * Finds the place of the menu over the selected text: above its first line, else below
 * its last, and where it would leave the frame or cover a pill in both, at the top of the
 * frame below the pills.
 *
 * @param params - All in one coordinate system
 * @returns The menu's top left corner in it
 */
export const calcTextMenuPosition = ({
	lines: { first, last },
	frame,
	menuSize: { width, height },
	obstacles,
}: CalcTextMenuPositionParams): Point => {
	const placeAt = (line: BoundingBox, y: number): Point => ({
		x: Math.max(
			frame.left + GAP,
			Math.min((line.left + line.right - width) / 2, frame.right - GAP - width),
		),
		y,
	});
	const isFree = ({ x, y }: Point): boolean =>
		y >= frame.top &&
		y + height <= frame.bottom &&
		!obstacles.some((obstacle) =>
			isOverlapping(obstacle, {
				left: x,
				top: y,
				right: x + width,
				bottom: y + height,
			}),
		);
	const above = placeAt(first, first.top - GAP - height);
	const below = placeAt(last, last.bottom + GAP);
	return (
		[above, below].find(isFree) ??
		placeAt(
			first,
			Math.max(frame.top, ...obstacles.map(({ bottom }) => bottom)) + GAP,
		)
	);
};
