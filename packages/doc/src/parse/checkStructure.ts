import {
	isArray,
	isCssSafeValue,
	isObject,
	isString,
} from "@jiscribe/basic-validators";

import type { DocumentPlace } from "./utils/documentPlace";
import { FILE_DOCUMENT_PLACE, joinDocumentPath } from "./utils/documentPlace";
import { validateDocKeys } from "./validateDocKeys";
import { CANVAS_DOC_KEYS } from "../model/canvas/CanvasDoc";
import { VIEW_DOC_KEYS, VIEW_PADDING_KEYS } from "../model/canvas/ViewDoc";
import type { SemanticDiagnostic } from "../model/types/SemanticDiagnostic";
import type { ObjectDocValidatorRegistry } from "../registries/ObjectDocValidatorRegistry";
import { validateViewDoc } from "../validators/canvas/validateViewDoc";
import { validateMetaFields } from "../validators/fieldGroups/validateMetaFields";

/**
 * Names accepted at the document root: the frame's own fields, plus the legacy
 * `connectors`, which has an error of its own below and so is not reported as an
 * unknown key as well.
 */
const CANVAS_DOC_KEY_SET: ReadonlySet<string> = new Set<string>([
	...CANVAS_DOC_KEYS,
	"connectors",
]);

const VIEW_DOC_KEY_SET: ReadonlySet<string> = new Set<string>(VIEW_DOC_KEYS);

const VIEW_PADDING_KEY_SET: ReadonlySet<string> = new Set<string>(
	VIEW_PADDING_KEYS,
);

/**
 * One field the document writes that its object's type does not hold, located as
 * a reference rather than as text: the key's own name may be anything a file
 * contains (`"a.b"`, `"x[0]"`), so a diagnostic path cannot be read back into a
 * position.
 */
export type UnknownKeyRemoval = {
	/**
	 * The object the key sits under, as it sits in the document being parsed: a
	 * validated object, or the document itself for a root or `view` key — the
	 * embedded one for a key of an embedded canvas's document.
	 */
	target: Record<string, unknown>;
	/** Segments from `target` down to the key, the `unknownKeyPath` of the warning that reported it. */
	keyPath: readonly (string | number)[];
};

/** What {@link checkStructure} found. */
export type StructureValidationResult = {
	/** Diagnostics of both severities, in document order. */
	diagnostics: SemanticDiagnostic[];
	/** What the unknown-key warnings among {@link diagnostics} ask the parser to remove. */
	unknownKeyRemovals: UnknownKeyRemoval[];
};

/** The error an embedded document's own object holding a document gets (ObjectFeatures.embeddedDoc: one level only). */
const EMBEDDED_DOC_IN_EMBEDDED_DOC_MESSAGE =
	"a canvas inside a canvas is not supported";

/** Checks one entry of the tree and everything it holds, adding to `errors` and `unknownKeyRemovals`. */
function validateObjectNode(
	obj: unknown,
	path: string,
	registry: ObjectDocValidatorRegistry,
	errors: SemanticDiagnostic[],
	unknownKeyRemovals: UnknownKeyRemoval[],
	place: DocumentPlace,
): void {
	if (!isObject(obj)) {
		errors.push({ path, message: "must be an object", severity: "error" });
		return;
	}

	const o = obj as Record<string, unknown>;

	if (!isString(o.id) || (o.id as string).length === 0) {
		errors.push({
			path: `${path}.id`,
			message: "must be a non-empty string",
			severity: "error",
		});
	} else if (o.id in Object.prototype) {
		// Hosts key plain objects by id; `objects["__proto__"] = x` sets the
		// prototype instead of an entry, and the object is lost from every scan
		errors.push({
			path: `${path}.id`,
			message: `must not be "${o.id}" (a property name of Object.prototype)`,
			severity: "error",
		});
	}

	if (!isString(o.type)) {
		errors.push({
			path: `${path}.type`,
			message: "must be a string",
			severity: "error",
		});
		return;
	}

	// An unregistered type is an opaque object (see OpaqueObjectDoc): held as it is,
	// so nothing past its id and type is ours to check, and its children — if it has
	// any — are not walked either. The id was checked above.
	if (!registry.hasType(o.type as string)) {
		return;
	}

	// One level only. Reported without looking into it: what it holds is never
	// walked, so a chain of embedded documents costs one level whatever its depth.
	if (place.isEmbedded && registry.holdsEmbeddedDoc(o.type as string)) {
		errors.push({
			path,
			message: EMBEDDED_DOC_IN_EMBEDDED_DOC_MESSAGE,
			severity: "error",
		});
		return;
	}

	// A field every type carries, so it is checked here rather than by any one of
	// them. Reached only for a registered type: an opaque object is never looked into.
	for (const error of validateMetaFields(o.meta, `${path}.meta`)) {
		errors.push(error);
	}

	// Per-type validation is the registry's; the names the type does not hold are
	// this stage's own check, held against what the registry built at registration.
	// The position to remove each from is handed over here, the object itself being
	// reachable only in this walk.
	const typeDiagnostics = registry.validate(o.type as string, o, path);
	const keyDeclaration = registry.getKeyDeclaration(o.type as string);
	const diagnostics = [
		...typeDiagnostics,
		...(keyDeclaration === undefined
			? []
			: validateDocKeys(o, path, keyDeclaration, typeDiagnostics)),
	];
	for (const diagnostic of diagnostics) {
		if (diagnostic.unknownKeyPath !== undefined) {
			unknownKeyRemovals.push({
				target: o,
				keyPath: diagnostic.unknownKeyPath,
			});
		}
		errors.push(diagnostic);
	}

	// Children recursion is a structural rule, so handle it here in checkStructure
	if (isString(o.type) && registry.holdsChildren(o.type)) {
		if (!isArray(o.children)) {
			errors.push({
				path: `${path}.children`,
				message: "must be an array",
				severity: "error",
			});
		} else {
			// An empty group is not corruption: settleGroupTree drops it with a warning
			// once the document is known to load.
			(o.children as unknown[]).forEach((child, i) => {
				const childPath = `${path}.children[${i}]`;
				// Invariant: connectors live only directly under root; they cannot be any object's child.
				if (
					isObject(child) &&
					(child as Record<string, unknown>).type === "connector"
				) {
					errors.push({
						path: childPath,
						message:
							"connector must be a top-level entry of 'root', not inside a group's children",
						severity: "error",
					});
				}
				validateObjectNode(
					child,
					childPath,
					registry,
					errors,
					unknownKeyRemovals,
					place,
				);
			});
		}
	}

	// The embedded document is a structural rule as well: a type's validator gets no
	// registry to check the objects it holds against.
	if (registry.holdsEmbeddedDoc(o.type as string)) {
		if (!isObject(o.doc)) {
			errors.push({
				path: `${path}.doc`,
				message:
					"must be an object: the embedded document, with version and root",
				severity: "error",
			});
		} else {
			checkDocumentStructure(
				o.doc,
				{ path: `${path}.doc`, isEmbedded: true },
				registry,
				errors,
				unknownKeyRemovals,
			);
		}
	}
}

/**
 * The structural rules of one document, the file's own or an embedded canvas's: what
 * {@link checkStructure} describes, its diagnostics named from the document's
 * place and its unknown frame keys removed from the document itself. Adds to
 * `errors` and `unknownKeyRemovals`.
 */
function checkDocumentStructure(
	doc: unknown,
	place: DocumentPlace,
	registry: ObjectDocValidatorRegistry,
	errors: SemanticDiagnostic[],
	unknownKeyRemovals: UnknownKeyRemoval[],
): void {
	if (!isObject(doc)) {
		errors.push({
			path: place.path === "" ? "/" : place.path,
			message: "Document must be an object with a 'root' field",
			severity: "error",
		});
		return;
	}

	const d = doc as Record<string, unknown>;
	const documentSubject = place.isEmbedded
		? "the embedded document"
		: "the document";

	// Every frame key sits under the document itself, whatever its depth, so one
	// closure covers the root, `view` and `view.padding`. Warnings rather than
	// errors for the same reason as the per-type ones (ObjectDocValidatorRegistry):
	// the document still opens, minus the field, which the next save drops.
	const reportUnknownFrameKeys = (
		container: Record<string, unknown>,
		knownKeys: ReadonlySet<string>,
		containerPath: readonly string[],
		subject: string,
	): void => {
		Object.keys(container)
			.filter((key) => !knownKeys.has(key))
			.forEach((key) => {
				const unknownKeyPath = [...containerPath, key];
				errors.push({
					path: joinDocumentPath(place, unknownKeyPath.join(".")),
					message: `Unknown property "${key}" on ${subject}: it was ignored and will be dropped on save.`,
					severity: "warning",
					unknownKeyPath,
				});
				unknownKeyRemovals.push({ target: d, keyPath: unknownKeyPath });
			});
	};

	// The schema defines version as const 1. Only the v1 format exists and there is
	// no handling for v2+, so unknown versions are not silently accepted but rejected
	// at the boundary.
	if (d.version !== 1) {
		errors.push({
			path: joinDocumentPath(place, "version"),
			message: "must be 1",
			severity: "error",
		});
	}

	// The old format (connectors held in a separate array) would silently lose
	// connectors, so rather than migrating, fail fast with an explicit error
	// (connectors are now integrated into root).
	if (d.connectors !== undefined) {
		errors.push({
			path: joinDocumentPath(place, "connectors"),
			message:
				"'connectors' is no longer a top-level field; place connectors inside 'root' as \"type\": \"connector\" entries (z-order).",
			severity: "error",
		});
	}

	reportUnknownFrameKeys(d, CANVAS_DOC_KEY_SET, [], documentSubject);

	// A legacy pointer that is tolerated on input and dropped on save (see
	// CanvasDocV1.$schema); tolerating it does not extend to another type of value.
	if (d.$schema !== undefined && !isString(d.$schema)) {
		errors.push({
			path: joinDocumentPath(place, "$schema"),
			message: "must be a string",
			severity: "error",
		});
	}

	// Optional canvas surface color. When present it must be a color string;
	// omitted means "follow the theme background" (see CanvasDoc.background).
	// The value reaches a CSS context, so it goes through the same sanitization
	// as an object's fill/stroke (validateFillStyleFields).
	if (d.background !== undefined && !isCssSafeValue(d.background)) {
		errors.push({
			path: joinDocumentPath(place, "background"),
			message: "must be a safe CSS color value",
			severity: "error",
			beyondSchema: true,
		});
	}

	// Optional display declaration; omitted means "frame it however the host would"
	// (see CanvasDoc.view).
	if (d.view !== undefined) {
		for (const error of validateViewDoc(
			d.view,
			joinDocumentPath(place, "view"),
		)) {
			errors.push(error);
		}
		// Only an object has keys to look at; a value of another type is already an
		// error from validateViewDoc.
		if (isObject(d.view)) {
			reportUnknownFrameKeys(
				d.view,
				VIEW_DOC_KEY_SET,
				["view"],
				`${documentSubject}'s "view"`,
			);
			if (isObject(d.view.padding)) {
				reportUnknownFrameKeys(
					d.view.padding,
					VIEW_PADDING_KEY_SET,
					["view", "padding"],
					`${documentSubject}'s "view.padding"`,
				);
			}
		}
	}

	// The document's own note: the same record an object carries (see MetaDoc),
	// open past its named members, so nothing in it is reported as unknown.
	for (const error of validateMetaFields(
		d.meta,
		joinDocumentPath(place, "meta"),
	)) {
		errors.push(error);
	}

	const rootPath = joinDocumentPath(place, "root");
	if (!isArray(d.root)) {
		errors.push({
			path: rootPath,
			message: "must be an array",
			severity: "error",
		});
	} else {
		// root is a mixed array of objects and connectors. Per-type validation goes
		// through validateObjectNode → the registry dispatches by type (connector uses
		// validateConnectorDoc).
		(d.root as unknown[]).forEach((obj, i) => {
			validateObjectNode(
				obj,
				`${rootPath}[${i}]`,
				registry,
				errors,
				unknownKeyRemovals,
				place,
			);
		});
	}
}

/**
 * Checks the structural rules of a CanvasDoc: the version constant, the removal of
 * the legacy top-level `connectors` field, the `$schema` pointer, the canvas
 * surface color, the `view` declaration, the document's and each object's `meta`, and each entry in
 * `root` (delegating per-type checks to the registry and recursing into the
 * children of the types declaring them, ObjectFeatures.children). Every name the
 * frame does not hold — at the root, in `view` and in `view.padding` — is reported
 * as a warning and asked to be removed, the way the registry reports one an
 * object's type does not hold.
 *
 * The `doc` of a type declaring one (ObjectFeatures.embeddedDoc) is required and
 * checked as a document of its own by the same rules, connectors allowed in its
 * `root` and refused inside its groups as at the top. Inside an embedded document,
 * an object of such a type is an error and is not looked into.
 *
 * @param doc - The candidate document, already stripped of unknown content; only read here
 * @param registry - Decides which types are known and holds each type's own validator
 * @param place - Where the document sits in the file; omit for the file's own.
 *   An embedded place checks `doc` as an embedded document, refusing any object in it
 *   that holds a document of its own
 * @returns The diagnostics, errors and warnings alike, and the fields the
 *   unknown-key warnings among them ask to be removed. Both are empty when the
 *   document is structurally valid and holds nothing the types do not know.
 */
export function checkStructure(
	doc: unknown,
	registry: ObjectDocValidatorRegistry,
	place: DocumentPlace = FILE_DOCUMENT_PLACE,
): StructureValidationResult {
	const diagnostics: SemanticDiagnostic[] = [];
	const unknownKeyRemovals: UnknownKeyRemoval[] = [];
	checkDocumentStructure(doc, place, registry, diagnostics, unknownKeyRemovals);
	return { diagnostics, unknownKeyRemovals };
}
