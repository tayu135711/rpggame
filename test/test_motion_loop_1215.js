// test_motion_loop_1215.js — モーション点検ループ(2026/12/15)の回帰固定
// - 島の住人・タケオ・ムキムキマン・迷宮の敵・フィールドバトル主人公の
//   上下動が地面へ沈まないこと
// - 登場演出の退場時に来た道へ向き直すこと(後ろ向きに歩かない)
// - 歩行位相が移動距離で進むこと(足滑り防止)
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}

// 退場の向き: 登場時の向き(主人公方向)のままでは内積 -1 になる。
// turnEntranceMeshToward を繰り返し呼ぶと退場方向へ向き直る。
const turn = loadActualFunction('js/story-entrance.ts', 'turnEntranceMeshToward', {}).invoke;
{
  const mesh = { rotation: { y: Math.atan2(1.4 - 3.2, -0.3 - (-0.5)) } }; // 登場時の向き
  const outDx = 3.2 - 1.4, outDz = -0.5 - (-0.3); // 退場方向(来た道)
  for (let i = 0; i < 60; i++) turn(mesh, outDx, outDz, 1 / 60);
  const fx = Math.sin(mesh.rotation.y), fz = Math.cos(mesh.rotation.y);
  const len = Math.hypot(outDx, outDz);
  const dot = (fx * outDx + fz * outDz) / len;
  check('登場演出の退場で来た道へ向き直る', dot > 0.99, 'dot=' + dot.toFixed(3));
}

// 上下動が地面へ沈む形(sin そのまま)が残っていないこと
const islandLife = read('js/island-life.ts');
check('島の住人の上下動が沈まない', !/position\.y = Math\.sin\(now \/ 390/.test(islandLife)
  && islandLife.includes('walkPhase += step * 9'));
const islandScene = read('js/island-scene.ts');
check('タケオ・ムキムキマンの待機が沈まない',
  !/takeoNPC\.position\.y = Math\.sin\(/.test(islandScene)
  && !/mukimukiNPC\.position\.y = Math\.sin\(/.test(islandScene));
const main = read('js/main.ts');
check('迷宮の敵の上下動が沈まない', !/e\.mesh\.position\.y = e\.chargeToPlayer/.test(main)
  && main.includes('fw.phase += movedDist * 3.2'));
const fieldBattle = read('js/field-battle.ts');
check('フィールドバトル主人公の上下動が沈まない', !/const bob = Math\.sin\(now \* 0\.008\)/.test(fieldBattle)
  && fieldBattle.includes('fbHeroWalk.phase += moved * 2.6'));
const entrance = read('js/story-entrance.ts');
check('登場演出の退場で向き直しを呼ぶ',
  entrance.includes('turnEntranceMeshToward(state.mesh, state.fromX - state.toX'));
const dex = read('js/island-dex.ts');
check('ボックス冷蔵庫の向きが速度ベクトル基準', dex.includes('const velX = Math.cos(walkPhase)'));

// 数値の不変: 移動速度・当たり判定に触れていないことの目印
check('島の住人の移動速度は従来どおり', islandLife.includes('0.45 * dt'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
