// 2026/12/25 ループ7(モーション/見た目/ボス整合)の回帰固定。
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
const story = read('js/story.ts');
const config = read('js/config.ts');
const island = read('js/island-stage.ts');
const maze1416 = read('js/maze-stage14-16.ts');
const maze3 = read('js/maze-stage3.ts');
const foodGlb = read('js/models-food-glb.ts');
const indexHtml = read('index.html');
const pkg = JSON.parse(read('package.json'));

// A: 待機復帰ブレンド(420ms smoothstep、控え→待機姿勢、rotation.y wrap)
ok(fx.includes('function captureIdleReturnPose(mesh: any): any'), 'A 現在姿勢を控える');
ok(fx.includes('armL: rotOf(mesh.userData.armL), armR: rotOf(mesh.userData.armR)'), 'A 腕を控える');
ok(fx.includes('legL: rotOf(mesh.userData.legL), legR: rotOf(mesh.userData.legR)'), 'A 脚を控える');
ok(fx.includes('parts: parts.map((part: any) => part && part.node'), 'A motionPartsを控える');
ok(fx.includes('positionY: part.node.position.y'), 'A motionParts position.yを控える');
ok(fx.includes('mesh.userData._idleReturnWasIdle === false'), 'A 非待機→待機の初回だけ控える(初回待機は即時)');
ok(fx.includes('markNonIdleForReturnBlend(mesh);'), 'A 非待機を記録する');
ok(fx.includes('applyPoseBlendFrom(mesh, blend, 420)'), 'A 420ms・battleNow基準(loop9共通化)');
ok(fx.includes('const e = t * t * (3 - 2 * t); // smoothstep'), 'A smoothstep補間');
ok(fx.includes('Math.atan2(Math.sin(b - a), Math.cos(b - a))'), 'A rotation.yはwrapして補間');
ok((fx.match(/beginIdleReturnBlend\(mesh\)/g) || []).length >= 2, 'A 待機分岐2か所(ボス/汎用)で控える');
ok((fx.match(/applyIdleReturnBlend\(mesh\); \/\/ loop7: 復帰ブレンド後の値で記録する/g) || []).length === 2,
  'A 両分岐ともブレンド後に記録する');
ok(fx.indexOf('applyIdleReturnBlend(mesh);')
  < fx.indexOf('mesh.userData._shieldIdleDeviation = { x: mesh.position.x - bx'),
  'A _shieldIdleDeviationはブレンド後値');

// B: ため中断フェード(220ms、場に残る場合のみ)
ok(fx.includes('const remainsOnField = entityHp > 0 && !mesh.userData.fainted && !mesh.userData.defeatAnim'),
  'B hp>0で場に残る場合だけフェード');
ok(fx.includes('&& !!window.battleState;'), 'B 戦闘終了は即時削除');
ok(fx.includes('if (!remainsOnField) { setChargeGlow(mesh, false); return; }'), 'B ひんし/撃破等は即時削除');
ok(fx.includes('(now - g.fadeOutStart) / 220'), 'B 220msフェード');
ok(fx.includes('g.shell.material.opacity = (0.12 + pulse * 0.12) * glowEnv * fadeEnv;'), 'B 殻opacityフェード');
ok(fx.includes(") * fadeEnv; // loop53: 粒の出現0.95二値を寄せる / loop7: 中断フェード"), 'B 粒opacityフェード');
ok(fx.includes('pulse * 0.02 * poseBlend * fadeEnv'), 'B scale脈動もfadeEnv');
ok(fx.includes('g.fadeFrom.armL + (idleArmL - g.fadeFrom.armL) * fadeSmooth'), 'B 腕は待機角度へ補間');
ok(fx.includes('g.fadeFrom.parts[partIdx] + (idleAngle - g.fadeFrom.parts[partIdx]) * fadeSmooth'),
  'B 武器・パーツは待機角度へ補間');
ok(fx.includes('if (chargingNow && g.fadeOutStart) {'), 'B 再ため開始でfadeOutStart解除');
ok(fx.includes('if (existingGlow.fadeOutStart) {'), 'B setChargeGlow(true)でもフェード解除');
ok(!fx.includes('ためが解けていたら(中断・発動・戦闘終了)表示も消す'), 'B 旧即時削除分岐が残っていない');

// C: 石像(SkinnedMesh除外・skinning石材質・foodMixer・台座2.2・倍率・接地・中心相殺)
ok(maze1416.includes('if (child.isSkinnedMesh) return;'), 'C SkinnedMeshを結合除外');
ok(maze1416.includes('skinning: true'), 'C SkinnedMesh用skinning石材質');
ok(maze1416.includes('child.material = child.isSkinnedMesh ? stoneSkinMat : stoneMat;'), 'C 材質を振り分ける');
ok(maze1416.includes('model.userData.foodMixer.update(0.6);'), 'C 結合前にfoodMixer.update(0.6)');
ok(maze1416.includes('new THREE.BoxGeometry(2.2, 0.9, 2.2)'), 'C 台座2.2角');
ok(maze1416.includes('Math.min(0.7, 2.05 / Math.max(statueW, statueD), 1.5 / statueH)'), 'C 倍率式');
ok(maze1416.includes('const measuredStatue = model.userData && model.userData.measuredSize;'), 'C measuredSize優先');
ok(maze1416.includes('0.9 - statueBottom * statueScale'), 'C 接地 y=0.9-bottom*scale');
ok(maze1416.includes('statueCenterX * Math.cos(statueRotY) + statueCenterZ * Math.sin(statueRotY)'),
  'C 中心ずれを回転込みで相殺');

// D: かがみもち背景板除外測定 + 全food GLB measuredSize
ok(foodGlb.includes("mats[matIdx].name === 'mat12'"), 'D mat12を識別');
ok(foodGlb.includes('if (!Array.isArray(o.material) && isMat12(0)) return;'), 'D 背景板メッシュを測定から除く');
ok(foodGlb.includes('o.geometry.groups.filter((g: any) => !isMat12(g.materialIndex))'),
  'D 複数材質はmat12グループを除く');
ok(foodGlb.includes('g.userData.measuredSize = { width: w, height: h, depth: d, bottom: 0, centerX: 0 };'),
  'D 全food GLBにmeasuredSize');
ok(!foodGlb.includes("if (key === 'coconutPalm') g.userData.measuredSize"), 'D coconutPalm限定が残っていない');

// E: アリーナ素材ボス追加
for (const name of ['おこげ龍', 'おにぎりロード', 'ココナッツ大将軍']) {
  ok(scene.includes(`'${name}'`), `E ${name}がアリーナ対象`);
}
ok(scene.includes("'ココナッツ大将軍': 2.45"), 'E ココナッツ高さ2.45');

// F: 探索プレビュー倍率・中心オフセット回転
ok(island.includes('const bossScale = Math.min(2.0 * bossScaleComp / bossH, 4.8 / bossProjectedW, 2.3 / bossH);'),
  'F bossScale式');
ok(island.includes('bossModel.position.x = offsetX * rotCos + offsetZ * rotSin;'), 'F 中心オフセットを回転してから位置へ');
ok(island.includes('bossModel.position.z = -offsetX * rotSin + offsetZ * rotCos;'), 'F zも回転込み');

// G: ボス整合
ok(ui.includes('exStageState[(enemy as any).exIdx]') && ui.includes('exStateEntry.cleared'), 'G1 EX再戦セリフはexStageState cleared判定');
ok(ui.includes('(isExBoss ? exRematchCleared : defeatCount >= 1)'), 'G1 EX/通常で条件を分ける');
ok(ui.includes('&& !(enemy as any).isOldBossMidboss) {'), 'G2 BGM切り替え停止は旧ボス中ボスだけ');
ok(!ui.includes('!((enemy as any).isGuardBoss && isBossSpeciesForCapture(enemy))'), 'G2 旧衛兵条件が残っていない');
ok(story.includes("3: 'また来たか。硬い殻の向こうで、甘い汁が待っているぞ。'"), 'G3 再戦セリフ網目→ココナッツ');
ok(!story.includes('網目の向こう'), 'G3 網目表現が残っていない');
ok(story.includes("label: 'ココナッツ、甘そうですね', tone: 'funny'"), 'G4 村会話メロン→ココナッツ(面白トーン維持)');
ok(!story.includes('メロン、甘そうですね'), 'G4 メロン前提が残っていない');
ok(indexHtml.includes('ココナッツ大将軍のように「追熟」する食べ物は'), 'G5 追熟例はココナッツ大将軍');
ok(maze3.includes("nearText: 'ヤシの木をゆらす'"), 'G6 nearTextはヤシの木');
ok(maze3.includes("id: 'stage3-f1-melon-tree'"), 'G6 idは不変');
ok(story.includes('焼きたての熱さのまま、武器も持たず拳ひとつで殴ってくる'), 'G7 まるパン性格は焼きたて・拳');
ok(ui.includes('if (displayAsBoss && typeof window.SFX.bossAppear'), 'G8 登場音はdisplayAsBoss判定');
for (const comment of ['ステージ2ボス(ジンジャーブレッド将軍)', 'ステージ5ボス(ぷかぷかいか)',
  'ステージ6ボス(クラーケン大王)', 'ステージ7ボス(ブリトーファイター)',
  'ステージ8ボス(まるパンファイター)', 'ステージ11ボス戦(バーガーファイター)',
  'ステージ13ボス戦(ダークモンブラン)', 'ステージ15ボス(パンプキンナイト)',
  'ステージ16ボス(わたあめおばけ)']) {
  ok(config.includes(comment), `G9 BGMコメント ${comment}`);
}

// 前提の維持
ok(pkg.scripts.test.includes('test_loop7_audit_1225.js'), '本テストがCI一覧に登録されている');

console.log(`\nloop7 audit: ${pass} pass / ${fail} fail`);
if (fail) process.exit(1);
