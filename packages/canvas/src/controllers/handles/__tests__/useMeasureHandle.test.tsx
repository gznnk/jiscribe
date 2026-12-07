// @vitest-environment jsdom

import { CURVED_CONNECTOR_SPAN_SUBDIVISIONS } from "@jiscribe/doc/rules/connector/calcCurvedConnectorSpans";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import { connectorLabelToState } from "../../../states/objects/connector/ConnectorMapper";
import type { ConnectorState } from "../../../states/objects/connector/ConnectorState";
import type { CanvasControllerState } from "../../CanvasTypes";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import {
	type CanvasMeasureHandle,
	useMeasureHandle,
} from "../useMeasureHandle";

// Without this React treats every `act` below as unsupported and warns.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: { unmount: () => void }[] = [];

afterEach(() => {
	act(() => {
		roots.splice(0).forEach((root) => {
			root.unmount();
		});
	});
});

/** The measure handle over a canvas holding `objects` alone. */
const mountHandle = (
	objects: CanvasControllerState["objects"],
): CanvasMeasureHandle => {
	const canvasState = { objects } as unknown as CanvasControllerState;
	const registries = createTestRegistries();
	let returned: CanvasMeasureHandle | null = null;
	const Probe = () => {
		returned = useMeasureHandle(canvasState, registries);
		return null;
	};
	const root = createRoot(document.createElement("div"));
	roots.push(root);
	act(() => {
		root.render(<Probe />);
	});
	if (returned === null) {
		throw new Error("the probe did not render");
	}
	return returned;
};

describe("useMeasureHandle connectorPath", () => {
	it("traces a curved connector by points along its curve, its vertex among them", () => {
		const curved = {
			id: "line",
			type: "connector",
			...connectorLabelToState(undefined),
			routing: "curved",
			points: [{ x: 50, y: 100 }],
			source: { anchor: { kind: "free", point: { x: 0, y: 0 } } },
			target: { anchor: { kind: "free", point: { x: 100, y: 0 } } },
		} as unknown as ConnectorState;

		const path = mountHandle({ line: curved }).connectorPath("line");

		// Two spans flattened, the vertex they share listed once.
		expect(path).toHaveLength(2 * CURVED_CONNECTOR_SPAN_SUBDIVISIONS + 1);
		expect(path?.[0]).toEqual({ x: 0, y: 0 });
		expect(path?.[CURVED_CONNECTOR_SPAN_SUBDIVISIONS]).toEqual({
			x: 50,
			y: 100,
		});
		expect(path?.[path.length - 1]).toEqual({ x: 100, y: 0 });
	});
});
