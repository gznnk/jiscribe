// What changed in each canvas file, write by write, for get_changes to tell the
// AI what a person or another program did without it reading the file again.
//
// Each entry is the difference between the document before a write and after it
// (diffCanvasDocs), not the operation that made it: a person's drag, a tool's
// edit and another editor's save all reach the file as text, and only the text is
// seen on every path. Every observation is made under the file's lock, so the
// "before" of one write is the "after" of the one before it.
//
// The undo tool takes a session's own write back from here (planUndo): the
// entry's diff, reverted off the file as it is now, provided nobody else has
// touched since what that write touched. A tool write that changed nothing
// leaves no entry, so it is no step of undo, and what reset and the caps throw
// away cannot be undone.

import { randomBytes } from "node:crypto";

import {
	diffCanvasDocs,
	type CanvasDoc,
	type CanvasDocDiff,
} from "@jiscribe/doc";

import type { DroppedCanvasEdits } from "./shared/canvasMergeConflict";

/** How many entries a file keeps; past it the oldest go first */
export const MAX_CHANGE_ENTRIES_PER_FILE = 200;

/**
 * How many files are kept at once. Past it a record holding no entry goes
 * first, the one used least recently; only when every record holds one does the
 * least recently used of all go
 */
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
	/**
	 * Whether the undo tool has taken this write back. Only ever set on a tool
	 * write; false when the entry is made
	 */
	isUndone: boolean;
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
	/** The record does not reach back to the position, for `reason` */
	| { kind: "unknown"; reason: CanvasChangeUnknownReason };

/**
 * Why the record does not reach back to a position:
 * - `notAPosition`: not written as `"<8 hex digits>-<seq>"`, or past the newest
 *   entry, so no position this file's record gave
 * - `elsewhere`: of an epoch the file's record is not (or the file has none):
 *   another file's, or one a restart, `reset` or the file cap ended
 * - `dropped`: from before the entries the per-file cap has thrown away
 */
export type CanvasChangeUnknownReason =
	"notAPosition" | "elsewhere" | "dropped";

/** Who made a write that stands in the way of an undo */
export type CanvasUndoBlockerWriter = CanvasChangeWriter["kind"];

/**
 * What a later write by someone else touched of what the write to undo touched,
 * with who did it (the first such write's maker)
 */
export type CanvasUndoBlocker = (
	| {
			/**
			 * An object the write added, removed, changed or moved; a container it
			 * added whose members were since added, removed, moved or reordered; or
			 * a container it took something out of, or reordered, that was since
			 * removed
			 */
			kind: "object";
			id: string;
	  }
	/** A container whose members the write reordered, or moved one in or out of, reordered since; null is the top level */
	| { kind: "order"; containerId: string | null }
	/** A document field the write changed, changed since */
	| { kind: "field"; key: string }
) & { by: CanvasUndoBlockerWriter };

/** What planUndo found */
export type CanvasUndoPlan =
	/** No write of the session's is left to undo in the file's record */
	| { kind: "none" }
	/**
	 * The session's newest write not undone yet was touched since by someone
	 * else; `blockers` lists each thing touched once, objects first, then
	 * orders, then fields
	 */
	| { kind: "blocked"; blockers: CanvasUndoBlocker[] }
	/** `diff` is the write to take back, `seq` its entry's, for markUndone */
	| { kind: "ready"; seq: number; diff: CanvasDocDiff };

export type CanvasChangeLog = {
	/**
	 * Takes a document as what the file now holds. A file with no record gets one
	 * with this as its base and no entry; a document the same as the last one
	 * observed (every list of the diff empty) changes nothing; anything else is an
	 * entry, and becomes the last document observed.
	 *
	 * @param filePath The file as toCanvasDocPath resolved it, the lock's key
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
	 * @param filePath The file as toCanvasDocPath resolved it
	 * @param dropped What the merge named, or `"all"`
	 */
	recordDroppedEdits: (filePath: string, dropped: DroppedCanvasEdits) => void;
	/**
	 * Forgets a file's record, for when what it held before a write could not be
	 * read: the next observe starts a new epoch from its document.
	 *
	 * @param filePath The file as toCanvasDocPath resolved it; one with no record
	 *   is left as it is
	 */
	reset: (filePath: string) => void;
	/**
	 * The position after the newest entry, `"<epoch>-<seq>"` (seq 0 before the
	 * first), for readSince to start from later.
	 *
	 * @param filePath The file as toCanvasDocPath resolved it
	 * @returns null for a file with no record
	 */
	getPosition: (filePath: string) => string | null;
	/**
	 * The entries made after a position, oldest first.
	 *
	 * @param filePath The file as toCanvasDocPath resolved it; one with no record
	 *   answers unknown
	 * @param position What getPosition or toChangePosition gave. One of another
	 *   epoch, past the newest entry, from before entries the cap has dropped, or
	 *   not written as `"<8 hex digits>-<seq>"` answers unknown, with the reason
	 *   ({@link CanvasChangeUnknownReason})
	 */
	readSince: (filePath: string, position: string) => CanvasChangeReadResult;
	/**
	 * Which write the undo tool would take back for a session, and whether it
	 * may: the session's newest tool write in the file's record that is neither
	 * an undo nor undone already, blocked when a later write by anyone other than
	 * that session touched what it touched. A connector a later write only made
	 * follow a shape (its followedIds) is not counted as touched, unless the
	 * write to undo changed its `points`.
	 *
	 * @param filePath The file as toCanvasDocPath resolved it; one with no
	 *   record answers none
	 * @param sessionId The MCP session undoing. Its own later writes (undone
	 *   ones and undo writes) are not counted as touching anything
	 */
	planUndo: (filePath: string, sessionId: string) => CanvasUndoPlan;
	/**
	 * Marks a write as taken back, so planUndo goes past it.
	 *
	 * @param filePath The file as toCanvasDocPath resolved it
	 * @param seq The entry's, as planUndo gave it; one the record no longer holds
	 *   (another epoch, dropped by the cap) is left alone
	 */
	markUndone: (filePath: string, seq: number) => void;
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

const isWriteEntry = (entry: CanvasChangeEntry): entry is CanvasWriteEntry =>
	"diff" in entry;

/** The ids a later write's diff names, read once for every check against it */
type LaterWriteIndex = {
	by: CanvasUndoBlockerWriter;
	/** Added, removed or moved */
	placedIds: Set<string>;
	changedIds: Set<string>;
	followedIds: Set<string>;
	removedIds: Set<string>;
	/** The containers a member was added to, removed from or moved in or out of, or reordered in */
	refilledContainerIds: Set<string | null>;
	reorderedContainerIds: Set<string | null>;
	fieldKeys: Set<string>;
};

const indexLaterWrite = (entry: CanvasWriteEntry): LaterWriteIndex => {
	const { diff } = entry;
	const reorderedContainerIds = new Set(
		diff.reordered.map(({ containerId }) => containerId),
	);
	return {
		by: entry.writer.kind,
		placedIds: new Set([
			...diff.added.map(({ id }) => id),
			...diff.removed.map(({ id }) => id),
			...diff.moved.map(({ id }) => id),
		]),
		changedIds: new Set(diff.changed.map(({ id }) => id)),
		followedIds: new Set(entry.followedIds),
		removedIds: new Set(diff.removed.map(({ id }) => id)),
		refilledContainerIds: new Set([
			...diff.added.map(({ parentId }) => parentId),
			...diff.removed.map(({ parentId }) => parentId),
			...diff.moved.flatMap(({ beforeParentId, afterParentId }) => [
				beforeParentId,
				afterParentId,
			]),
			...reorderedContainerIds,
		]),
		reorderedContainerIds,
		fieldKeys: new Set(diff.fields.map(({ key }) => key)),
	};
};

type UndoTarget =
	| { kind: "object"; id: string }
	| { kind: "order"; containerId: string | null }
	| { kind: "field"; key: string };

/**
 * What a write touched, each thing once with what counts as touching it again,
 * in the order planUndo reports them: objects, then orders, then fields
 */
const listUndoTargets = (
	diff: CanvasDocDiff,
): {
	target: UndoTarget;
	isTouchedBy: (later: LaterWriteIndex) => boolean;
}[] => {
	const checksByKey = new Map<
		string,
		{ target: UndoTarget; checks: ((later: LaterWriteIndex) => boolean)[] }
	>();
	const addCheck = (
		key: string,
		target: UndoTarget,
		check: (later: LaterWriteIndex) => boolean,
	): void => {
		const existing = checksByKey.get(key);
		if (existing === undefined) {
			checksByKey.set(key, { target, checks: [check] });
		} else {
			existing.checks.push(check);
		}
	};

	const pointsChangedIds = new Set(
		diff.changed
			.filter(({ keys }) => keys.includes("points"))
			.map(({ id }) => id),
	);
	const addObjectCheck = (
		id: string,
		check: (later: LaterWriteIndex) => boolean,
	): void => addCheck(`object:${id}`, { kind: "object", id }, check);
	const isObjectTouched =
		(id: string) =>
		(later: LaterWriteIndex): boolean =>
			later.placedIds.has(id) ||
			(later.changedIds.has(id) &&
				(!later.followedIds.has(id) || pointsChangedIds.has(id)));

	for (const { id } of diff.added) {
		addObjectCheck(id, isObjectTouched(id));
		addObjectCheck(id, (later) => later.refilledContainerIds.has(id));
	}
	for (const { id } of [...diff.changed, ...diff.moved, ...diff.removed]) {
		addObjectCheck(id, isObjectTouched(id));
	}
	const destinationIds = [
		...diff.removed.map(({ parentId }) => parentId),
		...diff.moved.map(({ beforeParentId }) => beforeParentId),
		...diff.reordered.map(({ containerId }) => containerId),
	];
	for (const containerId of destinationIds) {
		if (containerId !== null) {
			addObjectCheck(containerId, (later) => later.removedIds.has(containerId));
		}
	}

	const orderedContainerIds = [
		...diff.reordered.map(({ containerId }) => containerId),
		...diff.moved.flatMap(({ beforeParentId, afterParentId }) => [
			beforeParentId,
			afterParentId,
		]),
	];
	for (const containerId of orderedContainerIds) {
		addCheck(
			`order:${String(containerId)}`,
			{ kind: "order", containerId },
			(later) => later.reorderedContainerIds.has(containerId),
		);
	}

	for (const { key } of diff.fields) {
		addCheck(`field:${key}`, { kind: "field", key }, (later) =>
			later.fieldKeys.has(key),
		);
	}

	return [...checksByKey.values()].map(({ target, checks }) => ({
		target,
		isTouchedBy: (later) => checks.some((check) => check(later)),
	}));
};

/** planUndo on one file's entries (see CanvasChangeLog's planUndo) */
const planUndoInEntries = (
	entries: readonly CanvasChangeEntry[],
	sessionId: string,
): CanvasUndoPlan => {
	const isOwnWrite = (entry: CanvasWriteEntry): boolean =>
		entry.writer.kind === "tool" && entry.writer.sessionId === sessionId;
	const writeEntries = entries.filter(isWriteEntry);
	const undoEntry = writeEntries.findLast(
		(entry) =>
			isOwnWrite(entry) &&
			entry.writer.kind === "tool" &&
			!entry.writer.isUndo &&
			!entry.isUndone,
	);
	if (undoEntry === undefined) {
		return { kind: "none" };
	}
	const laterWrites = writeEntries
		.filter((entry) => entry.seq > undoEntry.seq && !isOwnWrite(entry))
		.map(indexLaterWrite);
	const blockers: CanvasUndoBlocker[] = [];
	for (const { target, isTouchedBy } of listUndoTargets(undoEntry.diff)) {
		const touching = laterWrites.find(isTouchedBy);
		if (touching !== undefined) {
			blockers.push({ ...target, by: touching.by });
		}
	}
	return blockers.length > 0
		? { kind: "blocked", blockers }
		: { kind: "ready", seq: undoEntry.seq, diff: undoEntry.diff };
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
 * the documents observed as they are, neither copied nor trimmed, since undoing
 * a write needs the values from before it; a large drawing edited often holds
 * that many objects alive.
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

	/**
	 * Drops the least recently used record holding no entry, or the least
	 * recently used of all when every one holds one
	 */
	const dropOneRecord = (): void => {
		let droppedPath: string | undefined;
		for (const [filePath, record] of recordByPath) {
			if (record.entries.length === 0) {
				droppedPath = filePath;
				break;
			}
		}
		droppedPath ??= recordByPath.keys().next().value;
		if (droppedPath !== undefined) {
			recordByPath.delete(droppedPath);
		}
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
				if (recordByPath.size >= MAX_CHANGE_LOG_FILES) {
					// Chosen before the new record goes in, so it is never the one
					// dropped: with every other record holding an entry it would be
					// the only one holding none, and be dropped as soon as made
					dropOneRecord();
				}
				recordByPath.set(filePath, {
					epoch: calcEpoch(),
					lastDoc: doc,
					entries: [],
					lastSeq: 0,
				});
				return;
			}
			const diff = diffCanvasDocs(record.lastDoc, doc);
			if (isEmptyDiff(diff)) {
				return;
			}
			const followedIds = findFollowedConnectorIds(diff);
			addEntry(record, (seq) => ({
				seq,
				writer,
				diff,
				followedIds,
				isUndone: false,
			}));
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
			if (matched === null) {
				return { kind: "unknown", reason: "notAPosition" };
			}
			const [, epoch, seqText] = matched;
			if (record === undefined || epoch !== record.epoch) {
				return { kind: "unknown", reason: "elsewhere" };
			}
			const seq = Number(seqText);
			if (seq > record.lastSeq) {
				return { kind: "unknown", reason: "notAPosition" };
			}
			const oldestSeq = record.entries[0]?.seq ?? record.lastSeq + 1;
			if (seq < oldestSeq - 1) {
				return { kind: "unknown", reason: "dropped" };
			}
			return {
				kind: "entries",
				epoch: record.epoch,
				sinceSeq: seq,
				entries: record.entries.filter((entry) => entry.seq > seq),
			};
		},
		planUndo: (filePath, sessionId) => {
			const record = touchRecord(filePath);
			return record === undefined
				? { kind: "none" }
				: planUndoInEntries(record.entries, sessionId);
		},
		markUndone: (filePath, seq) => {
			const entry = touchRecord(filePath)?.entries.find(
				(candidate) => candidate.seq === seq,
			);
			if (entry !== undefined && isWriteEntry(entry)) {
				entry.isUndone = true;
			}
		},
	};
}
