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

## 導出するレイアウト

オブジェクトが持つものを変えうる遷移は、どれも `reconcileDerivedLayout` で終わる。内容から決まる箱を
測り直し（`reconcileObjectContentSizes`）、その遷移が触れた列を、測り直した箱で積み直す
（`reconcileFlowLayouts`）。列は、自分が積む group を group のキャッシュした枠で測り、その枠は group の中の
ドラッグでは `dragEnd` まで変わらない。そうした group の中の図形を移動・変形するドラッグの間は、代わりに
group をドラッグ開始時の外接箱の左上に留め、その角から、今その group が持つ図形の右端・下端までとして
測る。そのため後ろの子は毎フレーム積み直され、列の高さも追従する。角より上や左へ出した図形は何も動かさない。
後ろの子を前のフレームと同じ位置に積んだフレームは、前のフレームのオブジェクトを返す（`keepUnmovedObjects`）。
`dragEnd` ではハンドラーが group の枠を計算し直し、列はその枠で group を置き直す。図形を角より上や左へ
出していたなら、ここで group 全体がずれる。図形をフローへ入れうる移動ドラッグの間は、図形を抜き出した元の列を
`dragEnd` まで積み直さない（[ジェスチャシステム](./04-gesture-system.ja.md)）。

## 履歴記録（commitVersion）

「永続化・undo の対象になる変更」が起きたハンドラは、結果 state の `commitVersion` を
インクリメントする。`canvasReducer` は対象アクションの後に `recordHistoryIfNeeded` を呼び、
**`commitVersion` が前の state から変化していれば** 履歴を記録する（同時に `saveRequest` の `version` を進め、
新しい `nonce` を振って保存要求を出す。[外部同期・VSCode 連携](./07-external-sync.ja.md) 参照）。

- doc を編集した書き手が、書いたときだけ自分で `commitVersion` を進める（`commitEdit`）。
  ドラッグの書き手は `dragEnd` で、コマンドは `execute` の中で、編集する click は
  その click で進める。`handleGesture` の close-out（`dragEnd` / `click` /
  `doubleClick`。[Gesture System](./04-gesture-system.ja.md) 参照）は COW ビューの
  平坦化とドラッグ用の記録の破棄だけを行い、版を進めない。したがって「最小サイズ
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

- **Doc は present のエントリだけが持つキャッシュ。**`resolveDocSnapshot` が最初の読み出し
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
