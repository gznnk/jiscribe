import { resolveDocDefinitions } from "@jiscribe/doc";

/**
 * The built-in types alone: a plugin's type may not hold a nested document, so they
 * are all it takes to walk a file down to the nested ones
 */
export const BUILT_IN_DEFINITIONS = resolveDocDefinitions(undefined);
