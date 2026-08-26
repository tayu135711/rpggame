# TypeScript全面移行 フェーズ0依存関係マップ

調査日: 2026-08-19  
対象ブランチ: `migration/phase-0-dependency-map`  
対象: `index.html` と `js/**/*.js`（vendor除く）

## 調査結果

| 項目 | 件数 |
| --- | ---: |
| ゲーム本体のJavaScriptファイル | 46 |
| トップレベル定義シンボル | 1,445 |
| 別ファイルから参照されるシンボル | 692 |
| 別ファイルからの参照出現数 | 6,290 |

この集計は、トップレベルの `var` / `let` / `const` / `function` / `class` と
`window.foo = ...` を定義として抽出し、別ファイル内の同名トークンを参照として数えたものです。
文字列・コメント・同一ファイル内の参照を完全に除外するAST解析ではないため、フェーズ2以降の型定義作成時には実際のコード位置を再確認します。

## index.html の暗黙の読み込み順

現在は全ファイルが classic script として、次の順番で読み込まれます。この順番により、前のファイルのトップレベル変数・関数が後のファイルから暗黙に見えています。

1. `js/vendor/three.min.js`
2. `js/vendor/EffectComposer.js`
3. `js/vendor/RenderPass.js`
4. `js/vendor/ShaderPass.js`
5. `js/vendor/CopyShader.js`
6. `js/vendor/LuminosityHighPassShader.js`
7. `js/vendor/UnrealBloomPass.js`
8. `js/timing-ring.ts`
9. `js/config.ts` (元 `config.js`)
10. `js/audio.ts`
11. `js/story.ts (元 story.js)`
12. `js/models-common.ts (元 models-common.js)`
13. `js/models-trainer.ts (元 models-trainer.js)`
14. `js/models-scenery.ts (元 models-scenery.js)`
15. `js/models-stage1.ts (元 models-stage1.js)`
16. `js/models-stage2-3.ts (元 models-stage2-3.js)`
17. `js/models-stage4-5.ts (元 models-stage4-5.js)`
18. `js/models-stage6.ts (元 models-stage6.js)`
19. `js/models-stage7.ts (元 models-stage7.js)`
20. `js/models-stage8.ts (元 models-stage8.js)`
21. `js/models-stage9.ts (元 models-stage9.js)`
22. `js/models-stage11.ts (元 models-stage11.js)`
23. `js/models-stage12.ts (元 models-stage12.js)`
24. `js/models-enemy-types.ts (元 models-enemy-types.js)`
25. `js/story-entrance.ts`
26. `js/knowledge.ts`
27. `js/maze-render.ts (元 maze-render.js)`
28. `js/maze-generate.ts (元 maze-generate.js)`
29. `js/maze-stage1.ts (元 maze-stage1.js)`
30. `js/maze-stage2.ts (元 maze-stage2.js)`
31. `js/maze-stage3.ts (元 maze-stage3.js)`
32. `js/maze-stage4.ts (元 maze-stage4.js)`
33. `js/maze-stage5.ts (元 maze-stage5.js)`
34. `js/maze-stage6.ts (元 maze-stage6.js)`
35. `js/maze-stage7.ts (元 maze-stage7.js)`
36. `js/maze-stage8.ts (元 maze-stage8.js)`
37. `js/maze-stage9.ts (元 maze-stage9.js)`
38. `js/maze-stage10.ts (元 maze-stage10.js)`
39. `js/maze-stage11.ts (元 maze-stage11.js)`
40. `js/maze-stage12.ts (元 maze-stage12.js)`
41. `js/maze-stage13.ts (元 maze-stage13.js)`
42. `js/party.ts` (元 `party.js`)
43. `js/freshness.ts` (元 `freshness.js`)
44. `js/stomach.ts` (元 `stomach.js`)
45. `js/island-scene.ts` / `js/island-fishing.ts` / `js/island-stage.ts` /
    `js/island-shop.ts` / `js/island-fusion.ts` / `js/island-dex.ts` /
    `js/island-corridor.ts`
46. `js/save.ts (元 save.js)`
47. `js/battle-scene.ts (元 battle-scene.js)`
48. `js/battle-camera.ts (元 battle-camera.js)`
49. `js/battle-effects.ts (元 battle-effects.js)`
50. `js/battle-ui.ts` (元 `battle-ui.js`)
51. `js/battle-commands.ts` (元 `battle-commands.js`)
52. `js/main.ts (元 main.js)`

vendorの7ファイルを含め、`index.html` のscriptタグは57本です。読み込み対象の非vendorファイルは52本です。分割前の `js/island.ts` と `js/models.js` は現在の `index.html` から読み込まれていません。

## 主要な共有グローバル一覧

「定義側 → 主な参照側」を、移行時に最初に型付けする共有状態・APIから記載します。

| シンボル | 定義側 | 主な参照側 |
| --- | --- | --- |
| `party`, `box`, `playerEquipInventory` | `party.ts` | `battle-*`, `freshness.ts`, `island.ts`, `models*.js`, `save.ts`, `stomach.ts`, `main.ts` |
| `TRAINER`, `takeoFighter`, `sweetPotatoFighter` | `party.ts` | `island.ts`, `battle-ui.ts`, `save.ts`, `story.ts`, `main.ts` |
| `battleState`, `battleScene`, `battleCamera` | `battle-scene.ts` | `battle-camera.ts`, `battle-ui.ts`, `battle-commands.ts`, `battle-effects.ts`, `main.ts`, `maze-generate.js` |
| `activeFighter`, `turnQueue`, `pendingActions`, `nextActor` | `battle-ui.ts` | `battle-commands.ts` |
| `scene`, `player`, `sun`, `renderer` | `main.ts` | `maze-*`, `models*.js`, `battle-*`, `island.ts`, `party.ts`, `story-entrance.ts` |
| `saveGame`, `loadGame`, `migrateSaveData` | `save.ts` | `party.ts`, `story.ts`, `stomach.ts`, `island.ts`, `maze-*`, `battle-*`, `main.ts` |
| `showToast`, `updatePartyPanel`, `updateInventoryUI` | `party.ts` / `island.ts` | `battle-*`, `save.ts`, `stomach.ts`, `story.ts`, `maze-*` |
| `showDialogue`, `showDialogueOnce`, `scopedStoryTimeout`, `storyFlags`, `STORY` | `story.ts` | `island.ts`, `maze-stage*.js`, `maze-generate.js`, `battle-*`, `main.ts` |
| `FRESHNESS_TABLE`, `FRESHNESS_STATUS`, `tickFreshness`, `getFreshnessStatus` | `config.ts` / `freshness.ts` | `party.ts`, `island.ts`, `save.ts`, `stomach.ts`, `battle-*` |
| `stamina`, `fishFoodCount`, `baitCount`, `fishingRodTier` | `island.ts` | `stomach.ts`, `save.ts`, `maze-generate.js`, `battle-*` |
| `SFX`, `BGM_PATHS` | `audio.ts` / `config.ts` | ほぼ全ゲーム領域（`battle-*`, `island.ts`, `maze-*`, `party.ts`, `story.ts`） |
| `ENEMY_TYPES`, `STAGES`, `ELEMENT_*`, 各種バランス定数 | `models-enemy-types.ts` / `config.ts` | `battle-*`, `island.ts`, `maze-*`, `party.ts`, `save.ts`, `story.ts` |
| `obstacles`, `enemies`, `stageDecorations`, `bossGate` | `maze-render.ts` | `maze-generate.ts`, `maze-stage*.js`, `main.ts`, `models*.js` |
| `setupStage*`, `spawnEnemy`, `spawnBoss`, `setupBossArena` | `maze-stage*.js` / `maze-generate.ts` | `main.ts`, `island.ts`, `story.ts`, `models-enemy-types.ts` |
| `build*` model factories | `models-*.js` | `models-enemy-types.js`, `maze-*`, `battle-*`, `island.ts`, `party.ts` |

特に `config.ts → party.ts → freshness.ts → stomach.ts → island.ts → save.ts → battle-* → main.ts` は、各ファイルのコメントにも明記された重要な依存の鎖です。

## セーブデータ境界

`save.ts` の `saveGame` / `loadGame` / `migrateSaveData` が現在のJSON境界です。フェーズ0ではこの構造を変更していません。主な保存項目は `version`, `savedAt`, `coins`, `party`, `box`, `storyFlags`, `stages`, `exStageState`, `stamina`, `fishFoodCount`, `baitCount`, `fishingRodTier`, `takeoAffinity`, `takeoRecruited`, `stageProofs`, `seenEvolvedMonsters`, `playerEquipInventory`, `pendingFoodPoisons` などで、詳細なシリアライズ形式は `js/save.ts` を正本とします。

## Three.js vendor確認

`js/vendor/three.min.js` の `REVISION` は `128`（r128）です。`CapsuleGeometry` はvendor実装に存在しません。npm移行時はまず `three@0.128.x` 近辺を固定候補とし、`EffectComposer`、`RenderPass`、`ShaderPass`、`UnrealBloomPass`、GLTFLoaderの対応版を同時に確認します。

## フェーズ0テスト安全網

既存 `test/test_suite.js` の19項目を棚卸ししました。元テストは実ゲームコードを読み込まず、ロジックをテスト内に再実装していました。

このブランチでは、ES Module化前の中間措置として以下4関数だけは実ファイルから関数本体を読み込んで実行するように変更しました。

| 実コード | テスト対象 |
| --- | --- |
| `js/save.ts` | `migrateSaveData` |
| `js/story.ts` | `showDialogueOnce`, `scopedStoryTimeout` |
| `js/stomach.ts` | `getStomachDepletedHelpMessage` |

`test/actual_logic_loader.js` は移行後に通常のES Module `import`へ置換するための一時ローダーです。残りの既存項目（釣り・装備制限・ステージ表示・進化・出港座標・Three.js API静的検査）は、対応する実装を安全にモジュール化できるフェーズで順次実コード参照へ切り替えます。

実行結果: `node test/test_suite.js` → **19 passed / 0 failed**。

## 追記: island.tsの分割 (2026-08-26)

上記フェーズ0時点では `js/island.ts` は単一ファイル(4559行)でしたが、2026-08-26に機能ごとへ分割しました(型付け内容・グローバル共有の性質はそのまま、classic scriptのまま7ファイルへ)。

| 分割後ファイル | 内容 |
| --- | --- |
| `island-scene.ts` | 島シーン/カメラ/建物・地形、島チュートリアル、タケオ・港の待機アニメ |
| `island-fishing.ts` | 釣りシステム一式(釣り場UI、タイミングゲージ連携、釣り桟橋の当たり判定) |
| `island-stage.ts` | プレイヤー移動・当たり判定、出航/帰還カットシーン、スタミナ、ステージ選択・EXステージ選択、船着き場の会話確認 |
| `island-shop.ts` | ガチャモーダル、どうぐや、ダイヤショップ |
| `island-fusion.ts` | 合体屋(フュージョンショップ) |
| `island-dex.ts` | パーティ編成・ボックス、図鑑(зукан)、持ち物一覧 |
| `island-corridor.ts` | 学びの回廊(神社アリーナ・クイズ) |

このドキュメント本文中の「`island.ts`」という表記は分割前の記述であり、現在は上記7ファイルの総称として読み替えてください。読み込み順は分割前の `island.ts` があった位置(`stomach.ts` の直後・`save.ts` の直前)をそのまま維持しており、依存の鎖 `config.ts → party.ts → freshness.ts → stomach.ts → island-*.ts → save.ts → battle-* → main.ts` に変更はありません。

分割は行単位の抽出のみで、コードの中身・関数シグネチャ・型注釈・`as any`の量は変更していません(構造分割のみ、型安全性の改善は含まない)。`tsc --noEmit` 0エラー・`test_suite.js` 19/19 pass・`vite build` 成功を確認済みです。
