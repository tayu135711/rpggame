// test_battle_approach.js — 近接攻撃の「相手の前まで近づいて攻撃する」動きと、
// 味方と敵の間隔を広げた配置・カメラの確認 (2026-12-03)
//  1. 配置: 敵の列が奥へ下がり、味方との間隔が広がっていること。台に全員乗ること
//  2. 近づく動き: 着弾の瞬間に、攻撃者が対象の手前(体の半径+隙間)で止まること
//  3. ダメージのタイミング(モーション時間・着弾の比率)が変わっていないこと
//  4. 巨大ボス(おにぎりロード)の頭が、待機・行動カメラで半画角21度に収まること
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const sceneSrc = fs.readFileSync(path.join(root, 'js/battle-scene.ts'), 'utf8');
const fxSrc = fs.readFileSync(path.join(root, 'js/battle-effects.ts'), 'utf8');
const cameraSrc = fs.readFileSync(path.join(root, 'js/battle-camera.ts'), 'utf8');
const cmdSrc = fs.readFileSync(path.join(root, 'js/battle-commands.ts'), 'utf8');
const uiSrc = fs.readFileSync(path.join(root, 'js/battle-ui.ts'), 'utf8');
const roomSrc = fs.readFileSync(path.join(root, 'js/online-room.ts'), 'utf8');
const { loadActualFunction } = require('./actual_logic_loader');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('ok - ' + name); }
  else { fail++; console.log('FAIL - ' + name + (detail !== undefined ? ' :: ' + detail : '')); }
}
const approx = (a, b, eps = 0.01) => Math.abs(a - b) <= eps;

// ソースから定数リテラルを取り出して評価する(テスト用の写しではなく実物を使う)
function literalOf(src, name) {
  const m = src.match(new RegExp('const ' + name + '(?::[^=\\n]+)?\\s*= ([\\s\\S]*?);\\n'));
  if (!m) throw new Error('定数が見つからない: ' + name);
  return m[1];
}
function evalLiteral(src, name, scope = {}) {
  const names = Object.keys(scope);
  return new Function(...names, 'return (' + literalOf(src, name) + ');')(...names.map((k) => scope[k]));
}

// ---------- 1. 配置 ----------
console.log('\n--- 1. 配置(間隔を広げる) ---');
const layout = loadActualFunction('js/battle-scene.ts', 'getEnemyLayout').invoke;
const ALLY_Z = -0.1;
const l1 = layout(1), l2 = layout(2), l3 = layout(3);
check('単体の敵は z=-2.9', l1.length === 1 && l1[0].x === 0 && l1[0].z === -2.9, JSON.stringify(l1));
check('2体の敵は z=-3.1', l2.length === 2 && l2.every((p) => p.z === -3.1), JSON.stringify(l2));
check('3体の敵は前列 z=-3.0・後列 z=-3.8', l3.length === 3 && l3[0].z === -3.0 && l3[1].z === -3.8 && l3[2].z === -3.0, JSON.stringify(l3));
check('味方との間隔は単体で 2.8(以前の 2.1 より広い)', approx(Math.abs(l1[0].z - ALLY_Z), 2.8), Math.abs(l1[0].z - ALLY_Z));
check('味方との間隔は前列で 2.9 以上', Math.min(...[...l2, ...l3].map((p) => Math.abs(p.z - ALLY_Z))) >= 2.9);
// アリーナの台(中心 (0,-1.3)・半径 3.5)に敵全員が乗ること
const PLATFORM = { x: 0, z: -1.3, r: 3.5 };
check('敵全員が台の上に乗る', [...l1, ...l2, ...l3].every((p) => Math.hypot(p.x - PLATFORM.x, p.z - PLATFORM.z) <= PLATFORM.r),
  JSON.stringify([...l1, ...l2, ...l3].map((p) => Math.hypot(p.x, p.z + 1.3).toFixed(2))));
// 2026/12/14 実機指摘「龍の戦闘が岩などで見えない」で、ステージ16だけ中景を
// 左右へ逃がして奥(z=-6.4〜)へ下げ0.72倍にしたため、通常の中景 z は let になった。
// 通常は従来どおり z=-4.9〜-6.9(後列-3.8より奥)で、16はさらに奥であることを見る。
check('中景は後列(-3.8)より奥(z=-4.9〜)', sceneSrc.includes('let z = -4.9 - random() * 2.0;'));
check('龍(16)の中景はさらに奥(z=-6.4〜)で0.72倍', sceneSrc.includes('z = -6.4 - random() * 1.2;') && sceneSrc.includes('scaleMul = 0.72;'));
check('味方の z は今まで通り(-0.1)', sceneSrc.includes('const ALLY_BATTLE_Z = -0.1;'));
// 対戦も同じ間隔(相手側 z=-2.95)
check('対戦の相手側も z=-2.95 に広がっている', (sceneSrc.match(/side === 'ally' \? 0\.12 : -2\.95/g) || []).length >= 2);

// ---------- 2. 近づく動き ----------
console.log('\n--- 2. 近づく動き(着弾で相手の手前に着く) ---');
const MELEE_TYPES = evalLiteral(fxSrc, 'MELEE_APPROACH_TYPES');
const DIR_LUNGE = evalLiteral(fxSrc, 'MELEE_APPROACH_DIR_LUNGE');
const WEAPON_LUNGE = evalLiteral(fxSrc, 'MELEE_APPROACH_WEAPON_LUNGE_Z');
const travel = loadActualFunction('js/battle-effects.ts', 'computeAttackApproachTravel', {
  MELEE_APPROACH_TYPES: MELEE_TYPES,
  MELEE_APPROACH_DIR_LUNGE: DIR_LUNGE,
  MELEE_APPROACH_WEAPON_LUNGE_Z: WEAPON_LUNGE,
}).invoke;
const envelope = loadActualFunction('js/battle-effects.ts', 'attackApproachEnvelope').invoke;

// 着弾の瞬間の攻撃者の位置 = 定位置 + モーション自体の踏み込み + travel
function strikePos(o) {
  const tr = travel(o);
  if (!tr) return null;
  let ownX = 0, ownZ = 0;
  if (o.type === 'normal') { const k = o.isEnemy ? 1.18 : 1.32; ownX = o.dirX * k; ownZ = o.dirZ * k; }
  else if (typeof DIR_LUNGE[o.type] === 'number') { ownX = o.dirX * DIR_LUNGE[o.type]; ownZ = o.dirZ * DIR_LUNGE[o.type]; }
  else { ownZ = WEAPON_LUNGE[o.type] || 0; }
  return { x: o.baseX + ownX + tr.x, z: o.baseZ + ownZ + tr.z, tr };
}
const stopDist = (atkH, tgtH) => Math.min(1.35, Math.max(0.28, tgtH * 0.30)) + Math.min(0.9, Math.max(0.28, atkH * 0.30)) + 0.12;

// (a) 味方の通常攻撃・正面: 敵(高さ1.6)の手前 0.945 で止まる
{
  const o = { type: 'normal', isEnemy: false, dirX: 0, dirZ: -1, baseX: 0, baseZ: -0.1, targetX: 0, targetZ: -2.9, attackerHeight: 1.15, targetHeight: 1.6, strikeRatio: 0.55 };
  const p = strikePos(o);
  check('味方の通常攻撃: 近づく移動が付く', !!p);
  const d = Math.hypot(p.x - o.targetX, p.z - o.targetZ);
  check('味方の通常攻撃: 着弾時に相手の手前で止まる', approx(d, stopDist(1.15, 1.6), 0.01), 'dist=' + d.toFixed(3));
  check('味方の通常攻撃: 相手を通り過ぎない', p.z > o.targetZ, 'z=' + p.z.toFixed(3));
}
// (b) 味方の通常攻撃・斜め(端の味方 → 反対側の敵): 対象の前まで来る
{
  const o = { type: 'normal', isEnemy: false, dirX: 0, dirZ: -1, baseX: -2.07, baseZ: -0.1, targetX: 1.9, targetZ: -3.0, attackerHeight: 1.15, targetHeight: 1.6, strikeRatio: 0.55 };
  const p = strikePos(o);
  const d = Math.hypot(p.x - o.targetX, p.z - o.targetZ);
  check('斜めの通常攻撃: 対象の手前まで近づく', !!p && approx(d, stopDist(1.15, 1.6), 0.01), 'dist=' + (p ? d.toFixed(3) : 'null'));
  check('斜めの通常攻撃: 移動量が 0.5 以上ある(実際に近づいている)', !!p && Math.hypot(p.tr.x, p.tr.z) > 0.5);
}
// (c) 敵の通常攻撃: 味方の手前で止まる
{
  const o = { type: 'normal', isEnemy: true, dirX: 0, dirZ: 1.45, baseX: 0, baseZ: -2.9, targetX: 0, targetZ: -0.1, attackerHeight: 1.6, targetHeight: 1.15, strikeRatio: 0.72 };
  const p = strikePos(o);
  const d = Math.hypot(p.x - o.targetX, p.z - o.targetZ);
  check('敵の通常攻撃: 味方の手前で止まる', !!p && approx(d, stopDist(1.6, 1.15), 0.01), 'dist=' + (p ? d.toFixed(3) : 'null'));
  check('敵の通常攻撃: 味方を通り過ぎない', !!p && p.z < o.targetZ, p ? 'z=' + p.z.toFixed(3) : 'null');
}
// (d) 対象が巨大ボス(高さ4.3): 体の中に入らず、手前で止まる
{
  const o = { type: 'normal', isEnemy: false, dirX: 0, dirZ: -1, baseX: 0, baseZ: -0.1, targetX: 0, targetZ: -2.9, attackerHeight: 1.15, targetHeight: 4.3, strikeRatio: 0.55 };
  const p = strikePos(o);
  const d = Math.hypot(p.x - o.targetX, p.z - o.targetZ);
  check('巨大ボス相手: 手前で止まる(中心から 1.755)', !!p && approx(d, stopDist(1.15, 4.3), 0.01), 'dist=' + (p ? d.toFixed(3) : 'null'));
  check('巨大ボス相手: 体の中に入らない(中心から 1.2 以上)', !!p && d > 1.2);
}
// (e) 回転技(spin)も着弾で手前に着く / 平手打ち系は手前付近に着く
{
  const o = { type: 'spin', isEnemy: true, dirX: 0.3, dirZ: 1.45, baseX: -1.3, baseZ: -3.1, targetX: 0.4, targetZ: -0.1, attackerHeight: 1.6, targetHeight: 1.15, strikeRatio: 0.6 };
  const p = strikePos(o);
  const d = p ? Math.hypot(p.x - o.targetX, p.z - o.targetZ) : -1;
  check('敵の回転技: 着弾時に相手の手前で止まる', !!p && approx(d, stopDist(1.6, 1.15), 0.01), 'dist=' + d.toFixed(3));
  const o2 = { type: 'slap', isEnemy: true, dirX: 0, dirZ: 1.45, baseX: 0, baseZ: -2.9, targetX: 0, targetZ: -0.1, attackerHeight: 1.6, targetHeight: 1.15, strikeRatio: 0.68 };
  const tr2 = travel(o2);
  check('敵の平手打ち: 近づく移動が付く', !!tr2 && Math.hypot(tr2.x, tr2.z) > 0.3);
}
// (f) 対象外のモーションには付かない
check('ブレスには付かない', travel({ type: 'breath', isEnemy: true, dirX: 0, dirZ: 1, baseX: 0, baseZ: -2.9, targetX: 0, targetZ: -0.1, attackerHeight: 2.35, targetHeight: 1.15, strikeRatio: 0.42 }) === null);
check('弾(bolt)には付かない', travel({ type: 'bolt', isEnemy: true, dirX: 0, dirZ: 1, baseX: 0, baseZ: -2.9, targetX: 0, targetZ: -0.1, attackerHeight: 1.6, targetHeight: 1.15, strikeRatio: 0.74 }) === null);
check('のしかかりには付かない(もともと大きく移動する)', travel({ type: 'bodyslam', isEnemy: true, dirX: 0, dirZ: 1, baseX: 0, baseZ: -2.9, targetX: 0, targetZ: -0.1, attackerHeight: 2.35, targetHeight: 1.15, strikeRatio: 0.65 }) === null);
// (g) 包み(envelope): 0 → 着弾で 1 → 終わりで 0、1を超えない
{
  let maxEnv = 0, mono = true, prev = 0;
  for (let t = 0; t <= 1.0001; t += 0.02) {
    const e = envelope(Math.min(1, t), 0.55);
    maxEnv = Math.max(maxEnv, e);
    if (t <= 0.55 && e < prev - 1e-9) mono = false;
    if (t > 0.55 && e > prev + 1e-9) mono = false;
    prev = e;
  }
  check('包み: 始点 0・着弾 1・終点 0', envelope(0, 0.55) === 0 && approx(envelope(0.55, 0.55), 1, 1e-9) && envelope(1, 0.55) === 0);
  check('包み: 1 を超えず、着弾まで単調に増えて戻る', maxEnv <= 1 + 1e-9 && mono);
}
// (h) 配線: triggerAttackMotion が計算を呼び、必殺技と巨大ボスを除外すること
check('triggerAttackMotion が近づく移動を計算する', fxSrc.includes('computeAttackApproachTravel({'));
check('必殺技(bossUltimate)は対象外', fxSrc.includes('!(meta && meta.bossUltimate)'));
check('巨大ボス自身は対象外(専用モーションがある)', fxSrc.includes('!mesh.userData.isGiantBoss'));
check('updateAttackMotions が移動を上乗せする', fxSrc.includes('attackApproachEnvelope(t,'));
check('呼び出し: 味方の通常攻撃が対象を渡す', cmdSrc.includes("motionType, { element: element, targetMesh: targetMesh }"));
check('呼び出し: 味方の単体わざが対象を渡し、全体わざは渡さない', cmdSrc.includes('skill.aoe ? null') && cmdSrc.includes('targetMesh: skillTargetMesh'));
check('呼び出し: 敵の武器系・とげ攻撃が対象を渡す', uiSrc.includes('spikeVisualMotion, { element: enemyElement, targetMesh: targetModel, explosion: explosionFlag, skillCharge: !!skill || useBodySlam, timingMotion: \'thrust\' }') && uiSrc.includes('bossVisualMotion, { element: enemyElement, targetMesh: targetModel, explosion: explosionFlag, skillCharge: !!skill || useBodySlam, timingMotion: motionUsed }'));
check('呼び出し: 対戦の通常攻撃も対象を渡す(同じ動きになる)', roomSrc.includes('targetMesh: targetModel'));

// ---------- 3. ダメージのタイミングは不変 ----------
console.log('\n--- 3. タイミング不変 ---');
const BOLT = evalLiteral(fxSrc, 'BOLT_MOTION');
const WEAPON_DUR = evalLiteral(fxSrc, 'WEAPON_MOTION_DURATIONS');
const ENEMY_NORM_DUR = evalLiteral(fxSrc, 'ENEMY_NORMAL_MOTION_DURATION');
const STRIKE_RATIOS = evalLiteral(fxSrc, 'ATTACK_MOTION_STRIKE_RATIOS', { BOLT_MOTION: BOLT });
const MULTI_RATIOS = evalLiteral(fxSrc, 'ATTACK_MOTION_MULTI_STRIKE_RATIOS');
const durFn = loadActualFunction('js/battle-effects.ts', 'getAttackMotionDuration', {
  WEAPON_MOTION_DURATIONS: WEAPON_DUR, BOLT_MOTION: BOLT, ENEMY_NORMAL_MOTION_DURATION: ENEMY_NORM_DUR,
}).invoke;
const keyFn = loadActualFunction('js/battle-effects.ts', 'getAttackMotionKey').invoke;
const delaysFn = loadActualFunction('js/battle-effects.ts', 'getAttackMotionStrikeDelays', {
  WEAPON_MOTION_DURATIONS: WEAPON_DUR, BOLT_MOTION: BOLT, ENEMY_NORMAL_MOTION_DURATION: ENEMY_NORM_DUR,
  ATTACK_MOTION_STRIKE_RATIOS: STRIKE_RATIOS, ATTACK_MOTION_MULTI_STRIKE_RATIOS: MULTI_RATIOS,
  getAttackMotionDuration: durFn,
  getAttackMotionKey: keyFn,
}).invoke;
check('モーション時間: 味方の通常 1150ms', durFn('normal', false) === 1150);
check('モーション時間: 敵の通常 1650ms', durFn('normal', true) === 1650);
check('モーション時間: spin 1450 / jump 1350 / breath 1900', durFn('spin') === 1450 && durFn('jump') === 1350 && durFn('breath') === 1900);
check('モーション時間: slash 1500 / smash 1600', durFn('slash') === 1500 && durFn('smash') === 1600);
check('着弾: 味方の通常は 633ms(1150×0.55)', JSON.stringify(delaysFn('normal', false)) === '[633]', JSON.stringify(delaysFn('normal', false)));
check('着弾: 敵の通常は 1188ms(1650×0.72)', JSON.stringify(delaysFn('normal', true)) === '[1188]', JSON.stringify(delaysFn('normal', true)));
check('着弾: doubleSlap は2回(726/1129ms)', JSON.stringify(delaysFn('doubleSlap', true)) === '[726,1129]', JSON.stringify(delaysFn('doubleSlap', true)));

// ---------- 4. カメラ: 注視点は敵側・巨大ボスの頭が収まる ----------
console.log('\n--- 4. カメラ ---');
function extractFn(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let end = start;
  for (let i = start + 1; i < lines.length; i++) { if (lines[i] === '}') { end = i; break; } }
  return lines.slice(start, end + 1).join('\n');
}
class MockVector3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  clone() { return new MockVector3(this.x, this.y, this.z); }
  copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
  add(v) { this.x += v.x; this.y += v.y; this.z += v.z; return this; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
}
const V = () => new MockVector3();
// 2026/12/07: カメラ関数が味方の列の収まり計算(battleAllyRowExtent等)を使うようになったため、
// 補助関数も抜き出して各ランナーのスコープに入れる
const camHelperCode = ['battleAllyRowExtent', 'battleHorizontalTan', 'battleRequiredAllyPlaneDistance']
  .map((n) => extractFn(cameraSrc, 'function ' + n + '(').replace(/: number/g, '')).join('\n');
// 行動カメラ
const actCode = extractFn(cameraSrc, 'function updateActionCameraForEnemyScale(')
  .replace('function updateActionCameraForEnemyScale(sizePullback: number = 0, allyCountOverride: number | null = null): void {', 'function updateActionCameraForEnemyScale(sizePullback = 0, allyCountOverride = null) {')
  .replace(/new THREE\.Vector3/g, 'new Vector3');
const actRunner = new Function('window', 'Vector3',
  ['BATTLE_CAM_ACTION_POS', 'BATTLE_CAM_ACTION_LOOK', 'BATTLE_CAM_ACTION_POS_WIDE', 'BATTLE_CAM_ACTION_LOOK_WIDE',
   'BATTLE_CAM_ACTION_POS_CLOSE', 'BATTLE_CAM_ACTION_LOOK_CLOSE', 'BATTLE_CAM_ACTION_POS_MED', 'BATTLE_CAM_ACTION_LOOK_MED',
   'BATTLE_CAM_ACTION_POS_BACKWIDE', 'BATTLE_CAM_ACTION_LOOK_BACKWIDE']
    .map((n) => 'const ' + n + ' = new Vector3(0, 0, 0);').join('\n') +
  '\n' + camHelperCode +
  '\n' + actCode +
  '\nreturn { run: updateActionCameraForEnemyScale, std: [BATTLE_CAM_ACTION_POS, BATTLE_CAM_ACTION_LOOK], wide: [BATTLE_CAM_ACTION_POS_WIDE, BATTLE_CAM_ACTION_LOOK_WIDE], close: [BATTLE_CAM_ACTION_POS_CLOSE, BATTLE_CAM_ACTION_LOOK_CLOSE], med: [BATTLE_CAM_ACTION_POS_MED, BATTLE_CAM_ACTION_LOOK_MED], backWide: [BATTLE_CAM_ACTION_POS_BACKWIDE, BATTLE_CAM_ACTION_LOOK_BACKWIDE] };',
)({}, MockVector3);
actRunner.run(0);
check('行動カメラ: 注視点が敵側へ寄った(標準 look z=-1.7)', approx(actRunner.std[1].z, -1.7), 'z=' + actRunner.std[1].z);
check('行動カメラ: 全バリアントの注視点が敵側へ 0.5 寄った', approx(actRunner.std[1].z, -1.7) && approx(actRunner.wide[1].z, -1.5) && approx(actRunner.close[1].z, -0.8) && approx(actRunner.med[1].z, -1.6) && approx(actRunner.backWide[1].z, -2.9),
  [actRunner.std, actRunner.wide, actRunner.close, actRunner.med, actRunner.backWide].map(([, l]) => l.z.toFixed(2)).join(','));
// 待機カメラ
const idleCode = extractFn(cameraSrc, 'function updateIdleCameraForEnemyCount(')
  .replace('function updateIdleCameraForEnemyCount(enemyCount: number, allyCountArg: number | null = null, sizePullback: number = 0): void {', 'function updateIdleCameraForEnemyCount(enemyCount, allyCountArg = null, sizePullback = 0) {')
  .replace('let allyCount: number;', 'let allyCount;');
const idleRunner = new Function('window', 'Vector3',
  'const BATTLE_CAM_IDLE_POS = new Vector3(0, 0, 0);\nconst BATTLE_CAM_IDLE_LOOK = new Vector3(0, 0, 0);\n' +
  camHelperCode + '\n' +
  idleCode +
  '\nreturn { run: updateIdleCameraForEnemyCount, pos: BATTLE_CAM_IDLE_POS, look: BATTLE_CAM_IDLE_LOOK };',
)({ getAllFighters: () => [1, 2, 3, 4] }, MockVector3);
idleRunner.run(1, 4, 0); // ボス戦想定: 敵1・味方4 → 合計5の段
check('待機カメラ: 注視点が敵側へ寄った(look z=-3.15)', approx(idleRunner.look.z, -3.15), 'z=' + idleRunner.look.z);

// 巨大ボスの頭が半画角21度に収まるか(待機・行動の全バリアント)
const CAM_BASE = parseFloat(cameraSrc.match(/const GIANT_BOSS_CAMERA_HEIGHT_BASE = ([\d.]+);/)[1]);
const coefY = parseFloat(cameraSrc.match(/BATTLE_CAM_GIANT_POS\.y \+= giantExcess \* ([\d.]+);/)[1]);
const coefZ = parseFloat(cameraSrc.match(/BATTLE_CAM_GIANT_POS\.z \+= giantExcess \* ([\d.]+);/)[1]);
const coefLookY = parseFloat(cameraSrc.match(/BATTLE_CAM_GIANT_LOOK\.y \+= giantExcess \* ([\d.]+);/)[1]);
const excess = Math.max(0, 4.3 - CAM_BASE);
function angleDeg(pos, look, pt) {
  const ax = look.x - pos.x, ay = look.y - pos.y, az = look.z - pos.z;
  const bx = pt.x - pos.x, by = pt.y - pos.y, bz = pt.z - pos.z;
  const la = Math.hypot(ax, ay, az), lb = Math.hypot(bx, by, bz);
  return Math.acos(Math.min(1, Math.max(-1, (ax * bx + ay * by + az * bz) / (la * lb)))) * 180 / Math.PI;
}
const headAtBase = { x: 0, y: 4.3, z: -2.9 };       // 新しい定位置での頭頂
const headAtStrike = { x: 0, y: 4.56, z: -2.1 };    // 叩きつけで前に出た最悪条件(新配置: -2.9 + 前進 0.8)
const camCases = [
  ['待機', idleRunner.pos, idleRunner.look],
  ['行動・標準', actRunner.std[0], actRunner.std[1]],
  ['行動・ワイド', actRunner.wide[0], actRunner.wide[1]],
  ['行動・クローズ', actRunner.close[0], actRunner.close[1]],
  ['行動・ミディアム', actRunner.med[0], actRunner.med[1]],
  ['行動・後ろワイド', actRunner.backWide[0], actRunner.backWide[1]],
];
for (const [label, pos, look] of camCases) {
  const p2 = { x: pos.x, y: pos.y + excess * coefY, z: pos.z + excess * coefZ };
  const l2 = { x: look.x, y: look.y + excess * coefLookY, z: look.z };
  const a1 = angleDeg(p2, l2, headAtBase);
  const a2 = angleDeg(p2, l2, headAtStrike);
  check('巨大ボスの頭が収まる: ' + label, a1 < 21 && a2 < 21, '定位置 ' + a1.toFixed(1) + '度 / 着弾時 ' + a2.toFixed(1) + '度');
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
