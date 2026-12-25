// @vitest-environment jsdom

import type { ParagraphKind } from "@jiscribe/doc";
import { EditorState } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
	createFileOfBlocks,
	createParagraph,
	createUnknownBlock,
} from "../../../__tests__/support/createPageDoc";
import { applyPageDoc } from "../../applyPageDoc";
import { createPageNode } from "../../createPageNode";
import { createParagraphMarkerPlugin } from "../createParagraphMarkerPlugin";

/**
 * The markers against ProseMirror's own watch over the elements, which is on where the
 * page can be written in: it reads back and redraws a block something wrote on.
 */

let shownView: EditorView | null = null;

afterEach(() => {
	shownView?.destroy();
	shownView = null;
	document.body.replaceChildren();
});

const numbered = (id: string) =>
	createParagraph(id, { kind: "numbered", text: id });

const showWritablePage = (...ids: string[]) => {
	const view = new EditorView(document.body, {
		state: EditorState.create({
			doc: createPageNode(createFileOfBlocks(ids.map(numbered))),
			plugins: [createParagraphMarkerPlugin()],
		}),
	});
	shownView = view;
	return {
		view,
		readElements: () => [...view.dom.children],
		readMarkers: () =>
			[...view.dom.children].map((element) =>
				element.getAttribute("data-marker"),
			),
	};
};

/** Waits until the browser has told ProseMirror of what was written on the elements. */
const waitForMutationObserver = () =>
	new Promise((resolve) => {
		setTimeout(resolve);
	});

describe("createParagraphMarkerPlugin", () => {
	it("writes on a paragraph without having it drawn anew", async () => {
		const { view, readElements, readMarkers } = showWritablePage("a", "b");
		await waitForMutationObserver();
		const [elementOfA, elementOfB] = readElements();
		view.updateState(
			applyPageDoc(
				view.state,
				createPageNode(createFileOfBlocks(["new", "a", "b"].map(numbered))),
			),
		);
		const { state } = view;
		await waitForMutationObserver();
		expect(readMarkers()).toEqual(["1.", "2.", "3."]);
		expect(readElements()[1]).toBe(elementOfA);
		expect(readElements()[2]).toBe(elementOfB);
		expect(view.state).toBe(state);
	});

	it("keeps the element of a paragraph given another level, or a kind of the same tag", async () => {
		const { view, readElements, readMarkers } = showWritablePage("a", "b", "c");
		await waitForMutationObserver();
		const elements = readElements();
		const show = (kind: ParagraphKind, listLevel?: number) => {
			view.updateState(
				applyPageDoc(
					view.state,
					createPageNode(
						createFileOfBlocks([
							numbered("a"),
							createParagraph("b", { kind, listLevel, text: "b" }),
							numbered("c"),
						]),
					),
				),
			);
		};
		show("numbered", 1);
		expect(elements[1].getAttribute("data-list-level")).toBe("1");
		expect(readMarkers()).toEqual(["1.", "a.", "2."]);
		show("quote");
		expect(elements[1].getAttribute("data-paragraph-kind")).toBe("quote");
		expect(elements[1].hasAttribute("data-list-level")).toBe(false);
		expect(readMarkers()).toEqual(["1.", null, "1."]);
		const { state } = view;
		await waitForMutationObserver();
		expect(view.state).toBe(state);
		expect(readElements()).toEqual(elements);
		expect(readElements()[1]).toBe(elements[1]);
		show("heading1");
		expect(readElements()[1]).not.toBe(elements[1]);
		expect(readElements()[1].tagName).toBe("H2");
		expect(readElements()[2]).toBe(elements[2]);
	});

	it("marks an element made anew while the page says the same", async () => {
		const { readElements, readMarkers } = showWritablePage("a", "b");
		await waitForMutationObserver();
		const [, elementOfB] = readElements();
		elementOfB.setAttribute("title", "written by something else");
		await waitForMutationObserver();
		expect(readElements()[1]).not.toBe(elementOfB);
		expect(readMarkers()).toEqual(["1.", "2."]);
	});

	it("reads and writes none for a letter", () => {
		const { view, readMarkers } = showWritablePage("a", "b");
		const read = vi.spyOn(Element.prototype, "getAttribute");
		view.dispatch(view.state.tr.insertText("x", 1));
		const readNames = read.mock.calls.map(([name]) => name);
		read.mockRestore();
		expect(readNames).not.toContain("data-marker");
		expect(readMarkers()).toEqual(["1.", "2."]);
	});

	it("counts anew behind a paragraph that a block without text took the place of", () => {
		const { view, readMarkers } = showWritablePage("a", "b", "c");
		view.updateState(
			applyPageDoc(
				view.state,
				createPageNode(
					createFileOfBlocks([
						numbered("a"),
						createUnknownBlock("x", "chart"),
						numbered("c"),
					]),
				),
			),
		);
		expect(readMarkers()).toEqual(["1.", null, "1."]);
	});

	it("takes a marker off a paragraph that is to have none", () => {
		const body = createParagraph("p", { text: "p" });
		const { view, readElements, readMarkers } = showWritablePage("a");
		view.updateState(
			applyPageDoc(view.state, createPageNode(createFileOfBlocks([body]))),
		);
		readElements()[0].setAttribute("data-marker", "1.");
		view.updateState(
			applyPageDoc(
				view.state,
				createPageNode(createFileOfBlocks([body, numbered("b")])),
			),
		);
		expect(readMarkers()).toEqual([null, "1."]);
	});
});
