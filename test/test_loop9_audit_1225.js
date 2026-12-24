// 2026/12/25 ループ9(モーション/見た目/ボス整合)の回帰固定。
// 数値・判定・報酬・解放・セーブ・攻撃時間・着弾は不変で、演出・表示だけ。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) { pass++; console.log('  [PASS] ' + label); } else { fail++; console.log('  [FAIL] ' + label); } };

const fx = read('js/battle-effects.ts');
const scene = read('js/battle-scene.ts');
const ui = read('js/battle-ui.ts');
const dex = read('js/island-dex.ts');
const stage = read('js/island-stage.ts');
const pkg = JSON.parse(read('package.json'));

// A: 再配置で進行中モーション・常駐ブレンドを持ち主ごとに引き継ぐ
for (const k of ['atkAnim', 'hitAnim', 'settleAnim', 'defendAnim', 'counterAnim',
  'mimicAnim', 'chargeStartAnim', 'enterAnim', 'victoryAnim', 'coopAnim',
  'bossSkillChargeAnim', 'coverAnim', 'coverGatherAnim']) {
  ok(scene.includes(`'${k}'`), `A 引き継ぎ対象に${k}`);
}
for (const k of ['_highlightFactorValue', '_targetBlend', '_commandBlend',
  '_chargeFactor', '_residentScaleFactor', '_emberAwakenedBlend']) {
  ok(scene.includes(`'${k}'`), `A 常駐ブレンド${k}を引き継ぐ`);
}
ok(scene.includes('形態変化した本人は新しい姿の入場に任せる'), 'A 形態変化本人は除外');
ok(scene.includes('clearBattleModels(true);'), 'A 戦闘中再配置は撃破演出を残す');
ok(scene.includes('function clearBattleModels(keepDefeating: boolean = false)'), 'A 開始/終了は全消去のまま');
ok(scene.includes('defeatAnim.battleStateRef === battleState'), 'A 同じ戦闘の撃破演出だけ残す');
ok(fx.includes('battleStateRef: (window as any).battleState || null'), 'A 撃破に戦闘参照を持たせる');
ok(scene.includes('resumeElapsedMs: elapsed'), 'A 支援overlayは経過時間で再開');
ok(fx.includes('opts?: { resumeElapsedMs?: number }'), 'A 支援再開の受け口');
ok(fx.includes('let steamFired = resumeElapsedMs >= profile.duration * 0.42;'), 'A 湯気は二度出さない');
ok(ui.includes("triggerBattleEntranceForModels([returnedModel])"), 'A ココナッツ解除で入場');
ok(ui.includes("triggerSupportTargetReaction(returnedModel, 'revive')"), 'A ココナッツ解除で受け側反応');
ok(ui.includes("reason !== 'end'"), 'A 戦闘終了では再配置しない');

// B: ひんし・撃破の競合削除とパーツ補間、攻撃上書き、盾/ため光、開始角
ok(fx.includes('function clearCompetingAnimsForDown'), 'B 競合anim削除がある');
ok((fx.match(/clearCompetingAnimsForDown\(mesh\);/g) || []).length === 2, 'B ひんし・撃破の両方で競合削除');
ok(fx.includes('applyPartPoseReturn(mesh, fa.partStart, ease)'), 'B ひんし500msでパーツを基準へ');
ok(fx.includes('applyPartPoseReturn(mesh, da.partStart, 1 - Math.pow(1 - t, 2))'), 'B 撃破480msでパーツを基準へ');
ok(fx.includes('applyPartPoseReturn(mesh, da.partStart, absorbE)'), 'B ボス420ms吸収でパーツを基準へ');
ok(fx.includes('applyPoseBlendFrom(mesh, a.overwriteBlend, 200)'), 'B 攻撃上書きは200msブレンド');
ok(fx.includes('const overwriteBlend = (() => {'), 'B 上書き時の現在姿勢を控える');
ok(fx.includes('待機角(上書き前の現在値)から構え角へ poseBlend で混合'), 'B ため光は待機角混合');
ok(fx.includes('待機角から構え角へ poseBlend で混合する'), 'B 構え盾は待機角混合');
ok(fx.includes('終わりは待機角に一致させる'), 'B 盾フェード終わりは待機角一致');
ok((fx.match(/startPartPose: capturePartPoseStart\(mesh\)/g) || []).length >= 6,
  'B 被弾・防御・反撃・かばう・ため開始・まねるで開始角を控える');
ok(fx.includes('blendPartPoseStart(mesh, h.startPartPose'), 'B 被弾パーツ開始角補間');
ok(fx.includes('blendPartPoseStart(mesh, d.startPartPose'), 'B 防御パーツ開始角補間');
ok(fx.includes('blendPartPoseStart(mesh, a.startPartPose, brace,'), 'B かばう構えパーツ開始角補間');

// C: 図鑑距離・プレビュー投影幅・ステージ10/17
ok(dex.includes('function dexViewerFitRadius'), 'C 図鑑距離の純関数');
ok(dex.includes('size.y * 1.15 + 0.32 * maxDim'), 'C 跳躍・伸び込みの高さ');
ok(dex.includes('0.43 * maxDim'), 'C 攻撃の前進込み');
ok(dex.includes('Math.hypot(size.x, size.z)'), 'C 対角線で判定');
ok(dex.includes('dexViewerPedestalScale'), 'C 台座は対角線基準');
ok(dex.includes('横縦比が変わったら距離も再計算する(ズーム倍率は保つ)'), 'C リサイズ再計算');
ok(stage.includes('bossW * Math.cos(0.22) + bossD * Math.sin(0.22)'), 'C 回転0.22の投影幅');
ok(stage.includes('4.8 / bossProjectedW'), 'C 幅上限は投影幅で判定');
ok(stage.includes('試練：証をささげて、強くなったボスたちに挑む'), 'C ステージ10名前札に試練説明');
ok(stage.includes('10: [9, 20],'), 'C ステージ10代表表を出現プールへ整理');
ok(stage.includes('10: [21, 25, 24],'), 'C ステージ10群れを出現プールへ整理');
ok(stage.includes('isStageCleared(17)) ? 54 : 68'), 'C ステージ17未クリアは寄生虫ビブリオ');
ok(stage.includes('17: [68, 56],'), 'C ステージ17代表表は最終形態を伏せる');
ok(stage.includes("17: '菌王との最終決戦'"), 'C ステージ17マップラベル');

// 純関数の数値検証(図鑑距離)
{
  const src = dex.slice(dex.indexOf('function dexViewerFitRadius'),
    dex.indexOf('(window as any).dexViewerFitRadius'));
  const jsSrc = src.replace(/function dexViewerFitRadius\([\s\S]*?\)\s*:\s*number\s*\{/,
    'function dexViewerFitRadius(size, aspect, pedestalScale = 1, extraHeight = 0) {');
  const fn = new Function(jsSrc + '; return dexViewerFitRadius;')();
  const typical = fn({ x: 1.4, y: 1.4, z: 1.4 }, 360 / 280, 1, 0);
  ok(Math.abs(typical - Math.max(1.4 * 2.2, 1.4 * 2.65)) < 1e-9,
    'C 典型個体は従来距離のまま(近づき過ぎない)');
  const wide = fn({ x: 2.5, y: 1.0, z: 2.5 }, 0.8, 1.1, 0);
  ok(wide > Math.max(2.5 * 2.2, 1.0 * 2.65), 'C 横広・縦長画面では遠ざける');
  const narrow = fn({ x: 1.4, y: 1.4, z: 1.4 }, 0.6, 1, 0);
  ok(narrow > typical, 'C 横縦比が狭いほど遠ざける');
  const lifted = fn({ x: 1.4, y: 1.4, z: 1.4 }, 360 / 280, 1, 0.7);
  ok(lifted >= typical, 'C 期限探しの浮かせ分でも近づかない');
}

// 登録
ok(String(pkg.scripts.test).includes('test/test_loop9_audit_1225.js'), 'CIチェーンに登録');
ok(pkg.scripts['test:loop9-audit'] === 'node test/test_loop9_audit_1225.js', '個別スクリプト登録');

console.log(`\nloop9 audit: ${pass} pass / ${fail} fail`);
process.exit(fail ? 1 : 0);
