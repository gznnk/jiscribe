// @vitest-environment jsdom

import type { CanvasDoc } from "@jiscribe/doc";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CanvasControllerState } from "../../../../CanvasTypes";
import { createTestState } from "../../../../reducer/__tests__/support/createTestState";
import type { CanvasRegistries } from "../../../../registries/CanvasRegistries";
import { CanvasRegistriesContext } from "../../../../registries/CanvasRegistriesContext";
import {
	createCanvasRegistries,
	defaultCanvasRegistries,
} from "../../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../../selection/__tests__/support/selectionOf";
import type { createSelectionStyleReader } from "../../../../style/walk/readSelectionStyle";
import { ObjectMenu } from "../ObjectMenu";

/** Every style kind an item has asked the menu's reader for, in order: an item asks each time it renders. */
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
const renderMenu = (
	canvasState: CanvasControllerState,
	registries: CanvasRegistries = defaultCanvasRegistries,
): HTMLDivElement => {
	if (container === null) {
		container = document.createElement("div");
		document.body.appendChild(container);
		root = createRoot(container);
	}
	const mounted = root;
	act(() => {
		mounted?.render(
			<CanvasRegistriesContext.Provider value={registries}>
				<ObjectMenu canvasState={canvasState} onStyleIntent={doNothing} />
			</CanvasRegistriesContext.Provider>,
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
		{ id: "rect-1", type: "rect", x: 0, y: 0, width: 80, height: 40 },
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
	"alignment",
];
const POLYLINE_SECTION_IDS = [
	"arrow-head-start",
	"arrow-head-end",
	"line-color",
	"line-style",
];

const togglesOf = (menu: HTMLElement): string[] =>
	[...menu.querySelectorAll('[data-action^="toggle:"]')].map((button) =>
		(button.getAttribute("data-action") ?? "").slice("toggle:".length),
	);

describe("ObjectMenu style items", () => {
	it.each([
		{ selectedId: "rect-1", sectionIds: RECT_SECTION_IDS },
		{ selectedId: "polyline-1", sectionIds: POLYLINE_SECTION_IDS },
	])(
		"does not re-render as the view zooms under a selected $selectedId",
		({ selectedId, sectionIds }) => {
			const state = selectedState(selectedId);
			const menu = renderMenu(state);
			expect(togglesOf(menu)).toEqual(sectionIds);
			expect(askedStyleIntentKinds).not.toEqual([]);

			askedStyleIntentKinds.length = 0;
			renderMenu({ ...state, viewport: { ...state.viewport, zoom: 2 } });

			expect(askedStyleIntentKinds).toEqual([]);
		},
	);

	it.each([
		...RECT_SECTION_IDS.map((sectionId) => ({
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

// A `canvas` object has no style item, so the command buttons are the whole menu.
describe("ObjectMenu command buttons", () => {
	const canvasObject = (id: string) => ({
		id,
		type: "canvas",
		x: 0,
		y: 0,
		width: 80,
		height: 40,
		doc: { version: 1, root: [] },
	});
	const embeddedCanvasDoc = {
		version: 1,
		root: [
			canvasObject("canvas-1"),
			canvasObject("canvas-2"),
			{
				id: "group-1",
				type: "group",
				children: [canvasObject("canvas-3"), canvasObject("canvas-4")],
			},
		],
	} as unknown as CanvasDoc;

	const cases = [
		{ commandId: "openCanvas", selectedIds: ["canvas-1"] },
		{ commandId: "group", selectedIds: ["canvas-1", "canvas-2"] },
		{ commandId: "ungroup", selectedIds: ["group-1"] },
	];

	it.each(cases)(
		"offers $commandId for $selectedIds",
		({ commandId, selectedIds }) => {
			const menu = renderMenu(
				createTestState(embeddedCanvasDoc, {
					selection: selectionOf(selectedIds),
				}),
			);

			expect(
				[...menu.querySelectorAll("button")].map((button) =>
					button.getAttribute("data-action"),
				),
			).toEqual([`command:${commandId}`]);
		},
	);

	it.each(cases)(
		"draws no menu at all for $selectedIds where the host left $commandId out",
		({ commandId, selectedIds }) => {
			const commands = ["openCanvas", "group", "ungroup"].filter(
				(enabledId) => enabledId !== commandId,
			);
			const menu = renderMenu(
				createTestState(embeddedCanvasDoc, {
					selection: selectionOf(selectedIds),
				}),
				createCanvasRegistries({ commands }),
			);

			expect(menu.childElementCount).toBe(0);
		},
	);
});
