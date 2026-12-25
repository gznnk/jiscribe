> 🌐 English version: [10-style-properties.md](./10-style-properties.md)

# スタイルシステム

スタイルの編集が文書へ届くまでの仕組み。UI が出すのは**編集の意味**だけで、
**それが自分のデータのどこへ落ちるか**は各オブジェクト型が答える。途中の層が
プロパティ名から格納先を推測することはない。

2 層は `StyleIntent`（意味と型付きの値）と、型ごとの `{ apply, read }` の表
（`StyleTable`）。選択を歩くのは 1 本で、書きと読みが同じ歩き手を使うため、
メニューの行とその裏の書き込みが「誰に当たるか」で食い違うことはない。

文章の文書の文字も同じ intent を受け取り、同じ仕組みで読む。ただし表ではなくマークに書く
（[文章の文書](./14-page-documents.ja.md)）。

この章のものは `useSelectionStyle`（`controllers/ui/menu/SelectionStyleReaderContext.ts`）を除き、
すべて `controllers/style/` にある。

## 層 1: intent

`StyleIntent.ts` が core の語彙を 1 つの union で宣言する。「面を塗る」「線を太くする」
「文字を赤くする」— 各 kind が自分の型で値を運ぶ:

```ts
type CoreStyleIntent =
	| { kind: "fill"; color: string }
	| { kind: "strokeWidth"; width: number }
	| { kind: "cornerRadius"; radius: number }
	| { kind: "fontColor"; color: string }
	| { kind: "fontWeight"; weight: string }
	| { kind: "lockAspectRatio"; locked: boolean }
	| { kind: "textContent"; text: string }
	| …;
```

intent はどの文書のフィールドも名指さない。語彙と doc のフィールド名が一致している
ところ（`fill` ⇔ `fill`）は型がそう答えているだけで規則ではなく、一致しないものは
意味で名付ける（`cornerRadius` は SVG 属性 `rx` へ落ちる）。

union には 2 つの事実が乗る:

- `CoreStyleIntentKind` — kind だけ。表が答えるキーになる
- `StyleIntentValueType<K>` — ある kind の値の型。「`kind` 以外の唯一のフィールド」として導出する。
  エントリの `apply` と `read` は両方これに縛られるので、2 つが型で食い違えない

型が自前で宣言した kind は union に入らない。`ExtraStyleIntent`
（`{ kind: string; value: unknown }`）として運ばれる。エンジンはその kind の意味も型も
知らないからである。値は、名前と文字列しか持たないサーフェスからなら輸送形の文字列
（`toStyleIntent`）、宣言を持つサーフェスからなら型付きの値
（`{ kind: "headerHeight", value: 32 }`）。読むのは宣言した型のエントリである。
2 つを合わせたものが `StyleIntent` で、`applyStyleIntent` が受けるのはこれである。

## 層 2: 型ごとの表

`StyleEntry<TState, V>` は対。意図的に対で書かせている — 適用を頼める intent は、
現在値を答えられる intent でもあるべきだからである:

```ts
type StyleEntry<TState extends ObjectState, V> = {
	/** この object に intent を反映したもの。null = この対象には当たらない */
	apply(
		object: TState,
		pick: ObjectPartSelection | null,
		value: V,
		ctx: StyleContext,
	): TState | null;
	/** この object 上で intent が当たる各所の現在値。[] = 当たらない */
	read(
		object: TState,
		pick: ObjectPartSelection | null,
		ctx: StyleContext,
	): readonly V[];
	/** このエントリが書く object 直下のフィールド。登録時の検査が見る。宣言するエントリでは必須 */
	readonly fields?: readonly string[];
};
```

`read` が単一値でなく配列を返すのは、1 つの object が当たり先を複数持ちうるため
（表の行がセル 1 列を覆う）。これがあるので読み手は「その object 自身が割れている」
ことを出せる。値は型の既定値まで解決して返るので、報告されるのは実際に描かれている
値であり、メニューはローカル定数を持たない。

`StyleTable<TState>` は「その型が何に答えるか」を kind ごとに持つ。キーが無いのが
最も粗い gate で、その型はその intent を受けない。core の kind は 1 つずつ
型付けされ、それ以外のキーは宣言した型が持つエントリとして `ExtraStyleEntry` の
index signature に入る（値型はエンジンが知らないので `unknown`。core の
エントリもこれに代入できるので、2 つの半分が 1 つの交差型に収まる）。エントリは
**自分が書くフィールド**も述べる（`StyleEntry.fields`）。登録時にその型の Doc と
突き合わせるのがこれで、省略してよいのはエンジン自身の core のエントリだけ —
フィールドの保証は導出元のフラグ自身が持っているからである。

`StyleContext` は、object と値以外にエントリへ渡されるもの:

| フィールド           | 用途                                                                          |
| -------------------- | ----------------------------------------------------------------------------- |
| `selected`           | この対象が自分で選択されているのか、選択されたグループ経由の子孫なのか        |
| `shapeStyleDefaults` | 型別の stroke / fill 既定値。図形の `read` が描かれている値で答えるために     |
| `textStyleDefaults`  | 型別・スロット別のテキスト既定値。スロットの `read` も同様                    |
| `textEditRange`      | 編集中のエディタが選んでいる文字範囲（範囲への書き / 読みが編集の意味のとき） |

`ObjectStyleRegistry` が型別の表を持ち、バンドル生成時に埋まる。
`applyObjectDefinition` が全型について
`{ ...coreStyleTable(features), ...definition.styleEntries }` を登録する。型自前の表が
後ろなので、型が宣言した kind は導出されたエントリを置き換える。
レジストリに無い型は何も受けない — 歩き手はフィールドを推測せず飛ばす（fail-closed）。

## 宣言から無料で得られる表

`coreStyleTable(features)` は feature フラグを**組むときに 1 回だけ**読み、
以後どこもフラグを見ない:

| 宣言                         | 入るエントリ                                               |
| ---------------------------- | ---------------------------------------------------------- |
| `features.fill`              | `fill`, `fillOpacity`                                      |
| `features.stroke`            | `stroke`, `strokeWidth`, `strokeDashType`, `strokeOpacity` |
| `features.radius`            | `cornerRadius`（格納先は `rx`）                            |
| `features.arrow`             | `startArrow`, `endArrow`, `arrowScale`                     |
| `features.transform`         | `lockAspectRatio`（`aspectLock` を与えるとき）             |
| `features.text`              | `textStyleTable(features.text)`                            |
| `features.text: "label"`     | `labelFill`（`labelFillEntry`。object 自身に格納）         |
| `features.textVerticalBasis` | `textVerticalBasis`                                        |

`textStyleTable(textType)` は、型がテキストについて宣言する唯一のこと —
そのテキストがどのフィールドを持ちうるか（`textStyleKeysOf`）— からテキスト半分を
導出する。ソース言語で書かれた本文は自身の構文で強調を表し、文字から箱を決めるラベル
（`"label"` / `"innerLabel"`）とコネクタのラベル（`"pathLabel"`）は文字のブロックを動かす余白を
持たないので、誰も text type で分岐し直すことなくそれぞれの intent
（強調・`verticalAlign`）から外れる:

| 受け付けるフィールド               | 入るエントリ                                   |
| ---------------------------------- | ---------------------------------------------- |
| テキストを持つ全型                 | `textContent`                                  |
| `fontColor`                        | `fontColor`                                    |
| `fontSize`                         | `fontSize`                                     |
| `fontFamily`                       | `fontFamily`                                   |
| `fontWeight`                       | `fontWeight`                                   |
| `fontStyle`                        | `fontStyle`                                    |
| `textDecoration`                   | `textDecoration`・`underline`・`strikethrough` |
| `textAlign`                        | `textAlign`                                    |
| `verticalAlign`                    | `verticalAlign`                                |
| run（`"source"` 以外の text type） | `link`・`highlight`・`code`                    |

## 対を作るヘルパー

エントリは手で書かない。格納先ごとのヘルパーが対を返す（`controllers/style/entries/`）:

| ヘルパー                              | 値の落ちる先                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `objectFieldEntry(field)`             | object 自身の 1 フィールド。`read` は `ObjectShapeStyleDefaultsRegistry` 経由（object → 型の既定 → `SHAPE_STYLE_FALLBACK`）なので、受けるのは図形スタイルのフィールドだけ                                                                                                                                                                                |
| `textSlotFieldEntry(field)`           | 当たる各テキストスロットの 1 フィールド。それより小さい単位には落ちない — ブロック全体を配置する alignment がこれ                                                                                                                                                                                                                                        |
| `runOrTextSlotEntry(field)`           | 編集中に文字範囲が選ばれていればその範囲（`readRangeEdit`）、無ければスロット全体。全体に書くときは同フィールドを上書きしていた run を剥がす（でないとスロットは変わるのに見た目が変わらない）                                                                                                                                                           |
| `declaredFieldEntry(path, valueType)` | 型自前のフィールド。ドットはネストへの path。値は宣言した `valueType` に照らしてここで読む（文字列は輸送形として、既にその型の値はそのまま、それ以外は何も当てない）                                                                                                                                                                                     |
| `lockAspectRatioEntry`                | 選択された object だけの `lockAspectRatio`（`ctx.selected`）。選択グループのメンバーは自分のロックを保つ                                                                                                                                                                                                                                                 |
| `textVerticalBasisEntry`              | `textVerticalBasis`。`"region"` はフィールドを消すことで表す（自分を書き込むのではない）                                                                                                                                                                                                                                                                 |
| `textDecorationLineEntry(line)`       | 1 本の装飾線（`underline` / `line-through`）を、編集が届く各箇所で付ける／外す。箇所は、文字範囲が選ばれていればそれが覆う各 run、無ければ各スロット全体と、その中で `textDecoration` を上書きしている run。各箇所はもう一方の線を保つ。run は剥がさない（剥がすと run 固有のもう一方の線まで消える）。結果がスロットと同じになった run は上書きを落とす |
| `runMarkEntry(mark)`                  | 文字だけが持つ印（`TextRunMarks`: `link` / `highlight` / `code`）。スロットに置き場所が無いので書くのも読むのも run だけで、編集中に文字範囲が選ばれていればその範囲、無ければ各スロットの全部の文字（行に分かれたスロットは行ごと）。文字の無いスロットは何も報告しないので、印を付ける文字が無い選択は `none` になる                                   |
| `textContentEntry`                    | 既定スロット（先頭キー）の内容を `writeTextSlot` で書く。他のスロット・キー順・スロットの書式・内容の種別はすべて残る                                                                                                                                                                                                                                    |

`textSlotEntry` は `textSlotFieldEntry` と、`runOrTextSlotEntry`・`textDecorationLineEntry`・`runMarkEntry` のスロット半分が共有する部分 — どのスロットに
当たるか、同一参照の契約、各スロットを型の既定値で解決した書式と一緒に渡すこと。1 スロットへの
書き方と報告する値は呼び出し側が渡す（解決した書式の 1 フィールドなら `readResolvedSlotField`）。

どのスロットに当たるかは型ではなく、選ばれた part kind の答え。`resolveTextSlotIds(object, pick, ctx)`
が pick の kind に `textSlotIds`（`ObjectPartKindDefinition`）を問う — テキストスロットの pick なら
選んだスロット、表の行の pick ならその行のセル。何も選んでいないとき、また宣言の無い kind
（vertex）の pick では、型の `"textSlot"` の種別が `list` で挙げる全スロット — これが「何も選ばずに
文字スタイルを書くと図形全体に当たる」の正体。コネクタのラベルの種別は、ラベルが空のあいだ
何も挙げないので、文字の intent はそこで `none` と答え、何も書かない。文字を持つのにその種別が
登録されていない型は throw する。

ネストへの書き込みは既存の親に merge し、**親を捏造しない**。親を持たないオブジェクトは
その書きを一切受けない（色を押したら親が生える、にはならない）。

## 選択の解釈は 1 箇所

`collectStyleTargets(state)` が、スタイル層の持つ唯一の選択の解釈。選択順に、
選択された各 object と、それがグループなら寄与する子孫を並べる:

- `pick` を渡すのは選択がその 1 個だけのとき（`CanvasSelection.part` は単独選択の
  持ち物）。子孫と複数選択のメンバーは常に object 全体として扱われる
- `selected` でエントリはどちらを見ているか分かる。子孫に降りない intent
  （`lockAspectRatio` / `textVerticalBasis`）はこれで自分を gate するので、歩き手に
  分岐は無い
- 選択されたコネクターは他と同列の 1 対象

歩き手は 2 本ともこの歩きを使う:

- `applyStyleIntent(state, intent, registries)` — 各対象をその型のエントリで書く。
  その intent を受けない型、`apply` が null を返した対象はそのまま。何も変わらなければ
  `state` の同一参照を返す
- `readSelectionStyle(state, kind, registries)` — 同じ道で読み、`single` / `mixed` /
  `none` に畳む（`combineSelectionValues`）。core の kind を渡すと答えが型付き、
  型自前の名前だけを渡すと `SelectionValue<unknown>`。その kind を宣言した表を手前に
  渡すと（`readSelectionStyle(state, CONNECTOR_STYLE_TABLE, "label.fill", registries)`）
  宣言から型が付く。表は型のためだけに取り、歩きは各対象自身の登録済みの表を引く

### 編集中の下書き

図形エディタの下書きはセッションが終わるまでスロットへコミットされないので、その下の
スロットへ書いても次の打鍵で上書きされる。この規則はエントリではなく歩き手が持つ。
`readOpenTextEditForStyle` が編集中の情報を返し、編集中の object は下書きを対象スロットへ
**graft** してからエントリへ渡し、終わったらそのスロットを下書きへ読み戻す。エントリが
書かなかった graft は捨てる。エディタの存在はどのエントリも知らず、
`StyleContext.textEditRange` が運ぶのはオフセットだけ。

「intent がどの範囲に落ちるか」も `readOpenTextEditForStyle` が持つ。
崩れた（または未報告の）選択は範囲ではなく、平文だけを持つ文字（`isPlainText`。ソース言語の
本文）の範囲も範囲ではない — その一部に run を載せても保存時に落ちて描かれない
ので、スロット全体への書きになる。例外は `link` だけで、intent の kind を渡すのは
このためである。リンクの中か端にあるキャレットは、そのリンク全体（同じ URL が続く
隣り合う run 全部）を指す（`readLinkRangeAt`）。

## 輸送の境界

UI が運ぶのはプロパティの**名前**と**文字列**。DOM の `data-action` に入るのがそれだけ
だからである（`menuActions.ts`）:

- `set:{property}:{value}` — スタイルプロパティを直接書く。値自身に `:` を含んでよい
- `slider:{property}` — 値は action ではなくイベント（`inputValue`）に乗るスライダー

```
ObjectMenu の項目 / スライダー、サイドバーの色見本 ── ジェスチャー（set: / slider:）─→ applyStyleAction ┐
                                                                                          │ toStyleIntent       │
ObjectMenu の数値入力、サイドバーのコールバック、エディタの打鍵 ── STYLE_INTENT ─────────→ canvasReducer       ┼─→ applyStyleIntent
    └ プロパティが静的に決まる行は intent を直接組み、                                    ┘
      名前と文字列しか持たない部品は toStyleIntent で読む
```

両経路の終点は `applyStyleIntent`。違うのは intent の出どころだけで、ジェスチャー経路は
DOM から名前と文字列を受け取って読み、React 経路（`STYLE_INTENT`）は既に intent を
運んでくる（名前と文字列しか持たない部品は `toStyleIntent` を通してから渡す）。

スライダーは両経路にまたがる。ポインタ操作（ドラッグとトラックのクリック）は
ジェスチャー経路、キーボード操作はジェスチャーを出さないので `STYLE_INTENT`。

`toStyleIntent(property, value)` が、名前と文字列を intent に読む唯一の場所:

- `INTENT_BY_PROPERTY` が、core の語彙の各名前と「その文字列が作る intent」を
  対応づける。`satisfies Record<SystemStyleName, StyleIntentMapper>` が付いていて、
  `SystemStyleName` は doc のスタイルグループが宣言するキーの union（`*_STYLE_KEYS`）＋
  run の印（`TEXT_RUN_MARK_KEYS`）＋どのグループも持たない 3 つ（`text` / `lockAspectRatio` /
  `textVerticalBasis`）。グループにキーを足すとマッパーを書くまでコンパイルが通らず、
  どのグループも持たない名前を事故で載せることもできない
- リンクとハイライトは空文字が「外す」（`set:highlight:`）。どちらも空の値を取ることは無い
- マッパーが undefined を返すのは「値として何も作れない」とき（数値にならない文字列）で、
  何も適用しない
- どのマッパーも知らない名前は `{ kind: property, value }` になり、受けるかどうかは
  型の表が決める

### 書式のトグル

太字・斜体・下線・取り消し線・インラインコードを付け外しするのは、それぞれのコマンド
（`toggleBold` / `toggleItalic` / `toggleUnderline` / `toggleStrikethrough` / `toggleCode`、
`commands/text/ToggleTextFormatCommands.ts`）で、Ctrl/Cmd+B / I / U / Shift+X / E に
割り当ててある。入口はすべてこれを実行する: 図形を選んだときのキャンバスの
ショートカット、テキストエディタの打鍵とブラウザ自身の `formatBold` 系の編集
（エディタの打鍵はキャンバスのショートカット処理へ届かないので、エディタが
コマンドを自分で dispatch する）、ObjectMenu とサイドバーのボタン
（`command:toggleBold`）。

コマンドは選択全体を 1 度だけ読み（`readSelectionStyle`）、混在は off とみなし、
書式を付ける／外す intent を当てる。太字と細字が混ざった選択は全部太字になり、次の
1 回で全部細字に戻る。1 回が履歴 1 件。読み方と反転の規則は `TextFormat.ts`
（`isTextFormatOn` / `toggleTextFormatIntent`）にあり、ボタンの点灯も同じものを使う。

太字・斜体は通常の `fontWeight` / `fontStyle` の intent で 1 つの値を着地させる。
落ちる先は `runOrTextSlotEntry` の答えで、エディタに範囲があればその範囲、無ければ
スロット全体（キャレットだけのときは編集中のスロット）。

下線・取り消し線は `textDecoration` を共有するので、そのフィールドではなくそれぞれ
専用の intent（`underline` / `strikethrough`、`{ on: boolean }`）で読み書きする。
読むときは選択が届く各箇所がその線を持つかを見るので、全体に下線があれば、部分ごとの
取り消し線の有無に関係なく下線ボタンが点く。書くときは各箇所でその線を付ける／外し、
もう一方の線は各箇所のまま残す（`textDecorationLineEntry`）。全体に下線があり一部に
取り消し線もあるテキストは、下線だけが外れる。

インラインコードは `code` の intent で、文字が持つ印である（`runMarkEntry`）。キャレットだけで
何も選んでいなければ、スロットにある文字全部に付き、スロット自体は変わらない。文字の無い
テキストは `none` と読まれ、コマンドは実行されない。

### ハイライトとリンク

この 2 つは値を持つので、押すだけでは決まらない:

- **ハイライト** — 色見本は `set:highlight:<色>` を書く。`toggleHighlight`
  （Ctrl/Cmd+Shift+H）は、全部の文字にハイライトがあれば色が混ざっていても外し、
  そうでなければ最後に選んだ色を全部に付ける（`CanvasControllerState.lastHighlightColor`。
  文書にも履歴にも入らないセッションの state で、まだ選んでいなければ黄）。並べる色は
  `HIGHLIGHT_PRESET_COLORS`（`style/highlightPresetColors.ts`）で、明暗どちらのテーマでも
  文字が読めるよう半透明にしてある
- **リンク** — URL は `LinkField`（`ui/menu/common/LinkField/`）に打つ。ObjectMenu と
  サイドバーが共有する欄で、`link` の intent を書くのは打った値が確定したときの 1 回だけ。
  `editLink`（Ctrl/Cmd+K と、ObjectMenu のリンクのボタン）が、クロームの今の形のほうで欄を
  出し、そこへのフォーカスを求める（`linkFieldFocusRequest`）。欄がフォーカスを取るのは
  この要求があったときだけで、マウントされただけでは取らない。本文を打っている間に欄が
  消えて出直しても、続きの文字を奪わないためである。欄の出ない選択では、このコマンドは
  実行できない

### スタイルの書き込みではないもの

複数選択の縦横比ロックは、選択の周りに描かれる枠（`createMultiSelectGroup`）の持ち物で、
中のどの object のものでもない。文書のフィールドではなくセッション状態なので、
`StyleEntry` では表せない。そのためどちらの経路にも乗らず、サイドバーの行は
`toggleLockAspectRatio` コマンドを走らせる。複数選択なら枠自身のフラグを反転し、
そうでなければ `lockAspectRatio` intent を適用する。報告する行も同じ優先順に従う
（`getSelectedLockAspectRatio`）。kind は語彙の一部なのでマッパーは
`INTENT_BY_PROPERTY` に残るが、ロックをプロパティ名で綴る UI はもう無い。

### 性能

スライダーのドラッグは pointermove フレームごとに適用されるので、歩き手は #213 の
`createCowObjects` ビューへ書く（全オブジェクトの map 展開ではなく変更数のオーダー）。
ビューを平らにするのは確定（[状態更新フロー](./06-state-update-flow.ja.md) の
「確定（settling）」）で、ジェスチャー経路も `STYLE_INTENT` 経路も同じ。ドラッグが開いている間の
確定していないフレームとプレビューだけは平らにせず、ドラッグが続きを書くビューのまま残す。

## 型が宣言するもの

`ObjectFeatures` のフラグが覆わないスタイル — あるいはフラグの示す格納先と実際が違う
スタイル — は、その型自前の `DeclaredStyleTable` として宣言し、`ObjectTypeDefinition.styleEntries`
へ渡す:

```ts
export const CONTAINER_STYLE_ENTRIES = {
	headerFill: declaredFieldEntry("headerFill", "string"),
	headerHeight: declaredFieldEntry("headerHeight", "number"),
} satisfies DeclaredStyleTable<ContainerState>;
```

この表は導出された表の上に、**宣言が後ろになるよう**重ねられる。core の語彙が
持つ kind は拒否されるのではなく*置き換えられる*。格納先がコアの推測と違う型
（セルに `fill` を持つ表）が必要としているのはそれである。語彙が持たない kind は
その型だけのスタイルで、宣言の存在が gate そのもの。誰も宣言していない名前は何にも
当たらない（fail-closed）。宣言された名前は選択のうち宣言している object
— 選択グループの子孫も含む — にだけ当たる。名前だけを渡したエントリでは、名前のドットが書き込み path
（`declaredFieldEntry("badge.fill", …)` はオブジェクトの `badge` へ merge）。コネクターの
`label.*` は path を別に名指し、ラベルのスロットへ書く（`["text", "label", "fill"]`。`connectorStyleTable`）。
コネクターは `textContent` も差し替え、空文字を書くと Delete と同じくラベルを取り去る。

宣言するエントリは必ず自分が書くフィールドを述べる（`fields`。`declaredFieldEntry` は path の
根から埋める。Doc に保存するものを何も書かないなら `[]`）。述べないエントリは登録時に
拒否し、`DeclaredStyleTable` がコンパイル時にも必須にする。**加えて、その型の Doc が
持てないフィールドを書くエントリも登録時に拒否する**。持てる名前は
`extraKeys` と `features` が示すもの（`collectStyleKeys` と、文字の種別が `"pathLabel"` でなければ `text`。
`"pathLabel"` の文字は型自身の `label` が持つ）。この検査が無いと、
エントリは mapper が Doc へ戻すときに落とす state を書けてしまい、保存するまで誰も
気づかない。

登録は `applyObjectDefinition` を通るので、`CanvasConfig.plugins` で足したプラグイン図形
（[プラグインアーキテクチャ](./12-plugin-architecture.ja.md) 参照）も同じ能力を得る。
`declaredFieldEntry` と `DeclaredStyleTable` は `@jiscribe/canvas-sdk` が公開しており、導出された kind を
差し替える型のために、エンジンが自分の表を組むヘルパー（`objectFieldEntry` / `textSlotFieldEntry` /
`runOrTextSlotEntry` / `resolveTextSlotIds`）も並んでいる。コネクターの表は
`controllers/style/tables/connectorStyleTable.ts`（`CONNECTOR_STYLE_TABLE`）。container プラグインは
`src/style/containerStyleEntries.ts` で `CONTAINER_STYLE_ENTRIES` を宣言し、`@jiscribe/canvas-sdk` の
`createFrameObjectDefinition` へ渡す。

行が値を述べ返すのは `useSelectionStyle`（`@jiscribe/canvas`）。選択全体の答え
（`single` / `mixed` / `none`。描ける形へ畳むのは `selectionValue*` ヘルパー）を、同じ
kind の書き込みが届くのとまったく同じ object について返す。kind の手前に表を渡すと
（`useSelectionStyle(CONTAINER_STYLE_ENTRIES, "headerFill")`）宣言から型が付くので、行の側で
絞るものは無く、型の値型は 1 箇所で述べられる。名前だけで読むと値は `unknown` のままで、
行が自前のガードで絞る。

## スタイルを足すとき

| ケース                         | 書くもの                                                                                                                                                                                                                          |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| core の語彙の新しいスタイル    | `CoreStyleIntent` への kind、それを有効にする宣言の下の `coreStyleTable` / `textStyleTable` へのエントリ、`INTENT_BY_PROPERTY` へのマッパー。`SystemStyleName` の `satisfies` があるので、どれか 1 つだけではコンパイルが通らない |
| 既存スタイルの新しい格納先     | `{ apply, read }` の対を返すヘルパーを `entries/` に足し、必要な表から使う                                                                                                                                                        |
| 1 つの型だけが持つスタイル     | その型自前の `DeclaredStyleTable` へ 1 エントリ。自前のフィールドなら `declaredFieldEntry`（初回だけ定義の `styleEntries` も）。根のフィールドは `extraKeys` に入れる                                                             |
| 導出エントリの格納先が違うとき | その kind のまま型自前の表へエントリを書く。導出された方が置き換わる                                                                                                                                                              |

回帰の安全網: 読み替えは `style/__tests__/toStyleIntent.test.ts` が、適用側は
名前と文字列を運ぶ唯一の経路の
`gestures/handlers/menu/utils/__tests__/applyStyleAction.test.ts` が見る。
後者はレジストリ駆動で、実際の
バンドル配線から型が宣言した kind を全て列挙し、gate・ネスト書き込み・エントリが述べた
フィールドを本当に書くことを確かめる。新しい宣言は自動でカバーされる。宣言した型が値を
何として読むかはエントリ自身の担当（`style/__tests__/declaredFieldEntry.test.ts`）で、登録時の
検査にも専用のスイートがある（`registries/__tests__/applyObjectDefinition.style.test.ts`）。
