> 🌐 English version: [05-command-system.md](./05-command-system.md)

# コマンドシステム

ショートカットキー・コンテキストメニュー・ツールバーから実行される操作を、
Command パターンで一元管理するしくみ。

## CommandRegistry：3 つの入口が同一経路を通る

操作ロジックを `Command` に集約し、ショートカット / メニュー / ツールバーのどれから呼ばれても
**同じ Command を `dispatch({ type: "COMMAND", commandId })` で実行する**。

```
ショートカットキー ┐
コンテキストメニュー ┼─ dispatch({type:"COMMAND", commandId}) ─→ canvasReducer
ツールバー         ┘        │
                            ▼
                  handleCommand(state, commandId, registries)
                            │
                  registries.command.get(id) → Command.execute(state, registries) ⇒ 新しい state
```

これにより操作ロジックの重複がなくなり（DRY）、`GESTURE` と同じ Reducer パターンに
統合される（[状態更新フロー](./06-state-update-flow.ja.md)）。

### Command 型

コマンドの定義は `Command`（`commands/CommandTypes.ts`）。ID・メニューに出すラベル・任意の
ショートカット（mac / win / 既定を個別に指定できる）に加えて、次の 2 つの関数を持つ。

- `canExecute` … 今の state で実行できるかを返す。メニュー項目の有効/無効や UI 表示に使う
- `execute` … 新しい state を返す純粋関数（副作用なし）。**省略できる**。クリップボードを非同期に
  読む Paste のように純粋な状態遷移にできないコマンドは、定義（ラベル・ショートカット）だけを
  登録し、実行は `useKeyboardShortcuts` の `callbacks` で配線する

どちらも state（`CanvasControllerState`）とキャンバスのレジストリ束（`ICanvasRegistries`）を受け取る。
`execute` が純粋関数なので、Command 単体でテストできる（[テスト](./09-testing.ja.md)）。
メインスレッドを長く塞ぐコマンドは、プラグインのものも含めて `busyLabel` を宣言でき、どの入口からの押下でもその文言のインジケーターを描いてから実行する。

### 主要コンポーネント

- `CommandRegistry`（`commands/CommandRegistry.ts`）… キャンバスごとに 1 つあり、レジストリ束の `registries.command` として引く。ID で引く `get`、キーイベントに一致するコマンドを全て返す `findAllByShortcut` など
- `handleCommand`（`commands/handlers/handleCommand.ts`）… `busyLabel` を宣言したコマンドは保留として記録し、インジケーターを描いた後に `RUN_PENDING_COMMAND` が走らせる。それ以外は同じファイルの `executeCommand` に渡し、`get` で引いたコマンドが `execute` を持たないとき、または `isCommandRunnable` が拒んだとき（下記のカテゴリの関門、続いて `canExecute`）は state をそのまま返し、それ以外は `execute` を呼ぶ
- `useKeyboardShortcuts`（`hooks/`）… keydown を `findAllByShortcut` で解決し、`canExecute` が通った最初の 1 つを dispatch（プラグインが足したコマンドは組み込みより先に問う）（どれも通らなければキーはブラウザへ渡す。入力フィールド上では無効化）。`callbacks` に実行を渡されたコマンドはそちらを呼ぶ。プレビュー中とポインターを押している間（下記）は、view 以外のコマンドが取るキーを実行せずに握りつぶす
- `CommandUtils`… プラットフォーム判定・`getPlatformShortcuts` / `formatShortcut`（`⌘A` ↔ `Ctrl+A`）
- 登録は `registries/`（`initializeCommands`）でまとめて行う

## カテゴリと収録コマンド

コマンドは目的別にディレクトリ分割されている（`controllers/commands/` 配下。例: `selection/`・`arrange/`・`view/`）。
組み込みコマンドは、`ALL_COMMANDS`（`controllers/registries/initializeCommands.ts`）を正本とする一覧と、そのキャンバスの文書定義が要るので `initializeCommands` がキャンバスごとに作る `routeConnectors` からなる。
キャンバスはまずそれを、続いて各プラグイン自前のもの（`CanvasPlugin.commands`）を宣言順に登録するので、登録される集合は両者の和になる。
`createCanvasRegistries` は既定でそのすべてを登録し、設定で有効なコマンドを絞った場合はその部分集合だけを登録する。

`Command.category` は UI 上のグルーピングに使う分類で、取りうる値は `CommandTypes.ts` にある。
実行の関門も兼ね、ドラッグ中とプレビュー中は `"view"` のコマンドしか実行されない（`commands/utils/isCommandRunnable.ts`。カテゴリの無いプラグインのコマンドも止まる）。
キーボードショートカットは、ポインターを押したままドラッグの閾値に届く前でも（`CanvasControllerState.isPressHeld`）同じコマンドを拒む。押下がそのまま、コマンドの変えた state をドラッグし始めないためで、この関門はキーボードの入口にだけあり reducer には無い（効かない入口は `useKeyboardShortcuts` が `isPressHeld` を読む箇所に挙げてある）。
ディレクトリ構成の方が細かいのは、実装上の整理単位だからである。

## Undo / Redo（history）

履歴は `CanvasControllerState`（`controllers/CanvasTypes.ts`）の `history`（`past` / `present` / `future`）として持つ。
コミットが必要な操作で `commitVersion` が進むと、`canvasReducer` が `present` を
`past` に積んで履歴を記録する。連続操作（連続ナッジ等）は時間ウィンドウ内で 1 エントリに
集約される。記録・集約の詳細は [状態更新フロー](./06-state-update-flow.ja.md) を参照。

`Undo` / `Redo` は通常のコマンドで、他のコマンドと同様に `COMMAND` アクション（`handleCommand`）
経由で実行され、その `execute` が `past` / `future` から `present` を復元する（専用の
`UNDO` / `REDO` アクションは存在しない）。

### `canvas` 図形に出入りするキー

`canvas` 図形は自分の文書を持ち、その場で編集する（[状態更新フロー](./06-state-update-flow.ja.md)
の「canvas 図形の中の編集」）。出入りは 3 つのコマンドが受け持つ。

- `enterCanvas`（Enter）は、選択がその `canvas` 図形 1 つだけのときに中に入る。この図形はテキストを
  持たないので、`start-text-edit` が同時にキーを取ることはない。
- `leaveCanvas`（ショートカット無し）は、中で何を選んでいても何を開いていても外に出る。テキスト編集は確定し、
  構えたツールは下ろす。ツールバーの戻るボタンが実行する。
- `escapeCanvas`（Escape）は、他にキーを取るものが無くなったら外に出る。Escape はテキストエディタ・
  選んだ部分・図形・canvas の順に 1 段ずつ抜けることになる。開いているカテゴリフライアウトや
  「その他の図形」ポップオーバーを閉じるのと、構えたツールを下ろすのが先なのは、外にいるときと同じ。

外に出るコマンドが 2 つあるのは、1 つのキーで同時に実行できるコマンドは 1 つだけという決まりがあり、図形を
選んでいる間の Escape は `escapeSelection` のものだが、ボタンはそのときも効く必要があるため。`enterCanvas` と `escapeCanvas` は、
モーダルとコンテキストメニューが開いている間も実行できない。3 つとも `"edit"` のコマンドである。`"view"` だと
押下中やドラッグ中にも走り、その続きがもう一方の文書のものを対象にしてしまう。

### path を開いている間のキー

polyline / polygon の頂点を 1 つずつ置いている間（`mode.path`。[ジェスチャーシステム](./04-gesture-system.ja.md)参照）は、
Enter と Escape で確定し（`finishPathDraw`）、Backspace・Delete・Ctrl/Cmd+Z で直前の頂点を取り消す
（`removeLastPathPoint`。最後の 1 点を取り消すとツールは構えたまま残る）。普段これらのキーを取るコマンド
（`escapeSelection`・`escapeCanvas`・`start-text-edit`・`enterCanvas`・`delete`・`undo`）は、選択の有無を問わず path を開いている間は
実行できず、`deselectAll` と `redo` も同じ。ツールバーの undo / redo は無効に見え、ホストの履歴ハンドルは
undo・redo・revert を断る。キーの行き先は `canExecute` だけで決まる。例外はホストの `onUndo` で、
`canExecute` を見ずに呼ばれるため、path を開いている間に Ctrl/Cmd+Z がそちらへ行かないことは
`ALL_COMMANDS` の並びで守っている（冒頭のコメント参照）。ホストの `onRedo` には Ctrl/Cmd+Shift+Z と
Ctrl/Cmd+Y が今までどおり届く。

## クリップボード：copy / cut / paste / duplicate

`copy` / `cut` は選択を内部クリップボード（state の `internalClipboard`）へ書き、`useClipboardWrite` が
それをシステムクリップボードへ書き出す。`paste` はシステムクリップボードを読み出し（読めないか不正なら
内部クリップボードを使う）、`PASTE` アクションで適用する（`useClipboardPaste` → `handlePaste`）。
`duplicate` はクリップボードを介さずに選択を複製する。Alt を押して始めた移動ドラッグも同じ手順で複製する
（`insertSelectionDuplicates`。[ジェスチャーシステム](./04-gesture-system.ja.md)の「Alt ドラッグで選択を複製する」参照）。

> **untrusted 入力の検証**: クリップボード経由で外部から入る JSON は信頼できないため、貼り付けの
> 境界で検証する（[設計思想](./01-design-philosophy.ja.md) の「境界での防御」）。`useClipboardPaste` は
> 読み出した JSON を `isClipboardData`（`commands/selection/ClipboardData.ts`。各オブジェクトを
> `ObjectStateValidatorRegistry` で検証する）に通し、通らないものは採らない。入れ子のキャンバスが
> 持つ doc は、続けて自キャンバスの図形セットで doc 全体の検査にかけ（`normalizeClipboardNestedDocs`）、
> 1 つでも通らなければ貼り付け全体を採らない。`handlePaste` は貼り付けるオブジェクトの `features` を、運ばれてきた値ではなく自キャンバスのレジストリから付け直す。
> 関連 issue: **#40 / #46**。
