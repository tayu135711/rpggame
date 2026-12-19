/**
 * test/test_acquisition_routes.js — 入手経路の完全性テスト (2026/12/11 新設)
 *
 * 入手経路監査 (content-audit-audit-routes.md) で見つかった死に経路・不整合の
 * 再発防止として、品目ごとに入手経路が実在することを機械的に固定する。
 *  (a) 捕獲可能種78種すべてに到達可能な入手経路が1つ以上ある
 *  (a) 捕獲可能種82種すべてに到達可能な入手経路が1つ以上ある
 *      (出現テーブル・進化の素種・合体・加入のいずれか)
 *  (b) 家具39種すべてが入手プールまたは付与トリガーに含まれる
 *      (コンプリート判定対象は黄金の図鑑台を除く38種。みはらし台は撤去済み)
 *  (c) 装備全品 (汎用45通り+名前つき65品=110品) が入手プール・固定表・店のいずれかに含まれる
 *  (d) 目玉プールの各品目について、minStage 以上の実効ステージで目玉枠を出せる
 *      金の宝箱が実在するか、代替の入手経路がある (おそろいのリボンの死に経路の再発防止)
 *  (e) お宝地図8枠すべてに入手経路がある
 * あわせて今回の修正の回帰チェック:
 *  - 衛兵ボス (カニ衛兵隊長・壱/弐/参) は初回捕獲不可・撃破記録で再戦捕獲可
 *    (板チョコ等の通常種の守り配置は巻き込まない)
 *  - やること帳の shopFurniture は節目家具の unlockStage を尊重する
 *  - 一回限り装備 (しんかいのくつ・おうごんのゲートマント・旅人の守り) は売却できない
 *  - ステージ1の代表表示は実際に出現する種だけを出す
 *  - 板チョコ (壁ミミック) は実レイアウトの全対象フロアで必ず配置される
 *    (実ゲームを読み込んで setupStage* を実行し、壁ミミックの配置を見る)
 * 実行方法: node test/test_acquisition_routes.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

/* ---------- 関数抜き出し (既存テストと同じ形) ---------- */
function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) return null;
  const paren = src.indexOf('(', start);
  let pDepth = 0, closeParen = -1;
  for (let i = paren; i < src.length; i++) {
    if (src[i] === '(') pDepth++;
    else if (src[i] === ')') { pDepth--; if (pDepth === 0) { closeParen = i; break; } }
  }
  if (closeParen < 0) return null;
  const candidates = [];
  for (let i = closeParen + 1; i < src.length && candidates.length < 5; i++) {
    if (src[i] === '{') candidates.push(i);
  }
  for (const brace of candidates) {
    const between = src.slice(closeParen + 1, brace).trim();
    if (/[:<]\s*$/.test(between)) continue;
    let depth = 0, end = -1;
    for (let i = brace; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    if (end < 0) continue;
    const slice = src.slice(start, end + 1);
    try { return transformSync('extract.ts', slice).code; } catch (e) { /* 次の候補へ */ }
  }
  return null;
}
function runExtracted(fns, sandbox) {
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fns.join('\n'), sandbox);
  return sandbox;
}

/* ---------- ソースの読み込みと表のパース ---------- */
const configSrc = read('js/config.ts');
const enemyTypesSrc = read('js/models-enemy-types.ts');
const mazeSrc = read('js/maze-generate.ts');
const battleUiSrc = read('js/battle-ui.ts');
const battleCommandsSrc = read('js/battle-commands.ts');
const shopSrc = read('js/island-shop.ts');
const todoSrc = read('js/island-todo.ts');
const decorSrc = read('js/island-decoration.ts');
const sailingSrc = read('js/sailing.ts');
const villageSrc = read('js/village-town.ts');
const islandStageSrc = read('js/island-stage.ts');
const dexSrc = read('js/island-dex.ts');
const fusionSrc = read('js/island-fusion.ts');
const shipPartsSrc = read('js/ship-parts.ts');
const coopSrc = read('js/coop-battle.ts');
const onlineSrc = read('js/online-hub.ts');
const eventStageSrc = read('js/event-stage.ts');
const infiniteSrc = read('js/infinite-island.ts');
const bossRushSrc = read('js/boss-rush.ts');
const hiddenRoomsSrc = read('js/hidden-rooms.ts');
const lateSrc = read('js/maze-stage14-16.ts');

function sliceBlock(src, startMarker, endMarker) {
  const s = src.indexOf(startMarker);
  if (s < 0) return '';
  const e = endMarker ? src.indexOf(endMarker, s) : -1;
  return e < 0 ? src.slice(s) : src.slice(s, e);
}

/* 敵種94種 */
/* 敵種98種 */
const enemyTypes = enemyTypesSrc.split(/\n\s*\{ name: '/).slice(1).map((p) => {
  const name = p.split("'")[0];
  const head = p.slice(0, 700);
  const cm = /catchMod: ([\d.]+)/.exec(head);
  return { name, uncatchable: /uncatchable: true/.test(head), catchMod: cm ? parseFloat(cm[1]) : null };
});
const idxByName = new Map(enemyTypes.map((t, i) => [t.name, i]));
const capturable = enemyTypes.map((t, i) => ({ ...t, idx: i })).filter((t) => !t.uncatchable);

/* 出現表 */
function parseStageMobPools() {
  const block = /STAGE_MOB_TYPE_IDX[^=]*=\s*\{([\s\S]*?)\n\};/.exec(configSrc)[1];
  const pools = {};
  for (const m of block.matchAll(/(\d+):\s*\[([\d,\s]+)\]/g)) {
    pools[Number(m[1])] = m[2].split(',').map((x) => x.trim()).filter(Boolean).map(Number);
  }
  return pools;
}
function parseStageBossMap() {
  const block = /STAGE_BOSS_TYPE_IDX[^=]*=\s*\{([^}]*)\}/.exec(configSrc)[1];
  const map = {};
  for (const m of block.matchAll(/(\d+):\s*(\d+)/g)) map[Number(m[1])] = Number(m[2]);
  return map;
}
const mobPools = parseStageMobPools();
const bossMap = parseStageBossMap();

/* 特技変更・効果つき装備の定義 */
function parseEquipDefs(blockStart, blockEnd) {
  const block = sliceBlock(configSrc, blockStart, blockEnd);
  const defs = [];
  for (const m of block.matchAll(/key: '(\w+)', name: '([^']+)', part: '([^']+)', rarity: (\d+)([\s\S]*?)(?=\n  \{|\n\];)/g)) {
    const ms = /minStage: (\d+)/.exec(m[5]);
    defs.push({ key: m[1], name: m[2], part: m[3], rarity: Number(m[4]), minStage: ms ? Number(ms[1]) : null });
  }
  return defs;
}
const skillDefs = parseEquipDefs('const SKILL_CHANGE_EQUIP_DEFS', 'function getSkillChangeEquipDef');
const effectDefs = parseEquipDefs('const EFFECT_EQUIP_DEFS', 'function getEffectEquipDef');
const skillByKey = Object.fromEntries(skillDefs.map((d) => [d.key, d]));
const effectByKey = Object.fromEntries(effectDefs.map((d) => [d.key, d]));

/* 目玉プール */
const specialPool = [];
{
  const block = sliceBlock(mazeSrc, 'const CHEST_SPECIAL_POOL', 'function getAvailableChestSpecialEntries');
  for (const m of block.matchAll(/\{\s*key: '(\w+)'(?:,\s*kind: '(\w+)')?\s*\}/g)) {
    specialPool.push({ key: m[1], kind: m[2] || 'equip' });
  }
}
/* 船パーツの解禁ステージ */
const shipPartMinStage = {};
{
  const block = sliceBlock(shipPartsSrc, 'const SHIP_PART_DEFS', 'function getShipPartDef');
  for (const m of block.matchAll(/key: '(\w+)'([\s\S]*?)(?=\n  \{|\n\];)/g)) {
    const ms = /chestMinStage: (\d+)/.exec(m[2]);
    if (ms) shipPartMinStage[m[1]] = Number(ms[1]);
  }
}

/* ============================================================
   (a) 捕獲可能種78種の入手経路
   ============================================================ */
console.log('\n[(a) 種族の入手経路]');
{
  check('敵種は94種・捕獲可能は78種', enemyTypes.length === 94 && capturable.length === 78,
   (a) 捕獲可能種82種の入手経路
   ============================================================ */
console.log('\n[(a) 種族の入手経路]');
{
  check('敵種は98種・捕獲可能は82種', enemyTypes.length === 98 && capturable.length === 82,
    `types=${enemyTypes.length} capturable=${capturable.length}`);

  const routes = new Map(); // idx -> Set(routeLabel)
  const addRoute = (idx, label) => {
    if (typeof idx !== 'number' || !enemyTypes[idx]) return;
    if (!routes.has(idx)) routes.set(idx, new Set());
    routes.get(idx).add(label);
  };
  // 増援プール (戦闘の増援として出現し捕獲できる)
  for (const [stage, pool] of Object.entries(mobPools)) pool.forEach((i) => addRoute(i, `増援S${stage}`));
  // ステージボス (再戦捕獲)
  for (const [stage, idx] of Object.entries(bossMap)) addRoute(idx, `ボスS${stage}`);
  // フィールド出現プール (spawnEnemy の数値配列引数)
  const fieldFiles = fs.readdirSync(path.join(root, 'js')).filter((f) => /^maze-stage.*\.ts$/.test(f));
  for (const f of fieldFiles) {
    const src = read('js/' + f);
    for (const m of src.matchAll(/spawnEnemy\((?:[^;]*?)\[([\d,\s]+)\]/g)) {
      m[1].split(',').map((x) => x.trim()).filter(Boolean).forEach((x) => addRoute(Number(x), `フィールド(${f})`));
    }
    // 名前指定プール (stage13EnemyIndices([...]) 等)
    for (const m of src.matchAll(/EnemyIndices\(\[([^\]]+)\]\)/g)) {
      for (const nm of m[1].matchAll(/'([^']+)'/g)) if (idxByName.has(nm[1])) addRoute(idxByName.get(nm[1]), `フィールド名前(${f})`);
    }
  }
  // 後半・イベントのテーマ出現 (lateStageTheme の mobNames)
  for (const m of lateSrc.matchAll(/mobNames:\s*\[([^\]]+)\]/g)) {
    for (const nm of m[1].matchAll(/'([^']+)'/g)) if (idxByName.has(nm[1])) addRoute(idxByName.get(nm[1]), 'テーマ出現');
  }
  // 隠し部屋の番人プール上書き (ステージ9の衛兵)
  for (const m of hiddenRoomsSrc.matchAll(/HIDDEN_ROOM_ENEMY_POOL_BY_STAGE[^=]*=\s*\{([\s\S]*?)\n\};/g)) {
    for (const x of m[1].matchAll(/\[([\d,\s]+)\]/g)) x[1].split(',').map((v) => v.trim()).filter(Boolean).forEach((v) => addRoute(Number(v), '隠し部屋番人'));
  }
  // ステージ11ボス (STAGE_BOSS_TYPE_IDX に無い特別管理)
  check('ステージ11ボスは spawnBoss(x, z, 95) で出現する', /spawnBoss\(x, z, 95\)/.test(read('js/maze-stage11.ts')));
  addRoute(95, 'ボスS11');
  // 中ボスの旧ボス (OLD_BOSS_MIDBOSS_IDX) はボスの間の脇で再戦捕獲できる
  check('中ボスの旧ボス配置表がある', /OLD_BOSS_MIDBOSS_IDX/.test(mazeSrc));
  for (const idx of [9, 17, 23, 29, 35, 40, 48, 51]) addRoute(idx, '中ボス再戦');
  // 壁ミミック (板チョコ)
  check('板チョコは壁ミミック経由で出現する (SURPRISE_STAGES と spawnChocoBar)',
    /const SURPRISE_STAGES: number\[\] = \[2, 3, 5, 6, 7, 8, 11, 13, 14, 15, 16\]/.test(mazeSrc)
    && /function spawnChocoBar/.test(mazeSrc) && /popWallMimic/.test(mazeSrc));
  addRoute(67, '壁ミミック');
  // 裏ボス龍(idx81)・ゴーレム(idx82): 赤いゲートの先で再戦捕獲(2026/12/14 仲間化)
  check('裏ボス龍・ゴーレムは赤いゲート経由で出現する',
    /spawnStoneGolemGate/.test(mazeSrc) && /dragonBossActive/.test(lateSrc));
  addRoute(81, '裏ボス再戦S16');
  addRoute(82, '裏ボス再戦S12');
  // 物語・イベント加入
  const grantSrc = lateSrc + eventStageSrc;
  for (const m of grantSrc.matchAll(/grantRecruitByName\('([^']+)'/g)) {
    if (idxByName.has(m[1])) addRoute(idxByName.get(m[1]), '加入');
  }
  // 合体 (食材合成): 結果は解放済みステージの出現表から選ばれ図鑑登録される
  check('合体の結果種は出現表 (増援+ボス) から選ばれ図鑑登録される',
    /function pickFusionResultType/.test(fusionSrc)
    && /STAGE_MOB_TYPE_IDX\[no\]/.test(fusionSrc) && /STAGE_BOSS_TYPE_IDX/.test(fusionSrc)
    && /markMonsterCaught\(type\.name\)/.test(fusionSrc));
  for (const [stage, pool] of Object.entries(mobPools)) pool.forEach((i) => addRoute(i, '合体'));
  for (const idx of Object.values(bossMap)) addRoute(idx, '合体');

  const missing = capturable.filter((t) => !routes.has(t.idx) || routes.get(t.idx).size === 0);
  check('捕獲可能78種すべてに入手経路が1つ以上ある', missing.length === 0,
  check('捕獲可能82種すべてに入手経路が1つ以上ある', missing.length === 0,
    missing.map((t) => `${t.idx}:${t.name}`).join(', '));
  check('捕獲可能種は全て catchMod > 0', capturable.every((t) => t.catchMod > 0),
    capturable.filter((t) => !(t.catchMod > 0)).map((t) => t.name).join(','));
  // いちごタルト姫 (idx3) は増援+合体で生きていること (フィールド不在でも経路はある)
  check('いちごタルト姫 (idx3) に増援・合体の経路がある',
    routes.has(3) && [...routes.get(3)].some((r) => r.startsWith('増援') || r === '合体'),
    routes.has(3) ? [...routes.get(3)].join('/') : '経路なし');
}

/* ============================================================
   (b) 家具39種の入手経路 (コンプリート判定対象は黄金の図鑑台を除く38種)
   ============================================================ */
console.log('\n[(b) 家具の入手経路]');
{
  const defs = [];
  const block = sliceBlock(decorSrc, 'const DECORATION_ITEM_DEFS', 'const DECORATION_THEME_ORDER');
  const keyMatches = [...block.matchAll(/key: '(\w+)',\s*label: '([^']+)'/g)];
  keyMatches.forEach((m, i) => {
    const slice = block.slice(m.index, i + 1 < keyMatches.length ? keyMatches[i + 1].index : block.length);
    const srcM = /source: '(\w+)'/.exec(slice);
    const unlockM = /unlockStage: (\d+)/.exec(slice);
    const priceM = /price: (\d+)/.exec(slice);
    defs.push({ key: m[1], label: m[2], source: srcM ? srcM[1] : null, unlockStage: unlockM ? Number(unlockM[1]) : null, price: priceM ? Number(priceM[1]) : null });
  });
  check('家具は39種', defs.length === 39, `got ${defs.length}`);

  // 金箱プールの条件 (rollChestFurnitureKey のフィルタを実コードで確認)
  const rollFn = extractFunction(decorSrc, 'rollChestFurnitureKey');
  check('金箱プールは dex/hidden/infinite を除き節目到達後にだけ節目家具を入れる',
    !!rollFn && /d\.source !== 'dex'/.test(decorSrc)
    && /d\.source !== 'hidden' && d\.source !== 'infinite'/.test(decorSrc)
    && /isStageReachedNo\(d\.unlockStage\)/.test(decorSrc));
  // 店の表示条件
  check('店は shop 家具を unlockStage 到達後にだけ並べる',
    /d\.source === 'shop'/.test(shopSrc) || /source === 'shop'/.test(shopSrc));
  check('店の家具表示に unlockStage ゲートがある', /!def\.unlockStage \|\| \(typeof isStageReachedNo === 'function' && isStageReachedNo\(def\.unlockStage\)\)/.test(shopSrc));

  const allJs = fs.readdirSync(path.join(root, 'js')).filter((f) => f.endsWith('.ts'))
    .map((f) => [f, read('js/' + f)]);
  const noRoute = [];
  for (const d of defs) {
    const routes = [];
    if (d.source === 'shop' && d.price > 0) routes.push('店');
    if (d.source !== 'dex' && d.source !== 'hidden' && d.source !== 'infinite') routes.push('金箱プール');
    if (d.source === 'hidden') {
      // 付与トリガー: island-decoration の定義以外でキーへ言及する付与コードがあること
      const grantHit = allJs.some(([f, src]) => f !== 'island-decoration.ts'
        && (src.includes(`grantDecorationItem('${d.key}'`) || src.includes(`'${d.key}'`) && /grantDecorationItem|fixedFurnitureKey|stage1-f1-cream-sofa/.test(src)));
      if (grantHit) routes.push('隠し付与');
    }
    if (d.source === 'dex' && /grantDexCompleteFurniture|checkDexCompletion/.test(configSrc + decorSrc)) routes.push('図鑑達成');
    if (d.source === 'infinite' && infiniteSrc.includes(`grantDecorationItem('${d.key}'`)) routes.push('無限の島制覇');
    if (d.unlockStage != null && !(d.unlockStage >= 1 && d.unlockStage <= 17)) routes.push('節目到達不能');
    if (routes.length === 0 || routes.includes('節目到達不能')) noRoute.push(`${d.key}(${d.source})`);
  }
  check('家具39種すべてに入手プールまたは付与トリガーがある', noRoute.length === 0, noRoute.join(', '));
  const hiddenKeys = defs.filter((d) => d.source === 'hidden').map((d) => d.key);
  check('隠し家具は12種', hiddenKeys.length === 12, hiddenKeys.join(','));
}

/* ============================================================
   (c) 装備全品の入手経路
   ============================================================ */
console.log('\n[(c) 装備の入手経路]');
{
  // 汎用45通り: 接頭辞3×部位3×レア度5。宝箱の装備カテゴリで全レア度に届くこと
  const prefixBlock = sliceBlock(shopSrc, 'const EQUIP_PREFIXES', 'function createEquipItem');
  const prefixes = {};
  for (const m of prefixBlock.matchAll(/(\d): \[([^\]]+)\]/g)) {
    prefixes[Number(m[1])] = [...m[2].matchAll(/'([^']+)'/g)].map((x) => x[1]);
  }
  const partNamesBlock = sliceBlock(configSrc, 'const EQUIP_PART_DISPLAY_NAMES', 'function getEquipPartDisplayName');
  const parts = [...partNamesBlock.matchAll(/'(頭|服|足)': \{([^}]+)\}/g)].map((m) => m[1]);
  const genericCount = Object.values(prefixes).reduce((a, v) => a + v.length, 0) * parts.length;
  check('汎用装備は45通り (接頭辞3×部位3×レア度5)', genericCount === 45 && parts.length === 3,
    `prefixes=${JSON.stringify(prefixes)} parts=${parts.join(',')}`);
  const tierBlock = sliceBlock(configSrc, 'const GOLDEN_CHEST_RARITY_TIERS', 'function rollGoldenChestRarity');
  const rarityReachable = new Set();
  for (const m of tierBlock.matchAll(/weights: \[([\d,\s]+)\]/g)) {
    m[1].split(',').map((x) => Number(x.trim())).forEach((w, i) => { if (w > 0) rarityReachable.add(i + 1); });
  }
  check('宝箱のレア度抽選で★1〜★5すべてに届く (汎用45通りの経路)',
    [1, 2, 3, 4, 5].every((r) => rarityReachable.has(r)) && /function createEquipItem/.test(shopSrc),
    [...rarityReachable].join(','));

  // ボス固定品21品
  const fixedBlock = sliceBlock(mazeSrc, 'const BOSS_FIXED_DROP_TABLE', 'window.BOSS_FIXED_DROP_TABLE');
  const fixedNames = [...new Set([...fixedBlock.matchAll(/name: '([^']+)'/g)].map((m) => m[1]))]; // 旧/新ボスで同じ固定品を共有するため品名で数える
  check('ボス固定品は21品で固定ドロップ解決がある',
    fixedNames.length === 21 && /function getBossFixedDropSpec/.test(mazeSrc), `got ${fixedNames.length}`);
  // ボス星5表21枠 (素品16+振り替え5)
  const star5Block = sliceBlock(mazeSrc, 'const BOSS_STAR5_DROP_TABLE', 'window.BOSS_STAR5_DROP_TABLE');
  const star5Names = [...new Set([...star5Block.matchAll(/name: '([^']+)'/g)].map((m) => m[1]))];
  const plainNames = [...new Set([...star5Block.matchAll(/plainName: '([^']+)'/g)].map((m) => m[1]))];
  check('ボス星5表は21枠 (振り替え先5品を含む)',
    star5Names.length === 21 && plainNames.length === 5
    && /function getBossRematchStar5Pool/.test(mazeSrc) && /function resolveBossStar5SpecForBoss/.test(mazeSrc),
    `names=${star5Names.length} plain=${plainNames.length}`);

  // 特技変更6品・効果つき7品の経路
  const exSkillBlock = sliceBlock(mazeSrc, 'EX_SKILL_CHANGE_DROP_BY_BASE_STAGE', 'EX_EFFECT_DROP_BY_BASE_STAGE');
  const exEffectBlock = sliceBlock(mazeSrc, 'EX_EFFECT_DROP_BY_BASE_STAGE', 'EX_SHIP_PART_DROP_BY_BASE_STAGE');
  const poolKeys = new Set(specialPool.map((e) => e.key));
  const star5PoolSkillKeys = skillDefs.filter((d) => d.rarity === 5).map((d) => d.key);
  check('星5プールは特技変更★5を含む (getBossRematchStar5Pool の実装)',
    /SKILL_CHANGE_EQUIP_DEFS/.test(mazeSrc) && /def\.rarity !== 5/.test(mazeSrc) && star5PoolSkillKeys.length === 3);
  const coopStar5Keys = [...coopSrc.matchAll(/coopGrantStar5Equip[\s\S]*?\[([^\]]+)\]/g)]
    .flatMap((m) => [...m[1].matchAll(/'(\w+)'/g)].map((x) => x[1]));
  const equipNoRoute = [];
  for (const d of skillDefs) {
    const routes = [];
    if (poolKeys.has(d.key)) routes.push('目玉プール');
    if (exSkillBlock.includes(`'${d.key}'`)) routes.push('試練固定');
    if (d.rarity === 5) routes.push('ボス再戦星5プール');
    if (routes.length === 0) equipNoRoute.push(d.name);
  }
  for (const d of effectDefs) {
    const routes = [];
    if (poolKeys.has(d.key)) routes.push('目玉プール');
    if (exEffectBlock.includes(`'${d.key}'`)) routes.push('試練固定');
    if (star5Block.includes(`effectEquipKey: '${d.key}'`)) routes.push('ボス星5表');
    if (coopStar5Keys.includes(d.key)) routes.push('協力★5抽選');
    if (d.key === 'abyssShoes' && infiniteSrc.includes("createEffectEquipItem('abyssShoes')")) routes.push('無限の島制覇');
    if (d.key === 'gateMantle' && bossRushSrc.includes("createEffectEquipItem('gateMantle')")) routes.push('ボスラッシュ制覇');
    if (routes.length === 0) equipNoRoute.push(d.name);
  }
  check('特技変更6品・効果つき7品すべてに入手経路がある', equipNoRoute.length === 0, equipNoRoute.join(', '));

  // 専用装備6品: 対象種が捕獲可能で、ドロップ/捕獲時所持の配線がある
  const sigBlock = sliceBlock(configSrc, 'const SIGNATURE_EQUIP_DEFS', 'function getSignatureEquipDef');
  const sigDefs = [...sigBlock.matchAll(/key: '(\w+)',\s*speciesName: '([^']+)',\s*name: '([^']+)'/g)]
    .map((m) => ({ key: m[1], speciesName: m[2], name: m[3] }));
  check('専用装備は6品で対象種はすべて捕獲可能種',
    sigDefs.length === 6 && sigDefs.every((d) => capturable.some((t) => t.name === d.speciesName))
    && /maybeDropSignatureEquip/.test(battleCommandsSrc),
    sigDefs.map((d) => d.speciesName).join(','));

  // ダイヤショップ3品・旅人の守り
  check('栄養の余韻3品はダイヤショップで買える',
    ['栄養の余韻の帽子', '栄養の余韻の服', '栄養の余韻のくつ'].every((n) => shopSrc.includes(n))
    && /function buyNutritionEquip/.test(shopSrc));
  check('旅人の守りは難破船3回クリアで付与される',
    /kind === 'wreck' && progress\.wreckClears >= 3/.test(eventStageSrc) && eventStageSrc.includes("name: '旅人の守り'"));

  const namedCount = fixedNames.length + (star5Names.length - 5 + plainNames.length)
    + skillDefs.length + effectDefs.length + sigDefs.length + 3 + 1;
  // 星5表の効果品5枠は効果つき7品と重なるため、名前つきの実数は
  // 固定21 + 星5素品16 + 振り替え5 + 特技変更6 + 効果7 + 専用6 + ダイヤ3 + 旅人1 = 65
  check('名前つき装備は65品 (汎用45と合わせて110品)', namedCount === 65 && genericCount + namedCount === 110,
    `named=${namedCount}`);
}

/* ============================================================
   (d) 目玉プールの到達可能性 (死に経路の再発防止)
   ============================================================ */
console.log('\n[(d) 目玉プールの到達可能性]');
{
  // 目玉 (special) を出せる金の宝箱の実効ステージを実コードから数える。
  // 村のお礼金箱 (village-{stage}-thanks) だけが星上限なし・中身固定なしで
  // special を引ける。イベント解放金箱・隠し部屋金箱・無限の島金箱は星上限つきで
  // special が equip へ振り替わり、ステージ1の固定金箱は中身固定、ボス報酬箱は
  // カテゴリ固定 (equip) で special を引けない。
  const villageStages = [.../const VILLAGE_TOWN_STAGES: number\[\] = \[([\d,\s]+)\]/.exec(villageSrc)[1]
    .split(',').map((x) => Number(x.trim()))];
  check('村のお礼金箱の配置がある', /spawnChest\(spot\[0\]!, spot\[1\]!, true, `village-\$\{stageNo\}-thanks`\)/.test(villageSrc));
  const capFn = extractFunction(mazeSrc, 'isStarCappedChestId');
  const eventUnlockIds = [...sliceBlock(mazeSrc, 'const EVENT_UNLOCK_GOLD_CHEST_IDS', 'function isStarCappedChestId')
    .matchAll(/'([^']+)'/g)].map((m) => m[1]);
  const capCtx = runExtracted([capFn], { window: {}, EVENT_UNLOCK_GOLD_CHEST_IDS: eventUnlockIds });
  const isCapped = capCtx.isStarCappedChestId;
  check('村のお礼金箱は星上限なし (special を出せる)',
    villageStages.every((s) => isCapped(`village-${s}-thanks`) === false));
  check('イベント解放・隠し部屋・無限の島の金箱は星上限つき (special を出せない)',
    ['stage2-f1-switch-treasure', 'stage3-f1-fruit-parlor', 'stage5-f1-spirit-sanctuary', 'stage6-tide-niche-chest',
     'hidden-5-f1-chest', 'infinite-3-f1-gold-1-2'].every((id) => isCapped(id) === true));
  check('ステージ1・13・15・17の固定金箱は中身固定で special を引けない',
    /'stage1-f1-cream-sofa': 'creamsofa'/.test(mazeSrc)
    && /'hidden-13-memory-door-chest': 'yakiimostall'/.test(mazeSrc)
    && /'hidden-15-f0-chest': 'hoshigakinoren'/.test(mazeSrc)
    && /'hidden-17-road-chest': 'hakkoukame'/.test(mazeSrc)
    && /starCappedChest && rolledCategory === 'special'\) \? 'equip'/.test(mazeSrc));
  const maxSpecialStage = Math.max(...villageStages);
  check('special を出せる金箱の実効ステージ上限は13', maxSpecialStage === 13, `got ${maxSpecialStage}`);

  // 代替経路: ボス再戦星5プール (特技変更★5と効果★5)・試練固定・アリーナ50勝
  const altRouteKeys = new Set();
  skillDefs.filter((d) => d.rarity === 5).forEach((d) => altRouteKeys.add(d.key));
  const exSkillBlock = sliceBlock(mazeSrc, 'EX_SKILL_CHANGE_DROP_BY_BASE_STAGE', 'EX_EFFECT_DROP_BY_BASE_STAGE');
  const exEffectBlock = sliceBlock(mazeSrc, 'EX_EFFECT_DROP_BY_BASE_STAGE', 'EX_SHIP_PART_DROP_BY_BASE_STAGE');
  for (const m of (exSkillBlock + exEffectBlock).matchAll(/'(\w+)'/g)) altRouteKeys.add(m[1]);
  check('アリーナ50勝の星5抽選がある (代替経路)', /onlineGrantArenaStar5/.test(onlineSrc));

  const dead = [];
  for (const entry of specialPool) {
    let minStage = null;
    if (entry.kind === 'shipPart') minStage = shipPartMinStage[entry.key];
    else if (entry.kind === 'effectEquip') minStage = effectByKey[entry.key] && effectByKey[entry.key].minStage;
    else minStage = skillByKey[entry.key] && skillByKey[entry.key].minStage;
    if (typeof minStage !== 'number') { dead.push(`${entry.key}:minStage不明`); continue; }
    const chestReachable = minStage <= maxSpecialStage;
    if (!chestReachable && !altRouteKeys.has(entry.key)) {
      dead.push(`${entry.key}(minStage${minStage})`);
    }
  }
  check('目玉プールの各品目に到達可能な経路がある (死に経路なし)', dead.length === 0, dead.join(', '));

  // おそろいのリボン単体: 金箱経路そのもので届くこと
  check('おそろいのリボンの minStage は13 (実効13の村のお礼金箱で出せる)',
    skillByKey.matchingRibbon && skillByKey.matchingRibbon.minStage === 13,
    skillByKey.matchingRibbon ? `minStage=${skillByKey.matchingRibbon.minStage}` : '定義なし');
  // 挙動: getAvailableChestSpecialEntries(13) にリボンが入り、12では入らない
  const availFn = extractFunction(mazeSrc, 'getAvailableChestSpecialEntries');
  const availCtx = runExtracted([availFn], {
    window: {},
    CHEST_SPECIAL_POOL: specialPool,
    playerEquipInventory: [],
    getSkillChangeEquipDef: (k) => skillByKey[k] || null,
    getEffectEquipDef: (k) => effectByKey[k] || null,
  });
  const at13 = availCtx.getAvailableChestSpecialEntries(13).map((e) => e.key);
  const at12 = availCtx.getAvailableChestSpecialEntries(12).map((e) => e.key);
  check('実効ステージ13でおそろいのリボンが目玉候補に入る', at13.includes('matchingRibbon'), at13.join(','));
  check('実効ステージ12ではおそろいのリボンはまだ出ない', !at12.includes('matchingRibbon'), at12.join(','));
  check('イベント (実効13) でもおそろいのリボンが目玉候補に入る',
    availCtx.getAvailableChestSpecialEntries(101).map((e) => e.key).includes('matchingRibbon'));
}

/* ============================================================
   (e) お宝地図8枠の入手経路
   ============================================================ */
console.log('\n[(e) お宝地図の入手経路]');
{
  const treasuresBlock = sliceBlock(sailingSrc, 'const SAIL_TREASURES', 'interface SailTreasureState');
  const ids = [...treasuresBlock.matchAll(/id: '(t\d[ab])'/g)].map((m) => m[1]);
  check('お宝地図は8枠', ids.length === 8, ids.join(','));

  // 宝箱以外の経路 (sailTreasureMapEligible) を実コードで評価する
  const eligFn = extractFunction(sailingSrc, 'sailTreasureMapEligible');
  const eligCtx = runExtracted([eligFn], { window: {} });
  const fullCtx = {
    todoFishingR2Claimed: true, rareFishInStock: true, whaleSeen: true,
    turtleLanded: true, shadowSeen: true, goldChestStage5Opened: true,
  };
  const emptyCtx = {
    todoFishingR2Claimed: false, rareFishInStock: false, whaleSeen: false,
    turtleLanded: false, shadowSeen: false, goldChestStage5Opened: false,
  };
  for (const id of ['t1a', 't1b', 't2a', 't2b', 't3b', 't4a']) {
    check(`地図 ${id} は条件を満たせば付与対象になる`,
      eligCtx.sailTreasureMapEligible(id, fullCtx) === true
      && eligCtx.sailTreasureMapEligible(id, emptyCtx) === false);
  }
  // 遅延付与の条件が実プレイの記録に結ばれていること
  check('遅延付与の条件が実記録に結ばれている (釣り報酬・魚在庫・巨大生物・村金箱)',
    sailingSrc.includes("openedChestIds.has('todo-reward:fishing:r2')")
    && sailingSrc.includes("fishInv['ブリ']") && sailingSrc.includes("fishInv['マグロ']")
    && sailingSrc.includes("sailGiantSeen('whale')") && sailingSrc.includes('giantTurtleLanded')
    && sailingSrc.includes("sailGiantSeen('shadow')") && /sailGoldChestStage5Opened/.test(sailingSrc));
  // 宝箱枠 (t1b/t3a/t4b) を実コードで評価する
  const chestFn = extractFunction(sailingSrc, 'sailTreasureMapForChest');
  const chestCtx = runExtracted([chestFn], { window: {} });
  const none = () => false;
  check('地図 t1b はステージ5以降の金の宝箱で出る',
    chestCtx.sailTreasureMapForChest({ rarity: 'gold', stageNo: 5, isBossReward: false, isFirstClearReward: false, starCapped: false, chestId: 'village-5-thanks' }, none, none, () => 0.99) === 't1b');
  check('地図 t3a はステージ7〜12のボス再戦箱で出る',
    chestCtx.sailTreasureMapForChest({ rarity: 'bossGold', stageNo: 9, isBossReward: true, isFirstClearReward: false, starCapped: false, chestId: 'stage9-boss-reward-chest' }, none, none, () => 0.5) === 't3a');
  check('地図 t4b はステージ13以降のボス再戦箱で出る',
    chestCtx.sailTreasureMapForChest({ rarity: 'bossGold', stageNo: 14, isBossReward: true, isFirstClearReward: false, starCapped: false, chestId: 'stage14-boss-reward-chest' }, none, none, () => 0.5) === 't4b');
  check('地図は所持済み・回収済みなら出ない',
    chestCtx.sailTreasureMapForChest({ rarity: 'gold', stageNo: 5, isBossReward: false, isFirstClearReward: false, starCapped: false, chestId: 'village-5-thanks' }, () => true, none, () => 0) === null);
  check('地図の付与関数は未所持・未回収のときだけ渡す',
    /function sailGrantTreasureMap/.test(sailingSrc) && /sailTreasureMapGrantable/.test(sailingSrc));
}

/* ============================================================
   修正の回帰チェック1: 衛兵ボスの初回捕獲ロック
   ============================================================ */
console.log('\n[衛兵ボスの捕獲ロック]');
{
  const fns = [
    extractFunction(battleUiSrc, 'bossDefeatCountForCapture'),
    extractFunction(battleUiSrc, 'isBossSpeciesForCapture'),
    extractFunction(battleUiSrc, 'isBossCaptureLocked'),
    extractFunction(battleUiSrc, 'isCurrentEnemyUncatchable'),
  ];
  check('捕獲判定の関数を抜き出せる (isBossSpeciesForCapture を含む)', fns.every(Boolean));
  const TYPES = enemyTypes.map((t) => ({ name: t.name, uncatchable: t.uncatchable || undefined }));
  const run = (opts, enemy) => {
    const sandbox = {
      window: { currentEnemy: () => enemy },
      currentStageNo: opts.stageNo ?? 9,
      loreBossDefeatCounts: opts.counts || {},
      STAGE_BOSS_TYPE_IDX: bossMap,
      ENEMY_TYPES: TYPES,
      isStageCleared: (no) => (opts.clearedStages || []).includes(no),
    };
    runExtracted(fns, sandbox);
    return { locked: sandbox.isBossCaptureLocked(enemy), uncatchable: sandbox.isCurrentEnemyUncatchable() };
  };
  const guardNames = ['カニ衛兵隊長・壱', 'カニ衛兵隊長・弐', 'カニ衛兵隊長・参'];
  guardNames.forEach((name, i) => {
    const idx = 36 + i;
    // 実配置は isGuardBoss のみ (isBoss 未設定)。enemyTypeIdx が無い形でも名前で引けること
    const guard = { isGuardBoss: true, type: { name } };
    check(`${name} は初回捕獲不可 (実配置の形)`, run({}, guard).locked === true);
    check(`${name} は1回倒したあと捕獲できる`, run({ counts: { [name]: 1 } }, guard).locked === false);
    check(`${name} はステージ9クリア記録でも捕獲できる (旧セーブ補い)`,
      run({ clearedStages: [9] }, { isGuardBoss: true, enemyTypeIdx: idx, type: { name } }).locked === false);
  });
  // 通常種の守り配置 (隠し部屋の番人・もち兵隊・板チョコ) は巻き込まない
  check('板チョコ (isGuardBoss だがボス種ではない) は初回から捕獲できる',
    run({ stageNo: 2 }, { isGuardBoss: true, isChocoBar: true, enemyTypeIdx: 67, type: { name: '板チョコ' } }).locked === false);
  check('通常種の守り配置 (大福おばけ) は捕獲ロックの対象外',
    run({ stageNo: 2 }, { isGuardBoss: true, enemyTypeIdx: 6, type: { name: '大福おばけ' } }).locked === false);
  check('通常ボスは従来どおり初回捕獲不可',
    run({ stageNo: 1 }, { isBoss: true, enemyTypeIdx: 1, type: { name: 'バースデーケーキ王' } }).locked === true);

  // 撃破記録: 衛兵ボスの撃破が記録され、再戦で解けること
  const recFn = extractFunction(battleCommandsSrc, 'recordLoreBossDefeatForEnemy');
  check('撃破記録の関数を抜き出せる', !!recFn);
  {
    const recorded = [];
    const sandbox = {
      window: {
        recordLoreBossDefeat: (n) => recorded.push(n),
      },
      STAGE_BOSS_TYPE_IDX: bossMap,
      ENEMY_TYPES: TYPES,
    };
    runExtracted([...fns.slice(0, 2), recFn], sandbox);
    sandbox.window.isBossSpeciesForCapture = sandbox.isBossSpeciesForCapture;
    sandbox.recordLoreBossDefeatForEnemy({ isGuardBoss: true, type: { name: 'カニ衛兵隊長・壱' } });
    sandbox.recordLoreBossDefeatForEnemy({ isGuardBoss: true, isChocoBar: true, enemyTypeIdx: 67, type: { name: '板チョコ' } });
    sandbox.recordLoreBossDefeatForEnemy({ isGuardBoss: true, enemyTypeIdx: 6, type: { name: '大福おばけ' } });
    sandbox.recordLoreBossDefeatForEnemy({ isBoss: true, enemyTypeIdx: 1, type: { name: 'バースデーケーキ王' } });
    check('衛兵ボスの撃破は記録される (再戦捕獲が解ける)',
      recorded.includes('カニ衛兵隊長・壱') && recorded.includes('バースデーケーキ王'), recorded.join(','));
    check('板チョコ・通常種の守り配置の撃破はボス記録に入らない',
      !recorded.includes('板チョコ') && !recorded.includes('大福おばけ'), recorded.join(','));
  }
  // 案内文の整合: 戦闘開始ログの再戦案内・ボタン説明・図鑑に衛兵が含まれる形
  check('戦闘開始ログの再戦案内は衛兵ボスにも出る形になっている',
    /isGuardBoss[\s\S]{0,80}isBossSpeciesForCapture|isBossSpeciesForCapture\(en\)/.test(battleUiSrc)
    && battleUiSrc.includes('このボスは 弁当につめられるよ！'));
  check('捕獲ボタンの説明は捕獲ロック判定を使う (衛兵にも効く)',
    // 2026/12/14 変更(リリース前点検): 対象を capTarget に控えて理由ごとに分ける形になった
    /btnCapture\.title = isBossCaptureLocked\(capTarget\)/.test(battleUiSrc));
  check('図鑑の未捕獲ボス案内は衛兵3種を含む',
    /bossSpeciesIdx[\s\S]{0,200}36, 37, 38, 40/.test(dexSrc)
    && dexSrc.includes('ボスは 1回 たおしたあとの再戦で 弁当につめられるよ'));
}

/* ============================================================
   修正の回帰チェック2: やること帳の節目家具ゲート
   ============================================================ */
console.log('\n[やること帳の家具ゲート]');
{
  const pickFn = extractFunction(todoSrc, 'pickTodoFurniture');
  check('pickTodoFurniture を抜き出せる', !!pickFn);
  const DEFS = [
    { key: 'bench', label: 'ベンチ', source: 'shop' },
    { key: 'leafytree', label: 'ひろばの木', source: 'shop', unlockStage: 5 },
    { key: 'hydrangea', label: 'あじさいの花だん', source: 'shop', unlockStage: 16 },
    { key: 'cupcake', label: 'カップケーキ', source: 'chest' },
  ];
  const runPick = (owned, reached) => {
    const sandbox = {
      window: {},
      DECORATION_ITEM_DEFS: DEFS,
      hasDecorationKind: (k) => owned.includes(k),
      isStageReachedNo: (no) => reached.includes(no),
    };
    runExtracted([pickFn], sandbox);
    return sandbox.pickTodoFurniture('shop');
  };
  check('節目未到達では節目家具を先取り付与しない (未所持の通常家具が先)',
    runPick([], []).key === 'bench');
  check('通常家具を全部持っていても節目未到達なら節目家具は渡らない',
    runPick(['bench'], []) === undefined);
  check('節目に着いたら節目家具が付与対象になる',
    runPick(['bench'], [5]).key === 'leafytree');
  check('後半の節目家具はその節目まで渡らない',
    runPick(['bench', 'leafytree'], [5]) === undefined
    && runPick(['bench', 'leafytree'], [5, 16]).key === 'hydrangea');
}

/* ============================================================
   修正の回帰チェック3: 一回限り装備の売却不可
   ============================================================ */
console.log('\n[一回限り装備の売却]');
{
  const guardFn = extractFunction(shopSrc, 'isUnsellableEquip');
  const sellFn = extractFunction(shopSrc, 'sellEquipItem');
  check('売却不可判定と売却関数の両方がある', !!guardFn && !!sellFn);
  const makeCtx = () => {
    const calls = { toast: [], confirmOpts: null, save: 0 };
    const sandbox = {
      console,
      window: {},
      playerEquipInventory: [
        { id: 1, name: 'しんかいのくつ', rarity: 5, effectEquipKey: 'abyssShoes', equippedTo: null },
        { id: 2, name: 'おうごんのゲートマント', rarity: 5, effectEquipKey: 'gateMantle', equippedTo: null },
        { id: 3, name: '旅人の守り', rarity: 4, equippedTo: null },
        { id: 4, name: 'でんせつのルミナスクラウン', rarity: 5, equippedTo: null },
        { id: 5, name: 'ゆうきのペンダント', rarity: 4, skillChangeKey: 'bravePendant', equippedTo: null },
      ],
      EQUIP_SELL_PRICE_BY_RARITY: { 1: 5, 2: 10, 3: 20, 4: 40, 5: 80 },
      coins: 100,
      SFX: { coin: () => {} },
      showToast: (t) => calls.toast.push(String(t)),
      shopDialogueEl: null,
      updateCurrencyUI: () => {},
      saveGame: () => { calls.save++; },
      renderItemShopList: () => {},
      openConfirmDialog: (opts) => { calls.confirmOpts = opts; return true; },
    };
    runExtracted([guardFn, sellFn], sandbox);
    return { sandbox, calls };
  };
  {
    const { sandbox, calls } = makeCtx();
    for (const id of [1, 2, 3]) {
      calls.confirmOpts = null;
      sandbox.sellEquipItem(id);
      check(`一回限り装備 id${id} は確認も出さず売れない`,
        sandbox.playerEquipInventory.length === 5 && sandbox.coins === 100 && !calls.confirmOpts);
    }
    check('売れない理由がトーストで分かる', calls.toast.some((t) => t.includes('売れない')), calls.toast.join('/'));
    calls.confirmOpts = null;
    sandbox.sellEquipItem(4);
    check('通常装備は従来どおり確認を通して売れる',
      !!calls.confirmOpts && sandbox.playerEquipInventory.length === 5);
    calls.confirmOpts.onYes();
    check('通常装備の売却が成立する', sandbox.playerEquipInventory.length === 4 && sandbox.coins === 180);
    calls.confirmOpts = null;
    sandbox.sellEquipItem(5);
    check('再入手できる名前つき装備 (特技変更) は売れる',
      !!calls.confirmOpts);
    calls.confirmOpts.onYes();
    check('特技変更装備の売却が成立する (再入手経路があるため)',
      sandbox.playerEquipInventory.length === 3);
  }
  // 売却タブの表示でも売れない形になっていること
  check('売却タブは一回限り装備に売却ボタンを出さない',
    /isUnsellableEquip/.test(sliceBlock(shopSrc, 'function renderItemShopSellRows', 'function sellEquipItem')));
  // 同系統の確認: 売却後に再入手できない装備が他に無いこと
  // (ボス固定品・星5表・目玉プール・試練は未所持判定のため、売れば再び狙える)
  check('ボス固定品は未所持判定で再入手できる (売却後の再入手経路)',
    /ownsEquipNamed\(spec\.name\)|未所持/.test(mazeSrc) && /function getBossFixedDropSpec/.test(mazeSrc));
  check('目玉プールは未所持判定で再入手できる',
    /owned\.has\(def\.key\)/.test(mazeSrc) && /ownedEffect\.has\(effectDef\.key\)/.test(mazeSrc));
}

/* ============================================================
   修正の回帰チェック4: ステージ1の代表表示
   ============================================================ */
console.log('\n[ステージ1の代表表示]');
{
  const previewBlock = sliceBlock(islandStageSrc, 'const STAGE_PREVIEW_MONSTERS', 'const STAGE_PREVIEW_CROWD');
  const crowdBlock = sliceBlock(islandStageSrc, 'const STAGE_PREVIEW_CROWD', 'const STAGE_PREVIEW_FORMATIONS');
  const pair1 = /1:\s*\[([\d,\s]+)\]/.exec(previewBlock)[1].split(',').map((x) => Number(x.trim()));
  const crowd1 = /1:\s*\[([\d,\s]+)\]/.exec(crowdBlock)[1].split(',').map((x) => Number(x.trim()));
  // ステージ1のフィールド出現プール (実配置) を maze-stage1.ts から数える
  const stage1Src = read('js/maze-stage1.ts');
  const fieldPool = new Set();
  for (const m of stage1Src.matchAll(/spawnEnemy\((?:[^;]*?)\[([\d,\s]+)\]/g)) {
    m[1].split(',').map((x) => x.trim()).filter(Boolean).forEach((x) => fieldPool.add(Number(x)));
  }
  check('ステージ1のフィールド出現プールが数えられる', fieldPool.size >= 3, [...fieldPool].join(','));
  check('代表表示はフィールドに出現する種だけを出す (いちごタルト姫を含まない)',
    pair1.every((i) => fieldPool.has(i)) && !pair1.includes(3), pair1.join(','));
  check('群れ表示もフィールド出現種だけを出す',
    crowd1.every((i) => fieldPool.has(i)) && !crowd1.includes(3), crowd1.join(','));
}

/* ============================================================
   修正の回帰チェック5: 板チョコの実レイアウト配置
   実ゲームを読み込み、対象ステージの各フロアを実際に組み立てて
   壁ミミック (板チョコ) が必ず1体以上配置されることを固定する。
   ============================================================ */
console.log('\n[板チョコの実レイアウト配置]');
async function runChocoLayoutChecks() {
  const { JSDOM } = require('jsdom');
  const htmlContent = read('index.html');
  const mainTs = read('src/main.ts');
  const scriptListMatch = mainTs.match(/const legacyScripts = \[([\s\S]*?)\];/);
  if (!scriptListMatch) { check('legacyScripts を読み取れる', false); return; }
  const legacyScripts = scriptListMatch[1]
    .replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
    .split(',').map((s) => s.trim().replace(/['"]/g, '')).filter(Boolean);

  const dom = new JSDOM(htmlContent, { url: 'http://localhost:5173/', runScripts: 'dangerously', pretendToBeVisual: true });
  const { window } = dom;
  window.requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 16); // 2026/12/16 追随: rAFは時刻引数を渡す
  window.cancelAnimationFrame = (id) => clearTimeout(id);
  window.performance = performance;
  window.matchMedia = (query) => ({
    matches: false, media: query, onchange: null,
    addListener: () => {}, removeListener: () => {},
    addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
  });
  const mockAudioParam = { value: 1, setValueAtTime: () => {}, linearRampToValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} };
  window.AudioContext = class {
    constructor() { this.currentTime = 0; this.destination = {}; this.state = 'running'; }
    resume() {}
    createGain() { return { gain: mockAudioParam, connect: (n) => n }; }
    createOscillator() { return { start: () => {}, stop: () => {}, connect: (n) => n, frequency: mockAudioParam }; }
    createBufferSource() { return { start: () => {}, stop: () => {}, connect: () => {} }; }
  };
  window.webkitAudioContext = window.AudioContext;
  window.HTMLMediaElement.prototype.play = () => Promise.resolve();
  window.HTMLMediaElement.prototype.pause = () => {};
  window.HTMLMediaElement.prototype.load = () => {};
  window.Image = class { constructor() { this.src = ''; setTimeout(() => { if (this.onload) this.onload(); }, 1); } };
  window.HTMLCanvasElement.prototype.getContext = function (type) {
    if (type === '2d') {
      return new Proxy({
        fillRect: () => {}, clearRect: () => {}, strokeRect: () => {},
        getImageData: () => ({ data: new Uint8ClampedArray(4) }), putImageData: () => {},
        createImageData: () => [], setTransform: () => {}, drawImage: () => {}, save: () => {},
        fillText: () => {}, restore: () => {}, beginPath: () => {}, moveTo: () => {},
        lineTo: () => {}, closePath: () => {}, stroke: () => {}, fill: () => {}, arc: () => {},
        measureText: () => ({ width: 10 }), transform: () => {}, rect: () => {}, clip: () => {},
      }, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' ? () => ({ addColorStop: () => {} }) : undefined)), set: (t, k, v) => { t[k] = v; return true; } });
    }
    return null;
  };
  const errors = [];
  window.addEventListener('error', (event) => { errors.push(event.message); });
  for (const relPath of legacyScripts) {
    const fullPath = path.join(root, relPath);
    if (!fs.existsSync(fullPath)) { errors.push('missing ' + relPath); continue; }
    const rawCode = fs.readFileSync(fullPath, 'utf8');
    let jsCode = rawCode;
    if (relPath.endsWith('.ts')) {
      try { jsCode = transformSync(fullPath, rawCode).code; }
      catch (e) { errors.push('transpile ' + relPath); continue; }
    }
    try {
      const scriptEl = window.document.createElement('script');
      scriptEl.textContent = jsCode;
      window.document.head.appendChild(scriptEl);
      if (relPath.includes('three.min.js') && window.THREE) {
        window.THREE.WebGLRenderer = function (opts) {
          return {
            domElement: (opts && opts.canvas) || window.document.createElement('canvas'),
            setSize: () => {}, setPixelRatio: () => {}, getPixelRatio: () => 1,
            setClearColor: () => {}, getClearColor: () => new window.THREE.Color(0), getClearAlpha: () => 1,
            render: () => {}, dispose: () => {}, shadowMap: { enabled: false }, outputEncoding: 3001,
            capabilities: { isWebGL2: false },
            getSize: (t) => { if (t) { t.x = 800; t.y = 600; return t; } return { width: 800, height: 600 }; },
            getDrawingBufferSize: (t) => { if (t) { t.x = 800; t.y = 600; return t; } return { width: 800, height: 600 }; },
            setRenderTarget: () => {}, getRenderTarget: () => null, clear: () => {}, getContext: () => ({}),
          };
        };
      }
    } catch (err) {
      errors.push(relPath + ': ' + err.message);
    }
  }
  const ev = (code) => window.eval(code);
  check('実ゲームのスクリプトが読み込める', errors.length === 0, errors.slice(0, 3).join(' / '));
  ev('window.startOpeningSequence = function () {};');
  ev("for (const k in SFX) { if (typeof SFX[k] === 'function') SFX[k] = () => {}; }");

  const floors = [
    ['ステージ2・1階', 'setupStage2(); setupStage2Floor1();'],
    ['ステージ2・2階', 'setupStage2Floor2();'],
    ['ステージ3・1階', 'setupStage3(); setupStage3Floor1();'],
    ['ステージ3・2階', 'setupStage3Floor2();'],
    ['ステージ5・1階', 'setupStage5(); setupStage5Floor1();'],
    ['ステージ5・2階', 'setupStage5Floor2();'],
    ['ステージ6・1階', 'setupStage6(); setupStage6Floor1();'],
    ['ステージ6・2階', 'setupStage6Floor2();'],
    ['ステージ7・1階', 'setupStage7(); setupStage7Floor1();'],
    ['ステージ7・2階', 'setupStage7Floor2();'],
    ['ステージ8・1階', 'setupStage8(); setupStage8Floor1();'],
    ['ステージ8・2階', 'setupStage8Floor2();'],
    ['ステージ11', 'setupStage11();'],
    ['ステージ13・1階', 'setupStage13(); setupStage13Floor1();'],
    ['ステージ14', 'setupLateStageFloor1(14);'],
    ['ステージ15', 'setupLateStageFloor1(15);'],
    ['ステージ16', 'setupLateStageFloor1(16);'],
  ];
  for (const [label, code] of floors) {
    let dbg = null, err = null;
    try {
      ev(`openedChestIds.clear(); ${code}`);
      dbg = ev('window.getSurpriseElementsDebug()');
    } catch (e) { err = e; }
    check(`${label}: 壁ミミック (板チョコ) が配置される`,
      !err && !!dbg && Array.isArray(dbg.wallMimics) && dbg.wallMimics.length >= 1,
      err ? String(err && err.message || err) : JSON.stringify(dbg && dbg.wallMimics));
  }
}

(async () => {
  await runChocoLayoutChecks();
  console.log(`\n結果: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
})();
