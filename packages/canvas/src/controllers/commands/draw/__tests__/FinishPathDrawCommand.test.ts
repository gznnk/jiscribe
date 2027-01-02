import type { CanvasDoc } from "@jiscribe/doc";
import type { Point } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import {
	createTestPathDrawMode,
	createTestPathPreview,
} from "../../../__tests__/support/createTestPathDraw";
import type { CanvasMode } from "../../../CanvasTypes";
import { createTestRegistries } from "../../../registries/createCanvasRegistries";
import type { Stencil } from "../../../ui/objects/Stencil";
import { createCommandState } from "../../__tests__/support/createCommandState";
import { runCommand } from "../../__tests__/support/dispatch";
import { FinishPathDrawCommand } from "../FinishPathDrawCommand";

const registries = createTestRegistries();

const emptyDoc = { version: 1, root: [] } as unknown as CanvasDoc;

const polygonPathMode = (points: Point[]): CanvasMode => ({
	kind: "draw",
	preset: { id: "polygon", objectType: "polygon" } as Stencil,
	path: { points, snapCandidates: { x: [], y: [] } },
});

describe("FinishPathDrawCommand", () => {
	describe("canExecute", () => {
		it("is executable while a path is open", () => {
			const state = createCommandState(emptyDoc, {
				mode: createTestPathDrawMode(),
			});
			expect(FinishPathDrawCommand.canExecute(state, registries)).toBe(true);
		});

		it("is not executable with a tool armed and no vertex placed", () => {
			const state = createCommandState(emptyDoc, {
				mode: {
					kind: "draw",
					preset: { id: "polyline", objectType: "polyline" } as Stencil,
				},
			});
			expect(FinishPathDrawCommand.canExecute(state, registries)).toBe(false);
		});

		it("is not executable with no tool armed", () => {
			const state = createCommandState(emptyDoc);
			expect(FinishPathDrawCommand.canExecute(state, registries)).toBe(false);
		});
	});

	it("places the path's shape, selects it, commits and disarms the tool", () => {
		const state = createCommandState(emptyDoc, {
			mode: createTestPathDrawMode(),
			pathPreview: createTestPathPreview(),
		});
		const next = runCommand(state, "finishPathDraw");

		expect(next.rootIds).toHaveLength(1);
		const placed = next.objects[next.rootIds[0]] as unknown as {
			type: string;
			points: Point[];
		};
		expect(placed.type).toBe("polyline");
		expect(placed.points).toEqual([
			{ x: 0, y: 0 },
			{ x: 100, y: 0 },
		]);
		expect(next.selection.objectIds).toEqual(next.rootIds);
		expect(next.commitVersion).toBe(state.commitVersion + 1);
		expect(next.mode).toEqual({ kind: "normal" });
		expect(next.pathPreview).toBeNull();
	});

	it("places nothing and disarms the tool when the path is short of vertices", () => {
		const state = createCommandState(emptyDoc, {
			mode: polygonPathMode([
				{ x: 0, y: 0 },
				{ x: 100, y: 0 },
			]),
		});
		const next = runCommand(state, "finishPathDraw");

		expect(next.rootIds).toEqual([]);
		expect(next.commitVersion).toBe(state.commitVersion);
		expect(next.mode).toEqual({ kind: "normal" });
	});
});
