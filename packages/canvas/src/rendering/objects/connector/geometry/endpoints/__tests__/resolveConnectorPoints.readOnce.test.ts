import type { EndpointRef } from "@jiscribe/doc";
import { resolveConnectorEnds } from "@jiscribe/doc";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ObjectState } from "../../../../../../states/objects/base/ObjectState";
import type { ConnectorState } from "../../../../../../states/objects/connector/ConnectorState";
import { readTransformedFrame } from "../../../../../../states/objects/utils/readTransformedFrame";
import { calcConnectorPathBound } from "../calcConnectorPathBound";
import { resolveConnectorPoints } from "../resolveConnectorPoints";

// Wrapped, not replaced. The doc layer reads no frame of its own, so counting the
// reader's copies and seeing the doc layer handed them covers the whole path.
vi.mock("@jiscribe/doc", async (importOriginal) => {
	const original = await importOriginal<{
		resolveConnectorEnds: typeof resolveConnectorEnds;
	}>();
	return {
		...original,
		resolveConnectorEnds: vi.fn(original.resolveConnectorEnds),
	};
});
vi.mock(
	"../../../../../../states/objects/utils/readTransformedFrame",
	async (importOriginal) => {
		const original = await importOriginal<{
			readTransformedFrame: typeof readTransformedFrame;
		}>();
		return {
			...original,
			readTransformedFrame: vi.fn(original.readTransformedFrame),
		};
	},
);

/** The reads that handed back a copy rather than the value read, in call order. */
const listCopies = (): unknown[] => {
	const { calls, results } = vi.mocked(readTransformedFrame).mock;
	return results.flatMap((result, index) =>
		result.type === "return" &&
		result.value !== null &&
		result.value !== calls[index][0]
			? [result.value]
			: [],
	);
};

/** Asserts the reads made one copy per end, and the doc layer resolved the ends on those copies. */
const expectOneCopyPerEndHandedOn = () => {
	const copies = listCopies();
	expect(copies).toHaveLength(2);
	const [[, sourceShape, targetShape]] =
		vi.mocked(resolveConnectorEnds).mock.calls;
	expect(sourceShape.frame).toBe(copies[0]);
	expect(targetShape.frame).toBe(copies[1]);
};

/** A frame of a type declaring no turnAndFlip and holding no turn fields, which the reader copies. */
const unturnedBox = (id: string, cx: number): ObjectState =>
	({
		id,
		type: "box",
		features: { type: "box", geometry: "rect", transform: {} },
		cx,
		cy: 0,
		width: 40,
		height: 20,
	}) as unknown as ObjectState;

const edgeEndpoint = (id: string, side: "left" | "right"): EndpointRef =>
	({ owner: { id }, anchor: { kind: "edge", side } }) as EndpointRef;

const centerEndpoint = (id: string): EndpointRef =>
	({ owner: { id }, anchor: { kind: "center" } }) as EndpointRef;

const connector = (source: EndpointRef, target: EndpointRef): ConnectorState =>
	({
		source,
		target,
		points: [],
		routing: "orthogonal",
	}) as unknown as ConnectorState;

const noRegistry = { get: () => undefined };

describe("connector resolution on owners the reader copies", () => {
	const source = unturnedBox("a", 0);
	const target = unturnedBox("b", 200);

	beforeEach(() => {
		vi.mocked(readTransformedFrame).mockClear();
		vi.mocked(resolveConnectorEnds).mockClear();
	});

	it.each([
		["edge", connector(edgeEndpoint("a", "right"), edgeEndpoint("b", "left"))],
		["center", connector(centerEndpoint("a"), centerEndpoint("b"))],
	])(
		"resolveConnectorPoints copies each end's owner once, routing included (%s anchors)",
		(_kind, connectorState) => {
			expect(
				resolveConnectorPoints(connectorState, source, target),
			).not.toBeNull();

			expectOneCopyPerEndHandedOn();
		},
	);

	it("calcConnectorPathBound copies each end's owner once, the route bound included", () => {
		expect(
			calcConnectorPathBound(
				connector(edgeEndpoint("a", "right"), edgeEndpoint("b", "left")),
				source,
				target,
				noRegistry,
				noRegistry,
				noRegistry,
			),
		).not.toBeNull();

		expectOneCopyPerEndHandedOn();
	});
});
