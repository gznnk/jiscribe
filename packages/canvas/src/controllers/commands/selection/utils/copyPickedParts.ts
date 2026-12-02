import type { ObjectPartKindDefinition } from "../../../../rendering/objects/registry/ObjectPartKindRegistry";
import type { PickedParts } from "../../../selection/readers/readPickedParts";
import type { InternalClipboard } from "../InternalClipboard";

/**
 * The clipboard a part kind's `copy` makes of the picked parts, shared by Copy
 * and Cut.
 *
 * @param picked - The parts picked inside the selected object (readPickedParts)
 * @param copy - `picked.partKind.copy`, handed separately once the caller has seen it declared
 * @returns The `"parts"` clipboard under a fresh `copyId`, or null when the kind refused the copy
 */
export const copyPickedParts = (
	picked: PickedParts,
	copy: NonNullable<ObjectPartKindDefinition["copy"]>,
): InternalClipboard | null => {
	const content = copy(picked.object, picked.pick);
	return content === null
		? null
		: {
				kind: "parts",
				objectType: picked.object.type,
				partKind: picked.partKind.kind,
				content,
				copyId: crypto.randomUUID(),
			};
};
