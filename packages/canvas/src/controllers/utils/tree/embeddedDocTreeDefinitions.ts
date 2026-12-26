import { resolveDocDefinitions } from "@jiscribe/doc";

/**
 * The type table a walk inside an embedded canvas's document reads to know which
 * objects hold children (readChildren, reissueEmbeddedDocIds). The built-ins
 * alone answer it for every plugin set: holding children is open to built-in
 * types only (checkPluginObjectDefinition), so a plugin's type reads as a leaf
 * here exactly as it would in the canvas's own table.
 */
export const EMBEDDED_DOC_TREE_DEFINITIONS = resolveDocDefinitions(undefined);
