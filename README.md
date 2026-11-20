# RPG Game

Three.jsで作っている、探索・捕獲・育成・バトルを楽しむブラウザRPGです。
食べ物をモチーフにした島や迷路を歩き、敵を仲間にしてパーティを育てます。

## 主な要素

- 3Dの島と迷路ステージを探索
- シンボルエンカウント方式のコマンドバトル
- 敵の捕獲、パーティ編成、ボックス管理
- レベルアップ、進化、属性、装備、ガチャ
- 宝箱、ボス、回廊、釣り、料理、図鑑などの寄り道要素
- PC操作とスマートフォン操作に対応
- セーブ・ロード、セーブデータのバックアップ

## 動作環境

- Node.js
- npm
- WebGLに対応したブラウザ

## セットアップ

```bash
npm install
```

## 起動方法

開発サーバーを起動します。

```bash
npm run dev
```

表示されたURLをブラウザで開いてください。

本番用ファイルを作成する場合は、次のコマンドを使います。

```bash
npm run build
npm run preview
```

`dist/`はビルド時に生成されるため、通常は直接編集しません。

## 操作方法

### PC

- `WASD` / 矢印キー：移動
- `Z` / `Enter` / `Space`：決定・調べる
- `Shift`：ダッシュ
- マウス：ボタン操作、カメラ操作

### スマートフォン

画面に表示される移動ボタンやタッチ操作を使用します。

## テスト

### 通常テスト

```bash
npm test
```

セーブ・ロード、戦闘、チュートリアル、釣り、図鑑、グラフィック設定などの自動テストを実行します。

個別に実行する場合は、`npm run test:feature-flags`（機能スイッチ・主人公の見た目・村人）と`npm run test:enemy-motion`（敵の技モーション）も使えます。

### 起動テスト

```bash
npm run test:boot
```

全スクリプトを疑似ブラウザ環境で読み込み、起動時エラーがないか確認します。

### 実ブラウザE2Eテスト

初回のみPlaywrightとChromiumを準備します。

```bash
npm install
npx playwright-core install chromium
```

実行します。

```bash
npm run build
npm run test:e2e
```

デスクトップとスマートフォン相当の画面サイズで、次の流れを確認します。

```text
初回起動 → 見た目選択 → 導入イベント → 島 → 設定 → ステージ1 → 最初の戦闘
```

加えて、釣り中の画面離脱、セーブ/ロード、`blur`時のキー解除、宝箱・ミミック演出の持ち越し防止、総攻撃とボス帰還の配線も確認します。

テスト結果とスクリーンショットは`e2e-report/`に生成されます。このフォルダは一時的な生成物のため、Gitには追加しません。

便利な実行方法：

```bash
E2E_ONLY=desktop npm run test:e2e
E2E_ONLY=mobile npm run test:e2e
E2E_HEADED=1 npm run test:e2e
```

PowerShellでは環境変数を次のように設定します。

```powershell
$env:E2E_ONLY="desktop"
npm run test:e2e

$env:E2E_HEADED="1"
npm run test:e2e
```

### その他の確認

```bash
npm run check:window-sync
npm run test:village
npm run test:village-reach
```

パーティ画面の見た目の崩れ検査(PC幅1280×720とスマホ幅390×844で、操作ボタンの帯が画面内に収まり、「とじる」と重ならず、一覧をスクロールしても動かないことを確認)。先に`npm run build`が必要です。ブラウザを使うため`npm test`には含めていません。

```bash
npm run build
npm run test:party-layout
```

## 機能スイッチ（隠している機能）

遊びの要素が多くなりすぎたため、一部の機能は消さずに**隠しています**（データ・セーブ・コードは残っています）。
`js/config.ts`の`FEATURE_FLAGS`を`true`にすると、そのまま復活します。

| スイッチ | 隠している機能 | 隠している間の挙動 |
| --- | --- | --- |
| `exStages` | EXステージ（証の祭壇・エクストラのタブ・証の表示） | ステージ11（最終決戦）は「ステージ9クリア」で開く |
| `eventStages` | イベント（実りのオアシス島・おまつり屋台通り） | ステージ選択のイベントのタブと、ボックスの「屋台におすそわけ」を隠す |

主人公の見た目の選択肢は`js/models-blocky-hero.ts`の`BLOCKY_PLAYER_SKIN_IDS`（6種類）で決まります。
18種類の絵は、装備の服の見た目と村人（`js/models-villagers.ts`の`VILLAGER_BLOCKY_SKINS`）に使っているので消さないでください。

敵の通常攻撃の「得意な動き」は`js/battle-effects.ts`の`ENEMY_MOTION_RULES`（名前で決まる表）と、
`ENEMY_MOTION_BY_ELEMENT`（表に無い敵の属性別の傾向）で調整できます。遠距離の弾の動き`bolt`のタイミングは`BOLT_MOTION`です。

## ファイル構成

| 場所 | 内容 |
| --- | --- |
| `index.html` | ゲーム画面とUIの土台 |
| `js/main.ts` | メインループ、入力、フィールド全体の制御 |
| `js/maze-*.ts` | 迷路生成、ステージ固有処理 |
| `js/island-*.ts` | 島、ショップ、釣り、図鑑などの島機能 |
| `js/battle-*.ts` | 戦闘画面、コマンド、演出、カメラ |
| `js/models-*.ts` | キャラクターやステージの3Dモデル |
| `js/config.ts` | 敵、仲間、ステージ、バランス設定 |
| `js/save.ts` | セーブ・ロード・データ移行 |
| `js/audio.ts` | BGM・効果音 |
| `css/style.css` | UI・画面レイアウト |
| `test/` | 自動テスト |
| `scripts/` | E2Eテストなどの補助スクリプト |
| `docs/` | 詳細仕様書 |

## 編集時の注意

- 編集するのは基本的に`js/*.ts`、`css/style.css`、`index.html`です。
- `dist/`は`npm run build`で生成されるため、手動編集しません。
- ゲームロジックを変更したら、少なくとも`npm test`と`npm run build`を実行します。
- 画面遷移、遅延演出、入力処理を変更した場合は`npm run test:e2e`も実行します。
- 効果音や演出の追加では、別画面へ移動した後に遅延処理が残らないか確認します。

## 詳細ドキュメント

- [ダンジョン探索仕様](docs/dungeon-exploration-spec.md)
- [バックエンド仕様](docs/backend-spec.md)

## ライセンス

現在の`package.json`ではISCライセンスを使用しています。
