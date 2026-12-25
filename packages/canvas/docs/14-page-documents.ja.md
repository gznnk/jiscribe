> 🌐 English: [14-page-documents.md](./14-page-documents.md)

# 文章の文書

`root` が `page` 1 つの `.jis` は、図面ではなく文章の文書である。ファイルが何を持ち、何を拒むかは
[データモデルと永続化](./03-data-model-and-persistence.ja.md)にある。ここでは `<Canvas>` がそれを
どう表示するかを述べる。表示は読むためのもので、文字の選択・コピー・スクロールができ、リンクが開く。
`viewOnly` が何であっても編集はできない。

## 専用の画面

ページには位置もカメラも図形も無く、キャンバスはほとんどそれでできている。段落から段落へ続く文章の
レイアウトはブラウザがそのまま行うもので、箱 1 つずつを扱う図形のテキスト編集にはできない。そこで
文章の文書は、キャンバスに描くオブジェクトではなく、同じコンポーネントの下の別の画面にしている。

| 画面                                | 表示するもの | 状態                                                                      |
| ----------------------------------- | ------------ | ------------------------------------------------------------------------- |
| `CanvasFile`（`controllers/`）      | 図面         | `canvasFileReducer`（[状態更新フロー](./06-state-update-flow.ja.md)参照） |
| `PageScreen`（`controllers/page/`） | 文章の文書   | ProseMirror の `EditorState`                                              |

`Canvas` は渡された `doc` で画面を選ぶ（`resolveFileScreenKind`）。ファイルが外で書き換えられるなどして
文書の種類が変わっても、`Canvas` は残る。新しい画面は開いたばかりのファイルとして始まるが、次は別。

- **ハンドル**: ホストが `ref` から取ったものは終始同じオブジェクトで、呼び出しを見えている画面へ渡す
  （`createCanvasFileHandle`）
- **`onCommit`**: 去った画面からは通さない（`useShownScreenCommit`）。キャンバスは溜めていた保存を
  アンマウント時に届けるので、通すと、入れ替わった後の文書を上書きする
- **`initialConfig`**: マウント時のものを使う。ただし `viewport` は一緒に来た文書のためのものなので外し、
  サイドバーはユーザーが残した状態にする（`useFileScreen`）
- **フォーカス**: 前の画面が持っていて、かつブラウザのウィンドウにフォーカスがあるときだけ、新しい画面へ
  移す。確かめるのは切り替えのレンダー中。React が前の画面をページから外した後では、
  `document.activeElement` はもう `body` になっている
- **`onSelectionChange([])`**: 何かが選択されていたら 1 回だけ知らせる（`useSelectionReport`）
- **通知**: 出たまま残る。持つのは `Canvas`（`useCanvasNotices`）で、描くのは見えている画面

**`initialConfig.objectTypes` に `page` を含めないホスト**には、文章の文書でもキャンバスを表示する。
中身は空で、page は不透明オブジェクトとして保持し、丸ごと書き戻す。このキャンバスは、ホストが何を
渡しても閲覧専用になる。そこで描いた図形は page の隣に保存され、パーサーがそのファイルを拒むため。
保存も一切しない。閲覧専用になると、前の図面で開いていた文字の編集が確定するが、その保存を届ける頃には
キャンバスの文書がもう page になっている。

## フォルダ

```
packages/canvas/src/controllers/page/
├── PageScreen.tsx          # 画面: 外枠・その中でスクロールする要素・文章の列
├── PageScreenStyled.ts     # それらのスタイルと、段落の種類ごとのスタイル
├── createPageHandle.ts     # 命令的ハンドルがページについて返すもの
├── pageDomAttributes.ts    # ブロックに付ける data 属性
├── resolveParagraphFace.ts # 段落の種類の書体
├── editor/                 # ProseMirror を知るもの全部: スキーマ・段落 → ノードの変換・記号のプラグイン
└── hooks/                  # ホストの文書への追随とスクロール
```

ESLint が 2 つの境界を守る（`eslint.config.js` の `pageScreenFences`）。

- `prosemirror-*` を import できるのは `page/editor/` だけ（型も含む）。ほかは、文章の文書の言葉で話す
  `PageEditor`（`createPageEditor`）に頼む
- `page/` は `reducer/`・`gestures/`・`file/`・`registries/`・`states/` から値を取らない。どれも
  キャンバスの状態を扱うもので、ページにはそれが無い

## 状態

文章を持ち、描くのは ProseMirror で、React は周りの枠だけを描く。段落 1 つがノード 1 つになり
（`convertBlockToNode`）、段落のオブジェクトごとに取っておく（`readCachedBlockNode`）。ファイルの新しい版に
かかる手間は、変わった分だけになる。

文書は `usePageEditor` から入り、キャンバスと同じ `classifyHostDoc` で見分ける
（[外部同期](./07-external-sync.ja.md)）。別の文書（`docLoadId`）なら丸ごと入れ替えて先頭から表示する。
外からの編集なら、2 つの版で違うひと続きのブロックだけを置き換える（`applyPageDoc`）ので、
スクロール位置と、ほかの場所の選択は残る。

ファイルが省いたものは画面の上でだけ補い、ファイルには書かない。`kind` の無い段落は本文として
（`DEFAULT_PARAGRAPH_KIND`）、子の無いページは空の段落 1 つとして表示する。

## 画面が守ること

- **見た目は `@jiscribe/doc` から取る。**大きさ・太さ・字下げは `PARAGRAPH_LOOKS`、間隔は
  `calcParagraphSpaceBefore`、run のスタイルはキャンバスと同じ `resolveTextRunCss`。CSS に値を書き直さない
- **記号と番号は文章に含まれない。**`calcParagraphMarkers` が並びから計算し、プラグインがブロックの要素へ
  書き、`::before` が描く。選択もコピーもされない。プラグインは変更のたびに属性を直接書く
  （`createParagraphMarkerPlugin`）。decoration は、付けたブロックの数の 2 乗で遅くなるので使わない
- **要素は本物の見出しと段落。**題名は `h1`、見出しは `h2` から `h4`、コードは `pre`、ほかは `p`。
  スクロールする要素は名前の付いた region でフォーカスを受け、ブラウザ自身のキー操作でスクロールする
- **文章の中のどの要素にも `position`・`opacity`・`transform` を付けない。**SVG の `foreignObject` の中では、
  WebKit がそうした文字を違う場所に描く。ページはいずれ図面の中にも表示するため
- **文章は書体が届いてから見せる。**キャンバスと同じ（`useDocFonts`。[描画・テーマ](./08-rendering-and-theme.ja.md)参照）
- **紙の色**は文書の `background`、無ければテーマのキャンバス色。文字の色はどちらでもテーマのものなので、
  片方のテーマに合わせた `background` は、もう片方では読みにくくなりうる。キャンバスと同じ
- **未知の型のブロック**は、型の名前を入れた箱として見せる
- **ハンドルは、ページにあるものだけに答える。**カメラはスクロール位置（zoom は 1、座標はページの左上から
  の px）。選択・計測・画像・undo は無く、`isBusy` は常に false（詳しくは
  `controllers/handles/CanvasHandle.ts` の `CanvasHandle`）
- **ホストの通知は、キャンバスと同じように上に描く。**置き場所はスクロールする要素の外（`PageOverlay`）。
  ツールバーと、そこに入れるホストの `slot` は描かないので、ホストがそこに置いていたものは `<Canvas>` の
  隣に出す必要がある
