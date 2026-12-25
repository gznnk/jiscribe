import type { CanvasDoc, ObjectDocValidatorRegistry } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import type { NestedCanvasState } from "../../../../states/objects/primitives/canvas/NestedCanvasState";
import { createCanvasDocValidatorRegistry } from "../../../registries/createCanvasDocValidatorRegistry";
import type { ClipboardData } from "../ClipboardData";
import { normalizeClipboardNestedDocs } from "../ClipboardData";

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

const nestedCanvasState = (id: string, doc: unknown): ObjectState =>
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

const nestedDocOf = (data: ClipboardData, id: string): CanvasDoc =>
	(data.objects[id] as NestedCanvasState).doc;

describe("normalizeClipboardNestedDocs", () => {
	it("hands back the same payload when it holds no nested canvas, building no registry", () => {
		const data = clipboardOf([rectState("r1")]);

		expect(
			normalizeClipboardNestedDocs(data, () => {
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
		const data = clipboardOf([nestedCanvasState("c1", srcDoc)]);

		const normalized = normalizeClipboardNestedDocs(
			data,
			readDocValidatorRegistry,
		);

		expect(normalized).not.toBeNull();
		const normalizedDoc = nestedDocOf(normalized!, "c1");
		expect(normalizedDoc).not.toBe(srcDoc);
		expect(normalizedDoc.root.map(({ id }) => id)).toEqual([
			"inner-1",
			"inner-2",
		]);
		// An unknown value is stripped with a warning, as the parser does.
		expect(normalizedDoc.view).toEqual({});
		expect(srcDoc.view).toEqual({ open: "no-such-mode" });
	});

	it("keeps the marks of the runs in it, short of a link that may not be opened", () => {
		const marks = { highlight: "#eab30880", code: true };
		const data = clipboardOf([
			nestedCanvasState("c1", {
				version: 1,
				root: [
					{
						...rectDoc("inner-1"),
						text: [
							{ text: "docs", link: "https://example.com/", ...marks },
							{ text: "run", link: "javascript:alert(1)", ...marks },
						],
					},
				],
			}),
		]);

		const normalized = normalizeClipboardNestedDocs(
			data,
			readDocValidatorRegistry,
		);

		expect(normalized).not.toBeNull();
		expect(nestedDocOf(normalized!, "c1").root[0]).toMatchObject({
			text: [
				{ text: "docs", link: "https://example.com/", ...marks },
				{ text: "run", ...marks },
			],
		});
		expect(JSON.stringify(normalized)).not.toContain("javascript:");
	});

	it.each([
		[
			"an object failing its type's check",
			{ root: [{ id: "x", type: "rect" }] },
		],
		[
			"a run whose highlight is no safe CSS color",
			{
				root: [
					{
						...rectDoc("x"),
						text: [{ text: "hi", highlight: "red; } * { display: none" }],
					},
				],
			},
		],
		[
			"a background that is no safe CSS color",
			{ background: "red; } * { display: none", root: [rectDoc("x")] },
		],
		[
			"a nested canvas of its own",
			{
				root: [
					{
						id: "x",
						type: "canvas",
						x: 0,
						y: 0,
						width: 10,
						height: 10,
						doc: { version: 1, root: [] },
					},
				],
			},
		],
		[
			"a page, a file's own document alone being one",
			{ root: [{ id: "x", type: "page", children: [] }] },
		],
		["a paragraph", { root: [{ id: "x", type: "paragraph", text: "a" }] }],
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
	])("refuses a payload whose nested document holds %s", (_, docFields) => {
		const data = clipboardOf([
			rectState("r1"),
			nestedCanvasState("c1", { version: 1, ...docFields }),
		]);

		expect(
			normalizeClipboardNestedDocs(data, readDocValidatorRegistry),
		).toBeNull();
	});

	it("refuses two nested documents sharing an id", () => {
		const data = clipboardOf([
			nestedCanvasState("c1", { version: 1, root: [rectDoc("shared")] }),
			nestedCanvasState("c2", { version: 1, root: [rectDoc("shared")] }),
		]);

		expect(
			normalizeClipboardNestedDocs(data, readDocValidatorRegistry),
		).toBeNull();
	});
});
