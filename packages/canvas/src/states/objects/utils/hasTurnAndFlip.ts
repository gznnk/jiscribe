import { isObject } from "@jiscribe/basic-validators";
import { readTransformFeatures } from "@jiscribe/doc";
import type { Transform } from "@jiscribe/geometry";

import type { ObjectState } from "../base/ObjectState";

/**
 * Whether a state carries `rotation` / `scaleX` / `scaleY` of its own: its type
 * declares `turnAndFlip`, or it carries no `features` at all (a selection's
 * synthesized frame). The one rule both sides go by: a state it refuses is read
 * as unturned (readTurnAndFlip) and is written its frame alone (keepTurnAndFlip).
 *
 * @param state - Only its `features` is read, and one that is not an object
 *   counts as none: a paste measures the clipboard's objects before their
 *   `features` are stamped anew (handlePaste), so any value may stand there
 */
export const hasTurnAndFlip = (state: Pick<ObjectState, "features">): boolean =>
	!isObject(state.features) ||
	readTransformFeatures(state.features).turnAndFlip;

/**
 * `next` with `rotation` / `scaleX` / `scaleY` held as `base` held them, for a
 * state that does not carry a turn (hasTurnAndFlip): `next` was built over a frame
 * read as unturned, which put those fields on it. Otherwise `next` itself.
 *
 * @param base - The state `next` was built from; only its `features` and the
 *   three fields are read
 * @param next - The state as written; not mutated
 * @returns `next` itself for a state carrying a turn; else a copy with each of
 *   the three fields `base` lacked removed and each it held restored
 */
export const keepTurnAndFlip = <T extends object>(
	base: Pick<ObjectState, "features"> & Partial<Transform>,
	next: T,
): T => {
	if (hasTurnAndFlip(base)) {
		return next;
	}
	const kept: Partial<Transform> = { ...next };
	for (const key of ["rotation", "scaleX", "scaleY"] as const) {
		if (base[key] === undefined) {
			delete kept[key];
		} else {
			Object.assign(kept, { [key]: base[key] });
		}
	}
	return kept as T;
};
