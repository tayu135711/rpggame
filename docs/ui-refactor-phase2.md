# UI整理 フェーズ2(文字・色・タップ)の記録 — 2026/11/05

フェーズ1の土台(文字サイズ・暗幕・状態色などの変数と共通クラス)を使って、実際の画面の文字・色・ボタンをそろえた。ゲームのルール・数値・保存データ・ステージ内容は変えていない。

## 1. 結果(結論)

- **12px未満の文字は0件**。CSSの宣言325件、小さい `clamp()` の下限2件、`font` 省略記法1件、HTML・JS内のインライン style 58件(HTML 16・JS 42)を12px以上にした。実ブラウザで主要画面を開いて数えても、12px未満の表示文字は0。
- **色の直書き(#hex)は、1,065箇所すべてを変数に置き換えた**。`:root` に 96 色のパレットを作り、hexの種類は 661 → 96(目安の100未満)。
- **モーダルの暗幕は2種類**(`--scrim` / `--scrim-strong`)。茶・紺・紫の混在をやめた。
- **拡大できるようにした**: viewport の `user-scalable=no` を外した。ダブルタップ拡大は止め、ゲーム画面と操作ボタンはピンチでも誤ズームしない。
- **ボタンの最小高さを 44px(`.btn`・ショップ購入・パーティの操作ボタンなど)/ 40px(幅700px以下のそのほかの button・横向きタイトル)** にした。戦闘コマンドは、広い画面で 44px、**狭い画面(幅700px以下)では 40px**(味方カードとの重なりを増やさないため)。高さ40px未満のボタン本体のルールは 12 → 0。
- 今後こわれないよう、確認用のテスト `test/test_ui_foundation.js`(10項目)を追加し、`npm test` に入れた。

## 2. 文字サイズ

- 12px未満の宣言は、すべて `var(--fs-xs)`(12px)にした。内訳(変更前): 11px 110・10px 90・9px 73・8px 30・7px 8・小数の 8.5〜11.5px 14。12px以上の宣言(309件)は触っていない。
- 文字が大きくなると入りきらない部品(バッジ・名前ラベルなど固定の高さ・幅を持つもの)23か所は、文字に合わせて高さ・幅を広げた(正方形のバッジは最低18px、名前の幅は文字の拡大率に合わせて最大1.25倍)。
- 入りきらない所は、文字を小さくせず次のようにした:
  - パーティのカードの鮮度バッジ: 「🌿 新鮮」を入れると12pxでは切れるので、**アイコンと色だけ**にした。文字は読み上げ用に残してあり、選んだカードの詳細パネルと `title` には従来どおり出る。
  - パーティ画面: カードの列の高さを少し詰め(`clamp(160px, 29vh, 250px)`)、下の詳細エリアはスクロールできるようにして、詳細パネルが切れないようにした。
- 調査の対象外だったが同じ問題だったため、HTML・JS の文字列の中にある `font-size:10px` なども12pxにした。

## 3. 色

### パレットの作り方
1. 既存の `:root` の16色と白・黒は、そのまま使う(18色)。
2. 4回以上使われている色は、**値を変えずに**そのまま変数にした。
3. 1つの宣言の中で別々の色が同じ色にくっついてしまう(グラデーションが平らになる)組は、別の色として残した。
4. 残りの色は、**明るさを重く見た距離**で近い色に寄せた(文字と背景のコントラストを保つため)。
- 結果: 色数は 96。置き換えた 1,065 箇所のうち、値が変わらなかったのは 419 箇所(39%)。ずれの平均は小さく(目安で人が気づきにくい範囲)、**大きく変わった(ずれ16超)のは 54 箇所**。下の一覧にある。
- 変数の名前は `--c-色相-明るさ`(明るさは Tailwind と同じ向きで、50が一番明るく950が一番暗い)。`:root` の「色のパレット」に、整理前の使用回数つきでまとめてある。意味のある名前への付け替えは、あとで必要なものだけ行う。
- 使用回数の多い順(整理前): --white(×170), --c-amber-200(×11), --c-amber-50(×11), --ink(×8), --c-blue-700(×8), --c-brown-700(×8), --c-amber-200b(×7), --c-orange-500(×7)

### 暗幕(モーダルの背景)
| 変更前の色 | 変更後 | 対象 |
|---|---|---|
| 茶 `rgba(43,24,16,.55)` | `--scrim` | ガチャ・パーティ・勝利・もちもの・図鑑・釣り上げ(変化なし) |
| 紺 `rgba(6,17,30,.58)` | `--scrim` | 料理・たい肥 |
| 紫 `rgba(38,24,44,.42)` | `--scrim` | 栄養メモ |
| 茶 `rgba(8,10,18,.34)` | `--scrim` | 戦闘メニューの背景(少し暗くなる) |
| 茶 `.7〜.75` | `--scrim-strong` | ミニマップ拡大・図鑑ビューア |
| 茶 `.72` | `--scrim-strong` | 図鑑の新規登録・合成お披露目・ally-draw |
| 紺 `.72` / `.88` | `--scrim-strong` | 外見選択・設定 / denpa-status |
| 紫 `.72` / `.85` | `--scrim-strong` | loot-reveal・stage-clear・宝箱 / 進化 |

**暗幕ではないので残した例外(2つ)**: チュートリアルの操作ロック `#takeo-tutorial-lock`(`rgba(19,30,48,.28)`)と食事演出 `#meal-eat-animation`(`rgba(20,30,40,.24)`)。どちらも画面を薄く見せたまま操作を止める・演出を見せるためのもので、`--scrim`(.55)にすると下のボタンが暗くなりすぎる。

### 見た目が大きく変わった色(54箇所。ずれ16超)
多くは1か所だけで使われていた色。ずれは「明るさを2倍に重くした色空間の距離」で、15前後から目に見える違いになる。

| ずれ | 場所 | 項目 | 変更前 → 変更後 |
|---|---|---|---|
| 36 | `#gacha-charge.tier4 #gacha-charge-core` | background | `#d888ff` → `#9a5cd8`(`--purple`) |
| 33 | `.coop-dark-void::before, .coop-dark-void::after` | border | `#d6a4ff` → `#d9c4eb`(`--c-purple-300`) |
| 32 | `#nutrition-status-panel .nutrition-fat` | border-color | `#a98ad0` → `#5a8aff`(`--c-violet-500`) |
| 29 | `#ex-stage-select-screen` | background | `#8a5a9e` → `#3f6fb0`(`--item`) |
| 28 | `#stage-select-book-board` | box-shadow | `#b39b82` → `#859aa8`(`--c-blue-500`) |
| 27 | `.denpa-status-box` | background | `#061545` → `#3b2a65`(`--c-purple-900`) |
| 24 | `#cooking-animation[data-recipe="2"]` | background | `#f3b8b4` → `#e8c99a`(`--c-amber-300c`) |
| 24 | `#battle-actions .btn.cmd.capture-btn` | --cmd-bg | `#7a4a8c` → `#6b3a5c`(`--plum`) |
| 23 | `#eat-confirm-stats .eat-freshness.fresh` | border-color | `#63b7a4` → `#75aaba`(`--c-cyan-400`) |
| 23 | `#cooking-flow` | color | `#9b8a77` → `#9b7748`(`--c-amber-600`) |
| 22 | `.coop-nature-vines i` | border | `#baff82` → `#7dff9a`(`--c-green-200`) |
| 21 | `.roster-hp-track span` | background | `#a6dc68` → `#9ecc80`(`--c-green-300b`) |
| 21 | `#compost-ingredients` | color | `#45633d` → `#246e2e`(`--nature`) |
| 21 | `.denpa-slot-heart` | color | `#bf40bf` → `#9a5cd8`(`--purple`) |
| 20 | `#battle-action-status[data-tone="support"]` | border-left-color | `#62d69b` → `#4ade80`(`--c-green-300`) |
| 20 | `#stage-preview-hero` | background | `#a5ea9b` → `#9ecc80`(`--c-green-300b`) |
| 20 | `.badge-equip-r4` | background | `#a855f7` → `#9a5cd8`(`--purple`) |
| 20 | `#cooking-animation[data-recipe="2"]::after` | background | `#d9938f` → `#ff8b8b`(`--c-red-400`) |
| 20 | `.stage-list-item.cleared:not(.selected)` | background | `#76d8a2` → `#9ecc80`(`--c-green-300b`) |
| 20 | `#diamond-shop-screen` | background | `#6553a6` → `#1460b0`(`--water`) |
| 20 | `#altar-info .altar-info-goal` | color | `#1f5e44` → `#1a6b6b`(`--c-teal-700`) |
| 20 | `.food-protein` | background | `#e78363` → `#ff8b8b`(`--c-red-400`) |
| 20 | `.hill-back` | background | `#4c9c62` → `#59b878`(`--c-green-400c`) |
| 20 | `.equip-compare-item.preview` | border | `#6fc4a0` → `#59b878`(`--c-green-400c`) |
| 19 | `#eat-confirm-stats .eat-freshness.warning` | color | `#9a3412` → `#8e4c27`(`--c-brown-700`) |
| 19 | `.equip-diff.same` | color | `#8b8169` → `#9b7748`(`--c-amber-600`) |
| 19 | `.badge-equip-r3` | color | `#1e3a8a` → `#3b2a65`(`--c-purple-900`) |
| 19 | `.battle-log-heal` | color | `#72efaa` → `#7dff9a`(`--c-green-200`) |
| 18 | `.denpa-resist-val.zero` | color | `#88a3cf` → `#859aa8`(`--c-blue-500`) |
| 18 | `#fusion-shop-screen` | background | `#c96a3e` → `#a8631f`(`--c-orange-600`) |
| 18 | `.stage-desc-text` | border-left | `#b38e65` → `#9b7748`(`--c-amber-600`) |
| 18 | `.denpa-tray-slot-remove` | background | `#f44336` → `#f05b57`(`--c-red-500`) |
| 18 | `.denpa-btn-act.remove` | background | `#f44336` → `#f05b57`(`--c-red-500`) |
| 18 | `.party-card-grid .party-card` | border-color | `#8ebd8f` → `#9ecc80`(`--c-green-300b`) |
| 18 | `#nutrition-status-panel .nutrition-protein` | border-color | `#e98d6d` → `#ff8b8b`(`--c-red-400`) |
| 18 | `.badge-equip-r5` | color | `#7c2d12` → `#7a0000`(`--c-red-900`) |
| 18 | `.equip-unequip-button` | box-shadow | `#9e4b47` → `#be5b57`(`--c-red-600b`) |
| 18 | `#cooking-flow i` | color | `#c9aa7d` → `#d6a65c`(`--c-amber-400b`) |
| 17 | `.denpa-status-box` | background | `#0f2d80` → `#3b2a65`(`--c-purple-900`) |
| 17 | `.badge-equip-r2` | color | `#14532d` → `#265913`(`--c-green-800`) |
| 17 | `#cooking-chef::after` | color | `#db7b3d` → `#d97706`(`--c-orange-500`) |
| 17 | `#cooking-animation[data-recipe="1"]::after` | background | `#668c5c` → `#4a7c3f`(`--green`) |
| 17 | `.badge-pill.stamina-pill` | color | `#5c3b00` → `#4a2a00`(`--c-brown-900`) |
| 17 | `#btn-skill.element-fire` | border-color | `#ef724e` → `#f05b57`(`--c-red-500`) |
| 16 | `#stage-detail-readiness` | border | `#5abf9b` → `#59b878`(`--c-green-400c`) |
| 16 | `.help-section` | border | `#c8b3c5` → `#9eb2c2`(`--c-blue-400`) |
| 16 | `#stage-detail-readiness` | color | `#12664e` → `#1a6b6b`(`--c-teal-700`) |
| 16 | `#battle-actions .btn.cmd.skill-btn, #battle-acti` | --cmd-bg | `#c4553a` → `#be5b57`(`--c-red-600b`) |
| 16 | `#gacha-charge.tier3 #gacha-charge-core` | background | `#2a6fd0` → `#1460b0`(`--water`) |
| 16 | `#fusion-shop-screen` | background | `#7a3a24` → `#8e4c27`(`--c-brown-700`) |
| 16 | `.roster-card` | border | `#c8b7c8` → `#9eb2c2`(`--c-blue-400`) |
| 16 | `.cooking-recipe:disabled::after` | color | `#a05252` → `#be5b57`(`--c-red-600b`) |
| 16 | `.party-label` | color | `#8a735c` → `#9b7748`(`--c-amber-600`) |
| 16 | `.battle-resource-callout.mp` | border-color | `#4f8de8` → `#5a8aff`(`--c-violet-500`) |

気になる所は、パレットに色を足せば元に近づけられる(あと3色まで足しても100未満)。

## 4. 拡大・タップ

- `index.html` の viewport から `user-scalable=no` を外した(`viewport-fit=cover` と `initial-scale=1.0` は残している)。
- `html, body { touch-action: manipulation; }` でダブルタップ拡大だけを止める(ピンチ拡大・スクロールは通す)。
- `canvas, #canvas-container, #mobile-controls, #mobile-action { touch-action: none; }` で、ゲーム画面・移動スティック・アクションボタンは誤ズーム・誤スクロールしない。
- ボタンの高さ: `.btn` 44px(幅700px以下の `button` は40px)、戦闘コマンド 44px(幅700px以下は40px)、ショップ購入・設定の切り替え・パーティの操作ボタン 44px、タイトルのボタン 44px(横向きで高さ520px以下のときだけ 40px)。
- ページ送りの矢印(`.denpa-page-arrow`)は、見た目の幅25pxのまま、押せる範囲を左右に8pxずつ広げた。

## 5. 前後の数値(調査と同じ項目)

| 項目 | フェーズ1後(作業前) | フェーズ2後 |
|---|---|---|
| A font-size の px宣言(総数) | 634 | 309 |
| A 12px未満の宣言 | 325 | 0 |
| A viewport に user-scalable=no | あり | なし |
| B hex直書き(箇所) | 1,082 | 97 |
| B hex直書き(:root の外) | 1,065 | 0 |
| B hexの種類 | 661 | 96 |
| B rgba/rgb の種類(影・光など) | 341 | 331 |
| B 単色の暗幕の種類 | 14 | 4 |
| E z-index の宣言 | 153 | 153 |
| F @media の幅の境目 | 13 | 13 |
| G 高さ40px未満のボタン本体のルール | 12 | 0 |
| H インラインstyle(HTML) | 157 | 157 |
| I style.display= の箇所 | 328 | 328 |
| J 旧CSSの候補 | 102 | 102 |

(「単色の暗幕の種類 4」は、`--scrim` と `--scrim-strong` の2つ + 暗幕ではなく残した例外2つ。ほかの項目 — z-index の値・インラインstyle・開閉管理・旧CSS — は変更なし。)

## 6. テスト結果

- `npm test`(17本): **すべて合格**(メインのスイートは 206/206)。そのほか単独のスクリプト: test:appearance 25/25・test:village 123/123・test:discovery 10/10・test:graphics 46/46・test:battle-quality 21/21・test:coop-motion 16/16・test:tutorial-cursor 26/26・**test:ui-foundation 10/10(新規)**。test:boot・test:village-reach・check:window-sync は正常終了。
- `npm run build`: 成功。
- **テストを直したのは2か所(コード側ではなくテスト側)**。どちらも、やりたいことは同じで、書いてある値だけが変わったため。
  1. `test_suite.js`「コマンドUIの統一…」: 戦闘コマンドの色が `#3f6fb0` の直書きから `var(--item)` に変わったので、変数の中身(`:root` の定義)まで見て比べるようにした。色は変わっていない。
  2. `test_suite.js`「パーティ編成…」: 「カード一覧が画面内に収まりやすい」ことを CSS の値 `34vh` で確かめていたので、詰めた値 `29vh` に更新した。
- **作業前から同じ失敗(今回の変更とは無関係)**: `test:actions` 35合格 / 2不合格(ロックオン枠を廃止したのにテストが古い実装を探している。直すのはテスト側)。`tsc --noEmit` 22件のエラー(作業前と出力が同一)。
- `test:e2e`(Playwright)は未実行。この環境のブラウザは動いたが、ソフトウェア描画が遅くて途中で時間切れになる。かわりに、下の「実ブラウザでの確認」で主要画面を開いて確かめた。

## 7. 実ブラウザでの確認(ヘッドレスChromium・幅390×844)

ゲームを起動し、主要画面を開いて、表示されている文字・ボタンを数えた(撮影用の道具は作業用で、リポジトリには入れていない)。

| 画面(390×844) | 12px未満の文字 | 40px未満のボタン | はみ出し |
|---|---|---|---|
| title | 5 → 0 | 3 → 0 | 0 → 0 |
| appearance | 14 → 0 | 4 → 0 | 0 → 0 |
| party-all | 28 → 0 | 12 → 1 | 0 → 0 |
| party-box | 2 → 0 | 3 → 0 | 0 → 0 |
| denpa-status | 2 → 0 | 3 → 0 | 0 → 0 |
| dex | 7 → 0 | 4 → 0 | 0 → 0 |
| fusion-shop | 6 → 0 | 1 → 0 | 0 → 0 |
| item-shop | 5 → 0 | 7 → 0 | 0 → 0 |
| diamond-shop | 3 → 0 | 4 → 0 | 0 → 0 |
| inventory | 3 → 0 | 5 → 0 | 0 → 0 |
| stage-select | 11 → 0 | 4 → 0 | 0 → 0 |
| settings | 2 → 0 | 0 → 0 | 0 → 0 |
| battle | 22 → 0 | 9 → 0 | 0 → 0 |

## 8. 残っていること・次に決めたいこと

- **状態色(`--state-*`)は、まだ既存の鮮度表示に適用していない**。鮮度の色(denpa の fresh/warn/spoiled)は、明るい Tailwind 系の色のまま。鮮度ゲージを作るときに洋菓子パレットの緑・ゴールド・赤で統一する予定。今すぐ置き換えたい場合は指示がほしい。
- パーティ画面は、文字とボタンを大きくした分、1画面に収まらず下の詳細エリアがスクロールになる。情報を減らす案は、フェーズ4で出す。
- **戦闘画面は、文字を12px以上・ボタンを大きくした分、右のコマンドと下の味方カードの重なりが増えた**(もともと少し重なっていた)。味方カードの名前は、7文字以上だと「…」で切れる(例: バースデーケーキ王)。「戦闘の常時表示を絞る案」は、フェーズ4で出す。
- `test:actions` の2件の失敗(ロックオン枠の古いテスト)と `tsc` の22件のエラーは、作業前から同じで、今回の変更とは無関係(フェーズ1の記録を参照)。
