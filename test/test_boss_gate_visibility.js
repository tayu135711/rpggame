// test_boss_gate_visibility.js — ボスの門が序盤で見えていないかの監査 (2026/12/09 実機指摘)
// ステージ4で「まだクリアしていないのにボスがいる」と見えた件を受け、全ステージで
// ボスの門(ボスのシンボル)が入口から直視できる位置にないことを固定する。
// - グリッド迷路のステージ: 門は壁で囲まれたボス部屋/階段のセルに置かれる
// - ステージ9: S字の仕切り壁の奥
// - ステージ12: 部屋を順に進んだ先の部屋の奥
// - ステージ17: 決戦ロードの最奥(入口から遠い)
// - ステージ4: 目隠し岩で直線を遮る(幾何の検証は test_stage4_bridge_passage.js)
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}

const gridStages = [
  'js/maze-stage1.ts', 'js/maze-stage2.ts', 'js/maze-stage3.ts', 'js/maze-stage5.ts',
  'js/maze-stage6.ts', 'js/maze-stage7.ts', 'js/maze-stage8.ts', 'js/maze-stage11.ts',
  'js/maze-stage13.ts',
];
for (const file of gridStages) {
  const src = read(file);
  const calls = [...src.matchAll(/spawnBossGate\(([^;]*?)\)/g)].map(m => m[1]);
  const openField = calls.filter(args =>
    !args.includes('cellToWorldX') && !args.includes('stage8GuardGate'));
  check(`${file}: ボスの門は壁に囲まれた部屋/階段のセルに置かれる`,
    calls.length > 0 && openField.length === 0,
    'openField=' + JSON.stringify(openField));
}

const stage9 = read('js/maze-stage9.ts');
check('ステージ9: 門はS字の仕切り壁の奥にある',
  stage9.includes('buildStage9Arena(10, true)')
  && stage9.includes('spawnBossGate(0, -(STAGE9_ARENA_HALF - 3)'));

const stage12 = read('js/maze-stage12.ts');
const stage12Calls = [...stage12.matchAll(/spawnBossGate\(([^;]*?)\)/g)].map(m => m[1]);
check('ステージ12: 門は各部屋の奥に置かれる',
  stage12Calls.length > 0 && stage12Calls.every(args => args.includes('-lenZ + 1.3') || args.includes('-9.4') || args.includes('-10.5')),
  JSON.stringify(stage12Calls));

const stage1416 = read('js/maze-stage14-16.ts');
check('ステージ17: 門は決戦ロードの最奥(z=-33)にある',
  stage1416.includes('spawnBossGate(0, -33'));
check('ステージ14〜16: 迷路の門はボス部屋のセルに置かれる',
  stage1416.includes('spawnBossGate(cellToWorldX(bossCell.c), cellToWorldZ(bossCell.r)'));
check('イベント101: 船長の門は船室を進んだ先の宝物庫(z=-23、入口z=29)にある',
  stage1416.includes('spawnBossGate(0, -23') && stage1416.includes('player.position.set(0, 0, 29)'));

const stage4 = read('js/maze-stage4.ts');
check('ステージ4: 門は北の島の西端で目隠し岩の奥にある',
  stage4.includes('const STAGE4_BOSS_X = -10;')
  && stage4.includes('const STAGE4_BOSS_Z = -22.5;')
  && stage4.includes('STAGE4_BOSS_SCREEN_ROCKS')
  && stage4.includes('spawnBossGate(STAGE4_BOSS_X, STAGE4_BOSS_Z'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
