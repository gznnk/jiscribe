import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { readCachedSnapshotDoc } from "../../history/readCachedSnapshotDoc";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import {
	createInitialControllerState,
	INITIAL_VIEWPORT,
} from "../createInitialControllerState";

const registries = createTestRegistries();

const docWithRect: CanvasDoc = {
	version: 1,
	root: [
		{
			id: "rect-1",
			type: "rect",
			x: 0,
			y: 0,
			width: 10,
			height: 10,
		},
	],
} as unknown as CanvasDoc;

describe("createInitialControllerState", () => {
	it("converts the Doc to state while initializing editing-related defaults to empty", () => {
		const state = createInitialControllerState(docWithRect, registries);

		expect(state.objects["rect-1"]).toMatchObject({ cx: 5, cy: 5 });
		expect(state.selection.objectIds).toEqual([]);
		expect(state.drag).toBeNull();
		expect(state.multiSelectGroup).toBeNull();
		expect(state.mode).toEqual({ kind: "normal" });
		expect(state.pathPreview).toBeNull();
		expect(state.commitVersion).toBe(0);
		expect(state.saveRequest.version).toBe(0);
	});

	it("history has empty past/future and the initial Doc as present", () => {
		const state = createInitialControllerState(docWithRect, registries);

		expect(state.history.past).toEqual([]);
		expect(state.history.future).toEqual([]);
		// The initial present wraps the original doc verbatim (no round-trip conversion)
		expect(
			readCachedSnapshotDoc(
				state.history.present,
				registries.objectMapper,
				"file",
			),
		).toBe(docWithRect);
	});

	it("returns an independent state on each call (does not share caches, etc.)", () => {
		const a = createInitialControllerState(docWithRect, registries);
		const b = createInitialControllerState(docWithRect, registries);

		expect(a).not.toBe(b);
		expect(a.dragStartCaches).not.toBe(b.dragStartCaches);
		expect(a.history).not.toBe(b.history);
	});

	it("starts at INITIAL_VIEWPORT when no initialCamera is given", () => {
		const state = createInitialControllerState(docWithRect, registries);

		expect(state.viewport).toEqual(INITIAL_VIEWPORT);
		// A copy, so freezing or replacing one canvas's viewport cannot reach the
		// constant every other canvas starts from.
		expect(state.viewport).not.toBe(INITIAL_VIEWPORT);
	});

	it("seeds the viewport camera from initialCamera without touching width/height", () => {
		const base = createInitialControllerState(docWithRect, registries);
		const state = createInitialControllerState(docWithRect, registries, {
			minX: 10,
			minY: 20,
			zoom: 2,
		});

		// Camera adopted so the first paint lands at the host's pan/zoom (no flash).
		expect(state.viewport).toMatchObject({ minX: 10, minY: 20, zoom: 2 });
		// Width/height stay the placeholder (host does not control pixel size).
		expect(state.viewport.width).toBe(base.viewport.width);
		expect(state.viewport.height).toBe(base.viewport.height);
	});

	it("starts editing when isViewOnly is left out, and in the host's preview when it is true", () => {
		expect(
			createInitialControllerState(docWithRect, registries).previewOwner,
		).toBeNull();
		expect(
			createInitialControllerState(
				docWithRect,
				registries,
				undefined,
				undefined,
				undefined,
				true,
			).previewOwner,
		).toBe("host");
	});

	it("starts collapsed, both sidebars closed and fully expanded, when no initialSidebars is given", () => {
		const state = createInitialControllerState(docWithRect, registries);

		expect(state.isChromeExpanded).toBe(false);
		expect(state.stencilLibraryPanel).toEqual({
			isOpen: false,
			collapsedSectionIds: [],
		});
		expect(state.propertyPanel).toEqual({
			isOpen: false,
			collapsedSectionIds: [],
		});
	});

	it("seeds the chrome's form and both sidebars from initialSidebars", () => {
		const state = createInitialControllerState(
			docWithRect,
			registries,
			undefined,
			undefined,
			{
				isExpanded: true,
				left: { isOpen: true },
				right: { isOpen: false },
				panels: {
					stencilLibrary: { collapsedSectionIds: ["basic"] },
					properties: { collapsedSectionIds: ["text"] },
				},
			},
		);

		expect(state.isChromeExpanded).toBe(true);
		expect(state.stencilLibraryPanel).toEqual({
			isOpen: true,
			collapsedSectionIds: ["basic"],
		});
		expect(state.propertyPanel).toEqual({
			isOpen: false,
			collapsedSectionIds: ["text"],
		});
	});

	it("leaves the properties panel at its default when only stencilLibrary is given", () => {
		const state = createInitialControllerState(
			docWithRect,
			registries,
			undefined,
			undefined,
			{ panels: { stencilLibrary: { collapsedSectionIds: ["basic"] } } },
		);

		expect(state.stencilLibraryPanel).toEqual({
			isOpen: false,
			collapsedSectionIds: ["basic"],
		});
		expect(state.propertyPanel).toEqual({
			isOpen: false,
			collapsedSectionIds: [],
		});
	});

	it("leaves the right edge closed when only left is given", () => {
		const state = createInitialControllerState(
			docWithRect,
			registries,
			undefined,
			undefined,
			{ left: { isOpen: true } },
		);

		expect(state.stencilLibraryPanel).toEqual({
			isOpen: true,
			collapsedSectionIds: [],
		});
		expect(state.propertyPanel).toEqual({
			isOpen: false,
			collapsedSectionIds: [],
		});
	});
});
