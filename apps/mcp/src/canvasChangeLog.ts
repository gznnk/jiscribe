// What changed in each canvas file, write by write, for get_changes to tell the
// AI what a person or another program did without it reading the file again.
//
// Each entry is the difference between the document before a write and after it
// (diffCanvasDocs), not the operation that made it: a person's drag, a tool's
// edit and another editor's save all reach the file as text, and only the text is
// seen on every path. Every observation is made under the file's lock, so the
// "before" of one write is the "after" of the one before it.
//
// For undoing a person's edits later (#378): a tool write that changed nothing
// leaves no entry, and what reset and the caps throw away cannot be stepped back
// over.

import { randomBytes } from "node:crypto";

import {
	diffCanvasDocs,
	type CanvasDoc,
	type CanvasDocDiff,
} from "@jiscribe/doc";

import type { DroppedCanvasEdits } from "./shared/canvasMergeConflict";

/** How many entries a file keeps; past it the oldest go first */
export const MAX_CHANGE_ENTRIES_PER_FILE = 200;

/** How many files are kept at once; past it the one used least recently goes */
export const MAX_CHANGE_LOG_FILES = 64;

/** Who made one write */
export type CanvasChangeWriter =
	/** A person's save from the viewer */
	| { kind: "viewer" }
	/**
	 * An MCP tool. `sessionId` is the MCP session that called it; `isUndo` marks
	 * the undo tool's write, which steps the AI's own edits back
	 */
	| { kind: "tool"; sessionId: string; isUndo: boolean }
	/**
	 * Anything outside this server: another editor, a script, the CLI. Writes
	 * made in a row between two of ours are seen as one
	 */
	| { kind: "outside" };

/** One write that changed the document */
export type CanvasWriteEntry = {
	/** From 1 in the file's epoch, one up per entry */
	seq: number;
	writer: CanvasChangeWriter;
	/**
	 * From the document before the write to the one after. The objects in it are
	 * the observed documents' own, not copies (see createCanvasChangeLog)
	 */
	diff: CanvasDocDiff;
	/**
	 * The connectors in `diff.changed` taken to have followed a shape they are
	 * attached to rather than been edited themselves: only their `points` changed,
	 * and an end's owner is changed or moved in the same diff
	 */
	followedIds: string[];
};

/** A person's edits the viewer's merge dropped, the file winning over them */
export type CanvasDroppedEditsEntry = {
	/** From 1 in the file's epoch, one up per entry */
	seq: number;
	writer: { kind: "viewer" };
	dropped: DroppedCanvasEdits;
};

export type CanvasChangeEntry = CanvasWriteEntry | CanvasDroppedEditsEntry;

/** What readSince found */
export type CanvasChangeReadResult =
	/**
	 * The entries after the position, oldest first; `epoch` is the file's, for
	 * naming an entry's position with toChangePosition, and `sinceSeq` the seq
	 * the position named
	 */
	| {
			kind: "entries";
			epoch: string;
			sinceSeq: number;
			entries: CanvasChangeEntry[];
	  }
	/**
	 * The record does not reach back to the position: another epoch, entries
	 * dropped by the cap, a position past the newest, or not a position at all
	 */
	| { kind: "unknown" };

export type CanvasChangeLog = {
	/**
	 * Takes a document as what the file now holds. A file with no record gets one
	 * with this as its base and no entry; a document the same as the last one
	 * observed (every list of the diff empty) changes nothing; anything else is an
	 * entry, and becomes the last document observed.
	 *
	 * @param filePath The file as toCanvasFilePath resolved it, the lock's key
	 * @param doc The document as parsed from the file, or as the file would parse
	 *   it: held on to as it is, so it is not to be changed afterwards
	 * @param writer Who made the document what it is
	 */
	observe: (
		filePath: string,
		doc: CanvasDoc,
		writer: CanvasChangeWriter,
	) => void;
	/**
	 * Adds an entry for a person's edits the viewer's merge dropped. A file with
	 * no record is left without one.
	 *
	 * @param filePath The file as toCanvasFilePath resolved it
	 * @param dropped What the merge named, or `"all"`
	 */
	recordDroppedEdits: (filePath: string, dropped: DroppedCanvasEdits) => void;
	/**
	 * Forgets a file's record, for when what it held before a write could not be
	 * read: the next observe starts a new epoch from its document.
	 *
	 * @param filePath The file as toCanvasFilePath resolved it; one with no record
	 *   is left as it is
	 */
	reset: (filePath: string) => void;
	/**
	 * The position after the newest entry, `"<epoch>-<seq>"` (seq 0 before the
	 * first), for readSince to start from later.
	 *
	 * @param filePath The file as toCanvasFilePath resolved it
	 * @returns null for a file with no record
	 */
	getPosition: (filePath: string) => string | null;
	/**
	 * The entries made after a position, oldest first.
	 *
	 * @param filePath The file as toCanvasFilePath resolved it; one with no record
	 *   answers unknown
	 * @param position What getPosition or toChangePosition gave. One of another
	 *   epoch, past the newest entry, from before entries the cap has dropped, or
	 *   not written as `"<8 hex digits>-<seq>"` answers unknown
	 */
	readSince: (filePath: string, position: string) => CanvasChangeReadResult;
};

/** One file's record */
type FileChangeRecord = {
	epoch: string;
	lastDoc: CanvasDoc;
	entries: CanvasChangeEntry[];
	/** The seq of the newest entry made in this epoch, dropped or not; 0 before the first */
	lastSeq: number;
};

/** A position as written: 8 lowercase hex digits, a hyphen, a seq without leading zeros */
const POSITION_PATTERN = /^([0-9a-f]{8})-(0|[1-9][0-9]*)$/;

/**
 * Names a position in a file's record.
 *
 * @param epoch The record's epoch, as readSince gives it
 * @param seq The seq of the entry the position is after; 0 for before the first
 */
export const toChangePosition = (epoch: string, seq: number): string =>
	`${epoch}-${seq}`;

const calcEpoch = (): string => randomBytes(4).toString("hex");

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

/** The id of the object a connector end is attached to; null when it is not written that way */
const readEndOwnerId = (end: unknown): string | null =>
	isRecord(end) && isRecord(end.owner) && typeof end.owner.id === "string"
		? end.owner.id
		: null;

/**
 * The connectors in a diff that only followed a shape they are attached to (see
 * CanvasWriteEntry's followedIds). A connector whose route is left to the canvas
 * holds no points, so it is never one: such a connector does not change in the
 * file when its shapes move.
 */
const findFollowedConnectorIds = (diff: CanvasDocDiff): string[] => {
	const shiftedIds = new Set([
		...diff.changed.map(({ id }) => id),
		...diff.moved.map(({ id }) => id),
	]);
	return diff.changed
		.filter(({ keys, after }) => {
			const connector = after as Record<string, unknown>;
			if (
				connector.type !== "connector" ||
				keys.length !== 1 ||
				keys[0] !== "points"
			) {
				return false;
			}
			return [
				readEndOwnerId(connector.source),
				readEndOwnerId(connector.target),
			].some((ownerId) => ownerId !== null && shiftedIds.has(ownerId));
		})
		.map(({ id }) => id);
};

const isEmptyDiff = (diff: CanvasDocDiff): boolean =>
	diff.added.length === 0 &&
	diff.removed.length === 0 &&
	diff.changed.length === 0 &&
	diff.moved.length === 0 &&
	diff.reordered.length === 0 &&
	diff.fields.length === 0;

/**
 * Creates the record of what changed in each canvas file, kept in this process
 * alone: a restarted server starts with none, and get_changes then answers that
 * the record does not reach back.
 *
 * Memory is capped by count only, MAX_CHANGE_ENTRIES_PER_FILE entries in each of
 * MAX_CHANGE_LOG_FILES files, not by bytes. An entry's diff keeps the objects of
 * the documents observed as they are, neither copied nor trimmed, since stepping
 * a person's edit back needs the values from before it; a large drawing edited
 * often holds that many objects alive.
 */
export function createCanvasChangeLog(): CanvasChangeLog {
	// Re-inserted on every use, so the Map's own order is least recently used first
	const recordByPath = new Map<string, FileChangeRecord>();

	const touchRecord = (filePath: string): FileChangeRecord | undefined => {
		const record = recordByPath.get(filePath);
		if (record !== undefined) {
			recordByPath.delete(filePath);
			recordByPath.set(filePath, record);
		}
		return record;
	};

	const addEntry = (
		record: FileChangeRecord,
		makeEntry: (seq: number) => CanvasChangeEntry,
	): void => {
		record.lastSeq += 1;
		record.entries.push(makeEntry(record.lastSeq));
		if (record.entries.length > MAX_CHANGE_ENTRIES_PER_FILE) {
			record.entries.shift();
		}
	};

	return {
		observe: (filePath, doc, writer) => {
			const record = touchRecord(filePath);
			if (record === undefined) {
				recordByPath.set(filePath, {
					epoch: calcEpoch(),
					lastDoc: doc,
					entries: [],
					lastSeq: 0,
				});
				if (recordByPath.size > MAX_CHANGE_LOG_FILES) {
					const oldestPath = recordByPath.keys().next().value;
					if (oldestPath !== undefined) {
						recordByPath.delete(oldestPath);
					}
				}
				return;
			}
			const diff = diffCanvasDocs(record.lastDoc, doc);
			if (isEmptyDiff(diff)) {
				return;
			}
			const followedIds = findFollowedConnectorIds(diff);
			addEntry(record, (seq) => ({ seq, writer, diff, followedIds }));
			record.lastDoc = doc;
		},
		recordDroppedEdits: (filePath, dropped) => {
			const record = touchRecord(filePath);
			if (record === undefined) {
				return;
			}
			addEntry(record, (seq) => ({ seq, writer: { kind: "viewer" }, dropped }));
		},
		reset: (filePath) => {
			recordByPath.delete(filePath);
		},
		getPosition: (filePath) => {
			const record = touchRecord(filePath);
			return record === undefined
				? null
				: toChangePosition(record.epoch, record.lastSeq);
		},
		readSince: (filePath, position) => {
			const record = touchRecord(filePath);
			const matched = POSITION_PATTERN.exec(position);
			if (record === undefined || matched === null) {
				return { kind: "unknown" };
			}
			const [, epoch, seqText] = matched;
			const seq = Number(seqText);
			const oldestSeq = record.entries[0]?.seq ?? record.lastSeq + 1;
			if (
				epoch !== record.epoch ||
				seq > record.lastSeq ||
				seq < oldestSeq - 1
			) {
				return { kind: "unknown" };
			}
			return {
				kind: "entries",
				epoch: record.epoch,
				sinceSeq: seq,
				entries: record.entries.filter((entry) => entry.seq > seq),
			};
		},
	};
}
