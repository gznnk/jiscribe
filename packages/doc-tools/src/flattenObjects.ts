import type { ObjectDoc } from "@jiscribe/doc";
import { standardObjectDocDefinitions } from "@jiscribe/standard-shapes/doc";

/**
 * The whole document's objects, containers' children included, in drawing order:
 * each group or flow followed straight away by what it holds. Only a type of the
 * shipped set declaring `features.children` is walked into: what an object of an
 * unknown type holds is kept unread (`OpaqueObjectDoc`), so it is not checked
 * either. Package-internal.
 *
 * @param objects - The document's `root`, or a container's `children`
 */
export const flattenObjects = (objects: readonly ObjectDoc[]): ObjectDoc[] =>
	objects.flatMap((object) => {
		const children = (object as { children?: ObjectDoc[] }).children;
		return standardObjectDocDefinitions.get(object.type)?.features.children !==
			undefined && Array.isArray(children)
			? [object, ...flattenObjects(children)]
			: [object];
	});
