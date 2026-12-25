// What the viewer's merge says of a person's change it dropped. The viewer makes
// these (../viewer/mergeCanvasDocs.ts) and sends them to the host on an
// editsDropped frame (./canvasHostProtocol.ts), so both sides read the type here.

/**
 * One of the person's changes that the merge dropped, because the file was changed
 * in a way it could not be put together with. An object inside a canvas object is
 * named by its own id, ids being unique across the whole file.
 *
 * - `object`: an object both sides changed differently (`changed-on-both`, which
 *   includes both adding one under the same id), one the person deleted while the
 *   file changed it (`deleted-here`; the file's is kept), or one the person changed
 *   while the file deleted it (`deleted-there`; it stays deleted). In a page
 *   document `deleted-here` is also a block the file left alone, deleted along with
 *   the person's change to a paragraph before it when that change is dropped
 * - `placement`: an object both sides moved, into different containers
 * - `order`: a container whose members both sides reordered differently; `id` is
 *   the container's id, null for the top level. A canvas object is the container
 *   of the top level of the document it holds
 * - `field`: a document field (`background`, `view`, …) both sides set differently;
 *   `canvasId` is the canvas object holding the document, absent for the file's own
 */
export type CanvasMergeConflict =
	| {
			kind: "object";
			id: string;
			reason: "changed-on-both" | "deleted-here" | "deleted-there";
	  }
	| { kind: "placement"; id: string }
	| { kind: "order"; id: string | null }
	| { kind: "field"; key: string; canvasId?: string };

/**
 * What one merge dropped of a person's edits: the changes it named, or `"all"`
 * when the edits could not be merged onto the newer file at all and were drawn
 * over
 */
export type DroppedCanvasEdits = CanvasMergeConflict[] | "all";

const OBJECT_CONFLICT_REASONS: ReadonlySet<unknown> = new Set([
	"changed-on-both",
	"deleted-here",
	"deleted-there",
]);

/** The keys each kind of conflict carries, and no others */
const CONFLICT_KEYS: Readonly<Record<CanvasMergeConflict["kind"], string[]>> = {
	object: ["kind", "id", "reason"],
	placement: ["kind", "id"],
	order: ["kind", "id"],
	field: ["kind", "key", "canvasId"],
};

const hasOnlyKeys = (
	value: Record<string, unknown>,
	allowedKeys: readonly string[],
): boolean => Object.keys(value).every((key) => allowedKeys.includes(key));

/**
 * Whether a value is a CanvasMergeConflict, key by key: a key the kind does not
 * carry fails it, rather than being let through to be ignored.
 *
 * @param value Anything, such as one element of a frame that arrived over the
 *   WebSocket. String lengths are not checked here
 */
export const isCanvasMergeConflict = (
	value: unknown,
): value is CanvasMergeConflict => {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		return false;
	}
	const record = value as Record<string, unknown>;
	switch (record.kind) {
		case "object":
			return (
				hasOnlyKeys(record, CONFLICT_KEYS.object) &&
				typeof record.id === "string" &&
				OBJECT_CONFLICT_REASONS.has(record.reason)
			);
		case "placement":
			return (
				hasOnlyKeys(record, CONFLICT_KEYS.placement) &&
				typeof record.id === "string"
			);
		case "order":
			return (
				hasOnlyKeys(record, CONFLICT_KEYS.order) &&
				(typeof record.id === "string" || record.id === null)
			);
		case "field":
			return (
				hasOnlyKeys(record, CONFLICT_KEYS.field) &&
				typeof record.key === "string" &&
				(record.canvasId === undefined || typeof record.canvasId === "string")
			);
		default:
			return false;
	}
};
