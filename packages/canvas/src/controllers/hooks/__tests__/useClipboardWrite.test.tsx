// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { InternalClipboard } from "../../commands/selection/InternalClipboard";
import { useClipboardWrite } from "../useClipboardWrite";

// Without this React treats every `act` below as unsupported and warns.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

class StubClipboardItem {
	constructor(readonly entries: Record<string, Blob>) {}
}

const copiedParts = (text: string): InternalClipboard => ({
	kind: "parts",
	objectType: "table",
	partKind: "textSlot",
	content: { text, data: { text } },
	copyId: text,
});

const Probe = ({
	internalClipboard,
	notifyError,
}: {
	internalClipboard: InternalClipboard | null;
	notifyError: () => void;
}) => {
	useClipboardWrite(internalClipboard, notifyError);
	return null;
};

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("useClipboardWrite", () => {
	it("does not let a superseded copy's refused write fall back over the later copy", async () => {
		const writes: { reject: (error: unknown) => void }[] = [];
		const write = vi.fn(
			() =>
				new Promise<void>((_resolve, reject) => {
					writes.push({ reject });
				}),
		);
		const writeText = vi.fn(() => Promise.resolve());
		vi.stubGlobal("navigator", { clipboard: { write, writeText } });
		vi.stubGlobal("ClipboardItem", StubClipboardItem);
		const notifyError = vi.fn();
		const root = createRoot(document.createElement("div"));

		await act(async () => {
			root.render(
				<Probe
					internalClipboard={copiedParts("first")}
					notifyError={notifyError}
				/>,
			);
		});
		await act(async () => {
			root.render(
				<Probe
					internalClipboard={copiedParts("second")}
					notifyError={notifyError}
				/>,
			);
		});
		await act(async () => {
			writes[0].reject(new Error("refused"));
		});

		expect(write).toHaveBeenCalledTimes(2);
		expect(writeText).not.toHaveBeenCalled();

		await act(async () => {
			writes[1].reject(new Error("refused"));
		});

		expect(writeText).toHaveBeenCalledExactlyOnceWith("second");
		expect(notifyError).not.toHaveBeenCalled();
		act(() => root.unmount());
	});
});
