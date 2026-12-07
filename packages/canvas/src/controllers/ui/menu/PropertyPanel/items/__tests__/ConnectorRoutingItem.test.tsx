// @vitest-environment jsdom

import type { ConnectorRouting } from "@jiscribe/doc/model/objects/types/ConnectorRouting";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ObjectState } from "../../../../../../states/objects/base/ObjectState";
import { selectionOf } from "../../../../../selection/__tests__/support/selectionOf";
import { ConnectorRoutingItem } from "../ConnectorRoutingItem";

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
			<ConnectorRoutingItem
				objects={{ c1: object }}
				selection={selectionOf(["c1"])}
				multiSelectGroup={null}
				onStyleIntent={vi.fn()}
				onTransformUpdate={vi.fn()}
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

const segments = (rendered: HTMLElement) =>
	Array.from(rendered.querySelectorAll("[data-action]")).map((button) => ({
		action: button.getAttribute("data-action"),
		isPressed: button.getAttribute("aria-pressed") === "true",
	}));

describe("ConnectorRoutingItem", () => {
	it("offers the five line shapes, lighting the stored one", () => {
		expect(segments(render(connector("straightRounded")))).toEqual([
			{ action: "command:setRoutingOrthogonal", isPressed: false },
			{ action: "command:setRoutingOrthogonalRounded", isPressed: false },
			{ action: "command:setRoutingStraight", isPressed: false },
			{ action: "command:setRoutingStraightRounded", isPressed: true },
			{ action: "command:setRoutingCurved", isPressed: false },
		]);
		expect(
			segments(render(connector("curved"))).find(({ isPressed }) => isPressed)
				?.action,
		).toBe("command:setRoutingCurved");
	});

	it("lights orthogonal when routing is omitted", () => {
		expect(
			segments(render(connector(undefined))).filter(
				({ isPressed }) => isPressed,
			),
		).toEqual([{ action: "command:setRoutingOrthogonal", isPressed: true }]);
	});

	it.each([
		["straightRounded", "command:setRoutingOrthogonalRounded"],
		["straight", "command:setRoutingOrthogonal"],
		["orthogonalRounded", "command:setRoutingOrthogonalRounded"],
		["curved", "command:setRoutingOrthogonalRounded"],
	] as const)(
		"offers a self-loop holding %s the right-angled shapes, lighting the one it is drawn with",
		(routing, pressedAction) => {
			const rendered = segments(render(connector(routing, "r1")));
			expect(rendered.map(({ action }) => action)).toEqual([
				"command:setRoutingOrthogonal",
				"command:setRoutingOrthogonalRounded",
			]);
			expect(rendered.find(({ isPressed }) => isPressed)?.action).toBe(
				pressedAction,
			);
		},
	);
});
