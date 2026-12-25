> 🌐 English version: [07-external-sync.md](./07-external-sync.md)

# 外部同期・VSCode 連携

canvas は VSCode 拡張の Webview として動くとき、ホスト（拡張側）が持つ
ファイル内容と双方向に同期する。ここでは「ホスト → キャンバス」の取り込みと、
「キャンバス → ホスト」保存の折り返しで起きる競合の扱いを説明する。

## 取り込み：useSyncExternalDoc / SYNC_EXTERNAL

親（ホスト）から最新の `CanvasDoc` が Props で渡る。`useSyncExternalDoc`
（`controllers/hooks/useSyncExternalDoc.ts`）がその変更を検知し、`canvasToStateReusing` で
State に変換して、その State と doc 自身を載せた `SYNC_EXTERNAL` を dispatch する。

何が届いたかは、先に `classifyHostDoc`（`controllers/hooks/utils/classifyHostDoc.ts`）が
次の順で見分ける: マウント時の doc、別のドキュメント（`docLoadId`）、自分の保存の折り返し
（`syncNonce`）、どれでもなければ外からの編集。以下の比較と取り込みをするのは最後のものだけである。

スキップ条件:

- **初回マウント**: reducer の初期化で同じ doc を使用済みなので skip
  （dispatch すると冗長な履歴エントリが生まれる）。
- **内容が同一の doc**: 現在の `history.present` の doc とキー順を無視して比較し、
  同一なら skip。進行中のジェスチャー中断・UI state クリア・無意味な履歴エントリを避ける。

### 外部変更が触れないオブジェクトを保つ

外部変更が触れるのはたいてい数個のオブジェクトなので、doc を丸ごと作り直さない。
`canvasToStateReusing`（`states/canvas/CanvasMapper.ts`）は `canvasToState` と同じ走査で、
届いた各オブジェクトを present エントリの doc（`readCachedSnapshotDoc`）の同じ id のノードと
JSON としてキー順を無視して比べる（`isSameJsonValue`）。上の同一内容の skip もこの走査で判定する。

- **オブジェクト**は、ノードが等しく、親が同じで、ライブの状態がエントリのもののまま
  （`objects[id] === source.objects[id]`）なら、ライブの状態を保つ。その後に進んだ状態
  （ドラッグのプレビュー、フォント到着後の再計測）は作り直す。
- **グループ**は、自身のフィールドが等しく、全メンバーが同じ順で状態を保ったときだけ状態を
  保つ。それ以外はグループを作り直し（境界も計算し直す）、メンバーは個別に判定する。
- **不透明オブジェクト**は `canvasToState` と同じく毎回置き直す。
- **フォント世代**: エントリが古いテキスト計測世代で測られていれば、保った状態も
  content resizer に通し直す。

保った状態は作り直したものと等しい。エントリの doc がホスト自身のもの（`openedDoc`、
下記）なら厳密に、ローカルのコミット後ならマッパーの往復（`toState(toDoc(state))` が
`state` に等しい）によって。例外が 1 つある。何からも高さが決まらない自動高さの箱は、
保つと最後に測った高さのまま（`resizeAutoHeightStateToContent`）、作り直すと 1 行分の
フォールバックから始まる。undo と `REMEASURE_TEXT` も同じく保つので、表示は跳ばない。
保った状態には書き込まない。`LOAD_DOCUMENT` は素の
`canvasToState` で作る。同じ id でも、別ドキュメントのオブジェクトを今のものと混ぜないため。

`SYNC_EXTERNAL` と `LOAD_DOCUMENT` が作るエントリは、ホストが渡した doc をそのまま持つ
（`openedDoc`、[状態更新フロー](./06-state-update-flow.ja.md) 参照）。次の同期はまさにその doc と
比べられ、そのエントリまで undo すればそれがそのまま保存される。

取り込み前に `resetGestureState()` で進行中のジェスチャーを破棄する。

`SYNC_EXTERNAL` を受けた reducer 側の扱い（履歴境界として past を直接積み、
選択・進行中操作をリセットし viewport のみ維持）は [状態更新フロー](./06-state-update-flow.ja.md) を参照。

## 別ドキュメントの読み込み：docLoadId / LOAD_DOCUMENT

`SYNC_EXTERNAL` は past を積む＝履歴を残すので、**別のドキュメント**を同じ経路で
入れると、直後の Ctrl+Z で前のドキュメントの内容が今の名前の下に戻ってしまう。
ホストは `docLoadId` プロップで「今 `doc` に載っているのはどの読み込みか」を宣言する。
値は任意の文字列（パスでも読み込みごとのカウンタでもよい）で、別のドキュメントを
載せたときだけ変える。同一ドキュメントへの外部編集や、ホスト側 undo/redo による
同じ doc の再送では変えない。

docLoadId の変化は `syncNonce` より先に見る。変化していれば
`LOAD_DOCUMENT` を dispatch し、reducer は past / future を捨てて取り込む。
自分の保存の折り返し判定も内容一致による skip も通さない（内容が同一でも、
ホストが読み込みだと言った以上は履歴を捨てなければならない）。
プロップを渡さないホストでは、届く doc はすべて `SYNC_EXTERNAL` になる。

canvas は `doc` プロップを検証し直さない。外部から入る doc は信頼できないため、ホストが
`createCanvasParser` の検証を通した doc を渡す（`Canvas` の `doc` プロップの契約。
[データモデルと永続化](./03-data-model-and-persistence.ja.md)、[設計思想](./01-design-philosophy.ja.md) 原則 4）。

## canvas オブジェクトを開いている間

何を開いていても、ホストと受け渡すのはファイル全体である。届いた doc はファイル自身の文書に入り、開いた
キャンバスはそれに合わせられる（`syncOpenedCanvas`、`controllers/file/`）。枠が今持つ内容を引き継ぎ、
同じ内容なら何も触らず（中でのドラッグやテキスト編集も続く）、枠が消えていれば閉じる。`LOAD_DOCUMENT` と、
ホストが `viewOnly` に入ったときも閉じる。

undo のスタックを持つホスト（`onUndo` / `onRedo` を渡す VSCode）は、開いたキャンバスで押されたキーに doc で
答える。`HOST_HISTORY_REQUESTED` が先にそのキーを数えておくので、届いた doc は誰かの編集ではなく履歴の
1 段として扱われ、ほかの場所だけを変えたものなら開いたキャンバスを閉じる（誰かの編集なら閉じない）。

## 保存通知：useNotifySaveRequest

コミットで履歴を記録するとき（`recordHistoryIfNeeded`）と、undo / redo などで履歴を復元するとき
（`controllers/history/restoreHistorySnapshot.ts`）に、state の `saveRequest` が進む（`version` を 1 つ上げ、
新しい `nonce` を振る）。`useNotifySaveRequest`（`controllers/hooks/useNotifySaveRequest.ts`）はこれを受けて
親へ `onCommit(doc, saveNonce, commitInfo)` を通知する。`commitInfo.undoStepKey` はここでは常に null（`CanvasCommitInfo`）。

- **effect は `saveRequest.version` に依存する**。1 回の増加が 1 件の保存要求になる。
- **送る内容は、送る時点の最新の state から読む**。layout effect で更新する `stateRef` から読み、
  要求を出した render のクロージャの state は使わない。送信を遅らせても最後のコミットを送るため。
- **送る doc は `history.present` から作る**。state をもう一度変換しない。
- **送るタイミングは `createSaveRequestScheduler`（`controllers/hooks/utils/`）が決める**。通常のコミットは
  すぐ送る。集約チェーン中のコミット（キーリピートのナッジなど）は保留し、keyup・ウィンドウの blur・
  アンマウントのどれかで送る（そうしたイベントが来ない経路のために、時間による保険もある）。
- **各 nonce は最大 1 回だけ送る**（`createNonceDeliveryGuard`）。境界イベントでの送信が、そのコミット自身の
  予約より先に走ることがあるため。
- `onCommit` は ref 経由で呼び、親が毎 render 新しい関数を渡しても再発火しないようにしている。

## saveNonce による折り返しの識別（#29）

問題: キャンバスが保存 → ホストがファイルを書き換え → その変更が `doc` として
**自分自身にエコーバック**される。これを通常の外部変更として扱うと、自分が今行った操作が
履歴境界として積み直され、UI state がリセットされてしまう。

対策: 保存時に `saveNonce` を発行して `onCommit` で渡し、ホストはそれをそのまま
`syncNonce` として返す。突き合わせは `useSelfSaveNonceTracker` が保持する
**未消化 nonce のセット**で行う（`controllers/hooks/utils/createSelfSaveNonceTracker.ts`）。

- `useNotifySaveRequest` が配信した nonce を `register` する。
- 折り返しの `syncNonce` は `classifyHostDoc` が `consumeIfSelfSave` で照合し、
  一致（自分の保存の折り返し）なら **dispatch せず破棄**する。エコーは新情報を
  持たず、キャンバス側が正本なので何も更新しない（進行中ジェスチャーも中断しない）。
- 未登録の nonce（外部からの本物の変更）は `SYNC_EXTERNAL` を dispatch し、
  reducer が履歴境界として処理する（past に積み、UI state リセット）。

単一値ではなくセットで持つのがポイント。保存が重なって折り返しが前後した場合
（例: リモート FS）、単一値だと後発コミットの nonce で上書きされ、先発の折り返しが
外部変更と誤判定される。直近 ≤1024 件（文章の文書は 1 文字ごとに保存するので、多くが途中にありうる）を保持することで順序の入れ替わりに頑健になる。
