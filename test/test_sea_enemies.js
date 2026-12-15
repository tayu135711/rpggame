/*
  海の改善と敵船 (2026/12/06 追加) の回帰テスト
  - 海域ごとの敵編成 (既存種のみ・ボス級なし・レベル帯・海賊の主役化) を実コードから抜いて検証
  - 敵船の配置条件 (港・ゲート・魚影・漂流物・岩礁から離れている) と再出現位置の条件
  - 巡回位置・波の高さ・航跡の濃さの純粋関数
  - 配線の静的チェック (遭遇→通常戦闘、勝利/捕獲/逃走/全滅/リタイアのフック、
    海の戦闘背景901、seaParty分岐、敵船の沈没→再出現)
  実行方法: node test/test_sea_enemies.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const sailing = read('js/sailing.ts');
const battleScene = read('js/battle-scene.ts');
const battleUi = read('js/battle-ui.ts');
const battleCommands = read('js/battle-commands.ts');
const islandDex = read('js/island-dex.ts');
const enemyTypesSrc = read('js/models-enemy-types.ts');
const config = read('js/config.ts');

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
// 決定的な疑似乱数 (mulberry32)
function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ENEMY_TYPES を実コードから読む (build 関数への参照があるため実行はせず、
// 名前・baseHp・catchMod・uncatchable を静的に拾う)
const ENEMY_TYPES = (() => {
  const start = enemyTypesSrc.indexOf('const ENEMY_TYPES');
  const end = enemyTypesSrc.indexOf('\n];', start);
  const body = enemyTypesSrc.slice(start, end);
  const entries = [];
  const re = /\{\s*name:\s*'([^']+)'[^{}]*?baseHp:\s*(\d+)[^{}]*?\}/g;
  let m;
  while ((m = re.exec(body)) !== null) {
    const catchModM = /catchMod:\s*([0-9.]+)/.exec(m[0]);
    entries.push({
      name: m[1],
      baseHp: Number(m[2]),
      catchMod: catchModM ? Number(catchModM[1]) : undefined,
      uncatchable: /uncatchable:\s*true/.test(m[0]),
    });
  }
  return entries;
})();
check('ENEMY_TYPES を実コードから読める', ENEMY_TYPES.length >= 77, `length=${ENEMY_TYPES.length}`);
check('海賊系3種が想定の位置にある (56〜58)',
  ENEMY_TYPES[56] && ENEMY_TYPES[56].name === 'カビパン海賊'
  && ENEMY_TYPES[57] && ENEMY_TYPES[57].name === 'カビみかん砲手'
  && ENEMY_TYPES[58] && ENEMY_TYPES[58].name === 'カビハム見張り',
  [56, 57, 58].map(i => ENEMY_TYPES[i] && ENEMY_TYPES[i].name).join(','));

// 敵船まわりの純粋関数と定数を抜き出して実行する
const bundle = [
  extractConst(sailing, 'const SAIL_AREAS', '];'),
  extractConst(sailing, 'const SAIL_PORTS', '];'),
  extractConst(sailing, 'const SAIL_HOME_DOCK', '};'),
  extractConst(sailing, 'const SAIL_HUB_KEEP_OUT', ';'),
  extractConst(sailing, 'const SAIL_ROCKS', '];'),
  extractConst(sailing, 'const SAIL_GATES', '];'),
  extractConst(sailing, 'const SAIL_FISH_SPOTS', '];'),
  extractConst(sailing, 'const SAIL_DRIFT_SPOTS', '];'),
  extractFunction(sailing, 'sailAreaById'),
  extractConst(sailing, 'const SAIL_SEA_ENEMY_AREAS', '];'),
  extractConst(sailing, 'const SAIL_PIRATE_TYPE_IDX', ';'),
  extractConst(sailing, 'const SAIL_SEA_STAT_MULT', '};'),
  extractFunction(sailing, 'sailScaleSeaType'),
  extractFunction(sailing, 'sailSeaEnemyAreaDef'),
  extractConst(sailing, 'const SAIL_BIG_SHIP_LEAD_IDX', ';'),
  extractConst(sailing, 'const SAIL_BIG_SHIP_REP_STAGE', '};'),
  extractConst(sailing, 'const SAIL_BIG_SHIP_BONUS_COINS', '};'),
  extractConst(sailing, 'const SAIL_BIG_SHIP_RADIUS', ';'),
  extractConst(sailing, 'const SAIL_BIG_PRESENCE_ENTER', ';'),
  extractConst(sailing, 'const SAIL_BIG_PRESENCE_EXIT', ';'),
  extractFunction(sailing, 'sailSeaEnemyRepStage'),
  extractFunction(sailing, 'sailPickSeaParty'),
  extractFunction(sailing, 'sailBigShipPresenceTarget'),
  extractConst(sailing, 'const SAIL_ENEMY_SHIPS', '];'),
  extractConst(sailing, 'const SAIL_ENEMY_SHIP_RADIUS', ';'),
  extractConst(sailing, 'const SAIL_ENEMY_SHIP_IMMUNITY_MS', ';'),
  extractConst(sailing, 'const SAIL_ENEMY_SHIP_RESPAWN_SEC', ';'),
  extractFunction(sailing, 'sailEnemyShipSpotOk'),
  extractFunction(sailing, 'sailPickEnemyShipRespawn'),
  extractFunction(sailing, 'sailEnemyShipPatrolPos'),
  extractConst(sailing, 'const SAIL_SEA_LOOKS', '};'),
  extractFunction(sailing, 'sailWaveHeight'),
  extractFunction(sailing, 'sailWakeFade'),
  extractFunction(sailing, 'sailPresenceLook'),
].join('\n');
const ctx = runBundle(bundle, {});
const exported = vm.runInContext(`({
  SAIL_SEA_ENEMY_AREAS, SAIL_PIRATE_TYPE_IDX, SAIL_SEA_STAT_MULT, sailScaleSeaType, SAIL_ENEMY_SHIPS,
  SAIL_ENEMY_SHIP_RADIUS, SAIL_ENEMY_SHIP_IMMUNITY_MS, SAIL_ENEMY_SHIP_RESPAWN_SEC,
  SAIL_SEA_LOOKS, sailSeaEnemyAreaDef, sailPickSeaParty, sailEnemyShipSpotOk,
  sailPickEnemyShipRespawn, sailEnemyShipPatrolPos, sailWaveHeight, sailWakeFade,
  sailAreaById,
  SAIL_BIG_SHIP_LEAD_IDX, SAIL_BIG_SHIP_REP_STAGE, SAIL_BIG_SHIP_BONUS_COINS,
  SAIL_BIG_SHIP_RADIUS, SAIL_BIG_PRESENCE_ENTER, SAIL_BIG_PRESENCE_EXIT,
  sailSeaEnemyRepStage, sailBigShipPresenceTarget, sailPresenceLook,
})`, ctx);
const {
  SAIL_SEA_ENEMY_AREAS, SAIL_PIRATE_TYPE_IDX, SAIL_SEA_STAT_MULT, sailScaleSeaType, SAIL_ENEMY_SHIPS,
  SAIL_ENEMY_SHIP_RADIUS, SAIL_ENEMY_SHIP_IMMUNITY_MS, SAIL_ENEMY_SHIP_RESPAWN_SEC,
  SAIL_SEA_LOOKS, sailSeaEnemyAreaDef, sailPickSeaParty, sailEnemyShipSpotOk,
  sailPickEnemyShipRespawn, sailEnemyShipPatrolPos, sailWaveHeight, sailWakeFade,
  sailAreaById,
  SAIL_BIG_SHIP_LEAD_IDX, SAIL_BIG_SHIP_REP_STAGE, SAIL_BIG_SHIP_BONUS_COINS,
  SAIL_BIG_SHIP_RADIUS, SAIL_BIG_PRESENCE_ENTER, SAIL_BIG_PRESENCE_EXIT,
  sailSeaEnemyRepStage, sailBigShipPresenceTarget, sailPresenceLook,
} = exported;

console.log('--- 敵編成 (海域ごと) ---');
check('編成定義が4海域ぶんある', SAIL_SEA_ENEMY_AREAS.length === 4);
const BOSS_IDX = new Set([1, 9, 13, 15, 17, 23, 29, 35, 36, 37, 38, 39, 40, 41, 42, 45, 48, 51, 52, 53, 54, 59, 64, 66, 68, 73, 75]);
// 2026/12/07 オアシス削除: カビ系(56〜59)は海の敵船へ移設し、捕獲不可のまま。
// 海域3はカビ海賊(56〜58)、海域4は加えてカビカビ船長(59)が船長格でまれに出る。
// それ以外のボス級・捕獲不可種族は海域に入れない。
const MOLD_IDX = new Set([56, 57, 58, 59, 77, 78, 79]); // 2026/12/08: 船員3種(77〜79)を追加し、全海域カビ編成にした
for (const def of SAIL_SEA_ENEMY_AREAS) {
  const allIdx = [...def.leadPool, ...def.crewPool];
  check(`海域${def.areaId}: 編成の種族がすべて実在する`,
    allIdx.every(i => ENEMY_TYPES[i] && ENEMY_TYPES[i].name),
    allIdx.filter(i => !ENEMY_TYPES[i]).join(','));
  check(`海域${def.areaId}: カビ系以外のボス級・準ボス級を含まない`,
    allIdx.every(i => !BOSS_IDX.has(i) || i === 59),
    allIdx.filter(i => BOSS_IDX.has(i) && i !== 59).join(','));
  check(`海域${def.areaId}: カビ系以外の捕獲不可種族を含まない`,
    allIdx.every(i => MOLD_IDX.has(i) || (!ENEMY_TYPES[i].uncatchable && ENEMY_TYPES[i].catchMod !== 0)),
    allIdx.filter(i => !MOLD_IDX.has(i) && (ENEMY_TYPES[i].uncatchable || ENEMY_TYPES[i].catchMod === 0)).join(','));
}
check('カビカビ船長(59)は海域4の先頭候補にだけいる',
  SAIL_SEA_ENEMY_AREAS[3].leadPool.includes(59)
  && SAIL_SEA_ENEMY_AREAS.slice(0, 3).every(d => ![...d.leadPool, ...d.crewPool].includes(59)));
check('カビ系(56〜59・77〜79)は全員捕獲不可のまま',
  [56, 57, 58, 59, 77, 78, 79].every(i => ENEMY_TYPES[i].uncatchable === true));
check('全海域の編成は全員カビの船員 (2026/12/08: 船の敵は全員カビ)',
  SAIL_SEA_ENEMY_AREAS.every(d => [...d.leadPool, ...d.crewPool].every(i => MOLD_IDX.has(i))));
// 強さの帯: 海域が深いほど強い種族になる (種族の baseHp で見る)
const maxHp = (def) => Math.max(...[...def.leadPool, ...def.crewPool].map(i => ENEMY_TYPES[i].baseHp));
const minHp = (def) => Math.min(...[...def.leadPool, ...def.crewPool].map(i => ENEMY_TYPES[i].baseHp));
// 強さの帯は海域倍率(SAIL_SEA_STAT_MULT)を掛けた実効値で見る (2026/12/08)
const scaledMaxHp = (def) => Math.max(...[...def.leadPool, ...def.crewPool].map(i => sailScaleSeaType(ENEMY_TYPES[i], def.areaId).baseHp));
const scaledMinHp = (def) => Math.min(...[...def.leadPool, ...def.crewPool].map(i => sailScaleSeaType(ENEMY_TYPES[i], def.areaId).baseHp));
check('海域1は序盤帯 (倍率適用後の baseHp 110以下)', scaledMaxHp(SAIL_SEA_ENEMY_AREAS[0]) <= 110, `max=${scaledMaxHp(SAIL_SEA_ENEMY_AREAS[0])}`);
check('海域2は中盤帯 (倍率適用後の baseHp 90〜150)', scaledMinHp(SAIL_SEA_ENEMY_AREAS[1]) >= 90 && scaledMaxHp(SAIL_SEA_ENEMY_AREAS[1]) <= 150,
  `min=${scaledMinHp(SAIL_SEA_ENEMY_AREAS[1])} max=${scaledMaxHp(SAIL_SEA_ENEMY_AREAS[1])}`);
check('海域の倍率は深いほど大きい (0.55/0.78/1.0/1.18)',
  SAIL_SEA_STAT_MULT[1] === 0.55 && SAIL_SEA_STAT_MULT[2] === 0.78 && SAIL_SEA_STAT_MULT[3] === 1.0 && SAIL_SEA_STAT_MULT[4] === 1.18);
check('全海域の先頭はカビの船員',
  SAIL_SEA_ENEMY_AREAS.every(d => d.leadPool.every(i => MOLD_IDX.has(i))));
// 代表ステージのレベル帯 (既存のレベル式 1+5*(stage-1) で見る)
const levelBase = (stageNo) => 1 + 5 * (stageNo - 1);
check('代表ステージのレベル帯が海域の深さに合う (6/21/41/71)',
  SAIL_SEA_ENEMY_AREAS.map(d => levelBase(d.repStageNo)).join(',') === '6,21,41,71',
  SAIL_SEA_ENEMY_AREAS.map(d => `${d.repStageNo}:${levelBase(d.repStageNo)}`).join(','));
check('代表ステージに 1 (チュートリアル) と 13 (ゲスト参戦) を使わない',
  SAIL_SEA_ENEMY_AREAS.every(d => d.repStageNo !== 1 && d.repStageNo !== 13));
// 編成の生成: 人数と先頭の条件
for (const def of SAIL_SEA_ENEMY_AREAS) {
  const rand = mulberry(1234 + def.areaId);
  let okSize = true, okLead = true, okMembers = true;
  for (let i = 0; i < 300; i++) {
    const party = sailPickSeaParty(def.areaId, rand);
    if (party.length < 2 || party.length > 3) okSize = false;
    if (!def.leadPool.includes(party[0])) okLead = false;
    if (!party.every(idx => def.leadPool.includes(idx) || def.crewPool.includes(idx) || SAIL_PIRATE_TYPE_IDX.includes(idx))) okMembers = false;
  }
  check(`海域${def.areaId}: 編成は2〜3体`, okSize);
  check(`海域${def.areaId}: 先頭は leadPool から選ばれる`, okLead);
  check(`海域${def.areaId}: 全員が編成候補の範囲`, okMembers);
}
check('未知の海域は海域1の定義に倒れる', sailSeaEnemyAreaDef(99).areaId === 1);

console.log('--- 大きな強敵船 (2026/12/07 追加) ---');
check('大きな強敵船の中心はカビカビ船長 (idx59)',
  SAIL_BIG_SHIP_LEAD_IDX === 59 && ENEMY_TYPES[59].name === 'カビカビ船長');
check('カビカビ船長は捕獲不可の種族仕様のまま', ENEMY_TYPES[59].uncatchable === true);
for (const areaId of [3, 4]) {
  const def = sailSeaEnemyAreaDef(areaId);
  const rand = mulberry(4242 + areaId);
  let okLead = true, okSize = true, okCrew = true, okCrewCatchable = true;
  for (let i = 0; i < 300; i++) {
    const party = sailPickSeaParty(areaId, rand, true);
    if (party[0] !== SAIL_BIG_SHIP_LEAD_IDX) okLead = false;
    if (party.length !== 3) okSize = false;
    if (!party.slice(1).every(idx => def.crewPool.includes(idx) || SAIL_PIRATE_TYPE_IDX.includes(idx))) okCrew = false;
    if (!party.slice(1).every(idx => MOLD_IDX.has(idx))) okCrewCatchable = false;
  }
  check(`海域${areaId}: 大船の先頭は常にカビカビ船長`, okLead);
  check(`海域${areaId}: 大船は3体固定`, okSize);
  check(`海域${areaId}: 大船の取り巻きは海域の通常敵船の種族から`, okCrew);
  check(`海域${areaId}: 大船の取り巻きも全員カビの船員`, okCrewCatchable);
  check(`海域${areaId}: 大船の代表ステージは通常より高く帯の中 (3:7〜11 / 4:12〜16)`,
    sailSeaEnemyRepStage(areaId, true) > sailSeaEnemyRepStage(areaId, false)
    && sailSeaEnemyRepStage(areaId, true) === SAIL_BIG_SHIP_REP_STAGE[areaId]
    && (areaId === 3 ? (SAIL_BIG_SHIP_REP_STAGE[3] >= 7 && SAIL_BIG_SHIP_REP_STAGE[3] <= 11)
                     : (SAIL_BIG_SHIP_REP_STAGE[4] >= 12 && SAIL_BIG_SHIP_REP_STAGE[4] <= 16)));
  check(`海域${areaId}: 大船の追加コインがある`, SAIL_BIG_SHIP_BONUS_COINS[areaId] > 0);
}
check('通常の敵船の代表ステージは変わらない',
  [1, 2, 3, 4].every(a => sailSeaEnemyRepStage(a, false) === sailSeaEnemyAreaDef(a).repStageNo));
check('大船の接触距離は通常より広い (船が大きいぶん)',
  SAIL_BIG_SHIP_RADIUS > SAIL_ENEMY_SHIP_RADIUS && SAIL_BIG_SHIP_RADIUS <= 8);
check('気配は通常の接近警告 (32) より手前から伝わる',
  SAIL_BIG_PRESENCE_ENTER > 32 && SAIL_BIG_PRESENCE_EXIT > SAIL_BIG_PRESENCE_ENTER);
check('気配のヒステリシス (入る58未満・出る74超・間は保持)',
  sailBigShipPresenceTarget(57, false) === true
  && sailBigShipPresenceTarget(75, true) === false
  && sailBigShipPresenceTarget(65, true) === true
  && sailBigShipPresenceTarget(65, false) === false
  && sailBigShipPresenceTarget(Infinity, true) === false);
{
  const look3 = SAIL_SEA_LOOKS[3];
  const calm = sailPresenceLook(look3, 0);
  const rough = sailPresenceLook(look3, 1);
  check('気配なしでは海の見た目は変わらない', calm.waveAmp === look3.waveAmp && calm.waveSpeed === look3.waveSpeed);
  check('気配で波は高く速くなる (上限0.32)',
    rough.waveAmp > look3.waveAmp && rough.waveAmp <= 0.32 && rough.waveSpeed > look3.waveSpeed);
  check('気配の海の色は変えない (天候の視界変化とは別)',
    rough.shallow === look3.shallow && rough.deep === look3.deep);
}

console.log('--- 敵船の配置と再出現 ---');
check('敵船は通常12隻＋大きな強敵船2隻 (全14隻)',
  SAIL_ENEMY_SHIPS.length === 14
  && [1, 2].every(a => SAIL_ENEMY_SHIPS.filter(s => s.areaId === a).length === 3)
  && [3, 4].every(a => SAIL_ENEMY_SHIPS.filter(s => s.areaId === a).length === 4
    && SAIL_ENEMY_SHIPS.filter(s => s.areaId === a && s.big).length === 1));
for (const ship of SAIL_ENEMY_SHIPS) {
  check(`初期配置 (海域${ship.areaId} ${ship.x},${ship.z}) が配置条件を満たす`,
    sailEnemyShipSpotOk(ship.areaId, ship.x, ship.z));
}
check('港のすぐそばは配置不可', !sailEnemyShipSpotOk(1, -136, -99));
check('海域の外は配置不可', !sailEnemyShipSpotOk(1, 400, 0));
for (const def of SAIL_SEA_ENEMY_AREAS) {
  const area = sailAreaById(def.areaId);
  const rand = mulberry(777 + def.areaId);
  const px = area.cx + 20, pz = area.cz + 20;
  let ok = true;
  for (let i = 0; i < 200; i++) {
    const spot = sailPickEnemyShipRespawn(area, rand, px, pz, [], { x: area.cx, z: area.cz });
    if (!sailEnemyShipSpotOk(def.areaId, spot.x, spot.z)) { ok = false; break; }
    if (Math.hypot(spot.x - px, spot.z - pz) < 42) { ok = false; break; }
  }
  check(`海域${def.areaId}: 再出現位置は条件を満たしプレイヤーから離れる`, ok);
}
check('接触距離は船同士が触れる程度 (3〜6)', SAIL_ENEMY_SHIP_RADIUS >= 3 && SAIL_ENEMY_SHIP_RADIUS <= 6);
check('逃走後の猶予は10秒以上', SAIL_ENEMY_SHIP_IMMUNITY_MS >= 10000);
check('再出現までの時間は30秒以上', SAIL_ENEMY_SHIP_RESPAWN_SEC >= 30);

console.log('--- 巡回・波・航跡 ---');
{
  const def = SAIL_ENEMY_SHIPS[0];
  const [x0, z0] = sailEnemyShipPatrolPos(def, 0);
  check('巡回位置は錨から patrolR の距離', Math.abs(Math.hypot(x0 - def.x, z0 - def.z) - def.patrolR) < 1e-6);
  const [x1, z1] = sailEnemyShipPatrolPos(def, 10);
  check('巡回位置は時間で動く', Math.hypot(x1 - x0, z1 - z0) > 0.5);
  check('巡回は遅い (10秒で大きくは動かない)', Math.hypot(x1 - x0, z1 - z0) < def.patrolR * 1.2);
}
for (const areaId of [1, 2, 3, 4]) {
  const look = SAIL_SEA_LOOKS[areaId];
  let ok = true, varied = false;
  const seen = new Set();
  for (let t = 0; t < 20; t += 0.7) {
    for (let x = -100; x < 100; x += 17) {
      const h = sailWaveHeight(x, x * 0.6, t, look);
      if (Math.abs(h) > look.waveAmp + 1e-9) ok = false;
      seen.add(h.toFixed(3));
    }
  }
  varied = seen.size > 20;
  check(`海域${areaId}: 波の高さは waveAmp 以内`, ok);
  check(`海域${areaId}: 波は場所と時間で変わる (平らでない)`, varied);
}
check('航跡は生まれた直後が濃く、寿命で消える',
  sailWakeFade(0.1, 10) > 0.8 && sailWakeFade(3, 10) === 0 && sailWakeFade(1, 10) < sailWakeFade(0.1, 10));
check('止まっている船の航跡は出ない', sailWakeFade(0.1, 0) === 0);
check('波の高さは島の砂 (y0.02) を超えない (水面y-0.24+波0.23以下)',
  [1, 2, 3, 4].every(a => SAIL_SEA_LOOKS[a].waveAmp <= 0.23)
  && sailing.includes('sea.position.set(area.cx, -0.24, area.cz)'));

console.log('--- 配線の静的チェック ---');
check('敵船接触で startSeaBattle が呼ばれる', /startSeaBattle\(ship\)/.test(sailing));
check('海上戦闘は triggerEncounter 経由 (通常戦闘の入口を使う)',
  /triggerEncounter\(enemy[,)]/.test(sailing) && /isSeaEncounter: true/.test(sailing));
check('海上戦闘で島オーバーレイを隠す (戦闘描画の分岐へ寄せる)',
  /io\.style\.display = 'none'/.test(sailing));
check('島オーバーレイは黒フェード完了時 (beforeBattleStart) に隠す (演出中のマップ露出防止)',
  /beforeBattleStart: hideIslandOverlayForBattle/.test(sailing)
  && /onAbort: \(\) => sailAbortSeaBattle\(\)/.test(sailing));
check('戦闘文脈 (代表ステージ) を差し替えて戻す',
  /seaBattlePrevStageNo/.test(sailing) && /sailRestoreSeaBattleContext/.test(sailing));
check('戦闘が始まらなかった場合の保険 (見張りタイマー) がある',
  /何らかの理由で戦闘が始まらなかったら/.test(sailing));
check('buildEncounterGroup に seaParty 分岐がある',
  /seaParty/.test(battleScene) && /isSeaEncounter: true/.test(battleScene));
check('海の戦闘背景 901 が用意されている',
  /901: \{ skyTop:/.test(battleScene) && /__seaBattleBg \? 901/.test(battleScene) && /buildSeaBattleBackdrop/.test(battleScene));
check('戦闘タイトルに敵船の文言がある', /てき船が あらわれた！/.test(battleUi));
check('endBattle が onSeaBattleEnd を呼ぶ', /onSeaBattleEnd/.test(battleUi));
check('全滅時に onSeaBattleWipe が呼ばれる', /onSeaBattleWipe/.test(battleUi));
check('撃破勝利で onSeaBattleVictory(false) が呼ばれる', /onSeaBattleVictory\(false\)/.test(battleCommands));
check('捕獲勝利で onSeaBattleVictory(true) が呼ばれる', /onSeaBattleVictory\(true\)/.test(battleCommands));
check('逃走成功で onSeaBattleFlee が呼ばれる', /onSeaBattleFlee/.test(battleCommands));
check('リタイアで onSeaBattleRetire が呼ばれる', /onSeaBattleRetire/.test(islandDex));
check('勝利後は敵船が沈み、捕獲勝利では離脱する',
  /mode = 'sinking'/.test(sailing) && /mode = 'leaving'/.test(sailing));
// ループ14: 再出現期限もshipNow基準(UI凍結中は進まない、意図した変更)
check('沈んだ敵船は再出現する (respawnAt)', /respawnAt = shipNow \+ SAIL_ENEMY_SHIP_RESPAWN_SEC/.test(sailing));
check('敵船の頭上ラベル (名前とLv) がある', /sailRefreshEnemyShipLabel/.test(sailing));
check('水面は頂点カラーのグラデーション+波で動く',
  /vertexColors: true/.test(sailing) && /sailUpdateSeaVisuals/.test(sailing) && /computeVertexNormals/.test(sailing));
check('V字の航跡と泡は表示しない', sailing.includes('V字の航跡と泡は実機で不要') && sailing.includes('sailWakeMesh.visible = false'));
check('岸の泡と雲がある', /shoreFoams/.test(sailing) && /sailCloudTexture/.test(sailing));
check('敵船が近いとHUDに警告が出る', /てき船が 近い/.test(sailing));
check('海上戦闘中は帰港・ゲート通過が止まる',
  /seaBattlePending \|\| seaBattleActive\) return/.test(sailing) && /!seaBattlePending && !seaBattleActive && now >= sailGateCooldownUntil/.test(sailing));
check('敵船はセーブに残らない (保存状態に敵船が無い)',
  !/getSailingSaveState[\s\S]{0,400}EnemyShip/.test(sailing));
// 大きな強敵船と気配の演出 (2026/12/07 追加)
check('大船の船体は通常より大きく作られる',
  /buildSailEnemyShipMesh\(big = false\)/.test(sailing) && /g\.scale\.setScalar\(1\.68\)/.test(sailing));
// 2026/12/10 変更(敵船の表示名): 先頭敵の名前から海賊団風の船名へ。「でかい船・」は維持
check('大船のラベルは「でかい船」と出る', /でかい船・\$\{name\}/.test(sailing) && sailing.includes('sailEnemyShipLabelText'));
// ループ14: UI凍結中は敵船遷移を進めないためshipNow基準へ変更(意図した変更)
// ループ15: 釣り・海亀歩行中は気配セリフを出さないためholdPositionも渡す
check('気配の更新が敵船の更新から呼ばれる', /sailUpdateBigShipPresence\(dt, shipNow, bx, bz, holdPosition\)/.test(sailing));
check('気配のセリフは主人公のセリフ欄に出る',
  /sailing-hero-line/.test(sailing) && /SAIL_BIG_PRESENCE_LINE/.test(sailing)
  && /大気があれている。でかい船がいる/.test(sailing));
check('気配で波・雲・フォグ・暗転が連動する',
  /sailPresenceLook\(SAIL_SEA_LOOKS/.test(sailing) && /sailing-presence-veil/.test(sailing)
  && /presenceP/.test(sailing));
check('大船の戦闘は代表ステージを帯の上限側で始める',
  /sailSeaEnemyRepStage\(ship\.def\.areaId, !!ship\.def\.big\)/.test(sailing)
  && /isBigSeaShip: !!ship\.def\.big/.test(sailing));
check('戦闘タイトルにでかい船の文言がある', /でかい船が あらわれた！/.test(battleUi));
check('大船を沈めると追加コインがもらえる',
  /でかい船（\$\{sailEnemyShipDisplayName\(ship\.def\)\}）を しずめた！ コイン/.test(sailing) && /SAIL_BIG_SHIP_BONUS_COINS\[ship\.def\.areaId\]/.test(sailing));
check('出航・帰港で気配が初期化される',
  (sailing.match(/sailResetBigShipPresence\(\)/g) || []).length >= 2);
// 追跡行動との整合 (2026/12/07): 大船も通常の敵船と同じく追跡対象になる。
// 気配の演出は追跡開始 (発見距離28) より手前 (58) から伝わり、
// 追跡・帰還中も気配が続く。接触距離だけ大船は広い。
check('気配は追跡・帰還中も伝わる',
  /s\.mode !== 'patrol' && s\.mode !== 'chase' && s\.mode !== 'return'/.test(sailing));
check('気配は追跡開始より手前から伝わる',
  SAIL_BIG_PRESENCE_ENTER > 28);
// 既存数値が変わっていないこと (代表ステージのレベル式そのものは config 側)
check('レベル式は既存のまま (基準1・ステージごとに+5)',
  /CAPTURE_LEVEL_BASE_STAGE1\s*=\s*1;/.test(config) && /CAPTURE_LEVEL_PER_STAGE\s*=\s*5;/.test(config)
  && /CAPTURE_LEVEL_BASE_STAGE1 \+ CAPTURE_LEVEL_PER_STAGE \* \(stage - 1\)/.test(config));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
