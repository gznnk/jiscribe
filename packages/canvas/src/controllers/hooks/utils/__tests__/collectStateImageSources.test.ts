import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import type { NestedCanvasContentReader } from "../../../../rendering/objects/NestedCanvasContentReaderContext";
import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import { createCowObjects } from "../../../utils/cowObjects";
import {
	collectStateImageSources,
	holdsSameImageSources,
} from "../collectStateImageSources";

const image = (id: string, src: unknown): ObjectState =>
	({ id, type: "image", src }) as unknown as ObjectState;

const rect = (id: string): ObjectState =>
	({ id, type: "rect" }) as unknown as ObjectState;

const nestedCanvas = (id: string, doc: CanvasDoc): ObjectState =>
	({ id, type: "canvas", doc }) as unknown as ObjectState;

/** The reader for a document holding no nested canvas, which nothing may call. */
const readNoNestedCanvas: NestedCanvasContentReader = () => {
	throw new Error("the document holds no nested canvas");
};

describe("collectStateImageSources", () => {
	it("yields nothing for a document with no objects", () => {
		expect(collectStateImageSources({}, readNoNestedCanvas)).toEqual([]);
	});

	it("yields nothing for a document that draws no image", () => {
		expect(
			collectStateImageSources({ a: rect("a") }, readNoNestedCanvas),
		).toEqual([]);
	});

	it("yields each src once, in first-seen order", () => {
		const objects = {
			a: image("a", "b.png"),
			b: image("b", "a.png"),
			c: image("c", "b.png"),
		};

		expect(collectStateImageSources(objects, readNoNestedCanvas)).toEqual([
			"b.png",
			"a.png",
		]);
	});

	it("skips an object whose src is not a string", () => {
		const objects = {
			a: image("a", 42),
			b: image("b", undefined),
			c: image("c", "ok.png"),
		};

		expect(collectStateImageSources(objects, readNoNestedCanvas)).toEqual([
			"ok.png",
		]);
	});

	it("lists the images a nested canvas draws, as its reader maps them", () => {
		const nestedDoc: CanvasDoc = { version: 1, root: [] };
		const objects = {
			a: image("a", "a.png"),
			c: nestedCanvas("c", nestedDoc),
		};
		const readNestedCanvasContent: NestedCanvasContentReader = (doc) => {
			expect(doc).toBe(nestedDoc);
			return {
				objects: { inner: image("inner", "inner.png") },
				rootIds: ["inner"],
				paddedContentBox: null,
			};
		};

		expect(collectStateImageSources(objects, readNestedCanvasContent)).toEqual([
			"a.png",
			"inner.png",
		]);
	});

	it("passes a src the path rule would reject through untouched", () => {
		const objects = { a: image("a", "../outside.png") };

		expect(collectStateImageSources(objects, readNoNestedCanvas)).toEqual([
			"../outside.png",
		]);
	});
});

describe("holdsSameImageSources", () => {
	const base = { a: image("a", "a.png"), r: rect("r") };

	it("holds for a view that only moved an image", () => {
		const objects = createCowObjects(base);
		objects.a = { ...base.a, cx: 10 } as ObjectState;

		expect(holdsSameImageSources(objects, base)).toBe(true);
	});

	it("holds for a view that only wrote non-images", () => {
		const objects = createCowObjects(base);
		objects.r = { ...base.r, cx: 10 } as ObjectState;

		expect(holdsSameImageSources(objects, base)).toBe(true);
	});

	it("fails for a view that changed an image's src", () => {
		const objects = createCowObjects(base);
		objects.a = image("a", "b.png");

		expect(holdsSameImageSources(objects, base)).toBe(false);
	});

	it("fails for a view that added an image", () => {
		const objects = createCowObjects(base);
		objects.b = image("b", "b.png");

		expect(holdsSameImageSources(objects, base)).toBe(false);
	});

	it("holds for a view that only moved a nested canvas, its document kept", () => {
		const nestedDoc: CanvasDoc = { version: 1, root: [] };
		const withCanvas = { ...base, c: nestedCanvas("c", nestedDoc) };
		const objects = createCowObjects(withCanvas);
		objects.c = { ...withCanvas.c, cx: 10 } as ObjectState;

		expect(holdsSameImageSources(objects, withCanvas)).toBe(true);
	});

	it("fails for a view that gave a nested canvas another document", () => {
		const withCanvas = {
			...base,
			c: nestedCanvas("c", { version: 1, root: [] }),
		};
		const objects = createCowObjects(withCanvas);
		objects.c = nestedCanvas("c", { version: 1, root: [] });

		expect(holdsSameImageSources(objects, withCanvas)).toBe(false);
	});

	it("fails for two plain records, which only a full scan can compare", () => {
		expect(holdsSameImageSources({ ...base }, base)).toBe(false);
	});
});
