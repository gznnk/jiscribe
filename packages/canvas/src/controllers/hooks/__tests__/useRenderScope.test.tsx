// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import type { RenderScope } from "../../../rendering/layers/content/RenderScope";
import { buildIsolatedRenderScope } from "../../utils/buildIsolatedRenderScope";
import type { SnapshotRenderScope } from "../../utils/SnapshotRenderScope";
import { useRenderScope } from "../useRenderScope";

type ScopeProbeProps = {
	snapshotRenderScope: SnapshotRenderScope | null;
	culledObjectIds: ReadonlySet<string>;
};

let unmount: (() => void) | null = null;

afterEach(() => {
	unmount?.();
	unmount = null;
});

/**
 * Mounts the hook and hands back a way to render it again and read what it
 * last returned.
 */
const mountRenderScope = (initialProps: ScopeProbeProps) => {
	let renderScope: RenderScope | undefined;
	const Probe = (props: ScopeProbeProps) => {
		renderScope = useRenderScope(
			props.snapshotRenderScope,
			props.culledObjectIds,
		);
		return null;
	};
	const container = document.createElement("div");
	const root = createRoot(container);
	const render = (props: ScopeProbeProps): RenderScope | undefined => {
		act(() => root.render(<Probe {...props} />));
		return renderScope;
	};
	unmount = () => act(() => root.unmount());
	render(initialProps);
	return { render, read: () => renderScope };
};

describe("useRenderScope", () => {
	const culledObjectIds: ReadonlySet<string> = new Set(["on-screen"]);
	const isolatedScope = buildIsolatedRenderScope(["off-screen"], {});

	it("walks and draws the culled set itself while no snapshot runs", () => {
		const { read } = mountRenderScope({
			snapshotRenderScope: null,
			culledObjectIds,
		});
		expect(read()?.walkedIds).toBe(culledObjectIds);
		expect(read()?.drawnIds).toBe(culledObjectIds);
	});

	it("hands back the same scope while the culled set is the same set", () => {
		const { render, read } = mountRenderScope({
			snapshotRenderScope: null,
			culledObjectIds,
		});
		const firstScope = read();
		expect(render({ snapshotRenderScope: null, culledObjectIds })).toBe(
			firstScope,
		);
	});

	it("builds a new scope when the culled set is another set", () => {
		const { render, read } = mountRenderScope({
			snapshotRenderScope: null,
			culledObjectIds,
		});
		const firstScope = read();
		const nextCulledObjectIds = new Set(["on-screen", "scrolled-in"]);
		const nextScope = render({
			snapshotRenderScope: null,
			culledObjectIds: nextCulledObjectIds,
		});
		expect(nextScope).not.toBe(firstScope);
		expect(nextScope?.drawnIds).toBe(nextCulledObjectIds);
	});

	it('narrows nothing for an "all" snapshot', () => {
		const { read } = mountRenderScope({
			snapshotRenderScope: "all",
			culledObjectIds,
		});
		expect(read()).toBeUndefined();
	});

	it("hands back an isolated snapshot's scope itself, whatever is on screen", () => {
		const { render, read } = mountRenderScope({
			snapshotRenderScope: isolatedScope,
			culledObjectIds,
		});
		expect(read()).toBe(isolatedScope);
		expect(
			render({
				snapshotRenderScope: isolatedScope,
				culledObjectIds: new Set(["scrolled-in"]),
			}),
		).toBe(isolatedScope);
	});

	it("goes back to the culled set when the snapshot ends", () => {
		const { render } = mountRenderScope({
			snapshotRenderScope: isolatedScope,
			culledObjectIds,
		});
		const culledScope = render({ snapshotRenderScope: null, culledObjectIds });
		expect(culledScope?.walkedIds).toBe(culledObjectIds);
		expect(culledScope?.drawnIds).toBe(culledObjectIds);
	});
});
