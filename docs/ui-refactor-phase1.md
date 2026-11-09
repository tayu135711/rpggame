# UI整理 フェーズ1(土台づくり)の記録 — 2026/11/05

見た目は変えていない。既存の HTML・JS・既存のCSSの値には触らず、「これから使う部品」を足しただけ。

## 1. 足したもの

| 場所 | 内容 |
|---|---|
| css/style.css の `:root` | 文字サイズ5段階、暗幕2種、重なり順7段階、状態色3つ(値は下の表) |
| css/style.css の末尾 | 共通部品: `.is-hidden` / `.modal-overlay`(+`.is-strong` `.is-confirm`) / `.modal-box` / `.modal-actions` / `.btn.btn-ok` / `.btn.btn-danger` |
| scripts/ui-audit.mjs | 前後の数字を同じ数え方で出す計測スクリプト(読み取り専用)。`node scripts/ui-audit.mjs` で実行。別フォルダを測るときは `node scripts/ui-audit.mjs <フォルダ>` |
| docs/ui-refactor-phase1.md | このファイル |

### 決めた値

| 種類 | 変数 | 値 |
|---|---|---|
| 文字サイズ | `--fs-xs` `--fs-sm` `--fs-md` `--fs-lg` `--fs-xl` | 12 / 14 / 16 / 20 / 28px |
| 暗幕 | `--scrim` | `rgba(43,24,16,.55)` 今いちばん多い茶色の暗幕(ガチャ・パーティ・図鑑・釣り上げ)と同じ |
| 暗幕 | `--scrim-strong` | `rgba(43,24,16,.78)` 今の .72〜.88 の中間。進化・結果表示など |
| 重なり順 | `--z-screen` `--z-hud` `--z-modal` `--z-confirm` `--z-toast` `--z-tutorial` `--z-fade` | 20 / 30 / 50 / 70 / 90 / 95 / 9000 |
| 状態色 | `--state-fresh` `--state-warn` `--state-danger` | 緑 `--green` / 黄 `--gold` / 赤 `--red`(既存パレットを参照) |
| 画面幅 | (変数なし。@mediaではvar()が使えないため) | 560px(縦持ちスマホ)と 760px(横持ちスマホ・小型タブレット)。書き方は `(max-width: 560px)` に統一 |

暗幕は `--ink`(#2b1810)を透かした色にしたので、洋菓子パレットの焦げ茶と必ずそろう。

### 共通クラスを付けるときの決まり(フェーズ3)
- 既存の `#id { ... }` の指定が優先される(idのほうがクラスより強い)。付けただけでは今の見た目は変わらないが、`#id` に書かれていない項目(余白・アニメ・フォントなど)はクラスの値が入る。1画面ずつ見比べて付ける。
- 表示/非表示は、今までの `style.display`(JS) でも `.is-hidden` でも切り替えられる。`.is-hidden` は `!important` 付き。
- `.modal-overlay` の既定の重なりは `--z-modal`。別のモーダルの上に開くものは `z-index: calc(var(--z-modal) + 1)` で上書きする。確認ダイアログは `.is-confirm`。
- `.modal-box` は `.tag-panel` と同じ紙タグ型 + 既存の出現アニメ(`modal-box-pop-in`)。`prefers-reduced-motion` ではアニメを止める。
- `.btn.btn-ok` / `.btn.btn-danger` は今のインラインstyle(緑/赤 + 影 `2px 2px 0 var(--ink)`)と同じ見た目で、高さだけ44px以上。

## 2. 重なり順の対応表(現在の値 → 新しい段階)

| 新しい段階 | 今の値 → 対象 |
|---|---|
| `--z-screen` 20 | **20**: diamond-shop-screen, ex-stage-select-screen, fusion-shop-screen, island-overlay, shop-screen, stage-select-screen / **30**: battle-overlay / **100**: title-screen |
| `--z-hud` 30 | **4**: food-poison-badge, meal-count-badge, stage11-timer-badge, stamina-badge / **5**: explore-menu-buttons / **6**: party-panel / **8**: map-enemy-labels / **12**: minimap-wrap / **18**: stage-guide-hint / **25**: mobile-action, mobile-controls / **29**: encounter-flash / **30**: encounter-exclaim / **38**: coop-anime-fx / **42**: boss-speech / **50**: screen-flash-global / **60**: altar-info / **62**: balanced-nutrition-burst / **65**: decoration-editor-toolbar(class) / **200**: btn-fullscreen-toggle |
| `--z-modal` 50 | **40**: battle-victory-modal, dex-modal, gacha-modal, help-modal, inventory-modal, party-modal, shop-quiz-modal, shrine-quiz-modal, shrine-result-modal, todo-modal / **44**: fusion-reveal-modal / **45**: minimap-zoom-overlay / **46**: battle-victory-modal, inventory-modal / **47**: chest-loot-modal, compost-modal, cooking-modal, loot-reveal-modal, stage-clear-modal / **48**: fishing-ring-modal / **97**: ally-draw-modal |
| `--z-modal` + 1 | **45**: dex-new-registration, dex-viewer-modal / **48**: evolution-modal / **49**: fish-catch-modal / **210**: nutrition-note-modal / **220**: appearance-modal, audio-settings-modal / **2000**: denpa-status-modal |
| `--z-modal` + 2 | **260**: meal-eat-animation |
| `--z-confirm` 70 | **60**: chest-confirm-panel, corridor-confirm-panel, decoration-picker-panel, decoration-remove-confirm-panel, decoration-rotate-panel, diamond-confirm-panel, diamond-shop-confirm-panel, fishing-start-confirm-panel, fusion-shop-confirm-panel, gate-confirm-panel, heal-spot-confirm-panel, port-confirm-panel, retire-confirm-panel, shop-confirm-panel / **70**: eat-confirm-panel / **90**: dialogue-box / **150**: generic-confirm-panel ※confirm + 1 |
| `--z-toast` 90 | **96**: toast / **120**: battle-resource-callout(JS生成), stat-change-overlay(JS生成) |
| `--z-tutorial` 95 (+1, +2) | **85**: takeo-tutorial-lock / **94**: takeo-tutorial-ring / **95**: takeo-tutorial-cursor / **500**: gfx-fps |
| `--z-fade` 9000 (+1〜+3) | **9997**: scene-fade-overlay / **9998**: opening-sea-overlay / **9999**: opening-fade / **10000**: boot-loading-screen |

読み方:
- 太字が今の z-index、そのあとが対象の id。**置き換えるのはフェーズ3**。今回は表を作っただけ。
- `#battle-overlay` / `#island-overlay` / 各ショップ画面 / `#title-screen` の中にある要素は、親が重なりの枠を作っているので外には影響しない。そのまま残す。例: 戦闘の演出(skill-burst 35・skill-banner 40・skill-cutin 41・crit-stamp 42・stage-clear-banner 55・battle-menu-backdrop 74・battle-help-panel 75・battle-tutorial-hint 92 など)は戦闘画面の中だけの話。
- 値が -1〜10 くらいの「部品の内側の前後関係」(装備・denpa・タイトルの飾りなど)もそのまま。
- `#battle-victory-modal` と `#inventory-modal` は、CSSに 40 と 46 の2か所があり、あとの 46 が有効。
- 同じ段階に入る要素どうしの前後関係は、HTMLの並び順で決まる。重なって出るものだけ `calc(var(--z-xxx) + n)` で残す(表の「+1」「+2」)。
- トーストは 96 → 90 だが、手前に出られなかったモーダル(ally-draw 97・nutrition-note 210・appearance 220・meal-eat 260・denpa-status 2000)はすべて 50 台に下がるので、トーストが全モーダルより手前になる。

### 要確認(今と前後関係が変わりうるもの。フェーズ3で1つずつ見る)
| 対象 | 変わること |
|---|---|
| `#battle-overlay` 30 → 20 | モバイル操作ボタン(25 → 30)が戦闘の上に出ないか。今は戦闘開始時にJSで非表示にしているので問題ないはず |
| `#title-screen` 100 → 20 | タイトル中にHUD(30)が出たままにならないか |
| `#btn-fullscreen-toggle` 200 → 30 | 今はモーダルより手前。モーダルの裏になる(開いている間は押せない) |
| `#screen-flash-global` 50 / `#balanced-nutrition-burst` 62 / `#altar-info` 60 / `.decoration-editor-toolbar` 65 → 30 | 今はモーダルより手前。モーダルの上でも出したいなら `modal + 1` にする |
| `#ally-draw-modal` 97 → 50 | 今はトーストより手前。トーストが隠れる原因の1つ |
| `#dialogue-box` 90 → 70 / 汎用確認 150 → 71 | 会話・確認パネル(60〜70)・汎用確認の前後関係を、HTMLの並び順で確認 |
| `#takeo-tutorial-lock` 85 → 95 | トースト(90)より手前になり、トーストが薄暗くなる |

## 3. 事前調査との照合(作業前の実ファイル)

数え方の違いで差が出る項目は、「補足」に書いた。大筋(結論)は変わらない。

| 項目 | 調査 | 実測 | 補足 |
|---|---|---|---|
| A font-size px宣言 | 約615 | 634 | |
| A 12px未満 | 314(51%) | 325(51.3%) | 11px 110 / 10px 90 / 9px 73 / 8px 30 / 7px 8(ほかに 8.5〜11.5px が14件) |
| A 部品別(装備/denpa/party/roster/battle/fusion/title) | 44/32/20/16/13/13/12 | 57/40/33/25/20/15/22 | セレクタに名前を含む宣言を数えた。順位は同じ(titleだけ戦闘・合成より多い) |
| A `user-scalable=no` | あり | あり | 一致 |
| B hex直書き | 1,058 | 1,082 | `:root` の定義17を除くと1,065 |
| B hexの種類 / 1回だけ | 636 / 519 | 661 / 543 | 最多 `#ffffff` 170回は一致 |
| B `#2b1810` / `#fffaf0` の直書き | 残っている | 8 / 5 | `:root` の外 |
| B 暗幕の種類 | 20 | 25 | 全画面を覆う position:fixed のルール35のうち、背景ありの種類。茶・紺・紫の混在は調査どおり(下) |
| C modal/overlay/screen を含むid | 40 | 41 | すべてclass指定なし(41/41) |
| C 全画面オーバーレイのCSS定義 | 34 | 35 | |
| C ショップ3種の共通要素 | 9種 | 9種 | 一致(canvas, canvas-wrap, confirm-panel, dialogue, list-panel, npc-portrait, npc-portrait-img, screen, title) |
| D openConfirmDialog 呼び出し | 17 | 15 | コード中の数。コメントの例2つを含めると17 |
| D 専用パネル / 実質未使用 | 13 / 9 | 13 / 9 | 一致。未使用9 = gate, corridor, chest, heal-spot, decoration-remove, shop, diamond-shop, fusion-shop, port。**追加の発見**: このうち gate / corridor / chest / heal-spot の4つは、パネル自体のidがJSに残っている。フェーズ3で消すときは、その参照も一緒に整理する |
| E z-index | 156宣言 / 59種 | 151 / 58種 | ほかに HTML のインライン style に17件(確認パネルなどの 50/60/70/150)。各モーダルの値(40/45/47/48/49/97/210/220/2000、トースト96、meal-eat 260)は一致 |
| F @mediaの幅の境目 | 13種 | 13種 | 一致(480,520,560,561,580,600,620,700,701,719,720,760,880) |
| F 100vh / 100dvh | 7 / 1 | 7 / 1 | 一致。(max-width:560px) は空白あり3・なし1の2通りの書き方 |
| F 700pxのルール数 | 約120 | 133 | |
| G ボタンの高さ | すべて40px未満 | 概ね一致 | `.btn` 34px と `.shop-buy-btn` 36px は 700px以下のときだけ(`.btn` の通常時は、余白と文字サイズから見て34px前後)。`.title-btn` の34pxは「画面の高さ520px以下」のときだけで、通常は44〜55px。`.btn.cmd` は 28/32/36px。ほかに `.title-btn-quiet` 38、`.gfx-seg button` 34、`.denpa-btn-act` 32〜34。ボタン本体で高さ40px未満のルールは12(ボタン内のアイコンなどは除く) |
| H インラインstyle | 326件(134種) | HTML 157件(57種) + JS内 182件 = 339件(144種) | 調査はHTMLとJSの合算とみられる |
| H 繰り返しの型 | display:none 34 / 中央配置 12 / 赤緑ボタン 27 / flex gap10 12 | 52 / 15 / 29 / 12 | display:none は「含む」で数えたので多い |
| I style.display= / getElementById | 314 / 640 | 328 / 676 | |
| I 〜Openフラグ / 開閉関数 | 約12 / 117 | 13 / 109 | 関数は数え方の差 |
| I isIslandMenuOpen | island-stage.ts:83、8項目、呼び出し6 | island-stage.ts:83、**23条件**、呼び出し5 | 条件がその後増えている。`isFieldMenuOpen` の呼び出し2は一致 |
| I showToast の定義 | party.ts:882 | party.ts:885 | 3行ずれ |
| J 未使用クラスの候補 | 102 / 667 | 102 / 685 | 候補数と内訳(equip 34, roster 18, nutrition 6, party 6, box 5, equipment 5, badge 5)は一致 |
| J HTMLの未参照id | 38 | 36 | JS・CSS・テストのどこにも出ないid。JSから参照されないidだけなら127 |
| K 絵文字・記号 | JS 91行(44種) / HTML 24 / CSS 13 | 絵文字だけで JS 54行(73種) / HTML 12 / CSS 1。記号(★✓✕●→▶など)を足すと JS 105行 / HTML 7 / CSS 2 | 数える文字の範囲が違うので比べられない |
| K トースト文言 | 179件(空白あり141・なし38 / 漢字126・かなのみ53) | 187件(153・34 / 139・48) | |
| L 島メニューの項目 | 11 | **12** | 「たい肥の丘」が追加済み |

暗幕の色の内訳(調査どおり混在を確認):
- 茶: ガチャ・パーティ・図鑑・釣り上げ `.55`、新規登録・合成お披露目・ally-draw `.72`、ミニマップ拡大 `.7`、図鑑ビューア `.75`
- 紺: 外見選択・設定 `.72`、料理・たい肥 `.58`、denpa-status `.88`
- 紫: loot-reveal・stage-clear `.72`、進化 `.85`、nutrition-note `.42`

## 4. フェーズ1の前後

| 項目 | 前 | 後 |
|---|---|---|
| font-size 12px未満 | 325 | 325 |
| hex直書き(種類) | 1,082(661) | 1,082(661) |
| rgba直書き | 455 | 457(+2 = 暗幕2種の定義) |
| z-index 宣言 | 151 | 153(+2 = `.modal-overlay` の2つ。どちらも `var(--z-*)`) |
| @media 幅の境目 | 13種 | 13種(560pxのブロックが +1 = `.modal-box` 用) |
| 全画面オーバーレイのCSS定義 | 35 | 36(+1 = 共通クラス `.modal-overlay`) |
| インラインstyle(HTML) | 157 | 157 |
| style.display= | 328 | 328 |
| 旧CSSの候補 | 102 | 102(新しい共通クラスは数えない設定) |
| 共通トークン | なし | 文字サイズ5・暗幕2・重なり順7・状態色3 |
| 共通クラス | なし | 6つ |

## 5. テスト結果(作業後)

- `npm test`(16本): すべて合格
- 単独のスクリプト: test:appearance 25/25、test:village 123/123、test:discovery 10/10、test:graphics 46/46、test:battle-quality 21/21、test:coop-motion 16/16、test:tutorial-cursor 26/26、test:boot ・ test:village-reach ・ check:window-sync は正常終了
- `npm run build`: 成功。作った dist の CSS に新しい部品が入っていることを確認。sw.js の版は CSS の中身から自動で付く
- **test:actions: 35合格 / 2不合格。作業前の元のzipでも同じ2件**(今回の変更とは無関係)。原因は、2026/10/29 にロックオンの赤い枠を完全に廃止したのに、テストが古い実装(`Box3` で枠の大きさを決める・`ringMat` の色)の文字列を探したままなこと。コードは意図した変更なので、**直すのはテスト側**(2件を「枠を描かない」ことの確認に書き換える)。`npm test` に入っていないため、CI では見えていなかった
- **tsc --noEmit: 22件のエラー。作業前と出力が同一**(js/island-stage.ts 13、maze-render.ts 5、island-scene.ts 2、save.ts 1、battle-scene.ts 1。save.ts は `CompostSaveState` が見つからない)。CSSとは無関係
- test:e2e: この環境では実ブラウザ(Chromium)を取得できず未実行。フェーズ1は既存の要素に何も付けていないので影響は小さい。お手元で `npm run build && npm run test:e2e` を実行してください

## 6. フェーズ2の前に決めたいこと(見た目が変わるもの)

1. 暗幕の統一: 紺・紫の暗幕(外見選択・設定・料理・たい肥・denpa-status・進化・loot-reveal・nutrition-note)を、茶色の `--scrim` / `--scrim-strong` にそろえる。画面の雰囲気が茶色寄りになる。
2. 状態色: いまの鮮度の色(denpa の fresh/warn/spoiled)は Tailwind 系の明るい色(緑 #16a34a / 黄 #d97706 / 赤 #be123c)。`--state-*` は洋菓子パレットの緑・ゴールド・赤にしたので、鮮度表示に適用すると少し落ち着いた色になる。
