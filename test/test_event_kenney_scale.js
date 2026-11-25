/* イベント102〜104のKenneyモデルが「巨大化・ゆがみ・位置ずれ」を起こしていないかを、実際のGLB寸法から確かめる。
   (2026/11/25: パンが17m、線路だけ電車の4倍、といったサイズずれがあった。高さ基準の拡大が原因) */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const maze = fs.readFileSync(path.join(root, 'js/maze-stage14-16.ts'), 'utf8').replace(/\r\n/g, '\n');

/* GLB(JSON部)から、メッシュ全体のバウンディングボックス(x,y,z の大きさ)を求める */
function glbSize(file) {
  const d = fs.readFileSync(file);
  const jl = d.readUInt32LE(12);
  const j = JSON.parse(d.slice(20, 20 + jl).toString('utf8'));
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  const mul = (a, b) => a.map((_, i) => b[0].map((_, jx) => a[i].reduce((s, _, k) => s + a[i][k] * b[k][jx], 0)));
  const local = (n) => {
    if (n.matrix) { const m = n.matrix; return [0, 1, 2, 3].map(r => [0, 1, 2, 3].map(c => m[c * 4 + r])); }
    const t = n.translation || [0, 0, 0], s = n.scale || [1, 1, 1], [x, y, z, w] = n.rotation || [0, 0, 0, 1];
    const R = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
      [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
      [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]];
    return [0, 1, 2].map(r => [R[r][0] * s[0], R[r][1] * s[1], R[r][2] * s[2], t[r]]).concat([[0, 0, 0, 1]]);
  };
  const walk = (i, P) => {
    const n = j.nodes[i], M = mul(P, local(n));
    if (n.mesh !== undefined) {
      for (const prim of j.meshes[n.mesh].primitives) {
        const a = j.accessors[prim.attributes.POSITION];
        for (const cx of [0, 1]) for (const cy of [0, 1]) for (const cz of [0, 1]) {
          const v = [(cx ? a.max : a.min)[0], (cy ? a.max : a.min)[1], (cz ? a.max : a.min)[2], 1];
          for (let k = 0; k < 3; k++) {
            const w = M[k][0] * v[0] + M[k][1] * v[1] + M[k][2] * v[2] + M[k][3];
            mn[k] = Math.min(mn[k], w); mx[k] = Math.max(mx[k], w);
          }
        }
      }
    }
    (n.children || []).forEach(c => walk(c, M));
  };
  const I = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
  j.scenes[j.scene || 0].nodes.forEach(r => walk(r, I));
  return [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]];
}

const trainScale = Number((/const TRAIN_SET_SCALE = ([0-9.]+)/.exec(maze) || [])[1]);
const calls = [];
for (const m of maze.matchAll(/addEventKenneyProp\(group, (\d+), '([^']+)', ([^;]*)\);/g)) {
  const args = m[3].split(',').map(a => a.trim());
  const [target, , , scale, , fit] = args;
  calls.push({
    stage: m[1], file: m[2], target: Number(target),
    scale: scale === undefined ? 1 : (scale === 'TRAIN_SET_SCALE' ? trainScale : Number(scale)),
    fit: fit ? fit.replace(/'/g, '') : 'max',
  });
}

const checks = [];
checks.push(['小物の配置が見つかる(14件以上)', calls.length >= 14]);

let worst = { name: '', size: 0 };
const trainScales = new Set();
for (const c of calls) {
  const sz = glbSize(path.join(root, 'images/models/events', c.stage, c.file));
  let fitScale = 1;
  if (c.fit === 'height') fitScale = c.target / sz[1];
  else if (c.fit === 'max') fitScale = c.target / Math.max(...sz);
  const finalMax = Math.max(...sz) * fitScale * c.scale;
  if (finalMax > worst.size) worst = { name: `${c.stage}/${c.file}`, size: finalMax };
  if (/railroad|train-/.test(c.file)) { trainScales.add(`${c.fit}:${fitScale * c.scale}`); }
}
checks.push([`どの小物も最長辺が4m以内(最大: ${worst.name} ${worst.size.toFixed(2)}m)`, worst.size <= 4.0]);
checks.push(['線路と電車は同じ倍率(縮尺がそろっている)', trainScales.size === 1 && Number.isFinite(trainScale)]);

checks.push(['読み込み補正を pivot(外側のグループ)で包んでいる', /const pivot = new THREE\.Group\(\);[\s\S]*?pivot\.add\(root\);\s*resolve\(pivot\)/.test(maze)]);
const wallFn = /function addEventKenneyMazeWall[\s\S]*?\n}\n/.exec(maze)[0];
checks.push(['壁は一様スケール(scale.x / scale.z を別々に伸ばさない)', /scale\.setScalar\(CELL \/ 2\)/.test(wallFn) && !/scale\.[xz]\s*\*=/.test(wallFn)]);
const wallSz = glbSize(path.join(root, 'images/models/events/102/wall-low.glb'));
checks.push([`壁の長さが1マス(CELL=5)になる(元の長さ ${wallSz[2].toFixed(2)} × 2.5)`, Math.abs(wallSz[2] * (5 / 2) - 5) < 0.01]);
checks.push(['読み込み失敗はコンソールに出し、失敗結果をキャッシュしない', /console\.warn\(`\[event-kenney\]/.test(maze) && /delete eventKenneyCache\[key\]/.test(maze)]);

let failed = 0;
for (const [label, ok] of checks) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}`); failed++; }
}
console.log(`イベントKenneyサイズテスト: ${checks.length - failed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
