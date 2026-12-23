import { isSemanticWarning, type SemanticDiagnostic } from "@jiscribe/doc";

/**
 * How the Problems panel marks a diagnostic: as an error where it keeps the file
 * from opening, as a warning where the file opens and only loses what it names.
 *
 * @param diagnostic - One of those listReportedDiagnostics returns
 * @returns The name of the member of `vscode.DiagnosticSeverity`, a value of which
 *   only code running in VSCode can name
 */
export const resolveReportedSeverity = (
	diagnostic: SemanticDiagnostic,
): "Error" | "Warning" => (isSemanticWarning(diagnostic) ? "Warning" : "Error");
