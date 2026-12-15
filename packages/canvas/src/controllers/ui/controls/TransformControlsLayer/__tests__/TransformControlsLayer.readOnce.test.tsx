// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ObjectState } from "../../../../../states/objects/base/ObjectState";
import { CanvasRegistriesContext } from "../../../../registries/CanvasRegistriesContext";
import { createTestRegistries } from "../../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../../selection/__tests__/support/selectionOf";
import {
	readAllowedSelectionTransforms,
	type AllowedSelectionTransforms,
} from "../../../../utils/readAllowedSelectionTransforms";
import type { SelectionDragKind } from "../../../utils/readSelectionDragKind";
import { TransformControls } from "../../TransformControls";
import { TransformControlsLayer } from "../TransformControlsLayer";

vi.mock(
	"../../../../utils/readAllowedSelectionTransforms",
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

vi.mock("../../TransformControls", () => ({
	TransformControls: vi.fn(() => null),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const registries = createTestRegistries();

const objects: Record<string, ObjectState> = {
	"rect-1": {
		id: "rect-1",
		type: "rect",
		cx: 50,
		cy: 25,
		width: 100,
		height: 50,
		rotation: 0,
		scaleX: 1,
		scaleY: 1,
	} as unknown as ObjectState,
};

// One reference across renders, as the canvas state keeps it until the selection changes.
const selection = selectionOf(["rect-1"]);

let container: HTMLDivElement | null = null;
let root: ReturnType<typeof createRoot> | null = null;

const render = ({
	isTextEditing = false,
	selectionDragKind = null,
	drawn = objects,
	zoom = 1,
	transformDragAllowedSelectionTransforms = null,
}: {
	isTextEditing?: boolean;
	selectionDragKind?: SelectionDragKind | null;
	/** The objects to draw; a new record re-renders the layer, and a mount is reused */
	drawn?: Record<string, ObjectState>;
	zoom?: number;
	transformDragAllowedSelectionTransforms?: AllowedSelectionTransforms | null;
} = {}): HTMLDivElement => {
	if (container === null || root === null) {
		container = document.createElement("div");
		document.body.appendChild(container);
		root = createRoot(container);
	}
	const mounted = root;
	act(() => {
		mounted.render(
			<CanvasRegistriesContext.Provider value={registries}>
				<svg>
					<TransformControlsLayer
						selection={selection}
						objects={drawn}
						zoom={zoom}
						isTextEditing={isTextEditing}
						selectionDragKind={selectionDragKind}
						selectionPolyRotation={null}
						isVertexDragging={false}
						transformDragAllowedSelectionTransforms={
							transformDragAllowedSelectionTransforms
						}
					/>
				</svg>
			</CanvasRegistriesContext.Provider>,
		);
	});
	return container;
};

beforeEach(() => {
	vi.mocked(readAllowedSelectionTransforms).mockClear();
	vi.mocked(TransformControls).mockClear();
});

afterEach(() => {
	act(() => root?.unmount());
	container?.remove();
	root = null;
	container = null;
});

describe("TransformControlsLayer", () => {
	it("asks whether the selection turns once it draws the frame", () => {
		render();

		expect(readAllowedSelectionTransforms).toHaveBeenCalledTimes(1);
	});

	it("asks once for the same objects and selection, however often it re-renders", () => {
		render({ zoom: 1 });
		render({ zoom: 2 });
		render({ zoom: 3 });

		expect(readAllowedSelectionTransforms).toHaveBeenCalledTimes(1);
	});

	it("asks again once the objects change outside a transform drag", () => {
		render();
		render({ drawn: { ...objects } });

		expect(readAllowedSelectionTransforms).toHaveBeenCalledTimes(2);
	});

	it("asks nothing on a transform drag's frames, drawing the answer read at its start", () => {
		const startAnswer: AllowedSelectionTransforms = { turnAndFlip: false };
		for (const width of [110, 120, 130]) {
			render({
				selectionDragKind: "transform",
				drawn: {
					"rect-1": { ...objects["rect-1"], width } as ObjectState,
				},
				transformDragAllowedSelectionTransforms: startAnswer,
			});
		}

		expect(readAllowedSelectionTransforms).not.toHaveBeenCalled();
		const rotatables = vi
			.mocked(TransformControls)
			.mock.calls.map(([props]) => props.rotatable);
		expect(rotatables).toEqual([false, false, false]);
	});

	it("asks nothing while the selection is moved, the frame being hidden", () => {
		const drawn = render({ selectionDragKind: "move" });

		expect(drawn.querySelector("svg")?.childElementCount).toBe(0);
		expect(readAllowedSelectionTransforms).not.toHaveBeenCalled();
	});

	it("asks nothing while a text edit is open", () => {
		render({ isTextEditing: true });

		expect(readAllowedSelectionTransforms).not.toHaveBeenCalled();
	});

	it("hands TransformControls the same frame on a re-render, for a type the reader copies", () => {
		const unturned = {
			id: "rect-1",
			type: "rect",
			features: { type: "rect", geometry: "rect", transform: { resize: true } },
			cx: 50,
			cy: 25,
			width: 100,
			height: 50,
		} as unknown as ObjectState;

		render({ drawn: { "rect-1": unturned } });
		render({ drawn: { "rect-1": unturned } });

		const frames = vi
			.mocked(TransformControls)
			.mock.calls.map(([props]) => props.frame);
		expect(frames).toHaveLength(2);
		expect(frames[0]).not.toBe(unturned);
		expect(frames[1]).toBe(frames[0]);
	});
});
