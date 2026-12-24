import type { ObjectDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { layoutRegistries } from "./support/layoutFixtures";
import { OVER_ARGUMENT_LIMIT } from "../../../../__tests__/support/overArgumentLimit";
import { createInitialControllerState } from "../../../../reducer/createInitialControllerState";
import { applyLayoutResult } from "../applyLayoutResult";
import { createStateConnectPlacesReader } from "../createStateConnectPlacesReader";
import { resolveLayoutScope } from "../resolveLayoutScope";

const box = (id: string, type: string, x: number, size: number): ObjectDoc =>
	({ id, type, x, y: 0, width: size, height: size }) as ObjectDoc;

/** Ends on a declared connect point in no place stay put, so none is searched a spot among the others. */
const line = (id: string, sourceId: string, targetId: string): ObjectDoc =>
	({
		id,
		type: "connector",
		points: [],
		source: {
			owner: { id: sourceId },
			anchor: { kind: "connectPoint", id: "port" },
		},
		target: {
			owner: { id: targetId },
			anchor: { kind: "connectPoint", id: "port" },
		},
	}) as ObjectDoc;

describe("applyLayoutResult redrawing many lines on container shapes", () => {
	it("lists more of them than a call can take as arguments", () => {
		const lineIds = Array.from(
			{ length: OVER_ARGUMENT_LIMIT },
			(_, index) => `line-${index}`,
		);
		const state = createInitialControllerState(
			{
				version: 1,
				root: [
					box("region-1", "region", 0, 200),
					box("region-2", "region", 400, 200),
					box("inner-1", "rect", 50, 60),
					box("inner-2", "rect", 450, 60),
					line("edge", "inner-1", "inner-2"),
					...lineIds.map((id) => line(id, "region-1", "region-2")),
				],
			},
			layoutRegistries,
		);

		const placesOf = createStateConnectPlacesReader(
			state.objects,
			layoutRegistries,
		);
		const { writtenIds } = applyLayoutResult(
			state,
			resolveLayoutScope(state, placesOf, layoutRegistries),
			"LR",
			placesOf,
			layoutRegistries,
		);

		expect(writtenIds.slice(-OVER_ARGUMENT_LIMIT)).toEqual(lineIds);
	}, 20_000);
});
