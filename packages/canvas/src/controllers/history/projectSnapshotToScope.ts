import { holdNestedDocState, readNestedDocState } from "./nestedDocStateMemo";
import { canvasToDoc } from "../../states/canvas/CanvasMapper";
import type { NestedCanvasState } from "../../states/objects/primitives/canvas/NestedCanvasState";
import { isNestedCanvasState } from "../../states/objects/primitives/canvas/NestedCanvasState";
import type { ObjectMapperRegistry } from "../../states/registry/ObjectMapperRegistry";
import type {
	DocSnapshot,
	DocSnapshotScope,
	DocSnapshotSource,
	MeasuredDocSource,
} from "../CanvasTypes";
import type { ICanvasRegistries } from "../registries/ICanvasRegistries";

/**
 * The frame object standing for a scoped entry in the outer document, by the
 * entry's `source`, which is its identity (see DocSnapshot): reading the entry
 * from outside twice gives one frame, so it does not read as changed. A frame
 * holds the entry's whole nested document for as long as the entry is on a
 * stack, so only projectSnapshotOutside, whose callers compare or install the
 * frame, stores one; a save, an external sync and an export of the whole file do
 * not (composeWholeFileSource).
 */
const projectedFrames = new WeakMap<DocSnapshotSource, NestedCanvasState>();

/** The frame object of a scoped entry, holding the entry's nested document. */
const readProjectedFrame = (
	source: DocSnapshotSource,
	{ frameId, outerSource }: DocSnapshotScope,
	mapper: ObjectMapperRegistry,
): NestedCanvasState =>
	projectedFrames.get(source) ?? {
		...(outerSource.objects[frameId] as NestedCanvasState),
		doc: canvasToDoc(source, mapper, "nested"),
	};

/** The outer document of a scope with its frame object replaced. */
const replaceFrame = (
	{ frameId, outerSource }: DocSnapshotScope,
	frame: NestedCanvasState,
): DocSnapshotSource => ({
	...outerSource,
	objects: { ...outerSource.objects, [frameId]: frame },
});

/**
 * A history entry's whole file as state, for converting it to a Doc once
 * (resolveDocSnapshot, which memoizes the Doc itself), comparing an incoming
 * file with it (an external sync) or drawing it once (projectWholeFileState).
 * Holds on to nothing: the frame object of a scoped entry is a new one on every
 * read until the entry has been read through {@link projectSnapshotOutside},
 * which a caller installing that object, or needing the same one twice, wants
 * instead.
 *
 * @param entry - Any entry, on any of the stacks
 * @param mapper - The canvas's object mapper registry, which converts the
 *   nested document of a scoped entry nobody has projected yet
 */
export const composeWholeFileSource = (
	{ source, scope }: DocSnapshot,
	mapper: ObjectMapperRegistry,
): DocSnapshotSource =>
	scope === null
		? source
		: replaceFrame(scope, readProjectedFrame(source, scope, mapper));

/** An entry as the canvas would hold it, seen from outside or from inside a canvas. */
export type ProjectedSnapshot = {
	/** The document the person would be editing. */
	working: MeasuredDocSource;
	/**
	 * The outer document while inside a canvas; null seen from outside, and null
	 * as well when the canvas asked about is not in the entry, `working` then
	 * being the whole outer document.
	 */
	outer: MeasuredDocSource | null;
};

/**
 * A history entry's whole file as state: an unscoped entry's own `source`, or a
 * scoped one's outer document with the frame holding the entry's nested
 * document. Also names that nested document's state (holdNestedDocState), so
 * entering it hands back the objects the entry holds.
 *
 * @param entry - Any entry, on any of the stacks
 * @param mapper - The canvas's object mapper registry, which converts the
 *   nested document the first time the entry is read from outside
 * @returns The outer document with the generation *it* was measured under, which
 *   for a scoped entry is not `entry.textMeasurementGeneration`
 */
export const projectSnapshotOutside = (
	entry: DocSnapshot,
	mapper: ObjectMapperRegistry,
): MeasuredDocSource => {
	const { source, scope } = entry;
	if (scope === null) {
		return {
			source,
			textMeasurementGeneration: entry.textMeasurementGeneration,
		};
	}
	const projectedFrame = readProjectedFrame(source, scope, mapper);
	projectedFrames.set(source, projectedFrame);
	// On every read, not only the first: a sync may have named another state for
	// the same document since.
	holdNestedDocState(
		projectedFrame.doc,
		{ source, textMeasurementGeneration: entry.textMeasurementGeneration },
		mapper,
	);
	return {
		source: replaceFrame(scope, projectedFrame),
		textMeasurementGeneration: scope.outerTextMeasurementGeneration,
	};
};

/**
 * A history entry as the document fields of a scope: what the canvas would hold
 * there were the entry the present one. An entry's `source` alone is only the
 * document it was committed in, so whoever wants an entry's document reads it
 * through a function of this file, never `source`.
 *
 * @param entry - Any entry, on any of the stacks
 * @param frameId - The canvas object the person is inside of; null for outside
 * @param registries - The canvas's registries nested documents are mapped with
 * @returns The committed documents, not re-measured (remeasureDocSourceIfStale):
 *   objects two entries share are the same references in both
 */
export const projectSnapshotToScope = (
	entry: DocSnapshot,
	frameId: string | null,
	registries: Pick<ICanvasRegistries, "objectMapper" | "objectContentResizer">,
): ProjectedSnapshot => {
	const { source, scope } = entry;
	if (frameId !== null && scope?.frameId === frameId) {
		return {
			working: {
				source,
				textMeasurementGeneration: entry.textMeasurementGeneration,
			},
			outer: {
				source: scope.outerSource,
				textMeasurementGeneration: scope.outerTextMeasurementGeneration,
			},
		};
	}
	const outer = projectSnapshotOutside(entry, registries.objectMapper);
	const frame = frameId === null ? undefined : outer.source.objects[frameId];
	return isNestedCanvasState(frame)
		? { working: readNestedDocState(frame.doc, registries), outer }
		: { working: outer, outer: null };
};
