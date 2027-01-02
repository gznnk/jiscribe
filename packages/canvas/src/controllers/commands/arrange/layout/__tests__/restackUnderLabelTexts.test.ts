import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../../../states/objects/base/ObjectState";
import type { GroupState } from "../../../../../states/objects/primitives/group/GroupState";
import { OVER_ARGUMENT_LIMIT } from "../../../../__tests__/support/overArgumentLimit";
import { restackUnderLabelTexts } from "../restackUnderLabelTexts";

describe("restackUnderLabelTexts on more connectors than a call can take as arguments", () => {
	const connectorIds: string[] = [];
	for (let index = 0; index < OVER_ARGUMENT_LIMIT; index += 1) {
		connectorIds.push(`c${index}`);
	}
	const connectors = connectorIds.map((connectorId) => ({
		connectorId,
		ownerIds: ["owner"],
	}));
	const siblingIds = ["owner", ...connectorIds];
	const makeObjects = (parentId?: string): Record<string, ObjectState> => {
		const objects: Record<string, ObjectState> = {};
		for (const id of siblingIds) {
			objects[id] = { id, type: "rect", parentId } as ObjectState;
		}
		return objects;
	};

	it("restacks them at the root", () => {
		const { rootIds, restackedConnectorIds } = restackUnderLabelTexts(
			siblingIds,
			makeObjects(),
			connectors,
		);

		expect(rootIds).toEqual([...connectorIds, "owner"]);
		expect(restackedConnectorIds).toEqual(connectorIds);
	});

	it("restacks them within their parent", () => {
		const objects = makeObjects("g");
		objects.g = { id: "g", type: "group", childIds: siblingIds } as GroupState;

		const { restackedParentIds, restackedConnectorIds } =
			restackUnderLabelTexts(["g"], objects, connectors);

		expect((objects.g as GroupState).childIds).toEqual([
			...connectorIds,
			"owner",
		]);
		expect(restackedParentIds).toEqual(["g"]);
		expect(restackedConnectorIds).toEqual(connectorIds);
	});
});
