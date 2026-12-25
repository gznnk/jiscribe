import type { CanvasNotice } from "@jiscribe/canvas";
import { describe, expect, it } from "vitest";

import { noLossyContent, showLossyContent } from "../lossyContent";

/** Records the calls in order, a cleared id as `clear:<id>`. */
const recordNotices = () => {
	const calls: (CanvasNotice | string)[] = [];
	return {
		calls,
		notices: {
			show: (notice: CanvasNotice) => void calls.push(notice),
			clear: (id: string) => void calls.push(`clear:${id}`),
		},
	};
};

describe("showLossyContent", () => {
	it("replaces the notice before with one that stays until closed", () => {
		const { calls, notices } = recordNotices();
		showLossyContent(notices, { count: 2, details: ["a: x", "b: y"] });
		expect(calls).toEqual([
			"clear:lossy-content",
			{
				id: "lossy-content",
				lifetime: "untilDismissed",
				message:
					"This file has 2 items that will be lost or rewritten when you edit the canvas.",
				details: ["a: x", "b: y"],
			},
		]);
	});

	it("speaks of one item in the singular", () => {
		const { calls, notices } = recordNotices();
		showLossyContent(notices, { count: 1, details: ["a: x"] });
		expect(calls[1]).toMatchObject({
			message:
				"This file has 1 item that will be lost or rewritten when you edit the canvas.",
		});
	});

	it("says how many items the details leave out", () => {
		const { calls, notices } = recordNotices();
		showLossyContent(notices, { count: 5, details: ["a: x", "b: y"] });
		expect(calls[1]).toMatchObject({ details: ["a: x", "b: y", "3 more"] });
	});

	it("only takes the notice down when there is nothing to lose", () => {
		const { calls, notices } = recordNotices();
		showLossyContent(notices, noLossyContent);
		expect(calls).toEqual(["clear:lossy-content"]);
	});
});
