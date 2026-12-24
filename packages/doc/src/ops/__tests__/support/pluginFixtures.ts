import type { Rect } from "@jiscribe/geometry";

import { createFrameObjectFactory } from "../../../definitions/factories/createFrameObjectFactory";
import type { ObjectDoc } from "../../../model/objects/base/ObjectDoc";
import type { ObjectDocDefinition } from "../../../plugin/ObjectDocDefinition";
import { calcFullBoxTextRegion } from "../../../rules/text/block/calcFullBoxTextRegion";

/**
 * The dependency direction stops a canvas test from importing a real plugin, so build a
 * fake connectable shape "star" with createFrameObjectFactory.
 */
export const starDefinition: ObjectDocDefinition = {
	features: {
		type: "star",
		geometry: "rect",
		transform: true,
		connectable: true,
	},
	validateDoc: () => [],
	factory: createFrameObjectFactory({
		type: "star",
		width: 120,
		height: 80,
		fill: "transparent",
		stroke: "auto",
		strokeWidth: 2,
	}),
};

/**
 * The dependency direction stops a canvas test from importing the uml plugin, so
 * stand in a minimal `text: "slots"` definition with the same doc shape.
 */
export const cardDefinition: ObjectDocDefinition = {
	features: {
		type: "slot-card",
		geometry: "rect",
		text: "slots",
		connectable: true,
	},
	validateDoc: () => [],
};

/**
 * A `text: "slots"` type keeping its text in a `cells` grid of its own rather than
 * under `text`, the way the table plugin's does (which a doc test cannot import).
 */
export const cellGridDefinition: ObjectDocDefinition = {
	features: {
		type: "cell-grid",
		geometry: "rect",
		text: "slots",
		connectable: true,
	},
	extraKeys: ["cells"],
	validateDoc: () => [],
};

/**
 * A frame never turned or flipped, keeping its aspect lock
 * (`transform: { aspectLock: true }`), with a factory so a test can create one.
 */
export const unturnedGridDefinition: ObjectDocDefinition = {
	features: {
		type: "unturned-grid",
		geometry: "rect",
		transform: { aspectLock: true },
	},
	validateDoc: () => [],
	factory: createFrameObjectFactory({
		type: "unturned-grid",
		width: 200,
		height: 100,
		fill: "transparent",
		stroke: "auto",
		strokeWidth: 1,
	}),
};

/**
 * A frame never turned or flipped: it declares no `transform`
 * (isUnturnableFrame), with a factory so a test can create one. Created 100 by 60.
 */
export const fixedTileDefinition: ObjectDocDefinition = {
	features: {
		type: "fixed-tile",
		geometry: "rect",
	},
	validateDoc: () => [],
	factory: createFrameObjectFactory({
		type: "fixed-tile",
		width: 100,
		height: 60,
		fill: "transparent",
		stroke: "auto",
		strokeWidth: 1,
	}),
};

/**
 * An ellipse never turned or flipped, declaring no `transform`
 * (isUnturnableFrame); a test writes its objects by hand, as it has no factory.
 */
export const fixedOvalDefinition: ObjectDocDefinition = {
	features: {
		type: "fixed-oval",
		geometry: "ellipse",
	},
	validateDoc: () => [],
};

/**
 * {@link cardDefinition} with a factory, so a test can create one: a slot card
 * holding a `title` and a `body` slot under `text`, the way a record does.
 */
export const creatableCardDefinition: ObjectDocDefinition = {
	...cardDefinition,
	factory: createFrameObjectFactory({
		type: "slot-card",
		width: 160,
		height: 100,
		text: { title: { text: "Title" }, body: { text: "Body" } },
	}),
};

/**
 * A body-text shape whose declared region gives up a quarter of the height at
 * the top and nothing at the bottom, the way a cylinder's cap does. Giving up
 * part of the height is what makes the two vertical bases derive different
 * heights.
 */
export const cappedDefinition: ObjectDocDefinition = {
	features: {
		type: "capped",
		geometry: "rect",
		text: "body",
		textVerticalBasis: true,
		transform: true,
		connectable: true,
	},
	validateDoc: () => [],
	textRegion: ({ width, height }) => ({
		x: -width / 2,
		y: -height / 2 + height * 0.25,
		width,
		height: height * 0.75,
	}),
	factory: createFrameObjectFactory({
		type: "capped",
		width: 200,
		height: 100,
		fill: "transparent",
		stroke: "auto",
		strokeWidth: 2,
	}),
};

/**
 * A body-text shape declaring a region below its outline: the region lies
 * outside the box, so it declares no `textVerticalBasis` and a body placement
 * has nothing to move on it. No shipped type is in this state (a caption below
 * the box is a `"label"` type, which declares no region), so the case is staged
 * here.
 */
export const belowLabelDefinition: ObjectDocDefinition = {
	features: {
		type: "below-label",
		geometry: "rect",
		text: "body",
		transform: true,
		connectable: true,
	},
	validateDoc: () => [],
	textRegion: ({ width, height }) => ({
		x: -width / 2,
		y: height / 2,
		width,
		height: 20,
	}),
	factory: createFrameObjectFactory({
		type: "below-label",
		width: 80,
		height: 80,
		fill: "transparent",
		stroke: "auto",
		strokeWidth: 2,
	}),
};

/** Values the badge fixture accepts, so an unknown one has something to be measured against. */
export const BADGE_KINDS = ["new", "beta"] as const;

/**
 * A shape carrying a property of its own, which is what `extraProps` exists to reach. It
 * declares `badge` twice over — `extraKeys` says the name exists, the validator says
 * what it may hold — which is the pair a creation call is checked against.
 */
export const badgeDefinition: ObjectDocDefinition = {
	features: {
		type: "badged",
		geometry: "rect",
		transform: true,
		connectable: true,
	},
	extraKeys: ["badge"],
	validateDoc: (o, path) => {
		if (!("badge" in o) || o.badge === undefined) {
			return [];
		}
		if (
			typeof o.badge !== "string" ||
			!(BADGE_KINDS as readonly string[]).includes(o.badge)
		) {
			return [
				{
					path: `${path}.badge`,
					message: `must be one of ${BADGE_KINDS.join(" | ")}`,
					severity: "error",
					beyondSchema: true,
				},
			];
		}
		return [];
	},
	factory: createFrameObjectFactory({
		type: "badged",
		width: 100,
		height: 60,
		fill: "transparent",
		stroke: "auto",
		strokeWidth: 2,
	}),
};

/**
 * A shape whose body is written in a source language it renders itself
 * (`features.text: "source"`), the way the markdown plugin's is: a plain string,
 * with the emphasis typography left to the syntax. Its region is the whole box,
 * so a body placement has something to move.
 */
export const sourceBodyDefinition: ObjectDocDefinition = {
	features: {
		type: "source-card",
		geometry: "rect",
		text: "source",
		connectable: true,
	},
	validateDoc: () => [],
	textRegion: calcFullBoxTextRegion,
	factory: createFrameObjectFactory({
		type: "source-card",
		width: 200,
		height: 100,
		text: "",
	}),
};

/**
 * A `text: "label"` shape, its caption hung below the box: what the pictograms and
 * the icon sets declare, none of which a doc test can import.
 */
export const captionedDefinition: ObjectDocDefinition = {
	features: {
		type: "captioned",
		geometry: "rect",
		transform: true,
		stroke: true,
		text: "label",
		connectable: true,
	},
	validateDoc: () => [],
	factory: createFrameObjectFactory({
		type: "captioned",
		width: 64,
		height: 64,
		stroke: "auto",
		text: "",
	}),
};

/**
 * A `geometry: "point"` shape declaring no `bounds`, which is the gap the
 * declaration exists to close: such a doc states no size of its own, so nothing
 * else answers how big it is. No shipped type is in this state, so the case is
 * staged here.
 */
export const unsizedPointDefinition: ObjectDocDefinition = {
	features: {
		type: "pin",
		geometry: "point",
		transform: true,
		connectable: true,
	},
	validateDoc: () => [],
};

/** The box {@link declaredBoundsDefinition} answers with, whatever its doc states. */
export const DECLARED_BADGE_BOUNDS: Rect = {
	x: -7,
	y: -8,
	width: 33,
	height: 44,
};

/**
 * A `geometry: "rect"` shape declaring a box that shares no edge with the one its
 * `x` / `y` / `width` / `height` imply: nothing but the declaration winning can
 * produce it, which is what pins the order of the two branches.
 */
export const declaredBoundsDefinition: ObjectDocDefinition = {
	features: {
		type: "badge",
		geometry: "rect",
		transform: true,
		connectable: true,
	},
	validateDoc: () => [],
	bounds: () => DECLARED_BADGE_BOUNDS,
};

/**
 * A connectable shape declaring a `col:<i>:left` / `col:<i>:right` pair per entry
 * of its `columns` count, in no place: a type of declared points and nothing else about
 * them. Created with four columns.
 */
export const columnCardDefinition: ObjectDocDefinition = {
	features: {
		type: "column-card",
		geometry: "rect",
		connectable: true,
	},
	extraKeys: ["columns"],
	validateDoc: () => [],
	extraConnectPointIds: (doc) => {
		const { columns } = doc as { columns?: unknown };
		if (typeof columns !== "number") {
			throw new Error(`column-card ${doc.id} carries no columns count`);
		}
		return Array.from({ length: columns }, (_, index) => [
			`col:${index}:left`,
			`col:${index}:right`,
		]).flat();
	},
	factory: createFrameObjectFactory({
		type: "column-card",
		width: 100,
		height: 100,
		columns: 4,
	}),
};

const readRowRatios = (doc: ObjectDoc): readonly number[] =>
	(doc as unknown as { rows: readonly number[] }).rows;

/**
 * A connectable shape met at its rows from the left (`row:<i>:left`) and the right
 * (`row:<i>:right`), declaring them as its `layoutConnectPlaces` the way an ER entity does
 * its columns (which a doc test cannot import), and at a `tip` in no place. `rows` holds
 * how far down the box each row is, 0 to 1. Created 100 by 100 with four rows.
 */
export const rowCardDefinition: ObjectDocDefinition = {
	features: {
		type: "row-card",
		geometry: "rect",
		transform: true,
		connectable: true,
	},
	extraKeys: ["rows"],
	validateDoc: () => [],
	extraConnectPointIds: (doc) => [
		...readRowRatios(doc).flatMap((_, index) => [
			`row:${index}:left`,
			`row:${index}:right`,
		]),
		"tip",
	],
	layoutConnectPlaces: (doc) =>
		readRowRatios(doc).map((t, index) => ({
			left: { id: `row:${index}:left`, t },
			right: { id: `row:${index}:right`, t },
		})),
	factory: createFrameObjectFactory({
		type: "row-card",
		width: 100,
		height: 100,
		rows: [0.2, 0.4, 0.6, 0.8],
	}),
};

/**
 * A titled region other shapes sit inside, declaring `layoutContainer` the way the container
 * and AWS group shapes do (which a doc test cannot import). Its title band is 20px tall
 * unless the doc sets `headerHeight`. Created 400 by 300.
 */
export const regionDefinition: ObjectDocDefinition = {
	features: {
		type: "region",
		geometry: "rect",
		connectable: true,
	},
	validateDoc: () => [],
	extraKeys: ["headerHeight"],
	layoutContainer: (doc) => {
		const { headerHeight } = doc as { headerHeight?: unknown };
		return {
			titleHeight: typeof headerHeight === "number" ? headerHeight : 20,
		};
	},
	factory: createFrameObjectFactory({
		type: "region",
		width: 400,
		height: 300,
	}),
};

/**
 * A container whose geometry is an ellipse's, so the layout can only move it, never
 * resize it to its members. Written by hand (`cx` / `cy` / `rx` / `ry`), as it has no
 * factory.
 */
export const ovalRegionDefinition: ObjectDocDefinition = {
	features: {
		type: "oval-region",
		geometry: "ellipse",
		connectable: true,
	},
	validateDoc: () => [],
	layoutContainer: () => ({ titleHeight: 0 }),
};

/**
 * A parallelogram whose top edge is shifted right by 22% of the width, the way the
 * flowchart plugin's is (which a doc test cannot import): its top and bottom only reach
 * along 0.11 .. 0.89 of the box's side on the center line. Created 160 by 80.
 */
export const slantedDefinition: ObjectDocDefinition = {
	features: {
		type: "slanted",
		geometry: "rect",
		transform: true,
		connectable: true,
	},
	validateDoc: () => [],
	outline: ({ width, height }) => {
		const skew = width * 0.22;
		return [
			{ x: -width / 2 + skew, y: -height / 2 },
			{ x: width / 2, y: -height / 2 },
			{ x: width / 2 - skew, y: height / 2 },
			{ x: -width / 2, y: height / 2 },
		];
	},
	factory: createFrameObjectFactory({
		type: "slanted",
		width: 160,
		height: 80,
	}),
};

/**
 * Corners cut off the top (by a fifth of the shorter side) and the edge anchors
 * centered on the body below the cut, the way the flowchart plugin's loop limit
 * declares them. Created 160 by 100, so the cut is 20 and the anchor region's left
 * and right sides run over the box's 0.2 .. 1.
 */
export const cutTopDefinition: ObjectDocDefinition = {
	features: {
		type: "cut-top",
		geometry: "rect",
		transform: true,
		connectable: true,
	},
	validateDoc: () => [],
	outline: ({ width, height }) => {
		const cut = Math.min(width, height) * 0.2;
		return [
			{ x: -width / 2 + cut, y: -height / 2 },
			{ x: width / 2 - cut, y: -height / 2 },
			{ x: width / 2, y: -height / 2 + cut },
			{ x: width / 2, y: height / 2 },
			{ x: -width / 2, y: height / 2 },
			{ x: -width / 2, y: -height / 2 + cut },
		];
	},
	anchorRegion: ({ width, height }) => {
		const cut = Math.min(width, height) * 0.2;
		return {
			x: -width / 2,
			y: -height / 2 + cut,
			width,
			height: height - cut,
		};
	},
	factory: createFrameObjectFactory({
		type: "cut-top",
		width: 160,
		height: 100,
	}),
};

/**
 * A body with a tip below it (the bottom quarter) and the edge anchors centered on the
 * body, the way the flowchart plugin's off-page connector declares them. Created 160
 * by 100, so the anchor region's left and right sides run over the box's 0 .. 0.75.
 */
export const tippedDefinition: ObjectDocDefinition = {
	features: {
		type: "tipped",
		geometry: "rect",
		transform: true,
		connectable: true,
	},
	validateDoc: () => [],
	outline: ({ width, height }) => {
		const shoulderY = height / 2 - height * 0.25;
		return [
			{ x: -width / 2, y: -height / 2 },
			{ x: width / 2, y: -height / 2 },
			{ x: width / 2, y: shoulderY },
			{ x: 0, y: height / 2 },
			{ x: -width / 2, y: shoulderY },
		];
	},
	anchorRegion: ({ width, height }) => ({
		x: -width / 2,
		y: -height / 2,
		width,
		height: height * 0.75,
	}),
	factory: createFrameObjectFactory({
		type: "tipped",
		width: 160,
		height: 100,
	}),
};
