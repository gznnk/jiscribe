import { afterEach, describe, expect, it, vi } from "vitest";

import type { ClipboardData } from "../../commands/selection/ClipboardData";
import type { CanvasAction } from "../../reducer/CanvasActions";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import { enqueueClipboardPaste } from "../useClipboardPaste";

const registries = createTestRegistries();

/** The internal clipboard holds no copied parts. */
const noInternalCopy = () => null;
const noPartPaste = () => false;

/**
 * Regression test for issue #48.
 * navigator.clipboard.readText() does not guarantee resolution order, so with
 * consecutive pastes the dispatch order can diverge from the call order.
 * enqueueClipboardPaste serializes them into a FIFO chain and guarantees
 * "call order = dispatch order" with no dropped requests.
 *
 * readText returns distinct non-JSON text per call, which the dispatched
 * PASTE_CLIPBOARD carries as it read it, identifying the dispatch order.
 */

type Deferred = {
	promise: Promise<string>;
	resolve: (text: string) => void;
	reject: (error: unknown) => void;
};

const createDeferred = (): Deferred => {
	let resolve!: (text: string) => void;
	let reject!: (error: unknown) => void;
	const promise = new Promise<string>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
};

/** Installs a stub that returns deferreds[n-1] on the nth readText call */
const stubReadText = (deferreds: Deferred[]) => {
	let callCount = 0;
	const readText = vi.fn(() => {
		const deferred = deferreds[callCount];
		callCount++;
		return deferred?.promise ?? Promise.reject(new Error("unexpected read"));
	});
	vi.stubGlobal("navigator", { clipboard: { readText } });
	return readText;
};

/** The action a paste of text from elsewhere dispatches. */
const pasteOf = (text: string | null): CanvasAction => ({
	type: "PASTE_CLIPBOARD",
	text,
	objects: null,
	partsJson: null,
	html: null,
});

/** Drains the chain's .then continuations (only microtasks; RAF etc. are irrelevant) */
const flushMicrotasks = async () => {
	for (let i = 0; i < 10; i++) {
		await Promise.resolve();
	}
};

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("enqueueClipboardPaste serializes consecutive pastes in FIFO order", () => {
	it("dispatches in call order even when the earlier readText resolves late", async () => {
		const firstRead = createDeferred();
		const secondRead = createDeferred();
		const readText = stubReadText([firstRead, secondRead]);
		const pasteChain = { current: Promise.resolve() };
		const dispatched: CanvasAction[] = [];
		const dispatch = (action: CanvasAction) => {
			dispatched.push(action);
		};

		const firstPaste = enqueueClipboardPaste(
			pasteChain,
			dispatch,
			registries.objectStateValidator,
			registries.objectMapper,
			noInternalCopy,
			noPartPaste,
		);
		const secondPaste = enqueueClipboardPaste(
			pasteChain,
			dispatch,
			registries.objectStateValidator,
			registries.objectMapper,
			noInternalCopy,
			noPartPaste,
		);

		// the second paste does not read the clipboard until the first dispatch completes
		await flushMicrotasks();
		expect(readText).toHaveBeenCalledTimes(1);
		expect(dispatched).toEqual([]);

		firstRead.resolve("A");
		await firstPaste;
		expect(dispatched).toEqual([pasteOf("A")]);
		await flushMicrotasks();
		expect(readText).toHaveBeenCalledTimes(2);

		secondRead.resolve("B");
		await secondPaste;
		expect(dispatched).toEqual([pasteOf("A"), pasteOf("B")]);
	});

	it("a rejected earlier readText does not block subsequent pastes", async () => {
		const firstRead = createDeferred();
		const secondRead = createDeferred();
		stubReadText([firstRead, secondRead]);
		const pasteChain = { current: Promise.resolve() };
		const dispatched: CanvasAction[] = [];
		const dispatch = (action: CanvasAction) => {
			dispatched.push(action);
		};

		// first: the OS read fails, which the reducer is told as a null text
		const firstPaste = enqueueClipboardPaste(
			pasteChain,
			dispatch,
			registries.objectStateValidator,
			registries.objectMapper,
			noInternalCopy,
			noPartPaste,
		);
		const secondPaste = enqueueClipboardPaste(
			pasteChain,
			dispatch,
			registries.objectStateValidator,
			registries.objectMapper,
			noInternalCopy,
			noPartPaste,
		);

		firstRead.reject(new Error("clipboard permission denied"));
		await firstPaste;
		expect(dispatched).toEqual([pasteOf(null)]);

		secondRead.resolve("B");
		await secondPaste;
		expect(dispatched).toEqual([pasteOf(null), pasteOf("B")]);
	});

	it("dispatches one PASTE_CLIPBOARD per rapid press without dropping any request", async () => {
		const reads = [createDeferred(), createDeferred(), createDeferred()];
		stubReadText(reads);
		const pasteChain = { current: Promise.resolve() };
		const dispatched: CanvasAction[] = [];
		const dispatch = (action: CanvasAction) => {
			dispatched.push(action);
		};

		const texts = ["1", "2", "3"];
		const pastes = texts.map(() =>
			enqueueClipboardPaste(
				pasteChain,
				dispatch,
				registries.objectStateValidator,
				registries.objectMapper,
				noInternalCopy,
				noPartPaste,
			),
		);

		for (let i = 0; i < reads.length; i++) {
			reads[i].resolve(texts[i]);
			await pastes[i];
		}

		expect(dispatched).toEqual(texts.map(pasteOf));
	});
});

describe("enqueueClipboardPaste reads what the OS clipboard holds", () => {
	it("carries the canvas objects a jiscribe copy wrote, beside the text", async () => {
		const objects: ClipboardData = {
			__type: "jiscribe-canvas-clipboard",
			version: 1,
			objects: {},
			rootIds: [],
			center: { x: 0, y: 0 },
		};
		const text = JSON.stringify(objects);
		const read = createDeferred();
		stubReadText([read]);
		const dispatched: CanvasAction[] = [];

		const paste = enqueueClipboardPaste(
			{ current: Promise.resolve() },
			(action) => dispatched.push(action),
			registries.objectStateValidator,
			registries.objectMapper,
			noInternalCopy,
			noPartPaste,
		);
		read.resolve(text);
		await paste;

		expect(dispatched).toEqual([
			{ type: "PASTE_CLIPBOARD", text, objects, partsJson: null, html: null },
		]);
	});
});
