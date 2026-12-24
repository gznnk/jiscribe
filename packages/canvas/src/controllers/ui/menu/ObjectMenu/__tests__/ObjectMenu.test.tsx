// @vitest-environment jsdom

import type { CanvasDoc } from "@jiscribe/doc";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CanvasControllerState } from "../../../../CanvasTypes";
import { createTestState } from "../../../../reducer/__tests__/support/createTestState";
import { selectionOf } from "../../../../selection/__tests__/support/selectionOf";
import type { createSelectionStyleReader } from "../../../../style/walk/readSelectionStyle";
import { ObjectMenu } from "../ObjectMenu";

/** Every style kind the menu's reader has been asked for, in order: an item asks each time it renders, and so does the menu itself (MENU_OWN_KINDS). */
const askedStyleIntentKinds = vi.hoisted((): string[] => []);

vi.mock("../../../../style/walk/readSelectionStyle", async (importOriginal) => {
	const actual = await importOriginal<{
		createSelectionStyleReader: typeof createSelectionStyleReader;
	}>();
	return {
		...actual,
		createSelectionStyleReader: (
			...args: Parameters<typeof createSelectionStyleReader>
		) => {
			const readStyle = actual.createSelectionStyleReader(...args);
			return (kind: string) => {
				askedStyleIntentKinds.push(kind);
				return readStyle(kind);
			};
		},
	};
});

// Without this React treats every `act` below as unsupported and warns.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: ReturnType<typeof createRoot> | null = null;

const doNothing = () => {};

/** Mounts the menu for `canvasState`, or re-renders the mounted one with it. */
const renderMenu = (canvasState: CanvasControllerState): HTMLDivElement => {
	if (container === null) {
		container = document.createElement("div");
		document.body.appendChild(container);
		root = createRoot(container);
	}
	const mounted = root;
	act(() => {
		mounted?.render(
			<ObjectMenu
				canvasState={canvasState}
				onStyleIntent={doNothing}
				onSectionClose={doNothing}
				onLinkFieldFocus={doNothing}
			/>,
		);
	});
	return container;
};

afterEach(() => {
	act(() => root?.unmount());
	container?.remove();
	root = null;
	container = null;
	askedStyleIntentKinds.length = 0;
});

const styledDoc = {
	version: 1,
	root: [
		{
			id: "rect-1",
			type: "rect",
			x: 0,
			y: 0,
			width: 80,
			height: 40,
			text: "hello",
		},
		{
			id: "polyline-1",
			type: "polyline",
			points: [
				{ x: 0, y: 100 },
				{ x: 100, y: 100 },
			],
		},
	],
} as unknown as CanvasDoc;

const selectedState = (selectedId: string): CanvasControllerState =>
	createTestState(styledDoc, { selection: selectionOf([selectedId]) });

const RECT_SECTION_IDS = [
	"bg-color",
	"stroke-color",
	"border-style",
	"font-family",
	"font-size",
	"font-color",
	"highlight",
	"alignment",
];
const POLYLINE_SECTION_IDS = [
	"arrow-head-start",
	"arrow-head-end",
	"line-color",
	"line-style",
];

/** What the menu itself asks for, once each, on every render (useObjectMenuPosition). An item rendering again would add its own. */
const MENU_OWN_KINDS = ["highlight", "link"];

const togglesOf = (menu: HTMLElement): string[] =>
	[...menu.querySelectorAll('[data-action^="toggle:"]')].map((button) =>
		(button.getAttribute("data-action") ?? "").slice("toggle:".length),
	);

describe("ObjectMenu style items", () => {
	it.each([
		{
			selectedId: "rect-1",
			sectionIds: RECT_SECTION_IDS,
			itemKinds: [
				"fill",
				"stroke",
				"strokeWidth",
				"strokeDashType",
				"cornerRadius",
				"fontFamily",
				"fontSize",
				"fontColor",
				"fontWeight",
				"textAlign",
				"verticalAlign",
			],
		},
		{
			selectedId: "polyline-1",
			sectionIds: POLYLINE_SECTION_IDS,
			itemKinds: [
				"startArrow",
				"endArrow",
				"stroke",
				"strokeWidth",
				"strokeDashType",
			],
		},
	])(
		"does not re-render as the view zooms under a selected $selectedId",
		({ selectedId, sectionIds, itemKinds }) => {
			const state = selectedState(selectedId);
			const menu = renderMenu(state);
			expect(togglesOf(menu)).toEqual(sectionIds);
			expect(askedStyleIntentKinds).toEqual(expect.arrayContaining(itemKinds));

			askedStyleIntentKinds.length = 0;
			renderMenu({ ...state, viewport: { ...state.viewport, zoom: 2 } });

			expect(askedStyleIntentKinds).toEqual(MENU_OWN_KINDS);
		},
	);

	it.each([
		...[...RECT_SECTION_IDS, "link"].map((sectionId) => ({
			selectedId: "rect-1",
			sectionId,
		})),
		...POLYLINE_SECTION_IDS.map((sectionId) => ({
			selectedId: "polyline-1",
			sectionId,
		})),
	])(
		"opens the $sectionId dropdown alone when the state names it",
		({ selectedId, sectionId }) => {
			const state = selectedState(selectedId);
			const menu = renderMenu(state);
			expect(menu.querySelector('[data-action="panel"]')).toBeNull();

			renderMenu({ ...state, objectMenuOpenId: sectionId });

			const panels = [...menu.querySelectorAll('[data-action="panel"]')];
			expect(panels).toHaveLength(1);
			expect(
				panels[0].parentElement?.querySelector(
					`[data-action="toggle:${sectionId}"]`,
				),
			).not.toBeNull();
		},
	);
});
