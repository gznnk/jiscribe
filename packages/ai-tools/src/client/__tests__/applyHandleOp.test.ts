import type { ObjectOverlap, TextSlotMeasurement } from "@jiscribe/canvas";
import { afterEach, describe, expect, it, vi } from "vitest";

import { applyHandleOp } from "../applyHandleOp";
import { createFakeHandleControl, createIdleStatus } from "./fakeHandleControl";
import { createNestedDrawnDoc, EMPTY_DOC } from "./nestedDrawnDoc";

describe("applyHandleOp", () => {
	it("fails when no canvas is on screen", async () => {
		const result = await applyHandleOp(
			{ kind: "fitView", target: "all" },
			createFakeHandleControl({ isAvailable: () => false }),
			EMPTY_DOC,
		);

		expect(result.ok).toBe(false);
		expect(result.text).toContain("no canvas");
	});

	it("lists the ids it selected in the result", async () => {
		const result = await applyHandleOp(
			{ kind: "selectObjects", ids: ["rect-1", "rect-2"] },
			createFakeHandleControl(),
			EMPTY_DOC,
		);

		expect(result.ok).toBe(true);
		expect(result.text).toBe('selected "rect-1", "rect-2"');
	});

	it("refuses an id inside a nested canvas without reaching the canvas on screen", async () => {
		const selectObjects = vi.fn(() => ({
			selectedIds: ["rect-2"],
			ignoredIds: [],
		}));
		const result = await applyHandleOp(
			{ kind: "selectObjects", ids: ["rect-1", "rect-2"] },
			createFakeHandleControl({ selectObjects }),
			createNestedDrawnDoc(),
		);

		expect(result.ok).toBe(false);
		expect(result.text).toContain('"rect-2" inside canvas "canvas-1"');
		expect(result.text).toContain("the canvas on screen is the outer one");
		expect(result.text).not.toContain('"rect-1"');
		expect(selectObjects).not.toHaveBeenCalled();
	});

	it("refuses a single nested id given as id, as measureText takes it", async () => {
		const result = await applyHandleOp(
			{ kind: "measureText", id: "rect-2" },
			createFakeHandleControl(),
			createNestedDrawnDoc(),
		);

		expect(result.ok).toBe(false);
		expect(result.text).toContain('"rect-2" inside canvas "canvas-1"');
	});

	it("adds the ids it could not select, with the reason", async () => {
		const result = await applyHandleOp(
			{ kind: "selectObjects", ids: ["rect-1", "gone"] },
			createFakeHandleControl({
				selectObjects: () => ({
					selectedIds: ["rect-1"],
					ignoredIds: ["gone"],
				}),
			}),
			EMPTY_DOC,
		);

		expect(result.ok).toBe(true);
		expect(result.text).toContain('"gone"');
	});

	it("fails when it could select nothing at all", async () => {
		const result = await applyHandleOp(
			{ kind: "selectObjects", ids: ["gone"] },
			createFakeHandleControl({
				selectObjects: () => ({ selectedIds: [], ignoredIds: ["gone"] }),
			}),
			EMPTY_DOC,
		);

		expect(result.ok).toBe(false);
		expect(result.text).toContain('"gone"');
	});

	it("names preview among the reasons, since a canvas in preview selects nothing", async () => {
		const result = await applyHandleOp(
			{ kind: "selectObjects", ids: ["rect-1"] },
			createFakeHandleControl({
				selectObjects: () => ({ selectedIds: [], ignoredIds: ["rect-1"] }),
			}),
			EMPTY_DOC,
		);

		expect(result.ok).toBe(false);
		expect(result.text).toContain("preview");
	});

	it("takes an empty array as clearing the selection, and succeeds", async () => {
		const result = await applyHandleOp(
			{ kind: "selectObjects", ids: [] },
			createFakeHandleControl(),
			EMPTY_DOC,
		);

		expect(result).toEqual({ ok: true, text: "cleared the selection" });
	});

	it("reports the camera left by centerView as numbers", async () => {
		const result = await applyHandleOp(
			{ kind: "centerView", x: 100, y: 200, zoom: 2 },
			createFakeHandleControl({
				centerView: () => ({ minX: 50, minY: 100, zoom: 2 }),
			}),
			EMPTY_DOC,
		);

		expect(result.ok).toBe(true);
		expect(result.text).toContain("(100, 200)");
		expect(result.text).toContain("(50, 100)");
		expect(result.text).toContain("200% zoom");
	});

	it("fails naming which target it was asked for when there is nothing to fit to", async () => {
		const handleControl = createFakeHandleControl({ fitView: () => null });

		const all = await applyHandleOp(
			{ kind: "fitView", target: "all" },
			handleControl,
			EMPTY_DOC,
		);
		const selection = await applyHandleOp(
			{ kind: "fitView", target: "selection" },
			handleControl,
			EMPTY_DOC,
		);

		expect(all.ok).toBe(false);
		expect(all.text).toContain("empty");
		expect(selection.ok).toBe(false);
		expect(selection.text).toContain("nothing is selected");
	});

	it("passes the target straight on to fitView", async () => {
		const receivedTargets: string[] = [];
		const handleControl = createFakeHandleControl({
			fitView: (target) => {
				receivedTargets.push(target);
				return { minX: 0, minY: 0, zoom: 0.5 };
			},
		});

		const result = await applyHandleOp(
			{ kind: "fitView", target: "selection" },
			handleControl,
			EMPTY_DOC,
		);

		expect(receivedTargets).toEqual(["selection"]);
		expect(result.text).toContain("the selection");
		expect(result.text).toContain("50% zoom");
	});
});

describe("applyHandleOp (measuring)", () => {
	it("reports the size and the line count of text that fits", async () => {
		const result = await applyHandleOp(
			{ kind: "measureText", id: "rect-1" },
			createFakeHandleControl({
				measureText: () => ({
					textSlotId: "body",
					bounds: { x: 10, y: 20, width: 120, height: 40 },
					textSize: { width: 96, height: 36 },
					regionSize: { width: 120, height: 40 },
					lineCount: 2,
					isOverflowing: false,
				}),
			}),
			EMPTY_DOC,
		);

		expect(result.ok).toBe(true);
		expect(result.text).toContain('text slot "body" of "rect-1"');
		expect(result.text).toContain("2 line(s)");
		expect(result.text).toContain("96 x 36 px");
		expect(result.text).toContain("120 x 40 px");
		expect(result.text).toContain("(10, 20)");
		expect(result.text).toContain("it fits");
	});

	it("reports how much room overflowing text is short of, and how to fix it", async () => {
		const result = await applyHandleOp(
			{ kind: "measureText", id: "rect-1" },
			createFakeHandleControl({
				measureText: () => ({
					textSlotId: "body",
					bounds: { x: 10, y: 20, width: 120, height: 40 },
					textSize: { width: 180, height: 54 },
					regionSize: { width: 120, height: 40 },
					lineCount: 3,
					isOverflowing: true,
				}),
			}),
			EMPTY_DOC,
		);

		expect(result.ok).toBe(true);
		expect(result.text).toContain("clipping");
		expect(result.text).toContain("60 px of width and 14 px of height");
		expect(result.text).toContain("resize_objects");
		expect(result.text).toContain("fontSize");
		expect(result.text).toContain("set_texts");
	});

	it("says a body laid out as blocks has no line count, and carries the numbers on the outcome", async () => {
		const measurement = {
			textSlotId: "body",
			bounds: { x: 0, y: 0, width: 200, height: 80 },
			textSize: { width: 200, height: 132.5 },
			regionSize: { width: 200, height: 80 },
			lineCount: null,
			isOverflowing: true,
		};
		const result = await applyHandleOp(
			{ kind: "measureText", id: "md-1" },
			createFakeHandleControl({ measureText: () => measurement }),
			EMPTY_DOC,
		);

		expect(result.ok).toBe(true);
		expect(result.text).toContain("laid out as HTML blocks (no line count)");
		expect(result.text).not.toContain("line(s)");
		expect(result.text).toContain("52.5 px of height");
		expect(result.textMeasurement).toEqual(measurement);
	});

	it("measures again once fonts still loading have settled", async () => {
		let resolveFontsReady = (): void => {};
		const fontsReady = new Promise<void>((resolve) => {
			resolveFontsReady = resolve;
		});
		vi.stubGlobal("document", {
			fonts: { status: "loading", ready: fontsReady },
		});
		try {
			const measureText = vi
				.fn()
				.mockReturnValueOnce({
					textSlotId: "body",
					bounds: { x: 0, y: 0, width: 200, height: 80 },
					textSize: { width: 200, height: 70 },
					regionSize: { width: 200, height: 80 },
					lineCount: null,
					isOverflowing: false,
				})
				.mockReturnValueOnce({
					textSlotId: "body",
					bounds: { x: 0, y: 0, width: 200, height: 80 },
					textSize: { width: 200, height: 90 },
					regionSize: { width: 200, height: 80 },
					lineCount: null,
					isOverflowing: true,
				});
			const pending = applyHandleOp(
				{ kind: "measureText", id: "md-1" },
				createFakeHandleControl({ measureText }),
				EMPTY_DOC,
			);
			resolveFontsReady();
			const result = await pending;

			expect(measureText).toHaveBeenCalledTimes(2);
			expect(result.textMeasurement?.isOverflowing).toBe(true);
			expect(result.text).toContain("10 px of height");
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it("measures once when the fonts have already loaded", async () => {
		vi.stubGlobal("document", {
			fonts: { status: "loaded", ready: Promise.resolve() },
		});
		try {
			const measureText = vi.fn().mockReturnValue({
				textSlotId: "body",
				bounds: { x: 0, y: 0, width: 120, height: 40 },
				textSize: { width: 96, height: 36 },
				regionSize: { width: 120, height: 40 },
				lineCount: 2,
				isOverflowing: false,
			});
			await applyHandleOp(
				{ kind: "measureText", id: "rect-1" },
				createFakeHandleControl({ measureText }),
				EMPTY_DOC,
			);

			expect(measureText).toHaveBeenCalledTimes(1);
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it("fails listing every reason when there is no text to measure", async () => {
		const result = await applyHandleOp(
			{ kind: "measureText", id: "gone", slot: "title" },
			createFakeHandleControl(),
			EMPTY_DOC,
		);

		expect(result.ok).toBe(false);
		expect(result.text).toContain('"gone"');
		expect(result.text).toContain('slot "title"');
		expect(result.text).toContain("describe_canvas");
	});

	// Canvas order (widest shared area first) interleaves the three groups
	const mixedOverlaps: ObjectOverlap[] = [
		{
			ids: ["client", "client-dup"],
			overlap: { x: 80, y: 420, width: 160, height: 80 },
			covers: "both",
		},
		{
			ids: ["frame", "box-c"],
			overlap: { x: 0, y: 0, width: 100, height: 100 },
			covers: "first",
		},
		{
			ids: ["box-a", "box-b"],
			overlap: { x: 30, y: 40, width: 50, height: 20 },
			covers: null,
		},
		{
			ids: ["icon", "card"],
			overlap: { x: 200, y: 0, width: 20, height: 20 },
			covers: "second",
		},
		{
			ids: ["box-d", "box-e"],
			overlap: { x: 300, y: 0, width: 10, height: 10 },
			covers: null,
		},
	];
	const containedOnly: ObjectOverlap[] = [
		{
			ids: ["frame", "box-c"],
			overlap: { x: 0, y: 0, width: 40, height: 10 },
			covers: "first",
		},
	];
	const OVERLAP_ACTIONS_LINE =
		"Overlaps are allowed; where one was not meant, open the layout up with translate_objects, re-place shapes with set_positions, or remove a shape placed twice with delete_objects.";

	it("reports same-box pairs, then partial overlaps, and only counts containments, with no verdict on any", async () => {
		const result = await applyHandleOp(
			{ kind: "findOverlaps" },
			createFakeHandleControl({ findOverlaps: () => mixedOverlaps }),
			EMPTY_DOC,
		);

		expect(result.ok).toBe(true);
		expect(result.text.split("\n")).toEqual([
			"1 pair(s) occupying the same box:",
			'- "client" and "client-dup" both occupy (80, 420) 160 x 80 px',
			"2 partly overlapping pair(s), widest overlap first:",
			'- "box-a" and "box-b" share (30, 40) 50 x 20 px',
			'- "box-d" and "box-e" share (300, 0) 10 x 10 px',
			"2 pair(s) where one box contains the other are not listed (includeContained: true lists them).",
			OVERLAP_ACTIONS_LINE,
		]);
		expect(result.text).not.toMatch(/usually|mistake|deliberate|duplicate/);
	});

	it("lists the containments last, naming which box contains which, with includeContained", async () => {
		const result = await applyHandleOp(
			{ kind: "findOverlaps", includeContained: true },
			createFakeHandleControl({ findOverlaps: () => mixedOverlaps }),
			EMPTY_DOC,
		);

		expect(result.ok).toBe(true);
		expect(result.text.split("\n").slice(5)).toEqual([
			"2 pair(s) where one box contains the other, widest overlap first:",
			'- "frame" and "box-c" share (0, 0) 100 x 100 px; "frame" contains "box-c" entirely',
			'- "icon" and "card" share (200, 0) 20 x 20 px; "card" contains "icon" entirely',
			OVERLAP_ACTIONS_LINE,
		]);
	});

	it.each([
		[
			false,
			[
				"1 pair(s) where one box contains the other are not listed (includeContained: true lists them).",
			],
		],
		[
			true,
			[
				"1 pair(s) where one box contains the other, widest overlap first:",
				'- "frame" and "box-c" share (0, 0) 40 x 10 px; "frame" contains "box-c" entirely',
			],
		],
	])(
		"says nothing else overlaps and offers no fix when only containments are found (includeContained: %s)",
		async (includeContained, containmentLines) => {
			const result = await applyHandleOp(
				{ kind: "findOverlaps", includeContained },
				createFakeHandleControl({ findOverlaps: () => containedOnly }),
				EMPTY_DOC,
			);

			expect(result.ok).toBe(true);
			expect(result.text.split("\n")).toEqual([
				"no pair(s) occupying the same box or partly overlapping",
				...containmentLines,
			]);
		},
	);

	it("succeeds on no overlaps at all, and names what it never compared", async () => {
		const all = await applyHandleOp(
			{ kind: "findOverlaps" },
			createFakeHandleControl(),
			EMPTY_DOC,
		);
		const named = await applyHandleOp(
			{ kind: "findOverlaps", ids: ["box-a", "box-b"] },
			createFakeHandleControl(),
			EMPTY_DOC,
		);

		expect(all.ok).toBe(true);
		expect(all.text).toContain("no two shapes on the canvas overlap");
		expect(all.text).toContain("connectors and groups");
		expect(named.ok).toBe(true);
		expect(named.text).toContain(
			"none of the 2 shape(s) named overlaps another",
		);
		expect(named.text).toContain("check the ids");
	});

	it("returns a connector route as its vertices in order", async () => {
		const result = await applyHandleOp(
			{ kind: "measureConnectorPath", id: "c-1" },
			createFakeHandleControl({
				measureConnectorPath: () => [
					{ x: 10, y: 20 },
					{ x: 60, y: 20 },
					{ x: 60, y: 90 },
				],
			}),
			EMPTY_DOC,
		);

		expect(result.ok).toBe(true);
		expect(result.text).toContain("3 point(s)");
		expect(result.text).toContain("(10, 20) -> (60, 20) -> (60, 90)");
		expect(result.text).toContain(
			"approximate the curve and are not its vertices: read those from get_object's points",
		);
	});

	it("fails listing every reason on a connector it cannot trace", async () => {
		const result = await applyHandleOp(
			{ kind: "measureConnectorPath", id: "rect-1" },
			createFakeHandleControl(),
			EMPTY_DOC,
		);

		expect(result.ok).toBe(false);
		expect(result.text).toContain('"rect-1"');
		expect(result.text).toContain("not a connector");
	});

	it("reports what is drawn down to its right and bottom edges", async () => {
		const result = await applyHandleOp(
			{ kind: "measureVisualBounds", ids: ["box-a", "box-b"] },
			createFakeHandleControl({
				measureVisualBounds: () => ({ x: 10, y: 20, width: 300, height: 140 }),
			}),
			EMPTY_DOC,
		);

		expect(result.ok).toBe(true);
		expect(result.text).toContain(
			'"box-a", "box-b" draw within (10, 20) 300 x 140 px',
		);
		expect(result.text).toContain("right edge is x 310");
		expect(result.text).toContain("bottom edge y 160");
	});

	it("fails when nothing drawn can be measured", async () => {
		const result = await applyHandleOp(
			{ kind: "measureVisualBounds", ids: ["gone"] },
			createFakeHandleControl(),
			EMPTY_DOC,
		);

		expect(result.ok).toBe(false);
		expect(result.text).toContain('"gone"');
		expect(result.text).toContain("none of those ids is on the canvas");
	});

	it("fails on a measurement too when no canvas is on screen", async () => {
		const result = await applyHandleOp(
			{ kind: "findOverlaps" },
			createFakeHandleControl({ isAvailable: () => false }),
			EMPTY_DOC,
		);

		expect(result.ok).toBe(false);
		expect(result.text).toContain("no canvas");
	});
});

describe("applyHandleOp (reading and writing the view)", () => {
	it("reports the camera, the size of the screen and the visible region on getView", async () => {
		const result = await applyHandleOp(
			{ kind: "getView" },
			createFakeHandleControl({
				getView: () => ({
					viewport: { minX: -50, minY: 20, width: 800, height: 600, zoom: 2 },
					visibleWorldRect: { x: -50, y: 20, width: 400, height: 300 },
				}),
			}),
			EMPTY_DOC,
		);

		expect(result.ok).toBe(true);
		expect(result.text).toContain("starts at (-50, 20)");
		expect(result.text).toContain("200% zoom");
		expect(result.text).toContain("800 x 600 screen px");
		expect(result.text).toContain("(-50, 20) 400 x 300 px");
		expect(result.text).toContain("right edge is x 350");
		expect(result.text).toContain("set_view");
	});

	it("applies the camera given to setView as it is", async () => {
		const receivedCameras: unknown[] = [];
		const result = await applyHandleOp(
			{ kind: "setView", minX: 100, minY: 200, zoom: 0.5 },
			createFakeHandleControl({
				setView: (camera) => {
					receivedCameras.push(camera);
					return camera;
				},
			}),
			EMPTY_DOC,
		);

		expect(receivedCameras).toEqual([{ minX: 100, minY: 200, zoom: 0.5 }]);
		expect(result.ok).toBe(true);
		expect(result.text).toContain("starts at (100, 200)");
		expect(result.text).toContain("50% zoom");
	});

	it("takes a rect on fitView too, and says the rect fitted and what actually shows are different", async () => {
		const receivedRects: unknown[] = [];
		const result = await applyHandleOp(
			{ kind: "fitView", rect: { x: 0, y: 0, width: 400, height: 300 } },
			createFakeHandleControl({
				fitViewToRect: (rect) => {
					receivedRects.push(rect);
					return { minX: -20, minY: 0, zoom: 1 };
				},
			}),
			EMPTY_DOC,
		);

		expect(receivedRects).toEqual([{ x: 0, y: 0, width: 400, height: 300 }]);
		expect(result.ok).toBe(true);
		expect(result.text).toContain("(0, 0) 400 x 300 px");
		expect(result.text).toContain("get_view");
	});

	it("fails on a rect with no extent", async () => {
		const result = await applyHandleOp(
			{ kind: "fitView", rect: { x: 10, y: 10, width: 0, height: 0 } },
			createFakeHandleControl({ fitViewToRect: () => null }),
			EMPTY_DOC,
		);

		expect(result.ok).toBe(false);
		expect(result.text).toContain("no extent");
	});

	it("fits the view around what the ids draw", async () => {
		const measuredIds: unknown[] = [];
		const receivedRects: unknown[] = [];
		const result = await applyHandleOp(
			{ kind: "fitView", ids: ["a", "b"] },
			createFakeHandleControl({
				measureVisualBounds: (ids) => {
					measuredIds.push(ids);
					return { x: 10, y: 20, width: 300, height: 100 };
				},
				fitViewToRect: (rect) => {
					receivedRects.push(rect);
					return { minX: 0, minY: -50, zoom: 2 };
				},
			}),
			EMPTY_DOC,
		);

		expect(measuredIds).toEqual([["a", "b"]]);
		expect(receivedRects).toEqual([{ x: 10, y: 20, width: 300, height: 100 }]);
		expect(result.ok).toBe(true);
		expect(result.text).toContain('"a", "b"');
		expect(result.text).toContain("(10, 20) 300 x 100 px");
		expect(result.text).toContain("200% zoom");
	});

	it("fails on ids that draw nothing, and leaves the view alone", async () => {
		let fitCount = 0;
		const result = await applyHandleOp(
			{ kind: "fitView", ids: ["missing"] },
			createFakeHandleControl({
				measureVisualBounds: () => null,
				fitViewToRect: () => {
					fitCount += 1;
					return { minX: 0, minY: 0, zoom: 1 };
				},
			}),
			EMPTY_DOC,
		);

		expect(result.ok).toBe(false);
		expect(result.text).toContain('nothing to frame at "missing"');
		expect(fitCount).toBe(0);
	});

	it("refuses fitView given ids together with another region field", async () => {
		const result = await applyHandleOp(
			{ kind: "fitView", target: "selection", ids: ["a"] },
			createFakeHandleControl(),
			EMPTY_DOC,
		);

		expect(result.ok).toBe(false);
		expect(result.text).toContain("at most one of target, ids and rect");
	});

	it("refuses fitView given both a target and a rect, and given neither", async () => {
		const handleControl = createFakeHandleControl();

		const both = await applyHandleOp(
			{
				kind: "fitView",
				target: "all",
				rect: { x: 0, y: 0, width: 10, height: 10 },
			},
			handleControl,
			EMPTY_DOC,
		);
		const neither = await applyHandleOp(
			{ kind: "fitView" },
			handleControl,
			EMPTY_DOC,
		);

		expect(both.ok).toBe(false);
		expect(both.text).toContain("at most one of target, ids and rect");
		expect(neither.ok).toBe(false);
		expect(neither.text).toContain("nothing was given");
	});
});

describe("applyHandleOp (hit testing, selection, status)", () => {
	it("lists the ids hit from the front back", async () => {
		const receivedTargets: unknown[] = [];
		const result = await applyHandleOp(
			{ kind: "hitTest", point: { x: 120, y: 80 }, tolerance: 8 },
			createFakeHandleControl({
				hitTest: (target, tolerance) => {
					receivedTargets.push({ target, tolerance });
					return ["rect-2", "rect-1"];
				},
			}),
			EMPTY_DOC,
		);

		expect(receivedTargets).toEqual([
			{ target: { x: 120, y: 80 }, tolerance: 8 },
		]);
		expect(result.ok).toBe(true);
		expect(result.text).toContain('"rect-2", "rect-1" at (120, 80)');
		expect(result.text).toContain(
			'"rect-2" is what a click there would land on',
		);
	});

	it("writes a rect target in the rect form", async () => {
		const result = await applyHandleOp(
			{ kind: "hitTest", rect: { x: 0, y: 0, width: 200, height: 100 } },
			createFakeHandleControl({ hitTest: () => ["rect-1"] }),
			EMPTY_DOC,
		);

		expect(result.text).toContain("(0, 0) 200 x 100 px");
	});

	it("succeeds at a coordinate with nothing there (no results is not a failure)", async () => {
		const result = await applyHandleOp(
			{ kind: "hitTest", point: { x: 900, y: 900 } },
			createFakeHandleControl(),
			EMPTY_DOC,
		);

		expect(result.ok).toBe(true);
		expect(result.text).toContain("nothing is drawn at (900, 900)");
		expect(result.text).toContain("free");
	});

	it("fails on a hit test given neither a point nor a rect", async () => {
		const result = await applyHandleOp(
			{ kind: "hitTest" },
			createFakeHandleControl(),
			EMPTY_DOC,
		);

		expect(result.ok).toBe(false);
		expect(result.text).toContain("nothing was given to test");
	});

	it("reports the selected ids together with how many there are", async () => {
		const result = await applyHandleOp(
			{ kind: "getSelection" },
			createFakeHandleControl({ getSelectedIds: () => ["rect-1", "rect-2"] }),
			EMPTY_DOC,
		);

		expect(result.ok).toBe(true);
		expect(result.text).toContain("2 object(s) selected");
		expect(result.text).toContain('"rect-1", "rect-2"');
	});

	it("succeeds on nothing selected, and adds what to do next", async () => {
		const result = await applyHandleOp(
			{ kind: "getSelection" },
			createFakeHandleControl(),
			EMPTY_DOC,
		);

		expect(result.ok).toBe(true);
		expect(result.text).toContain("nothing is selected");
		expect(result.text).toContain("select_objects");
	});

	it("names the text being edited and the drag in the interaction status", async () => {
		const result = await applyHandleOp(
			{ kind: "getInteractionStatus" },
			createFakeHandleControl({
				getInteractionStatus: () => ({
					drag: "move",
					isInertialScrolling: false,
					editingTextId: "rect-1",
					drawingShapeType: null,
					isDrawingPath: false,
					modal: null,
					isPreviewing: false,
					enteredCanvasId: null,
					isBusy: true,
				}),
			}),
			EMPTY_DOC,
		);

		expect(result.ok).toBe(true);
		expect(result.text).toContain('typing in "rect-1"');
		expect(result.text).toContain('a "move" drag is in progress');
		expect(result.text).toContain("Hold off on edits");
	});

	it("asks to hold off on edits while only a text is open", async () => {
		const result = await applyHandleOp(
			{ kind: "getInteractionStatus" },
			createFakeHandleControl({
				getInteractionStatus: () => ({
					drag: null,
					isInertialScrolling: false,
					editingTextId: "rect-1",
					drawingShapeType: null,
					isDrawingPath: false,
					modal: null,
					isPreviewing: false,
					enteredCanvasId: null,
					isBusy: true,
				}),
			}),
			EMPTY_DOC,
		);

		expect(result.text).toContain("Hold off on edits");
	});

	it("asks to hold off on edits while only a drag is under way", async () => {
		const result = await applyHandleOp(
			{ kind: "getInteractionStatus" },
			createFakeHandleControl({
				getInteractionStatus: () => ({
					drag: "move",
					isInertialScrolling: false,
					editingTextId: null,
					drawingShapeType: null,
					isDrawingPath: false,
					modal: null,
					isPreviewing: false,
					enteredCanvasId: null,
					isBusy: true,
				}),
			}),
			EMPTY_DOC,
		);

		expect(result.text).toContain('a "move" drag is in progress');
		expect(result.text).toContain("Hold off on edits");
	});

	it("asks to hold off on edits while the user places a polygon's vertices", async () => {
		const result = await applyHandleOp(
			{ kind: "getInteractionStatus" },
			createFakeHandleControl({
				getInteractionStatus: () => ({
					drag: null,
					isInertialScrolling: false,
					editingTextId: null,
					drawingShapeType: "polygon",
					isDrawingPath: true,
					modal: null,
					isPreviewing: false,
					enteredCanvasId: null,
					isBusy: true,
				}),
			}),
			EMPTY_DOC,
		);

		expect(result.text).toContain(
			"the user is placing the vertices of a polygon",
		);
		expect(result.text).not.toContain("drawing tool is armed");
		expect(result.text).toContain("Hold off on edits");
	});

	it("asks for no hold while a drawing tool is only armed", async () => {
		const result = await applyHandleOp(
			{ kind: "getInteractionStatus" },
			createFakeHandleControl({
				getInteractionStatus: () => ({
					drag: null,
					isInertialScrolling: false,
					editingTextId: null,
					drawingShapeType: "polygon",
					isDrawingPath: false,
					modal: null,
					isPreviewing: false,
					enteredCanvasId: null,
					isBusy: false,
				}),
			}),
			EMPTY_DOC,
		);

		expect(result.text).toContain("the polygon drawing tool is armed");
		expect(result.text).not.toContain("Hold off");
	});

	it("asks for no hold while the view only coasts from a pan", async () => {
		const result = await applyHandleOp(
			{ kind: "getInteractionStatus" },
			createFakeHandleControl({
				getInteractionStatus: () => ({
					drag: null,
					isInertialScrolling: true,
					editingTextId: null,
					drawingShapeType: null,
					isDrawingPath: false,
					modal: null,
					isPreviewing: false,
					enteredCanvasId: null,
					isBusy: true,
				}),
			}),
			EMPTY_DOC,
		);

		expect(result.text).toContain("the view is still coasting");
		expect(result.text).not.toContain("Hold off");
	});

	it("says the canvas is in preview and keeps the selection empty", async () => {
		const result = await applyHandleOp(
			{ kind: "getInteractionStatus" },
			createFakeHandleControl({
				getInteractionStatus: () => ({
					drag: null,
					isInertialScrolling: false,
					editingTextId: null,
					drawingShapeType: null,
					isDrawingPath: false,
					modal: null,
					isPreviewing: true,
					enteredCanvasId: null,
					isBusy: false,
				}),
			}),
			EMPTY_DOC,
		);

		expect(result).toEqual({
			ok: true,
			text: "no text is open in the editor; no drag is in progress; the canvas is in preview: it pans and zooms only, and the selection stays empty.",
		});
	});

	it("reports nothing going on without calling it safe to write", async () => {
		const result = await applyHandleOp(
			{ kind: "getInteractionStatus" },
			createFakeHandleControl(),
			EMPTY_DOC,
		);

		expect(result).toEqual({
			ok: true,
			text: "no text is open in the editor; no drag is in progress.",
		});
	});
});

describe("applyHandleOp (coordinate conversion)", () => {
	it("converts a client coordinate into a world coordinate", async () => {
		const result = await applyHandleOp(
			{ kind: "toWorld", x: 320, y: 240 },
			createFakeHandleControl({ toWorld: () => ({ x: 100, y: 50 }) }),
			EMPTY_DOC,
		);

		expect(result.ok).toBe(true);
		expect(result.text).toContain("client (320, 240) is world (100, 50)");
	});

	it("gives a different reason for a conversion before mounting than for no canvas at all", async () => {
		const result = await applyHandleOp(
			{ kind: "toWorld", x: 320, y: 240 },
			createFakeHandleControl({ toWorld: () => null }),
			EMPTY_DOC,
		);

		expect(result.ok).toBe(false);
		expect(result.text).toContain("has not finished mounting");
		expect(result.text).not.toContain("no canvas");
	});

	it("converts a world coordinate into a client one, and adds that it goes stale at once", async () => {
		const result = await applyHandleOp(
			{ kind: "toClient", x: 100, y: 50 },
			createFakeHandleControl({ toClient: () => ({ x: 320, y: 240 }) }),
			EMPTY_DOC,
		);

		expect(result.ok).toBe(true);
		expect(result.text).toContain("world (100, 50) is client (320, 240)");
		expect(result.text).toContain("pan and zoom");
	});

	it("gives that same reason for the conversion back before mounting", async () => {
		const result = await applyHandleOp(
			{ kind: "toClient", x: 100, y: 50 },
			createFakeHandleControl(),
			EMPTY_DOC,
		);

		expect(result.ok).toBe(false);
		expect(result.text).toContain("has not finished mounting");
	});
});

describe("applyHandleOp while the user is inside a canvas object", () => {
	const INSIDE_NOTE = 'The user is inside canvas "canvas-1"';

	const createInsideControl = (
		overrides: Parameters<typeof createFakeHandleControl>[0] = {},
	) =>
		createFakeHandleControl({
			getInteractionStatus: () => createIdleStatus("canvas-1"),
			...overrides,
		});

	const TEXT_MEASUREMENT: TextSlotMeasurement = {
		textSlotId: "body",
		bounds: { x: 0, y: 0, width: 120, height: 40 },
		textSize: { width: 96, height: 36 },
		regionSize: { width: 120, height: 40 },
		lineCount: 2,
		isOverflowing: false,
	};

	it.each<Parameters<typeof applyHandleOp>[0]>([
		{ kind: "selectObjects", ids: ["rect-2"] },
		{ kind: "selectObjects", ids: [] },
		{ kind: "centerView", x: 0, y: 0 },
		{ kind: "setView", minX: 0, minY: 0, zoom: 1 },
		{ kind: "getView" },
		{ kind: "fitView", target: "all" },
		{ kind: "measureText", id: "rect-2" },
		{ kind: "findOverlaps" },
		{ kind: "measureConnectorPath", id: "line-1" },
		{ kind: "measureVisualBounds", ids: ["rect-2"] },
		{ kind: "hitTest", point: { x: 0, y: 0 } },
		{ kind: "getSelection" },
		{ kind: "toWorld", x: 0, y: 0 },
		{ kind: "toClient", x: 0, y: 0 },
	])("says whose document the answer to $kind is about, once", async (op) => {
		const inside = await applyHandleOp(
			op,
			createInsideControl({
				measureText: () => TEXT_MEASUREMENT,
				toWorld: () => ({ x: 1, y: 2 }),
				toClient: () => ({ x: 1, y: 2 }),
			}),
			createNestedDrawnDoc(),
		);

		expect(inside.text.split(INSIDE_NOTE)).toHaveLength(2);
		expect(inside.text).toContain("Ask the user to leave it (Escape)");
	});

	it("adds the note to a failure too, and nothing else", async () => {
		const op = {
			kind: "measureVisualBounds",
			ids: ["drawn-a-moment-ago"],
		} as const;
		const outside = await applyHandleOp(
			{ ...op, ids: [...op.ids] },
			createFakeHandleControl(),
			createNestedDrawnDoc(),
		);
		const inside = await applyHandleOp(
			{ ...op, ids: [...op.ids] },
			createInsideControl(),
			createNestedDrawnDoc(),
		);

		expect(inside.ok).toBe(false);
		expect(outside.text).not.toContain("The user is inside");
		expect(inside.text.startsWith(`${outside.text}\n${INSIDE_NOTE}`)).toBe(
			true,
		);
	});

	it("refuses an outer id with no note beside the refusal, which says it itself", async () => {
		const result = await applyHandleOp(
			{ kind: "measureVisualBounds", ids: ["rect-1"] },
			createInsideControl(),
			createNestedDrawnDoc(),
		);

		expect(result.ok).toBe(false);
		expect(result.text).toContain('"rect-1" on the outer canvas');
		expect(result.text).not.toContain(INSIDE_NOTE);
	});

	it("adds no note with no canvas on screen", async () => {
		const result = await applyHandleOp(
			{ kind: "getView" },
			createInsideControl({ isAvailable: () => false }),
			createNestedDrawnDoc(),
		);

		expect(result.text).toContain("no canvas is on screen");
		expect(result.text).not.toContain(INSIDE_NOTE);
	});

	it("names the canvas object in the status without asking for a hold", async () => {
		const result = await applyHandleOp(
			{ kind: "getInteractionStatus" },
			createInsideControl(),
			createNestedDrawnDoc(),
		);

		expect(result).toEqual({
			ok: true,
			text: 'no text is open in the editor; no drag is in progress; the user is inside canvas "canvas-1", editing its document in place.',
		});
	});

	it("asks for the hold inside when a text is open there", async () => {
		const result = await applyHandleOp(
			{ kind: "getInteractionStatus" },
			createInsideControl({
				getInteractionStatus: () => ({
					...createIdleStatus("canvas-1"),
					editingTextId: "rect-2",
					isBusy: true,
				}),
			}),
			createNestedDrawnDoc(),
		);

		expect(result.text).toContain('inside canvas "canvas-1"');
		expect(result.text).toContain("Hold off on edits");
	});

	it("says in getView that a shape needs the canvas's id to land there", async () => {
		const [inside, outside] = await Promise.all(
			[createInsideControl(), createFakeHandleControl()].map((control) =>
				applyHandleOp({ kind: "getView" }, control, createNestedDrawnDoc()),
			),
		);

		expect(inside?.text).toContain(
			'placed inside that rect with parentCanvasId "canvas-1" lands in front of them',
		);
		expect(outside?.text).toContain("placed inside that rect lands in front");
	});

	it.each([
		[0.0457, "4.57%", false],
		[0.099, "9.90%", false],
		[0.1, "10%", true],
		[0.254, "25%", true],
	])(
		"reports a zoom of %s as %s, and promises set_view the way back: %s",
		async (zoom, zoomText, isReturnable) => {
			const result = await applyHandleOp(
				{ kind: "getView" },
				createInsideControl({
					getView: () => ({
						viewport: { minX: 0, minY: 0, width: 800, height: 600, zoom },
						visibleWorldRect: { x: 0, y: 0, width: 800, height: 600 },
					}),
				}),
				createNestedDrawnDoc(),
			);

			expect(result.text).toContain(`at ${zoomText} zoom`);
			expect(result.text.includes("back to set_view to return here")).toBe(
				isReturnable,
			);
			expect(result.text.includes("set_view cannot return here")).toBe(
				!isReturnable,
			);
			expect(result.text.includes('fit_view with target "all"')).toBe(
				!isReturnable,
			);
		},
	);

	describe("when the user goes in or out while measureText waits for the fonts", () => {
		afterEach(() => {
			vi.unstubAllGlobals();
		});

		/** Measures `id` with the user at `before` on the first measurement and at `after` once the fonts are in. */
		const measureAcross = async (
			id: string,
			before: string | null,
			after: string | null,
		) => {
			let enteredCanvasId = before;
			const fonts = { status: "loading", ready: Promise.resolve() };
			vi.stubGlobal("document", { fonts });
			const measureText = vi.fn(() => TEXT_MEASUREMENT);
			const pending = applyHandleOp(
				{ kind: "measureText", id },
				createFakeHandleControl({
					measureText,
					getInteractionStatus: () => createIdleStatus(enteredCanvasId),
				}),
				createNestedDrawnDoc(),
			);
			enteredCanvasId = after;
			fonts.status = "loaded";
			return { result: await pending, measureText };
		};

		it("answers for the document now on screen", async () => {
			const entered = await measureAcross("not-in-the-file", null, "canvas-1");
			expect(entered.result.ok).toBe(true);
			expect(entered.result.text).toContain(INSIDE_NOTE);

			const left = await measureAcross("not-in-the-file", "canvas-1", null);
			expect(left.result.ok).toBe(true);
			expect(left.result.text).not.toContain(INSIDE_NOTE);
		});

		it("refuses an id that went off screen, rather than measure it there again", async () => {
			const { result, measureText } = await measureAcross(
				"rect-1",
				null,
				"canvas-1",
			);
			expect(result.ok).toBe(false);
			expect(result.text).toContain('"rect-1" on the outer canvas');
			expect(measureText).toHaveBeenCalledTimes(1);
		});
	});
});
