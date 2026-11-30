import type { ObjectDoc } from "./ObjectDoc";

/**
 * A doc object seen as a plain record. Code that reads or writes fields only some
 * types declare (`x`, `points`, `children`, …) works through this rather than through
 * the branded per-type docs.
 */
export type ObjectRecord = ObjectDoc & Record<string, unknown>;
