import type { ConnectorLabel } from "@jiscribe/doc";
import {
	CANVAS_FONT_FAMILIES,
	DEFAULT_FONT_FAMILY,
	createObjectTextStyleDefaultsRegistry,
} from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import type { NestedCanvasContentReader } from "../../../rendering/objects/NestedCanvasContentReaderContext";
import type { ObjectState } from "../../../states/objects/base/ObjectState";
import { connectorLabelToState } from "../../../states/objects/connector/ConnectorMapper";
import type { TextSlots } from "../../../states/objects/types/TextSlots";
import { collectDocFontRequests } from "../collectDocFontRequests";
import type { DocFontRequest } from "../createDocFontRequestCollector";

const textStyleDefaults = createObjectTextStyleDefaultsRegistry();

/** The reader for a document holding no nested canvas, which nothing may call. */
const readNoNestedCanvas: NestedCanvasContentReader = () => {
	throw new Error("the document holds no nested canvas");
};

const shape = (id: string, text: TextSlots, type = "rect"): ObjectState =>
	({ id, type, text }) as unknown as ObjectState;

const connector = (
	id: string,
	label: ConnectorLabel | undefined,
): ObjectState =>
	({
		id,
		type: "connector",
		source: { x: 0, y: 0 },
		target: { x: 1, y: 1 },
		...connectorLabelToState(label),
	}) as unknown as ObjectState;

/** The request's characters as a set, since the collector fixes no order. */
const charactersOf = (request: DocFontRequest): string[] =>
	[...request.text].sort();

describe("collectDocFontRequests", () => {
	it("yields nothing for a document with no objects", () => {
		expect(
			collectDocFontRequests({}, textStyleDefaults, readNoNestedCanvas),
		).toEqual([]);
	});

	it("merges objects that resolve to the same face into one request", () => {
		const objects = {
			a: shape("a", { body: { text: "Hi" } }),
			b: shape("b", { body: { text: "there" } }),
		};

		const requests = collectDocFontRequests(
			objects,
			textStyleDefaults,
			readNoNestedCanvas,
		);

		expect(requests).toHaveLength(1);
		expect(requests[0]).toMatchObject({
			fontStyle: "normal",
			fontWeight: "normal",
			fontFamily: DEFAULT_FONT_FAMILY,
		});
		expect(charactersOf(requests[0])).toEqual([..."Hitehr"].sort());
	});

	it("splits a run that overrides the face off into its own request", () => {
		const objects = {
			a: shape("a", {
				body: {
					text: [{ text: "plain" }, { text: "bold", fontWeight: "bold" }],
				},
			}),
		};

		const requests = collectDocFontRequests(
			objects,
			textStyleDefaults,
			readNoNestedCanvas,
		);

		expect(requests.map((request) => request.fontWeight)).toEqual([
			"normal",
			"bold",
		]);
		expect(charactersOf(requests[0])).toEqual([..."plain"].sort());
		expect(charactersOf(requests[1])).toEqual([..."bold"].sort());
	});

	it("asks for the monospace face for inline code, unless the run names its own", () => {
		const objects = {
			a: shape("a", {
				body: {
					text: [
						{ text: "run " },
						{ text: "npm", code: true },
						{ text: "it", code: true, fontFamily: "serif" },
					],
				},
			}),
		};

		const requests = collectDocFontRequests(
			objects,
			textStyleDefaults,
			readNoNestedCanvas,
		);

		expect(requests.map((request) => request.fontFamily)).toEqual([
			DEFAULT_FONT_FAMILY,
			CANVAS_FONT_FAMILIES.find(({ id }) => id === "mono")?.stack,
			"serif",
		]);
		expect(charactersOf(requests[1])).toEqual([..."npm"].sort());
	});

	it("takes each row of a row-partitioned slot", () => {
		const objects = {
			a: shape("a", { rows: { text: ["one", "two"] } }, "record"),
		};

		const requests = collectDocFontRequests(
			objects,
			textStyleDefaults,
			readNoNestedCanvas,
		);

		expect(requests).toHaveLength(1);
		expect(charactersOf(requests[0])).toEqual([..."onetw"].sort());
	});

	it("resolves a slot through the type's own defaults", () => {
		const registry = createObjectTextStyleDefaultsRegistry();
		registry.register("sticky", {
			byTextSlot: { body: { fontWeight: "bold" } },
		});
		const objects = { a: shape("a", { body: { text: "note" } }, "sticky") };

		const requests = collectDocFontRequests(
			objects,
			registry,
			readNoNestedCanvas,
		);

		expect(requests[0].fontWeight).toBe("bold");
	});

	it("puts a connector label on the label's own defaults", () => {
		const objects = { a: connector("a", { text: "edge" }) };

		const requests = collectDocFontRequests(
			objects,
			textStyleDefaults,
			readNoNestedCanvas,
		);

		expect(requests).toEqual([
			{
				fontStyle: "normal",
				fontWeight: "normal",
				fontFamily: DEFAULT_FONT_FAMILY,
				text: "edg",
			},
		]);
	});

	it("skips texts that draw nothing, so an empty document asks for no face", () => {
		const objects = {
			a: shape("a", { body: { text: "  \n " } }),
			b: connector("b", { text: "" }),
			c: connector("c", undefined),
		};

		expect(
			collectDocFontRequests(objects, textStyleDefaults, readNoNestedCanvas),
		).toEqual([]);
	});

	it("requests the faces a nested canvas's objects draw in, as its reader maps them", () => {
		const nestedDoc = { version: 1 as const, root: [] };
		const objects = {
			a: shape("a", { body: { text: "ab" } }),
			c: {
				id: "c",
				type: "canvas",
				cx: 0,
				cy: 0,
				width: 100,
				height: 100,
				doc: nestedDoc,
			} as unknown as ObjectState,
		};
		const readNestedCanvasContent: NestedCanvasContentReader = (doc) => {
			expect(doc).toBe(nestedDoc);
			return {
				objects: {
					inner: shape("inner", {
						body: { text: "xy", fontWeight: "bold" },
					}),
				},
				rootIds: ["inner"],
				paddedContentBox: null,
			};
		};

		const requests = collectDocFontRequests(
			objects,
			textStyleDefaults,
			readNestedCanvasContent,
		);

		expect(requests.map((request) => request.fontWeight)).toEqual([
			"normal",
			"bold",
		]);
		expect(charactersOf(requests[1])).toEqual(["x", "y"]);
	});
});
