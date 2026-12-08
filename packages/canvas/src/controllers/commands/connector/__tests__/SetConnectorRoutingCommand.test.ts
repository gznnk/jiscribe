import type { ConnectorRouting } from "@jiscribe/doc/model/objects/types/ConnectorRouting";
import type { Point } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import type { ConnectorState } from "../../../../states/objects/connector/ConnectorState";
import type { CanvasControllerState } from "../../../CanvasTypes";
import { createTestRegistries } from "../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../selection/__tests__/support/selectionOf";
import { vertexPartSelection } from "../../../selection/__tests__/support/vertexPartSelection";
import type { CanvasSelection } from "../../../selection/CanvasSelection";
import {
	SetRoutingCurvedCommand,
	SetRoutingOrthogonalCommand,
	SetRoutingOrthogonalRoundedCommand,
	SetRoutingStraightCommand,
	SetRoutingStraightRoundedCommand,
} from "../SetConnectorRoutingCommand";

const registries = createTestRegistries();

/**
 * By default both ends are free (not a self-loop). Passing owners makes the endpoints owned;
 * passing freePoints places the free endpoints (defaults: source (0,0), target (10,10)).
 */
const makeConnector = (
	id: string,
	routing: ConnectorRouting | undefined,
	points: Point[],
	owners?: { sourceId?: string; targetId?: string },
	freePoints?: { source?: Point; target?: Point },
): ConnectorState =>
	({
		id,
		type: "connector",
		routing,
		points,
		source: owners?.sourceId
			? {
					owner: { id: owners.sourceId },
					anchor: { kind: "center" },
				}
			: {
					anchor: {
						kind: "free",
						point: freePoints?.source ?? { x: 0, y: 0 },
					},
				},
		target: owners?.targetId
			? {
					owner: { id: owners.targetId },
					anchor: { kind: "center" },
				}
			: {
					anchor: {
						kind: "free",
						point: freePoints?.target ?? { x: 10, y: 10 },
					},
				},
	}) as unknown as ConnectorState;

const makeRect = (id: string): ObjectState =>
	({ id, type: "rect" }) as ObjectState;

const makeState = (params: {
	selection: CanvasSelection;
	objects: Record<string, ObjectState>;
}): CanvasControllerState =>
	({
		commitVersion: 0,
		...params,
	}) as unknown as CanvasControllerState;

describe("SetConnectorRoutingCommand", () => {
	describe("SetRoutingOrthogonalCommand", () => {
		it("keeps the route's vertices when switching to orthogonal (only ResetConnectorRoute drops them)", () => {
			const waypoints: Point[] = [{ x: 10, y: 20 }];
			const state = makeState({
				selection: selectionOf(["c1"], vertexPartSelection(0)),
				objects: { c1: makeConnector("c1", "straight", waypoints) },
			});

			const next = SetRoutingOrthogonalCommand.execute(state, registries);
			const conn = next.objects["c1"] as ConnectorState;

			expect(conn.routing).toBe("orthogonal");
			expect(conn.points).toBe(waypoints);
			// the per-vertex handles disappear under orthogonal, so the picked vertex is dropped
			expect(next.selection.part).toBeNull();
			expect(next.commitVersion).toBe(1);
		});
	});

	describe("SetRoutingStraightCommand", () => {
		it("switching to straight bakes the drawn path, not the stale stored vertices", () => {
			// Stored while the target sat at y=100; the target has since moved to y=120, so the
			// drawn path (alignVertexPath) ends at {50,120} while the stored list still says {50,100}.
			const staleVertices: Point[] = [
				{ x: 50, y: 0 },
				{ x: 50, y: 100 },
			];
			const state = makeState({
				selection: selectionOf(["c1"]),
				objects: {
					c1: makeConnector("c1", "orthogonal", staleVertices, undefined, {
						source: { x: 0, y: 0 },
						target: { x: 100, y: 120 },
					}),
				},
			});

			const next = SetRoutingStraightCommand.execute(state, registries);
			const conn = next.objects["c1"] as ConnectorState;

			expect(conn.routing).toBe("straight");
			expect(conn.points).toEqual([
				{ x: 50, y: 0 },
				{ x: 50, y: 120 },
			]);
			expect(next.commitVersion).toBe(1);
		});

		it("a connector with no vertices keeps none (straight draws the direct line)", () => {
			const emptyPoints: Point[] = [];
			const state = makeState({
				selection: selectionOf(["c1"]),
				objects: { c1: makeConnector("c1", "orthogonal", emptyPoints) },
			});

			const next = SetRoutingStraightCommand.execute(state, registries);
			const conn = next.objects["c1"] as ConnectorState;

			expect(conn.routing).toBe("straight");
			// the engine-routed corners are not baked either — empty stays empty
			expect(conn.points).toBe(emptyPoints);
		});
	});

	describe("when the effective routing does not change", () => {
		it("applying orthogonal to the default (routing omitted) is a no-op (writes no redundant value)", () => {
			const state = makeState({
				selection: selectionOf(["c1"]),
				objects: { c1: makeConnector("c1", undefined, []) },
			});

			const next = SetRoutingOrthogonalCommand.execute(state, registries);

			// same state reference (no history entry is created)
			expect(next).toBe(state);
			const conn = next.objects["c1"] as ConnectorState;
			expect(conn.routing).toBeUndefined();
		});

		it("re-applying straight to straight is a no-op", () => {
			const state = makeState({
				selection: selectionOf(["c1"]),
				objects: { c1: makeConnector("c1", "straight", [{ x: 1, y: 2 }]) },
			});
			expect(SetRoutingStraightCommand.execute(state, registries)).toBe(state);
		});
	});

	describe("the rounded routings", () => {
		const staleOrthogonalVertices: Point[] = [
			{ x: 50, y: 0 },
			{ x: 50, y: 100 },
		];
		const makeStaleState = (
			routing: ConnectorRouting | undefined,
		): CanvasControllerState =>
			makeState({
				selection: selectionOf(["c1"], vertexPartSelection(0)),
				objects: {
					c1: makeConnector("c1", routing, staleOrthogonalVertices, undefined, {
						source: { x: 0, y: 0 },
						target: { x: 100, y: 120 },
					}),
				},
			});

		it.each([
			{ command: SetRoutingStraightCommand, routing: "straight" },
			{ command: SetRoutingStraightRoundedCommand, routing: "straightRounded" },
			{ command: SetRoutingOrthogonalCommand, routing: "orthogonal" },
			{
				command: SetRoutingOrthogonalRoundedCommand,
				routing: "orthogonalRounded",
			},
			{ command: SetRoutingCurvedCommand, routing: "curved" },
		] as const)(
			"$command.id writes $routing explicitly",
			({ command, routing }) => {
				const other: ConnectorRouting =
					routing === "orthogonal" ? "orthogonalRounded" : "orthogonal";
				const state = makeState({
					selection: selectionOf(["c1"]),
					objects: { c1: makeConnector("c1", other, []) },
				});
				const next = command.execute(state, registries);
				expect((next.objects["c1"] as ConnectorState).routing).toBe(routing);
				expect(next.commitVersion).toBe(1);
			},
		);

		it("switching from orthogonal to straightRounded bakes the drawn path and drops the picked vertex", () => {
			const next = SetRoutingStraightRoundedCommand.execute(
				makeStaleState(undefined),
				registries,
			);
			const conn = next.objects["c1"] as ConnectorState;
			expect(conn.routing).toBe("straightRounded");
			expect(conn.points).toEqual([
				{ x: 50, y: 0 },
				{ x: 50, y: 120 },
			]);
			expect(next.selection.part).toBeNull();
		});

		it("switching from orthogonal to curved bakes the drawn path and drops the picked vertex", () => {
			const next = SetRoutingCurvedCommand.execute(
				makeStaleState(undefined),
				registries,
			);
			const conn = next.objects["c1"] as ConnectorState;
			expect(conn.routing).toBe("curved");
			expect(conn.points).toEqual([
				{ x: 50, y: 0 },
				{ x: 50, y: 120 },
			]);
			expect(next.selection.part).toBeNull();
		});

		it("switching from straight to curved writes only routing and keeps the picked vertex", () => {
			const state = makeStaleState("straight");
			const next = SetRoutingCurvedCommand.execute(state, registries);
			const conn = next.objects["c1"] as ConnectorState;
			expect(conn.routing).toBe("curved");
			expect(conn.points).toBe(staleOrthogonalVertices);
			expect(next.selection).toBe(state.selection);
		});

		it("switching from orthogonalRounded to straight bakes the drawn path too", () => {
			const next = SetRoutingStraightCommand.execute(
				makeStaleState("orthogonalRounded"),
				registries,
			);
			expect((next.objects["c1"] as ConnectorState).points).toEqual([
				{ x: 50, y: 0 },
				{ x: 50, y: 120 },
			]);
		});

		it.each([
			{ command: SetRoutingOrthogonalRoundedCommand, routing: undefined },
			{ command: SetRoutingOrthogonalCommand, routing: "orthogonalRounded" },
		] as const)(
			"$command.id from $routing writes only routing and keeps the picked vertex",
			({ command, routing: srcRouting }) => {
				const state = makeStaleState(srcRouting);
				const next = command.execute(state, registries);
				const conn = next.objects["c1"] as ConnectorState;
				expect(conn.points).toBe(staleOrthogonalVertices);
				expect(next.selection).toBe(state.selection);
			},
		);

		it.each([
			{ command: SetRoutingStraightRoundedCommand, routing: "straight" },
			{ command: SetRoutingStraightCommand, routing: "straightRounded" },
		] as const)(
			"$command.id from $routing writes only routing and keeps the picked vertex",
			({ command, routing: srcRouting }) => {
				const state = makeStaleState(srcRouting);
				const next = command.execute(state, registries);
				const conn = next.objects["c1"] as ConnectorState;
				expect(conn.points).toBe(staleOrthogonalVertices);
				expect(next.selection).toBe(state.selection);
			},
		);

		it("switching from straightRounded to orthogonal keeps the vertices and drops the picked one", () => {
			const state = makeStaleState("straightRounded");
			const next = SetRoutingOrthogonalCommand.execute(state, registries);
			const conn = next.objects["c1"] as ConnectorState;
			expect(conn.routing).toBe("orthogonal");
			expect(conn.points).toBe(staleOrthogonalVertices);
			expect(next.selection.part).toBeNull();
		});

		it.each([
			{ command: SetRoutingStraightRoundedCommand, routing: "straightRounded" },
			{
				command: SetRoutingOrthogonalRoundedCommand,
				routing: "orthogonalRounded",
			},
		] as const)(
			"re-applying $command.id to $routing is a no-op",
			({ command, routing }) => {
				const state = makeState({
					selection: selectionOf(["c1"]),
					objects: { c1: makeConnector("c1", routing, []) },
				});
				expect(command.execute(state, registries)).toBe(state);
			},
		);

		it("orthogonalRounded on the default (routing omitted) is not a no-op", () => {
			const state = makeState({
				selection: selectionOf(["c1"]),
				objects: { c1: makeConnector("c1", undefined, []) },
			});
			const next = SetRoutingOrthogonalRoundedCommand.execute(
				state,
				registries,
			);
			expect((next.objects["c1"] as ConnectorState).routing).toBe(
				"orthogonalRounded",
			);
		});
	});

	describe("canExecute", () => {
		it("is executable when a connector is selected", () => {
			const state = makeState({
				selection: selectionOf(["c1"]),
				objects: { c1: makeConnector("c1", undefined, []) },
			});
			expect(SetRoutingStraightCommand.canExecute(state, registries)).toBe(
				true,
			);
			expect(SetRoutingOrthogonalCommand.canExecute(state, registries)).toBe(
				true,
			);
		});

		it("is not executable when no connector is selected", () => {
			const state = makeState({
				selection: selectionOf([]),
				objects: { r1: makeRect("r1") },
			});
			expect(SetRoutingStraightCommand.canExecute(state, registries)).toBe(
				false,
			);
			expect(SetRoutingOrthogonalCommand.canExecute(state, registries)).toBe(
				false,
			);
		});

		it("self-loops cannot take either straight routing but can take both right-angled ones", () => {
			const state = makeState({
				selection: selectionOf(["c1"]),
				objects: {
					c1: makeConnector("c1", undefined, [], {
						sourceId: "r1",
						targetId: "r1",
					}),
				},
			});
			expect(SetRoutingStraightCommand.canExecute(state, registries)).toBe(
				false,
			);
			expect(SetRoutingOrthogonalCommand.canExecute(state, registries)).toBe(
				true,
			);
			expect(
				SetRoutingStraightRoundedCommand.canExecute(state, registries),
			).toBe(false);
			expect(
				SetRoutingOrthogonalRoundedCommand.canExecute(state, registries),
			).toBe(true);
			expect(SetRoutingCurvedCommand.canExecute(state, registries)).toBe(false);
		});

		it("curved is executable on a connector between two shapes", () => {
			const state = makeState({
				selection: selectionOf(["c1"]),
				objects: {
					c1: makeConnector("c1", undefined, [], {
						sourceId: "r1",
						targetId: "r2",
					}),
				},
			});
			expect(SetRoutingCurvedCommand.canExecute(state, registries)).toBe(true);
		});
	});
});
