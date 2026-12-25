import { describe, expect, it } from "vitest";

import {
	DEFAULT_TOOLBAR_HELP_SECTION,
	DEFAULT_TOOLBAR_HISTORY_SECTION,
	DEFAULT_TOOLBAR_PER_SIDEBAR_TOGGLES_SECTION,
	DEFAULT_TOOLBAR_SIDEBARS_SECTION,
	DEFAULT_TOOLBAR_VIEW_SECTION,
	type ToolbarSection,
} from "../../../ui/menu/Toolbar/toolbarSections";
import { filterPageToolbar } from "../utils/filterPageToolbar";

const slot = (id: string) => ({ type: "slot" as const, id, node: id });
const divider = { type: "divider" as const };
const command = (commandId: string) => ({
	type: "command" as const,
	commandId,
	icon: () => null,
});

/** Each pill as its items, a bar between two sections. */
const describePills = (sections?: ToolbarSection[]) => {
	const { start, end } = filterPageToolbar(sections);
	const describeSide = (side: typeof start) =>
		side
			.map(({ items }) =>
				items
					.map((item) => {
						switch (item.type) {
							case "slot":
								return item.id;
							case "command":
								return item.commandId;
							default:
								return item.type === "divider" ? "/" : item.type;
						}
					})
					.join(" "),
			)
			.join(" | ");
	return [describeSide(start), describeSide(end)];
};

const DEFAULT_SECTIONS = [
	DEFAULT_TOOLBAR_HISTORY_SECTION,
	DEFAULT_TOOLBAR_VIEW_SECTION,
	DEFAULT_TOOLBAR_HELP_SECTION,
	DEFAULT_TOOLBAR_PER_SIDEBAR_TOGGLES_SECTION,
	DEFAULT_TOOLBAR_SIDEBARS_SECTION,
];

describe("filterPageToolbar", () => {
	it("leaves undo, redo and the help where the host names no sections, and in the VSCode extension's", () => {
		const pills = describePills();
		expect(pills.join(" ").split(/[ /|]+/)).toEqual(
			expect.arrayContaining(["undo", "redo", "shortcutHelp"]),
		);
		expect(describePills(DEFAULT_SECTIONS)).toEqual(pills);
	});

	it("keeps the MCP viewer's menu and file label ahead of them", () => {
		const [start] = describePills([
			{ id: "file", items: [slot("host-menu"), slot("file-label")] },
			...DEFAULT_SECTIONS,
		]);
		expect(start).toMatch(/^host-menu file-label \| \/ undo redo/);
	});

	it("keeps the web editor's settings on the right, which a folded canvas hides", () => {
		const [start, end] = describePills([
			{ id: "file", items: [slot("file-menu"), divider] },
			...DEFAULT_SECTIONS.slice(0, 3),
			{
				id: "settings",
				align: "end",
				collapsedAlign: "hidden",
				items: [slot("settings")],
			},
			...DEFAULT_SECTIONS.slice(3),
		]);
		expect(start).toMatch(/^file-menu \| \/ undo redo/);
		expect(end).toMatch(/settings$/);
	});

	it("leaves no divider at an end nor beside another where something is gone", () => {
		expect(
			describePills([
				{
					id: "a",
					items: [
						command("zoomIn"),
						divider,
						slot("one"),
						divider,
						command("zoomOut"),
						divider,
						slot("two"),
						divider,
						command("zoomIn"),
					],
				},
				{ id: "b", items: [divider, command("zoomIn")] },
			]),
		).toEqual(["one / two", ""]);
	});

	it("has nothing where the host has nothing", () => {
		expect(filterPageToolbar([])).toEqual({ start: [], end: [] });
		expect(filterPageToolbar([DEFAULT_TOOLBAR_SIDEBARS_SECTION])).toEqual({
			start: [],
			end: [],
		});
	});
});
