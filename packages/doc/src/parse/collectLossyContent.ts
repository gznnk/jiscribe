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

/**
 * Longest line kept, in UTF-16 units. A path spells out unknown key names, which a
 * file may make any length and which the parser repeats in one path after another.
 */
const MAX_LINE_LENGTH = 300;

const cutLine = (line: string): string => {
	if (line.length <= MAX_LINE_LENGTH) {
		return line;
	}
	// Joined anew from its characters: a bare slice keeps the whole line it was cut
	// from in memory for as long as it lives.
	const characters = Array.from(line.slice(0, MAX_LINE_LENGTH - 1));
	if (/^[\uD800-\uDBFF]$/.test(characters[characters.length - 1])) {
		characters.pop();
	}
	return `${characters.join("")}…`;
};

const formatLine = ({ path, message }: SemanticDiagnostic): string => {
	const line = path === "" ? message : `${path}: ${message}`;
	return cutLine(line).replace(/[\r\n]+/g, " ");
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
 * @returns `count` 0 and no `details` when a save loses nothing. A line is at most
 *   300 characters, a longer one ending in "…", and holds no line break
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
