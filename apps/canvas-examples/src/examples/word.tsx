// PROTOTYPE: "word mode" — writing a document whose root is a single flow, as on
// a page. Throwaway code to judge whether the mode is worth building properly.
import { Canvas, lightCanvasTheme } from "@jiscribe/canvas";
import type { CanvasDoc } from "@jiscribe/canvas";
import { useEffect, useMemo, useRef, useState } from "react";

import { tablePlugin } from "@jiscribe/plugin-table-shape";

import { WordHeader } from "./word-ribbon";

const STORAGE_KEY = "jiscribe-word-prototype-doc";

(globalThis as { __JISCRIBE_WORD_MODE__?: boolean }).__JISCRIBE_WORD_MODE__ =
	false;

const PAGE = {
	id: "page",
	type: "flow",
	x: 0,
	y: 0,
	width: 840,
	padding: 60,
	gap: 14,
	fill: "#ffffff",
};

const para = (id: string, text: string, style: Record<string, unknown> = {}) => ({
	id,
	type: "text",
	x: 0,
	y: 0,
	textLayout: "block",
	width: 720,
	text,
	fontSize: 16,
	...style,
});

const TITLE = { fontSize: 32, fontWeight: "bold" };
const H1 = { fontSize: 24, fontWeight: "bold" };
const H2 = { fontSize: 19, fontWeight: "bold" };

const createSampleDoc = (): CanvasDoc =>
	({
		version: 1,
		background: "#eef0f3",
		root: [
			{
				...PAGE,
				children: [
					para("title", "Release process", TITLE),
					para(
						"intro",
						"This page describes how a change travels from a pull request to the people using it. It is written in the word-mode prototype: the text is a column of paragraphs, and the diagram below is an ordinary canvas figure that sits between them.",
					),
					para("h-flow", "How a change ships", H1),
					para(
						"p-flow",
						"Every change starts as a branch. Once the checks pass and someone has reviewed it, it is merged into develop and goes out with the next release.",
					),
					{
						id: "fig",
						type: "figure",
						x: 0,
						y: 0,
						width: 720,
						height: 170,
						children: [
							{ id: "s-branch", type: "rect", x: 40, y: 56, width: 150, height: 56, text: "Branch" },
							{ id: "s-review", type: "rect", x: 285, y: 56, width: 150, height: 56, text: "Review" },
							{ id: "s-release", type: "rect", x: 530, y: 56, width: 150, height: 56, text: "Release" },
						],
					},
					para("h-review", "Review", H2),
					para(
						"p-review",
						"A reviewer reads the diff, runs it locally when the change touches behaviour, and either approves or asks for changes. Small follow-ups can land in a second pull request.",
					),
					para("h-release", "Release", H2),
					para(
						"p-release",
						"Releases are cut from develop. The changelog is written as changes land, so cutting a release only needs a version number and a short lead paragraph.",
					),
				],
			},
			{
				id: "c1",
				type: "connector",
				endArrow: "FilledTriangle",
				source: { owner: { id: "s-branch" }, anchor: { kind: "edge", side: "right", t: 0.5 } },
				target: { owner: { id: "s-review" }, anchor: { kind: "edge", side: "left", t: 0.5 } },
			},
			{
				id: "c2",
				type: "connector",
				endArrow: "FilledTriangle",
				source: { owner: { id: "s-review" }, anchor: { kind: "edge", side: "right", t: 0.5 } },
				target: { owner: { id: "s-release" }, anchor: { kind: "edge", side: "left", t: 0.5 } },
			},
		],
	}) as unknown as CanvasDoc;

const createBlankDoc = (): CanvasDoc =>
	({
		version: 1,
		background: "#eef0f3",
		root: [{ ...PAGE, children: [para("first", "")] }],
	}) as unknown as CanvasDoc;

const loadDoc = (): CanvasDoc => {
	try {
		const saved = localStorage.getItem(STORAGE_KEY);
		if (saved) {
			return JSON.parse(saved) as CanvasDoc;
		}
	} catch {
		// fall through to the sample
	}
	return createSampleDoc();
};

const NAME_KEY = "jiscribe-word-prototype-name";

/** The word-mode prototype: a page you write in, with diagrams between the paragraphs. */
export function WordExample() {
	(globalThis as { __JISCRIBE_WORD_MODE__?: boolean }).__JISCRIBE_WORD_MODE__ =
		true;
	useEffect(() => {
		(globalThis as { __JISCRIBE_WORD_MODE__?: boolean }).__JISCRIBE_WORD_MODE__ =
			true;
		return () => {
			(globalThis as { __JISCRIBE_WORD_MODE__?: boolean }).__JISCRIBE_WORD_MODE__ =
				false;
		};
	}, []);

	const [doc, setDoc] = useState<CanvasDoc>(loadDoc);
	const [docKey, setDocKey] = useState(0);
	const [docName, setDocName] = useState(
		() => localStorage.getItem(NAME_KEY) ?? "リリース手順",
	);
	const [saveState, setSaveState] = useState<"saved" | "saving">("saved");
	const [figureActive, setFigureActive] = useState(false);
	const latestDoc = useRef(doc);
	const saveTimer = useRef<number | undefined>(undefined);

	const save = (next: CanvasDoc) => {
		latestDoc.current = next;
		localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
		setSaveState("saving");
		window.clearTimeout(saveTimer.current);
		saveTimer.current = window.setTimeout(() => setSaveState("saved"), 500);
	};

	const replaceDoc = (next: CanvasDoc, name: string) => {
		save(next);
		setDoc(next);
		setDocKey((key) => key + 1);
		renameDoc(name);
	};

	const renameDoc = (name: string) => {
		setDocName(name);
		localStorage.setItem(NAME_KEY, name);
	};

	const download = () => {
		const blob = new Blob([JSON.stringify(latestDoc.current, null, "\t")], {
			type: "application/json",
		});
		const link = document.createElement("a");
		link.href = URL.createObjectURL(blob);
		link.download = `${docName || "document"}.jis`;
		link.click();
		URL.revokeObjectURL(link.href);
	};

	// The page is centred by the reducer, which runs on the next action only.
	useEffect(() => {
		const timer = window.setTimeout(() => {
			(
				globalThis as { __jiscribeWord?: { dispatch: (action: unknown) => void } }
			).__jiscribeWord?.dispatch({ type: "CLOSE_CONTEXT_MENU" });
		}, 60);
		return () => window.clearTimeout(timer);
	}, [docKey]);

	// Placeholder for an empty document: one empty paragraph, drawn over it.
	const [placeholder, setPlaceholder] = useState<{ left: number; top: number } | null>(null);
	useEffect(() => {
		const timer = window.setInterval(() => {
			type Obj = { type: string; childIds?: string[]; text?: { body: { text: unknown } } };
			const state = (
				globalThis as {
					__jiscribeWord?: { getState: () => { objects: Record<string, Obj>; viewport: { zoom: number }; mode: { kind: string; draft?: { text: unknown } } } };
				}
			).__jiscribeWord?.getState();
			const flow = state && Object.values(state.objects).find((o) => o.type === "flow");
			const only = flow?.childIds?.length === 1 ? state?.objects[flow.childIds[0]] : undefined;
			const text = state?.mode.kind === "textEdit" ? state.mode.draft?.text : only?.text?.body.text;
			const isEmpty = text === "" || (Array.isArray(text) && text.length === 0);
			if (!state || !only || only.type !== "text" || !isEmpty) {
				setPlaceholder((previous) => (previous === null ? previous : null));
				return;
			}
			const sheet = document.querySelector('.word-page [data-id="page"]');
			const host = document.querySelector(".word-page");
			if (!sheet || !host) {
				return;
			}
			const sheetRect = sheet.getBoundingClientRect();
			const hostRect = host.getBoundingClientRect();
			const padding = 60 * state.viewport.zoom;
			const left = sheetRect.left - hostRect.left + padding + 6 * state.viewport.zoom;
			const top = sheetRect.top - hostRect.top + padding;
			setPlaceholder((previous) =>
				previous?.left === left && previous.top === top ? previous : { left, top },
			);
		}, 150);
		return () => window.clearInterval(timer);
	}, []);

	const stencilBar = useMemo(() => ({ show: figureActive }), [figureActive]);
	const toolbar = useMemo(() => ({ show: false }), []);

	return (
		<div
			style={{
				height: "100%",
				display: "flex",
				flexDirection: "column",
				background: "#eef0f3",
			}}
		>
			<style>{`
				.word-page [data-id="page"] { filter: drop-shadow(0 1px 3px rgba(15, 23, 42, 0.12)) drop-shadow(0 8px 24px rgba(15, 23, 42, 0.06)); }
			`}</style>
			<WordHeader
				docName={docName}
				onDocNameChange={renameDoc}
				saveState={saveState}
				onNew={() => replaceDoc(createBlankDoc(), "無題の文書")}
				onReset={() => replaceDoc(createSampleDoc(), "リリース手順")}
				onDownload={download}
				onFigureActiveChange={setFigureActive}
			/>
			<div className="word-page" style={{ flex: 1, minHeight: 0, position: "relative" }}>
				<Canvas
					key={docKey}
					doc={doc}
					docLoadId={String(docKey)}
					theme={lightCanvasTheme}
					toolbar={toolbar}
					stencilBar={stencilBar}
					initialConfig={{
						viewport: { minX: -200, minY: -48, zoom: 1 },
						// PROTOTYPE: tables live in figures until the flow takes them itself.
						plugins: [tablePlugin],
					}}
					onCommit={save}
				/>
				{placeholder && (
					<div
						style={{
							position: "absolute",
							left: placeholder.left,
							top: placeholder.top,
							pointerEvents: "none",
							color: "#9aa3ad",
							font: '16px "Source Sans 3", "Noto Sans JP", sans-serif',
							lineHeight: 1.5,

						}}
					>
						ここに入力を開始してください…
					</div>
				)}
			</div>
		</div>
	);
}
