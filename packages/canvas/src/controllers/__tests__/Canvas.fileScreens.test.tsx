// @vitest-environment jsdom

import type { CanvasDoc, ObjectDoc } from "@jiscribe/doc";
import { act, createRef } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Canvas } from "../Canvas";
import type { CanvasProps } from "../CanvasProps";
import type { CanvasHandle } from "../handles/CanvasHandle";
import type { CanvasNotice } from "../notices/CanvasNotice";
import {
	createPageDoc,
	createPageFile,
	createParagraph,
} from "../page/__tests__/support/createPageDoc";

/**
 * What the host and the browser see of a file changing from a drawing to a page of text
 * and back under one mounted canvas: which screen is there, and what outlives it.
 */

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

class ResizeObserverStub {
	observe() {}
	unobserve() {}
	disconnect() {}
}

const roots: { unmount: () => void }[] = [];

const unmountAll = () => {
	act(() => {
		roots.splice(0).forEach((root) => {
			root.unmount();
		});
	});
};

beforeEach(() => {
	vi.stubGlobal("ResizeObserver", ResizeObserverStub);
	vi.stubGlobal("matchMedia", () => new EventTarget());
	// jsdom answers false until something on the page was focused.
	vi.spyOn(document, "hasFocus").mockReturnValue(true);
});

afterEach(() => {
	unmountAll();
	document.body.replaceChildren();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

const drawing: CanvasDoc = {
	version: 1,
	root: [
		{
			id: "box",
			type: "rect",
			x: 0,
			y: 0,
			width: 40,
			height: 40,
		} as unknown as ObjectDoc,
	],
};

const page = createPageFile(
	createPageDoc([createParagraph("p1", { text: "Written text" })]),
);

const mountCanvas = (props: Partial<CanvasProps> = {}) => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	const ref = createRef<CanvasHandle>();
	const show = (doc: CanvasDoc, docLoadId?: string) => {
		act(() => {
			root.render(
				<Canvas doc={doc} docLoadId={docLoadId} ref={ref} {...props} />,
			);
		});
	};
	const screen = (kind: "file" | "page") =>
		container.querySelector<HTMLElement>(`[data-canvas-screen="${kind}"]`);
	return {
		container,
		show,
		screen,
		readHandle: () => ref.current!,
		readNotices: () =>
			[
				...container.querySelectorAll('[data-testid="canvas-notice-message"]'),
			].map((message) => message.textContent),
		press: (code: string, init: KeyboardEventInit = {}) => {
			act(() => {
				screen("file")!.dispatchEvent(
					new KeyboardEvent("keydown", {
						code,
						bubbles: true,
						cancelable: true,
						...init,
					}),
				);
			});
		},
	};
};

const mountFocusedElsewhere = (props: Partial<CanvasProps>) => {
	const canvas = mountCanvas(props);
	const hostField = document.createElement("input");
	document.body.append(hostField);
	hostField.focus();
	return { canvas, hostField };
};

describe("Canvas: the screen a file is shown on", () => {
	it("shows a page document as text and a drawing as a canvas, one at a time", () => {
		const canvas = mountCanvas();
		canvas.show(page);
		expect(
			canvas.screen("page")!.querySelector('[role="textbox"]')!.textContent,
		).toBe("Written text");
		expect(canvas.screen("file")).toBeNull();

		canvas.show(drawing);
		expect(canvas.screen("page")).toBeNull();
		expect(canvas.screen("file")).not.toBeNull();
	});

	it("shows a page on a canvas that cannot be edited to a host leaving `page` out", () => {
		const canvas = mountCanvas({ initialConfig: { objectTypes: ["rect"] } });
		canvas.show(page);
		expect(canvas.screen("page")).toBeNull();
		expect(canvas.readHandle().interaction.getStatus().isPreviewing).toBe(true);

		canvas.show(drawing);
		expect(canvas.readHandle().interaction.getStatus().isPreviewing).toBe(
			false,
		);
	});
});

describe("Canvas: a file changing its kind", () => {
	it("keeps the one handle, which answers for the screen in sight", () => {
		const canvas = mountCanvas();
		canvas.show(drawing);
		const handle = canvas.readHandle();
		const { selection, history } = handle;
		act(() => {
			expect(selection.select(["box"]).selectedIds).toEqual(["box"]);
		});
		const drawingMark = history.mark();

		canvas.show(page);
		expect(canvas.readHandle()).toBe(handle);
		act(() => {
			expect(selection.select(["p1", "box"])).toEqual({
				selectedIds: ["p1"],
				ignoredIds: ["box"],
			});
		});
		expect(history.revertTo(drawingMark)).toBe(false);
		expect(history.revertTo(history.mark())).toBe(true);

		canvas.show(drawing);
		expect(canvas.readHandle()).toBe(handle);
		act(() => {
			expect(selection.select(["box"]).selectedIds).toEqual(["box"]);
		});
	});

	it("moves the focus to the new screen when the leaving one had it", () => {
		const canvas = mountCanvas({ autoFocus: false });
		canvas.show(drawing);
		act(() => {
			canvas.screen("file")!.focus();
		});

		canvas.show(page);
		expect(document.activeElement?.getAttribute("role")).toBe("textbox");
		expect(canvas.screen("page")!.contains(document.activeElement)).toBe(true);

		canvas.show(drawing);
		expect(document.activeElement).toBe(canvas.screen("file"));
	});

	it("leaves the focus with a field of the host's", () => {
		const { canvas, hostField } = mountFocusedElsewhere({});
		canvas.show(drawing);
		act(() => {
			hostField.focus();
		});
		canvas.show(page);
		expect(document.activeElement).toBe(hostField);
		canvas.show(drawing);
		expect(document.activeElement).toBe(hostField);
	});

	it("takes no focus while the web page has none, as when another frame is typed in", () => {
		const canvas = mountCanvas();
		canvas.show(drawing);
		expect(document.activeElement).toBe(canvas.screen("file"));

		vi.mocked(document.hasFocus).mockReturnValue(false);
		canvas.show(page);
		expect(document.activeElement).toBe(document.body);
	});

	it("tells the host once that nothing is selected any more", () => {
		const onSelectionChange = vi.fn<(selectedIds: string[]) => void>();
		const canvas = mountCanvas({ onSelectionChange });
		canvas.show(drawing);
		act(() => {
			canvas.readHandle().selection.select(["box"]);
		});
		expect(onSelectionChange.mock.calls).toEqual([[["box"]]]);

		canvas.show(page);
		canvas.show(drawing);
		expect(onSelectionChange.mock.calls).toEqual([[["box"]], [[]]]);
	});

	it("does not save a drawing over the page that came in its place", () => {
		const onCommit = vi.fn<NonNullable<CanvasProps["onCommit"]>>();
		const canvas = mountCanvas({ onCommit });
		canvas.show(drawing);
		act(() => {
			canvas.readHandle().selection.select(["box"]);
		});
		// Held back until the key is let go, or the canvas unmounts.
		canvas.press("ArrowRight");
		expect(onCommit).not.toHaveBeenCalled();

		canvas.show(page);
		unmountAll();
		expect(onCommit).not.toHaveBeenCalled();
	});

	it.each([
		["another version of the file", "same", "same"],
		["another file", "first", "second"],
	])(
		"saves nothing when a page comes to a canvas as %s, a text being edited",
		(_case, drawingLoadId, pageLoadId) => {
			const onCommit = vi.fn<NonNullable<CanvasProps["onCommit"]>>();
			const canvas = mountCanvas({
				onCommit,
				initialConfig: { objectTypes: ["rect"] },
			});
			canvas.show(drawing, drawingLoadId);
			act(() => {
				canvas.readHandle().selection.select(["box"]);
			});
			canvas.press("Enter");
			const surface = canvas.container.querySelector(
				'[data-testid="text-editor"] [contenteditable]',
			)!;
			act(() => {
				surface.textContent = "typed";
				surface.dispatchEvent(new InputEvent("input", { bubbles: true }));
			});
			expect(
				canvas.readHandle().interaction.getStatus().editingTextId,
			).not.toBeNull();

			canvas.show(page, pageLoadId);
			expect(
				canvas.readHandle().interaction.getStatus().editingTextId,
			).toBeNull();
			unmountAll();
			expect(onCommit).not.toHaveBeenCalled();
		},
	);

	it("saves what a drawing holds back when the canvas is unmounted with it", () => {
		const onCommit = vi.fn<NonNullable<CanvasProps["onCommit"]>>();
		const canvas = mountCanvas({ onCommit });
		canvas.show(drawing);
		act(() => {
			canvas.readHandle().selection.select(["box"]);
		});
		canvas.press("ArrowRight");
		unmountAll();
		expect(onCommit).toHaveBeenCalledOnce();
		expect(onCommit.mock.calls[0]![0].root[0]).toMatchObject({ id: "box" });
	});
});

describe("Canvas: the notices", () => {
	const notice = {
		id: "save-failed",
		message: "Changes are not being saved.",
		lifetime: "untilCleared",
	} satisfies CanvasNotice;

	it("shows the host's on a page as on a drawing, and keeps them from one to the other", () => {
		const canvas = mountCanvas();
		canvas.show(page);
		const { notices } = canvas.readHandle();
		act(() => {
			notices.show(notice);
		});
		expect(canvas.readNotices()).toEqual([notice.message]);

		canvas.show(drawing);
		expect(canvas.readNotices()).toEqual([notice.message]);
		act(() => {
			notices.show({ ...notice, message: "Reworded." });
		});

		canvas.show(page);
		expect(canvas.readNotices()).toEqual(["Reworded."]);
		act(() => {
			notices.clear(notice.id);
		});
		expect(canvas.readNotices()).toEqual([]);
	});

	it("labels their buttons in the language the host picked", () => {
		const canvas = mountCanvas({ locale: "ja" });
		canvas.show(page);
		act(() => {
			canvas.readHandle().notices.show(notice);
		});
		expect(
			canvas.container
				.querySelector('[data-testid="canvas-notice-close"]')!
				.getAttribute("aria-label"),
		).toBe("たたむ");
	});
});

describe("Canvas: a handle kept once the canvas is gone", () => {
	it.each([
		["a drawing", drawing],
		["a page", page],
	])("says so, which showed %s", (_case, doc) => {
		const canvas = mountCanvas();
		canvas.show(doc);
		const handle = canvas.readHandle();
		unmountAll();
		const callsAfterUnmount: (() => unknown)[] = [
			() => handle.viewport.getViewport(),
			() => handle.export.toSvgString(),
			() => handle.history.mark(),
			() => {
				handle.notices.clear("save-failed");
			},
		];
		callsAfterUnmount.forEach((call) => {
			expect(call).toThrow("the canvas is not mounted");
		});
	});
});
