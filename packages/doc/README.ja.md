> 🌐 English version: [README.md](./README.md)

# @jiscribe/doc

jiscribe キャンバスのドキュメントモデル。保存される `CanvasDoc` とそのオブジェクト型、
テキストを `CanvasDoc` に変えるパーサー、プログラムから組み立て・作り替えを行う ops を
持つ。全体がヘッドレスで、react / @emotion も、canvas の rendering / control / state の
各層も import しない。そのため Node 側のホスト（VSCode 拡張の DiagnosticProvider、MCP
サーバー、`@jiscribe/doc-tools`、CLI）は UI を連れてこずにドキュメントモデルだけを使える。

## エントリポイント

| エントリ                | 説明                                                                                                                                                                                                                                |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@jiscribe/doc`         | doc の型、`createCanvasParser`、`createDocOps`、`builtinObjectDocDefinitions`、型を組み立てる部品（doc ファクトリ・doc バリデータ・テキスト計測）、`.jis.png` / `.jis.svg` へのソース埋め込みと取り出し。これより深いエントリは無い |
| `@jiscribe/doc/testing` | テスト専用のヘルパー。実行時の API には含まれない。図形プラグインのパース検査は `@jiscribe/canvas-sdk/testing` 経由で使う                                                                                                           |

## ディレクトリ構成

下から順に並べてある。フォルダのコードが import するのは、この表で自分より上にあるものだけ（テストはそれより下も使う）。この順は ESLint が守らせる（ルートの `eslint.config.js` の `docLayerFences`）。

| ディレクトリ   | 説明                                                                                                                                                                                                                                                                                                                                                          |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `model/`       | 保存されるデータ構造: 型・語彙・既定値。ここにある他のどれにも依存しない — 下記参照                                                                                                                                                                                                                                                                           |
| `plugin/`      | doc 側のプラグイン契約（型だけ）: `ObjectDocDefinition`（1 つの型のバリデータ + features + ファクトリ）とその部品の型（`ObjectDocValidator`・`ObjectFactory`・`ObjectDocBounds` など）、`CanvasDocPlugin`                                                                                                                                                     |
| `rules/`       | canvas と headless の両方が走らせ、同じ答えを出さなければならない計算: テキストの計測とレイアウト、コネクタの端点と経路、矢じり、重なり順、丸め、スタイルのフォールバック — 下記参照                                                                                                                                                                          |
| `validators/`  | model の値に対して誰でも走らせる検査: 値 1 つ（`fields/`）、フィールド群 1 つ（`fieldGroups/`）、view 宣言（`canvas/`）— 下記参照                                                                                                                                                                                                                             |
| `definitions/` | 型を定義する実装: 組み込み型のファクトリとバリデータ、それを並べた表（`builtin/`）、組み込み型とプラグインの型を組み立てる部品、preset とプラグインの定義をパーサーと ops が使う 1 つの表に束ねる `resolveDocDefinitions` — 下記参照                                                                                                                          |
| `registries/`  | その定義を集めて型で引く器: doc バリデータ・ファクトリ・スタイル既定値の各レジストリ                                                                                                                                                                                                                                                                          |
| `parse/`       | `createCanvasParser` と、それが走らせる段階的な検証（`checkNestingDepth` → `migrate/migrateDoc` → `stripUnknownContent` → `checkStructure` → レジストリの型ごとの検証と `validateDocKeys` → `checkSemantics` → 報告した未知キーの削除 → `settleGroupTree`）。どの段も `canvas` が持つ文書まで読む。`checkNestedDoc` は同じ段を入れ子の文書 1 つだけに走らせる |
| `ops/`         | `createDocOps` — doc をプログラムから組み立て・作り替える（`ops/README.md` 参照）                                                                                                                                                                                                                                                                             |
| `file/`        | `.jis.png` / `.jis.svg` へのソース埋め込みと取り出し。積み重ねの上ではなく横にある: import するのは `model/` だけで、`parse/` より下のフォルダからは import されない                                                                                                                                                                                          |

canvas 側での `plugin/` の相方は canvas 自身の `plugin/` フォルダで、表示側の契約
（`ObjectTypeDefinition`）を持つ。UI 定義は構造的に doc 定義でもある。

## model/

このディレクトリは保存されるデータ構造を持つ: 型、それを書く語彙、既定値。他のフォルダ
からは何も import しない。TypeScript の型システムを使い、
feature フラグ（`ObjectFeatures`）からオブジェクト型を自動的に組み立てる。

**注:** Doc 型と State 型は Branded Type で区別している。直接の相互代入を防ぎ、明示的な
mapper 関数（`@jiscribe/canvas` の `states/objects/**/XxxMapper.ts`）を通した変換を強制
するため。

| ディレクトリ          | 説明                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `canvas/`             | キャンバス全体のルート構造（`CanvasDoc`）を定義する。                                                                                                                                                                                                                                                                                                                                                                              |
| `objects/`            | 個々のオブジェクトの型。`base`（型をまたいで共有するフィールド群）・`primitives`（基本図形と、文章の文書を作る page と paragraph。1 つにつき `<Type>Doc.ts`（`RectDoc.ts` など）が 1 つで、doc の型・features・既定値・キー一覧を持つ）・`connector`（線・矢印）に分かれる。これ以外の図形はプラグインとして出荷され、ここには無い。組み込み型のファクトリとバリデータは `../definitions/builtin/`。                               |
| `objects/types/`      | オブジェクトが使う enum と共有型（`ObjectType`・`GeometryType` など）、および型合成ユーティリティ（`CreateObjectType`）を定義する。型のファイルに置くのは型・キーの一覧・定数・値をそのまま読む述語（`is〜` / `has〜`）までで、値から何かを求める処理（正規化してから比べる比較を含む）は `../rules/` に置く。                                                                                                                     |
| `objects/types/text/` | そのうちテキストに関わる型: 本文とは何か（`RichText`）、それを描くタイポグラフィ（`TextBaseStyle` と `TextEmphasisStyle`。合わせて 1 つの run が持てる `InlineTextStyle`）、run だけが持つ印（`TextRunMarks`。リンクに書ける URL は `TextLinkUrl`）、テキストが入るスロット（`TextSlot`）、型がテキストをどう持つか（`TextType`）。型と、テキストを描くフォントの一覧（`CanvasFontFamily`）。計測とレイアウトは `../rules/text/`。 |
| `objects/utils/`      | 型の既定値が共有する語彙の定数（`autoColor`・`opacity`）、汎用ヘルパー少々。                                                                                                                                                                                                                                                                                                                                                       |
| `types/`              | doc 層全体で共有する語彙: `SemanticDiagnostic`（すべての `validateXxxDoc` が返す診断であり、パース結果の通貨）。                                                                                                                                                                                                                                                                                                                   |

doc を検査する・組み立てる処理はここには無い。検証は `../validators/` と
`../definitions/`、テキストを `CanvasDoc` にするのは `../parse/`。

## rules/

複数の側が走らせ、どの側でも同じ答えにならなければならない計算。使うのは canvas の描画と
state の層、ops、headless のツール、組み込み型とプラグインの型のファクトリとバリデータ。
保存される構造はここではなく `model/`。1 つの呼び出し元だけの手順もここには置かない —
ops しか使わない計算は `ops/` に、canvas しか使わない計算は canvas に残す。ファイルは必ず
題材の名前のフォルダに入れ、直下には置かない。

`model/` の型の上に建ち、型の宣言を読むルールはプラグイン契約の型も読む。

| ディレクトリ | 説明                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `text/`      | テキスト計測と視覚行のレイアウト、`RichText` に対する処理（プレーン化・切り出し・範囲や一致箇所へのスタイル付け・正規化。`rich/`）、スロットの中身の読み書き（`slot/`）、スロットのスタイルを既定に重ねる解決（`resolveTextSlotStyle`）、表示・編集・計測が一致していなければならないタイポグラフィ定数、高さ自動のルール（`supportsAutoHeight`・`calcAutoShapeHeight`）、輪郭がテキストを削らない図形のテキスト領域（`calcFullBoxTextRegion`）、型の宣言からスロットごとのスタイル既定を読む処理（`extractTextSlotStyleDefaults`・`readTextSlotStyleDefaults`）、page の段落の組み方（種類ごとの見た目・上の余白・並びから計算する箇条書きの記号と見出しの番号。`paragraph/`）。 |
| `connector/` | コネクタの端がどこに着き、経路がどう走るか: 接続点と型が宣言するその id、`EndpointRef` から点と向きへの解決、辺アンカーの比率、接続点と等価な辺アンカー（`toEquivalentEdgeAnchor`）、アンカーの組に対する既定の経路種別（`defaultRoutingForAnchors`）、輪郭までの切り詰め、頂点経路の整列、曲線の線が頂点の間を走る曲線（`resolveCurvedConnectorPath`）、doc だけから解決した経路全体（`resolveConnectorDocPath`。曲線の線では、曲線そのものではなく曲線が通る点）。保存される形は `model/objects/connector/ConnectorDoc`。                                                                                                                                                       |
| `arrow/`     | 線の端に描く矢じり: 種類ごとの寸法・先端から後ろへ伸びる長さ・向き・線を手前で止める量・線で描く矢じりの輪郭の細り。型が持つフィールド群は `model/objects/base/ArrowStyleDoc`、種類は `model/objects/types/ArrowType`。                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `geometry/`  | doc が意味する箱: オブジェクトのワールド座標での範囲（`getObjectBounds`）と描かれる枠（`calcObjectTransformedFrame`）、point 幾何の doc の角と中心（`calcPointDocCenter`）、doc が述べる変形、ドラッグ描画の範囲（`calcDrawBounds`）、型が箱を述べていないかどうか（`isMissingBounds`）。`canvas` が入れ子の文書を描く倍率とずれ（`calcNestedCanvasFit`）。                                                                                                                                                                                                                                                                                                                       |
| `stacking/`  | 兄弟の中での描画順: オブジェクトを他の下へ移す（`restackBeneath`）と、自動レイアウトが辺を読む順（`sortEdgesByEndOrder`）。                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `tree/`      | オブジェクトの木: 型の `features.children` に従い、あるオブジェクトが持つオブジェクト（`holdsChildren`・`readChildren`）。`features.nestedDoc` に従い、`canvas` が持つ文書の丸ごと（`holdsNestedDoc`・`readNestedDoc`・`readFileDocuments`・`reissueNestedDocIds`）。                                                                                                                                                                                                                                                                                                                                                                                                             |
| `page/`      | 文書が文章の文書か、つまり root が `page` 1 つか（`isPageDocument`）と、その page（`readPage`）。                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `style/`     | doc が何も述べていないときに図形を何で描くか（`resolveShapeStyle` のフォールバック）、型の宣言から読む図形スタイルの既定（`extractShapeStyleDefaults`）、型の features が有効にするスタイルのフィールド（`collectStyleKeys`）。                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `rounding/`  | doc に書く数値を丸める小数桁。                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `view/`      | view 宣言の合成と、その余白の解決。                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `meta/`      | doc の `meta` の合成。                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

## validators/

model の値に対する検査。組み込み型とプラグインの型のバリデータ、パーサー、ops、canvas の
誰でも使える。読むのは `model/` だけ。

| ディレクトリ   | 説明                                                                                                                      |
| -------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `fields/`      | 値 1 つの汎用の検査: 数値・色・enum・CSS 値。                                                                             |
| `fieldGroups/` | doc が持つフィールド群ごとの検査（幾何・transform・スタイル・テキスト・poly・端点の参照・meta）。`fields/` を材料にする。 |
| `canvas/`      | 文書自身の view 宣言の検査（`validateViewDoc`）。                                                                         |

型が持てるフィールド _名_ を決めるのはレジストリの側で、ここではない。

## definitions/

型を定義する実装。定義（`plugin/ObjectDocDefinition`）はバリデータ・features・ファクトリ
から成る。このフォルダは、組み込み型についてのその実装と、組み込み型・プラグインの型の
どちらも使う組み立て部品を持つ。

| パス                                     | 説明                                                                                                                                                                                                                                                                                                   |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `builtin/<型>/`                          | 組み込み型 1 つのファクトリ（`RectObjectFactory`）、バリデータ（`validateRectDoc`）、その定義が宣言するその他のもの（`calcEllipseTextRegion`・`calcTextDocBounds`）。doc の型は `model/objects/primitives/<Type>Doc.ts`（`RectDoc.ts` など）（コネクタは `model/objects/connector/ConnectorDoc.ts`）。 |
| `builtin/builtinObjectDocDefinitions.ts` | 組み込み型それぞれの部品を 1 組にまとめる表。                                                                                                                                                                                                                                                          |
| `factories/`                             | ファクトリの組み立て部品: `createFrameObjectFactory`・`createPointObjectFactory` と、数値の override を読む `numberOverride`。                                                                                                                                                                         |
| `createFrameDocValidator.ts`             | 型の `features` から、`validators/fieldGroups/` の検査を使ってバリデータを組み立てる。                                                                                                                                                                                                                 |
| `resolveDocDefinitions.ts`               | preset の定義とプラグインの定義を 1 つの表に束ねる。                                                                                                                                                                                                                                                   |

## 型合成アーキテクチャ

すべてのプロパティを手で定義する代わりに、各オブジェクト（Rect・Ellipse など）は必要な
feature（Geometry・Transform・Fill・Stroke）を `CreateObjectType` ユーティリティで合成して
生成する。

```mermaid
classDiagram
    %% Core Types
    class CanvasDoc {
        +version: 1
        +root: ObjectDoc[]
    }
    %% NOTE: connectors are NOT a top-level field. They live inside `root`
    %% as `type: "connector"` entries, mixed with shapes in z-order.
    %% checkStructure explicitly rejects a top-level `connectors` array.

    class ObjectDoc {
        +id: string
        +type: ObjectType
        +meta: MetaDoc
    }

    %% Features & Utils
    class ObjectFeatures {
        +type: ObjectType
        +geometry: GeometryType
        +transform: boolean | object
        +stroke: boolean
        +fill: boolean
    }

    class CreateObjectType {
        <<Utility>>
        Generates final type based on Features
        Accepts symbol for branding
    }

    %% Component Parts
    class TransformDoc {
        +rotation: number
        +flipX: boolean
        +flipY: boolean
    }
    class StrokeStyleDoc
    class FillStyleDoc
    class GeometryTypes {
        Rect / Ellipse / Poly
    }

    %% Relationships
    CanvasDoc --> ObjectDoc
    ObjectDoc <|-- ConnectorDoc : type "connector"

    %% Composition Logic
    CreateObjectType ..> ObjectDoc : extends
    CreateObjectType ..> TransformDoc : conditionally includes
    CreateObjectType ..> StrokeStyleDoc : conditionally includes
    CreateObjectType ..> FillStyleDoc : conditionally includes
    CreateObjectType ..> GeometryTypes : conditionally includes

    %% Concrete Implementations
    class RectDoc
    class EllipseDoc
    class ConnectorDoc

    RectDoc ..> CreateObjectType : uses (with RectFeatures)
    EllipseDoc ..> CreateObjectType : uses (with EllipseFeatures)
    ConnectorDoc ..> CreateObjectType : uses (with ConnectorFeatures)
```

## オブジェクト型を宣言する

型が持つフィールドは 2 つに分かれる。`features` が導くもの（ジオメトリの座標・スタイル
グループ・テキストグループ）は導出されるので、どの型も宣言しない。それ以外はその型固有の
もので、`XxxDoc` 型がその置き場になる。

```typescript
// 例: CalloutDoc.ts
export type CalloutDoc = CreateObjectType<
	typeof CalloutFeatures,
	typeof CalloutDocBrand,
	{ tail: Point }
>;

/** callout が features の外に持つ doc フィールド。 */
export const CALLOUT_EXTRA_KEYS = [
	"tail",
] as const satisfies readonly (keyof CalloutDoc)[];
```

`satisfies` が一覧を doc 型に縛り、一覧はここ以外には書かない。これを型の
`ObjectDocDefinition` の `extraKeys` に設定する。「その型が持つキー」の宣言はこの 1 つ
だけで、読み手は 3 つ。どれも自前の一覧を持たない。

| 読み手                                             | 名前をどう使うか                                                                                                                       |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| パーサー（`checkStructure` → `validateDocKeys`）   | レジストリが `features` + `extraKeys` から組み立てた許可キー集合に doc を照らし、それ以外の名前を warning で報告して `ok.doc` から除く |
| Mapper（`createFrameMapper` / `createPolyMapper`） | doc ↔ state 間でちょうどこれらを受け渡す                                                                                               |
| doc-ops（`extraProps`）                            | 呼び出し側が書いてよい名前としてちょうどこれらを受け付ける。構造として扱うキー（group と page の `children`）は除く                    |

`validateDoc` はこの一覧に入らない。型のバリデータは自分が持つ値と、その型だけが知る規則を
検査するもので、どの名前を持てるかは関知しないし、許可リストを渡されることもない。おかげで
検査はすべての登録済みの型で一様になる — `createFrameDocValidator` をまったく通らない poly
族も含めて。

1 段下でも同じ。doc が入れ子にする器 — テキストの run・スロット・poly の頂点・コネクターの
端点・アンカー・label — はこのパッケージが形を決めるもので、それぞれ型の隣にキーの一覧を持つ
（`TEXT_RUN_KEYS`・`TEXT_SLOT_KEYS`・`CONNECTOR_LABEL_KEYS`・`ANCHOR_SPEC_KEYS_BY_KIND` …）。
パーサーは型の `features` からそれらを辿る（`parse/validateDocKeys.ts`）。型が `extraKeys`
で宣言する入れ子のオブジェクト（callout の `tail`）は辿らない。Mapper が値を丸ごと通すので中の
何も失われず、値の検査は型のバリデータの仕事になる。

2 つが食い違ったときに何が起きるか。`XxxDoc` にフィールドを足して `extraKeys` に足し忘れる
と、そのフィールドはパーサーに未知として報告され、返される文書から取り除かれる。つまり次の
保存で値が消える。`satisfies` はこれを防がない — 一覧に型が持たない名前が無いことしか言えず、
すべてを持っていることは言えないからだ。出荷型については `@jiscribe/doc-tools` の
`shippedPropertyNames` テストが、公開 JSON スキーマとレジストリを突き合わせて検出する。

## 旧形式の移行

形式が昔書いていて今は書かないフィールドは、何かを検証する前にパーサーが書き換える。だから
古いビルドが書いた文書も開く。移行は `parse/migrate/migrateDoc.ts` の 1 つの表にあり、どれも
1 つのオブジェクトから書き換え後のオブジェクトと、書き換えた内容の warning を返す純粋な関数。

- **版で切り分けず、常に走る。**文書は手がかりになる世代を持たない（プラグイン構成はホスト
  ごとに違う）ので、移行は旧形式を**形だけで**見分け、そうでなければ何もしない。移行済みの
  文書を移行しても何も変わらないのはこれによるもので、毎回走らせられる理由もこれ。
- **書き換えはすべて `warning`。**`ok.warnings` の先頭に並び、オブジェクトが id を持てば
  それも載る。`ok.doc` は移行後の doc なので、黙って変わることはなく、次の保存で今の形式が書かれる。
- **未登録の型には触れない。**不透明オブジェクトの中身はここで読むものではない。

形式に破壊的変更を入れるときに従う規律がこれ。**新しい形式は、旧形式と形だけで見分けられるように
設計し、一方を他方へ変える移行を書く。**そう見分けられない変更には書ける移行が無く、旧形式を持つ
文書はすべて誰かが手で直すファイルになる。

表が持つのは文書全体の移行で、どの型のオブジェクトもここを通る。1 つの型だけが要る移行は
その型の `ObjectDocDefinition` のフックにし、表の後にオブジェクトごとに適用することになる。
今のところ要るものが無いのでフックは無い。

## 使用例

新しいオブジェクト型を足すには:

1. `ObjectFeatures` を定義し、必要な feature を有効にする（`type` フィールドを含む）。`transform` はフラグごとに宣言する。`{ turnAndFlip: true }` で `rotation` / `flipX` / `flipY` を、`{ aspectLock: true }` で `lockAspectRatio` を持ち、`true` は両方を意味する。回転しない枠・縦横比を固定しない枠はそのフラグを省く。
2. `unique symbol` でブランドを宣言する。
3. `CreateObjectType` で型を生成する。

```typescript
// 例: RectDoc.ts
export const RectFeatures = {
	type: "rect",
	geometry: "rect",
	transform: true,
	stroke: true,
	fill: true,
} as const satisfies ObjectFeatures;

// eslint-disable-next-line @typescript-eslint/no-unused-vars
declare const RectDocBrand: unique symbol;

export type RectDoc = CreateObjectType<
	typeof RectFeatures,
	typeof RectDocBrand
>;
```

対応する State 型は `@jiscribe/canvas` の `states/objects/` にあり、`CreateObjectState`
で生成する。Doc と State の変換には、各図形のフォルダにある
`states/objects/**/XxxMapper.ts` の mapper 関数を使う。
