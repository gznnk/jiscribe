import type { ConnectorRouting } from "@jiscribe/doc/model/objects/types/ConnectorRouting";
import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../states/objects/base/ObjectState";
import { selectionOf } from "../../selection/__tests__/support/selectionOf";
import { getSelectedDrawnRouting } from "../getSelectedDrawnRouting";

/** A connector between two shapes; the same owner at both ends makes a self-loop. */
const connector = (
	routing: ConnectorRouting | undefined,
	targetId: string,
): ObjectState =>
	({
		id: "c",
		type: "connector",
		routing,
		points: [],
		source: { owner: { id: "r1" }, anchor: { kind: "connectPoint", id: "a" } },
		target: {
			owner: { id: targetId },
			anchor: { kind: "connectPoint", id: "b" },
		},
	}) as unknown as ObjectState;

const drawnRoutingOf = (object: ObjectState): ConnectorRouting =>
	getSelectedDrawnRouting({
		selection: selectionOf(["c"]),
		objects: { c: object },
	});

describe("getSelectedDrawnRouting", () => {
	it.each([
		[undefined, "orthogonal"],
		["orthogonal", "orthogonal"],
		["orthogonalRounded", "orthogonalRounded"],
		["straight", "straight"],
		["straightRounded", "straightRounded"],
		["curved", "curved"],
	] as const)(
		"answers the effective routing between two shapes (%s -> %s)",
		(routing, expected) => {
			expect(drawnRoutingOf(connector(routing, "r2"))).toBe(expected);
		},
	);

	it.each([
		[undefined, "orthogonal"],
		["straight", "orthogonal"],
		["straightRounded", "orthogonalRounded"],
		["orthogonalRounded", "orthogonalRounded"],
		["curved", "orthogonalRounded"],
	] as const)(
		"answers the right-angled shape a self-loop is drawn with (%s -> %s)",
		(routing, expected) => {
			expect(drawnRoutingOf(connector(routing, "r1"))).toBe(expected);
		},
	);
});
