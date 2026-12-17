// PROTOTYPE: the sample document of the word-mode example — a system design
// document written with paragraph kinds, automatic numbering, tables placed in
// the flow directly, and captions. Numbers and list markers are drawn by the
// canvas, so the text holds none of them.
import type { CanvasDoc } from "@jiscribe/canvas";

export const SAMPLE_DOC_NAME = "受注管理システム 基本設計書";

type Kind =
	| "title"
	| "h1"
	| "h2"
	| "h3"
	| "body"
	| "bullet"
	| "numbered"
	| "quote"
	| "code"
	| "figCaption"
	| "tableCaption";

type Run = { text: string } & Record<string, string>;

const p = (
	id: string,
	text: string | Run[],
	kind: Kind = "body",
	level = 0,
) => ({
	id,
	type: "text",
	x: 0,
	y: 0,
	textLayout: "block",
	width: 720,
	text,
	...(kind !== "body" || level > 0
		? { meta: { wordKind: kind, ...(level > 0 ? { wordLevel: level } : {}) } }
		: {}),
});

const link = (
	id: string,
	from: string,
	fromSide: string,
	to: string,
	toSide: string,
	extra: Record<string, unknown> = {},
) => ({
	id,
	type: "connector",
	endArrow: "FilledTriangle",
	source: {
		owner: { id: from },
		anchor: { kind: "edge", side: fromSide, t: 0.5 },
	},
	target: { owner: { id: to }, anchor: { kind: "edge", side: toSide, t: 0.5 } },
	...extra,
});

/** An AWS Architecture Icon, its label hanging under it. */
const aws = (id: string, x: number, y: number, icon: string, text: string) => ({
	id,
	type: "awsIcon",
	x,
	y,
	width: 64,
	height: 64,
	icon,
	text,
});

/** An AWS boundary frame (VPC, subnet, …); it surrounds by geometry alone. */
const awsGroup = (
	id: string,
	kind: string,
	x: number,
	y: number,
	w: number,
	h: number,
	text: string,
) => ({ id, type: "awsGroup", kind, x, y, width: w, height: h, text });

/** A connector leaving / reaching an edge at a point other than its middle. */
const at = (id: string, side: string, t: number) => ({
	owner: { id },
	anchor: { kind: "edge", side, t },
});

/** A connector's label, lifted off its line. */
const caption = (text: string, position?: number) => ({
	label: { text, fontSize: 12, offset: -10, ...(position ? { position } : {}) },
});

/** Shape and line colours of the drawn figures, by role, the same role the same colour in every figure. */
const INK = "#3d4754";
const LINE = "#5f6b7a";
const ROLE = {
	/** People, and where a flow starts and ends. */
	actor: { fill: "#f1f3f5", stroke: "#6b7684" },
	/** This system: its servers, its processing steps, its states. */
	system: { fill: "#e8f1fb", stroke: "#4a7fb5" },
	/** Stored data. */
	data: { fill: "#e9f5ec", stroke: "#4f8a5b" },
	/** Existing systems, and the exceptions a flow takes (hold, cancel). */
	external: { fill: "#fdf4e4", stroke: "#b8862f" },
} as const;

/** One shape of a figure in its role's colours; rect geometry (x/y/width/height). */
const node = (
	id: string,
	type: string,
	role: keyof typeof ROLE,
	x: number,
	y: number,
	w: number,
	h: number,
	text: string,
	extra: Record<string, unknown> = {},
) => ({
	id,
	type,
	x,
	y,
	width: w,
	height: h,
	text,
	...ROLE[role],
	strokeWidth: 1.5,
	fontColor: INK,
	fontSize: 14,
	...(type === "rect" ? { rx: 6 } : {}),
	...extra,
});

/** A state diagram's start / end mark: a dot, or a dot in a ring. */
const mark = (id: string, cx: number, cy: number, r: number, ring = false) => ({
	id,
	type: "ellipse",
	cx,
	cy,
	rx: r,
	ry: r,
	text: "",
	fill: ring ? "#ffffff" : INK,
	stroke: INK,
	strokeWidth: 1.5,
});

/** A connector of the drawn figures: thin, grey, right-angled; its label lifted off the line. */
const flowLink = (
	id: string,
	from: string,
	fromSide: string,
	to: string,
	toSide: string,
	options: {
		label?: string;
		position?: number;
		offset?: number;
		fromT?: number;
		toT?: number;
		dashed?: boolean;
	} = {},
) => ({
	...link(id, from, fromSide, to, toSide),
	source: at(from, fromSide, options.fromT ?? 0.5),
	target: at(to, toSide, options.toT ?? 0.5),
	stroke: LINE,
	strokeWidth: 1.25,
	...(options.dashed ? { strokeDashType: "dashed" } : {}),
	...(options.label
		? {
				label: {
					text: options.label,
					fontSize: 12,
					fontColor: INK,
					// The page is white, but an unfilled label takes the canvas colour.
					fill: "#ffffff",
					offset: options.offset ?? -13,
					...(options.position ? { position: options.position } : {}),
				},
			}
		: {}),
});

const HEAD = (text: string) => ({ text, fill: "#e8edf4", fontWeight: "bold" });
const ROW_H = 36;

/** A table placed in the flow directly, the first row its header. */
const table = (id: string, widths: number[], rows: string[][]) => ({
	id: `tbl-${id}`,
	type: "table",
	x: 0,
	y: 0,
	strokeWidth: 1,
	fill: "#ffffff",
	stroke: "#8a94a3",
	columns: widths.map((width) => ({ width })),
	rows: rows.map(() => ({ height: ROW_H })),
	cells: rows.map((row, i) => (i === 0 ? row.map(HEAD) : row)),
});

const bold = (text: string): Run => ({ text, fontWeight: "bold" });
const plain = (text: string): Run => ({ text });

export const createSampleDoc = (): CanvasDoc => {
	const children = [
		p("title", "受注管理システム 基本設計書", "title"),
		p("meta1", "文書番号 OMS-BD-001　／　版 1.2　／　2026年12月16日"),
		p(
			"meta2",
			"作成：開発チーム　／　レビュー：アーキテクチャ会議　／　承認：情報システム部",
		),

		p("rev-cap", [bold("改訂履歴")]),
		table(
			"rev",
			[70, 130, 380, 140],
			[
				["版", "日付", "改訂内容", "作成者"],
				["1.0", "2026/10/01", "初版", "開発チーム"],
				[
					"1.1",
					"2026/11/12",
					"与信保留の業務フローを追加（3 章）",
					"開発チーム",
				],
				[
					"1.2",
					"2026/12/16",
					"外部インターフェースの再試行条件を変更（5 章）",
					"開発チーム",
				],
			],
		),

		p("h1", "目的と適用範囲", "h1"),
		p("p1", [
			plain(
				"本書は、現行の表計算ベースの受注業務を置き換える受注管理システム（以下「",
			),
			bold("本システム"),
			plain(
				"」）の基本設計を定める。対象は、営業部門による受注登録から、与信確認・在庫引当を経て、物流部門へ出荷を指示するまでの業務とする。",
			),
		]),
		p("p1b", [
			plain("請求・入金消込は既存の会計システムが担うため"),
			{ text: "本書の対象外", fontColor: "#c0392b" },
			plain("とし、連携インターフェースのみを 5 章で定める。"),
		]),

		p("h2", "システム構成", "h1"),
		p(
			"p2",
			"本システムは Web アプリケーションとして構築し、利用者はブラウザから社内ネットワーク経由で利用する。アプリケーションサーバは 2 台構成とし、ロードバランサで振り分ける。データベースは主系・待機系の 2 台で構成する。",
		),
		{
			id: "fig-arch",
			type: "figure",
			x: 0,
			y: 0,
			width: 720,
			height: 300,
			children: [
				node(
					"a-user",
					"rect",
					"actor",
					0,
					145,
					100,
					54,
					"利用者\n（ブラウザ）",
				),
				node("a-lb", "rect", "system", 150, 145, 100, 54, "ロード\nバランサ"),
				node("a-ap1", "rect", "system", 300, 80, 110, 54, "AP サーバ #1"),
				node("a-ap2", "rect", "system", 300, 210, 110, 54, "AP サーバ #2"),
				node("a-db", "db", "data", 460, 72, 100, 70, "DB\n（主系）"),
				node("a-db2", "db", "data", 460, 202, 100, 70, "DB\n（待機系）"),
				node("a-stock", "rect", "external", 620, 0, 100, 54, "在庫\nシステム", {
					strokeDashType: "dashed",
				}),
				node("a-acct", "rect", "external", 620, 80, 100, 54, "会計\nシステム", {
					strokeDashType: "dashed",
				}),
			],
		},
		p("cap-arch", "システム構成（破線は既存システム）", "figCaption"),
		p(
			"p2-aws",
			"本番環境は AWS の東京リージョン上に構築する。アプリケーションは 2 つのアベイラビリティゾーンに分けた ECS（Fargate）で動かし、データベースは Aurora の主系・待機系とする。会計システムへの連携はキューを介して非同期に行う。",
		),
		{
			id: "fig-aws",
			type: "figure",
			x: 0,
			y: 0,
			width: 720,
			height: 400,
			children: [
				// Frames first, so the icons are drawn over them.
				awsGroup(
					"w-cloud",
					"aws-cloud",
					140,
					10,
					1450,
					860,
					"AWS クラウド（東京リージョン）",
				),
				awsGroup("w-vpc", "vpc", 390, 50, 800, 800, "VPC（10.0.0.0/16）"),
				awsGroup(
					"w-az-a",
					"availability-zone",
					420,
					110,
					750,
					340,
					"アベイラビリティゾーン a",
				),
				awsGroup(
					"w-az-c",
					"availability-zone",
					420,
					480,
					750,
					350,
					"アベイラビリティゾーン c",
				),
				awsGroup("w-pub-a", "public-subnet", 440, 155, 170, 280, "パブリック"),
				awsGroup(
					"w-pri-a",
					"private-subnet",
					650,
					155,
					240,
					280,
					"AP サブネット",
				),
				awsGroup(
					"w-db-a",
					"private-subnet",
					910,
					155,
					240,
					280,
					"DB サブネット",
				),
				awsGroup("w-pub-c", "public-subnet", 440, 525, 170, 290, "パブリック"),
				awsGroup(
					"w-pri-c",
					"private-subnet",
					650,
					525,
					240,
					290,
					"AP サブネット",
				),
				awsGroup(
					"w-db-c",
					"private-subnet",
					910,
					525,
					240,
					290,
					"DB サブネット",
				),
				awsGroup("w-ops", "generic", 1230, 470, 340, 380, "運用・監視"),
				awsGroup(
					"w-dc",
					"corporate-data-center",
					1620,
					20,
					200,
					320,
					"社内データセンター",
				),

				aws("w-user", 40, 200, "general/users", "利用者"),
				aws("w-r53", 240, 70, "service/amazon-route-53", "Route 53"),
				aws("w-cf", 240, 200, "service/amazon-cloudfront", "CloudFront"),
				aws("w-waf", 240, 330, "service/aws-waf", "WAF"),
				aws(
					"w-s3web",
					300,
					480,
					"service/amazon-simple-storage-service",
					"S3（静的）",
				),
				aws("w-igw", 358, 200, "resource/amazon-vpc/internet-gateway", "IGW"),
				aws(
					"w-alb",
					508,
					200,
					"resource/elastic-load-balancing/application-load-balancer",
					"ALB",
				),
				aws(
					"w-nat-a",
					508,
					330,
					"resource/amazon-vpc/nat-gateway",
					"NAT Gateway",
				),
				aws(
					"w-nat-c",
					508,
					620,
					"resource/amazon-vpc/nat-gateway",
					"NAT Gateway",
				),
				aws("w-ap1", 790, 200, "service/aws-fargate", "AP #1（ECS）"),
				aws("w-cache", 810, 690, "service/amazon-elasticache", "ElastiCache"),
				aws("w-ap2", 760, 560, "service/aws-fargate", "AP #2（ECS）"),
				aws("w-db1", 1000, 330, "service/amazon-aurora", "Aurora（主系）"),
				aws("w-db2", 1060, 560, "service/amazon-aurora", "Aurora（待機系）"),
				aws("w-sqs", 1250, 184, "service/amazon-simple-queue-service", "SQS"),
				aws("w-lambda", 1420, 184, "service/aws-lambda", "Lambda"),
				aws("w-acct", 1690, 184, "general/server", "会計システム"),
				aws("w-stock", 1690, 70, "general/server", "在庫システム"),
				aws("w-cw", 1270, 710, "service/amazon-cloudwatch", "CloudWatch"),
				aws(
					"w-sm",
					1440,
					710,
					"service/aws-secrets-manager",
					"Secrets Manager",
				),
				aws(
					"w-s3bk",
					1270,
					560,
					"service/amazon-simple-storage-service",
					"S3（バックアップ）",
				),
				aws("w-backup", 1440, 560, "service/aws-backup", "AWS Backup"),
			],
		},
		p("cap-aws", "AWS 上の本番環境の構成", "figCaption"),

		p("h3", "業務フロー", "h1"),
		p(
			"p3",
			"受注は営業担当者が登録し、与信と在庫の確認を通過したものだけが出荷指示に進む。与信限度額を超える受注は保留とし、営業部長の承認を得てから再判定する。",
		),
		{
			id: "fig-flow",
			type: "figure",
			x: 0,
			y: 0,
			width: 720,
			height: 250,
			children: [
				node("f-order", "rect", "system", 0, 34, 92, 52, "受注登録"),
				node("f-credit", "diamond", "system", 128, 20, 160, 80, "与信 OK？"),
				node("f-stock", "rect", "system", 336, 34, 92, 52, "在庫引当"),
				node("f-ship", "rect", "system", 464, 34, 92, 52, "出荷指示"),
				node("f-done", "stadium", "actor", 592, 38, 124, 44, "出荷完了"),
				node(
					"f-hold",
					"rect",
					"external",
					133,
					150,
					150,
					56,
					"保留\n（部長承認待ち）",
				),
			],
		},
		p(
			"cap-flow",
			"受注から出荷までの業務フロー（橙は例外の経路）",
			"figCaption",
		),
		p(
			"q3",
			"与信保留の扱いは 2026 年 11 月の業務部会で合意した（議事録 BR-2026-11-04）。",
			"quote",
		),

		p("h4", "機能一覧", "h1"),
		p(
			"p4",
			"本システムが提供する機能を表に示す。各機能の画面・帳票は詳細設計書で定める。",
		),
		p("cap-func", "機能一覧", "tableCaption"),
		table(
			"func",
			[80, 130, 420, 90],
			[
				["機能 ID", "機能名", "概要", "利用者"],
				[
					"F-01",
					"受注登録",
					"顧客・品目・数量・納期を入力し、受注番号を採番する",
					"営業",
				],
				[
					"F-02",
					"与信判定",
					"与信限度額と未入金残高から受注の可否を判定する",
					"（自動）",
				],
				[
					"F-03",
					"在庫引当",
					"倉庫別に在庫を引当てる。不足時は分納を提案する",
					"（自動）",
				],
				["F-04", "出荷指示", "引当済みの受注をまとめ、物流部門へ送る", "営業"],
				["F-05", "受注照会", "受注の状態を検索・一覧表示する", "全員"],
				["F-06", "マスタ管理", "顧客・品目・与信限度額を管理する", "管理者"],
			],
		),
		p("h4-1", "受注の状態", "h2"),
		p(
			"p4-1",
			"受注は下図の状態を取る。引当待ちと引当済の受注は、出荷指示の前であれば営業担当者が取り消せる。出荷済の受注は取り消せず、返品として別に扱う。",
		),
		{
			id: "fig-state",
			type: "figure",
			x: 0,
			y: 0,
			width: 720,
			height: 230,
			children: [
				mark("s-start", 10, 42, 10),
				node("s-reg", "rect", "system", 50, 20, 90, 44, "登録", { rx: 14 }),
				node("s-wait", "rect", "system", 220, 20, 90, 44, "引当待ち", {
					rx: 14,
				}),
				node("s-alloc", "rect", "system", 390, 20, 90, 44, "引当済", {
					rx: 14,
				}),
				node("s-ship", "rect", "system", 560, 20, 90, 44, "出荷済", { rx: 14 }),
				mark("s-end", 696, 42, 12, true),
				mark("s-end-dot", 696, 42, 6),
				node("s-hold", "rect", "external", 50, 140, 90, 44, "保留", { rx: 14 }),
				node("s-cancel", "rect", "external", 390, 140, 90, 44, "取消", {
					rx: 14,
				}),
				mark("s-end2", 572, 162, 12, true),
				mark("s-end2-dot", 572, 162, 6),
			],
		},
		p("cap-state", "受注の状態遷移（橙は例外の状態）", "figCaption"),

		p("h5", "外部インターフェース", "h1"),
		p("p5", "本システムが連携する外部システムを表に示す。"),
		p("cap-if", "外部インターフェース一覧", "tableCaption"),
		table(
			"if",
			[90, 130, 120, 110, 270],
			[
				["IF ID", "連携先", "方式", "タイミング", "データ"],
				[
					"IF-01",
					"在庫システム",
					"REST API",
					"随時（同期）",
					"在庫照会・引当・引当取消",
				],
				[
					"IF-02",
					"会計システム",
					"CSV ファイル",
					"日次 22:00",
					"出荷完了した受注明細",
				],
				[
					"IF-03",
					"社内 ID 基盤",
					"OpenID Connect",
					"ログイン時",
					"利用者 ID・所属・権限",
				],
			],
		),
		p("h5-1", "在庫システム", "h2"),
		p("p5-1", [
			plain("在庫照会と引当は REST API（同期）で行う。応答が "),
			{ text: "5 秒", highlight: "#fff3a3" },
			plain(" 以内に返らない場合は次の手順で扱う。"),
		]),
		p("r1", "受注を「引当待ち」にする", "numbered"),
		p("r2", "10 分後に再試行する", "numbered"),
		p("r2a", "3 回まで繰り返す", "bullet", 1),
		p("r2b", "3 回とも失敗したら運用担当者へ通知する", "bullet", 1),
		p(
			"r3",
			"在庫システムの復旧後、引当待ちの受注をまとめて再判定する",
			"numbered",
		),
		p("h5-2", "会計システム", "h2"),
		p("p5-2", [
			plain(
				"出荷完了した受注を、日次バッチ（毎日 22:00）で CSV ファイルとして連携する。ファイル名は ",
			),
			{
				text: "oms_shipped_YYYYMMDD.csv",
				code: "true",
				fontFamily: '"Source Code Pro", "Noto Sans JP", monospace',
			},
			plain(" とし、1 行目に見出しを置く。"),
		]),
		p(
			"code1",
			"受注番号,出荷日,顧客コード,品目コード,数量,金額\nSO-2026-001234,2026-12-16,C0042,P-1180,12,86400",
			"code",
		),
		p(
			"p5-3",
			"ファイルが取り込めなかった場合は翌朝の運用担当者へメールで通知する。",
		),

		p("h6", "非機能要件", "h1"),
		p(
			"n1",
			"可用性：平日 8:00〜22:00 の稼働率 99.9% 以上。計画停止は月 1 回、休日に限る",
			"bullet",
		),
		p(
			"n2",
			"性能：画面応答は 90 パーセンタイルで 3 秒以内。同時利用者数 200 名を想定する",
			"bullet",
		),
		p(
			"n3",
			"セキュリティ：社内 ID 基盤によるシングルサインオン。操作ログを 1 年間保存する",
			"bullet",
		),
		p(
			"n4",
			"バックアップ：日次で全量、1 時間ごとにトランザクションログを取得する",
			"bullet",
		),

		p("h7", "未決事項", "h1"),
		p(
			"q1",
			"分納時の出荷指示を 1 件にまとめるか、分納ごとに分けるか（物流部門と調整中）",
			"bullet",
		),
		p(
			"q2",
			"与信保留の承認者を営業部長に限定するか、代理承認を認めるか",
			"bullet",
		),
		p(
			"q3b",
			[
				plain("在庫システムの API 改修時期（"),
				{
					text: "先方の次期リリース計画",
					link: "https://example.com/stock-roadmap",
				},
				plain("では 2027 年 3 月予定）"),
			],
			"bullet",
		),
	];

	return {
		version: 1,
		background: "#eef0f3",
		root: [
			{
				id: "page",
				type: "flow",
				x: 0,
				y: 0,
				width: 840,
				padding: 60,
				gap: 14,
				fill: "#ffffff",
				children,
			},
			flowLink("c-a1", "a-user", "right", "a-lb", "left"),
			flowLink("c-a2", "a-lb", "right", "a-ap1", "left"),
			flowLink("c-a3", "a-lb", "right", "a-ap2", "left"),
			flowLink("c-a4", "a-ap1", "right", "a-db", "left", { label: "SQL" }),
			flowLink("c-a5", "a-ap2", "right", "a-db", "left", { toT: 0.75 }),
			flowLink("c-a6", "a-db", "bottom", "a-db2", "top", {
				label: "レプリケーション",
				dashed: true,
				offset: -60,
			}),
			flowLink("c-a7", "a-ap1", "top", "a-stock", "left", {
				label: "REST",
				position: 0.7,
			}),
			flowLink("c-a8", "a-db", "right", "a-acct", "left", { label: "CSV" }),
			{
				...link("c-w1", "w-user", "right", "w-cf", "left"),
				...caption("HTTPS", 0.8),
			},
			{
				...link("c-w2", "w-user", "right", "w-r53", "left"),
				source: at("w-user", "right", 0.25),
				strokeDashType: "dashed",
				...caption("名前解決", 0.75),
			},
			link("c-w3", "w-cf", "right", "w-igw", "left"),
			link("c-w4", "w-igw", "right", "w-alb", "left"),
			link("c-w5", "w-alb", "right", "w-ap1", "left"),
			{
				...link("c-w6", "w-alb", "right", "w-ap2", "left"),
				source: at("w-alb", "right", 0.8),
			},
			{
				...link("c-w7", "w-ap1", "right", "w-db1", "left"),
				source: at("w-ap1", "right", 0.8),
				...caption("SQL", 0.85),
			},
			{
				...link("c-w8", "w-ap2", "right", "w-cache", "top"),
				source: at("w-ap2", "right", 0.8),
			},
			{
				...link("c-w9", "w-ap2", "right", "w-db2", "left"),
				...caption("SQL（参照）"),
			},
			{
				...link("c-w10", "w-db1", "right", "w-db2", "top"),
				strokeDashType: "dashed",
				label: {
					text: "レプリケーション",
					fontSize: 12,
					offset: 58,
					position: 0.6,
				},
			},
			{
				...link("c-w11", "w-ap1", "right", "w-sqs", "left"),
				source: at("w-ap1", "right", 0.25),
				...caption("出荷完了"),
			},
			link("c-w12", "w-sqs", "right", "w-lambda", "left"),
			{
				...link("c-w13", "w-lambda", "right", "w-acct", "left"),
				...caption("CSV（日次 22:00）", 0.3),
			},
			{
				...link("c-w14", "w-ap1", "top", "w-stock", "left"),
				...caption("REST（在庫照会・引当）", 0.6),
			},
			{
				...link("c-w15", "w-db2", "right", "w-s3bk", "left"),
				strokeDashType: "dashed",
				...caption("スナップショット"),
			},
			{
				...link("c-w16", "w-cf", "right", "w-s3web", "top"),
				source: at("w-cf", "right", 0.85),
			},
			flowLink("c-f1", "f-order", "right", "f-credit", "left"),
			flowLink("c-f2", "f-credit", "right", "f-stock", "left", {
				label: "はい",
			}),
			flowLink("c-f3", "f-stock", "right", "f-ship", "left"),
			flowLink("c-f4", "f-ship", "right", "f-done", "left"),
			flowLink("c-f5", "f-credit", "bottom", "f-hold", "top", {
				label: "いいえ",
				offset: -24,
			}),
			flowLink("c-f6", "f-hold", "left", "f-credit", "left", {
				label: "承認後に再判定",
				offset: -52,
			}),
			flowLink("c-s0", "s-start", "right", "s-reg", "left"),
			flowLink("c-s1", "s-reg", "right", "s-wait", "left", {
				label: "与信 OK",
			}),
			flowLink("c-s2", "s-wait", "right", "s-alloc", "left", {
				label: "引当",
			}),
			flowLink("c-s3", "s-alloc", "right", "s-ship", "left", {
				label: "出荷指示",
			}),
			flowLink("c-s3e", "s-ship", "right", "s-end", "left"),
			flowLink("c-s4", "s-reg", "bottom", "s-hold", "top", {
				label: "与信超過",
				offset: 34,
			}),
			flowLink("c-s5", "s-hold", "right", "s-wait", "bottom", {
				label: "部長承認",
				toT: 0.25,
				position: 0.25,
			}),
			flowLink("c-s6", "s-wait", "bottom", "s-cancel", "left", {
				label: "取消",
				fromT: 0.75,
				position: 0.75,
			}),
			flowLink("c-s7", "s-alloc", "bottom", "s-cancel", "top", {
				label: "取消",
				offset: 22,
			}),
			flowLink("c-s7e", "s-cancel", "right", "s-end2", "left"),
		],
	} as unknown as CanvasDoc;
};
