// @vitest-environment jsdom

import type { CanvasDoc, EmbeddedCanvasDoc } from "@jiscribe/doc";
import { act, createRef } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CanvasPlugin } from "../../plugin/CanvasPlugin";
import { Canvas } from "../Canvas";
import type { CanvasProps } from "../CanvasProps";
import type { CanvasHandle } from "../handles/CanvasHandle";
import { outlinedPlugin } from "./support/outlinedPlugin";
import { stubImageDecoding } from "../hooks/__tests__/support/stubImageDecoding";
import {
	DEFAULT_TOOLBAR_HISTORY_SECTION,
	type ToolbarSection,
} from "../ui/menu/Toolbar/toolbarSections";

/**
 * What the host and the browser see of a `canvas` object being opened: two screens,
 * of which the one under is out of reach, one handle, one of each host node, and the
 * keyboard on the screen in sight. What opening does to the documents is
 * canvasDocumentsReducer's.
 */

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

class ResizeObserverStub {
	observe() {}
	unobserve() {}
	disconnect() {}
}

const roots: { unmount: () => void }[] = [];

beforeEach(() => {
	vi.stubGlobal("ResizeObserver", ResizeObserverStub);
	vi.stubGlobal("matchMedia", () => new EventTarget());
	// jsdom answers false until something on the page was focused.
	vi.spyOn(document, "hasFocus").mockReturnValue(true);
});

afterEach(() => {
	act(() => {
		roots.splice(0).forEach((root) => {
			root.unmount();
		});
	});
	document.body.replaceChildren();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

/** Lets the promises of an image being placed settle, the host's answer aside. */
const settle = async (): Promise<void> => {
	for (let flush = 0; flush < 10; flush++) {
		await act(async () => {
			await new Promise((resolve) => setTimeout(resolve, 0));
		});
	}
};

const rect = (id: string, x: number): unknown => ({
	id,
	type: "rect",
	x,
	y: 0,
	width: 40,
	height: 40,
});

const docHolding = (...children: unknown[]): CanvasDoc =>
	({
		version: 1,
		root: [
			rect("outside", 0),
			{
				id: "frame",
				type: "canvas",
				x: 200,
				y: 0,
				width: 300,
				height: 200,
				doc: { version: 1, root: children },
			},
		],
	}) as unknown as CanvasDoc;

const mainDoc = docHolding(rect("inner", 0));

/** Its `outlined` objects throw when drawn. */
const undrawablePlugin: CanvasPlugin = {
	...outlinedPlugin,
	objects: {
		outlined: {
			...outlinedPlugin.objects!.outlined!,
			component: () => {
				throw new Error("cannot be drawn");
			},
		},
	},
};

const mountCanvas = (props: Partial<CanvasProps> = {}) => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	const ref = createRef<CanvasHandle>();
	const render = (nextProps: Partial<CanvasProps>) => {
		act(() => {
			root.render(<Canvas doc={mainDoc} ref={ref} {...nextProps} />);
		});
	};
	render(props);

	const screen = (kind: "main" | "opened") =>
		container.querySelector<HTMLElement>(`[data-canvas-screen="${kind}"]`);
	const press = (code: string, init: KeyboardEventInit = {}) => {
		act(() => {
			(screen("opened") ?? screen("main"))!.dispatchEvent(
				new KeyboardEvent("keydown", {
					code,
					bubbles: true,
					cancelable: true,
					...init,
				}),
			);
		});
	};
	const handle = () => ref.current!;
	return {
		container,
		render,
		screen,
		press,
		handle,
		open: () => {
			act(() => {
				handle().selection.select(["frame"]);
			});
			press("Enter");
		},
	};
};

describe("Canvas with a canvas object opened", () => {
	it("keeps the main document's screen mounted under the opened one, out of reach", () => {
		const canvas = mountCanvas();
		const mainScreen = canvas.screen("main")!;
		expect(mainScreen.hasAttribute("inert")).toBe(false);

		canvas.open();
		expect(canvas.screen("main")).toBe(mainScreen);
		expect(mainScreen.hasAttribute("inert")).toBe(true);
		expect(mainScreen.style.opacity).toBe("0");
		expect(canvas.screen("opened")!.hasAttribute("inert")).toBe(false);

		canvas.press("Escape");
		expect(canvas.screen("opened")).toBeNull();
		expect(mainScreen.hasAttribute("inert")).toBe(false);
		expect(mainScreen.style.opacity).toBe("");
	});

	it("moves the keyboard to the screen in sight, on opening, on going back and when a document closes it", () => {
		const canvas = mountCanvas();
		expect(document.activeElement).toBe(canvas.screen("main"));

		canvas.open();
		expect(document.activeElement).toBe(canvas.screen("opened"));

		canvas.press("Escape");
		expect(document.activeElement).toBe(canvas.screen("main"));

		canvas.open();
		canvas.render({
			doc: { version: 1, root: [] } as unknown as CanvasDoc,
		});
		expect(canvas.screen("opened")).toBeNull();
		expect(document.activeElement).toBe(canvas.screen("main"));
	});

	it("leaves the focus of the page alone when it was not on the canvas", () => {
		const canvas = mountCanvas({ autoFocus: false });
		const hostField = document.createElement("input");
		document.body.append(hostField);
		hostField.focus();

		canvas.open();
		expect(canvas.screen("opened")).not.toBeNull();
		expect(document.activeElement).toBe(hostField);
	});

	it("mounts a host's toolbar node once, on the screen in sight", () => {
		const sections: ToolbarSection[] = [
			{
				id: "file",
				items: [
					{ type: "slot", id: "file", node: <b data-testid="host-node" /> },
				],
			},
			DEFAULT_TOOLBAR_HISTORY_SECTION,
		];
		const canvas = mountCanvas({ toolbar: { sections } });
		canvas.open();

		const hostNodes = canvas.container.querySelectorAll(
			'[data-testid="host-node"]',
		);
		expect(hostNodes).toHaveLength(1);
		expect(canvas.screen("opened")!.contains(hostNodes[0]!)).toBe(true);
	});

	it("gives a canvas without a toolbar a button for the way back, in the opened one alone", () => {
		const canvas = mountCanvas({ toolbar: { show: false } });
		const closeButton = () =>
			canvas.container.querySelector('[data-id="close-canvas"]');
		expect(closeButton()).toBeNull();

		canvas.open();
		expect(canvas.screen("opened")!.contains(closeButton())).toBe(true);
	});

	it("hands the host one handle for good, whose status names the canvas in sight", () => {
		const canvas = mountCanvas();
		const handle = canvas.handle();
		const { history, interaction } = handle;
		expect(interaction.getStatus().openCanvasId).toBeNull();

		canvas.open();
		expect(canvas.handle()).toBe(handle);
		expect(canvas.handle().interaction).toBe(interaction);
		expect(canvas.handle().history).toBe(history);
		expect(interaction.getStatus().openCanvasId).toBe("frame");

		canvas.press("Escape");
		expect(interaction.getStatus().openCanvasId).toBeNull();
	});

	it("answers the history handle from the canvas in sight, and moves the one history", () => {
		const canvas = mountCanvas();
		const { history } = canvas.handle();
		canvas.open();
		const mark = history.mark();
		expect(history.canUndo()).toBe(false);

		canvas.press("KeyA", { ctrlKey: true });
		canvas.press("Delete");
		expect(history.canUndo()).toBe(true);
		act(() => {
			expect(history.undo()).toBe(true);
		});
		expect(
			canvas.screen("opened")!.querySelector('[data-id="inner"]'),
		).not.toBe(null);
		act(() => {
			expect(history.redo()).toBe(true);
		});
		expect(canvas.screen("opened")!.querySelector('[data-id="inner"]')).toBe(
			null,
		);
		act(() => {
			history.revertTo(mark);
		});
		expect(
			canvas.screen("opened")!.querySelector('[data-id="inner"]'),
		).not.toBe(null);
	});

	it("answers the selection, the camera and the measurements from the canvas in sight", () => {
		const canvas = mountCanvas({
			initialConfig: { viewport: { minX: 250, minY: 50, zoom: 1 } },
		});
		const { selection, viewport, measure } = canvas.handle();
		const mainBounds = measure.visualBounds(["outside"]);
		expect(mainBounds).not.toBeNull();
		expect(measure.visualBounds(["inner"])).toBeNull();

		canvas.open();
		expect(selection.getSelectedIds()).toEqual([]);
		act(() => {
			expect(selection.select(["inner", "outside"])).toEqual({
				selectedIds: ["inner"],
				ignoredIds: ["outside"],
			});
		});
		expect(selection.getSelectedIds()).toEqual(["inner"]);
		// The same place in the two documents.
		expect(measure.visualBounds(["inner"])).toEqual(mainBounds);
		expect(measure.visualBounds(["outside"])).toBeNull();
		expect(measure.hitTest({ x: 20, y: 20 })).toEqual(["inner"]);
		act(() => {
			viewport.setViewport({ minX: 7, minY: 8, zoom: 2 });
		});
		expect(viewport.getViewport()).toMatchObject({ minX: 7, minY: 8, zoom: 2 });

		canvas.press("Escape");
		canvas.press("Escape");
		expect(selection.getSelectedIds()).toEqual(["frame"]);
		expect(viewport.getViewport()).toMatchObject({
			minX: 250,
			minY: 50,
			zoom: 1,
		});
		expect(measure.visualBounds(["inner"])).toBeNull();
	});

	it("reports the selection in sight, and no camera but the main document's", () => {
		const onSelectionChange = vi.fn<(ids: string[]) => void>();
		const onViewportChange = vi.fn();
		const canvas = mountCanvas({ onSelectionChange, onViewportChange });
		canvas.open();
		expect(onSelectionChange).toHaveBeenLastCalledWith([]);
		onViewportChange.mockClear();

		canvas.press("KeyA", { ctrlKey: true });
		expect(onSelectionChange).toHaveBeenLastCalledWith(["inner"]);
		canvas.press("Equal", { ctrlKey: true });
		expect(onViewportChange).not.toHaveBeenCalled();

		canvas.press("Escape");
		canvas.press("Escape");
		expect(onSelectionChange).toHaveBeenLastCalledWith(["frame"]);
	});

	it("saves an edit made in it as one document, the file's", () => {
		const onCommit = vi.fn<(doc: CanvasDoc, saveNonce: string) => void>();
		const canvas = mountCanvas({ onCommit });
		canvas.open();
		canvas.press("KeyA", { ctrlKey: true });
		canvas.press("Delete");

		expect(onCommit).toHaveBeenCalledTimes(1);
		expect(onCommit.mock.calls[0]![0]).toEqual(docHolding());
	});

	it("draws an edit in the main document's screen only once that is back in sight", () => {
		// jsdom measures the canvas at no size, so only what the camera's corner is on
		// is drawn: here the frame.
		const canvas = mountCanvas({
			initialConfig: { viewport: { minX: 250, minY: 50, zoom: 1 } },
		});
		const readInnerInMain = () =>
			canvas.screen("main")!.querySelector('[data-id="inner"]');
		canvas.open();
		canvas.press("KeyA", { ctrlKey: true });
		canvas.press("Delete");
		expect(readInnerInMain()).not.toBeNull();

		canvas.press("Escape");
		expect(canvas.screen("opened")).toBeNull();
		expect(readInnerInMain()).toBeNull();
	});

	it.each([
		{ step: "undo", keys: { ctrlKey: true } },
		{ step: "redo", keys: { ctrlKey: true, shiftKey: true } },
	])(
		"asks the host for a $step pressed in it, and shows one that changed something else",
		({ step, keys }) => {
			const docMovedOutside = {
				...mainDoc,
				root: [rect("outside", 80), mainDoc.root[1]],
			} as unknown as CanvasDoc;
			const onHistoryKey = vi.fn();
			const props = {
				[step === "undo" ? "onUndo" : "onRedo"]: onHistoryKey,
			};
			const canvas = mountCanvas(props);
			canvas.open();
			canvas.press("KeyZ", keys);
			expect(onHistoryKey).toHaveBeenCalledTimes(1);
			expect(canvas.screen("opened")).not.toBeNull();

			canvas.render({ ...props, doc: docMovedOutside });
			expect(canvas.screen("opened")).toBeNull();
		},
	);

	it("stays open through a document changed elsewhere that no key asked for", () => {
		const canvas = mountCanvas();
		canvas.open();
		canvas.render({
			doc: {
				...mainDoc,
				root: [rect("outside", 80), mainDoc.root[1]],
			} as unknown as CanvasDoc,
		});
		expect(canvas.screen("opened")).not.toBeNull();
	});

	it("offers no way in, nor an empty menu, to a host that left the command out", () => {
		const objectMenu = (canvas: ReturnType<typeof mountCanvas>) =>
			canvas.container.querySelector('[data-id="object-menu"]');
		const selectEmbeddedCanvas = (canvas: ReturnType<typeof mountCanvas>) => {
			act(() => {
				canvas.handle().selection.select(["frame"]);
			});
		};
		const offered = mountCanvas();
		selectEmbeddedCanvas(offered);
		expect(objectMenu(offered)).not.toBeNull();

		const restricted = mountCanvas({ initialConfig: { commands: ["undo"] } });
		selectEmbeddedCanvas(restricted);
		expect(objectMenu(restricted)).toBeNull();
	});

	it("draws a host's notice once, on the screen in sight, and keeps it over opening and going back", () => {
		const canvas = mountCanvas();
		const notices = () =>
			Array.from(
				canvas.container.querySelectorAll('[data-notice-source="host"]'),
			);
		act(() => {
			canvas.handle().notices.show({
				id: "before",
				message: "before",
				lifetime: "untilDismissed",
			});
		});

		canvas.open();
		act(() => {
			canvas.handle().notices.show({
				id: "opened",
				message: "opened",
				lifetime: "untilDismissed",
			});
		});
		expect(notices()).toHaveLength(2);
		for (const notice of notices()) {
			expect(canvas.screen("opened")!.contains(notice)).toBe(true);
		}

		canvas.press("Escape");
		expect(notices()).toHaveLength(2);
		for (const notice of notices()) {
			expect(canvas.screen("main")!.contains(notice)).toBe(true);
		}
	});

	it("tells of the objects that cannot be drawn on the screen in sight", () => {
		vi.spyOn(console, "warn").mockImplementation(() => {});
		vi.spyOn(console, "error").mockImplementation(() => {});
		const undrawable = { id: "undrawable", type: "outlined" };
		const doc = docHolding(rect("inner", 0));
		const canvas = mountCanvas({
			doc: { ...doc, root: [...doc.root, undrawable] } as CanvasDoc,
			initialConfig: { plugins: [undrawablePlugin] },
		});
		const notice = () =>
			canvas.container.querySelector('[data-notice-id="undrawnObjects"]');
		expect(notice()).not.toBeNull();

		canvas.open();
		expect(notice()).toBeNull();

		canvas.press("Escape");
		expect(notice()).not.toBeNull();
	});

	it("gives way to the host's preview, which is of the file", () => {
		const canvas = mountCanvas();
		canvas.open();
		canvas.render({ viewOnly: true });

		expect(canvas.screen("opened")).toBeNull();
		expect(
			canvas.container.querySelectorAll(
				'[data-kind="menu"][data-id="toolbar"]',
			),
		).toHaveLength(0);
	});

	it.each([
		["goes into its document", false],
		["is let go of once it was left", true],
	])(
		"an image dropped in it, answered for late, %s",
		async (_outcome, isLeft) => {
			stubImageDecoding();
			// jsdom has no SVG points; where the drop lands does not matter here.
			Object.assign(SVGElement.prototype, {
				createSVGPoint: () => ({ x: 0, y: 0 }),
				getScreenCTM: () => null,
			});
			const onCommit = vi.fn();
			let answer: (src: string) => void = () => {};
			const canvas = mountCanvas({
				onCommit,
				findImageSrc: () =>
					new Promise((resolve) => {
						answer = resolve;
					}),
			});
			canvas.open();
			const image = new File(["px"], "a.png", { type: "image/png" });
			const drop = new MouseEvent("drop", { bubbles: true, cancelable: true });
			Object.defineProperty(drop, "dataTransfer", {
				value: {
					types: ["Files"],
					items: [{ kind: "file", type: image.type }],
					files: [image],
				},
			});
			act(() => {
				canvas
					.screen("opened")!
					.querySelector('[data-kind="canvas"]')!
					.dispatchEvent(drop);
			});
			await settle();
			if (isLeft) {
				canvas.press("Escape");
				expect(canvas.screen("opened")).toBeNull();
			}

			answer("a.png");
			await settle();

			expect(onCommit).toHaveBeenCalledTimes(isLeft ? 0 : 1);
			if (!isLeft) {
				const committedDoc = onCommit.mock.calls[0][0] as CanvasDoc;
				const frame = committedDoc.root.find(({ id }) => id === "frame");
				expect((frame as EmbeddedCanvasDoc).doc.root).toContainEqual(
					expect.objectContaining({ type: "image", src: "a.png" }),
				);
			}
			expect(canvas.container.querySelector("[data-notice-id]")).toBeNull();
		},
	);
});
