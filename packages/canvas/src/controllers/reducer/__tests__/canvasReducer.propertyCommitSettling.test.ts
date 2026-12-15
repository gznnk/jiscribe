import type { Point } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import { createTestState } from "./support/createTestState";
import { applyActions } from "./support/dispatch";
import { twoRectsDoc } from "./support/fixtures";
import type { ConnectorState } from "../../../states/objects/connector/ConnectorState";
import type {
	CanvasControllerState,
	DragStartSnapshot,
} from "../../CanvasTypes";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import { createCowObjects, isCowObjects } from "../../utils/cowObjects";
import { createInertDrag } from "../../utils/uiState/createInertDrag";
import type { CanvasAction } from "../CanvasActions";
import { createCanvasReducer } from "../canvasReducer";

/**
 * What the settling does on the property routes' commit (commitPropertyUpdate):
 * the commit raises commitVersion before the settling, so the connector's
 * vertex step treats it as a commit, and the entry it records holds a plain
 * objects record even mid-drag.
 */

/** Stored while the target sat at y=100; the free target is now at y=120. */
const staleConnector = {
	id: "c1",
	type: "connector",
	routing: "orthogonal",
	points: [
		{ x: 50, y: 0 },
		{ x: 50, y: 100 },
	],
	source: { anchor: { kind: "free", point: { x: 0, y: 0 } } },
	target: { anchor: { kind: "free", point: { x: 100, y: 120 } } },
} as unknown as ConnectorState;

const stateWithStaleConnector = (): CanvasControllerState => {
	const baseState = createTestState(twoRectsDoc);
	return createTestState(twoRectsDoc, {
		objects: { ...baseState.objects, c1: staleConnector },
	});
};

const backgroundUpdate = (commit: boolean): CanvasAction => ({
	type: "DOCUMENT_PROPERTY_UPDATE",
	property: "background",
	value: "#ffeedd",
	commit,
});

const pointsOf = (state: CanvasControllerState): Point[] =>
	(state.objects.c1 as ConnectorState).points;

describe("canvasReducer property commits and the settling", () => {
	it("aligns a lagging connector's vertices on a commit", () => {
		const committedState = applyActions(stateWithStaleConnector(), [
			backgroundUpdate(true),
		]);

		expect(pointsOf(committedState)).toEqual([
			{ x: 50, y: 0 },
			{ x: 50, y: 120 },
		]);
	});

	it("leaves the vertices as stored on a preview", () => {
		const previewState = applyActions(stateWithStaleConnector(), [
			backgroundUpdate(false),
		]);

		expect(pointsOf(previewState)).toBe(staleConnector.points);
	});

	it("records a plain objects record for a commit arriving mid-drag", () => {
		const baseState = createTestState(twoRectsDoc);
		const draggingState: CanvasControllerState = {
			...baseState,
			objects: createCowObjects(baseState.objects),
			// Only that a drag is open matters here.
			drag: createInertDrag({} as DragStartSnapshot, {}),
		};

		// Not through applyActions: freezing a view's proxy throws.
		const committedState = createCanvasReducer(createTestRegistries())(
			draggingState,
			backgroundUpdate(true),
		);

		expect(committedState.history.past).toHaveLength(1);
		expect(isCowObjects(committedState.history.present.source.objects)).toBe(
			false,
		);
		expect(isCowObjects(committedState.objects)).toBe(false);
	});
});
