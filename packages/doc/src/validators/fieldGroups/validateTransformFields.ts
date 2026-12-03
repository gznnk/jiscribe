import type { TransformMode } from "../../model/objects/types/TransformMode";
import type { SemanticDiagnostic } from "../../model/types/SemanticDiagnostic";
import { validateRequiredNumber } from "../fields/fieldValidators";

/**
 * Validate optional transform fields: `rotation` (number), `flipX`/`flipY`/`lockAspectRatio` (boolean).
 * For an `"identity"` type only `lockAspectRatio` is checked: the other three are not
 * among its names, so the parser reports them as unknown and drops them, whatever they hold.
 */
export function validateTransformFields(
	o: Record<string, unknown>,
	path: string,
	mode: TransformMode = "free",
): SemanticDiagnostic[] {
	const errors: SemanticDiagnostic[] = [];
	if (mode === "free") {
		errors.push(...validateTurnAndFlipFields(o, path));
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

/** `rotation` (number) and `flipX` / `flipY` (boolean), the fields a `"free"` type turns and flips by. */
function validateTurnAndFlipFields(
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
	return errors;
}
