// @vitest-environment jsdom

import { act, StrictMode, useCallback } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { MovePreview } from "../../../rendering/layers/content/MovePreview";
import type { ReportDrawFailure } from "../../../rendering/layers/content/ObjectRenderBoundary";
import { ObjectsRenderer } from "../../../rendering/layers/content/ObjectsRenderer";
import { createObjectComponentRegistry } from "../../../rendering/objects/registry/ObjectComponentRegistry";
import { ObjectComponentRegistryContext } from "../../../rendering/objects/registry/ObjectComponentRegistryContext";
import type { ObjectState } from "../../../states/objects/base/ObjectState";
import type { NoticesAction } from "../../notices/noticesReducer";
import { useCanvasNotices } from "../useCanvasNotices";
import { useDrawFailureNotice } from "../useDrawFailureNotice";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

type ProbeState = ObjectState & { cx: number; reason?: string };

/** Throws its `reason` when it has one. */
const Probe = ({ reason }: ProbeState) => {
	if (reason !== undefined) {
		throw new Error(reason);
	}
	return <rect />;
};

const registry = createObjectComponentRegistry();
registry.register("rect", Probe);

const makeRect = (id: string, reason?: string, cx = 0): ObjectState =>
	({
		id,
		type: "rect",
		cx,
		cy: 0,
		width: 50,
		height: 50,
		reason,
	}) as ProbeState;

type SceneProps = {
	objects: Record<string, ObjectState>;
	movePreview?: MovePreview;
	textEditObjectId?: string | null;
	renderedObjectIds?: ReadonlySet<string>;
	isHidden?: boolean;
	/** Objects of a second screen, drawn over the first as an opened canvas is. */
	openedObjects?: Record<string, ObjectState>;
};

/** What the notices hook returned, one entry per render of the scene. */
const noticeResults: ReturnType<typeof useCanvasNotices>[] = [];

/** The report function the hook gave, one entry per render of the scene. */
const reportResults: ReportDrawFailure[] = [];

/** What the hook under test dispatched, in order. */
const dispatchedActions: NoticesAction[] = [];

const latestNotices = () => noticeResults[noticeResults.length - 1];

type ScreenProps = Omit<SceneProps, "openedObjects"> & {
	dispatchNotices: (action: NoticesAction) => void;
};

/** One screen as far as the notice is concerned: the objects drawn, and the hook beside them. */
const Screen = ({
	objects,
	movePreview,
	textEditObjectId = null,
	renderedObjectIds,
	isHidden = false,
	dispatchNotices,
}: ScreenProps) => {
	const reportDrawFailure = useDrawFailureNotice({
		objects,
		movePreview,
		textEditObjectId,
		isHidden,
		dispatchNotices,
	});
	reportResults.push(reportDrawFailure);
	return (
		<svg>
			<ObjectsRenderer
				objects={objects}
				rootIds={Object.keys(objects)}
				movePreview={movePreview}
				textEditObjectId={textEditObjectId}
				renderedObjectIds={renderedObjectIds}
				onDrawFailure={reportDrawFailure}
			/>
		</svg>
	);
};

/** The canvas: its notices, and a screen or two. */
const Scene = ({ openedObjects, ...screenProps }: SceneProps) => {
	const notices = useCanvasNotices();
	noticeResults.push(notices);
	const { dispatchNotices } = notices;
	const recordAndDispatch = useCallback(
		(action: NoticesAction) => {
			dispatchedActions.push(action);
			dispatchNotices(action);
		},
		[dispatchNotices],
	);
	return (
		<ObjectComponentRegistryContext value={registry}>
			<Screen {...screenProps} dispatchNotices={recordAndDispatch} />
			{openedObjects !== undefined && (
				<Screen objects={openedObjects} dispatchNotices={recordAndDispatch} />
			)}
		</ObjectComponentRegistryContext>
	);
};

let root: Root;

beforeEach(() => {
	root = createRoot(document.createElement("div"));
	vi.spyOn(console, "warn").mockImplementation(() => {});
	// React reports every caught error on its own; that noise is not under test.
	vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
	act(() => root.unmount());
	noticeResults.length = 0;
	reportResults.length = 0;
	dispatchedActions.length = 0;
	vi.restoreAllMocks();
});

const draw = (props: SceneProps): void => {
	act(() =>
		root.render(
			<StrictMode>
				<Scene {...props} />
			</StrictMode>,
		),
	);
};

/** The one notice under test, or undefined while it is down. */
const readNotice = () => {
	const { noticeEntries } = latestNotices();
	expect(noticeEntries.length).toBeLessThanOrEqual(1);
	return noticeEntries[0];
};

const minimizeNotice = (): void => {
	const { source, id } = readNotice().notice;
	act(() =>
		latestNotices().dispatchNotices({ type: "CLOSE", address: { source, id } }),
	);
};

describe("useDrawFailureNotice", () => {
	it("says how many objects could not be drawn, and which and why", () => {
		draw({
			objects: {
				a: makeRect("a", "no\nregion"),
				b: makeRect("b"),
				c: makeRect("c", "x".repeat(400)),
			},
		});

		expect(readNotice().notice).toMatchObject({
			source: "engine",
			messageKey: "noticeUndrawnObjects",
			lifetime: "untilCleared",
			count: 2,
			details: [
				"rect a: no region",
				expect.stringMatching(/^rect c: x{291}…$/),
			],
		});
	});

	it("is down while every object draws", () => {
		draw({ objects: { a: makeRect("a") } });
		expect(readNotice()).toBeUndefined();
	});

	it("goes down once the object draws again or is deleted", () => {
		draw({ objects: { a: makeRect("a", "x"), b: makeRect("b", "x") } });
		draw({ objects: { a: makeRect("a"), b: makeRect("b", "x") } });
		expect(readNotice().notice).toMatchObject({ count: 1 });

		draw({ objects: { a: makeRect("a") } });
		expect(readNotice()).toBeUndefined();
	});

	it("stays minimized while a broken object goes from one state to the next", () => {
		draw({ objects: { a: makeRect("a", "x") } });
		minimizeNotice();

		draw({ objects: { a: makeRect("a", "x", 10) } });

		expect(readNotice().visibility).toBe("minimized");
	});

	it("goes on counting an object scrolled off screen, until its state is replaced", () => {
		const objects = { a: makeRect("a", "x") };
		draw({ objects });
		draw({ objects, renderedObjectIds: new Set() });
		expect(readNotice().notice).toMatchObject({ count: 1 });

		draw({ objects: { a: makeRect("a") }, renderedObjectIds: new Set() });
		expect(readNotice()).toBeUndefined();
	});

	it("comes up for an object first drawn when it is scrolled into view", () => {
		const objects = { a: makeRect("a", "x") };
		draw({ objects, renderedObjectIds: new Set() });
		expect(readNotice()).toBeUndefined();

		draw({ objects, renderedObjectIds: new Set(["a"]) });
		expect(readNotice().notice).toMatchObject({ count: 1 });
	});

	it("has nothing to say again while only other objects change", () => {
		const broken = makeRect("a", "x");
		draw({ objects: { a: broken, b: makeRect("b") } });
		dispatchedActions.length = 0;

		draw({ objects: { a: broken, b: makeRect("b", undefined, 10) } });

		expect(dispatchedActions).toEqual([]);
	});

	it("renders the canvas anew for the first throw of an object, and for no later one", () => {
		const objects = { a: makeRect("a") };
		draw({ objects });
		const reportThrow = (): number => {
			const renderCount = reportResults.length;
			act(() =>
				reportResults[renderCount - 1]({
					objectId: "a",
					objectType: "rect",
					objectState: objects.a,
					reason: "x",
				}),
			);
			return reportResults.length - renderCount;
		};

		expect(reportThrow()).toBeGreaterThan(0);
		expect(readNotice().notice).toMatchObject({ count: 1 });
		expect(reportThrow()).toBe(0);
	});

	it("says the reason of the latest throw of an object", () => {
		draw({ objects: { a: makeRect("a", "x") } });
		draw({ objects: { a: makeRect("a", "y") } });

		expect(readNotice().notice).toMatchObject({ details: ["rect a: y"] });
	});

	it("goes on counting an object through a move that shifts it", () => {
		const startObjects = { a: makeRect("a", "x") };
		draw({ objects: startObjects });
		minimizeNotice();

		draw({
			objects: { a: makeRect("a", "x", 10) },
			movePreview: {
				delta: { x: 10, y: 0 },
				translatedIds: new Set(["a"]),
				startObjects,
			},
		});

		expect(readNotice().visibility).toBe("minimized");
		expect(console.warn).toHaveBeenCalledTimes(1);
	});

	it("speaks of the screen in sight alone, and of the one under it again once that is closed", () => {
		const objects = { a: makeRect("a", "x"), b: makeRect("b", "y") };
		draw({ objects });

		draw({
			objects,
			isHidden: true,
			openedObjects: { c: makeRect("c", "z") },
		});
		expect(readNotice().notice).toMatchObject({ details: ["rect c: z"] });

		draw({ objects });
		expect(readNotice().notice).toMatchObject({
			details: ["rect a: x", "rect b: y"],
		});
	});

	it("says nothing of a screen that is covered", () => {
		const objects = { a: makeRect("a", "x") };
		draw({ objects });

		draw({ objects, isHidden: true, openedObjects: { c: makeRect("c") } });

		expect(readNotice()).toBeUndefined();
	});

	it("leaves the notice of the screen in sight alone when a covered one fails to draw", () => {
		const openedObjects = { c: makeRect("c", "z") };
		draw({ objects: { a: makeRect("a") }, isHidden: true, openedObjects });

		draw({ objects: { a: makeRect("a", "x") }, isHidden: true, openedObjects });

		expect(readNotice().notice).toMatchObject({ details: ["rect c: z"] });
	});

	it("goes down with the screen it speaks of", () => {
		const objects = { a: makeRect("a") };
		draw({
			objects,
			isHidden: true,
			openedObjects: { c: makeRect("c", "z") },
		});
		expect(readNotice()).toBeDefined();

		draw({ objects });
		expect(readNotice()).toBeUndefined();
	});
});
