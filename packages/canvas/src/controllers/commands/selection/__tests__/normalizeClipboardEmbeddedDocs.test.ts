import type { CanvasDoc, ObjectDocValidatorRegistry } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import type { EmbeddedCanvasState } from "../../../../states/objects/primitives/canvas/EmbeddedCanvasState";
import { createCanvasDocValidatorRegistry } from "../../../registries/createCanvasDocValidatorRegistry";
import type { ClipboardData } from "../ClipboardData";
import { normalizeClipboardEmbeddedDocs } from "../ClipboardData";

const docValidatorRegistry = createCanvasDocValidatorRegistry(undefined);
const readDocValidatorRegistry = (): ObjectDocValidatorRegistry =>
	docValidatorRegistry;

const rectDoc = (id: string) => ({
	id,
	type: "rect",
	x: 0,
	y: 0,
	width: 40,
	height: 40,
});

const canvasDoc = (id: string, root: unknown[]) => ({
	id,
	type: "canvas",
	x: 0,
	y: 0,
	width: 10,
	height: 10,
	doc: { version: 1, root },
});

const rectState = (id: string): ObjectState =>
	({
		id,
		type: "rect",
		cx: 0,
		cy: 0,
		width: 10,
		height: 10,
		rotation: 0,
		scaleX: 1,
		scaleY: 1,
		text: { body: { text: "" } },
	}) as unknown as ObjectState;

const embeddedCanvasState = (id: string, doc: unknown): ObjectState =>
	({
		id,
		type: "canvas",
		cx: 0,
		cy: 0,
		width: 320,
		height: 200,
		doc,
	}) as unknown as ObjectState;

const clipboardOf = (objects: ObjectState[]): ClipboardData => ({
	__type: "jiscribe-canvas-clipboard",
	version: 1,
	center: { x: 0, y: 0 },
	rootIds: objects.map(({ id }) => id),
	objects: Object.fromEntries(objects.map((object) => [object.id, object])),
});

const embeddedDocOf = (data: ClipboardData, id: string): CanvasDoc =>
	(data.objects[id] as EmbeddedCanvasState).doc;

describe("normalizeClipboardEmbeddedDocs", () => {
	it("hands back the same payload when it holds no embedded canvas, building no registry", () => {
		const data = clipboardOf([rectState("r1")]);

		expect(
			normalizeClipboardEmbeddedDocs(data, () => {
				throw new Error("no registry is needed");
			}),
		).toBe(data);
	});

	it("stores the normalized copy of a valid document, the payload left as it was", () => {
		const srcDoc = {
			version: 1,
			root: [rectDoc("inner-1"), rectDoc("inner-2")],
			view: { open: "no-such-mode" },
		};
		const data = clipboardOf([embeddedCanvasState("c1", srcDoc)]);

		const normalized = normalizeClipboardEmbeddedDocs(
			data,
			readDocValidatorRegistry,
		);

		expect(normalized).not.toBeNull();
		const normalizedDoc = embeddedDocOf(normalized!, "c1");
		expect(normalizedDoc).not.toBe(srcDoc);
		expect(normalizedDoc.root.map(({ id }) => id)).toEqual([
			"inner-1",
			"inner-2",
		]);
		// An unknown value is stripped with a warning, as the parser does.
		expect(normalizedDoc.view).toEqual({});
		expect(srcDoc.view).toEqual({ open: "no-such-mode" });
	});

	it.each([
		[
			"an object failing its type's check",
			{ root: [{ id: "x", type: "rect" }] },
		],
		[
			"a background that is no safe CSS color",
			{ background: "red; } * { display: none", root: [rectDoc("x")] },
		],
		[
			"a canvas using an id the payload uses outside it",
			{ root: [canvasDoc("x", [rectDoc("r1")])] },
		],
		[
			"a connector ending on an object outside it",
			{
				root: [
					rectDoc("x"),
					{
						id: "line",
						type: "connector",
						source: { owner: { id: "x" }, anchor: { kind: "center" } },
						target: { owner: { id: "r1" }, anchor: { kind: "center" } },
					},
				],
			},
		],
		["an id the payload uses outside it", { root: [rectDoc("r1")] }],
		["its holder's own id", { root: [rectDoc("c1")] }],
	])("refuses a payload whose embedded document holds %s", (_, docFields) => {
		const data = clipboardOf([
			rectState("r1"),
			embeddedCanvasState("c1", { version: 1, ...docFields }),
		]);

		expect(
			normalizeClipboardEmbeddedDocs(data, readDocValidatorRegistry),
		).toBeNull();
	});

	it("accepts a canvas inside an embedded document", () => {
		const data = clipboardOf([
			embeddedCanvasState("c1", {
				version: 1,
				root: [canvasDoc("c2", [rectDoc("x")])],
			}),
		]);

		const normalized = normalizeClipboardEmbeddedDocs(
			data,
			readDocValidatorRegistry,
		);

		expect(normalized).not.toBeNull();
		expect(embeddedDocOf(normalized!, "c1").root).toEqual([
			canvasDoc("c2", [rectDoc("x")]),
		]);
	});

	it("refuses two embedded documents sharing an id, one of them two canvases down", () => {
		const data = clipboardOf([
			embeddedCanvasState("c1", {
				version: 1,
				root: [canvasDoc("c3", [rectDoc("shared")])],
			}),
			embeddedCanvasState("c2", { version: 1, root: [rectDoc("shared")] }),
		]);

		expect(
			normalizeClipboardEmbeddedDocs(data, readDocValidatorRegistry),
		).toBeNull();
	});

	it("refuses two embedded documents sharing an id", () => {
		const data = clipboardOf([
			embeddedCanvasState("c1", { version: 1, root: [rectDoc("shared")] }),
			embeddedCanvasState("c2", { version: 1, root: [rectDoc("shared")] }),
		]);

		expect(
			normalizeClipboardEmbeddedDocs(data, readDocValidatorRegistry),
		).toBeNull();
	});
});
