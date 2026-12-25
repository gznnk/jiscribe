// @vitest-environment jsdom

import { act, type ComponentProps, createRef, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
	createPageDoc,
	createPageFile,
	createParagraph,
} from "./support/createPageDoc";
import { lightCanvasTheme } from "../../../foundation/theme/themePresets";
import type { CanvasProps } from "../../CanvasProps";
import type { FileScreenHandle } from "../../FileScreenHandle";
import { DEFAULT_TOOLBAR_HISTORY_SECTION } from "../../ui/menu/Toolbar/toolbarSections";
import { PageScreen } from "../PageScreen";

const onPillsRender = vi.hoisted(() => vi.fn());
// An icon the pills alone draw, with nothing in between that keeps it from being drawn anew.
vi.mock("../../ui/icons/HeadingNumbersIcon", () => ({
	HeadingNumbersIcon: () => {
		onPillsRender();
		return null;
	},
}));

/**
 * How the page follows its props while mounted: the documents the host passes, where the
 * page stands, and what is told of it. jsdom lays nothing out, so a page is as long here
 * as it is scrolled.
 */

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: { unmount: () => void }[] = [];

afterEach(() => {
	act(() => {
		roots.splice(0).forEach((root) => {
			root.unmount();
		});
	});
	document.body.replaceChildren();
	// @ts-expect-error jsdom has no `fonts` to restore, so the stub is removed.
	delete document.fonts;
	vi.restoreAllMocks();
});

const pageSaying = (...texts: string[]) =>
	createPageFile(
		createPageDoc(texts.map((text) => createParagraph(text, { text }))),
	);

type PageScreenProps = ComponentProps<typeof PageScreen>;

const mountPage = (props: Partial<PageScreenProps> = {}) => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	const ref = createRef<FileScreenHandle>();
	let shownProps: PageScreenProps = {
		doc: pageSaying("one"),
		ref,
		noticeEntries: [],
		dispatchNotices: () => {},
		notifyError: () => {},
		...props,
	};
	const render = (nextProps: Partial<PageScreenProps> = {}) => {
		shownProps = { ...shownProps, ...nextProps };
		act(() => {
			root.render(
				<StrictMode>
					<PageScreen {...shownProps} />
				</StrictMode>,
			);
		});
	};
	render();
	const frame = container.querySelector<HTMLElement>("[data-canvas-screen]")!;
	const scroller = frame.firstElementChild as HTMLElement;
	return {
		render,
		frame,
		scroller,
		column: scroller.firstElementChild as HTMLElement,
		readHandle: () => ref.current!.canvasHandle,
		scrollByHand: (top: number) => {
			act(() => {
				scroller.scrollTop = top;
				scroller.dispatchEvent(new Event("scroll"));
			});
		},
	};
};

const createPasteEvent = (text: string) =>
	Object.assign(new Event("paste", { bubbles: true, cancelable: true }), {
		clipboardData: {
			getData: (type: string) => (type === "text/plain" ? text : ""),
		},
	});

const paste = (column: HTMLElement, text: string) => {
	act(() => {
		column.firstElementChild!.dispatchEvent(createPasteEvent(text));
	});
};

describe("PageScreen: the documents the host passes", () => {
	it("takes in an edit made elsewhere where the page stands", () => {
		const page = mountPage();
		page.scrollByHand(300);
		page.render({ doc: pageSaying("one", "two") });
		expect(page.column.textContent).toBe("onetwo");
		expect(page.scroller.scrollTop).toBe(300);
	});

	it("shows another document from the top", () => {
		const page = mountPage({ docLoadId: "a" });
		page.scrollByHand(300);
		page.render({ doc: pageSaying("other"), docLoadId: "b" });
		expect(page.column.textContent).toBe("other");
		expect(page.scroller.scrollTop).toBe(0);
	});
});

describe("PageScreen: a file dropped", () => {
	it.each([false, true])(
		"is kept from the browser and heard by the host, viewOnly %s",
		(viewOnly) => {
			const { frame } = mountPage({ viewOnly });
			const hostListener = vi.fn();
			document.body.addEventListener("drop", hostListener, { once: true });
			const drop = (types: string[]) => {
				const event = Object.assign(
					new Event("drop", { bubbles: true, cancelable: true }),
					{ dataTransfer: { types } },
				);
				act(() => {
					frame.dispatchEvent(event);
				});
				return event.defaultPrevented;
			};
			expect(drop(["Files"])).toBe(true);
			expect(hostListener).toHaveBeenCalledOnce();
			expect(drop(["text/plain"])).toBe(false);
		},
	);
});

describe("PageScreen: what is written", () => {
	it("is not undone by the host handing back a commit before the last", () => {
		const onCommit = vi.fn<NonNullable<CanvasProps["onCommit"]>>();
		const page = mountPage({ doc: pageSaying(""), onCommit });
		paste(page.column, "one");
		paste(page.column, "two");
		expect(page.column.textContent).toBe("onetwo");
		const [firstDoc, firstNonce, commitInfo] = onCommit.mock.calls[0];
		expect(commitInfo).toEqual({ undoStepKey: null });
		page.render({ doc: structuredClone(firstDoc), syncNonce: firstNonce });
		expect(page.column.textContent).toBe("onetwo");
		// Someone else's change to the same.
		page.render({ doc: structuredClone(firstDoc), syncNonce: "another" });
		expect(page.column.textContent).toBe("one");
	});

	it("goes to the host's own callbacks as they are now", () => {
		const [firstOnCommit, onCommit] = [vi.fn(), vi.fn()];
		const page = mountPage({ onCommit: firstOnCommit });
		page.render({ onCommit });
		paste(page.column, "x");
		expect(firstOnCommit).not.toHaveBeenCalled();
		expect(onCommit).toHaveBeenCalledOnce();
	});
});

describe("PageScreen: where the page stands", () => {
	const initialConfig = { viewport: { minX: 70, minY: 120, zoom: 2 } };
	const mountScrolled = () => {
		const onViewportChange =
			vi.fn<NonNullable<CanvasProps["onViewportChange"]>>();
		return {
			onViewportChange,
			...mountPage({ initialConfig, onViewportChange }),
		};
	};

	it("starts as far down as initialConfig says, which the host is not told of", () => {
		const page = mountScrolled();
		expect(page.scroller.scrollTop).toBe(120);
		// The browser's own event of that scroll.
		page.scrollByHand(120);
		expect(page.onViewportChange).not.toHaveBeenCalled();
	});

	it("tells the host of every scroll from then on, another document's included", () => {
		const page = mountScrolled();
		page.scrollByHand(300);
		expect(page.onViewportChange.mock.calls).toEqual([
			[{ minX: 0, minY: 300, zoom: 1 }],
		]);

		page.render({ doc: pageSaying("other"), docLoadId: "b" });
		page.scrollByHand(0);
		expect(page.onViewportChange).toHaveBeenLastCalledWith({
			minX: 0,
			minY: 0,
			zoom: 1,
		});
	});

	it("keeps the text back until its fonts have come, and then stands where it was told to", async () => {
		let settleFonts!: () => void;
		const fontsLoaded = new Promise<FontFace[]>((resolve) => {
			settleFonts = () => {
				resolve([]);
			};
		});
		Object.defineProperty(document, "fonts", {
			configurable: true,
			value: Object.assign(new EventTarget(), {
				load: () => fontsLoaded,
				ready: new Promise(() => {}),
			}),
		});
		const page = mountScrolled();
		expect(page.column.style.opacity).toBe("0");
		// The fallback fonts make the page another length.
		page.scrollByHand(90);
		expect(page.onViewportChange).not.toHaveBeenCalled();

		page.readHandle().viewport.setViewport({ minX: 0, minY: 200, zoom: 1 });
		page.scrollByHand(90);
		await act(async () => {
			settleFonts();
			await fontsLoaded;
		});
		expect(page.column.style.opacity).toBe("");
		expect(page.scroller.scrollTop).toBe(200);
		expect(page.onViewportChange).not.toHaveBeenCalled();
	});
});

describe("PageScreen: the props that follow the host", () => {
	it.each([
		["the text and the frame", false, '[role="textbox"], [role="group"]', 2],
		["the region to scroll", true, '[role="region"]', 1],
	])(
		"names %s in the host's locale and messages",
		(_what, viewOnly, selector, count) => {
			const page = mountPage({ viewOnly });
			const readNames = () =>
				[...page.frame.parentElement!.querySelectorAll(selector)].map(
					(element) => element.getAttribute("aria-label"),
				);
			const named = (name: string) => new Array(count).fill(name);
			expect(readNames()).toEqual(named("Document"));
			page.render({ locale: "ja" });
			expect(readNames()).toEqual(named("文書"));
			page.render({ messages: { pageDocumentLabel: "Notes" } });
			expect(readNames()).toEqual(named("Notes"));
		},
	);

	it("wears the host's theme", () => {
		const page = mountPage();
		const readInk = () =>
			page.frame.style.getPropertyValue("--jiscribe-object-ink");
		const darkInk = readInk();
		page.render({ theme: lightCanvasTheme });
		expect(readInk()).toBe(lightCanvasTheme.tokens.objectInk);
		expect(readInk()).not.toBe(darkInk);
	});

	it("reports viewOnly as it stands", () => {
		const page = mountPage();
		const isPreviewing = () =>
			page.readHandle().interaction.getStatus().isPreviewing;
		expect(isPreviewing()).toBe(false);
		page.render({ viewOnly: true });
		expect(isPreviewing()).toBe(true);
	});

	it("has the text hold the focus, and what scrolls once it is only read", () => {
		vi.spyOn(document, "hasFocus").mockReturnValue(true);
		const page = mountPage();
		const text = page.column.firstElementChild;
		expect(document.activeElement).toBe(text);
		// As by a press on the scroll bar.
		act(() => {
			page.scroller.focus();
		});
		expect(document.activeElement).toBe(text);
		page.render({ viewOnly: true });
		expect(document.activeElement).toBe(page.scroller);
		expect(page.scroller.tabIndex).toBe(0);
		page.render({ viewOnly: false });
		expect(document.activeElement).toBe(text);
	});
});

describe("PageScreen: the pills", () => {
	const TOOLBAR =
		'[data-testid^="toolbar-pill"], [data-testid="page-kind-picker"]';

	it("are drawn anew for another kind or step, and for no letter that changes neither", () => {
		// A host that hands back what it was handed, its toolbar as a new object each time.
		const sections = [DEFAULT_TOOLBAR_HISTORY_SECTION];
		// jsdom measures no text; the page scrolls to what is typed.
		Range.prototype.getClientRects = () =>
			[new DOMRect(0, 0, 1, 10)] as unknown as DOMRectList;
		const page = mountPage({
			doc: pageSaying(""),
			toolbar: { sections },
			onCommit: (doc, syncNonce) => {
				page.render({ doc, syncNonce, toolbar: { sections } });
			},
		});
		onPillsRender.mockClear();
		paste(page.column, "a");
		// There is a step to undo now.
		expect(onPillsRender).toHaveBeenCalled();
		onPillsRender.mockClear();
		paste(page.column, "b");
		paste(page.column, "c");
		expect(page.column.textContent).toBe("abc");
		expect(onPillsRender).not.toHaveBeenCalled();
		page.render({
			doc: createPageFile(
				createPageDoc([createParagraph("", { kind: "quote", text: "abc" })]),
			),
		});
		expect(onPillsRender).toHaveBeenCalled();
	});

	describe("as React draws them outside of a test", () => {
		beforeEach(() => {
			Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: false });
		});
		afterEach(() => {
			Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
		});
		const findButton = (frame: HTMLElement, commandId: string) =>
			frame.querySelector<HTMLButtonElement>(
				`[data-action="command:${commandId}"]`,
			)!;

		it("offer the undo of the first letter behind the letter", async () => {
			const page = mountPage();
			page.column.firstElementChild!.dispatchEvent(createPasteEvent("a"));
			await Promise.resolve();
			expect(page.column.textContent).toBe("aone");
			expect(findButton(page.frame, "undo").disabled).toBe(true);
			await vi.waitFor(() => {
				expect(findButton(page.frame, "undo").disabled).toBe(false);
			});
		});

		it("say anything else at once", async () => {
			const { frame } = mountPage();
			const button = findButton(frame, "toggleHeadingNumbers");
			button.click();
			await Promise.resolve();
			expect(button.getAttribute("aria-pressed")).toBe("true");
			expect(findButton(frame, "undo").disabled).toBe(false);
		});
	});

	it.each([
		["on a page only read", { viewOnly: true }],
		["where the host shows no toolbar", { toolbar: { show: false } }],
	])("are not there %s", (_what, props) => {
		const page = mountPage();
		expect(page.frame.querySelector(TOOLBAR)).not.toBeNull();
		page.render(props);
		expect(page.frame.querySelector(TOOLBAR)).toBeNull();
	});
});
