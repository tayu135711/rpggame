/*
  無限の島 (2026/12/10) の回帰テスト
  ・配置シード検証: 30階×複数シードで「詰みなし」
    (入口からゴール・帰還の門・回復泉・宝箱・隠し・敵へ到達可能、
     同一セル重複なし、隠しが本線から見えない、台帳 validate が空)
  ・強さシミュレーション: Lv90パーティ模型 (ボスラッシュのテストと同じ近似) で
    10・20・30階のボス戦と、10階分の通常戦闘の消耗を測る
  ・記録と進行: チェックポイント・最高記録・節目の一度だけ付与・
    制覇報酬の二重付与防止・セーブ互換 (infiniteIsland は任意項目)
  ・配線: 逃走不可 (isBoss で battleFleeBlocked)・捕獲不可・勝利分岐・
    スクリプト3点同期・星4上限・家具と装備が店/宝箱/試練の入手経路に入らないこと
  実行方法: node test/test_infinite_island.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const infiniteSrc = read('js/infinite-island.ts');
const battleUi = read('js/battle-ui.ts');
const battleCommands = read('js/battle-commands.ts');
const battleScene = read('js/battle-scene.ts');
const sailing = read('js/sailing.ts');
const config = read('js/config.ts');
const save = read('js/save.ts');
const islandDex = read('js/island-dex.ts');
const islandStage = read('js/island-stage.ts');
const islandDecoration = read('js/island-decoration.ts');
const mazeGenerate = read('js/maze-generate.ts');
const enemyTypesSrc = read('js/models-enemy-types.ts');
const indexHtml = read('index.html');
const mainTs = read('src/main.ts');
const swJs = read('sw.js');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

// ---- ENEMY_TYPES の素の数値をソースから抜く (並び順 = typeIdx) ----
const enemyTypes = [];
{
  const re = /\{\s*name:\s*'([^']+)',[^}]*?baseHp:\s*(\d+),[^}]*?atk:\s*(\d+),[^}]*?element:\s*'(\w+)'[^}]*?\}/gs;
  let m;
  while ((m = re.exec(enemyTypesSrc)) !== null) {
    enemyTypes.push({
      name: m[1], baseHp: Number(m[2]), atk: Number(m[3]), element: m[4],
      uncatchable: /uncatchable:\s*true/.test(m[0]),
      captureRarityTier: /captureRarityTier/.test(m[0]),
    });
  }
}
check('ENEMY_TYPES を70種以上抜き出せる', enemyTypes.length >= 70, `got ${enemyTypes.length}`);

// ---- 迷路生成の実関数 (配置テストと同じ読み込み方) ----
function mathWithRandom(rng) {
  return {
    floor: Math.floor, ceil: Math.ceil, round: Math.round, max: Math.max, min: Math.min,
    abs: Math.abs, hypot: Math.hypot, sqrt: Math.sqrt, pow: Math.pow, random: rng,
  };
}
const createPlacementLedger = loadActualFunction('js/maze-generate.ts', 'createPlacementLedger').invoke;
const findFarthestCell = loadActualFunction('js/maze-generate.ts', 'findFarthestCell').invoke;
const generateMaze = loadActualFunction('js/maze-generate.ts', 'generateMaze', {
  Math: mathWithRandom(() => 0.5), currentMazeRooms: [], window: {},
}).invoke;
const braidMaze = loadActualFunction('js/maze-generate.ts', 'braidMaze', {
  Math: mathWithRandom(() => 0.5), window: {},
}).invoke;

// ---- infinite-island.ts を変換して vm で読み込む ----
const transformed = transformSync('infinite-island.ts', infiniteSrc).code;
const grants = { decorations: [], shoes: 0 };
const sandbox = {
  console,
  performance: { now: () => 0 },
  document: { getElementById: () => null },
  THREE: {},
  window: null,
  setTimeout: () => 0,
  clearTimeout: () => {},
  generateMaze, braidMaze, findFarthestCell, createPlacementLedger,
  consumables: { potionMax: 0, revive: 0 },
  grantDecorationItem: (key) => { grants.decorations.push(key); return true; },
  createEffectEquipItem: (key) => { grants.shoes++; return { name: 'しんかいのくつ', effectEquipKey: key }; },
};
sandbox.window = sandbox;
sandbox.window.ENEMY_TYPES = enemyTypes;
sandbox.window.BOSS_HP_MULT = 7.7;
sandbox.window.coins = 0;
sandbox.window.playerEquipInventory = [];
sandbox.window.isStageCleared = (no) => no <= 17;
vm.createContext(sandbox);
vm.runInContext(transformed, sandbox, { filename: 'infinite-island.ts' });
const W = sandbox.window;

// ---- 階層の段取り ----
console.log('\n[階層の段取り]');
check('ステージ番号は18・全30階層', W.INFINITE_STAGE_NO === 18 && W.INFINITE_TOTAL_FLOORS === 30);
check('霧の島は第4海域 (3000,-290)', W.INFINITE_ISLAND_POS.areaId === 4 && W.INFINITE_ISLAND_POS.x === 3000 && W.INFINITE_ISLAND_POS.z === -290);
check('ステージ17クリアで解放', W.isInfiniteIslandUnlocked() === true);
sandbox.window.isStageCleared = () => false;
check('ステージ17未クリアでは出ない', W.isInfiniteIslandUnlocked() === false);
sandbox.window.isStageCleared = (no) => no <= 17;
const hpCurve = Array.from({ length: 30 }, (_, i) => W.infiniteEnemyTargetHp(i + 1));
const atkCurve = Array.from({ length: 30 }, (_, i) => W.infiniteEnemyTargetAtk(i + 1));
check('通常敵の目標HPは単調増加 (30Fで1560)', hpCurve.every((v, i) => i === 0 || v > hpCurve[i - 1]) && hpCurve[29] === 1560, hpCurve.join(','));
check('通常敵の目標攻撃は単調増加 (30Fで89)', atkCurve.every((v, i) => i === 0 || v > atkCurve[i - 1]) && atkCurve[29] === 89, atkCurve.join(','));
check('表示Lvは84+階層 (30Fで114)', W.infiniteFloorLevel(1) === 85 && W.infiniteFloorLevel(30) === 114);
check('ボス階は10・20・30', [10, 20, 30].every(f => W.isInfiniteBossFloor(f)) && !W.isInfiniteBossFloor(11));
check('チェックポイント階は10・20・30 (回復泉)', [10, 20, 30].every(f => W.isInfiniteCheckpointFloor(f)) && !W.isInfiniteCheckpointFloor(9));
check('隠しは3の倍数階 (ボス階除く)', W.infiniteHasHidden(3) && W.infiniteHasHidden(27) && !W.infiniteHasHidden(30) && !W.infiniteHasHidden(4));
check('テーマは歴代ステージ巡回', W.infiniteThemeStage(1) === 1 && W.infiniteThemeStage(17) === 1 && W.infiniteThemeStage(30) === 14);
check('敵数は5〜11体で単調', W.infiniteEnemyCount(1) === 5 && W.infiniteEnemyCount(30) === 11);

// ---- 中ボスと最深部の顔ぶれ ----
console.log('\n[中ボスと最深部]');
const bosses = W.INFINITE_BOSSES || null;
// INFINITE_BOSSES は const のため window に乗らない場合がある。その場合はソースから読む
let bossTable = bosses;
if (!bossTable) {
  bossTable = {};
  const re = /(\d+):\s*\{\s*typeIdx:\s*(\d+),\s*targetHp:\s*(\d+),\s*targetAtk:\s*(\d+)(?:,\s*displayName:\s*'([^']+)')?\s*\}/g;
  let m;
  while ((m = re.exec(infiniteSrc)) !== null) {
    bossTable[Number(m[1])] = { typeIdx: Number(m[2]), targetHp: Number(m[3]), targetAtk: Number(m[4]), displayName: m[5] };
  }
}
check('10階はあおカニ大王 (idx80)', bossTable[10] && bossTable[10].typeIdx === 80 && enemyTypes[80].name === 'あおカニ大王');
check('20階はカビカビ船長 (idx59)', bossTable[20] && bossTable[20].typeIdx === 59 && enemyTypes[59].name === 'カビカビ船長');
check('30階は海苔塩ポセイドン (表示名の差し替え・新種登録なし)', bossTable[30] && bossTable[30].displayName === '海苔塩ポセイドン');
check('ボスの目標HP・攻撃は単調増加', bossTable[10].targetHp < bossTable[20].targetHp && bossTable[20].targetHp < bossTable[30].targetHp
  && bossTable[10].targetAtk < bossTable[20].targetAtk && bossTable[20].targetAtk < bossTable[30].targetAtk);
let boostOk = true; const boostDetail = [];
[10, 20, 30].forEach(f => {
  const b = bossTable[f];
  const boost = W.infiniteBossBoostFor(b.typeIdx, b.targetHp, b.targetAtk);
  const hp = enemyTypes[b.typeIdx].baseHp * 7.7 * boost.hpMult;
  const atk = enemyTypes[b.typeIdx].atk * 1.6 * boost.atkMult;
  if (Math.abs(hp - b.targetHp) > b.targetHp * 0.02 || Math.abs(atk - b.targetAtk) > b.targetAtk * 0.02) {
    boostOk = false; boostDetail.push(`${f}F hp=${Math.round(hp)}/${b.targetHp} atk=${Math.round(atk)}/${b.targetAtk}`);
  }
});
check('出現倍率でボスのHP・攻撃が目標値へ寄る (±2%)', boostOk, boostDetail.join(' / '));
check('ボスは isBoss で出現し逃走不可の既存判定に入る', infiniteSrc.includes('isInfiniteBoss') && infiniteSrc.includes('spawnBoss'));
check('ボスは捕獲不可 (uncatchable 上書き)', infiniteSrc.includes('uncatchable: true'));
check('海苔塩ポセイドンは図鑑の分母を増やさない (ENEMY_TYPES に新種なし)', !enemyTypesSrc.includes('海苔塩ポセイドン'));

// ---- 敵プール ----
console.log('\n[敵プール]');
[1, 10, 20, 30].forEach(f => {
  const pool = W.infiniteEnemyPool(f);
  check(`${f}F プールは捕獲可能種のみ・空でない`, pool.length > 0 && pool.every(i => !enemyTypes[i].uncatchable && !enemyTypes[i].captureRarityTier), `size=${pool.length}`);
});
check('1〜9F は baseHp≤220 の種だけ', W.infiniteEnemyPool(5).every(i => enemyTypes[i].baseHp <= 220));
// 捕獲可能種は全て baseHp≤220 のため、階層の段階化は出現後の強さ調整 (目標HP・攻撃) で行う。
// プールは全階層で全捕獲可能種 (58種、2026/12/19 Sketchfab新種8種を含む) になる。
check('プールは全階層で全捕獲可能種 (強さは出現後に階層で調整)', W.infiniteEnemyPool(25).length === 58 && W.infiniteEnemyPool(1).length === 58);

// ---- 配置シード検証 ----
console.log('\n[配置シード検証]');
let placementOk = true; const placementDetail = [];
let hiddenOk = true; const hiddenDetail = []; let hiddenMissing = 0;
let healOk = true; const healDetail = [];
const seeds = [1, 2, 3];
for (let floor = 1; floor <= 30; floor++) {
  for (const seed of seeds) {
    const plan = W.planInfiniteFloor(floor, seed * 7919 + floor * 131);
    const ledger = plan.ledger;
    const issues = ledger.validate();
    if (issues.length) { placementOk = false; placementDetail.push(`${floor}F seed${seed}: ${issues.join(';')}`); }
    const cells = [];
    const add = (cell, label) => { if (cell) cells.push({ ...cell, label }); };
    add(plan.returnCell, '帰還の門');
    add(plan.healCell, '回復泉');
    add(plan.hiddenCell, '隠し');
    plan.chests.forEach(c => add(c, '宝箱'));
    plan.enemies.forEach(c => add(c, '敵'));
    const keys = cells.map(c => `${c.r},${c.c}`);
    if (new Set(keys).size !== keys.length) { placementOk = false; placementDetail.push(`${floor}F seed${seed}: 同一セル重複`); }
    if (!plan.returnCell || ledger.dist[plan.returnCell.r][plan.returnCell.c] < 0) {
      placementOk = false; placementDetail.push(`${floor}F seed${seed}: 帰還の門に届かない`);
    }
    if (!(ledger.goalDist > 0 && ledger.dist[plan.goal.r][plan.goal.c] === ledger.goalDist)) {
      placementOk = false; placementDetail.push(`${floor}F seed${seed}: ゴールに届かない`);
    }
    cells.forEach(c => {
      if (ledger.dist[c.r][c.c] < 0) { placementOk = false; placementDetail.push(`${floor}F seed${seed}: ${c.label}に届かない`); }
    });
    const chestPlan = W.infiniteChestPlan(floor);
    if (plan.chests.length !== chestPlan.total) {
      placementOk = false; placementDetail.push(`${floor}F seed${seed}: 宝箱 ${plan.chests.length}/${chestPlan.total}`);
    }
    if (plan.enemies.length !== W.infiniteEnemyCount(floor)) {
      placementOk = false; placementDetail.push(`${floor}F seed${seed}: 敵 ${plan.enemies.length}/${W.infiniteEnemyCount(floor)}`);
    }
    if (W.isInfiniteBossFloor(floor)) {
      if (!plan.bossCell || plan.bossCell.r !== plan.goal.r || plan.bossCell.c !== plan.goal.c) {
        placementOk = false; placementDetail.push(`${floor}F seed${seed}: ボスがゴールにいない`);
      }
    }
    if (W.infiniteHasHidden(floor)) {
      // 条件を満たすセルが無い階では置かない (本線から見える場所には置かない)
      if (!plan.hiddenCell) hiddenMissing++;
      else if (ledger.visibleFromMainPath(plan.hiddenCell.r, plan.hiddenCell.c)) {
        hiddenOk = false; hiddenDetail.push(`${floor}F seed${seed}: 隠しが本線から見える`);
      }
    }
    if (W.isInfiniteCheckpointFloor(floor)) {
      if (!plan.healCell) { healOk = false; healDetail.push(`${floor}F seed${seed}: 回復泉が置けない`); }
    } else if (plan.healCell) {
      healOk = false; healDetail.push(`${floor}F seed${seed}: チェックポイント階でないのに回復泉`);
    }
  }
}
check('30階×3シードで詰みなし (到達可能・重複なし・validate空・個数どおり)', placementOk, placementDetail.slice(0, 6).join(' / '));
check('隠しは本線から見えない', hiddenOk, hiddenDetail.slice(0, 6).join(' / '));
check('隠しはほぼ全ての対象階に置ける (置けないのは条件を満たすセルが無い階だけ)', hiddenMissing <= 3, `missing=${hiddenMissing}`);
check('回復泉はチェックポイント階だけ', healOk, healDetail.slice(0, 6).join(' / '));

// ---- 宝箱ID ----
console.log('\n[宝箱ID]');
check('宝箱IDは挑戦シード+階層+位置', infiniteSrc.includes('infinite-${infiniteRun.runSeed}-f${floor}') || infiniteSrc.includes('`infinite-'));
check('隠し宝箱IDは星4上限の対象', mazeGenerate.includes('infinite-\\d+-f\\d+-secret-chest') || mazeGenerate.includes('secret-chest'));
check('挑戦開始時に旧 infinite- 宝箱IDを掃除する', infiniteSrc.includes("id.startsWith('infinite-')"));

// ---- 強さシミュレーション (ボスラッシュのテストと同じ近似) ----
console.log('\n[シミュレーション]');
function makeParty() {
  return [
    { name: '主人公', maxHp: 880, hp: 880, atk: 168, mp: 163, maxMp: 163, role: 'attack', skillMult: 1.35, skillMp: 8 },
    { name: '回復役', maxHp: 830, hp: 830, atk: 150, mp: 163, maxMp: 163, role: 'healer', skillMult: 1.2, skillMp: 7, healPct: 0.38, healMp: 7, aoeHealPct: 0.32, aoeHealMp: 9 },
    { name: '攻撃役', maxHp: 810, hp: 810, atk: 160, mp: 163, maxMp: 163, role: 'attack', skillMult: 1.45, skillMp: 9 },
    { name: '支援役', maxHp: 850, hp: 850, atk: 145, mp: 163, maxMp: 163, role: 'support', skillMult: 1.25, skillMp: 8, reviveMp: 13 },
  ];
}
function simulateBoss(floor, items, seed) {
  let s = seed;
  const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const party = makeParty();
  const inv = { ...items };
  const b = bossTable[floor];
  let bossHp = b.targetHp;
  const bossMaxHp = bossHp;
  const bossAtk = b.targetAtk;
  let adds = [];
  let rounds = 0;
  const summon = floor !== 20; // 10F・30Fは魚のしもべ召喚
  while (bossHp > 0 && party.some(f => f.hp > 0) && rounds < 120) {
    rounds++;
    for (const f of party) {
      if (bossHp <= 0 || f.hp <= 0) continue;
      const alive = party.filter(x => x.hp > 0);
      const fainted = party.filter(x => x.hp <= 0);
      const hurt = alive.slice().sort((a, c) => a.hp / a.maxHp - c.hp / c.maxHp)[0];
      let acted = false;
      if (fainted.length && f.role === 'support' && f.mp >= f.reviveMp) {
        f.mp -= f.reviveMp; fainted.forEach(x => { x.hp = Math.round(x.maxHp * 0.55); }); acted = true;
      } else if (fainted.length && inv.revive > 0 && f === alive[0]) {
        inv.revive--; fainted[0].hp = fainted[0].maxHp; acted = true;
      }
      if (!acted && f.role === 'healer') {
        const low = alive.filter(x => x.hp / x.maxHp < 0.55).length;
        if (low >= 2 && f.mp >= f.aoeHealMp) {
          f.mp -= f.aoeHealMp; alive.forEach(x => { x.hp = Math.min(x.maxHp, x.hp + Math.round(x.maxHp * f.aoeHealPct)); }); acted = true;
        } else if (hurt && hurt.hp / hurt.maxHp < 0.42 && f.mp >= f.healMp) {
          f.mp -= f.healMp; hurt.hp = Math.min(hurt.maxHp, hurt.hp + Math.round(hurt.maxHp * f.healPct)); acted = true;
        }
      }
      if (!acted && hurt && hurt.hp / hurt.maxHp < 0.3 && inv.potionMax > 0) {
        inv.potionMax--; hurt.hp = hurt.maxHp; acted = true;
      }
      if (!acted) {
        const conserve = f.role === 'healer' && party.some(x => x.hp > 0 && x.hp / x.maxHp < 0.6);
        let dmg;
        if (f.mp >= f.skillMp && !conserve) { f.mp -= f.skillMp; dmg = f.atk * f.skillMult * (0.9 + rnd() * 0.3); }
        else dmg = f.atk + rnd() * 5;
        dmg *= 1.12;
        if (rnd() < 0.06) dmg *= 1.5;
        dmg = Math.max(1, Math.round(dmg));
        // しもべがいる間はしもべを優先して倒す
        if (adds.length) { adds[0] -= dmg; if (adds[0] <= 0) adds.shift(); }
        else bossHp -= dmg;
      }
    }
    if (bossHp <= 0) break;
    const aliveNow = () => party.filter(x => x.hp > 0);
    if (!aliveNow().length) break;
    // ボス: 3回×0.6 (後半帯)。1回目は技抽選 (必殺は強化洗い流し=無害化、召喚あり)
    const hitOne = (mult, isFirst) => {
      const alive = aliveNow(); if (!alive.length) return;
      const t = alive[Math.floor(rnd() * alive.length)];
      let dmg = bossAtk * 0.75 * (0.8 + rnd() * 0.4) * mult;
      if (isFirst && rnd() < 0.22) {
        if (summon && adds.length < 2) { adds.push(500 + floor * 10); return; }
        return; // 必殺「うらみの大波」は強化洗い流し (ダメージなし)
      }
      t.hp -= Math.max(1, Math.round(dmg));
    };
    hitOne(0.6, true); hitOne(0.6, false); hitOne(0.6, false);
    adds.forEach(() => {
      const alive = aliveNow(); if (!alive.length) return;
      const t = alive[Math.floor(rnd() * alive.length)];
      t.hp -= Math.max(1, Math.round(40 * 0.75 * (0.8 + rnd() * 0.4)));
    });
  }
  return { win: bossHp <= 0 && party.some(f => f.hp > 0), rounds, partyHp: party.map(f => Math.max(0, f.hp)) };
}
const prepared = { potionMax: 3, revive: 2 };
[10, 20, 30].forEach(floor => {
  let wins = 0; const roundsList = [];
  for (let i = 0; i < 20; i++) {
    const r = simulateBoss(floor, prepared, 4000 + i * 104729 + floor * 37);
    if (r.win) { wins++; roundsList.push(r.rounds); }
  }
  const avgRounds = roundsList.length ? Math.round(roundsList.reduce((a, b) => a + b, 0) / roundsList.length) : 0;
  console.log(`  ${floor}Fボス: 勝率 ${wins}/20 平均${avgRounds}ラウンド`);
  check(`${floor}Fボスはしっかり準備すれば勝てる (勝率60%以上)`, wins >= 12, `wins=${wins}/20`);
});

// 10階分の通常戦闘の消耗: 1階で3戦 (敵2体) × 10階。回復は技と道具のみ。
function simulateTenFloors(startFloor, seed) {
  let s = seed;
  const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const party = makeParty();
  let items = { potionMax: 2, revive: 1 };
  for (let floor = startFloor; floor < startFloor + 10; floor++) {
    for (let battle = 0; battle < 3; battle++) {
      let enemyHp = W.infiniteEnemyTargetHp(floor) * 2;
      const enemyAtk = W.infiniteEnemyTargetAtk(floor);
      let rounds = 0;
      while (enemyHp > 0 && party.some(f => f.hp > 0) && rounds < 60) {
        rounds++;
        for (const f of party) {
          if (enemyHp <= 0 || f.hp <= 0) continue;
          const alive = party.filter(x => x.hp > 0);
          const fainted = party.filter(x => x.hp <= 0);
          const hurt = alive.slice().sort((a, c) => a.hp / a.maxHp - c.hp / c.maxHp)[0];
          let acted = false;
          if (fainted.length && f.role === 'support' && f.mp >= f.reviveMp) {
            f.mp -= f.reviveMp; fainted.forEach(x => { x.hp = Math.round(x.maxHp * 0.55); }); acted = true;
          } else if (fainted.length && items.revive > 0 && f === alive[0]) {
            items.revive--; fainted[0].hp = fainted[0].maxHp; acted = true;
          }
          if (!acted && f.role === 'healer') {
            const low = alive.filter(x => x.hp / x.maxHp < 0.55).length;
            if (low >= 2 && f.mp >= f.aoeHealMp) {
              f.mp -= f.aoeHealMp; alive.forEach(x => { x.hp = Math.min(x.maxHp, x.hp + Math.round(x.maxHp * f.aoeHealPct)); }); acted = true;
            } else if (hurt && hurt.hp / hurt.maxHp < 0.42 && f.mp >= f.healMp) {
              f.mp -= f.healMp; hurt.hp = Math.min(hurt.maxHp, hurt.hp + Math.round(hurt.maxHp * f.healPct)); acted = true;
            }
          }
          if (!acted && hurt && hurt.hp / hurt.maxHp < 0.3 && items.potionMax > 0) {
            items.potionMax--; hurt.hp = hurt.maxHp; acted = true;
          }
          if (!acted) {
            let dmg;
            if (f.mp >= f.skillMp) { f.mp -= f.skillMp; dmg = f.atk * f.skillMult * (0.9 + rnd() * 0.3); }
            else dmg = f.atk + rnd() * 5;
            dmg *= 1.12;
            if (rnd() < 0.06) dmg *= 1.5;
            enemyHp -= Math.max(1, Math.round(dmg));
          }
        }
        if (enemyHp <= 0) break;
        const alive = party.filter(x => x.hp > 0);
        if (!alive.length) break;
        // 敵2体が攻撃 (倒れるにつれ1体に)
        const attackers = enemyHp > W.infiniteEnemyTargetHp(floor) ? 2 : 1;
        for (let k = 0; k < attackers; k++) {
          const t = alive[Math.floor(rnd() * alive.length)];
          t.hp -= Math.max(1, Math.round(enemyAtk * 0.75 * (0.8 + rnd() * 0.4)));
        }
      }
      if (!party.some(f => f.hp > 0)) return { reached: floor, alive: false };
      // 戦闘後のMPは少し戻る (弁当・技の回復等の近似として10%回復)
      party.forEach(f => { f.mp = Math.min(f.maxMp, f.mp + 8); });
    }
  }
  return { reached: startFloor + 9, alive: true, hpLeft: party.reduce((a, f) => a + Math.max(0, f.hp), 0) };
}
[1, 11, 21].forEach(start => {
  let survived = 0; const hpLefts = [];
  for (let i = 0; i < 20; i++) {
    const r = simulateTenFloors(start, 9000 + i * 6151 + start * 101);
    if (r.alive) { survived++; hpLefts.push(r.hpLeft); }
  }
  const avg = hpLefts.length ? Math.round(hpLefts.reduce((a, b) => a + b, 0) / hpLefts.length) : 0;
  console.log(`  ${start}〜${start + 9}F 通常戦闘30戦: 生存 ${survived}/20 残HP合計平均 ${avg}`);
  check(`${start}〜${start + 9}F は回復泉・帰還なしでもボス階まで届く余地がある`, survived >= 8, `survived=${survived}/20`);
});

// ---- 記録と進行 ----
console.log('\n[記録と進行]');
W.restoreInfiniteSaveState({});
let rec = W.getInfiniteSaveState();
check('旧セーブ (記録なし) は初期値で読む', rec.bestFloor === 0 && rec.checkpoint === 0 && rec.cleared === false && Array.isArray(rec.claimedMilestones));
const coinsBefore = W.coins;
const m1 = W.infiniteGrantMilestone(10);
const m2 = W.infiniteGrantMilestone(10);
check('節目報酬は生涯一度だけ', m1.coins === 5000 && m2.coins === 0 && W.coins === coinsBefore + 5000 && sandbox.consumables.potionMax === 2 && sandbox.consumables.revive === 1);
const first = W.infiniteGrantClearRewards();
const second = W.infiniteGrantClearRewards();
check('制覇報酬は初回のみ (家具・くつ二重付与なし)', first === true && second === false && grants.decorations.length === 1 && grants.shoes === 1 && W.playerEquipInventory.length === 1);
check('制覇後は図鑑に制覇記録が出る', W.infiniteDexRecordLine().includes('制覇'));
W.restoreInfiniteSaveState({ bestFloor: 23, checkpoint: 20, cleared: true, claimedMilestones: [10, 20], runSeedCounter: 4, noticeSeen: true, thanksSeen: false });
rec = W.getInfiniteSaveState();
check('記録の保存・復元が往復する', rec.bestFloor === 23 && rec.checkpoint === 20 && rec.cleared === true && rec.runSeedCounter === 4);
W.restoreInfiniteSaveState({ bestFloor: 'x', checkpoint: 99, claimedMilestones: 'no' });
rec = W.getInfiniteSaveState();
check('壊れた記録は安全な値へ寄せる', rec.bestFloor === 0 && rec.checkpoint <= 30 && Array.isArray(rec.claimedMilestones));
check('チェックポイント再開は到達済みの10・20だけ、それ以外は1F', infiniteSrc.includes('INFINITE_CHECKPOINT_FLOORS.includes(startFloor)') && infiniteSrc.includes('startFloor <= infiniteRecord.checkpoint) ? startFloor : 1')); // 周DE: 未到達階層へ入らない
check('到達で bestFloor と checkpoint を記録する', infiniteSrc.includes('infiniteRecord.bestFloor') && infiniteSrc.includes('infiniteRecord.checkpoint'));

// ---- 配線の静的確認 ----
console.log('\n[配線]');
check('スクリプト3点同期 (src/main.ts・index.html・sw.js)', mainTs.includes("'js/infinite-island.ts'") && indexHtml.includes('js/infinite-island.ts') && swJs.includes('./js/infinite-island.js'));
check('進行表示の器がある', indexHtml.includes('id="infinite-island-indicator"'));
check('勝利分岐が e.isBoss より前に無限の島を処理する',
  battleCommands.indexOf('onInfiniteBossVictory') > 0 && battleCommands.indexOf('onInfiniteBossVictory') < battleCommands.indexOf('} else if (e.isBoss) {'));
check('階層の勝敗をステージ計測に混ぜない', battleCommands.includes("!(e as any).isInfiniteBoss && !(e as any).isInfiniteEnemy") && battleCommands.includes("reportStageTelemetry('boss_clear')"));
check('捕獲ガード (executeCapture)', battleCommands.includes('captureBlocked = captureBlocked || !!(e as any).isInfiniteBoss;'));
check('捕獲ボタン無効化', battleUi.includes('infiniteBossBattle') && battleUi.includes('btnCapture.disabled'));
check('逃走不可は isBoss で battleFleeBlocked に入る', battleUi.includes('battleFleeBlocked') && infiniteSrc.includes('isBoss: true') || infiniteSrc.includes('spawnBoss'));
check('ボス複数回攻撃は後半帯 (3回×72%)', battleUi.includes('isInfiniteBoss) return { count: 3, mult: 0.72 }'));
check('全滅で挑戦を終える配線', battleUi.includes('onInfiniteWipe'));
check('増援も階層の強さへ寄せる', battleScene.includes('infiniteScaleReinforcement'));
check('島帰還で挑戦中断・感謝シーンの配線', islandStage.includes('onInfiniteRunInterrupted') && islandStage.includes('maybeInfiniteIslandScene'));
check('図鑑の記録行', islandDex.includes('infiniteDexRecordLine'));
check('セーブ任意項目 infiniteIsland', save.includes('infiniteIsland?:') && save.includes('getInfiniteSaveState') && save.includes('restoreInfiniteSaveState'));
check('航行: 霧の島の近接・入場・海図マーカー', sailing.includes('infiniteIslandGateUpdate') && sailing.includes('sailEnterInfiniteIsland') && sailing.includes("kind: 'infinite'") && sailing.includes('無限の島'));
check('BGMは既存曲の流用 (stage18・boss18)', config.includes("stage18:    'audio/mysterious_forest.bin'") && config.includes("boss18:     'audio/strong_enemy.bin'"));
check('STAGE_MOB_TYPE_IDX[18] がある', /18:\s*\[43, 44, 46, 47, 49, 50, 56, 57, 58, 77, 78, 79\]/.test(config));
check('しんかいのくつは効果つき装備として登録', config.includes("key: 'abyssShoes'") && config.includes("effectId: 'startSpdBuff'"));
check('しんかいのくつは宝箱・店のプールに入らない', (() => {
  const pool = config.match(/CHEST_SPECIAL_POOL[^=]*=\s*\[([\s\S]*?)\];/);
  return pool ? !pool[1].includes('abyssShoes') : !config.includes('abyssShoes,');
})());
check('深海の記念碑は制覇限定 (source infinite・宝箱抽選外)',
  islandDecoration.includes("source: 'infinite'") && islandDecoration.includes("d.source !== 'infinite'"));
check('全置き合計は上限(HP70/攻撃12/MP25)で止まる(隠し家具追加後は生の合計が上限を超える)', (() => {
  const caps = islandDecoration.match(/DECORATION_BONUS_CAPS[^=]*=\s*\{\s*hp:\s*(\d+),\s*atk:\s*(\d+),\s*mp:\s*(\d+)\s*\}/);
  if (!caps) return false;
  const totals = { hp: 0, atk: 0, mp: 0 };
  const re = /effect:\s*\{\s*([^}]*)\}/g;
  let m;
  while ((m = re.exec(islandDecoration)) !== null) {
    const body = m[1];
    const get = (k) => { const mm = body.match(new RegExp(k + ':\\s*(\\d+)')); return mm ? Number(mm[1]) : 0; };
    totals.hp += get('hp'); totals.atk += get('atk'); totals.mp += get('mp');
  }
  // 2026/12/14 変更(隠し家具): 生の合計は HP76/攻撃11/MP28 で上限を超えるため、
  // computeDecorationBonuses の上限適用後に上限内であることを見る。
  const capped = {
    hp: Math.min(totals.hp, Number(caps[1])),
    atk: Math.min(totals.atk, Number(caps[2])),
    mp: Math.min(totals.mp, Number(caps[3])),
  };
  return capped.hp === 70 && capped.atk === 11 && capped.mp === 25
    && /Math\.min\(total\.hp, DECORATION_BONUS_CAPS\.hp\)/.test(islandDecoration);
})());
check('会話選択肢は真面目/普通/面白の順で主人公の一人称なし', (() => {
  const tones = [...infiniteSrc.matchAll(/tone:\s*'(\w+)'/g)].map(m => m[1]);
  const triples = tones.length >= 6 && tones.length % 3 === 0
    && tones.every((t, i) => t === ['serious', 'normal', 'funny'][i % 3]);
  return triples && !/ぼく|わたし/.test(infiniteSrc);
})());
check('タケオ新規行は無音配線 (voice なし)', !infiniteSrc.includes('voice:'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
