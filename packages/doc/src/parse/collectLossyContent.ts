import { formatDetailLine } from "./formatDetailLine";
import { isLostOnSave } from "../model/types/SemanticDiagnostic";
import type { SemanticDiagnostic } from "../model/types/SemanticDiagnostic";

/** Content of an opened document that saving it drops or rewrites. */
export type LossyContent = {
	/** How many pieces of content there are; 0 when a save loses nothing. */
	count: number;
	/**
	 * One line per piece, `path: message` in the parser's own English, in the order
	 * the parser reported them. Fewer than {@link count} when the list was cut.
	 */
	details: readonly string[];
};

const formatLine = ({ path, message }: SemanticDiagnostic): string => {
	// A path spells out unknown key names, which a file may make any length and which
	// the parser repeats in one path after another.
	return formatDetailLine(path === "" ? message : `${path}: ${message}`);
};

/**
 * Lists what saving a just-parsed document would drop or rewrite, for a host that
 * says so before it writes the file.
 *
 * @param warnings - The `ok.warnings` of the parse. Those about content that is
 *   written back as it was ({@link SemanticDiagnostic.keptOnSave}) are not counted
 * @param maxDetailLines - Most lines the host shows, an integer of 1 or more. With
 *   more pieces than that, `details` holds one line fewer, which leaves the host the
 *   last line to say how many are not listed (`count - details.length`)
 * @returns `count` 0 and no `details` when a save loses nothing. Each line is
 *   as {@link formatDetailLine} leaves it
 */
export const collectLossyContent = (
	warnings: readonly SemanticDiagnostic[],
	maxDetailLines: number,
): LossyContent => {
	const lost = warnings.filter(isLostOnSave);
	const listed =
		lost.length > maxDetailLines ? lost.slice(0, maxDetailLines - 1) : lost;
	return { count: lost.length, details: listed.map(formatLine) };
};
