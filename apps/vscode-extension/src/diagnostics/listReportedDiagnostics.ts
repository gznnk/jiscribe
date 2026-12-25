import type { CanvasParseResult, SemanticDiagnostic } from "@jiscribe/doc";

/**
 * What the Problems panel is told about a parsed file: only what VSCode's JSON
 * language service cannot say from the schema, which would otherwise show twice.
 *
 * @param result - The parse of the file's text. A syntax error yields nothing, being
 *   the JSON language service's to report; so does an internal error, which holds no
 *   diagnostic
 * @returns The errors that keep the file from opening, or the warnings about content
 *   the next save drops from one that opens
 */
export const listReportedDiagnostics = (
	result: CanvasParseResult,
): SemanticDiagnostic[] => {
	switch (result.kind) {
		case "ok":
			return result.warnings.filter((warning) => warning.beyondSchema);
		case "structure-error":
			return result.diagnostics.filter((diagnostic) => diagnostic.beyondSchema);
		case "semantic-error":
			return result.diagnostics;
		case "syntax-error":
		case "internal-error":
			return [];
	}
};
