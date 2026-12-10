#!/usr/bin/env node
/* 戦闘カメラ近接ガードの数値シミュレーション (2026/12/10)
   ブラウザ実測が環境負荷で安定しないため、着弾カットの構図計算を
   battle-camera.ts の実関数(cineMinLookDistance / cineEnforceMinLookDistance /
   cinePushCameraOutOfBoxes / cineEase)を抜き出して再現し、
   修正前後の最小距離と画面占有率を比べる。
   使い方: node scripts/sim-battle-camera-clearance.mjs */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(path.join(ROOT, 'js/battle-camera.ts'), 'utf8');

function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let end = start;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i] === '}') { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}
function loadFn(signature) {
  const s = extractFunction(src, signature);
  if (!s) throw new Error('not found: ' + signature);
  const stripped = s.replace(/:\s*[A-Za-z<>[\]| ]+(?=[,)=])/g, '').replace(/\):\s*[A-Za-z<>[\]| ]+\s*\{/, ') {');
  return eval('(' + stripped.replace(/^function\s+\w+/, 'function') + ')');
}
const cineMinLookDistance = loadFn('function cineMinLookDistance');
const cineEnforceMinLookDistance = loadFn('function cineEnforceMinLookDistance');
const cinePushCameraOutOfBoxes = loadFn('function cinePushCameraOutOfBoxes');
const cineEase = loadFn('function cineEase');

// --- 配置: test_cine_shots の「大きい敵への着弾」構図 ---
// 味方の元の位置 baseZ=0.3、敵 z=-2.5・高さ1.8・幅1.4・奥行き1.4。
// カメラは味方の列より前(z <= 0.3-0.55=-0.25)に置く制約がある。
const H = 1.8, W = 1.4, DEPTH = 1.4;
const ENEMY = { x: 0, z: -2.5 };
const NEIGHBOR = { x: 2.8, z: -2.5 };
const HOME_Z = 0.3;
const LIMIT_Z = HOME_Z - 0.55;
const boxOf = (c, margin) => ({
  min: { x: c.x - W / 2 - margin, y: -margin, z: c.z - DEPTH / 2 - margin },
  max: { x: c.x + W / 2 + margin, y: H + margin, z: c.z + DEPTH / 2 + margin },
  containsPoint(p) { return p.x >= this.min.x && p.x <= this.max.x && p.y >= this.min.y && p.y <= this.max.y && p.z >= this.min.z && p.z <= this.max.z; },
});
const clearOf = (p, c) => {
  const b = boxOf(c, 0);
  const dx = Math.max(b.min.x - p.x, 0, p.x - b.max.x);
  const dy = Math.max(b.min.y - p.y, 0, p.y - b.max.y);
  const dz = Math.max(b.min.z - p.z, 0, p.z - b.max.z);
  return Math.hypot(dx, dy, dz);
};

function simulate(label, { avoidMargin, useGuard }) {
  const boxMaxZ = ENEMY.z + DEPTH / 2;
  const cx = ENEMY.x, cy = H * 0.55;
  let dist = Math.max(2.3, H * 1.8, W * 1.6);
  dist = Math.max(0.9, Math.min(dist, LIMIT_Z - boxMaxZ));
  const impactSide = -0.22; // profile.impactSide(あなた)
  const lowY = cy - 0.28 * H; // impactLow: 下からあおる
  const fromPos = { x: cx + impactSide * W, y: lowY, z: boxMaxZ + dist };
  const toPos = { x: cx + impactSide * W * 0.45, y: lowY + 0.06 * H, z: boxMaxZ + dist * 0.82 };
  const look = { x: cx, y: cy, z: ENEMY.z };
  const toDist = Math.hypot(toPos.x - look.x, toPos.y - look.y, toPos.z - look.z);
  let minLook = 0;
  let fromFov;
  if (useGuard) {
    // 列を越えない範囲で距離の下限を決め、足りない分は画角で補う
    const desired = cineMinLookDistance('impact', H, W, dist);
    const cap = toDist * Math.max(0, (LIMIT_Z - look.z) / (toPos.z - look.z));
    minLook = Math.min(desired, cap);
    const effDist = Math.max(toDist, minLook);
    fromFov = Math.min(88, Math.max(36, (2 * Math.atan((H * 0.84) / effDist)) * 180 / Math.PI));
  } else {
    fromFov = Math.min(58, Math.max(36, (2 * Math.atan((H * 0.72) / dist)) * 180 / Math.PI));
  }
  let minClear = 999, minLookD = 999, maxCover = 0, inside = 0, maxZ = -999;
  for (let i = 0; i <= 140; i++) {
    const t = i / 140;
    const e = cineEase(t, 'impact');
    const pos = {
      x: fromPos.x + (toPos.x - fromPos.x) * e,
      y: fromPos.y + (toPos.y - fromPos.y) * e,
      z: fromPos.z + (toPos.z - fromPos.z) * e,
    };
    const boxes = [boxOf(ENEMY, avoidMargin), boxOf(NEIGHBOR, 0.02)];
    cinePushCameraOutOfBoxes(pos, boxes);
    if (useGuard) cineEnforceMinLookDistance(pos, look, minLook);
    const clear = Math.min(clearOf(pos, ENEMY), clearOf(pos, NEIGHBOR));
    if (boxOf(ENEMY, 0).containsPoint(pos) || boxOf(NEIGHBOR, 0).containsPoint(pos)) inside++;
    const lookD = Math.hypot(pos.x - look.x, pos.y - look.y, pos.z - look.z);
    const fov = fromFov - 5 * e;
    const cover = (2 * Math.atan((H / 2) / lookD) * 180 / Math.PI) / fov;
    if (clear < minClear) minClear = clear;
    if (lookD < minLookD) minLookD = lookD;
    if (cover > maxCover) maxCover = cover;
    if (pos.z > maxZ) maxZ = pos.z;
  }
  console.log(`${label}: dist=${dist.toFixed(2)} minClear=${minClear.toFixed(2)} minLook=${minLookD.toFixed(2)} maxCover=${(maxCover * 100).toFixed(0)}% inside=${inside} maxZ=${maxZ.toFixed(2)}`);
  return { minClear, minLookD, maxCover, inside, maxZ };
}

const before = simulate('修正前', { avoidMargin: 0.02, useGuard: false });
const after = simulate('修正後', { avoidMargin: 0.30, useGuard: true });

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  [PASS] ${name}`); } else { fail++; console.log(`  [FAIL] ${name} ${detail}`); } };
check('修正前は敵が画面の8割以上を占める(再現)', before.maxCover >= 0.8, `cover=${before.maxCover.toFixed(2)}`);
check('修正後は敵が画面の7割半以下に収まる', after.maxCover <= 0.75, `cover=${after.maxCover.toFixed(2)}`);
check('修正後は敵モデルとの距離が0.28以上ある', after.minClear >= 0.28, `minClear=${after.minClear.toFixed(2)}`);
check('修正後は注視点までの距離が1.9以上ある', after.minLookD >= 1.9, `minLook=${after.minLookD.toFixed(2)}`);
check('修正後はモデル内部に入らない', after.inside === 0);
check('修正後もカメラは味方の列より前に残る', after.maxZ <= LIMIT_Z + 1e-9, `maxZ=${after.maxZ.toFixed(2)} limit=${LIMIT_Z}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
