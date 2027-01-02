import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { collectUndecodableImageSources } from "../../../harness/collectUndecodableImageSources";

const image = (id: string, src: string) => ({
	id,
	type: "image",
	x: 0,
	y: 0,
	width: 40,
	height: 40,
	src,
});

const docOf = (...root: unknown[]): CanvasDoc =>
	({ version: 1, root }) as unknown as CanvasDoc;

describe("collectUndecodableImageSources", () => {
	it("names the src of a failed image whose bytes reached the page", () => {
		const doc = docOf(image("a", "broken.png"), image("b", "ok.png"));

		expect(
			collectUndecodableImageSources(
				doc,
				["a"],
				new Set(["broken.png", "ok.png"]),
			),
		).toEqual(["broken.png"]);
	});

	it("leaves out a failed image the resolver never handed bytes for", () => {
		// A file the Node side refused (a 404) has been reported already.
		const doc = docOf(image("a", "missing.png"));

		expect(collectUndecodableImageSources(doc, ["a"], new Set())).toEqual([]);
	});

	it("finds an image inside a group", () => {
		const doc = docOf({
			id: "g",
			type: "group",
			children: [image("inner", "nested/broken.png")],
		});

		expect(
			collectUndecodableImageSources(
				doc,
				["inner"],
				new Set(["nested/broken.png"]),
			),
		).toEqual(["nested/broken.png"]);
	});

	it("names a src once however many failed shapes draw it, in document order", () => {
		const doc = docOf(
			image("a", "second.png"),
			image("b", "first.png"),
			image("c", "second.png"),
		);

		expect(
			collectUndecodableImageSources(
				doc,
				["c", "b", "a"],
				new Set(["first.png", "second.png"]),
			),
		).toEqual(["second.png", "first.png"]);
	});

	it("ignores ids the document does not hold as images", () => {
		const doc = docOf(
			{ id: "r", type: "rect", x: 0, y: 0, width: 1, height: 1, src: "x.png" },
			image("a", "ok.png"),
		);

		expect(
			collectUndecodableImageSources(
				doc,
				["r", "gone"],
				new Set(["x.png", "ok.png"]),
			),
		).toEqual([]);
	});
});
