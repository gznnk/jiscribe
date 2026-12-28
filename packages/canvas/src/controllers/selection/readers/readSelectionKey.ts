import type { CanvasSelection } from "../CanvasSelection";

/**
 * The selection as a string, equal for two selections naming the same objects and
 * the same parts in the same order, whichever references hold them.
 *
 * @param selection - Read by content only: the ids of `objectIds`, and the kind and
 *   both ends of every range of `part`
 * @returns An opaque key, fit for comparing and as a React `key`; not to be parsed
 */
export const readSelectionKey = (selection: CanvasSelection): string => {
	const { objectIds, part } = selection;
	return JSON.stringify([
		objectIds,
		part === null
			? null
			: [
					part.kind,
					part.ranges.map(({ anchorId, focusId }) => [anchorId, focusId]),
				],
	]);
};
