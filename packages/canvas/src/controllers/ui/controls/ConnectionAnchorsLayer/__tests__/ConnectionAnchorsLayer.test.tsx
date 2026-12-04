// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ObjectState } from "../../../../../states/objects/base/ObjectState";
import type { ConnectorState } from "../../../../../states/objects/connector/ConnectorState";
import type { ConnectorDraft } from "../../../../CanvasTypes";
import { CanvasRegistriesContext } from "../../../../registries/CanvasRegistriesContext";
import { createTestRegistries } from "../../../../registries/createCanvasRegistries";
import { ConnectionAnchors } from "../../ConnectionAnchors";
import { ConnectionTargetAnchors } from "../../ConnectionTargetAnchors";
import { ConnectionAnchorsLayer } from "../ConnectionAnchorsLayer";

vi.mock("../../ConnectionAnchors", () => ({
	ConnectionAnchors: vi.fn(() => null),
}));
vi.mock("../../ConnectionTargetAnchors", () => ({
	ConnectionTargetAnchors: vi.fn(() => null),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const registries = createTestRegistries();

/** A connectable rect declaring no turnAndFlip and holding no turn fields, which the reader copies. */
const unturnedRect = (id: string, cx: number): ObjectState =>
	({
		id,
		type: "rect",
		features: { type: "rect", geometry: "rect", transform: { resize: true } },
		cx,
		cy: 0,
		width: 100,
		height: 50,
	}) as unknown as ObjectState;

const source = unturnedRect("rect-1", 0);
const target = unturnedRect("rect-2", 300);

/** A connection drag from `rect-1` whose dragged end rests on `rect-2`. */
const draft = {
	kind: "create",
	connector: {
		id: "conn-1",
		type: "connector",
		source: { owner: { id: "rect-1" }, anchor: { kind: "center" } },
		target: { owner: { id: "rect-2" }, anchor: { kind: "center" } },
	} as unknown as ConnectorState,
} as ConnectorDraft;

let container: HTMLDivElement | null = null;
let root: ReturnType<typeof createRoot> | null = null;

/** Renders the layer into one mount; a new `objects` record each call re-renders it. */
const render = () => {
	if (container === null || root === null) {
		container = document.createElement("div");
		document.body.appendChild(container);
		root = createRoot(container);
	}
	const mounted = root;
	act(() => {
		mounted.render(
			<CanvasRegistriesContext.Provider value={registries}>
				<svg>
					<ConnectionAnchorsLayer
						selectedIds={["rect-1"]}
						objects={{ "rect-1": source, "rect-2": target }}
						connectorDraft={draft}
						isTextEditing={false}
						selectionDragKind={null}
					/>
				</svg>
			</CanvasRegistriesContext.Provider>,
		);
	});
};

beforeEach(() => {
	vi.mocked(ConnectionAnchors).mockClear();
	vi.mocked(ConnectionTargetAnchors).mockClear();
});

afterEach(() => {
	act(() => root?.unmount());
	container?.remove();
	root = null;
	container = null;
});

describe("ConnectionAnchorsLayer", () => {
	it("hands the source and target anchors the same frames on a re-render, for a type the reader copies", () => {
		render();
		render();

		const sourceFrames = vi
			.mocked(ConnectionAnchors)
			.mock.calls.map(([props]) => props.frame);
		const targetFrames = vi
			.mocked(ConnectionTargetAnchors)
			.mock.calls.map(([props]) => props.frame);
		expect(sourceFrames).toHaveLength(2);
		expect(targetFrames).toHaveLength(2);
		expect(sourceFrames[0]).not.toBe(source);
		expect(sourceFrames[1]).toBe(sourceFrames[0]);
		expect(targetFrames[0]).not.toBe(target);
		expect(targetFrames[1]).toBe(targetFrames[0]);
	});
});
