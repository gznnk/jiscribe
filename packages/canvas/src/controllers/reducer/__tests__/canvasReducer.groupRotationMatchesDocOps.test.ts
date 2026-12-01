import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import type { ObjectDoc } from "@jiscribe/doc/model/objects/base/ObjectDoc";
import { createDocOps } from "@jiscribe/doc/ops";
import { describe, expect, it } from "vitest";

import { canvasToDoc } from "../../../states/canvas/CanvasMapper";
import { isConnectorState } from "../../../states/objects/connector/ConnectorState";
import type { CanvasControllerState } from "../../CanvasTypes";
import { createCanvasRegistries } from "../../registries/createCanvasRegistries";
import { selectionOf } from "../../selection/__tests__/support/selectionOf";
import { reconcileConnectorVertices } from "../../utils/reconcileConnectorVertices";
import { createCanvasReducer } from "../canvasReducer";
import { createInitialControllerState } from "../createInitialControllerState";

const registries = createCanvasRegistries();
const reducer = createCanvasReducer(registries);
const docOps = createDocOps();

/**
 * Every object of a doc by id, groups' children included, with a connector's
 * `points` set aside. Read as the file holds it: a coordinate one side rounds to
 * -0 and the other to 0 is the same number once written.
 */
const indexWithoutConnectorPoints = (
	canvasDoc: CanvasDoc,
): Map<string, unknown> => {
	const doc = JSON.parse(JSON.stringify(canvasDoc)) as CanvasDoc;
	const objectsById = new Map<string, unknown>();
	const visit = (objects: readonly ObjectDoc[]): void => {
		for (const object of objects) {
			if (object.type === "connector") {
				const { points: _points, ...rest } = object as ObjectDoc & {
					points?: unknown;
				};
				objectsById.set(object.id, rest);
			} else {
				objectsById.set(object.id, object);
			}
			const { children } = object as { children?: ObjectDoc[] };
			if (children !== undefined) {
				visit(children);
			}
		}
	};
	visit(doc.root);
	return objectsById;
};

/** Every connector's stored corners, after the vertex pass the reducer runs on a commit. */
const reconciledPointsOf = (
	state: CanvasControllerState,
): Record<string, unknown> =>
	Object.fromEntries(
		Object.values(reconcileConnectorVertices(state, registries).objects)
			.filter(isConnectorState)
			.map((connector) => [connector.id, connector.points]),
	);

/**
 * Turn `groupId` to `rotation` through the sidebar's angle field with the group
 * selected on its own, and through `setRotation`, and compare what each wrote.
 */
const expectSameAsDocOps = (
	doc: CanvasDoc,
	groupId: string,
	rotation: number,
): void => {
	const state = {
		...createInitialControllerState(doc, registries),
		selection: selectionOf([groupId]),
	};
	const viaCanvas = reducer(state, {
		type: "TRANSFORM_PROPERTY_UPDATE",
		property: "rotation",
		value: rotation,
		commit: true,
	});

	const viaDocOps = structuredClone(doc);
	docOps.setRotation(viaDocOps, [groupId], rotation);
	// Read back through the canvas, so both sides are spelled by the same mapper. That
	// rounds both, so this compares placement and angle, not the doc op's own rounding
	// (reshape.test.ts pins that).
	const docOpsState = createInitialControllerState(viaDocOps, registries);

	expect(viaCanvas.commitVersion).toBe(state.commitVersion + 1);
	expect(
		indexWithoutConnectorPoints(
			canvasToDoc(viaCanvas, registries.objectMapper),
		),
	).toEqual(
		indexWithoutConnectorPoints(
			canvasToDoc(docOpsState, registries.objectMapper),
		),
	);
	// The reducer moves a route's two outer corners onto the drawn ends, so the doc
	// op's corners are compared after the same pass.
	expect(reconciledPointsOf(viaCanvas)).toEqual(
		reconciledPointsOf(docOpsState),
	);
};

/** `rect-1` and `rect-2` grouped as `group-1`, `rect-3` outside joined to `rect-1`. */
const buildGroupedRectsDoc = (): CanvasDoc => {
	const doc: CanvasDoc = { version: 1, root: [] };
	docOps.addObject(doc, "rect", { x: 0, y: 0, width: 100, height: 60 });
	docOps.addObject(doc, "rect", {
		x: 180,
		y: 40,
		width: 80,
		height: 80,
		rotation: 20,
	});
	docOps.addObject(doc, "rect", { x: 0, y: 300, width: 100, height: 60 });
	docOps.groupObjects(doc, ["rect-1", "rect-2"]);
	docOps.connect(doc, { sourceId: "rect-1", targetId: "rect-3" });
	return doc;
};

describe("turning a group selected on its own writes what setRotation writes", () => {
	it("for an upright group", () => {
		expectSameAsDocOps(buildGroupedRectsDoc(), "group-1", 90);
		expectSameAsDocOps(buildGroupedRectsDoc(), "group-1", 100 / 3);
	});

	it("for a group already turned", () => {
		const doc = buildGroupedRectsDoc();
		docOps.setRotation(doc, ["group-1"], 30);

		expectSameAsDocOps(doc, "group-1", 75);
		expectSameAsDocOps(doc, "group-1", 0);
	});

	it("for a group holding a group", () => {
		const doc = buildGroupedRectsDoc();
		docOps.addObject(doc, "ellipse", { x: 300, y: 0, width: 60, height: 40 });
		docOps.groupObjects(doc, ["group-1", "ellipse-1"]);
		docOps.setRotation(doc, ["group-1"], 45);

		expectSameAsDocOps(doc, "group-2", 120);
	});

	it("for a group holding a polyline and a text", () => {
		const doc: CanvasDoc = { version: 1, root: [] };
		docOps.addObject(doc, "polyline", { x: 0, y: 0 });
		docOps.setPoints(doc, "polyline-1", [
			{ x: 0, y: 0 },
			{ x: 120, y: 30 },
			{ x: 60, y: 90 },
		]);
		docOps.addObject(doc, "text", {
			x: 160,
			y: 20,
			text: "a label",
			rotation: 15,
		});
		docOps.groupObjects(doc, ["polyline-1", "text-1"]);

		expectSameAsDocOps(doc, "group-1", 90);
		expectSameAsDocOps(doc, "group-1", 217.5);
	});
});
