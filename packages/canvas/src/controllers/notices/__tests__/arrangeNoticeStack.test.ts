import { describe, expect, it } from "vitest";

import { arrangeNoticeStack } from "../arrangeNoticeStack";
import type { NoticeEntry } from "../noticesReducer";

const createEntry = (
	id: string,
	lifetime: "timed" | "untilDismissed" | "untilCleared",
	visibility: NoticeEntry["visibility"] = "shown",
): NoticeEntry => ({
	notice: {
		source: "host",
		id,
		message: id,
		...(lifetime === "timed" ? { lifetime, severity: "info" } : { lifetime }),
	},
	serial: 0,
	visibility,
	isDetailsOpen: false,
});

describe("arrangeNoticeStack", () => {
	it("puts what goes away soonest on top, the newest of a kind above the rest", () => {
		const { shownFromTop } = arrangeNoticeStack([
			createEntry("cleared-1", "untilCleared"),
			createEntry("timed-1", "timed"),
			createEntry("dismissed-1", "untilDismissed"),
			createEntry("timed-2", "timed"),
			createEntry("cleared-2", "untilCleared"),
			createEntry("dismissed-2", "untilDismissed"),
		]);

		expect(shownFromTop.map((entry) => entry.notice.id)).toEqual([
			"timed-2",
			"timed-1",
			"dismissed-2",
			"dismissed-1",
			"cleared-2",
			"cleared-1",
		]);
	});

	it("counts the minimized notices and leaves them and the dismissed out", () => {
		expect(
			arrangeNoticeStack([
				createEntry("a", "untilCleared", "minimized"),
				createEntry("b", "untilDismissed", "dismissed"),
				createEntry("c", "untilCleared", "minimized"),
			]),
		).toEqual({ shownFromTop: [], minimizedCount: 2 });
	});
});
