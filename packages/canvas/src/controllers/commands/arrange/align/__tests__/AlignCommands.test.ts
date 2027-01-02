import type { CanvasDoc } from "@jiscribe/doc";
import type { BoundingBox } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import { deepFreezeState } from "../../../../__tests__/support/deepFreezeState";
import type { CanvasControllerState } from "../../../../CanvasTypes";
import { createCanvasReducer } from "../../../../reducer/canvasReducer";
import { createInitialControllerState } from "../../../../reducer/createInitialControllerState";
import type { CanvasRegistries } from "../../../../registries/CanvasRegistries";
import { createTestRegistries } from "../../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../../selection/__tests__/support/selectionOf";
import { createMultiSelectGroup } from "../../../../selection/readers/createMultiSelectGroup";
import { materializeObjects } from "../../../../utils/cowObjects";
import { calcObjectBoundingBox } from "../../../../utils/extent/calcObjectBoundingBox";
import { runCommand } from "../../../__tests__/support/dispatch";
import { twoRectsWithConnectorDoc } from "../../../__tests__/support/fixtures";
import {
	buildRegionDoc,
	layoutRegistries,
} from "../../layout/__tests__/support/layoutFixtures";
import { ALIGN_COMMAND_IDS, alignCommands } from "../AlignCommands";
import {
	DISTRIBUTE_COMMAND_IDS,
	distributeCommands,
} from "../DistributeCommands";

const registries = createTestRegistries();
const reducer = createCanvasReducer(registries);

const rectDoc = (
	id: string,
	x: number,
	y: number,
	width: number,
	height = width,
	rotation?: number,
): unknown => ({
	id,
	type: "rect",
	x,
	y,
	width,
	height,
	...(rotation === undefined ? {} : { rotation }),
});

const docOf = (...root: unknown[]): CanvasDoc =>
	({ version: 1, root }) as unknown as CanvasDoc;

/** A loaded state with `selectedIds` selected and the multi-select frame around them. */
const stateOf = (
	doc: CanvasDoc,
	selectedIds: readonly string[],
	stateRegistries: CanvasRegistries = registries,
): CanvasControllerState => {
	const state = createInitialControllerState(doc, stateRegistries);
	return deepFreezeState({
		...state,
		selection: selectionOf(selectedIds),
		multiSelectGroup: createMultiSelectGroup(
			selectedIds,
			state.objects,
			stateRegistries,
		),
	});
};

/** The result with its objects back in a plain Record, as the reducer leaves a command's. */
const flatten = (state: CanvasControllerState): CanvasControllerState => ({
	...state,
	objects: materializeObjects(state.objects),
});

/** The axis-aligned box an object occupies, as the commands measure it. */
const boxOf = (state: CanvasControllerState, id: string): BoundingBox => {
	const box = calcObjectBoundingBox(state.objects[id], state.objects);
	if (box === null) {
		throw new Error(`${id} has no extent`);
	}
	return box;
};

/** Three squares of different sizes, sharing no edge. */
const threeRectsDoc = docOf(
	rectDoc("a", 10, 50, 20),
	rectDoc("b", 40, 0, 60),
	rectDoc("c", 0, 80, 40),
);
const THREE_IDS = ["a", "b", "c"];

describe("align and distribute commands", () => {
	it("register in the arrange category with no shortcut", () => {
		for (const command of [...alignCommands, ...distributeCommands]) {
			expect(registries.command.get(command.id)).toBe(command);
			expect(command.category).toBe("arrange");
			expect(command.shortcuts).toBeUndefined();
		}
	});

	describe("align", () => {
		// The box around a, b, c spans x 0..100 and y 0..120.
		it.each([
			[ALIGN_COMMAND_IDS.left, "left", 0],
			[ALIGN_COMMAND_IDS.right, "right", 100],
			[ALIGN_COMMAND_IDS.top, "top", 0],
			[ALIGN_COMMAND_IDS.bottom, "bottom", 120],
		] as const)(
			"%s puts every %s edge on the outermost one",
			(id, edge, at) => {
				const state = stateOf(threeRectsDoc, THREE_IDS);

				const result = runCommand(state, id);

				for (const objectId of THREE_IDS) {
					expect(boxOf(result, objectId)[edge]).toBe(at);
				}
			},
		);

		it.each([
			[ALIGN_COMMAND_IDS.centerX, "left", "right", 50],
			[ALIGN_COMMAND_IDS.centerY, "top", "bottom", 60],
		] as const)(
			"%s puts every centre on the centre of the box around them",
			(id, minEdge, maxEdge, at) => {
				const state = stateOf(threeRectsDoc, THREE_IDS);

				const result = runCommand(state, id);

				for (const objectId of THREE_IDS) {
					const box = boxOf(result, objectId);
					expect((box[minEdge] + box[maxEdge]) / 2).toBe(at);
				}
			},
		);

		it("moves along one axis only", () => {
			const state = stateOf(threeRectsDoc, THREE_IDS);

			const left = runCommand(state, ALIGN_COMMAND_IDS.left);
			const top = runCommand(state, ALIGN_COMMAND_IDS.top);

			for (const objectId of THREE_IDS) {
				expect(boxOf(left, objectId).top).toBe(boxOf(state, objectId).top);
				expect(boxOf(top, objectId).left).toBe(boxOf(state, objectId).left);
			}
		});

		it("commits once and rebuilds the multi-select frame around where the objects went", () => {
			const state = stateOf(threeRectsDoc, THREE_IDS);

			const result = runCommand(state, ALIGN_COMMAND_IDS.left);

			expect(result.commitVersion).toBe(state.commitVersion + 1);
			expect(result.multiSelectGroup).toEqual(
				createMultiSelectGroup(THREE_IDS, result.objects, registries),
			);
			expect(result.multiSelectGroup).not.toEqual(state.multiSelectGroup);
		});

		it("returns the state itself when everything is aligned already", () => {
			const state = stateOf(
				docOf(rectDoc("a", 0, 0, 20), rectDoc("b", 0, 50, 40)),
				["a", "b"],
			);

			expect(runCommand(state, ALIGN_COMMAND_IDS.left)).toBe(state);
		});

		it("moves a group whole, measured by the box around its children", () => {
			// g1 spans x 0..140; r3 ends at 220.
			const doc = docOf(
				{
					id: "g1",
					type: "group",
					children: [rectDoc("r1", 0, 0, 40), rectDoc("r2", 100, 0, 40)],
				},
				rectDoc("r3", 200, 100, 20),
			);
			const state = stateOf(doc, ["g1", "r3"]);

			const result = runCommand(state, ALIGN_COMMAND_IDS.right);

			expect(boxOf(result, "g1").right).toBe(220);
			expect(boxOf(result, "r1").left).toBe(80);
			expect(boxOf(result, "r2").left).toBe(180);
			expect(boxOf(result, "r3")).toEqual(boxOf(state, "r3"));
		});

		it("aligns a rotated shape by the axis-aligned box it occupies", () => {
			// A 40 x 20 rect turned a quarter: it occupies x 110..130, y -10..30.
			const doc = docOf(
				rectDoc("rotated", 100, 0, 40, 20, 90),
				rectDoc("plain", 0, 50, 10),
			);
			const state = stateOf(doc, ["rotated", "plain"]);
			expect(boxOf(state, "rotated").left).toBeCloseTo(110);

			const result = runCommand(state, ALIGN_COMMAND_IDS.left);

			expect(boxOf(result, "rotated").left).toBeCloseTo(0);
			expect(boxOf(result, "rotated").right).toBeCloseTo(20);
		});

		it("leaves the state alone the second time round, a rotated shape included", () => {
			const doc = docOf(
				rectDoc("rotated", 100, 0, 40, 20, 30),
				rectDoc("plain", 0, 50, 10),
			);
			for (const id of Object.values(ALIGN_COMMAND_IDS)) {
				const once = flatten(
					runCommand(stateOf(doc, ["rotated", "plain"]), id),
				);

				expect(runCommand(once, id)).toBe(once);
			}
		});

		it("moves an object whose ancestor is selected only with that ancestor", () => {
			const doc = docOf(
				{
					id: "g1",
					type: "group",
					children: [rectDoc("r1", 0, 0, 40), rectDoc("r2", 100, 0, 40)],
				},
				rectDoc("r3", 200, 100, 20),
			);
			// The child comes after its group, so moving it on its own would overwrite
			// the group's move of it.
			const state = stateOf(doc, ["g1", "r1", "r3"]);

			const result = runCommand(state, ALIGN_COMMAND_IDS.right);

			// g1 and r1 move by the same 80, not r1 twice or onto r3's edge.
			expect(boxOf(result, "g1").right).toBe(220);
			expect(boxOf(result, "r1").left).toBe(80);
		});

		it("measures a group by its shapes, leaving out a connector bending past them", () => {
			// The connector between r1 and r2 runs up to y -100; the shapes span y 0..40.
			const doc = docOf(
				{
					id: "g1",
					type: "group",
					children: [
						rectDoc("r1", 0, 0, 40),
						rectDoc("r2", 100, 0, 40),
						{
							id: "conn-1",
							type: "connector",
							points: [
								{ x: 20, y: -100 },
								{ x: 120, y: -100 },
							],
							source: { owner: { id: "r1" }, anchor: { kind: "center" } },
							target: { owner: { id: "r2" }, anchor: { kind: "center" } },
						},
					],
				},
				rectDoc("r3", 200, 100, 20),
			);
			const state = stateOf(doc, ["g1", "r3"]);
			expect(boxOf(state, "g1").top).toBe(-100);

			const result = runCommand(state, ALIGN_COMMAND_IDS.top);

			expect(result.objects["r1"]).toBe(state.objects["r1"]);
			expect(boxOf(result, "r3").top).toBe(0);
		});

		it("leaves what lies inside a container shape where it is", () => {
			// region-1 spans x 0..600 holding rect-1 and rect-2; rect-3 ends at 920.
			const state = stateOf(
				buildRegionDoc(),
				["region-1", "rect-3"],
				layoutRegistries,
			);

			const result = runCommand(
				state,
				ALIGN_COMMAND_IDS.right,
				layoutRegistries,
			);

			expect(boxOf(result, "region-1").right).toBe(920);
			expect(result.objects["rect-1"]).toBe(state.objects["rect-1"]);
			expect(result.objects["rect-2"]).toBe(state.objects["rect-2"]);
		});

		it("is not offered for one object, a lone connector or during text editing", () => {
			const one = stateOf(threeRectsDoc, ["a"]);
			const connector = stateOf(twoRectsWithConnectorDoc, ["conn-1"]);
			const editing = deepFreezeState({
				...stateOf(threeRectsDoc, THREE_IDS),
				mode: { kind: "textEdit" as const, draft: { text: "" } },
			});

			for (const command of [...alignCommands, ...distributeCommands]) {
				expect(command.canExecute(one, registries)).toBe(false);
				expect(command.canExecute(connector, registries)).toBe(false);
				expect(command.canExecute(editing, registries)).toBe(false);
			}
			expect(
				alignCommands.every((command) =>
					command.canExecute(stateOf(threeRectsDoc, ["a", "b"]), registries),
				),
			).toBe(true);
		});
	});

	describe("distribute", () => {
		/** Ends at x 0..10 and 90..100; the middle one, 20 wide, at 15. */
		const rowDoc = docOf(
			rectDoc("left", 0, 0, 10),
			rectDoc("middle", 15, 40, 20),
			rectDoc("right", 90, 80, 10),
		);
		const ROW_IDS = ["left", "middle", "right"];

		it("spaces the objects between the first and the last evenly", () => {
			const state = stateOf(rowDoc, ROW_IDS);

			const result = runCommand(state, DISTRIBUTE_COMMAND_IDS.horizontal);

			// Gap (90 - 10 - 20) / 2 = 30: the middle one goes to 40..60.
			expect(boxOf(result, "middle").left).toBe(40);
			expect(boxOf(result, "middle").top).toBe(40);
			expect(result.objects["left"]).toBe(state.objects["left"]);
			expect(result.objects["right"]).toBe(state.objects["right"]);
			expect(result.commitVersion).toBe(state.commitVersion + 1);
		});

		it("orders the objects by their leading edge, not their centre", () => {
			// "narrow" starts inside "wide" (x 0..100) but centres before it, on 15.
			const state = stateOf(
				docOf(
					rectDoc("wide", 0, 0, 100),
					rectDoc("narrow", 10, 120, 10),
					rectDoc("end", 200, 0, 10),
				),
				["wide", "narrow", "end"],
			);

			const result = runCommand(state, DISTRIBUTE_COMMAND_IDS.horizontal);

			// wide, narrow, end: gap (210 - 120) / 2 = 45, so narrow goes to 145.
			expect(result.objects["wide"]).toBe(state.objects["wide"]);
			expect(boxOf(result, "narrow").left).toBe(145);
			expect(result.objects["end"]).toBe(state.objects["end"]);
		});

		it("spaces vertically along y", () => {
			const state = stateOf(rowDoc, ROW_IDS);

			const result = runCommand(state, DISTRIBUTE_COMMAND_IDS.vertical);

			// Ends at y 0..10 and 80..90, middle 20 tall: gap 25, top at 35.
			expect(boxOf(result, "middle").top).toBe(35);
			expect(boxOf(result, "middle").left).toBe(15);
		});

		it("needs three objects", () => {
			const state = stateOf(rowDoc, ["left", "middle"]);

			for (const command of distributeCommands) {
				expect(command.canExecute(state, registries)).toBe(false);
				expect(runCommand(state, command.id)).toBe(state);
			}
		});

		it("leaves the state alone the second time round, a rotated shape included", () => {
			const doc = docOf(
				rectDoc("left", 0, 0, 10),
				rectDoc("rotated", 30, 40, 40, 20, 30),
				rectDoc("right", 190, 80, 10),
			);
			for (const id of Object.values(DISTRIBUTE_COMMAND_IDS)) {
				const once = flatten(
					runCommand(stateOf(doc, ["left", "rotated", "right"]), id),
				);

				expect(runCommand(once, id)).toBe(once);
			}
		});
	});

	describe("through the reducer", () => {
		it("one undo puts every object back", () => {
			const state = stateOf(threeRectsDoc, THREE_IDS);

			const aligned = reducer(state, {
				type: "COMMAND",
				commandId: ALIGN_COMMAND_IDS.right,
			});
			expect(aligned.history.past).toHaveLength(state.history.past.length + 1);
			const undone = reducer(aligned, { type: "COMMAND", commandId: "undo" });

			for (const objectId of THREE_IDS) {
				expect(undone.objects[objectId]).toEqual(state.objects[objectId]);
			}
		});

		it("fits the frames of both groups whose children it moved", () => {
			// b in g1 at x 0..20, c in g2 at x 100..120: both centre on 60.
			const doc = docOf(
				{
					id: "g1",
					type: "group",
					children: [rectDoc("a", 0, 0, 20), rectDoc("b", 0, 100, 20)],
				},
				{
					id: "g2",
					type: "group",
					children: [rectDoc("c", 100, 0, 20), rectDoc("d", 100, 100, 20)],
				},
			);
			const state = stateOf(doc, ["b", "c"]);

			const result = reducer(state, {
				type: "COMMAND",
				commandId: ALIGN_COMMAND_IDS.centerX,
			});

			const frameOf = (id: string) => {
				const { cx, width } = result.objects[id] as unknown as {
					cx: number;
					width: number;
				};
				return { left: cx - width / 2, right: cx + width / 2 };
			};
			expect(frameOf("g1")).toEqual({ left: 0, right: 70 });
			expect(frameOf("g2")).toEqual({ left: 50, right: 120 });
		});

		it("carries a connector joining two aligned shapes along", () => {
			// rect-1 is centred on (5, 5), rect-2 on (105, 105).
			const state = stateOf(twoRectsWithConnectorDoc, ["rect-1", "rect-2"]);
			const connectorBox = (target: CanvasControllerState) =>
				calcObjectBoundingBox(
					target.objects["conn-1"],
					target.objects,
					registries,
				);
			expect(connectorBox(state)?.right).toBeGreaterThanOrEqual(100);

			const result = reducer(state, {
				type: "COMMAND",
				commandId: ALIGN_COMMAND_IDS.left,
			});

			// Both centres now on x 5, so the line stands upright there.
			expect(connectorBox(result)?.left).toBeCloseTo(5);
			expect(connectorBox(result)?.right).toBeCloseTo(5);
		});
	});
});
