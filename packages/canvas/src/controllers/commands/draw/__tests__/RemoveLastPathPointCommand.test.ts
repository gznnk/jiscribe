import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import {
	createTestPathDrawMode,
	createTestPathPreview,
} from "../../../__tests__/support/createTestPathDraw";
import type { CanvasMode, DrawPath } from "../../../CanvasTypes";
import { createTestRegistries } from "../../../registries/createCanvasRegistries";
import type { Stencil } from "../../../ui/objects/Stencil";
import { createCommandState } from "../../__tests__/support/createCommandState";
import { runCommand } from "../../__tests__/support/dispatch";
import { RemoveLastPathPointCommand } from "../RemoveLastPathPointCommand";

const registries = createTestRegistries();

const emptyDoc = { version: 1, root: [] } as unknown as CanvasDoc;

const preset = { id: "polyline", objectType: "polyline" } as Stencil;

const pathOf = (mode: CanvasMode): DrawPath | undefined =>
	mode.kind === "draw" ? mode.path : undefined;

describe("RemoveLastPathPointCommand", () => {
	describe("canExecute", () => {
		it("is executable while a path is open", () => {
			const state = createCommandState(emptyDoc, {
				mode: createTestPathDrawMode(),
			});
			expect(RemoveLastPathPointCommand.canExecute(state, registries)).toBe(
				true,
			);
		});

		it("is not executable with a tool armed and no vertex placed", () => {
			const state = createCommandState(emptyDoc, {
				mode: { kind: "draw", preset },
			});
			expect(RemoveLastPathPointCommand.canExecute(state, registries)).toBe(
				false,
			);
		});

		it("is not executable with no tool armed", () => {
			const state = createCommandState(emptyDoc);
			expect(RemoveLastPathPointCommand.canExecute(state, registries)).toBe(
				false,
			);
		});
	});

	it("takes back the last vertex and the rubber band drawn from it, keeping the rest of the path", () => {
		const mode = createTestPathDrawMode(preset);
		const state = createCommandState(emptyDoc, {
			mode,
			pathPreview: createTestPathPreview(),
		});
		const next = runCommand(state, "removeLastPathPoint");

		const path = pathOf(next.mode);
		expect(path?.points).toEqual([{ x: 0, y: 0 }]);
		expect(path?.snapCandidates).toBe(pathOf(mode)?.snapCandidates);
		expect(next.mode.kind === "draw" && next.mode.preset).toBe(preset);
		expect(next.pathPreview).toBeNull();
		// Not an edit: nothing placed, nothing committed.
		expect(next.objects).toBe(state.objects);
		expect(next.commitVersion).toBe(state.commitVersion);
	});

	it("taking back the only vertex closes the path and leaves the tool armed", () => {
		const state = createCommandState(emptyDoc, {
			mode: {
				kind: "draw",
				preset,
				path: { points: [{ x: 0, y: 0 }], snapCandidates: { x: [], y: [] } },
			},
			pathPreview: createTestPathPreview(),
		});
		const next = runCommand(state, "removeLastPathPoint");

		expect(next.mode).toEqual({ kind: "draw", preset });
		expect("path" in next.mode).toBe(false);
		expect(next.pathPreview).toBeNull();
		expect(next.commitVersion).toBe(state.commitVersion);
	});
});
