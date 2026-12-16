/**
 * test/test_defense_shield_steady.js — 防御中の盾が待機モーションと一緒に
 * 動いて見にくい問題の確認(2026/12/16)。
 * 盾はモデルの子のため、待機の上下動・傾き・伸縮・spinSlow回転をそのまま
 * 受けていた。stabilizeDefendFrontShield で、待機姿勢がどう変わっても
 * 盾のワールド位置・向き・大きさが基準のまま保たれることを数値で固定する。
 * かばう/反撃の構え盾も地面基準(y=0)で上下動を受けない。
 * 数値・判定・報酬・解放条件・セーブ形式は不変。
 * 実行方法: node test/test_defense_shield_steady.js
 */
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const fxSrc = read('js/battle-effects.ts');
const sceneSrc = read('js/battle-scene.ts');
let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

const { invoke: stabilize } = loadActualFunction('js/battle-scene.ts', 'stabilizeDefendFrontShield', { window: {} });

function mkNode() {
  return {
    position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
    scale: { x: 1, y: 1, z: 1, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
    rotation: { x: 0, y: 0, z: 0 },
    userData: {},
  };
}
// THREE Euler 'XYZ' と同じ合成 M = Rx * Ry * Rz でワールド変換を再現する
function rot(ax, ay, az) {
  const cx = Math.cos(ax), sx = Math.sin(ax);
  const cy = Math.cos(ay), sy = Math.sin(ay);
  const cz = Math.cos(az), sz = Math.sin(az);
  return [
    [cy * cz, -cy * sz, sy],
    [cx * sz + sx * sy * cz, cx * cz - sx * sy * sz, -sx * cy],
    [sx * sz - cx * sy * cz, sx * cz + cx * sy * sz, cx * cy],
  ];
}
function mul(A, B) {
  return A.map((row, i) => B[0].map((_, j) => row.reduce((s, v, k) => s + v * B[k][j], 0) + 0 * i));
}
function shieldWorld(model) {
  const sh = model.userData.defendFrontShield;
  const M = rot(model.rotation.x, model.rotation.y, model.rotation.z);
  const local = [sh.position.x * model.scale.x, sh.position.y * model.scale.y, sh.position.z * model.scale.z];
  const world = {
    x: model.position.x + M[0][0] * local[0] + M[0][1] * local[1] + M[0][2] * local[2],
    y: model.position.y + M[1][0] * local[0] + M[1][1] * local[1] + M[1][2] * local[2],
    z: model.position.z + M[2][0] * local[0] + M[2][1] * local[1] + M[2][2] * local[2],
  };
  const worldRot = mul(M, rot(sh.rotation.x, sh.rotation.y, sh.rotation.z));
  const worldScale = {
    x: model.scale.x * sh.scale.x,
    y: model.scale.y * sh.scale.y,
    z: model.scale.z * sh.scale.z,
  };
  return { world, worldRot, worldScale };
}

function mkModel(baseRotY) {
  const model = mkNode();
  model.userData = {
    baseScale: 1.2, defendShieldFrontR: 0.4, baseRotationY: baseRotY,
    _residentScaleFactor: 1, defendFrontShield: mkNode(),
  };
  model.position.set(1.5, 0, 0.2);
  model.scale.set(1.2, 1.2, 1.2);
  model.rotation.y = baseRotY;
  return model;
}

// 待機モーションの極端な姿勢を順に当てても盾のワールド姿勢が不変
for (const [name, baseRotY] of [['味方', Math.PI], ['敵', 0]]) {
  const model = mkModel(baseRotY);
  stabilize(model);
  const base = shieldWorld(model);
  const poses = [
    // float: 上下動+傾き
    { py: 0.264, rx: 0, ry: baseRotY, rz: 0.117, sx: 1.2, sy: 1.2, sz: 1.2 },
    { py: 0.056, rx: 0, ry: baseRotY, rz: -0.117, sx: 1.2, sy: 1.2, sz: 1.2 },
    // squash: 伸縮±12%
    { py: 0.1, rx: 0, ry: baseRotY, rz: 0, sx: 1.2 * 1.117, sy: 1.2 * 0.883, sz: 1.2 * 1.117 },
    { py: 0, rx: 0, ry: baseRotY, rz: 0, sx: 1.2 * 0.883, sy: 1.2 * 1.117, sz: 1.2 * 0.883 },
    // spinSlow: 回転±0.91rad
    { py: 0.16, rx: 0, ry: baseRotY + 0.91, rz: 0, sx: 1.2, sy: 1.2, sz: 1.2 },
    { py: 0.16, rx: 0, ry: baseRotY - 0.91, rz: 0, sx: 1.2, sy: 1.2, sz: 1.2 },
    // defendAnim: 後ろへ跳ねて傾く
    { py: 0.2, rx: -0.12, ry: baseRotY, rz: 0.05, sx: 1.2, sy: 1.2, sz: 1.2 },
  ];
  let ok = true;
  let detail = '';
  for (const p of poses) {
    model.position.y = p.py;
    model.rotation.x = p.rx; model.rotation.y = p.ry; model.rotation.z = p.rz;
    model.scale.set(p.sx, p.sy, p.sz);
    stabilize(model);
    const w = shieldWorld(model);
    const posOk = near(w.world.x, base.world.x, 1e-9) && near(w.world.y, base.world.y, 1e-9)
      && near(w.world.z, base.world.z, 1e-9);
    const scaleOk = near(w.worldScale.x, 1, 1e-9) && near(w.worldScale.y, 1, 1e-9)
      && near(w.worldScale.z, 1, 1e-9);
    const rotOk = w.worldRot.every((row, i) => row.every((v, j) =>
      near(v, base.worldRot[i][j], 1e-9)));
    if (!posOk || !scaleOk || !rotOk) {
      ok = false;
      detail = `pose=${JSON.stringify(p)} world=${JSON.stringify(w.world)} base=${JSON.stringify(base.world)} scale=${JSON.stringify(w.worldScale)}`;
      break;
    }
  }
  check(`${name}: 待機の上下・傾き・伸縮・回転でも盾のワールド位置/向き/大きさが不変`, ok, detail);
  check(`${name}: 盾は正面(前面半径+0.26)・地面基準に立つ`,
    near(base.world.y, 0.02, 1e-9)
    && near(Math.hypot(base.world.x - 1.5, base.world.z - 0.2), 0.4 * 1.2 + 0.26, 1e-9),
    JSON.stringify(base.world));
}

// 本体が移動(かばう飛び出し等)したら盾も x/z へ追従し、高さは地面基準のまま
{
  const model = mkModel(Math.PI);
  stabilize(model);
  const before = shieldWorld(model).world;
  model.position.x = -0.8; model.position.z = -1.1; model.position.y = 0.3;
  stabilize(model);
  const after = shieldWorld(model).world;
  check('本体の移動には追従し、跳ね上がりには追従しない',
    near(after.x - before.x, -2.3, 1e-9) && near(after.z - before.z, -1.3, 1e-9)
    && near(after.y, before.y, 1e-9),
    `before=${JSON.stringify(before)} after=${JSON.stringify(after)}`);
}

// 配線: 毎フレーム全モデルの姿勢確定後に安定化する。構え盾も地面基準。
check('updateAttackMotions の最後に防御盾を安定化する',
  fxSrc.includes('stabilizeDefendFrontShield(mesh)')
  && sceneSrc.includes('function stabilizeDefendFrontShield('));
check('かばう/反撃の構え盾は地面基準(y=0)で待機の上下動を受けない',
  (fxSrc.match(/group\.position\.y = 0; \/\/ 待機の上下動で盾が揺れないよう地面基準/g) || []).length === 2);

if (failed > 0) { console.error(`\n${failed} 件失敗`); process.exit(1); }
console.log('\nすべて合格');
