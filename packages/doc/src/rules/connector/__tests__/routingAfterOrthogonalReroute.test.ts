import { describe, expect, it } from "vitest";

import { routingAfterOrthogonalReroute } from "../routingAfterOrthogonalReroute";

describe("routingAfterOrthogonalReroute", () => {
	it.each([
		[undefined, undefined],
		["orthogonal", undefined],
		["straight", undefined],
		["orthogonalRounded", "orthogonalRounded"],
		["straightRounded", "orthogonalRounded"],
	] as const)("%s → %s", (routing, expected) => {
		expect(routingAfterOrthogonalReroute(routing)).toBe(expected);
	});
});
