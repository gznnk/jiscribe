// @vitest-environment jsdom

import { EditorState } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { afterEach, describe, expect, it } from "vitest";

import {
	createFileOfBlocks,
	createParagraph,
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

	it("marks an element made anew while the page says the same", async () => {
		const { readElements, readMarkers } = showWritablePage("a", "b");
		await waitForMutationObserver();
		const [, elementOfB] = readElements();
		elementOfB.setAttribute("title", "written by something else");
		await waitForMutationObserver();
		expect(readElements()[1]).not.toBe(elementOfB);
		expect(readMarkers()).toEqual(["1.", "2."]);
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
