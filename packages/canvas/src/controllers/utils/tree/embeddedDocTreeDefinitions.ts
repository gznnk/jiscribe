import { resolveDocDefinitions } from "@jiscribe/doc";

/**
 * The type table a walk inside an embedded canvas's document reads to know which
 * objects hold children and which a document of their own (readChildren,
 * readEmbeddedDoc, reissueEmbeddedDocIds). The built-ins alone answer it for every
 * plugin set: holding either is open to built-in types only
 * (checkPluginObjectDefinition), so a plugin's type reads as a leaf here exactly as
 * it would in the canvas's own table.
 */
export const EMBEDDED_DOC_TREE_DEFINITIONS = resolveDocDefinitions(undefined);
