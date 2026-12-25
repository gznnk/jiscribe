import type { CanvasNotice, CanvasNoticesHandle } from "@jiscribe/canvas";
import { describe, expect, it } from "vitest";

import {
	isSameDocLossyContent,
	noLossyContent,
	showLossyContent,
	type DocLossyContent,
} from "../viewer/lossyContent";

/** Stands in for the canvas's notices, keeping every call in order */
const createNotices = () => {
	const calls: (["show", CanvasNotice] | ["clear", string])[] = [];
	const notices: CanvasNoticesHandle = {
		show: (notice) => {
			calls.push(["show", notice]);
		},
		clear: (id) => {
			calls.push(["clear", id]);
		},
	};
	return { notices, calls };
};

describe("showLossyContent", () => {
	it("clears the notice before it shows it, so that one the person closed comes back", () => {
		const { notices, calls } = createNotices();

		showLossyContent(notices, {
			count: 2,
			details: ["root[0].a: gone", "root[0].b: gone"],
		});

		expect(calls).toEqual([
			["clear", "lossy-content"],
			[
				"show",
				{
					id: "lossy-content",
					lifetime: "untilDismissed",
					message:
						"このファイルには、編集すると消えるか書き換わる内容が 2 件あります。",
					details: ["root[0].a: gone", "root[0].b: gone"],
				},
			],
		]);
	});

	it("says how many are not listed on a line of its own", () => {
		const { notices, calls } = createNotices();

		showLossyContent(notices, { count: 5, details: ["one", "two"] });

		expect(calls[1]).toEqual([
			"show",
			expect.objectContaining({ details: ["one", "two", "ほか 3 件"] }),
		]);
	});

	it("only takes the notice down when there is nothing to lose", () => {
		const { notices, calls } = createNotices();

		showLossyContent(notices, noLossyContent);

		expect(calls).toEqual([["clear", "lossy-content"]]);
	});
});

describe("isSameDocLossyContent", () => {
	const content: DocLossyContent = {
		identity: { sessionToken: "token", relPath: "a.jis" },
		lossyContent: { count: 3, details: ["one", "two"] },
	};

	it("takes equal content of the same document as the same", () => {
		expect(isSameDocLossyContent(content, structuredClone(content))).toBe(true);
	});

	it.each<[string, DocLossyContent]>([
		[
			"another document",
			{ ...content, identity: { sessionToken: "token", relPath: "b.jis" } },
		],
		[
			"another count",
			{ ...content, lossyContent: { count: 4, details: ["one", "two"] } },
		],
		[
			"another line",
			{ ...content, lossyContent: { count: 3, details: ["one", "three"] } },
		],
		[
			"a line more",
			{
				...content,
				lossyContent: { count: 3, details: ["one", "two", "three"] },
			},
		],
	])("tells %s apart", (_difference, other) => {
		expect(isSameDocLossyContent(content, other)).toBe(false);
	});
});
