import { findTextRunStyleProblem, isAutoColor } from "@jiscribe/doc";

import type { PageMarkName } from "./PageMarkName";

/** The marks whose value has to be a color to the browser as well as to the parser. */
const COLOR_MARK_NAMES: ReadonlySet<PageMarkName> = new Set<PageMarkName>([
	"fontColor",
	"highlight",
]);

/**
 * Whether a value that came from outside may be written to a file as the mark's.
 *
 * @param isColor - `isCssColor`, which only a browser can answer
 */
export const isPageMarkValue = (
	markName: PageMarkName,
	value: unknown,
	isColor: (value: unknown) => boolean,
): boolean =>
	// To findTextRunStyleProblem a null is a mark taken off, which is no problem.
	value !== null &&
	value !== undefined &&
	findTextRunStyleProblem({ [markName]: value }) === null &&
	(!COLOR_MARK_NAMES.has(markName) || isAutoColor(value) || isColor(value));
