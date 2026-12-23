import type { CanvasDoc } from "@jiscribe/doc";
import type { PolyVertex } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import { createCommandState } from "./support/createCommandState";
import { runCommand } from "./support/dispatch";
import { twoRectsWithConnectorDoc } from "./support/fixtures";
import { readCopiedObjects } from "../../__tests__/support/readCopiedObjects";
import type { CanvasControllerState } from "../../CanvasTypes";
import { handlePaste } from "../../reducer/handlers/handlePaste";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import { selectionOf } from "../../selection/__tests__/support/selectionOf";
import { isClipboardData } from "../selection/ClipboardData";

const registries = createTestRegistries();

const curvedPolygonDoc = {
	version: 1,
	root: [
		{
			id: "polygon-1",
			type: "polygon",
			points: [
				{ x: 0, y: 0, handleOut: { x: 40, y: -30 } },
				{ x: 100, y: 0, handleIn: { x: 0, y: 0 } },
				{ x: 50, y: 80 },
			],
		},
	],
} as unknown as CanvasDoc;

const pointsOf = (state: CanvasControllerState, id: string): PolyVertex[] =>
	(state.objects[id] as unknown as { points: PolyVertex[] }).points;

/** Each vertex moved by the same delta, its handles as they were. */
const translated = (
	points: readonly PolyVertex[],
	deltaX: number,
	deltaY: number,
): PolyVertex[] =>
	points.map((point) => ({
		...point,
		x: point.x + deltaX,
		y: point.y + deltaY,
	}));

describe("a curved polygon keeps its handles through copy, paste and duplicate", () => {
	const state = createCommandState(curvedPolygonDoc, {
		selection: selectionOf(["polygon-1"]),
	});
	const sourcePoints = pointsOf(state, "polygon-1");

	it("the copy passes the paste-side validator, and the paste carries the handles", () => {
		const copied = runCommand(state, "copy");
		const clipboard = readCopiedObjects(copied);
		// The system clipboard carries JSON; a handle must survive that too.
		const fromSystemClipboard: unknown = JSON.parse(JSON.stringify(clipboard));
		expect(
			isClipboardData(
				fromSystemClipboard,
				registries.objectStateValidator,
				registries.objectMapper,
			),
		).toBe(true);

		const after = handlePaste(copied, clipboard, registries);
		const pastedId = after.rootIds[after.rootIds.length - 1];
		expect(pastedId).not.toBe("polygon-1");
		const pastedPoints = pointsOf(after, pastedId);
		const deltaX = pastedPoints[0].x - sourcePoints[0].x;
		const deltaY = pastedPoints[0].y - sourcePoints[0].y;
		expect(pastedPoints).toEqual(translated(sourcePoints, deltaX, deltaY));
	});

	it("a duplicate carries the handles", () => {
		const after = runCommand(state, "duplicate");
		const duplicatedId = after.rootIds[after.rootIds.length - 1];
		expect(duplicatedId).not.toBe("polygon-1");
		const duplicatedPoints = pointsOf(after, duplicatedId);
		const deltaX = duplicatedPoints[0].x - sourcePoints[0].x;
		const deltaY = duplicatedPoints[0].y - sourcePoints[0].y;
		expect(duplicatedPoints).toEqual(translated(sourcePoints, deltaX, deltaY));
	});

	it("a pasted connector whose waypoint holds a handle is refused", () => {
		const copied = runCommand(
			createCommandState(twoRectsWithConnectorDoc, {
				selection: selectionOf(["rect-1", "rect-2"]),
			}),
			"copy",
		);
		const withWaypoint = (waypoint: object): unknown => {
			const clipboard = JSON.parse(
				JSON.stringify(readCopiedObjects(copied)),
			) as { objects: Record<string, { points: object[] }> };
			clipboard.objects["conn-1"].points = [waypoint];
			return clipboard;
		};
		const isValid = (value: unknown): boolean =>
			isClipboardData(
				value,
				registries.objectStateValidator,
				registries.objectMapper,
			);

		expect(isValid(withWaypoint({ x: 50, y: 10 }))).toBe(true);
		expect(
			isValid(withWaypoint({ x: 50, y: 10, handleIn: { x: 5, y: 5 } })),
		).toBe(false);
	});
});
