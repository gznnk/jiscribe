import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import type { Point } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import {
	listConnectorDrawnLinePoints,
	resolveConnectorPoints,
} from "../../../../../rendering/objects/connector/geometry/endpoints";
import { calcConnectorLabelAnchor } from "../../../../../rendering/objects/connector/geometry/label/calcConnectorLabelAnchor";
import { connectorLabelToState } from "../../../../../states/objects/connector/ConnectorMapper";
import type { ConnectorState } from "../../../../../states/objects/connector/ConnectorState";
import { createInitialControllerState } from "../../../../reducer/createInitialControllerState";
import { createTestRegistries } from "../../../../registries/createCanvasRegistries";
import type { CanvasEvent } from "../../../registry/GestureHandlerTypes";
import { startConnectorLabelEdit } from "../startConnectorLabelEdit";

const registries = createTestRegistries();

const emptyDoc: CanvasDoc = { version: 1, root: [] } as unknown as CanvasDoc;

describe("startConnectorLabelEdit", () => {
	it("places a new label on a curved line where its curve was clicked, not along its vertices", () => {
		// (0,0) to (200,0) curving through (100,100), with no label yet.
		const connector = {
			id: "c1",
			type: "connector",
			points: [{ x: 100, y: 100 }],
			source: { anchor: { kind: "free", point: { x: 0, y: 0 } } },
			target: { anchor: { kind: "free", point: { x: 200, y: 0 } } },
			routing: "curved",
			...connectorLabelToState(undefined),
		} as unknown as ConnectorState;
		const resolved = resolveConnectorPoints(connector, null, null);
		if (resolved === null) {
			throw new Error("the curve does not resolve");
		}
		const clicked = calcConnectorLabelAnchor(
			listConnectorDrawnLinePoints(resolved),
			0.25,
			0,
		) as Point;
		const base = createInitialControllerState(emptyDoc, registries);
		const state = {
			...base,
			objects: { ...base.objects, c1: connector },
			rootIds: [...base.rootIds, "c1"],
		};

		const next = startConnectorLabelEdit(
			state,
			"c1",
			{ last: clicked } as unknown as CanvasEvent,
			false,
			registries,
		);

		expect(next.mode.kind).toBe("textEdit");
		const fields =
			next.mode.kind === "textEdit"
				? next.mode.draft.slotFieldsAlongsideText
				: undefined;
		expect(fields?.position).toBeCloseTo(0.25, 3);
		expect(fields?.offset).toBeUndefined();
	});
});
