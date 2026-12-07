import { describe, expect, it } from "vitest";

import type { ConnectorDoc } from "../../model/objects/connector/ConnectorDoc";
import { writeRoutedConnector } from "../utils/routedConnectors";

const makeConnector = (
	routing: ConnectorDoc["routing"] = "straight",
): ConnectorDoc =>
	({
		id: "c1",
		type: "connector",
		source: { owner: { id: "old-source" }, anchor: { kind: "center" } },
		target: { owner: { id: "old-target" }, anchor: { kind: "center" } },
		points: [{ x: 1, y: 2 }],
		routing,
		label: { text: "yes", position: 0.25, offset: 7 },
	}) as unknown as ConnectorDoc;

const source = {
	owner: { id: "a" },
	anchor: { kind: "edge", side: "right", t: 0.5 },
} as unknown as ConnectorDoc["source"];
const target = {
	owner: { id: "b" },
	anchor: { kind: "edge", side: "left", t: 0.5 },
} as unknown as ConnectorDoc["target"];

describe("writeRoutedConnector", () => {
	it("writes the ends and corners and drops a routing that is not rounded", () => {
		const connector = makeConnector();
		writeRoutedConnector(
			connector,
			source,
			target,
			[{ x: 9, y: 9 }],
			undefined,
		);
		expect(connector.source).toBe(source);
		expect(connector.target).toBe(target);
		expect(connector.points).toEqual([{ x: 9, y: 9 }]);
		expect(connector).not.toHaveProperty("routing");
	});

	it.each(["straightRounded", "orthogonalRounded"] as const)(
		"keeps the corners of a %s connector rounded",
		(routing) => {
			const connector = makeConnector(routing);
			writeRoutedConnector(connector, source, target, [], undefined);
			expect(connector.routing).toBe("orthogonalRounded");
		},
	);

	it("keeps a curved connector curved with the new ends, no vertices and its label where it was", () => {
		const connector = makeConnector("curved");
		writeRoutedConnector(connector, source, target, [{ x: 9, y: 9 }], {
			labelPosition: 0.8,
			labelOffset: 3,
		});
		expect(connector.source).toBe(source);
		expect(connector.target).toBe(target);
		expect(connector.routing).toBe("curved");
		expect("points" in connector).toBe(false);
		expect(connector.label).toMatchObject({ position: 0.25, offset: 7 });
	});

	it("moves the label to the placement, its offset 0 when none is given", () => {
		const connector = makeConnector();
		writeRoutedConnector(connector, source, target, [], { labelPosition: 0.8 });
		expect(connector.label).toMatchObject({ position: 0.8, offset: 0 });
	});

	it("leaves the label where it is without a placement or a position in it", () => {
		const withoutPlacement = makeConnector();
		writeRoutedConnector(withoutPlacement, source, target, [], undefined);
		expect(withoutPlacement.label).toMatchObject({ position: 0.25, offset: 7 });

		const withoutPosition = makeConnector();
		writeRoutedConnector(withoutPosition, source, target, [], {
			labelOffset: 3,
		});
		expect(withoutPosition.label).toMatchObject({ position: 0.25, offset: 7 });
	});
});
