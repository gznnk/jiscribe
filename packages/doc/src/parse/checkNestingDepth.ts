import { isArray, isObject, isString } from "@jiscribe/basic-validators";

import type { SemanticDiagnostic } from "../model/types/SemanticDiagnostic";

/**
 * How many objects and arrays a document may hold inside one another, the document
 * itself being the first. A group takes two (itself and its `children`), so about
 * 120 groups fit inside one another.
 *
 * Past the parser the tree is still walked by recursion, `JSON.stringify` included,
 * so a document too deep to be walked could be opened but neither drawn nor saved.
 * The first of those walks to overflow is the canvas's, somewhere between 500 and
 * 750 nested groups. Parsing holds a document to the limit, and so does the check of
 * an embedded one about to be stored (checkEmbeddedDoc), counted from its own top; other
 * edits and serializing do not.
 */
export const MAX_NESTING_DEPTH = 256;

/**
 * Whether `value` nests more than `allowedDepth` levels, itself included. Never goes
 * deeper than that, so the recursion is bounded whatever the value holds.
 */
const isNestedDeeperThan = (value: unknown, allowedDepth: number): boolean => {
	if (typeof value !== "object" || value === null) {
		return false;
	}
	if (allowedDepth === 0) {
		return true;
	}
	if (isArray(value)) {
		return value.some((item) => isNestedDeeperThan(item, allowedDepth - 1));
	}
	const record = value as Record<string, unknown>;
	for (const key in record) {
		if (isNestedDeeperThan(record[key], allowedDepth - 1)) {
			return true;
		}
	}
	return false;
};

const createDepthError = (path: string, id?: unknown): SemanticDiagnostic => ({
	path,
	...(isString(id) && id.length > 0 ? { id } : {}),
	message: `must not nest objects and arrays more than ${MAX_NESTING_DEPTH} levels deep, counted from the document (a group inside a group is two levels)`,
	severity: "error",
	beyondSchema: true,
});

/**
 * Refuses a document nested too deep for the stages after it, and for the hosts, to
 * walk (see {@link MAX_NESTING_DEPTH}). Everything counts: groups, `meta`, an unknown
 * key's value and what an object of an unknown type holds.
 *
 * @param data - What `JSON.parse` returned, before any stage has looked at it; only
 *   read here. Anything but an object is left for checkStructure to refuse
 * @returns One error per entry of `root`, and per other key of the document, that goes
 *   too deep, located at that entry or key rather than at the depth itself, whose path
 *   would run to hundreds of segments. Empty when the document is within the limit
 */
export const checkNestingDepth = (data: unknown): SemanticDiagnostic[] => {
	if (!isObject(data)) {
		return [];
	}
	return Object.entries(data).flatMap(([key, value]) => {
		if (key === "root" && isArray(value)) {
			return value.flatMap((entry: unknown, i) =>
				isNestedDeeperThan(entry, MAX_NESTING_DEPTH - 2)
					? [
							createDepthError(
								`root[${i}]`,
								isObject(entry)
									? (entry as Record<string, unknown>).id
									: undefined,
							),
						]
					: [],
			);
		}
		return isNestedDeeperThan(value, MAX_NESTING_DEPTH - 1)
			? [createDepthError(key)]
			: [];
	});
};
