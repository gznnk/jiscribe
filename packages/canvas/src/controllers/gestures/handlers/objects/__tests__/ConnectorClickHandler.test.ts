import {
	CONNECTOR_LABEL_DEFAULTS,
	type ConnectorLabel,
	CONNECTOR_LABEL_TEXT_SLOT_ID,
} from "@jiscribe/doc/model/objects/connector/ConnectorDoc";
import type { Point } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import { LINE_HIT_STROKE_WIDTH } from "../../../../../rendering/objects/utils/hitStrokeWidth";
import { textSlotPart } from "../../../../../rendering/objects/utils/partAddress";
import { connectorLabelToState } from "../../../../../states/objects/connector/ConnectorMapper";
import { type ConnectorState } from "../../../../../states/objects/connector/ConnectorState";
import { outlinedPlugin } from "../../../../__tests__/support/outlinedPlugin";
import type { CanvasControllerState } from "../../../../CanvasTypes";
import { createCanvasRegistries } from "../../../../registries/createCanvasRegistries";
import { connectorLabelPartSelection } from "../../../../selection/__tests__/support/connectorLabelPartSelection";
import { selectionOf } from "../../../../selection/__tests__/support/selectionOf";
import { vertexPartSelection } from "../../../../selection/__tests__/support/vertexPartSelection";
import { reconcileSelection } from "../../../../selection/writers/reconcileSelection";
import { readTextEditDraft } from "../../../../utils/readTextEditDraft";
import type { CanvasEvent } from "../../../registry/GestureHandlerTypes";
import { SNAP_THRESHOLD_PX } from "../../utils/snap/findSnap";
import { ConnectorClickHandler } from "../ConnectorClickHandler";
import { ConnectorEventHandler } from "../ConnectorEventHandler";

const registries = createCanvasRegistries({ plugins: [outlinedPlugin] });

/** Endpoints reference absent objects, so the path never resolves (placement stays out of it). */
const makeConnector = (id: string, labelText: string): ConnectorState =>
	({
		id,
		type: "connector",
		source: { owner: { id: "a" }, anchor: { kind: "center" } },
		target: { owner: { id: "b" }, anchor: { kind: "center" } },
		...connectorLabelToState({ text: labelText }),
	}) as unknown as ConnectorState;

/** State with two connectors and no active edit session. */
const makeState = (labelText: string): CanvasControllerState =>
	({
		objects: {
			c1: makeConnector("c1", labelText),
			c2: makeConnector("c2", "other"),
		},
		rootIds: ["c1", "c2"],
		selection: selectionOf([]),
		multiSelectGroup: null,
		mode: { kind: "normal" },
		commitVersion: 5,
		drag: null,
		contextMenuPosition: { x: 1, y: 1 },
		viewport: { minX: 0, minY: 0, width: 800, height: 600, zoom: 1 },
	}) as unknown as CanvasControllerState;

/** State while editing `editingId`'s label, with a pending (uncommitted) `pendingText`. */
const makeEditState = (
	editingId: string,
	labelText: string,
	pendingText: string,
): CanvasControllerState =>
	({
		...makeState(labelText),
		selection: selectionOf([editingId], connectorLabelPartSelection()),
		mode: {
			kind: "textEdit",
			draft: { text: pendingText },
		},
	}) as unknown as CanvasControllerState;

/** The address the label box carries, and no action (ConnectorLabel); the line carries none. */
const LABEL_BOX_PART = textSlotPart(CONNECTOR_LABEL_TEXT_SLOT_ID);

const makeEvent = (
	type: "pressed" | "click" | "doubleClick",
	targetId: string,
	targetPart?: string,
	last: Point = { x: 0, y: 0 },
	pointerType?: string,
): CanvasEvent =>
	({
		type,
		targetKind: "connector",
		targetId,
		targetPart,
		start: last,
		last,
		button: 0,
		pointerType,
		mods: { shift: false, alt: false, ctrl: false, meta: false },
	}) as unknown as CanvasEvent;

const labelText = (state: CanvasControllerState, id: string) =>
	(state.objects[id] as ConnectorState).text.label.text;

/**
 * The placement the label editing session carries for a label being created
 * (its slot fields written alongside the text), a key left out read as its default; undefined
 * when it carries none.
 */
const pendingPlacement = (state: CanvasControllerState) => {
	const slotFields = readTextEditDraft(state)?.slotFieldsAlongsideText as
		Pick<ConnectorLabel, "position" | "offset"> | undefined;
	return slotFields === undefined
		? undefined
		: {
				position: slotFields.position ?? CONNECTOR_LABEL_DEFAULTS.position,
				offset: slotFields.offset ?? CONNECTOR_LABEL_DEFAULTS.offset,
			};
};

describe("ConnectorClickHandler - double click edit target", () => {
	it("with a committed label, a double click on the bare line selects without opening the editor", () => {
		const next = ConnectorClickHandler.handle(
			makeState("Yes"),
			makeEvent("doubleClick", "c1"),
			registries,
		);
		expect(readTextEditDraft(next)).toBeNull();
		expect(next.selection.objectIds).toEqual(["c1"]);
	});

	it("with a committed label, a double click on the label box opens the editor prefilled", () => {
		const next = ConnectorClickHandler.handle(
			makeState("Yes"),
			makeEvent("doubleClick", "c1", LABEL_BOX_PART),
			registries,
		);
		expect(readTextEditDraft(next)).toEqual({
			text: "Yes",
		});
		expect(next.selection.objectIds).toEqual(["c1"]);
	});

	it("without a label, a double click anywhere on the line opens the editor empty", () => {
		const next = ConnectorClickHandler.handle(
			makeState(""),
			makeEvent("doubleClick", "c1"),
			registries,
		);
		expect(readTextEditDraft(next)).toEqual({
			text: "",
		});
		expect(next.selection.objectIds).toEqual(["c1"]);
	});
});

describe("ConnectorClickHandler - placement of the label being created", () => {
	/**
	 * A straight connector between two free endpoints, so the resolved path is
	 * exactly (0,0)-(200,0) with no owner geometry involved.
	 */
	const freeConnector = (label?: ConnectorLabel): ConnectorState =>
		({
			id: "c1",
			type: "connector",
			points: [],
			source: { anchor: { kind: "free", point: { x: 0, y: 0 } } },
			target: { anchor: { kind: "free", point: { x: 200, y: 0 } } },
			routing: "straight",
			...connectorLabelToState(label),
		}) as unknown as ConnectorState;

	const stateWith = (label?: ConnectorLabel): CanvasControllerState =>
		({
			...makeState(""),
			objects: { c1: freeConnector(label) },
		}) as unknown as CanvasControllerState;

	const dblclickAt = (
		state: CanvasControllerState,
		last: Point,
		targetPart?: string,
	) =>
		ConnectorClickHandler.handle(
			state,
			makeEvent("doubleClick", "c1", targetPart, last),
			registries,
		);

	it("projects the clicked point onto the path", () => {
		const next = dblclickAt(stateWith(), { x: 150, y: 0 });
		expect(readTextEditDraft(next)).toEqual({
			text: "",
			slotFieldsAlongsideText: { position: 0.75 },
		});
	});

	it("snaps a click beside the line onto it, as the label drag does", () => {
		const next = dblclickAt(stateWith(), { x: 150, y: SNAP_THRESHOLD_PX - 2 });
		expect(pendingPlacement(next)).toEqual({
			position: 0.75,
			offset: 0,
		});
	});

	it("keeps an offset that reaches the threshold, beyond the reach of a real click on the hit band", () => {
		const next = dblclickAt(stateWith(), { x: 150, y: SNAP_THRESHOLD_PX });
		expect(pendingPlacement(next)).toEqual({
			position: 0.75,
			offset: SNAP_THRESHOLD_PX,
		});
	});

	it("snaps a click anywhere in the hit band even when the zoom shrinks the threshold", () => {
		// zoom 2 puts the zoom-scaled threshold (4) inside the hit band's half
		// width (6), which would otherwise leave the label floating off the line.
		const zoomed = {
			...stateWith(),
			viewport: { ...stateWith().viewport, zoom: 2 },
		} as CanvasControllerState;
		const next = dblclickAt(zoomed, {
			x: 150,
			y: LINE_HIT_STROKE_WIDTH / 2 - 0.5,
		});
		expect(pendingPlacement(next)).toEqual({ position: 0.75, offset: 0 });
	});

	it("measures the position along the same path the rendering resolves", () => {
		// An outline shape 200x100 centered on the origin (support/outlinedPlugin):
		// its registered outline puts the center-anchored endpoint at (0, 25), while
		// the bounding-box fallback would put it at (0, 50) and read the click as
		// position 0.5.
		const outlined = {
			id: "ol1",
			type: "outlined",
			features: { type: "outlined", geometry: "rect" },
			cx: 0,
			cy: 0,
			width: 200,
			height: 100,
			rotation: 0,
			scaleX: 1,
			scaleY: 1,
		};
		const attached = {
			...freeConnector(),
			source: { owner: { id: "ol1" }, anchor: { kind: "center" } },
			target: { anchor: { kind: "free", point: { x: 0, y: 500 } } },
		};
		const state = {
			...makeState(""),
			objects: { ol1: outlined, c1: attached },
		} as unknown as CanvasControllerState;

		const next = dblclickAt(state, { x: 0, y: 275 });

		// Rounded as the document stores it (applyLabelPlacement).
		expect(pendingPlacement(next)?.position).toBeCloseTo(250 / 475, 4);
	});

	it("writes nothing to the connector until the edit is committed", () => {
		const state = stateWith();
		const next = dblclickAt(state, { x: 150, y: 0 });
		expect(next.objects).toBe(state.objects);
	});

	it("places a label emptied in an external document at the click, its stored placement dropped on load", () => {
		const next = dblclickAt(
			stateWith({ text: "", position: 0.2, offset: 30, fill: "#dc2626" }),
			{ x: 150, y: 0 },
		);
		expect(pendingPlacement(next)).toEqual({ position: 0.75, offset: 0 });
	});

	it("carries no placement when an existing label is edited from its box", () => {
		const next = dblclickAt(
			stateWith({ text: "Yes" }),
			{ x: 150, y: 0 },
			LABEL_BOX_PART,
		);
		expect(readTextEditDraft(next)).toEqual({
			text: "Yes",
		});
		expect(pendingPlacement(next)).toBeUndefined();
	});
});

describe("ConnectorClickHandler (through ConnectorEventHandler) - clicks while editing commit", () => {
	it("a pressed on the edited connector's line commits the pending label (the label box itself is covered by the editor overlay)", () => {
		const next = ConnectorEventHandler.handle(
			makeEditState("c1", "old", "new"),
			makeEvent("pressed", "c1"),
			registries,
		);
		expect(labelText(next, "c1")).toBe("new");
		expect(readTextEditDraft(next)).toBeNull();
		expect(next.commitVersion).toBe(6);
	});

	it("a double click on the edited connector's line commits once and does not re-open the editor", () => {
		const afterPressed = ConnectorEventHandler.handle(
			makeEditState("c1", "old", "new"),
			makeEvent("pressed", "c1"),
			registries,
		);
		const afterDouble = ConnectorEventHandler.handle(
			afterPressed,
			makeEvent("doubleClick", "c1"),
			registries,
		);
		// Exactly one commit (from the pressed); the committed label now exists,
		// so the line double click only selects.
		expect(labelText(afterDouble, "c1")).toBe("new");
		expect(readTextEditDraft(afterDouble)).toBeNull();
		expect(afterDouble.commitVersion).toBe(6);
		expect(afterDouble.selection.objectIds).toEqual(["c1"]);
	});

	it("a pressed on a different connector commits the pending edit", () => {
		const next = ConnectorEventHandler.handle(
			makeEditState("c1", "old", "new"),
			makeEvent("pressed", "c2"),
			registries,
		);
		// The edit is committed to c1 and the session is cleared.
		expect(labelText(next, "c1")).toBe("new");
		expect(readTextEditDraft(next)).toBeNull();
		expect(next.commitVersion).toBe(6);
	});
});

describe("ConnectorClickHandler - picking the label", () => {
	it("a click on the label box selects the connector and picks its label", () => {
		const next = ConnectorClickHandler.handle(
			makeState("Yes"),
			makeEvent("click", "c1", LABEL_BOX_PART),
			registries,
		);
		expect(next.selection).toEqual(
			selectionOf(["c1"], connectorLabelPartSelection()),
		);
	});

	it("a click on the line selects the connector with nothing picked", () => {
		const next = ConnectorClickHandler.handle(
			makeState("Yes"),
			makeEvent("click", "c1"),
			registries,
		);
		expect(next.selection).toEqual(selectionOf(["c1"]));
	});

	it("a click on the line of the connector whose label is picked steps back to the connector", () => {
		const state = {
			...makeState("Yes"),
			selection: selectionOf(["c1"], connectorLabelPartSelection()),
			objectMenuOpenId: "style",
		} as unknown as CanvasControllerState;
		const next = ConnectorClickHandler.handle(
			state,
			makeEvent("click", "c1"),
			registries,
		);
		expect(next.selection).toEqual(selectionOf(["c1"]));
		expect(next.objectMenuOpenId).toBeNull();
	});
});

describe("ConnectorClickHandler - clears stale UI state on selection change", () => {
	const staleUiState = (): CanvasControllerState =>
		({
			...makeState("Yes"),
			selection: selectionOf(["c2"], vertexPartSelection(0)),
			objectMenuOpenId: "style",
			stencilLibraryOpenCategory: "flowchart",
		}) as unknown as CanvasControllerState;

	it("a click selecting a connector closes the menus and drops the vertex selection", () => {
		const next = ConnectorClickHandler.handle(
			staleUiState(),
			makeEvent("click", "c1"),
			registries,
		);
		expect(next.selection.objectIds).toEqual(["c1"]);
		// The part selection is the reducer's to drop, which it does for every
		// gesture result (reconcileSelection).
		expect(
			reconcileSelection(next, registries.objectPartKind).selection.part,
		).toBeNull();
		expect(next.objectMenuOpenId).toBeNull();
		expect(next.stencilLibraryOpenCategory).toBeNull();
	});

	it("a double click selecting a connector also clears them", () => {
		const next = ConnectorClickHandler.handle(
			staleUiState(),
			makeEvent("doubleClick", "c1"),
			registries,
		);
		expect(next.selection.objectIds).toEqual(["c1"]);
		expect(
			reconcileSelection(next, registries.objectPartKind).selection.part,
		).toBeNull();
		expect(next.objectMenuOpenId).toBeNull();
		expect(next.stencilLibraryOpenCategory).toBeNull();
	});
});

describe("ConnectorClickHandler (through ConnectorEventHandler) - touch press defers the pending label commit", () => {
	it("a touch pressed on another connector keeps the edit session (the press may still become a pinch)", () => {
		const state = makeEditState("c1", "Yes", "pending");
		const next = ConnectorEventHandler.handle(
			state,
			makeEvent("pressed", "c2", undefined, { x: 0, y: 0 }, "touch"),
			registries,
		);
		expect(readTextEditDraft(next)).toBe(readTextEditDraft(state));
		expect(labelText(next, "c1")).toBe("Yes");
		// The context-menu close on pressed is deliberately not deferred.
		expect(next.contextMenuPosition).toBeNull();
	});

	it("the touch tap that resolves (click) commits the pending label", () => {
		const afterPressed = ConnectorEventHandler.handle(
			makeEditState("c1", "Yes", "pending"),
			makeEvent("pressed", "c2", undefined, { x: 0, y: 0 }, "touch"),
			registries,
		);
		const next = ConnectorEventHandler.handle(
			afterPressed,
			makeEvent("click", "c2", undefined, { x: 0, y: 0 }, "touch"),
			registries,
		);
		expect(labelText(next, "c1")).toBe("pending");
		expect(readTextEditDraft(next)).toBeNull();
	});
});
