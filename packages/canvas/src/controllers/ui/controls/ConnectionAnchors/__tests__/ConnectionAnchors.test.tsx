// @vitest-environment jsdom

import type { ExtraConnectPoint } from "@jiscribe/doc";
import type { TransformedFrame } from "@jiscribe/geometry";
import { act, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";

import type { ConnectionAnchors as ResolvedConnectionAnchors } from "../../../../../rendering/objects/registry/ObjectConnectionAnchorsRegistry";
import { ConnectionAnchors } from "../ConnectionAnchors";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

/** An unrotated, unscaled frame (center 100,100 / width 40 / height 20). */
const frame: TransformedFrame = {
	cx: 100,
	cy: 100,
	width: 40,
	height: 20,
	rotation: 0,
	scaleX: 1,
	scaleY: 1,
};

const tip: ExtraConnectPoint = {
	id: "tip",
	point: { x: 10, y: 10 },
	direction: { x: 0, y: 1 },
};

/** Renders the source dots and returns the `data-action` of each, in order. */
const renderAnchorActions = (
	connectionAnchors: ResolvedConnectionAnchors | null,
): string[] => {
	const container = document.createElement("div");
	const root = createRoot(container);
	act(() =>
		root.render(
			<svg>
				<ConnectionAnchors
					objectId="r1"
					frame={frame}
					geometry="rect"
					extraConnectPoints={[tip]}
					connectionAnchors={connectionAnchors}
				/>
			</svg>,
		),
	);
	const anchorActions = Array.from(container.querySelectorAll("circle")).map(
		(circle) => circle.getAttribute("data-action") ?? "",
	);
	act(() => root.unmount());
	return anchorActions;
};

describe("ConnectionAnchors", () => {
	it("offers the four edge anchors and the declared ones when nothing is hidden", () => {
		expect(renderAnchorActions(null)).toEqual([
			"anchor:topCenter",
			"anchor:rightCenter",
			"anchor:bottomCenter",
			"anchor:leftCenter",
			"anchor:tip",
		]);
	});

	it("draws no dot for a hidden edge or extra anchor", () => {
		expect(
			renderAnchorActions({
				topCenter: { hidden: true },
				bottomCenter: { hidden: true },
				tip: { hidden: true },
			}),
		).toEqual(["anchor:rightCenter", "anchor:leftCenter"]);
	});

	/** The centre of each dot, by anchor id. */
	const renderAnchorPoints = (
		zoom: number,
		borderOutset: number,
		shapeProps: Pick<
			ComponentProps<typeof ConnectionAnchors>,
			"geometry" | "anchorRegion"
		> = { geometry: "rect" },
	) => {
		const container = document.createElement("div");
		const root = createRoot(container);
		act(() =>
			root.render(
				<svg>
					<ConnectionAnchors
						objectId="r1"
						frame={frame}
						{...shapeProps}
						extraConnectPoints={[tip]}
						connectionAnchors={{ topCenter: { offset: 40 } }}
						borderOutset={borderOutset}
						zoom={zoom}
					/>
				</svg>,
			),
		);
		const points = Object.fromEntries(
			Array.from(container.querySelectorAll("circle")).map((circle) => [
				(circle.getAttribute("data-action") ?? "").replace("anchor:", ""),
				[Number(circle.getAttribute("cx")), Number(circle.getAttribute("cy"))],
			]),
		);
		act(() => root.unmount());
		return points;
	};

	it("stands every dot off the border's outer side, on screen at any zoom", () => {
		// The frame's edges: left 80, right 120, top 90, bottom 110.
		expect(renderAnchorPoints(1, 5)).toEqual({
			topCenter: [100, 90 - 5 - 40],
			rightCenter: [120 + 5 + 20, 100],
			bottomCenter: [100, 110 + 5 + 20],
			leftCenter: [80 - 5 - 20, 100],
			tip: [110, 110 + 5 + 20],
		});
		expect(renderAnchorPoints(2, 5)).toEqual({
			topCenter: [100, 90 - 5 - 20],
			rightCenter: [120 + 5 + 10, 100],
			bottomCenter: [100, 110 + 5 + 10],
			leftCenter: [80 - 5 - 10, 100],
			tip: [110, 110 + 5 + 10],
		});
	});

	it("stands an ellipse's dot off its arc, not off its box", () => {
		// rx 20 / ry 10: the band centers the top dot at local x = 12, where the arc
		// sits at y = -8 and the box's top edge at -10.
		const { topCenter } = renderAnchorPoints(1, 0, {
			geometry: "ellipse",
			anchorRegion: { x: 4, y: -10, width: 16, height: 20 },
		});
		expect(topCenter[0]).toBeCloseTo(112);
		expect(topCenter[1]).toBeCloseTo(92 - 40);
	});

	it("keeps a dot whose entry only moves it", () => {
		expect(renderAnchorActions({ topCenter: { offset: 40 } })).toContain(
			"anchor:topCenter",
		);
	});
});
