import { describe, expect, it } from "vitest";

import { docOps } from "./support/docFixtures";
import {
	cardDefinition,
	starDefinition,
	unturnedGridDefinition,
} from "./support/pluginFixtures";
import { builtinObjectDocDefinitions } from "../../definitions/builtin/builtinObjectDocDefinitions";
import type { ObjectDocDefinition } from "../../plugin/ObjectDocDefinition";
import { createDocOps } from "../createDocOps";

/** The built-ins plus two plugins, so the merge order can be told apart from the map order. */
const pluginOps = createDocOps({
	plugins: [
		{ id: "stars", objects: { star: starDefinition } },
		{ id: "cards", objects: { "slot-card": cardDefinition } },
	],
});

/** No definitions at all: the built-ins are dropped and no plugin fills their place. */
const emptyOps = createDocOps({ presetDefinitions: {} });

describe("listTypes", () => {
	it("describes every built-in type, in the order the definitions declare them", () => {
		expect(docOps.listTypes().map(({ type }) => type)).toEqual([
			"rect",
			"ellipse",
			"text",
			"group",
			"polygon",
			"polyline",
			"connector",
			"svg",
			"image",
			"canvas",
			"page",
			"paragraph",
		]);
	});

	it("reads creatable, connectable, text and geometry off the definition", () => {
		const summaries = new Map(
			docOps.listTypes().map((summary) => [summary.type, summary]),
		);

		expect(summaries.get("rect")).toMatchObject({
			type: "rect",
			creatable: true,
			connectable: true,
			text: "single",
			geometry: "rect",
		});
		expect(summaries.get("text")).toMatchObject({
			type: "text",
			creatable: true,
			connectable: true,
			text: "single",
			geometry: "point",
		});
		expect(summaries.get("polygon")).toMatchObject({
			type: "polygon",
			creatable: true,
			connectable: false,
			text: null,
			geometry: "poly",
		});
		expect(summaries.get("connector")).toMatchObject({
			type: "connector",
			creatable: false,
			geometry: "route",
		});
		expect(summaries.get("canvas")).toMatchObject({
			type: "canvas",
			creatable: true,
			connectable: true,
			text: null,
			geometry: "rect",
			transform: { turnAndFlip: false, aspectLock: false },
		});
	});

	it("marks the types with no factory as not creatable", () => {
		expect(
			docOps
				.listTypes()
				.filter(({ creatable }) => !creatable)
				.map(({ type }) => type),
		).toEqual(["group", "connector", "svg", "image", "page", "paragraph"]);
	});

	it("calls a group's geometry none, since it is measured from its children", () => {
		expect(
			docOps.listTypes().find(({ type }) => type === "group"),
		).toMatchObject({
			type: "group",
			creatable: false,
			connectable: false,
			text: null,
			geometry: "none",
		});
	});

	it("offers neither type of a page document to create or connect, a paragraph's text being told", () => {
		const summaries = new Map(
			docOps.listTypes().map((summary) => [summary.type, summary]),
		);

		expect(summaries.get("page")).toMatchObject({
			type: "page",
			creatable: false,
			connectable: false,
			text: null,
			geometry: "none",
		});
		expect(summaries.get("paragraph")).toMatchObject({
			type: "paragraph",
			creatable: false,
			connectable: false,
			text: "single",
			geometry: "none",
		});
	});

	it("puts plugin types after the built-ins, in the order the plugins were given", () => {
		expect(pluginOps.listTypes().map(({ type }) => type)).toEqual([
			...docOps.listTypes().map(({ type }) => type),
			"star",
			"slot-card",
		]);
	});

	it("reads a plugin's own features the same way as a built-in's", () => {
		const summaries = pluginOps.listTypes();

		expect(summaries.find(({ type }) => type === "star")).toEqual({
			type: "star",
			creatable: true,
			connectable: true,
			text: null,
			geometry: "rect",
			transform: { turnAndFlip: true, aspectLock: true },
		});
		expect(summaries.find(({ type }) => type === "slot-card")).toEqual({
			type: "slot-card",
			creatable: false,
			connectable: true,
			text: "slots",
			geometry: "rect",
			transform: { turnAndFlip: false, aspectLock: false },
		});
	});

	it("gives every type's transform flags, whatever its geometry", () => {
		const summaries = new Map(
			createDocOps({
				plugins: [
					{
						id: "grids",
						objects: { "unturned-grid": unturnedGridDefinition },
					},
				],
			})
				.listTypes()
				.map((summary) => [summary.type, summary]),
		);

		expect(summaries.get("unturned-grid")?.transform).toEqual({
			turnAndFlip: false,
			aspectLock: true,
		});
		expect(summaries.get("text")?.transform).toEqual({
			turnAndFlip: true,
			aspectLock: true,
		});
		expect(summaries.get("group")?.transform).toEqual({
			turnAndFlip: true,
			aspectLock: true,
		});
		expect(summaries.get("polyline")?.transform).toEqual({
			turnAndFlip: false,
			aspectLock: false,
		});
		expect(summaries.get("connector")?.transform).toEqual({
			turnAndFlip: false,
			aspectLock: false,
		});
	});

	it("is empty for a table holding nothing", () => {
		expect(emptyOps.listTypes()).toEqual([]);
	});

	// The set an AI tool schema offers is derived by hand in
	// packages/ai-tools/src/capabilities.ts (toCanvasCapabilities), whose whole hazard
	// is drifting from what these ops accept. Restated here so listTypes can replace it.
	it("yields the sets toCanvasCapabilities derives by hand", () => {
		const handDerived: Array<[string, ObjectDocDefinition]> = [
			...Object.entries(builtinObjectDocDefinitions),
			["star", starDefinition],
			["slot-card", cardDefinition],
		];
		const summaries = pluginOps.listTypes();

		expect(
			summaries.filter(({ creatable }) => creatable).map(({ type }) => type),
		).toEqual(
			handDerived
				.filter(([, definition]) => definition.factory !== undefined)
				.map(([type]) => type),
		);
		expect(
			summaries
				.filter(({ connectable }) => connectable)
				.map(({ type }) => type),
		).toEqual(
			handDerived
				.filter(([, definition]) => definition.features.connectable === true)
				.map(([type]) => type),
		);
	});
});

describe("listTypes: what a type means", () => {
	// The structural fields say what a type can do, never what it is for. A caller
	// picking a shape chooses on the latter, and without it goes by the name alone —
	// which is how a pictogram ends up used as a frame to lay a screen out inside.
	it("carries the definition's one-line summary", () => {
		const summaries = new Map(
			docOps.listTypes().map((summary) => [summary.type, summary]),
		);

		expect(summaries.get("rect")?.summary).toBe(
			"general-purpose node / label box",
		);
	});

	it("omits the field for a type whose definition states nothing", () => {
		// The plugin fixtures state no summary, which is what a definition written
		// without one looks like: the field is absent rather than empty
		const withoutSummary = pluginOps
			.listTypes()
			.find(({ type }) => type === "star");

		expect(withoutSummary).toBeDefined();
		expect(Object.hasOwn(withoutSummary ?? {}, "summary")).toBe(false);
	});
});
