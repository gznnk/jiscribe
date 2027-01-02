> 🌐 English version: [CONTRIBUTING.md](./CONTRIBUTING.md)

# コントリビュートガイド

Jiscribe に興味を持ってくれてありがとう。このドキュメントは、変更をマージするまでに
必要なことをまとめたものである。

## コントリビュートの受け付け方

**Issue は事前の相談なしに歓迎する。** バグ報告、質問、機能の提案、「この API は
使いづらい」といった指摘まで、送ってもらえるものの中でいちばん役に立つ。立てる前に
満たすべき条件は何もない。

**Pull Request は事前に合意したものだけ受け付ける。** まず Issue を立て、その変更を
入れたいという返答を待ってほしい。合意のない Pull Request は、コードの出来にかかわらず
この節を案内してクローズする。

パッチの質を疑っているわけではない。Jiscribe のメンテナは 1 人であり、エンジンの設計は
まだ動いている。他人のコードは、レビューし、その後も保守し続けるコストが自分で書くより
大きい。先に Issue で合意しておけば、そもそもマージされない変更に互いの時間を使わずに済む。

## セットアップ

```bash
pnpm install
pnpm dev:examples   # http://localhost:5174/
```

CI が使うのは Node.js 22 と pnpm 11。`npm` と `yarn` では動かない。これは pnpm
ワークスペースであり、パッケージ間は `workspace:*` で依存しているためである。

## Pull Request を出す前に

ここから先は、変更が Issue で合意済みであることを前提とする。以下をすべて実行し、
通ることを確認する。

```bash
pnpm lint --fix
pnpm format
pnpm typecheck
pnpm dep:check
pnpm lint
```

そのうえで、触った範囲に応じて次を実行する。

- **どのパッケージでも** — そのパッケージのユニットテストを流す:
  `pnpm --filter @jiscribe/canvas test`
- **挙動または描画** — 触った対象を所有するスイートの e2e を流す。実ランタイムの
  スイート 11 本のうち 10 本が Playwright で、`packages/canvas/e2e/`（コア）、
  `plugins/<name>/e2e/`（そのプラグイン単体）、`apps/canvas-examples/e2e/`
  （8 プラグイン同居）に分かれている。11 本目は下の VSCode 拡張のもので、
  ブラウザではなく本物の VSCode を動かす。
  - `packages/canvas/src/{gestures,controllers,rendering,states}` — スイート全体
    ではなくキーワードで関連スペックだけを絞る:
    `pnpm --filter @jiscribe/canvas test:e2e specs/shapes/connector`
  - プラグインの図形 — そのスイート全体を流す（数本しかない）:
    `pnpm --filter @jiscribe/plugin-uml-shapes test:e2e`
  - プラグインの登録・ツールバーの合成・`svgDefs` —
    `pnpm --filter canvas-examples test:e2e`
- **VSCode 拡張** — その e2e スイートも流す: `pnpm --filter jiscribe test:e2e`。
  拡張をビルドしたうえで本物の VSCode（`engines.vscode` の下限 `1.85.0` と
  `stable` の両方）を起動し、`apps/vscode-extension/e2e/` のスイートを
  実行する。生きた API でしか確かめられないもの——拡張の起動、キャンバスファイルが
  どのエディタで開くか、診断、そして自分の書き込みのエコー判定が前提にしている
  ドキュメントの挙動——を対象にしている。拡張がテスト時だけ返すブリッジ
  （`activate` は `vscode.ExtensionMode.Test` のときにしか返さない）越しに、
  Webview 起点の操作——キャンバスのコミットを投げ、拡張が何を書き戻し何を送り返すかを
  見る——も動かせる。`.jis.png` / `.jis.svg` の保存が待つ描画要求に代わりに答えることで、
  画像エディタ——保存、隠れたタブからの保存が採るフォールバック、それが残した画像の
  修復、そして復元——も対象に入っている。VSCode 本体は初回に
  `apps/vscode-extension/.vscode-test/` へダウンロードされる。画面が必要で、WSLg
  があればそのまま動く。ヘッドレスな環境ではコマンドの前に `xvfb-run -a` を付ける。
  `$XDG_RUNTIME_DIR` が実在しないディレクトリを指していると、起動前に理由付きで
  失敗する。`1.85.0` は IPC のソケットをそこにしか作れず、無ければ `EACCES` で
  起動できないため（新しい VSCode は tmpdir へ逃げる）。`XDG_RUNTIME_DIR=$(mktemp -d)`
  を前置すればよい
- **図形または AI 向けメタデータ**（新しい図形、`ObjectFeatures`、`description`、
  `defaults`） — `pnpm generate:schema` で AI 向けアセットを再生成してコミットする。
  さもないと差分によって CI の `check:schema` が落ちる
- **アプリが利用するもの** — ビルドする: `pnpm build:examples` または
  `pnpm build:vscode`

テストは 2 層ある。新しいテストをどこへ置くかは、どちらの層かで決まる。ユニット
テストは vitest で、`src/**/__tests__/` に併置し、パッケージの `test` スクリプトで
走り、リポジトリ全体の `pnpm test` に乗る。本物のランタイム（ブラウザ、VSCode）を
要するものはパッケージ直下の `e2e/` に置く。`src/` の外に出すのはパッケージの
vitest に拾わせないためで、`test:e2e` スクリプトから、そのランタイムに合う runner で
起動する。型チェックはパッケージの `tsconfig.json` の `include` に `e2e` を並べて
効かせ、`pnpm test` には乗せない。パッケージのテストの入口はこの 2 つだけ
（`test:watch` や `test:e2e:ui` のような派生はよいが、第 3 の層は作らない）。
それによってリポジトリルートの `pnpm test` と `pnpm test:e2e` がそれぞれ 1 つの
ことを意味する。例外はベンチマークで、合否ではなく数字を出すものなので両層の外に
置き、`bench` スクリプトから走らせる（[09-testing](packages/canvas/docs/09-testing.ja.md#ベンチマークvitest-bench) 参照）。

e2e スイート全体は重い。`main` を対象とした Pull Request では CI が実行する。

## リンターが強制するアーキテクチャルール

これらはスタイルの好みではなく、違反すると ESLint がビルドを落とす。

- **プラグインは外部である。** `plugins/*/src` と `plugins/*/e2e` 配下のコードが import してよいのは
  `@jiscribe/canvas-sdk` と、その `/doc`・`/tools` エントリポイントだけで、これらは
  渡す名前を 1 つずつ名指しする。`@jiscribe/canvas`・`@jiscribe/doc` の直接の import や
  `src/` パスへの参照は拒否される。図形オーサリングでサポートされる唯一の窓口が
  `@jiscribe/canvas-sdk` である。
- **`@jiscribe/doc` の深い import をしない。** ルートから取る。テスト用の
  キットだけは `./testing` から取る。
- **ドキュメント層はヘッドレスを保つ。** `packages/doc`（ドキュメントモデル・
  プラグイン契約・パーサー・ops・テキスト計測・ファイル I/O）、および canvas-sdk と
  プラグインの同等の層は、`react`、`react-dom`、`@emotion/*`、`@jiscribe/canvas`、
  presentation / controller / state の各層を import してはならない。これによって
  ドキュメント層は VSCode 拡張ホストや Node プロセスの中でも動く。
- **import はパッケージルート経由で。** `@jiscribe/geometry` を使い、
  `@jiscribe/geometry/src/...` は使わない。
- **Doc↔State 境界で二重キャストをしない。** `packages/canvas/src/states` と
  `packages/doc/src/{model,rules,validators,plugin,definitions,registries,parse}` の配下では `as unknown as` を禁止して
  いる。代わりに `rebrand<T>()` を使うこと。
- **`WeakMap` は `readCached*` のファイルでだけ作る。** テストとベンチマークを除き、`src/`
  配下のほかの場所での `new WeakMap` は拒否される。[キャッシュ](#キャッシュ) を参照。

## 書く前に再利用する

幾何型と幾何計算は `@jiscribe/geometry` に属する。`Point`、`Rect`、`Frame`、
`Ellipse`、`Transform`、`BoundingBox`、距離・回転のヘルパー、アフィン変換、交差判定、
度数法とラジアンの変換、そしてそれらすべてのバリデーターが揃っている。ほかの場所に
新しい型や関数を足す前に `packages/geometry/src/` を確認すること。

## コードスタイル

- TypeScript は strict モード。`@typescript-eslint/no-explicit-any` は error
- 整形は Prettier が決める（タブ、ダブルクォート、80 桁）。`pnpm format` を実行する
- `if` の本体には必ずブレースを付ける（`curly: all`）

**命名。** 文脈なしで意味が伝わる名前を選ぶ。`obj` より `srcObj`、`id` より
`clonedId`。対になる概念は対称に保つ（`src`/`cloned`、`old`/`new`）。曖昧になるまで
省略せず、名前に型を繰り返さない（`idMap` ではなく `idRemap`）。バリデーターは戻り値
で命名する。`boolean` を返す述語は `is*`、`SemanticDiagnostic[]` を返す関数は
`validate*`。型ガードの引数名は `value` とする。キャッシュを読む関数は `readCached*`
とする（[キャッシュ](#キャッシュ)）。

**コメント。** コードが語れないことを書く。制約、意図、自明でない理由である。コードを
言い換えない。設計を正当化しない。代替案と比較しない。ドキュメントに書いてあるなら、
要約せずに 1 行でリンクする。

**JSDoc。** 公開 API — パッケージの `index.ts` からエクスポートされるもの — は引数が
1 つしかなくても全パラメータを記述する。呼び出し側が実装を読まなくて済むようにする
ためである。各 `@param` には名前だけでは分からない情報を足す。単位、座標系、許容範囲、
デフォルト値、境界時の挙動（`NaN`、`-0`、空配列、退化した図形）、あるいはどの引数が
主語なのか。`@returns` は型だけでは足りないときにだけ書く。JSDoc はプロパティごとに
1 つ。2 つのプロパティで 1 つのコメントを共有すると、片方はエディタに何も表示されない。
境界ケースについて書いた主張は、実際に評価して裏を取ること。

このリポジトリのコメントは日本語で書かれている。英語でのコントリビュートは歓迎するが、
無関係な変更のついでに既存コメントを機械翻訳しないこと。

### キャッシュ

呼び出しを見ればキャッシュが答えうることが分かり、`readCached` を検索すればキャッシュの
一覧になるようにする。

- 自分でキャッシュを読む関数は `readCached*` と名付ける。対象は、モジュール直下に置いた
  キャッシュと、それ自体はキャッシュでない引数のフィールドに書き込むもの
  （`DocSnapshot.doc`）である。そのキャッシュを外から埋める関数は `write*Cache` とする。
- `calc*` の関数は、そうしたキャッシュを自分では読まない。`readCached*` の関数を呼ぶのは
  よく、呼んだからといって名前を引き継がない。
- `WeakMap` で作るキャッシュは、それを読む関数の名前を付けた専用のファイルに置く。これは
  ESLint が強制する。普通の `Map` に持つキャッシュは他の `Map` と見分けられないので、
  名前は書く側が守る。
- JSDoc には、何が変わっていなければ前回の答えを返すのかと、キーをその場で書き換えたときに
  気づかないのかどうかを書く。

ここで言うキャッシュに当たらないもの: オブジェクトが自分の状態として持つもの（private
フィールド、ファクトリーが作ったクロージャ）、キャッシュであることが役目の引数
（`pointCache`・`VisibilityIndex`）、React のメモ化や ref が持つもの、最初に
使うときに 1 つだけ作る値（パーサーや参照表など）。

## コミットと Pull Request

コミットメッセージは [Conventional Commits](https://www.conventionalcommits.org/)
に従い、スコープは任意とする: `fix(canvas): ...`、`feat(vscode): ...`、
`refactor(geometry): ...`。件名は日本語でも英語でもよい。

対象ブランチは `main`。変更を合意した Issue へのリンクを張り、何をなぜ変えたのかを書き、
どのチェックを実行したかを添えること。
