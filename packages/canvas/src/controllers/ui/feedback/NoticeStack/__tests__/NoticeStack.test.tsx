// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resolveCanvasMessages } from "../../../../../foundation/i18n/CanvasMessages";
import { CanvasMessagesContext } from "../../../../../foundation/i18n/CanvasMessagesContext";
import type { SourcedNotice } from "../../../../notices/CanvasNotice";
import type {
	NoticeEntry,
	NoticesAction,
} from "../../../../notices/noticesReducer";
import { TIMED_NOTICE_DURATIONS_MS } from "../../../../notices/timedNoticeDurations";
import { NoticeStack } from "../NoticeStack";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const unmounts: (() => void)[] = [];

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	unmounts.splice(0).forEach((unmount) => unmount());
	vi.useRealTimers();
});

const mountStack = (startEntries: readonly NoticeEntry[], locale = "en") => {
	const dispatchNotices = vi.fn<(action: NoticesAction) => void>();
	const container = document.createElement("div");
	const root = createRoot(container);
	const render = (entries: readonly NoticeEntry[], nextLocale = locale) => {
		act(() => {
			root.render(
				<CanvasMessagesContext.Provider
					value={resolveCanvasMessages(nextLocale)}
				>
					<NoticeStack entries={entries} dispatchNotices={dispatchNotices} />
				</CanvasMessagesContext.Provider>,
			);
		});
	};
	render(startEntries);
	unmounts.push(() => act(() => root.unmount()));

	const find = (testId: string): HTMLElement | null =>
		container.querySelector(`[data-testid="${testId}"]`);
	return {
		container,
		dispatchNotices,
		render,
		find,
		/** Presses the button carrying the test id and reports whether the press may move the focus. */
		press: (testId: string): boolean => {
			const mouseDown = new MouseEvent("mousedown", {
				bubbles: true,
				cancelable: true,
			});
			act(() => {
				find(testId)?.dispatchEvent(mouseDown);
				find(testId)?.click();
			});
			return !mouseDown.defaultPrevented;
		},
	};
};

let nextSerial = 0;

const createEntry = (
	notice: SourcedNotice,
	state: Partial<Omit<NoticeEntry, "notice">> = {},
): NoticeEntry => ({
	notice,
	serial: nextSerial++,
	visibility: "shown",
	isDetailsOpen: false,
	...state,
});

const ongoing: SourcedNotice = {
	source: "host",
	id: "a",
	message: "still going on",
	lifetime: "untilCleared",
};

const timed = (severity: "info" | "warning"): SourcedNotice => ({
	source: "host",
	id: "a",
	message: "happened",
	lifetime: "timed",
	severity,
});

describe("NoticeStack", () => {
	it("renders nothing with no notice to draw", () => {
		expect(mountStack([]).container.innerHTML).toBe("");
		expect(
			mountStack([createEntry(ongoing, { visibility: "dismissed" })]).container
				.innerHTML,
		).toBe("");
	});

	it.each([
		["a timed info", "status", timed("info"), false],
		["a timed warning", "alert", timed("warning"), true],
		["an untilCleared", "alert", ongoing, true],
		[
			"an untilDismissed",
			"alert",
			{ ...ongoing, lifetime: "untilDismissed" } satisfies SourcedNotice,
			true,
		],
	] as const)(
		"announces %s notice as %s, the icon drawn on a warning alone",
		(_name, role, notice, hasIcon) => {
			const { find } = mountStack([createEntry(notice)]);
			const box = find("canvas-notice");

			expect(box?.getAttribute("role")).toBe(role);
			expect(box?.querySelector("div > span > svg") !== null).toBe(hasIcon);
		},
	);

	it("names the notice for a test, and carries nothing the gestures read", () => {
		const { container, find } = mountStack([createEntry(ongoing)]);

		expect(find("canvas-notice")?.dataset).toMatchObject({
			noticeSource: "host",
			noticeId: "a",
			noticeLifetime: "untilCleared",
		});
		expect(container.querySelector("[data-id], [data-kind]")).toBeNull();
	});

	it("reads the canvas's own notice out of the dictionary, following the locale", () => {
		const entries = [
			createEntry({
				source: "engine",
				id: "a",
				messageKey: "noticeMoreDetails",
				count: 3,
				lifetime: "untilCleared",
			}),
		];
		const { find, render } = mountStack(entries, "en");
		expect(find("canvas-notice-message")?.textContent).toBe("3 more");

		render(entries, "ja");
		expect(find("canvas-notice-message")?.textContent).toBe("ほか 3 件");
	});

	describe("the time a timed notice stays up", () => {
		it.each(["info", "warning"] as const)(
			"expires a timed %s after its duration, the one its animation runs for",
			(severity) => {
				const entry = createEntry(timed(severity));
				const { dispatchNotices, find } = mountStack([entry]);
				const durationMs = TIMED_NOTICE_DURATIONS_MS[severity];
				expect(find("canvas-notice")?.style.animationDuration).toBe(
					`${durationMs}ms`,
				);

				vi.advanceTimersByTime(durationMs - 1);
				expect(dispatchNotices).not.toHaveBeenCalled();
				vi.advanceTimersByTime(1);
				expect(dispatchNotices.mock.calls).toEqual([
					[
						{
							type: "EXPIRE",
							address: { source: "host", id: "a" },
							serial: entry.serial,
						},
					],
				]);
			},
		);

		it("draws a repeated notice as a new element, its time started over", () => {
			const { dispatchNotices, find, render } = mountStack([
				createEntry(timed("info")),
			]);
			const firstElement = find("canvas-notice");
			vi.advanceTimersByTime(TIMED_NOTICE_DURATIONS_MS.info - 1);

			render([createEntry(timed("info"))]);
			expect(find("canvas-notice")).not.toBe(firstElement);
			vi.advanceTimersByTime(TIMED_NOTICE_DURATIONS_MS.info - 1);
			expect(dispatchNotices).not.toHaveBeenCalled();
		});

		it("never expires a notice that stays", () => {
			const { dispatchNotices } = mountStack([createEntry(ongoing)]);
			vi.advanceTimersByTime(TIMED_NOTICE_DURATIONS_MS.warning * 10);
			expect(dispatchNotices).not.toHaveBeenCalled();
		});
	});

	describe("the ×", () => {
		it.each([
			["untilCleared", "Minimize"],
			["untilDismissed", "Close"],
		] as const)("says what it does to an %s notice", (lifetime, label) => {
			const { find, press, dispatchNotices } = mountStack([
				createEntry({ ...ongoing, lifetime }),
			]);
			expect(find("canvas-notice-close")?.getAttribute("aria-label")).toBe(
				label,
			);

			expect(press("canvas-notice-close")).toBe(false);
			expect(dispatchNotices).toHaveBeenCalledWith({
				type: "CLOSE",
				address: { source: "host", id: "a" },
			});
		});

		it("is not on a timed notice", () => {
			expect(
				mountStack([createEntry(timed("warning"))]).find("canvas-notice-close"),
			).toBeNull();
		});
	});

	describe("details", () => {
		const createDetails = (lineCount: number): string[] =>
			Array.from({ length: lineCount }, (_, index) => `line ${index + 1}`);

		it.each([
			["omitted", undefined],
			["empty", []],
		])("offers no button for %s details", (_name, details) => {
			const { find } = mountStack([
				createEntry({ ...ongoing, details }, { isDetailsOpen: true }),
			]);
			expect(find("canvas-notice-details-toggle")).toBeNull();
			expect(find("canvas-notice-details")).toBeNull();
		});

		it("opens and closes them with the button, whose text says which", () => {
			const notice = { ...ongoing, details: createDetails(2) };
			const { find, press, render, dispatchNotices } = mountStack([
				createEntry(notice, { serial: 0 }),
			]);
			const toggle = find("canvas-notice-details-toggle");
			expect(toggle?.textContent).toBe("Show details");
			expect(toggle?.getAttribute("aria-expanded")).toBe("false");
			expect(find("canvas-notice-details")).toBeNull();

			expect(press("canvas-notice-details-toggle")).toBe(false);
			expect(dispatchNotices).toHaveBeenCalledWith({
				type: "TOGGLE_DETAILS",
				address: { source: "host", id: "a" },
			});

			render([createEntry(notice, { serial: 0, isDetailsOpen: true })]);
			expect(toggle?.textContent).toBe("Hide details");
			expect(toggle?.getAttribute("aria-expanded")).toBe("true");
			const details = find("canvas-notice-details");
			expect(
				Array.from(details?.children ?? [], (line) => line.textContent),
			).toEqual(["line 1", "line 2"]);
			expect(toggle?.getAttribute("aria-controls")).toBe(details?.id);
		});

		it.each([
			[100, 100, undefined],
			[101, 101, "1 more"],
			[20_000, 101, "19900 more"],
		])(
			"draws %i lines as %i elements, told how many were left out",
			(lineCount, elementCount, lastText) => {
				const { find } = mountStack([
					createEntry(
						{ ...ongoing, details: createDetails(lineCount) },
						{ isDetailsOpen: true },
					),
				]);
				const lines = find("canvas-notice-details")?.children;
				expect(lines).toHaveLength(elementCount);
				expect(lines?.[elementCount - 1].textContent).toBe(
					lastText ?? "line 100",
				);
			},
		);
	});

	it("stands one mark for every minimized notice, naming how many", () => {
		const { container, find, press, dispatchNotices } = mountStack([
			createEntry(ongoing, { visibility: "minimized" }),
			createEntry({ ...ongoing, id: "b" }, { visibility: "minimized" }),
			createEntry({ ...ongoing, id: "c" }),
		]);
		expect(find("canvas-notices-minimized")?.getAttribute("aria-label")).toBe(
			"Show minimized notices (2)",
		);
		expect(
			container.querySelectorAll('[data-testid="canvas-notice"]'),
		).toHaveLength(1);

		expect(press("canvas-notices-minimized")).toBe(false);
		expect(dispatchNotices).toHaveBeenCalledWith({ type: "RESTORE_MINIMIZED" });
	});
});
