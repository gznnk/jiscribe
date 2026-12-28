import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import type { CanvasControllerState } from "../../../CanvasTypes";
import { createTestRegistries } from "../../../registries/createCanvasRegistries";
import { connectorLabelPartSelection } from "../../../selection/__tests__/support/connectorLabelPartSelection";
import { selectionOf } from "../../../selection/__tests__/support/selectionOf";
import { textSlotPartSelection } from "../../../selection/__tests__/support/textSlotPartSelection";
import { vertexPartSelection } from "../../../selection/__tests__/support/vertexPartSelection";
import { createCommandState } from "../../__tests__/support/createCommandState";
import { runCommand } from "../../__tests__/support/dispatch";
import { isEditLinkShortcut, LINK_SECTION_ID } from "../EditLinkCommand";

const registries = createTestRegistries();

const doc = {
	version: 1,
	root: [
		{
			id: "rect-1",
			type: "rect",
			x: 0,
			y: 0,
			width: 100,
			height: 50,
			text: "hello",
		},
		{
			id: "rect-blank",
			type: "rect",
			x: 200,
			y: 0,
			width: 100,
			height: 50,
		},
		{
			id: "polyline-1",
			type: "polyline",
			points: [
				{ x: 0, y: 100 },
				{ x: 50, y: 150 },
			],
		},
		{
			id: "connector-1",
			type: "connector",
			routing: "straight",
			source: { anchor: { kind: "free", point: { x: 0, y: 200 } } },
			target: { anchor: { kind: "free", point: { x: 200, y: 200 } } },
			label: { text: "Yes" },
		},
	],
} as unknown as CanvasDoc;

const stateOf = (
	overrides: Partial<CanvasControllerState> = {},
): CanvasControllerState =>
	createCommandState(doc, { selection: selectionOf(["rect-1"]), ...overrides });

const expanded = (
	propertyPanel: CanvasControllerState["propertyPanel"],
): Partial<CanvasControllerState> => ({
	isChromeExpanded: true,
	propertyPanel,
});

const canExecute = (state: CanvasControllerState): boolean | undefined =>
	registries.command.get("editLink")?.canExecute(state, registries);

describe("editLink", () => {
	describe("with the chrome collapsed", () => {
		const collapsed = { isChromeExpanded: false };

		it("opens the floating menu's link section and asks for the focus, recording nothing", () => {
			const state = stateOf({
				...collapsed,
				contextMenuPosition: { clientX: 1, clientY: 1 },
				isOtherShapesPopoverOpen: true,
				stencilLibraryOpenCategory: "basic",
			});
			const next = runCommand(state, "editLink");
			expect(next.objectMenuOpenId).toBe(LINK_SECTION_ID);
			expect(next.linkFieldFocusRequest).toEqual(state.selection);
			// The menu is not drawn under the context menu, and an open popover would
			// take the field's Escape.
			expect(next.contextMenuPosition).toBeNull();
			expect(next.isOtherShapesPopoverOpen).toBe(false);
			expect(next.stencilLibraryOpenCategory).toBeNull();
			expect(next.commitVersion).toBe(state.commitVersion);
			expect(next.propertyPanel).toBe(state.propertyPanel);
		});

		it("leaves an open link section open, asking for the focus again", () => {
			const next = runCommand(
				stateOf({ ...collapsed, objectMenuOpenId: LINK_SECTION_ID }),
				"editLink",
			);
			expect(next.objectMenuOpenId).toBe(LINK_SECTION_ID);
			expect(next.linkFieldFocusRequest).not.toBeNull();
		});
	});

	describe("with the chrome expanded", () => {
		it("opens a closed sidebar and expands the collapsed section holding the field, the others staying collapsed", () => {
			const next = runCommand(
				stateOf(
					expanded({
						isOpen: false,
						collapsedSectionIds: ["appearance", "text", "layout"],
					}),
				),
				"editLink",
			);
			expect(next.propertyPanel).toEqual({
				isOpen: true,
				collapsedSectionIds: ["appearance", "layout"],
			});
			expect(next.objectMenuOpenId).toBeNull();
			expect(next.linkFieldFocusRequest).toEqual(selectionOf(["rect-1"]));
		});

		it("leaves an open sidebar open", () => {
			const next = runCommand(
				stateOf(expanded({ isOpen: true, collapsedSectionIds: [] })),
				"editLink",
			);
			expect(next.propertyPanel).toEqual({
				isOpen: true,
				collapsedSectionIds: [],
			});
			expect(next.linkFieldFocusRequest).not.toBeNull();
		});
	});

	describe.each([
		["collapsed", { isChromeExpanded: false }],
		["expanded", expanded({ isOpen: true, collapsedSectionIds: [] })],
	])("canExecute with the chrome %s", (_form, chrome) => {
		it.each<[string, Partial<CanvasControllerState>]>([
			["a shape holding text", {}],
			[
				"a connector whose label has text",
				{ selection: selectionOf(["connector-1"]) },
			],
			[
				"that label, picked",
				{
					selection: selectionOf(
						["connector-1"],
						connectorLabelPartSelection(),
					),
				},
			],
			[
				"text being edited",
				{
					selection: selectionOf(["rect-1"], textSlotPartSelection("body")),
					mode: { kind: "textEdit", draft: { text: "hello" } },
				},
			],
		])("takes %s", (_case, overrides) => {
			expect(canExecute(stateOf({ ...chrome, ...overrides }))).toBe(true);
		});

		it.each<[string, Partial<CanvasControllerState>]>([
			["nothing selected", { selection: selectionOf([]) }],
			["a shape with no text", { selection: selectionOf(["rect-blank"]) }],
			[
				"a shape holding no text at all",
				{ selection: selectionOf(["polyline-1"]) },
			],
			[
				"a selection whose types are offered no text section in common",
				{ selection: selectionOf(["rect-1", "polyline-1"]) },
			],
			[
				"an editor emptied of its text",
				{
					selection: selectionOf(["rect-1"], textSlotPartSelection("body")),
					mode: { kind: "textEdit", draft: { text: "" } },
				},
			],
		])("refuses %s", (_case, overrides) => {
			const state = stateOf({ ...chrome, ...overrides });
			expect(canExecute(state)).toBe(false);
			expect(runCommand(state, "editLink")).toBe(state);
		});
	});

	it("follows the sections on offer, whose narrowing to a picked vertex leaves a connector's label its field", () => {
		expect(
			canExecute(
				stateOf({
					selection: selectionOf(["connector-1"], vertexPartSelection(0)),
				}),
			),
		).toBe(true);
	});

	it("goes by the sections of the form the chrome is in, whatever the section is called", () => {
		const sidebarOnlyRegistries = createTestRegistries();
		sidebarOnlyRegistries.objectMenu.register("rect", []);
		sidebarOnlyRegistries.propertyPanel.register("rect", [
			{
				id: "wording",
				label: { en: "Wording", ja: "文言" },
				items: [{ type: "textFormat" }],
			},
		]);

		const collapsed = stateOf({ isChromeExpanded: false });
		expect(runCommand(collapsed, "editLink", sidebarOnlyRegistries)).toBe(
			collapsed,
		);
		expect(
			runCommand(
				stateOf(
					expanded({
						isOpen: true,
						collapsedSectionIds: ["text", "wording"],
					}),
				),
				"editLink",
				sidebarOnlyRegistries,
			).propertyPanel.collapsedSectionIds,
		).toEqual(["text"]);
	});

	it("does not run in preview", () => {
		const state = stateOf({ previewOwner: "toggle" });
		expect(runCommand(state, "editLink")).toBe(state);
	});
});

describe("isEditLinkShortcut", () => {
	// The tests run outside a browser, so the platform reads as not a Mac.
	const keystroke = (modifiers: { shiftKey?: boolean; ctrlKey?: boolean }) => ({
		code: "KeyK",
		key: "k",
		ctrlKey: true,
		metaKey: false,
		shiftKey: false,
		altKey: false,
		...modifiers,
	});

	it("takes Ctrl+K alone", () => {
		expect(isEditLinkShortcut(keystroke({}))).toBe(true);
		expect(isEditLinkShortcut(keystroke({ shiftKey: true }))).toBe(false);
		expect(isEditLinkShortcut(keystroke({ ctrlKey: false }))).toBe(false);
	});
});
