# 効果音（SE）の出どころ台帳

2026-12-08 作成。ゲームで使う実音源の効果音は、すべてここに記録する。
新しい効果音を足すときは、必ずこの台帳に追記すること（`docs/music-credits.md` と同じ運用）。

## Kenney の効果音パック（CC0）

- 著者: Kenney Vleugels（Kenney.nl / www.kenney.nl）
- ライセンス: CC0（商用利用可、クレジット表記は任意）。各パック同梱の License.txt で確認済み（2026-12-08）。
- 元素材の保管場所: `~/workspace/se-intake/`（リポジトリには入れない。ゲームには下記の加工済み mp3 だけを同梱する）。
- 加工内容: 無音部分のトリム、音量を約 −16 LUFS に統一、mp3（128kbps）へ変換。音そのものの改変はしていない。

### 使用した音の一覧

| ゲーム内ファイル | 元パック | 元ファイル名 | 使いどころ |
|---|---|---|---|
| audio/se/cursor.mp3 | UI SFX Set | click1.ogg | ボタンのカーソル音（汎用タップ音） |
| audio/se/select.mp3 | Interface Sounds 1.0 | click_002.ogg | 選択音 |
| audio/se/confirm.mp3 | Interface Sounds 1.0 | confirmation_001.ogg | 決定・メニューを開く音 |
| audio/se/confirm2.mp3 | Interface Sounds 1.0 | confirmation_002.ogg | セーブ完了音 |
| audio/se/back.mp3 | Interface Sounds 1.0 | back_001.ogg | キャンセル・戻る音 |
| audio/se/denied.mp3 | Interface Sounds 1.0 | error_003.ogg | 押せないボタン・選べない項目の禁止音 |
| audio/se/swing1.mp3 | RPG Audio | drawKnife1.ogg | 通常攻撃の振り音 |
| audio/se/swing2.mp3 | RPG Audio | drawKnife2.ogg | 突き技の振り音 |
| audio/se/swing3.mp3 | RPG Audio | drawKnife3.ogg | 重い一撃（スマッシュ等）の振り音 |
| audio/se/slash1.mp3 | RPG Audio | knifeSlice.ogg | 炎属性技の質感 |
| audio/se/slash2.mp3 | RPG Audio | knifeSlice2.ogg | 会心の一撃の斬撃音 |
| audio/se/chop.mp3 | RPG Audio | chop.ogg | 重い命中音・大きな一撃 |
| audio/se/clang1.mp3 | RPG Audio | metalPot1.ogg | 会心の一撃の打撃音 |
| audio/se/clang2.mp3 | RPG Audio | metalPot2.ogg | 中くらいの命中音 |
| audio/se/latch.mp3 | RPG Audio | metalLatch.ogg | ぼうぎょ音・宝箱を開ける音 |
| audio/se/metal_click.mp3 | RPG Audio | metalClick.ogg | 捕獲のお弁当箱がゆれる音 |
| audio/se/soft_hit.mp3 | RPG Audio | cloth1.ogg | 軽い命中音 |
| audio/se/coins1.mp3 | RPG Audio | handleCoins.ogg | コイン取得・宝箱の中身 |
| audio/se/coins2.mp3 | RPG Audio | handleCoins2.ogg | 金の宝箱 |
| audio/se/pickup.mp3 | RPG Audio | handleSmallLeather.ogg | アイテムを拾う音 |
| audio/se/drop.mp3 | RPG Audio | dropLeather.ogg | 敵を倒したときの落下音 |
| audio/se/page.mp3 | RPG Audio | bookFlip1.ogg | 自然属性技の質感 |
| audio/se/creak.mp3 | RPG Audio | creak1.ogg | 闇属性技の質感 |
| audio/se/pluck1.mp3 | Interface Sounds 1.0 | pluck_001.ogg | 回復音 |
| audio/se/pluck2.mp3 | Interface Sounds 1.0 | pluck_002.ogg | 光属性技の質感 |
| audio/se/glass.mp3 | Interface Sounds 1.0 | glass_003.ogg | 水属性技の質感 |
| audio/se/step0.mp3〜step9.mp3 | RPG Audio | footstep00.ogg〜footstep09.ogg | 足音（ランダム再生） |

## 合成音について

上記以外の効果音（レベルアップ、勝利、ボス登場、属性技の主音など）は、
Web Audio でその場で合成する自作の音であり、外部素材は使っていない。

## 今後の追加予定

- 戦闘時の特技・攻撃用の効果音素材（ユーザーから追加で受け取る予定）。届いたらこの台帳に追記して組み込む。
