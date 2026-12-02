import { DocOperationError } from "./errors";
import { rejectFlowDecidedFields } from "./utils/flowMembers";
import { requireObject } from "./utils/objectAccess";
import type { CanvasDoc } from "../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../model/objects/base/ObjectDoc";
import { isSemanticError } from "../model/types/SemanticDiagnostic";
import type { SemanticDiagnostic } from "../model/types/SemanticDiagnostic";
import { validateDocKeys } from "../parse/validateDocKeys";
import type { DocDefinitions } from "../plugin/DocDefinitions";
import type { ObjectDocValidatorRegistry } from "../registries/ObjectDocValidatorRegistry";
import { validateMetaFields } from "../validators/fieldGroups/validateMetaFields";

/**
 * Swap one object for a whole new doc of the same id and type, refusing anything the
 * parser would not keep as written: a value the type's `validateDoc` rejects, a malformed
 * `meta`, and a name the type does not hold (which the parser would only warn about and
 * then drop on the next save, so here it is an error instead).
 *
 * @param doc - Mutated in place, and only once every check has passed
 * @param id - The object to replace; group children are reached too
 * @param replacement - The new doc. Copied before it goes in, so the caller keeps no
 *   handle on the document's own object. References to other objects (a connector's
 *   endpoints) are not checked against the document
 * @param validatorRegistry - Built from `definitions`
 * @param definitions - Type table deciding which objects' children the lookup descends into
 * @throws {@link DocOperationError} for a missing id, a replacement whose id or type
 *   differs, an object holding children (ObjectFeatures.children; they carry ids of their
 *   own), a replacement changing a field a flow decides for the object (its place in the
 *   flow; rejectFlowDecidedFields), a type the definitions do not know, or any diagnostic
 *   the checks above raise
 */
export const replaceObject = (
	doc: CanvasDoc,
	id: string,
	replacement: ObjectDoc,
	validatorRegistry: ObjectDocValidatorRegistry,
	definitions: DocDefinitions,
): void => {
	const { object, siblings, index } = requireObject(doc, id, definitions);
	if (replacement.id !== id) {
		throw new DocOperationError(
			`cannot replace "${id}" with an object whose id is "${replacement.id}": the id stays as it is`,
		);
	}
	if (replacement.type !== object.type) {
		throw new DocOperationError(
			`cannot replace "${id}" with an object of type "${replacement.type}": it is a "${object.type}", and the type stays as it is`,
		);
	}
	if (validatorRegistry.holdsChildren(object.type)) {
		throw new DocOperationError(
			`cannot replace ${object.type} "${id}" wholesale: its children carry ids of their own, so edit them through the ops by those ids`,
		);
	}
	const replacementRecord = replacement as ObjectDoc & Record<string, unknown>;
	rejectFlowDecidedFields(
		doc,
		object,
		[...new Set([...Object.keys(object), ...Object.keys(replacement)])].filter(
			(name) =>
				JSON.stringify(object[name]) !==
				JSON.stringify(replacementRecord[name]),
		),
		definitions,
	);
	const keyDeclaration = validatorRegistry.getKeyDeclaration(object.type);
	if (keyDeclaration === undefined) {
		throw new DocOperationError(
			`object "${id}" has type "${object.type}", which is not registered`,
		);
	}

	const candidate = structuredClone(replacement) as ObjectDoc &
		Record<string, unknown>;
	const typeDiagnostics = validatorRegistry.validate(
		object.type,
		candidate,
		id,
	);
	const problems: SemanticDiagnostic[] = [
		...typeDiagnostics.filter(isSemanticError),
		...validateMetaFields(candidate.meta, `${id}.meta`).filter(isSemanticError),
		// Every key diagnostic counts, the unknown-name warnings included
		...validateDocKeys(candidate, id, keyDeclaration, typeDiagnostics),
	];
	if (problems.length > 0) {
		throw new DocOperationError(
			`cannot replace "${id}": ${problems
				.map((problem) => `${problem.path} ${problem.message}`)
				.join("; ")}`,
		);
	}

	siblings[index] = candidate;
};
