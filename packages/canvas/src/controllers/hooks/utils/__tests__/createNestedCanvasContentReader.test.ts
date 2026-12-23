import type { CanvasDoc } from "@jiscribe/doc";
import {
	advanceTextMeasurementGeneration,
	readTextMeasurementGeneration,
} from "@jiscribe/doc";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { readNestedDocState } from "../../../history/nestedDocStateMemo";
import { createCanvasRegistries } from "../../../registries/createCanvasRegistries";
import type * as CalcPaddedContentBoxModule from "../../../utils/enteredCanvas/calcPaddedContentBox";
import { calcPaddedContentBox } from "../../../utils/enteredCanvas/calcPaddedContentBox";
import { createNestedCanvasContentReader } from "../createNestedCanvasContentReader";

vi.mock(
	"../../../utils/enteredCanvas/calcPaddedContentBox",
	async (importOriginal) => {
		const original = await importOriginal<typeof CalcPaddedContentBoxModule>();
		return { calcPaddedContentBox: vi.fn(original.calcPaddedContentBox) };
	},
);

beforeEach(() => {
	vi.mocked(calcPaddedContentBox).mockClear();
});

const rectDoc = (id: string, x: number, y: number) => ({
	id,
	type: "rect",
	x,
	y,
	width: 40,
	height: 20,
});

const nestedDoc = (fields: Partial<CanvasDoc> = {}): CanvasDoc =>
	({
		version: 1,
		root: [rectDoc("a", 0, 0), rectDoc("b", 100, 50)],
		...fields,
	}) as unknown as CanvasDoc;

describe("createNestedCanvasContentReader", () => {
	it("maps the document's objects in its own space, in document order", () => {
		const read = createNestedCanvasContentReader(createCanvasRegistries());

		const content = read(nestedDoc());

		expect(content.rootIds).toEqual(["a", "b"]);
		expect(content.objects.b).toMatchObject({ cx: 120, cy: 60 });
	});

	it("shows the content's extent alone when the document declares no padding", () => {
		const read = createNestedCanvasContentReader(createCanvasRegistries());

		expect(read(nestedDoc()).paddedContentBox).toEqual({
			x: 0,
			y: 0,
			width: 140,
			height: 70,
		});
	});

	it("grows the extent by the document's padding, a side left out being 0", () => {
		const read = createNestedCanvasContentReader(createCanvasRegistries());

		const content = read(
			nestedDoc({ view: { padding: { top: 10, left: 5 } } }),
		);

		expect(content.paddedContentBox).toEqual({
			x: -5,
			y: -10,
			width: 145,
			height: 80,
		});
	});

	it("shows no box for a document with nothing to measure", () => {
		const read = createNestedCanvasContentReader(createCanvasRegistries());

		expect(read(nestedDoc({ root: [] })).paddedContentBox).toBeNull();
	});

	it("holds no state for the document, so entering after the fonts landed maps it anew", () => {
		const registries = createCanvasRegistries();
		const doc = nestedDoc();
		createNestedCanvasContentReader(registries)(doc);

		advanceTextMeasurementGeneration();

		expect(readNestedDocState(doc, registries).textMeasurementGeneration).toBe(
			readTextMeasurementGeneration(),
		);
	});

	it.each([
		["a document with content", nestedDoc()],
		["a document with nothing to measure", nestedDoc({ root: [] })],
	])("measures the box of %s once, when it is first read", (_name, doc) => {
		const read = createNestedCanvasContentReader(createCanvasRegistries());

		const content = read(doc);
		expect(content.objects).toBeDefined();
		expect(calcPaddedContentBox).not.toHaveBeenCalled();

		expect(content.paddedContentBox).toBe(content.paddedContentBox);
		expect(read(doc).paddedContentBox).toBe(content.paddedContentBox);
		expect(calcPaddedContentBox).toHaveBeenCalledTimes(1);
	});

	it("answers the same object for the same document while the measurement stands", () => {
		const read = createNestedCanvasContentReader(createCanvasRegistries());
		const doc = nestedDoc();

		expect(read(doc)).toBe(read(doc));
		// Equal JSON is not enough: the cache keys on the document object.
		expect(read(nestedDoc())).not.toBe(read(doc));
	});

	it("maps the document again once the text measurement moves on", () => {
		const read = createNestedCanvasContentReader(createCanvasRegistries());
		const doc = nestedDoc();
		const before = read(doc);

		advanceTextMeasurementGeneration();

		const after = read(doc);
		expect(after).not.toBe(before);
		expect(after).toEqual(before);
		expect(read(doc)).toBe(after);
	});

	it("keeps one cache per reader, so canvases with other types never share an answer", () => {
		const doc = nestedDoc();
		const readAll = createNestedCanvasContentReader(createCanvasRegistries());
		const readWithoutRect = createNestedCanvasContentReader(
			createCanvasRegistries({ objectTypes: ["ellipse"] }),
		);

		expect(readAll(doc).rootIds).toEqual(["a", "b"]);
		// A canvas that does not map rect holds the objects aside, drawing none.
		expect(readWithoutRect(doc).rootIds).toEqual([]);
		expect(readWithoutRect(doc).paddedContentBox).toBeNull();
	});
});
