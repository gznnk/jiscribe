import type { SemanticDiagnostic } from "../../model/types/SemanticDiagnostic";

/**
 * The refusal of a style whose values a document could not hold, in the terms of the
 * fields the caller passed: `field: what it must be`, one per problem.
 *
 * @param diagnostics - What a group's validator reported for the style, checked under
 *   an empty path so that each diagnostic's path is the field's own name
 */
export const describeFieldProblems = (
	diagnostics: readonly SemanticDiagnostic[],
): string =>
	// Paths are built as `${path}.${name}`, so the leading dot is what is left of
	// the empty prefix.
	diagnostics
		.map(({ path, message }) => `${path.replace(/^\./, "")}: ${message}`)
		.join("; ");
