> 🌐 English version: [02-architecture.md](./02-architecture.md)

# アーキテクチャ

`canvas` の内部構造とレイヤー分離。設計判断の背景は
[設計思想](./01-design-philosophy.ja.md) を参照。

## 設計原則

1. **レイヤー分離**: 下から順にデータ層（`@jiscribe/doc` の Doc モデルと `states/`）・描画層（rendering）・制御層（controllers）を明確に分離する。**制御層が最上位**で、描画層のコンポーネントを組み立てて画面を作る
2. **一方向依存**: 上位レイヤーは下位レイヤーに依存し、逆方向の依存は禁止する
3. **Registry パターン**: 形状ごとの機能を動的に解決し、拡張性を確保する
4. **State + Mapper の共配置**: 形状ごとにフォルダを作り、State と Mapper をセットで配置する

## ディレクトリ構成

主なディレクトリだけを示す（網羅ではない）。

```
packages/canvas/src/
├── index.ts                # パッケージエントリ（公開 API。Canvas / CanvasDoc / パース結果型など）
├── states/                 # ランタイム状態型（State モデル）+ Mapper
│   ├── canvas/             # CanvasState / CanvasMapper
│   ├── objects/            # 図形ごとの State + Mapper
│   └── registry/           # states 層のレジストリ（ObjectMapperRegistry など）
├── foundation/             # canvas の部品も @jiscribe/doc も知らない土台。外部パッケージだけに依存する
│   ├── color/              # CSS の色文字列（hex / rgb() のパース、何も塗らない色かの判定、isCssColor）
│   ├── theme/              # CanvasTheme・プリセット・CSS 変数 + スタイルが読む `theme` トークン
│   ├── i18n/               # CanvasMessages・ロケール別の文言・ロケールと文言の Context
│   └── hooks/              # canvas を知らない hook（useConstant / useLatestRef / useDevicePixelRatio）
├── controllers/            # 状態管理 + ビジネスロジック
│   ├── Canvas.tsx          # 公開コンポーネント。CanvasFile を、文章の文書なら PageScreen を載せる（props は CanvasProps.ts）
│   ├── CanvasFile.tsx      # キャンバスとして開いた 1 つのファイル: 状態・保存と同期・読み込んだフォントと画像と、それを映す画面
│   ├── CanvasScreen.tsx    # 1 つの文書の画面: 描画領域・その周りの UI・ポインタとキーボード
│   ├── gestures/           # ジェスチャー認識 + ハンドラ + そのレジストリ（GestureHandlerRegistry / ObjectBehaviorRegistry）
│   ├── behaviors/          # ObjectBehavior 実装（型ごとの移動・変形・回転）
│   ├── commands/           # Command パターン（操作の種類ごとのサブフォルダ）+ CommandRegistry
│   ├── reducer/            # canvasReducer + CanvasActions
│   ├── file/               # canvasFileReducer: ファイル自身の文書と、その上に開いた `canvas` オブジェクト（履歴は 1 本）
│   ├── hooks/              # useCanvasFileReducer / useSyncExternalDoc など
│   ├── registries/         # レジストリのバンドルの生成と配線（createCanvasRegistries など）
│   ├── parts/              # 型がパーツについて宣言するもの。kinds/（中核のパーツの kind）+ utils/（範囲・削除）（MODULE.md 参照）
│   ├── history/            # undo の履歴のエントリ: 作る・Doc として読む・キャンバスを別のエントリへ移す（MODULE.md 参照）
│   ├── selection/          # 何が選ばれているか。CanvasSelection モデル + readers/ / writers/
│   ├── notices/            # キャンバスの上に出す通知: モデル・その reducer（キャンバスの reducer とは別）・積む順・表示時間
│   ├── settle/             # reducer の遷移ごとに通す確定: settleTransition・種別・SettleStepRegistry・中核の段
│   ├── style/              # スタイルの intent とその行き先。intent のモデル + intent/ / walk/ / tables/ / entries/
│   ├── textEdit/           # 開いているテキスト編集のセッション: 読み取り・確定・描画用の下書きの仮載せ（MODULE.md 参照）
│   ├── ui/                 # 変形コントロール・メニュー・アイコンなど UI 制御（StencilRegistry / ObjectMenuRegistry などを含む）
│   ├── page/               # 文章の文書の画面: 文章・スクロール・ハンドル（「文章の文書」参照）
│   └── utils/
├── rendering/              # 純粋な描画コンポーネント + Viewport 型 + 描いたものの PNG / SVG 出力
│   ├── objects/registry/   # 描画層のレジストリ（ObjectComponentRegistry など）
│   ├── objects/connector/geometry/  # コネクタの幾何（端点解決・直交ルーティング・ラベル配置）。描画も状態更新もせず、描画部品 / controllers から値を取らない
│   └── export/             # 描いたものの PNG / SVG 出力（フォント埋め込みと、`.jis.png` / `.jis.svg` へのソース埋め込み）
├── bootstrap/              # パッケージの読み込み時に、どの Canvas よりも前に一度だけ走るもの: ブラウザのテキスト計測を @jiscribe/doc の計測スロットへ差し出す（差し出した計測器は文字のレイアウトのたびに走る）
└── plugin/                 # 拡張シーム（ObjectTypeDefinition / defineObject / CanvasPlugin）
```

Doc モデルはこのパッケージには**無い**。canvas が依存する `@jiscribe/doc`
（`packages/doc/src/`）にあり、主に `model/`（Doc 型）・`plugin/`
（契約の型: `ObjectDocDefinition` / `CanvasDocPlugin` など）・`validators/`（値の検査）・
`definitions/`（組み込み型のファクトリとバリデータ、`resolveDocDefinitions`）・`registries/`
（`ObjectDocValidatorRegistry` / `ObjectFactoryRegistry` など）・`parse/`
（`createCanvasParser` / `checkStructure` / `checkSemantics` など）・`ops/`
（`createDocOps`）・`rules/`（canvas と headless が共有する計算: テキスト計測、コネクタと矢じりの幾何、重なり順など）・`file/`（`.jis.png` / `.jis.svg` への
ソース埋め込み）からなる。いずれも `@jiscribe/doc` から取る →
[`packages/doc/README.md`](../../doc/README.md)。

`controllers/selection/` は直下に選択のモデル（`CanvasSelection.ts`）を置き、残りを層で
分ける。`readers/` は選択を変えずにそこから値を導くもの、`writers/` は状態から次の状態への
遷移（状態が裏付けなくなったパーツを落とす `reconcileSelection` を含む）。

`MODULE.md` のあるフォルダは、1 つの論理的なモジュール（ファイルが複数のフォルダに
またがりうる 1 つの概念）の本拠である。そのファイルは、モジュールをなすファイルを置き場所に
よらず列挙し、なぜその配置なのかを述べる。`MODULE.md` の無いフォルダは、ただのまとまりで
ある。上のフォルダ一覧では「MODULE.md 参照」と書いてある。

`controllers/parts/` はパーツのモジュール（型がパーツについて宣言するもの）の制御層の
半分で、残りの半分は `rendering/objects/` の下にある。どのファイルからなるか、なぜ
分かれているかは [`src/controllers/parts/MODULE.ja.md`](../src/controllers/parts/MODULE.ja.md)
を参照。

`controllers/style/` も同じく直下にモデル（`StyleIntent.ts`・`StyleEntry.ts`・
`SelectionValue.ts`）を置き、残りを役割で分ける。`intent/` はプロパティ名と文字列から
intent を作るもの、`walk/` は書きと読みが共有する選択の歩き 1 本、`tables/` は型別の
スタイル表、`entries/` は intent が型のデータのどこに着地するか（各エントリは
`{ apply, read }` の対）→ [スタイルシステム](./10-style-properties.ja.md)。

形状ごとに、`states/objects/.../<shape>/` と挙動（下の **behaviors/** 参照）、
`rendering/objects/...` が対応する。コアの型の一覧は `@jiscribe/doc` の
`model/objects/types/ObjectType.ts`（`ObjectTypes`）が正本で、それ以外の図形はプラグインが足す
→ [プラグインアーキテクチャ](./12-plugin-architecture.ja.md)。

## レイヤー構成と依存関係

### データ層（`@jiscribe/doc` + states）

- **`@jiscribe/doc`**: 永続化データ（ファイル）の型定義（Doc モデル）。独立したパッケージ（`packages/doc/src/model/`）にある。木構造を持つ（`GroupDoc` は `children` 配列を持つ）。
- **states/**: ランタイムの状態型（State モデル）+ Mapper。フラット構造（`objects` は ID をキーとした `Record`）に正規化し、編集操作のパフォーマンスを上げる。

依存: `states → @jiscribe/doc`（State は Doc から変換される）。

### 描画層（rendering）

State を Props として受け取り SVG を描画するコンポーネント。ドキュメントやキャンバスの状態は持たず、
書き換えもしない（描画に閉じた局所状態は持ってよい）。イベントハンドラも受け取らない。操作の対象は
`data-*` 属性（`data-kind` / `data-id` / `data-part` / `data-action` など）で宣言し、それを受けて振り分けるのはルートの
ジェスチャシステム → [描画・テーマ](./08-rendering-and-theme.ja.md)。
上位の制御層から組み立てられる側で、自分より上を知らない。

依存: `rendering → states / @jiscribe/doc / theme`（states の型と純粋関数、`EndpointRef` などの doc 型や `AUTO_COLOR` などの定数、テーマトークン）。`controllers` には依存しない。

### 制御層（controllers）

- **gestures/handlers/**: ジェスチャーを受けて `CanvasState` を更新する。対象ごとの EventHandler をサブフォルダ（`objects/` / `controls/` など）に置き、`handleGesture.ts` が振り分ける。
- **behaviors/**: `ObjectBehaviorRegistry` に登録される `ObjectBehavior` 実装（契約は `gestures/registry/ObjectBehaviorTypes.ts` の `ObjectBehaviorEntry`）。型ごとの Controller は `primitives/` と `connector/` に置き、挙動が独自の型（例: text / connector）だけが持つ。それ以外は Controller を持たない。枠（Frame）で表せる型（例: rect / ellipse / group）は `base/FrameController.ts` の `createFrameBehavior` で、頂点ベースの型（例: polygon / polyline）は `base/PolyController.ts` の `createPolyBehavior` で作る（どれを使うかは `registries/applyObjectDefinition.ts` の `BUILTIN_OBJECT_DEFINITIONS` 参照）。変形の共通ロジックも `base/` にあり、グループの変形・回転を子孫すべてへ伝える `GroupChildrenTransform.ts` もここに置く。`gestures` / `commands` / `reducer` / `utils` からレジストリ経由で使われる。
- **commands/**: ショートカット・メニュー・ツールバー共通の操作 → [コマンドシステム](./05-command-system.ja.md)。
- **reducer/**: アクションを各ハンドラへ振り分ける → [状態更新フロー](./06-state-update-flow.ja.md)。
- **file/**: ファイル自身の文書と、開いた `canvas` オブジェクトを持ち、どちらも `reducer/` に通す → [状態更新フロー](./06-state-update-flow.ja.md)の「ファイルの上に開いた canvas オブジェクト」。
- **ui/**: 変形コントロールやメニューなど UI 制御ロジック。

依存: `controllers → rendering → states / @jiscribe/doc`。制御層は描画層の**上**に乗るので、UI コントローラが描画層のコンポーネント（例: `PendingConnectorOverlay` → `ConnectorRenderer`、`ArrowHeadIconPreview` → `Arrow`）や registry Context（`RenderingRegistriesProvider` など）を import するのは、上位が下位の部品を組み立てる通常の合成であって例外ではない。

描画と無関係な純幾何は、コネクタの描画部品の隣の `rendering/objects/connector/geometry/` にある。コネクタ端点解決・直交ルーティング・ラベル配置（`geometry/endpoints` / `routing` / `label`）は描画部品だけでなく `ui`・`gestures`（Free 端点のスナップ・再アンカー）・`utils`（削除時の端点 Free 化・バウンディングボックス・可視判定）からも参照される。削除時に永続化される Free 端点座標もこの解決を通す（削除時点の見た目の位置を捕捉する意図）。この幾何が canvas 内で値として取るのは自分自身だけで、`states/` の State 型と `rendering/objects/registry/` のレジストリ型は型としてだけ参照する。

### レジストリ群（分散型 — 単一の「registry 層」は存在しない）

**トップレベルの `src/registry/` ディレクトリも `ObjectRegistry` クラスも存在しない**。形状ごとの機能は、**それぞれが属するレイヤーに共配置された**複数の小さなレジストリで解決される。

主なレジストリは次のとおり。全体の正本は各 `<Canvas>` が持つバンドル（`controllers/registries/CanvasRegistries.ts` の `CanvasRegistries`。同じ場所の `ICanvasRegistries` を拡張している。生成は `createCanvasRegistries.ts`）で、doc バリデータのレジストリだけはバンドルの外にある（後述）。

| 主なレジストリクラス                                                                                 | 場所                                   | 解決する対象（例）                                                                                      |
| ---------------------------------------------------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `ObjectFactoryRegistry` / `ObjectDocValidatorRegistry` など                                          | `@jiscribe/doc` の `plugin/`           | 型別 ObjectFactory（Doc / bounds 生成）、Doc バリデータ                                                 |
| `ObjectMapperRegistry` / `ObjectStateValidatorRegistry` など                                         | `states/registry/`                     | Doc ↔ State Mapper（+ features）・State バリデータ                                                      |
| `GestureHandlerRegistry` / `ObjectBehaviorRegistry`                                                  | `controllers/gestures/registry/`       | ジェスチャーハンドラ・型別の `ObjectBehavior`                                                           |
| `ObjectComponentRegistry` / `ObjectOutlineRegistry` など                                             | `rendering/objects/registry/`          | 描画コンポーネント・ヒットテスト / スナップ輪郭                                                         |
| `ObjectPartKindRegistry`                                                                             | `rendering/objects/registry/`          | 型別の部分種別（頂点・セル・コネクタのラベル・テキストスロットとその置き場所）                          |
| `StencilRegistry` / `ObjectMenuRegistry` / `PropertyPanelRegistry` / `SelectionControlRegistry` など | `controllers/ui/...`（各ドメイン配下） | StencilLibrary プリセット・型別 ObjectMenu・型別プロパティサイドバーのセクション・型別 SelectionControl |
| `ObjectStyleRegistry`                                                                                | `controllers/style/tables/`            | 型別のスタイル表（[スタイルシステム](./10-style-properties.ja.md)）                                     |
| `CommandRegistry`                                                                                    | `controllers/commands/`                | コマンド（[コマンドシステム](./05-command-system.ja.md)）                                               |

型別のレジストリは形状タイプ（`"rect"`, `"ellipse"` など）をキーにするため、形状横断的な処理を `if (type === ...)` の分岐なしで型安全に書ける。

`StencilRegistry` が答えるのは「どのプリセットが存在するか」だけで、並びはホストが宣言する。`toolbar.sections` は図形ツールだけでなく**バー全体**を表示順に並べたもので（開いた `canvas` オブジェクトから戻る項目だけは別。後述）、ピン留めプリセット・カテゴリフライアウト・コマンドボタン・ズーム表示・サイドバーのトグル・区切り線・ホストが仕上げた UI（`{ type: "slot", id, node }`）を、左端寄せか右端寄せかを持つセクションに束ねる。自前のものを渡すホストは既定から残したい分を自分で並べ直すことになるので、セクションは個別に export してある（`DEFAULT_TOOLBAR_*_SECTION`。既定のバーを表示順に揃えたものが `DEFAULT_TOOLBAR_SECTIONS` で、履歴・表示・ヘルプ・各サイドバーのトグル・両サイドバーの開閉スイッチの 5 つ。正本は `controllers/ui/menu/Toolbar/toolbarSections.ts`）。並びにはホストも守ることを想定した規則があり、正本は `toolbarSections.ts` に 1 か所だけ書いてある。そのひとつとして、図形のプリセットはこのバーではなく**ステンシルバー**（`stencilBar`）に置く。クロームには 2 つの形があり、パネルから導くのではなくそれ自体を reducer state（`isChromeExpanded`）として持つ。全幅のバーは展開した形のもので、サイドバーが開いているかどうかは問わない。畳んだ形ではビューポートの上の両隅に浮かぶ 2 つのピルになる。各セクションは全幅のバーと同じ側に入り、`collapsedAlign` があればそれに従う（`ToolbarSection` 参照。並べるのは `arrangeToolbarPills`）。Canvas は全幅のバーを本体の行の上に、ピルをステンシルバーと同じくビューポートの中に置くので、畳むとバーの行がキャンバスに返る。そのキャンバスに無いプリセット・カテゴリ・コマンドを名指しした項目は黙って落ち、それで宙に浮いた区切り線も一緒に落ちる。バー全体の先頭か末尾に来てしまう区切り線と、隣のセクションの区切り線と並んでしまう区切り線も落ちる。ステンシルバー（`stencilBar`、`controllers/ui/menu/StencilBar/`）はビューポートの左端に縦一列で浮かび、左上ピルの下の帯（`TOOLBAR_PILL_BOTTOM`、`controllers/ui/menu/floatingBarLayout.ts`）の上下中央に置かれ、帯より高ければ中でスクロールする。ビューポートの要素の中に置くので、キャンバスを縮めずに上に重なる。いつ出るかは Canvas の `stencilBar` prop に書いてある。中身はピン留めしたプリセット（`presetIds`、既定は `DEFAULT_STENCIL_BAR_PRESET_IDS`。`resolveStencilBarPresets` がバーの `stencilPreset` 項目と同じ扱いで解決する）・区切り線・「その他の図形」ボタン。`show: false` で消える。プリセットは他と同じ `StencilLibraryItem` なので、`StencilLibraryItemHandler` がそのまま描画モード・配置・ドラッグを扱い、バー自体は独自の `menu` ターゲット（`stencil-bar`）で、`ToolbarHandler` が上のバーの空き部分と同じに受ける。「その他の図形」ボタンも独自のターゲット（`other-shapes-button`、`OtherShapesToggleHandler`）で、`isOtherShapesPopoverOpen` を切り替える。バーの右隣に帯の高さいっぱいで出るポップオーバー（`OtherShapesPopover`。`StencilBarDock` の中でバーの中ではなく後ろに置く）は、ライブラリのサイドバーの検索欄とセクション（サイドバーと共有する `StencilLibraryBody`）をヘッダ抜きで描き、独自の `menu` ターゲット（`other-shapes-popover`）として `StencilLibraryPanelHandler` がサイドバーと同じに受ける。そのため、そこで折りたたむと `stencilLibraryPanel.collapsedSectionIds` が動く。フラグは `stencilLibraryOpenCategory` と一緒に `closeStencilPopups`（`controllers/utils/uiState/`）で閉じるので、項目を使う・外を押す・クロームを展開する・テキスト編集を始める・doc の差し替え（`resetUiState`）で閉じる。Escape はポップオーバーだけを閉じ（`useCloseOtherShapesPopoverOnEscape`）、選択は残す。上のバーにプリセットを並べ続けるホスト（そのために `DEFAULT_TOOLBAR_TOOLS_SECTION` を残してある）はステンシルバーを消す。消さなければプリセットが 2 つずつ並ぶ。`stencilLibrary.sections` は**図形ライブラリのサイドバー**のセクションを決める。サイドバーはサイドバーの開閉スイッチ（または `DEFAULT_TOOLBAR_PER_SIDEBAR_TOGGLES_SECTION` にあるような `stencilLibraryToggle` 項目）でビューポートの左に開くパネルで、登録済みの全ステンシルをセクション分け・検索付きで並べる。どちらも同じ `StencilCategory` を取り、`presetIds` をレジストリに解決して、解決できない id と空になったセクションを落とす。セクションを宣言しないホストには `createDefaultStencilLibraryCategory` が作る既定のライブラリが付く。登録済みのプリセットを登録順に先頭から一定数だけ並べ（アイコンセットは数千を登録し、パネルは並べたものを全て描くため）、残りは全プリセットに届く `search` で引く 1 セクションだけのもので、ライブラリは常にあり、クロームのどこも宣言の有無で振る舞いを変えない。パネルの開閉と折りたたみ状態は reducer state（`stencilLibraryPanel` (`isOpen` / `collapsedSectionIds`)）で、ツールバーからは `toggleSidebars` / `toggleStencilLibrary` コマンド、パネル自身のセクションヘッダと閉じるボタンからは `StencilLibraryPanelHandler` が動かす。畳めるのは `toggleSidebars` だけ。`isChromeExpanded`（スイッチの押下表示でもある）を反転し、各パネルの `isOpen` はそのまま残すので、もう一度展開するとユーザーが開いたままにしていたパネルが戻る（どちらも閉じていたなら両方開く）。パネルが描かれるのは展開中かつ開いているときだけ（`isStencilLibraryPanelShown` / `isPropertyPanelShown`）。端ごとのトグルとパネルの閉じるボタンは自分の `isOpen` だけを動かし、形には触らないので、展開中に両方閉じれば全幅のバーだけが残る。畳んでいる間に端ごとのトグルを押すと（ホストのピルにそれがある場合）、そのパネルだけを開いて展開する。それ以外に 2 つの形で違うもの（バーの形・ステンシルバー・フローティングの ObjectMenu）は、すべて `isChromeExpanded` と、プレビューについては `previewOwner` だけを読む。プレビューはどちらの形にも重なる第 3 の形（`previewOwner`、`controllers/utils/uiState/previewState.ts`）で、ドラッグでパン、ホイールでズーム、リンクのクリックでリンクが開くだけになる。クロームは全て隠れ（どちらの形のバーも・ステンシルバー・両サイドバー・ObjectMenu・コンテキストメニューも）、描くのは右上の出口（`PreviewExitButton`、`controllers/ui/menu/PreviewExitButton/`。独自の `menu` ターゲット `preview-exit` で、`ToolbarHandler` が受ける）だけで、これを押すか Escape（`useExitPreviewOnEscape`）で抜ける。出口は普段は薄いアイコンだけで、ポインタが乗るかキーボードフォーカスが当たると浮かぶバーと同じピルの見た目になる。Canvas はツールバーの代わりにこれを置き、置くのはツールバーを出していて（`toolbar.show`）、その sections に `previewToggle` 項目があるときだけ（`isPreviewToggleInBar`）。ツールバーからはこの項目で入る（`togglePreview` コマンド。`DEFAULT_TOOLBAR_VIEW_SECTION` が zoom to fit の後ろに持つ）。ホストは代わりに `viewOnly` prop でプレビューに留め、そのときは何も描かない。抜けられるのはホストだけだから。prop は最初の描画から state に入っている（`createInitialControllerState`）ので、付けてマウントしたキャンバスはクロームを一度も見せない。途中で変えてもよく、Canvas はジェスチャー認識器をリセットしてから `SET_HOST_VIEW_ONLY` で追う。入るときはトグルで入っていたプレビューも上書きし、開いているテキスト編集は確定し、ドラッグは取り消す。抜けるときは、先にトグルで入っていたプレビューへではなく編集へ戻る。付いている間は `togglePreview` を実行できない。入っても抜けても `isChromeExpanded` と両パネルには触らない。何を描くかを決めるヘルパー（`isFullWidthToolbarShown`・`isStencilBarShown`・`isStencilLibraryPanelShown`・`isPropertyPanelShown`）がプレビューも読むので、抜ければ形とパネルが元どおりに戻る。永続化はしない（`initialConfig.sidebars` にも `onSidebarsChange` にも載らない）。両パネルの幅は `SIDE_PANEL_WIDTH`、内側の余白は `SIDE_PANEL_INSET`（`controllers/ui/menu/sidePanelLayout.ts`）。常設のクロームなので、両パネルも形も `resetUiState` の対象外で、doc を差し替えてもユーザーが残した姿を保つ。パネルは描かれている間だけマウントされ、ビューポートから自分の幅ぶんの場所を取る（オーバーレイでもスライドでもない）。その場所を取るぶんビューポートの左端が動き、放っておくと絵が画面上を一緒に流れてしまうので、`useContainerResize` が移動量を `CONTAINER_RESIZE` の `leftEdgeShift` として渡し、reducer がそのときのズームで `minX` から差し引く。絵は画面に留まったままで、パネルは左の帯を覆ったり戻したりするだけになる。この補正はカメラそのものに乗るので、`onViewportChange`（および `ref.viewport`）が返すカメラはパネルを開いている間その補正を含む。そのカメラを保存したホストが、次回マウント時にパネルを閉じた状態で復元すると、絵はパネル幅 ÷ ズームぶん横にずれて見える。ツールバーの行も同じやり方で `minY` に補正する。全幅のバーが出ている間に受け取ったカメラを、バーを畳んだ状態で戻すと、絵はその行の高さをズームで割ったぶん上にずれる（逆も同じ）。クローム自身も同じ流儀で復元できる。`initialConfig.sidebars` が形（`isExpanded`。省くと畳んだ形）・左右の開閉・各パネルの折りたたみをマウント時に流し込み、`onSidebarsChange` がユーザーの操作をそのまま返す。カメラと一緒に保存して一緒に戻せば、パネルはカメラが前提にしている姿で開き直る。流し込んだ値は最初の描画から reducer state にあるので、最初の計測が復元後のバーとパネルを見ており、復元でカメラは動かない。

ホストに任せないものが 1 つだけある。開いた `canvas` オブジェクトから戻る手段である。その画面では、`closeCanvas` 項目がホストのセクションにあればその位置に出る（`DEFAULT_TOOLBAR_HISTORY_SECTION` の undo の前に入っている）。どのセクションにも無ければ `resolveToolbarSections` がそれだけのセクションを先頭に足す。ツールバーが無いとき（`toolbar.show: false`）は `CloseCanvasButton` が左上の角に浮く。ファイル自身の画面では、この項目は描かない。

**プロパティサイドバー**は、これと同じ仕組みを反対側の端に置いたもの。ホストが宣言するのはツールバーの操作部の置き場所だけで（既定では `DEFAULT_TOOLBAR_SIDEBARS_SECTION` の `sidebarsToggle` 項目で、前回開いていたサイドバーとともにクロームを展開する（初回は両方）。その隣の `DEFAULT_TOOLBAR_PER_SIDEBAR_TOGGLES_SECTION` の `propertyPanelToggle` 項目なら単独で開き、こちらはクロームを畳んでいる間は隠れる。このトグルだけを持つ `DEFAULT_TOOLBAR_PROPERTIES_SECTION` もある）、パネルは閉じた状態から始まる。開閉とセクションの折りたたみ状態は reducer state（`propertyPanel` (`isOpen` / `collapsedSectionIds`)）で、両方のスイッチからは `toggleSidebars` コマンドが、自分のトグルからも、パネル自身の閉じるボタンからも（`PropertyPanelHandler` 経由）`togglePropertyPanel` コマンドが動かす。リンクの欄を出す `editLink` コマンドも、クロームを展開している間は、パネルと欄のあるセクションを開く。フローティングの ObjectMenu からは開けない。ObjectMenu はクロームを畳んでいる間だけ出るので、そこから開くと小さな文脈ボタン 1 つでツールバー全体が展開した形に切り替わってしまう。図形ライブラリと同じく `resetUiState` の対象外で、描かれている間だけマウントされ、ビューポートから自分の幅ぶんの場所を取る。クロームを展開している間は、プロパティサイドバーが開いていてもいなくてもフローティングの ObjectMenu を描かない。サイドバーはボタン 1 つで開け、ObjectMenu の内容を全て持つ。パネル内の部品は `data-action` しか持たないので、パネル内の押下はすべて `PropertyPanelHandler` に届き、`set:` / `slider:` のアクションは `ObjectMenuHandler` と同じ `applyStyleAction` で書き込む。ただし右端にあるためビューポートの動く端は**右**だけで、パネル自身のぶんには補正すべきものが無い。ただ、クロームを展開すると全幅のツールバーの行がビューポートの上に戻り、上端が動く。`useContainerResize` はそれを `topEdgeShift` として渡し、reducer が同じやり方で `minY` から差し引く。いずれも描画前の再計測が要るので、フックの `layoutKey` は各パネルが描かれているかと全幅のツールバーが描かれているかをまとめて持つ。中身が型ごとに決まるのは ObjectMenu と同じで、`PropertyPanelRegistry` が型別のセクションを持ち（`propertyPanel` の宣言か、`createDefaultPropertyPanel` による `features` からの導出）、選択に出るのは選択中の全型が共通して持つものだけになる（`getMenuSections` と共有の `mergeSectionsByKey`。行単位まで突き合わせる）。コネクターだけは、コア型のなかで唯一セクションを導出せず手で宣言する。「線」セクションの末尾に経路の行（直角 / 直角（角丸） / 直線 / 直線（角丸） / 曲線。自己ループには直角系の 2 つだけ。ObjectMenu の RoutingMenu のサイドバー版で、選択肢を共有する）と、経路をエンジンに返すボタン（`resetConnectorRoute`。手で置いた頂点が無い間は隠さず disabled）が付き、ラベルのセクションは 3 つになる。「テキスト」が文字（`features.text` から導出されるもの）、「ラベル」が面、「ラベルの枠線」が枠線で、図形の「テキスト」と「枠線」が別れているのと同じ分け方（1 つにまとめると「幅」「色」の行がどちらのものか読めない）。3 つとも `isShown` を持ち、ラベルに文字があるときだけ出る（全ての行が何も描かない状態で見出しだけが残るのを防ぐため）。何も選択していない間は、型別のセクションの代わりに文書自身の設定（名前と説明の `meta`・`background`・表示の宣言 `view`）を編集する「キャンバス」セクションを出す。文字・色・余白の欄は `DOCUMENT_PROPERTY_UPDATE` で reducer に届き、表示モードのボタンは `doc:` アクションを `PropertyPanelHandler` へ押し込み、同じ `applyDocumentProperty` を通る。選択があるときは、型に属さないセクションを型別セクションの後ろにパネル自身が足す。コネクターやプラグインの型も宣言なしでこれを得る。「重なり・整列・グループ」は重なり順のコマンドをテキストボタンで並べたもので、その後ろに整列の行（`alignLeft` / `alignHorizontalCenter` / `alignRight` / `alignTop` / `alignVerticalCenter` / `alignBottom`）と等間隔の行（`distributeHorizontally` / `distributeVertically`）をアイコンボタンで並べる（ツールチップはコマンドのラベル。選択が 2 個未満（等間隔は 3 個未満）なら隠さず disabled になり、判定は id を数えるだけで何も計測しない。ホストの `commands` が行のコマンドを全て外せば、その行は出ない）。その後ろに ObjectMenu と同じ条件でグループ化 / グループ解除のボタンが付く（出すかどうかは `isGroupingOffered`、どちらを実行するかは `resolveGroupingCommandId` で、両方の面が同じ関数を使う。パネルを絞り込む部分が選ばれている間は、ObjectMenu と同じくボタンを外す）。セクションは `isArrangeableSelection`（4 つのコマンド自身の実行可否と同じ判定）が真のとき、またはグループ化のボタンが出るときに出る。グループ化は親をまたいで効くが重ね順は効かないので、そのときの重ね順のボタンは disabled になる（`isArrangeSectionShown`）。その後ろに「自動で整える」が付く。何も選択していない間も「キャンバス」の後ろに出て、どちらも同じセクション id なので折りたたみ状態は両方で共有される。中身は自動整列の行（`layoutTopToBottom` / `layoutLeftToRight` のボタン）と、`routeConnectors` の行。何も選択していない間は、自動整列は線で繋がった部分ごとに整列し、`routeConnectors` は図形を動かさずに全ての線を引き直す（図形どうしを結ぶ線が無ければ隠さず disabled）。選択があるときは、自動整列は選択（選んだコンテナ図形はその中身も）を 1 つのグラフとして整列する。選択がコネクター以外 2 個以上か、グループかコンテナ図形 1 個でなければ disabled になる（ドラッグ中も毎フレーム問われるので何も計測しない判定で、実行して整列するものが無ければ何も変えない）。`routeConnectors` は doc-op の `ids` と同じ読みで選択が指すもの（選んだコネクター、または選んだ図形どうしを結ぶコネクター。グループとコンテナ図形はその図形を指す）を引き直す。disabled の判定は同じく何も計測しない。ホストの `commands` からコマンドを外すと、そのボタンや行は出ない。3 つとも外せばセクションごと出ない（`isTidyUpSectionShown`）。「メタ情報」は選択が 1 個のオブジェクト（またはコネクター）を指すとき（`isMetaSectionShown`）だけ出て、そのオブジェクトの `meta.name` / `meta.description` を編集する。ホストが `onOpenReference` を渡していてオブジェクトに `meta.reference` があれば「参照を開く」ボタンも載る。ObjectMenu の項目と同じく、ジェスチャーから外した React の `onClick` でホストを呼ぶ。書き込みは `META_PROPERTY_UPDATE` で、STYLE / TRANSFORM / DOCUMENT と並ぶプロパティ経路の 1 つ。描画に関わらない値なので再計測は要らず、グループを選んでいればグループ自身の meta を書き、子には及ばない。

### canvas 単位のレジストリ（`CanvasConfig`）

これらのレジストリは**モジュールシングルトンではない**。各 `<Canvas>` インスタンスが自前の**バンドル**（`CanvasRegistries`＝各レジストリクラスのインスタンス一式）を持ち、`controllers/registries/createCanvasRegistries(config?)` が生成する。これにより、同一ページ上の2つの canvas を異なる object type / command セットで動かせる（プラグイン的拡張・機能制限）。`config` 未指定時は共有のフルデフォルト（`defaultCanvasRegistries`）を再利用する。

```ts
<Canvas initialConfig={{ objectTypes: ["rect", "ellipse"], commands: ["undo", "redo"] }} />
```

`initialConfig` は **mount 時に一度だけ**読まれる。capability セットは canvas の identity の一部なので、以降の `initialConfig` 変更は無視される。実行時に再構成したい場合は React の `key` を変えて remount する。

バンドルは2経路で消費者に届く（#165・Option B）:

- **React ツリー**（コンポーネント／フック）→ `CanvasRegistriesContext` ＋ `useCanvasRegistries()`。描画層は制御層のバンドル型を import できないため、描画層が読むレジストリは rendering 層の Context（`ObjectComponentRegistryContext` など。まとめて供給するのが `RenderingRegistriesProvider`）で配る。
- **純粋な reducer/handler/util ツリー**（React context を読めない）→ バンドルは `CanvasControllerState` には**載せない**（データではなく依存だから）。`createCanvasReducer(registries)` がクロージャで捕捉し、各 handler/command に明示的な `registries` 引数として渡す（`handleGesture(state, gesture, registries)`、`command.execute(state, registries)` など）。`state` を持たない leaf util は該当 sub-registry を引数で受ける。

`createCanvasRegistries` は空のレジストリ群を作り、`initialize*`（`initializeGestureHandlerRegistry` / `initializeCommands` など）と型ごとの `applyObjectDefinition` で**そのバンドル**を埋める（object type は既定で全部、または `config` の部分集合。`config.plugins` の型も同じ `applyObjectDefinition` で足す。順序は `createCanvasRegistries` の JSDoc 参照）。唯一の例外は doc バリデータのレジストリで、これは `@jiscribe/doc` に閉じ、`createCanvasParser` が渡された定義集合からパーサーごとに構築する：入力境界のパース時検証でのみ使われ（`<Canvas>` 生成前）、ヘッドレスパッケージが UI 依存を引き込まないようにするため → [データモデル](./03-data-model-and-persistence.ja.md)。

> **意味論の注意**: `config.objectTypes` で型を絞った場合、無効にした型のオブジェクトはキャンバスが知らない型と同じに扱う。`canvasToState` はそれを不透明オブジェクトとして脇に保持し（描画されず、選択もできない）、`canvasToDoc` が元の位置へそのまま書き戻す（[データモデルと永続化](./03-data-model-and-persistence.ja.md) 参照）。既定 config（全型）は後方互換。

> **`CanvasMapper` について**: `CanvasDoc ↔ CanvasState` の全体変換は形状ごとの Mapper を多態的に呼ぶ必要があるため、`states/canvas/CanvasMapper.ts` はグローバル参照ではなく、要るレジストリを 1 つずつ引数で受け取る（`ObjectMapperRegistry` など。シグネチャは `CanvasMapper.ts` 参照）。呼び出し側が canvas 自身のバンドル（純粋ツリーに通されるもの、例: `createInitialControllerState`）から該当するもの（`registries.objectMapper` など）を渡す。受け取るのはどれも `states/registry/` にある states 層自身のレジストリなので、レイヤーをまたぐ例外ではない。

## 依存関係グラフ

Jiscribe 版（レイヤーを枠で表現した見やすい図）は [02-architecture.jis.json](./02-architecture.jis.json) を参照。
どちらも主なフォルダと主な依存だけを描く（網羅ではない）。実線は値の参照、破線は型のみの参照。

```mermaid
graph TD
    subgraph Controllers["制御層 (controllers)"]
        Gestures["gestures/handlers (+ registry/)"]
        Behaviors["behaviors（ObjectBehavior 実装）"]
        Commands["commands (+ CommandRegistry)"]
        Reducer["reducer"]
        UI["ui"]
        CtrlUtils["utils"]
        Registries["registries（applyObjectDefinition が定義を各レジストリへ配線）"]
    end
    subgraph Rendering["描画層 (rendering)"]
        RenderingComponents["React Components"]
        RenderingUtils["純ロジック（コネクタ端点解決・直交ルーティングなど）"]
        RenderingRegistryTypes["registry 契約（component / outline など）"]
    end
    subgraph States["データ層"]
        StatesTypes["states/（State 型 + Mapper + states 層のレジストリ）"]
        DocPackage["@jiscribe/doc（Doc 型 + 検証 + パース・doc 操作など）"]
    end
    subgraph Plugin["拡張シーム (plugin)"]
        PluginVocab["ObjectTypeDefinition&lt;TDoc,TState&gt; / defineObject / CanvasPlugin"]
    end

    RenderingComponents --> StatesTypes
    RenderingUtils -.-> StatesTypes
    Gestures --> StatesTypes
    Behaviors -.-> StatesTypes
    Commands --> StatesTypes
    Reducer --> StatesTypes
    UI --> StatesTypes
    CtrlUtils --> StatesTypes
    Registries --> StatesTypes
    Gestures --> RenderingUtils
    CtrlUtils --> RenderingUtils
    UI --> RenderingUtils
    UI --> RenderingComponents
    UI --> RenderingRegistryTypes
    Registries --> RenderingComponents
    Registries --> RenderingRegistryTypes
    StatesTypes --> DocPackage

    %% plugin は全レイヤーの型契約を集約し、registries がそれを消費する。
    %% Registries -> Plugin と Plugin -> Gestures/UI で controllers <-> plugin になる。
    Registries --> Plugin
    Plugin -.-> Gestures
    Plugin -.-> UI
    Plugin -.-> RenderingRegistryTypes
    Plugin -.-> StatesTypes
    Plugin --> DocPackage
```

`@jiscribe/doc` の型・定数（`EndpointRef` / `AUTO_COLOR` など）と `foundation/`（`theme` トークン・文言）への直接参照はほぼ全域から存在するため、図では省略している。

**`plugin`（拡張シーム）について**: `plugin/` には形状/プラグイン作者が書く宣言的語彙 — `ObjectTypeDefinition<TDoc, TState>`、`defineObject`、`CanvasPlugin` — を置く。1つの定義が**全レイヤーの型契約を集約する**（states の mapper/state、`@jiscribe/doc` の doc/features/factory、`gestures/registry` の `ObjectBehaviorEntry`、`ui` の menu/controls/`Stencil`、rendering の部分種別（テキストスロットの置き場所を含む）と component/outline 契約など）ため、`plugin` はこのパッケージの3レイヤーと doc パッケージのすべてに依存する。逆に `controllers/registries` は、組み込み定義の構築（`defineObject`）と適用（`applyObjectDefinition` → 各レジストリ）のために `plugin` に依存する。`ui` のプロパティパネル導出（`derivePropertyPanel`）も `plugin` の判定関数を値で使う。サブグラフ単位で見ると **`controllers ⇄ plugin` の相互参照**であり、上図の矢印は Controllers の境界を双方向に横切っている。

これは意図的に、具象的な import 循環には**なっていない**: `plugin` から canvas の他レイヤーへの import はすべて型のみで、その先のモジュールが `plugin` を import し返すことはない。`plugin` を値で使うのは `registries/applyObjectDefinition` や `ui` の `derivePropertyPanel` など別のファイルで、`plugin` が型を取りに行くモジュールからは import されない。そのため madge `dep:check` はフォルダ同士が相互参照していても green のまま。`applyObjectDefinition`（実行時の配線）を `plugin` ではなく `registries` に置いていることがこれを保っている。

依存の向きは lint でも検査している。ESLint（`eslint.config.js`）が `rendering` から `controllers` への値 import と、controllers 内で下の層から上の層への値 import（層の順は `CONTROLLER_LAYERS`）を弾き、`controllers/page` にはさらに専用の境界を課す（[文章の文書](./14-page-documents.ja.md)）。madge `dep:check` が循環を弾く → [テスト](./09-testing.ja.md)。

## 新しい形状の追加手順

コアに型を足す手順。Registry パターンにより、次の手順で完結する（プラグインとして図形を足すなら [プラグインの作り方](./13-authoring-plugins.ja.md)）。

1. **Doc**: `@jiscribe/doc` の `model/objects/primitives/<Shape>Doc.ts`。`validate<Shape>Doc.ts` と `<Shape>ObjectFactory.ts` は `definitions/builtin/<shape>/`。コア型の一覧（`model/objects/types/ObjectType.ts` の `ObjectTypes`）にも足す
2. **State**: `states/objects/primitives/<shape>/<Shape>State.ts`
3. **Mapper**: `states/objects/primitives/<shape>/<Shape>Mapper.ts`（Doc ↔ State）
4. **Behavior**: 枠（Frame）で表せる型は `behaviors/base/FrameController.ts` の `createFrameBehavior` を、頂点ベースの型（形状が `points`）は `behaviors/base/PolyController.ts` の `createPolyBehavior` を使う。どちらにも当てはまらない型だけ `controllers/behaviors/primitives/<Shape>Controller.ts`（`ObjectBehaviorEntry` を満たす）を書く
5. **Component**: `rendering/objects/primitives/<Shape>/<Shape>.tsx`
6. **登録**: 定義は headless 側と UI 側の 2 段で、UI 側が headless 側を取り込む。
   - `@jiscribe/doc` の `definitions/builtin/builtinObjectDocDefinitions.ts` — headless 側の定義（Doc バリデータ・features・factory など）。`createCanvasParser` / `createDocOps` が既定で使う定義集合はここから作られる
   - `controllers/registries/applyObjectDefinition.ts` の `BUILTIN_OBJECT_DEFINITIONS` — 上の定義を spread し（`...builtinObjectDocDefinitions.<shape>`）、Mapper / Component / behavior / State バリデータなど UI 側を足す。spread せずに UI 側だけに書くと、UI では動くのにパーサーが未知の型として扱い、検証しないまま素通しにする
7. **AI 向けスキーマ**: [`packages/doc-schema/README.md`](../../doc-schema/README.md) の「図形を追加するとき」に従って、スキーマと AI 向けドキュメントを再生成する

既存ロジックの分岐を増やさず、登録だけで形状横断処理（変形・スナップ・描画）に乗る。

## 設計上の禁止事項

- ❌ `states → controllers`（状態定義がロジックに依存してはいけない）
- ❌ `@jiscribe/doc → states`（永続化型がランタイム型に依存してはいけない。パッケージ依存は canvas → doc の一方向）
- ❌ `rendering → controllers`（描画層は制御層の下。上位の制御ロジックに依存してはいけない）
- ❌ Mapper での再帰処理（Mapper は自身のプロパティのみ変換。子要素の変換は `CanvasMapper` が一元管理）
- ❌ EventHandler での形状判定（`if (type === "rect")` を避け、Registry 経由で解決）
