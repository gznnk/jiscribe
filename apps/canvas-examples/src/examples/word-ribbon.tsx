// PROTOTYPE: the one-row toolbar of the word-mode example ("between Word and
// Markdown"): paragraph kinds, a few inline marks, and blocks to insert. Host-side
// only: it talks to the canvas through the prototype's window bridge
// (window.__jiscribeWord).
import { useEffect, useRef, useState } from "react";

type Run = {
	text: string;
	fontWeight?: string;
	fontStyle?: string;
	textDecoration?: string;
	fontColor?: string;
	highlight?: string;
	link?: string;
	code?: string;
};
type Slot = { text: string | Run[]; fontWeight?: string };
type BridgeState = {
	selection: { objectIds: string[] };
	mode: {
		kind: string;
		draft?: {
			text: string | Run[];
			selection?: { start: number; end: number };
		};
	};
	objects: Record<
		string,
		{
			type: string;
			parentId?: string;
			text?: Record<string, Slot>;
			meta?: { wordKind?: string };
		}
	>;
};
type Bridge = {
	dispatch: (action: unknown) => void;
	getState: () => BridgeState;
};

const bridge = (): Bridge | undefined =>
	(globalThis as { __jiscribeWord?: Bridge }).__jiscribeWord;

const dispatch = (action: unknown) => bridge()?.dispatch(action);
const word = (op: Record<string, unknown>) => dispatch({ type: "WORD", op });

export const WORD_KIND_LABELS: { kind: string; label: string }[] = [
	{ kind: "title", label: "表題" },
	{ kind: "h1", label: "見出し 1" },
	{ kind: "h2", label: "見出し 2" },
	{ kind: "h3", label: "見出し 3" },
	{ kind: "body", label: "本文" },
	{ kind: "bullet", label: "箇条書き" },
	{ kind: "numbered", label: "番号付きリスト" },
	{ kind: "quote", label: "引用" },
	{ kind: "code", label: "コードブロック" },
	{ kind: "figCaption", label: "図の説明文" },
	{ kind: "tableCaption", label: "表の説明文" },
];

const RED = "#c0392b";
const BLUE = "#1f6fd1";
const YELLOW = "#fff3a3";

/** What the toolbar reflects: the paragraph being edited, at the caret. */
type ToolbarState = {
	paragraph: boolean;
	editing: boolean;
	ranged: boolean;
	kind: string | null;
	bold: boolean;
	italic: boolean;
	strike: boolean;
	code: boolean;
	link: boolean;
	color: string | null;
	highlight: boolean;
	figure: boolean;
};

const EMPTY: ToolbarState = {
	paragraph: false,
	editing: false,
	ranged: false,
	kind: null,
	bold: false,
	italic: false,
	strike: false,
	code: false,
	link: false,
	color: null,
	highlight: false,
	figure: false,
};

const runAt = (text: string | Run[], offset: number): Run | null => {
	if (typeof text === "string") {
		return null;
	}
	let at = 0;
	for (const run of text) {
		if (offset < at + run.text.length || run === text[text.length - 1]) {
			return run;
		}
		at += run.text.length;
	}
	return null;
};

const readToolbarState = (): ToolbarState => {
	const state = bridge()?.getState();
	if (!state) {
		return EMPTY;
	}
	const figure = state.selection.objectIds.some((id) => {
		let object: (typeof state.objects)[string] | undefined = state.objects[id];
		while (object) {
			if (object.type === "figure") {
				return true;
			}
			object = object.parentId ? state.objects[object.parentId] : undefined;
		}
		return false;
	});
	const id = state.selection.objectIds[0];
	const object = id === undefined ? undefined : state.objects[id];
	const parent = object?.parentId ? state.objects[object.parentId] : undefined;
	if (
		state.selection.objectIds.length !== 1 ||
		object?.type !== "text" ||
		parent?.type !== "flow"
	) {
		return { ...EMPTY, figure };
	}
	const slot = object.text?.body as Slot;
	const editing = state.mode.kind === "textEdit";
	const text = editing && state.mode.draft ? state.mode.draft.text : slot.text;
	const selection = editing ? state.mode.draft?.selection : undefined;
	const caret = selection
		? Math.max(
				0,
				selection.start === selection.end
					? selection.start - 1
					: selection.start,
			)
		: 0;
	const run = runAt(text, caret) ?? ({} as Run);
	const weight = run.fontWeight ?? slot.fontWeight ?? "normal";
	return {
		...EMPTY,
		figure,
		paragraph: true,
		editing,
		ranged: selection !== undefined && selection.start !== selection.end,
		kind: object.meta?.wordKind ?? "body",
		bold: weight === "bold" || Number(weight) >= 600,
		italic: run.fontStyle === "italic",
		strike: (run.textDecoration ?? "").includes("line-through"),
		code: run.code !== undefined,
		link: run.link !== undefined,
		color: run.fontColor ?? null,
		highlight: run.highlight !== undefined,
	};
};

// ── visual pieces ──────────────────────────────────────────────────────────

const INK = "#242424";

/** Keeps the caret in the editor: a press here never takes the focus. */
const keepCaret = (event: React.MouseEvent | React.PointerEvent) => {
	const target = event.target as HTMLElement;
	if (!target.closest("select, input")) {
		event.preventDefault();
	}
};

type ButtonProps = {
	title: string;
	pressed?: boolean;
	disabled?: boolean;
	onClick?: () => void;
	children: React.ReactNode;
	testId?: string;
};

const Button = ({
	title,
	pressed,
	disabled,
	onClick,
	children,
	testId,
}: ButtonProps) => (
	<button
		type="button"
		title={title}
		aria-pressed={pressed}
		disabled={disabled}
		data-testid={testId}
		onMouseDown={keepCaret}
		onClick={onClick}
		style={{
			minWidth: 28,
			height: 28,
			padding: "0 6px",
			display: "inline-flex",
			alignItems: "center",
			justifyContent: "center",
			gap: 4,
			border: `1px solid ${pressed ? "#9bb8e6" : "transparent"}`,
			borderRadius: 4,
			background: pressed ? "#dce7f7" : "transparent",
			color: disabled ? "#b3b3b3" : INK,
			cursor: disabled ? "default" : "pointer",
			font: "13px system-ui, sans-serif",
			whiteSpace: "nowrap",
		}}
	>
		{children}
	</button>
);

const Divider = () => (
	<div
		style={{ width: 1, height: 20, background: "#e1e1e1", margin: "0 6px" }}
	/>
);

const svg = (path: React.ReactNode) => (
	<svg
		width="16"
		height="16"
		viewBox="0 0 16 16"
		fill="none"
		stroke="currentColor"
		strokeWidth="1.3"
		strokeLinecap="round"
	>
		{path}
	</svg>
);

const ICONS = {
	bullets: svg(
		<>
			<circle cx="2.5" cy="4" r="0.9" fill="currentColor" stroke="none" />
			<circle cx="2.5" cy="8" r="0.9" fill="currentColor" stroke="none" />
			<circle cx="2.5" cy="12" r="0.9" fill="currentColor" stroke="none" />
			<path d="M5.5 4H14M5.5 8H14M5.5 12H14" />
		</>,
	),
	numbers: svg(
		<path d="M2 3.5h1v3M6 4h8M6 8h8M6 12h8M1.8 10.5h1.6l-1.6 2.5h1.7" />,
	),
	strike: svg(
		<path d="M2 8h12M11 4.5C10.5 3.5 9.4 3 8 3 6.3 3 5 3.8 5 5.2c0 1 .6 1.6 2 2M5 11c.5 1.2 1.7 2 3.2 2 1.8 0 3-.9 3-2.3" />,
	),
	code: svg(<path d="M5.5 4 2 8l3.5 4M10.5 4 14 8l-3.5 4" />),
	link: svg(
		<path d="M6.5 9.5l3-3M7 4.5l1-1a2.5 2.5 0 0 1 3.5 3.5l-1 1M9 11.5l-1 1A2.5 2.5 0 0 1 4.5 9l1-1" />,
	),
	highlight: svg(<path d="m4 11 6-6 2 2-6 6H4v-2ZM3 15h10" />),
	diagram: svg(
		<path d="M1.5 5h4v4h-4zM10.5 2.5h4v4h-4zM10.5 9.5h4v4h-4zM5.5 7h2.5v-2.5h2.5M8 7v4.5h2.5" />,
	),
	table: svg(<path d="M2 3h12v10H2zM2 6.5h12M2 10h12M6.5 3v10M10.5 3v10" />),
	image: svg(<path d="M2 3h12v10H2zM2 11l3.5-3.5 3 3 2-2L14 12" />),
};

// ── the header ─────────────────────────────────────────────────────────────

type WordHeaderProps = {
	docName: string;
	onDocNameChange: (name: string) => void;
	saveState: "saved" | "saving";
	onNew: () => void;
	onReset: () => void;
	onDownload: () => void;
	onInsertImage: () => void;
	/** Reports whether a figure is being edited, for the stencil bar. */
	onFigureActiveChange: (active: boolean) => void;
};

export function WordHeader({
	docName,
	onDocNameChange,
	saveState,
	onNew,
	onReset,
	onDownload,
	onInsertImage,
	onFigureActiveChange,
}: WordHeaderProps) {
	const [toolbar, setToolbar] = useState<ToolbarState>(readToolbarState);
	const figureRef = useRef(false);

	// Cheap: poll the canvas for what the toolbar reflects.
	useEffect(() => {
		const timer = window.setInterval(() => {
			const next = readToolbarState();
			setToolbar((previous) =>
				JSON.stringify(previous) === JSON.stringify(next) ? previous : next,
			);
			if (next.figure !== figureRef.current) {
				figureRef.current = next.figure;
				onFigureActiveChange(next.figure);
			}
		}, 120);
		return () => window.clearInterval(timer);
	}, [onFigureActiveChange]);

	const noParagraph = !toolbar.paragraph;
	const noRange = !toolbar.editing || !toolbar.ranged;
	const setKind = (kind: string) => word({ kind: "setKind", wordKind: kind });
	const toggleKind = (kind: string) =>
		word({ kind: "setKind", wordKind: kind, toggle: true });

	return (
		<div
			style={{
				display: "flex",
				alignItems: "center",
				gap: 2,
				height: 44,
				padding: "0 12px",
				background: "#ffffff",
				borderBottom: "1px solid #dfe3e8",
				font: "13px system-ui, sans-serif",
				color: INK,
				flexShrink: 0,
			}}
			data-testid="word-toolbar"
		>
			<input
				value={docName}
				onChange={(event) => onDocNameChange(event.target.value)}
				style={{
					width: 200,
					height: 28,
					border: "1px solid transparent",
					borderRadius: 4,
					padding: "0 6px",
					font: "600 14px system-ui, sans-serif",
					color: INK,
					background: "transparent",
				}}
				onFocus={(event) => (event.currentTarget.style.borderColor = "#c7c7c7")}
				onBlur={(event) =>
					(event.currentTarget.style.borderColor = "transparent")
				}
				title="文書名"
			/>
			<span style={{ color: "#8a8a8a", fontSize: 12, minWidth: 56 }}>
				{saveState === "saving" ? "保存中…" : "保存済み"}
			</span>
			<Divider />
			<select
				value={toolbar.kind ?? ""}
				disabled={noParagraph}
				onChange={(event) => setKind(event.target.value)}
				data-testid="word-kind"
				title="段落の種類"
				style={{
					height: 28,
					width: 132,
					border: "1px solid #c7c7c7",
					borderRadius: 4,
					background: "#fff",
					color: INK,
					font: "13px system-ui, sans-serif",
				}}
			>
				{toolbar.kind === null && <option value="">段落の種類</option>}
				{WORD_KIND_LABELS.map(({ kind, label }) => (
					<option key={kind} value={kind}>
						{label}
					</option>
				))}
			</select>
			<Button
				title="箇条書き"
				pressed={toolbar.kind === "bullet"}
				disabled={noParagraph}
				onClick={() => toggleKind("bullet")}
				testId="word-bullets"
			>
				{ICONS.bullets}
			</Button>
			<Button
				title="番号付きリスト"
				pressed={toolbar.kind === "numbered"}
				disabled={noParagraph}
				onClick={() => toggleKind("numbered")}
				testId="word-numbered"
			>
				{ICONS.numbers}
			</Button>
			<Divider />
			<Button
				title="太字 (Ctrl+B)"
				pressed={toolbar.bold}
				disabled={noParagraph}
				onClick={() => dispatch({ type: "COMMAND", commandId: "toggleBold" })}
				testId="word-bold"
			>
				<b>B</b>
			</Button>
			<Button
				title="斜体 (Ctrl+I)"
				pressed={toolbar.italic}
				disabled={noParagraph}
				onClick={() => dispatch({ type: "COMMAND", commandId: "toggleItalic" })}
				testId="word-italic"
			>
				<i style={{ fontFamily: "serif", fontSize: 15 }}>I</i>
			</Button>
			<Button
				title="取り消し線"
				pressed={toolbar.strike}
				disabled={noParagraph}
				onClick={() =>
					dispatch({ type: "COMMAND", commandId: "toggleStrikethrough" })
				}
				testId="word-strike"
			>
				{ICONS.strike}
			</Button>
			<Button
				title="インラインコード"
				pressed={toolbar.code}
				disabled={noRange}
				onClick={() => word({ kind: "inline", mark: { mark: "code" } })}
				testId="word-code"
			>
				{ICONS.code}
			</Button>
			<Button
				title="リンク"
				pressed={toolbar.link}
				disabled={noRange}
				onClick={() => {
					const url = toolbar.link
						? ""
						: window.prompt("リンク先の URL", "https://");
					if (url !== null) {
						word({ kind: "inline", mark: { mark: "link", url } });
					}
				}}
				testId="word-link"
			>
				{ICONS.link}
			</Button>
			<Divider />
			<Button
				title="文字色: 赤"
				pressed={toolbar.color === RED}
				disabled={noRange}
				onClick={() =>
					word({ kind: "inline", mark: { mark: "color", color: RED } })
				}
				testId="word-red"
			>
				<span
					style={{
						fontWeight: 700,
						color: RED,
						borderBottom: `3px solid ${RED}`,
						lineHeight: "14px",
					}}
				>
					A
				</span>
			</Button>
			<Button
				title="文字色: 青"
				pressed={toolbar.color === BLUE}
				disabled={noRange}
				onClick={() =>
					word({ kind: "inline", mark: { mark: "color", color: BLUE } })
				}
				testId="word-blue"
			>
				<span
					style={{
						fontWeight: 700,
						color: BLUE,
						borderBottom: `3px solid ${BLUE}`,
						lineHeight: "14px",
					}}
				>
					A
				</span>
			</Button>
			<Button
				title="蛍光ペン"
				pressed={toolbar.highlight}
				disabled={noRange}
				onClick={() =>
					word({ kind: "inline", mark: { mark: "highlight", color: YELLOW } })
				}
				testId="word-highlight"
			>
				<span
					style={{
						background: YELLOW,
						padding: "0 2px",
						display: "inline-flex",
					}}
				>
					{ICONS.highlight}
				</span>
			</Button>
			<Divider />
			<Button
				title="図を挿入"
				onClick={() => word({ kind: "insertFigure" })}
				testId="word-insert-diagram"
			>
				{ICONS.diagram} 図
			</Button>
			<Button
				title="表を挿入（3×3）"
				onClick={() => word({ kind: "insertTable" })}
				testId="word-insert-table"
			>
				{ICONS.table} 表
			</Button>
			<Button
				title="画像を挿入"
				onClick={onInsertImage}
				testId="word-insert-image"
			>
				{ICONS.image} 画像
			</Button>
			<div style={{ flex: 1 }} />
			<Button title="新しい文書" onClick={onNew} testId="word-new">
				新規
			</Button>
			<Button title="見本の文書に戻す" onClick={onReset} testId="word-reset">
				見本に戻す
			</Button>
			<Button
				title=".jis としてダウンロード"
				onClick={onDownload}
				testId="word-download"
			>
				.jis ダウンロード
			</Button>
		</div>
	);
}
