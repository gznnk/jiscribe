> 🌐 English version: [03-data-model-and-persistence.md](./03-data-model-and-persistence.md)

# データモデルと永続化

canvas はデータを 2 つの形で持つ。**Doc**（保存用・ツリー）と
**State**（実行用・フラット）で、両者を Mapper が相互変換する。
この分離は [設計思想](./01-design-philosophy.ja.md) の「性能優先」と「境界での防御」に基づく。

## Doc と State

|      | Doc（`@jiscribe/doc`）                   | State（`states/`）                          |
| ---- | ---------------------------------------- | ------------------------------------------- |
| 用途 | 永続化・ファイル I/O                     | ランタイム編集                              |
| 形   | ツリー（`GroupDoc.children` に子を内包） | フラット（`objects` は ID キーの `Record`） |
| 例   | `RectDoc`, `GroupDoc`, `ConnectorDoc`    | `RectState`, `GroupState`, `ConnectorState` |

ツリーは人間にもファイル差分にも読みやすい一方、編集時の探索・更新には不向き。
そこで実行時はフラットに正規化し、ID で O(1) アクセスできるようにする。

## Mapper による相互変換

形状ごとに State と Mapper を共配置する（[アーキテクチャ](./02-architecture.ja.md) の「共配置」）。
各 Mapper は **自身のプロパティのみ** を変換し、子要素の再帰は行わない。

```
states/objects/primitives/rect/
├── RectState.ts         # State 型
├── RectMapper.ts        # Doc ↔ State
├── validateRectState.ts # State のバリデータ
└── __tests__/
```

全体変換は `states/canvas/CanvasMapper.ts` が一元管理する（`canvasToState` / `canvasToDoc`）。
CanvasMapper は形状タイプごとの Mapper を、引数で受け取る `ObjectMapperRegistry`
（`states/registry/`。実体はキャンバスごとのレジストリ束の `registries.objectMapper`）から引いて
多態的に呼び出す。`canvasToState` は、内容から枠を導き直す型のために `ObjectContentResizerRegistry`
も受け取る。束ごとではなくレジストリを個別に受け取るのは、どちらも **`states/` 層のレジストリ**
（対象の Mapper 群と共配置）で、controllers 層のレジストリ束に依存しないためである（理由は
[アーキテクチャ](./02-architecture.ja.md) を参照）。ツリー ↔ フラットの
構造変換（親子関係の展開・再構築）はこの一点に集約し、個々の Mapper には漏らさない。

## 永続化フォーマット（`.jis` / `CanvasDoc`）

保存形式は `CanvasDoc`（`@jiscribe/doc` の `model/canvas/CanvasDoc.ts`）。

```jsonc
{
	"version": 1,
	"root": [
		/* ObjectDoc とコネクターを z-order 順（背面→前面）で混在させた配列。
		   group は children を内包。コネクターは group の子にはならず root 直下のみ。 */
	],
}
```

- `root` … 図形とコネクターを混在させた単一配列。図形には登録済みの型なら何でも置ける（組み込みの型は `@jiscribe/doc` の `definitions/builtin/builtinObjectDocDefinitions.ts`、それ以外はプラグインが足す）。**配列順がそのまま重なり順（z-order）**になる。文章の文書では、代わりに `page` を 1 つだけ置く（下の「ページの文書」）
- トップ階層には `version` と `root` のほか、省略可能なフィールド（キャンバス面の色 `background` など）がある。正本は `CanvasDoc.ts`
- `$schema` … 生成しない。既存の `.jis` が持っていても parse は受け付けるが、保存時に `canvasToDoc` が落とす（`$schema` 行のあるファイルを編集すると保存でその行が消えるのは意図どおり）
- コネクター（`type: "connector"`）… 端点は `source` / `target` の `owner{type,id}` + `anchor` で対象図形を参照する。`root` 直下にのみ置かれ、group の子にはならない。少なくとも一方の端点が owned であること（両端 free は不正）
- 色フィールド（`stroke` / `fontColor` / `fill`）… 具体的な CSS 色のほか、sentinel 値 `"auto"`（テーマ追従）を取りうる。`"auto"` は描画時にテーマ前景色へ解決される（[描画・テーマ](./08-rendering-and-theme.ja.md) 参照）。新規図形の `stroke` / `fontColor` の既定値は `"auto"`
- 数値フィールド（座標・サイズ・回転）… 丸めは **State → Doc へ変換する地点**で `PRECISION` に揃える。ジェスチャーやコマンドの計算地点では丸めない。Doc の幾何は State から導出されるため（`x = cx - width / 2`）、手前で丸めても導出でずれる。境界 1 か所で決めることで、自前では丸めない経路（グループ変換・プラグインの制御点・`createDocOps`）も同じ精度に乗る。丸め関数は `@jiscribe/doc` の `rules/rounding/roundDocNumbers.ts` にまとまっている
- polygon / polyline の頂点（`points`）… 頂点は `handleIn` / `handleOut` を持てる。値はその頂点からの相対のずれ（ワールドの単位と軸）で、2 頂点の間の区間を 3 次ベジェに曲げる（`@jiscribe/geometry` の `PolyVertex`）。省いた側はずれ 0 とみなし、polygon の閉じる区間は最後の `handleOut` と最初の `handleIn` を使う。制御点を持てるのは `geometry: "poly"` の型（polygon と polyline）で、connector は `geometry: "route"` の型として経由点を素の点で持つ。connector の経由点に制御点を書くと他の未知のキーと同じくパーサーが警告して削る。制御点のずれは座標と同じく丸め、書かれた制御点はずれ 0 でも保つので、文書は同じ綴りで往復する
- 形式仕様の全文は `../../doc-schema/assets/jiscribe.schema.json` を参照（散文の導入は `../../doc-schema/assets/ai-guide.md`）

### ページの文書: 図面の代わりに `page` を 1 つ

`root` が `page` 型のオブジェクトちょうど 1 つのファイルは、文章の文書。ファイルのほかの場所にそれを示すものは
無い（モードも別の `version` も持たない）。parse 済みの doc には `isPageDocument` / `readPage`（`@jiscribe/doc` の
`rules/page/`）で問う。

```jsonc
{
	"version": 1,
	"background": "#ffffff", // 紙の色
	"root": [
		{
			"id": "body",
			"type": "page",
			"headingNumbers": true,
			"children": [
				{ "id": "p1", "type": "paragraph", "kind": "heading1", "text": "概要" },
				{ "id": "p2", "type": "paragraph", "text": "注文はまず保存される。" },
			],
		},
	],
}
```

- **置ける場所** … 構造の決まり（`checkStructure`）。page はファイル自身の `root` のただ 1 つの要素、paragraph は page の直下だけで、パーサーが知っているほかの型は page の直下に置けない。未登録の型のオブジェクトは page の中にも置け、その位置に残る。page の隣に何かがあるファイルは、直して開くのではなくエラーにする。この型を知らない古いビルドは、文章の文書を空のキャンバスとして開き、そこで描いたものは page の隣に入るため。エラーは、取り除くべきオブジェクトを id で挙げる
- **`kind`** … その段落が何か（`ParagraphKinds`。題名・見出し・本文・箇条書きの項目・引用・コード）。見た目はこれで決まる。値は `PARAGRAPH_LOOKS`、上に何があるかで変わる間隔は `calcParagraphSpaceBefore`。段落は自分のスタイルを持たず、run も文字サイズと書体を持たない
- **箇条書きと番号** … 箇条書きを表すオブジェクトは無く、続いて並ぶ項目（`bullet` / `numbered`、深さは `listLevel`）がそのまま箇条書きになる。項目の記号・番号と見出しの番号は保存せず、並びから計算する（`calcParagraphMarkers`）。段落を動かせば、後ろの番号は付け直される
- **`<Canvas>` は文章として表示する** … キャンバスではなく専用の画面に出す（[文章の文書](./14-page-documents.ja.md)）。キャンバスは 2 つの型の State も Mapper もコンポーネントも持たない（`PageOnlyObjectTypes`）。それでも貼り付けの検査は 2 つの型を知っている（`createCanvasDocValidatorRegistry`）。page を持つ `canvas` の貼り付けを受け入れると、開けないファイルとして保存されてしまうため

### `image` はファイルを指すだけで、キャンバスは読まない

`image` が持つのは `src` ——`.jis` があるディレクトリからの相対パスで、その中に
収まるもの（区切りは `/`、`..` 不可、絶対パス・URL 不可）。画像本体は文書に入らず、
`width` / `height` は必須なので、ファイルに手が届かない環境でも文書のレイアウトは
成り立つ。

ファイルを読むのはホストの仕事で、`<Canvas>` の
`resolveImage` prop がその口。`meta.reference` を `onOpenReference` へ渡すのと
同じく、`src` を無加工で渡して `Blob` を受け取る。キャンバスはパスを解決も検証も
しない——ホストが共有する唯一の読み方は `splitDocRelativePath`（`@jiscribe/doc`）。
prop を省いても、promise が reject しても、ブラウザが画像としてデコードできない
バイト列を返しても、そもそも `<Canvas>` の外で描かれても、図形はプレースホルダを描く。画像が黙って絵から消えることはない。

届いたものは `src` ごとに保持する（`useDocImages`）。画面の `<image>` が描く blob
URL と、同じバイト列の `data:` URI の 2 つで、後者が書き出しに使われる。blob URL は
作られたタブの外では何も指さないので、`.jis.svg` と PNG はどちらもバイト列を埋め込む。
ファイルが届かなかった画像と、届いてもデコードできなかった画像は書き出しから外す——図を見る人が受け取るのは
プレースホルダの絵そのものであって、切れた参照ではない。

### テキストモデルの非対称（図形の `text` とコネクターの `label`）

文字を持つフィールドの格納形が、図形とコネクターで **意図的に非対称** になっている。

- **単一本文の図形（rect / ellipse / diamond / sticky など）** … `text` / `textAlign` / `fontColor` … を
  **トップ階層にフラット**で持つ（`features.text: "body"` が `TextStyleDoc` を合成する）。
- **ソース言語の図形** … `features.text: "source"` を宣言し、同じフラットな群を、その本文が持てる
  ぶんだけ狭めて持つ（`SourceTextStyleDoc`）。`text` はプレーンな string のみで run 形式を取らず、
  装飾のタイポグラフィ（`fontWeight` / `fontStyle` / `textDecoration`）を持たない——それを決めるのは
  図形自身の構文だから。どのフィールドを受け付けるかの正本は `textStyleKeysOf`、root 形式の単一本文か
  の判定は `isSingleBodyText`。
- **文字から大きさが決まるラベルを持つ図形（server / actor / awsIcon / brace など）** … `features.text: "label"` を宣言し、
  `"body"` の図形と同じフラットな群から `verticalAlign` と `textVerticalBasis` を除き（ラベルの箱は
  文字から大きさが決まり、ブロックを動かす余白が無い）、ラベルの後ろに塗る色 `labelFill` を足して持つ
  （`LabelTextStyleDoc`。省略・`"auto"` は文書の面の色で抜き、下にある枠の塗りをその上に重ねる）。ラベルは箱の下に置かれ
  （`calcLabelTextRegion`）、型の UI 定義が自分で置くならそこに置かれる（brace の先端の先。
  `textRegion` と `visualBounds` で）。どちらでも doc はテキスト領域を宣言しない。
- **自分の箱の内側に見出しを持つ図形（awsGroup）** … `features.text: "innerLabel"` を宣言し、同じ
  見出しから `labelFill` を除いて持つ（`InnerLabelTextStyleDoc`。見出しは図形自身の塗りの上に乗る）。
  既定の置き場所が無いので、UI 定義が必ず自分で置く（AWS グループの角のバッジの横。`textRegion` と
  `visualBounds` で）。どちらの見出しかは `isCaptionText`、`labelFill` を持つかは `hasLabelFill` で問う。
- **複数スロットの図形（uml-shapes の record など）** … `features.text: "slots"` を宣言し、`text` を
  **スロット ID キーのオブジェクト**で持つ（`text: { name: {…}, rows: {…} }`。各スロットは
  `TextSlot` = 内容＋タイポグラフィで、スロット集合は型ごとにクローズド）。
- **page の段落** … `features.text: "paragraph"` を宣言し、トップ階層に `text` だけを持つ（`ParagraphTextDoc`）。
  中身は `RichText` で、文字の書式も配置も横に持たず（どちらも段落の `kind` が決める）、run も文字サイズと書体を
  持たない（`PARAGRAPH_TEXT_RUN_KEYS`）。`"pathLabel"` と同じく、宣言できるのは組み込みの型だけ。
- **コネクター** … `features.text: "pathLabel"` を宣言し、注記を `label` の **ネストした 1 オブジェクト**で持つ。
  中身は本文 `text`（`RichText`。図形の本文と同じく run で部分スタイルを持てる）、経路上の配置（`position` / `offset`）、
  文字スタイル（キャプションと同じ集合。スロットの全項目から `verticalAlign` を除いたもの。`textStyleKeysOf("pathLabel")`
  の答え）、背景と枠線で、型の正本は
  `@jiscribe/doc` の `ConnectorDoc.ts` の `ConnectorLabel`。背景 `fill`・枠線 `stroke` などは図形と
  同じ語彙を借りるが、`label` の中にネストする点が異なる。
  State 側ではラベル全体がコネクタの唯一のテキストスロット（`text.label`。`ConnectorMapper`）に
  同じ `ConnectorLabel` の形でなり、図形のスロットと同じくピック・編集・スタイル適用される（文字の書式は
  コアの文字の行、箱はコネクタ自前の `label.*`）。配置と
  箱のスタイルも文字と並べてスロットに載る（型はスロットに自分のフィールドを載せてよい。`TextSlots`
  参照）。スロットは常にあり、文字を 1 つも持たなければラベル無しで、そのとき配置は持たない（文字が空の文書の
  `label` は読み込みで `position` / `offset` を失う）。文書は 1 つの `label` のままで、文字かほかの
  フィールドがあるときだけ書き戻す。

**本文の一部のスタイルと印（run）。** 1 つの本文（`RichText`）は、一部だけ違うところができるまでは
プレーンな string、できてからは run（`TextRun`）の列になる。run が文字のほかに持つフィールドは 2 種類。
**タイポグラフィ**（`InlineTextStyle`）はスロットの値を項目ごとに上書きする。**印**（`TextRunMarks`）は
その文字の並びが何であるかを表す: `link`（開く先の URL）・`highlight`（文字の後ろに塗る色）・`code`
（`true` ならインラインコード。run が自分の書体を持たなければ等幅で描く。`resolveRunFontFamily`）。印を
持つのは run だけで、スロットに対になるものは無い。だから図形やスロットに書いた印は未知のフィールドで、
全体に付けるときはその本文を覆う run に書く。後から図形全体にスタイルを当てても、消えるのは run の
タイポグラフィだけで印は残る。リンクは絶対 URL の `http:` / `https:` / `mailto:`（`isTextLinkUrl`）で、
描く側もこれで確かめ直す。編集がプレーンな文字列で戻ってきたとき（`remapRichText`）、打った文字は隣の
タイポグラフィ・`highlight`・`code` を継ぐが、リンクに入るのはその内側か、その一部を置き換えたときだけ。
リンクの後ろに足した言葉は、リンクが指すものではないため。

State 側は図形のどの形も **keyed スロット一形**に正規化される（root 形式の型は mapper が単一
`body` スロットへ展開し、保存時に畳み戻す。`TextSlotsMapper` 参照。移すのはその text type が
受け付けるフィールドだけなので、`"source"` のスロットは装飾のフィールドを持たず、内容は
プレーンな string で書き戻る）。描画・編集・スタイリングの
consumer はこの正規形だけを読むので、doc の形による分岐を持たない。

この差は層の都合ではなく、**役割（ロール）の違い**を映したもの。図形の `text` は「その図形の
_本文_」（中心的・ほぼ主役・ボックス内整列あり）。コネクターの文字は「辺に付く _注記_（edge label）」
（任意・副次的・縦の整列なし）で、さらに `position`（経路に沿った比率）/ `offset`（垂直距離）という
**コネクター固有の配置軸**を持つ。フラットに流用すると (1) これら固有フィールドが他キーと混ざって
帰属が読めない (2) 線の短いタグに無関係な `verticalAlign` が付く、という
歪みが出る。**違うものは違う形でよい**（無理に揃えるのは「偽の一貫性」）という判断。これは JSON を
生成する AI から見ても、型ごとに持つものが違う前提（`../../doc-schema/assets/ai-guide.md` は
"Object quick reference" や "Geometry by type" で型ごとに分けて説明している）と整合し、混乱コストは低い。

この非対称が気になった場合の指針:

- **解は「下げる」ではなく「上げる」**。対称性を取りたいなら、コネクターを平らにする（固有フィールドが
  浮く・無関係フィールドが付く前述の歪みが復活する）のではなく、**図形側も `label` ネストに寄せて
  揃える**のが筋。後方互換は不要方針（自分しか使っていない）なので技術的には可能。
- **ただし second reason が出るまでやらない**。実際に #167 で「図形に複数テキスト領域」という
  第二の動機が現れた際、採ったのは label ネストへの統一ではなく**名前付きテキストスロット**
  （State は常に keyed、単一本文の doc はフラット糖衣を維持）だった。コネクター `label` は
  その後 State 側でスロットになり、文字の種別 `"pathLabel"` を持つことで型固有の分岐が消えた（文書は
  ネストした `label` のまま）。
- **完全対称は本質的に取れない**。仮に全部ネストしても、キー名は図形＝本文（`text`）、
  コネクター＝注記（`label`）で **意味が違う**ため、ある種の非対称は概念上どうしても残る。

**スタイリング UI のネスト対応（ドット記法）**: スタイリングのプロパティ更新配管
（メニュー項目 → `STYLE_INTENT` または ObjectMenu のジェスチャー `set:{property}:{value}` →
`applyStyleAction`）はフラットなプロパティ名を運ぶ。ラベルのスタイル（`label.fill` /
`label.stroke` / `label.strokeWidth` など）はネストのため、この配管に **ドット記法のプロパティ名のまま相乗り**させる。
2 経路とも収束点は `applyStyleIntent` の 1 か所。`label.*` は connector 自前のスタイル表
（`CONNECTOR_STYLE_TABLE`）で宣言され、各エントリがラベルのスロット（`connector.text.label`）へ
そのフィールドをマージして書く。共有 UI
（`ObjectMenuColorPickerGrid` / `ObjectMenuSlider`）と `commit`（ライブプレビュー＋履歴 1 件）の機微を
再実装せずに再利用するための割り切り。専用アクションを増やす案は、この commit 機微を二重持ちすることになるため
採らない。ただしスタイルレジストリの管轄外のものは兄弟アクションを通る。枠そのものの数値（位置・サイズ・回転）は
`TRANSFORM_PROPERTY_UPDATE`、doc 自身の設定（キャンバス面の `background` と表示の宣言 `view`）は `DOCUMENT_PROPERTY_UPDATE`、
オブジェクトの `meta` は `META_PROPERTY_UPDATE`。どれも commit 機微は二重に持たず、コミット末尾
（`controllers/reducer/canvasReducer.ts` の `commitPropertyUpdate`）を共有する。`DOCUMENT_PROPERTY_UPDATE` は
対象が選択ではなく doc である点が違い、`null` はヘッドレスの `setBackground` / `setView` と同じく「フィールドを消してホストに任せる」を意味する。

## parser の二段検証（境界での防御）

外部から渡る JSON 文字列は、`createCanvasParser` が返すパーサー（`@jiscribe/doc` の `parse/`）が
**例外を投げずに判別可能なユニオン**（`CanvasParseResult`。定義は `parse/createCanvasParser.ts`）で
結果を返す。これにより拡張側・Webview 側が同一ロジックを共有し、エラーの取りこぼしを防ぐ。

失敗は段ごとに別の `kind` で返る（JSON の構文エラー・構造エラー・意味エラー・検証中の予期しない例外）。
成功（`ok`）は doc に加えて、取り除いた内容・読まずに残した内容・整理した group を報告する `warnings` を持つ。

検証は 2 段階で、その手前に、文書の入れ子の深さを見る段と、形式が今は書かない旧形式を書き換える段と、未知の内容を取り除く段が、
後ろに、子が 2 個未満の group を整理する段がある。
構造が成立していなければ意味検証へ進まない。
`checkNestingDepth` より後の段はどれも、`canvas` オブジェクトが `doc` の下に持つ文書を、ファイル自身の文書と同じように 1 段だけ読む。
その中の `canvas` は構造エラーとし、中は見ない。意味検証の段は id をファイルの全文書にわたって確かめる。
1 つの doc がパーサーを通るとき、どの段が何を見て、見つけたものをどうするか:

| 段                                                                                    | 見るもの                                                                                                                                                                                                                                                     | 結果                                                                                                      |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| `checkNestingDepth`                                                                   | オブジェクトと配列が何重に入れ子になっているか。何の中かは問わない（group・`meta`・未知のキー・未登録の型のオブジェクト）                                                                                                                                    | error。後の段へは進まない                                                                                 |
| `migrateDoc`                                                                          | 形式が昔書いていた旧形式: run の列として書かれた source の本文・空の run の列                                                                                                                                                                                | 今の形式へ書き換える。どちらも warning                                                                    |
| `stripUnknownContent`                                                                 | 列挙型フィールドに書かれた既知の集合の外の文字列（オブジェクト。段落の `kind` を含む。それと `view` の `open` / `scroll`）・run の `link` に書かれた、このビルドが開かない URL・未登録の型のオブジェクト・未知の anchor kind に繋ぐコネクター                | 値は削除、オブジェクトは不透明として保持（id が無ければ連鎖して削除）、コネクターは削除。いずれも warning |
| `checkStructure`                                                                      | 文書の骨格: `version`・旧トップレベルの `connectors`・`$schema`・`background`・`view`・`root` 各要素の `id` / `type` / `meta`・group と page の `children`・`canvas` の `doc`。page と paragraph の置き場所。ルート・`view`・`view.padding` の骨格に無い名前 | error。未知の名前は `unknownKeyPath` を持つ warning                                                       |
| `registry.validate`（型の `validateDoc`）                                             | 型が持つフィールドの値                                                                                                                                                                                                                                       | error                                                                                                     |
| `validateDocKeys`（レジストリが `features` + `extraKeys` から組み立てた名前に照らす） | 型が持たないフィールド名（オブジェクト直下と、doc が形を決める器の中: テキストの run とスロット・poly の頂点・コネクターの端点・アンカー・label）・キー順が保てないスロット id                                                                               | 未知の名前は `unknownKeyPath` を持つ warning、整数風のスロット id は error                                |
| `checkSemantics`                                                                      | 文書全体でしか答えられないもの: id の一意性・コネクターの端点・自己ループのアンカー                                                                                                                                                                          | error                                                                                                     |
| 未知キーの削除                                                                        | その warning が持つ位置                                                                                                                                                                                                                                      | `ok.doc` からフィールドを削除し、次の保存で消える                                                         |
| `settleGroupTree`                                                                     | 各 group の子の数。内側から                                                                                                                                                                                                                                  | 子が 0 個の group は落とし、1 個の group は解いて子をその位置に入れる。どちらも warning                   |

削除と group の整理が走るのは最後、2 つの error の関門を通った後だけ（開けない文書に保存すべき内容は無く、壊れた group は整理せずに報告する）。

後の段はどれも木を再帰でたどり、ホスト側も、保存時の `JSON.stringify` に至るまで同じ。そこで
`checkNestingDepth` は、入れ子が `MAX_NESTING_DEPTH` を超える文書をどの段よりも先に断る。開けた後に
描画や保存で落ちるのを防ぐため。書かれたままの文書を見るので、後の段が取り除いたり解いたりする内容も数える。
`canvas` が持つ文書の中も続けて数え、ファイル自身の `root` の要素の名で報告する。`checkNestedDoc` は、渡された
文書 1 つをその先頭から数える。

1. **旧形式の移行 `migrateDoc`** — 形式が今は書かないフィールドを書き換える。対象は run の列として書かれた
   `"source"` の本文（その平文として読む）と、空の run の列（空のテキストとして読む。本文ならフィールド自体を
   落とし、スロットの 1 行なら `""` にする）。版で切り分けず毎回走る — 形式は手がかりになる世代を持たないので、
   各移行は旧形式を形だけで見分け、そうでなければ何もしない。移行済みの文書を移行しても何も変わらないのは
   これによる。書き換えはすべて `warnings` で報告し、`ok.doc` は移行後の doc なので、今の形式が書かれるのは
   次の保存のとき。未登録の型のオブジェクトには触れない。新しい移行が従う規律は `packages/doc/README.ja.md` にある。
2. **未知の内容の除去 `stripUnknownContent`** — 列挙型フィールドの未知の値を取り除く。対象は既知の集合の外の
   文字列（新しいビルド向けに書かれた文書が持つもの）だけで、別の型の値（`textAlign: 1`）は破損なので
   バリデータに任せて error にする。文書ルートの `view` の `open` / `scroll` も同じ扱い。run の `link` に
   このビルドが開かない URL（`isTextLinkUrl`）が書かれているときも同じで、新しいビルドなら開くかもしれないので、
   リンクだけを落として文字は残す。ここでの run は形だけで見分ける（配列の要素で、`text` が文字列のもの。
   表のセルも当たる）ので、図形がそれ以外の場所に持つ `link` には触れない。段落の `kind` を列挙型とみなすのは
   paragraph 型のオブジェクトだけで、同じ名前に別のものを持つほかの型には触れない。端点の anchor が
   既知の集合の外の kind を名指すコネクターは、anchor だけを落とせないのでコネクターごと取り除く。除去はエラーにせず
   `ok` の `warnings` として報告し、文書の残りは読み込む。`ok.doc` は除去後の doc なので、それを保存すると
   除去が確定する。未登録の型のオブジェクトは取り除かず、**不透明オブジェクト**（`OpaqueObjectDoc`）として
   中身に触れずその位置に残し、同じく `warnings` で報告する。この warning にだけ `keptOnSave` が付く。保存の前に
   ホストが見せる「失われる内容」の一覧（`collectLossyContent`）には入らない。参照先として扱えるよう id は要り、id の無い
   ものだけは取り除く（その中の図形を指すコネクターも連鎖して。それで子が 2 個未満になった group は 5 で整理する）。
3. **構造検証 `checkStructure`** — 各ノードの型・必須フィールドを検証。型別の検証は
   パーサーが構築した doc バリデータのレジストリに委譲し、木そのものが決めることだけを構造ルールとしてここで処理する
   （`children` の再帰と、page と paragraph の置き場所。上の「ページの文書」）。
   この段は、その型が持たないフィールドが書かれていればそれも報告する（`validateDocKeys`。綴り間違い、`markdown` カードに
   残った `fontWeight` のような、その図形が取らないスタイル）。持てる名前は型の定義（`features` と `extraKeys`）から
   読むので、登録された型すべてが対象になり、`validateDoc` は許可リストを持たない。これはエラーではなく **warning**
   （`SemanticDiagnostic.severity`）で、文書は読み込まれ、パーサーが `ok.doc` からそのフィールドを取り除く。
   消えるのは次の保存のときになる。キー名はファイルが持ちうる任意の文字列なので、warning は取り除く位置を
   `unknownKeyPath` として構造で持つ。同じ検査は doc 自身が形を決める器の中にも届く — テキストの run と
   スロット・poly の頂点・コネクターの端点・アンカー・label — し、`checkStructure` は文書の骨格
   （ルート・`view`・`view.padding`）に同じ検査を当てる。対象外は、開いた record である `meta` と、型が
   `extraKeys` で宣言する入れ子のオブジェクト（callout の `tail`）。後者は Mapper が値を丸ごと通すので、
   中の何も失われない。不透明オブジェクトの中身もこの判断の対象外。文書のどこかにエラーが
   1 つでもあれば結果は `structure-error` でエラーだけを返す（開けない文書に保存すべき内容は無い）。
4. **意味検証 `checkSemantics`** — 文書全体を横断しないと判断できない整合性を検証。
   - **ID の一意性**: ファイル全体（root ツリーとコネクター、各 `canvas` の入れ子の文書を合わせて）で ID が重複しないこと。
     `CanvasDoc` はネストしたツリーなので「親子の循環」は構造的に起こり得ず、循環に見えるケースは実質「同一 ID の別オブジェクト」= ID 重複でしかない。
   - **connector の参照整合性**: owner の `id` がコネクターと同じ文書の中に実在し（`canvas` の枠をまたいだ別の文書の owner はエラー）、参照先が connectable な型であること（型の `features.connectable` が決める。例: group や connector は不可）。不透明オブジェクトとその `children` の中の id は、型を判断できないので実在だけを見る。
   - **自己ループの端**: source と target が同一オブジェクトを指す自己ループは許可されるが、どちらかの端が `center` アンカーだと意味エラーになる（両端を connectPoint に固定する）。自己ループは `points` が空の間は専用の直交ルートで矩形ループとして描画され、頂点を置けばその経路に置き換わる（`resolveConnectorPoints` / `routeSelfLoop` を参照）。

5. **group の整理 `settleGroupTree`** — group は子を 2 個以上持つ。文書の層の操作とキャンバスも守る決まり
   （`packages/doc/src/ops/README.md` の「Groups」）。子が 0 個の group（そう書かれたものも、除去で空になったものも）は
   落とし、1 個の group は解いて、その子を group の位置に入れる。group 自身の項目（`meta`・`rotation` など）は消える。
   内側の group を先に整理するので、それで子が足りなくなった外側の group も同じ 1 回で拾う。不透明オブジェクトも
   子として数える。group ごとに除去後の doc でのパスを付けて `warnings` で報告し、`ok.doc` は整理後の doc なので、
   次の保存で group の無い形が書かれる。

検証に使う doc バリデータのレジストリは parse 時にだけ必要なため、パーサーが渡された定義集合から自前で構築する。
グローバルを書き換えないので、プラグイン構成の異なるパーサーが同一プロセスに同居できる。

### 不透明オブジェクトの往復

知らない型のオブジェクト（出荷していないプラグインの図形、新しい版の図形）は、どの編集経路を通っても
消えずに元の位置へ書き戻る。何を「知らない」とするかは読み手ごとに決まる（パーサーは自分のレジストリ、
DocOps は自分の定義集合、キャンバスは自分の mapper）。

- **キャンバス**: `canvasToState` はマッパーの無い型を `objects` に入れず、`CanvasState.opaqueObjects` に
  読み込み時の位置（その前に描かれていた既知の兄弟）と一緒に置く。子・孫のどこかに不透明な図形を 1 つでも
  持つ group も、いちばん外側の group まで丸ごと脇へ置く（中の既知の図形も一緒に置かれる）。端が `objects`
  に無い図形に付いたコネクターも同じく脇へ置く。そのため、脇に置いたものは必ずルート直下にある。描画・
  当たり判定・選択・編集はどれも `objects` しか見ないので、これらは描かれず触れない。`canvasToDoc` が
  ルートの元の位置へ戻す。前にあった兄弟がルートに無くなっていれば、更に前の兄弟の後ろへ落ちる。
  端の図形が消えた不透明なコネクターだけは、図形の削除がコネクターを連れていくのと同じく書き戻さない。
- **DocOps**: 不透明オブジェクトの中へは降りない（`children` を持っていても group としては扱わない）。
  削除・並べ替え・グループ化はできるが、移動・リサイズ・スタイルなど中身に触る操作は対象外になる。
  `listObjects` は `unknownType: true` を付けて列挙する。

### headless なパッケージ

ドキュメント層は `@jiscribe/doc` という独立したパッケージで、UI 依存（react / emotion / katex）を含まない。
「テキストを `CanvasDoc` にパースしたいだけ」「プログラムから `CanvasDoc` を組み立てたいだけ」の
利用者（VSCode 拡張の Node 側 DiagnosticProvider・MCP サーバーなど）向け。

```ts
import { createCanvasParser } from "@jiscribe/doc";
```

この境界を通った Doc は正当であることを前提に、内部関数は防御的チェックを省く
（[設計思想](./01-design-philosophy.ja.md) の原則 4）。外部同期の入口での検証は
[外部同期・VSCode 連携](./07-external-sync.ja.md) を参照。
