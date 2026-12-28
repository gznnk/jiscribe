> 🌐 English version: [06-state-update-flow.md](./06-state-update-flow.md)

# 状態更新フロー（Reducer）

`CanvasState` のすべての更新は `canvasReducer`（`controllers/reducer/canvasReducer.ts`）を
通る。各ジェスチャー・コマンドはここで純粋関数のハンドラへ振り分けられ、新しい state を返す。
この「全体の遷移を 1 か所で組み立てる」方針は [設計思想](./01-design-philosophy.ja.md) の原則 3 に基づく。

## アクション一覧

`CanvasAction`（`controllers/reducer/CanvasActions.ts`）は reducer が受け取るすべてのアクションのユニオンで、
各アクションの意味は同ファイルの型定義に書いてある。主なアクションと委譲先:

| アクション                  | 役割                                                                                  | 委譲先                                                                                                                                 |
| --------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `GESTURE`                   | ポインタ/ホイール由来のジェスチャー                                                   | `handleGesture` → [ジェスチャシステム](./04-gesture-system.ja.md)                                                                      |
| `COMMAND`                   | ショートカット/メニュー/ツールバーのコマンド（undo/redo 含む）                        | `handleCommand` → [コマンドシステム](./05-command-system.ja.md)                                                                        |
| `PASTE`                     | クリップボードデータの適用                                                            | `handlePaste`                                                                                                                          |
| `PLACE_IMAGES`              | 落とされたか選ばれた画像の配置（ホストが `src` を答えた後）                           | `handlePlaceImages`                                                                                                                    |
| `STYLE_INTENT`              | ObjectMenu / プロパティサイドバーが述べる 1 つのスタイル編集（プレビュー / コミット） | `applyStyleIntent` → [スタイルシステム](./10-style-properties.ja.md)                                                                   |
| `TRANSFORM_PROPERTY_UPDATE` | プロパティサイドバーの枠の数値入力（プレビュー / コミット）                           | `handleTransformPropertyUpdate` → 変形ドラッグと同じリサイズ / 回転ユーティリティ                                                      |
| `DOCUMENT_PROPERTY_UPDATE`  | プロパティサイドバーのキャンバス節（プレビュー / コミット）                           | `applyDocumentProperty` — `state.background` か `state.view` の 1 項目を書く（`mergeViewDoc` で正規化）。`null` で消してホストに任せる |
| `META_PROPERTY_UPDATE`      | プロパティサイドバーのオブジェクトの `meta` 入力（プレビュー / コミット）             | `handleMetaPropertyUpdate`                                                                                                             |
| `SYNC_EXTERNAL`             | 外部（ホスト）からの doc 取り込み                                                     | → [外部同期](./07-external-sync.ja.md)                                                                                                 |
| `LOAD_DOCUMENT`             | 別ドキュメントの読み込み（履歴を捨てる取り込み）                                      | → [外部同期](./07-external-sync.ja.md)                                                                                                 |
| `END_TEXT_EDIT`             | テキスト編集の確定 / キャンセル                                                       | 確定は `commitTextEditIfNeeded`。キャンセルは編集状態を捨てるだけ                                                                      |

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
履歴のエントリは host が渡した doc そのものになる。undo・redo・履歴の巻き戻しは確定を
通るが、group の `structure` の段だけは何もしない。履歴の 1 件を丸ごと採り入れた遷移で、
そこにある子 1 個の group も記録された文書の一部だからである。ドラッグの objects が開いた時点の
もの（`drag.objectsBeforeDrag`）に戻った遷移でも何もしない。Alt ドラッグが複製を取り消して離した遷移がこれに当たる
（[ジェスチャーシステム](./04-gesture-system.ja.md)の「Alt ドラッグで選択を複製する」参照）。
段の見分け方は `groupStructureSettleStep` にある。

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
`background` / `view` / `opaqueObjects`）を、コピーせずコミットした状態と共有して持つ。
undo / redo / revert はその `source` をそのまま戻す（`restoreHistorySnapshot`）ので、
入れ替えで変わらないオブジェクトは同一性を保つ。下流のオブジェクト単位のキャッシュ
（メモ化した描画・コネクターの経路・テキストのレイアウト）はヒットし続け、入れ替え後の
整合パスも参照で比較して変わったものだけに手を入れる。カメラの追従
（`calcViewportToRevealHistoryChange`）も 2 つのエントリがコミットしたオブジェクトマップを参照で
比べるので、その後の再計測で新しくなった箱は変更と読まれない。

- **Doc は present のエントリだけが持つキャッシュ。**`readCachedSnapshotDoc` が最初の読み出し
  （保存・外部同期の比較）で組み立ててエントリにメモ化する。`present` を離れるエントリは
  書き換えず、キャッシュを外した複製（`dropDocCache`）に置き換えるので、past と future は
  状態だけを持つ。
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
変更が触れないオブジェクトは同じ参照のまま新しい `present` に入る（[外部同期・VSCode 連携](./07-external-sync.ja.md) 参照）。
自分の保存の折り返し（fold-back）は reducer に届く前に除外されるため、ここに来る `SYNC_EXTERNAL` は
常に本物の外部変更である。折り返しの識別方法は [外部同期・VSCode 連携](./07-external-sync.ja.md) を参照。

**別のドキュメント**の読み込み（`LOAD_DOCUMENT`）も同じ取り込みだが、`past` を積まずに
`past` / `future` ごと捨てる。前のドキュメントのエントリを残すと、undo でその内容が
新しいドキュメントの名前の下に戻るため。

## ファイルの上に開いた canvas オブジェクト

`canvas` オブジェクトは、置かれている文書の上では表示だけである。開くと（ダブルクリック・Enter・
選択メニューのボタン）、持っている文書が専用の画面に出て、普通のキャンバスとして編集できる。
`canvasReducer` が知る文書は 1 つのままで、`<Canvas>` の根の reducer である `canvasDocumentsReducer`
（`controllers/documents/canvasDocumentsReducer.ts`）が、メインの文書（`main`）と開いたもの
（`opened.state`）の 2 つの `CanvasControllerState` を持ち、アクションを対象の側の
`canvasReducer` に通す。両方に関わることは同じ 1 アクションの中で済ませる。

- **開いたキャンバスでの編集は、ファイルの編集 1 回になる**（`recordOpenedCommit`）。枠の `doc` が
  開いている文書に置き換わり、履歴のエントリと保存要求が 1 つずつできる。
- **開いたキャンバスの中の `canvas` は、その画面と入れ替わりに開く。**`opened.path` が外から順に開いた
  `canvas` を並べ、state を持つのは最後の 1 つだけ。外側のものはカメラだけを残す。戻るのは 1 つずつで、
  外側のキャンバスはメインの文書から作り直す。どの編集も、メインの文書にもう入っているためである。
- **履歴はファイルの 1 本だけ。**開いた側の state も同じ `history` オブジェクトを持つので、undo / redo は
  実行できるかどうかをそこで判定できる。実行すると `CanvasControllerState.crossDocumentRequest` を立て、
  ファイルの履歴が動く。開くことと戻ることも、1 つの文書だけではできないので同じ経路を通る。
- **undo が変えたものを見せる。**開いている文書を変えた段なら開いたまま。それ以外だけを変えた段なら、
  変えた文書まで 1 つずつ戻る（いちばん外はメインの文書）。
- **閉じた画面からのアクションは捨てる。**開くたびに `openKey` が変わるので、残ったタイマーやフレームが
  次に開いたものへ届くことはない。

`<Canvas>` は文書ごとに `CanvasScreen` を描く。メインの画面は、開いた画面の下に `inert` かつ
完全に透明なまま残す。戻っても何も読み込み直さず、開いている間もファイル全体を書き出せる。
`visibility` や `display` では隠さない。両方の画面が同じ id で描く `<defs>` が隠れた側に解決され、
寸法も測れなくなるためである。見えない間は描画を更新しない（`useDrawnState`）。開いた側での編集は、
戻ったとき、またはファイルを書き出すときに枠の中へ描く。

2 つの画面では同じ場所に同じボタンがあるとは限らない。素早い連打の途中で画面が切り替わったとき、
続きの押下が今そこにあるものを押してはならない。`usePressRunGuard` は、undo / redo の上の連打なら同じ
コマンドとして続け、それ以外の連打なら残りを捨てる。
