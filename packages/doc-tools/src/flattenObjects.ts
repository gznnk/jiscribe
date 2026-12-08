import type { ObjectDoc } from "@jiscribe/doc";
import { readChildren } from "@jiscribe/doc";
import { standardObjectDocDefinitions } from "@jiscribe/standard-shapes/doc";

/**
 * The whole document's objects, group children included, in drawing order: each
 * object followed straight away by what it holds. Only an object whose type holds
 * children is walked into (readChildren): what an object of an unknown type holds
 * is kept unread (`OpaqueObjectDoc`), so it is not checked either. Package-internal.
 *
 * @param objects - The document's `root`, or a parent's `children`
 */
export const flattenObjects = (objects: readonly ObjectDoc[]): ObjectDoc[] =>
	objects.flatMap((object) => {
		const children = readChildren(object, standardObjectDocDefinitions);
		return children.length === 0
			? [object]
			: [object, ...flattenObjects(children)];
	});
