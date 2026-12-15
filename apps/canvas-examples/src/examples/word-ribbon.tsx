// PROTOTYPE: a Word-like header (title row, ribbon tabs, the ホーム ribbon) for
// the word-mode example. Host-side only: it talks to the canvas through the
// prototype's window bridge (window.__jiscribeWord).
import { useEffect, useRef, useState } from "react";

type Run = {
	text: string;
	fontSize?: number;
	fontWeight?: string;
	fontStyle?: string;
	textDecoration?: string;
	fontColor?: string;
	fontFamily?: string;
};
type Slot = Omit<Run, "text"> & { text: string | Run[]; textAlign?: string };
type BridgeState = {
	selection: { objectIds: string[] };
	mode: { kind: string; draft?: { text: string | Run[]; selection?: { start: number; end: number } } };
	history: { past: unknown[]; future: unknown[] };
	objects: Record<string, { type: string; parentId?: string; text?: Record<string, Slot> }>;
};
type Bridge = {
	dispatch: (action: unknown) => void;
	getState: () => BridgeState;
};

const bridge = (): Bridge | undefined =>
	(globalThis as { __jiscribeWord?: Bridge }).__jiscribeWord;

const dispatch = (action: unknown) => bridge()?.dispatch(action);
const word = (op: Record<string, unknown>) => dispatch({ type: "WORD", op });
const styleIntent = (intent: Record<string, unknown>) =>
	dispatch({ type: "STYLE_INTENT", intent, commit: true });

const FONT_FAMILIES = [
	{ label: "Source Sans（ゴシック）", stack: '"Source Sans 3", "Noto Sans JP", sans-serif' },
	{ label: "Source Serif（明朝）", stack: '"Source Serif 4", "Noto Serif JP", serif' },
	{ label: "Source Code Pro（等幅）", stack: '"Source Code Pro", "Noto Sans JP", monospace' },
	{ label: "Caveat（手書き）", stack: 'Caveat, "Klee One", cursive' },
];
const FONT_SIZES = [10, 12, 14, 16, 18, 19, 20, 24, 28, 32, 40, 48];
const COLORS = ["#1f2933", "#c0392b", "#d35400", "#1e8449", "#1f6fd1", "#7d3c98", "#7f8c8d"];

type StyleName = "body" | "title" | "h1" | "h2";

/** What the ribbon reflects: the paragraph being edited, at the caret. */
type RibbonState = {
	paragraph: boolean;
	editing: boolean;
	style: StyleName | null;
	bullet: boolean;
	bold: boolean;
	italic: boolean;
	underline: boolean;
	fontSize: number | null;
	fontFamily: string | null;
	fontColor: string | null;
	align: string;
	canUndo: boolean;
	canRedo: boolean;
	figure: boolean;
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

const readRibbonState = (): RibbonState => {
	const state = bridge()?.getState();
	const empty: RibbonState = {
		paragraph: false,
		editing: false,
		style: null,
		bullet: false,
		bold: false,
		italic: false,
		underline: false,
		fontSize: null,
		fontFamily: null,
		fontColor: null,
		align: "left",
		canUndo: false,
		canRedo: false,
		figure: false,
	};
	if (!state) {
		return empty;
	}
	empty.canUndo = state.history.past.length > 0 || state.mode.kind === "textEdit";
	empty.canRedo = state.history.future.length > 0;
	empty.figure = state.selection.objectIds.some((id) => {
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
	if (state.selection.objectIds.length !== 1 || object?.type !== "text" || parent?.type !== "flow") {
		return empty;
	}
	const slot = object.text?.body as Slot;
	const editing = state.mode.kind === "textEdit";
	const text = editing && state.mode.draft ? state.mode.draft.text : slot.text;
	const plain = typeof text === "string" ? text : text.map((run) => run.text).join("");
	const selection = editing ? state.mode.draft?.selection : undefined;
	const caret = selection ? Math.max(0, selection.start === selection.end ? selection.start - 1 : selection.start) : 0;
	const run = runAt(text, caret) ?? {};
	const size = slot.fontSize ?? 16;
	const fontSize = (run as Run).fontSize ?? size;
	const weight = (run as Run).fontWeight ?? slot.fontWeight ?? "normal";
	return {
		...empty,
		paragraph: true,
		editing,
		style: size >= 30 ? "title" : size >= 22 ? "h1" : size >= 18 ? "h2" : "body",
		bullet: plain.startsWith("•"),
		bold: weight === "bold" || Number(weight) >= 600,
		italic: ((run as Run).fontStyle ?? slot.fontStyle) === "italic",
		underline: ((run as Run).textDecoration ?? slot.textDecoration ?? "").includes("underline"),
		fontSize,
		fontFamily: (run as Run).fontFamily ?? slot.fontFamily ?? FONT_FAMILIES[0].stack,
		fontColor: (run as Run).fontColor ?? slot.fontColor ?? null,
		align: slot.textAlign ?? "left",
	};
};

// ── visual pieces ──────────────────────────────────────────────────────────

const ACCENT = "#185abd";
const INK = "#242424";

/** Keeps the caret in the editor: a press here never takes the focus. */
const keepCaret = (event: React.MouseEvent | React.PointerEvent) => {
	const target = event.target as HTMLElement;
	if (!target.closest("select, input")) {
		event.preventDefault();
	}
};

type IconButtonProps = {
	title: string;
	pressed?: boolean;
	disabled?: boolean;
	onClick?: () => void;
	children: React.ReactNode;
	wide?: boolean;
	testId?: string;
};

const IconButton = ({ title, pressed, disabled, onClick, children, wide, testId }: IconButtonProps) => (
	<button
		type="button"
		title={disabled ? `${title}（試作では未対応）` : title}
		aria-pressed={pressed}
		disabled={disabled}
		data-testid={testId}
		onMouseDown={keepCaret}
		onClick={onClick}
		style={{
			minWidth: wide ? undefined : 28,
			height: 28,
			padding: wide ? "0 8px" : 0,
			display: "inline-flex",
			alignItems: "center",
			justifyContent: "center",
			gap: 4,
			border: `1px solid ${pressed ? "#9bb8e6" : "transparent"}`,
			borderRadius: 4,
			background: pressed ? "#dce7f7" : "transparent",
			color: disabled ? "#b3b3b3" : INK,
			cursor: disabled ? "default" : "pointer",
			font: "13px 'Segoe UI', system-ui, sans-serif",
		}}
		onMouseEnter={(event) => {
			if (!disabled && !pressed) event.currentTarget.style.background = "#f0f0f0";
		}}
		onMouseLeave={(event) => {
			if (!pressed) event.currentTarget.style.background = "transparent";
		}}
	>
		{children}
	</button>
);

const Group = ({ caption, children }: { caption: string; children: React.ReactNode }) => (
	<div
		style={{
			display: "flex",
			flexDirection: "column",
			alignItems: "stretch",
			padding: "4px 10px 2px",
			borderRight: "1px solid #e1e1e1",
		}}
	>
		<div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", gap: 4 }}>
			{children}
		</div>
		<div style={{ textAlign: "center", fontSize: 11, color: "#616161", paddingTop: 3 }}>{caption}</div>
	</div>
);

const Row = ({ children }: { children: React.ReactNode }) => (
	<div style={{ display: "flex", alignItems: "center", gap: 2 }}>{children}</div>
);

const svg = (path: React.ReactNode) => (
	<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round">
		{path}
	</svg>
);

const ICONS = {
	undo: svg(<path d="M5 4 2 7l3 3M2.5 7H10a3.5 3.5 0 0 1 0 7H7" />),
	redo: svg(<path d="m11 4 3 3-3 3M13.5 7H6a3.5 3.5 0 0 0 0 7h3" />),
	alignLeft: svg(<path d="M2 3h12M2 6.3h8M2 9.6h12M2 13h8" />),
	alignCenter: svg(<path d="M2 3h12M4 6.3h8M2 9.6h12M4 13h8" />),
	alignRight: svg(<path d="M2 3h12M6 6.3h8M2 9.6h12M6 13h8" />),
	justify: svg(<path d="M2 3h12M2 6.3h12M2 9.6h12M2 13h12" />),
	bullets: svg(
		<>
			<circle cx="2.5" cy="4" r="0.9" fill="currentColor" stroke="none" />
			<circle cx="2.5" cy="8" r="0.9" fill="currentColor" stroke="none" />
			<circle cx="2.5" cy="12" r="0.9" fill="currentColor" stroke="none" />
			<path d="M5.5 4H14M5.5 8H14M5.5 12H14" />
		</>,
	),
	numbers: svg(<path d="M2 3.5h1v3M6 4h8M6 8h8M6 12h8M1.8 10.5h1.6l-1.6 2.5h1.7" />),
	indentLess: svg(<path d="M2 3h12M7 6.3h7M7 9.6h7M2 13h12M4.5 6 2.5 8l2 2" />),
	indentMore: svg(<path d="M2 3h12M7 6.3h7M7 9.6h7M2 13h12M2.5 6l2 2-2 2" />),
	lineSpacing: svg(<path d="M7 3h7M7 8h7M7 13h7M3.5 2v12M2 4l1.5-2L5 4M2 12l1.5 2L5 12" />),
	highlight: svg(<path d="m4 11 6-6 2 2-6 6H4v-2ZM3 15h10" />),
	strike: svg(<path d="M2 8h12M11 4.5C10.5 3.5 9.4 3 8 3 6.3 3 5 3.8 5 5.2c0 1 .6 1.6 2 2M5 11c.5 1.2 1.7 2 3.2 2 1.8 0 3-.9 3-2.3" />),
	diagram: svg(<path d="M1.5 5h4v4h-4zM10.5 2.5h4v4h-4zM10.5 9.5h4v4h-4zM5.5 7h2.5v-2.5h2.5M8 7v4.5h2.5" />),
	table: svg(<path d="M2 3h12v10H2zM2 6.5h12M2 10h12M6.5 3v10M10.5 3v10" />),
	image: svg(<path d="M2 3h12v10H2zM2 11l3.5-3.5 3 3 2-2L14 12" />),
	clear: svg(<path d="M3 3h8M7 3l-2 10M10 9l4 4M14 9l-4 4" />),
};

const selectStyle: React.CSSProperties = {
	height: 26,
	border: "1px solid #c7c7c7",
	borderRadius: 3,
	background: "#fff",
	color: INK,
	font: "12.5px 'Segoe UI', system-ui, sans-serif",
	padding: "0 4px",
};

const STYLE_TILES: { style: StyleName; label: string; preview: React.CSSProperties }[] = [
	{ style: "body", label: "標準", preview: { fontSize: 13 } },
	{ style: "title", label: "表題", preview: { fontSize: 17, fontWeight: 700, whiteSpace: "nowrap" } },
	{ style: "h1", label: "見出し 1", preview: { fontSize: 15, fontWeight: 700, color: "#1f3864" } },
	{ style: "h2", label: "見出し 2", preview: { fontSize: 13.5, fontWeight: 700, color: "#2f5496" } },
];

// ── the header ─────────────────────────────────────────────────────────────

type WordHeaderProps = {
	docName: string;
	onDocNameChange: (name: string) => void;
	saveState: "saved" | "saving";
	onNew: () => void;
	onReset: () => void;
	onDownload: () => void;
	/** Reports whether a figure is being edited, for the stencil bar. */
	onFigureActiveChange: (active: boolean) => void;
};

type Tab = "file" | "home" | "insert";

export function WordHeader({
	docName,
	onDocNameChange,
	saveState,
	onNew,
	onReset,
	onDownload,
	onFigureActiveChange,
}: WordHeaderProps) {
	const [tab, setTab] = useState<Tab>("home");
	const [ribbon, setRibbon] = useState<RibbonState>(readRibbonState);
	const [colorOpen, setColorOpen] = useState(false);
	const [lastColor, setLastColor] = useState("#c0392b");
	const figureRef = useRef(false);

	// Cheap: poll the canvas for what the ribbon reflects.
	useEffect(() => {
		const timer = window.setInterval(() => {
			const next = readRibbonState();
			setRibbon((previous) =>
				JSON.stringify(previous) === JSON.stringify(next) ? previous : next,
			);
			if (next.figure !== figureRef.current) {
				figureRef.current = next.figure;
				onFigureActiveChange(next.figure);
			}
		}, 120);
		return () => window.clearInterval(timer);
	}, [onFigureActiveChange]);

	const history = (commandId: "undo" | "redo") => {
		if (bridge()?.getState().mode.kind === "textEdit") {
			dispatch({ type: "END_TEXT_EDIT", commit: true });
		}
		dispatch({ type: "COMMAND", commandId });
	};

	const text = !ribbon.paragraph;

	const tabButton = (id: Tab, label: string) => (
		<button
			type="button"
			onMouseDown={keepCaret}
			onClick={() => setTab(id)}
			data-testid={`word-tab-${id}`}
			style={{
				border: "none",
				background: "transparent",
				padding: "6px 12px 5px",
				font: "13px 'Segoe UI', system-ui, sans-serif",
				color: tab === id ? ACCENT : INK,
				fontWeight: tab === id ? 600 : 400,
				borderBottom: `3px solid ${tab === id ? ACCENT : "transparent"}`,
				cursor: "pointer",
			}}
		>
			{label}
		</button>
	);

	return (
		<header
			data-text-editor-focus-scope=""
			data-testid="word-header"
			style={{ flex: "none", background: "#fff", color: INK, userSelect: "none" }}
		>
			{/* Title row */}
			<div
				style={{
					height: 40,
					display: "flex",
					alignItems: "center",
					gap: 10,
					padding: "0 14px",
					background: "#f3f3f3",
					borderBottom: "1px solid #e5e5e5",
				}}
			>
				<div
					style={{
						width: 22,
						height: 22,
						borderRadius: 4,
						background: ACCENT,
						color: "#fff",
						display: "grid",
						placeItems: "center",
						font: "700 13px 'Segoe UI', system-ui, sans-serif",
					}}
				>
					J
				</div>
				<span style={{ fontSize: 13, color: "#616161" }}>Jiscribe 文書</span>
				<span style={{ color: "#c7c7c7" }}>/</span>
				<input
					value={docName}
					onChange={(event) => onDocNameChange(event.target.value)}
					onKeyDown={(event) => {
						if (event.key === "Enter") event.currentTarget.blur();
					}}
					aria-label="文書名"
					data-testid="word-doc-name"
					style={{
						border: "1px solid transparent",
						borderRadius: 3,
						background: "transparent",
						font: "600 13.5px 'Segoe UI', system-ui, sans-serif",
						color: INK,
						padding: "3px 6px",
						width: Math.max(80, docName.length * 9 + 24),
					}}
					onFocus={(event) => (event.currentTarget.style.borderColor = "#9bb8e6")}
					onBlur={(event) => (event.currentTarget.style.borderColor = "transparent")}
				/>
				<span style={{ flex: 1 }} />
				<span style={{ fontSize: 12, color: "#616161" }} data-testid="word-save-state">
					{saveState === "saving" ? "保存中…" : "✓ このブラウザに保存済み"}
				</span>
				<IconButton title="ダウンロード (.jis)" wide onClick={onDownload}>
					⤓ ダウンロード .jis
				</IconButton>
			</div>

			{/* Tab row */}
			<div style={{ display: "flex", alignItems: "flex-end", padding: "0 10px", borderBottom: "1px solid #e1e1e1" }}>
				{tabButton("file", "ファイル")}
				{tabButton("home", "ホーム")}
				{tabButton("insert", "挿入")}
				{(["デザイン", "レイアウト", "校閲", "表示"] as const).map((label) => (
					<span key={label} style={{ padding: "6px 12px 8px", fontSize: 13, color: "#b3b3b3" }} title="試作では未対応">
						{label}
					</span>
				))}
			</div>

			{/* Ribbon */}
			<div
				onMouseDown={keepCaret}
				style={{
					height: 84,
					display: "flex",
					alignItems: "stretch",
					padding: "2px 6px",
					borderBottom: "1px solid #d6d6d6",
					boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
					overflowX: "auto",
				}}
			>
				{tab === "file" && (
					<Group caption="文書">
						<Row>
							<IconButton title="新規の白紙の文書" wide onClick={onNew} testId="word-new">
								新規（白紙）
							</IconButton>
							<IconButton title="見本の文書に戻す" wide onClick={onReset} testId="word-reset">
								見本に戻す
							</IconButton>
							<IconButton title="ダウンロード (.jis)" wide onClick={onDownload}>
								ダウンロード .jis
							</IconButton>
						</Row>
						<Row>
							<IconButton title="開く" wide disabled>
								開く…
							</IconButton>
							<IconButton title="印刷" wide disabled>
								印刷
							</IconButton>
							<IconButton title="PDF として書き出す" wide disabled>
								PDF
							</IconButton>
						</Row>
					</Group>
				)}

				{tab === "insert" && (
					<>
						<Group caption="図">
							<Row>
								<IconButton title="図を挿入" wide onClick={() => word({ kind: "insertFigure" })} testId="word-insert-diagram-2">
									{ICONS.diagram} 図（ダイアグラム）
								</IconButton>
							</Row>
							<Row>
								<IconButton title="画像" wide disabled>
									{ICONS.image} 画像
								</IconButton>
							</Row>
						</Group>
						<Group caption="表">
							<Row>
								<IconButton title="表" wide disabled>
									{ICONS.table} 表
								</IconButton>
							</Row>
						</Group>
					</>
				)}

				{tab === "home" && (
					<>
						<Group caption="元に戻す">
							<Row>
								<IconButton title="元に戻す (Ctrl+Z)" disabled={!ribbon.canUndo} onClick={() => history("undo")} testId="word-undo">
									{ICONS.undo}
								</IconButton>
							</Row>
							<Row>
								<IconButton title="やり直し (Ctrl+Y)" disabled={!ribbon.canRedo} onClick={() => history("redo")} testId="word-redo">
									{ICONS.redo}
								</IconButton>
							</Row>
						</Group>

						<Group caption="フォント">
							<Row>
								<select
									aria-label="フォント"
									disabled={text}
									value={FONT_FAMILIES.find((family) => family.stack === ribbon.fontFamily)?.stack ?? FONT_FAMILIES[0].stack}
									onChange={(event) => styleIntent({ kind: "fontFamily", family: event.target.value })}
									style={{ ...selectStyle, width: 170 }}
								>
									{FONT_FAMILIES.map((family) => (
										<option key={family.stack} value={family.stack}>
											{family.label}
										</option>
									))}
								</select>
								<select
									aria-label="フォント サイズ"
									data-testid="word-font-size"
									disabled={text}
									value={ribbon.fontSize ?? 16}
									onChange={(event) => styleIntent({ kind: "fontSize", size: Number(event.target.value) })}
									style={{ ...selectStyle, width: 54 }}
								>
									{[...new Set([...FONT_SIZES, ribbon.fontSize ?? 16])]
										.sort((a, b) => a - b)
										.map((size) => (
											<option key={size} value={size}>
												{size}
											</option>
										))}
								</select>
							</Row>
							<Row>
								<IconButton title="太字 (Ctrl+B)" pressed={ribbon.bold} disabled={text} onClick={() => dispatch({ type: "COMMAND", commandId: "toggleBold" })} testId="word-bold">
									<b style={{ fontFamily: "Georgia, serif" }}>B</b>
								</IconButton>
								<IconButton title="斜体 (Ctrl+I)" pressed={ribbon.italic} disabled={text} onClick={() => dispatch({ type: "COMMAND", commandId: "toggleItalic" })}>
									<i style={{ fontFamily: "Georgia, serif" }}>I</i>
								</IconButton>
								<IconButton title="下線 (Ctrl+U)" pressed={ribbon.underline} disabled={text} onClick={() => dispatch({ type: "COMMAND", commandId: "toggleUnderline" })}>
									<u style={{ fontFamily: "Georgia, serif" }}>U</u>
								</IconButton>
								<IconButton title="取り消し線" disabled={text} onClick={() => dispatch({ type: "COMMAND", commandId: "toggleStrikethrough" })}>
									{ICONS.strike}
								</IconButton>
								<span style={{ width: 1, height: 18, background: "#e1e1e1", margin: "0 3px" }} />
								<IconButton title="蛍光ペン" disabled>
									{ICONS.highlight}
								</IconButton>
								<div style={{ position: "relative", display: "inline-flex" }}>
									<IconButton title="フォントの色" disabled={text} onClick={() => styleIntent({ kind: "fontColor", color: lastColor })}>
										<span style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", lineHeight: 1 }}>
											<span style={{ fontFamily: "Georgia, serif", fontSize: 14 }}>A</span>
											<span style={{ width: 14, height: 3, background: lastColor, marginTop: 1 }} />
										</span>
									</IconButton>
									<IconButton title="フォントの色を選ぶ" disabled={text} onClick={() => setColorOpen((open) => !open)}>
										<span style={{ fontSize: 9 }}>▾</span>
									</IconButton>
									{colorOpen && (
										<div
											style={{
												position: "absolute",
												top: 30,
												left: 0,
												zIndex: 10,
												background: "#fff",
												border: "1px solid #d6d6d6",
												boxShadow: "0 4px 12px rgba(0,0,0,0.12)",
												padding: 6,
												display: "grid",
												gridTemplateColumns: "repeat(7, 18px)",
												gap: 4,
											}}
										>
											{COLORS.map((color) => (
												<button
													key={color}
													type="button"
													title={color}
													onMouseDown={keepCaret}
													onClick={() => {
														setLastColor(color);
														setColorOpen(false);
														styleIntent({ kind: "fontColor", color });
													}}
													style={{ width: 18, height: 18, border: "1px solid #ccc", background: color, cursor: "pointer", padding: 0 }}
												/>
											))}
										</div>
									)}
								</div>
								<IconButton title="書式のクリア" disabled>
									{ICONS.clear}
								</IconButton>
							</Row>
						</Group>

						<Group caption="段落">
							<Row>
								<IconButton title="箇条書き" pressed={ribbon.bullet} disabled={text} onClick={() => word({ kind: "toggleBullet" })} testId="word-bullets">
									{ICONS.bullets}
								</IconButton>
								<IconButton title="段落番号" disabled>
									{ICONS.numbers}
								</IconButton>
								<IconButton title="インデントを減らす" disabled>
									{ICONS.indentLess}
								</IconButton>
								<IconButton title="インデントを増やす" disabled>
									{ICONS.indentMore}
								</IconButton>
							</Row>
							<Row>
								{(
									[
										["left", "左揃え", ICONS.alignLeft],
										["center", "中央揃え", ICONS.alignCenter],
										["right", "右揃え", ICONS.alignRight],
									] as const
								).map(([align, label, icon]) => (
									<IconButton
										key={align}
										title={label}
										pressed={ribbon.paragraph && ribbon.align === align}
										disabled={text}
										onClick={() => styleIntent({ kind: "textAlign", align })}
										testId={`word-align-${align}`}
									>
										{icon}
									</IconButton>
								))}
								<IconButton title="両端揃え" disabled>
									{ICONS.justify}
								</IconButton>
								<IconButton title="行と段落の間隔" disabled>
									{ICONS.lineSpacing}
								</IconButton>
							</Row>
						</Group>

						<Group caption="スタイル">
							<div style={{ display: "flex", gap: 4, alignItems: "stretch" }}>
								{STYLE_TILES.map(({ style, label, preview }) => {
									const active = ribbon.paragraph && ribbon.style === style && !ribbon.bullet;
									return (
										<button
											key={style}
											type="button"
											disabled={text}
											data-testid={`word-style-${style}`}
											aria-pressed={active}
											onMouseDown={keepCaret}
											onClick={() => word({ kind: "setStyle", style })}
											style={{
												width: 74,
												height: 52,
												border: `1px solid ${active ? ACCENT : "#e1e1e1"}`,
												outline: active ? `1px solid ${ACCENT}` : "none",
												borderRadius: 2,
												background: active ? "#f3f7fd" : "#fff",
												display: "flex",
												flexDirection: "column",
												alignItems: "flex-start",
												justifyContent: "space-between",
												padding: "4px 6px",
												cursor: text ? "default" : "pointer",
												opacity: text ? 0.55 : 1,
											}}
										>
											<span style={{ fontFamily: "'Source Sans 3', 'Noto Sans JP', sans-serif", color: INK, lineHeight: 1.1, ...preview }}>
												あア Aa
											</span>
											<span style={{ fontSize: 10.5, color: "#616161" }}>{label}</span>
										</button>
									);
								})}
							</div>
						</Group>

						<Group caption="挿入">
							<Row>
								<IconButton title="現在の段落の下に図を挿入" wide onClick={() => word({ kind: "insertFigure" })} testId="word-insert-diagram">
									{ICONS.diagram} 図を挿入
								</IconButton>
							</Row>
							<Row>
								<IconButton title="表" wide disabled>
									{ICONS.table} 表
								</IconButton>
							</Row>
						</Group>
					</>
				)}
			</div>
		</header>
	);
}
