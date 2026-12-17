import {
	calcFrameKeyPoint,
	type Point,
	type TransformedFrame,
} from "@jiscribe/geometry";
import { afterEach, describe, expect, it } from "vitest";

import {
	docOps,
	emptyDoc,
	expectValid,
	readObject,
} from "./support/docFixtures";
import { cappedDefinition } from "./support/pluginFixtures";
import { resolveDocDefinitions } from "../../definitions/resolveDocDefinitions";
import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import type { ObjectRecord } from "../../model/objects/base/ObjectRecord";
import { DEFAULT_FONT_FAMILY } from "../../model/objects/types/text/CanvasFontFamily";
import type { ObjectDocDefinition } from "../../plugin/ObjectDocDefinition";
import { calcObjectTransformedFrame } from "../../rules/geometry/calcObjectTransformedFrame";
import { getObjectBounds } from "../../rules/geometry/objectBounds";
import { AUTO_HEIGHT_COMFORT_PADDING_EM } from "../../rules/text/block/autoHeightComfortPadding";
import { calcFullBoxTextRegion } from "../../rules/text/block/calcFullBoxTextRegion";
import {
	TEXT_BOX_PADDING_X,
	TEXT_BOX_PADDING_Y,
} from "../../rules/text/block/textBoxPadding";
import { calcVisualTextHeight } from "../../rules/text/layout/calcVisualTextHeight";
import type { TextMeasureFont } from "../../rules/text/measure/TextMeasureFont";
import { createEstimateTextMeasurement } from "../../rules/text/measure/TextMeasurement";
import {
	offerTextMeasurement,
	resetTextMeasurementForTests,
} from "../../rules/text/measure/textMeasurementSlot";
import { TEXT_STYLE_FALLBACK } from "../../rules/text/style/textStyleFallback";
import { createDocOps } from "../createDocOps";

/**
 * A doc holding one rect that states no height, so its height is the one its text
 * needs. The text is long enough to wrap several times at this width under every
 * measurement backend, the fallback estimate included.
 */
const autoHeightDoc = (
	overrides: Record<string, unknown> = {},
): { doc: CanvasDoc; id: string } => {
	const doc = emptyDoc();
	doc.root.push({
		id: "auto",
		type: "rect",
		x: 40,
		y: 20,
		width: 200,
		text: "a label long enough to take several lines at this width",
		fontSize: 16,
		...overrides,
	} as unknown as ObjectDoc);
	return { doc, id: "auto" };
};

/** Doc-ops that also know the off-centre region type ({@link cappedDefinition}). */
const cappedDocOps = createDocOps({
	plugins: [{ id: "capped-plugin", objects: { capped: cappedDefinition } }],
});

/** {@link autoHeightDoc} for a type whose region gives up the top of the box. */
const cappedDoc = (
	overrides: Record<string, unknown> = {},
): { doc: CanvasDoc; id: string } =>
	autoHeightDoc({ type: "capped", ...overrides });

describe("bounds of a shape that states no height", () => {
	it("measures the height its text needs instead of reading 0", () => {
		const { doc, id } = autoHeightDoc();

		const bounds = docOps.getObjectBounds(doc, id);

		expect(bounds).not.toBeNull();
		expect(bounds).toMatchObject({ x: 40, y: 20, width: 200 });
		expect(bounds!.height).toBeGreaterThan(0);
	});

	it("measures a wider box shorter, the text taking fewer lines", () => {
		const narrow = autoHeightDoc({ width: 120 });
		const wide = autoHeightDoc({ width: 400 });

		expect(docOps.getObjectBounds(wide.doc, wide.id)!.height).toBeLessThan(
			docOps.getObjectBounds(narrow.doc, narrow.id)!.height,
		);
	});

	it("measures a larger font taller at the same width", () => {
		const small = autoHeightDoc({ fontSize: 12 });
		const large = autoHeightDoc({ fontSize: 32 });

		expect(docOps.getObjectBounds(large.doc, large.id)!.height).toBeGreaterThan(
			docOps.getObjectBounds(small.doc, small.id)!.height,
		);
	});

	it("carries the derived height into the combined box and the listing", () => {
		const { doc, id } = autoHeightDoc();
		const height = docOps.getObjectBounds(doc, id)!.height;

		expect(docOps.getCombinedBounds(doc)).toEqual({
			x: 40,
			y: 20,
			width: 200,
			height,
		});
		expect(docOps.listObjects(doc)[0].bounds).toEqual({
			x: 40,
			y: 20,
			width: 200,
			height,
		});
	});

	it("measures a body placed on the whole height taller, its region being off centre", () => {
		const onRegion = cappedDoc();
		const onFrame = cappedDoc({ textVerticalBasis: "frame" });

		expect(
			cappedDocOps.getObjectBounds(onFrame.doc, onFrame.id)!.height,
		).toBeGreaterThan(
			cappedDocOps.getObjectBounds(onRegion.doc, onRegion.id)!.height,
		);
	});

	it("leaves the room the type declares above and below the text", () => {
		const fullBoxDefinition = (type: string): ObjectDocDefinition => ({
			...cappedDefinition,
			features: { ...cappedDefinition.features, type },
			textRegion: calcFullBoxTextRegion,
		});
		const paddedDocOps = createDocOps({
			plugins: [
				{
					id: "padded-plugin",
					objects: {
						unpadded: fullBoxDefinition("unpadded"),
						padded: {
							...fullBoxDefinition("padded"),
							autoHeightPaddingEm: 2,
						},
					},
				},
			],
		});
		const unpadded = autoHeightDoc({ type: "unpadded" });
		const padded = autoHeightDoc({ type: "padded" });

		// 16px body × (2em − the 0.75em default) above and below.
		expect(
			paddedDocOps.getObjectBounds(padded.doc, padded.id)!.height -
				paddedDocOps.getObjectBounds(unpadded.doc, unpadded.id)!.height,
		).toBe(16 * (2 - AUTO_HEIGHT_COMFORT_PADDING_EM) * 2);
	});

	it("reads a text no height fits as the one-line box the canvas draws it at", () => {
		// The text box's own padding takes the whole of a 12px width.
		const { doc, id } = autoHeightDoc({ width: TEXT_BOX_PADDING_X * 2 });

		// A 16px line box and the default comfort padding above and below:
		// 16 × 1.5 + 16 × 0.75 × 2.
		expect(docOps.getObjectBounds(doc, id)!.height).toBe(48);
	});

	it("still reads 0 for a type that does not derive its height", () => {
		const fixedDocOps = createDocOps({
			plugins: [
				{
					id: "fixed-plugin",
					objects: {
						fixed: {
							...cappedDefinition,
							features: { ...cappedDefinition.features, type: "fixed" },
							autoHeight: false,
						},
					},
				},
			],
		});
		const { doc, id } = autoHeightDoc({ type: "fixed" });

		expect(fixedDocOps.getObjectBounds(doc, id)!.height).toBe(0);
	});

	it("aligns against the derived box, not against a flat one", () => {
		const { doc, id } = autoHeightDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0, width: 60, height: 40 });
		const height = docOps.getObjectBounds(doc, id)!.height;

		docOps.alignObjects(doc, [id, "rect-1"], "bottom");

		expect(readObject(doc, "rect-1").y).toBe(20 + height - 40);
	});
});

describe("resizing a shape that states no height", () => {
	it("keeps stating none when only the width changes", () => {
		const { doc, id } = autoHeightDoc();
		const tallAt200 = docOps.getObjectBounds(doc, id)!.height;

		docOps.resizeObject(doc, id, { width: 400 });

		expect(readObject(doc, id).height).toBeUndefined();
		expect(docOps.getObjectBounds(doc, id)!.height).toBeLessThan(tallAt200);
	});

	it("widens one whose text no height fits, the box it is drawn at not being flat", () => {
		const { doc, id } = autoHeightDoc({ width: TEXT_BOX_PADDING_X * 2 });

		docOps.resizeObject(doc, id, { width: 200 });

		expect(readObject(doc, id)).toMatchObject({ width: 200 });
		expect(readObject(doc, id).height).toBeUndefined();
	});

	it("writes the height it was drawn at once the height is scaled", () => {
		const { doc, id } = autoHeightDoc();
		const derived = docOps.getObjectBounds(doc, id)!.height;

		docOps.resizeObject(doc, id, { height: derived * 2 });

		expect(readObject(doc, id).height).toBeCloseTo(derived * 2);
	});

	it("keeps stating none while it is only moved", () => {
		const { doc, id } = autoHeightDoc();

		docOps.setPosition(doc, id, { x: 300, y: 500 });

		expect(readObject(doc, id)).toMatchObject({ x: 300, y: 500 });
		expect(readObject(doc, id).height).toBeUndefined();
	});
});

/**
 * Counts the layout passes the block under test runs: one measurer is built per
 * styled run per pass, and every object here carries a plain-string text of one
 * run, so a pass is a derivation. At the default ratio the widths are the ones
 * the setup's estimate gives, so counting changes no height.
 *
 * Empties the slot before offering, which is the only way to swap a measurement
 * a test has already measured under — and what makes the derived-height cache
 * miss, its key being the adopted instance.
 *
 * @param widthRatio - Width one character is charged, as a fraction of the type size; 0.6 is the estimate's own
 */
const countDerivations = (widthRatio = 0.6): { read: () => number } => {
	let passes = 0;
	resetTextMeasurementForTests();
	offerTextMeasurement({
		source: "estimate",
		createMeasurer: (font: TextMeasureFont) => {
			passes += 1;
			return (text) => text.length * font.fontSize * widthRatio;
		},
	});
	return { read: () => passes };
};

describe("re-deriving the height of a shape that states none", () => {
	afterEach(() => {
		resetTextMeasurementForTests();
		offerTextMeasurement(createEstimateTextMeasurement());
	});

	it("derives once for repeated reads of an object nothing has touched", () => {
		const { doc, id } = autoHeightDoc();
		const derivations = countDerivations();

		const first = docOps.getObjectBounds(doc, id)!.height;
		const second = docOps.getObjectBounds(doc, id)!.height;

		expect(second).toBe(first);
		expect(derivations.read()).toBe(1);
	});

	it("keeps the derived height across a move, which cannot change it", () => {
		const { doc, id } = autoHeightDoc();
		const derivations = countDerivations();
		const before = docOps.getObjectBounds(doc, id)!.height;

		docOps.setPosition(doc, id, { x: 900, y: 700 });

		expect(docOps.getObjectBounds(doc, id)).toEqual({
			x: 900,
			y: 700,
			width: 200,
			height: before,
		});
		expect(derivations.read()).toBe(1);
	});

	it("derives again once the text changes", () => {
		const { doc, id } = autoHeightDoc();
		const derivations = countDerivations();
		const before = docOps.getObjectBounds(doc, id)!.height;

		docOps.setText(doc, id, `${"another line of text ".repeat(20)}`);

		expect(docOps.getObjectBounds(doc, id)!.height).toBeGreaterThan(before);
		expect(derivations.read()).toBe(2);
	});

	it("derives again once the width changes", () => {
		const { doc, id } = autoHeightDoc();
		const derivations = countDerivations();
		const before = docOps.getObjectBounds(doc, id)!.height;

		docOps.resizeObject(doc, id, { width: 600 });

		expect(docOps.getObjectBounds(doc, id)!.height).toBeLessThan(before);
		expect(derivations.read()).toBeGreaterThan(1);
	});

	it("derives again once the styling changes", () => {
		const { doc, id } = autoHeightDoc();
		const before = docOps.getObjectBounds(doc, id)!.height;

		docOps.setStyle(doc, [id], { fontSize: 32 });

		expect(docOps.getObjectBounds(doc, id)!.height).toBeGreaterThan(before);
	});

	it("derives again once a field only the type's region reads changes", () => {
		// An unknown field is kept on the object (extraProps), and a type's region
		// may be a function of one, so it has to count as an input like any other.
		const { doc, id } = autoHeightDoc();
		const derivations = countDerivations();

		docOps.getObjectBounds(doc, id);
		readObject(doc, id).headerHeight = 48;
		docOps.getObjectBounds(doc, id);

		expect(derivations.read()).toBe(2);
	});

	it("derives again once the measurement backend is swapped", () => {
		const { doc, id } = autoHeightDoc();
		countDerivations(0.6);
		const narrow = docOps.getObjectBounds(doc, id)!.height;

		countDerivations(1.4);

		expect(docOps.getObjectBounds(doc, id)!.height).toBeGreaterThan(narrow);
	});
});

describe("setHeightMode against the derived height", () => {
	it("writes the height the shape was drawn at when switching to fixed", () => {
		const { doc, id } = autoHeightDoc();
		const derived = docOps.getObjectBounds(doc, id)!.height;

		docOps.setHeightMode(doc, [id], { mode: "fixed", height: derived });

		expect(readObject(doc, id).height).toBe(derived);
		expect(docOps.getObjectBounds(doc, id)!.height).toBe(derived);
	});

	it("writes the comfort band in with it, the box keeping the room it had", () => {
		const { doc, id } = autoHeightDoc();
		const fontSize = 16;
		const derived = docOps.getObjectBounds(doc, id)!.height;

		docOps.setHeightMode(doc, [id], { mode: "fixed", height: derived });

		// Whatever the fixed height is, what it holds over the drawn lines is the
		// box's own padding and the room the derivation leaves around them: an
		// object switched to a stated height is drawn exactly as it was.
		const textHeight = calcVisualTextHeight(
			"a label long enough to take several lines at this width",
			{
				fontSize,
				fontFamily: DEFAULT_FONT_FAMILY,
				fontWeight: TEXT_STYLE_FALLBACK.fontWeight,
			},
			200 - TEXT_BOX_PADDING_X * 2,
		);
		expect(readObject(doc, id).height).toBe(
			textHeight +
				TEXT_BOX_PADDING_Y * 2 +
				fontSize * AUTO_HEIGHT_COMFORT_PADDING_EM * 2,
		);
	});

	it("drops the height again on the way back to auto", () => {
		const { doc, id } = autoHeightDoc({ height: 120 });

		expect(docOps.getObjectBounds(doc, id)!.height).toBe(120);
		docOps.setHeightMode(doc, [id], { mode: "auto" });

		expect(readObject(doc, id).height).toBeUndefined();
		expect(docOps.getObjectBounds(doc, id)!.height).not.toBe(120);
	});
});

describe("a shape that states no height, turned or flipped vertically", () => {
	const definitions = resolveDocDefinitions(undefined);

	/** The frame `id` is drawn in, failing the test when it has none. */
	const frameOf = (doc: CanvasDoc, id: string): TransformedFrame => {
		const frame = calcObjectTransformedFrame(
			readObject(doc, id) as ObjectRecord,
			definitions,
		);
		expect(frame).not.toBeNull();
		return frame!;
	};

	/** The shape's own top edge: the side its first line of text is on. */
	const topCenterOf = (doc: CanvasDoc, id: string): Point =>
		calcFrameKeyPoint(frameOf(doc, id), "topCenter");

	const expectSamePoint = (actual: Point, expected: Point): void => {
		expect(actual.x).toBeCloseTo(expected.x, 2);
		expect(actual.y).toBeCloseTo(expected.y, 2);
	};

	const LONGER_TEXT =
		"a label long enough to take several lines at this width, and then a good many more of them besides";

	it.each([
		["turned a quarter", { rotation: 90 }, { x: 140, y: 20 }],
		["turned a half", { rotation: 180 }, { x: 140, y: 20 }],
		["flipped vertically", { flipY: true }, { x: 140, y: 20 }],
		["turned a quarter back", { rotation: 270 }, { x: 140, y: 20 }],
	])(
		"puts its own top edge on the stored pair when %s",
		(_label, transform, expected) => {
			const { doc, id } = autoHeightDoc(transform);

			expectSamePoint(topCenterOf(doc, id), expected);
		},
	);

	it("is measured by the box before its turn, centred where it is drawn", () => {
		const { doc, id } = autoHeightDoc({ rotation: 90 });
		const ownBounds = getObjectBounds(
			readObject(doc, id) as ObjectRecord,
			definitions,
		)!;
		const height = ownBounds.height;

		// Turned a quarter, its own top edge is the drawn right side, at x 140.
		expect(ownBounds.x).toBeCloseTo(140 - height / 2 - 100, 6);
		expect(ownBounds.y).toBeCloseTo(20 - height / 2, 6);
		expect(docOps.getObjectBounds(doc, id)).toMatchObject({
			x: expect.closeTo(140 - height, 2),
			y: 20 - 100,
			width: expect.closeTo(height, 2),
			height: 200,
		});
	});

	it("is measured by the box it was before, when flipped vertically: its top edge drawn at the bottom", () => {
		const { doc, id } = autoHeightDoc({ flipY: true });
		const bounds = docOps.getObjectBounds(doc, id)!;

		expect(bounds.x).toBe(40);
		expect(bounds.y + bounds.height).toBeCloseTo(20, 2);
	});

	it.each([
		["turned a quarter", { rotation: 90 }],
		["turned a half", { rotation: 180 }],
		["flipped vertically", { flipY: true }],
	])(
		"keeps its own top edge where it is when its text grows, %s",
		(_label, transform) => {
			const { doc, id } = autoHeightDoc(transform);
			const before = topCenterOf(doc, id);
			const heightBefore = frameOf(doc, id).height;

			docOps.setText(doc, id, LONGER_TEXT);

			expect(frameOf(doc, id).height).toBeGreaterThan(heightBefore);
			expectSamePoint(topCenterOf(doc, id), before);
			expect(readObject(doc, id)).toMatchObject({ x: 40, y: 20 });
		},
	);

	it.each([0, 90, 180, 30])(
		"keeps its centre when turned from %d° to another angle",
		(rotation) => {
			const { doc, id } = autoHeightDoc(rotation === 0 ? {} : { rotation });
			const before = frameOf(doc, id);

			docOps.setRotation(doc, [id], 90 + rotation);

			const after = frameOf(doc, id);
			expect(after.rotation).toBe(90 + rotation);
			expectSamePoint(
				{ x: after.cx, y: after.cy },
				{ x: before.cx, y: before.cy },
			);
			expect(readObject(doc, id).height).toBeUndefined();
			expectValid(doc);
		},
	);

	it("keeps its centre when turned back to 0, its stored pair the box's top-left again", () => {
		const { doc, id } = autoHeightDoc({ rotation: 90 });
		const before = frameOf(doc, id);

		docOps.setRotation(doc, [id], 0);

		expect(readObject(doc, id)).toMatchObject({
			x: expect.closeTo(before.cx - before.width / 2, 2),
			y: expect.closeTo(before.cy - before.height / 2, 2),
		});
	});

	it("keeps its centre when its group turns it, orbiting the group's", () => {
		const doc = emptyDoc();
		doc.root.push({
			id: "g",
			type: "group",
			children: [
				{
					id: "auto",
					type: "rect",
					x: 40,
					y: 20,
					width: 200,
					text: "a label long enough to take several lines at this width",
					fontSize: 16,
					rotation: 90,
				},
			],
		} as unknown as ObjectDoc);
		const before = frameOf(doc, "auto");

		docOps.setRotation(doc, ["g"], 90);

		const after = frameOf(doc, "auto");
		// The group's frame is the member's own, so it turns about its own centre.
		expect(after.rotation).toBe(180);
		expectSamePoint(
			{ x: after.cx, y: after.cy },
			{ x: before.cx, y: before.cy },
		);
	});

	it("keeps stating none when only its width is resized, the reported top-left kept", () => {
		const { doc, id } = autoHeightDoc({ rotation: 90 });
		const before = docOps.getObjectBounds(doc, id)!;

		docOps.resizeObject(doc, id, { width: 300 });

		const after = docOps.getObjectBounds(doc, id)!;
		expect(readObject(doc, id).height).toBeUndefined();
		expect(readObject(doc, id).width).toBe(300);
		expect(after.x).toBeCloseTo(before.x, 2);
		expect(after.y).toBeCloseTo(before.y, 2);
		expect(after.height).toBe(300);
	});

	it("keeps the reported top-left of a group holding one turned a half when only its width is resized", () => {
		const doc = emptyDoc();
		doc.root.push({
			id: "g",
			type: "group",
			children: [
				{
					id: "auto",
					type: "rect",
					x: 40,
					y: 200,
					width: 200,
					text: "a label long enough to take several lines at this width",
					fontSize: 16,
					rotation: 180,
				},
				{ id: "plain", type: "rect", x: 300, y: 300, width: 100, height: 100 },
			],
		} as unknown as ObjectDoc);
		const before = docOps.getObjectBounds(doc, "g")!;
		const memberHeightBefore = frameOf(doc, "auto").height;

		docOps.resizeObject(doc, "g", { width: before.width * 2 });

		expect(readObject(doc, "auto").height).toBeUndefined();
		expect(frameOf(doc, "auto").height).toBeLessThan(memberHeightBefore);
		const after = docOps.getObjectBounds(doc, "g")!;
		expect(after.x).toBeCloseTo(before.x, 2);
		expect(after.y).toBeCloseTo(before.y, 2);
	});

	it("scales the centre of a member flipped vertically with its group's box", () => {
		const doc = emptyDoc();
		doc.root.push({
			id: "g",
			type: "group",
			children: [
				{
					id: "auto",
					type: "rect",
					x: 40,
					y: 200,
					width: 200,
					text: "a label long enough to take several lines at this width",
					fontSize: 16,
					flipY: true,
				},
				// Above the member, so the group's top-left kept is this one's.
				{ id: "plain", type: "rect", x: 300, y: 0, width: 100, height: 100 },
			],
		} as unknown as ObjectDoc);
		const group = docOps.getObjectBounds(doc, "g")!;
		const before = frameOf(doc, "auto");

		docOps.resizeObject(doc, "g", { height: group.height * 2 });

		const after = frameOf(doc, "auto");
		expect(readObject(doc, "auto").height).toBeCloseTo(before.height * 2, 2);
		expect(after.cx).toBeCloseTo(before.cx, 2);
		expect(after.cy).toBeCloseTo(group.y + (before.cy - group.y) * 2, 2);
	});

	it("writes the height once it is resized, the reported top-left kept", () => {
		const { doc, id } = autoHeightDoc({ flipY: true });
		const before = docOps.getObjectBounds(doc, id)!;

		docOps.resizeObject(doc, id, { width: 260, height: 90 });

		expect(readObject(doc, id)).toMatchObject({ width: 260, height: 90 });
		expect(docOps.getObjectBounds(doc, id)).toEqual({
			x: before.x,
			y: before.y,
			width: 260,
			height: 90,
		});
	});

	it.each([
		["turned a quarter", { rotation: 90 }],
		["turned 30°", { rotation: 30 }],
		["flipped vertically", { flipY: true }],
	])(
		"keeps its own top edge when its height is fixed and freed again, %s",
		(_label, transform) => {
			const { doc, id } = autoHeightDoc(transform);
			const before = topCenterOf(doc, id);

			docOps.setHeightMode(doc, [id], { mode: "fixed", height: 300 });

			expect(readObject(doc, id).height).toBe(300);
			expectSamePoint(topCenterOf(doc, id), before);

			docOps.setHeightMode(doc, [id], { mode: "auto" });

			expect(readObject(doc, id).height).toBeUndefined();
			expectSamePoint(topCenterOf(doc, id), before);
			expectValid(doc);
		},
	);

	it.each([
		["turned a quarter", { rotation: 90 }],
		["turned a half", { rotation: 180 }],
	])(
		"is created %s with the box before its turn starting at the x / y given",
		(_label, { rotation }) => {
			const doc = emptyDoc();
			const [id] = docOps.addObjects(doc, [
				{
					type: "rect",
					x: 40,
					y: 20,
					width: 200,
					text: "a label long enough to take several lines at this width",
					fontSize: 16,
					autoHeight: true,
					rotation,
				},
			]);

			const ownBounds = getObjectBounds(
				readObject(doc, id) as ObjectRecord,
				definitions,
			)!;
			expect(readObject(doc, id).height).toBeUndefined();
			expect(ownBounds.x).toBeCloseTo(40, 2);
			expect(ownBounds.y).toBeCloseTo(20, 2);
			expectValid(doc);
		},
	);
});

describe("a shape that states no height, of a type spelling turnAndFlip in the object form", () => {
	const splitNoteDefinition: ObjectDocDefinition = {
		features: {
			type: "split-note",
			geometry: "rect",
			text: "body",
			transform: { resize: true, turnAndFlip: true },
			connectable: true,
		},
		validateDoc: () => [],
		textRegion: calcFullBoxTextRegion,
	};
	const splitOps = createDocOps({
		plugins: [
			{ id: "split-plugin", objects: { "split-note": splitNoteDefinition } },
		],
	});
	const definitions = resolveDocDefinitions({
		plugins: [
			{ id: "split-plugin", objects: { "split-note": splitNoteDefinition } },
		],
	});

	const topCenterOf = (doc: CanvasDoc, id: string): Point => {
		const frame = calcObjectTransformedFrame(
			readObject(doc, id) as ObjectRecord,
			definitions,
		);
		expect(frame).not.toBeNull();
		return calcFrameKeyPoint(frame!, "topCenter");
	};

	it("puts its own top edge on the stored pair when turned a quarter, as `true` does", () => {
		const { doc, id } = autoHeightDoc({ type: "split-note", rotation: 90 });

		const topCenter = topCenterOf(doc, id);
		expect(topCenter.x).toBeCloseTo(140, 2);
		expect(topCenter.y).toBeCloseTo(20, 2);
	});

	it("keeps its own top edge when its height is fixed, turned a quarter", () => {
		const { doc, id } = autoHeightDoc({ type: "split-note", rotation: 90 });
		const before = topCenterOf(doc, id);

		splitOps.setHeightMode(doc, [id], { mode: "fixed", height: 300 });

		expect(readObject(doc, id).height).toBe(300);
		const after = topCenterOf(doc, id);
		expect(after.x).toBeCloseTo(before.x, 2);
		expect(after.y).toBeCloseTo(before.y, 2);
	});

	it("is reported by the box it occupies as drawn, turned a quarter", () => {
		const doc = emptyDoc();
		doc.root.push({
			id: "note",
			type: "split-note",
			x: 0,
			y: 0,
			width: 160,
			height: 60,
			rotation: 90,
		} as unknown as ObjectDoc);

		expect(splitOps.getObjectBounds(doc, "note")).toEqual({
			x: 50,
			y: -50,
			width: 60,
			height: 160,
		});
	});
});
