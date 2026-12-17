import { describe, expect, it } from "vitest";

import type { EndpointRef } from "../../../model/objects/types/EndpointRef";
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
	const onSide: EndpointRef = {
		owner: { id: "a" },
		anchor: { kind: "connectPoint", id: "rightCenter" },
	};
	const onDeclared: EndpointRef = {
		owner: { id: "b" },
		anchor: { kind: "connectPoint", id: "tip" },
	};

	it("writes the route of a line drawn along it with neither end on a declared connect point", () => {
		expect(isLayoutRouteWritten({ source: onSide, target: onSide })).toBe(true);
	});

	it("leaves the route of a curved line", () => {
		expect(
			isLayoutRouteWritten({
				source: onSide,
				target: onSide,
				routing: "curved",
			}),
		).toBe(false);
	});

	it("leaves the route of a line with either end on a declared connect point", () => {
		expect(isLayoutRouteWritten({ source: onDeclared, target: onSide })).toBe(
			false,
		);
		expect(isLayoutRouteWritten({ source: onSide, target: onDeclared })).toBe(
			false,
		);
	});
});
