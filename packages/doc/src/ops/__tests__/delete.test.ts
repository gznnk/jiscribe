import { describe, expect, it } from "vitest";

import { OVER_ARGUMENT_LIMIT } from "./support/overArgumentLimit";
import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import { DocOperationError } from "../errors";
import {
	docOps,
	docWithUnknownObject,
	emptyDoc,
	expectValid,
	readObject,
	rootIds,
	twoConnectedRects,
	unknownObjectFields,
} from "./support/docFixtures";

describe("deleteObjects", () => {
	it("removes the named objects and the connectors left dangling", () => {
		const doc = twoConnectedRects();

		const result = docOps.deleteObjects(doc, ["rect-2"]);

		expect(result.deletedIds).toEqual(["rect-2", "connector-1"]);
		expect(result.cascadedIds).toEqual(["connector-1"]);
		expect(rootIds(doc)).toEqual(["rect-1"]);
		expectValid(doc);
	});

	it("takes a group's children with it and drops the group when emptied", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0 });
		docOps.addObject(doc, "rect", { x: 200, y: 0 });
		const { groupId } = docOps.groupObjects(doc, ["rect-1", "rect-2"]);

		expect(docOps.deleteObjects(doc, [groupId]).deletedIds).toEqual([
			groupId,
			"rect-1",
			"rect-2",
		]);
		expect(doc.root).toHaveLength(0);
	});

	it("leaves the doc untouched when any id is missing", () => {
		const doc = twoConnectedRects();

		expect(() => docOps.deleteObjects(doc, ["rect-1", "missing"])).toThrow(
			DocOperationError,
		);
		expect(rootIds(doc)).toEqual(["rect-1", "rect-2", "connector-1"]);
	});
});

describe("groups emptied by a cascade", () => {
	/** A group holding another group, so emptying the inner one empties the outer. */
	const nestedGroups = (): CanvasDoc => {
		const doc = emptyDoc();
		for (const x of [0, 200, 400]) {
			docOps.addObject(doc, "rect", { x, y: 0, width: 100, height: 100 });
		}
		docOps.groupObjects(doc, ["rect-1", "rect-2"]);
		docOps.groupObjects(doc, ["group-1", "rect-3"]);
		return doc;
	};

	it("go in the same pass, innermost first", () => {
		const doc = nestedGroups();

		const { cascadedIds } = docOps.deleteObjects(doc, [
			"rect-1",
			"rect-2",
			"rect-3",
		]);

		expect(cascadedIds).toEqual(["group-1", "group-2"]);
		expect(doc.root).toEqual([]);
	});
});

describe("groups left with one member", () => {
	/** `group-2` holding `group-1` (`rect-1`, `rect-2`) and `rect-3`, beside `rect-4`. */
	const nestedGroups = (): CanvasDoc => {
		const doc = emptyDoc();
		for (const x of [0, 200, 400, 600]) {
			docOps.addObject(doc, "rect", { x, y: 0, width: 100, height: 100 });
		}
		docOps.groupObjects(doc, ["rect-1", "rect-2"]);
		docOps.groupObjects(doc, ["group-1", "rect-3"]);
		return doc;
	};

	/** The rects as written, to show that dissolving a group rewrites none of them. */
	const rectSnapshot = (doc: CanvasDoc, ids: readonly string[]): string =>
		JSON.stringify(ids.map((id) => readObject(doc, id)));

	it("are dissolved, the member left taking the group's place", () => {
		const doc = nestedGroups();
		const before = rectSnapshot(doc, ["rect-2", "rect-3", "rect-4"]);

		expect(docOps.deleteObjects(doc, ["rect-1"])).toEqual({
			deletedIds: ["rect-1"],
			cascadedIds: [],
			dissolvedGroupIds: ["group-1"],
		});
		expect(rootIds(doc)).toEqual(["group-2", "rect-4"]);
		expect(docOps.getGroupMembers(doc, "group-2")).toEqual([
			"rect-2",
			"rect-3",
		]);
		expect(rectSnapshot(doc, ["rect-2", "rect-3", "rect-4"])).toBe(before);
		expectValid(doc);
	});

	it("are dissolved when the one member left is a group", () => {
		const doc = nestedGroups();

		expect(docOps.deleteObjects(doc, ["rect-3"]).dissolvedGroupIds).toEqual([
			"group-2",
		]);
		expect(rootIds(doc)).toEqual(["group-1", "rect-4"]);
		expectValid(doc);
	});

	it("dissolve outward when dissolving the inner one leaves the outer with one", () => {
		const doc = nestedGroups();

		expect(docOps.deleteObjects(doc, ["rect-1", "rect-3"])).toEqual({
			deletedIds: ["rect-1", "rect-3"],
			cascadedIds: [],
			dissolvedGroupIds: ["group-1", "group-2"],
		});
		expect(rootIds(doc)).toEqual(["rect-2", "rect-4"]);
		expectValid(doc);
	});

	it("are dissolved while rotated, the member left unturned", () => {
		const doc = nestedGroups();
		readObject(doc, "group-1").rotation = 30;
		const before = rectSnapshot(doc, ["rect-2"]);

		expect(docOps.deleteObjects(doc, ["rect-1"]).dissolvedGroupIds).toEqual([
			"group-1",
		]);
		expect(rectSnapshot(doc, ["rect-2"])).toBe(before);
		expectValid(doc);
	});
});

describe("an object of a type this instance does not know", () => {
	it("is deleted by its id, taking the connectors attached to it", () => {
		const doc = docWithUnknownObject();

		const result = docOps.deleteObjects(doc, ["hexagram-1"]);

		expect(result.cascadedIds).toEqual(["connector-2"]);
		expect(rootIds(doc)).toEqual(["rect-1", "rect-2", "connector-1"]);
		expectValid(doc);
	});

	it("stays where it is when something else is deleted", () => {
		const doc = docWithUnknownObject();

		docOps.deleteObjects(doc, ["rect-2"]);

		expect(rootIds(doc)).toEqual(["rect-1", "hexagram-1", "connector-2"]);
		expect(doc.root[1]).toEqual(unknownObjectFields("hexagram-1"));
		expectValid(doc);
	});

	it("is not taken for an emptied group when its own children array is empty", () => {
		const doc = docWithUnknownObject();
		const emptiedObject = {
			...unknownObjectFields("hexagram-1"),
			children: [],
		};
		doc.root[1] = emptiedObject;

		expect(docOps.deleteObjects(doc, ["rect-2"]).cascadedIds).toEqual([
			"connector-1",
		]);
		expect(rootIds(doc)).toContain("hexagram-1");
	});

	it("takes the connectors attached to what it holds when it goes", () => {
		const doc = docWithUnknownObject();
		const connector = readObject(doc, "connector-2") as {
			target: { owner: { id: string } };
		};
		connector.target.owner.id = "hexagram-1-inner";

		expect(docOps.deleteObjects(doc, ["hexagram-1"]).cascadedIds).toEqual([
			"connector-2",
		]);
		expectValid(doc);
	});
});

describe("deleteObjects emptying many groups", () => {
	it("drops more groups than a call can take as arguments", () => {
		const doc = emptyDoc();
		const memberIds: string[] = [];
		for (let index = 0; index < OVER_ARGUMENT_LIMIT; index += 1) {
			memberIds.push(`rect-${index}`);
			doc.root.push({
				id: `group-${index}`,
				type: "group",
				children: [{ id: `rect-${index}`, type: "rect" }],
			} as ObjectDoc);
		}

		const { cascadedIds } = docOps.deleteObjects(doc, memberIds);

		expect(doc.root).toHaveLength(0);
		expect(cascadedIds).toHaveLength(OVER_ARGUMENT_LIMIT);
		expect(cascadedIds[0]).toBe(`group-${OVER_ARGUMENT_LIMIT - 1}`);
	}, 20_000);
});
