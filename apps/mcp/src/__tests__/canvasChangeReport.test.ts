import { describe, expect, it } from "vitest";

import { MAX_CHANGE_ENTRIES_PER_FILE } from "../canvasChangeLog";
import { buildCanvasChangeReport } from "../canvasChangeReport";

const CURRENT_POSITION = "0123abcd-4";

describe("buildCanvasChangeReport for a record that does not reach back", () => {
	it.each([
		[
			"notAPosition",
			"since is not a position get_changes gave for this file; call get_changes without since to get the current one.",
		],
		[
			"elsewhere",
			"The change record does not reach back that far: since came from another file, the server restarted, the file was replaced whole (export_image wrote over it, or what it held before a write could not be read), or too many other files were read or edited since; read the file again.",
		],
		[
			"dropped",
			`The file changed more than ${MAX_CHANGE_ENTRIES_PER_FILE} times since, and the oldest of those changes are no longer recorded; read the file again.`,
		],
	] as const)(
		"says why for %s, naming the current position",
		(reason, note) => {
			const report = buildCanvasChangeReport(
				{ kind: "unknown", reason },
				{ sessionId: "s1", currentPosition: CURRENT_POSITION },
			);

			expect(JSON.parse(report.text)).toEqual({
				position: CURRENT_POSITION,
				unknown: note,
			});
			expect(report.position).toBe(CURRENT_POSITION);
		},
	);
});
