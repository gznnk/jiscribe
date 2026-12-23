import type { CanvasDoc, ObjectDoc } from "@jiscribe/doc";
import { GroupFeatures } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../objects/base/ObjectState";
import {
	connectorToDoc,
	connectorToState,
} from "../../objects/connector/ConnectorMapper";
import {
	groupToDoc,
	groupToState,
} from "../../objects/primitives/group/GroupMapper";
import {
	rectToDoc,
	rectToState,
} from "../../objects/primitives/rect/RectMapper";
import { createObjectContentResizerRegistry } from "../../registry/ObjectContentResizerRegistry";
import {
	createObjectMapperRegistry,
	type ObjectMapperRegistry,
} from "../../registry/ObjectMapperRegistry";
import { canvasToDoc, canvasToState } from "../CanvasMapper";
import type { CanvasState } from "../CanvasState";

/** A registry carrying group, rect and connector; `hexagram` stays unknown, so it is held opaque. */
const createMapper = (): ObjectMapperRegistry => {
	const mapper = createObjectMapperRegistry();
	mapper.register(
		"group",
		{ toState: groupToState, toDoc: groupToDoc },
		GroupFeatures,
	);
	mapper.register(
		"rect",
		{ toState: rectToState, toDoc: rectToDoc },
		{
			type: "rect",
			geometry: "rect",
			transform: true,
			stroke: true,
			fill: true,
		},
	);
	mapper.register(
		"connector",
		{ toState: connectorToState, toDoc: connectorToDoc },
		{ type: "connector", geometry: "route", stroke: true },
	);
	return mapper;
};

const contentResizer = createObjectContentResizerRegistry();

const rect = (id: string, x = 0) => ({
	id,
	type: "rect",
	x,
	y: 0,
	width: 10,
	height: 10,
});
const group = (id: string, children: unknown[]) => ({
	id,
	type: "group",
	children,
});
const doc = (root: unknown[]): CanvasDoc =>
	({ version: 1, root }) as unknown as CanvasDoc;

const nestedDoc = doc([
	rect("r1"),
	group("g1", [rect("r2", 20), group("g2", [rect("r3", 40), rect("r4", 60)])]),
	group("g3", [rect("r5", 80), rect("r6", 100)]),
	{
		id: "c1",
		type: "connector",
		source: { owner: { id: "r1" }, anchor: { kind: "center" } },
		target: { owner: { id: "r3" }, anchor: { kind: "center" } },
	},
]);

/** Every object node of the tree by id. */
const indexNodes = (root: readonly ObjectDoc[]): Map<string, ObjectDoc> => {
	const nodes = new Map<string, ObjectDoc>();
	const visit = (node: ObjectDoc): void => {
		nodes.set(node.id, node);
		((node as { children?: ObjectDoc[] }).children ?? []).forEach(visit);
	};
	root.forEach(visit);
	return nodes;
};

/** The state with `id` replaced by an equal-but-moved copy, as a commit hands one over. */
const withMovedObject = (state: CanvasState, id: string): CanvasState => {
	const moved = state.objects[id] as ObjectState & { cx: number };
	return {
		...state,
		objects: {
			...state.objects,
			[id]: { ...moved, cx: moved.cx + 1 } as ObjectState,
		},
	};
};

/** The same state with every object a new identity, so no conversion can have seen any of them. */
const withFreshObjects = (state: CanvasState): CanvasState => ({
	...state,
	objects: Object.fromEntries(
		Object.entries(state.objects).map(([id, objState]) => [
			id,
			{ ...objState },
		]),
	),
});

describe("canvasToDoc: nodes kept from the previous conversion", () => {
	it("returns the same nodes for the same states, equal to a conversion that saw none of them", () => {
		const mapper = createMapper();
		const state = canvasToState(nestedDoc, mapper, contentResizer);

		const firstDoc = canvasToDoc(state, mapper, "file");
		const secondDoc = canvasToDoc(state, mapper, "file");

		expect(secondDoc).not.toBe(firstDoc);
		expect(secondDoc.root).not.toBe(firstDoc.root);
		const firstNodes = indexNodes(firstDoc.root);
		indexNodes(secondDoc.root).forEach((node, id) => {
			expect(node, id).toBe(firstNodes.get(id));
		});
		expect(secondDoc).toStrictEqual(
			canvasToDoc(withFreshObjects(state), mapper, "file"),
		);
		expect(JSON.stringify(secondDoc)).toBe(JSON.stringify(nestedDoc));
	});

	it("builds new nodes only for the replaced leaf and its ancestors", () => {
		const mapper = createMapper();
		const state = canvasToState(nestedDoc, mapper, contentResizer);
		const beforeNodes = indexNodes(canvasToDoc(state, mapper, "file").root);

		const movedState = withMovedObject(state, "r3");
		const movedDoc = canvasToDoc(movedState, mapper, "file");
		const afterNodes = indexNodes(movedDoc.root);

		const rebuiltIds = ["r3", "g2", "g1"];
		afterNodes.forEach((node, id) => {
			if (rebuiltIds.includes(id)) {
				expect(node, id).not.toBe(beforeNodes.get(id));
			} else {
				expect(node, id).toBe(beforeNodes.get(id));
			}
		});
		expect(movedDoc).toStrictEqual(
			canvasToDoc(withFreshObjects(movedState), mapper, "file"),
		);
	});

	it("drops a node whose state sat out the previous conversion", () => {
		const mapper = createMapper();
		const state = canvasToState(nestedDoc, mapper, contentResizer);
		const firstNodes = indexNodes(canvasToDoc(state, mapper, "file").root);
		canvasToDoc(withMovedObject(state, "r3"), mapper, "file");

		const againDoc = canvasToDoc(state, mapper, "file");
		const againNodes = indexNodes(againDoc.root);

		// r3's own state sat out the conversion in between, so nothing holds its node
		expect(againNodes.get("r3")).not.toBe(firstNodes.get("r3"));
		expect(againNodes.get("r1")).toBe(firstNodes.get("r1"));
		expect(againDoc).toStrictEqual(
			canvasToDoc(withFreshObjects(state), mapper, "file"),
		);
	});

	it("gives a parent a new node when a child changed, though the parent's state is the same", () => {
		const mapper = createMapper();
		const state = canvasToState(nestedDoc, mapper, contentResizer);
		const beforeG3 = indexNodes(canvasToDoc(state, mapper, "file").root).get(
			"g3",
		);

		const movedState = withMovedObject(state, "r6");
		const afterG3 = indexNodes(
			canvasToDoc(movedState, mapper, "file").root,
		).get("g3") as ObjectDoc & { children: (ObjectDoc & { x: number })[] };

		expect(movedState.objects.g3).toBe(state.objects.g3);
		expect(afterG3).not.toBe(beforeG3);
		expect(afterG3.children[1].x).toBe(101);
	});

	it("keeps the file's nodes across a conversion of a nested document, and the nested one's across the file's", () => {
		const mapper = createMapper();
		const fileState = canvasToState(nestedDoc, mapper, contentResizer);
		const nestedState = canvasToState(
			doc([rect("n1"), rect("n2", 20)]),
			mapper,
			contentResizer,
		);

		const firstFileNodes = indexNodes(
			canvasToDoc(fileState, mapper, "file").root,
		);
		const firstNestedNodes = indexNodes(
			canvasToDoc(nestedState, mapper, "nested").root,
		);
		const secondFileNodes = indexNodes(
			canvasToDoc(fileState, mapper, "file").root,
		);
		const secondNestedNodes = indexNodes(
			canvasToDoc(nestedState, mapper, "nested").root,
		);

		secondFileNodes.forEach((node, id) => {
			expect(node, id).toBe(firstFileNodes.get(id));
		});
		secondNestedNodes.forEach((node, id) => {
			expect(node, id).toBe(firstNestedNodes.get(id));
		});
	});

	it("keeps the nodes of two nested documents converted in turn, and of no third", () => {
		const mapper = createMapper();
		const states = ["a", "b", "c"].map((id) =>
			canvasToState(doc([rect(id)]), mapper, contentResizer),
		);
		const convert = (state: CanvasState) =>
			canvasToDoc(state, mapper, "nested").root[0];
		const [stateA, stateB, stateC] = states;

		const nodeA = convert(stateA);
		const nodeB = convert(stateB);
		expect(convert(stateA)).toBe(nodeA);
		expect(convert(stateB)).toBe(nodeB);

		convert(stateC);
		expect(convert(stateB)).toBe(nodeB);
		// Two others were converted since a was
		expect(convert(stateA)).not.toBe(nodeA);
	});

	it("keeps no node across two mapper registries", () => {
		const firstMapper = createMapper();
		const secondMapper = createMapper();
		const state = canvasToState(nestedDoc, firstMapper, contentResizer);

		const firstNodes = indexNodes(canvasToDoc(state, firstMapper, "file").root);
		const secondNodes = indexNodes(
			canvasToDoc(state, secondMapper, "file").root,
		);

		secondNodes.forEach((node, id) => {
			expect(node, id).not.toBe(firstNodes.get(id));
			expect(node, id).toStrictEqual(firstNodes.get(id));
		});
	});

	it("writes opaque objects back on every call without carrying them into a kept node", () => {
		const mapper = createMapper();
		const source = doc([
			{ id: "h1", type: "hexagram", x: 50, y: 50 },
			rect("r1"),
			group("g1", [rect("r2"), rect("r3")]),
			{ id: "h2", type: "hexagram", x: 70, y: 70 },
		]);
		const state = canvasToState(source, mapper, contentResizer);
		expect(state.opaqueObjects).toHaveLength(2);

		const firstDoc = canvasToDoc(state, mapper, "file");
		const secondDoc = canvasToDoc(state, mapper, "file");

		expect(JSON.stringify(firstDoc)).toBe(JSON.stringify(source));
		expect(JSON.stringify(secondDoc)).toBe(JSON.stringify(source));
		expect(secondDoc).toStrictEqual(
			canvasToDoc(withFreshObjects(state), mapper, "file"),
		);
	});
});
