import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { canvasToState } from "../../../states/canvas/CanvasMapper";
import type { NestedCanvasState } from "../../../states/objects/primitives/canvas/NestedCanvasState";
import type { DocSnapshot, DocSnapshotSource } from "../../CanvasTypes";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import { holdNestedDocState, readNestedDocState } from "../nestedDocStateMemo";
import {
	projectSnapshotOutside,
	projectSnapshotToScope,
} from "../projectSnapshotToScope";
import {
	createDocSnapshotFromState,
	dropDocCache,
	resolveDocSnapshot,
} from "../resolveDocSnapshot";

const registries = createTestRegistries();
const { objectMapper, objectContentResizer } = registries;

const rectAt = (id: string, x: number) => ({
	id,
	type: "rect",
	x,
	y: 0,
	width: 10,
	height: 10,
});

const docOf = (...root: unknown[]): CanvasDoc =>
	({ version: 1, root }) as unknown as CanvasDoc;

const frame = (id: string, doc: CanvasDoc) => ({
	id,
	type: "canvas",
	x: 0,
	y: 0,
	width: 100,
	height: 100,
	doc,
});

const stateOf = (doc: CanvasDoc): DocSnapshotSource =>
	canvasToState(doc, objectMapper, objectContentResizer);

const outerSource = stateOf(
	docOf(
		rectAt("outer-1", 0),
		frame("frame-1", docOf(rectAt("inner-1", 0))),
		frame("frame-2", docOf(rectAt("other-1", 0))),
	),
);

/** An entry committed inside `frameId` with that frame's document as `doc`. */
const entryInside = (frameId: string, doc: CanvasDoc): DocSnapshot =>
	createDocSnapshotFromState(stateOf(doc), null, {
		frameId,
		outerSource,
		outerTextMeasurementGeneration: -7,
	});

const frameIn = (source: DocSnapshotSource, frameId: string) =>
	source.objects[frameId] as NestedCanvasState;

describe("projectSnapshotToScope", () => {
	it("answers an entry committed outside with its own source, seen from outside", () => {
		const entry = createDocSnapshotFromState(outerSource);
		const { working, outer } = projectSnapshotToScope(entry, null, registries);
		expect(working.source).toBe(entry.source);
		expect(outer).toBeNull();
	});

	it("puts the nested document of an entry committed inside into the frame, seen from outside", () => {
		const entry = entryInside("frame-1", docOf(rectAt("inner-1", 30)));

		const { working, outer } = projectSnapshotToScope(entry, null, registries);

		expect(outer).toBeNull();
		expect(frameIn(working.source, "frame-1").doc.root).toMatchObject([
			{ id: "inner-1", x: 30 },
		]);
		expect(working.source.objects["outer-1"]).toBe(
			outerSource.objects["outer-1"],
		);
		// The outer document's own generation, not the nested one's.
		expect(working.textMeasurementGeneration).toBe(-7);
	});

	it("hands back one frame object for an entry, moved between the stacks included", () => {
		const entry = entryInside("frame-1", docOf(rectAt("inner-1", 30)));
		const read = (snapshot: DocSnapshot) =>
			frameIn(projectSnapshotOutside(snapshot, objectMapper).source, "frame-1");
		// Leaving `present` replaces the entry by a copy of the same source.
		expect(read({ ...entry, doc: null })).toBe(read(entry));
	});

	it("leaves nothing behind once an entry resolved for a save has dropped its Doc", () => {
		const entry = entryInside("frame-1", docOf(rectAt("inner-1", 30)));
		const nestedDocIn = (doc: CanvasDoc) =>
			(doc.root.find(({ id }) => id === "frame-1") as { doc?: CanvasDoc }).doc;

		const savedDoc = resolveDocSnapshot(entry, objectMapper);
		const past = dropDocCache(entry);

		expect(past.doc).toBeNull();
		// Built anew: a nested document kept anywhere would come back as it was.
		const nestedDoc = nestedDocIn(resolveDocSnapshot(past, objectMapper));
		expect(nestedDoc).toEqual(nestedDocIn(savedDoc));
		expect(nestedDoc).not.toBe(nestedDocIn(savedDoc));
	});

	it("saves an entry read from outside with the very nested document it was read with", () => {
		const entry = entryInside("frame-1", docOf(rectAt("inner-1", 30)));
		const { source } = projectSnapshotOutside(entry, objectMapper);
		const { root } = resolveDocSnapshot(entry, objectMapper);
		expect(
			(root.find(({ id }) => id === "frame-1") as { doc?: CanvasDoc }).doc,
		).toBe(frameIn(source, "frame-1").doc);
	});

	it("answers the entry's own two documents, seen from the canvas it was committed in", () => {
		const entry = entryInside("frame-1", docOf(rectAt("inner-1", 30)));
		const { working, outer } = projectSnapshotToScope(
			entry,
			"frame-1",
			registries,
		);
		expect(working.source).toBe(entry.source);
		expect(outer?.source).toBe(outerSource);
	});

	it("reads another canvas's entry with that canvas's edit in the outer document", () => {
		const entry = entryInside("frame-2", docOf(rectAt("other-1", 40)));
		const { working, outer } = projectSnapshotToScope(
			entry,
			"frame-1",
			registries,
		);
		expect(Object.keys(working.source.objects)).toEqual(["inner-1"]);
		expect(outer && frameIn(outer.source, "frame-2").doc.root).toMatchObject([
			{ id: "other-1", x: 40 },
		]);
	});

	it.each([
		["is not there", docOf(rectAt("outer-1", 0))],
		["is another kind of object", docOf(rectAt("frame-1", 0))],
	])("answers the outer document alone when the canvas %s", (_, doc) => {
		const entry = createDocSnapshotFromState(stateOf(doc));
		const { working, outer } = projectSnapshotToScope(
			entry,
			"frame-1",
			registries,
		);
		expect(outer).toBeNull();
		expect(working.source).toBe(entry.source);
	});

	it("names the entry's objects for its nested document on every read, not only the first", () => {
		const entry = entryInside("frame-1", docOf(rectAt("inner-1", 30)));
		const readDoc = () =>
			frameIn(projectSnapshotOutside(entry, objectMapper).source, "frame-1")
				.doc;
		const nestedDoc = readDoc();
		holdNestedDocState(
			nestedDoc,
			{ source: stateOf(nestedDoc), textMeasurementGeneration: 0 },
			objectMapper,
		);

		expect(readDoc()).toBe(nestedDoc);
		expect(readNestedDocState(nestedDoc, registries).source).toBe(entry.source);
	});

	it("maps a nested document per canvas, so plugin sets never answer for each other", () => {
		const nestedDoc = docOf(rectAt("inner-1", 0));
		const held = readNestedDocState(nestedDoc, registries);
		expect(readNestedDocState(nestedDoc, registries)).toBe(held);
		expect(readNestedDocState(nestedDoc, createTestRegistries())).not.toBe(
			held,
		);
	});
});
