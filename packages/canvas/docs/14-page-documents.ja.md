> 🌐 English: [14-page-documents.md](./14-page-documents.md)

# 文章の文書

`root` が `page` 1 つの `.jis` は、図面ではなく文章の文書である。ファイルが何を持ち、何を拒むかは
[データモデルと永続化](./03-data-model-and-persistence.ja.md)にある。ここでは `<Canvas>` がそれを
どう表示し、どう書けるようにするかを述べる。`viewOnly` のときは読むためのもので、文字の選択・コピー・
スクロールができ、リンクが開く。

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
├── pageDomAttributes.ts    # ブロックと、その上に浮くものに付ける data 属性
├── paragraphSymbols.ts     # 行頭で打つと段落の種類になる記号
├── resolveParagraphFace.ts # 段落の種類の書体
├── editor/                 # ProseMirror を知るもの全部: スキーマ・段落とノードの変換・プラグイン・入力
│   └── commands/           # キー・記号・ボタン・貼り付け・ドロップが行う変更。それぞれ 1 つのトランザクション
├── ui/                     # ページの上に浮くもの: 隅のピル・文字の上のメニュー・ヘルプ
└── hooks/                  # ホストの文書への追随、スクロール、開いているメニュー
```

ESLint が 2 つの境界を守る（`eslint.config.js` の `pageScreenFences`）。

- `prosemirror-*` を import できるのは `page/editor/` だけ（型も含む）。ほかは、文章の文書の言葉で話す
  `PageEditor`（`createPageEditor`）に頼む
- `page/` は `reducer/`・`gestures/`・`file/`・`registries/`・`states/` から値を取らない。どれも
  キャンバスの状態を扱うもので、ページにはそれが無い

## 状態

文章を持ち、描くのは ProseMirror で、React は周りの枠だけを描く。段落 1 つがノード 1 つになり
（`convertBlockToNode`）、段落のオブジェクトごとに取っておく（`readCachedBlockNode`）。ファイルの新しい版に
かかる手間は、変わった分だけになる。逆向きも取っておく（`readCachedNodeBlock`）。誰も触っていない段落は、
ファイルが既定値をどう書いていても、入ってきたオブジェクトそのもので渡す。

文書は `usePageEditor` から入り、キャンバスと同じ `classifyHostDoc` で見分ける
（[外部同期](./07-external-sync.ja.md)）。別の文書（`docLoadId`）なら丸ごと入れ替え、履歴を空にして先頭から
表示する。外からの編集なら、2 つの版で違うひと続きのブロックだけを置き換え（`applyPageDoc`）、undo の 1 段に
する。スクロール位置は残る。選択は、段落を id で、段落の中では変わらなかった文字で探し直す
（`followSelection`）ので、次に打つ文字は、カーソルのあった言葉の中へ入る。

ファイルが省いたものは画面の上でだけ補い、ファイルには書かない。`kind` の無い段落は本文として
（`DEFAULT_PARAGRAPH_KIND`）、子の無いページは空の段落 1 つとして表示する。

## 書く

変更はすべて、ビューの 1 つの `dispatchTransaction` を通る。そこで適用してから文書を渡す
（`createPageEditor` の `deliver`）。渡すのはその場で、1 文字に 1 コミット。もう渡したものは、ホストが
失うことがない。最後に渡したものか入ってきたものを、ホストの持つ版とみなして比べ、同じなら渡さない。

**IME で変換中の言葉**は、終わるまで渡さない。ほかのものも一緒に待つ: 外からの文書、貼り付け、`viewOnly` に
なること。終わりは `createCompositionOwner` が、文章の要素のイベントだけで決める。`compositionend` から
マイクロタスク 2 つ後（1 つ目で ProseMirror が画面を読む）、`blur` の後（フォーカスを奪われたとき、WebKit は
`compositionend` を送らない）、変換に属さないキーが来たとき。`view.composing` は長く true のままなので
使えず、タイマーでは必ず次の言葉の途中で終わる。終わったら、待たせていた文書を先に取り込む。先に言葉を渡すと、
その文書を上書きするため。合流はブロックごと（`mergePageBlocks`）。片方だけが変えたものは残し、両方が
同じ段落を変えていたら言葉の方が譲り、そのことをユーザーに知らせる（`pageInputLost`）。

**履歴**は ProseMirror のもの。Ctrl+Z も、ブラウザ自身のメニュー（`beforeinput`）も、先にホストの `onUndo` に
頼まない点だけが違うハンドルも、同じ関数が答える。続けて打った文字は、間で段落を割ったり結合したりしても 1 段。
貼り付け・切り取り・ドロップ・段落の種類や段の変更は、それぞれ単独で 1 段（`markOwnStep`）。ホストには
`undoStepKey` が同じことを伝える（`createUndoStepKeys`）。

**キーと貼り付け**は、ProseMirror の既定が違うことをする所を、こちらで扱う。どれも、
状態からトランザクションを作る関数（`commands/`）。貼り付けやドロップは文字だけで入れ、1 行を 1 段落にする。
キャンバスでコピーした図形とファイルは受け取らない。選択した文章をページの中でドラッグすると、段落の id と
`meta` ごと移る。新しい段落の id と、重なった id の付け直しはプラグインが行う（`createParagraphRepairPlugin`）。

**フォーカス。**Tab キーはページの枠に止まり、文章を通り越してピルに進み、その先でキャンバスを出る。文章の中の
Tab はリストの段を変える。枠の上の Enter で文章に入る。Escape は、開いているメニューがあればそれを閉じ、
無ければ文章から枠に出る。`useCanvasFocusScope` は `PageControls` で呼ぶ。フォーカスの載ったボタンが消えたとき、
文章にフォーカスを戻すため。

## 整形

**種類と段。**段落を別の種類に変える関数は 1 つ（`changeBlockKind`）。一覧から選んだときと、Enter と
Backspace（`setParagraphKind.ts`）も、記号を打ったとき（`convertTypedSymbol.ts`）も、これを通る。リストの段の
規則は `changeListLevel.ts`。記号と空白は、文章に入ったあとに 2 つ目のトランザクションで変えるので、1 回の
取り消しで打ったままに戻る。打った文字・変換を終えた言葉・キーを使わずに入った文字が対象で、貼り付けは対象外。

**文字のスタイル**の読み書きはキャンバスと同じ（[スタイル](./10-style-properties.ja.md)）。ボタンやキーが
`StyleIntent` を作り、`pageTextStyles.ts` がマークに変える。ボタン類は、ページ用の `SelectionStyleReader` を通して
選択範囲を読む。もう一度押したときに何をするかはキャンバスの規則（`toggleTextFormatIntent`・
`toggleHighlightIntent`）。コードの段落と未知の型のブロックは飛ばす。カーソルだけのときは、次に打つ文字に付く。

**React が描くもの**は、状態の要約（`pageSummary.ts`）から作る。中身は、段落の種類、取り消せる段の有無、選択した
文字のスタイルなど。そのどれも変えない文字を打っても、何も描き直さない。

- **ピル**（`PagePills`）は上の両隅に立つ。ホストの `toolbar.sections` のうち `slot` と、元に戻す・やり直し・
  ヘルプのコマンドだけを残し（`filterPageToolbar`）、左には段落の種類と見出しの番号を加える。
  `collapsedAlign` は見ない
- **文字の上のメニュー**（`PageTextMenu`）は、コード以外の文字が選択されていて、文章かメニューにフォーカスがある間
  だけ出る。IME で変換している間と、ポインターで選択かドラッグをしている間は出ない。スクロールする中身の側に置き、
  文章・選択・幅が変わったときと、中のパネルが開いたときに置き直す（`calcTextMenuPosition`）
- **リンク**はキャンバスの `LinkField` に打つ。欄がフォーカスを取るとブラウザは選択を描かないので、その間は
  decoration で範囲を描く（`createLinkStretchPlugin`）。外からの変更があっても、選択した文字が残っていれば欄も残る。
  残っていなければ欄を閉じ、打ちかけは捨て、フォーカスは枠に移す。文章に移すと、アドレスの続きが文章を置き換えるため
- **ヘルプ**（`PageShortcutHelp`）は、キャンバスのモーダルにページのキーを並べたもの。ここでは `?` も文字なので、
  開くのはボタンだけ。開いている間はフォーカスを持つ

これらを押したときに何をするかは、枠に付けた 1 つのハンドラーが `data-action` から読む（`createPagePresses`）。
フォーカスと選択を文章に残すのもこのハンドラー。ホストの `slot` とリンクの欄は、自分で面倒を見る
（`data-gesture="none"`）。`toolbar.show: false` と `viewOnly` では、ピルもメニューも描かない。前者では、
リンク以外のキーは効く。

## 画面が守ること

- **見た目は `@jiscribe/doc` から取る。**大きさ・太さ・字下げは `PARAGRAPH_LOOKS`、間隔は
  `calcParagraphSpaceBefore`、run のスタイルはキャンバスと同じ `resolveTextRunCss`。CSS に値を書き直さない
- **記号と番号は文章に含まれない。**`calcParagraphMarkers` が並びから計算し、プラグインがブロックの要素へ
  書き、`::before` が描く。選択もコピーもされない。プラグインは、記号や番号が動きうる変更のあとに属性を
  直接書く（`createParagraphMarkerPlugin`）。decoration は、付けたブロックの数の 2 乗で遅くなるので使わない。
  プログラムが選択したブロックの枠も同じ書き方で（`createSelectionMarkPlugin`）、どちらの属性も
  `createTextBlockView` が ProseMirror に無視させる
- **要素は本物の見出しと段落。**題名は `h1`、見出しは `h2` から `h4`、コードは `pre`、ほかは `p`。
  文章は名前の付いた `textbox`。`viewOnly` のときは、スクロールする要素が名前の付いた region になって
  フォーカスを受け、ブラウザ自身のキー操作でスクロールする
- **文章の中のどの要素にも `position`・`opacity`・`transform` を付けない。**SVG の `foreignObject` の中では、
  WebKit がそうした文字を違う場所に描く。ページはいずれ図面の中にも表示するため
- **文章は書体が届いてから見せる。**キャンバスと同じ（`useDocFonts`。[描画・テーマ](./08-rendering-and-theme.ja.md)参照）
- **紙の色**は文書の `background`、無ければテーマのキャンバス色。文字の色はどちらでもテーマのものなので、
  片方のテーマに合わせた `background` は、もう片方では読みにくくなりうる。キャンバスと同じ
- **未知の型のブロック**は、型の名前を入れた箱として見せる。選んで消すことはできるが、中は変えられない。
  選んでいる間に打った文字は、IME で変換したものも含めて受け付けない（`createSelectedBlockPlugin`）
- **ハンドルは、ページにあるものだけに答える。**カメラはスクロール位置（zoom は 1、座標はページの左上から
  の px）。選択はブロック単位。計測と画像は無く、`isBusy` は常に false（詳しくは
  `controllers/handles/CanvasHandle.ts` の `CanvasHandle` と、それが挙げる各名前空間）
- **ホストの通知は、キャンバスと同じように上に描く。**置き場所はスクロールする要素の外（`PageOverlay`）
