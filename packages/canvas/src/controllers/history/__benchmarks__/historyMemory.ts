/**
 * Measures what one history entry actually costs in memory, for the two ways
 * the history layer can hold its snapshots, with one object or every rect
 * moved per commit:
 *
 * - `lazy`      — no Doc is ever built: every entry holds only its `source`
 *                 (references into the committed state; unchanged ObjectStates
 *                 are shared).
 * - `resolved`  — what really happens when the host saves: useNotifySaveRequest
 *                 resolves `history.present` on every commit, and the Doc cache
 *                 is dropped (dropDocCache) when the entry moves onto past, so
 *                 past entries hold `source` alone; `canvasToDoc` keeps the
 *                 nodes of its last conversion of each kind only.
 *
 * Run with:
 *   node --expose-gc --import tsx src/controllers/history/__benchmarks__/historyMemory.ts
 */

import type { CanvasDoc } from "@jiscribe/doc";
import {
	RECT_DOC_DEFAULTS,
	createEstimateTextMeasurement,
	offerTextMeasurement,
} from "@jiscribe/doc";

import { canvasToState } from "../../../states/canvas/CanvasMapper";
import type { CanvasState } from "../../../states/canvas/CanvasState";
import type { DocSnapshot, DocSnapshotSource } from "../../CanvasTypes";
import type { ObjectBehaviorRegistry } from "../../gestures/registry/ObjectBehaviorRegistry";
import type { CanvasRegistries } from "../../registries/CanvasRegistries";
import { createCanvasRegistries } from "../../registries/createCanvasRegistries";
import { materializeObjects } from "../../utils/cowObjects";
import { moveSelection } from "../../utils/move/moveSelection";
import { createDocSnapshotFromState } from "../createDocSnapshotFromState";
import { dropDocCache, readCachedSnapshotDoc } from "../readCachedSnapshotDoc";
import { MAX_PAST_ENTRIES } from "../recordHistoryIfNeeded";

offerTextMeasurement(createEstimateTextMeasurement());

/** Object counts to report, from a small diagram to a large one. */
const OBJECT_COUNTS = [200, 1000, 5000];

/** Share of the objects joined by a connector, matching a real diagram's mix. */
const CONNECTOR_RATIO = 0.25;

const gc = (): void => {
	const collect = (globalThis as { gc?: () => void }).gc;
	if (!collect) {
		throw new Error("run with --expose-gc");
	}
	// Twice: the first pass can leave objects that only became unreachable
	// through it, and the second collects those.
	collect();
	collect();
};

const heapUsed = (): number => process.memoryUsage().heapUsed;

/**
 * A document of `count` objects: rects carrying text, a quarter of them joined
 * by connectors, laid out on a grid.
 */
const buildDoc = (count: number): CanvasDoc => {
	const root: unknown[] = [];
	const columns = Math.ceil(Math.sqrt(count));

	for (let index = 0; index < count; index++) {
		root.push({
			...RECT_DOC_DEFAULTS,
			id: `rect-${index}`,
			x: (index % columns) * 200,
			y: Math.floor(index / columns) * 150,
			text: `Step ${index}`,
		});
	}

	const connectorCount = Math.floor(count * CONNECTOR_RATIO);
	for (let index = 0; index < connectorCount; index++) {
		root.push({
			id: `conn-${index}`,
			type: "connector",
			points: [],
			source: { owner: { id: `rect-${index}` }, anchor: { kind: "center" } },
			target: {
				owner: { id: `rect-${index + 1}` },
				anchor: { kind: "center" },
			},
		});
	}

	return { version: 1, root } as unknown as CanvasDoc;
};

/** How much one commit moves: a single object, or every rect as a layout or a select-all move does. */
type MovedObjects = "one" | "all";

/**
 * One commit's worth of change: objects nudged through the real move path,
 * materialized back to a plain record the way handleGesture does at the end of
 * a gesture. That is exactly what a committed state hands to the history layer.
 */
const commitMove = (
	state: DocSnapshotSource,
	index: number,
	objectBehavior: ObjectBehaviorRegistry,
	movedObjects: MovedObjects,
): DocSnapshotSource => {
	const { objects } = moveSelection({
		selectedIds:
			movedObjects === "one"
				? [`rect-${index % state.rootIds.length}`]
				: state.rootIds.filter((id) => id.startsWith("rect-")),
		srcObjects: state.objects,
		srcMultiSelectGroup: null,
		delta: { x: 1, y: 0 },
		objectBehavior,
	});
	return { ...state, objects: materializeObjects(objects) };
};

type Mode = "lazy" | "resolved";

/**
 * Builds `MAX_PAST_ENTRIES` entries the way `recordHistoryIfNeeded` does, one
 * move per commit, and returns everything the canvas would still be holding
 * afterwards.
 */
const buildHistory = (
	initial: CanvasState,
	mode: Mode,
	movedObjects: MovedObjects,
	registries: CanvasRegistries,
): { past: DocSnapshot[]; present: DocSnapshot; live: DocSnapshotSource } => {
	const mapper = registries.objectMapper;

	let live: DocSnapshotSource = {
		objects: initial.objects,
		rootIds: initial.rootIds,
		meta: initial.meta,
		background: initial.background,
		view: initial.view,
	};
	let present = createDocSnapshotFromState(live);
	const past: DocSnapshot[] = [];

	for (let commit = 0; commit < MAX_PAST_ENTRIES; commit++) {
		past.push(dropDocCache(present));
		live = commitMove(live, commit, registries.objectBehavior, movedObjects);
		present = createDocSnapshotFromState(live);

		// What useNotifySaveRequest does on every commit when the host saves.
		if (mode === "resolved") {
			readCachedSnapshotDoc(present, mapper, "file");
		}
	}

	return { past: past.slice(-MAX_PAST_ENTRIES), present, live };
};

const measure = (
	initial: CanvasState,
	mode: Mode,
	movedObjects: MovedObjects,
	registries: CanvasRegistries,
): number => {
	gc();
	const before = heapUsed();
	const held = buildHistory(initial, mode, movedObjects, registries);
	gc();
	const after = heapUsed();
	// Keep the history reachable across the measurement.
	if (held.past.length !== MAX_PAST_ENTRIES) {
		throw new Error("history depth mismatch");
	}
	return after - before;
};

const formatMb = (bytes: number): string =>
	`${(bytes / 1024 / 1024).toFixed(1)} MB`;

const formatKb = (bytes: number): string => `${(bytes / 1024).toFixed(1)} KB`;

/**
 * A fresh registry bundle and the document mapped with it, so no run starts
 * with nodes `canvasToDoc` kept for another run.
 */
const prepareRun = (
	doc: CanvasDoc,
): { initial: CanvasState; registries: CanvasRegistries } => {
	const registries = createCanvasRegistries();
	const initial = canvasToState(
		doc,
		registries.objectMapper,
		registries.objectContentResizer,
	);
	return { initial, registries };
};

const main = (): void => {
	console.log(`history depth ${MAX_PAST_ENTRIES}, one move per commit\n`);
	console.log(
		"objects | moved | mode     | history heap | per entry | doc build",
	);
	console.log(
		"--------|-------|----------|--------------|-----------|----------",
	);

	for (const count of OBJECT_COUNTS) {
		const doc = buildDoc(count);

		for (const movedObjects of ["one", "all"] as const) {
			for (const mode of ["lazy", "resolved"] as const) {
				const heapRun = prepareRun(doc);
				const bytes = measure(
					heapRun.initial,
					mode,
					movedObjects,
					heapRun.registries,
				);

				// Wall clock of the conversions the mode performs, measured separately
				// so the heap figure is not inflated by timing instrumentation.
				const timeRun = prepareRun(doc);
				const started = performance.now();
				buildHistory(timeRun.initial, mode, movedObjects, timeRun.registries);
				const elapsed = performance.now() - started;

				console.log(
					`${String(count).padStart(7)} | ${movedObjects.padEnd(5)} | ${mode.padEnd(
						8,
					)} | ${formatMb(bytes).padStart(12)} | ${formatKb(
						bytes / MAX_PAST_ENTRIES,
					).padStart(9)} | ${`${elapsed.toFixed(0)} ms`.padStart(9)}`,
				);
			}
		}
	}
};

main();
