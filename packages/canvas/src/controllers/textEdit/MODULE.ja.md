> 🌐 English version: [MODULE.md](./MODULE.md)

# テキスト編集のセッション

テキスト編集のセッションは、1 つのオブジェクトのテキストスロットがエディタで開いている
間のことである。開いている間、入力された内容はキャンバスのモードに下書きとして持たれ、
オブジェクトはセッションが確定するまで最後に確定したテキストを持ち続ける。下書きが
何を持つか、セッションを書き換える側が守る不変条件は、`controllers/CanvasTypes.ts` の
`TextEditDraft` と `CanvasMode` の JSDoc が正本で、このファイルでは繰り返さない。

## ファイルの置き場所

`controllers/textEdit/` の下（このフォルダ）。誰が頼むかによらず、セッションを読む・
描く・確定するもの:

- `readOpenTextEdit.ts` — 開いているセッションと、その編集対象の組。下書きは `mode`
  から、オブジェクトとスロットは `selection` から取る
- `commitTextEditIfNeeded.ts` — 下書きをスロットに書いてセッションを閉じる。テキストが
  無くなると残らないスロットは、kind の `delete` が受けるならパーツとして削除する
- `graftTextEditDraft.ts` — 編集中のスロットに下書きを書き込んだオブジェクトのマップ。
  セッションが開いている間に描かれるのはこれである
- `applySlotFieldsAlongsideText.ts` — 下書きが持つスロットの項目の合成。描画と確定が
  同じ 1 つを使う

`controllers/` の下のほかの場所（以下のパスはそこから）:

- `CanvasTypes.ts` — モデル。`TextEditDraft` と、`CanvasMode` の `"textEdit"` の場合
- `utils/uiState/readTextEditDraft.ts` — 持ち主を伴わない下書き

## 使う側に残すもの

自分の目的のためにセッションを開く・進める・読むコードは、その目的の側に残し、ここには
置かない。セッションを更新する・次へ進める・終えるアクションと reducer の case は
`reducer/` に、コマンド（セッションを開くものを含む）は `commands/text/` に、エディタと
そのレイヤーは `ui/editors/` にあり、エディタを reducer につなぐ hook は
`hooks/useTextEditSession.ts` である。`style/walk/readOpenTextEditForStyle.ts`
（スタイルの走査が読むセッション）と
`gestures/handlers/utils/commitTextEditIntoDragSnapshot.ts`（キャンバスの内容を扱う
ハンドラが走らせる確定。ドラッグが開いていればその開始時のスナップショットにも書く）も
その例で、一覧ではない。

## `readTextEditDraft` がこのフォルダに無い理由

`readOpenTextEdit` はオブジェクトとスロットを `controllers/selection/readers/` を通して
見つけるので、逆向きにも値を import すると 2 つのフォルダが互いに依存することになる。
それでも `controllers/selection/writers/reconcileSelection.ts` は下書きが開いているかを
知る必要があり、そのために `readTextEditDraft` を使う。この読み取りは `mode` だけを読み、
選択から何も import しないので、制御層の一番下の `controllers/utils/` の中の `uiState/` にある。
