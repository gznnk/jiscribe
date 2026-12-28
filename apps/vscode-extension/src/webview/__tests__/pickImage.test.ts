import { describe, expect, it } from "vitest";

import type { WebviewToExtensionMessage } from "../../types/messages";
import { createWebviewImagePicker } from "../pickImage";

/** Lets the promises already settled run their handlers. */
const flushPromises = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Picker wired to a recorder of what it posts, and to bytes the test sends when it wants to. */
const makePicker = () => {
	const posted: WebviewToExtensionMessage[] = [];
	const askedSrcs: string[] = [];
	let sendBytes: (blob: Blob) => void = () => {};
	const editing = { isPaused: false };
	const picker = createWebviewImagePicker(
		(message) => posted.push(message),
		(src) => {
			askedSrcs.push(src);
			return new Promise((resolve) => {
				sendBytes = resolve;
			});
		},
		() => editing.isPaused,
	);
	const readRequestId = (): string => {
		const [message] = posted;
		if (message?.type !== "pickImage") {
			throw new Error("no pickImage was posted");
		}
		return message.requestId;
	};
	return {
		picker,
		posted,
		askedSrcs,
		sendBytes: (blob: Blob) => sendBytes(blob),
		editing,
		answerSrc: (src: string | null) =>
			picker.handleImagePicked({
				type: "imagePicked",
				requestId: readRequestId(),
				ok: true,
				src,
			}),
		answerError: (error: string) =>
			picker.handleImagePicked({
				type: "imagePicked",
				requestId: readRequestId(),
				ok: false,
				error,
			}),
	};
};

describe("createWebviewImagePicker", () => {
	it("asks once and resolves to the src chosen with its bytes", async () => {
		const { picker, posted, askedSrcs, sendBytes, answerSrc } = makePicker();
		const blob = new Blob(["px"]);

		const pending = picker.pickImage();
		answerSrc("images/a.png");
		await flushPromises();
		sendBytes(blob);

		expect(await pending).toEqual({ src: "images/a.png", blob });
		expect(posted).toHaveLength(1);
		expect(askedSrcs).toEqual(["images/a.png"]);
	});

	it("resolves to null when nothing was chosen, even while editing is paused", async () => {
		const { picker, askedSrcs, editing, answerSrc } = makePicker();

		const pending = picker.pickImage();
		editing.isPaused = true;
		answerSrc(null);

		expect(await pending).toBeNull();
		expect(askedSrcs).toEqual([]);
	});

	it("rejects when editing is paused while the bytes are on their way", async () => {
		const { picker, sendBytes, editing, answerSrc } = makePicker();

		const pending = picker.pickImage();
		answerSrc("a.png");
		await flushPromises();
		editing.isPaused = true;
		sendBytes(new Blob(["px"]));

		await expect(pending).rejects.toThrow("paused");
	});

	it("rejects with the Extension's reason", async () => {
		const { picker, answerError } = makePicker();

		const pending = picker.pickImage();
		answerError("no folder");

		await expect(pending).rejects.toThrow("no folder");
	});
});
