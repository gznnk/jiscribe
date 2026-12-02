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
	renderedObjectIds?: ReadonlySet<string>,
	passedThroughIds?: ReadonlySet<string>,
): string[] => {
	act(() =>
		root.render(
			<ObjectComponentRegistryContext value={registry}>
				<svg>
					<ObjectsRenderer
						objects={objects}
						rootIds={rootIds}
						renderedObjectIds={renderedObjectIds}
						passedThroughIds={passedThroughIds}
					/>
				</svg>
			</ObjectComponentRegistryContext>,
		),
	);
	return [...container.querySelectorAll("[data-probe]")].map(
		(element) => element.getAttribute("data-probe") ?? "",
	);
};

describe("ObjectsRenderer over parents", () => {
	it("draws a parent with a shape of its own first and its children on top, in order", () => {
		const objects = {
			paper: createPaperState("paper", box, ["a", "b"]),
			a: makeRect("a", "paper"),
			b: makeRect("b", "paper"),
		};

		expect(drawnIds(objects, ["paper"])).toEqual(["paper", "a", "b"]);
	});

	it("draws a group's children only, whatever component its type has", () => {
		const objects = {
			group: {
				id: "group",
				type: "group",
				childIds: ["a", "b"],
			} as ObjectState,
			a: makeRect("a", "group"),
			b: makeRect("b", "group"),
		};

		expect(drawnIds(objects, ["group"])).toEqual(["a", "b"]);
	});

	it("draws neither a parent nor its children outside the rendered ids", () => {
		const objects = {
			paper: createPaperState("paper", box, ["a"]),
			a: makeRect("a", "paper"),
		};

		expect(drawnIds(objects, ["paper"], new Set(["a"]))).toEqual([]);
		expect(drawnIds(objects, ["paper"], new Set(["paper", "a"]))).toEqual([
			"paper",
			"a",
		]);
	});

	describe("under an isolated export's scope", () => {
		const objects = {
			paper: createPaperState("paper", box, ["a", "b"]),
			a: makeRect("a", "paper"),
			b: makeRect("b", "paper"),
		};

		it("draws the children in scope without the shape of a parent it only passes through", () => {
			expect(
				drawnIds(
					objects,
					["paper"],
					new Set(["paper", "a"]),
					new Set(["paper"]),
				),
			).toEqual(["a"]);
		});

		it("draws the parent's shape when the parent is in scope itself", () => {
			expect(
				drawnIds(objects, ["paper"], new Set(["paper", "a", "b"]), new Set()),
			).toEqual(["paper", "a", "b"]);
		});

		it("draws a group it passes through as it draws any group", () => {
			const groupObjects = {
				group: {
					id: "group",
					type: "group",
					childIds: ["a", "b"],
				} as ObjectState,
				a: makeRect("a", "group"),
				b: makeRect("b", "group"),
			};
			expect(
				drawnIds(
					groupObjects,
					["group"],
					new Set(["group", "a"]),
					new Set(["group"]),
				),
			).toEqual(["a"]);
		});
	});
});
