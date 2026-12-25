import type { DocDataParseResult } from "./createCanvasParser";
import { parseDocData } from "./createCanvasParser";
import type { DocumentPlace } from "./utils/documentPlace";
import type { ObjectDocValidatorRegistry } from "../registries/ObjectDocValidatorRegistry";

/**
 * A nested document checked on its own: named from its own top, so a diagnostic
 * path reads `root[0].width` rather than naming the canvas it is to go into.
 */
const NESTED_DOCUMENT_PLACE: DocumentPlace = { path: "", isNested: true };

/**
 * The full check of a value about to be stored as a nested canvas's `doc`
 * outside the parser (a paste, an op): the parser's own stages, run on a copy as
 * a nested document. It has to hold up as a document of its own (version 1, the
 * frame's fields, a `root` array of objects, connectors only at its top), be a
 * drawing rather than a page, hold no canvas at any depth, have every connector end
 * resolve inside it, use no id twice — nor any id in `usedElsewhereIds` — and nest
 * no deeper than MAX_NESTING_DEPTH, counted from its own top rather than from the
 * file it is to join.
 *
 * Whether a warning is acceptable is the caller's to decide: an op refuses one,
 * as nothing may be stored that the next save would rewrite, while a paste stores
 * the normalized document.
 *
 * @param value - The candidate document; not mutated. It is read as JSON data, as
 *   a save would write it: a value that cannot be written as JSON is an error
 * @param registry - The type set it is checked against: the one the file it is to
 *   join is parsed with (createDocValidatorRegistry)
 * @param usedElsewhereIds - Every id the file already uses outside the canvas the
 *   document is to go into; the canvas's own id belongs here
 * @returns `ok` with the normalized copy — old forms migrated, unknown values and
 *   keys stripped, groups of fewer than two settled — and a warning per change;
 *   otherwise the errors, under `structure-error` / `semantic-error` as the parser
 *   reports them, or `internal-error`. Diagnostic paths are relative to the
 *   document (`root[0].width`, `view.open`)
 */
export const checkNestedDoc = (
	value: unknown,
	registry: ObjectDocValidatorRegistry,
	usedElsewhereIds: ReadonlySet<string>,
): DocDataParseResult => {
	let copiedData: unknown;
	try {
		const text = JSON.stringify(value);
		if (text === undefined) {
			throw new Error(`${typeof value} is not JSON data`);
		}
		copiedData = JSON.parse(text);
	} catch (e) {
		return {
			kind: "structure-error",
			diagnostics: [
				{
					path: "/",
					message: `must be JSON data: ${e instanceof Error ? e.message : String(e)}`,
					severity: "error",
				},
			],
		};
	}
	return parseDocData(
		copiedData,
		registry,
		NESTED_DOCUMENT_PLACE,
		usedElsewhereIds,
	);
};
