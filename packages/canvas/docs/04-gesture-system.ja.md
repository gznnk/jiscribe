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
押下・ドラッグの開始／途中／終了・click / doubleClick のほか、wheel・pinch・longPress・pressCancel・慣性スクロール・hover などがある。
recognizer が取った押下（`pressed`）は、`click` / `doubleClick` / `dragEnd` / `longPress` / `pressCancel` の
ちょうど 1 つで終わる。`pressCancel` は、ドラッグを確定していない押下が離されずに終わったとき（ポインターが
キャンセルされた、または 2 本目のタッチでピンチになった）に出る。例外は `cancelPendingGesture` が捨てた押下で、何も出ない。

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
- **ホバー（マウス／ペン）**: ボタンが 1 つも押されておらず（DOM の `buttons` が 0）、押下もピンチも
  無いときの pointermove は捨てる。ただし利用側が注入する `shouldEmitHover` が、そのイベントを
  処理する時点で真を返したときだけ `hover` を出す。`drag` と同じ間引きに乗るので、1 フレームに続いた移動は最後の位置の `hover` 1 つになる。
  タッチの移動からは出ない。`button` は `-1`（ボタン無し）、`start` と `last` はどちらもポインタの位置で
  `delta` は 0。ターゲット（`target` / `targetId` / `targetKind` / `targetPart` / `targetAction`）は
  その移動の要素から、pointerdown と同じ解決で求める。上の「離すごとに 1 つ」の規則にも、ダブルクリックの
  組み合わせ・長押し・慣性スクロールにも関わらない。`Canvas` が hover を求めるのは頂点を置いている描画
  （下の `mode.path`）の間だけで、CanvasEventHandler が着地点を問わず全ての hover を受け
  （per-target ハンドラは `isPerTargetInteraction` で拒否）、他の何よりも先に処理する。hover が動かすのは
  その描画のラバーバンドだけである。
- **2本指ピンチ（タッチ）**: 1本目のタッチがドラッグ確定する前に2本目の pointerdown が来ると、
  保留中の press を `pressCancel` で閉じてピンチモードに入る。`pinch` は `zoomScale`（指間距離比）と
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
  背景では選択が外れる（描画ツールを構えている間は外れない。`selectContextMenuTarget`）。
  メニューの項目は、選択が空ならキャンバス向け、そうでなければ選択向けになる（`ContextMenu`）。
- **慣性スクロール**: 中／右ボタンのパン（プレビュー中と Space を押している間はマウス／ペンの主ボタンのパンも）を動かしたまま離すと、view が滑り続ける。recognizer は
  生のポインタ座標を `enqueue` で記録し（`feed` は1フレーム1移動しか見ないのでフリックの計測には粗い）、
  `FLING_VELOCITY_WINDOW_MS` 分の区間から離した瞬間の速度を求め（`calcFlingVelocity`）、
  専用の RAF で毎フレーム `inertialScroll` を発火する。速度は指数減衰し、`FLING_STOP_SPEED` を
  下回ったら停止。どのドラッグが滑るかは利用側の知識として `shouldFlingFromDrag`
  （中／右ボタン。プレビュー中と Space パンではメニュー以外の上で始めたマウス／ペンの主ボタンも。`isFlingablePanDrag`）で
  注入する（`shouldPinchFromDrag` と同じ分担。どちらも押下時に決まった事実（ボタン・ポインター種別・`targetKind`）だけを受け取る）。離す前に静止していた場合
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
`inertialScrollEnd` と `pressCancel` は状態遷移として消費しどこにも渡さない）、
`gestureHandlerRegistry` 経由で対象ハンドラへ渡す。各ハンドラは `targetKind` で
自分が処理すべきイベントかを判定する。registry には `targetKind` ごとに 1 ハンドラだけを
登録する（`controllers/registries/initializeGestureHandlerRegistry.ts`）。さらに細かい分岐（`targetId` / `data-action` / `data-part` / イベント種）が要る kind では、
そのハンドラがルーターになり、同じフォルダ内のサブハンドラへ委譲する。

プレビュー中（`previewOwner !== null`。閲覧専用でパンとズームしかしない）は、`handleGesture` が
`targetKind` が `"menu"` 以外のイベントを背景（`targetKind: "canvas"`、`targetPart` / `targetAction` なし）への
ものに書き換えてから振り分ける。図形やコントロールの上の押下も背景のものとして届くので、図形ごとのハンドラは
プレビューを知らない。メニューだけは元のハンドラへ通す（プレビュー中に出ているのは出口 `preview-exit` だけ）。
`CanvasEventHandler` は冒頭の `hover` / `zoom` / `scroll` の処理の直後でプレビューを分け（`handlePanOnlyGesture`）、
どのボタンのドラッグもパンにし、それ以外（押下・click・doubleClick・longPress）では何もしない
（選択・コンテキストメニュー・テキスト編集の確定も起きない）。タッチの 2 本目でピンチへ移るパンの判定
（`isViewportPanDrag`）と、スクロールの壁（`limitViewScroll`）もこれに揃え、プレビュー中はメニュー以外の
上のドラッグを全てパンとして扱う。

キャンバスにフォーカスがある状態で Space を押している間（`isPanKeyHeld`。`usePanKeyHold` が保つ）は、
プレビュー外でもマウス／ペンの主ボタンの押下を同じに扱う。`handleGesture` が背景へ振り分け、
`CanvasEventHandler` が同じ位置で `handlePanOnlyGesture` へ渡す。描画ツールや描きかけの path より先に
取るので、置いた頂点はそのまま残る。ラバーバンドは Space を押した時点で消え（`SET_PAN_KEY_HELD` が
`pathPreview` を消し、ホバーも出さない）、離した後にポインターが動くと戻る。始まったパンは、途中で Space を離しても離すまでパンのまま。
この規則を書くのは `isPanKeyPan` の 1 か所で、ルーター・キャンバスのハンドラ・慣性の方針
（`isFlingablePanDrag`）・壁（`limitViewScroll`）がこれを読む。タッチの押下は Space パンにならないので、
ピンチの方針は変えない。Space はドラッグが開いておらずモーダルも出ていない間だけ立つ。

| ハンドラ群  | 対象                                                                                                | 主なファイル                                                                                                                                                     |
| ----------- | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `canvas/`   | キャンバス全体（空白ドラッグ＝範囲選択、パン、ズーム）                                              | `CanvasEventHandler.ts`                                                                                                                                          |
| `controls/` | 変形コントロール（リサイズ・回転・頂点・接続）                                                      | `ControlEventHandler.ts`（ルーター。ストラテジの並びは `initializeGestureHandlerRegistry.ts`）, `transform/`, `vertex/`, `connection/`                           |
| `menu/`     | メニュー系 UI（ツールバー・コンテキストメニュー・ObjectMenu・プロパティパネル・図形ライブラリなど） | `MenuEventHandler.ts`（ルーター。サブハンドラの正本は同ファイルの `MENU_HANDLERS`）, `ToolbarHandler.ts`, `ObjectMenuHandler.ts`, `PropertyPanelHandler.ts` ほか |
| `objects/`  | 図形・コネクター本体（移動・選択・テキスト編集起動・ラベル移動・線分移動）                          | `ObjectEventHandler.ts`, `ConnectorEventHandler.ts`（ルーター。サブハンドラの正本は同ファイルの `CONNECTOR_HANDLERS`）, `ConnectorClickHandler.ts` ほか          |

キャンバスが何の最中かは `CanvasControllerState`（`controllers/CanvasTypes.ts`）の 2 軸で持つ。
`mode`（`CanvasMode`）はドラッグをまたいで続くもので、`"normal"`・`"textEdit"`（開いている編集の下書き）・
`"draw"`（StencilLibrary から構えた描画ツール）のいずれか 1 つ。テキスト編集と描画待機は同時に立たない。
`drag`（`CanvasDrag`）はドラッグ 1 回分で、`handleGesture` が `dragStart` で開き `dragEnd` で `null` に戻す。
`drag.startSnapshot` は操作開始時の objects / keyPoints / snapCandidates 等で、ドラッグ中の計算はこれを基準にする。
ドラッグ単位のもの（スナップと軸ロックのガイド、端スクロールの可否、範囲選択の矩形、引き出し中のコネクター、
StencilLibrary から運ぶプリセット、描画中の範囲）もすべて `drag` に載るので、締めで `drag` を落とせば全部終わる。
`isPressHeld` はドラッグを挟む押下 1 回分で、`handleGesture` が `pressed` で立て、押下を終えるジェスチャーで倒す。
立て倒しはハンドラの後に行うので、ハンドラが走らせたコマンドが別の値を残すことはない。キーボードショートカットが
これを読む（[コマンドシステム](./05-command-system.ja.md)）。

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

ジェスチャーの締めは `dragEnd` / `click` / `doubleClick`（`EVENT_CLOSE_OUT_TYPES`）で、いずれも `drag` を落とす。
COW の objects ビューは、reducer が続けて走らせる確定が平坦化する
（[状態更新フロー](./06-state-update-flow.ja.md) の「確定（settling）」）。締めは `commitVersion` を進めない。進めるのは
doc を編集したハンドラ自身で、編集が完結するイベントで進める（`commitEdit`。[状態更新フロー](./06-state-update-flow.ja.md) 参照）。
ドラッグの書き手は自分の `dragEnd` で、click で完結する編集（スタイルのスウォッチ、click で置くステンシル）は
その click で進める。click が締めに含まれるのはそれ自体が 1 つのジェスチャーだからで、スウォッチが書き込む
COW ビューは履歴と永続化に届く前に平坦化される。

`drag.kind`（`DragKind`）はそのドラッグが何をしているかを表す。`handleGesture` が全ドラッグを
`"inert"` で開くので、`drag !== null` は常に「ドラッグ中」を意味する。ドラッグを受けたハンドラが自分の
`dragStart` で `claimDrag` を通して名付ける（例: `ObjectEventHandler` の `"move"`、`CanvasEventHandler` の
`"marquee"`。全種類は `DragKind`、種類ごとに持つものは `CanvasDragDetail`）。どのハンドラも
受けないドラッグは `"inert"` のまま。Escape で取り消した範囲選択も `"inert"` に落ち
（`CANCEL_DRAG`）、離すまでの残りのドラッグは何も選ばない。コントロール層は軸ごとに 1 つの prop を、読むものだけ受け取る。
`mode` からの `isTextEditing` と、`drag` を `"move"` / `"transform"` に絞った `selectionDragKind`
（`controllers/ui/utils/readSelectionDragKind.ts`）である。テキスト編集中は変形フレーム・接続アンカー・型固有のセレクションコントロールが隠れ、移動中は変形フレームを、
移動中と変形中は接続アンカー・頂点ハンドル・型固有のセレクションコントロールを隠す。
それらのコントロール自身のドラッグは別の kind なので隠れない。
変形フレームの層はさらに自分用の prop を 2 つ受け取る。単体の polygon / polyline のフレームの角度
（`selectionPolyRotation`。選択している間 state に保つ。図形は角度を持たず、頂点が回る）と、頂点をドラッグ中かどうか
（その図形のフレームは頂点を囲む枠（曲線を持つなら曲線を囲む枠。`readPolyFrame`）で頂点と一緒に動くので、頂点のドラッグ中は回転ノブを隠す）である。
ObjectMenu はドラッグの種類を問わず隠れるが、ObjectMenu のドロップダウンが開いている間
（`objectMenuOpenId !== null`）はスライダーを使えるようにドラッグ中でも隠さない
（`controllers/ui/menu/ObjectMenu/hooks/useObjectMenuPosition.ts`）。

滑走側の対になるのが `inertialScrolling` で、あえて別フィールドにしている。滑走中はポインタが下りて
おらずドラッグも開いていないため、`drag` に混ぜると `dragStart` / `dragEnd` で対になって開閉する
という性質が崩れる。読む側の例: ObjectMenu は直前のパンと同じように滑走中も隠れ、
`resolveInteractionStatus`（`controllers/handles/useInteractionHandle.ts`）は `isInertialScrolling` と
`isBusy` に反映する。別々の状態である以上、パン→滑走・滑走→次のパンの受け渡しにはどちらも false になる隙間が1フレーム
以上できる。そこでメニューの条件は `useLingeringFlag` を通し、隠すのは即時、戻すのはビューが
`REAPPEAR_DELAY_MS` 静止してからにしている。これが受け渡しでのちらつきを防いでいる。

`dragStart` が `drag.startSnapshot` に凍結する keyPoints とスナップ候補は、`resolveSnapCandidates`
（`gestures/handlers/utils/snap/`）から取る。この関数は `dragStartCaches` で呼び出しをまたいで両者を持ち越す
（何を使い回すかはその JSDoc）。ドラッグを前提にしないので、ドラッグを開かずにスナップするジェスチャーも同じ関数から候補を取れる。
そのときも返ったキャッシュを `dragStartCaches` に書き戻す。

`mode.path`（`DrawPath`）と `pathPreview`（`PathPreview`）は、polyline / polygon の頂点をクリックで 1 つずつ
置いていく描画の状態である。置いた頂点と、1 点目を置いたときに 1 回だけ取ったスナップ候補は
`mode` に載せ、頂点が増減するときだけ変わる。ラバーバンドの先・そのスナップと軸ロックのガイド・そこで押すと
始点で閉じるかどうかはポインタが動くたびに変わるので、別の一時フィールドに置く。`mode` に載せると、
`state.mode` の参照をキーにするもの（プロパティパネルのラッチ `usePropertyPanelState`、テキスト編集の
`useTextEditSession`、`TextEditorLayer`）が毎フレーム再計算される。`pathPreview` は `mode.path` があるときだけ
読み、`mode` を置き換える書き手はどれも一緒に `null` へ戻す。

ツールを構えた状態で背景を左クリックすると、頂点を 1 つずつ置ける型（`supportsPathDrawing`）なら path を
開き、そうでなければツールを解除する。path を開いていないときのドラッグは今までどおり範囲から図形を描く。
path を開いた後は、`CanvasEventHandler` が背景での左ボタンのイベントと全ての hover を
`handlePathDrawGesture`（`canvas/utils/`。イベントごとの動きはその JSDoc）に渡す。click とドラッグを離した
位置で頂点を置き、ダブルクリックか始点の押下で確定し、hover とマウスのドラッグでラバーバンドを動かす。
頂点がどこに落ちるか（始点の上か、Shift で直前の頂点を通る軸に拘束してスナップした位置か）は、ラバーバンドと
押下で同じ 1 つの関数が決める。パン（Space パンを含む）・ホイールのスクロール・ズーム・ピンチは path を保ったまま
`pathPreview` を `null` に戻し、次のポインタ移動で戻る。確定は `finishPathDraw`（`controllers/utils/`）で、
頂点から図形を置いて選択し、ツールを解除するまでを 1 回のコミットで行う。頂点が型の下限に満たなければ
何も置かない。ジェスチャーを前提にしないので、path を終わらせる他の経路もこれを呼ぶ。path を開いたまま
StencilLibrary の項目を使うと、構える・解除する・置く・ドラッグを始める前に確定する
（`StencilLibraryItemHandler`）。path を確定するキーと、直前の頂点を取り消すキーはコマンドである
（[コマンドシステム](./05-command-system.ja.md)の「path を開いている間のキー」）。

path の見た目は `mode.path` と `pathPreview` だけから描く。`DrawingPreviewOverlay` は置いた頂点からラバーバンドの
先までを、その点列で図形が作れるようになったら図形自身のゴーストで（`createDocFromPoints`。描画ドラッグと同じゴースト）、
2 点では型に足りない間（polygon の最初の辺）はゴーストと同じ線で描き、始点にマーカーを置く（`isClosing` の間は塗る）。
SnapGuides と AxisLockGuide はドラッグのフィードバックを描き、それが無いときは `pathPreview` のものを描く。頂点を置く
ドラッグは inert のままで、自分のフィードバックを書かないためである。どちらも `pathPreview` を読むのは `mode.path` が
あるときだけである。hover が変えるのは `pathPreview` だけなので、図形の memo は hover の間も保たれる。

### `canvas` 図形に出入りするダブルクリック

`canvas` 図形は自分の文書を持ち、図形をダブルクリックするとその場で編集できる。頼むのは
2 つのハンドラ（`pendingScopeChange`）、実行するのは reducer で、出入りが state に何をするかは
[状態更新フロー](./06-state-update-flow.ja.md) の「canvas 図形の中の編集」にある。

- `ObjectEventHandler` は、図形のダブルクリックで中に入る。直前のクリックが何を選んだかは問わない
  （グループの中の canvas は、クリックがグループを選んでいても入る。テキスト編集がそこで開くのと同じ）。
  修飾キーも見ない。`enterCanvas` コマンドが登録されているときだけ入るので、ホストがこのコマンドを
  外すと入る手段は無くなる。
- `CanvasEventHandler` は、枠の領域（`calcEnteredCanvasRegion`）の外の空白のダブルクリックで外に出る。
  領域の中（縁を含む）と、シングルクリックでは出ない。プレビュー・Space パン・開いている path が先に
  イベントを取る。範囲から図形を描くツールを構えていれば組の 1 回目のクリックが解除するので、
  ダブルクリックで外に出る。

枠のまわりに薄く描く図形はポインターを受けないので、その上のダブルクリックは空白のダブルクリックになる。
`doubleClick` を出すと前回のクリックの記録を捨てるので、入った直後の 3 回目のクリックは、中の文書への
普通のクリックになる。出入りするキーはコマンドである（[コマンドシステム](./05-command-system.ja.md)）。

### Alt ドラッグで選択を複製する

図形の上で Alt を押して始めた移動ドラッグは、選択の複製を動かし、元はその場に残す
（`duplicateSelectionOnAltDrag`。`ObjectEventHandler` が `dragStart` で選択を確定した後に呼ぶ）。
見るのは `dragStart` の Alt だけで、ドラッグの途中で押しても離しても変わらない。タッチのドラッグは
複製しない。何を複製し、複製をどこへ入れ、参照をどう張り替えるかは複製コマンドと同じ
（`insertSelectionDuplicates`）だが、複製は元とぴったり重なった位置から始まり、選択になる。複製は
`objects` と一緒に `startSnapshot.objects` にも書き、スナップショットの選択まわりの項目は複製に合わせて
作り直す。スナップ候補は複製の前に固めたものをそのまま使うので、複製が吸着する相手は元の図形である。
コミットは `dragEnd` まで行わず、複製と移動が 1 つの履歴になる。ただし複製が始めた位置のまま離したとき
（スナップと軸固定を掛けた後の移動量が `EPSILON` の範囲で 0。元へスナップで戻したときに残る浮動小数の誤差を
吸収する）は、複製を取り消す（`discardUnmovedAltDragCopies`）。objects は、ドラッグが開いた
時点のもの（`drag.objectsBeforeDrag`。どのドラッグも持ち、誰も書き換えない）に戻り、ルートの並び・選択・
複数選択グループは `stateBeforeCopies` に持っている複製前のものに戻る。コミットはしない。group の structure の
settle ステップは、ドラッグの objects が開いた時点のものに戻った遷移では何もしないので、戻した子 1 つの
グループは解体されない。見るのは
離した時点だけで、大きく動かしてから元へ戻して離せば複製せず、1px でもずれていれば複製する。コネクター自身・コネクターのラベル・
コントロール（リサイズ・回転・頂点）のドラッグは複製しない。

### 選択を別の `canvas` 図形へドラッグする

`canvas` 図形の中で始めた移動ドラッグを、外側の文書にある別の `canvas` 図形の上で離すと、選択はその図形の文書へ
移る（`dropSelectionIntoFrame`。`ObjectEventHandler` が `dragEnd` で呼ぶ）。それ以外の場所で離せば、どこであっても
普通の移動になる。

- **入れられる先**は `dragStart` で 1 度だけ集め（`collectDropFrames`）、移動ドラッグの `dropFrames` に持つ。
  外側の文書の `canvas` 図形すべて（グループの中のものを含む）から、編集中のもの・長さ 0 の辺があるもの・押した
  時点でポインターが上にあったものを除く。最後のものを除くのは、枠の上へはみ出した図形を少し動かしただけで、
  その枠へ渡ってしまわないようにするため。
- **今どれの上にいるか**はポインターだけで決める。フレームごとに判定し、離すときもその時点の位置で判定し直す
  （`findDropFrameId`）。ポインターが載っているもののうち一番手前を選ぶ。編集中の枠の領域はどの枠よりも手前にあり、
  枠に重なっている外側の他の図形は枠を隠さない。選択に図形が無い間と、Alt ドラッグの後で選択が複製の前からあった
  ものを指している間は、どれの上でもないとする。ドラッグ中にホストが選択を差し替えられるからである。
- **どれかの上にいる間**（`dropFrameId`）は、スナップも軸固定もせずにポインターに付いて動く。どちらも、離れようと
  している文書の図形に対するものだからである。その枠は `DropFrameOutline` が示す。
- **移るもの**はコピーが取るものと同じ（`collectSelectionSubset`）。付いている端がすべて選択の上にあるコネクターは
  一緒に移る。残る図形につながるコネクターは残り、外れた端は、ドラッグの前に描かれていた位置の自由端になる。
  オブジェクトは id・大きさ・文字サイズを変えずに、移った先の一番手前に入り、つかんだ点がポインターの下に来る。
  縮尺は枠ごとに違うので、画面の上の大きさは変わることがある。
- **Alt ドラッグ**では複製の方が移り、複製を作った文書は、複製を取り消すときと同じく参照ごと元に戻る。

その後、人は図形を追って移った先の `canvas` 図形の中へ入り、図形はそこで選択されている。それをどう頼み、履歴に何が
残るかは、[状態更新フロー](./06-state-update-flow.ja.md) の「canvas 図形の中の編集」にある。

### polygon / polyline の頂点と曲線ハンドルの編集

単体で選択した polygon・polyline・connector の頂点のコントロールは、`controls/vertex/` の 3 つの
ストラテジが扱う。どれも `"vertex"` のドラッグである。

- 頂点のノブ（`data-part="vertex:<index>"`、`VertexControlHandler`）: クリックで頂点を選ぶ
  （`selection.part`）。ドラッグで頂点をハンドルごと動かし、頂点の選択は外れる。`geometry` が
  `"poly"` の型（polygon と polyline。connector は `"route"`）では、Alt を押して始めたドラッグは頂点を
  動かさず、対称な 2 本のハンドルを引き出す（ドラッグの `vertexMode: "pullHandles"`。`dragStart` で
  決めて最後まで変えない）。開始時に頂点を選び、開いた線の端では描画に使われない側を書かず（持っていれば
  落とし）、頂点が開始時と変わったときだけ commit する。
- ハンドルのノブ（`data-action="vertex-handle:<index>:<in|out>"`、`VertexHandleDragHandler`。書式の
  置き場所は `vertexHandleAction.ts` 1 か所）: 選択中の頂点のものだけを描き、ドラッグ中も頂点の選択は
  残る。ドラッグでハンドルの先端を動かし、開始時に 2 本が一直線だったなら、反対側を長さを保ったまま
  反対向きに追従させる（Alt を押しているフレームは追従させない）。ダブルクリックでそのハンドルを消す。
- 挿入ハンドル（`data-action="vertex-insert:<segment>"`、`VertexInsertHandler`）: 区間の中ほど、
  曲がった区間では曲線上に描く。ドラッグでその点で区間を分割し（`@jiscribe/geometry` の
  `splitPolySegment`）、曲がった区間も形を変えずに頂点を足して、新しい頂点をハンドルごと動かす。
  connector の挿入ハンドルは `waypoint-insert:` で、ハンドルの無い点を足す。

引き出しもハンドルのドラッグも他の図形にはスナップしない（ハンドルはオフセットで、キャンバス上の位置では
ない）。Shift で頂点を通る軸に固定する。`VertexControlsLayer` は下から順に、他の頂点・挿入ハンドル・
選択中の頂点のハンドル・選択中の頂点を描く。ハンドルのノブは他のコントロールの上でも掴め、選択中の頂点は
自分のハンドルの上でも掴める。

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
  （`commandAction` など。プラグイン向けに `@jiscribe/canvas` からも公開）で文字列を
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

## 反復ボタンは doubleClick でも実行する

ツールバーのズーム ± など、**同じボタンを連打して毎回実行したい**コントロールでは、
ハンドラ側で `click` と `doubleClick` の**両方**を実行トリガにする。

```ts
const isActivation =
	event.type === "click" ||
	(event.type === "doubleClick" &&
		event.firstClickAction === event.targetAction);
```

理由は前述の排他仕様。反復コマンドボタンには「ダブルクリック固有の意味」が無いため、
`click` だけを拾うと連打時に 1 回おきにスキップする（2 回目が `doubleClick` として捨てられる）。
認識器の排他仕様はオブジェクト／テキスト系が依存しているので変えず、**消費側ハンドラがどちらでも
実行する**ことで「N 連打＝N 実行」を局所的・低リスクに実現する。

ターゲットを比較しないので、2 回の間に `data-action` が変わったボタンも、1 回目に押したボタンの場所に
入れ替わったボタンも `doubleClick` で届く。ジェスチャーは組の 1 回目のクリックの action
（`firstClickAction`）を載せ、`ToolbarHandler` は 2 回の押下が同じ action だったときだけ `doubleClick` を
実行する。バーの項目は動くからで、戻るボタンは `canvas` 図形の中にいる間だけ出る。素早い 2 回の
1 回目で外へ出ると、2 回目の下には undo が来ていて、これを実行すると中での最後の編集が取り消されてしまう。
menu 系の他のサブハンドラは 2 つを比較しないので、太字ボタン（`command:toggleBold`）のようなトグルの
2 回目は、action が何に変わっていても実行する。

- 例: `controllers/gestures/handlers/menu/ToolbarHandler.ts`
- 関連定数: `DOUBLE_CLICK_THRESHOLD`（`controllers/gestures/recognizer/GestureRecognizerConstants.ts`）
