> 🌐 English version: [04-gesture-system.md](./04-gesture-system.md)

# ジェスチャシステム

ポインタ／ホイールイベントを高レベルなジェスチャーに変換し、適切なハンドラへ振り分けるしくみ。
ジェスチャーが起こした状態変化がどう反映されるかは [状態更新フロー](./06-state-update-flow.ja.md) を参照。

## GestureRecognizer：pointer から gesture を認識

生の pointer イベントはキャンバスのルート要素（`CanvasRoot`）で、wheel イベントはその配下の
ビューポート要素（`Viewport`）で受け取り（`controllers/Canvas.tsx`）、
`GestureRecognizer`（`controllers/gestures/recognizer/`）が `Gesture` に変換する。

ビューポートの外の wheel はジェスチャーにならないが、Ctrl 押下のものだけはルートで
打ち消す（`useBlockBrowserZoom`）。ツールバーやサイドバーの上では、そのままだと
ブラウザがページ全体をズームしてしまうため。トラックパッドのピンチも同じイベントで届く。

ジェスチャーの種類の正本は `GestureType`（`controllers/gestures/recognizer/GestureRecognizerTypes.ts`）。
押下・ドラッグの開始／途中／終了・click / doubleClick のほか、wheel・pinch・longPress・慣性スクロールなどがある。

`Gesture` は SVG 座標とクライアント座標の両方（`start` / `last` / `delta`）、修飾キー
（`mods`）、ホバー要素（`getHovered()`：遅延評価＋メモ化のヒットテスト）、`targetId` / `targetKind`、
`inputValue`（`native-pointer` 要素の値）などを載せる。

ポイント:

- **click / doubleClick は排他**: pointerup ごとに `click` か `doubleClick` のどちらか一方だけが出る。
  前回の click から `DOUBLE_CLICK_THRESHOLD`（300ms）以内かつ画面上の距離しきい値以内で、両方が主ボタンなら
  2 回目は `doubleClick` になる（`controllers/gestures/recognizer/utils/isDoubleClick.ts`）。
  **ターゲットは比較しない**（OS／ブラウザの慣行どおり時間と位置だけで判定する）。1 回目のクリックで現れた
  コントロールを 2 回目で押しても組になり、`doubleClick` の対象は 2 回目のクリックの要素で、組の意味は
  それを受けたハンドラが決める。`doubleClick` を出すと前回の記録を捨てるので、3 回目は再び `click` になる
  （連打すると `click` と `doubleClick` が交互に出る）。「シングル＝選択 /
  ダブル＝テキスト編集」のように**意味を変えたい**ケースのための意図的な設計で、
  オブジェクト／テキスト系ハンドラはこれに依存している（DOM 標準の加算式に変えると回帰リスクが大きい）。
- **RAF バッチ**: 高頻度な pointermove は `requestAnimationFrame` でまとめて 1 つの `drag` に集約し、
  毎フレーム以上の状態更新が走らないようにする（[設計思想](./01-design-philosophy.ja.md) の性能優先）。
  1 フレーム分のジェスチャー（イベントのバッチ、または慣性スクロールの 1 フレーム）は `flushSync` の中で
  dispatch する（recognizer の `wrapFrameDispatch`）。これでそのフレームの描画前にコミットされ、1 フレーム遅れない。
  ただし予算を超えるフレームが続いたら（重い文書）コミットを React のスケジューラへ戻し、1 フレームの遅れと
  引き換えにフレームレートを保つ。その間も一定フレームごとに同期コミットを試して収まれば戻り、フレームが閾値より
  長く途切れたときも同期コミットへ戻る（閾値は `createAdaptiveFrameCommit` の定数）。
- **2本指ピンチ（タッチ）**: 1本目のタッチがドラッグ確定する前に2本目の pointerdown が来ると、
  保留中の press を破棄してピンチモードに入る。`pinch` は `zoomScale`（指間距離比）と
  `scrollDelta`（中点移動）を載せ、1フレーム1発火に集約される（`settleBatch`）。
  キャンバスのパンドラッグ中は2本目で `dragEnd` を発火してパンを閉じ、ピンチへ移行する。
  図形ドラッグ中・シェイプ描画中およびマウス／ペンでは追加の pointerdown を単に無視する
  （パーム耐性、issue #25）。
- **タッチの長押し**: ドラッグ許容量内で `LONG_PRESS_DURATION_MS`（500ms）保持すると `longPress` が
  発火し、ジェスチャーを消費する（離しても click は出ない）。着地点を問わず CanvasEventHandler に
  ルーティングされ（per-target ハンドラは中/右ボタン同様 `isPerTargetInteraction` で拒否）、
  右クリック相当としてコンテキストメニューを開く。どちらも開く前に着地した図形
  （またはコネクター）を選択する。判定は左クリックと同じ `determineClickSelection` なので、
  メニューは指した対象に効く。既に選択に含まれる対象なら選択はそのまま保たれ、
  背景では何も変わらない（`selectContextMenuTarget`）。
- **慣性スクロール**: 中／右ボタンのパンを動かしたまま離すと、view が滑り続ける。recognizer は
  生のポインタ座標を `enqueue` で記録し（`feed` は1フレーム1移動しか見ないのでフリックの計測には粗い）、
  `FLING_VELOCITY_WINDOW_MS` 分の区間から離した瞬間の速度を求め（`calcFlingVelocity`）、
  専用の RAF で毎フレーム `inertialScroll` を発火する。速度は指数減衰し、`FLING_STOP_SPEED` を
  下回ったら停止。どのドラッグが滑るかは利用側の知識として `shouldFlingFromDrag`
  （中／右ボタン）で注入する（`shouldPinchFromDrag` と同じ分担）。離す前に静止していた場合
  （`FLING_RELEASE_IDLE_MS`）はその場で止まり、新しい pointerdown やホイールは滑走を即座に打ち切る。
  どの止まり方でも最後に `inertialScrollEnd` が1回だけ出る（出口はすべて `stopFling` を通る）。
  最終フレームは他のフレームと見分けが付かないので、終了を state に伝えるのはこのジェスチャーの役目。
  `handleGesture` が滑走中は `inertialScrolling` を立て、ここで倒す。これにより ObjectMenu は
  `dragEnd` で復活して選択図形と一緒に飛んでいくことなく、停止まで隠れたままになる。
- **タッチのパン**: `Gesture` は `pointerType` を持ち、CanvasEventHandler がタッチの1本指
  背景ドラッグをエリア選択ではなくビューポートのパン（GrabScroll パス）へルーティングする。
  タッチでのエリア選択は当面利用不可。またタッチでは背景の選択解除を `pressed` でなく
  タップ確定（`click`）まで遅延し、per-target ハンドラもタッチの press ではテキスト編集の
  コミットを同様に遅延する（`commitTextEditUnlessTouchPress`）。このためパンやピンチでは
  選択・開いたメニュー・編集中テキストが保持される（ピンチの指がオブジェクトや
  コントロールに乗っても同じ）。

## ハンドラ構成：canvas / controls / menu / objects

`handleGesture`（`controllers/gestures/handlers/handleGesture.ts`）がルーター。
`Gesture` を `CanvasEvent` に変換し（`wheel` は `ctrl` の有無で `zoom` / `scroll` に分岐、
`inertialScroll` は常に `scroll`、`pinch` は `zoom` → `scroll` の順に分解、
`inertialScrollEnd` は状態遷移として消費しどこにも渡さない）、
`gestureHandlerRegistry` 経由で対象ハンドラへ渡す。各ハンドラは `targetKind` で
自分が処理すべきイベントかを判定する。registry には `targetKind` ごとに 1 ハンドラだけを
登録する（`controllers/registries/initializeGestureHandlerRegistry.ts`）。さらに細かい分岐（`targetId` / `data-action` / `data-part` / イベント種）が要る kind では、
そのハンドラがルーターになり、同じフォルダ内のサブハンドラへ委譲する。

| ハンドラ群  | 対象                                                                                                | 主なファイル                                                                                                                                                                                                                                                                         |
| ----------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `canvas/`   | キャンバス全体（空白ドラッグ＝範囲選択、パン、ズーム）                                              | `CanvasEventHandler.ts`                                                                                                                                                                                                                                                              |
| `controls/` | 変形コントロール（リサイズ・回転・頂点・接続）                                                      | `ControlEventHandler.ts`（ルーター。ストラテジの並びは `initializeGestureHandlerRegistry.ts`）, `transform/`, `vertex/`, `connection/`                                                                                                                                               |
| `menu/`     | メニュー系 UI（ツールバー・コンテキストメニュー・ObjectMenu・プロパティパネル・図形ライブラリなど） | `MenuEventHandler.ts`（ルーター。サブハンドラの正本は同ファイルの `MENU_HANDLERS`。`StencilLibraryItemHandler.ts` は自分のドラッグのフレームを同ファイルの `STENCIL_DRAG_HANDLERS` へさらに振り分ける）, `ToolbarHandler.ts`, `ObjectMenuHandler.ts`, `PropertyPanelHandler.ts` ほか |
| `objects/`  | 図形・コネクター本体（移動・選択・テキスト編集起動・ラベル移動・線分移動）                          | `ObjectEventHandler.ts`, `ConnectorEventHandler.ts`（ルーター。サブハンドラの正本は同ファイルの `OBJECT_HANDLERS` / `CONNECTOR_HANDLERS`）, `ObjectClickHandler.ts`, `ConnectorClickHandler.ts` ほか                                                                                 |

`ObjectEventHandler` は振り分けだけを行い、自分で持つのは全サブハンドラに共通の前処理だけ。
開いているテキスト編集を確定し、`dragStart` ではドラッグで動かすものを決め
（`handlers/objects/utils/settleDragStartSelection.ts`）、続けて `beforeDragStart` を持つサブハンドラ全員にそれを呼ぶ。
ここまでがどの `supports` よりも前。`beforeDragStart` は、文書全体や選択に依存してドラッグの間に要るものを
ドラッグにつき 1 回だけ調べる場所で、結果は開始時スナップショットの `extras` に自分の鍵で入れる
（`controllers/utils/dragStartExtras.ts`）。`supports` は state を受け取るが読むだけで、毎フレーム呼ばれるので
文書全体も選択も走査しない。`beforeDragStart` を呼ぶのは、配下にそれを呼ぶルーターだけで、今は `ObjectEventHandler` と、`STENCIL_DRAG_HANDLERS` に対する `StencilLibraryItemHandler`。
`ObjectEventHandler` の配下のハンドラーの 1 つが押下・クリック・ダブルクリックを、別の 1 つがフローに関わる移動ドラッグのフレームを受ける。
どれも受けない移動ドラッグのイベントは既定の受け手 `ObjectMoveDragHandler` に渡す（配下のハンドラーには入っていない）。どのドラッグのハンドラーが受けるかは
フレームごとに決まる。どのフレームも開始時スナップショットとポインタから計算するので、途中で受け手が変わっても結果は同じ。
移動の計算（`handlers/objects/utils/moveDraggedSelection.ts`）と離したときの確定（`moveDragLifecycle.ts`）は共有で、
どちらもフローを知らない。

キャンバスが何の最中かは `CanvasControllerState`（`controllers/CanvasTypes.ts`）の 2 軸で持つ。
`mode`（`CanvasMode`）はドラッグをまたいで続くもので、`"normal"`・`"textEdit"`（開いている編集の下書き）・
`"draw"`（StencilLibrary から構えた描画ツール）のいずれか 1 つ。テキスト編集と描画待機は同時に立たない。
`drag`（`CanvasDrag`）はドラッグ 1 回分で、`handleGesture` が `dragStart` で開き `dragEnd` で `null` に戻す。
`drag.startSnapshot` は操作開始時の objects / keyPoints / snapCandidates 等で、ドラッグ中の計算はこれを基準にする。
ドラッグ単位のもの（スナップと軸ロックのガイド、端スクロールの可否、範囲選択の矩形、引き出し中のコネクター、
StencilLibrary から運ぶプリセット、描画中の範囲）もすべて `drag` に載るので、締めで `drag` を落とせば全部終わる。

2 軸をまたぐ規則が 1 つあり、型ではなく各ハンドラが守る: 図形に触れるドラッグは、開いているテキスト編集と
並走しない。キャンバスの内容を変えうるジェスチャーを扱うハンドラが、先に `commitTextEditIntoDragSnapshot` で編集を確定する。
どのハンドラがどのイベントで確定するかの一覧は、この関数の JSDoc が唯一の正本。`dragStart` での確定は
ドラッグの最初のフレームより前に入り、スナップショットは `handleGesture` がルーティング前に凍結していて
各フレームはそこから組み直されるので、確定したテキストはスナップショットにも書き込む。編集を残すドラッグ
（背景の 1 本指タッチによるパンと、StencilLibrary の項目以外のメニュー上のドラッグ）は、経路上のどのハンドラも
確定を呼ばないもの。編集を残したドラッグの間、reducer は doc に書き込むテキスト編集アクション
（確定する `END_TEXT_EDIT` と `STEP_TEXT_EDIT`）も拒む。今の経路では届かない防御的なガードで、
メニューのスライダーがドラッグ中に objects へ書いている未確定のプレビュー値を、そこで記録した履歴が
確定値として残してしまうのを防ぐ。描画ドラッグの間 `mode` は `"draw"` のままで、その `dragEnd` で解除される。

ジェスチャーの締めは `dragEnd` / `click` / `doubleClick`（`EVENT_CLOSE_OUT_TYPES`）で、いずれも COW の
objects ビューを平坦化し、`drag` を落とす。締めは `commitVersion` を進めない。進めるのは
doc を編集したハンドラ自身で、編集が完結するイベントで進める（`commitEdit`。[状態更新フロー](./06-state-update-flow.ja.md) 参照）。
ドラッグの書き手は自分の `dragEnd` で、click で完結する編集（スタイルのスウォッチ、click で置くステンシル）は
その click で進める。click が締めに含まれるのはそれ自体が 1 つのジェスチャーだからで、スウォッチが書き込む
COW ビューは履歴と永続化に届く前に平坦化される。

`drag.kind`（`DragKind`）はそのドラッグが何をしているかを表す。`handleGesture` が全ドラッグを
`"inert"` で開くので、`drag !== null` は常に「ドラッグ中」を意味する。ドラッグを受けたハンドラが自分の
`dragStart` で `claimDrag` を通して名付ける（例: 図形の移動ドラッグの `"move"`、`CanvasEventHandler` の
`"marquee"`。全種類は `DragKind`、種類ごとに持つものは `CanvasDragDetail`）。どのハンドラも
受けないドラッグは `"inert"` のまま。Escape で取り消した範囲選択も `"inert"` に落ち
（`CANCEL_DRAG`）、離すまでの残りのドラッグは何も選ばない。コントロール層は軸ごとに 1 つの prop を、読むものだけ受け取る。
`mode` からの `isTextEditing` と、`drag` を `"move"` / `"transform"` に絞った `selectionDragKind`
（`controllers/ui/utils/readSelectionDragKind.ts`）である。テキスト編集中は変形フレーム・接続アンカー・型固有のセレクションコントロールが隠れ、移動中は変形フレームを、
移動中と変形中は接続アンカー・頂点ハンドル・型固有のセレクションコントロールを隠す。
それらのコントロール自身のドラッグは別の kind なので隠れない。
ObjectMenu はドラッグの種類を問わず隠れるが、ObjectMenu のドロップダウンが開いている間
（`objectMenuOpenId !== null`）はスライダーを使えるようにドラッグ中でも隠さない
（`controllers/ui/menu/ObjectMenu/hooks/useObjectMenuPosition.ts`）。

移動ドラッグは親も変えうる。トップレベルの図形をフローへ入れる、フローの子をその中で並べ替える・外へ出す・別のフローへ移す。
`FlowDropDragHandler.beforeDragStart` が、ドラッグがフローについて何をするかを `FlowDragFacts`
（`controllers/utils/flowDrop.ts`）に 1 回だけまとめる。手前から順のフロー、フローに対して何をするか（`flowEffect`、`classifyFlowDragEffect`）、
フローの子を含むか、動かす図形が全部フローに積めるか。トップレベルの図形とフローの子からなる選択なら入れ出しできる
（`"drop"`。子はいくつのフローのものでもよい）。自分のフローを選んでいないフローの子を、フローやグループ内の図形と
一緒に選んでいると何も動かさない（`"blocked"`）。フローを自分の子と一緒に選んだときや、グループ内の図形はこれまでどおり動く（`"none"`）。
`FlowDropDragHandler` が受けるのは、フローの子を含むドラッグの全フレームと、`"drop"` のドラッグが Alt を押さずにフローの上にいるフレーム
（`resolveFlowDropTarget` と同じ `findFlowUnderPointer` で決めるので、フローの縁で両者が食い違わない）。残りは `ObjectMoveDragHandler` が受ける。
`"drop"` のフレームでは、生のポインタから入れ先を決める（軸ロックで図形が動かないフレームも含む。`resolveFlowDropTarget`）。
ポインタを箱に含む最も手前のフローで、Alt を押している間と、フローに置けない図形を動かしている間は入れ先なし。
位置は、残る子のうち中央がポインタより下にある最初の子の前。`drag.flowDrop` はこのハンドラーが受けたフレームだけが入れ先を載せ、
他のフレームには無い。`FlowDropIndicator` が入れ先のフローの枠と子の間の挿入線を描き、入れ先がある間はスナップを切る。
図形を抜き出した元のフローは、どちらのハンドラーが受けたフレームでも離すまで積み直さない（`reconcileFlowLayouts` が `FlowDragFacts` を読んで飛ばす）ので、
挿入線の下で列が動かない。`dragEnd` で `applyFlowDrop` が親を書く。
フローへは位置に、箱の上端、次に左端の順で入れる。フローの外へ出した子はトップレベルの最前面へ、
落とした位置のまま。トップレベルの図形をフローの外へ落とすのはただの移動。どの子も元の位置へ戻るドロップは開始時のスナップショットへ戻し、
履歴を積まない。親か順序が変わったときは、`settleTransition` が積み直し後の位置で選択枠を作り直す（`refitSelectionFrameAfterFlowDrop`）。

StencilLibrary からのドラッグも同じ規則でフローに入る。`StencilLibraryItemHandler` がドラッグを名付けた後、
`STENCIL_DRAG_HANDLERS` に `beforeDragStart` を呼び、`StencilFlowDropHandler` が `StencilFlowDropFacts`
（手前から順のフローと、プリセットが作る図形をフローが積めるか）を入れる。このハンドラーが受けるのは、
フローがあり図形が積めるときに、Alt を押さずにフローの上にいるフレーム。入れ先は `resolveFlowDropTarget` で決め、
ゴーストはポインタの位置のままでスナップしない。`drag.flowDrop` は移動ドラッグと同じく入れ先を載せる。
それ以外のフレームは自由に置いてスナップし、`drag.flowDrop` を消す。`dragEnd` で図形を作り
（`controllers/utils/addStencilObject.ts`）、`applyFlowDrop` が入れ先の位置に入れる。積むのは reducer の積み直し。
ライブラリの項目のクリックはフローに入れない。

滑走側の対になるのが `inertialScrolling` で、あえて別フィールドにしている。滑走中はポインタが下りて
おらずドラッグも開いていないため、`drag` に混ぜると `dragStart` / `dragEnd` で対になって開閉する
という性質が崩れる。読む側の例: ObjectMenu は直前のパンと同じように滑走中も隠れ、
`resolveInteractionStatus`（`controllers/handles/useInteractionHandle.ts`）は `isInertialScrolling` と
`isBusy` に反映する。別々の状態である以上、パン→滑走・滑走→次のパンの受け渡しにはどちらも false になる隙間が1フレーム
以上できる。そこでメニューの条件は `useLingeringFlag` を通し、隠すのは即時、戻すのはビューが
`REAPPEAR_DELAY_MS` 静止してからにしている。これが受け渡しでのちらつきを防いでいる。

## 連携属性 `data-gesture` / `data-kind` / `data-id` / `data-part` / `data-action`

キャンバス上の DOM 要素は `data-*` 属性でジェスチャーシステムと連携する。
テキスト編集中の入力面やメニュー内の入力欄など、**ブラウザ標準動作をそのまま使いたい要素**を
宣言的に扱うための規約。

### `data-gesture`

ジェスチャーとの関わり方を宣言する。**空白区切りのトークンリスト**を取り、各トークンは
`[data-gesture~="token"]` で**祖先方向に `closest` 探索**される。

| トークン              | 意味                                                                                                                              | 主な付与先                                                                                         |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `none`                | ジェスチャーの起点にしない。pointerdown を無視し、contextmenu もネイティブに任せる                                                | テキスト編集の入力面のラッパー、メニュー内の数値・カラー入力、コンテキストメニューの callback 項目 |
| `native-pointer`      | ジェスチャーには参加するが**ポインタキャプチャを行わない**。`inputValue` 収穫の対象にもなる                                       | スライダー（range input）                                                                          |
| `native-wheel`        | 要素がスクロール可能（`scrollHeight > clientHeight`）なら wheel をネイティブスクロールに任せる（Ctrl 押下時はズームのため対象外） | テキスト編集の入力面                                                                               |
| `native-wheel-always` | 要素の中の wheel は、スクロール可能かどうか・Ctrl 押下かどうかを問わずすべてブラウザに任せる（ビューポートの外のクロームと同じ）  | ステンシルバーの「その他の図形」ポップオーバー                                                     |

併用例: `data-gesture="none native-wheel"`（ジェスチャー対象外かつネイティブスクロール）。

読み取り箇所:

- `none` → `isGestureOptedOut`（`GestureRecognizer.getHandlers()` の onPointerDown、`Canvas.tsx` の handleContextMenu）
- `native-pointer` → `isNativePointerTarget`（キャプチャ抑止と `inputValue` 収穫の対象判定。pointerdown 時に一度だけ判定し `Pressed` に保持）
- `native-wheel` / `native-wheel-always` → `shouldUseNativeWheel`（`useCanvasWheel`）

判定ユーティリティはいずれも `findGestureElement(target, token)` を土台にし、
`controllers/gestures/recognizer/targeting/` に配置している。

### `data-kind` / `data-id` / `data-part` / `data-action`

ジェスチャーの**対象を識別する**属性。`getGestureTarget` が `closest("[data-kind]")` で最も近い要素を探し、
`{ kind, id, part, action }` を解決してイベントの `targetKind` / `targetId` / `targetPart` / `targetAction` に
載せる。`part` と `action` はそれぞれ、その要素**自身または配下**の最も近い `[data-part]` / `[data-action]`
から読む。これにより、ヒット領域を複数描く図形でも `[data-kind]` 要素は 1 つに保てる（1 オブジェクト =
1 つの `data-kind="object"` 要素。e2e の `captureObjects` がこの契約に依存している）。

各属性はそれぞれ 1 軸を担い、`kind`（粗）→ `action` 接頭辞または `part` の kind（細）の 2 段
ルーティングツリーを成す（issue #81）:

| 属性          | 意味                                        | 文法                                                                         |
| ------------- | ------------------------------------------- | ---------------------------------------------------------------------------- |
| `data-kind`   | **ドメイン** — registry のハンドラと 1:1    | ハンドラが `supports()` で名指す固定名（例: `object` / `canvas` / `menu`）   |
| `data-id`     | **識別子** — どのターゲットか               | 実体の UUID、またはシングルトン部品名。**パースしない（コロン禁止）**        |
| `data-part`   | **モデルの部分** — オブジェクトのどの部分か | `<kind>:<partId>`（`textSlot:{slotId}` / `vertex:{index}`）。無印 = 部分なし |
| `data-action` | **アクション** — 押すと何が始まるか         | `<subtype>[:<args...>]`。無印 = ターゲット本体そのもの                       |

原則:

- ルーティングは `kind` → ハンドラ、`action` 接頭辞（または `part` の kind）→ ストラテジ。`id` は lookup にだけ使い、決してパースしない
- 実体のサブタイプ（rect / connector / …）は DOM に書かず `objects[id].type` で解決する
- `data-part` が運ぶのは**モデルの部分の住所だけ**。`parsePartAddress` が読める文字列で、クリックが
  `selection.part` に変える。それ以外の自己申告——メニューのコマンド、リサイズハンドル、コネクターの
  セグメント帯——はすべて `data-action`。1 つの要素が持つのはどちらか片方まで
- `action`（args 含む）は「押すと何が始まるか」で要素を名指す（`set:fill:red` / `resize:topLeft` /
  `segment-move:0`）。その押下を超えたコマンド伝達チャネルではない
- `data-kind` はジェスチャーハンドラを持つ要素にだけ付ける。「インタラクティブだが
  ジェスチャー対象外」はハンドラ無しの kind ではなく `data-gesture="none"` で表現する
- `menu` kind の action 文法（`command:` などの接頭辞とその意味）の正本は
  `controllers/gestures/handlers/menu/utils/menuActions.ts` の 1 箇所。書く側は同ファイルの組み立て関数
  （`commandAction` など。プラグイン向けに `@jiscribe/canvas/unstable` からも公開）で文字列を
  組み、menu 系ハンドラは `parseMenuAction` で分解する。接頭辞をどこにも二度書かない

例: コネクターのラベルボックスは `data-kind="connector" data-id={connectorId}
data-part="textSlot:label"`。ほかの部品と同じ住所で、コネクターのハンドラと画像エクスポートにとってラベル
ボックスの目印もこれ（`isConnectorLabelPart`）。そのクリック（とそこからのドラッグ、右クリック）はラベルを、コネクターが持つ
唯一のスロット（`label`）の `"textSlot"` パートとして、箱自身の住所で選ぶ。ラベルの編集を開いても
ラベルが選ばれ、テキストを残して確定した後も選ばれたまま残る。線の左クリック・右クリックと、
セグメントを掴む操作は、コネクター自身の選択へ戻る。
ラベルがあるコネクターは、線ではなくラベルボックスのダブルクリックだけがラベル編集を開始する。
ラベルボックスのドラッグは経路上の移動（`text.label.position` / `text.label.offset`）になる。
`SNAP_THRESHOLD_PX` 以内なら `offset` は 0（線上）に、`position` は経路全体か各セグメントの中点に
吸着し、そのうえで図形の移動と同じく他オブジェクトへ整列する（整列は上の 2 つの吸着を崩さない軸だけ。
いずれも Ctrl 押下で解除）。
ラベルが無いときは線のダブルクリックがクリック点（経路へ射影し、`offset` だけを線上へ吸着した位置。
中点への吸着や整列は掛けない）にラベルを作る。確定するまでは `"textEdit"` モードの下書きが保持し、コネクターには書き込まない。
複数スロットを持つ図形は入れ子の形を使う: 例えば UML の `record`
（`plugins/uml-shapes/src/presentation/RecordBox.tsx`）の `<g data-kind="object">` は、その箱が持つ
区画ごとの矩形を包み、各区画にそのスロットの部品住所を `data-part` として付ける
（`data-part="textSlot:name"` / `data-part="textSlot:attributes"` など。`textSlotPart` で組む）。
この住所からクリックした区画のスロットを選び（`selectPartByClick`）、ダブルクリックした区画から
編集スロットを解決する（`resolveTextSlotId` が id を `state.text` のキーと照合し、該当しなければ
先頭のスロットに落とす）。

オブジェクト自身のサブ部品の part 文法——`<kind>:<partId>`。`kind` は `ObjectPartKindRegistry` が
答える名前空間、`partId` はコアには不透明——の正本は
`rendering/objects/utils/partAddress.ts` で、`menu` kind の action が自分の正本を持つのと同じ形。
書く側は kind ごとの組み立て関数（`textSlotPart`。プラグイン向けに `@jiscribe/canvas` からも公開。
`vertexPart`）で住所を組み、クリック経路は `parsePartAddress` で分解する（`selectPartByClick`）。
ハンドラが kind を書くことはない。

#### 移行（issue #81）— 完了

上の文法は全面適用済み。menu 系 kind は `menu` に統合、control の id は実体 UUID（サブ要素は
`action` か `part`）、ハンドラ無しのマーカー kind は撤去した——テスト用フックだけが必要な要素は
`data-kind` / `data-id` ではなく `data-testid` を使う。

### なぜトークン化したか

旧実装はこの「ジェスチャーから逃がす」処理が 3 つの仕組み（各所の `e.stopPropagation()`、
`data-interactive`、`data-native-wheel`）に分散し、選択基準がマークアップから読めなかった。
関わり方は排他ではなく組み合わせ得る関心事（例: テキスト編集領域はジェスチャー対象外かつ
ネイティブホイールを使う）なので、空白区切りトークン + `closest` 探索に一本化した。

### 新しいインタラクティブ要素を追加するとき

1. ブラウザ標準の操作で完結する要素 → `data-gesture="none"`
2. ジェスチャー経由で値を伝えつつネイティブのポインタ挙動も必要 → `data-gesture="native-pointer"` + `data-action`（`data-kind` / `data-id` は、それを収める部品の容器が持つ）
3. スクロール可能で内部スクロールを優先したい → `data-gesture="native-wheel"`
4. ビューポートの中に浮かぶが、wheel でキャンバスをスクロール・ズームさせたくないクローム → `data-gesture="native-wheel-always"`

## ホストページとジェスチャーを分け合う（`gestureHandling`）

ウィンドウを埋めるキャンバスはスクロールジェスチャーを全部取ってよいが、スクロールする文書に
埋め込まれたキャンバス（ランディングのヒーロー、記事中の図）が同じことをすると、そこまで
スクロールしてきた読者が動けなくなる。`<Canvas gestureHandling>`（既定 `"greedy"`、譲るなら
`"cooperative"`。埋め込み地図の同名オプションに倣った）がこの二択を選ぶ。

引く線は**スクロールとズームの間**であって、ホイールとそれ以外の間ではない。`"cooperative"` では:

- 修飾なしのホイールは `useCanvasWheel` が `preventDefault` の手前で return するので、ブラウザが
  ホスト文書をスクロールし、レコグナイザーはイベントを見ない
- Ctrl+ホイールはズームなので通常経路を通り、キャンバスをズームする。トラックパッドのピンチは
  Ctrl 押下のホイールとして届くため、同じ分岐に入る
- タッチは**指がどこに落ちたか**で分担する。`CanvasRoot` の `touch-action` は `none` から
  `pan-x pan-y` に緩み、背景の 1 本指ドラッグはホストページをスクロールする（ハンドラ側も
  この形のドラッグでビューポートをパンしない — さもないとページに動く余地がないドラッグが
  キャンバスを動かしてしまう）。図形の上で始まったタッチは図形ドラッグのまま通る。実効的な
  主張は `useCooperativeTouchClaim` の非 passive な `touchstart` ガードで、Chromium と WebKit
  が SVG 内部要素の `touch-action` を無視するため。ビュー自体の移動は 2 本指で、これは
  どちらの `touch-action` 値でもブラウザに渡らないので、ピンチはキャンバスのパン・ズームのまま

`e2e/specs/scenario/embedded-page-scroll.spec.ts` が `?pageScroll` のハーネスページに対して担保する。

## 反復ボタンは click と doubleClick を等価に扱う

ツールバーのズーム ± など、**同じボタンを連打して毎回実行したい**コントロールでは、
ハンドラ側で `click` と `doubleClick` の**両方**を実行トリガにする。

```ts
const isActivation = event.type === "click" || event.type === "doubleClick";
```

理由は前述の排他仕様。反復コマンドボタンには「ダブルクリック固有の意味」が無いため、
`click` だけを拾うと連打時に 1 回おきにスキップする（2 回目が `doubleClick` として捨てられる）。
ターゲットを比較しないので、太字ボタン（`command:toggleBold`）のようなトグルの 2 回目も、
2 回の間に `data-action` が変わったボタンの 2 回目も `doubleClick` で届く。
認識器の排他仕様はオブジェクト／テキスト系が依存しているので変えず、**消費側ハンドラで両者を
等価に扱う**ことで「N 連打＝N 実行」を局所的・低リスクに実現する。

- 例: `controllers/gestures/handlers/menu/ToolbarHandler.ts`（menu 系の他のサブハンドラにも同じ形がある）
- 関連定数: `DOUBLE_CLICK_THRESHOLD`（`controllers/gestures/recognizer/GestureRecognizerConstants.ts`）
