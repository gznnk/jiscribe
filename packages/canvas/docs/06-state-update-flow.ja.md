> 🌐 English version: [06-state-update-flow.md](./06-state-update-flow.md)

# 状態更新フロー（Reducer）

`CanvasState` のすべての更新は `canvasReducer`（`controllers/reducer/canvasReducer.ts`）を
通る。各ジェスチャー・コマンドはここで純粋関数のハンドラへ振り分けられ、新しい state を返す。
この「全体の遷移を 1 か所で組み立てる」方針は [設計思想](./01-design-philosophy.ja.md) の原則 3 に基づく。

## アクション一覧

`CanvasAction`（`controllers/reducer/CanvasActions.ts`）は reducer が受け取るすべてのアクションのユニオンで、
各アクションの意味は同ファイルの型定義に書いてある。主なアクションと委譲先:

| アクション                      | 役割                                                                                  | 委譲先                                                                                                                                 |
| ------------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `GESTURE`                       | ポインタ/ホイール由来のジェスチャー                                                   | `handleGesture` → [ジェスチャシステム](./04-gesture-system.ja.md)                                                                      |
| `COMMAND`                       | ショートカット/メニュー/ツールバーのコマンド（undo/redo 含む）                        | `handleCommand` → [コマンドシステム](./05-command-system.ja.md)                                                                        |
| `PASTE`                         | クリップボードデータの適用                                                            | `handlePaste`                                                                                                                          |
| `STYLE_INTENT`                  | ObjectMenu / プロパティサイドバーが述べる 1 つのスタイル編集（プレビュー / コミット） | `applyStyleIntent` → [スタイルシステム](./10-style-properties.ja.md)                                                                   |
| `TRANSFORM_PROPERTY_UPDATE`     | プロパティサイドバーの枠の数値入力（プレビュー / コミット）                           | `handleTransformPropertyUpdate` → 変形ドラッグと同じリサイズ / 回転ユーティリティ                                                      |
| `DOCUMENT_PROPERTY_UPDATE`      | プロパティサイドバーのキャンバス節（プレビュー / コミット）                           | `applyDocumentProperty` — `state.background` か `state.view` の 1 項目を書く（`mergeViewDoc` で正規化）。`null` で消してホストに任せる |
| `META_PROPERTY_UPDATE`          | プロパティサイドバーのオブジェクトの `meta` 入力（プレビュー / コミット）             | `handleMetaPropertyUpdate`                                                                                                             |
| `SYNC_EXTERNAL`                 | 外部（ホスト）からの doc 取り込み                                                     | → [外部同期](./07-external-sync.ja.md)                                                                                                 |
| `LOAD_DOCUMENT`                 | 別ドキュメントの読み込み（履歴を捨てる取り込み）                                      | → [外部同期](./07-external-sync.ja.md)                                                                                                 |
| `ENTER_CANVAS` / `LEAVE_CANVAS` | canvas 図形の中の文書をその場で編集する / 元に戻る                                    | → [canvas 図形の中の編集](#canvas-図形の中の編集)                                                                                      |
| `END_TEXT_EDIT`                 | テキスト編集の確定 / キャンセル                                                       | 確定は `commitTextEditIfNeeded`。キャンセルは編集状態を捨てるだけ                                                                      |

このほか、カメラや選択の設定・テキスト編集中の下書きの更新のように、reducer の中で state を差し替えるだけの
アクションもある。たとえば `UPDATE_TEXT_EDIT` は下書きを差し替えるだけで、doc へのコミットは `END_TEXT_EDIT` の確定か、
エディタの Ctrl/Cmd+Enter が走らせる `commitTextEdit` コマンドで起きる（両者は同じ state・同じ undo 1 件に行き着く）。
`RUN_PENDING_COMMAND` は例外で、どの入口からの押下でも保留になったコマンドを、`handleCommand` ではなく `executeCommand` で走らせる（再び保留にしないため）。

各ハンドラ（`handleGesture` / `handleCommand` / `handlePaste` …）は、state と入力（とキャンバスのレジストリ束）から
新しい state を返す**純粋関数**として実装され、副作用を持たない。
これがユニット／結合テストを node 環境で完結させる土台になる（[テスト](./09-testing.ja.md)）。

## 確定（settling）

ハンドラが書くのは、決めた値だけ（どこへ動かしたか、何を足したか）。そこから導かれる値
（中身から測る箱、group の外枠、コネクターの頂点、図形がまだ支えている選択）は、**確定**
（`settleTransition`、`controllers/settle/`）が書く。reducer は遷移ごとに 1 回、case が
自分の処理を終えた後、確定した state を case が使う処理（移動中の描画・画面の位置合わせ・
履歴の記録）の前に、これを呼ぶ。

確定は段を種別ごとに、`SETTLE_KINDS`（`settleKinds.ts`）の順に走らせる:
`structure` → `content` → `frame` → `dependents` → `view`。ある種別の段は全部、次の種別の
前に走る。同じ種別の中では、段は互いの結果に頼らない。中核は `content` の段
（`reconcileObjectContentSizes`）と `view` の段（`reconcileSelection`）を登録し、図形の型は
`ObjectTypeDefinition.settleSteps` で自分の段を登録する（group の `structure` の段は、
子の並びが変わった group のうち、空になったものを消し、子 1 個になったものを解いて子をその
位置に入れる。group の `frame` の段は、遷移が書き換えた・足した・消した・親を変えた図形の
上にある group の外枠を、子に合わせる。コネクターの `dependents` の段は、`commitVersion` を
進めた遷移で頂点を揃える）。ドラッグが動かしている図形の上の group の外枠は、
離すまで待つ（`groupFrameSettleStep`）。`frame` と `dependents` の間で、
ドラッグが開いていないか、遷移が `commitVersion` を進めていれば、copy-on-write の objects を
素の一覧に直す。

遷移が確定に渡すのは、比べる相手の state（既定は遷移の始まりの state）と、web フォントが
届いたとき（`REMEASURE_TEXT`）の強制の測り直しだけ。文書を丸ごと採り入れる場面（最初の
表示・`LOAD_DOCUMENT`・`SYNC_EXTERNAL`）は確定を通さない。そこで導く値は mapper が導き、
履歴のエントリは host が渡した doc そのものになる。編集対象の文書が変わる遷移も通さない
（[canvas 図形の中の編集](#canvas-図形の中の編集) 参照）。undo・redo・履歴の巻き戻しは、中にいた
canvas 図形の外へ出す場合を除いて確定を通るが、group の `structure` の段だけは何もしない。履歴の 1 件を丸ごと採り入れた遷移で、
そこにある子 1 個の group も記録された文書の一部だからである。ドラッグの objects が開いた時点の
もの（`drag.objectsBeforeDrag`）に戻った遷移でも何もしない。Alt ドラッグを、複製を取り消して離した遷移と、複製を別の canvas 図形へ落とした遷移がこれに当たる
（[ジェスチャーシステム](./04-gesture-system.ja.md)の「Alt ドラッグで選択を複製する」参照）。
段の見分け方は `groupStructureSettleStep` にある。

## canvas 図形の中の編集

`canvas` 図形は自分の文書を持つ。それをその場で編集するときは、編集対象の文書を入れ替える。
`state.enteredCanvas` がある間、`CanvasState` の各フィールド（`objects` / `rootIds` /
`background` / `view` / `meta` / `opaqueObjects`）は入れ子の文書のもので、外側の文書は
`enteredCanvas.outer` に取り置く。ハンドラ・コマンド・確定の段は、どれもそれを知らずに
入れ子の文書を扱う。

**文書を入れ替えるのは、reducer の最後の段だけ。**2 つの文書は共通のオブジェクトを持たないので、
確定のように片方をもう片方と比べると、全部が変わったと読まれる。入れ替えたい側は
`state.pendingScopeChange` を立てる。立てるのは `ENTER_CANVAS` / `LEAVE_CANVAS` アクションか、
コマンドとジェスチャーのハンドラである（出るときは `requestLeaveCanvas`。先にドラッグ・開いている
テキスト編集・描きかけのパスを閉じる。ほかに `dropSelectionIntoFrame`）。遷移はいつもどおり、それが走った
文書に対して確定・記録される。その後 `applyPendingScopeChange` が頼まれた入れ替えを行って消し、その結果は確定を通さない。
人が頼む手段は、ダブルクリック（[ジェスチャーシステム](./04-gesture-system.ja.md)）と、Enter / Escape、
ツールバーの戻るボタン（[コマンドシステム](./05-command-system.ja.md)）である。図形を別の canvas 図形へ
ドラッグしたときは、人も一緒に移る。

- **入る**（`enterCanvas`）: 外側の文書は present の履歴エントリから取るので、コミットされて
  いないプレビューは捨てられる。`canEnterCanvas` が否と答えるか、枠に長さ 0 の辺があれば（文書の中身によらず）、state を
  そのまま返して断る。
- **出る**（`leaveCanvas`）: 同じ理由で、live の objects ではなく present のエントリの入れ子の文書を
  書き戻し、枠を選択する。プレビューに入るとき（ホストの `viewOnly` を含む）もこの経路で出る。
- **ある canvas 図形から別の canvas 図形へ移る**（`switchCanvas`）: 図形を別の canvas 図形へ落としたとき
  （[ジェスチャーシステム](./04-gesture-system.ja.md) の「選択を別の `canvas` 図形へドラッグする」）に続く入れ替えで、
  外側の文書は経由しない。頼む側が、移る先が落とす前に描かれていた fit と、そこで選択するものを渡す。だから移る先も
  外側の文書も画面の上で動かない。ただし、移る先の中での範囲を超えた倍率は、視点の中心を保ったまま近い方の端に
  収める。離れた方の図形は、外から見た他の枠と同じに描く。
- **どれも編集ではない**: 履歴エントリも `commitVersion` も保存要求も生まない。どれも連続操作の
  集約を区切る。**落とすこと自体は編集**で、入れ替えの前に、図形が元あった canvas 図形の中でコミットする。中からの
  編集で `enteredCanvas.outer` にも書くのはこれだけで、その中の移る先の図形が、落とした図形を持つ。
- **入っても画面の上では何も動かない。**枠が描かれている縮尺と位置（fit）で視点を写す
  （`mapViewportIntoFrame`）。fit は人が入ってきたときのもので、中で何を編集しても
  保つ。取り直すのは、中にいる間に外側の文書で枠の矩形が変わったときだけ
  （`replaceEnteredCanvasOuter`）。枠のまわりに何を描くかは
  [レンダリングとテーマ](./08-rendering-and-theme.ja.md) にある。
- **出ると、外側の文書は画面の上でそのままの位置に残る**（`mapViewportOutOfFrame`）。ただし、外での
  範囲を超えた倍率は、視点の中心を保ったまま近い方の端に収める。枠はその後、他の枠と同じに、編集後の
  内容に合わせて縮尺を取り直し、はみ出しを切って描く。内容の範囲や `view.padding` を変える編集の後は、
  描かれる縮尺が変わる。
- **倍率は入れ子の文書のもの。**その原寸が 100% で、外側の文書が最小の倍率で見えるところまで
  縮小できる（`readZoomRange`）。丸めは fit の縮尺に対する比で行うので、ごく小さく描かれた枠の中でも
  1 段の操作で倍率が変わる。
- **スクロールの壁は外側の文書が決める。**壁の有無と位置は外側の `view` と内容から求めて中の座標へ
  写し、入れ子の内容の範囲を加える（`readScrollWall`）。入れ子の文書の `view` は、壁も最初の視点も
  決めない。`view.open` は中では適用しない（`useInitialViewOpen`）。
- **canvas の中へ canvas は入れられない。**中にいる間、`createPlaceableStencils` は文書を持つ型の
  プリセットを答えないので、どこにも並ばず、押しても何も置かれない。`PASTE` は、canvas を含む内容を
  断る。
- **捨てて出る場合もある。**別のドキュメントの読み込みと、その canvas 図形が無い文書への同期・履歴の
  復元は、何もコミットせずに外へ出す。

中にいる間にホストが受け取るもの・問い合わせられるものも、同じ事実から決まる。state は入れ子の
文書のものなので、キャンバスのハンドルと選択の通知はその文書を、その座標と id で語る。
ファイルについてのものだけがファイルのままである。

- **`onCommit` が渡すのはファイル全体。**どちらの文書を編集したかによらない。
- **`onSelectionChange`** は、入るときに何か選択されていれば `[]`、中では入れ子の文書の id、出ると枠を
  渡す（人が自分で出たのでないとき（プレビュー・`viewOnly`・図形を消す undo や外部からの書き込み）は
  選択なし）。別の canvas 図形へドラッグした図形は同じ id のまま選択されているので、落としても何も通知しない。
- **`onViewportChange` は黙る**（`useNotifyViewportChange`）。ホストが視点を覚えるのは開いたファイルの
  表示を戻すためで、入れ子の文書の視点はそこでは意味を持たない。出ると、最後に通知したものと違えば
  外側の視点を 1 度だけ通知する。
- **`interaction.getStatus()` が canvas 図形の id を返す**（`enteredCanvasId`）。`isBusy` には含めない。
  外部からの書き込みは、人が中にいるまま取り込まれるため。
- **画像の書き出しは入れ子の文書だけを描き、ファイル全体を埋め込む。**埋め込む文書は保存と同じ読み方で
  読む。`wholeFile` を付けると描く方もファイル全体になる。画像をファイルそのものとして保存するホストが
  使う（[レンダリングとテーマ](./08-rendering-and-theme.ja.md)）。
- **人を外へ出すためのハンドルのメソッドは無い。**結果として外へ出るのは、その canvas 図形が無い
  ファイルへの書き込み・undo・redo・`history.revertTo` と、別のドキュメントの読み込み、プレビュー、
  `viewOnly` である。

## 履歴記録（commitVersion）

「永続化・undo の対象になる変更」が起きたハンドラは、結果 state の `commitVersion` を
インクリメントする。`canvasReducer` は対象アクションの後に `recordHistoryIfNeeded` を呼び、
**`commitVersion` が前の state から変化していれば** 履歴を記録する（同時に `saveRequest` の `version` を進め、
新しい `nonce` を振って保存要求を出す。[外部同期・VSCode 連携](./07-external-sync.ja.md) 参照）。

- doc を編集した書き手が、書いたときだけ自分で `commitVersion` を進める（`commitEdit`）。
  ドラッグの書き手は `dragEnd` で、コマンドは `execute` の中で、編集する click は
  その click で進める。`handleGesture` の close-out（`dragEnd` / `click` /
  `doubleClick`。[Gesture System](./04-gesture-system.ja.md) 参照）は
  ドラッグ用の記録の破棄だけを行い、版を進めない。したがって「最小サイズ
  未満で描画をやめた」「クリックで選択を動かしただけ」のような doc 変化のない
  ジェスチャーは幽霊 undo エントリを残さず、版を進めずにスナップショットを戻す
  undo / redo も自分自身を編集として記録しない。
- `STYLE_INTENT` は `commit: false`（プレビュー）なら履歴を記録せず、
  `commit: true`（blur / Enter）でのみ `commitVersion` を進める。
  他のプロパティ系アクション（`TRANSFORM_PROPERTY_UPDATE` など）も同じコミット末尾
  （`commitPropertyUpdate`）を通るので挙動は同じ。

履歴は `state.history`（`past` / `present` / `future`）。`past` は直近 50 件に丸める。

### エントリが持つもの

各エントリ（`DocSnapshot`）はコミットされた状態そのもの（`source`: `objects` / `rootIds` /
`meta` / `background` / `view` / `opaqueObjects`）を、コピーせずコミットした状態と共有して持つ。
undo / redo / revert はその `source` をそのまま戻す（`restoreHistorySnapshot`）ので、
入れ替えで変わらないオブジェクトは同一性を保つ。下流のオブジェクト単位のキャッシュ
（メモ化した描画・コネクターの経路・テキストのレイアウト）はヒットし続け、入れ替え後の
整合パスも参照で比較して変わったものだけに手を入れる。カメラの追従
（`calcViewportToRevealHistoryChange`）も 2 つのエントリがコミットしたオブジェクトマップを参照で
比べるので、その後の再計測で新しくなった箱は変更と読まれない。

- **どのエントリもファイル全体を表す。**canvas 図形の中でコミットしたエントリは、入れ子の文書を
  `source` に、それがどの図形かと外側の文書を `scope` に持つ。外側の文書は、一度の滞在の間のエントリが
  共有する。別の canvas 図形へ落とした編集のエントリは、そこで滞在が終わり、落とした図形を入れた外側の文書を
  自分で持つ。undo すると、図形は一方から消えてもう一方へ戻る。だから `source` だけを「文書」と読んではいけない。
  ファイル全体は `resolveDocSnapshot`、
  外側やある canvas 図形の中から見た文書は `projectSnapshotToScope` が答える。undo / redo / revert は
  エントリを今いる場所から見た形で戻すので、人を中へ入れることも外へ出すこともない。例外は、戻した
  ファイルに今いる canvas 図形が無いときだけ。
- **入れ子のオブジェクトも同一性を保つ。**入れ子の文書の状態は文書の参照ごとに持つ
  （`nestedDocStateMemo`）ので、入り直しても、前の滞在へ undo しても、エントリが持つオブジェクトが
  そのまま戻る。
- **Doc は present のエントリだけが持つキャッシュ。**`resolveDocSnapshot` が最初の読み出し
  （保存・外部同期の比較）で組み立ててエントリにメモ化する。`present` を離れるエントリは
  書き換えず、キャッシュを外した複製（`dropDocCache`）に置き換えるので、past と future は
  状態だけを持つ。例外は、canvas 図形の中でコミットされ、その後に外側から読まれたエントリ
  （出る・別の canvas 図形へ移る・復元）だけ。いつ読んでも同じオブジェクトになるように、それを表す枠の
  オブジェクトを、入れ子の文書ごと残す。保存と外部同期は何も残さない。
- **ホストの文書から作ったエントリはその文書を持ち続ける。**初期エントリと、
  `SYNC_EXTERNAL` / `LOAD_DOCUMENT` が作るエントリは、ホストの文書をそのまま（`openedDoc`）
  生涯持つので、そこまで undo すればホストのバイト列そのものが保存され、そのエコーも同じ
  内容と認識される。
- **エントリの同一性は `source` で決まる。**キャッシュを外すとエントリのオブジェクトは
  新しくなるので、履歴のマーク（`ref.current.history.mark()`）と `REVERT_HISTORY` は
  `source` を指す。
- **フォントの世代。**各エントリは作られたときのテキスト計測の世代を記録する。世代が
  進んだ後（Web フォントのフェイスの読み込み完了後）に戻すエントリは、内容から決まる箱を
  `REMEASURE_TEXT` が live の状態にするのと同じく測り直す。箱が動かなかったオブジェクトは
  リサイザーが同じオブジェクトを返すので、新しいフェイスで変わる箱だけが新しいオブジェクトになる。
  canvas 図形の中でコミットしたエントリの外側の文書は、別に自分の世代を持つ。

## 連続操作の集約（coalescing）

矢印キーによる連続ナッジのような操作を 1 つの undo エントリにまとめるため、
履歴記録には集約のしくみがある。

- 各ハンドラは「この操作はまとめてよい」という意図を `state.historyCoalesce.pending`（集約キー）に立てる。
- `recordHistoryIfNeeded` は、直前コミットの識別子（`recorded`）と `pending` が
  **同一キーかつ一定時間内**（`HISTORY_COALESCE_WINDOW_MS = 1000ms`）であれば、
  `past` を増やさず `present` だけを差し替える。
- `pending` は履歴層がここで消費し、必ず `null` に戻す。

## SYNC_EXTERNAL と履歴境界

外部からの変更は履歴の境界として扱う。`recordHistoryIfNeeded` を通さずに
`past` を直接積み（`present` を `past` に移して新 doc を `present` に）、`future` をクリアする。
あわせて選択・進行中の操作など UI state も明示的にリセットする（viewport のみ維持）。
canvas 図形の中にいるときは、新しい版にその図形がある限り、新しい入れ子の文書の上に留まる
（`stayInsideAcrossSync`）。新しいエントリはホストのファイル全体である。
変更が触れないオブジェクトは同じ参照のまま新しい `present` に入る（[外部同期・VSCode 連携](./07-external-sync.ja.md) 参照）。
自分の保存の折り返し（fold-back）は reducer に届く前に除外されるため、ここに来る `SYNC_EXTERNAL` は
常に本物の外部変更である。折り返しの識別方法は [外部同期・VSCode 連携](./07-external-sync.ja.md) を参照。

**別のドキュメント**の読み込み（`LOAD_DOCUMENT`）も同じ取り込みだが、`past` を積まずに
`past` / `future` ごと捨てる。前のドキュメントのエントリを残すと、undo でその内容が
新しいドキュメントの名前の下に戻るため。
