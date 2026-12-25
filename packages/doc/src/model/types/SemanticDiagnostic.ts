/**
 * A single semantic validation diagnostic: a JSON path, a human-readable message,
 * how severe it is, and optional flags marking rules the JSON schema cannot detect,
 * content the parser removes, and content it only reports.
 */
export type SemanticDiagnostic = {
	path: string;
	message: string;
	id?: string;
	/**
	 * Indicates a validator-only structural rule that a JSON schema cannot detect.
	 * (Something the schema cannot faithfully express, or that is deliberately left out
	 * of the schema to avoid duplication.)
	 *
	 * Examples: cross-field invariants such as the connector's "both endpoints free
	 * forbidden" rule, or sanitization (allow-list) checks like `isCssSafeValue`.
	 *
	 * Consumers that delegate structural validation to a JSON schema (the VSCode
	 * extension's DiagnosticProvider) must display diagnostics with this flag set
	 * without suppressing them: the schema cannot detect them, so ignoring them would
	 * lead to a state where "the file won't open yet no error is shown".
	 * When omitted (undefined), the diagnostic is treated as a structural error that
	 * the schema can also detect.
	 */
	beyondSchema?: boolean;
	/**
	 * A warning does not stop the document from loading: the parser carries it
	 * in `ok.warnings` instead of rejecting the document, so a caller that
	 * treats "any diagnostic" as a refusal has to filter with
	 * {@link isSemanticError} first.
	 */
	severity: "error" | "warning";
	/**
	 * Set on an unknown-key warning: the segments from the validated object down
	 * to the key the parser removes from the document (`["zzUnknown"]` for a key
	 * sitting on the object itself, `["text", 0, "zz"]` for one inside a run).
	 * Structured rather than parsed back out of {@link path}, the key being any
	 * string a file may hold — `"a.b"` and `"x[0]"` included.
	 */
	unknownKeyPath?: readonly (string | number)[];
	/**
	 * Set on a warning about content that a save writes back as it was: an object
	 * of a type this build does not know, held in place by its id. Omitted on every
	 * other warning, whose content a save drops or rewrites
	 * ({@link collectLossyContent}).
	 */
	keptOnSave?: true;
};

/**
 * Whether a diagnostic is one that stops the document from loading, as opposed to
 * a warning about content this build does not know or no longer writes that way. The
 * single question every boundary that refuses on "any diagnostic" asks, so a warning
 * reaching a list of diagnostics cannot turn into a refusal somewhere that never
 * looked at severity.
 *
 * @param diagnostic - Any diagnostic a validator returned
 * @returns True for an error, false for a warning
 */
export const isSemanticError = (diagnostic: SemanticDiagnostic): boolean =>
	diagnostic.severity === "error";

/**
 * Whether a diagnostic reports content this build does not know or no longer
 * writes that way, rather than a reason to refuse the document; the complement of
 * {@link isSemanticError}. Not all of that content is lost on save: see
 * {@link SemanticDiagnostic.keptOnSave}.
 *
 * @param diagnostic - Any diagnostic a validator returned
 */
export const isSemanticWarning = (diagnostic: SemanticDiagnostic): boolean =>
	diagnostic.severity === "warning";

/**
 * Whether saving the document drops or rewrites the content a diagnostic reports.
 *
 * @param diagnostic - Any diagnostic a validator returned; an error answers false,
 *   since a document with one does not open and so is never saved
 */
export const isLostOnSave = (diagnostic: SemanticDiagnostic): boolean =>
	isSemanticWarning(diagnostic) && diagnostic.keptOnSave !== true;
