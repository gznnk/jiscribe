// @vitest-environment jsdom

import { act, type ComponentProps, createRef, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
	createPageDoc,
	createPageFile,
	createParagraph,
} from "./support/createPageDoc";
import { lightCanvasTheme } from "../../../foundation/theme/themePresets";
import type { CanvasProps } from "../../CanvasProps";
import type { FileScreenHandle } from "../../FileScreenHandle";
import { PageScreen } from "../PageScreen";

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
	const scroller = frame.querySelector<HTMLElement>('[role="region"]')!;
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
	it("names the region in the host's locale and messages", () => {
		const page = mountPage();
		expect(page.scroller.getAttribute("aria-label")).toBe("Document");
		page.render({ locale: "ja" });
		expect(page.scroller.getAttribute("aria-label")).toBe("文書");
		page.render({ messages: { pageDocumentLabel: "Notes" } });
		expect(page.scroller.getAttribute("aria-label")).toBe("Notes");
	});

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

	it("can be scrolled by the keyboard, the page holding the focus", () => {
		vi.spyOn(document, "hasFocus").mockReturnValue(true);
		const page = mountPage();
		expect(document.activeElement).toBe(page.scroller);
		expect(page.scroller.tabIndex).toBe(0);
	});
});
