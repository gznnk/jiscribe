import { describe, expect, it } from "vitest";

import { isConnectorDrawnCurved } from "../isConnectorDrawnCurved";
import { isConnectorDrawnRounded } from "../isConnectorDrawnRounded";

const owned = (id: string) =>
	({
		owner: { id },
		anchor: { kind: "connectPoint", id: "rightCenter" },
	}) as const;

const free = (x: number, y: number) =>
	({ anchor: { kind: "free", point: { x, y } } }) as const;

describe("isConnectorDrawnCurved", () => {
	it("is true for curved between two shapes and with a free end", () => {
		expect(
			isConnectorDrawnCurved({
				source: owned("r1"),
				target: owned("r2"),
				routing: "curved",
			}),
		).toBe(true);
		expect(
			isConnectorDrawnCurved({
				source: owned("r1"),
				target: free(0, 0),
				routing: "curved",
			}),
		).toBe(true);
	});

	it("is false for a self-loop carrying curved, which is drawn at right angles", () => {
		expect(
			isConnectorDrawnCurved({
				source: owned("r1"),
				target: owned("r1"),
				routing: "curved",
			}),
		).toBe(false);
	});

	it.each([
		undefined,
		"straight",
		"straightRounded",
		"orthogonalRounded",
	] as const)("is false for routing %s", (routing) => {
		expect(
			isConnectorDrawnCurved({
				source: owned("r1"),
				target: owned("r2"),
				routing,
			}),
		).toBe(false);
	});
});

describe("isConnectorDrawnRounded", () => {
	it.each([
		[undefined, false],
		["orthogonal", false],
		["orthogonalRounded", true],
		["straight", false],
		["straightRounded", true],
		["curved", false],
	] as const)("between two shapes, %s → %s", (routing, expected) => {
		expect(
			isConnectorDrawnRounded({
				source: owned("r1"),
				target: owned("r2"),
				routing,
			}),
		).toBe(expected);
	});

	it("is true for a self-loop carrying curved: its right-angled loop has rounded corners", () => {
		expect(
			isConnectorDrawnRounded({
				source: owned("r1"),
				target: owned("r1"),
				routing: "curved",
			}),
		).toBe(true);
	});

	it("is false for a self-loop carrying straight", () => {
		expect(
			isConnectorDrawnRounded({
				source: owned("r1"),
				target: owned("r1"),
				routing: "straight",
			}),
		).toBe(false);
	});
});
