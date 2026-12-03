// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import type { ObjectState } from "../../../../../../states/objects/base/ObjectState";
import type { CanvasControllerState } from "../../../../../CanvasTypes";
import { createTestState } from "../../../../../reducer/__tests__/support/createTestState";
import { twoRectsDoc } from "../../../../../reducer/__tests__/support/fixtures";
import { createCanvasReducer } from "../../../../../reducer/canvasReducer";
import { createTestRegistries } from "../../../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../../../selection/__tests__/support/selectionOf";
import { RotationItem } from "../LayoutItems";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const canvasReducer = createCanvasReducer(createTestRegistries());

let container: HTMLDivElement | null = null;
let root: ReturnType<typeof createRoot> | null = null;

const render = (canvasState: CanvasControllerState): HTMLDivElement => {
	container = document.createElement("div");
	document.body.appendChild(container);
	root = createRoot(container);
	const mounted = root;
	act(() => {
		mounted.render(
			<RotationItem
				canvasState={canvasState}
				onStyleIntent={() => {}}
				onTransformUpdate={() => {}}
			/>,
		);
	});
	return container;
};

const ROTATION_FIELD = '[data-testid="property-field:rotation"]';

/** The two rects wrapped in one group, that group selected. */
const groupedState = (): CanvasControllerState =>
	canvasReducer(
		createTestState(twoRectsDoc, {
			selection: selectionOf(["rect-1", "rect-2"]),
		}),
		{ type: "COMMAND", commandId: "group" },
	);

/** rect-1 declared never turned, the way a table is. */
const withUnturnedRect = (
	state: CanvasControllerState,
): CanvasControllerState => {
	const rect = state.objects["rect-1"];
	return {
		...state,
		objects: {
			...state.objects,
			"rect-1": {
				...rect,
				features: { ...rect.features, transform: "identity" },
			} as ObjectState,
		},
	};
};

afterEach(() => {
	act(() => root?.unmount());
	container?.remove();
	root = null;
	container = null;
});

describe("RotationItem", () => {
	it("shows the field for a group of objects that turn", () => {
		expect(render(groupedState()).querySelector(ROTATION_FIELD)).not.toBeNull();
	});

	it("leaves the row out for a group holding an object never turned", () => {
		const container = render(withUnturnedRect(groupedState()));

		expect(container.querySelector(ROTATION_FIELD)).toBeNull();
		expect(container.childElementCount).toBe(0);
	});
});
