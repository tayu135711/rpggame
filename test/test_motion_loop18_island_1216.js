// test_motion_loop18_island_1216.js — モーション点検ループ18 島系統(2026/12/16)の回帰固定
// 出現瞬間に最大不透明度でポップしていた島演出(回復の輪・島拡張の輪と粒・
// 釣りの水しぶきと虹粒)に出現包絡を掛け、料理スプーンを右手へ追従させた
// 修正を数値モデルと文字列で固定する。演出長・最大不透明度・軌跡・数値は不変。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}

const stage = read('js/island-stage.ts');
const scene = read('js/island-scene.ts');
const fishing = read('js/island-fishing.ts');

// 0. 出現包絡モデル: t=0で0、包絡終了後は従来式そのまま、最大値は不変
{
  const smooth = (t) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };
  const healRing = (localT) => 0.85 * (1 - Math.min(1, localT / 0.72)) * smooth(localT / 0.12);
  check('0 回復の輪は出現瞬間0', healRing(0) === 0);
  check('0 回復の輪は包絡後従来値(0.12で0.85*(1-0.12/0.72))',
    Math.abs(healRing(0.12) - 0.85 * (1 - 0.12 / 0.72)) < 1e-9);
  check('0 回復の輪は終端0', healRing(0.72) === 0);
  const fade15 = (t) => { const r = Math.min(1, t / 0.15); return r * r * (3 - 2 * r); };
  check('0 拡張/水しぶき包絡はt=0で0・t=0.15で1', fade15(0) === 0 && fade15(0.15) === 1);
  check('0 拡張の輪は包絡後従来値(0.55*(1-t))',
    Math.abs(0.55 * (1 - 0.5) * fade15(0.5) - 0.275) < 1e-9);
  // スプーン追従モデル: 腕目標+固定オフセットで手と一緒に動く
  const spoonAt = (arm, side) => [arm[0] + side * 0.01, arm[1] + 0.07, arm[2] + 0.11];
  const base = spoonAt([0.37, 0.91, 0.36], 1);
  const raised = spoonAt([0.37, 0.91 + 0.34, 0.36], 1);
  check('0 仕上げで腕が0.34上がるとスプーンも0.34上がる',
    Math.abs((raised[1] - base[1]) - 0.34) < 1e-9);
}

// 1. 回復の輪: 不透明度0で作り、出現包絡つき(最大0.85・1500ms不変)
check('1 回復の輪は出現包絡つき、最大0.85・1500ms不変',
  stage.includes('new THREE.MeshBasicMaterial({ color: 0x62e58a, transparent: true, opacity: 0,')
  && stage.includes('const ringFadeIn = smooth(localT / 0.12);')
  // 2026/12/16 追随(loop27): 消え側も両端速度0の smooth 包絡に。最大値・区間は不変
  && stage.includes('fxRing.material.opacity = 0.85 * smooth(1 - ringT) * ringFadeIn;')
  && stage.includes('duration: 1500,')
  && !stage.includes('fxRing.material.opacity = 0.85 * (1 - ringT);'));

// 2. 料理スプーンが右手へ追従する(腕なし形態は従来固定位置、1250ms不変)
check('2 料理スプーンは右手追従、腕なしは従来位置、1250ms不変',
  stage.includes('animation.spoon.position.set(\n      userData.armR.position.x + sideR * 0.01,')
  && stage.includes('userData.armR.position.y + 0.07,')
  && stage.includes('animation.spoon.position.set(sideR * cookLayout.spoonX, 0.98, 0.47);')
  && stage.includes('const duration = 1250;')
  && !stage.includes('animation.spoon.position.x = sideR * cookLayout.spoonX;'));

// 3. 島拡張の輪と粒: 不透明度0で作り、出現包絡つき(最大0.55/0.9・1600ms不変)
check('3 島拡張の輪と粒は出現包絡つき、最大値・1600ms不変',
  scene.includes('const ringMat = new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0,')
  && scene.includes('new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0 })')
  && scene.includes('ring.material.opacity = 0.55 * growthFadeOut * growthFadeIn;')
  && scene.includes('sp.material.opacity = 0.9 * growthFadeOut * growthFadeIn;')
  && scene.includes('const DURATION = 1600;'));

// 4. 釣りの水しぶき: 輪と粒とも出現包絡つき(最大0.8/1・700ms不変)
check('4 水しぶきの輪と粒は出現包絡つき、最大値・700ms不変',
  fishing.includes('new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })')
  && fishing.includes('new THREE.MeshBasicMaterial({ color: 0xdff6ff, transparent: true, opacity: 0 })')
  && fishing.includes('ring.material.opacity = 0.8 * splashFadeOut * splashFadeIn;')
  && fishing.includes('d.m.material.opacity = (1 - t * t) * dropTail * splashFadeIn;')
  && fishing.includes('const DUR = 700;'));

// 5. 虹粒: 出現包絡つき(最大1・900ms不変)
check('5 虹粒は出現包絡つき、最大1・900ms不変',
  fishing.includes('new THREE.MeshBasicMaterial({ color: RAINBOW[i % RAINBOW.length], transparent: true, opacity: 0 })')
  && fishing.includes('p.m.material.opacity = (1 - t * t) * rainbowTail * rainbowFadeIn;')
  && fishing.includes('const DUR = 900;'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
