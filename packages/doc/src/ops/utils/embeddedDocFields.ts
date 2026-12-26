import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { SemanticDiagnostic } from "../../model/types/SemanticDiagnostic";
import { checkEmbeddedDoc } from "../../parse/checkEmbeddedDoc";
import type { ObjectDocValidatorRegistry } from "../../registries/ObjectDocValidatorRegistry";
import { DocOperationError } from "../errors";

/** The diagnostics of an embedded document, each named from the canvas's `doc` down. */
const describeEmbeddedDocDiagnostics = (
	diagnostics: readonly SemanticDiagnostic[],
): string =>
	diagnostics
		.map(({ path, message }) =>
			path === "" || path === "/" ? message : `doc.${path} ${message}`,
		)
		.join("; ");

/**
 * Check a value an op is about to store as a canvas's `doc`, the way the parser
 * checks one (checkEmbeddedDoc), and refuse anything it would not keep as given: an
 * error, and a warning too, since what a warning names is what the next save
 * would rewrite.
 *
 * @param value - The candidate document, as the caller handed it; not mutated
 * @param validatorRegistry - The type set the file is parsed with
 * @param usedElsewhereIds - Every id the file uses outside the canvas, the canvas's
 *   own included; an id of the candidate among them is an error
 * @param subject - How the refusal names the call (`cannot create "canvas"`)
 * @returns The checked copy, the caller's to store
 * @throws {@link DocOperationError} naming every diagnostic, its path read from
 *   the canvas's `doc` down
 */
export const requireStorableEmbeddedDoc = (
	value: unknown,
	validatorRegistry: ObjectDocValidatorRegistry,
	usedElsewhereIds: ReadonlySet<string>,
	subject: string,
): CanvasDoc => {
	const result = checkEmbeddedDoc(value, validatorRegistry, usedElsewhereIds);
	if (result.kind === "internal-error") {
		throw new DocOperationError(`${subject}: doc ${result.message}`);
	}
	if (result.kind !== "ok") {
		throw new DocOperationError(
			`${subject}: ${describeEmbeddedDocDiagnostics(result.diagnostics)}`,
		);
	}
	if (result.warnings.length > 0) {
		throw new DocOperationError(
			`${subject}: the next save would rewrite doc: ${describeEmbeddedDocDiagnostics(result.warnings)}`,
		);
	}
	return result.doc;
};
