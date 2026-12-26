import type { ViewDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { docOf, mainTestRegistries, rect } from "./support/documentsTestKit";
import { createInitialControllerState } from "../../reducer/createInitialControllerState";
import { calcVisibleWorldRect } from "../../utils/camera/calcVisibleWorldRect";
import { calcOpeningViewport } from "../calcOpeningViewport";

const SCREEN = { width: 800, height: 600 };

const openOn = (
	root: unknown[],
	view?: ViewDoc,
	screen: { width: number; height: number } = SCREEN,
) =>
	calcOpeningViewport(
		view,
		createInitialControllerState(docOf(root), mainTestRegistries).objects,
		screen,
		mainTestRegistries,
	);

describe("calcOpeningViewport", () => {
	it("shows small content whole at zoom 1, in the middle", () => {
		const viewport = openOn([rect("small", 100, 100)]);
		expect(viewport.zoom).toBe(1);
		const visible = calcVisibleWorldRect(viewport);
		expect(visible.x + visible.width / 2).toBeCloseTo(120);
		expect(visible.y + visible.height / 2).toBeCloseTo(120);
	});

	it("shrinks content larger than the screen until all of it shows", () => {
		const viewport = openOn([rect("large", 0, 0, 3000)]);
		expect(viewport.zoom).toBeLessThan(1);
		const visible = calcVisibleWorldRect(viewport);
		expect(visible.y).toBeLessThan(0);
		expect(visible.y + visible.height).toBeGreaterThan(3000);
	});

	it("frames a document as it declares, past zoom 1 too", () => {
		const viewport = openOn([rect("small", 0, 0)], { open: "fit-all" });
		// Its 40 px, over the 600 px the screen has in the tighter direction.
		expect(viewport.zoom).toBeGreaterThan(5);
	});

	it.each([
		{ name: "an empty document", root: [], view: undefined, screen: SCREEN },
		{
			name: "an empty document declaring how it opens",
			root: [],
			view: { open: "fit-all" } as const,
			screen: SCREEN,
		},
		{
			name: "a screen without an extent",
			root: [rect("small", 0, 0)],
			view: undefined,
			screen: { width: 0, height: 0 },
		},
	])("shows the origin at zoom 1 for $name", ({ root, view, screen }) => {
		expect(openOn(root, view, screen)).toEqual({
			minX: -48,
			minY: -48,
			zoom: 1,
			...screen,
		});
	});
});
