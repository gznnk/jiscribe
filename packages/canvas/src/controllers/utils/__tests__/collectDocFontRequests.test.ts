import type { ConnectorLabel } from "@jiscribe/doc";
import {
	DEFAULT_FONT_FAMILY,
	createObjectTextStyleDefaultsRegistry,
} from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import type { EmbeddedCanvasContentReader } from "../../../rendering/objects/EmbeddedCanvasContentReaderContext";
import type { ObjectState } from "../../../states/objects/base/ObjectState";
import { connectorLabelToState } from "../../../states/objects/connector/ConnectorMapper";
import type { TextSlots } from "../../../states/objects/types/TextSlots";
import type { DocFontRequest } from "../collectDocFontRequests";
import { collectDocFontRequests } from "../collectDocFontRequests";

const textStyleDefaults = createObjectTextStyleDefaultsRegistry();

/** The reader for a document holding no embedded canvas, which nothing may call. */
const readNoEmbeddedCanvas: EmbeddedCanvasContentReader = () => {
	throw new Error("the document holds no embedded canvas");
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
			collectDocFontRequests({}, textStyleDefaults, readNoEmbeddedCanvas),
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
			readNoEmbeddedCanvas,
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
			readNoEmbeddedCanvas,
		);

		expect(requests.map((request) => request.fontWeight)).toEqual([
			"normal",
			"bold",
		]);
		expect(charactersOf(requests[0])).toEqual([..."plain"].sort());
		expect(charactersOf(requests[1])).toEqual([..."bold"].sort());
	});

	it("takes each row of a row-partitioned slot", () => {
		const objects = {
			a: shape("a", { rows: { text: ["one", "two"] } }, "record"),
		};

		const requests = collectDocFontRequests(
			objects,
			textStyleDefaults,
			readNoEmbeddedCanvas,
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
			readNoEmbeddedCanvas,
		);

		expect(requests[0].fontWeight).toBe("bold");
	});

	it("puts a connector label on the label's own defaults", () => {
		const objects = { a: connector("a", { text: "edge" }) };

		const requests = collectDocFontRequests(
			objects,
			textStyleDefaults,
			readNoEmbeddedCanvas,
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
			collectDocFontRequests(objects, textStyleDefaults, readNoEmbeddedCanvas),
		).toEqual([]);
	});

	it("requests the faces an embedded canvas's objects draw in, as its reader maps them", () => {
		const embeddedDoc = { version: 1 as const, root: [] };
		const objects = {
			a: shape("a", { body: { text: "ab" } }),
			c: {
				id: "c",
				type: "canvas",
				cx: 0,
				cy: 0,
				width: 100,
				height: 100,
				doc: embeddedDoc,
			} as unknown as ObjectState,
		};
		const readEmbeddedCanvasContent: EmbeddedCanvasContentReader = (doc) => {
			expect(doc).toBe(embeddedDoc);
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
			readEmbeddedCanvasContent,
		);

		expect(requests.map((request) => request.fontWeight)).toEqual([
			"normal",
			"bold",
		]);
		expect(charactersOf(requests[1])).toEqual(["x", "y"]);
	});

	it("requests the faces of a canvas inside an embedded canvas", () => {
		const outerDoc = { version: 1 as const, root: [] };
		const innerDoc = { version: 1 as const, root: [] };
		const embeddedCanvas = (id: string, doc: typeof outerDoc): ObjectState =>
			({
				id,
				type: "canvas",
				cx: 0,
				cy: 0,
				width: 100,
				height: 100,
				doc,
			}) as unknown as ObjectState;
		const contentOf = (object: ObjectState) => ({
			objects: { [object.id]: object },
			rootIds: [object.id],
			paddedContentBox: null,
		});
		const readEmbeddedCanvasContent: EmbeddedCanvasContentReader = (doc) =>
			contentOf(
				doc === outerDoc
					? embeddedCanvas("c2", innerDoc)
					: shape("deep", { body: { text: "z" } }),
			);

		const requests = collectDocFontRequests(
			{ c1: embeddedCanvas("c1", outerDoc) },
			textStyleDefaults,
			readEmbeddedCanvasContent,
		);

		expect(requests.map(charactersOf)).toEqual([["z"]]);
	});
});
