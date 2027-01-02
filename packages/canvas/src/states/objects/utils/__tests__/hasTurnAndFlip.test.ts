import type { ObjectFeatures } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../base/ObjectState";
import { hasTurnAndFlip, keepTurnAndFlip } from "../hasTurnAndFlip";

const stateOf = (
	transform: ObjectFeatures["transform"],
): Pick<ObjectState, "features"> => ({
	features: { type: "tile", geometry: "rect", transform },
});

describe("hasTurnAndFlip", () => {
	it("follows the type's declaration", () => {
		expect(hasTurnAndFlip(stateOf(true))).toBe(true);
		expect(hasTurnAndFlip(stateOf({ turnAndFlip: true }))).toBe(true);
		expect(hasTurnAndFlip(stateOf({ aspectLock: true }))).toBe(false);
		expect(hasTurnAndFlip(stateOf(undefined))).toBe(false);
	});

	it("holds for a state carrying no features, null included", () => {
		expect(hasTurnAndFlip({})).toBe(true);
		expect(
			hasTurnAndFlip({ features: null } as unknown as Pick<
				ObjectState,
				"features"
			>),
		).toBe(true);
	});
});

describe("keepTurnAndFlip", () => {
	const next = { cx: 5, rotation: 0, scaleX: 1, scaleY: 1 };

	it("hands back what was written for a state carrying a turn", () => {
		expect(keepTurnAndFlip(stateOf(true), next)).toBe(next);
	});

	it("holds the three fields as the state held them for one that does not", () => {
		expect(
			keepTurnAndFlip({ ...stateOf(undefined), rotation: 30 }, next),
		).toEqual({ cx: 5, rotation: 30 });
	});
});
