// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createPaperState } from "../../../../states/objects/base/__tests__/support/paperParent";
import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import { createObjectComponentRegistry } from "../../../objects/registry/ObjectComponentRegistry";
import { ObjectComponentRegistryContext } from "../../../objects/registry/ObjectComponentRegistryContext";
import { ObjectsRenderer } from "../ObjectsRenderer";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

/** Stands in for every type's component: marks where it was drawn. */
const Probe = ({ id }: { id: string }) => <rect data-probe={id} />;

const registry = createObjectComponentRegistry();
registry.register("rect", Probe);
registry.register("paper", Probe);
// A component the group never draws: it stands for its children alone.
registry.register("group", Probe);

const makeRect = (id: string, parentId: string): ObjectState =>
	({
		id,
		type: "rect",
		parentId,
		cx: 0,
		cy: 0,
		width: 20,
		height: 20,
	}) as ObjectState;

const box = { cx: 0, cy: 0, width: 100, height: 100 };

let container: HTMLElement;
let root: Root;

beforeEach(() => {
	container = document.createElement("div");
	document.body.appendChild(container);
	root = createRoot(container);
});

afterEach(() => {
	act(() => root.unmount());
	container.remove();
});

/** The ids drawn, in document (stacking) order. */
const drawnIds = (
	objects: Record<string, ObjectState>,
	rootIds: string[],
	walkedObjectIds?: ReadonlySet<string>,
	drawnObjectIds?: ReadonlySet<string>,
	objectRegistry = registry,
): string[] => {
	act(() =>
		root.render(
			<ObjectComponentRegistryContext value={objectRegistry}>
				<svg>
					<ObjectsRenderer
						objects={objects}
						rootIds={rootIds}
						walkedObjectIds={walkedObjectIds}
						drawnObjectIds={drawnObjectIds}
					/>
				</svg>
			</ObjectComponentRegistryContext>,
		),
	);
	return [...container.querySelectorAll("[data-probe]")].map(
		(element) => element.getAttribute("data-probe") ?? "",
	);
};

const paperObjects = {
	paper: createPaperState("paper", box, ["a", "b"]),
	a: makeRect("a", "paper"),
	b: makeRect("b", "paper"),
};

const groupObjects = {
	group: {
		id: "group",
		type: "group",
		childIds: ["a", "b"],
	} as ObjectState,
	a: makeRect("a", "group"),
	b: makeRect("b", "group"),
};

describe("ObjectsRenderer over parents", () => {
	it("draws a parent with a shape of its own first and its children on top, in order", () => {
		expect(drawnIds(paperObjects, ["paper"])).toEqual(["paper", "a", "b"]);
	});

	it("stacks the children as siblings of the parent's element, not inside it", () => {
		drawnIds(paperObjects, ["paper"]);
		const paperElement = container.querySelector('[data-probe="paper"]');
		const childElement = container.querySelector('[data-probe="a"]');
		expect(paperElement?.closest("g")?.parentElement).toBe(
			childElement?.closest("g")?.parentElement,
		);
	});

	it("draws a group's children only, whatever component its type has", () => {
		expect(drawnIds(groupObjects, ["group"])).toEqual(["a", "b"]);
	});

	it("draws the children of a parent whose type has no component", () => {
		const withoutPaper = createObjectComponentRegistry();
		withoutPaper.register("rect", Probe);
		expect(
			drawnIds(paperObjects, ["paper"], undefined, undefined, withoutPaper),
		).toEqual(["a", "b"]);
	});

	describe("narrowed by the walked ids", () => {
		it("draws neither a parent nor its children outside them", () => {
			expect(drawnIds(paperObjects, ["paper"], new Set(["a"]))).toEqual([]);
		});

		it("draws every id walked while no drawn ids are given", () => {
			expect(
				drawnIds(paperObjects, ["paper"], new Set(["paper", "a"])),
			).toEqual(["paper", "a"]);
		});
	});

	describe("narrowed by the drawn ids", () => {
		it("draws the parent's shape when it is drawn itself", () => {
			const ids = new Set(["paper", "a", "b"]);
			expect(drawnIds(paperObjects, ["paper"], ids, ids)).toEqual([
				"paper",
				"a",
				"b",
			]);
		});

		it("draws the children of a parent walked but not drawn, without its shape", () => {
			expect(
				drawnIds(
					paperObjects,
					["paper"],
					new Set(["paper", "a"]),
					new Set(["a"]),
				),
			).toEqual(["a"]);
		});

		it("leaves out a walked object outside them", () => {
			expect(
				drawnIds(
					paperObjects,
					["paper"],
					new Set(["paper", "a", "b"]),
					new Set(["paper", "a"]),
				),
			).toEqual(["paper", "a"]);
		});

		it("walks a group not drawn as it walks any group", () => {
			expect(
				drawnIds(
					groupObjects,
					["group"],
					new Set(["group", "a"]),
					new Set(["a"]),
				),
			).toEqual(["a"]);
		});
	});
});
