import type { CanvasDoc, ResolvedViewPadding } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import type { Viewport } from "../../../../rendering/Viewport";
import { canvasToState } from "../../../../states/canvas/CanvasMapper";
import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import { createTestRegistries } from "../../../registries/createCanvasRegistries";
import { calcScrollBounds } from "../calcScrollBounds";
import { calcViewportToRevealObjects } from "../calcViewportToRevealObjects";

const registries = createTestRegistries();

/** A 10x10 rect with its top-left corner at (x, y). */
const rect = (id: string, x: number, y: number) => ({
	id,
	type: "rect",
	x,
	y,
	width: 10,
	height: 10,
});

const objectsOf = (...root: unknown[]): Record<string, ObjectState> =>
	canvasToState(
		{ version: 1, root } as unknown as CanvasDoc,
		registries.objectMapper,
		registries.objectContentResizer,
	).objects;

/** Visible world rect (0, 0)-(800, 600) at zoom 1. */
const viewport: Viewport = {
	minX: 0,
	minY: 0,
	width: 800,
	height: 600,
	zoom: 1,
};

/** A wall flush with the content on every side. */
const flushWall: ResolvedViewPadding = { top: 0, right: 0, bottom: 0, left: 0 };

describe("calcViewportToRevealObjects", () => {
	it("returns the same viewport when the objects are already in view", () => {
		const objects = objectsOf(rect("a", 100, 100), rect("b", 300, 200));

		expect(
			calcViewportToRevealObjects(
				viewport,
				["a", "b"],
				objects,
				registries,
				() => null,
			),
		).toBe(viewport);
	});

	it("pans just far enough to show the objects with a 48 px margin, keeping the zoom", () => {
		const objects = objectsOf(rect("b", 1000, 700));
		// Visible world span 400 x 300; the margin is 48 / 2 = 24 world units.
		const zoomed = { ...viewport, zoom: 2 };

		// b's far corner (1010, 710) plus the margin lands on the visible far edges.
		expect(
			calcViewportToRevealObjects(
				zoomed,
				["b"],
				objects,
				registries,
				() => null,
			),
		).toEqual({ ...zoomed, minX: 634, minY: 434 });
	});

	it("returns the same viewport while it is unmeasured", () => {
		const objects = objectsOf(rect("a", 5000, 5000));
		const unmeasured = { ...viewport, width: 0, height: 0 };

		expect(
			calcViewportToRevealObjects(
				unmeasured,
				["a"],
				objects,
				registries,
				() => null,
			),
		).toBe(unmeasured);
	});

	it("returns the same viewport when no id has an extent", () => {
		const objects = objectsOf(rect("a", 100, 100));

		expect(
			calcViewportToRevealObjects(
				viewport,
				["missing"],
				objects,
				registries,
				() => null,
			),
		).toBe(viewport);
	});

	it("stops the pan at the scroll wall measured over the given objects", () => {
		// The content ends at 2010, so a flush wall holds minX at 2010 - 800.
		const objects = objectsOf(rect("a", 0, 0), rect("b", 2000, 0));

		expect(
			calcViewportToRevealObjects(
				viewport,
				["b"],
				objects,
				registries,
				() => null,
			).minX,
		).toBe(1258);
		expect(
			calcViewportToRevealObjects(viewport, ["b"], objects, registries, () =>
				calcScrollBounds(flushWall, objects, registries),
			).minX,
		).toBe(1210);
	});
});
