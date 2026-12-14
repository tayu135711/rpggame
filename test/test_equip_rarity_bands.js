/*
  装備レア度の段階分け + 星4/星5固有効果 (2026/12/09) の回帰テスト
  ・入手経路ごとの「ステージ帯 × レア度」分布を固定する
    (金の宝箱 / 銀・ブロンズ / ボス固定品 / 目玉プール / 試練 / 協力 / 店)
  ・星5の入手率 (再戦5%・金の宝箱 0/1/2/4) とプールは不変であることを固定する
  ・星4以上の固有効果を実関数で検証する (戦闘ログ・境界・星4 vs 星5 比較)
  ・所持済みの星4/星5は読み込み時に新ステータスへ追随する (取り上げない)
  実行方法: node test/test_equip_rarity_bands.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const config = read('js/config.ts');
const maze = read('js/maze-generate.ts');
const partySrc = read('js/party.ts');
const battleUi = read('js/battle-ui.ts');
const battleCommands = read('js/battle-commands.ts');
const shop = read('js/island-shop.ts');
const dex = read('js/island-dex.ts');
const save = read('js/save.ts');
const coop = read('js/coop-battle.ts');
const village = read('js/village-town.ts');
const enemyTypesSrc = read('js/models-enemy-types.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

// ---- ソースからリテラル/関数を抜き出して評価する小物 (loot系テストと同じ流儀) ----
function extractLiteral(src, constName) {
  const start = src.indexOf(`const ${constName}`);
  if (start < 0) throw new Error(`const not found: ${constName}`);
  const eqMatch = src.slice(start).match(/=\s*[[{]/);
  if (!eqMatch) throw new Error(`literal not found: ${constName}`);
  const openCh = eqMatch[0].includes('[') ? '[' : '{';
  const closeCh = openCh === '[' ? ']' : '}';
  const bracket = start + eqMatch.index + eqMatch[0].indexOf(openCh);
  let depth = 0, quote = null, escaped = false, lineComment = false, blockComment = false;
  for (let i = bracket; i < src.length; i++) {
    const ch = src[i], next = src[i + 1];
    if (lineComment) { if (ch === '\n') lineComment = false; continue; }
    if (blockComment) { if (ch === '*' && next === '/') { blockComment = false; i++; } continue; }
    if (quote) {
      if (escaped) { escaped = false; continue; }
      if (ch === '\\') { escaped = true; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '/' && next === '/') { lineComment = true; continue; }
    if (ch === '/' && next === '*') { blockComment = true; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue; }
    if (ch === openCh) depth++;
    if (ch === closeCh) { depth--; if (depth === 0) return src.slice(bracket, i + 1); }
  }
  throw new Error(`unclosed literal: ${constName}`);
}
function evalLiteral(src, constName) {
  const literal = extractLiteral(src, constName);
  const expr = literal.startsWith('{') ? `(${literal})` : literal;
  const stripped = transformSync('eval.ts', expr);
  if (stripped.errors.length > 0) throw new Error(`型除去に失敗(${constName})`);
  const ctx = vm.createContext({});
  vm.runInContext(`this.__evaled = ${stripped.code}`, ctx);
  return ctx.__evaled;
}
function stripTypes(relFile) {
  const filename = path.join(root, relFile);
  const result = transformSync(filename, fs.readFileSync(filename, 'utf8'));
  if (result.errors.length > 0) throw new Error(`${relFile} の型除去に失敗`);
  return result.code;
}
function extractFunctionSource(source, functionName) {
  const start = source.search(new RegExp(`(?:async\\s+)?function\\s+${functionName}\\s*\\(`));
  if (start < 0) throw new Error(`Function not found: ${functionName}`);
  const paramStart = source.indexOf('(', start);
  let paramDepth = 0, paramEnd = -1, inQuote = null, isEscaped = false;
  for (let i = paramStart; i < source.length; i++) {
    const ch = source[i];
    if (inQuote) {
      if (isEscaped) { isEscaped = false; continue; }
      if (ch === '\\') { isEscaped = true; continue; }
      if (ch === inQuote) inQuote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { inQuote = ch; continue; }
    if (ch === '(') paramDepth++;
    if (ch === ')') { paramDepth--; if (paramDepth === 0) { paramEnd = i; break; } }
  }
  const bodyStart = source.indexOf('{', paramEnd >= 0 ? paramEnd : start);
  let depth = 0, quote = null, escaped = false, lineComment = false, blockComment = false;
  for (let i = bodyStart; i < source.length; i++) {
    const ch = source[i], next = source[i + 1];
    if (lineComment) { if (ch === '\n') lineComment = false; continue; }
    if (blockComment) { if (ch === '*' && next === '/') { blockComment = false; i++; } continue; }
    if (quote) {
      if (escaped) { escaped = false; continue; }
      if (ch === '\\') { escaped = true; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '/' && next === '/') { lineComment = true; i++; continue; }
    if (ch === '/' && next === '*') { blockComment = true; i++; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue; }
    if (ch === '{') depth++;
    if (ch === '}' && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error(`Unclosed function: ${functionName}`);
}
function loadFunctions(relFile, names, globals = {}) {
  const stripped = stripTypes(relFile);
  const code = names.map(n => extractFunctionSource(stripped, n)).join('\n');
  const ctx = { console, ...globals };
  vm.createContext(ctx);
  vm.runInContext(`${code}\nthis.__fns = { ${names.map(n => `${n}`).join(', ')} };`, ctx, { filename: relFile });
  return ctx.__fns;
}
// 決定的な乱数 (mulberry32)。分布テストを再現可能にする
function seededMath(seed) {
  let a = seed >>> 0;
  const random = () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { random, floor: Math.floor, max: Math.max, min: Math.min, round: Math.round };
}

// ---- 共通データ ----
const goldenTiers = evalLiteral(config, 'GOLDEN_CHEST_RARITY_TIERS');
const rarityWeights = evalLiteral(config, 'RARITY_WEIGHTS');
const statByRarity = evalLiteral(config, 'EQUIP_STAT_BY_RARITY');
const partBias = evalLiteral(config, 'EQUIP_PART_STAT_BIAS');
const effectDefs = evalLiteral(config, 'EFFECT_EQUIP_DEFS');
const skillDefs = evalLiteral(config, 'SKILL_CHANGE_EQUIP_DEFS');
const star4Plain = evalLiteral(config, 'STAR4_PLAIN_EFFECTS');
const star5Plain = evalLiteral(config, 'STAR5_PLAIN_EFFECTS_BY_PART');
const star5Named = evalLiteral(config, 'STAR5_NAMED_EFFECTS');
const fixedTable = evalLiteral(maze, 'BOSS_FIXED_DROP_TABLE');
const star5Table = evalLiteral(maze, 'BOSS_STAR5_DROP_TABLE');
const specialPool = evalLiteral(maze, 'CHEST_SPECIAL_POOL');
const exSkillDrops = evalLiteral(maze, 'EX_SKILL_CHANGE_DROP_BY_BASE_STAGE');
const exEffectDrops = evalLiteral(maze, 'EX_EFFECT_DROP_BY_BASE_STAGE');
const stageBossIdx = evalLiteral(config, 'STAGE_BOSS_TYPE_IDX');
const enemyTypesRegion = enemyTypesSrc.slice(enemyTypesSrc.indexOf('const ENEMY_TYPES'), enemyTypesSrc.indexOf('window.ENEMY_TYPES'));
const enemyNames = [...enemyTypesRegion.matchAll(/\{\s*name:\s*'([^']+)'/g)].map(m => m[1]);
const effectByKey = Object.fromEntries(effectDefs.map(d => [d.key, d]));
const skillByKey = Object.fromEntries(skillDefs.map(d => [d.key, d]));

const configFns = loadFunctions('js/config.ts',
  ['getEquipStat', 'getEffectEquipDef', 'getSkillChangeEquipDef', 'getEquipSpecialEffectLabel', 'getPlainEquipEffects', 'plainEquipEffectLabel', 'getEquipEffectLabels', 'getEquipSkillChangeLabel'],
  {
    EQUIP_STAT_BY_RARITY: statByRarity,
    EQUIP_PART_STAT_BIAS: partBias,
    EFFECT_EQUIP_DEFS: effectDefs,
    SKILL_CHANGE_EQUIP_DEFS: skillDefs,
    SPECIAL_EQUIP_EFFECT_LABELS: evalLiteral(config, 'SPECIAL_EQUIP_EFFECT_LABELS'),
    STAR4_PLAIN_EFFECTS: star4Plain,
    STAR5_PLAIN_EFFECTS_BY_PART: star5Plain,
    STAR5_NAMED_EFFECTS: star5Named,
    STAR5_PART_PROC_CHANCE: 0.35,
  });
const getEquipStat = configFns.getEquipStat;

/* ================= 金の宝箱の帯 ================= */
console.log('\n[equip-bands] 金の宝箱 (ボス再戦のランダム枠も同じティア)');
{
  const expected = [
    { minStage: 1, weights: [62, 32, 6, 0, 0] },
    { minStage: 5, weights: [34, 34, 31, 0, 1] },
    { minStage: 9, weights: [24, 28, 32, 14, 2] },
    { minStage: 13, weights: [14, 22, 28, 32, 4] },
  ];
  check('ティア表が段階分けどおり (星5の重み 0/1/2/4 は不変)',
    JSON.stringify(goldenTiers) === JSON.stringify(expected), JSON.stringify(goldenTiers));
  const rollFns = loadFunctions('js/config.ts', ['rollGoldenChestRarity', 'rollRarityCapped'], {
    GOLDEN_CHEST_RARITY_TIERS: goldenTiers,
    RARITY_WEIGHTS: rarityWeights,
    Math: seededMath(20261209),
  });
  const dist = (stage, n = 20000) => {
    const c = [0, 0, 0, 0, 0];
    for (let i = 0; i < n; i++) c[rollFns.rollGoldenChestRarity(stage) - 1]++;
    return c.map(v => v / n);
  };
  const near = (d, w) => w.every((x, i) => Math.abs(d[i] - x / 100) < 0.02);
  const d1 = dist(1), d4 = dist(4), d5 = dist(5), d8 = dist(8), d9 = dist(9), d12 = dist(12), d13 = dist(13), d16 = dist(16), d101 = dist(101);
  console.log(`  S1-4: ${d1.map(v => (v * 100).toFixed(1)).join('/')}  S5-8: ${d5.map(v => (v * 100).toFixed(1)).join('/')}  S9-12: ${d9.map(v => (v * 100).toFixed(1)).join('/')}  S13-16: ${d13.map(v => (v * 100).toFixed(1)).join('/')}`);
  check('ステージ1〜4: 星1〜2がメイン (星3は約6%・星4/5は出ない)',
    near(d1, [62, 32, 6, 0, 0]) && near(d4, [62, 32, 6, 0, 0]) && d1[3] === 0 && d1[4] === 0);
  check('ステージ5〜8: 星3がメイン級 (星4は出ない・星5は約1%)',
    near(d5, [34, 34, 31, 0, 1]) && near(d8, [34, 34, 31, 0, 1]) && d5[3] === 0);
  check('ステージ9〜12: 星4が出始める (約14%)',
    near(d9, [24, 28, 32, 14, 2]) && near(d12, [24, 28, 32, 14, 2]));
  check('ステージ13〜16: 星4がメイン級・星5は約4%',
    near(d13, [14, 22, 28, 32, 4]) && near(d16, [14, 22, 28, 32, 4]));
  check('イベントステージは13段扱い', near(d101, [14, 22, 28, 32, 4]));
  // 銀・ブロンズの上限抽選
  const capped = (cap, n = 20000) => {
    const c = [0, 0, 0, 0, 0];
    for (let i = 0; i < n; i++) c[rollFns.rollRarityCapped(cap) - 1]++;
    return c.map(v => v / n);
  };
  const c2 = capped(2), c3 = capped(3);
  check('ブロンズ上限 (星2): 星1約57%・星2約43%で星3以上は出ない',
    Math.abs(c2[0] - 40 / 70) < 0.02 && Math.abs(c2[1] - 30 / 70) < 0.02 && c2[2] === 0 && c2[3] === 0);
  check('銀上限 (星3): 星3約20%で星4以上は出ない',
    Math.abs(c3[2] - 18 / 88) < 0.02 && c3[3] === 0 && c3[4] === 0);
  check('銀の上限はステージ帯で決まる (1〜4=星2 / 5以降・イベント=星3)',
    maze.includes("const silverCap = (typeof currentStageNo === 'number' && (currentStageNo >= 100 || currentStageNo >= 5)) ? 3 : 2;")
    && maze.includes("rollRarityCapped(chestRarity === 'silver' ? silverCap : 2)"));
  check('ボス再戦のランダム枠も金のティアを使う (ソース)',
    maze.includes('rollGoldenChestRarity(currentStageNo)'));
}

/* ================= ボス固定品・試練・目玉・協力・店 ================= */
console.log('\n[equip-bands] 固定品・目玉プール・試練・協力・店');
{
  const bossNameAt = (stage) => stage === 11 ? enemyNames[40] : enemyNames[stageBossIdx[stage]];
  const fixedAt = (stage) => fixedTable[bossNameAt(stage)];
  check('固定品: ステージ1〜2は星2', [1, 2].every(s => fixedAt(s) && fixedAt(s).rarity === 2),
    JSON.stringify([1, 2].map(s => fixedAt(s))));
  check('固定品: ステージ3〜9は星3 (序盤〜中盤で星4を出さない)',
    [3, 4, 5, 6, 7, 8, 9].every(s => fixedAt(s) && fixedAt(s).rarity === 3),
    JSON.stringify([3, 4, 5, 6, 7, 8, 9].map(s => fixedAt(s) && fixedAt(s).rarity)));
  check('固定品: ステージ12・14・15は星4、固定星5の4品は不変',
    fixedAt(12).rarity === 4 && fixedAt(14).rarity === 4 && fixedAt(15).rarity === 4
    && [11, 13, 16, 17].every(s => fixedAt(s) && fixedAt(s).rarity === 5));
  check('固定品: イベント (101〜105) は後半扱いで星4',
    [101, 102, 103, 104, 105].every(s => fixedAt(s) && fixedAt(s).rarity === 4));
  check('目玉プールの解禁ステージが段階分けどおり',
    skillByKey.bravePendant.minStage === 5 && skillByKey.bigGameHook.minStage === 7
    && skillByKey.matchingRibbon.minStage === 13
    && effectByKey.cheerMantle.minStage === 8 && effectByKey.windSocks.minStage === 9
    && skillByKey.windBandana.minStage === 10 && skillByKey.danceHappi.minStage === 12
    && skillByKey.hokuhokuHat.minStage === 15
    && effectByKey.manpukuHat.minStage === 9 && effectByKey.moistNecklace.minStage === 11
    && effectByKey.stickyApron.minStage === 12);
  check('試練 (EX) の固定報酬は据え置き (挑戦コンテンツのため)',
    exSkillDrops[1] === 'bravePendant' && exSkillDrops[5] === 'bigGameHook'
    && exEffectDrops[3] === 'cheerMantle' && exEffectDrops[6] === 'windSocks' && exEffectDrops[8] === 'manpukuHat');
  check('星5の入手率は不変 (再戦5%・協力 25/50/75/再戦15)',
    /const BOSS_REMATCH_STAR5_CHANCE = 0\.05;/.test(config)
    && coop.includes("bossKey === 'easy' ? 0 : bossKey === 'normal' ? 0.25 : bossKey === 'hard' ? 0.5 : 0.75")
    && coop.includes(': 0.15;'));
  check('協力の装備抽選は星5効果品3品のまま (プール不変)',
    coop.includes("const keys = ['manpukuHat', 'moistNecklace', 'stickyApron'];"));
  check('ダイヤショップの星4装備はステージ10以降 (表示と購入の両方で止める)',
    shop.includes('isStageCleared(9)') && shop.includes('ステージ10で買えるよ')
    && shop.includes('この装備は ステージ10に進むと 買えるようになるよ'));
  // 村のぶきや: 実関数で帯を検証する
  const villageAt = (stageNo, themeRarity) => loadFunctions('js/village-town.ts', ['vtWares', 'vtMakeEquip'], {
    POTION_TIERS: [], REVIVE_TIERS: [], consumables: {},
    POTION_PRICE: 30, MP_POTION_PRICE: 30, REVIVE_PRICE: 100,
    vtStageNo: stageNo,
    vtIsCleared: () => true,
    VILLAGE_EQUIP_PRICE: { 1: 50, 2: 90, 3: 180, 4: 350, 5: 700 },
    playerEquipInventory: [],
    EQUIP_PREFIXES: { 1: ['ボロい'], 2: ['てつの'], 3: ['ぎんの'], 4: ['きんの'], 5: ['でんせつの'] },
    EQUIP_PART_NAMES: { '頭': 'ヘッドギア', '服': 'ブルージャケット', '足': 'ブーツ' },
    getEquipPartDisplayName: (part, rarity) => `${part}装備${rarity}`,
    getEquipStat,
    performance: { now: () => 1000 },
  }).vtWares('arms', { rarity: themeRarity });
  const maxStar = (wares) => Math.max(...wares.map(w => (w.desc.match(/★/g) || []).length));
  check('村のぶきや: ステージ3 (星3テーマ) でも星2まで', maxStar(villageAt(3, 3)) === 2);
  check('村のぶきや: ステージ6〜8 (星4テーマ) でも星3まで',
    maxStar(villageAt(6, 4)) === 3 && maxStar(villageAt(8, 4)) === 3);
  check('村のぶきや: ステージ12以降は星4まで (星5は置かない)',
    maxStar(villageAt(12, 5)) === 4 && maxStar(villageAt(13, 5)) === 4);
}

/* ================= 星4/星5の効果解決 ================= */
console.log('\n[equip-bands] 星4/星5固有効果の解決と表示');
{
  const plain = (item) => configFns.getPlainEquipEffects(item).map(e => e.effectId);
  check('星4: 頭=弱点+15% / 服=HP5%回復 / 足=MP+4',
    JSON.stringify(plain({ rarity: 4, part: '頭', name: 'きんの冠' })) === JSON.stringify(['weaknessUp'])
    && JSON.stringify(plain({ rarity: 4, part: '服', name: 'きんの服' })) === JSON.stringify(['regenPlain'])
    && JSON.stringify(plain({ rarity: 4, part: '足', name: 'きんのくつ' })) === JSON.stringify(['mpRegen'])
    && star4Plain['頭'].weaknessMult === 1.15 && star4Plain['服'].regenPct === 0.05 && star4Plain['足'].mpRegen === 4);
  check('星5: 頭=弱点+70% / 服=HP15%+MP6 / 足=状態異常無効+反撃40%・100% (2026/12/14 異次元強化)',
    JSON.stringify(plain({ rarity: 5, part: '頭', name: 'でんせつの冠' })) === JSON.stringify(['weaknessUpStrong'])
    && JSON.stringify(plain({ rarity: 5, part: '服', name: 'でんせつの服' })) === JSON.stringify(['regenStrong'])
    && JSON.stringify(plain({ rarity: 5, part: '足', name: 'でんせつのくつ' })) === JSON.stringify(['statusGuardCounter'])
    && star5Plain['頭'].weaknessMult === 1.70 && star5Plain['服'].regenPct === 0.15 && star5Plain['服'].mpRegen === 6
    && star5Plain['足'].counterChance === 0.4 && star5Plain['足'].counterMult === 1.0);
  check('星5名前つき: 再生のマント=復活60% / のこりび=HP20%+MP10 / 黄金帽=全体バフ+40% / 氷結のティアラ=無効+弱点',
    JSON.stringify(plain({ rarity: 5, part: '服', name: '再生のマント' })) === JSON.stringify(['reviveOnce'])
    && star5Named['再生のマント'][0].revivePct === 0.6 && star5Named['のこりびのマント'][0].regenPct === 0.20 && star5Named['のこりびのマント'][0].mpRegen === 10
    && star5Named['船長の黄金帽'][0].buffMult === 1.4 && star5Named['船長の黄金帽'][0].buffTurns === 4
    && JSON.stringify(plain({ rarity: 5, part: '頭', name: '船長の黄金帽' })) === JSON.stringify(['partyStartBuff'])
    && JSON.stringify(plain({ rarity: 5, part: '頭', name: '氷結のティアラ' })) === JSON.stringify(['statusGuardCounter', 'weaknessUpStrong']));
  check('星3以下・効果品・特技変更品には通常固有効果を重ねない',
    plain({ rarity: 3, part: '頭', name: 'ぎんの冠' }).length === 0
    && plain({ rarity: 5, part: '頭', name: 'まんぷくの帽子', effectEquipKey: 'manpukuHat' }).length === 0
    && plain({ rarity: 5, part: '頭', name: 'かぜのバンダナ', skillChangeKey: 'windBandana' }).length === 0);
  check('栄養の余韻つき星4にも部位効果が付く (余韻と併用)',
    JSON.stringify(plain({ rarity: 4, part: '服', name: '栄養の余韻の服', specialEffect: 'nutritionEcho' })) === JSON.stringify(['regenPlain']));
  const labels4 = configFns.getEquipEffectLabels({ rarity: 4, part: '服', name: '栄養の余韻の服', specialEffect: 'nutritionEcho' });
  const labels5 = configFns.getEquipEffectLabels({ rarity: 5, part: '足', name: 'でんせつのくつ' });
  const labelsNamed = configFns.getEquipEffectLabels({ rarity: 5, part: '服', name: '再生のマント' });
  check('表示文: 星4は余韻+回復、星5足は無効反撃+先制35%、再生のマントは復活60%+服ガード35%',
    labels4.some(l => l.includes('栄養の余韻')) && labels4.some(l => l.includes('最大HPの5%'))
    && labels5.some(l => l.includes('状態異常を受けず')) && labels5.some(l => l.includes('35%で先制'))
    && labelsNamed.some(l => l.includes('最大HPの60%で復活')) && labelsNamed.some(l => l.includes('35%でダメージが半分')),
    JSON.stringify({ labels4, labels5, labelsNamed }));
  check('表示経路: 装備画面・宝箱・店が getEquipEffectLabels を使う',
    dex.includes('getEquipEffectLabels(item)') && maze.includes('getEquipEffectLabels(newEquip)')
    && shop.includes('getEquipEffectLabels(newEquip)'));
  check('星5ステータスは異次元 (hp60/atk25 = 星4の5倍、2026/12/14)、星4以下は不変',
    statByRarity[5].hp === 60 && statByRarity[5].atk === 25
    && statByRarity[4].hp === 12 && statByRarity[4].atk === 5
    && statByRarity[3].hp === 7 && statByRarity[2].hp === 4 && statByRarity[1].hp === 2);
  check('星5の部位効果 (2回攻撃/服ガード/先制) は35% (2026/12/14 異次元強化、表示と判定が同じ定数)',
    config.includes('const STAR5_PART_PROC_CHANCE = 0.35;')
    && battleCommands.includes('window.STAR5_PART_PROC_CHANCE')
    && (battleUi.match(/window\.STAR5_PART_PROC_CHANCE/g) || []).length >= 4
    && battleUi.includes('35%の確率で先制'));
}

/* ================= 戦闘ログ検証 (実関数) ================= */
console.log('\n[equip-bands] 戦闘ログ検証 (星4/星5効果の実関数)');
{
  const logs = [];
  const nutrients = [];
  const defeated = [];
  const partyFns = loadFunctions('js/party.ts',
    ['getEquippedEffectEquips', 'getFighterEquipEffects', 'getEquipWeaknessDamageMult', 'getEquipStatusGuardItem', 'equipStatusGuardLog', 'equipEffectLog', 'applyBattleStartEquipEffects', 'applyEquipRegenTick', 'maybeApplyEquipDebuffOnHit', 'maybeEquipCounterAttack', 'applyEquipReviveOnce', 'refreshHighRarityEquipStats'],
    {
      getEffectEquipDef: (k) => effectByKey[k] || null,
      getPlainEquipEffects: configFns.getPlainEquipEffects,
      getEquipStat,
      getAllFighters: () => partyFns._fighters,
      log: (m) => logs.push(m),
      escapeHtml: (s) => s,
      addNutrient: (n) => nutrients.push(n),
      findModelFor: () => ({ mesh: true }),
      Math: seededMath(777),
      playerEquipInventory: [],
      TRAINER: null,
      party: [],
      box: [],
      window: {
        getNutritionBuffer: () => partyFns._buffer,
        skillLogBuffApplied: () => {},
        updateNutritionBattleUI: () => {},
        updateAllyHpList: () => {},
        updateHpBar: () => {},
        spawnHealEffect: () => {},
        showDamagePopup: () => {},
        enemyMeshFor: () => null,
        handleEnemyDefeated: (e) => defeated.push(e),
        triggerReviveVisual: () => {},
        triggerSupportTargetReaction: () => {},
      },
    });
  const mk = (name, equips, extra = {}) => ({
    name, hp: 200, maxHp: 200, mp: 10, maxMp: 30, atk: 40,
    atkBuffMult: 1, atkBuffTurns: 0, spdBuffMult: 1, spdBuffTurns: 0,
    equips, ...extra,
  });
  const plain4 = (part) => ({ name: `星4${part}`, part, rarity: 4 });
  const plain5 = (part, name) => ({ name: name || `星5${part}`, part, rarity: 5 });

  // 弱点倍率
  check('弱点倍率: 星4頭=1.15 / 星5頭=1.70 / 氷結のティアラ=1.70 / 無し=1',
    partyFns.getEquipWeaknessDamageMult(mk('A', { '頭': plain4('頭'), '服': null, '足': null })) === 1.15
    && partyFns.getEquipWeaknessDamageMult(mk('B', { '頭': plain5('頭'), '服': null, '足': null })) === 1.70
    && partyFns.getEquipWeaknessDamageMult(mk('C', { '頭': plain5('頭', '氷結のティアラ'), '服': null, '足': null })) === 1.70
    && partyFns.getEquipWeaknessDamageMult(mk('D', { '頭': null, '服': null, '足': null })) === 1);
  check('弱点倍率は弱点ヒット時だけ掛かる (battle-commands の配線)',
    battleCommands.includes('weakEquipMult') && battleCommands.includes('affinity > 1.0 && typeof getEquipWeaknessDamageMult'));

  // 回復 (星4服5% / 星5服15%+MP6 / 星4足MP4 / 上限25%・MP12 / 倒れた味方は復活しない)
  partyFns._fighters = [
    mk('星4服', { '頭': null, '服': plain4('服'), '足': null }, { hp: 100, mp: 10 }),
    mk('星5服', { '頭': null, '服': plain5('服'), '足': null }, { hp: 100, mp: 10 }),
    mk('星4足', { '頭': null, '服': null, '足': plain4('足') }, { hp: 100, mp: 10 }),
    mk('倒れた味方', { '頭': null, '服': plain5('服'), '足': null }, { hp: 0, mp: 10 }),
    mk('満タン', { '頭': null, '服': plain5('服'), '足': plain4('足') }, { hp: 200, mp: 30 }),
  ];
  logs.length = 0;
  partyFns.applyEquipRegenTick();
  const [f4, f5, f4f, fDown, fFull] = partyFns._fighters;
  check('回復: 星4服はHP+10 (5%)、星5服はHP+30 (15%) とMP+6、星4足はMP+4',
    f4.hp === 110 && f4.mp === 10 && f5.hp === 130 && f5.mp === 16 && f4f.hp === 100 && f4f.mp === 14,
    JSON.stringify(partyFns._fighters.map(f => [f.name, f.hp, f.mp])));
  check('回復の境界: 倒れた味方は復活せず、満タンは超えない',
    fDown.hp === 0 && fFull.hp === 200 && fFull.mp === 30);
  check('回復が戦闘ログに出る (装備名と回復量)',
    logs.some(l => l.includes('星4服') && l.includes('HPが 10 回復した'))
    && logs.some(l => l.includes('星5服') && l.includes('HPが 30 回復した'))
    && logs.some(l => l.includes('MPが 6 回復した'))
    && logs.some(l => l.includes('MPが 4 回復した')), JSON.stringify(logs));
  // 重ね掛け上限: うるおい(15%+MP8) + 星5服(15%+MP6) + 星4足(MP4) → HP25%上限・MP12上限
  partyFns._fighters = [mk('重ね掛け', {
    '頭': { effectEquipKey: 'moistNecklace', name: 'うるおいの首飾り', part: '頭', rarity: 5 },
    '服': plain5('服'), '足': plain4('足'),
  }, { hp: 100, mp: 0 })];
  partyFns.applyEquipRegenTick();
  check('回復の重ね掛けは HP25% (50)・MP12 が上限',
    partyFns._fighters[0].hp === 150 && partyFns._fighters[0].mp === 12,
    JSON.stringify(partyFns._fighters[0]));

  // 戦闘開始: 全体バフ (船長の黄金帽) と栄養素3個 (まんぷくの帽子)
  partyFns._buffer = [];
  partyFns._fighters = [
    mk('船長帽', { '頭': plain5('頭', '船長の黄金帽'), '服': null, '足': null }),
    mk('味方', { '頭': { effectEquipKey: 'manpukuHat', name: 'まんぷくの帽子', part: '頭', rarity: 5 }, '服': null, '足': null }),
    mk('倒れた味方', { '頭': null, '服': null, '足': null }, { hp: 0 }),
  ];
  logs.length = 0; nutrients.length = 0;
  partyFns.applyBattleStartEquipEffects();
  check('戦闘開始: 船長の黄金帽で生存者全員に攻撃+40%・4ターン (倒れた味方は対象外)',
    partyFns._fighters[0].atkBuffMult === 1.4 && partyFns._fighters[0].atkBuffTurns === 4
    && partyFns._fighters[1].atkBuffMult === 1.4 && partyFns._fighters[2].atkBuffMult === 1);
  check('戦闘開始: まんぷくの帽子で栄養素が3個増え、ログに出る',
    nutrients.length === 3 && logs.some(l => l.includes('まんぷくの帽子') && l.includes('増えた'))
    && logs.some(l => l.includes('船長の黄金帽') && l.includes('みかた全員')), JSON.stringify(logs));

  // 状態異常無効 + 反撃
  const guarded = mk('無効足', { '頭': null, '服': null, '足': plain5('足') }, { atk: 40 });
  check('状態異常無効の装備を引ける (星5足 / 氷結のティアラ)',
    !!partyFns.getEquipStatusGuardItem(guarded)
    && !!partyFns.getEquipStatusGuardItem(mk('ティアラ', { '頭': plain5('頭', '氷結のティアラ'), '服': null, '足': null }))
    && !partyFns.getEquipStatusGuardItem(mk('通常', { '頭': plain4('頭'), '服': null, '足': plain4('足') })));
  logs.length = 0;
  partyFns.equipStatusGuardLog(guarded);
  check('状態異常をはね返したログが出る', logs.some(l => l.includes('状態異常を はね返した')));
  check('状態異常無効は通常・アリーナ・必殺技の付与経路で効く (ソース)',
    battleUi.includes('getEquipStatusGuardItem(target)') && battleUi.includes('ultimateConfuseChance')
    && battleUi.includes('statusGuarded'));
  // 反撃: 決定的乱数で 40% の当たり/外れと撃破処理を確認する
  const counterFns = (rand) => loadFunctions('js/party.ts',
    ['getEquippedEffectEquips', 'getFighterEquipEffects', 'equipEffectLog', 'maybeEquipCounterAttack'],
    {
      getEffectEquipDef: (k) => effectByKey[k] || null,
      getPlainEquipEffects: configFns.getPlainEquipEffects,
      log: (m) => logs.push(m),
      escapeHtml: (s) => s,
      Math: { random: () => rand, floor: Math.floor, max: Math.max, min: Math.min, round: Math.round },
      window: { showDamagePopup: () => {}, updateHpBar: () => {}, enemyMeshFor: () => null, handleEnemyDefeated: (e) => defeated.push(e) },
    });
  logs.length = 0; defeated.length = 0;
  const enemyA = { hp: 100, type: { name: 'テスト敵' } };
  counterFns(0.1).maybeEquipCounterAttack(guarded, enemyA);
  check('反撃: 40%に当たれば攻撃力の100% (40) を返しログに出る',
    enemyA.hp === 60 && logs.some(l => l.includes('反撃') && l.includes('40 のダメージ')), JSON.stringify(enemyA));
  const enemyB = { hp: 100, type: { name: 'テスト敵' } };
  counterFns(0.9).maybeEquipCounterAttack(guarded, enemyB);
  check('反撃: 外れればダメージ無し', enemyB.hp === 100);
  const enemyC = { hp: 15, type: { name: 'テスト敵' } };
  counterFns(0.1).maybeEquipCounterAttack(guarded, enemyC);
  check('反撃で倒したら撃破処理が走る', enemyC.hp === 0 && defeated.includes(enemyC));
  const downGuarded = mk('倒れた無効足', { '頭': null, '服': null, '足': plain5('足') }, { hp: 0 });
  const enemyD = { hp: 100, type: { name: 'テスト敵' } };
  counterFns(0.1).maybeEquipCounterAttack(downGuarded, enemyD);
  check('反撃: 倒れた味方は反撃しない', enemyD.hp === 100);
  check('反撃は敵の行動経路から呼ばれる (通常・アリーナ・必殺技)',
    (battleUi.match(/maybeEquipCounterAttack/g) || []).length >= 3);

  // 復活 (再生のマント): 全滅判定の前に1回だけ60%
  partyFns._fighters = [
    mk('再生持ち', { '頭': null, '服': plain5('服', '再生のマント'), '足': null }, { hp: 0 }),
    mk('通常の倒れた味方', { '頭': null, '服': plain5('服'), '足': null }, { hp: 0 }),
  ];
  logs.length = 0;
  partyFns.applyBattleStartEquipEffects(); // 復活フラグのリセット経路も通す
  const revived1 = partyFns.applyEquipReviveOnce();
  check('復活: 再生のマント持ちだけ最大HPの60% (120) で復活しログに出る',
    revived1 === 1 && partyFns._fighters[0].hp === 120 && partyFns._fighters[1].hp === 0
    && logs.some(l => l.includes('再生のマント') && l.includes('ふっかつした')), JSON.stringify(logs));
  partyFns._fighters[0].hp = 0;
  const revived2 = partyFns.applyEquipReviveOnce();
  check('復活: 戦闘中1回だけ (2回目は復活しない)', revived2 === 0 && partyFns._fighters[0].hp === 0);
  check('復活は全滅判定の前に呼ばれる (finishRoundBookkeeping の配線)',
    battleUi.indexOf('window.applyEquipReviveOnce()') > battleUi.indexOf('function finishRoundBookkeeping')
    && battleUi.indexOf('window.applyEquipReviveOnce()') < battleUi.indexOf('const stillAlive', battleUi.indexOf('function finishRoundBookkeeping')));

  // 所持済みの追随 (星5強化・効果品の割引廃止)
  const oldStar5 = { id: 1, name: 'でんせつの冠', part: '頭', rarity: 5, hpBonus: 14, atkBonus: 10 };
  const oldEffect = { id: 2, name: 'まんぷくの帽子', part: '頭', rarity: 5, effectEquipKey: 'manpukuHat', hpBonus: 8, atkBonus: 7 };
  const oldStar3 = { id: 3, name: 'ぎんの冠', part: '頭', rarity: 3, hpBonus: 5, atkBonus: 4 };
  const owner = mk('装備者', { '頭': oldStar5, '服': null, '足': null }, { hp: 100, maxHp: 200, atk: 50 });
  const refreshFns = loadFunctions('js/party.ts', ['refreshHighRarityEquipStats'], {
    getEquipStat,
    getEffectEquipDef: (k) => effectByKey[k] || null,
    playerEquipInventory: [oldStar5, oldEffect, oldStar3],
    TRAINER: owner,
    party: [],
    box: [],
  });
  refreshFns.refreshHighRarityEquipStats();
  const newStar5 = getEquipStat('頭', 5);
  check('所持済み星5は新ステータスへ追随し、装備者の最大HP・攻撃力も差分だけ増える',
    oldStar5.hpBonus === newStar5.hp && oldStar5.atkBonus === newStar5.atk
    && owner.maxHp === 200 + (newStar5.hp - 14) && owner.atk === 50 + (newStar5.atk - 10)
    && owner.hp === 100 + (newStar5.hp - 14),
    JSON.stringify({ oldStar5, owner: { hp: owner.hp, maxHp: owner.maxHp, atk: owner.atk } }));
  check('所持済みの効果品も星5スケールへ追随し、星3は入手時の数値のまま',
    oldEffect.hpBonus === newStar5.hp && oldEffect.atkBonus === newStar5.atk
    && oldStar3.hpBonus === 5 && oldStar3.atkBonus === 4);
  check('追随は読み込み時に1回呼ばれる (save.ts の配線)',
    save.includes('window.refreshHighRarityEquipStats()'));
}

/* ================= 星4 vs 星5 の戦闘比較 ================= */
console.log('\n[equip-bands] 星4装備時 vs 星5装備時 (ボス戦シミュレーション)');
{
  // 標準モデル: 攻撃力40・最大HP200・MP30の味方1人が、弱点属性で
  // ボス (HP1500・攻撃力30) と戦う。毎ラウンド通常攻撃 (弱点1.5倍・会心5%)、
  // ボスは毎ラウンド30ダメージ (星5服は35%で半減)。回復はラウンド終了時。
  // 星4セット = 頭(弱点1.15)+服(HP5%)+足(MP4)。星5セット = 頭(弱点1.70)+
  // 服(HP15%+MP6)+足(無効+反撃40%×100%)。ステータス補正も含める (2026/12/14)。
  const simBoss = (rarity, trials = 4000) => {
    const stat = { '頭': getEquipStat('頭', rarity), '服': getEquipStat('服', rarity), '足': getEquipStat('足', rarity) };
    const weakMult = rarity === 5 ? 1.70 : 1.15;
    const regenPct = rarity === 5 ? 0.15 : 0.05;
    let turnsTotal = 0, dealtTotal = 0, takenTotal = 0, wins = 0;
    const rng = seededMath(rarity === 5 ? 555 : 444);
    for (let t = 0; t < trials; t++) {
      const maxHp = 200 + stat['頭'].hp + stat['服'].hp + stat['足'].hp;
      const atk = 40 + stat['頭'].atk + stat['服'].atk + stat['足'].atk;
      let hp = maxHp, bossHp = 1500, turns = 0, dealt = 0, taken = 0;
      while (bossHp > 0 && hp > 0 && turns < 60) {
        turns++;
        let dmg = (atk + rng.random() * 5) * 1.5 * weakMult;
        if (rng.random() < 0.05) dmg *= 1.7;
        if (rarity === 5 && rng.random() < 0.35) dmg += (atk + rng.random() * 5) * 1.5 * weakMult; // 星5頭の2回攻撃35%
        dmg = Math.round(dmg);
        bossHp -= dmg; dealt += dmg;
        if (bossHp <= 0) break;
        let bossDmg = 30;
        if (rarity === 5 && rng.random() < 0.35) bossDmg = Math.round(bossDmg * 0.5); // 星5服ガード35%
        hp -= bossDmg; taken += bossDmg;
        if (rarity === 5 && hp > 0 && rng.random() < 0.4) { // 反撃
          const counter = Math.round(atk * 1.0);
          bossHp -= counter; dealt += counter;
          if (bossHp <= 0) break;
        }
        if (hp > 0) hp = Math.min(maxHp, hp + Math.round(maxHp * regenPct));
      }
      turnsTotal += turns; dealtTotal += dealt; takenTotal += taken;
      if (bossHp <= 0 && hp > 0) wins++;
    }
    return { turns: turnsTotal / trials, dealt: dealtTotal / trials, taken: takenTotal / trials, winRate: wins / trials };
  };
  const s4 = simBoss(4);
  const s5 = simBoss(5);
  console.log(`  星4セット: 平均${s4.turns.toFixed(1)}ターン / 与ダメージ${s4.dealt.toFixed(0)} / 被ダメージ${s4.taken.toFixed(0)} / 勝率${(s4.winRate * 100).toFixed(0)}%`);
  console.log(`  星5セット: 平均${s5.turns.toFixed(1)}ターン / 与ダメージ${s5.dealt.toFixed(0)} / 被ダメージ${s5.taken.toFixed(0)} / 勝率${(s5.winRate * 100).toFixed(0)}%`);
  check('星5セットは星4セットよりずっと速く倒せる (異次元だが1ターン終了ではない)',
    s5.turns < s4.turns * 0.6 && s5.turns >= 3, `星4=${s4.turns.toFixed(1)} 星5=${s5.turns.toFixed(1)}`);
  check('星5セットは被ダメージが少なく勝率が高い',
    s5.taken < s4.taken && s5.winRate >= s4.winRate,
    `被ダメ 星4=${s4.taken.toFixed(0)} 星5=${s5.taken.toFixed(0)} / 勝率 星4=${s4.winRate.toFixed(2)} 星5=${s5.winRate.toFixed(2)}`);
  // 星5を1〜2個だけ付けてもボス戦が即終了しないこと
  const oneStar5Turns = (() => {
    const stat = getEquipStat('頭', 5);
    const atk = 40 + stat.atk;
    let total = 0;
    const rng = seededMath(999);
    for (let t = 0; t < 4000; t++) {
      let bossHp = 1500, turns = 0;
      while (bossHp > 0 && turns < 60) {
        turns++;
        let dmg = (atk + rng.random() * 5) * 1.5 * 1.70;
        if (rng.random() < 0.05) dmg *= 1.7;
        if (rng.random() < 0.35) dmg += (atk + rng.random() * 5) * 1.5 * 1.70;
        bossHp -= Math.round(dmg);
      }
      total += turns;
    }
    return total / 4000;
  })();
  console.log(`  星5頭1個のみ: 平均${oneStar5Turns.toFixed(1)}ターン`);
  check('星5を1個付けてもボス戦は即終了しない (平均4ターン以上)', oneStar5Turns >= 4, oneStar5Turns.toFixed(1));
}

console.log(`\n装備レア度段階分けテスト: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
