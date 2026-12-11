// test_chest_clear_presentation.js — 金の宝箱の開封演出とステージクリアの流れのテスト
// (node test/test_chest_clear_presentation.js)
// 2026-12-06 追加: 電波人間のRPGの動画をお手本にした2つの演出の配線を確認する。
//  (1) 金の宝箱: 宝箱の上でお宝が光とともにせり上がる3D演出 + 主人公の喜びモーション
//      + 下部の「○○を手に入れた！」大バナー。タップでスキップ可能。
//  (2) ステージクリア: クリア保存の後に保留データを置き、島へ戻ると仲間全員が
//      集まってカメラを向いて喜ぶ一幕 (勝利ポーズ流用) → リザルト表示。
// 報酬・数値・進行には触れていないこと (演出と表示だけ) も合わせて確認する。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const mazeGen = read('js/maze-generate.ts');
const modelsTrainer = read('js/models-trainer.ts');
const modelsCommon = read('js/models-common.ts');
const battleCommands = read('js/battle-commands.ts');
const battleUi = read('js/battle-ui.ts');
const islandStage = read('js/island-stage.ts');
const html = read('index.html');
const css = read('css/style.css');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}

// ---------- (1) 金の宝箱: 大バナー「○○を手に入れた！」 ----------
check('index.html に #golden-chest-fx-banner がある', html.includes('id="golden-chest-fx-banner"'));
check('CSS に #golden-chest-fx-banner のルールがある', css.includes('#golden-chest-fx-banner {'));
check('CSS にバナーのポップアニメーションがある', css.includes('@keyframes goldenChestFxBannerIn'));
check('showGoldenChestFx がバナーに「を手に入れた！」を出す',
  mazeGen.includes("bannerEl.textContent = `${name || 'おたから'} を手に入れた！`;"));
check('演出はタップでスキップできる (pointerdown の dismiss)',
  mazeGen.includes("window.addEventListener('pointerdown', dismiss)"));
check('スキップで3Dショーケースも一緒に消える',
  mazeGen.includes('dismissGoldenChestShowcase();'));

// ---------- (2) 金の宝箱: 3Dショーケース (お宝がせり上がる) ----------
check('playGoldenChestShowcase が定義されている', /function playGoldenChestShowcase\(chest: any\)/.test(mazeGen));
check('playGoldenChestShowcase が window に出ている', mazeGen.includes('window.playGoldenChestShowcase = playGoldenChestShowcase;'));
check('openChest が金の宝箱・ボス報酬箱でショーケースを呼ぶ',
  mazeGen.includes('if (chest.isGolden || chest.isBossReward) playGoldenChestShowcase(chest);'));
check('ショーケースは光の柱 (CylinderGeometry) を使う', mazeGen.includes('new THREE.CylinderGeometry(0.42, 0.72, 3.2, 14, 1, true)'));
check('ショーケースのお宝は金色の八面体', mazeGen.includes('new THREE.OctahedronGeometry(0.3, 0)'));
check('ショーケースは PointLight で照らす', mazeGen.includes('new THREE.PointLight(0xffc860, 0, 9, 2)'));
check('ショーケースは片付け関数で dispose する', mazeGen.includes('function cleanupGoldenChestShowcase('));
check('中身の名前ラベル attachChestShowcaseLabel が定義されている', /function attachChestShowcaseLabel\(/.test(mazeGen));
check('openChest が抽選後にラベルを付ける (setChestRewardShowcase 経由)',
  mazeGen.includes('window.setChestRewardShowcase(showcaseIcon, showcaseName);') &&
  modelsTrainer.includes('attachChestShowcaseLabel(icon, name)'));
check('蓋はショーケース側で開ける (行き過ぎて収まる回転)',
  mazeGen.includes('goldenShowcaseOwnsLid = true') &&
  mazeGen.includes('sc.lidHinge.rotation.x = -2.02 * easeOutBack(lidT)'));
check('triggerChestOpenAnimation は蓋を二重に回さない',
  mazeGen.includes('!chest.mesh.userData.goldenShowcaseOwnsLid'));
check('お宝は蓋が開くまで宝箱の中に隠れている',
  mazeGen.includes('sc.gem.visible = elapsed >= RISE_START'));
check('お宝は宝箱の上で浮遊する (上下の揺れと回転)',
  mazeGen.includes('Math.sin(floatT / 330) * 0.09') &&
  mazeGen.includes('sc.gem.rotation.y = elapsed * 0.0028'));
check('キラキラ粒子がお宝の周りを漂う',
  mazeGen.includes('new THREE.Points(') && mazeGen.includes('sc.sparkles.material.opacity'));
check('宝箱の口で光る輪がある', mazeGen.includes('new THREE.RingGeometry(0.3, 0.56, 28)'));
check('演出中は開いた宝箱を見せ続け、片付けで消す',
  mazeGen.includes('keepChestForShowcase') && mazeGen.includes('scene.remove(sc.chestMesh)'));

// ---------- (3) 主人公の喜びモーション ----------
check('playChestOpenAnimation が joy フラグを立てる (金の宝箱だけ)',
  modelsTrainer.includes('joy: special,'));
check('金の宝箱では happy の表情になる',
  modelsTrainer.includes("window.setCharacterEmotion(player, 'happy', 1900)"));
check('喜びモーションはジャンプ込みで長め (1850ms)',
  modelsTrainer.includes('duration: special ? 1850 : 720'));
check('chestOpenAnim の更新で joy のため→ジャンプ→着地がある',
  modelsCommon.includes('const crouch =') &&
  modelsCommon.includes('0.62 * jumpAir') &&
  modelsCommon.includes('armRaise * 1.55'));
check('お宝は手元に二重に出さない (宝箱の上だけ)',
  !modelsTrainer.includes('u.armR.add(rewardMesh)') &&
  modelsTrainer.includes('const rewardMesh: any = null;'));
check('joy の終了時に脚と頭も戻す',
  modelsCommon.includes('legL.rotation.x = chestAnim.baseLegLX || 0') &&
  modelsCommon.includes('head.rotation.x = chestAnim.baseHeadX || 0'));
check('joy の終了時に位置とミキサー状態を戻す',
  modelsCommon.includes('model.userData.blockyMixerPaused = chestAnim.prevBlockyMixerPaused;'));

// ---------- (4) クリアの保留データは「保存の後」に置かれる ----------
const finishClearIdx = battleCommands.indexOf('const finishClear = () => {');
check('finishClear が見つかる', finishClearIdx >= 0);
const finishClearBlock = finishClearIdx >= 0 ? battleCommands.slice(finishClearIdx, finishClearIdx + 6000) : '';
const unlockIdx = finishClearBlock.indexOf('unlockNextStageAndSave();');
const payloadIdx = finishClearBlock.indexOf('pendingStageClearCelebration = {');
check('finishClear がクリア保存 (unlockNextStageAndSave) を呼ぶ', unlockIdx >= 0);
check('保留データはクリア保存の後に置かれる (演出が二重にクリア処理をしない)',
  payloadIdx > unlockIdx && unlockIdx >= 0);
check('保留データにステージ名と獲得台帳の集計が入る (2026/12/11: 宝箱の中身だけではなく入場中の獲得全部)',
  finishClearBlock.includes('stageName: stageDef ? stageDef.name') && finishClearBlock.includes('buildStageRunLootEntries()') && !finishClearBlock.includes('loot: [] as any[]'));
check('イベントステージ名のフォールバックがある (101〜104)',
  finishClearBlock.includes("101: 'カビた難破船'") && finishClearBlock.includes("104: '星くず宇宙ステーション'"));

// ---------- (5) ボス報酬箱はアリーナでクリア画面を出さず、保留へ渡す ----------
check('openChest はアリーナで showStageClearScreen を呼ばなくなった',
  !mazeGen.includes('showStageClearScreen(lootItems'));
check('ボス報酬箱を開けたら獲得台帳の集計で保留データを更新する (宝箱の中身で上書きしない)',
  mazeGen.includes("pendingClear.loot = (typeof window !== 'undefined' && typeof (window as any).buildStageRunLootEntries") && mazeGen.includes('pendingClear.hadChest = true;') && !mazeGen.includes('pendingClear.loot = lootItems;'));
check('クリア箱の判定は試練 (exBossReturnPending) を除外する',
  mazeGen.includes("const isStageClearChest = sameScene && chest.isBossReward && currentMapMode === 'bossArena' && !exBossReturnPending;"));

// ---------- (6) リザルト表示の共通化 ----------
check('showStageClearResultModal が定義されている', /function showStageClearResultModal\(/.test(mazeGen));
check('showStageClearResultModal が window に出ている',
  mazeGen.includes('window.showStageClearResultModal = showStageClearResultModal;'));
check('showStageClearScreen は共通リザルトへ委譲する (従来の見た目を維持)',
  mazeGen.includes('showStageClearResultModal(lootQueue, stage ? stage.name : \'\', onClose);'));
check('戦利品が空のときは「なかった」行が出る',
  mazeGen.includes('（この入場で手に入れたものは なかった）'));
check('閉じるボタンは既定の「しまへ もどる」に戻る',
  mazeGen.includes("btn.textContent = 'しまへ もどる';"));

// ---------- (7) 帰還フックと島の一幕 ----------
check('returnToIslandAfterBoss が一幕の開始を呼ぶ',
  battleUi.includes('window.playStageClearCelebrationIfPending()'));
check('playStageClearCelebrationIfPending が定義され window に出ている',
  islandStage.includes('function playStageClearCelebrationIfPending(): void') &&
  islandStage.includes('(window as any).playStageClearCelebrationIfPending = playStageClearCelebrationIfPending;'));
check('一幕は開始前に保留データを消費する (二重再生防止)',
  islandStage.includes('(window as any).pendingStageClearCelebration = null;\n    playStageClearCelebration(payload);'));
check('一幕は勝利ポーズ (computeVictoryPose) を流用する',
  islandStage.includes('(window as any).computeVictoryPose(t, entry.index)'));
check('一幕の間は島の移動入力を止める (updateIslandPlayer の分岐)',
  islandStage.includes('if (islandClearCelebration) {'));
check('一幕はタップ/キーでスキップできる',
  islandStage.includes('function skipStageClearCelebration(): void') &&
  islandStage.includes('function skipStageClearCelebrationKey(e: KeyboardEvent): void'));
check('一幕の終わりにリザルト (とじる) が出る',
  islandStage.includes("showStageClearResultModal(loot, payload.stageName || '', undefined, 'とじる')") && islandStage.includes('finishStageRunLedger()'));
check('仲間モデルは一幕の終わりに片付ける (disposeModel)',
  islandStage.includes('(window as any).disposeModel(model)'));
check('index.html に #stage-clear-celebration がある', html.includes('id="stage-clear-celebration"'));
check('index.html に CLEAR!! のタイトルがある', html.includes('id="stage-clear-celebration-title">CLEAR!!'));
check('CSS に #stage-clear-celebration のルールがある', css.includes('#stage-clear-celebration {'));
check('CSS の一幕は操作を止めない (pointer-events: none)',
  /#stage-clear-celebration \{[^}]*pointer-events: none;/.test(css));
check('CSS に CLEAR!! のポップアニメーションがある', css.includes('@keyframes sccTitlePop'));

// ---------- (8) 報酬・抽選に触れていないことの確認 ----------
check('金の宝箱のコイン量は不変 (80〜140)',
  mazeGen.includes("chestRarity === 'gold' || chestRarity === 'bossGold' ? 80 + Math.floor(Math.random() * 61)"));
check('抽選は「カテゴリ1つだけ」方式のまま',
  mazeGen.includes('rollChestLootCategory(chestRarity)'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
