// get_changes' reply: the entries of the change log (./canvasChangeLog.ts) as
// the AI reads them, one per write, cut to fit what a tool reply may hold.

import { MAX_DESCRIBE_CHARS } from "@jiscribe/ai-tools";

import {
	MAX_CHANGE_ENTRIES_PER_FILE,
	toChangePosition,
	type CanvasChangeEntry,
	type CanvasChangeReadResult,
	type CanvasChangeUnknownReason,
	type CanvasWriteEntry,
} from "./canvasChangeLog";

/**
 * How long one value may be, as JSON, before it is replaced by its first this
 * many characters and its length
 */
export const MAX_CHANGE_VALUE_CHARS = 200;

/** What a reply says when the record does not reach back to where it starts, by why */
const UNKNOWN_RANGE_NOTES: Record<CanvasChangeUnknownReason, string> = {
	notAPosition:
		"since is not a position get_changes gave for this file; call get_changes without since to get the current one.",
	// Neither a restart, a reset nor the file cap leaves anything to tell them apart by
	elsewhere:
		"The change record does not reach back that far: since came from another file, the server restarted, the file was replaced whole (export_image wrote over it, or what it held before a write could not be read), or too many other files were read or edited since; read the file again.",
	dropped: `The file changed more than ${MAX_CHANGE_ENTRIES_PER_FILE} times since, and the oldest of those changes are no longer recorded; read the file again.`,
};

/** The values on either side of one key; a side without the key is left out */
type ReportedValueChange = { before?: unknown; after?: unknown };

/** One entry as the reply carries it */
type ReportedEntry = Record<string, unknown>;

/**
 * A value as it goes into the reply: itself, or past MAX_CHANGE_VALUE_CHARS of
 * JSON, its first that many characters and how many there were
 */
const toReportedValue = (value: unknown): unknown => {
	const json = JSON.stringify(value);
	return json.length > MAX_CHANGE_VALUE_CHARS
		? { truncated: json.slice(0, MAX_CHANGE_VALUE_CHARS), chars: json.length }
		: value;
};

const toValueChange = (
	before: unknown,
	after: unknown,
): ReportedValueChange => ({
	...(before === undefined ? {} : { before: toReportedValue(before) }),
	...(after === undefined ? {} : { after: toReportedValue(after) }),
});

/** An object's type, when it is written as a string */
const readType = (object: unknown): { type?: string } => {
	const type = (object as Record<string, unknown>).type;
	return typeof type === "string" ? { type } : {};
};

/** Who made an entry, as the reply names them */
const toReportedWriter = (entry: CanvasChangeEntry): string =>
	entry.writer.kind;

const reportWriteEntry = (entry: CanvasWriteEntry): ReportedEntry => {
	const { diff, followedIds } = entry;
	const followedIdSet = new Set(followedIds);
	const changed = diff.changed.filter(({ id }) => !followedIdSet.has(id));
	const fields = Object.fromEntries(
		diff.fields.map(({ key, before, after }) => [
			key,
			toValueChange(before, after),
		]),
	);
	const lists: [string, unknown[]][] = [
		[
			"added",
			diff.added.map(({ id, object, parentId }) => ({
				id,
				...readType(object),
				parentId,
			})),
		],
		[
			"removed",
			diff.removed.map(({ id, object }) => ({ id, ...readType(object) })),
		],
		[
			"changed",
			changed.map(({ id, keys, before, after }) => ({
				id,
				...readType(after),
				keys: Object.fromEntries(
					keys.map((key) => [
						key,
						toValueChange(
							(before as Record<string, unknown>)[key],
							(after as Record<string, unknown>)[key],
						),
					]),
				),
			})),
		],
		[
			"moved",
			diff.moved.map(({ id, beforeParentId, afterParentId }) => ({
				id,
				from: beforeParentId,
				to: afterParentId,
			})),
		],
		["reordered", diff.reordered.map(({ containerId }) => containerId)],
	];
	return {
		by: toReportedWriter(entry),
		...Object.fromEntries(lists.filter(([, list]) => list.length > 0)),
		...(Object.keys(fields).length > 0 ? { fields } : {}),
		...(followedIds.length > 0 ? { followed: followedIds } : {}),
	};
};

const reportEntry = (entry: CanvasChangeEntry): ReportedEntry =>
	"dropped" in entry
		? { by: toReportedWriter(entry), dropped: entry.dropped }
		: reportWriteEntry(entry);

/** An entry too large to carry whole, as the number of each kind of change */
const reportEntryCounts = (entry: CanvasChangeEntry): ReportedEntry => {
	if ("dropped" in entry) {
		return {
			by: toReportedWriter(entry),
			tooLarge: true,
			counts: {
				dropped: entry.dropped === "all" ? 1 : entry.dropped.length,
			},
		};
	}
	const { diff, followedIds } = entry;
	return {
		by: toReportedWriter(entry),
		tooLarge: true,
		counts: {
			added: diff.added.length,
			removed: diff.removed.length,
			changed: diff.changed.length - followedIds.length,
			moved: diff.moved.length,
			reordered: diff.reordered.length,
			fields: diff.fields.length,
			followed: followedIds.length,
		},
	};
};

/** get_changes' reply, and where it got to */
export type CanvasChangeReport = {
	/** The reply's JSON text */
	text: string;
	/** The position the reply names, the one a call without `since` moves on to */
	position: string;
};

/**
 * Builds get_changes' reply from what the change log read.
 *
 * @param read The entries after the starting position, or unknown
 * @param options.sessionId The calling session's id: its own tool writes are
 *   counted as `ownWrites` rather than listed
 * @param options.currentPosition The file's position now, which an unknown
 *   reply names
 * @returns The reply, at most MAX_DESCRIBE_CHARS characters: an entry past it
 *   on its own is carried as its counts (`tooLarge`)
 */
export const buildCanvasChangeReport = (
	read: CanvasChangeReadResult,
	options: { sessionId: string; currentPosition: string },
): CanvasChangeReport => {
	if (read.kind === "unknown") {
		return {
			text: JSON.stringify({
				position: options.currentPosition,
				unknown: UNKNOWN_RANGE_NOTES[read.reason],
			}),
			position: options.currentPosition,
		};
	}
	const { epoch, sinceSeq, entries } = read;
	const changes: ReportedEntry[] = [];
	let ownWrites = 0;
	let lastSeq = sinceSeq;
	let isCut = false;
	// Measured as if cut, at the newest position and with every entry counted as
	// an own write: the reply that comes out is never longer than this
	const calcLength = (candidateChanges: ReportedEntry[]): number =>
		JSON.stringify({
			position: options.currentPosition,
			changes: candidateChanges,
			ownWrites: entries.length,
			more: true,
		}).length;
	for (const entry of entries) {
		if (
			"diff" in entry &&
			entry.writer.kind === "tool" &&
			entry.writer.sessionId === options.sessionId
		) {
			ownWrites += 1;
			lastSeq = entry.seq;
			continue;
		}
		let reported = reportEntry(entry);
		if (calcLength([reported]) > MAX_DESCRIBE_CHARS) {
			reported = reportEntryCounts(entry);
		}
		if (
			changes.length > 0 &&
			calcLength([...changes, reported]) > MAX_DESCRIBE_CHARS
		) {
			isCut = true;
			break;
		}
		changes.push(reported);
		lastSeq = entry.seq;
	}
	const position = toChangePosition(epoch, lastSeq);
	return {
		text: JSON.stringify({
			position,
			changes,
			...(ownWrites > 0 ? { ownWrites } : {}),
			...(isCut ? { more: true } : {}),
		}),
		position,
	};
};
