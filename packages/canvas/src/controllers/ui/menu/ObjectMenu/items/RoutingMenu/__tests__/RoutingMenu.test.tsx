// @vitest-environment jsdom

import type { ConnectorRouting } from "@jiscribe/doc/model/objects/types/ConnectorRouting";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ObjectState } from "../../../../../../../states/objects/base/ObjectState";
import { selectionOf } from "../../../../../../selection/__tests__/support/selectionOf";
import { RoutingMenu } from "../RoutingMenu";

// Without this React treats every `act` below as unsupported and warns, the
// flushes being correct all the same.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

/** A connector between two shapes; the same owner at both ends makes a self-loop. */
const connector = (
	routing: ConnectorRouting | undefined,
	targetId = "r2",
): ObjectState =>
	({
		id: "c1",
		type: "connector",
		routing,
		points: [],
		source: { owner: { id: "r1" }, anchor: { kind: "connectPoint", id: "a" } },
		target: {
			owner: { id: targetId },
			anchor: { kind: "connectPoint", id: "b" },
		},
	}) as unknown as ObjectState;

let container: HTMLDivElement | null = null;
let root: ReturnType<typeof createRoot> | null = null;

const render = (object: ObjectState): HTMLDivElement => {
	container = document.createElement("div");
	document.body.appendChild(container);
	root = createRoot(container);
	const mounted = root;
	act(() => {
		mounted.render(
			<RoutingMenu
				objects={{ c1: object }}
				selection={selectionOf(["c1"])}
				openSectionId="connector-routing"
				onStyleIntent={vi.fn()}
			/>,
		);
	});
	return container;
};

afterEach(() => {
	act(() => root?.unmount());
	container?.remove();
	container = null;
	root = null;
});

const optionActions = (rendered: HTMLElement): string[] =>
	Array.from(rendered.querySelectorAll('[data-action^="command:"]')).map(
		(button) => button.getAttribute("data-action") ?? "",
	);

/** The bar button's icon: a rounded one draws a `<path>`, an unrounded one does not. */
const barIcon = (rendered: HTMLElement): Element | null =>
	rendered.querySelector('[data-action="toggle:connector-routing"] svg');

describe("RoutingMenu", () => {
	it("offers the four line shapes, right-angled first", () => {
		expect(optionActions(render(connector(undefined)))).toEqual([
			"command:setRoutingOrthogonal",
			"command:setRoutingOrthogonalRounded",
			"command:setRoutingStraight",
			"command:setRoutingStraightRounded",
		]);
	});

	it("offers a self-loop only the right-angled shapes", () => {
		expect(optionActions(render(connector(undefined, "r1")))).toEqual([
			"command:setRoutingOrthogonal",
			"command:setRoutingOrthogonalRounded",
		]);
	});

	it.each([
		["straightRounded", "r2", true],
		["straight", "r2", false],
		// A self-loop is drawn at right angles; rounded or not follows the field.
		["straightRounded", "r1", true],
		["straight", "r1", false],
	] as const)(
		"shows the drawn shape's icon on the bar for %s (target %s)",
		(routing, targetId, isRounded) => {
			const icon = barIcon(render(connector(routing, targetId)));
			expect(icon?.querySelector("path") !== null).toBe(isRounded);
		},
	);
});
