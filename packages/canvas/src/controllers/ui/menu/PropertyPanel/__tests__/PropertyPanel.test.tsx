// @vitest-environment jsdom

import type { CanvasDoc } from "@jiscribe/doc";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CanvasLocaleContext } from "../../../../../foundation/i18n/CanvasLocaleContext";
import { defaultCanvasMessages } from "../../../../../foundation/i18n/CanvasMessages";
import { CanvasMessagesContext } from "../../../../../foundation/i18n/CanvasMessagesContext";
import type { ObjectState } from "../../../../../states/objects/base/ObjectState";
import type { CanvasControllerState } from "../../../../CanvasTypes";
import { buildChainDoc } from "../../../../commands/arrange/layout/__tests__/support/layoutFixtures";
import { createInitialControllerState } from "../../../../reducer/createInitialControllerState";
import type { CanvasRegistries } from "../../../../registries/CanvasRegistries";
import { CanvasRegistriesContext } from "../../../../registries/CanvasRegistriesContext";
import { createCanvasRegistries } from "../../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../../selection/__tests__/support/selectionOf";
import type { createSelectionStyleReader } from "../../../../style/walk/readSelectionStyle";
import { PropertyPanel } from "../PropertyPanel";

/** Every style kind a row has asked the panel's reader for, in order: a row asks each time it renders. */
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

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: ReturnType<typeof createRoot> | null = null;

const doNothing = () => {};

/** Mounts the panel for `canvasState`, or re-renders the mounted one with it. */
const renderPanel = (
	registries: CanvasRegistries,
	canvasState: CanvasControllerState,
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
				<CanvasLocaleContext.Provider value="en">
					<CanvasMessagesContext.Provider value={defaultCanvasMessages}>
						<PropertyPanel
							canvasState={canvasState}
							onStyleIntent={doNothing}
							onTransformUpdate={doNothing}
							onDocumentUpdate={doNothing}
							onMetaUpdate={doNothing}
							onLinkFieldFocus={doNothing}
						/>
					</CanvasMessagesContext.Provider>
				</CanvasLocaleContext.Provider>
			</CanvasRegistriesContext.Provider>,
		);
	});
	return container;
};

/** The panel's section ids, top to bottom, read off the collapse toggles of their headings. */
const renderSectionIds = (
	registries: CanvasRegistries,
	selectedIds: readonly string[],
): string[] => {
	const panel = renderPanel(registries, {
		...createInitialControllerState(buildChainDoc(), registries),
		selection: selectionOf(selectedIds),
	});
	return [...panel.querySelectorAll('[data-action^="toggle:"]')].map((header) =>
		(header.getAttribute("data-action") ?? "").slice("toggle:".length),
	);
};

/** A canvas registering none of the commands the Tidy up section offers. */
const withoutTidyUpCommands = () =>
	createCanvasRegistries({ commands: ["undo", "redo", "bringToFront"] });

afterEach(() => {
	act(() => root?.unmount());
	container?.remove();
	root = null;
	container = null;
	askedStyleIntentKinds.length = 0;
});

describe("PropertyPanel Tidy up section", () => {
	it("follows the Canvas section with nothing selected", () => {
		expect(renderSectionIds(createCanvasRegistries(), [])).toEqual([
			"canvas",
			"tidy-up",
		]);
	});

	it("follows the Arrange section, before Meta, for a selection", () => {
		const sectionIds = renderSectionIds(createCanvasRegistries(), ["rect-1"]);

		expect(sectionIds.slice(-3)).toEqual(["arrange", "tidy-up", "meta"]);
	});

	it("is left out with nothing selected when none of its commands is registered", () => {
		expect(renderSectionIds(withoutTidyUpCommands(), [])).toEqual(["canvas"]);
	});

	it("is left out for a selection when none of its commands is registered", () => {
		const sectionIds = renderSectionIds(withoutTidyUpCommands(), ["rect-1"]);

		expect(sectionIds).toContain("arrange");
		expect(sectionIds).not.toContain("tidy-up");
	});
});

describe("PropertyPanel style rows", () => {
	/** The kinds of the rows every selection below shows. */
	const STROKE_KINDS = [
		"stroke",
		"strokeWidth",
		"strokeDashType",
		"strokeOpacity",
	];
	const FILL_AND_TEXT_KINDS = [
		"fill",
		"fillOpacity",
		"fontFamily",
		"fontSize",
		"fontColor",
		"fontWeight",
		"fontStyle",
		"textAlign",
		"verticalAlign",
	];
	const registries = createCanvasRegistries();

	const styledDoc = {
		version: 1,
		root: [
			{ id: "rect-1", type: "rect", x: 0, y: 0, width: 80, height: 40 },
			{ id: "ellipse-1", type: "ellipse", cx: 200, cy: 20, rx: 40, ry: 20 },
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

	const selectedState = (selectedId: string): CanvasControllerState => ({
		...createInitialControllerState(styledDoc, registries),
		selection: selectionOf([selectedId]),
	});

	const withObjectFields = (
		state: CanvasControllerState,
		id: string,
		fields: Record<string, unknown>,
	): CanvasControllerState => ({
		...state,
		objects: {
			...state.objects,
			[id]: { ...state.objects[id], ...fields } as ObjectState,
		},
	});

	const fieldValue = (testId: string): string | undefined =>
		container?.querySelector<HTMLInputElement>(
			`[data-testid="property-field:${testId}"]`,
		)?.value;

	it.each([
		{
			selectedId: "rect-1",
			rowKinds: [...STROKE_KINDS, ...FILL_AND_TEXT_KINDS, "cornerRadius"],
		},
		{
			selectedId: "ellipse-1",
			rowKinds: [...STROKE_KINDS, ...FILL_AND_TEXT_KINDS, "textVerticalBasis"],
		},
		{
			selectedId: "polyline-1",
			rowKinds: [...STROKE_KINDS, "startArrow", "endArrow", "arrowScale"],
		},
	])(
		"does not re-render for a frame of a move drag of $selectedId",
		({ selectedId, rowKinds }) => {
			const state = {
				...selectedState(selectedId),
				drag: { kind: "move" } as CanvasControllerState["drag"],
			};
			renderPanel(registries, state);
			expect(askedStyleIntentKinds).toEqual(expect.arrayContaining(rowKinds));

			askedStyleIntentKinds.length = 0;
			renderPanel(registries, withObjectFields(state, selectedId, { cx: 500 }));

			// The rows that read the controller state do render, and one of them
			// (the aspect-ratio lock) reads a style kind of its own.
			expect(
				askedStyleIntentKinds.filter((kind) => kind !== "lockAspectRatio"),
			).toEqual([]);
		},
	);

	it("leaves the position row following the drag", () => {
		const state = {
			...selectedState("rect-1"),
			drag: { kind: "move" } as CanvasControllerState["drag"],
		};
		renderPanel(registries, state);
		const xBefore = Number(fieldValue("x"));

		const rect = state.objects["rect-1"] as ObjectState & { cx: number };
		renderPanel(
			registries,
			withObjectFields(state, "rect-1", { cx: rect.cx + 500 }),
		);

		expect(Number(fieldValue("x"))).toBe(xBefore + 500);
	});

	it("states a style changed outside a drag", () => {
		const state = selectedState("rect-1");
		renderPanel(registries, state);

		renderPanel(
			registries,
			withObjectFields(state, "rect-1", { strokeWidth: 7 }),
		);

		expect(fieldValue("strokeWidth")).toBe("7");
	});
});
