import type { CanvasDoc } from "@jiscribe/doc";
import { advanceTextMeasurementGeneration } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { createCanvasRegistries } from "../../../registries/createCanvasRegistries";
import { createEmbeddedCanvasContentCache } from "../createEmbeddedCanvasContentCache";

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

describe("createEmbeddedCanvasContentCache", () => {
	it("maps the document's objects in its own space, in document order", () => {
		const { readContent: read } = createEmbeddedCanvasContentCache(
			createCanvasRegistries(),
		);

		const content = read(embeddedDoc());

		expect(content.rootIds).toEqual(["a", "b"]);
		expect(content.objects.b).toMatchObject({ cx: 120, cy: 60 });
	});

	it("shows the content's extent alone when the document declares no padding", () => {
		const { readContent: read } = createEmbeddedCanvasContentCache(
			createCanvasRegistries(),
		);

		expect(read(embeddedDoc()).paddedContentBox).toEqual({
			x: 0,
			y: 0,
			width: 140,
			height: 70,
		});
	});

	it("grows the extent by the document's padding, a side left out being 0", () => {
		const { readContent: read } = createEmbeddedCanvasContentCache(
			createCanvasRegistries(),
		);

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
		const { readContent: read } = createEmbeddedCanvasContentCache(
			createCanvasRegistries(),
		);

		expect(read(embeddedDoc({ root: [] })).paddedContentBox).toBeNull();
	});

	it("answers the same object for the same document while the measurement stands", () => {
		const { readContent: read } = createEmbeddedCanvasContentCache(
			createCanvasRegistries(),
		);
		const doc = embeddedDoc();

		expect(read(doc)).toBe(read(doc));
		// Equal JSON is not enough: the cache keys on the document object.
		expect(read(embeddedDoc())).not.toBe(read(doc));
	});

	it("maps the document again once the text measurement moves on", () => {
		const { readContent: read } = createEmbeddedCanvasContentCache(
			createCanvasRegistries(),
		);
		const doc = embeddedDoc();
		const before = read(doc);

		advanceTextMeasurementGeneration();

		const after = read(doc);
		expect(after).not.toBe(before);
		expect(after).toEqual(before);
		expect(read(doc)).toBe(after);
	});

	it("answers an adopted document with the objects it was written from", () => {
		const { readContent, readState, adoptState } =
			createEmbeddedCanvasContentCache(createCanvasRegistries());
		const mapped = readContent(embeddedDoc());
		const doc = embeddedDoc();
		adoptState(doc, mapped);

		const adopted = readContent(doc);
		expect(adopted.objects).toBe(mapped.objects);
		expect(adopted.rootIds).toBe(mapped.rootIds);
		expect(adopted.paddedContentBox).toEqual(mapped.paddedContentBox);
		expect(readState(doc).objects).toBe(mapped.objects);
	});

	it("keeps the answer already given when the document is adopted after it", () => {
		const { readContent, adoptState } = createEmbeddedCanvasContentCache(
			createCanvasRegistries(),
		);
		const doc = embeddedDoc();
		const content = readContent(doc);
		adoptState(doc, { objects: {}, rootIds: [] });

		expect(readContent(doc)).toBe(content);
	});

	it("keeps one cache per reader, so canvases with other types never share an answer", () => {
		const doc = embeddedDoc();
		const { readContent: readAll } = createEmbeddedCanvasContentCache(
			createCanvasRegistries(),
		);
		const { readContent: readWithoutRect } = createEmbeddedCanvasContentCache(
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
		const first = createEmbeddedCanvasContentCache(registries).readContent(doc);
		const second =
			createEmbeddedCanvasContentCache(registries).readContent(doc);

		expect(second).not.toBe(first);
		expect(second).toEqual(first);
	});
});
