import type { CanvasDoc } from "@jiscribe/doc";
import { collectDocImageSources } from "@jiscribe/doc";
import { standardObjectDocDefinitions } from "@jiscribe/standard-shapes/doc";

/**
 * Every image file a document names, canvas objects' embedded documents
 * included, read against the standard shape set: the
 * `collectDocImageSources` of `@jiscribe/doc` with the type table the rest of
 * this package reads documents with.
 *
 * @param doc - A parsed document, as `validateDoc` returns; read but not modified
 * @returns Each distinct `src` once, in first-seen order; `[]` for a document that draws no image
 */
export const collectImageSources = (doc: CanvasDoc): string[] =>
	collectDocImageSources(doc, standardObjectDocDefinitions);
