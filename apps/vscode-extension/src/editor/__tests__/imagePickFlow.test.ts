import type { DocImageSrcList } from "@jiscribe/doc";
import { describe, expect, it, vi } from "vitest";
import type { QuickPick } from "vscode";

import {
	type ImagePickItem,
	type ImagePickResult,
	runImagePickFlow,
} from "../imagePickFlow";

/** Lets the promises already settled run their handlers. */
const flushPromises = () => new Promise((resolve) => setTimeout(resolve, 0));

/** The part of VSCode's QuickPick the flow uses; `hide` fires onDidHide, as VSCode's does. */
const createFakeQuickPick = () => {
	const acceptListeners: (() => void)[] = [];
	const hideListeners: (() => void)[] = [];
	const quickPick = {
		items: [] as ImagePickItem[],
		selectedItems: [] as ImagePickItem[],
		placeholder: undefined as string | undefined,
		matchOnDescription: false,
		busy: false,
		show: vi.fn(),
		hide: vi.fn(() => hideListeners.forEach((listener) => listener())),
		dispose: vi.fn(),
		onDidAccept: (listener: () => void) => acceptListeners.push(listener),
		onDidHide: (listener: () => void) => hideListeners.push(listener),
	};
	return {
		quickPick,
		/** Presses Enter with `item` highlighted, or with nothing to take. */
		accept: (item?: ImagePickItem) => {
			quickPick.selectedItems = item ? [item] : [];
			acceptListeners.forEach((listener) => listener());
		},
	};
};

/** Starts the flow on a search the test ends when it wants to. */
const startFlow = () => {
	const { quickPick, accept } = createFakeQuickPick();
	const results: ImagePickResult[] = [];
	const messages: string[] = [];
	let endSearch: (list: DocImageSrcList) => void = () => {};
	let failSearch: (error: Error) => void = () => {};
	void runImagePickFlow({
		quickPick: quickPick as unknown as QuickPick<ImagePickItem>,
		listImageSrcs: () =>
			new Promise((resolve, reject) => {
				endSearch = resolve;
				failSearch = reject;
			}),
		documentFileName: "drawing.jis.png",
		onResult: (result) => results.push(result),
		showMessage: (message) => messages.push(message),
	});
	return {
		quickPick,
		accept,
		results,
		messages,
		endSearch: async (srcs: string[], isTruncated = false) => {
			endSearch({ srcs, isTruncated });
			await flushPromises();
		},
		failSearch: async () => {
			failSearch(new Error("no folder"));
			await flushPromises();
		},
	};
};

describe("runImagePickFlow", () => {
	it("shows the picker busy at once, then the images by name and folder", async () => {
		const { quickPick, endSearch } = startFlow();
		expect(quickPick.show).toHaveBeenCalledTimes(1);
		expect(quickPick.busy).toBe(true);
		const searchingPlaceholder = quickPick.placeholder;

		await endSearch(["logo.png", "images/ui/login.png"]);

		expect(quickPick.busy).toBe(false);
		expect(quickPick.matchOnDescription).toBe(true);
		expect(quickPick.placeholder).toBe(searchingPlaceholder);
		expect(quickPick.items).toEqual([
			{ label: "logo.png", description: undefined, src: "logo.png" },
			{
				label: "login.png",
				description: "images/ui",
				src: "images/ui/login.png",
			},
		]);
	});

	it("answers once with the image chosen, and closes", async () => {
		const { quickPick, accept, results, endSearch } = startFlow();
		await endSearch(["images/logo.png"]);

		accept(quickPick.items[0]);

		expect(results).toEqual([{ ok: true, src: "images/logo.png" }]);
		expect(quickPick.dispose).toHaveBeenCalledTimes(1);
	});

	it("stays open on Enter with nothing to take", async () => {
		const { quickPick, accept, results, endSearch } = startFlow();

		accept();
		await endSearch(["logo.png"]);
		accept();

		expect(results).toEqual([]);
		expect(quickPick.hide).not.toHaveBeenCalled();
	});

	it("answers null when the picker is closed", async () => {
		const { quickPick, results, messages, endSearch } = startFlow();
		await endSearch(["logo.png"]);

		quickPick.hide();

		expect(results).toEqual([{ ok: true, src: null }]);
		expect(messages).toEqual([]);
		expect(quickPick.dispose).toHaveBeenCalledTimes(1);
	});

	it.each([
		["finds nothing", "endSearch"],
		["fails", "failSearch"],
	] as const)(
		"answers null as soon as it is closed, and says nothing when the search then %s",
		async (_name, end) => {
			const flow = startFlow();

			flow.quickPick.hide();
			expect(flow.results).toEqual([{ ok: true, src: null }]);
			await (end === "endSearch" ? flow.endSearch([]) : flow.failSearch());

			expect(flow.results).toHaveLength(1);
			expect(flow.messages).toEqual([]);
			expect(flow.quickPick.hide).toHaveBeenCalledTimes(1);
		},
	);

	it("closes and says so when the diagram itself is the only image", async () => {
		const { quickPick, results, messages, endSearch } = startFlow();

		await endSearch(["drawing.jis.png"]);

		expect(results).toEqual([{ ok: true, src: null }]);
		expect(quickPick.hide).toHaveBeenCalledTimes(1);
		expect(messages).toHaveLength(1);
		expect(messages[0]).toContain("There are no images");
	});

	it("keeps an image of the diagram's name in a folder below", async () => {
		const { quickPick, endSearch } = startFlow();

		await endSearch(["drawing.jis.png", "old/drawing.jis.png"]);

		expect(quickPick.items.map(({ src }) => src)).toEqual([
			"old/drawing.jis.png",
		]);
	});

	it("does not claim there are no images when the search was cut short", async () => {
		const { results, messages, endSearch } = startFlow();

		await endSearch([], true);

		expect(results).toEqual([{ ok: true, src: null }]);
		expect(messages).toHaveLength(1);
		expect(messages[0]).toContain("too many folders");
	});

	it("says over the images that some folders were not searched", async () => {
		const { quickPick, messages, endSearch } = startFlow();

		await endSearch(["logo.png"], true);

		expect(quickPick.placeholder).toContain("some folders were not searched");
		expect(quickPick.items).toHaveLength(1);
		expect(messages).toEqual([]);
	});

	it("closes and answers with the reason when the folder cannot be read", async () => {
		const { quickPick, results, messages, failSearch } = startFlow();

		await failSearch();

		expect(results).toEqual([{ ok: false, error: "no folder" }]);
		expect(quickPick.hide).toHaveBeenCalledTimes(1);
		expect(messages).toEqual([]);
	});
});
