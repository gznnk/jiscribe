import { describe, expect, it } from "vitest";

import { drawsOwnShape } from "../drawsOwnShape";
import type { ObjectState } from "../ObjectState";
import { createPaperState } from "./support/paperParent";

describe("drawsOwnShape", () => {
	it("is false for a group, with or without its features", () => {
		const group = { id: "g", type: "group", childIds: [] };
		expect(drawsOwnShape(group as unknown as ObjectState)).toBe(false);
		expect(
			drawsOwnShape({
				...group,
				features: { type: "group", geometry: "none", children: true },
			} as unknown as ObjectState),
		).toBe(false);
	});

	it("is false for any type of geometry none", () => {
		expect(
			drawsOwnShape({
				id: "n",
				type: "nothing",
				features: { type: "nothing", geometry: "none" },
			}),
		).toBe(false);
	});

	it("is true for a parent of another geometry, and for a shape with no features", () => {
		expect(
			drawsOwnShape(
				createPaperState("p", { cx: 0, cy: 0, width: 1, height: 1 }, []),
			),
		).toBe(true);
		expect(drawsOwnShape({ id: "r", type: "rect" })).toBe(true);
	});
});
