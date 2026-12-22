> 🌐 English version: [12-plugin-architecture.md](./12-plugin-architecture.md)

# プラグインアーキテクチャ

図形をエンジンの外に置くための契約。エンジンが組み込みで持つ基本型（正本は
`packages/doc/src/model/objects/types/ObjectType.ts` の `ObjectTypes`）以外の図形は
すべて `plugins/` 配下のプラグインとして出荷しており、第三者が使うのと同じ公開 API
だけで書いてある。
出荷図形がそれで書けるなら、あなたの図形も書ける。

ここでは契約を扱う。実際の手順（パッケージ構成・量産キット・配線チェックリスト）は
[プラグインの作り方](./13-authoring-plugins.ja.md) を参照。

## プラグインはコントリビューションの束

プラグイン専用のランタイムは無い。プラグインは「何を登録するか」の宣言であり、
通るレジストリは組み込み型と同じものである。

プラグインの型は `CanvasPlugin`（`packages/canvas/src/plugin/CanvasPlugin.ts`）で、
中身の本体は `objects` である。`ObjectType` をキーに、その型の定義を値に取る。
もう 1 つのコントリビューションが `commands` で、`Command` の配列を組み込みの後に
プラグインの宣言順で登録し、絞り込みは `config.commands` の同じ 1 本のリストで効く。

## 文言は宣言が自分で持つ

`Command` の `label` はただの文字列か `LocaleMessages<string>`（ロケールタグをキーに
取り、`en` が必須の辞書）のどちらかである。プラグインが足したコマンドも、自分が
出荷する言語ぶんの名前を宣言の上だけで名乗る。`Stencil.label` とステンシル
カテゴリのラベルも同じ書き方である。キャンバスはこれを `locale` で解決し
（完全一致 → 言語サブタグ（`"ja-JP"` → `"ja"`）→ `"en"`）、解決は宣言ごとなので、
`ja` を持たないコマンドは自分の英語に落ちるだけでキャンバス全体を英語へは引き戻さない。

最終決定権はホストにある。`messages.commandLabels[id]` は、組み込みでもプラグインでも
コマンド自身の `label` より強い（`resolveCommandLabel`）。

プラグインが自分で描く文字列（メニューの見出し・フィールドのラベル）は、そもそも
キャンバスへ渡さない。プラグインが自分の `LocaleMessages` を持ち、`useCanvasLocale` /
`resolveLocaleMessages` で解決する。共有する名前空間が無いので衝突しようがなく、
core のキーにも届かない。実例は
`plugins/container-shapes/src/messages/containerMessages.ts`。

ホストは `initialConfig` から配線する。

```tsx
<Canvas doc={doc} initialConfig={{ plugins: [stickyPlugin, umlPlugin] }} />
```

`objects` の値は `ObjectTypeDefinition`
（`packages/canvas/src/plugin/ObjectTypeDefinition.ts`）で、その型についてエンジンが
要るものを全部持つ。doc ↔ state の変換・state の検証・描画コンポーネント・
移動や回転の振る舞いが必須で、輪郭やテキスト領域のような幾何の calculator と、
ステンシル・メニュー・プロパティサイドバー・SVG defs・選択コントロールのような
UI への寄与は任意である。どのフィールドがあるかはこの型定義が正本。エンジン側に
型による分岐は無く、すべて `ObjectType` キーのレジストリで解決されるため、
実行時にプラグイン型と組み込み型は区別できない。

`objects` の型が素の `Record` ではなく `Partial<Record<...>>` なのは意図的である。
`ObjectType` は開いた union なので、1 図形だけ供給するプラグインが残りを省略できる
必要がある。

## UI と headless の 2 面

プラグインはコントリビューションを 2 つの入口から二重に export する。

| 入口    | export するもの           | 消費者                                         |
| ------- | ------------------------- | ---------------------------------------------- |
| `.`     | `CanvasPlugin`（UI 定義） | `<Canvas>` を使うホスト                        |
| `./doc` | `CanvasDocPlugin`         | `createCanvasParser`・Node ツール・VSCode 診断 |

`CanvasDocPlugin`（`packages/doc/src/plugin/CanvasDocPlugin.ts`）は `CanvasPlugin`
と同じ形で、`objects` の値が `ObjectDocDefinition` になっている。

`ObjectDocDefinition`（`packages/doc/src/plugin/ObjectDocDefinition.ts`）は型の
headless 半分である。パース層がその型を知り、doc を検証し、doc から生成するのに
要るもの（`features` / `validateDoc` など）と、スキーマ・AI ドキュメントの生成器が
読むメタデータを持つ。どのフィールドがあるかはこの型定義が正本。
`ObjectTypeDefinition` はこれに UI 層の契約を足したもので、doc のフィールドは
`textRegion` も含めてそのまま引き継ぐ。だから `CanvasPlugin` は `CanvasDocPlugin` に
**構造的に代入できる** — 同じ `plugins` 配列が `<Canvas>` にもパーサーにも渡せる。

doc の `textRegion` は headless の答え（はみ出し検査・高さ自動の計測）で、キャンバスが
文字を描く位置ではない。`"body"` / `"source"` の型は宣言が必須で、`"label"` / `"innerLabel"` の型は宣言しない。
キャンバス上の置き場所は `"textSlot"` 部分種別の `region`（`(state, slotId) => Rect`。
1 スロットずつ）か `regions`（`(state) => Record<slotId, Rect>`。全スロットを 1 回で）
で宣言する。`createTextSlotPartKindDefinition({ region })` /
`createTextSlotPartKindDefinition({ regions })` で作って `partKinds` に置き、
`createFrameObjectDefinition({ textRegion })` なら前者を代わりに作る。枠の描画は
種別の `regions` を描画 1 回につき 1 度だけ呼んで全スロットの領域を受け取る（スロット
ごとには呼ばない）ので、1 つのスロットを置くのに全体のレイアウトが要る型（表のセル、
record の区画）もレイアウトは 1 回で済む。どちらもローカル座標（原点は図形の中心、
左上基準）で答え、`regions` は `state.text` の全キーを含まなければならない。登録時に
core は登録する種別を包み、どちらも宣言しなければ箱全体を当て、その上にオブジェクトの
`textVerticalBasis` を掛ける。両方を宣言した種別は作る時点で拒否する。

分けてある理由は、ドキュメントを検証するだけの消費者に React を読ませないため。
VSCode 拡張の診断も MCP サーバーも Node プロセスで `.jis` をパースする。
プラグインの `.` 入口を import すると React・`@emotion`・描画層一式が
そのバンドルに入り込む。そこでプラグインは `./doc` をそれらから切り離しており、
ESLint がこれを強制する（[プラグインの作り方](./13-authoring-plugins.ja.md#リンタが強制する境界)参照）。

パーサーは構成ごとにインスタンス化する。

```ts
const parser = createCanvasParser({ plugins: [stickyDocPlugin, umlDocPlugin] });
const result = parser.parse(text);
```

`presetDefinitions` の既定は `builtinObjectDocDefinitions`（組み込み全型の Record）。
組み込み型を自前の定義に差し替えたい場合は、その型を除いた `presetDefinitions` を
渡し、`plugins` 側で足す。ただし group は差し替えられない（`features` にプラグインが宣言
できないものを持つため。後述）。`createCanvasParser()` を引数なしで呼べば既定構成（組み込み型のみ）になる。

## ライフサイクルと競合規則

- **mount 時に一括適用し、以後は不変。**`initialConfig` は read-once で、プラグイン
  構成を変えるには React の `key` を変えて remount する。動的な有効・無効化は
  非目標である。登録を外した直後の型のオブジェクトが doc に残りうるのに、それを
  どう扱うべきかに整合的な答えが無い
- **マージ順**は `presetDefinitions` → `plugins` の宣言順
- **型の重複も、コマンド id の重複も構築時に throw する。**last-wins にはしない。
  2 つのプラグインが偶然衝突したとき、どちらの図形が描かれるか・メニューの項目が
  どのコマンドを走らせるかが黙って変わるより、大きな音を立てて失敗するほうがよい。
  意図的な差し替えは「除去 + 追加」で表現する
- **プラグインの型が `features.children` か `geometry: "none"` を宣言すると、構築時に
  throw する。**パーサーでも `<Canvas>` でも同じ。`children` は、その型が子の図形を
  `children` 配列に持ち、オブジェクトの木をたどる処理がそこへ降りることを表す。
  `"none"` は、自分の箱を持たず子から箱を得ることを表す。子を持てるのは組み込みの
  型だけである。中核が子を持つのに使う項目名も同じで、プラグインの型が `extraKeys` に
  `children` か `childIds` を挙げると、同じく throw する
- **プラグインの型が `geometry: "poly"` か `"route"` を宣言しても、構築時に throw する。**
  どちらも型の座標を `points` 配列で持つ。`"poly"` は頂点が `handleIn` / `handleOut` を
  持ち、区間を 3 次ベジェに曲げられる形（polygon と polyline）、`"route"` は線が通る
  経由点で、素の点（connector）。こうした型を組むマッパーと State の検証は canvas 内部の
  もので `@jiscribe/canvas-sdk` から export していないので、`points` で持つ型は組み込みの
  型だけに開いている
- **枠を持つ型が回転するのは `turnAndFlip` を宣言したときだけ。**`features.transform`
  はフラグごとに読む（`readTransformFeatures`）。`{ turnAndFlip: true }` か `true` で
  `rotation` / `flipX` / `flipY` を持つ。省くと doc にも state にもそれらが無く、
  回転していない枠として描画・リサイズ・スナップ・接続される。それを（どの深さでも）
  含む選択には回転が無く、リサイズは反転せずに反対側の辺で止まる。`aspectLock` は
  `lockAspectRatio` の切り替えを与え、`true` は 2 つのフラグ両方を意味する。ポリライン・
  ポリゴンは点で、グループはメンバーで、宣言にかかわらず回転する
- **キーバインドの共有は `canExecute` で解き、プラグインのコマンドを先に問う。**
  同じキーストロークを複数のコマンドが名乗ってよく、実行されるのは最初に「今は
  使える」と答えたもの、どれも答えなければブラウザへ渡す。プラグインが足した
  コマンドは組み込みより先に問われるので、`canExecute` が true の間は組み込みの
  キーを奪う（表の素の矢印キーが、表を動かす代わりにセルの選択を動かす）。
  したがってプラグインは `canExecute` を自分の持つ文脈に絞らなければならない。
  組み込み同士でバインドを共有するコマンドは、排他的な文脈でしか使えてはならない。
  `initializeCommands.exclusivity.test.ts` の掃き出しがそれを守らせる
- プラグインが増えても検証境界は動かない。パーサーがドキュメントを検査する唯一の
  場所であり、その先は正当性を前提にする（[設計思想](./01-design-philosophy.ja.md)）

## 公開面

主な入口を並べる。テスト用の `./testing*` などを含む全体は、各パッケージの
`package.json` の `exports` が正本。

```
@jiscribe/canvas              Canvas と props・型の語彙・登録口・ベース実装・presentation 部材
@jiscribe/doc                 headless: ドキュメントモデル・パーサー・doc ops・図形を組み立てる doc 側の部材
@jiscribe/canvas-sdk          プラグイン向けの面（@jiscribe/canvas から名指しした再エクスポート + 量産キット）
@jiscribe/canvas-sdk/doc      その headless 版（@jiscribe/doc から名指しした再エクスポート + 量産キット）
@jiscribe/canvas-sdk/tools    headless: プラグインが AI ツールを出す契約
                              （@jiscribe/ai-tools-sdk の再エクスポート）
```

headless な 2 つのエントリは独立したパッケージである。`@jiscribe/canvas` 側に
headless なサブパスは無い。ドキュメント層が要る Node ツールは `@jiscribe/doc` を、
プラグインは `@jiscribe/canvas-sdk/doc` を名指しする。ESLint もそこを指す。

**プラグインは `@jiscribe/canvas` と `@jiscribe/doc` を直接 import しない。**
`@jiscribe/canvas-sdk` がそのうちプラグインの使ってよい部分を 1 つずつ名指しで
再エクスポートし、プラグインしか使わない部材を足しているので、図形作成の
サポート面はここ 1 つになる。プラグインが何に依存してよいかを調べる場所も
ここになる。2 パッケージがプラグイン向けに export していても SDK がまだ渡して
いない名前は、プラグインで初めて要るときに SDK の一覧（`src/index.ts` /
`src/doc.ts`）へ足す。`plugins/*/src/**` と `plugins/*/e2e/**` からの 2 パッケージの import は ESLint が弾く。

## 状態の所有権: uncontrolled + ハンドル

状態は canvas が持つ。ホストは購読で読み、`ref` 上の imperative ハンドルで書く。

```tsx
const canvasRef = useRef<CanvasHandle>(null);

canvasRef.current?.viewport.setViewport(next);
canvasRef.current?.selection.select(ids);
await canvasRef.current?.export.toSvgString();
```

ハンドルには「canvas が doc をどう描いたか」を読み返す口もある。`CanvasDoc` が
持たない側の情報で、`measure`（テキストが何行に折り返して収まっているか、図形が
枠の外へ何を描いているか、コネクターがどう通ったか、どの図形が重なっているか、
ある点に何が描かれているか）、`history`（undo スタック。`mark` / `revertTo` で
一連の編集をまとめて巻き戻せる）、`interaction`（ユーザーが操作中か＝外から書き
込むと壊れる状態か）がそれにあたる（正本は
`packages/canvas/src/controllers/handles/CanvasHandle.ts`）。doc 自体の編集に canvas は要らないので、そちらは
headless な `@jiscribe/doc` の `createDocOps` の担当。

state をホストへ持ち上げる（controlled props 化）案は検討したうえで**採らない**。

1. **性能モデルと衝突する。**`CanvasState` はドラッグ中に RAF バッチで毎フレーム
   更新される。これをホストの state 経由にすると、描画性能がホスト実装の性質に
   なる。素直に書くと遅くなる API になってしまう
2. **失敗の実例がある。**viewport は一度 controlled にして振動が起きた。imperative
   な `setViewport` と観測用の `onViewportChange` に分けて解消した経緯がある。
   全面 controlled は、この問題クラスを全項目で再導入する
3. **内部構造をまるごと公開契約に固定する。**`CanvasState` にはジェスチャー開始
   スナップショットのような transient なフィールドが含まれる。ハンドルなら
   厳選した動詞だけを見せて表現を隠せるので、カプセル化はむしろ強くなる

根拠は「状態」と「コマンド」の性質の違いにある。宣言的な props は定常状態向きで、
選択の変更・パッチ適用・undo のような一回きりの遷移はコマンド向きである。
エンジン系ライブラリの境界に命令的な façade を置くのは一般的な形でもある
（tldraw の `Editor`、Excalidraw の `excalidrawAPI`、React Flow の instance、
CodeMirror の `EditorView`）。

ハンドルが state の置き場に堕ちないためのガードレール:

- 語彙は少数のドメイン動詞に絞る。内部 state への getter を雑に生やさない。
  生やすと事実上の state 公開になり、controlled の欠点だけを輸入する
- 実装はすべて既存 reducer への dispatch に落とす。純粋関数の状態遷移を迂回する
  横道を作らない
- 読み取りは購読で返す。命令的なのは書き込み口だけにする
- 各メソッドが履歴・commit 境界に与える影響を契約として文書化する

## プラグインが守る規約

**型 ID。**`ObjectType` は開いた union である。共有語彙の候補にするつもりが無い
図形には、ベンダー名前空間を付ける（`vendor:shape`）。組み込みや他プラグインとの
重複は throw する。

**`svgDefs`。**`url(#…)` で参照する filter / gradient / marker は定義に宣言し、
キャンバス全体の `<defs>` に**型ごと 1 回**描画される。その型のオブジェクトが 0 個
でも描画されるので、参照先が消えることはない。SVG の id は document グローバルで
レジストリ側でスコープを付けられないため、**id は型名を接頭辞にする**
（`sticky-shadow`）。ホストの `objectTypes` が絞るのは組み込み型だけで、`plugins` に
入れたプラグインの型とその `svgDefs` は常に登録される。エクスポートは live SVG の `cloneNode` なので、プラグイン提供分も自動で入る。

**`textMeasurer`**（`features.text: "source"`）。`measure.textSlot` はスロットを
`layoutVisualLines` で平文として測るが、型が自分で描く本体（Markdown: `em` 倍率の
見出し・ブロックの margin・表）ではそれが外れる。そういう型は `textMeasurer`
（`ObjectTextMeasurer`）を宣言し、overlay が描くとおりに本体を組む —
`measureTextOverlayContent` が同じ `TextOverlayFrame` に画面外で描く — その大きさを
`lineCount: null` で返す。領域と溢れの判定は core が付けるので、答えの形は他の型と
同じになる。ブラウザでだけ、ホストが問うたときに走る。

**テキストスロット**（`features.text: "slots"`）。整数風のスロット ID（`"0"` /
`"1"`）を使わない。JS は整数風の自前キーを挿入順より前に数値昇順で列挙するため、
`state.text` のキー順 — 既定スロット（Enter 編集）と描画順を決めているもの — が
型の意図を反映しなくなる。パーサーが該当 ID を弾くので、それを含むドキュメントは
読み込まれない。

**`menu`。**optional で 3 通りの意味を持つ。省略は `features` からの既定導出、
配列の宣言は全置換、`[]` はメニュー無し。導出規則は `createDefaultMenu` と
その unit テストが正である。プラグインが自分で描く項目は
`{ type: "custom"; id; component }`（`CustomItem`）で、`ObjectMenuItemProps` を
受け取る。選ばれた部分がメニューを絞っている間は落ちるが、その種別を
`pickedPartKinds` に並べた項目は残る（後述のサイドバーのカスタム行と同じ規則）。
自前のボタンは `ObjectMenuItemPositioner` の中の `ObjectMenuButton` で組み込みの
ボタンと同じ見た目になる。コマンドを走らせるなら、名前は `resolveCommandLabel`、
キーは `getPlatformShortcuts` / `formatShortcut` で添え、`commandAction` で
走らせる（表の挿入セクション）

**`propertyPanel`。**プロパティサイドバーのセクションで、意味は `menu` と同じ
3 通り。省略は `features` からの既定導出、配列の宣言は全置換、`[]` は
セクション無し。導出規則は `createDefaultPropertyPanel` とその unit テストが
正である。導出でも宣言でも、この後に `derivePropertyPanel` が、定義がそれを含意
する型に対して自動高さの行を layout セクションへ、縦基準の行を text セクションへ
足すので、宣言側がこの 2 行を書く必要はない。宣言は組み込みの行種を並べ、どれも
当てはまらないところに型自身の行を足す形になる。

**`propertyPanel` のカスタム行。**プラグインが自分で描く行は組み込みの行に混ぜる
`{ type: "custom"; id; component }`（`PropertyPanelCustomItem`）で、ObjectMenu の
カスタム項目と同じ形である。コンポーネントが受け取るのは `PropertyPanelItemProps`
だけで、選択の切片と、スタイルを書く `onStyleIntent`・フレームの数値を書く
`onTransformUpdate` が入っている（どちらの型も
`packages/canvas/src/controllers/ui/menu/PropertyPanel/PropertyPanelTypes.ts` が正本）。
組み込みの行が読むコントローラ state は渡らない。使ってよいのは
`@jiscribe/canvas` が公開する（プラグインには `@jiscribe/canvas-sdk` が渡す）
プロパティサイドバーの UI キットで、全行が共有するラベル列の `PropertyRow`、
その隣に置く入力部品（`PropertyNumberField` / `PropertyColorField` など）、
単体で 1 行になる `PropertyCheckbox`（セクションの左端から、ボックスと右側の
ラベル）がある。キットに何があるかは `packages/canvas/src/index.ts` の export
が正本。行が**述べる**値はキット唯一の読み取り API `useSelectionStyle(name)` から
取る。そのプロパティについて選択全体が何を言っているかを、同名の書き込みが届くのと
まったく同じ object について返すので、プラグインの行も組み込みの行と同じように
mixed になれる（[スタイルシステム](./10-style-properties.ja.md) 参照）。自前の型が
宣言したプロパティの行は、kind の手前にその型の表を渡す
（`useSelectionStyle(CONTAINER_STYLE_ENTRIES, "headerFill")`）。宣言から型が付く。
書き込みはその鏡で、`onStyleIntent(intent, commit)` は名前と文字列ではなく述べられた
編集そのものを取る。型自身の kind は `{ kind, value }` と書く（宣言した名前と、
宣言どおり型付けした値か transport の文字列）。書く前に知っておく規約は 2 つ:

- 複数型のマージが行を突き合わせる鍵は `id` である。同じ行を出す型どうしは同じ
  綴りにすること。綴りが違う型が混ざった選択ではその行は落ちる（片方しか持たない
  組み込みの行種が落ちるのと同じ）
- 受け取るスタイル種別（後述の `partKinds` の `styleIntentKinds`）を宣言した種別の部分を
  選んでいる間 — テキストスロットがそれで、図形の文字の編集中に選ばれているスロットも
  含む — サイドバーに残るのは、扱う種別がすべてその中にある組み込みの行だけ。カスタム行は
  何を書くかを申告できないので落ちる。部分選択に向けたカスタム行は、残る部分の
  種別を `pickedPartKinds` に並べる（表の挿入行なら `row` / `column` / `textSlot`）。
  ボタンでコマンドを走らせるなら、組み込みの「重なり・整列・グループ」セクションと同じく
  `PropertyCommandGrid` / `PropertyCommandButton`・`resolveCommandLabel`・
  `commandAction` で組む。ObjectMenu も項目を同じ規則で絞る

**セクションの表示（`propertyPanel` と `menu`）。**どちらのセクションも `isShown(selection)` を
持てる。行が読むのと同じ選択の切片（`PropertyPanelSelection` / `ObjectMenuSelection`）を渡して
尋ねられる。尋ねるのは選択した型ごとの節に対して、複数の型を AND マージする前なので、選択した
型のどれか 1 つが断った節は、型の並び順にかかわらずその選択には出ない。全ての行が null を返す
セクションにはこれが要る。行は自分で消えるが、アコーディオンの見出しだけが空の中身の
上に残るためである。コア自身の用例は、両方の面でのコネクターの文字の節と、サイドバーの
「ラベル」「ラベルの枠線」セクションで、ラベルに文字があるときだけ出る。省略は常に出す。

実例は `plugins/container-shapes` である。自前のスタイル 2 つを自分の表
（`src/style/containerStyleEntries.ts`）として宣言し、`createFrameObjectDefinition` の
`styleEntries` へ渡す:

```ts
export const CONTAINER_STYLE_ENTRIES = {
	headerFill: declaredFieldEntry("headerFill", "string"),
	headerHeight: declaredFieldEntry("headerHeight", "number"),
} satisfies DeclaredStyleTable<ContainerState>;
```

宣言する表のエントリは、どれも自分が書くフィールドを述べる（`fields`。Doc に保存する
ものを何も書かないなら `[]`）。述べないエントリは登録時に拒否する。`declaredFieldEntry` は
これを自分で埋める。

`header-fill` 行が `PropertyColorField` から `onStyleIntent` 経由で `headerFill`
を書き、Fill セクションの本体色の下に並ぶ。`header-height` 行は
`PropertyNumberField` から `headerHeight` を書き、Layout セクションのサイズの下に
並ぶ。現在値はどちらも `useSelectionStyle(CONTAINER_STYLE_ENTRIES, …)` で述べ、宣言から型が
付くので自前で絞るものは無い。文言はどちらもプラグイン自身の辞書から取る。

宣言した種別は `features` から導いた種別を置き換える。core の種別の書き込む先を型が
変えるにはこれを使う。`plugins/table-shape` は `fill` を宣言し直し、pick で書き先を
振り分けている（何も選んでいなければ自分の背景へ、選んでいれば pick が届くセルの
`fill` へ。届くセルは文字系のエントリと同じ `resolveTextSlotIds` の答えで、後述の
`partKinds` の `textSlotIds` 参照）:

```ts
const TABLE_STYLE_ENTRIES = {
	fill: tableFillEntry,
} satisfies DeclaredStyleTable<TableState>;
```

文字スタイルがどのスロットに届くかは、表が宣言するものではない。core の文字系の
エントリが選ばれた種別の `textSlotIds` に従うので、表は文字系の種別を 1 つも宣言しない。

**コマンド。**プラグインが足したコマンドの `execute` は遷移のすべてを担い、
Doc を編集したと述べることもそこに含む。返す状態を `commitEdit(state)`
（`@jiscribe/canvas`、したがって `@jiscribe/canvas-sdk` から取れる）に通す。
reducer は、これが進める `commitVersion` を見て履歴を積み、保存を起こす。`execute` の
後の確定（[状態更新フロー](./06-state-update-flow.ja.md#確定settling)）が祖先グループの枠・
内容から決まる箱・部分選択を整えるが、commit はしない。`commitEdit` を通さずに Doc を変えたコマンドは、undo できず保存もされない。
選択だけを動かすコマンドは状態をそのまま返す。

**i18n。**プラグインが足したコマンドは自分の `label` をロケール別に宣言する。
プラグインが自分で描く文字列はプラグインが持つ辞書から取り、`useCanvasLocale` /
`resolveLocaleMessages` で解決する。core の文言キーにプラグインの語彙は足さない。

**`selectionControls`。**プレーンな宣言（`SelectionControlDefinition`。ハンドルを
描く `Component` と、ジェスチャーを解釈する `handle` の組）で、基底クラス継承は無い。`handle` に渡すのは自オブジェクトの情報（現フレーム + ジェスチャー開始
スナップショット）とカーソルだけである。ハンドルに付ける `data-action` の導出
（`selection:<objectType>:<name>`。`Component` に `action` prop として渡り、末尾に足した
`:<sub>` は `SelectionControlEvent.subAction` として戻る）・スナップショットのガード・
COW 書き戻し・エッジスクロール解除は内部 adapter が肩代わりする。

`handle` が呼ばれるのは `events` に挙げたイベント種だけで、省略すれば drag / dragEnd
（`DEFAULT_SELECTION_CONTROL_EVENTS`）。`"click"` / `"doubleClick"` を挙げれば押しただけの
操作も届き、そのイベントに `start` / `delta` は無い。戻り値は `{ object?, selection? }`
で、`object` は自オブジェクトの置き換え（クリックならその場で確定する。drag はどこかの
フレームで書いていれば、`events` に dragEnd が無くても dragEnd の `handle` が `object` を
返さなくても、core が dragEnd で 1 回だけ確定する）、`selection` は自オブジェクトの上の部分選択（`null` で解除、省略なら
そのまま）。`selection` の `kind` は `partKinds` に宣言したものでなければ落とされる。
選択だけを返したクリックは編集にならない。いま立っている部分選択は `Component` に
`selectedPart` として、`handle` にも `context.selectedPart` として渡るので、ハンドルは
自分が選ばれていることを描け、修飾キー付きのクリック（`event.mods`）は選択を置き換えずに
伸ばしたり削ったりできる。オブジェクトの
移動中と変形ハンドルでのリサイズ中は `Component` を描かない（接続アンカーと同じ）。
コントロール自身のドラッグ中は描いたままになる。

押下は上に描かれたものが取るので、`layer` で選択の外枠とコアのハンドル群（コネクタの
端点・変形枠のハンドルと回転・接続アンカー・頂点）との上下を決める。下から順に、
`"belowOutline"` は外枠（選んだ部分の外枠も含む）の下、`"belowHandles"` は外枠の上で
ハンドルの下、`"aboveHandles"`（既定）はハンドルの上に描く。外枠は押下を取らず、同じ層の
中では `selectionControls` で後に宣言したコントロールが押下を取る。ハンドルの載る辺に
沿うが他の場所でも押せるもの（辺の全長に沿うヒットストリップ。表の境界・末尾の辺）は
ハンドルの下に置く。外枠に接していて、外枠に覆われても困らないもの（オブジェクトの縁に
寄り添うつまみや見出し。表の行列と左上のグリップ）は外枠の下まで下げる。ドラッグする
対象を動かす唯一の手段で、ハンドルと同じ位置に来うるものは上に残す。

**`settleSteps`。**型がほかの図形から導く値のために、キャンバスが編集のたびに通す段
（組み込みのコネクターは、つないだ図形に頂点を揃える段を、組み込みの group は、編集で
空になった group を消し、子 1 個になった group を解く段と、外枠を子に合わせる段を登録している）。各段は
`SettleStep`（`kind` と `settle(state, context)`。型は `@jiscribe/canvas`）で、
reducer は遷移のたびに、登録された段を `SETTLE_KINDS` の種別の順に走らせる。ドラッグの
毎フレームでも走る（[状態更新フロー](./06-state-update-flow.ja.md#確定settling) 参照）。
段が見るのは state 全体で、自分の型の図形だけではない。何も変わらなければ受け取った
state をそのまま返し、自分の結果をもう一度通しても同じものを返し、同じ種別のほかの段に
頼らず、変わったものはできる限り copy-on-write の一覧から見つけて文書全体を舐めない。
`SETTLE_KINDS` に無い種別を名乗る段は、キャンバスを作るときに throw する。

**`partKinds`。**その型がオブジェクトを分割する部分 id の名前空間（`kind`）ごとに
`ObjectPartKindDefinition` を 1 つ宣言し、`has`（その id がまだそのオブジェクトの部分を
指すか）と `delete` を述べる。core は部分 id を不透明な文字列として運び、型へ渡し
返すだけなので、`"3"` や `"cell:2,1"` の意味を知っているのは型だけである。省略すれば
そのオブジェクトは不可分で、Delete は全体の削除へ落ちる。`delete` は
`{ object, connectPointRemap? }` を返す（断るなら null）。接続点を振り直したり消したり
する削除（ER エンティティの列）は、各接続点の行き先を元の id をキーにして答え、core が
そのオブジェクトに付いたコネクターの端を同じ undo 1 手で付け替える。AI ツールの
`connectPointRemap` と同じ写像で、キャンバス側では `remapConnectorEnds` が
適用する。組み込みの `vertex` が
実例で、polyline / polygon / connector がそれぞれ、削除を断る頂点数の下限とともに
宣言している。テキスト編集の確定でスロットが無くなる（`"textSlot"` 種別の `has` が
確定前に真・確定後に偽。コネクタのラベルを空にしたとき）なら、そのスロットを Delete
したのと同じ結果になる。種別の `delete` には確定前のオブジェクトを渡し、断るか宣言が
無ければ書いた文字をそのまま採る。`features.text` を持つ型には `"textSlot"` の種別が宣言なしで
付き、部分 id は自分の `text` のキーになる（1 ボディの型なら `body` だけで、テキスト
編集中はこのスロットが選ばれている）。`"pathLabel"` の型（コネクタだけで、ほかの型は拒否する）
には、ラベルを経路に沿って置くラベル自身の種別が付く。自分で `"textSlot"` を宣言すれば、
衝突ではなくその既定を置き換える。core が導くものを残して足りない分だけ足すなら、
`createTextSlotPartKindDefinition()` を spread する（表は `range`・
`delete`・`copy`・`paste` を足し、`styleIntentKinds` に fill を足している）。スロットの置き場所は
`region` / `regions` として渡す。どちらの場合も、登録する種別の `region` / `regions`
は core が箱全体への代替と垂直基準で包むので、スロットは描かれ編集される位置に
枠が出る。

部分を押せるようにするには、その要素の `data-part` に `<kind>:<partId>` の住所を
書くだけでよい（`rendering/objects/utils/partAddress.ts`。テキストスロットの
組み立て関数は `@jiscribe/canvas` の `textSlotPart`）。`data-part` が運ぶのはこの住所
だけで、押すと何かが始まる要素——メニューの行や選択コントロールのハンドル——は
代わりに `data-action` を持つ。メニュー用の文字列は `@jiscribe/canvas` の
`commandAction` / `toggleAction` / `setAction` / `sliderAction` で組む（文法は
`04-gesture-system.ja.md`）。

選択に関わる宣言は 6 つあり、どれも省略できる。

- `region` — 持ち主の箱の中での部分の矩形。持ち主のローカル座標で、持ち主だけから
  答える。宣言した種別（`place` を宣言した種別も）は、選ばれた部分ごとに枠が描かれ、
  持ち主自身の枠は描かない。null を返した部分は枠を描かない。
  枠が 1 つでも描かれている間は、それと競う transform のハンドルが隠れる。
  `vertex` は宣言しない（頂点には自前のハンドルがある）ので、枠もハンドルの隠れも
  起きない。答えるのは変形済みの箱を持つ持ち主の部分だけで、描画側からも呼ばれる
- `regions` — 全部分の矩形を 1 回で返す（部分 id がキー、座標は `region` と同じ）。
  1 つの部分を置くのに全体のレイアウトが要る種別（表のセル）向け。`region` を宣言
  しない `"textSlot"` 種別は各スロットの `region` をこれから答える。両方を宣言した
  種別は、どちらからも同じ矩形を答える
- `place` — 部分のキャンバス上の置き場所。部分が持ち主自身の箱の中に割り付けられない
  種別向けで、`{ region, transform }`（矩形と、それをワールド座標へ運ぶ変換）を返す。
  いま置き場所が無い部分には null を返す。第 3 引数 `context: { objects }`
  （`ObjectPartPlacementContext`）は、他のオブジェクトに対して置く部分を求める材料。
  コネクタのラベルがその例で、`"textSlot"` 種別は `place` だけを宣言し、両端の載る
  オブジェクトの間に引いた経路上のラベルの箱を、恒等変換のワールド座標で答える。
  省略すれば、置き場所は `region` を持ち主の変換で運んだもの。変形済みの箱を持たない
  型で `region` だけを宣言した種別は、部品を置こうとした時点で throw する。部分の置き場所を尋ねる
  読み手（部分の枠・エディタの配置・オブジェクトメニューの位置・選んだ部分を見せる
  スクロール）はどれも、この選択をするレジストリの `resolvePlacement` を通す
- `list` — その時点の全部分 id。Tab が巡る順序で、Shift クリックで伸ばした範囲の
  既定の解決（アンカーとフォーカスの間の区間）もこの順序で取る
- `range` — アンカーとフォーカスから範囲に含まれる部分を返す。部分が一列に並ばない
  型（表のセルの矩形範囲のような 2 次元の型）向けで、省略すれば `list` の区間になる。
  返す id はどれも `has` を通るもので、型自身の順序で並べる。空は返せない（範囲は
  少なくともフォーカスを含む）
- `multiPick` — true にすると、選ばれている種別の部分を Ctrl / Meta クリックしたとき、
  その部分を単独の範囲として選択に足すか、選択から外す。外す部分を含んでいた範囲は、
  残る部分 1 つずつの範囲へ分かれる（何を含むかは `range` か `list` で解く）。
  省略すれば Ctrl / Meta クリックは持ち主のオブジェクトごとの切り替えになる。
  `"textSlot"` は宣言し、`vertex` は宣言しない

開いているテキストエディタに関わる宣言が 1 つある。

- `extend` — `"textSlot"` 種別にだけ、エディタの Tab が最後のスロットを離れるときに
  問い合わせる。`{ object, landingPartId? }` を返す。`object` は `list` が挙げる
  最後の部分の後ろに部分を足したオブジェクト（既存の部分は同じ id のまま残す）。
  Tab は先頭へ戻らずに `landingPartId` の部分へ進み、省けば足された最初の部分へ
  進む。足した部分以外を `landingPartId` に指すと throw する。足したオブジェクトは
  構造の編集と同じく型の content resizer で整えられ、スロットの確定と合わせて
  1 回の undo で戻る。null を返すか省略すれば先頭へ戻り、Shift+Tab とエディタ外の
  Tab は常に戻る。表は最後の行と同じ体裁の行を足すために宣言する。ER エンティティは
  カラムを足し、キーを飛ばして名前に進む

pick へのスタイルに関わる宣言がさらに 2 つある。

- `styleIntentKinds` — この種別の pick が受け取るスタイル種別（core の種別も型自身の種別も）。
  宣言すれば、ObjectMenu とサイドバーは選ばれた種別に従う。扱う種別がすべてこの中に
  ある組み込みの操作だけを残し、それ以外と、`pickedPartKinds` にこの種別を
  並べていないカスタム項目を落とし、システムセクションと Meta セクションを隠す。省略すれば、この種別の pick のもとでも全操作の主語は
  オブジェクトのまま（`vertex`）。core が付ける `"textSlot"` は文字系の種別
  （`TEXT_STYLE_INTENT_KINDS`）を宣言している
- `textSlotIds` — この種別の pick が届くテキストスロット。範囲を展開済みの、pick が覆う
  id を受け取る。文字系のエントリはこのスロットに書き、ここから読む
  （`resolveTextSlotIds`）。省略すれば pick は、型の `"textSlot"` の種別が挙げる全スロットに
  届く。`"textSlot"` は選ばれた
  スロットそのものを答える

表の `row` / `column` は両方を宣言する。トラックの pick はセルの pick と同じく文字系の
種別と `fill` を受け取り、そのトラックが通るセルに届く。行を選んで色や太字を選べば
その行のセルに当たり、メニューには文字と背景の操作が出る — 表が文字系の種別を
自前で宣言することなく。`fillOpacity` は表の背景だけのものなので含まれず、どの pick の
もとでもその行は隠れる。

クリップボードに関わる宣言が 2 つある。

- `copy` — この種別の部分を選んでいるときに、コピーと切り取りがクリップボードへ置くもの。
  `{ text, data?, html? }`（`ObjectPartClipboardContent`）を返し、`text` は text/plain として
  システムクリップボードへ行き、`html` はスプレッドシートなど書式付きの表を読むアプリのために
  text/html として並べて書かれ（`PART_CLIPBOARD_MAX_BYTES` 以下のとき）、`data` は同じ型への貼り付けのために取っておかれる。`data` は
  jiscribe 専用の形式で文字と並べてシステムクリップボードにも書かれ、別のタブ・ウィンドウ・
  ホストから読める（Chromium 系のブラウザ、JSON が `PART_CLIPBOARD_MAX_BYTES` 以下のとき）。他のアプリやページからも読める。
  選択は `ObjectPartPick` として渡る（選択が持つままの `ranges`。最後がアクティブな範囲。
  それが覆う `partIds`）。`data` は JSON を往復しても変わらないものに限る。切り取りは
  続けて同じ部分を `delete` で空にし、`list` が前と同じ部分を挙げる間は選択を残す。
  `delete` が無い種別ならコピーだけになる。null を返せば断り、コピーも切り取りも
  何もしない。省略すればオブジェクト全体に対して働く
- `paste` — クリップボードを選択の位置へ書き込む。`ObjectPartPasteContent` を受け取る:
  システムクリップボードが jiscribe の形式で同じ型からのコピーを持っているか、この画面で
  同じ型からコピーした文字がシステムクリップボードに残っている間はコピーの
  `data`（と、その出どころの種別 `sourcePartKind`）、そうでなければ空でない他アプリの
  文字と、システムクリップボードの text/html を `html` として（この画面の `data` の無いコピーなら、
  そのコピーの `html`）。`data` は別の画面や、その形式を書く任意のページから来うるので、種別が
  形を検証してから読む。`html` は信用できないマークアップなので、生きた文書に入れずに
  （`DOMParser` で）解析する。`{ object, pickedRanges? }` を返し、後で選ぶ範囲を指す（省けば選択は
  そのまま）。オブジェクトは部分の削除と同じく 1 回の undo で確定する。null を返せば
  断る。省略するか、クリップボードにキャンバスの図形があれば図形を貼る

表のセルは両方を宣言する。選んだ矩形を、表計算に貼れるタブ区切りの文字と、各セルの
塗り・太さ・斜体・装飾線・文字色・揃えを持つ HTML の表と、表への貼り付けのためのセル
そのもの（run・文字スタイル・塗り）としてコピーする。文字の貼り付けは文字を置き換え、
各セルの書式は残したまま、文字と並ぶ `html` が与えるその 6 種の書式を重ねる（スプレッドシートの
既定である白の塗りと黒の文字は除く）。貼り付けはアクティブな範囲の左上のセルから書き、
表からはみ出す分は行・列を足す。値 1 つを複数セルに貼れば全部に入る。`row` /
`column` はどちらも宣言しないので、行・列を選んだコピーは表ごとになる。

## まだ拡張できないもの

無いものを前提に設計しないよう、限界を明示しておく。

| 領域                         | 現状                                                                                                                                                                                                              |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 組み込み UI                  | ObjectMenu / ContextMenu は無条件にマウントされ、ホストから隠す・差し替える手段が無い（Toolbar は `toolbar.show: false` で隠せ、`toolbar.sections` で中身を差し替えられる）                                       |
| UI スロット                  | ツールバーの `{ type: "slot" }` 項目だけ。オーバーレイ層のスロットは無い。プロパティサイドバーは、型が宣言したセクションの 1 行としてしかコンポーネントを受け取らない（パネル単位では渡せない）                   |
| 細粒度のプロパティ書き戻し   | ハンドルに `updateProperties` が無い。`doc` prop の差し替えは外部変更扱いで選択状態がリセットされ履歴境界も切られるため、編集経路に使えない                                                                       |
| インタラクションの調整       | スナップ閾値などが定数でハードコードされている。エッジスクロールとパン/ズームも外部から無効化できない                                                                                                             |
| コマンドのショートカット     | プラグインはコマンドを追加でき（`CanvasPlugin.commands`）、既存コマンドと同じバインドを名乗ることもできるが、そのコマンド自身のショートカットを付け替える・外すことはできない                                     |
| ObjectMenu の項目種          | 組み込みの項目種は switch 固定で、データ駆動なのは `custom` コンポーネント項目だけ                                                                                                                                |
| プロパティサイドバーの項目種 | 組み込みの項目種は固定の引き当てで、データ駆動なのは `custom` コンポーネント行だけ。その行は選ばれた部分がサイドバーを絞っている間（`styleIntentKinds`）は、その種別を並べていない限り（`pickedPartKinds`）落ちる |

一方で**できること**: 独自の doc スキーマ・検証・描画・ステンシル・メニュー・
プロパティサイドバーのセクション・スタイルプロパティ・輪郭/スナップ挙動・
型固有の選択コントロール・共有 SVG defs・自前のコマンド・
自前の i18n を持つ図形型を、外部パッケージから追加できる。コマンドは
`@jiscribe/canvas-sdk` の `Command` に対して書く。コントローラの状態と
レジストリ束を受け取る型である。
