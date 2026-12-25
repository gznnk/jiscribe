import { beforeEach, describe, expect, it } from "vitest";

import type { CanvasHandle } from "../CanvasHandle";
import { createCanvasFileHandle } from "../createCanvasFileHandle";

let calls: string[] = [];

/** A handle every method of which logs the screen it is of and answers true. */
const createLoggingHandle = (screenName: string): CanvasHandle =>
	new Proxy(
		{},
		{
			get: (_handle, namespace) =>
				new Proxy(
					{},
					{
						get: (_methods, method) => () => {
							calls.push(
								`${screenName} ${String(namespace)}.${String(method)}`,
							);
							return true;
						},
					},
				),
		},
	) as CanvasHandle;

/** Calls every method of every namespace once; the screens that heard of it. */
const callEveryMethod = (handle: CanvasHandle): string[] => {
	calls = [];
	for (const methods of Object.values(handle)) {
		for (const method of Object.values(methods) as ((
			argument: unknown,
		) => unknown)[]) {
			method({});
		}
	}
	return [...new Set(calls.map((call) => call.split(" ")[0]))];
};

beforeEach(() => {
	calls = [];
});

describe("createCanvasFileHandle", () => {
	it("passes every call on to the screen there is when it is made", () => {
		let shownHandle = createLoggingHandle("first");
		const readHandle = () => shownHandle;
		const handle = createCanvasFileHandle(readHandle, readHandle);
		expect(callEveryMethod(handle)).toEqual(["first"]);

		shownHandle = createLoggingHandle("second");
		expect(callEveryMethod(handle)).toEqual(["second"]);
	});

	it("asks the screen in sight, and exports and moves the history of the file's own", () => {
		const fileHandle = createLoggingHandle("file");
		const openedHandle = createLoggingHandle("opened");
		const handle = createCanvasFileHandle(
			() => fileHandle,
			() => openedHandle,
		);
		handle.selection.getSelectedIds();
		handle.history.undo();
		void handle.export.toSvgString();
		void handle.export.toSvgString({ document: "open" });
		expect(calls).toEqual([
			"opened selection.getSelectedIds",
			"opened history.canUndo",
			"file history.undo",
			"file export.toSvgString",
			"opened export.toSvgString",
		]);
	});
});
