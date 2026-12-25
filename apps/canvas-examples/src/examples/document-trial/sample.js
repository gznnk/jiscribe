/* eslint-disable */
const box = (id, x, y, width, height, text, extra = {}) => ({
	id,
	type: "rect",
	x,
	y,
	width,
	height,
	text,
	strokeWidth: 1.5,
	radius: 6,
	fontSize: 15,
	...extra,
});
const line = (id, a, from, b, to, label) => ({
	id,
	type: "connector",
	source: { owner: { id: a }, anchor: { kind: "connectPoint", id: from } },
	target: { owner: { id: b }, anchor: { kind: "connectPoint", id: to } },
	endArrow: "FilledTriangle",
	routing: "orthogonal",
	strokeWidth: 1.5,
	...(label ? { text: label } : {}),
});
const flow = {
	version: 1,
	background: "#ffffff",
	root: [
		box("f1", 20, 30, 170, 60, "注文を受け付ける", {
			fill: "#e8f1fd",
			stroke: "#3b78c4",
		}),
		box("f2", 260, 30, 170, 60, "在庫を引き当てる", {
			fill: "#e8f1fd",
			stroke: "#3b78c4",
		}),
		box("f3", 500, 30, 170, 60, "出荷を指示する", {
			fill: "#e8f1fd",
			stroke: "#3b78c4",
		}),
		box("f4", 260, 150, 170, 60, "入荷を待つ", {
			fill: "#fdf1e3",
			stroke: "#c98328",
		}),
		line("l1", "f1", "rightCenter", "f2", "leftCenter"),
		line("l2", "f2", "rightCenter", "f3", "leftCenter"),
		line("l3", "f2", "bottomCenter", "f4", "topCenter"),
	],
};
const layer = (id, y, text, fill, stroke) => ({
	id,
	type: "rect",
	x: 30,
	y,
	width: 1140,
	height: 150,
	text: "  " + text,
	fill,
	stroke,
	strokeWidth: 1.5,
	radius: 10,
	fontSize: 20,
	textAlign: "left",
	verticalAlign: "top",
	fontWeight: "bold",
});
const part = (id, x, y, text) =>
	box(id, x, y, 200, 64, text, {
		fill: "#ffffff",
		stroke: "#64748b",
		fontSize: 20,
	});
const system = {
	version: 1,
	background: "#ffffff",
	root: [
		layer("y1", 30, "画面", "#eef4ff", "#8fb0dd"),
		layer("y2", 230, "業務処理", "#eefaf1", "#87bf98"),
		layer("y3", 430, "データ", "#fff6e9", "#dcb16c"),
		part("s1", 260, 80, "受注の画面"),
		part("s2", 620, 80, "倉庫の画面"),
		part("s3", 80, 280, "受注 API"),
		part("s4", 380, 280, "在庫 API"),
		part("s5", 680, 280, "出荷 API"),
		part("s6", 930, 280, "通知"),
		part("s7", 260, 480, "受注データ"),
		part("s8", 620, 480, "在庫データ"),
		line("c1", "s1", "bottomCenter", "s3", "topCenter"),
		line("c2", "s1", "bottomCenter", "s4", "topCenter"),
		line("c3", "s2", "bottomCenter", "s5", "topCenter"),
		line("c4", "s3", "bottomCenter", "s7", "topCenter"),
		line("c5", "s4", "bottomCenter", "s8", "topCenter"),
		line("c6", "s5", "rightCenter", "s6", "leftCenter"),
	],
};
let count = 0;
const p = (text, kind, listLevel) => ({
	id: "b" + ++count,
	type: "paragraph",
	...(kind ? { kind } : {}),
	...(listLevel ? { listLevel } : {}),
	text,
});
export const sample = {
	version: 1,
	root: [
		{
			id: "page",
			type: "page",
			headingNumbers: true,
			children: [
				p("受注管理システム 概要設計", "title"),
				p(
					"この文書は、受注から出荷までを扱うシステムの全体像をまとめたものです。文章も図も、このページの上でそのまま直せます。",
				),
				p("目的と範囲", "heading1"),
				p([
					{
						text: "取引先からの注文を受け付け、在庫を引き当て、出荷を指示するまでを扱う。",
					},
					{ text: "請求と入金は範囲に含めない。", fontWeight: "bold" },
					{
						text: "画面は受注担当と倉庫担当の二つに分かれ、同じ受注番号で状況を共有する。",
					},
				]),
				p("受注担当: 注文の登録、変更、取り消し", "bullet"),
				p("倉庫担当: 引き当ての確認、出荷の指示", "bullet"),
				p("入荷待ちの注文は、入荷の登録で自動的に再開する", "bullet", 1),
				p("業務の流れ", "heading1"),
				p("注文から出荷まで", "heading2"),
				p(
					"在庫が足りる注文はそのまま出荷へ進む。足りない注文は入荷を待ち、入荷したものから順に引き当てる。",
				),
				{ id: "fig1", type: "canvas", width: 690, height: 236, doc: flow },
				p("取り消しの扱い", "heading2"),
				p("出荷を指示する前なら、いつでも取り消せる", "numbered"),
				p("指示した後の取り消しは、倉庫担当の確認を経て行う", "numbered"),
				p("確認の期限は当日の 17 時とする", "numbered", 1),
				p("取り消した注文は、履歴として残す", "numbered"),
				p("構成", "heading1"),
				p(
					"画面、業務処理、データの三層に分ける。業務処理は API ごとに独立して動かせるようにする。",
				),
				{ id: "fig2", type: "canvas", width: 1200, height: 610, doc: system },
				p(
					"在庫の引き当ては、注文の登録と同じ取引の中で行う。途中で失敗したときに、注文だけが残ることを避けるためである。",
					"quote",
				),
				p([
					{ text: "引き当ては " },
					{ text: "POST /allocations", code: true },
					{ text: " で受け付ける。要求の例を次に示す。" },
				]),
				p(
					'{\n  "orderId": "A-1024",\n  "items": [{ "sku": "P-01", "quantity": 3 }]\n}',
					"code",
				),
				p("今後の課題", "heading1"),
				p(
					"月末に注文が集中したときの処理時間は、実際の件数で測ってから決める。",
				),
				p(""),
			],
		},
	],
};

/** A document of many paragraphs, to feel the speed with. */
export const makeLong = (blockCount) => ({
	version: 1,
	root: [
		{
			id: "page",
			type: "page",
			headingNumbers: true,
			children: Array.from({ length: blockCount }, (_, i) => ({
				id: "p" + i,
				type: "paragraph",
				...(i % 10 === 0
					? { kind: "heading1" }
					: i % 10 > 6
						? { kind: "numbered" }
						: {}),
				text:
					i +
					" 受注管理システムは、取引先からの注文を受け付け、在庫を引き当て、出荷を指示するまでを一つの流れとして扱う。画面は受注担当と倉庫担当の二つに分かれ、同じ受注番号で状況を共有する。",
			})),
		},
	],
});
