// ステージ1〜6迷宮点検(2026/12/16): 最近の変更との干渉の回帰テスト
// - ボス会話: 斜め接近で壁側の軸を選ばず、開口側で向かい合う
// - いやしの泉: 消えることを確認で知らせる/ステージ5の追加ライトと暗転会話
// - わなノックバック: ゼリー/濡れた床へ吹き飛ばされて滑り続けない
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}

// --- ボス会話の立ち位置(実関数) ---
function runGate(playerPos, standable) {
  let captured = null;
  const fn = loadActualFunction('js/main.ts', 'startBossGateDialogueStaging', {
    player: { position: { x: playerPos.x, y: 0, z: playerPos.z }, rotation: { y: 0 } },
    bossDialogueStandable: standable,
    startBossDialogueStaging: (opts) => { captured = opts; return true; },
    window: { buildBossDialoguePreviewMesh: () => ({ mesh: {}, name: 'boss', height: 3.6, span: 3.0 }) },
  }).invoke;
  fn({ x: 0, z: 0 }, 1, []);
  return captured;
}
// 南だけ開口(ボス部屋のセル内 + 南の通路)。東西北は壁。
const southOnly = (x, z) => Math.abs(x) <= 2.1 && z >= -2.1;
{
  const c = runGate({ x: 1.9, z: 1.9 }, southOnly); // 斜め接近
  check('斜め接近でも開口(南)側にボスが立つ', c.bossX === 0 && c.bossZ === 1.65,
    `boss=(${c.bossX},${c.bossZ})`);
  check('斜め接近でも主人公が南へ下がって間隔が取れる',
    c.playerMark.x === 0 && c.playerMark.z > c.bossZ + 1.9,
    `mark=(${c.playerMark.x},${c.playerMark.z})`);
}
{
  const c = runGate({ x: 0, z: 1.9 }, southOnly); // 通常の南接近は従来どおり
  check('通常の南接近は従来の構図のまま', c.bossX === 0 && c.bossZ === 1.65 && c.playerMark.x === 0,
    `boss=(${c.bossX},${c.bossZ}) mark=(${c.playerMark.x},${c.playerMark.z})`);
}
{
  // 東だけ開口
  const eastOnly = (x, z) => Math.abs(z) <= 2.1 && x >= -2.1;
  const c = runGate({ x: 1.9, z: 1.9 }, eastOnly);
  check('東開口では東側で向かい合う', c.bossX === 1.65 && c.bossZ === 0 && c.playerMark.z === 0,
    `boss=(${c.bossX},${c.bossZ}) mark=(${c.playerMark.x},${c.playerMark.z})`);
}
{
  // 南のボス位置に岩(障害物)があり、どこへも下がれない: ボスだけは岩の外
  const rockSouth = (x, z) => Math.abs(x) <= 2.1 && Math.abs(z) <= 2.1
    && Math.hypot(x - 0, z - 1.65) > 0.9;
  const c = runGate({ x: 0, z: 1.9 }, rockSouth);
  check('下がれなくてもボスは岩の中に立たない', rockSouth(c.bossX, c.bossZ),
    `boss=(${c.bossX},${c.bossZ})`);
}

// --- わなノックバックの危険地点(実関数) ---
{
  const hazardsFn = loadActualFunction('js/maze-generate.ts', 'trapKnockbackHazards', {
    pitfalls: [{ x: 10, z: 0 }],
    hiddenPitfalls: [{ x: 20, z: 0, armed: true }, { x: 30, z: 0, armed: false }],
    jellyRects: [{ minX: 2, maxX: 7, minZ: -2.5, maxZ: 2.5, kind: 'jelly' }],
    PITFALL_TRIGGER_DIST: 1.1,
    window: {},
  }).invoke;
  const hazards = hazardsFn();
  const safeFn = loadActualFunction('js/maze-generate.ts', 'trapKnockbackSafeDistance', {}).invoke;
  const dist = safeFn(0, 0, 1, 0, 2.9, hazards);
  check('ゼリーの床へ吹き飛ぶ距離は床の手前で止まる', dist < 2.0, `dist=${dist}`);
  check('武装していない隠し落とし穴は危険地点に入れない',
    !hazards.some((h) => h.x === 30));
  const distAway = safeFn(0, 0, -1, 0, 2.9, hazards);
  check('危険地点と反対向きは従来どおり吹き飛ぶ', distAway === 2.9, `dist=${distAway}`);
}

// --- 泉の案内・ステージ5の追随(配線) ---
const main = read('js/main.ts');
const gen = read('js/maze-generate.ts');
const s5 = read('js/maze-stage5.ts');
const s1 = read('js/maze-stage1.ts');
check('泉の確認で消えることを選ぶ前に知らせる',
  main.includes('やすむと 泉は消えて、この挑戦では もう使えないよ'));
check('ステージ1の案内は回復し続けられる前提の文言でない',
  !s1.includes('回復しながら') && s1.includes('いやしのいずみで回復して'));
check('泉の使用済み取得口がある', gen.includes('isHealSpringUsedThisRun'));
check('ステージ5は消えた泉の追加ライトを落とす',
  s5.includes('stage5HealSpringGone()') && s5.includes('spiritHealLightTarget = springGone ? 0 : 1.2;'));
check('ステージ5暗転会話は泉が消えていたら泉前提にしない',
  s5.includes('暗闇が晴れて、門の姿が静かに戻ってきた'));
// 選択肢は真面目→普通→面白の順序固定(暗転会話)
{
  const idxSerious = s5.indexOf("'少し休んでから進もう'");
  const idxNormal = s5.indexOf("label: 'びっくりしたね'");
  const idxFunny = s5.indexOf("label: '暗闇の女王みたいだった'");
  check('暗転会話の選択肢順序は真面目→普通→面白',
    idxSerious >= 0 && idxSerious < idxNormal && idxNormal < idxFunny);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
