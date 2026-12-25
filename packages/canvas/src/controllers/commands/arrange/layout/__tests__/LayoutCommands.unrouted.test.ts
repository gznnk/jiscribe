import { computeLayeredLayout } from "@jiscribe/layout";
import type * as LayoutModule from "@jiscribe/layout";
import { afterEach, describe, expect, it, vi } from "vitest";

import { buildKeptEndsDoc, layoutRegistries } from "./support/layoutFixtures";
import { deepFreezeState } from "../../../../__tests__/support/deepFreezeState";
import { createInitialControllerState } from "../../../../reducer/createInitialControllerState";
import {
	LayoutLeftToRightCommand,
	LayoutTopToBottomCommand,
} from "../LayoutCommands";

vi.mock("@jiscribe/layout", async (importOriginal) => {
	const original = await importOriginal<typeof LayoutModule>();
	return {
		...original,
		computeLayeredLayout: vi.fn(original.computeLayeredLayout),
	};
});

// connector-3 is a self loop.
const state = deepFreezeState(
	createInitialControllerState(buildKeptEndsDoc(), layoutRegistries),
);

describe("the layout commands on connectors left without a route", () => {
	const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
	afterEach(() => {
		warn.mockClear();
		vi.mocked(computeLayeredLayout).mockReset();
	});

	it.each([LayoutTopToBottomCommand, LayoutLeftToRightCommand])(
		"name them in a warning, but for a self loop ($id)",
		({ id, execute }) => {
			vi.mocked(computeLayeredLayout).mockImplementation((nodes, edges) => ({
				nodes: nodes.map(({ id: nodeId, width, height }, index) => ({
					id: nodeId,
					bounds: { x: index * 300, y: 0, width, height },
				})),
				containers: [],
				edges: [],
				unroutedEdgeIds: edges.map(({ id: edgeId }) => edgeId),
			}));

			execute(state, layoutRegistries);

			expect(warn).toHaveBeenCalledOnce();
			const message = warn.mock.calls[0][0] as string;
			expect(message).toContain(id);
			expect(message).toContain("connector-1");
			expect(message).not.toContain("connector-3");
		},
	);

	it("say nothing when only a self loop has none", () => {
		LayoutTopToBottomCommand.execute(state, layoutRegistries);

		expect(warn).not.toHaveBeenCalled();
	});
});
