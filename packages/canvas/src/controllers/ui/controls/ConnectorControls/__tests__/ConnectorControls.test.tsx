// @vitest-environment jsdom

import type { Point } from "@jiscribe/geometry";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import { resolveConnectorPoints } from "../../../../../rendering/objects/connector/geometry/endpoints";
import { calcConnectorLabelAnchor } from "../../../../../rendering/objects/connector/geometry/label/calcConnectorLabelAnchor";
import { connectorLabelToState } from "../../../../../states/objects/connector/ConnectorMapper";
import type { ConnectorState } from "../../../../../states/objects/connector/ConnectorState";
import { ConnectorControls } from "../ConnectorControls";

// Without this React treats every `act` below as unsupported and warns, the
// flushes being correct all the same.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | null = null;

afterEach(() => {
	act(() => root?.unmount());
	root = null;
});

/** A free-ended connector from (0,0) to (100,0) through `points`. */
const connectorWith = (
	fields: Pick<ConnectorState, "points" | "routing">,
): ConnectorState =>
	({
		id: "line",
		type: "connector",
		source: { anchor: { kind: "free", point: { x: 0, y: 0 } } },
		target: { anchor: { kind: "free", point: { x: 100, y: 0 } } },
		...connectorLabelToState(undefined),
		...fields,
	}) as ConnectorState;

/** Where the insert handles are drawn, in segment order. */
const renderInsertHandles = (connectorState: ConnectorState): Point[] => {
	const container = document.createElement("div");
	root = createRoot(container);
	act(() =>
		root?.render(
			<svg>
				<ConnectorControls
					connectorState={connectorState}
					objects={{ line: connectorState }}
					selection={{ objectIds: ["line"], part: null }}
				/>
			</svg>,
		),
	);
	return [
		...container.querySelectorAll('[data-action^="waypoint-insert:"]'),
	].map((handle) => ({
		x: Number(handle.getAttribute("cx")),
		y: Number(handle.getAttribute("cy")),
	}));
};

describe("ConnectorControls insert handles", () => {
	it("puts a curved line's handles halfway along each span of the curve, not at the chord's middle", () => {
		const connectorState = connectorWith({
			points: [{ x: 50, y: 100 }],
			routing: "curved",
		});
		const handles = renderInsertHandles(connectorState);

		const spanPoints =
			resolveConnectorPoints(connectorState, null, null)?.curve?.spanPoints ??
			[];
		expect(handles).toHaveLength(2);
		handles.forEach((handle, spanIndex) => {
			const halfway = calcConnectorLabelAnchor(
				spanPoints[spanIndex],
				0.5,
				0,
			) as Point;
			expect(handle.x).toBeCloseTo(halfway.x, 9);
			expect(handle.y).toBeCloseTo(halfway.y, 9);
		});
		expect(Math.hypot(handles[0].x - 25, handles[0].y - 50)).toBeGreaterThan(1);
	});

	it("keeps the chord's middle for a straight line", () => {
		expect(
			renderInsertHandles(
				connectorWith({ points: [{ x: 50, y: 100 }], routing: "straight" }),
			),
		).toEqual([
			{ x: 25, y: 50 },
			{ x: 75, y: 50 },
		]);
	});
});
