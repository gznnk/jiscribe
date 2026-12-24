import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import type { ConnectorState } from "../../../../../states/objects/connector/ConnectorState";
import type { GroupState } from "../../../../../states/objects/primitives/group/GroupState";
import { createTestRegistries } from "../../../../registries/createCanvasRegistries";
import { createCommandState } from "../../../__tests__/support/createCommandState";
import type { ClipboardData } from "../../ClipboardData";
import { dropDocumentHolders } from "../dropDocumentHolders";

const registries = createTestRegistries();

const rect = (id: string, x: number): unknown => ({
	id,
	type: "rect",
	x,
	y: 0,
	width: 40,
	height: 40,
});

const canvasObject = (id: string, x: number): unknown => ({
	id,
	type: "canvas",
	x,
	y: 0,
	width: 100,
	height: 100,
	doc: { version: 1, root: [] },
});

const group = (id: string, ...children: unknown[]): unknown => ({
	id,
	type: "group",
	children,
});

const connector = (
	id: string,
	sourceId: string,
	targetId: string,
): unknown => ({
	id,
	type: "connector",
	points: [],
	source: { owner: { id: sourceId }, anchor: { kind: "center" } },
	target: { owner: { id: targetId }, anchor: { kind: "center" } },
});

const clipboardOf = (...root: unknown[]): ClipboardData => {
	const { objects, rootIds } = createCommandState({
		version: 1,
		root,
	} as unknown as CanvasDoc);
	return {
		__type: "jiscribe-canvas-clipboard",
		version: 1,
		objects,
		rootIds,
		center: { x: 0, y: 0 },
	};
};

describe("dropDocumentHolders", () => {
	it("hands back the same payload when it holds no canvas object", () => {
		const data = clipboardOf(rect("a", 0), group("g", rect("b", 100)));
		expect(dropDocumentHolders(data, registries)).toBe(data);
	});

	it("leaves the canvas objects out, at the root and in a group", () => {
		const kept = dropDocumentHolders(
			clipboardOf(
				canvasObject("frame", 0),
				rect("a", 200),
				group("g", canvasObject("grouped-frame", 300), rect("b", 500)),
			),
			registries,
		)!;
		expect(kept.rootIds).toEqual(["a", "g"]);
		expect(Object.keys(kept.objects).sort()).toEqual(["a", "b", "g"]);
		expect((kept.objects["g"] as GroupState).childIds).toEqual(["b"]);
	});

	it("leaves out a group they were all of, and one that then holds nothing", () => {
		const kept = dropDocumentHolders(
			clipboardOf(
				rect("a", 0),
				group("outer", group("inner", canvasObject("frame", 100))),
			),
			registries,
		)!;
		expect(kept.rootIds).toEqual(["a"]);
		expect(Object.keys(kept.objects)).toEqual(["a"]);
	});

	it("takes the end a connector had on one off it", () => {
		const kept = dropDocumentHolders(
			clipboardOf(
				rect("a", 0),
				canvasObject("frame", 200),
				connector("line", "a", "frame"),
			),
			registries,
		)!;
		expect(kept.rootIds).toEqual(["a", "line"]);
		const line = kept.objects["line"] as ConnectorState;
		expect(line.source.owner?.id).toBe("a");
		expect(line.target.owner).toBeUndefined();
	});

	it("answers null when nothing else was copied", () => {
		expect(
			dropDocumentHolders(
				clipboardOf(canvasObject("a", 0), canvasObject("b", 200)),
				registries,
			),
		).toBeNull();
	});
});
