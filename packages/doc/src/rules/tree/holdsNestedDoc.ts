import type { ObjectFeatures } from "../../model/objects/types/ObjectFeatures";

/**
 * Whether a type holds a whole document under `doc` (ObjectFeatures.nestedDoc).
 * The one place the declaration is read, whatever the caller looks features up
 * through.
 *
 * @param features - The type's declaration; undefined for a type never registered,
 *   which holds none, its `doc` being part of what an opaque object holds
 */
export const holdsNestedDoc = (features: ObjectFeatures | undefined): boolean =>
	features?.nestedDoc === true;
