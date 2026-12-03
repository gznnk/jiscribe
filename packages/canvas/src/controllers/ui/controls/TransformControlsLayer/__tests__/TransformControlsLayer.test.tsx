// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ObjectState } from "../../../../../states/objects/base/ObjectState";
import { CanvasRegistriesContext } from "../../../../registries/CanvasRegistriesContext";
import { createTestRegistries } from "../../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../../selection/__tests__/support/selectionOf";
import { readAllowedSelectionTransforms } from "../../../../utils/readAllowedSelectionTransforms";
import type { SelectionDragKind } from "../../../utils/readSelectionDragKind";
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

let container: HTMLDivElement | null = null;
let root: ReturnType<typeof createRoot> | null = null;

const render = ({
	isTextEditing = false,
	selectionDragKind = null,
}: {
	isTextEditing?: boolean;
	selectionDragKind?: SelectionDragKind | null;
} = {}): HTMLDivElement => {
	container = document.createElement("div");
	document.body.appendChild(container);
	root = createRoot(container);
	const mounted = root;
	act(() => {
		mounted.render(
			<CanvasRegistriesContext.Provider value={registries}>
				<svg>
					<TransformControlsLayer
						selection={selectionOf(["rect-1"])}
						objects={objects}
						isTextEditing={isTextEditing}
						selectionDragKind={selectionDragKind}
					/>
				</svg>
			</CanvasRegistriesContext.Provider>,
		);
	});
	return container;
};

beforeEach(() => {
	vi.mocked(readAllowedSelectionTransforms).mockClear();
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

	it("asks nothing while the selection is moved, the frame being hidden", () => {
		const drawn = render({ selectionDragKind: "move" });

		expect(drawn.querySelector("svg")?.childElementCount).toBe(0);
		expect(readAllowedSelectionTransforms).not.toHaveBeenCalled();
	});

	it("asks nothing while a text edit is open", () => {
		render({ isTextEditing: true });

		expect(readAllowedSelectionTransforms).not.toHaveBeenCalled();
	});
});
