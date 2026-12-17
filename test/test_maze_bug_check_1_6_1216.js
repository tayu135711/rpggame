// ステージ1〜6迷宮点検(2026/12/16): 最近の変更との干渉の回帰テスト
// - ボス会話: ゲート前では始めず、ボスのフィールドで向かい合う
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
// 2026/12/17: 会話はゲート前ではなくボスのフィールドで始める。
// ボス本人は動かさず、主人公が近づいた向きの立ち位置へ寄る。
function runArena(playerPos, standable) {
  let captured = null;
  const enemy = { mesh: { position: { x: 0, y: 0, z: 0 }, rotation: { y: 0 } },
    type: { name: 'boss' }, baseTypeName: 'boss' };
  const fn = loadActualFunction('js/main.ts', 'startBossArenaDialogueStaging', {
    player: { position: { x: playerPos.x, y: 0, z: playerPos.z }, rotation: { y: 0 } },
    bossDialogueStandable: standable,
    startBossDialogueStaging: (opts) => { captured = opts; return true; },
    THREE: {
      Box3: class { setFromObject() { return this; } getSize(v) { v.x = 3; v.y = 3.6; v.z = 3; return v; } },
      Vector3: class { constructor() { this.x = 0; this.y = 0; this.z = 0; } },
    },
    window: {},
  }).invoke;
  fn(enemy, []);
  return captured;
}
{
  const c = runArena({ x: 3, z: 3 }, () => true); // 斜め接近
  check('斜め接近でもボス本人は動かさない', c.bossX === 0 && c.bossZ === 0 && c.owned === false,
    `boss=(${c.bossX},${c.bossZ}) owned=${c.owned}`);
  check('斜め接近では主人公が近づいた向きで向かい合う',
    c.playerMark.x > 1.3 && c.playerMark.z > 1.3
      && Math.hypot(c.playerMark.x, c.playerMark.z) >= 1.9,
    `mark=(${c.playerMark.x},${c.playerMark.z})`);
}
{
  const c = runArena({ x: 0, z: 4 }, () => true); // 通常の南接近
  check('通常の南接近は南側で向かい合う', c.playerMark.x === 0 && c.playerMark.z >= 1.9,
    `mark=(${c.playerMark.x},${c.playerMark.z})`);
}
{
  // 南だけ立てる場所がある: 斜めから来ても南の立ち位置へ寄る
  const southOnly = (x, z) => Math.abs(x) <= 0.6 && z >= 1.9;
  const c = runArena({ x: 3, z: 3 }, southOnly);
  check('立てる場所が南だけなら南へ寄る', Math.abs(c.playerMark.x) <= 0.6 && c.playerMark.z >= 1.9,
    `mark=(${c.playerMark.x},${c.playerMark.z})`);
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
