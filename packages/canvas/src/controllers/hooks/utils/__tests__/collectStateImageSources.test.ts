import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import type { EmbeddedCanvasContentReader } from "../../../../rendering/objects/EmbeddedCanvasContentReaderContext";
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

const embeddedCanvas = (id: string, doc: CanvasDoc): ObjectState =>
	({ id, type: "canvas", doc }) as unknown as ObjectState;

/** The reader for a document holding no embedded canvas, which nothing may call. */
const readNoEmbeddedCanvas: EmbeddedCanvasContentReader = () => {
	throw new Error("the document holds no embedded canvas");
};

describe("collectStateImageSources", () => {
	it("yields nothing for a document with no objects", () => {
		expect(collectStateImageSources({}, readNoEmbeddedCanvas)).toEqual([]);
	});

	it("yields nothing for a document that draws no image", () => {
		expect(
			collectStateImageSources({ a: rect("a") }, readNoEmbeddedCanvas),
		).toEqual([]);
	});

	it("yields each src once, in first-seen order", () => {
		const objects = {
			a: image("a", "b.png"),
			b: image("b", "a.png"),
			c: image("c", "b.png"),
		};

		expect(collectStateImageSources(objects, readNoEmbeddedCanvas)).toEqual([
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

		expect(collectStateImageSources(objects, readNoEmbeddedCanvas)).toEqual([
			"ok.png",
		]);
	});

	it("lists the images an embedded canvas draws, as its reader maps them", () => {
		const embeddedDoc: CanvasDoc = { version: 1, root: [] };
		const objects = {
			a: image("a", "a.png"),
			c: embeddedCanvas("c", embeddedDoc),
		};
		const readEmbeddedCanvasContent: EmbeddedCanvasContentReader = (doc) => {
			expect(doc).toBe(embeddedDoc);
			return {
				objects: { inner: image("inner", "inner.png") },
				rootIds: ["inner"],
				paddedContentBox: null,
			};
		};

		expect(
			collectStateImageSources(objects, readEmbeddedCanvasContent),
		).toEqual(["a.png", "inner.png"]);
	});

	it("lists the images of a canvas inside an embedded canvas", () => {
		const outerDoc: CanvasDoc = { version: 1, root: [] };
		const innerDoc: CanvasDoc = { version: 1, root: [] };
		const contentOf = (object: ObjectState) => ({
			objects: { [object.id]: object },
			rootIds: [object.id],
			paddedContentBox: null,
		});
		const readEmbeddedCanvasContent: EmbeddedCanvasContentReader = (doc) =>
			contentOf(
				doc === outerDoc
					? embeddedCanvas("c2", innerDoc)
					: image("deep", "deep.png"),
			);

		expect(
			collectStateImageSources(
				{ c1: embeddedCanvas("c1", outerDoc) },
				readEmbeddedCanvasContent,
			),
		).toEqual(["deep.png"]);
	});

	it("passes a src the path rule would reject through untouched", () => {
		const objects = { a: image("a", "../outside.png") };

		expect(collectStateImageSources(objects, readNoEmbeddedCanvas)).toEqual([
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

	it("holds for a view that only moved an embedded canvas, its document kept", () => {
		const embeddedDoc: CanvasDoc = { version: 1, root: [] };
		const withCanvas = { ...base, c: embeddedCanvas("c", embeddedDoc) };
		const objects = createCowObjects(withCanvas);
		objects.c = { ...withCanvas.c, cx: 10 } as ObjectState;

		expect(holdsSameImageSources(objects, withCanvas)).toBe(true);
	});

	it("fails for a view that gave an embedded canvas another document", () => {
		const withCanvas = {
			...base,
			c: embeddedCanvas("c", { version: 1, root: [] }),
		};
		const objects = createCowObjects(withCanvas);
		objects.c = embeddedCanvas("c", { version: 1, root: [] });

		expect(holdsSameImageSources(objects, withCanvas)).toBe(false);
	});

	it("fails for two plain records, which only a full scan can compare", () => {
		expect(holdsSameImageSources({ ...base }, base)).toBe(false);
	});
});
