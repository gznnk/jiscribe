import { describe, expect, it } from "vitest";

import {
	isLayoutRouteWritten,
	isRouterPathDrawnAfterReroute,
	routingAfterReroute,
} from "../routingAfterReroute";

describe("routingAfterReroute", () => {
	it.each([
		[undefined, undefined],
		["orthogonal", undefined],
		["straight", undefined],
		["orthogonalRounded", "orthogonalRounded"],
		["straightRounded", "orthogonalRounded"],
		["curved", "curved"],
	] as const)("%s → %s", (routing, expected) => {
		expect(routingAfterReroute(routing)).toBe(expected);
	});
});

describe("isRouterPathDrawnAfterReroute", () => {
	it.each([
		[undefined, true],
		["orthogonal", true],
		["straight", true],
		["orthogonalRounded", true],
		["straightRounded", true],
		["curved", false],
	] as const)("%s → %s", (routing, expected) => {
		expect(isRouterPathDrawnAfterReroute(routing)).toBe(expected);
	});
});

describe("isLayoutRouteWritten", () => {
	it.each([
		[undefined, true],
		["orthogonal", true],
		["straight", true],
		["orthogonalRounded", true],
		["straightRounded", true],
		["curved", false],
	] as const)(
		"answers for a %s line with ends the layout may move: %s",
		(routing, expected) => {
			expect(isLayoutRouteWritten(routing, {})).toBe(expected);
		},
	);

	it("leaves the route of a line with an end that stays where it is", () => {
		expect(isLayoutRouteWritten(undefined, { hasKeptEnd: true })).toBe(false);
	});
});
