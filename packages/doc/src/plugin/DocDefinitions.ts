import type { ObjectDocDefinition } from "./ObjectDocDefinition";

/** The type table a doc is read against: one definition per type, as `resolveDocDefinitions` merges them. */
export type DocDefinitions = ReadonlyMap<string, ObjectDocDefinition>;
