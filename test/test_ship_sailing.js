/*
  船移動 (Phase 0/0.5/1) の回帰テスト (2026/12/06 追加)
  - 航行の純粋関数 (旋回・速度・押し出し・海域クランプ) を実コードから抜いて検証
  - 発見ゲート (解放条件・フラグOFFで無効・対象は 1/2/99 のみ) と visitedPorts の
    保存/復元/旧セーブ補完 (backfill)
  - Phase 0.5: 入場時処理 (prepare/commit) の挙動等価性
    (スタミナ消費は commit のみ、非常食ゲート、回廊リセットはメインのみ)
  - 配線の静的チェック (出発ハンドラが prepare→commit を使う、海モード委譲、
    save.ts の任意項目、フラグ)
  実行方法: node test/test_ship_sailing.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const sailing = read('js/sailing.ts');
const fishing = read('js/island-fishing.ts');
const stage = read('js/island-stage.ts');
const save = read('js/save.ts');
const config = read('js/config.ts');
const main = read('src/main.ts');
const indexHtml = read('index.html');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('function not found: ' + name);
  // 引数リストの対応する ')' を先に見つける (型注釈の波括弧を誤認しないため)
  const paren = src.indexOf('(', start);
  let pDepth = 0, closeParen = -1;
  for (let i = paren; i < src.length; i++) {
    if (src[i] === '(') pDepth++;
    else if (src[i] === ')') { pDepth--; if (pDepth === 0) { closeParen = i; break; } }
  }
  if (closeParen < 0) throw new Error('unbalanced parens: ' + name);
  // 戻り値の型注釈 (: { ... } 形式) があると本体の '{' と紛れるので、
  // ')' の後ろの '{' を候補として順に試し、コンパイルできる抜き出しを採用する。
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
      // 戻り値の型注釈だけの抜き出しは「本体のない宣言」として消えてしまうので、
      // 変換後のコードに実体 (function 名) が残る候補だけを採用する。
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

/* ================= 航行の純粋関数 + 発見ゲート + 保存 ================= */
const garden = { state: null };
let clearedSet = new Set();
const stagesStub = [
  { no: 3, unlocked: false }, { no: 7, unlocked: false }, { no: 12, unlocked: false },
];
const sailCtx = runBundle([
  extractConst(sailing, 'const SAIL_AREAS', '];'),
  extractConst(sailing, 'const SAIL_PORTS', '];'),
  extractConst(sailing, 'const SAIL_PORT_NOS', ';'),
  extractConst(sailing, 'const SAIL_GATES', '];'),
  // 2026/12/10 変更: 海流を渦潮ブーストと岩の近道水道へ置き換え
  extractConst(sailing, 'const SAIL_WHIRLPOOLS', '];'),
  extractConst(sailing, 'const SAIL_CHANNELS', '];'),
  extractConst(sailing, 'const SAIL_WHIRLPOOL_RADIUS', ';'),
  extractConst(sailing, 'const SAIL_WHIRLPOOL_BOOST_MULT', ';'),
  extractConst(sailing, 'const SAIL_WHIRLPOOL_BOOST_SEC', ';'),
  extractConst(sailing, 'const SAIL_WHIRLPOOL_COOLDOWN_SEC', ';'),
  extractConst(sailing, 'const SAIL_DASH_MULT', ';'),
  extractConst(sailing, 'const SAIL_BOOST_SYNERGY_MULT', ';'),
  extractConst(sailing, 'const SAIL_FISH_SPOTS', '];'),
  extractConst(sailing, 'const SAIL_DRIFT_SPOTS', '];'),
  extractConst(sailing, 'const SAIL_ROCKS', '];'),
  // 2026/12/09 追加: 島の間隔拡大の配置確認用
  extractConst(sailing, 'const SAIL_TREASURES', '];'),
  extractConst(sailing, 'const SAIL_GIANTS', '];'),
  extractConst(sailing, 'const SAIL_ENEMY_SHIPS', '];'),
  extractConst(sailing, 'const SAIL_HOME_DOCK', '};'),
  extractConst(sailing, 'const SAIL_HUB_KEEP_OUT', ';'),
  extractConst(sailing, 'const SAIL_BOAT_RADIUS', ';'),
  extractConst(sailing, 'const SAIL_GATE_RADIUS', ';'),
  extractConst(sailing, 'const SAIL_FISH_SPOT_RADIUS', ';'),
  extractConst(sailing, 'const SAIL_DRIFT_RADIUS', ';'),
  extractConst(sailing, 'const SAIL_ENEMY_SHIP_HULL_RADIUS', ';'),
  extractConst(sailing, 'let sailVisitedPorts', ';'),
  // 2026/12/10 追加: 海図の段階開示 (開けた海域)
  extractConst(sailing, 'let sailRevealedAreas', ';'),
  extractConst(sailing, 'let sailChartShownRevealed', ';'),
  extractConst(sailing, 'let sailStage11Revealed', ';'),
  extractConst(sailing, 'let sailAnnouncedAreas', ';'),
  extractConst(sailing, 'let sailAreaNoticeTimer', ';'),
  // 2026/12/07 追加: 船の停泊港 (出航は最後の港から)
  extractConst(sailing, 'let sailShipDockStageNo', ';'),
  // 2026/12/08 追加: 船体の傷み
  extractConst(sailing, 'const SAIL_HULL_MAX', ';'),
  extractConst(sailing, 'let sailHullHp', ';'),
  extractConst(sailing, 'let sailHullHitCooldownUntil', ';'),
  ...['sailAreaById', 'sailPortByStage', 'sailDockPoint', 'sailAngleDiff', 'sailTurnToward', 'sailApproachSpeed',
    'sailPushOutOfCircles', 'sailClampToSea', 'sailClampToArea',
    'sailWhirlpoolAt', 'sailWhirlpoolInitialState', 'sailWhirlpoolStep', 'sailWhirlpoolBoostMult', 'sailRollDriftReward', 'sailPickDriftRespawn',
    'sailWakeFade', 'sailSeaCrestFoam', 'sailSeaSparkle', 'sailBoostFxStep', 'sailBoostFov', 'sailBoostWakeFade', 'sailSpeedBoostMult', 'sailBoostFxTarget',
    'isSailingFeatureOn', 'isSailingUnlocked', 'sailIsStageUnlocked', 'sailIsAreaOpen',
    'sailPortVisitedByProgress', 'isSailPortVisited', 'isSailDiscoveryBlocked', 'markSailPortVisited', 'sailIsStage11Visible',
    'sailCompleteRevealedAreas', 'sailMarkAreaRevealed', 'sailIsAreaRevealed',
    'sailAreasToAnnounce', 'sailPendingAreaNotices', 'sailEnsureAreaNoticeWatcher',
    'sailNormalizeShipDock', 'sailIsShipDockUsable',
    'sailHullSpeedMult', 'sailHullDamageForSpeed',
    'getSailingSaveState', 'restoreSailingSaveState', 'backfillSailVisitedPorts']
    .map((fn) => extractFunction(sailing, fn)),
].join('\n'), {
  window: {
    FEATURE_FLAGS: { sailing: true },
    getEventGardenSaveState: () => garden.state,
  },
  STAGES: stagesStub,
  isStageCleared: (no) => clearedSet.has(no),
  isEventStageUnlocked: () => false,
});
const S = (expr) => vm.runInContext(expr, sailCtx);
// 点と線分の距離 (テスト側の幾何ヘルパー。ゲーム本体では使わない)
const segDistPt = (x, z, x1, z1, x2, z2) => {
  const dx = x2 - x1, dz = z2 - z1;
  const lenSq = dx * dx + dz * dz;
  let t = lenSq > 0 ? ((x - x1) * dx + (z - z1) * dz) / lenSq : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(x - (x1 + dx * t), z - (z1 + dz * t));
};

// --- 2026/12/08: 海域拡大・岩礁・船体ダメージ ---
// 2026/12/09 変更: 島同士の間隔を広げた (半径215→365、配置は中心から1.7倍)
check('海域は半径365に広がった', S('SAIL_AREAS.every(a => a.radius === 365)'));
check('港・お宝・巨大生物・魚影・漂流物・敵船は海域の中にある', S(`(() => {
  const inside = (areaId, x, z, margin) => {
    const a = SAIL_AREAS.find(v => v.id === areaId);
    return Math.hypot(x - a.cx, z - a.cz) <= a.radius - margin;
  };
  return SAIL_PORTS.every(p => inside(p.areaId, p.x, p.z, p.landRadius))
    && SAIL_TREASURES.every(t => inside(t.areaId, t.x, t.z, 10))
    && SAIL_GIANTS.every(g => inside(g.areaId, g.homeX, g.homeZ, 10))
    && SAIL_FISH_SPOTS.every(f => inside(f.areaId, f.x, f.z, 10))
    && SAIL_DRIFT_SPOTS.every(d => inside(d.areaId, d.x, d.z, 10))
    && SAIL_ENEMY_SHIPS.every(e => inside(e.areaId, e.x, e.z, 14))
    && SAIL_ROCKS.every(r => inside(r.areaId, r.x, r.z, 0));
})()`));
check('ゲートの出現位置は行き先の海域の中にある', S(`SAIL_GATES.every(g => {
  const a = SAIL_AREAS.find(x => x.id === g.toAreaId);
  return Math.hypot(g.spawnX - a.cx, g.spawnZ - a.cz) < a.radius - 20;
})`));
check('代表航路の移動時間が旧配置の1.5〜2倍になった', S(`(() => {
  const P = no => SAIL_PORTS.find(p => p.stageNo === no);
  const t = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) / 10.5; // SAIL_MAX_SPEED (比は速度によらない)
  const old = { 1: { x: -80, z: -58 }, 2: { x: 86, z: -72 }, 3: { x: 930, z: -58 }, 4: { x: 1080, z: -50 } };
  const ratio = (a, b) => t(P(a), P(b)) / t(old[a], old[b]);
  return [ratio(1, 2), ratio(3, 4)].every(r => r >= 1.5 && r <= 2.0);
})()`));
check('ゲートは海域の中にある', S(`SAIL_GATES.every(g => {
  const a = SAIL_AREAS.find(x => x.id === g.areaId);
  return Math.hypot(g.x - a.cx, g.z - a.cz) < a.radius - 10;
})`));
check('岩礁は大きくなった (2026/12/09: 1.7倍で半径5.3〜7.5、全84個＋水道28個)',
  S('SAIL_ROCKS.length') === 112 && S('SAIL_ROCKS.every(r => r.r >= 5.3 && r.r <= 7.5)'),
  S('JSON.stringify(SAIL_ROCKS.map(r => r.r))'));
check('岩礁は港とゲートから離れている', S(`SAIL_ROCKS.every(r =>
  SAIL_PORTS.every(p => p.areaId !== r.areaId || Math.hypot(r.x - p.x, r.z - p.z) > p.landRadius + 14)
  && SAIL_GATES.every(g => g.areaId !== r.areaId || Math.hypot(r.x - g.x, r.z - g.z) > 24))`));
check('岩礁の見た目は主岩＋副岩で、沈み込みは浅い (-0.15r・縦1.35倍)',
  sailing.includes('main.position.set(0, -rock.r * 0.15, 0)')
  && sailing.includes('main.scale.set(rock.r, rock.r * 1.35, rock.r)'));
{
  // 副岩は当たり判定の円の内側に収まる (中心からの距離＋副岩の半径 <= r)
  const subSrc = sailing.slice(sailing.indexOf('const subRocks = ['));
  const subs = [...subSrc.slice(0, subSrc.indexOf('];')).matchAll(/dx: (-?[\d.]+), dz: (-?[\d.]+), s: ([\d.]+)/g)]
    .map((m) => ({ dx: Number(m[1]), dz: Number(m[2]), s: Number(m[3]) }));
  check('副岩は当たり判定の円の内側に収まる (見た目と判定が食い違わない)',
    subs.length === 2 && subs.every((s) => Math.hypot(s.dx, s.dz) + s.s <= 1),
    JSON.stringify(subs));
}
/* 岩礁の配置検証 (2026/12/09 拡大に伴う固定):
   港・ゲート・出現位置・拠点・お宝・巨大生物と重ならず、魚影と漂流物は
   船が届く位置にあり、敵船の巡回円に重ならず、全港ペアの直線航路
   (港中心同士と桟橋同士) を塞がないこと。 */
{
  const rocks = JSON.parse(S('JSON.stringify(SAIL_ROCKS)'));
  const ports = JSON.parse(S('JSON.stringify(SAIL_PORTS)'));
  const gates = JSON.parse(S('JSON.stringify(SAIL_GATES)'));
  const areas = JSON.parse(S('JSON.stringify(SAIL_AREAS)'));
  const fish = JSON.parse(S('JSON.stringify(SAIL_FISH_SPOTS)'));
  const drifts = JSON.parse(S('JSON.stringify(SAIL_DRIFT_SPOTS)'));
  const treasures = JSON.parse(S('JSON.stringify(SAIL_TREASURES)'));
  const giants = JSON.parse(S('JSON.stringify(SAIL_GIANTS)'));
  const ships = JSON.parse(S('JSON.stringify(SAIL_ENEMY_SHIPS)'));
  const home = JSON.parse(S('JSON.stringify(SAIL_HOME_DOCK)'));
  const BOAT_R = S('SAIL_BOAT_RADIUS');
  const GATE_R = S('SAIL_GATE_RADIUS');
  const FISH_R = S('SAIL_FISH_SPOT_RADIUS');
  const DRIFT_R = S('SAIL_DRIFT_RADIUS');
  const ENEMY_HULL_R = S('SAIL_ENEMY_SHIP_HULL_RADIUS');
  const HUB_R = S('SAIL_HUB_KEEP_OUT');
  const dist = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
  const dockOf = (p) => S(`sailDockPoint(SAIL_PORTS.find(q => q.stageNo === ${p.stageNo}))`);
  const segDist = (r, a, b) => segDistPt(r.x, r.z, a.x, a.z, b.x, b.z);
  const bad = [];
  for (const r of rocks) {
    const tag = `岩(${r.x},${r.z})海域${r.areaId}`;
    for (const p of ports.filter((q) => q.areaId === r.areaId)) {
      if (!(dist(r.x, r.z, p.x, p.z) > p.landRadius + r.r)) bad.push(`${tag} が港${p.stageNo}の陸地と重なる`);
      const dock = dockOf(p);
      if (!(dist(r.x, r.z, dock.x, dock.z) > r.r + BOAT_R + 2)) bad.push(`${tag} が港${p.stageNo}の桟橋に近すぎる`);
    }
    for (const g of gates) {
      if (g.areaId === r.areaId && !(dist(r.x, r.z, g.x, g.z) > r.r + GATE_R + BOAT_R)) bad.push(`${tag} がゲート(→${g.toAreaId})に近すぎる`);
      if (g.toAreaId === r.areaId && !(dist(r.x, r.z, g.spawnX, g.spawnZ) > r.r + BOAT_R + 2)) bad.push(`${tag} がゲート出現位置に近すぎる`);
    }
    if (r.areaId === 1) {
      if (!(dist(r.x, r.z, 0, 0) > HUB_R + r.r)) bad.push(`${tag} が拠点の島と重なる`);
      if (!(dist(r.x, r.z, home.x, home.z) > r.r + BOAT_R + 2)) bad.push(`${tag} が拠点の港に近すぎる`);
    }
    // 魚影・漂流物: 中心が岩の見た目の中になく、船が判定半径まで届くこと
    for (const [spots, radius, label] of [[fish, FISH_R, '魚影'], [drifts, DRIFT_R, '漂流物']]) {
      for (const s of spots.filter((q) => q.areaId === r.areaId)) {
        const d = dist(r.x, r.z, s.x, s.z);
        const closest = d < r.r + BOAT_R ? (r.r + BOAT_R - d) : 0;
        if (!(d > r.r && closest <= radius)) bad.push(`${tag} が${label}(${s.x},${s.z})を塞ぐ`);
      }
    }
    for (const t of treasures.filter((q) => q.areaId === r.areaId)) {
      if (!(dist(r.x, r.z, t.x, t.z) > r.r + BOAT_R)) bad.push(`${tag} がお宝${t.id}を塞ぐ`);
    }
    for (const g of giants.filter((q) => q.areaId === r.areaId)) {
      if (!(dist(r.x, r.z, g.homeX, g.homeZ) > r.r + 10)) bad.push(`${tag} が巨大生物${g.id}の出現圏に近すぎる`);
    }
    for (const s of ships.filter((q) => q.areaId === r.areaId)) {
      const d = dist(r.x, r.z, s.x, s.z);
      if (!(d > r.r + 7)) bad.push(`${tag} が敵船の錨(${s.x},${s.z})に近すぎる`);
      if (!(d > r.r + s.patrolR + ENEMY_HULL_R)) bad.push(`${tag} が敵船の巡回円(${s.x},${s.z})に重なる`);
    }
  }
  check('岩礁は港・ゲート・出現位置・拠点・お宝・巨大生物・敵船と重ならず、魚影と漂流物へ届く',
    bad.length === 0, bad.slice(0, 8).join(' / '));
  // 直線航路: 全港ペア (中心同士・桟橋同士)、港とゲート、ゲート同士、
  // 出現位置から、拠点の港から。航路中心から岩の中心までの距離 > r＋船の余白。
  const routes = [];
  for (const area of areas) {
    const ps = ports.filter((p) => p.areaId === area.id);
    const gs = gates.filter((g) => g.areaId === area.id);
    for (let i = 0; i < ps.length; i++) {
      for (let j = i + 1; j < ps.length; j++) {
        routes.push([`港${ps[i].stageNo}-港${ps[j].stageNo}(中心)`, area.id, ps[i], ps[j]]);
        routes.push([`港${ps[i].stageNo}-港${ps[j].stageNo}(桟橋)`, area.id, dockOf(ps[i]), dockOf(ps[j])]);
      }
      for (const g of gs) routes.push([`港${ps[i].stageNo}-ゲート${g.toAreaId}`, area.id, dockOf(ps[i]), g]);
    }
    for (let i = 0; i < gs.length; i++) {
      for (let j = i + 1; j < gs.length; j++) routes.push([`ゲート${gs[i].toAreaId}-ゲート${gs[j].toAreaId}`, area.id, gs[i], gs[j]]);
    }
    for (const g of gates.filter((q) => q.toAreaId === area.id)) {
      const spawn = { x: g.spawnX, z: g.spawnZ };
      for (const p of ps) routes.push([`出現-港${p.stageNo}`, area.id, spawn, dockOf(p)]);
      for (const h of gs) routes.push([`出現-ゲート${h.toAreaId}`, area.id, spawn, h]);
    }
  }
  for (const p of ports.filter((q) => q.areaId === 1)) routes.push([`拠点-港${p.stageNo}`, 1, home, dockOf(p)]);
  for (const g of gates.filter((q) => q.areaId === 1)) routes.push([`拠点-ゲート${g.toAreaId}`, 1, home, g]);
  const blocked = [];
  for (const [label, areaId, a, b] of routes) {
    for (const r of rocks.filter((q) => q.areaId === areaId)) {
      const d = segDist(r, a, b);
      if (!(d > r.r + BOAT_R)) blocked.push(`${label} を岩(${r.x},${r.z}) が塞ぐ (距離${d.toFixed(2)} <= ${r.r + BOAT_R})`);
    }
  }
  check(`岩礁は直線航路を塞がない (全${routes.length}航路: 港ペア・ゲート・出現位置・拠点)`,
    blocked.length === 0, blocked.slice(0, 8).join(' / '));
}
check('低速の衝突では傷まない', S('sailHullDamageForSpeed(2)') === 0);
check('速い衝突ほど大きく傷む', S('sailHullDamageForSpeed(15)') > S('sailHullDamageForSpeed(8)') && S('sailHullDamageForSpeed(8)') > 0);
check('傷むほど速度が落ちる', S('sailHullSpeedMult(100)') === 1 && S('sailHullSpeedMult(40)') === 0.85 && S('sailHullSpeedMult(10)') === 0.7);
S('restoreSailingSaveState({ hullHp: 42 })');
check('船体の傷みがセーブから復元される', S('sailHullHp') === 42);
check('船体の傷みがセーブに含まれる', S('getSailingSaveState().hullHp') === 42);
S('restoreSailingSaveState({})');
check('旧セーブでは船体は無傷', S('sailHullHp') === 100);
check('波頭の白波は高い所だけに出る',
  S('sailSeaCrestFoam(-1)') === 0 && S('sailSeaCrestFoam(0.4)') === 0
  && S('sailSeaCrestFoam(1)') > 0.5 && S('sailSeaCrestFoam(0.8)') > 0);
check('水面のきらめきは0〜1に収まり、場所と時刻で変わる', (() => {
  let max = 0; const seen = new Set();
  for (let x = -60; x <= 60; x += 3) for (let z = -60; z <= 60; z += 3) {
    const v = S(`sailSeaSparkle(${x}, ${z}, 2.5)`);
    if (v < 0 || v > 1) return false;
    max = Math.max(max, v); seen.add(v.toFixed(2));
  }
  return max > 0.5 && seen.size > 5;
})());
check('船のダッシュ配線がある', sailing.includes('wantsShipDash') && sailing.includes('sailSpeedBoostMult(shipDashing, whirlpoolMult)'));
check('ダッシュ単体1.5倍・渦潮単体1.6倍・重なりは上乗せで2.76倍',
  Math.abs(S('sailSpeedBoostMult(true, 1)') - 1.5) < 1e-9
  && Math.abs(S('sailSpeedBoostMult(false, 1.6)') - 1.6) < 1e-9
  && Math.abs(S('sailSpeedBoostMult(true, 1.6)') - 2.76) < 1e-9
  && S('sailSpeedBoostMult(false, 1)') === 1);
check('加速演出はダッシュ単体でも控えめに出て、渦潮で最大になる',
  S('sailBoostFxTarget(true, false)') === 0.55
  && S('sailBoostFxTarget(false, true)') === 1
  && S('sailBoostFxTarget(true, true)') === 1
  && S('sailBoostFxTarget(false, false)') === 0
  && sailing.includes('sailBoostFxTarget(sailShipDashingNow'));
check('岩衝突で船体が傷む配線がある', sailing.includes('sailHullDamageForSpeed(Math.abs(sailSpeed))'));
check('港で修理される配線がある', sailing.includes('港で船を修理した'));

// --- 旋回: 最短方向・上限つき ---
check('sailTurnToward: 目標へ上限ぶんだけ回る', near(S('sailTurnToward(0, 1.0, 0.3)'), 0.3));
check('sailTurnToward: ±π をまたぐ最短方向 (+方向へ回る)', near(S('sailTurnToward(3.0, -3.0, 0.5)'), 3.0 + (2 * Math.PI - 6), 0.001));
check('sailAngleDiff: 反対方向は π', near(Math.abs(S('sailAngleDiff(0, Math.PI)')), Math.PI));

// --- 速度: 指数接近で目標へ収束 (引数順は speed, target, tau, dt) ---
let v = 0; for (let i = 0; i < 400; i++) v = S(`sailApproachSpeed(${v}, 10, 0.55, 0.016)`);
check('sailApproachSpeed: 目標速度へ収束する', near(v, 10, 0.01), String(v));
check('sailApproachSpeed: 1フレームで行き過ぎない', S('sailApproachSpeed(0, 10, 0.55, 0.016)') < 10);

// --- 押し出し: 円の内側からは半径+余白へ、外側は不変 (戻り値は [x, z]) ---
const pushed = S('sailPushOutOfCircles(1, 0, [{x:0, z:0, r:10}], 1.1)');
check('sailPushOutOfCircles: 内側の点は円周+余白へ押し出される', near(Math.hypot(pushed[0], pushed[1]), 11.1, 0.001), JSON.stringify(pushed));
const outside = S('sailPushOutOfCircles(50, 0, [{x:0, z:0, r:10}], 1.1)');
check('sailPushOutOfCircles: 外側の点は動かない', outside[0] === 50 && outside[1] === 0);

// --- 海域クランプ (戻り値は [x, z]) ---
const clamped = S('sailClampToSea(200, 0, 150)');
check('sailClampToSea: 海域の外は円周へ', near(Math.hypot(clamped[0], clamped[1]), 150, 0.001));
const insideSea = S('sailClampToSea(10, 10, 150)');
check('sailClampToSea: 内側は不変', insideSea[0] === 10 && insideSea[1] === 10);

// --- 接岸点: 島中心から landRadius+2.5 で、拠点寄り ---
const dock1 = S('sailDockPoint(SAIL_PORTS[0])');
const port1 = S('SAIL_PORTS[0]');
check('sailDockPoint: 中心からの距離は landRadius+2.5', near(Math.hypot(dock1.x - port1.x, dock1.z - port1.z), port1.landRadius + 2.5, 0.001));
check('sailDockPoint: 拠点 (原点) に近い側にある', Math.hypot(dock1.x, dock1.z) < Math.hypot(port1.x, port1.z));

// --- 発見ゲート ---
clearedSet = new Set();
check('未解放 (ステージ1未クリア) では航行自体が閉じている', S('isSailingUnlocked()') === false);
check('未解放では発見ブロックも効かない (従来挙動)', S('isSailDiscoveryBlocked(2)') === false);
clearedSet = new Set([1]);
check('ステージ1クリアで解放される', S('isSailingUnlocked()') === true);
S('restoreSailingSaveState({})');
check('旧セーブ補完: クリア済みのステージ1は発見済みになる', S('isSailPortVisited(1)') === true);
check('未発見のステージ2はブロックされる', S('isSailDiscoveryBlocked(2)') === true);
// 2026/12/07 オアシス削除: 99 は港ではなくなった
check('オアシス(99)は港に無くブロック対象でもない', S('SAIL_PORT_NOS.includes(99)') === false && S('isSailDiscoveryBlocked(99)') === false);
check('Phase 2: 未発見のステージ3もブロックされる (全海域へ拡張)', S('isSailDiscoveryBlocked(3)') === true);
check('海に置かないステージ10・17はブロックされない (従来どおり)', S('isSailDiscoveryBlocked(10)') === false && S('isSailDiscoveryBlocked(17)') === false);
S('markSailPortVisited(2)');
check('発見登録後はステージ2が解放される', S('isSailDiscoveryBlocked(2)') === false);

// --- 2026/12/07 回帰: クリア直後 (セーブ再読み込みなし) の出航でもクリア済み島は発見済み ---
// ステージ1は船移動の解放前にメニューから入ってクリアするため、発見記録が付かないまま
// 出航すると「？？？」になっていた。記録を空にして「クリアしただけ」の状態を再現する。
S('sailVisitedPorts.clear()');
check('回帰: 記録が無くてもクリア済みのステージ1は発見済み扱い', S('isSailPortVisited(1)') === true);
check('回帰: クリア済みのステージ1は発見ブロックされない', S('isSailDiscoveryBlocked(1)') === false);
check('回帰: 未クリア・未到達のステージ2は従来どおりブロックされる', S('isSailDiscoveryBlocked(2)') === true);
check('回帰: 保存状態にもクリア済みステージ1が発見済みとして残る',
  JSON.stringify(S('getSailingSaveState().visitedPorts')) === '[1]', JSON.stringify(S('getSailingSaveState()')));
S('markSailPortVisited(2)');
check('保存状態は visitedPorts・revealedAreas・announcedAreas・announcedReveals・shipDock・departedOnce・hullHp を持つ', JSON.stringify(Object.keys(S('getSailingSaveState()'))) === '["visitedPorts","revealedAreas","announcedAreas","announcedReveals","shipDock","departedOnce","hullHp"]');
check('保存状態に 1 と 2 が入る', JSON.stringify(S('getSailingSaveState().visitedPorts')) === '[1,2]');
check('停泊港の初期値は拠点の島 (0)', S('getSailingSaveState().shipDock') === 0);
// --- 2026/12/09: 初回出航の案内 (departedOnce) ---
S('restoreSailingSaveState({ visitedPorts: [1, 2] })');
check('出航済み: 船でしか付けられない発見記録がある旧セーブは出航済みになる',
  S('getSailingSaveState().departedOnce') === true, JSON.stringify(S('getSailingSaveState()')));
S('restoreSailingSaveState({})');
check('出航済み: 何も記録のないセーブは未出航 (案内が出る)', S('getSailingSaveState().departedOnce') === false);
S('restoreSailingSaveState({ departedOnce: true })');
check('出航済み: 明示フラグが復元される', S('getSailingSaveState().departedOnce') === true);
S('restoreSailingSaveState({ shipDock: 2, visitedPorts: [1, 2] })');
check('出航済み: 停泊港が拠点でない旧セーブも出航済みになる', S('getSailingSaveState().departedOnce') === true);

// --- 2026/12/07: 船の停泊港の保存/復元 ---
S('restoreSailingSaveState({ shipDock: 8 })');
check('未発見の港が停泊港のセーブは拠点の島へ戻る', S('getSailingSaveState().shipDock') === 0);
S('markSailPortVisited(8)');
stagesStub.forEach(s => { if (s.no === 7) s.unlocked = true; }); // 第3海域を開く
S('restoreSailingSaveState({ visitedPorts: [8], shipDock: 8 })');
check('発見済みで海域が開いている港は停泊港として復元される', S('getSailingSaveState().shipDock') === 8);
S('restoreSailingSaveState({ shipDock: 12345 })');
check('壊れた停泊港の値は拠点の島へ戻る', S('getSailingSaveState().shipDock') === 0);

// --- 保存/復元の堅牢性 (旧セーブ・壊れた値) ---
S('restoreSailingSaveState(undefined)');
check('restore(undefined) で落ちない', true);
S('restoreSailingSaveState({ visitedPorts: [99, 12345, "x", 2] })');
// 2026/12/07 オアシス削除: 旧セーブの 99 も不正な港番号として捨てられる
check('不正な港番号は捨てられる (旧セーブの99含む)', JSON.stringify(S('getSailingSaveState().visitedPorts')) === '[1,2]', JSON.stringify(S('getSailingSaveState()')));

// --- 補完: ステージ2クリア済み・イベント庭園の進行 ---
clearedSet = new Set([1, 2]);
S('restoreSailingSaveState({})');
check('補完: ステージ2クリア済みなら発見済み', S('isSailPortVisited(2)') === true);
garden.state = { piratesDefeated: 2, bossCleared: false };
S('restoreSailingSaveState({})');
// 2026/12/07 オアシス削除: 旧イベント庭園の記録があっても 99 は発見済みにならない
check('補完: 旧イベント庭園の記録があってもオアシス(99)は発見済みにならない', S('isSailPortVisited(99)') === false);
garden.state = null;

// --- フラグOFFで完全に従来挙動 ---
vm.runInContext('window.FEATURE_FLAGS.sailing = false', sailCtx);
check('フラグOFF: 解放されない', S('isSailingUnlocked()') === false);
check('フラグOFF: 発見ブロックが一切効かない', S('isSailDiscoveryBlocked(2)') === false && S('isSailDiscoveryBlocked(99)') === false);
vm.runInContext('window.FEATURE_FLAGS.sailing = true', sailCtx);

/* ================= Phase 2: 全海域・配置・例外・ギミック ================= */
// --- 配置の網羅: 海に置くのは 1〜9・11〜16。10 と 17 は置かない (99は2026/12/07削除) ---
const portNos = S('SAIL_PORT_NOS');
check('Phase 2: 海に置くステージは 1-9,11-16 の15港', JSON.stringify(portNos) === '[1,2,3,4,5,6,7,8,9,11,12,13,14,15,16]', JSON.stringify(portNos));
check('Phase 2: ステージ10 (試練の祭壇) と 17 (最終決戦の間) は海に無い', !portNos.includes(10) && !portNos.includes(17));
// --- 海域への所属 ---
const areaOf = (no) => S(`sailPortByStage(${no}).areaId`);
check('Phase 2: ステージ3〜6は第2海域', [3, 4, 5, 6].every(no => areaOf(no) === 2));
check('Phase 2: ステージ7・8・9・11は第3海域', [7, 8, 9, 11].every(no => areaOf(no) === 3));
check('Phase 2: ステージ12〜16は第4海域', [12, 13, 14, 15, 16].every(no => areaOf(no) === 4));
check('Phase 2: ステージ1・2は第1海域', [1, 2].every(no => areaOf(no) === 1));
// --- 例外の形: 9は尖塔、11は伏せ ---
check('Phase 2: ステージ9は尖塔 (spire)', S('sailPortByStage(9).kind') === 'spire');
check('Phase 2: ステージ11は伏せ (hidden)', S('sailPortByStage(11).kind') === 'hidden');
// --- 全港が所属海域の円の中にある ---
const portsInArea = S('SAIL_PORTS.every(p => { const a = sailAreaById(p.areaId); return Math.hypot(p.x - a.cx, p.z - a.cz) + p.landRadius < a.radius; })');
check('Phase 2: 全港が所属海域の範囲内に収まる', portsInArea === true);
// --- 接岸点は海域の中心側 ---
const dock3 = S('sailDockPoint(sailPortByStage(3))');
const port3 = S('sailPortByStage(3)');
check('Phase 2: 接岸点は海域中心の側にある (第2海域)', Math.hypot(dock3.x - 1000, dock3.z) < Math.hypot(port3.x - 1000, port3.z));

// --- 海域の開閉 (連動ステージの解放に連動) ---
stagesStub.forEach(s => { s.unlocked = false; });
check('Phase 2: 第1海域は最初から開いている', S('sailIsAreaOpen(sailAreaById(1))') === true);
check('Phase 2: 第2海域はステージ3未解放では閉じている', S('sailIsAreaOpen(sailAreaById(2))') === false);
stagesStub.find(s => s.no === 3).unlocked = true;
check('Phase 2: ステージ3解放で第2海域が開く', S('sailIsAreaOpen(sailAreaById(2))') === true);
check('Phase 2: 第3海域はステージ7解放まで閉じている', S('sailIsAreaOpen(sailAreaById(3))') === false);
check('Phase 2: 第4海域はステージ12解放まで閉じている', S('sailIsAreaOpen(sailAreaById(4))') === false);
vm.runInContext('window.FEATURE_FLAGS.sailing = false', sailCtx);
check('Phase 2: フラグOFFでは海域も開かない', S('sailIsAreaOpen(sailAreaById(2))') === false);
vm.runInContext('window.FEATURE_FLAGS.sailing = true', sailCtx);

// --- ゲート: 隣り合う海域を往復でつなぎ、出現位置は遷移先の内側 ---
const gates = S('SAIL_GATES');
check('Phase 2: ゲートは6つ (3接続×往復)', gates.length === 6);
check('Phase 2: ゲートは隣の海域同士をつなぐ', gates.every(g => Math.abs(g.toAreaId - g.areaId) === 1));
const spawnOk = S('SAIL_GATES.every(g => { const a = sailAreaById(g.toAreaId); return Math.hypot(g.spawnX - a.cx, g.spawnZ - a.cz) < a.radius - 10; })');
check('Phase 2: ゲートの出現位置は遷移先海域の内側', spawnOk === true);
const spawnNotOnGate = S('SAIL_GATES.every(g => SAIL_GATES.filter(o => o.areaId === g.toAreaId).every(o => Math.hypot(g.spawnX - o.x, g.spawnZ - o.z) > 5.5))');
check('Phase 2: 出現位置は遷移先ゲートの判定範囲外 (即再遷移しない)', spawnNotOnGate === true);

// --- 海域クランプ ---
const clampedA2 = S('sailClampToArea(1000 + 999, 0, sailAreaById(2))');
check('Phase 2: sailClampToArea は海域中心の円に収める', near(Math.hypot(clampedA2[0] - 1000, clampedA2[1]), 365, 0.001));

// --- 渦潮ブースト (2026/12/10: 海流の置き換え) ---
check('渦潮は海域ごとに3個ずつ', [1, 2, 3, 4].every(id => S(`SAIL_WHIRLPOOLS.filter(w => w.areaId === ${id}).length`) === 3));
check('渦潮: 中心では渦に入っている', S('sailWhirlpoolAt(-73, -90, 1, SAIL_WHIRLPOOLS)?.id') === 'w1a');
check('渦潮: 半径の外では入っていない', S('sailWhirlpoolAt(-73 + 10, -90, 1, SAIL_WHIRLPOOLS)') === null);
check('渦潮: 他海域の渦は効かない', S('sailWhirlpoolAt(-73, -90, 2, SAIL_WHIRLPOOLS)') === null);
{
  // 入る→発動(3秒×1.6)→離れる→8秒クールダウン→再入場では発動しない→明けたら発動
  const seq = S(`(() => {
    let st = sailWhirlpoolInitialState();
    const at = (x, z, now) => { const r = sailWhirlpoolStep(st, x, z, 1, now, SAIL_WHIRLPOOLS); st = r.state; return r.triggered; };
    const out = [];
    out.push(at(0, 0, 0));              // 渦の外
    out.push(at(-73, -90, 1));          // 入る → 発動
    out.push(sailWhirlpoolBoostMult(st, 1));
    out.push(sailWhirlpoolBoostMult(st, 3.9));
    out.push(sailWhirlpoolBoostMult(st, 4.1)); // 3秒経過 → 終了
    out.push(at(-73, -90, 5));          // 中に居座っても再発動しない
    out.push(at(0, 0, 6));              // 離れる → クールダウン開始 (〜14秒)
    out.push(at(-73, -90, 10));         // クールダウン中 → 発動しない
    out.push(at(0, 0, 11));             // 離れる → クールダウン再開 (〜19秒)
    out.push(at(-73, -90, 20));         // 明けた → 発動
    return out;
  })()`);
  check('渦潮: 入ると発動し3秒だけ1.6倍、居座りでは再発動しない',
    seq[0] === null && seq[1] === 'w1a' && seq[2] === 1.6 && seq[3] === 1.6 && seq[4] === 1 && seq[5] === null,
    JSON.stringify(seq));
  check('渦潮: 離れてから8秒は再発動せず、明けたら発動する',
    seq[6] === null && seq[7] === null && seq[8] === null && seq[9] === 'w1a', JSON.stringify(seq));
}
{
  // 渦の配置検証: 港の接岸動線・ゲート・出現位置・拠点・岩・お宝・巨大生物・魚影・漂流物・敵船と重ならない
  const whirls = JSON.parse(S('JSON.stringify(SAIL_WHIRLPOOLS)'));
  const ports = JSON.parse(S('JSON.stringify(SAIL_PORTS)'));
  const gates = JSON.parse(S('JSON.stringify(SAIL_GATES)'));
  const rocks = JSON.parse(S('JSON.stringify(SAIL_ROCKS)'));
  const treasures = JSON.parse(S('JSON.stringify(SAIL_TREASURES)'));
  const giants = JSON.parse(S('JSON.stringify(SAIL_GIANTS)'));
  const fish = JSON.parse(S('JSON.stringify(SAIL_FISH_SPOTS)'));
  const drifts = JSON.parse(S('JSON.stringify(SAIL_DRIFT_SPOTS)'));
  const ships = JSON.parse(S('JSON.stringify(SAIL_ENEMY_SHIPS)'));
  const home = JSON.parse(S('JSON.stringify(SAIL_HOME_DOCK)'));
  const WR = S('SAIL_WHIRLPOOL_RADIUS');
  const dist = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
  const bad = [];
  for (const w of whirls) {
    const tag = `渦${w.id}(${w.x},${w.z})`;
    for (const p of ports.filter((q) => q.areaId === w.areaId)) {
      if (!(dist(w.x, w.z, p.x, p.z) > p.landRadius + WR + 10)) bad.push(`${tag} が港${p.stageNo}に近すぎる`);
      const dock = S(`sailDockPoint(SAIL_PORTS.find(q => q.stageNo === ${p.stageNo}))`);
      if (!(dist(w.x, w.z, dock.x, dock.z) > WR + 12)) bad.push(`${tag} が港${p.stageNo}の接岸動線に重なる`);
    }
    for (const g of gates) {
      if (g.areaId === w.areaId && !(dist(w.x, w.z, g.x, g.z) > WR + 10)) bad.push(`${tag} がゲートに近すぎる`);
      if (g.toAreaId === w.areaId && !(dist(w.x, w.z, g.spawnX, g.spawnZ) > WR + 8)) bad.push(`${tag} が出現位置に近すぎる`);
    }
    if (w.areaId === 1 && !(dist(w.x, w.z, home.x, home.z) > WR + 10)) bad.push(`${tag} が拠点の港に近すぎる`);
    for (const r of rocks.filter((q) => q.areaId === w.areaId)) {
      if (!(dist(w.x, w.z, r.x, r.z) > r.r + WR)) bad.push(`${tag} が岩(${r.x},${r.z})と重なる`);
    }
    for (const t of treasures.filter((q) => q.areaId === w.areaId)) if (!(dist(w.x, w.z, t.x, t.z) > WR + 6)) bad.push(`${tag} がお宝${t.id}に近すぎる`);
    for (const g of giants.filter((q) => q.areaId === w.areaId)) if (!(dist(w.x, w.z, g.homeX, g.homeZ) > WR + 14)) bad.push(`${tag} が巨大生物${g.id}に近すぎる`);
    for (const s of fish.filter((q) => q.areaId === w.areaId)) if (!(dist(w.x, w.z, s.x, s.z) > WR + 4)) bad.push(`${tag} が魚影に近すぎる`);
    for (const s of drifts.filter((q) => q.areaId === w.areaId)) if (!(dist(w.x, w.z, s.x, s.z) > WR + 3)) bad.push(`${tag} が漂流物に近すぎる`);
    for (const s of ships.filter((q) => q.areaId === w.areaId)) if (!(dist(w.x, w.z, s.x, s.z) > s.patrolR + WR + 4)) bad.push(`${tag} が敵船の巡回円に重なる`);
  }
  check('渦潮は港・ゲート・出現位置・岩・お宝・巨大生物・魚影・漂流物・敵船と重ならない', bad.length === 0, bad.slice(0, 8).join(' / '));
}
{
  // 岩の近道水道: 中心線を通れば当たらず、隙間幅は船の当たり半径の2.5倍以上、隙間経由が迂回より短い
  const channels = JSON.parse(S('JSON.stringify(SAIL_CHANNELS)'));
  const rocks = JSON.parse(S('JSON.stringify(SAIL_ROCKS)'));
  const BOAT_R = S('SAIL_BOAT_RADIUS');
  const dist = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
  const bad = [];
  for (const c of channels) {
    const tag = `水道(海域${c.areaId})`;
    // 中心線上の61点で岩に当たらない
    for (let i = 0; i <= 60; i++) {
      const t = i / 60, x = c.ax + (c.bx - c.ax) * t, z = c.az + (c.bz - c.az) * t;
      for (const r of rocks.filter((q) => q.areaId === c.areaId)) {
        if (!(dist(x, z, r.x, r.z) > r.r + BOAT_R)) bad.push(`${tag} 中心線が岩(${r.x},${r.z})に当たる`);
      }
    }
    // 隙間幅: 中心線から最も近い岩までの空き×2
    let minClear = Infinity;
    for (const r of rocks.filter((q) => q.areaId === c.areaId)) {
      const d = segDistPt(r.x, r.z, c.ax, c.az, c.bx, c.bz);
      if (d < 30) minClear = Math.min(minClear, d - r.r);
    }
    if (!(minClear * 2 >= BOAT_R * 2.5)) bad.push(`${tag} 隙間が狭すぎる (空き${(minClear * 2).toFixed(2)})`);
    // 近道: 隙間経由 < 迂回
    const via = dist(c.fromX, c.fromZ, c.gapX, c.gapZ) + dist(c.gapX, c.gapZ, c.toX, c.toZ);
    const around = dist(c.fromX, c.fromZ, c.detourX, c.detourZ) + dist(c.detourX, c.detourZ, c.toX, c.toZ);
    if (!(via < around)) bad.push(`${tag} 近道になっていない (経由${via.toFixed(1)} >= 迂回${around.toFixed(1)})`);
  }
  check('岩の近道水道は中心線を通れば当たらず、隙間幅と近道が成立する (全4海域)', channels.length === 4 && bad.length === 0, bad.slice(0, 8).join(' / '));
}
check('渦潮の配線がある (最高速への倍率・水しぶき・海図マーカー)',
  sailing.includes('sailWhirlpoolStep(sailWhirlpoolState') && sailing.includes('spawnFishingSplash') && sailing.includes("kind: 'whirlpool'"));
check('海流の配線は残っていない', !sailing.includes('sailCurrentPushAt') && !sailing.includes('SAIL_CURRENTS'));

// --- 渦潮ブーストの演出 (2026/12/10 実機指摘: スピード感が足りない) ---
{
  const fxAfter = (boosting, seconds) => {
    let fx = 0;
    const dt = 1 / 60;
    for (let t = 0; t < seconds; t += dt) fx = S(`sailBoostFxStep(${fx}, ${boosting}, ${dt})`);
    return fx;
  };
  check('ブースト演出: 開始から0.6秒でほぼ最大になる', fxAfter(true, 0.6) > 0.9, String(fxAfter(true, 0.6)));
  check('ブースト演出: ブーストしなければ0のまま', fxAfter(false, 2) === 0);
  let fx = fxAfter(true, 1);
  const dt = 1 / 60;
  for (let t = 0; t < 2; t += dt) fx = S(`sailBoostFxStep(${fx}, false, ${dt})`);
  check('ブースト演出: 終了後2秒でほぼ消える (滑らかに戻る)', fx < 0.05, String(fx));
  check('ブーストFOV: 強さ0では従来FOVと完全一致', S('sailBoostFov(55, 0)') === 55 && S('sailBoostFov(60, 0)') === 60);
  check('ブーストFOV: 強さ1で+7度', S('sailBoostFov(55, 1)') === 62 && S('sailBoostFov(60, 1)') === 67);
  check('ブースト航跡: 強さ0では常に0 (通常航行は無航跡のまま)',
    S('sailBoostWakeFade(0.5, 10, 0)') === 0 && S('sailBoostWakeFade(0, 10, 0)') === 0);
  check('ブースト航跡: 強さ1では従来の航跡の濃さになる',
    Math.abs(S('sailBoostWakeFade(0.5, 10, 1)') - S('sailWakeFade(0.5, 10)')) < 1e-9);
  check('ブーストの数値は不変 (最高速×1.6・3秒・クールダウン8秒)',
    sailing.includes('const SAIL_WHIRLPOOL_BOOST_MULT = 1.6;')
    && sailing.includes('const SAIL_WHIRLPOOL_BOOST_SEC = 3;')
    && sailing.includes('const SAIL_WHIRLPOOL_COOLDOWN_SEC = 8;'));
  check('航跡はブースト中だけ出す配線 (強さが無い間は隠す)',
    /function sailUpdateWake[\s\S]{0,600}const fx = sailBoostFx;[\s\S]{0,300}if \(fx <= 0\.02\)/.test(sailing));
  check('FOVは sailCameraFrame の外で足す (ズーム仕様の純関数は不変)',
    sailing.includes('fov: wide ? SAIL_CAM_WIDE_FOV : SAIL_CAM_BASE_FOV,')
    && sailing.includes('sailBoostFov(camFrame.fov, sailBoostFx)'));
  check('船の振動は設定「ゆれ」の倍率に連動する',
    /boostPitch[\s\S]{0,200}getScreenShakeScale/.test(sailing) || sailing.includes('boostShakeScale'));
  const indexHtml = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
  const styleCss = require('fs').readFileSync(require('path').join(__dirname, '..', 'css', 'style.css'), 'utf8');
  check('スピードラインの表示要素と見た目がある (画面端だけ・操作を邪魔しない)',
    indexHtml.includes('id="sailing-speed-lines"')
    && /#sailing-speed-lines \{[^}]*pointer-events: none/.test(styleCss)
    && styleCss.includes('repeating-conic-gradient'));
  check('水しぶきは再利用プール (36粒) で軽量',
    sailing.includes('const N = 36;') && sailing.includes('sailUpdateBoostSpray'));
}

// --- 上陸確認の範囲 (2026/12/10 実機指摘: あと1mまで出なかった) ---
{
  const ports = JSON.parse(S('JSON.stringify(SAIL_PORTS)'));
  const treasures = JSON.parse(S('JSON.stringify(SAIL_TREASURES)'));
  const fish = JSON.parse(S('JSON.stringify(SAIL_FISH_SPOTS)'));
  const gates = JSON.parse(S('JSON.stringify(SAIL_GATES)'));
  const home = JSON.parse(S('JSON.stringify(SAIL_HOME_DOCK)'));
  const R = 13; // SAIL_PROMPT_RADIUS (岸からの距離)
  const dist = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
  check('上陸確認の半径は13 (岸からの距離)', sailing.includes('const SAIL_PROMPT_RADIUS = 13;'));
  // 2026/12/10 変更(実機指摘): 判定は sailPromptEvaluate へ寄せた。岸からの距離で判定する形は同じ
  check('上陸確認は岸からの距離で判定する (桟橋の点ではない)',
    /const shoreDist = Math\.hypot\(bx - port\.x, bz - port\.z\) - port\.landRadius;/.test(sailing)
    && /if \(shoreDist <= SAIL_PROMPT_RADIUS\) presentKeys\.push\(sailPromptKeyFor\(port\)\);/.test(sailing)
    && sailing.includes('function sailPromptEvaluate('));
  check('出航直後は出航した港の上陸確認を出さない (離れれば通常どおり)',
    /if \(departurePort\) sailDeclinedKey = sailPromptKeyFor\(departurePort\);/.test(sailing));
  let overlap = [];
  for (let i = 0; i < ports.length; i++) {
    for (let j = i + 1; j < ports.length; j++) {
      const a = ports[i], b = ports[j];
      if (dist(a.x, a.z, b.x, b.z) <= a.landRadius + b.landRadius + 2 * R) overlap.push(`港${a.stageNo}-${b.stageNo}`);
    }
  }
  check('港同士の上陸確認範囲は重ならない', overlap.length === 0, overlap.join(' / '));
  const treasureClash = treasures.filter(t => ports.some(p =>
    p.areaId === t.areaId && dist(t.x, t.z, p.x, p.z) <= p.landRadius + R + 13));
  check('お宝の引き上げ確認 (半径13) が上陸確認に食われない', treasureClash.length === 0,
    treasureClash.map(t => t.id).join(' / '));
  const fishClash = fish.filter(f => ports.some(p =>
    p.areaId === f.areaId && dist(f.x, f.z, p.x, p.z) <= p.landRadius + R + 4.2));
  check('魚影の誘い (半径4.2) が上陸確認範囲と重ならない', fishClash.length === 0,
    fishClash.map(f => `${f.x},${f.z}`).join(' / '));
  const gateClash = gates.filter(g => ports.some(p =>
    p.areaId === g.areaId && dist(g.x, g.z, p.x, p.z) <= p.landRadius + R + 5.5));
  check('ゲートの判定 (半径5.5) が上陸確認範囲と重ならない', gateClash.length === 0,
    gateClash.map(g => `${g.x},${g.z}`).join(' / '));
  const homeClash = ports.filter(p => p.areaId === 1 && dist(home.x, home.z, p.x, p.z) <= p.landRadius + R + R);
  check('拠点の帰港確認と港の上陸確認が重ならない', homeClash.length === 0,
    homeClash.map(p => p.stageNo).join(' / '));
  const minPortGap = Math.min(...ports.flatMap((a, i) => ports.slice(i + 1)
    .map(b => dist(a.x, a.z, b.x, b.z) - a.landRadius - b.landRadius)));
  check('港同士の岸の最小間隔は確認範囲2つ分より広い', minPortGap > 2 * R, `最小間隔=${minPortGap.toFixed(1)}`);
}

// --- 漂流物の報酬: 種類の境界と量の範囲 ---
check('Phase 2: 漂流物 r1<0.5 はコイン30〜60', (() => { const r = S('sailRollDriftReward(0.49, 0.5)'); return r.kind === 'coins' && r.amount >= 30 && r.amount <= 60; })());
check('Phase 2: 漂流物 0.5<=r1<0.8 はえさ+3', (() => { const r = S('sailRollDriftReward(0.5, 0)'); return r.kind === 'bait' && r.amount === 3; })());
check('Phase 2: 漂流物 r1>=0.8 はあたりコイン90〜120', (() => { const r = S('sailRollDriftReward(0.8, 0.99)'); return r.kind === 'jackpot' && r.amount >= 90 && r.amount <= 120; })());
// --- 漂流物の再出現位置: 島・岩礁に重ならない ---
const respawn = S('sailPickDriftRespawn(sailAreaById(2), () => 0.42)');
const respawnFree = S(`SAIL_PORTS.every(p => p.areaId !== 2 || Math.hypot(${respawn.x} - p.x, ${respawn.z} - p.z) >= p.landRadius + 7)`);
check('Phase 2: 漂流物の再出現位置は島に重ならない', respawnFree === true, JSON.stringify(respawn));

// --- 魚影スポットと漂流物は海域ごとに3つずつ ---
check('Phase 2: 魚影スポットは全海域に3つずつ', [1, 2, 3, 4].every(id => S(`SAIL_FISH_SPOTS.filter(s => s.areaId === ${id}).length`) === 3));
check('Phase 2: 漂流物は全海域に3つずつ', [1, 2, 3, 4].every(id => S(`SAIL_DRIFT_SPOTS.filter(s => s.areaId === ${id}).length`) === 3));

// --- 発見ゲートと補完の拡張 ---
clearedSet = new Set([1, 5, 13]);
S('restoreSailingSaveState({})');
check('Phase 2: 補完は全海域のクリア済み島に効く (5・13も発見済み)', S('isSailPortVisited(5)') === true && S('isSailPortVisited(13)') === true);
check('Phase 2: 未発見のステージ16はブロックされる', S('isSailDiscoveryBlocked(16)') === true);
check('Phase 2: ステージ11は未発見では島影が見えない', S('sailIsStage11Visible()') === false);
S('markSailPortVisited(11)');
check('Phase 2: ステージ11は発見すると島影が見える', S('sailIsStage11Visible()') === true);
clearedSet = new Set([1]);

/* ================= Phase 0.5: 入場時処理の等価性 ================= */
const calls = { consume: [], poison: 0, tick: 0, toast: 0 };
let emergencyResult = false;
const entryCtx = runBundle([
  'const STAMINA_COST_STAGE = 1;',
  'let corridorUsedForStage = { 5: true };',
  extractFunction(stage, 'prepareStageEntryDeparture'),
  extractFunction(stage, 'commitStageEntryDeparture'),
].join('\n'), {
  window: {},
  stamina: 3,
  showToast: () => { calls.toast++; },
  SFX: { error() {}, success() {} },
  startStomachEmptyGuidance: () => emergencyResult,
  getStomachDepletedHelpMessage: () => 'help',
  tickAllFreshness: () => { calls.tick++; },
  consumeStamina: (n) => { calls.consume.push(n); },
  onDepartForFoodPoison: () => { calls.poison++; },
});
const E = (expr) => vm.runInContext(expr, entryCtx);

entryCtx.stamina = 3; calls.consume = []; calls.poison = 0; calls.tick = 0;
check('prepare: スタミナありなら入場可', E('prepareStageEntryDeparture()') === true);
check('prepare: 鮮度tickは1回だけ走る', calls.tick === 1);
check('prepare: スタミナはまだ消費しない (消費は commit)', calls.consume.length === 0);
E('commitStageEntryDeparture({ kind: "main", stageNo: 5 })');
check('commit(メイン): スタミナを STAMINA_COST_STAGE 消費', calls.consume.length === 1 && calls.consume[0] === 1);
check('commit(メイン): 食中毒チェックが走る', calls.poison === 1);
check('commit(メイン): 回廊リセットされる', E('corridorUsedForStage[5]') === false);

E('corridorUsedForStage[5] = true');
E('commitStageEntryDeparture({ kind: "event", stageNo: null })');
check('commit(イベント): 回廊はリセットされない', E('corridorUsedForStage[5]') === true);
check('commit(イベント): スタミナ消費と食中毒は走る', calls.consume.length === 2 && calls.poison === 2);

entryCtx.stamina = 0; emergencyResult = true; calls.consume = [];
check('prepare: スタミナ0+胃袋案内が始まったら入場不可', E('prepareStageEntryDeparture()') === false);
check('prepare: 入場不可のとき commit 相当の消費は起きていない', calls.consume.length === 0);
emergencyResult = false; calls.toast = 0;
check('prepare: スタミナ0+案内なしでも入場不可+案内', E('prepareStageEntryDeparture()') === false && calls.toast === 1);

/* ================= 配線の静的チェック ================= */
const handlerStart = stage.indexOf("btnDepart.addEventListener('click'");
const handler = stage.slice(handlerStart, handlerStart + 6000);
check('出発ハンドラが prepare を呼ぶ', handler.includes('prepareStageEntryDeparture()'));
check('出発ハンドラが commit を呼ぶ', handler.includes('commitStageEntryDeparture('));
check('prepare は commit より前に呼ばれる', handler.indexOf('prepareStageEntryDeparture()') < handler.indexOf('commitStageEntryDeparture('));
check('出発ハンドラに発見ゲートがある', handler.includes('isSailDiscoveryBlocked'));
check('consumeStamina の直接呼び出しは commit 内の1か所だけ', (stage.match(/consumeStamina\(STAMINA_COST_STAGE\)/g) || []).length === 1);
check('onDepartForFoodPoison の呼び出しは commit 内の1か所だけ', (stage.match(/onDepartForFoodPoison\(\)/g) || []).length === 1);
const cutscene = stage.slice(stage.indexOf('function playDepartureCutscene'), stage.indexOf('function playDepartureCutscene') + 7000);
check('食事消費 (consumeActiveMeal) はカットシーン到着側に残っている', cutscene.includes('window.consumeActiveMeal()'));
check('updateIslandPlayer が海モードへ委譲する', stage.includes('isSailingActive') && stage.includes('updateSailing(dt)'));
check('ムキムキマンの航行案内 (sailingIntroSeen) がある', stage.includes("showDialogueOnce('sailingIntroSeen'"));
check('出航ボタンがステージ選択で表示更新される', stage.includes('refreshSailDepartButton'));
check('FEATURE_FLAGS に sailing がある', /sailing:\s*true/.test(config));
check('save.ts に sailing の型・保存・復元がある',
  // 2026/12/06 変更(Phase 4): 型に任意項目 shipParts が増えた
  save.includes('sailing?: { visitedPorts: number[];') &&
  save.includes('getSailingSaveState') && save.includes('restoreSailingSaveState'));
check('sailing.ts が window に保存/復元を公開する',
  sailing.includes('getSailingSaveState = getSailingSaveState') &&
  sailing.includes('restoreSailingSaveState = restoreSailingSaveState'));
check('航行中フラグは保存対象に含まれない (getSailingSaveState は visitedPorts・shipDock 等のみ)',
  /function getSailingSaveState\(\)[^{]*\{[^}]*visitedPorts/.test(sailing));
check('船は islandScene.attach で海へ出す (成長段階ごと運ぶ)',
  sailing.includes('islandScene.attach(boat)'));
check('帰港で船を islandPort へ戻す', sailing.includes('islandPort.add(boat)'));
check('上陸の入場も prepare/commit を使う',
  sailing.includes('prepareStageEntryDeparture') && sailing.includes('commitStageEntryDeparture'));
check('出航直後に帰港確認が出ない (sailHomeArmed で港を離れるまで無効)',
  sailing.includes('sailHomeArmed = false') && sailing.includes('sailHomeArmed = true'));
check('上陸では食事消費も入場側で確定する', sailing.includes('consumeActiveMeal()'));
check('Phase 2: 海域遷移 (sailTravelThroughGate) がある', sailing.includes('function sailTravelThroughGate'));
check('Phase 2: 海上釣りが共通部品 (リング・レシピ解放) を使う', sailing.includes('openFishingRingUI') && sailing.includes('addCaughtFishToStock(caught, true)') && fishing.includes('queueFishRecipeNotice'));
check('Phase 2: 海上釣りの抽選は場所分岐 (pickSeaFishCatch)', sailing.includes('pickSeaFishCatch') && fishing.includes('function pickSeaFishCatch') && fishing.includes('SEA_FISH_WEIGHTS'));
check('Phase 2: 海上釣りは桟橋の抽選 (pickFishCatch) を書き換えていない', fishing.includes('function pickFishCatch(rodTier: number)'));
check('Phase 2: 漂流物の拾得がある', sailing.includes('function sailPickupDrift') && sailing.includes('sailRollDriftReward'));
check('Phase 2: ステージ11は発見連動で表示を切り替える', sailing.includes('sailRefreshHiddenIsland') && sailing.includes('sailStage11Revealed'));
check('Phase 2: 海域ごとにグループを分けて表示を絞る', sailing.includes('sailApplyAreaVisibility') && sailing.includes('buildSailAreaGroup'));
check('巨大生物: 海域ごとに1種いて戦闘にならない寄り道になっている',
  sailing.includes("id: 'whale'") && sailing.includes("id: 'jelly'") &&
  sailing.includes("id: 'turtle'") && sailing.includes("id: 'shadow'") &&
  sailing.includes('sailUpdateGiants(stepDt, now, blocked || fishingLock)') && sailing.includes('const stepDt = blocked ? 0 : dt;') &&
  sailing.includes('甲羅の島に 上陸しますか') && sailing.includes('影を まいた'));
check('巨大生物: クラゲは傘のふち・触手・波紋・発光の脈動で見分けられる',
  sailing.includes('bellMats') && sailing.includes('TorusGeometry') && sailing.includes('RingGeometry')
  && sailing.includes('glowLight') && sailing.includes('発光の脈動'));
check('巨大生物: 影の追跡速度は通常航行より速くダッシュより遅い',
  sailing.includes('SAIL_SHADOW_CHASE_SPEED = 12.5'));
check('main.ts の読み込み順に sailing がある', main.includes("'js/island-stage.ts', 'js/sailing.ts'"));
check('index.html に出航ボタンと航行HUDがある',
  indexHtml.includes('id="btn-sail-depart"') && indexHtml.includes('id="sailing-hud"') && indexHtml.includes('id="btn-sail-return"'));

/* ================= 仕上げ: 航行カメラ・主人公非表示・未発見表示 ================= */
// --- 主人公: 航行中は隠し、終了時に元の表示へ戻す ---
const startSailingSrc = sailing.slice(sailing.indexOf('function startSailing('), sailing.indexOf('function endSailingMode'));
check('仕上げ: 出航時に主人公を隠す (元の表示状態を控える)',
  startSailingSrc.includes('sailSavedHeroVisible = islandPlayer.visible !== false')
  && startSailingSrc.includes('islandPlayer.visible = false'));
const endSailingSrc = sailing.slice(sailing.indexOf('function endSailingMode'), sailing.indexOf('function sailReturnToPort'));
check('仕上げ: 帰港・上陸で主人公の表示を元に戻す',
  endSailingSrc.includes('islandPlayer.visible = sailSavedHeroVisible'));
const updateSailingSrc = sailing.slice(sailing.indexOf('function updateSailing('), sailing.indexOf('function sailUpdateHudLabel'));
check('仕上げ: 航行中は主人公を甲板へ追随配置しない',
  !updateSailingSrc.includes('islandPlayer.position.set(boat.position'));
// --- カメラ: 船のすぐ後ろの追尾カメラ (スライムもりもり3をお手本に近づけた) ---
check('仕上げ: 航行カメラが船のすぐ後ろに近づいた (距離6.0・高さ3.0、船1.2倍に合わせて微調整)',
  sailing.includes('const SAIL_CAM_DIST = 6.0;') && sailing.includes('const SAIL_CAM_HEIGHT = 3.0;'));
check('仕上げ: 注視点は船越しの前方で、広いFOVで見通しを確保する',
  sailing.includes('const SAIL_CAM_LOOK_AHEAD = 4.5;') && sailing.includes('const SAIL_CAM_BASE_FOV = 55;')
  && updateSailingSrc.includes('sailCameraFrame('));

// --- ステージ選択: 未発見は「？？？」、発見後は従来表示 ---
const gridSrc = stage.slice(stage.indexOf('function renderStageSelectGrid'), stage.indexOf('function getStageUnlockHint'));
check('仕上げ: 一覧は未発見ステージを出さない (2026/12/08: 数が漏れるため非表示)',
  gridSrc.includes('discoveryBlocked') && gridSrc.includes('if (discoveryBlocked) return;'));
const selectSrc = stage.slice(stage.indexOf('function selectStage('), stage.indexOf('// ポップアップを閉じる'));
check('仕上げ: 詳細は冒頭で発見ゲートを判定する',
  selectSrc.includes('const sailDiscoveryBlocked = st.unlocked'));
check('仕上げ: 詳細タイトルは未発見の間「？？？」になる',
  selectSrc.includes('sailDiscoveryBlocked ? `${st.no}. ？？？`'));
check('仕上げ: 敵リストは未発見の間出ない',
  selectSrc.includes('st.unlocked && !sailDiscoveryBlocked && uniqueIndices.length'));
check('仕上げ: ジオラマと背景画像は未発見の間生成・表示しない',
  selectSrc.includes('!sailDiscoveryBlocked ? getStagePreviewDioramaUrl(st.no) : null')
  && selectSrc.includes('!sailDiscoveryBlocked && typeof STAGE_BG_IMAGES'));
check('仕上げ: マップ名・推奨Lv・注意・食材ヒントも未発見の間伏せる',
  selectSrc.includes("sailDiscoveryBlocked ? '？？？'")
  && selectSrc.includes('!sailDiscoveryBlocked && typeof getStageLevelInfo')
  && selectSrc.includes('st.unlocked && !sailDiscoveryBlocked ? getStageCaution')
  // 2026/12/10 変更: 食材ヒント(雰囲気文)は廃止し、メインステージでは発見情報欄自体を出さない
  && selectSrc.includes("discoveryEl.style.display = 'none'"));
check('仕上げ: 説明文は未発見の間テーマ文を出さず案内だけにする',
  selectSrc.includes("'⛵ まだ見つけていない島。港から船で出航して、探しに行こう。'")
  && !selectSrc.includes('st.desc + (sailDiscoveryBlocked'));
// 発見の前後で表示が切り替わることは、ゲート関数の VM テスト
// (未発見→ブロック / markSailPortVisited 後→解放) が担保する。
// フラグOFFでは isSailDiscoveryBlocked が常に false なので従来表示に戻る。


// --- 島の外観の拡大 (2026/12/08) ---
check('島の半径は15に拡大されている', S('SAIL_PORTS.filter(p => p.kind !== "spire").every(p => p.landRadius === 15)'));
check('城(spire)の半径は9に拡大されている', S('SAIL_PORTS.filter(p => p.kind === "spire").every(p => p.landRadius === 9)'));
{
  const sailingSrc = require('fs').readFileSync(require('path').join(__dirname, '..', 'js', 'sailing.ts'), 'utf8');
  check('飾りは1.7倍で載る', (sailingSrc.match(/deco\.scale\.setScalar\(1\.7\)/g) || []).length === 2);
  check('追加飾りの関数がある', sailingSrc.includes('function decorateSailIslandExtras'));
  check('追加飾りが全ステージ分ある', [1,2,3,4,5,6,7,8,11,12,13,14,15,16].every(n => new RegExp(`case ${n}: \\{`).test(sailingSrc.slice(sailingSrc.indexOf('function decorateSailIslandExtras')))));
  check('城に脇塔がある', sailingSrc.includes('脇塔2本と旗'));
  check('看板が拡大されている', sailingSrc.includes('sign.scale.setScalar(5.6)'));
  // 2026/12/10 実機指摘: 看板の文字が小さく結晶に隠れて読めなかった
  check('塔型島の看板も拡大されている', sailingSrc.includes('sign.scale.setScalar(5.4)'));
  // 2026/12/10 変更(実機指摘: 接岸時に視界を塞ぐ): 配置は sailSignPlacement で横へずらす。高さ3.3は維持
  check('看板は結晶 (高さ約4.2) より上に読める高さにある',
    (sailingSrc.match(/sign\.position\.set\(place\.x, 3\.3, place\.z\);/g) || []).length === 2
    && sailingSrc.includes('function sailSignPlacement('));
  check('看板の柱が看板の高さまで届く', sailingSrc.includes('CylinderGeometry(0.14, 0.17, 3.4, 6)'));
  const scenerySrc = require('fs').readFileSync(require('path').join(__dirname, '..', 'js', 'models-scenery.ts'), 'utf8');
  check('看板の文字テクスチャが高解像度 (512x192)', scenerySrc.includes('canvas.width = 512; canvas.height = 192;'));
  check('看板の文字に縁取りがある (遠距離でも潰れない)', scenerySrc.includes('ctx.strokeText(text, 256, 100)'));
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
