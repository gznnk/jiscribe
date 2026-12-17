import { describe, expect, it } from "vitest";

import {
	ConnectorRoutings,
	isConnectorRouting,
	isOrthogonalRouting,
	isRoundedRouting,
} from "../ConnectorRouting";

describe("isConnectorRouting", () => {
	it("accepts the five values and nothing else", () => {
		for (const value of ConnectorRoutings) {
			expect(isConnectorRouting(value)).toBe(true);
		}
		expect(isConnectorRouting("curved")).toBe(true);
		expect(isConnectorRouting("bezier")).toBe(false);
		expect(isConnectorRouting(undefined)).toBe(false);
	});
});

describe("isOrthogonalRouting", () => {
	it.each([
		[undefined, true],
		["orthogonal", true],
		["orthogonalRounded", true],
		["straight", false],
		["straightRounded", false],
		["curved", false],
	] as const)("%s → %s", (routing, expected) => {
		expect(isOrthogonalRouting(routing)).toBe(expected);
	});
});

describe("isRoundedRouting", () => {
	it.each([
		[undefined, false],
		["orthogonal", false],
		["orthogonalRounded", true],
		["straight", false],
		["straightRounded", true],
		["curved", false],
	] as const)("%s → %s", (routing, expected) => {
		expect(isRoundedRouting(routing)).toBe(expected);
	});
});
