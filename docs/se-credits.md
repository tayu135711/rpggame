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
| audio/se/latch.mp3 | RPG Audio | metalLatch.ogg | 宝箱を開ける音 |
| audio/se/metal_click.mp3 | RPG Audio | metalClick.ogg | 捕獲のお弁当箱がゆれる音 |
| audio/se/coins1.mp3 | RPG Audio | handleCoins.ogg | コイン取得・宝箱の中身 |
| audio/se/coins2.mp3 | RPG Audio | handleCoins2.ogg | 金の宝箱 |
| audio/se/pickup.mp3 | RPG Audio | handleSmallLeather.ogg | アイテムを拾う音 |
| audio/se/drop.mp3 | RPG Audio | dropLeather.ogg | 敵を倒したときの落下音 |
| audio/se/creak.mp3 | RPG Audio | creak1.ogg | 闇属性技の質感 |
| audio/se/pluck1.mp3 | Interface Sounds 1.0 | pluck_001.ogg | 回復音 |
| audio/se/pluck2.mp3 | Interface Sounds 1.0 | pluck_002.ogg | 光属性技の質感 |
| audio/se/step0.mp3〜step9.mp3 | RPG Audio | footstep00.ogg〜footstep09.ogg | 足音（ランダム再生） |
| audio/se/confirm3.mp3 | Interface Sounds 1.0 | confirmation_003.ogg | クイズ正解・逃走成功（2026-12-16、合成音から代替） |
| audio/se/confirm4.mp3 | Interface Sounds 1.0 | confirmation_004.ogg | 捕獲成功・ステージクリア締め（同上） |
| audio/se/rise.mp3 | Interface Sounds 1.0 | maximize_005.ogg | ため・バフ・進化・技準備の上昇音（同上） |
| audio/se/fall_tone.mp3 | Interface Sounds 1.0 | minimize_005.ogg | 捕獲失敗・デバフ・味方ひんしの下降音（同上） |
| audio/se/bong.mp3 | Interface Sounds 1.0 | bong_001.ogg | ボス登場・エンカウント・ドラムロール締め（同上） |
| audio/se/glass.mp3 | Interface Sounds 1.0 | glass_001.ogg | 会心・フォーク命中のかたい音（同上） |
| audio/se/sparkle.mp3 | Interface Sounds 1.0 | glass_004.ogg | 光属性・金の宝箱・ため解放のきらめき（同上） |
| audio/se/question.mp3 | Interface Sounds 1.0 | question_001.ogg | まねる・驚き要素（同上） |
| audio/se/error_low.mp3 | Interface Sounds 1.0 | error_005.ogg | クイズ不正解・食中毒・状態異常の低い警告音（同上） |
| audio/se/tick.mp3 | Interface Sounds 1.0 | tick_004.ogg | ルーレット・ドラムロール・ため脈動・釣りのアタリ（同上） |
| audio/se/cloth1.mp3 | RPG Audio | cloth1.ogg | 体を使う攻撃・捕獲投げ・釣りの竿振りの風切り（同上） |
| audio/se/cloth2.mp3 | RPG Audio | cloth2.ogg | 体当たり・回避の風切り（同上） |
| audio/se/chop.mp3 | RPG Audio | chop.ogg | フォーク命中・背水の一撃（同上） |
| audio/se/knife_slice.mp3 | RPG Audio | knifeSlice.ogg | フォーク投げ・反撃の切り返し（同上） |
| audio/se/creak2.mp3 | RPG Audio | creak2.ogg | 闇属性・ボスの唸り（同上） |
| audio/se/pot.mp3 | RPG Audio | metalPot2.ogg | チョコ壁がせり上がりきった音（同上） |

※ 戦闘用の Kenney 音（抜刀・斬撃・打撃・布の命中・ページめくり）は、効果音ラボ分への差し替えに伴い同日削除した。

## 効果音ラボの効果音・声素材

- 著者: 効果音ラボ（https://soundeffect-lab.info/）。著作権は効果音ラボに帰属（声素材は声優から譲渡済み）。
- 規約（公式FAQで確認済み、2026-12-08）: 商用利用無料、報告・クレジット表記不要。アプリに操作音として組み込むのは再配布に当たらず、音源ファイルむき出しでも可（GitHub公開も可。「できれば隠す措置を」とのお願いあり）。改変（ピッチ変更・カット・音量変更等）は可。改変した音源そのものの配布・販売は禁止。禁止事項: 効果音集アプリ、音源の販売・配布、効果音だけを流す動画、紹介目的の動画。
- 元素材の保管場所: `~/workspace/se-intake/soundeffect-lab-battle/` と `~/workspace/se-intake/soundeffect-lab-voice/`（リポジトリには入れない）。
- 加工内容: 無音部分のトリム、長い音は冒頭部分だけを切り出し（汽笛2.6秒、衝突2.2秒、回復魔法2.2秒、食べる1.8秒、居合抜き1.6秒、治療1.6秒、連続素振り1.8秒、鳥の環境音8秒）、音量を約 −16 LUFS に統一、mp3（128kbps）へ変換。そのうえで、BGMと同じ XOR エンコード（鍵 `kuutabi-sail-bgm`）をかけた `.bin` 形式で同梱し、再生時に復号する（「できれば隠す措置を」への対応）。

### 使用した音の一覧

| ゲーム内ファイル | 元ファイル名 | 使いどころ |
|---|---|---|
| audio/se/katana_swing.bin | 刀の素振り1.mp3 | 通常攻撃の振り音（2026-12-09に0.38秒へ切り詰め。着弾後の打撃音と重ならないようにするため） |
| audio/se/fire_magic.bin | 火炎魔法1.mp3（magic-flame1.mp3） | 炎属性技の質感（2026/12/09 追加、戦闘カテゴリ） |
| audio/se/water_splash.bin | 水をバシャッとかける1.mp3（sprinkle-water1.mp3） | 水属性技の質感（2026/12/09 追加、生活カテゴリ） |
| audio/se/leaf_rustle.bin | 茂みガサガサ.mp3（bush1.mp3） | 自然属性技の質感（2026/12/09 追加、生活カテゴリ） |
| audio/se/iai.bin | 居合抜き1.mp3 | 突き技の振り音・会心の一撃 |
| audio/se/katana_multi.bin | 刀の連続素振り.mp3 | 重い一撃（スマッシュ等）の振り音（2026-12-09に0.45秒へ切り詰め。居合抜き（iai.bin）も0.40秒へ切り詰め） |
| audio/se/punch_light1.bin / punch_light2.bin | 軽いパンチ1.mp3 / 軽いパンチ2.mp3 | 軽い命中音（2種を回す） |
| audio/se/punch_heavy2.bin | 重いパンチ2.mp3 | 中くらいの命中音 |
| audio/se/punch_heavy1.bin / punch_heavy3.bin | 重いパンチ1.mp3 / 重いパンチ3.mp3 | 重い命中音・大きな一撃・会心 |
| audio/se/punch_robot.bin | ロボットを殴る1.mp3 | 缶づめ兵など金属っぽい敵への打撃 (hitMetal、2026/12/08 割り当て) |
| audio/se/shield.bin | 盾で防御.mp3 | ぼうぎょ音 |
| audio/se/heal_magic.bin | 回復魔法2.mp3 | 回復音 |
| audio/se/gauge_heal.bin | ゲージ回復1.mp3 | MP回復音 |
| audio/se/cure.bin | ステータス治療2.mp3 | ふっかつのくすり・島の全回復 |
| audio/se/eat.bin | お菓子を食べる1.mp3 | 食べる音 |
| audio/se/ship_whistle.bin | 大型船の汽笛1.mp3 | 出航の汽笛 |
| audio/se/ship_crash.bin | 船が岩に衝突.mp3 | 敵船との接触音 |
| audio/se/enemy_notice.bin | 警告音1.mp3（warning1.mp3） | 敵船の発見音（2026/12/10 追加。1.3秒に切り詰め・−16 LUFS・XORの.bin） |
| audio/se/warp.bin | ワープ.mp3 | ワープ音 |
| audio/se/flee.bin | ピューンと逃げる.mp3 | 逃走の試みの音 |
| audio/se/fall.bin | バタンと倒れる.mp3 | 敵を倒したときの落下音 |
| audio/se/paper.bin | 紙を広げる1.mp3 | 海図・図鑑を開く音 |
| audio/se/collapse.bin | 建物が少し崩れる1.mp3 | 最終ボス撃破の崩れる音 |
| audio/se/birds_morning.bin | スズメが鳴く朝.mp3 | 島の朝の環境音 |
| audio/se/crow_evening.bin | カラスが鳴く夕方.mp3 | 島の夕方〜夜の環境音 |
| audio/se/v_summon.bin | 「出でよ、我がしもべよ！」.mp3 | 菌王の召喚（3形態とも。声素材は菌王とトレーナーにだけ付ける） |
| audio/se/v_cook_taunt.bin | 「どう料理してやろうかのう」.mp3 | 菌王・第2形態のセリフ（文字も合わせた） |
| audio/se/v_oldman_taunt.bin | 「年寄りだと甘く見たな？」.mp3 | 菌王・最終形態のセリフ（文字も合わせた） |
| audio/se/v_troublesome.bin | 「こいつは厄介そうじゃな」.mp3 | 菌王がHP半分を切ったとき |
| audio/se/v_oldman_defeat.bin | 「不覚をとったわい…」.mp3 | 菌王の敗北（文字も合わせた） |
| audio/se/v_villain.bin | 「ヒッヒッヒ、死ぬがよい！」.mp3 | 菌王・第1形態移行のセリフ「ようやく……封印が、とけた……。」の場面（2026-12-10、ため中から移した） |
| audio/se/v_devour.bin | 「食らい尽くせ！」.mp3 | 菌王の必殺技のため中（3形態とも。2026-12-10 追加） |
| audio/se/v_roar.bin | 「ぐおっ！」.mp3 | 菌王の覚醒復活セリフ「ぐおおお……！」（2026-12-10 追加） |
| audio/se/v_no_mercy.bin | 「手加減せんかい！」.mp3 | 菌王の覚醒復活セリフ「腐らせてやる……」（2026-12-10 追加） |
| audio/se/v_dodge.bin | 「よけてみせい！」.mp3 | 未使用（同上） |
| audio/se/v_girl_defeat.bin | 「負けました…」.mp3（僧侶見習いの女の子） | 女性トレーナーの敗北 (2026/12/10 性別付け替え: 旧 v_defeat は女性の声だったため女性側へ) |
| audio/se/v_girl_win.bin | 「まだまだ、未熟ということか…」.mp3（幼い王女） | 女性トレーナーに負けたとき (2026/12/10 性別付け替え: 旧 v_trainer_win は女性の声だったため女性専用に) |
| audio/se/v_boy_win1.bin | 「やった！」.mp3（主人公の熱血剣士） | 男性トレーナーに負けたとき (2026/12/10 追加) |
| audio/se/v_boy_win2.bin | 「へへん、どうだ！」.mp3（盗賊の少年） | 男性トレーナーに負けたとき (同上) |
| audio/se/v_boy_defeat1.bin | 「くっ、こんなはずでは……」.mp3（主人公の熱血剣士） | 男性トレーナーの敗北 (2026/12/10 性別付け替え: 旧 v_boss_defeat を男性側で使用) |
| audio/se/v_frustrated.bin | 「きーー！くやしーーー！」.mp3（高飛車な魔女） | 女性トレーナーの敗北 (2026/12/08 再割り当て: 人の声はトレーナーへ) |
| audio/se/v_lady_defeat.bin | 「私もまだまだね…」.mp3（真面目な女剣士） | 女性トレーナーの敗北 (同上) |
| audio/se/v_boy_defeat2.bin | 「ちくしょー、覚えてろよぉ！」.mp3（盗賊の少年） | 男性トレーナーの敗北 (2026/12/10 性別付け替え: 旧 v_pirate_defeat を男性側で使用) |
| audio/se/v_greet_boy.bin / v_greet_boy2.bin | 「まっ、よろしくね」.mp3（盗賊の少年） / 「よろしく頼む」.mp3（主人公の熱血剣士） | トレーナー戦の開始あいさつ（男の子） (2026/12/10 性別付け替え: 旧「よろしく頼むぞ」はネクロマンサーの老婆の声だったため差し替え) |
| audio/se/v_greet_girl.bin / v_greet_girl2.bin | 「よろしくお願いしますわ」.mp3（高飛車な魔女） / 「よろしくお願いね」.mp3（真面目な女剣士） | トレーナー戦の開始あいさつ（女の子） |
| audio/se/v_notyet.bin | 「まだまだ！」.mp3 | 菌王がHP4分の1を切ったとき／覚醒復活セリフ「まだだ……！」（2026-12-10） |

未使用の素材（元素材は保管済み）: 回復魔法3、ゲージ回復2、お菓子を食べる2、紙を広げる2、大型船の面舵、海に浮かぶ船、電車のクラクション、声素材の残り（「よろしく」系の一部など）。

## 合成音について

上記以外の効果音は、Web Audio でその場で合成する自作の音であり、外部素材は使っていない。
2026-12-16 に、コード合成で場面が分かりにくかった主音（レベルアップ・勝利・
ボス登場・属性技・捕獲・クイズ・釣り・バフ/デバフなど）を上記の Kenney 実音源へ
代替した。合成音は実音源の読み込み前フォールバックと、会話の声チップ
（話者ごとに音程を変えるため）、ゲームオーバーの下降音、鉄板の焼ける音に残す。

## 今後の追加予定

- 新しい効果音素材が届いたら、この台帳に追記して組み込む。
