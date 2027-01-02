import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import {
	createCanvasChangeLog,
	MAX_CHANGE_ENTRIES_PER_FILE,
	MAX_CHANGE_LOG_FILES,
	toChangePosition,
	type CanvasChangeEntry,
	type CanvasChangeLog,
	type CanvasChangeWriter,
	type CanvasWriteEntry,
} from "../canvasChangeLog";

const FILE_PATH = "/workspace/drawing.jis.json";

const outside = { kind: "outside" } as const;

const rect = (id: string, x = 0): Record<string, unknown> => ({
	type: "rect",
	id,
	x,
	y: 0,
	width: 10,
	height: 10,
});

const docOf = (...root: Record<string, unknown>[]): CanvasDoc =>
	({ version: 1, root }) as CanvasDoc;

/** The entries after a position, failing the test when the record answers unknown */
const readEntries = (
	changeLog: CanvasChangeLog,
	position: string,
	filePath = FILE_PATH,
): CanvasChangeEntry[] => {
	const read = changeLog.readSince(filePath, position);
	if (read.kind !== "entries") {
		throw new Error(`no entries from ${position}`);
	}
	return read.entries;
};

/** The position a file is at now, failing the test when it has no record */
const readPosition = (
	changeLog: CanvasChangeLog,
	filePath = FILE_PATH,
): string => {
	const position = changeLog.getPosition(filePath);
	if (position === null) {
		throw new Error(`no record of ${filePath}`);
	}
	return position;
};

/** The epoch of a position, the part before the hyphen */
const readEpoch = (position: string): string => position.split("-")[0];

describe("createCanvasChangeLog", () => {
	it("takes the first document seen as the base, with no entry", () => {
		const changeLog = createCanvasChangeLog();
		expect(changeLog.getPosition(FILE_PATH)).toBeNull();

		changeLog.observe(FILE_PATH, docOf(rect("r1")), outside);

		const position = readPosition(changeLog);
		expect(position).toMatch(/^[0-9a-f]{8}-0$/);
		expect(readEntries(changeLog, position)).toEqual([]);
	});

	it("adds no entry for a document the same as the last one", () => {
		const changeLog = createCanvasChangeLog();
		changeLog.observe(FILE_PATH, docOf(rect("r1")), outside);
		const position = readPosition(changeLog);

		changeLog.observe(FILE_PATH, docOf(rect("r1")), {
			kind: "tool",
			sessionId: "s1",
			isUndo: false,
		});

		expect(readPosition(changeLog)).toBe(position);
	});

	it("records each write with who made it and the diff from the one before", () => {
		const changeLog = createCanvasChangeLog();
		changeLog.observe(FILE_PATH, docOf(rect("r1")), outside);
		const start = readPosition(changeLog);

		changeLog.observe(FILE_PATH, docOf(rect("r1", 50)), { kind: "viewer" });
		changeLog.observe(FILE_PATH, docOf(rect("r1", 50), rect("r2")), {
			kind: "tool",
			sessionId: "s1",
			isUndo: true,
		});

		const entries = readEntries(changeLog, start) as CanvasWriteEntry[];
		expect(entries.map(({ seq, writer }) => ({ seq, writer }))).toEqual([
			{ seq: 1, writer: { kind: "viewer" } },
			{ seq: 2, writer: { kind: "tool", sessionId: "s1", isUndo: true } },
		]);
		expect(entries[0].diff.changed).toMatchObject([
			{ id: "r1", keys: ["x"], before: { x: 0 }, after: { x: 50 } },
		]);
		expect(entries[1].diff.added).toMatchObject([{ id: "r2" }]);
		expect(readPosition(changeLog)).toBe(toChangePosition(readEpoch(start), 2));
	});

	it("reads only the entries after the position given", () => {
		const changeLog = createCanvasChangeLog();
		changeLog.observe(FILE_PATH, docOf(rect("r1")), outside);
		changeLog.observe(FILE_PATH, docOf(rect("r1", 1)), outside);
		const middle = readPosition(changeLog);
		changeLog.observe(FILE_PATH, docOf(rect("r1", 2)), outside);
		changeLog.observe(FILE_PATH, docOf(rect("r1", 3)), outside);

		expect(readEntries(changeLog, middle).map(({ seq }) => seq)).toEqual([
			2, 3,
		]);
		expect(readEntries(changeLog, readPosition(changeLog))).toEqual([]);
	});

	it("records the edits a merge dropped, after the writes", () => {
		const changeLog = createCanvasChangeLog();
		changeLog.observe(FILE_PATH, docOf(rect("r1")), outside);
		const start = readPosition(changeLog);

		changeLog.recordDroppedEdits(FILE_PATH, [
			{ kind: "object", id: "r1", reason: "changed-on-both" },
		]);
		changeLog.recordDroppedEdits(FILE_PATH, "all");

		expect(readEntries(changeLog, start)).toEqual([
			{
				seq: 1,
				writer: { kind: "viewer" },
				dropped: [{ kind: "object", id: "r1", reason: "changed-on-both" }],
			},
			{ seq: 2, writer: { kind: "viewer" }, dropped: "all" },
		]);
	});

	it("records no dropped edits for a file it holds no record of", () => {
		const changeLog = createCanvasChangeLog();

		changeLog.recordDroppedEdits(FILE_PATH, "all");

		expect(changeLog.getPosition(FILE_PATH)).toBeNull();
	});

	it.each([
		[
			"another epoch",
			(position: string) => `00000000-${position.split("-")[1]}`,
			"elsewhere",
		],
		[
			"a seq past the newest entry",
			(position: string) => `${readEpoch(position)}-2`,
			"notAPosition",
		],
		["no hyphen", (position: string) => readEpoch(position), "notAPosition"],
		[
			"a negative seq",
			(position: string) => `${readEpoch(position)}--1`,
			"notAPosition",
		],
		[
			"a seq with leading zeros",
			(position: string) => `${readEpoch(position)}-01`,
			"notAPosition",
		],
		[
			"upper-case hex",
			(position: string) => `ABCDEF01-${position.split("-")[1]}`,
			"notAPosition",
		],
		["a short epoch", (position: string) => position.slice(1), "notAPosition"],
		["an empty string", () => "", "notAPosition"],
	] as const)("answers unknown for %s", (_label, makePosition, reason) => {
		const changeLog = createCanvasChangeLog();
		changeLog.observe(FILE_PATH, docOf(rect("r1")), outside);
		changeLog.observe(FILE_PATH, docOf(rect("r1", 1)), outside);
		const position = readPosition(changeLog);
		const badPosition = makePosition(position);
		// An epoch drawn at random could be the one picked above
		if (badPosition === position) {
			return;
		}

		expect(changeLog.readSince(FILE_PATH, badPosition)).toEqual({
			kind: "unknown",
			reason,
		});
	});

	it("answers unknown for a file it holds no record of", () => {
		const changeLog = createCanvasChangeLog();

		expect(changeLog.readSince(FILE_PATH, "0123abcd-0")).toEqual({
			kind: "unknown",
			reason: "elsewhere",
		});
	});

	it("keeps the newest entries past the cap, and answers unknown from before them", () => {
		const changeLog = createCanvasChangeLog();
		changeLog.observe(FILE_PATH, docOf(rect("r1")), outside);
		const start = readPosition(changeLog);
		const epoch = readEpoch(start);
		for (let x = 1; x <= MAX_CHANGE_ENTRIES_PER_FILE + 2; x += 1) {
			changeLog.observe(FILE_PATH, docOf(rect("r1", x)), outside);
		}

		// Entries 1 and 2 are gone: from 1 on, entry 2 is missing; from 2 on, none is
		expect(changeLog.readSince(FILE_PATH, start)).toEqual({
			kind: "unknown",
			reason: "dropped",
		});
		expect(changeLog.readSince(FILE_PATH, toChangePosition(epoch, 1))).toEqual({
			kind: "unknown",
			reason: "dropped",
		});
		const fromSecond = readEntries(changeLog, toChangePosition(epoch, 2));
		expect(fromSecond).toHaveLength(MAX_CHANGE_ENTRIES_PER_FILE);
		expect(fromSecond[0].seq).toBe(3);
	});

	it("forgets the file used least recently past the cap on files", () => {
		const changeLog = createCanvasChangeLog();
		const pathOf = (index: number): string => `/workspace/${index}.jis.json`;
		for (let index = 0; index < MAX_CHANGE_LOG_FILES; index += 1) {
			changeLog.observe(pathOf(index), docOf(), outside);
		}
		// Using the first again makes the second the least recently used
		changeLog.observe(pathOf(0), docOf(rect("r1")), outside);

		changeLog.observe(pathOf(MAX_CHANGE_LOG_FILES), docOf(), outside);

		expect(changeLog.getPosition(pathOf(0))).not.toBeNull();
		expect(changeLog.getPosition(pathOf(1))).toBeNull();
		expect(changeLog.getPosition(pathOf(MAX_CHANGE_LOG_FILES))).not.toBeNull();
	});

	it("forgets a file holding no entry before one holding entries, past the cap on files", () => {
		const changeLog = createCanvasChangeLog();
		const pathOf = (index: number): string => `/workspace/${index}.jis.json`;
		changeLog.observe(pathOf(0), docOf(), outside);
		changeLog.observe(pathOf(0), docOf(rect("r1")), outside);
		for (let index = 1; index < MAX_CHANGE_LOG_FILES; index += 1) {
			changeLog.observe(pathOf(index), docOf(), outside);
		}

		changeLog.observe(pathOf(MAX_CHANGE_LOG_FILES), docOf(), outside);

		// pathOf(0) is the least recently used, but holds an entry
		expect(changeLog.getPosition(pathOf(0))).not.toBeNull();
		expect(changeLog.getPosition(pathOf(1))).toBeNull();
	});

	it("keeps a file just observed when every other file holds entries, forgetting the least recently used of them", () => {
		const changeLog = createCanvasChangeLog();
		const pathOf = (index: number): string => `/workspace/${index}.jis.json`;
		for (let index = 0; index < MAX_CHANGE_LOG_FILES; index += 1) {
			changeLog.observe(pathOf(index), docOf(), outside);
			changeLog.observe(pathOf(index), docOf(rect("r1")), outside);
		}

		changeLog.observe(pathOf(MAX_CHANGE_LOG_FILES), docOf(), outside);

		expect(changeLog.getPosition(pathOf(MAX_CHANGE_LOG_FILES))).not.toBeNull();
		expect(changeLog.getPosition(pathOf(0))).toBeNull();
		expect(changeLog.getPosition(pathOf(1))).not.toBeNull();
		// The new file goes on being recorded
		changeLog.observe(pathOf(MAX_CHANGE_LOG_FILES), docOf(rect("r1")), {
			kind: "tool",
			sessionId: "s1",
			isUndo: false,
		});
		expect(
			changeLog.planUndo(pathOf(MAX_CHANGE_LOG_FILES), "s1"),
		).toMatchObject({ kind: "ready", seq: 1 });
	});

	it("starts a new epoch after a reset, from the next document as its base", () => {
		const changeLog = createCanvasChangeLog();
		changeLog.observe(FILE_PATH, docOf(rect("r1")), outside);
		changeLog.observe(FILE_PATH, docOf(rect("r1", 1)), outside);
		const before = readPosition(changeLog);

		changeLog.reset(FILE_PATH);
		expect(changeLog.getPosition(FILE_PATH)).toBeNull();
		changeLog.observe(FILE_PATH, docOf(rect("r1", 2)), outside);

		const after = readPosition(changeLog);
		expect(after).toMatch(/-0$/);
		expect(readEntries(changeLog, after)).toEqual([]);
		if (readEpoch(after) !== readEpoch(before)) {
			expect(changeLog.readSince(FILE_PATH, before)).toEqual({
				kind: "unknown",
				reason: "elsewhere",
			});
		}
	});
});

describe("which connectors followed a shape", () => {
	const connector = (
		id: string,
		points: { x: number; y: number }[],
		extra: Record<string, unknown> = {},
	): Record<string, unknown> => ({
		type: "connector",
		id,
		source: {
			owner: { id: "r1" },
			anchor: { kind: "connectPoint", id: "rightCenter" },
		},
		target: {
			owner: { id: "r2" },
			anchor: { kind: "connectPoint", id: "leftCenter" },
		},
		points,
		...extra,
	});

	/** What followedIds the write from `beforeDoc` to `afterDoc` is given */
	const readFollowedIds = (beforeDoc: CanvasDoc, afterDoc: CanvasDoc) => {
		const changeLog = createCanvasChangeLog();
		changeLog.observe(FILE_PATH, beforeDoc, outside);
		const start = readPosition(changeLog);
		changeLog.observe(FILE_PATH, afterDoc, outside);
		const [entry] = readEntries(changeLog, start) as CanvasWriteEntry[];
		return entry.followedIds;
	};

	it("marks a connector whose points alone changed as its shape moved", () => {
		expect(
			readFollowedIds(
				docOf(rect("r1"), rect("r2", 100), connector("c1", [{ x: 50, y: 5 }])),
				docOf(
					rect("r1", 20),
					rect("r2", 100),
					connector("c1", [{ x: 60, y: 5 }]),
				),
			),
		).toEqual(["c1"]);
	});

	it("leaves a connector whose other keys changed too", () => {
		expect(
			readFollowedIds(
				docOf(rect("r1"), rect("r2", 100), connector("c1", [{ x: 50, y: 5 }])),
				docOf(
					rect("r1", 20),
					rect("r2", 100),
					connector("c1", [{ x: 60, y: 5 }], { stroke: "#f00" }),
				),
			),
		).toEqual([]);
	});

	it("leaves a connector whose ends' shapes did not change", () => {
		expect(
			readFollowedIds(
				docOf(rect("r1"), rect("r2", 100), connector("c1", [{ x: 50, y: 5 }])),
				docOf(rect("r1"), rect("r2", 100), connector("c1", [{ x: 60, y: 5 }])),
			),
		).toEqual([]);
	});

	it("leaves a connector whose ends are not written as an owner id", () => {
		const unowned = { source: { owner: "r1" }, target: { x: 0, y: 0 } };
		expect(
			readFollowedIds(
				docOf(
					rect("r1"),
					rect("r2", 100),
					connector("c1", [{ x: 50, y: 5 }], unowned),
				),
				docOf(
					rect("r1", 20),
					rect("r2", 100),
					connector("c1", [{ x: 60, y: 5 }], unowned),
				),
			),
		).toEqual([]);
	});
});

describe("planUndo / markUndone", () => {
	const ownWrite = {
		kind: "tool",
		sessionId: "s1",
		isUndo: false,
	} as const;
	const otherSessionWrite = {
		kind: "tool",
		sessionId: "s2",
		isUndo: false,
	} as const;
	const viewer = { kind: "viewer" } as const;

	const group = (
		id: string,
		children: Record<string, unknown>[],
	): Record<string, unknown> => ({ type: "group", id, children });

	/** A change log holding `docs[0]` as the base and each later one as a write by its writer */
	const logOf = (
		base: CanvasDoc,
		...writes: [CanvasDoc, CanvasChangeWriter][]
	): CanvasChangeLog => {
		const changeLog = createCanvasChangeLog();
		changeLog.observe(FILE_PATH, base, outside);
		for (const [doc, writer] of writes) {
			changeLog.observe(FILE_PATH, doc, writer);
		}
		return changeLog;
	};

	it("answers none for a file with no record, or no write of the session's", () => {
		expect(createCanvasChangeLog().planUndo(FILE_PATH, "s1")).toEqual({
			kind: "none",
		});
		const changeLog = logOf(
			docOf(),
			[docOf(rect("r1")), viewer],
			[docOf(rect("r1"), rect("r2")), otherSessionWrite],
		);
		expect(changeLog.planUndo(FILE_PATH, "s1")).toEqual({ kind: "none" });
	});

	it("takes the session's newest write not undone, then the one before it once marked", () => {
		const changeLog = logOf(
			docOf(),
			[docOf(rect("r1")), ownWrite],
			[docOf(rect("r1"), rect("r2")), ownWrite],
		);

		const first = changeLog.planUndo(FILE_PATH, "s1");
		expect(first).toMatchObject({ kind: "ready", seq: 2 });
		changeLog.observe(FILE_PATH, docOf(rect("r1")), {
			...ownWrite,
			isUndo: true,
		});
		changeLog.markUndone(FILE_PATH, 2);

		expect(changeLog.planUndo(FILE_PATH, "s1")).toMatchObject({
			kind: "ready",
			seq: 1,
		});
		changeLog.markUndone(FILE_PATH, 1);
		expect(changeLog.planUndo(FILE_PATH, "s1")).toEqual({ kind: "none" });
	});

	it("leaves the entry unmarked for a seq the record does not hold", () => {
		const changeLog = logOf(docOf(), [docOf(rect("r1")), ownWrite]);

		changeLog.markUndone(FILE_PATH, 99);
		changeLog.markUndone("/workspace/other.jis.json", 1);

		expect(changeLog.planUndo(FILE_PATH, "s1")).toMatchObject({
			kind: "ready",
			seq: 1,
		});
	});

	it("is not blocked by an edit to another object", () => {
		const changeLog = logOf(
			docOf(rect("r1"), rect("r2")),
			[docOf(rect("r1", 5), rect("r2")), ownWrite],
			[docOf(rect("r1", 5), rect("r2", 9)), viewer],
		);

		expect(changeLog.planUndo(FILE_PATH, "s1").kind).toBe("ready");
	});

	it("is blocked by an edit to the same object, naming it once with the first writer", () => {
		const changeLog = logOf(
			docOf(rect("r1"), rect("r2")),
			[docOf(rect("r1", 5), rect("r2", 5)), ownWrite],
			[docOf(rect("r1", 6), rect("r2", 5)), otherSessionWrite],
			[docOf(rect("r1", 7), rect("r2", 5)), viewer],
		);

		expect(changeLog.planUndo(FILE_PATH, "s1")).toEqual({
			kind: "blocked",
			blockers: [{ kind: "object", id: "r1", by: "tool" }],
		});
	});

	it("does not count the session's own later writes", () => {
		const changeLog = logOf(
			docOf(rect("r1")),
			[docOf(rect("r1", 5)), ownWrite],
			[docOf(rect("r1", 6)), ownWrite],
		);
		changeLog.observe(FILE_PATH, docOf(rect("r1", 5)), {
			...ownWrite,
			isUndo: true,
		});
		changeLog.markUndone(FILE_PATH, 2);

		expect(changeLog.planUndo(FILE_PATH, "s1")).toMatchObject({
			kind: "ready",
			seq: 1,
		});
	});

	it("does not count the edits a merge dropped", () => {
		const changeLog = logOf(docOf(rect("r1")), [
			docOf(rect("r1", 5)),
			ownWrite,
		]);
		changeLog.recordDroppedEdits(FILE_PATH, "all");

		expect(changeLog.planUndo(FILE_PATH, "s1").kind).toBe("ready");
	});

	describe("a connector that followed a shape", () => {
		const connector = (
			points: { x: number; y: number }[],
			stroke = "black",
		): Record<string, unknown> => ({
			type: "connector",
			id: "c1",
			stroke,
			source: { owner: { id: "r1" } },
			target: { owner: { id: "r2" } },
			points,
		});

		it("is not counted as touched", () => {
			const changeLog = logOf(
				docOf(rect("r1"), rect("r2", 100), connector([{ x: 50, y: 5 }])),
				[
					docOf(
						rect("r1"),
						rect("r2", 100),
						connector([{ x: 50, y: 5 }], "red"),
					),
					ownWrite,
				],
				[
					docOf(
						rect("r1", 20),
						rect("r2", 100),
						connector([{ x: 60, y: 5 }], "red"),
					),
					viewer,
				],
			);

			expect(changeLog.planUndo(FILE_PATH, "s1").kind).toBe("ready");
		});

		it("is counted when the write to undo changed its points", () => {
			const changeLog = logOf(
				docOf(rect("r1"), rect("r2", 100), connector([{ x: 50, y: 5 }])),
				[
					docOf(rect("r1"), rect("r2", 100), connector([{ x: 55, y: 5 }])),
					ownWrite,
				],
				[
					docOf(rect("r1", 20), rect("r2", 100), connector([{ x: 60, y: 5 }])),
					viewer,
				],
			);

			expect(changeLog.planUndo(FILE_PATH, "s1")).toEqual({
				kind: "blocked",
				blockers: [{ kind: "object", id: "c1", by: "viewer" }],
			});
		});
	});

	describe("containers", () => {
		it("is blocked by a reorder of a container the write reordered", () => {
			const changeLog = logOf(
				docOf(rect("r1"), rect("r2"), rect("r3")),
				[docOf(rect("r2"), rect("r1"), rect("r3")), ownWrite],
				[docOf(rect("r3"), rect("r2"), rect("r1")), viewer],
			);

			expect(changeLog.planUndo(FILE_PATH, "s1")).toEqual({
				kind: "blocked",
				blockers: [{ kind: "order", containerId: null, by: "viewer" }],
			});
		});

		it("is blocked by a reorder of a container the write moved something out of", () => {
			const changeLog = logOf(
				docOf(group("g", [rect("r1"), rect("r2"), rect("r3")])),
				[docOf(group("g", [rect("r2"), rect("r3")]), rect("r1")), ownWrite],
				[docOf(group("g", [rect("r3"), rect("r2")]), rect("r1")), viewer],
			);

			expect(changeLog.planUndo(FILE_PATH, "s1")).toEqual({
				kind: "blocked",
				blockers: [{ kind: "order", containerId: "g", by: "viewer" }],
			});
		});

		it("is not blocked by a reorder of a container where the write only changed or removed a member", () => {
			const changeLog = logOf(
				docOf(rect("r1"), rect("r2"), rect("r3")),
				[docOf(rect("r1", 5), rect("r3")), ownWrite],
				[docOf(rect("r3"), rect("r1", 5)), viewer],
			);

			expect(changeLog.planUndo(FILE_PATH, "s1").kind).toBe("ready");
		});

		it("is blocked by a member put into, taken out of or reordered in a container the write added", () => {
			const base = docOf(rect("r1"), rect("r2"), rect("r3"));
			const grouped = docOf(group("g", [rect("r1"), rect("r2")]), rect("r3"));
			for (const laterDoc of [
				docOf(group("g", [rect("r1"), rect("r2"), rect("r3")])),
				docOf(group("g", [rect("r1")]), rect("r2"), rect("r3")),
				docOf(group("g", [rect("r2"), rect("r1")]), rect("r3")),
			]) {
				const changeLog = logOf(base, [grouped, ownWrite], [laterDoc, viewer]);

				expect(changeLog.planUndo(FILE_PATH, "s1")).toMatchObject({
					kind: "blocked",
					blockers: expect.arrayContaining([
						{ kind: "object", id: "g", by: "viewer" },
					]),
				});
			}
		});

		it("is blocked by the removal of a container the write took something out of", () => {
			const changeLog = logOf(
				docOf(group("g", [rect("r1"), rect("r2"), rect("r3")])),
				[docOf(group("g", [rect("r2"), rect("r3")]), rect("r1")), ownWrite],
				[docOf(rect("r2"), rect("r3"), rect("r1")), viewer],
			);

			expect(changeLog.planUndo(FILE_PATH, "s1")).toMatchObject({
				kind: "blocked",
				blockers: [{ kind: "object", id: "g", by: "viewer" }],
			});
		});
	});

	it("is blocked by a change to a document field the write changed, not another", () => {
		const base = { ...docOf(rect("r1")), background: "#fff" } as CanvasDoc;
		const written = { ...docOf(rect("r1")), background: "#000" } as CanvasDoc;
		const touchedLog = logOf(
			base,
			[written, ownWrite],
			[{ ...written, background: "#111" } as CanvasDoc, outside],
		);
		const untouchedLog = logOf(
			base,
			[written, ownWrite],
			[{ ...written, view: { padding: 4 } } as CanvasDoc, outside],
		);

		expect(touchedLog.planUndo(FILE_PATH, "s1")).toEqual({
			kind: "blocked",
			blockers: [{ kind: "field", key: "background", by: "outside" }],
		});
		expect(untouchedLog.planUndo(FILE_PATH, "s1").kind).toBe("ready");
	});
});
