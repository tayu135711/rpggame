# 素材ライセンス全体点検（2026-12-13）

監視係の指示による読み取り専用の点検。対象は最新main（365a2e06、PR #328マージ後）。
素材の差し替え・削除はしていない。不明なものは推測せず「不明」と書く。

## 結論

- 無断利用と断定できるものはない。BGM・効果音・3Dモデルは台帳と実物が一致し、
  クレジット必須の素材（MusMus、創作堂さくら紅葉）はスタッフロール・あそびかた・
  README・公開用READMEのすべてに記載がある。
- 出どころが記録にないものが2件ある：料理画像13枚とアプリアイコン。
  どちらも自作・生成の可能性が高いが、記録がないため「不明」として扱う。
- LICENSES.mdはFood_Monstersのみで、Kenneyの3Dモデルと効果音が未記載。
  台帳が3か所（LICENSES.md、docs/music-credits.md、docs/se-credits.md）に分かれている。
- 龍GLB（bocdagla、CC BY）とStone Golem（Vinish.Dev、CC BY 4.0）と
  Mint素材4点（CC0 1.0）は、このmainにはまだ入っていない。組み込み時に
  クレジットとLICENSES.md追記が必要。

## 素材ごとの一覧

| 素材 | 出典 | ライセンス | クレジット要否 | LICENSES.md | クレジット画面（スタッフロール／あそびかた） | README／公開用README |
|---|---|---|---|---|---|---|
| BGM 17曲（watson） | MusMus | 配布元規約（商用可、音源の2次配布禁止、AI改変禁止） | 必須 | 未記載（台帳はdocs/music-credits.md） | あり／あり | あり／あり |
| BGM 5曲（彼方サーバー・坂田白） | 創作堂さくら紅葉 | 配布元規約（配布元名・URL表記必須、音源単体の再配布禁止） | 必須 | 未記載（同上） | あり／あり | あり／あり |
| BGM 17曲 | PeriTune | 配布元規約（商用・加工可、音源単体の配布禁止） | 任意 | 未記載（同上） | あり／あり | あり／あり |
| 効果音・声素材 | 効果音ラボ | 配布元規約（商用無料、改変可、改変音源の配布禁止） | 不要 | 未記載（台帳はdocs/se-credits.md） | あり／あり | あり／あり |
| 効果音（UI・足音など） | Kenney | CC0 | 任意 | 未記載（同上） | あり／あり | あり／あり |
| タケオの声178件 | 制作者本人 | 本人録音 | 不要 | 対象外と明記 | なし／なし | なし／あり |
| 3Dモデル（Blocky Characters、Food Kit、Building Kit、Nature Kit、Space Station Kit） | Kenney | CC0 1.0 | 任意 | 未記載（images/models/LICENSE-kenney.txtに記録） | あり（Blockyのみ名指し）／あり | あり／あり |
| 3Dモデル Food_Monsters 7体 | Quaternius | CC0 1.0 | 任意（方針で表記） | あり | あり／あり | あり／あり（modified添え） |
| 料理画像13枚（images/dishes/*.webp） | 不明 | 不明 | 不明 | 未記載 | なし／なし | なし／なし |
| アプリアイコン（icons/、public/icons/） | 不明 | 不明 | 不明 | 未記載 | なし／なし | なし／なし |
| フォント M PLUS Rounded 1c、Mochiy Pop One | Google Fonts経由で読み込み | SIL Open Font License 1.1（Google Fontsの標準） | 不要 | 未記載 | なし／なし | なし／なし |
| Three.jsと付属モジュール | Three.js | MIT | ライセンス文の保持が必要 | 未記載（js/vendor/LICENSE-three.txtあり） | なし／あり | あり／なし |
| 絵文字・記号 | OS標準の文字として表示 | 素材同梱なし | 不要 | 対象外 | 対象外 | 対象外 |

## 突き合わせの結果

- BGM：`audio/*.bin` の実ファイル39件とdocs/music-credits.mdの曲一覧39件が完全一致。
  台帳にない曲、実物のない台帳行はない。出どころ不明だった曲は2026-12-08に削除済みで、
  テスト（test_copyright_credits.js）で再発を防いでいる。
- 効果音：`audio/se/` の実ファイルとdocs/se-credits.mdが一致（範囲表記の
  step0〜step9、punch_light1/2などを含む）。台帳にない音はない。
- 3Dモデル：`images/models/` 配下はKenney（blocky、battle、events/102〜104）と
  Quaternius（food-monsters）のみ。LICENSE-kenney.txtと
  food-monsters/License-Quaternius.txtが同梱されている。
- クレジット画面：スタッフロール（js/ending.ts）とあそびかた（index.html）に
  MusMus、創作堂さくら紅葉、PeriTune、Kenney、Quaternius、効果音ラボの記載がある。
  Three.jsのMIT表記はあそびかたのみで、スタッフロールにはない。
- 公開用README（public/README.md）：BGM3配布元、Kenney、Quaternius（modified添え）、
  効果音ラボ、タケオの声の記載がある。Three.jsの記載はない。

## 不明なもの

1. 料理画像13枚（images/dishes/*.webp）
   - 2026-12-04のコミット913b5202で追加。「低ポリ風WebPを用意」とあるだけで、
     生成方法や出どころの記録がない。自作・AI生成・外部素材のどれかは不明。
2. アプリアイコン（icons/とpublic/icons/、同一ファイル）
   - 2026-12-10のコミット38ce4158で差し替え。「ユーザーが3案からC案を選択」とあるだけで、
     作成方法の記録がない。自作・AI生成の可能性が高いが不明。

## 記載漏れ・食い違い

- LICENSES.mdにKenneyの3Dモデルと効果音、BGM、効果音ラボ、フォント、Three.jsが未記載。
  台帳がLICENSES.md、docs/music-credits.md、docs/se-credits.md、
  images/models/LICENSE-kenney.txtに分散している。
- スタッフロールにThree.js（MIT）の記載がない。ライセンス文ファイルは保持しているため
  条件違反ではないが、あそびかたと揃えるなら追加が望ましい。
- 公開用READMEにThree.jsの記載がない（同上）。
- スタッフロールとあそびかたにタケオの声の記載がない（公開用READMEにはある）。
  本人録音のため必須ではない。
- Kenneyの3DモデルのクレジットはBlocky Charactersの名指しのみで、
  Food Kitなどのキット名は画面に出ていない。CC0のため必須ではない。

## 対応の提案

1. 料理画像とアイコンの作成方法を確認し、LICENSES.mdに記録する。
   外部素材だった場合は出典とライセンスを追記し、必要ならクレジット画面にも入れる。
2. LICENSES.mdを素材台帳の入口として整え、Kenney、BGM、効果音ラボ、フォント、
   Three.jsの行を追加するか、各台帳への参照を書く。
3. 龍GLBとStone GolemはCC BYのため、組み込み時に指定クレジットを
   クレジット画面・README・公開用README・LICENSES.mdのすべてに入れる。
   Mint素材4点はCC0のためクレジット任意だが、方針としてLICENSES.mdに記録する。
4. スタッフロールと公開用READMEにThree.js（MIT）の1行を足すか判断する。

## 未組み込み素材（このmainに無いもの）

| 素材 | 出典 | ライセンス | 状態 |
|---|---|---|---|
| 龍GLB | bocdagla | CC BY | PR #329進行中、main未取り込み |
| Stone Golem | Vinish.Dev | CC BY 4.0 | 実装進行中、main未取り込み |
| Mint素材4点（ゆで卵、チーズケーキ、クロワッサン、アボカド） | Mint | CC0 1.0 | 未組み込み |
| Easy Animated Enemy Pack | Quaternius | CC0 | 未組み込み（変換が必要） |
