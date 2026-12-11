/*
  甲羅の島 (海亀) への上陸整備 (2026/12/10 実機指摘) の回帰テスト
  - 船が海亀の体にめり込まない (四方から接近しても甲羅の外で止まる)
  - 甲羅の島は歩ける島 (桟橋・歩行範囲・船の係留位置)
  - 初回報酬は従来どおりで二重に渡らない
  - クジラ・クラゲにもめり込み防止、巨大な影は船の下をくぐる仕様のまま
  - 上陸中は海亀が止まり、船が置いていかれない
  実行方法: node test/test_sail_turtle_landing.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const sailing = read('js/sailing.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('function not found: ' + name);
  const paren = src.indexOf('(', start);
  let pDepth = 0, closeParen = -1;
  for (let i = paren; i < src.length; i++) {
    if (src[i] === '(') pDepth++;
    else if (src[i] === ')') { pDepth--; if (pDepth === 0) { closeParen = i; break; } }
  }
  if (closeParen < 0) throw new Error('unbalanced parens: ' + name);
  const candidates = [];
  for (let i = closeParen + 1; i < src.length && candidates.length < 5; i++) {
    if (src[i] === '{') candidates.push(i);
  }
  for (const brace of candidates) {
    let depth = 0, end = -1;
    for (let i = brace; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    if (end < 0) continue;
    const slice = src.slice(start, end + 1);
    try {
      const code = transformSync('extract.ts', slice);
      if (!code.errors.length && code.code.includes('function ' + name)) return slice;
    } catch (e) { /* 次の候補へ */ }
  }
  throw new Error('body not found: ' + name);
}
function extractConst(src, marker, endMarker) {
  const start = src.indexOf(marker);
  if (start < 0) throw new Error('const not found: ' + marker);
  const end = src.indexOf(endMarker, start);
  if (end < 0) throw new Error('end marker not found: ' + marker);
  return src.slice(start, end + endMarker.length);
}
function runBundle(bundleSrc, globals) {
  const ctx = vm.createContext({ console, Math, ...globals });
  const code = transformSync('bundle.ts', bundleSrc);
  if (code.errors.length) throw new Error(code.errors.map((e) => e.message).join('\n'));
  vm.runInContext(code.code, ctx, { filename: 'bundle.ts' });
  return ctx;
}

const ctx = runBundle([
  extractConst(sailing, 'const SAIL_TURTLE_COLLISION_R', ';'),
  extractConst(sailing, 'const SAIL_WHALE_COLLISION_R', ';'),
  extractConst(sailing, 'const SAIL_JELLY_COLLISION_R', ';'),
  extractConst(sailing, 'const SAIL_TURTLE_WALK_R', ';'),
  extractConst(sailing, 'const SAIL_TURTLE_PIER_LOCAL_Z', ';'),
  extractConst(sailing, 'const SAIL_BOAT_RADIUS', ';'),
  ...['sailTurtleShoreDist', 'sailGiantObstacle', 'sailTurtleLocalPos',
    'sailTurtleWorldPos', 'sailTurtleWalkClamp', 'sailTurtleBoatAnchor',
    'sailTurtleLandingReward', 'sailPushOutOfCircles',
    'sailDesiredHeading', 'sailTurtleGroundY', 'sailTurtleNearPier', 'sailTurtleWalkStep']
    .map((fn) => extractFunction(sailing, fn)),
].join('\n'), {});
const S = (expr) => vm.runInContext(expr, ctx);

/* ================= めり込まない (四方からの接近) ================= */
{
  const tx = 2003, tz = 75;
  const headings = [0, Math.PI / 3, Math.PI / 2, Math.PI, -Math.PI / 2, 2.4];
  let fail = [];
  headings.forEach(h => {
    for (let deg = 0; deg < 360; deg += 15) {
      const ang = deg * Math.PI / 180;
      // 甲羅の中心へ向けて進んだ船を押し出しで止める (航行と同じ判定)
      let x = tx + Math.cos(ang) * 30, z = tz + Math.sin(ang) * 30;
      for (let step = 0; step < 200; step++) {
        x += (tx - x) * 0.08; z += (tz - z) * 0.08;
        const ob = S(`sailGiantObstacle('turtle', ${tx}, ${tz})`);
        const pushed = S(`sailPushOutOfCircles(${x}, ${z}, [${JSON.stringify(ob)}], SAIL_BOAT_RADIUS)`);
        x = pushed[0]; z = pushed[1];
      }
      const dist = Math.hypot(x - tx, z - tz);
      const minDist = S(`SAIL_TURTLE_COLLISION_R + SAIL_BOAT_RADIUS`);
      if (dist < minDist - 0.01) fail.push(`向き${h.toFixed(2)} 角度${deg}: 中心距離 ${dist.toFixed(2)} < ${minDist}`);
      // 見た目の最大の張り出し (頭の先 約9.4) より船体が内側へ入らない
      if (dist - S(`SAIL_BOAT_RADIUS`) < 8.0) fail.push(`向き${h.toFixed(2)} 角度${deg}: 船体が甲羅へ入る`);
    }
  });
  check('めり込み: 四方・全向きから接近しても甲羅の外で止まる', fail.length === 0, fail.slice(0, 6).join('\n'));
  check('めり込み: 当たり判定は見た目の張り出し (頭の先9.4) を覆う',
    S(`SAIL_TURTLE_COLLISION_R`) >= 8.0);
}

/* ================= 他の巨大生物 ================= */
check('クジラ: 当たり判定がある', S(`sailGiantObstacle('whale', 0, 0)`) !== null);
check('クラゲ: 当たり判定がある', S(`sailGiantObstacle('jelly', 0, 0)`) !== null);
check('巨大な影: 船の下をくぐる仕様のまま (判定なし)', S(`sailGiantObstacle('shadow', 0, 0)`) === null);
check('配線: 航行の押し出しに巨大生物が入る',
  sailing.includes('const ob = sailGiantObstacle(gst.def.kind, gst.x, gst.z);'));
check('配線: 島の岸へのめり込みは従来どおり港の円で止める',
  sailing.includes('.forEach(p => obstacles.push({ x: p.x, z: p.z, r: p.landRadius }));'));

/* ================= 歩ける島 ================= */
check('座標: ワールド→ローカル→ワールドが往復する',
  S(`(() => { const p = sailTurtleWorldPos(2003, 75, 1.1, 1.5, -2.0);
    const l = sailTurtleLocalPos(2003, 75, 1.1, p.x, p.z);
    return Math.abs(l.lx - 1.5) < 1e-9 && Math.abs(l.lz + 2.0) < 1e-9; })()`));
check('座標: 桟橋側 (ローカル+z) はしっぽ側のワールド位置になる',
  S(`(() => { const h = 0.7; const p = sailTurtleWorldPos(0, 0, h, 0, 11);
    return Math.abs(p.x + Math.sin(h) * 11) < 1e-9 && Math.abs(p.z + Math.cos(h) * 11) < 1e-9; })()`));
check('歩行範囲: 外へ出ようとしても甲羅の縁で止まる',
  S(`(() => { const c = sailTurtleWalkClamp(10, 0); return Math.abs(Math.hypot(c.lx, c.lz) - SAIL_TURTLE_WALK_R) < 1e-9; })()`));
check('歩行範囲: 内側はそのまま',
  S(`(() => { const c = sailTurtleWalkClamp(1, -1); return c.lx === 1 && c.lz === -1; })()`));
check('歩行範囲: 桟橋の根元 (lz=3.0) まで歩ける',
  S(`SAIL_TURTLE_PIER_LOCAL_Z <= SAIL_TURTLE_WALK_R`));

/* ================= 丘から降りられる (2026/12/11 実機動画) ================= */
{
  // 地面の高さ: 草地の上面→斜面→砂の上面へ段差なくつながる
  check('地面: 丘の上は草地の上面 (3.35)', S(`sailTurtleGroundY(0, 0)`) === 3.35);
  check('地面: 斜面の途中は表面をなぞる (r=3.9 で約3.10)',
    Math.abs(S(`sailTurtleGroundY(3.9, 0)`) - 3.10) < 0.01);
  check('地面: 縁は砂の上面 (2.95)', S(`sailTurtleGroundY(4.1, 0)`) === 2.95);
  check('地面: 半径方向に段差が無い (0.01刻みで変化0.02未満)',
    S(`(() => { let prev = sailTurtleGroundY(0, 0);
      for (let r = 0.01; r <= 4.1; r += 0.01) {
        const y = sailTurtleGroundY(r, 0);
        if (Math.abs(y - prev) >= 0.02) return false;
        prev = y;
      }
      return true; })()`));
  check('地面: 外側ほど低くなる (単調)',
    S(`(() => { let prev = Infinity;
      for (let r = 0; r <= 4.1; r += 0.05) {
        const y = sailTurtleGroundY(r, 0);
        if (y > prev + 1e-9) return false;
        prev = y;
      }
      return true; })()`));
  // 降りられる: 丘のどこからでも「下」を押し続ければ桟橋に着く
  // (カメラの向きは上陸時のまま固定 = 海亀の向き。画面の下 = しっぽ側 = 桟橋側)
  check('降りられる: 丘のどこからでも下入力で桟橋に着く (全開始点・全向き)',
    S(`(() => {
      const dt = 1 / 60;
      for (const h of [0, 1.1, -2.0, 2.8]) {
        for (let lx = -3; lx <= 3; lx += 1.5) {
          for (let lz = -3; lz <= 3; lz += 1.5) {
            if (Math.hypot(lx, lz) > 4.1) continue;
            let local = { lx, lz };
            let reached = false;
            for (let t = 0; t < 4; t += dt) {
              local = sailTurtleWalkStep(local, h, 0, 1, h, dt);
              if (sailTurtleNearPier(local.lx, local.lz)) { reached = true; break; }
            }
            if (!reached) return false;
          }
        }
      }
      return true; })()`));
  check('降りられる: 右入力はまっすぐ右の縁へ (回り続けない)',
    S(`(() => {
      const dt = 1 / 60;
      let local = { lx: 0, lz: 0 };
      for (let t = 0; t < 2; t += dt) local = sailTurtleWalkStep(local, 0, 1, 0, 0, dt);
      return local.lx > 3.5 && Math.abs(local.lz) < 0.5; })()`));
  check('降りられる: 斜め入力でも桟橋側の縁へ寄る',
    S(`(() => {
      const dt = 1 / 60;
      let local = { lx: -2, lz: -2 };
      for (let t = 0; t < 4; t += dt) {
        local = sailTurtleWalkStep(local, 0, 0.7, 0.7, 0, dt);
        if (sailTurtleNearPier(local.lx, local.lz)) return true;
      }
      return false; })()`));
  check('桟橋判定: しっぽ側の縁は斜めでも船にもどれる、頭側・横の縁では出ない',
    S(`sailTurtleNearPier(2.9, 2.9) && sailTurtleNearPier(0, 4.1)
      && !sailTurtleNearPier(4.1, 0) && !sailTurtleNearPier(0, -4.1)
      && !sailTurtleNearPier(0, 2.6)`));
  // 旧方式の再現 (負の対照): 旧コードは向きの差の符号が逆で、カメラが主人公から
  // 離れる向きに回り続けた。斜め入力では丘の上から桟橋に着かない
  check('旧方式の再現: 符号逆転+カメラ追従では斜め入力で桟橋に着かない (検査の感度確認)',
    S(`(() => {
      const dt = 1 / 60;
      const diff = (from, to) => { let d = to - from;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        return d; };
      let local = { lx: -2, lz: -2 };
      let heading = 0, camYaw = 0;
      for (let t = 0; t < 10; t += dt) {
        const desired = sailDesiredHeading(-0.7, 0.7, camYaw);
        local = sailTurtleWalkStep(local, 0, -0.7, 0.7, camYaw, dt);
        heading += diff(desired, heading) * (1 - Math.exp(-14 * dt));
        camYaw += diff(heading, camYaw) * (1 - Math.exp(-2.2 * dt));
        if (sailTurtleNearPier(local.lx, local.lz)) return false;
      }
      return true; })()`));
  check('配線: 歩行中はカメラの向きを主人公に追従させない',
    !sailing.includes('sailTurtleWalkCamYaw +='));
  check('配線: 主人公の向きは進む方向へ寄せる (差の符号が正しい)',
    sailing.includes('sailAngleDiff(sailTurtleWalkHeading, desired)'));
  check('横展開: 船の旋回も同じ符号規約 (現在→目標) で寄せる',
    sailing.includes('const diff = sailAngleDiff(heading, desired);')
    && sailing.includes('sailAlignmentFactor(sailAngleDiff(sailHeading, desired))'));
  check('配線: 高さは地面関数から取る (段差の切り替えは無い)',
    sailing.includes('sailTurtleGroundY(sailTurtleWalkLocal.lx, sailTurtleWalkLocal.lz)')
    && !sailing.includes('r <= 3.6 ? 3.35 : 2.95'));
  check('配線: 船にもどる判定は桟橋近接の純関数を使う',
    sailing.includes('sailTurtleNearPier(sailTurtleWalkLocal.lx, sailTurtleWalkLocal.lz)'));
}
check('係留: 船は桟橋の沖に甲羅へ船首を向けて止まる',
  S(`(() => { const a = sailTurtleBoatAnchor(2003, 75, 0.9);
    const d = Math.hypot(a.x - 2003, a.z - 75);
    const toTurtle = Math.atan2(2003 - a.x, 75 - a.z);
    return d > SAIL_TURTLE_COLLISION_R && Math.abs(toTurtle - a.heading) < 1e-9; })()`));
check('配線: 桟橋とランタンと宝箱が海亀モデルにある',
  sailing.includes('甲羅の島の桟橋') && sailing.includes('turtleChest'));
check('配線: 上陸で歩行モードに入り、桟橋で船にもどるボタンが出る',
  sailing.includes('sailTurtleWalkActive = true;')
  && sailing.includes("btn.textContent = '⛵ 船にもどる'"));
check('配線: 上陸中と船が近い間は海亀が止まる',
  sailing.includes('const turtlePaused = sailTurtleWalkActive || dist < 18;'));
check('配線: 歩行中は敵船を止める (戦闘が始まらない)',
  sailing.includes('sailUpdateEnemyShips(dt, now, true);'));
check('配線: 帰港は船にもどってから (主人公を置いていかない)',
  sailing.includes('桟橋から船にもどってから帰ろう'));

/* ================= 初回報酬 ================= */
check('報酬: 初回は1500コイン・野いちご5・木の実5・全回復',
  JSON.stringify(S(`sailTurtleLandingReward(true)`)) === JSON.stringify({ coins: 1500, berries: 5, nuts: 5, heal: true }));
check('報酬: 2回目以降は宝物なし・全回復のみ',
  JSON.stringify(S(`sailTurtleLandingReward(false)`)) === JSON.stringify({ coins: 0, berries: 0, nuts: 0, heal: true }));
check('報酬: 二重付与の防止は giantTurtleLanded フラグで判定する',
  sailing.includes('const first = !flags.giantTurtleLanded;')
  && sailing.includes('flags.giantTurtleLanded = true;'));
check('報酬: 宝箱は受け取り後に消える',
  sailing.includes('chest.visible = !flags.giantTurtleLanded;'));
check('境界: 巨大生物の仕様 (同時出現・海図の気配) は不変',
  sailing.includes("name: '巨大生物の気配'") && sailing.includes('SAIL_GIANTS.forEach'));

console.log(`\n結果: ${passed} PASS / ${failed} FAIL`);
process.exit(failed ? 1 : 0);
