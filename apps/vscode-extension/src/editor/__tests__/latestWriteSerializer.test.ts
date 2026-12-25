import { describe, expect, it } from "vitest";

import { createLatestWriteSerializer } from "../latestWriteSerializer";

/** Canvas JSON as the extension writes it: pretty-printed with "\n" separators. */
const docJson = (name: string): string =>
	JSON.stringify({ version: 1, root: [{ id: name }] }, null, 2);

const docA = docJson("a");
const docB = docJson("b");
const docC = docJson("c");
const docD = docJson("d");

/** A write as the serializer takes it: a text and the undo step it is in. */
interface TestWrite {
	readonly text: string;
	readonly undoStepKey: string | null;
}

/** A write that is a step by itself, as every one of a canvas is. */
const canvasWrite = (text: string): TestWrite => ({ text, undoStepKey: null });

/** One call of the recorded write, with the levers that end it. */
interface RecordedWrite {
	/** The text the serializer handed to the write. */
	readonly text: string;
	/** End this write as landed, or as one the document did not take. */
	resolve(isWritten?: boolean): void;
	/** End it the way a rejected applyEdit does. */
	reject(): void;
}

/** A write that never finishes on its own, so a test decides when each one does. */
function createWriteRecorder(): {
	calls: RecordedWrite[];
	write: (write: TestWrite) => Promise<boolean>;
} {
	const calls: RecordedWrite[] = [];
	return {
		calls,
		write: ({ text }) =>
			new Promise<boolean>((resolve, reject) => {
				calls.push({
					text,
					resolve: (isWritten = true) => resolve(isWritten),
					reject: () => reject(new Error("applyEdit refused the edit")),
				});
			}),
	};
}

/**
 * Let the serializer's await chain run, so the write that follows a settled one
 * has been started by the time the assertions look.
 */
function flushPendingWrites(): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, 0));
}

describe("latestWriteSerializer", () => {
	it("starts the first write immediately", () => {
		const recorder = createWriteRecorder();
		const serializer = createLatestWriteSerializer(recorder.write);

		serializer.enqueue(canvasWrite(docA));

		expect(recorder.calls.map((call) => call.text)).toEqual([docA]);
	});

	it("hands the write the enqueued text unchanged", () => {
		const recorder = createWriteRecorder();
		const serializer = createLatestWriteSerializer(recorder.write);

		serializer.enqueue(canvasWrite(docA));

		expect(recorder.calls[0].text).toBe(docA);
	});

	it("holds the second write back until the first one settles", async () => {
		const recorder = createWriteRecorder();
		const serializer = createLatestWriteSerializer(recorder.write);

		serializer.enqueue(canvasWrite(docA));
		serializer.enqueue(canvasWrite(docB));
		expect(recorder.calls.map((call) => call.text)).toEqual([docA]);

		recorder.calls[0].resolve();
		await flushPendingWrites();

		expect(recorder.calls.map((call) => call.text)).toEqual([docA, docB]);
	});

	it("writes three enqueues made during one write as the last text only", async () => {
		const recorder = createWriteRecorder();
		const serializer = createLatestWriteSerializer(recorder.write);

		serializer.enqueue(canvasWrite(docA));
		serializer.enqueue(canvasWrite(docB));
		serializer.enqueue(canvasWrite(docC));
		serializer.enqueue(canvasWrite(docD));

		recorder.calls[0].resolve();
		await flushPendingWrites();

		expect(recorder.calls.map((call) => call.text)).toEqual([docA, docD]);
	});

	it("writes the waiting text after a rejected write", async () => {
		const recorder = createWriteRecorder();
		const serializer = createLatestWriteSerializer(recorder.write);

		serializer.enqueue(canvasWrite(docA));
		serializer.enqueue(canvasWrite(docB));

		recorder.calls[0].reject();
		await flushPendingWrites();

		expect(recorder.calls.map((call) => call.text)).toEqual([docA, docB]);
	});

	it("keeps serializing after a rejected write", async () => {
		const recorder = createWriteRecorder();
		const serializer = createLatestWriteSerializer(recorder.write);

		serializer.enqueue(canvasWrite(docA));
		recorder.calls[0].reject();
		await flushPendingWrites();

		serializer.enqueue(canvasWrite(docB));
		serializer.enqueue(canvasWrite(docC));
		expect(recorder.calls.map((call) => call.text)).toEqual([docA, docB]);

		recorder.calls[1].resolve();
		await flushPendingWrites();

		expect(recorder.calls.map((call) => call.text)).toEqual([docA, docB, docC]);
	});

	it("starts a write immediately once everything has settled", async () => {
		const recorder = createWriteRecorder();
		const serializer = createLatestWriteSerializer(recorder.write);

		serializer.enqueue(canvasWrite(docA));
		recorder.calls[0].resolve();
		await flushPendingWrites();

		serializer.enqueue(canvasWrite(docB));

		expect(recorder.calls.map((call) => call.text)).toEqual([docA, docB]);
	});

	it("starts no write of its own when nothing is enqueued during one", async () => {
		const recorder = createWriteRecorder();
		const serializer = createLatestWriteSerializer(recorder.write);

		serializer.enqueue(canvasWrite(docA));
		recorder.calls[0].resolve();
		await flushPendingWrites();

		expect(recorder.calls.map((call) => call.text)).toEqual([docA]);
	});

	it("does not throw from enqueue when the write throws synchronously", () => {
		const serializer = createLatestWriteSerializer(() => {
			throw new Error("applyEdit is unavailable");
		});

		expect(() => serializer.enqueue(canvasWrite(docA))).not.toThrow();
	});

	it("writes waiting ones of different steps one after the other", async () => {
		const recorder = createWriteRecorder();
		const serializer = createLatestWriteSerializer(recorder.write);

		serializer.enqueue({ text: docA, undoStepKey: "k1" });
		serializer.enqueue({ text: docB, undoStepKey: "k2" });
		serializer.enqueue({ text: docC, undoStepKey: null });
		serializer.enqueue({ text: docD, undoStepKey: "k3" });
		for (let index = 0; index < 4; index += 1) {
			recorder.calls[index].resolve();
			await flushPendingWrites();
		}

		expect(recorder.calls.map((call) => call.text)).toEqual([
			docA,
			docB,
			docC,
			docD,
		]);
	});

	it("replaces a waiting one by a newer one of its own step", async () => {
		const recorder = createWriteRecorder();
		const serializer = createLatestWriteSerializer(recorder.write);

		serializer.enqueue({ text: docA, undoStepKey: "k1" });
		serializer.enqueue({ text: docB, undoStepKey: "k2" });
		serializer.enqueue({ text: docC, undoStepKey: "k2" });
		recorder.calls[0].resolve();
		await flushPendingWrites();
		recorder.calls[1].resolve();
		await flushPendingWrites();

		expect(recorder.calls.map((call) => call.text)).toEqual([docA, docC]);
	});

	describe("whenIdle", () => {
		it("answers at once with nothing under way", async () => {
			const { write } = createWriteRecorder();
			const serializer = createLatestWriteSerializer(write);

			expect(serializer.isIdle()).toBe(true);
			await expect(serializer.whenIdle()).resolves.toBe(true);
		});

		it("answers once the last write is over, those that came meanwhile included", async () => {
			const recorder = createWriteRecorder();
			const serializer = createLatestWriteSerializer(recorder.write);
			let answer: boolean | null = null;

			serializer.enqueue(canvasWrite(docA));
			void serializer.whenIdle().then((isAllWritten) => {
				answer = isAllWritten;
			});
			serializer.enqueue(canvasWrite(docB));
			recorder.calls[0].resolve();
			await flushPendingWrites();
			expect(serializer.isIdle()).toBe(false);
			expect(answer).toBeNull();

			recorder.calls[1].resolve();
			await flushPendingWrites();
			expect(serializer.isIdle()).toBe(true);
			expect(answer).toBe(true);
		});

		it.each([
			["did not land", (call: RecordedWrite) => call.resolve(false)],
			["was rejected", (call: RecordedWrite) => call.reject()],
		])("says so when one of them %s", async (_how, end) => {
			const recorder = createWriteRecorder();
			const serializer = createLatestWriteSerializer(recorder.write);

			serializer.enqueue(canvasWrite(docA));
			const failing = serializer.whenIdle();
			serializer.enqueue(canvasWrite(docB));
			end(recorder.calls[0]);
			await flushPendingWrites();
			const later = serializer.whenIdle();
			recorder.calls[1].resolve();

			await expect(failing).resolves.toBe(false);
			await expect(later).resolves.toBe(true);
		});
	});
});
