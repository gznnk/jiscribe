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
キャンバスを別のエントリへ移すもの:

- `createDocSnapshotFromState.ts` — コミット済みの状態から作るエントリ
- `readCachedSnapshotDoc.ts` — Doc として読んだエントリ（`readCachedSnapshotDoc`）と、
  present を離れた後に持たれる形のエントリ（`dropDocCache`）
- `recordHistoryIfNeeded.ts` — コミットした遷移のエントリを記録する。直前のエントリに
  まとめることもある
- `restoreHistorySnapshot.ts` — undo・redo・revert が共通で行う 1 つの遷移と、その
  2 つのガード（`canOfferHistoryNavigation`・`canNavigateHistory`）
- `calcViewportToRevealHistoryChange.ts` — その遷移で変わったものを見せるために
  カメラをどこまで動かすか

`controllers/` の下のほかの場所（以下のパスはそこから）:

- `CanvasTypes.ts` — モデル。`DocSnapshot`・`DocSnapshotSource`・`HistoryState`・
  `HistoryCoalesce`
- `utils/commitEdit.ts` — 書き手が「文書を編集した」と伝える方法。これがエントリを
  記録させる

## 使う側に残すもの

履歴をいつ動かすかを決めるコードは、決める側に残し、ここには置かない。`recordHistoryIfNeeded` を
呼ぶところと、文書を取り込む case・マークまで戻す case は `reducer/canvasReducer.ts` に
ある。開いた `canvas` オブジェクトでの編集を記録し、履歴が動いたときにそちらを合わせるのは
`documents/` である。コマンドは `commands/history/`、
ホスト向けのハンドル（`ref.current.history`）は `handles/useHistoryHandle.ts` である。
`hooks/useNotifySaveRequest.ts` と `hooks/useSyncExternalDoc.ts` は、保存と、ホストの
文書との比較のために present のエントリを Doc として読む。これらもその例で、一覧ではない。

## このフォルダが単独の lint の層である理由

`restoreHistorySnapshot` は、復元したオブジェクトがまだ持っているものを
`controllers/selection/` を通して選び直すので、このフォルダは選択より上にある。一番下の
利用者は `commands/history/` なので、`commands` のすぐ下に置いている
（`eslint.config.js` の `CONTROLLER_LAYERS`）。
