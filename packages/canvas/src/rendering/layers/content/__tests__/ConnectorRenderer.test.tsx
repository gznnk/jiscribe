// @vitest-environment jsdom

import type { ArrowType } from "@jiscribe/doc";
import { ARROW_SIZE } from "@jiscribe/doc";
import type { Point } from "@jiscribe/geometry";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { connectorLabelToState } from "../../../../states/objects/connector/ConnectorMapper";
import type { ConnectorState } from "../../../../states/objects/connector/ConnectorState";
import { isConnectorLabelForeignObject } from "../../../export/foreignObjectToSvgText";
import type * as CalcConnectorLabelAnchorModule from "../../../objects/connector/geometry/label/calcConnectorLabelAnchor";
import { calcConnectorLabelAnchor } from "../../../objects/connector/geometry/label/calcConnectorLabelAnchor";
import { resolveConnectorLabelBox } from "../../../objects/connector/geometry/label/connectorLabelLayout";
import { ConnectorRenderer } from "../ConnectorRenderer";

const anchorCalls = vi.hoisted(() => ({ count: 0 }));

vi.mock(
	"../../../objects/connector/geometry/label/calcConnectorLabelAnchor",
	async (importOriginal) => {
		const actual =
			await importOriginal<typeof CalcConnectorLabelAnchorModule>();
		return {
			...actual,
			calcConnectorLabelAnchor: (
				...args: Parameters<typeof actual.calcConnectorLabelAnchor>
			) => {
				anchorCalls.count += 1;
				return actual.calcConnectorLabelAnchor(...args);
			},
		};
	},
);

// Without this React treats every `act` below as unsupported and warns, the
// flushes being correct all the same.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | null = null;

afterEach(() => {
	act(() => root?.unmount());
	root = null;
});

/** A free-ended connector from (0,0) to (100,0), its end head pointing along +x. */
const connectorWith = (
	fields: Partial<ConnectorState> & { endArrow: ArrowType },
): ConnectorState =>
	({
		id: "line",
		type: "connector",
		source: { anchor: { kind: "free", point: { x: 0, y: 0 } } },
		target: { anchor: { kind: "free", point: { x: 100, y: 0 } } },
		points: [],
		routing: "straight",
		strokeWidth: 2,
		...connectorLabelToState(undefined),
		...fields,
	}) as ConnectorState;

/** Renders the connector through ConnectorRenderer, the path the canvas draws it by. */
const renderConnector = (
	connectorState: ConnectorState,
	isLabelEditing?: boolean,
): HTMLElement => {
	const container = document.createElement("div");
	root = createRoot(container);
	act(() =>
		root?.render(
			<svg>
				<ConnectorRenderer
					connectorState={connectorState}
					sourceObj={null}
					targetObj={null}
					isLabelEditing={isLabelEditing}
				/>
			</svg>,
		),
	);
	return container;
};

/** The `a` term of the head's `matrix(...)`: its scale, the head pointing along +x. */
const headScaleOf = (head: Element): number =>
	Number(/matrix\(([^,]+),/.exec(head.getAttribute("transform") ?? "")?.[1]);

/** The drawn line, as opposed to the hit area and the heads, which carry `data-kind`. */
const drawnLineOf = (container: HTMLElement): Element | undefined =>
	[...container.querySelectorAll("polyline")].find(
		(polyline) => !polyline.hasAttribute("data-kind"),
	);

describe("ConnectorRenderer arrowheads", () => {
	it("scales the head by strokeWidth × arrowScale and stops the line at its scaled base", () => {
		const container = renderConnector(
			connectorWith({ endArrow: "HollowTriangle", arrowScale: 3 }),
		);

		const head = container.querySelector('polygon[data-kind="connector"]');
		expect(head).not.toBeNull();
		expect(headScaleOf(head as Element)).toBe(6);
		expect(drawnLineOf(container)?.getAttribute("points")).toBe(
			`0,0 ${100 - ARROW_SIZE * 6},0`,
		);
	});

	it("keeps a hollow head's outline at the stroke width from arrowScale 0.5 up: 1 / arrowScale in its local units", () => {
		const container = renderConnector(
			connectorWith({ endArrow: "HollowTriangle", arrowScale: 4 }),
		);

		const head = container.querySelector('polygon[data-kind="connector"]');
		expect(head?.getAttribute("stroke-width")).toBe("0.25");
	});

	it("keeps every stroke of a line-drawn mark at the stroke width", () => {
		const container = renderConnector(
			connectorWith({ endArrow: "CrowFootZeroMany", arrowScale: 2 }),
		);

		const strokes = container.querySelectorAll(
			'g[data-kind="connector"] path, g[data-kind="connector"] circle',
		);
		expect(strokes).toHaveLength(2);
		for (const stroke of strokes) {
			expect(stroke.getAttribute("stroke-width")).toBe("0.5");
		}
	});

	it("thins the outline with a head scaled below 0.5: 1 / 0.5 in its local units", () => {
		const container = renderConnector(
			connectorWith({ endArrow: "HollowTriangle", arrowScale: 0.3 }),
		);

		const head = container.querySelector('polygon[data-kind="connector"]');
		expect(head?.getAttribute("stroke-width")).toBe("2");
		// The line still stops at the scaled base: 9 × 2 × 0.3 short of the tip.
		expect(drawnLineOf(container)?.getAttribute("points")).toBe(
			`0,0 ${100 - ARROW_SIZE * 2 * 0.3},0`,
		);
	});

	it("stops the line one stroke width short of an OpenArrow thinned below 0.5, and runs it to the tip at 1", () => {
		const thinned = renderConnector(
			connectorWith({ endArrow: "OpenArrow", arrowScale: 0.3 }),
		);
		const thinnedEnd = Number(
			drawnLineOf(thinned)
				?.getAttribute("points")
				?.split(" ")[1]
				?.split(",")[0],
		);
		expect(thinnedEnd).toBeCloseTo(100 - 2, 9);
		act(() => root?.unmount());

		const plain = renderConnector(
			connectorWith({ endArrow: "OpenArrow", arrowScale: 1 }),
		);
		expect(drawnLineOf(plain)?.getAttribute("points")).toBe("0,0 100,0");
	});

	it("fills the wedge from the line's end to a thinned OpenArrow's tip in the line's color, and none at 1", () => {
		const thinned = renderConnector(
			connectorWith({
				endArrow: "OpenArrow",
				arrowScale: 0.3,
				stroke: "#123456",
			}),
		);
		const wedge = thinned.querySelector('g[data-kind="connector"] polygon');
		// Local units: one stroke width back (1 / 0.3), half a stroke width wide (0.5 / 0.3).
		const corners = (wedge?.getAttribute("points") ?? "")
			.split(" ")
			.map((corner) => corner.split(",").map(Number));
		expect(corners[0]).toEqual([0, 0]);
		expect(corners[1][0]).toBeCloseTo(-1 / 0.3, 9);
		expect(corners[1][1]).toBeCloseTo(-0.5 / 0.3, 9);
		expect(corners[4][0]).toBeCloseTo(-1 / 0.3, 9);
		expect(corners[4][1]).toBeCloseTo(0.5 / 0.3, 9);
		expect(getComputedStyle(wedge as Element).fill).toBe("rgb(18, 52, 86)");
		act(() => root?.unmount());

		const plain = renderConnector(
			connectorWith({ endArrow: "OpenArrow", arrowScale: 1 }),
		);
		expect(plain.querySelector('[data-kind="connector"] polygon')).toBeNull();
		expect(plain.querySelector('polygon[data-kind="connector"]')).toBeNull();
	});

	it("stops the line short of a thinned OpenArrow at the start, and fills its wedge", () => {
		const container = renderConnector(
			connectorWith({
				startArrow: "OpenArrow",
				endArrow: "None",
				arrowScale: 0.3,
			}),
		);

		const lineStart = Number(
			drawnLineOf(container)
				?.getAttribute("points")
				?.split(" ")[0]
				?.split(",")[0],
		);
		expect(lineStart).toBeCloseTo(2, 9);
		expect(
			container.querySelector('g[data-kind="connector"] polygon'),
		).not.toBeNull();
	});

	it("draws an unset arrowScale at 1: the head as large as the stroke width alone makes it", () => {
		const container = renderConnector(
			connectorWith({ endArrow: "HollowTriangle" }),
		);

		const head = container.querySelector('polygon[data-kind="connector"]');
		expect(headScaleOf(head as Element)).toBe(2);
		expect(head?.getAttribute("stroke-width")).toBe("1");
	});
});

describe("ConnectorRenderer rounded corners", () => {
	// A bend at (100,100) on the way from (0,0) to (100,0), drawn as stored under straight.
	const bent = { points: [{ x: 100, y: 100 }] };

	it("draws the line of a straightRounded connector as a path rounding its corner", () => {
		const container = renderConnector(
			connectorWith({
				...bent,
				routing: "straightRounded",
				endArrow: "None",
				strokeDashType: "dashed",
				strokeOpacity: 0.5,
			}),
		);
		const line = container.querySelector("path:not([data-kind])");
		expect(line?.getAttribute("d")).toContain("Q 100,100");
		expect(drawnLineOf(container)).toBeUndefined();
		// The paint the polyline takes carries over: dash, width and opacity.
		expect(line?.getAttribute("stroke-dasharray")).toBeTruthy();
		expect(line?.getAttribute("stroke-width")).toBe("2");
		expect(getComputedStyle(line as Element).strokeOpacity).toBe("0.5");
		// The hit area keeps the sharp polyline.
		expect(
			container
				.querySelector('polyline[data-kind="connector"]')
				?.getAttribute("points"),
		).toBe("0,0 100,100 100,0");
	});

	it("draws the line of an orthogonalRounded connector as a path rounding its corners", () => {
		const container = renderConnector(
			connectorWith({
				points: [
					{ x: 0, y: 100 },
					{ x: 100, y: 100 },
				],
				routing: "orthogonalRounded",
				endArrow: "None",
			}),
		);
		const line = container.querySelector("path:not([data-kind])");
		expect(line?.getAttribute("d")).toMatch(/Q .* Q /);
		expect(drawnLineOf(container)).toBeUndefined();
	});

	it.each(["straight", "orthogonal", undefined] as const)(
		"keeps the polyline for routing %s",
		(routing) => {
			const container = renderConnector(
				connectorWith({ ...bent, routing, endArrow: "None" }),
			);
			expect(drawnLineOf(container)).toBeDefined();
			expect(container.querySelector("path:not([data-kind])")).toBeNull();
		},
	);
});

describe("ConnectorRenderer curved", () => {
	// One vertex at (50,100) between free ends at (0,0) and (100,0).
	const arched = { points: [{ x: 50, y: 100 }], routing: "curved" as const };

	/** The hit area's points, which follow the drawn line. */
	const hitAreaPointsOf = (container: HTMLElement): Point[] =>
		(
			container
				.querySelector('polyline[data-kind="connector"]')
				?.getAttribute("points") ?? ""
		)
			.split(" ")
			.map((pair) => {
				const [x, y] = pair.split(",").map(Number);
				return { x, y };
			});

	/** Where the drawn curve stops: the last coordinate pair of its path. */
	const lineEndOf = (container: HTMLElement): Point => {
		const coordinates = (
			container.querySelector("path:not([data-kind])")?.getAttribute("d") ?? ""
		)
			.split(/[ ,]/)
			.filter((token) => token !== "" && !/[A-Z]/.test(token))
			.map(Number);
		return {
			x: coordinates[coordinates.length - 2],
			y: coordinates[coordinates.length - 1],
		};
	};

	it("draws the line as cubic Béziers through the vertex, the hit area following the curve", () => {
		const container = renderConnector(
			connectorWith({ ...arched, endArrow: "None" }),
		);
		const line = container.querySelector("path:not([data-kind])");
		expect(line?.getAttribute("d")).toMatch(/^M 0,0 C .* C .*100,0$/);
		expect(line?.getAttribute("d")).toContain("50,100");
		expect(drawnLineOf(container)).toBeUndefined();
		const hitAreaPoints = hitAreaPointsOf(container);
		// Both spans flattened, the shared vertex once: more than the 3 vertices.
		expect(hitAreaPoints.length).toBeGreaterThan(3);
		expect(hitAreaPoints).toContainEqual({ x: 50, y: 100 });
	});

	it("stops the curve at an arrowhead's base, measured along it", () => {
		const container = renderConnector(
			connectorWith({ ...arched, endArrow: "HollowTriangle" }),
		);
		const end = lineEndOf(container);
		const gap = Math.hypot(end.x - 100, end.y);
		// The cut lies ARROW_SIZE × 2 along the curve, so no further in a straight line; the
		// length is measured on the curve flattened, which runs a little short of it.
		expect(gap).toBeGreaterThan(ARROW_SIZE);
		expect(gap).toBeLessThanOrEqual(ARROW_SIZE * 2 * 1.01);
	});

	it("aims a head from the point its length back along the curve, not along the tangent at its tip", () => {
		// The curve drops to (90,40) and turns tightly up into the free end at (100,0).
		const hooked = {
			points: [{ x: 90, y: 40 }],
			routing: "curved" as const,
			strokeWidth: 4,
		};
		const container = renderConnector(
			connectorWith({ ...hooked, endArrow: "FilledTriangle" }),
		);
		const head = container.querySelector('polygon[data-kind="connector"]');
		const [a, b] = (
			/matrix\(([^)]+)\)/.exec(head?.getAttribute("transform") ?? "")?.[1] ?? ""
		)
			.split(",")
			.map(Number);
		const headRadians = Math.atan2(b, a);
		const hitAreaPoints = hitAreaPointsOf(container);
		const tip = hitAreaPoints[hitAreaPoints.length - 1];
		const beforeTip = hitAreaPoints[hitAreaPoints.length - 2];
		const tangentRadians = Math.atan2(tip.y - beforeTip.y, tip.x - beforeTip.x);
		const lineEnd = lineEndOf(container);
		const towardLineEndRadians = Math.atan2(
			tip.y - lineEnd.y,
			tip.x - lineEnd.x,
		);
		// The line stops at the head's base (FilledTriangle: inset = head length),
		// which is where the head is aimed from.
		expect(headRadians).toBeCloseTo(towardLineEndRadians, 6);
		expect(Math.abs(headRadians - tangentRadians)).toBeGreaterThan(0.05);
	});

	it("places the label along the curve rather than along its vertices", () => {
		const container = renderConnector(
			connectorWith({
				...arched,
				endArrow: "None",
				...connectorLabelToState({ text: "Yes", position: 0.25 }),
			}),
		);
		const foreignObject = container.querySelector("foreignObject") as Element;
		const { width, height } = resolveConnectorLabelBox({ text: "Yes" });
		const center = {
			x: Number(foreignObject.getAttribute("x")) + width / 2,
			y: Number(foreignObject.getAttribute("y")) + height / 2,
		};
		const onCurve = calcConnectorLabelAnchor(
			hitAreaPointsOf(container),
			0.25,
			0,
		) as Point;
		expect(center.x).toBeCloseTo(onCurve.x, 6);
		expect(center.y).toBeCloseTo(onCurve.y, 6);
		// A quarter of the way along the vertices is (25,50); the curve is elsewhere there.
		expect(Math.hypot(center.x - 25, center.y - 50)).toBeGreaterThan(1);
	});
});

describe("ConnectorRenderer label", () => {
	const labelledConnector = connectorWith({
		endArrow: "None",
		...connectorLabelToState({ text: "Yes", position: 0.5 }),
	});

	it("draws its own label, text and all, while none is open in the editor", () => {
		const container = renderConnector(labelledConnector);
		expect(container.querySelector("foreignObject")?.textContent).toBe("Yes");
	});

	it("marks the label's box by its text slot's address alone, which image export reads", () => {
		const foreignObject = renderConnector(labelledConnector).querySelector(
			"foreignObject",
		) as Element;
		expect(foreignObject.getAttribute("data-part")).toBe("textSlot:label");
		expect(foreignObject.getAttribute("data-action")).toBeNull();
		expect(isConnectorLabelForeignObject(foreignObject)).toBe(true);
	});

	it("draws an empty label's box only while it is open in the editor, as the draft graft hands it", () => {
		// The draft-grafted connector: empty text, the pending placement applied
		// (graftTextEditDraft), which no committed state holds.
		const draftConnector = connectorWith({
			endArrow: "None",
			text: { label: { text: "", position: 0.25 } },
		});
		expect(
			renderConnector(draftConnector).querySelector("foreignObject"),
		).toBeNull();
		act(() => root?.unmount());

		const container = renderConnector(draftConnector, true);

		const foreignObjects = container.querySelectorAll("foreignObject");
		expect(foreignObjects).toHaveLength(1);
		const [foreignObject] = foreignObjects;
		// 0.25 of the way along (0,0)-(100,0).
		const { width } = resolveConnectorLabelBox({ text: "" });
		expect(Number(foreignObject.getAttribute("x"))).toBeCloseTo(25 - width / 2);
		expect(Number(foreignObject.getAttribute("width"))).toBeCloseTo(width);
		expect(foreignObject.textContent).toBe("");
		expect(foreignObject.getAttribute("pointer-events")).toBe("none");
	});

	it("keeps the label's anchor across a slot rebuilt with the same placement, working it out again when the placement moves", () => {
		const container = renderConnector(labelledConnector);
		const rerender = (connectorState: ConnectorState) =>
			act(() =>
				root?.render(
					<svg>
						<ConnectorRenderer
							connectorState={connectorState}
							sourceObj={null}
							targetObj={null}
						/>
					</svg>,
				),
			);
		const slot = labelledConnector.text.label;
		const callsBefore = anchorCalls.count;

		rerender({
			...labelledConnector,
			text: { label: { ...slot, fill: "#ff0000" } },
		});
		expect(anchorCalls.count).toBe(callsBefore);

		rerender({
			...labelledConnector,
			text: { label: { ...slot, position: 0.25 } },
		});
		expect(anchorCalls.count).toBe(callsBefore + 1);
		expect(container.querySelector("foreignObject")?.textContent).toBe("Yes");
	});
});
