import { describe, expect, it } from "vitest";

import { createCommandState } from "./support/createCommandState";
import { runCommand } from "./support/dispatch";
import {
	threeRectsWithConnectorDoc,
	twoRectsWithConnectorDoc,
} from "./support/fixtures";
import type { ConnectorState } from "../../../states/objects/connector/ConnectorState";
import type { GroupState } from "../../../states/objects/primitives/group/GroupState";
import { readCopiedObjects } from "../../__tests__/support/readCopiedObjects";
import type { CanvasControllerState } from "../../CanvasTypes";
import { handlePaste } from "../../reducer/handlers/handlePaste";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import { selectionOf } from "../../selection/__tests__/support/selectionOf";
import { isClipboardData as isClipboardDataRaw } from "../selection/ClipboardData";

const registries = createTestRegistries();

// isClipboardData takes the per-type state validator and the mapper explicitly;
// bind the test bundle's fully-populated ones.
const isClipboardData = (value: unknown): boolean =>
	isClipboardDataRaw(
		value,
		registries.objectStateValidator,
		registries.objectMapper,
	);

/**
 * Copy and paste live on opposite sides of an untrusted boundary (the system
 * clipboard): CopyCommand serializes, and isClipboardData re-validates the data
 * as if it came from a foreign app. This contract only holds if everything
 * CopyCommand produces passes its own paste-side validator (self-containment of
 * childIds / endpoint owners, key↔id consistency, per-object schema), and if
 * handlePaste then rebuilds an isomorphic structure with all references remapped
 * to fresh IDs.
 */
describe("copy output always passes the paste-side clipboard validator", () => {
	it("shapes + a fully-enclosed connector serialize to valid, self-contained clipboard data", () => {
		const state = createCommandState(twoRectsWithConnectorDoc, {
			selection: selectionOf(["rect-1", "rect-2"]),
		});
		const clipboard = readCopiedObjects(runCommand(state, "copy"));

		expect(clipboard.objects["conn-1"]).toBeDefined();
		expect(isClipboardData(clipboard)).toBe(true);
	});

	it("copying a single endpoint shape excludes the connector, keeping the payload self-contained", () => {
		const state = createCommandState(twoRectsWithConnectorDoc, {
			selection: selectionOf(["rect-1"]),
		});
		const clipboard = readCopiedObjects(runCommand(state, "copy"));

		// Including conn-1 would reference the absent rect-2 and fail validation.
		expect(clipboard.objects["conn-1"]).toBeUndefined();
		expect(clipboard.rootIds).toEqual(["rect-1"]);
		expect(isClipboardData(clipboard)).toBe(true);
	});

	it("copying a group includes its descendants and the connector they enclose, and passes validation", () => {
		const grouped = runCommand(
			createCommandState(twoRectsWithConnectorDoc, {
				selection: selectionOf(["rect-1", "rect-2"]),
			}),
			"group",
		);
		const groupId = grouped.selection.objectIds[0];
		const clipboard = readCopiedObjects(runCommand(grouped, "copy"));

		// The payload carries the group's children (childIds must resolve within
		// the payload for self-containment) and also conn-1: it stays at the root
		// after grouping, but both of its endpoints are group descendants, so the
		// "fully enclosed" test pulls it into the copy (z-order preserved).
		expect(clipboard.rootIds).toEqual(["conn-1", groupId]);
		expect(clipboard.objects["rect-1"]).toBeDefined();
		expect(clipboard.objects["rect-2"]).toBeDefined();
		expect(isClipboardData(clipboard)).toBe(true);
	});

	it("copying nested groups passes validation: each object a root or listed by its parent", () => {
		const innerGrouped = runCommand(
			createCommandState(threeRectsWithConnectorDoc, {
				selection: selectionOf(["rect-1", "rect-2"]),
			}),
			"group",
		);
		const innerGroupId = innerGrouped.selection.objectIds[0];
		const outerGrouped = runCommand(
			{
				...innerGrouped,
				selection: selectionOf([innerGroupId, "rect-3"]),
			},
			"group",
		);
		const outerGroupId = outerGrouped.selection.objectIds[0];
		const clipboard = readCopiedObjects(runCommand(outerGrouped, "copy"));

		expect(clipboard.objects[innerGroupId]?.parentId).toBe(outerGroupId);
		expect(clipboard.objects["rect-1"]?.parentId).toBe(innerGroupId);
		expect(isClipboardData(clipboard)).toBe(true);
	});
});

describe("paste rebuilds the copied structure with all references remapped", () => {
	const pastedTopLevelIds = (
		before: CanvasControllerState,
		after: CanvasControllerState,
	): string[] => after.rootIds.slice(before.rootIds.length);

	it("a pasted connector points at the pasted shapes, never at the originals", () => {
		const state = createCommandState(twoRectsWithConnectorDoc, {
			selection: selectionOf(["rect-1", "rect-2"]),
		});
		const copied = runCommand(state, "copy");
		const after = handlePaste(copied, readCopiedObjects(copied), registries);

		const newIds = pastedTopLevelIds(state, after);
		expect(newIds).toHaveLength(3);

		const newConnectorId = newIds.find(
			(id) => after.objects[id]?.type === "connector",
		);
		const newRectIds = newIds.filter(
			(id) => after.objects[id]?.type === "rect",
		);
		const connector = after.objects[newConnectorId!] as ConnectorState;

		// Endpoints resolve within the pasted set: cloneObjects remapped them.
		expect(newRectIds).toContain(connector.source.owner?.id);
		expect(newRectIds).toContain(connector.target.owner?.id);
		// And never at the source objects (a paste must not "steal" existing shapes).
		expect(connector.source.owner?.id).not.toBe("rect-1");
		expect(connector.target.owner?.id).not.toBe("rect-2");
	});

	it("a pasted group is a deep clone: fresh child IDs whose parentId is the fresh group ID", () => {
		const grouped = runCommand(
			createCommandState(twoRectsWithConnectorDoc, {
				selection: selectionOf(["rect-1", "rect-2"]),
			}),
			"group",
		);
		const originalGroupId = grouped.selection.objectIds[0];
		const originalGroup = grouped.objects[originalGroupId] as GroupState;

		const copied = runCommand(grouped, "copy");
		const after = handlePaste(copied, readCopiedObjects(copied), registries);

		// Pasted top level: the enclosed connector + the group.
		const newIds = pastedTopLevelIds(grouped, after);
		expect(newIds).toHaveLength(2);
		const newGroupId = newIds.find((id) => after.objects[id]?.type === "group");
		const newConnectorId = newIds.find(
			(id) => after.objects[id]?.type === "connector",
		);
		expect(newGroupId).toBeDefined();
		expect(newGroupId).not.toBe(originalGroupId);

		const newGroup = after.objects[newGroupId!] as GroupState;
		expect(newGroup.childIds).toHaveLength(originalGroup.childIds.length);
		for (const childId of newGroup.childIds) {
			// Children are clones, not the originals still parented elsewhere.
			expect(originalGroup.childIds).not.toContain(childId);
			expect(after.objects[childId]?.parentId).toBe(newGroupId);
		}

		// The pasted connector's endpoints resolve to the cloned children — the
		// remap reaches into group descendants, not just top-level elements.
		const newConnector = after.objects[newConnectorId!] as ConnectorState;
		expect(newGroup.childIds).toContain(newConnector.source.owner?.id);
		expect(newGroup.childIds).toContain(newConnector.target.owner?.id);

		// The original group is untouched.
		expect((after.objects[originalGroupId] as GroupState).childIds).toEqual(
			originalGroup.childIds,
		);
	});

	it("a copied group member, its parentId naming a group left out of the payload, is pasted at the root", () => {
		const grouped = runCommand(
			createCommandState(twoRectsWithConnectorDoc, {
				selection: selectionOf(["rect-1", "rect-2"]),
			}),
			"group",
		);
		const groupId = grouped.selection.objectIds[0];
		const copied = runCommand(
			{ ...grouped, selection: selectionOf(["rect-1"]) },
			"copy",
		);
		const clipboard = readCopiedObjects(copied);
		expect(clipboard.objects["rect-1"]?.parentId).toBe(groupId);
		expect(isClipboardData(clipboard)).toBe(true);

		const after = handlePaste(copied, clipboard, registries);

		const newIds = pastedTopLevelIds(copied, after);
		expect(newIds).toHaveLength(1);
		expect(after.objects[newIds[0]]?.parentId).toBeUndefined();
	});

	it("paste selects only the pasted shapes, never the connectors it brought", () => {
		const state = createCommandState(twoRectsWithConnectorDoc, {
			selection: selectionOf(["rect-1", "rect-2"]),
		});
		const copied = runCommand(state, "copy");
		const after = handlePaste(copied, readCopiedObjects(copied), registries);

		const newIds = pastedTopLevelIds(state, after);
		const newRectIds = newIds.filter(
			(id) => after.objects[id]?.type === "rect",
		);
		expect([...after.selection.objectIds].sort()).toEqual(
			[...newRectIds].sort(),
		);
	});
});
