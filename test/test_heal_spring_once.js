// いやしのいずみ: 使ったらその挑戦中は泉そのものが消える(2026/12/16 ユーザー指示)
// 1回の挑戦で1回だけ・次の挑戦で復活する既存仕様は守る。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const { stripTypeScriptTypes } = require('node:module');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name); }
}
const gen = read('js/maze-generate.ts');
const render = read('js/maze-render.ts');
const main = read('js/main.ts');
const party = read('js/party.ts');

function extractFn(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) return null;
  let depth = 0;
  for (let i = src.indexOf('{', start); i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return null;
}

// --- 実関数をスタブ環境で動かす ---
function makeSpot(x, z) {
  const mesh = {
    position: { x, y: 0, z },
    scale: { v: 1, setScalar(v) { this.v = v; } },
    visible: true,
    userData: {
      phase: 0,
      crystal: { rotation: { y: 0 } },
      light: { intensity: 1, userData: {} },
      motes: [{ visible: true, scale: { setScalar() {} }, position: { x: 0, y: 0, z: 0 } }],
    },
  };
  return { mesh, promptOpen: false, promptAnswered: false, obstacle: { x, z, r: 0.55 }, gone: false };
}
const spotA = makeSpot(0, 0);
const spotB = makeSpot(8, 0); // 同じ場面の2つ目の泉
const otherObstacle = { x: 3, z: 3, r: 0.62 };
const harness = new Function(`
  let healSpots = arguments[0];
  const obstacles = arguments[1];
  const window = arguments[2];
  const disposeStageGeometry = arguments[3];
  let healSpringUsedThisRun = false;
  let healSpotPhaseSec = 0;
  let healSpotUsedBlend = 0;
  let healSpotUsedPrev = false;
  ${stripTypeScriptTypes(extractFn(gen, 'markHealSpringUsed'))}
  ${stripTypeScriptTypes(extractFn(gen, 'updateHealSpots'))}
  ${stripTypeScriptTypes(extractFn(gen, 'updateHealSpotTrigger'))}
  return {
    markHealSpringUsed, updateHealSpots, updateHealSpotTrigger,
    getSpots: () => healSpots,
    isUsed: () => healSpringUsedThisRun,
    revive: (spot) => { // clearStageObjects 相当のリセット+再配置
      healSpots = [spot];
      healSpringUsedThisRun = false;
      healSpotUsedBlend = 0;
      healSpotUsedPrev = false;
    },
  };
`);
const obstacles = [spotA.obstacle, spotB.obstacle, otherObstacle];
const removed = [];
const disposed = [];
let toastCount = 0;
let confirmCount = 0;
const fakeWindow = {
  scene: { remove(m) { removed.push(m); } },
  player: { position: { x: 0.5, z: 0 } },
  showToast() { toastCount++; },
  showHealSpotConfirm() { confirmCount++; },
};
const api = harness([spotA, spotB], obstacles, fakeWindow, (m) => disposed.push(m));

api.markHealSpringUsed();
check('使用で使用済みになり、同じ場面の泉は全部消える対象になる',
  api.isUsed() && spotA.gone && spotB.gone);
check('当たり判定は使用した時点で全部外れる(他の障害物は残る)',
  obstacles.length === 1 && obstacles[0] === otherObstacle
  && spotA.obstacle === undefined && spotB.obstacle === undefined);

api.updateHealSpotTrigger(); // 消えた泉のすぐそば
check('消えた泉に近づいても案内・確認は出ない', toastCount === 0 && confirmCount === 0);

api.updateHealSpots(0.25); // 約0.5秒で縮む途中
check('見た目は縮んで沈む途中(まだ場面に残る)',
  api.getSpots().length === 2
  && spotA.mesh.scale.v > 0.4 && spotA.mesh.scale.v < 0.6
  && spotA.mesh.position.y < 0
  && spotA.mesh.userData.light.intensity < 0.6);

api.updateHealSpots(0.25); // 縮み終わり
check('縮み終わったら泉そのものが場面から片付く',
  api.getSpots().length === 0
  && removed.includes(spotA.mesh) && removed.includes(spotB.mesh)
  && disposed.includes(spotA.mesh) && disposed.includes(spotB.mesh));

// 次の挑戦: 場面を作り直すと泉が復活してまた使える
const spotC = makeSpot(0, 0);
obstacles.push(spotC.obstacle);
api.revive(spotC);
api.updateHealSpots(0.016);
api.updateHealSpotTrigger();
check('次の挑戦では泉が復活し、また確認が出る',
  !api.isUsed() && !spotC.gone && spotC.mesh.scale.v === 1 && confirmCount === 1);

// --- 配線・不変条件 ---
check('配置時に当たり判定を泉へ持たせる',
  gen.includes('const obstacle = addHealSpotObstacle(x, z);')
  && gen.includes('healSpots.push({ mesh, promptOpen: false, promptAnswered: false, obstacle: obstacle || undefined, gone: false });'));
check('ミニマップは消えた泉を出さない',
  render.includes('if (!spot.mesh || spot.gone) return;'));
check('驚き要素の重要地点からも消えた泉を除く',
  gen.includes('if (spot.mesh && !spot.gone) keyPoints.push'));
check('使用済みはセーブへ残さず場面片付けで戻る(復活)',
  gen.includes('healSpringUsedThisRun = false;\n  healSpotUsedBlend = 0;\n  healSpotUsedPrev = false;'));
check('回復の確認で「やすむ」を選んだときだけ使用済みになる',
  main.includes('(window as any).markHealSpringUsed?.();')
  && main.indexOf('markHealSpringUsed') < main.indexOf('const healed = healPartyFully();'));
check('回復量は全回復のまま不変',
  party.includes('f.hp = f.maxHp;') && party.includes('if (typeof f.mp === \'number\') f.mp = f.maxMp;'));
check('「もう使ったよ」の案内は残っていない(泉自体が消えるため)',
  !gen.includes('いやしのいずみは もう使ったよ'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
