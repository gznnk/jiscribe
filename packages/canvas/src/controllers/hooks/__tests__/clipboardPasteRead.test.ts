import { afterEach, describe, expect, it, vi } from "vitest";

import {
	PART_CLIPBOARD_FORMAT,
	PART_CLIPBOARD_ID_FORMAT,
	PART_CLIPBOARD_ID_MAX_BYTES,
	PART_CLIPBOARD_MAX_BYTES,
	TEXT_PLAIN_MIME_TYPE,
} from "../../commands/selection/PartClipboardFormat";
import type {
	CanvasAction,
	PasteClipboardAction,
} from "../../reducer/CanvasActions";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import { enqueueClipboardPaste } from "../useClipboardPaste";

/**
 * What a paste reads off the OS clipboard through `read` (text/plain, the part
 * format and its copy id) and `readText`, as the PASTE_CLIPBOARD it dispatches
 * shows it. The payload is checked in the reducer (parseClipboardParts).
 */

const registries = createTestRegistries();

/** A clipboard item as `read` hands it: types in order, each read through getType. */
const clipboardItem = (entries: Record<string, Blob | Error>) => ({
	types: Object.keys(entries),
	getType: vi.fn((type: string) => {
		const entry = entries[type];
		return entry instanceof Blob
			? Promise.resolve(entry)
			: Promise.reject(entry ?? new Error(`no ${type}`));
	}),
});

const textBlob = (text: string) =>
	new Blob([text], { type: TEXT_PLAIN_MIME_TYPE });

const PAYLOAD_JSON = '{"version":1}';

/** A Blob claiming `size` bytes, whose `text` is spied on. */
const oversizedBlob = (size: number) => {
	const blob = new Blob(["x"]);
	Object.defineProperty(blob, "size", { value: size });
	return { blob, readBlob: vi.spyOn(blob, "text") };
};

/** Runs one paste against the stubbed clipboard and returns what it dispatched. */
const pasteOnce = async (
	clipboard: {
		read?: () => Promise<unknown>;
		readText?: () => Promise<string>;
	},
	internalCopyId: string | null = null,
): Promise<PasteClipboardAction> => {
	vi.stubGlobal("navigator", { clipboard });
	const dispatched: CanvasAction[] = [];
	await enqueueClipboardPaste(
		{ current: Promise.resolve() },
		(action) => dispatched.push(action),
		registries.objectStateValidator,
		() => internalCopyId,
	);
	expect(dispatched).toHaveLength(1);
	const [action] = dispatched;
	if (action.type !== "PASTE_CLIPBOARD") {
		throw new Error(`dispatched ${action.type}`);
	}
	return action;
};

const readOf = (...items: ReturnType<typeof clipboardItem>[]) => ({
	read: () => Promise.resolve(items),
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("enqueueClipboardPaste reading through read", () => {
	it("carries the text/plain and the part format's payload, unparsed", async () => {
		const action = await pasteOnce(
			readOf(
				clipboardItem({
					[TEXT_PLAIN_MIME_TYPE]: textBlob("a\tb\r\nc\td"),
					[PART_CLIPBOARD_FORMAT]: new Blob([PAYLOAD_JSON]),
				}),
			),
		);

		expect(action).toEqual({
			type: "PASTE_CLIPBOARD",
			text: "a\tb\r\nc\td",
			objects: null,
			partsJson: PAYLOAD_JSON,
		});
	});

	it("takes the first item with text/plain or the part format", async () => {
		const action = await pasteOnce(
			readOf(
				clipboardItem({ "image/png": new Blob(["png"]) }),
				clipboardItem({
					[TEXT_PLAIN_MIME_TYPE]: textBlob("first"),
					[PART_CLIPBOARD_FORMAT]: new Blob([PAYLOAD_JSON]),
				}),
				clipboardItem({ [TEXT_PLAIN_MIME_TYPE]: textBlob("later") }),
			),
		);

		expect(action.text).toBe("first");
		expect(action.partsJson).toBe(PAYLOAD_JSON);
	});

	it("reads the text as empty for an item carrying the part format alone", async () => {
		const action = await pasteOnce(
			readOf(
				clipboardItem({ [PART_CLIPBOARD_FORMAT]: new Blob([PAYLOAD_JSON]) }),
			),
		);

		expect(action.text).toBe("");
		expect(action.partsJson).toBe(PAYLOAD_JSON);
	});

	it("reads the text as empty, not unreadable, when no item has text/plain or the part format", async () => {
		const readText = vi.fn(() => Promise.resolve("unused"));
		const action = await pasteOnce({
			...readOf(clipboardItem({ "image/png": new Blob(["png"]) })),
			readText,
		});

		expect(action).toEqual({
			type: "PASTE_CLIPBOARD",
			text: "",
			objects: null,
			partsJson: null,
		});
		expect(readText).not.toHaveBeenCalled();
	});

	it("reads nothing, and does not ask again through readText, when read is refused", async () => {
		const readText = vi.fn(() => Promise.resolve("unused"));
		const action = await pasteOnce({
			read: () => Promise.reject(new Error("denied")),
			readText,
		});

		expect(action).toEqual({
			type: "PASTE_CLIPBOARD",
			text: null,
			objects: null,
			partsJson: null,
		});
		expect(readText).not.toHaveBeenCalled();
	});

	it("reads nothing when the item's text/plain fails to read", async () => {
		const action = await pasteOnce(
			readOf(
				clipboardItem({
					[TEXT_PLAIN_MIME_TYPE]: new Error("gone"),
					[PART_CLIPBOARD_FORMAT]: new Blob([PAYLOAD_JSON]),
				}),
			),
		);

		expect(action.text).toBeNull();
		expect(action.partsJson).toBeNull();
	});

	it("keeps the text when the part format cannot be read", async () => {
		const action = await pasteOnce(
			readOf(
				clipboardItem({
					[TEXT_PLAIN_MIME_TYPE]: textBlob("a"),
					[PART_CLIPBOARD_FORMAT]: new Error("gone"),
				}),
			),
		);

		expect(action.text).toBe("a");
		expect(action.partsJson).toBeNull();
	});

	it("drops a payload over the size limit without reading it", async () => {
		const { blob, readBlob } = oversizedBlob(PART_CLIPBOARD_MAX_BYTES + 1);

		const action = await pasteOnce(
			readOf(
				clipboardItem({
					[TEXT_PLAIN_MIME_TYPE]: textBlob("a"),
					[PART_CLIPBOARD_FORMAT]: blob,
				}),
			),
		);

		expect(action.partsJson).toBeNull();
		expect(readBlob).not.toHaveBeenCalled();
	});
});

describe("enqueueClipboardPaste against the internal clipboard's copy id", () => {
	it("leaves the payload unread when the copy id is the internal clipboard's", async () => {
		const item = clipboardItem({
			[TEXT_PLAIN_MIME_TYPE]: textBlob("a"),
			[PART_CLIPBOARD_FORMAT]: new Blob([PAYLOAD_JSON]),
			[PART_CLIPBOARD_ID_FORMAT]: new Blob(["copy-1"]),
		});

		const action = await pasteOnce(readOf(item), "copy-1");

		expect(action.text).toBe("a");
		expect(action.partsJson).toBeNull();
		expect(item.getType).not.toHaveBeenCalledWith(PART_CLIPBOARD_FORMAT);
	});

	it.each([
		["another copy id", new Blob(["copy-2"])],
		["no copy id that reads", new Error("gone")],
	])("reads the payload with %s", async (_label, idEntry) => {
		const action = await pasteOnce(
			readOf(
				clipboardItem({
					[TEXT_PLAIN_MIME_TYPE]: textBlob("a"),
					[PART_CLIPBOARD_FORMAT]: new Blob([PAYLOAD_JSON]),
					[PART_CLIPBOARD_ID_FORMAT]: idEntry,
				}),
			),
			"copy-1",
		);

		expect(action.partsJson).toBe(PAYLOAD_JSON);
	});

	it("does not read a copy id over its size limit", async () => {
		const { blob, readBlob } = oversizedBlob(PART_CLIPBOARD_ID_MAX_BYTES + 1);

		const action = await pasteOnce(
			readOf(
				clipboardItem({
					[TEXT_PLAIN_MIME_TYPE]: textBlob("a"),
					[PART_CLIPBOARD_FORMAT]: new Blob([PAYLOAD_JSON]),
					[PART_CLIPBOARD_ID_FORMAT]: blob,
				}),
			),
			"copy-1",
		);

		expect(readBlob).not.toHaveBeenCalled();
		expect(action.partsJson).toBe(PAYLOAD_JSON);
	});
});

describe("enqueueClipboardPaste without read", () => {
	it("falls back to readText, carrying no parts", async () => {
		const action = await pasteOnce({
			readText: () => Promise.resolve("a\tb"),
		});

		expect(action).toEqual({
			type: "PASTE_CLIPBOARD",
			text: "a\tb",
			objects: null,
			partsJson: null,
		});
	});

	it("reads nothing when readText is refused", async () => {
		const action = await pasteOnce({
			readText: () => Promise.reject(new Error("denied")),
		});

		expect(action.text).toBeNull();
	});
});
