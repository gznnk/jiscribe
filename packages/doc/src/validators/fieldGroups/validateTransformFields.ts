import type { TransformFeatures } from "../../model/objects/types/TransformFeatures";
import type { SemanticDiagnostic } from "../../model/types/SemanticDiagnostic";
import { validateRequiredNumber } from "../fields/fieldValidators";

/**
 * Validate optional transform fields, per flag the type declares: `rotation` (number)
 * and `flipX`/`flipY` (boolean) for `turnAndFlip`, `lockAspectRatio` (boolean) for
 * `aspectLock`. A field of a flag left undeclared is not among the type's names, so
 * the parser reports it as unknown and drops it, whatever it holds.
 */
export function validateTransformFields(
	o: Record<string, unknown>,
	path: string,
	features: TransformFeatures,
): SemanticDiagnostic[] {
	const errors: SemanticDiagnostic[] = features.turnAndFlip
		? validateTurnAndFlipFields(o, path)
		: [];
	if (
		features.aspectLock &&
		"lockAspectRatio" in o &&
		typeof o.lockAspectRatio !== "boolean"
	) {
		errors.push({
			path: `${path}.lockAspectRatio`,
			message: "must be a boolean",
			severity: "error",
		});
	}
	return errors;
}

/** `rotation` (number) and `flipX` / `flipY` (boolean), the fields a `turnAndFlip` type turns and flips by. */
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
