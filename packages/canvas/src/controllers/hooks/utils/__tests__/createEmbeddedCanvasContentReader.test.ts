import type { CanvasDoc } from "@jiscribe/doc";
import { advanceTextMeasurementGeneration } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { createCanvasRegistries } from "../../../registries/createCanvasRegistries";
import { createEmbeddedCanvasContentReader } from "../createEmbeddedCanvasContentReader";

const rectDoc = (id: string, x: number, y: number) => ({
	id,
	type: "rect",
	x,
	y,
	width: 40,
	height: 20,
});

const embeddedDoc = (fields: Partial<CanvasDoc> = {}): CanvasDoc =>
	({
		version: 1,
		root: [rectDoc("a", 0, 0), rectDoc("b", 100, 50)],
		...fields,
	}) as unknown as CanvasDoc;

describe("createEmbeddedCanvasContentReader", () => {
	it("maps the document's objects in its own space, in document order", () => {
		const read = createEmbeddedCanvasContentReader(createCanvasRegistries());

		const content = read(embeddedDoc());

		expect(content.rootIds).toEqual(["a", "b"]);
		expect(content.objects.b).toMatchObject({ cx: 120, cy: 60 });
	});

	it("shows the content's extent alone when the document declares no padding", () => {
		const read = createEmbeddedCanvasContentReader(createCanvasRegistries());

		expect(read(embeddedDoc()).paddedContentBox).toEqual({
			x: 0,
			y: 0,
			width: 140,
			height: 70,
		});
	});

	it("grows the extent by the document's padding, a side left out being 0", () => {
		const read = createEmbeddedCanvasContentReader(createCanvasRegistries());

		const content = read(
			embeddedDoc({ view: { padding: { top: 10, left: 5 } } }),
		);

		expect(content.paddedContentBox).toEqual({
			x: -5,
			y: -10,
			width: 145,
			height: 80,
		});
	});

	it("shows no box for a document with nothing to measure", () => {
		const read = createEmbeddedCanvasContentReader(createCanvasRegistries());

		expect(read(embeddedDoc({ root: [] })).paddedContentBox).toBeNull();
	});

	it("answers the same object for the same document while the measurement stands", () => {
		const read = createEmbeddedCanvasContentReader(createCanvasRegistries());
		const doc = embeddedDoc();

		expect(read(doc)).toBe(read(doc));
		// Equal JSON is not enough: the cache keys on the document object.
		expect(read(embeddedDoc())).not.toBe(read(doc));
	});

	it("maps the document again once the text measurement moves on", () => {
		const read = createEmbeddedCanvasContentReader(createCanvasRegistries());
		const doc = embeddedDoc();
		const before = read(doc);

		advanceTextMeasurementGeneration();

		const after = read(doc);
		expect(after).not.toBe(before);
		expect(after).toEqual(before);
		expect(read(doc)).toBe(after);
	});

	it("keeps one cache per reader, so canvases with other types never share an answer", () => {
		const doc = embeddedDoc();
		const readAll = createEmbeddedCanvasContentReader(createCanvasRegistries());
		const readWithoutRect = createEmbeddedCanvasContentReader(
			createCanvasRegistries({ objectTypes: ["ellipse"] }),
		);

		expect(readAll(doc).rootIds).toEqual(["a", "b"]);
		// A canvas that does not map rect holds the objects aside, drawing none.
		expect(readWithoutRect(doc).rootIds).toEqual([]);
		expect(readWithoutRect(doc).paddedContentBox).toBeNull();
	});

	// Canvases without a configuration share one bundle that is never let go, so
	// entries kept by it would outlive them.
	it("shares no entry between two readers of one registries bundle", () => {
		const registries = createCanvasRegistries();
		const doc = embeddedDoc();
		const first = createEmbeddedCanvasContentReader(registries)(doc);
		const second = createEmbeddedCanvasContentReader(registries)(doc);

		expect(second).not.toBe(first);
		expect(second).toEqual(first);
	});
});
