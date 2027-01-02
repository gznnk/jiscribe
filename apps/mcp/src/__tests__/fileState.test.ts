import type { CanvasNotice, CanvasNoticesHandle } from "@jiscribe/canvas";
import { describe, expect, it } from "vitest";

import {
	dropSaveFailed,
	fileStateKinds,
	showFileState,
	type FileState,
} from "../viewer/fileState";

/** Stands in for the canvas's notices: what each id has up */
const createNotices = () => {
	const shownById = new Map<string, CanvasNotice>();
	const notices: CanvasNoticesHandle = {
		show: (notice) => {
			shownById.set(notice.id, notice);
		},
		clear: (id) => {
			shownById.delete(id);
		},
	};
	return { notices, readShown: () => [...shownById.values()] };
};

describe("dropSaveFailed", () => {
	it("drops a failed save alone, not what is wrong with the file", () => {
		const broken: FileState = { kind: "file-broken", message: "broken" };

		expect(
			dropSaveFailed({ kind: "save-failed", message: "not saved" }),
		).toBeNull();
		expect(dropSaveFailed(broken)).toBe(broken);
		expect(dropSaveFailed(null)).toBeNull();
	});
});

describe("showFileState", () => {
	it.each(fileStateKinds)(
		"shows %s until it is cleared, under an id of its own",
		(kind) => {
			const { notices, readShown } = createNotices();

			showFileState(notices, {
				kind,
				message: "what is wrong",
				details: ["root[0]: why"],
			});

			expect(readShown()).toEqual([
				{
					id: kind,
					lifetime: "untilCleared",
					message: "what is wrong",
					details: ["root[0]: why"],
				},
			]);
		},
	);

	it("takes down the state of another kind", () => {
		const { notices, readShown } = createNotices();
		const broken: FileState = { kind: "file-broken", message: "broken" };

		showFileState(notices, { kind: "save-failed", message: "not saved" });
		showFileState(notices, broken);

		expect(readShown().map(({ id }) => id)).toEqual(["file-broken"]);
	});

	it("takes everything down once nothing is wrong", () => {
		const { notices, readShown } = createNotices();
		showFileState(notices, { kind: "file-unreadable", message: "ENOENT" });

		showFileState(notices, null);

		expect(readShown()).toEqual([]);
	});
});
