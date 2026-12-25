// @vitest-environment jsdom

import type { MouseEvent } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { PageEditor } from "../../../editor/createPageEditor";
import type { PageMenusActions } from "../../usePageMenus";
import { createPagePresses } from "../createPagePresses";

const requestHistoryStep = vi.fn();
const { onClick } = createPagePresses(
	{ current: { requestHistoryStep } as unknown as PageEditor },
	{} as PageMenusActions,
);

/** Presses the element with the id "pressed", the frame around the page being the one with "frame". */
const press = (html: string) => {
	document.body.innerHTML = html;
	onClick({
		target: document.getElementById("pressed")!,
		currentTarget: document.getElementById("frame")!,
	} as unknown as MouseEvent);
};

const UNDO = 'data-action="command:undo"';
const OWN_PRESSES = 'data-gesture="none"';

afterEach(() => {
	document.body.replaceChildren();
	vi.clearAllMocks();
});

describe("createPagePresses", () => {
	it.each([
		["on it", `<b id="pressed" ${UNDO}></b>`],
		["on what is in it", `<b ${UNDO}><i id="pressed"></i></b>`],
	])("does what a button says, pressed %s", (_where, html) => {
		press(`<div id="frame">${html}</div>`);
		expect(requestHistoryStep).toHaveBeenCalledExactlyOnceWith("undo");
	});

	it("leaves a host's slot its presses, whatever the host's elements say", () => {
		press(
			`<div id="frame"><div ${OWN_PRESSES}><b id="pressed" ${UNDO}></b></div></div>`,
		);
		expect(requestHistoryStep).not.toHaveBeenCalled();
	});

	it("takes them where the host has the page itself in such an element", () => {
		press(
			`<div ${OWN_PRESSES}><div id="frame"><b id="pressed" ${UNDO}></b></div></div>`,
		);
		expect(requestHistoryStep).toHaveBeenCalledOnce();
	});
});
