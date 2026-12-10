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

// --- 配置(通常戦闘): 味方の列 z=-0.1、敵 z=-2.2 ---
// いちごスライム級: 高さ1.25・幅1.05・奥行き1.0。隣にもう1体(x=+1.05)。
const H = 1.25, W = 1.05, DEPTH = 1.0;
const ENEMY = { x: 0, z: -2.2 };
const NEIGHBOR = { x: 1.05, z: -2.2 };
const HOME_Z = -0.1;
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

function simulate(label, { distFloor, avoidMargin, useGuard }) {
  const boxMaxZ = ENEMY.z + DEPTH / 2;
  const cx = ENEMY.x, cy = H * 0.55;
  let dist = Math.max(2.3, H * 1.8, W * 1.6);
  dist = Math.max(distFloor, Math.min(dist, (HOME_Z - 0.55) - boxMaxZ));
  const impactSide = 0.35; // profile.impactSide の代表値
  const lowY = cy + 0.2 * H;
  const fromPos = { x: cx + impactSide * W, y: lowY, z: boxMaxZ + dist };
  const toPos = { x: cx + impactSide * W * 0.45, y: lowY - 0.06 * H, z: boxMaxZ + dist * 0.82 };
  const look = { x: cx, y: cy, z: ENEMY.z };
  const fromFov = Math.min(58, Math.max(36, (2 * Math.atan((H * 0.72) / dist)) * 180 / Math.PI));
  const minLook = useGuard ? cineMinLookDistance('impact', H, W, dist) : 0;
  let minClear = 999, minLookD = 999, maxCover = 0, inside = 0;
  for (let i = 0; i <= 140; i++) {
    const t = i / 140;
    const e = cineEase(t, 'impact');
    const pos = {
      x: fromPos.x + (toPos.x - fromPos.x) * e,
      y: fromPos.y + (toPos.y - fromPos.y) * e,
      z: fromPos.z + (toPos.z - fromPos.z) * e,
    };
    const boxes = [boxOf(ENEMY, avoidMargin), boxOf(NEIGHBOR, avoidMargin)];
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
  }
  console.log(`${label}: dist=${dist.toFixed(2)} minClear=${minClear.toFixed(2)} minLook=${minLookD.toFixed(2)} maxCover=${(maxCover * 100).toFixed(0)}% inside=${inside}`);
  return { minClear, minLookD, maxCover, inside };
}

const before = simulate('修正前', { distFloor: 0.9, avoidMargin: 0.02, useGuard: false });
const after = simulate('修正後', { distFloor: 1.5, avoidMargin: 0.30, useGuard: true });

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  [PASS] ${name}`); } else { fail++; console.log(`  [FAIL] ${name} ${detail}`); } };
check('修正前は敵が画面の8割以上を占める(再現)', before.maxCover >= 0.8, `cover=${before.maxCover.toFixed(2)}`);
check('修正後は敵が画面の7割以下に収まる', after.maxCover <= 0.7, `cover=${after.maxCover.toFixed(2)}`);
check('修正後は敵モデルとの距離が0.28以上ある', after.minClear >= 0.28, `minClear=${after.minClear.toFixed(2)}`);
check('修正後は注視点までの距離が1.9以上ある', after.minLookD >= 1.9, `minLook=${after.minLookD.toFixed(2)}`);
check('修正後はモデル内部に入らない', after.inside === 0);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
