import type { CanvasDoc, RectDoc } from "@jiscribe/doc";
import { describe, expect, it, vi } from "vitest";

import {
	canvasToDoc,
	canvasToState,
} from "../../../../states/canvas/CanvasMapper";
import type { CanvasState } from "../../../../states/canvas/CanvasState";
import type { CanvasControllerState } from "../../../CanvasTypes";
import { createDocSnapshotFromState } from "../../../history/resolveDocSnapshot";
import {
	applyActions,
	testReducerRegistries,
} from "../../../reducer/__tests__/support/dispatch";
import { rectDoc } from "../../../reducer/__tests__/support/fixtures";
import {
	docObject,
	docOf,
	frameDoc,
	insideFrame,
	nestedDocOf,
	nudge,
	openedOn,
	outerDoc,
	savedDoc,
	select,
} from "../../../reducer/__tests__/support/nestedCanvas";
import { createTestRegistries } from "../../../registries/createCanvasRegistries";
import {
	EXPORT_FIT_PADDING,
	resolveExportOptions,
} from "../resolveExportOptions";

// Node has no canvas; stand in for the browser's serialization so only which
// background is painted is under test here (isOpaqueCssColor.test covers the
// opacity rule).
const BROWSER_SPELLINGS: Record<string, string> = {
	"#0b1220": "#0b1220",
	"#fafafa": "#fafafa",
	transparent: "rgba(0, 0, 0, 0)",
	"rgba(220, 38, 38, 0.5)": "rgba(220, 38, 38, 0.5)",
};

vi.mock("../../../../foundation/color/normalizeCssColor", () => ({
	normalizeCssColor: (color: string) => BROWSER_SPELLINGS[color] ?? null,
}));

/**
 * Verifies the conversion rules of resolveExportOptions (the pure function that
 * builds BuildExportSvgOptions from CanvasExportOptions at export time). SVG
 * generation and rasterization themselves are the responsibility of rendering/export/ and
 * are not covered here.
 */

const registries = createTestRegistries();

const createRectDoc = (id: string, x = 0, y = 0): RectDoc =>
	({
		id,
		type: "rect",
		x,
		y,
		width: 10,
		height: 10,
		rotation: 0,
		flipX: false,
		flipY: false,
	}) as unknown as RectDoc;

/** 800×600 of world at zoom 2, so a "viewport" region reads back as 400×300 of world. */
const testViewport = { minX: 20, minY: 10, width: 800, height: 600, zoom: 2 };

/** What the controller state adds to a document edited outside every canvas object. */
const outsideFieldsOf = (
	canvasState: CanvasState,
): Pick<CanvasControllerState, "viewport" | "enteredCanvas" | "history"> => ({
	viewport: testViewport,
	enteredCanvas: null,
	history: {
		past: [],
		present: createDocSnapshotFromState(canvasState),
		future: [],
	},
});

const openedOnDoc = (doc: CanvasDoc) => {
	const canvasState = canvasToState(
		doc,
		registries.objectMapper,
		registries.objectContentResizer,
	);
	return { ...canvasState, ...outsideFieldsOf(canvasState) };
};

const createStateWithRects = (...rects: RectDoc[]) => {
	const doc: CanvasDoc = {
		version: 1,
		root: rects,
	} as unknown as CanvasDoc;
	return openedOnDoc(doc);
};

const createStateWithRect = () => createStateWithRects(createRectDoc("rect-1"));

const emptyState = {
	objects: {},
	rootIds: [],
	...outsideFieldsOf({ objects: {}, rootIds: [] }),
};

describe("resolveExportOptions", () => {
	it("applies EXPORT_FIT_PADDING as the default margin around the content bounds", () => {
		const state = createStateWithRect();
		const options = resolveExportOptions(
			state,
			registries.objectMapper,
			registries,
		);
		expect(options.svgOptions.viewBox).toEqual({
			x: -EXPORT_FIT_PADDING,
			y: -EXPORT_FIT_PADDING,
			width: 10 + EXPORT_FIT_PADDING * 2,
			height: 10 + EXPORT_FIT_PADDING * 2,
		});
	});

	it("derives the viewBox from content bounds + the given margin", () => {
		const state = createStateWithRect();
		const options = resolveExportOptions(
			state,
			registries.objectMapper,
			registries,
			{
				margin: 5,
			},
		);
		expect(options.svgOptions.viewBox).toEqual({
			x: -5,
			y: -5,
			width: 20,
			height: 20,
		});
	});

	it("omits the viewBox on an empty canvas (falls back to the current view)", () => {
		const options = resolveExportOptions(
			emptyState,
			registries.objectMapper,
			registries,
		);
		expect(options.svgOptions.viewBox).toBeUndefined();
	});

	it("guarantees height 1 and centers content for a degenerate range (horizontal polyline only) with margin 0", () => {
		// zero-height content: a horizontal polyline at y=100
		const horizontalPolyline = {
			id: "poly-1",
			type: "polyline",
			points: [
				{ x: 0, y: 100 },
				{ x: 50, y: 100 },
			],
		};
		const state = {
			objects: { "poly-1": horizontalPolyline },
			rootIds: ["poly-1"],
		} as unknown as Parameters<typeof resolveExportOptions>[0];
		const options = resolveExportOptions(
			state,
			registries.objectMapper,
			registries,
			{
				margin: 0,
				includeSource: false,
			},
		);
		expect(options.svgOptions.viewBox).toEqual({
			x: 0,
			y: 99.5, // content (y=100) sits at the center of the height-1 band
			width: 50,
			height: 1,
		});
	});

	it("embeds the source doc by default", () => {
		const state = createStateWithRect();
		const options = resolveExportOptions(
			state,
			registries.objectMapper,
			registries,
		);
		expect(options.svgOptions.source?.root.map((obj) => obj.id)).toEqual([
			"rect-1",
		]);
	});

	it("embeds the whole file while inside a canvas object, as a save has it", () => {
		const inside = applyActions(insideFrame(), [
			...nudge("inner-1"),
			{
				type: "STYLE_INTENT",
				intent: { kind: "fill", color: "#ff0000" },
				commit: false,
			},
		]);

		const { source } = resolveExportOptions(
			inside,
			registries.objectMapper,
			registries,
		).svgOptions;

		expect(source).toEqual(savedDoc(inside));
		expect(source?.root.map(({ id }) => id)).toEqual([
			"outer-1",
			"outer-group",
			"frame-1",
			"frame-2",
		]);
		const innerObject = docObject(nestedDocOf(source!), "inner-1");
		expect(innerObject.x).toBe(1);
		expect(innerObject.fill).not.toBe("#ff0000");
	});

	it("leaves the outer document's kept nodes for the next save when exporting a subset inside", () => {
		const { objectMapper } = testReducerRegistries;
		// Committed once inside: until then a save hands back the document as opened.
		const inside = applyActions(insideFrame(), nudge("inner-1"));
		const docBefore = savedDoc(inside);

		const { source } = resolveExportOptions(
			inside,
			objectMapper,
			testReducerRegistries,
			{ region: { ids: ["inner-1"], isolate: true } },
		).svgOptions;

		expect(source?.root.map(({ id }) => id)).toEqual(["inner-1"]);
		const docAfter = savedDoc(applyActions(inside, nudge("inner-1")));
		expect(docObject(docAfter, "outer-1")).toBe(
			docObject(docBefore, "outer-1"),
		);
	});

	it("embeds the live document outside, a preview still pending included", () => {
		const previewing = applyActions(openedOn(outerDoc()), [
			select("outer-1"),
			{
				type: "STYLE_INTENT",
				intent: { kind: "fill", color: "#ff0000" },
				commit: false,
			},
		]);

		const { source } = resolveExportOptions(
			previewing,
			registries.objectMapper,
			registries,
		).svgOptions;

		expect(source).toEqual(
			canvasToDoc(previewing, registries.objectMapper, "file"),
		);
		expect(docObject(source!, "outer-1").fill).toBe("#ff0000");
	});

	it("omits the source when includeSource is false", () => {
		const state = createStateWithRect();
		const options = resolveExportOptions(
			state,
			registries.objectMapper,
			registries,
			{
				includeSource: false,
			},
		);
		expect(options.svgOptions.source).toBeUndefined();
	});

	it('takes the "viewport" region exactly, without the margin', () => {
		const state = createStateWithRect();
		const options = resolveExportOptions(
			state,
			registries.objectMapper,
			registries,
			{ region: "viewport", margin: 50 },
		);
		expect(options.svgOptions.viewBox).toEqual({
			x: 20,
			y: 10,
			width: 400,
			height: 300,
		});
	});

	it("fits an { ids } region to those objects alone, margin included", () => {
		const state = createStateWithRects(
			createRectDoc("rect-1"),
			createRectDoc("rect-2", 500, 500),
		);
		const options = resolveExportOptions(
			state,
			registries.objectMapper,
			registries,
			{ region: { ids: ["rect-2"] }, margin: 5 },
		);
		expect(options.svgOptions.viewBox).toEqual({
			x: 495,
			y: 495,
			width: 20,
			height: 20,
		});
	});

	it("throws when an { ids } region matches nothing to measure", () => {
		const state = createStateWithRect();
		expect(() =>
			resolveExportOptions(state, registries.objectMapper, registries, {
				region: { ids: ["missing"] },
			}),
		).toThrow(/nothing to export at ids \["missing"\]/);
	});

	it("throws for an { ids } region naming an object in a group held aside as opaque", () => {
		const doc = {
			version: 1,
			root: [
				createRectDoc("rect-1"),
				{
					id: "g1",
					type: "group",
					children: [
						createRectDoc("rect-2", 50, 0),
						{ id: "hexagram-1", type: "hexagram", x: 80, y: 0 },
					],
				},
			],
		} as unknown as CanvasDoc;
		const state = openedOnDoc(doc);
		expect(() =>
			resolveExportOptions(state, registries.objectMapper, registries, {
				region: { ids: ["rect-2"] },
			}),
		).toThrow(/nothing to export at ids \["rect-2"\]/);
	});

	it("takes a rect region exactly, without the margin", () => {
		const state = createStateWithRect();
		const options = resolveExportOptions(
			state,
			registries.objectMapper,
			registries,
			{ region: { x: 1, y: 2, width: 30, height: 40 }, margin: 50 },
		);
		expect(options.svgOptions.viewBox).toEqual({
			x: 1,
			y: 2,
			width: 30,
			height: 40,
		});
	});

	it('maps transparentBackground to "transparent", default to undefined (live theme background)', () => {
		expect(
			resolveExportOptions(emptyState, registries.objectMapper, registries, {
				transparentBackground: true,
			}).svgOptions.background,
		).toBe("transparent");
		expect(
			resolveExportOptions(emptyState, registries.objectMapper, registries)
				.svgOptions.background,
		).toBeUndefined();
	});

	describe("the background inside a canvas object", () => {
		/** Inside frame-1, the page `#fafafa` around a nested document of the given background. */
		const insideWithBackground = (nestedBackground: string | undefined) =>
			insideFrame({
				...docOf(
					frameDoc("frame-1", {
						...docOf(rectDoc("inner-1", 0, 0)),
						...(nestedBackground === undefined
							? {}
							: { background: nestedBackground }),
					} as CanvasDoc),
				),
				background: "#fafafa",
			} as CanvasDoc);

		const exportedBackground = (
			state: CanvasControllerState,
			options?: Parameters<typeof resolveExportOptions>[3],
		) =>
			resolveExportOptions(state, registries.objectMapper, registries, options)
				.svgOptions.background;

		it("is the nested document's own when it covers the page", () => {
			expect(exportedBackground(insideWithBackground("#0b1220"))).toBe(
				"#0b1220",
			);
		});

		it.each([undefined, "transparent", "rgba(220, 38, 38, 0.5)"])(
			"is left to the live svg, which paints the page, for %s",
			(nestedBackground) => {
				expect(
					exportedBackground(insideWithBackground(nestedBackground)),
				).toBeUndefined();
			},
		);

		it("is skipped all the same for a transparent export", () => {
			expect(
				exportedBackground(insideWithBackground("#0b1220"), {
					transparentBackground: true,
				}),
			).toBe("transparent");
		});

		it("is left to the live svg outside, which paints the document's own", () => {
			const outside = openedOn({
				...outerDoc(),
				background: "#fafafa",
			} as CanvasDoc);
			expect(exportedBackground(outside)).toBeUndefined();
		});
	});

	it("hands the document's meta name / description to the SVG as title / desc", () => {
		const state = {
			...createStateWithRect(),
			meta: { name: "Overview", description: "about it" },
		} as Parameters<typeof resolveExportOptions>[0];
		const { svgOptions } = resolveExportOptions(
			state,
			registries.objectMapper,
			registries,
		);
		expect(svgOptions.title).toBe("Overview");
		expect(svgOptions.description).toBe("about it");
		expect(
			resolveExportOptions(
				createStateWithRect(),
				registries.objectMapper,
				registries,
			).svgOptions.title,
		).toBeUndefined();
	});

	describe("view.padding", () => {
		const createStateWithViewPadding = (padding: Record<string, number>) => ({
			...createStateWithRect(),
			view: { padding },
		});

		it("frames a content region with the document's per-side padding", () => {
			const state = createStateWithViewPadding({
				top: 48,
				right: 64,
				bottom: 64,
				left: 64,
			});
			// The rect is 0,0..10,10.
			expect(
				resolveExportOptions(state, registries.objectMapper, registries)
					.svgOptions.viewBox,
			).toEqual({ x: -64, y: -48, width: 138, height: 122 });
		});

		it("treats a side the document left out as 0", () => {
			const state = createStateWithViewPadding({ left: 20 });
			expect(
				resolveExportOptions(state, registries.objectMapper, registries)
					.svgOptions.viewBox,
			).toEqual({ x: -20, y: 0, width: 30, height: 10 });
		});

		it("lets an explicit margin option override the document's padding", () => {
			const state = createStateWithViewPadding({ top: 48, left: 64 });
			expect(
				resolveExportOptions(state, registries.objectMapper, registries, {
					margin: 5,
				}).svgOptions.viewBox,
			).toEqual({ x: -5, y: -5, width: 20, height: 20 });
		});

		it("ignores the document's padding for a region taken exactly", () => {
			const state = createStateWithViewPadding({ top: 48, left: 64 });
			expect(
				resolveExportOptions(state, registries.objectMapper, registries, {
					region: "viewport",
				}).svgOptions.viewBox,
			).toEqual({ x: 20, y: 10, width: 400, height: 300 });
		});

		it("keeps EXPORT_FIT_PADDING for a document that declares no view", () => {
			const state = createStateWithRect();
			expect(state.view).toBeUndefined();
			expect(
				resolveExportOptions(state, registries.objectMapper, registries)
					.svgOptions.viewBox,
			).toEqual({
				x: -EXPORT_FIT_PADDING,
				y: -EXPORT_FIT_PADDING,
				width: 10 + EXPORT_FIT_PADDING * 2,
				height: 10 + EXPORT_FIT_PADDING * 2,
			});
		});

		it("keeps EXPORT_FIT_PADDING for a view that declares only an open mode", () => {
			const state = {
				...createStateWithRect(),
				view: { open: "fit-all" as const },
			};
			expect(
				resolveExportOptions(state, registries.objectMapper, registries)
					.svgOptions.viewBox?.x,
			).toBe(-EXPORT_FIT_PADDING);
		});
	});
	describe("isolated { ids } region", () => {
		/**
		 * Root, back to front: g (holding a at 0,0 and b at 100,0), c at 50,0
		 * between them, c-ab (a → b, bent down through y=300), c-ac (a → c),
		 * d at 500,500. a/b/c/d are 10×10.
		 */
		const createIsolationState = () => {
			const connectorDoc = (
				id: string,
				sourceId: string,
				targetId: string,
				points: { x: number; y: number }[],
			) => ({
				id,
				type: "connector",
				routing: "straight",
				points,
				source: { owner: { id: sourceId }, anchor: { kind: "center" } },
				target: { owner: { id: targetId }, anchor: { kind: "center" } },
			});
			const doc = {
				version: 1,
				meta: { name: "Isolated" },
				background: "#fafafa",
				root: [
					{
						id: "g",
						type: "group",
						children: [createRectDoc("a"), createRectDoc("b", 100, 0)],
					},
					createRectDoc("c", 50, 0),
					connectorDoc("c-ab", "a", "b", [{ x: 50, y: 300 }]),
					connectorDoc("c-ac", "a", "c", []),
					createRectDoc("d", 500, 500),
				],
			} as unknown as CanvasDoc;
			return openedOnDoc(doc);
		};

		const renderedIdsOf = (
			renderScope: ReturnType<typeof resolveExportOptions>["renderScope"],
		) => {
			if (renderScope === "all") {
				throw new Error("expected an isolated render scope");
			}
			return [...renderScope].sort();
		};

		it("renders everything for a region that is not isolated", () => {
			const state = createIsolationState();
			expect(
				resolveExportOptions(state, registries.objectMapper, registries, {
					region: { ids: ["g"] },
				}).renderScope,
			).toBe("all");
			expect(
				resolveExportOptions(state, registries.objectMapper, registries, {
					region: { ids: ["g"], isolate: false },
				}).renderScope,
			).toBe("all");
		});

		it("renders the named group with its children and the connectors between them, and nothing else", () => {
			const { renderScope } = resolveExportOptions(
				createIsolationState(),
				registries.objectMapper,
				registries,
				{ region: { ids: ["g"], isolate: true } },
			);
			expect(renderedIdsOf(renderScope)).toEqual(["a", "b", "c-ab", "g"]);
		});

		it("renders a named child of a group through its group, without the siblings", () => {
			const { renderScope } = resolveExportOptions(
				createIsolationState(),
				registries.objectMapper,
				registries,
				{ region: { ids: ["a"], isolate: true } },
			);
			// g is let through only so the gate reaches a; b stays out
			expect(renderedIdsOf(renderScope)).toEqual(["a", "g"]);
		});

		it("takes the attached connectors' routes into the extent", () => {
			const state = createIsolationState();
			const isolated = resolveExportOptions(
				state,
				registries.objectMapper,
				registries,
				{ region: { ids: ["g"], isolate: true }, margin: 0 },
			).svgOptions.viewBox;
			const cropped = resolveExportOptions(
				state,
				registries.objectMapper,
				registries,
				{ region: { ids: ["g"] }, margin: 0 },
			).svgOptions.viewBox;
			const withConnector = resolveExportOptions(
				state,
				registries.objectMapper,
				registries,
				{ region: { ids: ["g", "c-ab"] }, margin: 0 },
			).svgOptions.viewBox;
			expect(cropped?.height).toBe(10);
			expect(isolated).toEqual(withConnector);
			expect(isolated?.height).toBeGreaterThan(10);
		});

		it("embeds the drawn subset alone, keeping the document-wide fields", () => {
			const { svgOptions } = resolveExportOptions(
				createIsolationState(),
				registries.objectMapper,
				registries,
				{ region: { ids: ["c", "g"], isolate: true } },
			);
			expect(svgOptions.source?.background).toBe("#fafafa");
			expect(svgOptions.source?.meta).toEqual({ name: "Isolated" });
			expect(svgOptions.source?.root.map((obj) => obj.id)).toEqual([
				"g",
				"c",
				"c-ab",
				"c-ac",
			]);
		});

		it("embeds a named child of a group at the root, without the group", () => {
			const { svgOptions } = resolveExportOptions(
				createIsolationState(),
				registries.objectMapper,
				registries,
				{ region: { ids: ["a"], isolate: true } },
			);
			expect(svgOptions.source?.root.map((obj) => obj.id)).toEqual(["a"]);
		});

		it("counts an id inside another named group once, as part of that group", () => {
			const { svgOptions } = resolveExportOptions(
				createIsolationState(),
				registries.objectMapper,
				registries,
				{ region: { ids: ["a", "g"], isolate: true } },
			);
			expect(svgOptions.source?.root.map((obj) => obj.id)).toEqual([
				"g",
				"c-ab",
			]);
		});

		it("skips ids not on the canvas, and throws when none is", () => {
			const state = createIsolationState();
			const partlyMissing = resolveExportOptions(
				state,
				registries.objectMapper,
				registries,
				{ region: { ids: ["missing", "d"], isolate: true } },
			);
			expect(renderedIdsOf(partlyMissing.renderScope)).toEqual(["d"]);
			expect(() =>
				resolveExportOptions(state, registries.objectMapper, registries, {
					region: { ids: ["missing"], isolate: true },
				}),
			).toThrow(/nothing to export at ids \["missing"\]/);
		});
	});
});
