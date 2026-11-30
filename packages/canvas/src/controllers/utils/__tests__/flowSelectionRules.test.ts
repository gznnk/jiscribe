import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import { describe, expect, it } from "vitest";

import type { CanvasControllerState } from "../../CanvasTypes";
import { createTestState } from "../../reducer/__tests__/support/createTestState";
import type { TransformProperty } from "../../reducer/CanvasActions";
import { createCanvasReducer } from "../../reducer/canvasReducer";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import { selectionOf } from "../../selection/__tests__/support/selectionOf";
import {
	includesUnturnableInFlow,
	isTransformPropertyHeldByFlow,
} from "../flowSelectionRules";

const registries = createTestRegistries();

const doc = {
	version: 1,
	root: [
		{
			id: "flow-1",
			type: "flow",
			x: 0,
			y: 0,
			width: 400,
			children: [
				{ id: "text-1", type: "text", x: 0, y: 0, text: "Hello" },
				{ id: "rect-1", type: "rect", x: 0, y: 0, width: 50, height: 50 },
				{
					id: "group-1",
					type: "group",
					children: [
						{ id: "rect-2", type: "rect", x: 0, y: 0, width: 50, height: 50 },
						{ id: "rect-3", type: "rect", x: 80, y: 0, width: 50, height: 50 },
					],
				},
			],
		},
		{ id: "rect-outside", type: "rect", x: 600, y: 0, width: 50, height: 50 },
	],
} as unknown as CanvasDoc;

const withSelection = (ids: string[]): CanvasControllerState =>
	createTestState(doc, { selection: selectionOf(ids) });

const heldFields = (ids: string[]): TransformProperty[] =>
	(["x", "y", "width", "height", "rotation"] as const).filter((property) =>
		isTransformPropertyHeldByFlow(withSelection(ids), property),
	);

describe("isTransformPropertyHeldByFlow", () => {
	it("holds the position of what a flow stacks, and a text's width too", () => {
		expect(heldFields(["rect-1"])).toEqual(["x", "y"]);
		expect(heldFields(["text-1"])).toEqual(["x", "y", "width"]);
	});

	it("holds a flow's height and rotation, and a stacked group's rotation", () => {
		expect(heldFields(["flow-1"])).toEqual(["height", "rotation"]);
		expect(heldFields(["group-1"])).toEqual(["x", "y", "rotation"]);
	});

	it("holds nothing for a shape inside a stacked group, nor for one outside any flow", () => {
		expect(heldFields(["rect-2"])).toEqual([]);
		expect(heldFields(["rect-outside"])).toEqual([]);
	});

	it("holds a field for a whole selection when one member's is held", () => {
		expect(heldFields(["rect-1", "rect-outside"])).toEqual(["x", "y"]);
	});

	it("refuses a stated value of a held field, so the sidebar cannot move a stacked child", () => {
		const canvasReducer = createCanvasReducer(registries);
		const state = withSelection(["rect-1"]);

		const after = canvasReducer(state, {
			type: "TRANSFORM_PROPERTY_UPDATE",
			property: "x",
			value: 300,
			commit: true,
		});

		expect(after).toBe(state);
	});
});

describe("includesUnturnableInFlow", () => {
	it("names a flow and a stacked group, and nothing else", () => {
		const { objects } = withSelection([]);

		expect(includesUnturnableInFlow(["flow-1"], objects)).toBe(true);
		expect(includesUnturnableInFlow(["rect-outside", "group-1"], objects)).toBe(
			true,
		);
		expect(includesUnturnableInFlow(["rect-1", "rect-2"], objects)).toBe(false);
	});
});

describe("the text layout switch in a flow", () => {
	it("is withheld from a text a flow stacks", () => {
		const command = registries.command.get("toggleTextLayout");

		expect(command?.canExecute?.(withSelection(["text-1"]), registries)).toBe(
			false,
		);
	});
});
