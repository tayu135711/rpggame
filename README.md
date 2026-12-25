
# くうたび

**食べて、集めて、栄養で仲間と強くなる食べもの冒険RPG**

PCの横画面で遊ぶ 3D 冒険 RPG です（PWA 対応）。スマホで遊ぶ場合は横持ちにしてください（動作確認は Pixel 8a 横持ちのみで、縦持ち・iPhone は対象外です）。  
食べ物モチーフの仲間を集め、迷路を探索し、料理や釣り、鮮度・栄養管理をしながら強敵に挑みます。

---

## 主な特徴

- **3D 迷路探索 & ターン制バトル**
  - Three.js による 3D ダンジョン（全 17 ステージ＋試練・イベントステージ）を探索し、個性豊かな敵と戦います。
  - 「こうげき」「とくぎ」「ぼうぎょ」に加え、栄養バランスをそろえて発動する「バランス総攻撃！」などの特殊技を搭載。
- **「胃袋・栄養・鮮度」システム**
  - 仲間や釣った魚、おべんとうを食べて主人公を強化・HP 回復します。
  - 胃袋に異なる 3 種類の栄養をためると「バランス総攻撃！」が使用可能になります。
  - 食べ物には**消費期限**・**賞味期限**や**追熟（食べ頃）**があり、冷蔵庫（ボックス）への保管や期限管理（食中毒の回避）が攻略の鍵になります。
- **島での生活 & カスタマイズ**
  - 島デコレーション（家具の配置・回転）、釣り、料理・コンポスト、モンスター図鑑（3D モデル鑑賞・豆知識付き）などを楽しめます。
- **船での航海**
  - ステージ 1 クリア後、港から船で出航して未知の島を発見したり、海上で釣りをしたりできます。
- **部屋コード対戦（オンライン PvP）**
  - 6 文字の部屋コードを共有し、自分のパーティで 2 人同時選択・ターン制の通信対戦ができます。

---

## 操作方法

| 操作 | PC（キーボード / マウス） | スマホ横持ち（タッチ） |
| --- | --- | --- |
| 移動・操船 | `WASD` / 矢印キー | 画面左のバーチャルスティック |
| 話す・調べる・決定 | `Z` / `Enter` / `Space` | 画面の「はなす」ボタン / タップ |
| デコモード（家具回転など） | `A` / `D` / 左右キー / クリック | `↺` `↻` ボタン / タップ |

※ ゲーム内の「あそびかた」モーダルからいつでも操作・ルールを確認できます。

---

## 開発環境のセットアップ

### 必要環境

- Node.js（CI では Node 22 を使用）
- npm

### コマンド一覧

```bash
# 依存パッケージのインストール
npm install

# 開発サーバーの起動 (Vite)
npm run dev

# TypeScript 型チェック
npm run typecheck

# 本番ビルド (dist/ へ出力)
npm run build

# ビルド結果のローカルプレビュー
npm run preview
```

### テスト

```bash
# 全単体・結合テストを実行
npm test

# 主な個別テストの例
npm run test:pvp          # 部屋コード対戦ロジック
npm run test:boot         # 起動画面・初期化
npm run test:release      # リリース前チェック
npm run test:e2e          # E2E スモークテスト (Playwright)
```

---

## 環境変数・バックエンド連携

部屋コード対戦では WebSocket 中継サーバーを使用します。

- `.env.production` に本番ビルド用の設定が記載されています：
  - `VITE_PVP_WS_BASE_URL`: バックエンドのベース URL（末尾に `/` や `/ws/room` は付けません）。部屋コード対戦の WebSocket 接続先と、セーブ同期など API の接続先を兼ねます
- 未指定の場合は、セーブ同期などの API は本番バックエンド（`https://kuutabi-backend.onrender.com`）へ接続します。ローカル開発で本番へつなぎたくない場合は、開発用バックエンドの URL を指定してください。

---

## ディレクトリ構成

```text
.
├── .github/workflows/   # GitHub Pages 自動デプロイ設定
├── css/                 # スタイルシート (style.css)
├── docs/                # 仕様書・設計メモ・リリースチェックリスト
├── icons/               # PWA 用アプリアイコン
├── images/              # ゲーム内画像素材
├── audio/               # BGM・効果音素材
├── js/                  # ゲーム本体スクリプト (.ts / .js)
│   └── vendor/          # Three.js 等の外部ライブラリ
├── public/              # manifest.json 等の静的ファイル
├── scripts/             # E2E テスト・同期チェックスクリプト
├── src/                 # Vite エントリーポイント (main.ts) と型定義
├── test/                # テストスイート
├── index.html           # エントリー HTML
├── sw.js                # Service Worker (ビルド時にキャッシュ版ハッシュを自動付与)
├── tsconfig.json        # TypeScript 設定
└── vite.config.mts      # Vite ビルド設定
```

> **補足**: `js/` 配下の `.ts` ファイルは現在クラシックスクリプトとして順次読み込まれる構成になっています。本番ビルド時は `vite.config.mts` 内のプラグインにより型除去が行われ、`dist/` に出力されます。

---

## ドキュメント

詳細な仕様や開発メモは [`docs/README.md`](docs/README.md) にまとまっています。

- [部屋コード対戦仕様](docs/pvp-spec.md)
- [3Dダンジョン探索 現行仕様・ロードマップ](docs/dungeon-exploration-spec.md)
- [バックエンド連携仕様書・ロードマップ](docs/backend-spec.md)
- [完成前チェックリスト](docs/release-checklist-20261120.md)

---

## デプロイ

`main` ブランチへ push すると、GitHub Actions（`.github/workflows/deploy-pages.yml`）が自動で `npm test` と `npm run build` を実行し、`dist/` の内容だけを公開リポジトリ `tayu135711/kuutabi` へ履歴なし（force_orphan）で公開します。公開URLは https://tayu135711.github.io/kuutabi/ です。

---

## クレジット

- BGM: MusMus（https://musmus.main.jp）
- BGM: 創作堂さくら紅葉（https://yukizakura.net/）（彼方サーバー・坂田白）
- BGM: PeriTune（https://peritune.com/）
- BGM: 音楽の卵（https://ontama-m.com/）（takai）
- 3Dキャラクター素材：Blocky Characters by Kenney (www.kenney.nl)、CC0 1.0 Universal
- 3Dキャラクター素材：Mini Characters / Cube Pets by Kenney (www.kenney.nl)、CC0 1.0 Universal（使わない動きなどを除いて改変、modified）
- 3D models by Quaternius (CC0) — Ultimate Platformer Pack 同梱 Food_Monsters、えびにぎり・にぎり・パン（大きさなどを改変、modified）
- 3D models by Mint (CC0) — ゆで卵・チーズケーキ・クロワッサン・アボカド（目・口の追加と大きさなどを改変、modified）
- 龍の3Dモデル: "Low Poly Dragon" by bocdagla (https://bocdagla.itch.io/low-poly-dragon), CC BY. 大きさ・色などの改変あり
- "Stone Golem" by vinish.dev (https://vinish.dev/free-3d-models/), CC BY 4.0（大きさなどを改変）
- "The Drowned Behemoth" by Polyfork (https://polyfork.dev/asset/the-drowned-behemoth-base), CC BY 4.0（大きさなどを改変）
- "kagami-mochi" by sugamo (https://poly.pizza/m/34UzqvW-77k), CC BY 3.0 (https://creativecommons.org/licenses/by/3.0/), modified（改変あり）
- "Takoyaki" by sugamo (https://poly.pizza/m/dKZ84zp5T6O), CC BY 3.0 (https://creativecommons.org/licenses/by/3.0/), modified（改変あり）
- "Palm Tree" by Polyfork (https://polyfork.dev/asset/palm-tree-a307da), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（実・目の追加、大きさ調整などの改変）
- "Gingerbread Man" by aimee (https://sketchfab.com/3d-models/gingerbread-man-57eadda418fa452bb70b33104d22f612), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（大きさなどの改変、軽量化・テクスチャ縮小・不要アニメ削除・頭部位置修正）
- "squid" by carlin.chu (https://sketchfab.com/3d-models/squid-410650f804a04f37820dfde80647ca41), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（大きさなどの改変、軽量化・テクスチャ縮小・不要アニメ削除）
- "The Kraken" by Fabian van Dorst (https://sketchfab.com/3d-models/the-kraken-55d900af1bfa460fb0f9304ab9fc594b), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（大きさなどの改変、軽量化・テクスチャ縮小・不要アニメ削除）
- "Taco Fighter" by Lucluc lucia (https://sketchfab.com/3d-models/taco-fighter-628464f23f1a408eb31892ded57a32a4), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（大きさなどの改変、軽量化・テクスチャ縮小・不要アニメ削除・FBXからGLBへ変換）
- "Arepa V4 Fighter" by Lucluc lucia (https://sketchfab.com/3d-models/arepa-v4-fighter-f522c62aa37b4d00895c3991e5bb073b), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（大きさなどの改変、軽量化・テクスチャ縮小・不要アニメ削除）
- "Hamburguer Fighter" by Lucluc lucia (https://sketchfab.com/3d-models/hamburguer-fighter-ed0f5e257fda45b0ac1d6fc6a1d12b4b), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（大きさなどの改変、軽量化・テクスチャ縮小・不要アニメ削除）
- "Pumpkin Knight" by Skeletal_raven_arts (https://sketchfab.com/3d-models/none-103d6bd48c4f4255a7e4fd960ac0b296), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（大きさなどの改変、軽量化・テクスチャ縮小・不要アニメ削除）
- "Cute Ghost - Animated (Idle, Wave, Scared)" by Arsyuta777 (https://sketchfab.com/3d-models/cute-ghost-animated-idle-wave-scared-e50bb17a19d849c590bac5d66779a6c9), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（大きさなどの改変、軽量化・テクスチャ縮小・不要アニメ削除）
- "Animated Crab" by dercruz926 (https://sketchfab.com/3d-models/animated-crab-bbfe14b8698d4cdf901f90536b7d4e1e), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（大きさなどの改変）
- Sushi Egg by Kenney (www.kenney.nl), CC0 1.0 Universal, modified
- "watermelin" by LanaGre (https://sketchfab.com/3d-models/watermelin-dc6f7a47fdf84d18a88cdcad728a8cf2), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（改変あり）
- "Kawaiicecream" by DogOnAKeyboard (https://sketchfab.com/3d-models/kawaiicecream-98d60aa30b484fdd80db7f3d097ffde4), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（改変あり）
- "Taiyaki" by patrakeevasveta (https://sketchfab.com/3d-models/taiyaki-a8ca187f40504b9084b9052c569e5122), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（改変あり）
- "Dango" by Voyage (https://sketchfab.com/3d-models/dango-34e0cb9038da4e1b86fdd40fdd6ff111), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（改変あり）
- "dorayaki" by BuuMya (https://sketchfab.com/3d-models/dorayaki-926b53a3423d4dc4834c2196fe6c9e79), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（改変あり）
- "Castella Cake (Low Poly)" by ditovirnantio (https://sketchfab.com/3d-models/castella-cake-low-poly-5a739414f7014608a9f432f8749dd3f3), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（改変あり）
- "Cartoon Corn Character – 3D Model" by Skill Artist (https://sketchfab.com/3d-models/cartoon-corn-character-3d-model-67a0109f3dbb437392395e95cf723eb3), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（改変あり）
- "Cool Broccoli" by FeatheredSnek (https://sketchfab.com/3d-models/cool-broccoli-5744520600de4934b44cc3e5005da2c1), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（改変あり）
- "Cute Cat in Cute Banana" by SOBOL (https://sketchfab.com/3d-models/cute-cat-in-cute-banana-fb3eee24c9fc422ea256b95d5148931f), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（改変あり）
- "Carrot Crusader" by jamethy (https://sketchfab.com/3d-models/carrot-crusader-4555b3b5554f4149b4420ab9e25e76b3), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（改変あり）
- "ChickenAndEgg" by KeitoToto (https://sketchfab.com/3d-models/chickenandegg-3e40ef02e3eb4e4faf41671a37190a63), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（改変あり）
- 効果音・声素材：効果音ラボ（https://soundeffect-lab.info/）
- 効果音：Kenney（https://www.kenney.nl/）
- Three.js：MIT ライセンス（`js/vendor/LICENSE-three.txt`）
- 整備士モデル: "Low poly Worker - Rigged" by AquaMea（https://aquamea.itch.io/low-poly-worker）。作者の説明は「Free to use. No credits needed.」。正式なライセンス名は未確認。入手日 2026/12/16。動き・目の追加・大きさなどを改変（modified）。
