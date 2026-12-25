> 🌐 English version: [08-rendering-and-theme.md](./08-rendering-and-theme.md)

# 描画・テーマ

描画層（rendering）の役割と、色の扱い方の規約。

## 描画層は純粋描画

`rendering/` のコンポーネントは **State を Props で受け取り SVG を描画する**。ドキュメントやキャンバスの
状態は持たず、書き換えもしない。イベントハンドラも受け取らない — 操作の対象は `data-kind` / `data-id` /
`data-part` / `data-action` 属性で宣言し、それを受けてハンドラへ振り分けるのはルートの
[ジェスチャシステム](./04-gesture-system.ja.md)。描画に閉じた局所状態は持ってよい（例: `CanvasView.tsx` は
描かれた背景色からグリッド線の色を導くために `useState` / `useLayoutEffect` を持つ）。
依存の契約は `controllers` に依存しないこと（[アーキテクチャ](./02-architecture.ja.md) の禁止事項）。
`states`（型と純粋関数）と `theme`（テーマトークン）は参照してよい。

主な構成:

- `layers/` … 描画の重なり順ごとの層
- `objects/` … 形状別コンポーネントと、それを支える部品（例: `primitives/`、`connector/`、`base/TextOverlay`）
- `defs/` … キャンバス全体の SVG `<defs>`。canvas 自身は何も持たず、図形型が登録する `svgDefs`（フィルター・グラデーション等）を並べる

「純粋描画に徹する」ことで、表示は state の関数として決まり、テストや再利用がしやすくなる。

## 小さすぎて読めない文字は描かない

最大の文字サイズが画面上で **4 CSS px**（`fontSize × zoom`）を下回る文字は描かず、その
foreignObject に `display="none"` を付ける。テキストオーバーレイはズームアウトしたドラッグの
毎フレームでブラウザがレイアウトし直すが、その大きさでは読めるものが何も無い。規則と閾値は
`useIsTextLegible`（`rendering/objects/useIsTextLegible.ts`）1 つに置き、`TextOverlayFrame` と
`ConnectorLabel` がこれを呼ぶ。

- ズームは数値ではなくストア（`CanvasZoomStoreContext`）で届けるので、ズームの 1 段で再描画される
  のは閾値をまたいだ文字だけになる。ストアは `<Canvas>` が持つ（`useCanvasZoomStore`）。キャンバスの
  外（テスト・プレビュー）では context が null で、文字はすべて描く。
- 隠している間も要素はマウントしたままにする。ズームを戻したときに全ボックスが一斉に再マウント
  されないようにするため。
- エクスポートは生きた DOM を複製して文字を読み戻すので、エクスポートの描画範囲と同じ `flushSync`
  の中でストアをスナップショット状態にし（`useSnapshotRenderScope`）、その間はズームに関係なく
  すべての文字を描く。
- 中身が `fontSize` より大きく描かれるボックスは `TextOverlayFrame` に `maxFontSize` を渡す。
  `TextOverlay` はラン中の最大サイズ、Markdown プラグインは最大の見出しを渡す。
- 隠れていてもテキストオブジェクトは拾える。計算したヒット帯で拾い、オーバーレイでは拾わない
  ため。隠れたコネクターのラベルはズームを戻すまで当たり判定に乗らないが、コネクターの線は乗る。

## テキストの run と印の描き方

一部だけスタイルを変えた本文は、run ごとに 1 つの `<span>` で描く（`RichTextContent`）。インライン CSS には、
run が上書きするものと印の見た目が入る。それを決める場所は `resolveTextRunCss`（`rendering/objects/utils/`）
1 つで、テキストエディタの編集面も同じ関数で描く（`editableTextDom`）。だからエディタを開いても見た目は変わらない。

| 印          | 描き方                                                                                                            |
| ----------- | ----------------------------------------------------------------------------------------------------------------- |
| `link`      | run の span の中の `<a>`。run 自身の線に下線を足し、文字の色は変えない                                            |
| `highlight` | span の `background-color`。一括指定の `background` は、parser が色として通した画像を読み込んでしまうので使わない |
| `code`      | 等幅のファミリ（`resolveRunFontFamily`）と、文字の色を薄めた角丸の地。`highlight` があれば地はその色になる        |

- どの印も余白を足さない。ボックスは余白なしで測るため（`layoutVisualLines`）。
- `<a>` を span の中に入れるのは、Chrome が `<a href>` の両端で打った文字をその外に置くため。文字は span に入るので、
  リンクからは外れ、run の残りの見た目は保たれる。同じリンクの 2 つの run の間に入った文字はリンクの一部として
  読み戻し、編集面を描き直す。
- `href` は `isTextLinkUrl` が通したものだけを書く。書く場所は描画・編集面・エクスポートの 3 つで、それぞれが確かめる。
- 編集中のリンクは押せない。`ContentGroup` が、描かれた中身の `a[href]` すべて（Markdown の本文の中も含む）に
  `pointer-events: none` を当てるので、押すと周りの図形やラベルに、入れ子のキャンバスが描いたリンクなら枠に届く。
  編集面はこのグループの外にあり、リンクのクリックはキャレットを置くだけで、ページには届かない。
- プレビュー中（`isLinkPressable`）は、`PRESSABLE_LINK_SELECTOR` のリンク、つまり `http://`・`https://`・`mailto:` で
  始まるものに押下が届き、クリックすると新しいタブで開く（入れ子のキャンバスが描いたものも同じ）。run のリンクに
  `isTextLinkUrl` が許す方式と同じで、2 つが揃っていることはテストが確かめる。Markdown の本文に残る他のリンク
  （相対パス・`#見出し`・`tel:`）は押せないまま。相対のものは、キャンバスを載せたページ自身のアドレスを開いて
  しまうため。その押下とドラッグの見分け方は[ジェスチャーシステム](./04-gesture-system.ja.md)参照。
- エクスポート（`foreignObjectToSvgText`）は、描いた span から印を読み戻す。SVG のテキストには背景が無いので、地は
  run と行ごとの `<rect>` にして `<text>` の下に置く。高さは run のフォントに合わせ、ボックスの右端で切る。リンクは
  SVG の `<a>` になる。Chrome はインラインコードの地を `color(srgb …)` に計算するが、どの SVG ビューアも
  この形を読めるとは限らないので、`toSvgFill` が `rgb()` と不透明度に書き直す。

## 移動ドラッグは再描画せず開始時の状態をずらして描く

オブジェクトをドラッグしている間も reducer は毎フレーム移動後の位置を書くので、スナップ・
コントロールなど state を読むものはすべて本当の位置を見る。近道をするのは描画だけで、コネクターの
ビューポートカリングはそれに合わせる（後述）。
オブジェクトのドラッグハンドラが動かしたものを `"move"` ドラッグの `movePreview` として宣言し
（`rendering/layers/content/MovePreview.ts`。適用した差分・`moveByDelta` が新しい state を返した id・
ドラッグ開始時のオブジェクト）、`ObjectsRenderer` はその id を開始時の state から
`<g transform="translate(dx dy)">` の中に描く。開始時の state はドラッグの間ずっと同じ参照なので
`ObjectRenderBoundary` が描画を打ち切り、1 フレームで変わるのは動いたオブジェクトごとに属性 1 つになる。

- 描画するオブジェクトとコネクターはすべてこのラッパー `<g>` を持ち、ドラッグ外ではずらさない。
  境界の外側に置き、`data-canvas-export="flatten"` のほかに `data-*` を持たず、共有もしない。
  動いたオブジェクトをまとめる group にすると重なり順が変わり、出入りするたびに中身が再マウントされる。
- 描画側は推測しない。プレビューに載っていない id、state が開始時のままの id、テキスト編集中の
  オブジェクトは今の state から描く。一覧が正しいことは reducer が保つ。ドラッグのフレームは後段の
  整えが書き換えた id を外し、ドラッグ中のフォント到着（`REMEASURE_TEXT`）は測り直した id を外す。
  ほかの編集は移動ドラッグのフレームをまたいで残らない（拒否されるか、次のフレームが開始時の
  スナップショットからオブジェクトを組み直す）。
- 保存された頂点を持たないコネクターは、両端の持ち主がずれていればずらす。頂点を持つもの（頂点は
  持ち主が動いても動かない）と片端だけが動いたものは毎回経路を引き直す。直交ルーティングは折れ目を
  整数に丸めるので、ずらした直交経路はドロップで引き直すまで実際の経路から最大 0.5（ワールド単位）
  ずれることがある。
- ビューポートカリング（`controllers/hooks/utils/calcVisibleObjectIds.ts`）は、ずらすコネクターを描くとおりに
  判定する。開始時の経路の箱を差分だけ動かしたもの（`isConnectorShiftedWithOwners` を `ObjectsRenderer`
  と共有）。開始時の持ち主は参照が変わらないので、その箱の経路はドラッグ 1 回につき 1 度しか引かない。
  それ以外のコネクターは、まず経路を引かずに求まる外接範囲（`calcConnectorExtentBound`。端点・保存
  された頂点・持ち主の箱をルーターのマージン分広げ、ラベルの届く範囲を足したもの）で判定し、それが
  画面にかかるものだけ経路を引いて正確な箱を求める。画面外へ伸びるコネクターは、持ち主をドラッグ
  しても経路を引かない。
- カリングは箱を、キャンバスと同じ寿命のインデックス（`controllers/hooks/utils/visibilityIndex.ts`）に
  持ち続ける。ドラッグのフレームでは、コピーオンライトの objects から変わった id が分かるので
  （`collectCowChangedKeys`）、その id と、それらや `movePreview` に載った図形に付いたコネクターの箱だけを
  計算し直す。パンとズームで計算し直すのは、控えめな箱が画面にかかったコネクターだけ。それ以外の編集は
  普通のレコードで届くので、変わった id は、インデックスの持つオブジェクトと比べて見つける。文書を
  たどり直すのは、木が変わったとき（`rootIds`、グループの子、オブジェクトの消滅や種類の変化）だけ。
- 各 id の要素は、組み立ての材料が変わらない間は同じオブジェクトを返す（`useElementReuse`）。React は
  そのフレームで変わらなかったオブジェクトのラッパーと境界を丸ごと飛ばす。
- 前提は `moveByDelta` が描画の純粋な平行移動であること（`MoveByDeltaFunction` 参照）。ドロップは
  最終位置を持つ state と同じ state でプレビューを消すので、確定するフレームは state だけから描かれる。

## 描画が例外を出した図形は印に置き換え、キャンバスは落とさない

図形のデータの不変条件が壊れていると（領域の無いセルなど）、その描画は例外を出す。図形は 1 つずつ
`ObjectRenderBoundary`（`rendering/layers/content/`）の中で描いているので、境界がその場所に
`UndrawnObjectMark` を描き、コンソールに警告し、例外を親へ知らせる（`onDrawFailure`）。コネクターには境界が
無く、例外を出すと今もキャンバスごと落ちる。

- 印は図形の `data-kind` / `data-id` を持つので、選択・移動・削除ができる。描画の一部なので、書き出した
  画像にも入る。state から箱が読めないときは印も描かない。
- `useDrawFailureNotice`（`controllers/hooks/`）は、例外を出した state のまま描いている図形がある間、個数と理由の
  通知を出し続ける。state が替われば描き直すので、編集や元に戻す操作で直れば印も通知も消える。
- 通知は、いま見えている画面（ファイル自身の文書か、開いた canvas オブジェクト）の分だけを出す。枠の中に描いた
  図形には、その場所に印だけが付き、通知はそのキャンバスを開いたときに出る。
- 同じ state で型のコードを呼ぶほかの場所も、例外を外へ出してはならない。`ObjectPartKindRegistry.resolvePlacement` は
  `place` / `region` が例外を出した部位に null を返し（文字のエディタは開かない）、選択中のコントロールは
  1 つずつ `SelectionControlBoundary` に入れる。

## 色は「presentation 属性」か「CSS」かを使い分ける

判断軸は emotion か inline style かではなく、**presentation 属性で足りるか / CSS 関数の解決が要るか**。

- 静的な色で CSS 関数を使わない → SVG の presentation 属性で十分（`fill="currentColor"`、`stroke="#888"` 等）。
- `var(--jiscribe-*)` や `color-mix()` を使う → **presentation 属性では解決されない**。
  CSS プロパティとして当てる（`style={{ fill: ... }}` または emotion）。

### emotion と inline style の使い分け

- コンポーネントのクローム（コンテナ / ボタン / パネル / 入力など、`:hover`・状態・レイアウトを持つもの）→ emotion `styled`。
- アイコン内部の小さな SVG 塗りで、CSS 関数解決のためだけに CSS が必要 → inline `style`。
  アイコン群は素の SVG 属性で統一されているため、1 アイコン内で emotion と属性を混在させない。

該当コード例:

- `style={{ fill: theme.transparentChecker }}` … `controllers/ui/icons/ColorPreviewIcon.tsx`
- `style={{ stroke: theme.transparentChecker }}` … `controllers/ui/icons/BorderColorIcon.tsx`

## UI クロームはテーマトークン、図形データの色とは区別する

色には性質の異なる 2 種類があり、出所を必ず分ける。

|            | UI クローム                                        | 図形データ                                     |
| ---------- | -------------------------------------------------- | ---------------------------------------------- |
| 例         | メニュー・ツールバー・選択枠・スナップガイド       | 図形の `fill` / `stroke` / `fontColor`         |
| 出所       | `foundation/theme/themeTokens.ts` のテーマトークン | ドキュメント（`.jis`）に保存される値           |
| テーマ追従 | する（ホストが注入したテーマに従う）               | しない（ユーザーが指定したデータ）※auto を除く |

### `"auto"`（テーマ追従色）— 図形データの例外（issue #38）

図形データの色には例外として sentinel 値 `"auto"` を許容する。`"auto"` は「具体色未指定 ＝
テーマに従う」という曖昧さのない**データ上の意味**で、保存値がテーマ依存にならないため
ポータビリティを壊さない。新規図形の `stroke` / `fontColor` の既定値はこの `"auto"`。

- **保存**: `.jis`・State には `"auto"` のまま保持する。Mapper では変換しない。
- **解決**: 描画時に `rendering/objects/utils/resolveAutoColor.ts` が**ロール（役割）ごと**に
  テーマ色へ解決する（例外も含めて後述）。
- **明示色**: ユーザーがカラーピッカーで具体色を選ぶと、その時点で具体値として保存され、以後は
  従来どおりテーマ非依存で表示される（後方互換）。

#### auto はロール（役割）ごとのテーマトークンへ解決する

`"auto"` が「従うべき色」はフィールドの役割（ロール）で決まる。図形データの auto は
`resolveAutoColor(value, role)`（`rendering/objects/utils/resolveAutoColor.ts`）で解決する。ロールと
解決先の正本は同ファイルの `AutoColorRole` と対応表で、例えば次のように解決する。

- 墨（`ink`）… `stroke` / `fontColor` → `theme.objectInk`（`var(--jiscribe-object-ink)`）
- サーフェス（`surface`）… `fill` → `theme.objectSurface`（`var(--jiscribe-object-surface)`）

`objectInk` / `objectSurface` は図形専用トークンで、UI クロームの `foreground` / `surface` とは別枠。
ホストはメニュー文字色を変えずに図形の墨だけを設定できる（ライトテーマで純黒にする等）。

ラベルの背景は例外で（コネクターラベルの `fill` と、`features.text: "label"` の図形が下ラベルの後ろに
塗る `labelFill`）、`resolveAutoColor` を通さず
`resolveLabelFill`（`rendering/objects/utils/resolveLabelFill.ts`）が auto と
未指定を文書の面の色へ解決する（背後の線を抜くため）。これは文書の `background` が不透明ならその色、
そうでなければ透けて見える下の色になる。ページ自身の文書ならテーマのキャンバス色 `theme.canvasBg` で、
こちらは CSS 変数のままなのでテーマに追従する。入れ子のキャンバスが持つ文書なら、枠の中に描くときも開いたときも、その枠の周りの面の色。
`CanvasScreen` が `state.background` からこれを求め（`rendering/objects/utils/resolveDocumentSurface.ts`）、
`DocumentSurfaceContext`（`rendering/objects/DocumentSurfaceContext.ts`）で配る。読むのは両方のラベルと
ラベル背景のスウォッチで、画像エクスポートはラベルの computed style を
焼き込むのでこれにも揃う。
不透明とは、ブラウザが alpha 1 の `rgb()` 色へ解決できること。それ以外は下の色
（`resolveDocumentSurface` の `surfaceBelow`）のままにする。
透けて見えるのはそちらだから。透ける `background`（`transparent`・どの書き方でも alpha 1 未満）、要素ごとに
解決されるもの（`var()`・`currentColor`）、ブラウザが別の色空間のまま保つもの（`oklch()`・`color-mix()`）、
ブラウザが色と解釈しない値が当たる（`foundation/color/isOpaqueCssColor.ts`）。
入れ子のキャンバスのラベルには下の枠の層（次段落）を付けない。そのため `background` を持たない入れ子の文書から
外側の枠の塗りが透けて見える所でも、内側の auto のラベルは外側の文書の面の色で抜く。

枠の上にある auto のラベルは、その枠の塗りの上にも描き、ページ色で浮かずに枠に馴染ませる。枠に数えるのは
`labelBackdrop` を宣言した型（container・awsGroup）だけ。`resolveLabelBackdrops`
（`controllers/hooks/utils/resolveLabelBackdrops.ts`）が描画順に図形を舐め、各ラベルの箱の中心点が、それより前に
描かれた枠の塗る領域に入っているかを見る（領域の辺の上は内側に数える）。`<Canvas>` は描くものが変わるたびに、ドラッグの各フレームも含めてこれを求め直す（`useLabelBackdropStore`）。結果は
ストアに入れ、各ラベルは持ち主の id で自分の分だけを購読する（`rendering/objects/LabelBackdropStoreContext.ts`・
`useLabelBackdropLayers`）。ラベルはページ色を塗り、その上に、中心点が入っている領域ごとに箱全体の矩形を
領域の色と不透明度で重ねる（`rendering/objects/base/LabelBackdropLayers.tsx`）。半透明の塗りもテーマ色も枠と
同じ見た目になる。枠の境界をまたぐラベルは、中心点が枠の中なら箱全体が枠の塗りになり、外ならページ色だけになる。
container の見出し帯と本体をまたぐラベルは、中心点がある側の色になる。
層があるときはページ色と層を `shape-rendering="crispEdges"` で描き、縁を同じピクセルに揃えて、箱の周りに
ページ色の縁が出ないようにする。
枠かラベルの持ち主が回転・反転していても同じ規則で、中心点を枠の座標に直して比べる。
コネクターラベルをインライン編集している間も、箱はキャンバスがエディターの下に描き続ける。エディターは
透明で文字だけを描く。箱と背景は、入力中の文字と作成中のラベルの配置を接いだオブジェクト
（`graftTextEditDraft`）から求めるので、どちらも打鍵ごとに追随する。作成中の空のラベルも含む。

**単一ルール**: 「auto はロールのテーマトークンへ解決し、色は CSS で当てる」。`var(--jiscribe-*)` は
SVG presentation 属性では解決されないため、stroke / fill / arrow の color も含め**色は属性では当てない**。

- 図形要素は emotion `styled`（`RectElement` 等）なので、解決済みの色を **`strokeColor` / `fillColor`
  props で渡し、styled 定義側で CSS として補間**する。emotion はテンプレートに文字列補間するが、
  補間する色・フォント値の CSS 安全性（インジェクション防御）は**外部入力の境界**（parser
  の二段検証 / クリップボードの state 検証）で担保済みのため、sink 側での無害化は行わない（原則 4）。
- `fillOpacity` / `strokeOpacity` も同じ経路を通る。`fillColor` / `strokeColor` と同じ styled 要素へ
  `fillAlpha` / `strokeAlpha` という prop 名で渡し、CSS の `fill-opacity` / `stroke-opacity` として
  補間する（CSS プロパティと別名なのは、SVG 属性として妥当な prop を emotion が要素へも書き出す
  ため）。これで 1 要素の塗りが CSS と属性に割れることはない。塗りの両半分は 1 箇所
  （`rendering/objects/utils/shapePaint.ts`。`@jiscribe/canvas` からプラグインへも公開）に書く。
- 矢尻は `<marker>` ではなく独立した要素で、線の `strokeOpacity` を要素の `opacity` として受け取る
  （styled 側の prop 名は同じ理由で `alpha`）。
  塗りつぶしの矢尻（線色を `fill` に塗る）も中抜きの矢尻（`stroke` に塗る）も、この 1 つのルールで
  まかなえる。
- styled を持たない素の SVG 要素（描画プレビュー等の `<rect>` / アイコン）では inline `style` で当てる。

これにより解決値の種類も適用方法も全フィールドで一貫する。`currentColor` や `ContentGroup` への
`color` 設定による暗黙解決には依存しない（以前あった「前景は currentColor、面は token」「属性 vs
style」という 2 方式混在を解消）。

- 「面＋前景」の組（fill:auto + fontColor:auto）は VSCode の surface↔foreground ペアと同じく
  可読性が保たれる。`fill` の既定は `"transparent"`（塗りなし）のままで、`"auto"` は別オプション。
- Sticky の `fontColor` は固定の色付き背景を持つため `"auto"` にせず `#000000` を据え置く。
- UI クロームのカラープレビュー（ObjectMenu やプロパティパネルの色見本）も、描画と同じ解決関数
  （`resolveAutoColor`、ラベル背景は `resolveLabelFill`）で auto をトークン色に解決して渡す。解決値は
  `var(--jiscribe-*)` になりうるので、`ColorPreviewIcon` は fill を inline `style` で当てる。

## ホストによるテーマ注入（issue #150）

テーマはホストが注入する中立な仕組みで、canvas 自体は VSCode を知らない。

- **中立トークン**: `theme`（`foundation/theme/themeTokens.ts`）は中立な `--jiscribe-*` CSS カスタムプロパティを
  参照し、フォールバックにはダークプリセット値を持つ（`var(--jiscribe-foreground, #cccccc)`）。
  テーマは CSS 解決時に決まるため、emotion スタイルは静的なモジュール定数のままでよい。
- **注入**: ホストは Canvas の `theme` prop に `CanvasTheme`
  （`foundation/theme/CanvasTheme.ts`）を渡す。Canvas ルートが `theme.tokens` を `--jiscribe-*`
  カスタムプロパティとして注入する（`foundation/theme/themeCssVars.ts`）。カスタムプロパティは継承されるため、
  配下のすべてのスタイルが解決できる。
- **2 つの伝搬経路**: CSS で消費するトークンはカスタムプロパティ経由。JS で消費する値
  （例: ズーム補正計算に使うハンドル寸法、後述の `colorScheme`）は `CanvasThemeContext`（`useCanvasTheme()`）経由で、
  `var(...)` 文字列ではなく具体値でなければならない。
  - **フォントをテーマに載せない理由**: 内容から導出する箱は doc が名指すファミリで JS 計測する
    （`@jiscribe/doc` の `rules/text/layout`）ので、canvas が同梱していないファミリは正しく計測できない — テキストが実際に
    描かれる字面とは別の字面で箱が決まってしまう。したがって doc が名指せるファミリは閉じた集合
    （`CANVAS_FONT_FAMILIES`。`@jiscribe/canvas/fonts.css` が同梱する）で、どれも指定しないスロット
    は `DEFAULT_FONT_FAMILY` へフォールバックする。この定数が唯一のフォールバックで、描画・計測の
    各地点は上から渡されるのではなく直接 import する。新規図形に書き込まれる既定値も同じもの。
  - **フォントの読み込み完了が第 2 の信号である理由**: ファミリだけではテキストの計測結果は
    決まらない。web フォントは初回描画の後に届くので、内容から導出する箱はスタックの総称
    キーワードで計測され、その直後に別のメトリクスの字面で描かれる。`useFontsLoadedNonce` が
    `document.fonts` を監視し（初回レイアウト分は `ready`、日本語入力が引き起こす後続の
    unicode-range 取得は `loadingdone`）、カウンタを返す。`CanvasFile` は値が動いたら `REMEASURE_TEXT` の
    dispatch に変え、`reconcileObjectContentSizes` を `forceRemeasure` 付きで再実行する。
    スロットからは要求できない唯一のパス。これが受け持つのは誰も待っていなかった到着で、マウント時の
    doc 自身の字面は後述の事前読み込みゲートが受け持ち、そちらは決着時に自前で再計測を dispatch
    する。どちらのフックも直接は使わない。`CanvasFile` の入口は
    `useDocFonts`（`controllers/hooks/useDocFonts.ts`）で、この 2 つはその後ろにいる —
    2 つの信号を 1 つのカウンタと 1 つの `onFacesChanged` コールバックに畳み、内容をまだ
    隠しているかどうかも返す。どちらの変化でも先にテキスト計測の世代を進める
    （`useFontsLoadedNonce` はカウンタを動かす前、事前読み込みは決着でコールバックを呼ぶ前）。
    カウンタに反応するレンダーも dispatch も、代替フェースで測ってキャッシュした大きさを読まない。dispatch が届くのは state に
    現れる箱だけなので、描画層へもカウンタを `FontsLoadedNonceContext` として配る。こちらは
    このカウンタとゲートの決着を足したもので、どちらも「計測し直せ」以上のことを言わない。レンダー中に
    計測するもの（レコードの帯・コネクターのラベル箱・テキストの当たり帯）はこれを購読しており、
    値が動けば memo を貫いて再レンダーされ、計測がやり直される。字面自体はオプトインで、
    `CANVAS_FONT_FAMILIES` が挙げるものを使うにはホストが `@jiscribe/canvas/fonts.css` を
    import する。
  - **内容を字面の到着まで見せない理由**: nonce はレイアウトを直すが、直る過程が見えてしまう —
    最初のフレームはフォールバックで描かれ、少し後にガクッと収まる。そこで canvas は、何かを
    見せる前に、その doc が描く字面を要求する。`collectDocFontRequests` がマウント時の state を
    走査し、テキストスロットとコネクターのラベルを入れ子のキャンバスが持つ doc の中まで降りて集め
    （スロットは描画側と同じ型の既定値を通して解決し、ファミリ・ウェイト・スタイルを上書きする run と
    インラインコードの run は、それ自体を 1 つの字面として数える）、
    字面ごとに「その字面が描かねばならない文字」を添えた要求を 1 件ずつ返す。
    `useDocFontsPreload` はそれを `document.fonts.load` へ渡す。文字を添えることこそが肝で、
    unicode-range 分割ではテキストがレイアウトされるまで何も pending にならないため
    `fonts.ready` は即座に解決して何も語らない。テキストを名指しして初めて、ブラウザは doc が
    必要とするサブセットだけを取りに行く。到着までシーンは隠す — 内容のグループに
    `visibility: hidden` を当てるので、レイアウトは残り（隠れたグループでもブラウザは描く分の
    字面を取りに行く）、その下の地（背景とグリッド）は出たままになる。ゲートが開くのは、全要求の
    決着か `FONT_PRELOAD_TIMEOUT_MS`（2 秒）の早い方。それを超えて真っ白なままの方が、nonce が
    後から直す再レイアウトより悪い。決着時は同じコールバックの中で `REMEASURE_TEXT` を dispatch
    してからフラグを立てるので、内容が現れるフレームは既に本来の字面で計測されている。対象は
    マウント時の doc だけで、後から差し替えられた doc は nonce の経路だけを通る。
    `fonts.css` を import していないホストが失うものは無い — 取りに行く字面が無いので、
    load は即座に解決する。
- **標準テーマ**: `darkCanvasTheme`（既定。その値はトークンのフォールバックを兼ねる）と
  `lightCanvasTheme` をパッケージから export する（`foundation/theme/themePresets.ts`）。
- **`colorScheme`**: 図形が JS の値として読むテーマ項目（`CanvasColorScheme`）。トークンが塗る地の明暗
  （`"light"` / `"dark"`）を名指し、地ごとに図版を出荷していてトークンでは塗り替えられない絵が使う —
  AWS アイコンはこれで公式の Light / Dark の図版を選ぶ（canvas-sdk の `IconSetArt`、
  `packages/canvas-sdk/src/presentation/iconSet/IconSetArt.tsx`。`useCanvasTheme()` から読む）。
  `canvasBg` から推定せず必須項目にしているのは、トークンが canvas には読めない `var(...)`
  文字列でありうるため。そのため、トークンは固定のままエディタの地に追従するホスト
  （VSCode）は配色ごとにテーマを持って差し替える。
- **VSCode マッピング層**: VSCode ホスト側（このパッケージではない）が、トークン値として
  `var(--vscode-..., <ダークフォールバック>)` 文字列を渡すことで `--vscode-*` を中立トークンへ
  マップする（`apps/vscode-extension/src/webview/vscodeCanvasTheme.ts`）。VSCode 結合はこの 1 枚
  だけで、ホスト側に置かれている。

### 細則

- 描画専用の「汎用」シェイプ（矢印・GroupIcon 等）は `theme` を直接 import しない。
  図形データ色の auto 解決は描画層の解決関数（`resolveAutoColor` など）に委ね、シェイプは
  解決済みの色を props/`style` で受け取るだけにする。描画層で `theme` を直接参照するのは、auto の解決や
  キャンバス自体のスタイル（`CanvasViewStyled.ts`）のように、テーマそのものを扱う箇所に留める。一方 ObjectMenu 専用のカラー系アイコン
  （ColorPreviewIcon / BorderColorIcon 等）は UI クロームなので `theme` トークンの参照を許容する。
- 透明（none）インジケータの市松は `theme.transparentChecker`（前景色を薄く重ねる）で表現し、
  ライト / ダークで濃淡が自動反転するようにする。固定グレーは使わない。
- 短命なアクセントオーバーレイ（スナップガイド等）も UI クロームとしてテーマトークンで塗る
  （`controllers/ui/feedback/SnapGuides/SnapGuides.tsx` は `theme.handleAccent`）。トークンは
  `var(--jiscribe-*)` になりうるので、presentation 属性ではなく inline `style` で当てる。
