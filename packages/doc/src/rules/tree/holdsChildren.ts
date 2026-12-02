import type { ObjectFeatures } from "../../model/objects/types/ObjectFeatures";

/**
 * Whether a type holds child objects (ObjectFeatures.children). The one place the
 * declaration is read, whatever the caller looks features up through.
 *
 * @param features - The type's declaration; undefined for a type never registered,
 *   which holds none, its `children` being part of what an opaque object holds
 */
export const holdsChildren = (features: ObjectFeatures | undefined): boolean =>
	features?.children === true;
