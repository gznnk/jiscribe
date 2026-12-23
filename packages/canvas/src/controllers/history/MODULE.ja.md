> 🌐 English version: [MODULE.md](./MODULE.md)

# undo の履歴

undo の履歴は、キャンバスが行き来できる、コミット済みの文書のスタックである。
エントリはそれぞれその時点でコミットされた状態を持ち、そのうち 1 つが present である。
エントリが何を持つか、持つ側が守る不変条件は、`controllers/CanvasTypes.ts` の
`DocSnapshot` と `HistoryState` の JSDoc が正本である。エントリがいつ記録され、いつ
2 つの編集が 1 つにまとまるかは、
[docs/06-state-update-flow.ja.md](../../../docs/06-state-update-flow.ja.md) の
「履歴記録」と「連続操作の集約」が正本である。このファイルでは繰り返さない。

## ファイルの置き場所

`controllers/history/` の下（このフォルダ）。誰が頼むかによらず、エントリを作る・読む・
キャンバスを別のエントリへ移すものと、その中の入れ子の文書を状態と相互に変換するもの:

- `resolveDocSnapshot.ts` — コミット済みの状態から作るエントリ
  （`createDocSnapshotFromState`）、Doc として読んだエントリ（`resolveDocSnapshot`）、
  present を離れた後に持たれる形のエントリ（`dropDocCache`）
- `projectSnapshotToScope.ts` — どこでコミットされたエントリでも、外側から、または canvas
  図形の中から見た文書として、また保存のためにファイル全体として読む
- `nestedDocStateMemo.ts` — 入れ子の文書ごとの状態。その読み出しが同じオブジェクトを返す
  ためのもの
- `measureNestedCanvas.ts` — canvas 図形の文書の状態と、その枠が文書を描く縮尺と位置（fit）
- `replaceNestedDocument.ts` — canvas 図形 1 つの文書を差し替えた外側の文書。差し替えた文書の
  状態には、渡したものをそのまま使う
- `restoreHistorySnapshot.ts` — undo・redo・revert が共通で行う 1 つの遷移と、その
  2 つのガード（`canOfferHistoryNavigation`・`canNavigateHistory`）
- `calcViewportToRevealHistoryChange.ts` — その遷移で変わったものを見せるために
  カメラをどこまで動かすか

`controllers/` の下のほかの場所（以下のパスはそこから）:

- `CanvasTypes.ts` — モデル。`DocSnapshot`・`DocSnapshotSource`・`DocSnapshotScope`・
  `HistoryState`・`HistoryCoalesce`
- `utils/commitEdit.ts` — 書き手が「文書を編集した」と伝える方法。これがエントリを
  記録させる

## 使う側に残すもの

履歴をいつ動かすかを決めるコードは、決める側に残し、ここには置かない。コミットの後に
エントリを記録する処理（`recordHistoryIfNeeded`）と、文書を取り込む case・マークまで
戻す case は `reducer/canvasReducer.ts` にある。コマンドは `commands/history/`、
ホスト向けのハンドル（`ref.current.history`）は `handles/useHistoryHandle.ts` である。
`hooks/useNotifySaveRequest.ts` と `hooks/useSyncExternalDoc.ts` は、保存と、ホストの
文書との比較のために present のエントリを Doc として読む。これらもその例で、一覧ではない。

## このフォルダが単独の lint の層である理由

`restoreHistorySnapshot` は、復元したオブジェクトがまだ持っているものを
`controllers/selection/` を通して選び直すので、このフォルダは選択より上にある。一番下の
利用者は `commands/history/` なので、`commands` のすぐ下に置いている
（`eslint.config.js` の `CONTROLLER_LAYERS`）。
