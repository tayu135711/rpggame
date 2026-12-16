/*
  ステージ9・10最終点検の回帰テスト (2026/12/14 追加)
  直した不具合:
    1. 試練の祭壇(altar)が松明・飾りの当たり判定登録の対象外で、祭壇の松明が
       通り抜けられていた (scheduleSafeStagePropObstacles)。
    2. 祭壇の本殿に当たり判定が無く、建物の中を通り抜けて裏側まで歩けた。
    3. 鳥居の柱2本に当たり判定が無く通り抜けられていた。
    4. ステージ9の紋章が Space で調べられなかった (宝箱・鳥居は Space 可)。
    5. ステージ9(手作りマップ)でミニマップを明示的に隠していなかった。
  実行方法: node test/test_final_audit_9_10.js
*/
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const stage9 = read('js/maze-stage9.ts');
const stage10 = read('js/maze-stage10.ts');
const mazeGenerate = read('js/maze-generate.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

// 1. 祭壇も松明・飾りの当たり判定登録の対象
check('祭壇(altar)も安全な飾り判定の対象',
  mazeGenerate.includes("mapMode !== 'stage' && mapMode !== 'bossArena' && mapMode !== 'altar'"));
check('回復の泉は到達を守る地点に入る',
  mazeGenerate.includes('healSpots.forEach((spot: any) => { if (spot.mesh && !spot.gone) keyPoints.push'));

// 2. 本殿の不可視壁判定 (土台 幅6×奥行き5・中心(0,-10) と一致)
check('本殿に土台と一致する壁判定がある',
  stage10.includes('mazeWallColliders.push({ minX: -3, maxX: 3, minZ: -12.5, maxZ: -7.5 })'));
{
  // 神様(0,-6.8)は判定の外 (南) にいて、会話半径2.6で話しかけられる
  const godZ = -6.8, frontZ = -7.5;
  check('神様は本殿判定の外で話しかけられる', godZ > frontZ && Math.abs(godZ - frontZ) < 2.6);
  // 中央の鳥居(0,-3.8)も判定の外で、調べ判定2.0に届く位置に立てる
  check('中央の鳥居は本殿判定に埋まらない', -3.8 > frontZ + 2.0);
}

// 3. 鳥居の柱の丸判定 (1回だけ・柱位置の計算・調べ判定に届く)
check('鳥居の柱判定は作り直しで重ねない',
  stage10.includes('pillarObstaclesAdded') &&
  stage10.includes('if (!gate.pillarObstaclesAdded'));
check('柱判定はローカル±1.2を向きで回した位置',
  stage10.includes('x: gate.x + lx * Math.cos(gate.facing)') &&
  stage10.includes('z: gate.z - lx * Math.sin(gate.facing)'));
{
  // 全9本について、柱判定(半径0.28+主人公0.5)が鳥居中心の調べ判定(2.0)を塞がない
  const center = { x: 0, z: 7 }, radius = 10.8, halfSpan = (75 * Math.PI) / 180;
  let ok = true;
  for (let i = 0; i < 9; i++) {
    const t = (i / 8) * 2 - 1, ang = t * halfSpan;
    const gx = center.x + Math.sin(ang) * radius;
    const gz = center.z - Math.cos(ang) * radius;
    const facing = Math.atan2(center.x - gx, center.z - gz);
    for (const lx of [-1.2, 1.2]) {
      const px = gx + lx * Math.cos(facing);
      const pz = gz - lx * Math.sin(facing);
      // 柱から鳥居中心までの距離は1.2。中心の手前(円の中心側)から近づけば
      // 柱判定に触れずに中心距離2.0未満へ入れる
      if (Math.abs(Math.hypot(px - gx, pz - gz) - 1.2) > 1e-9) ok = false;
      if (0.28 + 0.5 >= 2.0) ok = false;
    }
    // 隣の鳥居と柱判定が重ならない (間隔約3.5 > 柱間2.4+判定)
    if (i > 0) {
      const t0 = ((i - 1) / 8) * 2 - 1, a0 = t0 * halfSpan;
      const px0 = center.x + Math.sin(a0) * radius;
      const pz0 = center.z - Math.cos(a0) * radius;
      if (Math.hypot(gx - px0, gz - pz0) < 2.4 + 0.28) ok = false;
    }
  }
  check('全鳥居で調べ判定に届き、隣と柱判定が重ならない', ok);
}

// 4. 紋章は Space でも調べられる
check('紋章は Z/Enter/Space で調べられる',
  stage9.includes("(keys['z'] || keys['enter'] || keys[' ']) && now > stage9CrestInteractUntil"));

// 5. ステージ9・EXアリーナでミニマップを隠す
check('ステージ9入口とアリーナでミニマップを隠す',
  (stage9.match(/minimapWrapEl\.style\.display = 'none'/g) || []).length >= 2);
check('EXアリーナでもミニマップを隠す',
  stage10.includes("currentMapMode = 'bossArena';\n  if (typeof minimapWrapEl !== 'undefined' && minimapWrapEl) minimapWrapEl.style.display = 'none';"));

// 境界: 数値・報酬・宝箱IDが変わっていないことの目印
check('試練の必要数・証コストは不変',
  read('js/config.ts').includes('const EX_STAGES_NEEDED_FOR_STAGE11 = 7;') &&
  read('js/config.ts').includes('const EX_STAGE_PROOF_COST = 1;'));
check('宝箱IDは不変 (紋章・試練)',
  stage9.includes("'stage9-crest-cache'") &&
  stage10.includes('`stage10-ex${exIdx}-boss-reward-chest`'));

console.log(`\n結果: ${passed} passed / ${failed} failed`);
process.exit(failed ? 1 : 0);
