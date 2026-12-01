import { afterEach, describe, expect, it, vi } from "vitest";

import type { InternalClipboard } from "../../commands/selection/InternalClipboard";
import {
	PART_CLIPBOARD_FORMAT,
	PART_CLIPBOARD_ID_FORMAT,
	PART_CLIPBOARD_ID_MIME_TYPE,
	PART_CLIPBOARD_MAX_BYTES,
	PART_CLIPBOARD_MIME_TYPE,
	TEXT_PLAIN_MIME_TYPE,
} from "../../commands/selection/PartClipboardFormat";
import { writeInternalClipboard } from "../useClipboardWrite";

/** A ClipboardItem that keeps what it was built from, for the test to read back. */
class StubClipboardItem {
	static supports?: (type: string) => boolean;
	constructor(readonly entries: Record<string, Blob>) {}
}

type ClipboardStub = {
	writeText: ReturnType<typeof vi.fn>;
	write?: ReturnType<typeof vi.fn>;
};

const stubClipboard = (
	clipboard: ClipboardStub,
	/** null leaves ClipboardItem undefined, as a browser without it has. */
	clipboardItem: typeof StubClipboardItem | null = StubClipboardItem,
): ClipboardStub => {
	vi.stubGlobal("navigator", { clipboard });
	vi.stubGlobal("ClipboardItem", clipboardItem ?? undefined);
	return clipboard;
};

const resolving = () => vi.fn(() => Promise.resolve());
const rejecting = () => vi.fn(() => Promise.reject(new Error("refused")));

const copiedParts = (data?: unknown): InternalClipboard => ({
	kind: "parts",
	objectType: "table",
	partKind: "textSlot",
	content: data === undefined ? { text: "a\tb" } : { text: "a\tb", data },
	copyId: "copy-1",
});

const notStale = () => false;

/** The entries of the one item handed to `write`. */
const writtenEntries = (write: ReturnType<typeof vi.fn>) => {
	const items = write.mock.calls[0][0] as StubClipboardItem[];
	expect(items).toHaveLength(1);
	return items[0].entries;
};

afterEach(() => {
	vi.unstubAllGlobals();
	delete StubClipboardItem.supports;
});

describe("writeInternalClipboard", () => {
	it("writes copied parts' data and copy id in the part formats beside their text", async () => {
		const clipboard = { writeText: resolving(), write: resolving() };
		stubClipboard(clipboard);
		const notifyError = vi.fn();

		await writeInternalClipboard(
			copiedParts({ cells: [["x"]] }),
			notifyError,
			notStale,
		);

		const entries = writtenEntries(clipboard.write);
		expect(Object.keys(entries).sort()).toEqual(
			[
				PART_CLIPBOARD_FORMAT,
				PART_CLIPBOARD_ID_FORMAT,
				TEXT_PLAIN_MIME_TYPE,
			].sort(),
		);
		expect(entries[TEXT_PLAIN_MIME_TYPE].type).toBe(TEXT_PLAIN_MIME_TYPE);
		expect(await entries[TEXT_PLAIN_MIME_TYPE].text()).toBe("a\tb");
		expect(entries[PART_CLIPBOARD_FORMAT].type).toBe(PART_CLIPBOARD_MIME_TYPE);
		expect(JSON.parse(await entries[PART_CLIPBOARD_FORMAT].text())).toEqual({
			version: 1,
			objectType: "table",
			partKind: "textSlot",
			text: "a\tb",
			data: { cells: [["x"]] },
		});
		expect(entries[PART_CLIPBOARD_ID_FORMAT].type).toBe(
			PART_CLIPBOARD_ID_MIME_TYPE,
		);
		expect(await entries[PART_CLIPBOARD_ID_FORMAT].text()).toBe("copy-1");
		expect(clipboard.writeText).not.toHaveBeenCalled();
		expect(notifyError).not.toHaveBeenCalled();
	});

	it.each([
		[
			"no ClipboardItem",
			() => stubClipboard({ writeText: resolving(), write: resolving() }, null),
		],
		["no write", () => stubClipboard({ writeText: resolving() })],
		[
			"ClipboardItem.supports refusing the format",
			() => {
				StubClipboardItem.supports = (type) => type === TEXT_PLAIN_MIME_TYPE;
				return stubClipboard({ writeText: resolving(), write: resolving() });
			},
		],
		[
			"write rejecting",
			() => stubClipboard({ writeText: resolving(), write: rejecting() }),
		],
	])(
		"falls back to the text alone with %s, notifying nothing",
		async (_label, stub) => {
			const clipboard = stub();
			const notifyError = vi.fn();

			await writeInternalClipboard(
				copiedParts({ x: 1 }),
				notifyError,
				notStale,
			);

			expect(clipboard.writeText).toHaveBeenCalledWith("a\tb");
			expect(notifyError).not.toHaveBeenCalled();
		},
	);

	it("does not ask for write when ClipboardItem.supports refuses the format", async () => {
		StubClipboardItem.supports = () => false;
		const clipboard = { writeText: resolving(), write: resolving() };
		stubClipboard(clipboard);

		await writeInternalClipboard(copiedParts({ x: 1 }), vi.fn(), notStale);

		expect(clipboard.write).not.toHaveBeenCalled();
	});

	it("writes the text alone for data over the size limit", async () => {
		const clipboard = { writeText: resolving(), write: resolving() };
		stubClipboard(clipboard);

		await writeInternalClipboard(
			copiedParts("x".repeat(PART_CLIPBOARD_MAX_BYTES)),
			vi.fn(),
			notStale,
		);

		expect(clipboard.write).not.toHaveBeenCalled();
		expect(clipboard.writeText).toHaveBeenCalledWith("a\tb");
	});

	it("writes the text alone for data that does not serialize", async () => {
		const clipboard = stubClipboard({
			writeText: resolving(),
			write: resolving(),
		});

		await writeInternalClipboard(copiedParts(1n), vi.fn(), notStale);

		expect(clipboard.write).not.toHaveBeenCalled();
		expect(clipboard.writeText).toHaveBeenCalledWith("a\tb");
	});

	it("notifies only when the text fallback fails as well", async () => {
		stubClipboard({ writeText: rejecting(), write: rejecting() });
		const notifyError = vi.fn();

		await writeInternalClipboard(copiedParts({ x: 1 }), notifyError, notStale);

		expect(notifyError).toHaveBeenCalledWith("clipboardWriteError");
	});

	it("drops the fallback, and the notification, once a later copy has made it stale", async () => {
		const clipboard = { writeText: rejecting(), write: rejecting() };
		stubClipboard(clipboard);
		const notifyError = vi.fn();

		await writeInternalClipboard(
			copiedParts({ x: 1 }),
			notifyError,
			() => true,
		);

		expect(clipboard.writeText).not.toHaveBeenCalled();
		expect(notifyError).not.toHaveBeenCalled();
	});

	it.each([
		["copied parts without data", copiedParts(), "a\tb"],
		[
			"copied objects",
			{
				kind: "objects",
				data: {
					__type: "jiscribe-canvas-clipboard",
					version: 1,
					objects: {},
					rootIds: [],
					center: { x: 0, y: 0 },
				},
			} satisfies InternalClipboard,
			'{"__type":"jiscribe-canvas-clipboard","version":1,"objects":{},"rootIds":[],"center":{"x":0,"y":0}}',
		],
	])(
		"writes %s as text alone, notifying a failure",
		async (_label, internalClipboard, text) => {
			const clipboard = { writeText: rejecting(), write: resolving() };
			stubClipboard(clipboard);
			const notifyError = vi.fn();

			await writeInternalClipboard(internalClipboard, notifyError, () => true);

			expect(clipboard.write).not.toHaveBeenCalled();
			expect(clipboard.writeText).toHaveBeenCalledWith(text);
			expect(notifyError).toHaveBeenCalledWith("clipboardWriteError");
		},
	);
});
