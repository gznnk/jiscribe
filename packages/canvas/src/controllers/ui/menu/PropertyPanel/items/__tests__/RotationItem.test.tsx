// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ObjectState } from "../../../../../../states/objects/base/ObjectState";
import type { CanvasControllerState } from "../../../../../CanvasTypes";
import { createTestState } from "../../../../../reducer/__tests__/support/createTestState";
import { twoRectsDoc } from "../../../../../reducer/__tests__/support/fixtures";
import { createCanvasReducer } from "../../../../../reducer/canvasReducer";
import { createTestRegistries } from "../../../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../../../selection/__tests__/support/selectionOf";
import { readAllowedSelectionTransforms } from "../../../../../utils/readAllowedSelectionTransforms";
import { RotationItem } from "../LayoutItems";

vi.mock(
	"../../../../../utils/readAllowedSelectionTransforms",
	async (importOriginal) => {
		const actual = await importOriginal<{
			readAllowedSelectionTransforms: typeof readAllowedSelectionTransforms;
		}>();
		return {
			readAllowedSelectionTransforms: vi.fn(
				actual.readAllowedSelectionTransforms,
			),
		};
	},
);

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const canvasReducer = createCanvasReducer(createTestRegistries());

let container: HTMLDivElement | null = null;
let root: ReturnType<typeof createRoot> | null = null;

const render = (canvasState: CanvasControllerState): HTMLDivElement => {
	if (container === null) {
		container = document.createElement("div");
		document.body.appendChild(container);
		root = createRoot(container);
	}
	const mounted = root as ReturnType<typeof createRoot>;
	act(() => {
		mounted.render(
			<RotationItem
				canvasState={canvasState}
				onStyleIntent={() => {}}
				onTransformUpdate={() => {}}
				onLinkFieldFocus={() => {}}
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

/** rect-1 declared without turnAndFlip. */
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
				features: { ...rect.features, transform: { aspectLock: true } },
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

	describe("asking whether the selection turns", () => {
		/** The same selection with every object moved: a new `objects`, as a move drag writes. */
		const moved = (state: CanvasControllerState): CanvasControllerState => ({
			...state,
			objects: { ...state.objects },
		});
		const moving = (state: CanvasControllerState): CanvasControllerState =>
			({
				...state,
				drag: { kind: "move" },
			}) as unknown as CanvasControllerState;

		it("asks once for a move drag, however often the objects move", () => {
			const dragging = moving(groupedState());
			vi.mocked(readAllowedSelectionTransforms).mockClear();

			render(dragging);
			render(moved(dragging));
			render(moved(dragging));

			expect(readAllowedSelectionTransforms).toHaveBeenCalledTimes(1);
		});

		it("asks again once the objects change outside a move drag", () => {
			const settled = groupedState();
			vi.mocked(readAllowedSelectionTransforms).mockClear();

			render(settled);
			render(moved(settled));

			expect(readAllowedSelectionTransforms).toHaveBeenCalledTimes(2);
		});
	});
});
