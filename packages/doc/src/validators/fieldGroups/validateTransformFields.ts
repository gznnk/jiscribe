import type { SemanticDiagnostic } from "../../model/types/SemanticDiagnostic";
import { validateRequiredNumber } from "../fields/fieldValidators";

/** Validate optional transform fields: `rotation` (number), `flipX`/`flipY`/`lockAspectRatio` (boolean). */
export function validateTransformFields(
	o: Record<string, unknown>,
	path: string,
): SemanticDiagnostic[] {
	// A written `rotation` is checked even when it is `undefined`, unlike the
	// optional fields validateOptionalNumber reads.
	const errors: SemanticDiagnostic[] =
		"rotation" in o ? validateRequiredNumber(o, path, "rotation") : [];
	if ("flipX" in o && typeof o.flipX !== "boolean") {
		errors.push({
			path: `${path}.flipX`,
			message: "must be a boolean",
			severity: "error",
		});
	}
	if ("flipY" in o && typeof o.flipY !== "boolean") {
		errors.push({
			path: `${path}.flipY`,
			message: "must be a boolean",
			severity: "error",
		});
	}
	if ("lockAspectRatio" in o && typeof o.lockAspectRatio !== "boolean") {
		errors.push({
			path: `${path}.lockAspectRatio`,
			message: "must be a boolean",
			severity: "error",
		});
	}
	return errors;
}
