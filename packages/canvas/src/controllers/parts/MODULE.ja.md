> 🌐 English version: [MODULE.md](./MODULE.md)

# パーツ

パーツは、1 つのオブジェクトの中で、中身を知らないまま中核が名指し・選択・操作できる
部分のこと。テキストスロット、多角形系の図形の頂点、コネクタのラベル、表のセルがそれに
当たる。オブジェクトの型はパーツを名前空間（`kind`）ごとに宣言し、中核はパーツの id を
持ち回って型に返す。宣言が何を持つかは
`rendering/objects/registry/ObjectPartKindRegistry.ts` の `ObjectPartKindDefinition` の
JSDoc が正本で、このファイルでは繰り返さない。

## ファイルの置き場所

モジュールは 2 つのフォルダに分かれている。

`rendering/objects/` の下（以下のパスはそこから）:

- `registry/ObjectPartKindRegistry.ts` — 契約（`ObjectPartKindDefinition`）、定義を
  登録するレジストリ、中核が綴る kind 名（`TEXT_SLOT_PART_KIND`・`VERTEX_PART_KIND`）
- `registry/ObjectPartKindRegistryContext.ts` — レジストリの React Context
- `utils/partAddress.ts` — パーツの要素が持つ `data-part` の文法
- `utils/calcTextRegion.ts` — テキストスロットの置き場所。登録された `"textSlot"` の
  kind を通して読む

`controllers/parts/` の下（このフォルダ）:

- `textSlotPartKind.ts` — テキストを持つ型すべてが受け取る `"textSlot"` の kind と、
  型が自前で置くスロットの配置に登録時に被せる包み
- `ObjectTextRegionCalculatorTypes.ts` — 型がテキストスロットを置くための計算関数
- `connectorLabelTextSlotPartKind.ts` — コネクタの `"textSlot"` の kind（ラベル用）
- `vertexPartKind.ts` — 多角形系の図形の `"vertex"` の kind
- `collectPartIdsBetween.ts` — 2 つのパーツの間の既定の範囲。自前の `range` を
  宣言しない kind に使う
- `readDeletableParts.ts` — 削除が対象にできるパーツ。kind の `has` で確かめる
- `commitPartDeletion.ts` — kind の `delete` が返したものを確定する
- `calcPartRegionWorldBounds.ts` — 置かれたパーツの箱のワールド座標での外接矩形

## なぜ 2 つのフォルダに分かれているか

描画層は `controllers/` から値を import できず、テキストスロットの置き場所を契約から
読む（描画は `ObjectPartKindRegistry` を通してテキストスロットを置く）。そのため、契約・
レジストリ・描画が読むものは描画層のレジストリと並べて置き、中核が登録する kind の定義と、
パーツに対して操作するものをここに置く。

## 使う側に残すもの

自分の目的のためにパーツを読むコードは、その目的の側に残し、ここには置かない。選択が
拾ったパーツのモデルと、拾ったパーツそのものを扱う読み書き（`isTextSlotPart` もそこ）は
`controllers/selection/` にある。それ以外で拾ったパーツを読み書きするコードは、
`controllers/` の中でそれぞれの機能の側にある。`gestures/handlers/utils/togglePartByClick.ts` と
`ui/utils/collectOutlinedPartRegions.ts` はその例の 2 つで、一覧ではない。

このフォルダのどのファイルも `controllers/selection/` から値を import しない。
`commitPartDeletion` は、削除でパーツの id が振り直されるため、返す状態の
`selection.part` を空にするが、そのために選択から何かを import することはない。

## lint の層にはまだ入れていない

`controllers/parts` はリポジトリルートの `eslint.config.js` の `CONTROLLER_LAYERS` に
入っておらず、import の向きを守る柵が無い。今はその積み重ねのどの位置にも収まらない。
`controllers/utils` がここから値を import しており（`commitTextEditIfNeeded` が
`commitPartDeletion` を、`calcViewportToRevealActivePart` が
`calcPartRegionWorldBounds` を使う）、一方でここの kind の定義は `controllers/utils` と
`controllers/style` から値を import している。
