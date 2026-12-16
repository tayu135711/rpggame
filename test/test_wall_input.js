/**
 * test/test_wall_input.js — 実機報告「壁に近づくと操作反転する」(2026/12/09)の回帰テスト
 *
 * 原因: 迷宮カメラの範囲クランプが南端でカメラをプレイヤーより北へ置いてしまい、
 * 視点が180度反転して操作が逆向きに見えていた。
 * 修正: clampMazeCameraTarget がカメラを常にプレイヤーの南側に最小距離を保ち、
 * 横方向オフセットの符号も保つ。縮んだ分は高さで補う。
 *
 * 同系統チェック: 動くチョコ壁の押し出しが、壁へ押し続けても振動せず、
 * 来た側へ押し戻すこと(入力と逆向きに押し出されないこと)も固定する。
 *
 * 実行方法: node test/test_wall_input.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const mainSrc = fs.readFileSync(path.join(root, 'js', 'main.ts'), 'utf8').replace(/\r\n/g, '\n');
const mazeSrc = fs.readFileSync(path.join(root, 'js', 'maze-generate.ts'), 'utf8').replace(/\r\n/g, '\n');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let depth = 0;
  let opened = false;
  let end = start;
  for (let i = start; i < lines.length; i++) {
    const line = lines[i];
    for (const ch of line) {
      if (ch === '{') depth++;
      if (ch === '}') depth--;
    }
    if (depth > 0) opened = true;
    if (opened && depth <= 0) { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}

function runJsIn(ctx, code, file, ret) {
  const js = transformSync(path.join(root, 'js', file), code).code;
  return vm.runInContext('(function(){\n' + js + '\n;return (' + ret + ');\n})()', ctx);
}

// ---------- clampMazeCameraTarget ----------
console.log('clampMazeCameraTarget(カメラ反転防止):');
{
  const ctx = vm.createContext({ console });
  const consts = [
    mainSrc.match(/const MAZE_CAMERA_MIN_Z_OFFSET = [\d.]+;/)[0],
    mainSrc.match(/const MAZE_CAMERA_MIN_X_OFFSET = [\d.]+;/)[0],
  ].join('\n');
  const fn = extractFunction(mainSrc, 'function clampMazeCameraTarget(');
  check('clampMazeCameraTarget を抜き出せる', !!fn);
  const clamp = runJsIn(ctx, consts + '\n' + fn, 'main.ts', 'clampMazeCameraTarget');

  const halfX = 21.7, halfZ = 21.7; // 9x9・CELL=5 の迷宮
  const off = { x: 0, z: 7 };

  // 迷宮の内側: そのまま
  let r = clamp({ x: 0, y: 9, z: 7 }, { x: 0, z: 0 }, off, halfX, halfZ);
  check('内側では目標位置が変わらない', r.x === 0 && r.y === 9 && r.z === 7, JSON.stringify(r));

  // 南端の限界(プレイヤーが南壁に張り付いた位置): カメラが北へ回らない
  const pz = halfZ + 0.4;
  r = clamp({ x: 0, y: 9, z: pz + 7 }, { x: 0, z: pz }, off, halfX, halfZ);
  check('南端でもカメラはプレイヤーの南側にいる(z差>0)', r.z - pz > 0, `z差=${(r.z - pz).toFixed(2)}`);
  check('南端でも最小距離2.2を保つ', r.z - pz >= 2.2 - 1e-9, `z差=${(r.z - pz).toFixed(2)}`);
  check('南端では高さで補う(南の壁に隠れない)', r.y > 9, `y=${r.y.toFixed(2)}`);

  // 南端の途中(クランプが一部だけ効く): カメラは迷宮内に収まり、反転しない
  r = clamp({ x: 0, y: 9, z: 15 + 7 }, { x: 0, z: 15 }, off, halfX, halfZ);
  check('南寄りではカメラが迷宮内に収まる', r.z <= halfZ + 1e-9, `z=${r.z}`);
  check('南寄りでもカメラは南側', r.z - 15 > 0, `z差=${r.z - 15}`);

  // 北端: カメラはもともと南側なのでクランプの影響なし
  r = clamp({ x: 0, y: 9, z: -halfZ - 0.4 + 7 }, { x: 0, z: -halfZ - 0.4 }, off, halfX, halfZ);
  check('北端では目標位置が変わらない', Math.abs(r.z - (-halfZ - 0.4 + 7)) < 1e-9 && r.y === 9, JSON.stringify(r));

  // カメラ距離「遠い」(オフセット1.2倍)でも反転しない
  const offFar = { x: 0, z: 8.4 };
  r = clamp({ x: 0, y: 10.8, z: pz + 8.4 }, { x: 0, z: pz }, offFar, halfX, halfZ);
  check('カメラ距離が遠くても反転しない', r.z - pz >= 2.2 - 1e-9, `z差=${(r.z - pz).toFixed(2)}`);

  // 横オフセットのあるステージ(6: +3.2 / 12: -2.2)で符号が反転しない
  const px = halfX + 0.4;
  r = clamp({ x: px + 3.2, y: 9, z: 7 }, { x: px, z: 0 }, { x: 3.2, z: 7 }, halfX, halfZ);
  check('東端でも横オフセットの符号が保たれる(+側)', r.x - px >= 1.2 - 1e-9, `x差=${(r.x - px).toFixed(2)}`);
  r = clamp({ x: -px - 2.2, y: 9, z: 7 }, { x: -px, z: 0 }, { x: -2.2, z: 7 }, halfX, halfZ);
  check('西端でも横オフセットの符号が保たれる(-側)', r.x + px <= -1.2 + 1e-9, `x差=${(r.x + px).toFixed(2)}`);

  // 全域スイープ: どの位置でもカメラがプレイヤーの北へ回らない
  let sweepOk = true;
  let worst = Infinity;
  for (let pz2 = -halfZ - 0.4; pz2 <= halfZ + 0.4; pz2 += 0.37) {
    for (let px2 = -halfX - 0.4; px2 <= halfX + 0.4; px2 += 1.31) {
      const rr = clamp({ x: px2, y: 9, z: pz2 + 7 }, { x: px2, z: pz2 }, off, halfX, halfZ);
      worst = Math.min(worst, rr.z - pz2);
      if (rr.z - pz2 <= 0) sweepOk = false;
    }
  }
  check('全域スイープでカメラが北へ回らない', sweepOk, `最小z差=${worst.toFixed(2)}`);

  // 2026/12/14 修正(カクカク再指摘): 南端の境界でカメラの高さが
  // 一気に跳ね上がらない(以前は最小距離の条件に入った瞬間に
  // 補い分が全部入り、1フレームで約6.8跳んでいた)。
  const offTrolley = { x: 0, z: 7 * 1.28 }; // トロッコ乗車中の引き
  let prevCam = null;
  let maxCamJump = 0;
  for (let pz3 = 10; pz3 <= halfZ + 0.4; pz3 += 0.05) {
    const rr = clamp(
      { x: 0, y: 9 * 1.28, z: pz3 + offTrolley.z }, { x: 0, z: pz3 }, offTrolley, halfX, halfZ);
    if (prevCam) {
      maxCamJump = Math.max(maxCamJump,
        Math.hypot(rr.x - prevCam.x, rr.y - prevCam.y, rr.z - prevCam.z));
    }
    prevCam = rr;
  }
  check('南端の境界でカメラが跳ねない(高さの補いは少しずつ入る)',
    maxCamJump < 0.12, `最大の跳び=${maxCamJump.toFixed(3)}`);

  // 2026/12/16 修正(トロッコ視点かくかく再指摘): 乗車中の揺れのような
  // 微小な横オフセット(±0.02)で符号保持が効くと、目標xが主人公±1.2へ
  // 切り替わり高さも約0.72跳んでいた。微小オフセットでは目標が
  // そのまま通ること(斜め視点の大きな横オフセットは上の確認どおり)。
  for (const sx of [0.02, 0.001, -0.001, -0.02]) {
    const rr = clamp(
      { x: sx, y: 9 * 1.28, z: 7 * 1.28 }, { x: 0, z: 0 },
      { x: sx, z: 7 * 1.28 }, halfX, halfZ);
    check(`微小な横オフセット(${sx})でカメラ目標が跳ばない`,
      Math.abs(rr.x - sx) < 1e-9 && Math.abs(rr.y - 9 * 1.28) < 1e-9,
      JSON.stringify(rr));
  }
}

// ---------- shovePlayerOutOfMovingWall ----------
console.log('shovePlayerOutOfMovingWall(動くチョコ壁の押し出し):');
{
  const ctx = vm.createContext({ console });
  ctx.window = { player: null, showToast: () => {} };
  ctx.SFX = { bump: () => {} };
  const fn = extractFunction(mazeSrc, 'function shovePlayerOutOfMovingWall(');
  check('shovePlayerOutOfMovingWall を抜き出せる', !!fn);
  const shove = runJsIn(ctx, fn, 'maze-generate.ts', 'shovePlayerOutOfMovingWall');

  const wall = {
    axis: 'x', x: 0, z: 0, colliderActive: true,
    collider: { minX: -0.25, maxX: 0.25, minZ: -2.5, maxZ: 2.5 },
    shoveToastShown: true, lastPlayerSideX: undefined, lastPlayerSideZ: undefined,
  };
  const setPlayer = (x, z) => { ctx.window.player = { position: { x, z } }; };

  // 西から重なった: 西へ押し出され、押し出し先は面から0.45
  setPlayer(-0.3, 0);
  shove(wall);
  check('西から重なると西へ押し出される', Math.abs(ctx.window.player.position.x - (-0.7)) < 1e-9, `x=${ctx.window.player.position.x}`);

  // 押し出し先(面から0.45)では再発動しない(壁へ押し続けても振動しない)
  setPlayer(-0.7, 0);
  shove(wall);
  check('押し出し先では再発動しない(振動なし)', ctx.window.player.position.x === -0.7);

  // 移動判定の半径0.4の内側(0.39)では発動し、0.45へ出る
  setPlayer(-0.64, 0);
  shove(wall);
  check('半径0.4の内側では押し出される', Math.abs(ctx.window.player.position.x - (-0.7)) < 1e-9, `x=${ctx.window.player.position.x}`);

  // 中心が壁の範囲内・西から来た: 西へ戻される(入力と逆向きに飛ばない)
  wall.lastPlayerSideX = -1;
  setPlayer(0.1, 0);
  shove(wall);
  check('中心が範囲内でも来た側(西)へ戻される', Math.abs(ctx.window.player.position.x - (-0.7)) < 1e-9, `x=${ctx.window.player.position.x}`);

  // 中心が壁の範囲内・東から来た: 東へ戻される
  wall.lastPlayerSideX = 1;
  setPlayer(-0.1, 0);
  shove(wall);
  check('中心が範囲内でも来た側(東)へ戻される', Math.abs(ctx.window.player.position.x - 0.7) < 1e-9, `x=${ctx.window.player.position.x}`);

  // 東から重なった: 東へ
  wall.lastPlayerSideX = undefined;
  setPlayer(0.3, 0);
  shove(wall);
  check('東から重なると東へ押し出される', Math.abs(ctx.window.player.position.x - 0.7) < 1e-9, `x=${ctx.window.player.position.x}`);

  // z軸の壁でも同様
  const wallZ = {
    axis: 'z', x: 0, z: 0, colliderActive: true,
    collider: { minX: -2.5, maxX: 2.5, minZ: -0.25, maxZ: 0.25 },
    shoveToastShown: true, lastPlayerSideX: undefined, lastPlayerSideZ: -1,
  };
  setPlayer(0, 0.1);
  shove(wallZ);
  check('z軸: 中心が範囲内でも来た側(北)へ戻される', Math.abs(ctx.window.player.position.z - (-0.7)) < 1e-9, `z=${ctx.window.player.position.z}`);

  // 壁が下がっているときは押し出さない
  wall.colliderActive = false;
  setPlayer(0, 0);
  shove(wall);
  check('壁が下がっているときは押し出さない', ctx.window.player.position.x === 0);
}

console.log(failed === 0 ? '\nすべて合格' : `\n${failed}件 失敗`);
process.exit(failed === 0 ? 0 : 1);
