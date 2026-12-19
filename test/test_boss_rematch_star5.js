/*
  ボス再戦の星5抽選 (2026/12/09・星5の希少化) の回帰テスト
  ・ボスの金の宝箱は初回=証のみ、再戦=装備1品 (一宝箱には一景品は不変)
  ・再戦の装備1品の枠の中で、確率 BOSS_REMATCH_STAR5_CHANCE で
    未所持の星5プールから1品が出る (格上げ)。天井保証は付けない
  ・外れたら従来どおり 再戦表→ボス固定ドロップ(未所持)→ランダム
  ・プールは所持済みを除く (重複なし)。解禁はホームステージ/minStage 以降
  ・試練(EX)の報酬箱は確定優先のまま (この抽選は通常ボスの再戦だけ)
  実行方法: node test/test_boss_rematch_star5.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const config = read('js/config.ts');
const maze = read('js/maze-generate.ts');
const enemyTypesSrc = read('js/models-enemy-types.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

// ---- ソースからリテラル/関数を抜き出して評価する小物 (test_loot_star5_effects.js と同じ流儀) ----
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
    if (ch === ')') {
      paramDepth--;
      if (paramDepth === 0) { paramEnd = i; break; }
    }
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

// ---- 共通データ ----
const fixedTable = evalLiteral(maze, 'BOSS_FIXED_DROP_TABLE');
const star5Table = evalLiteral(maze, 'BOSS_STAR5_DROP_TABLE');
const skillDefs = evalLiteral(config, 'SKILL_CHANGE_EQUIP_DEFS');
const effectDefs = evalLiteral(config, 'EFFECT_EQUIP_DEFS');
const stageBossIdx = evalLiteral(config, 'STAGE_BOSS_TYPE_IDX');
const effectByKey = Object.fromEntries(effectDefs.map(d => [d.key, d]));
const enemyTypesRegion = enemyTypesSrc.slice(enemyTypesSrc.indexOf('const ENEMY_TYPES'), enemyTypesSrc.indexOf('window.ENEMY_TYPES'));
const enemyNames = [...enemyTypesRegion.matchAll(/\{\s*name:\s*'([^']+)'/g)].map(m => m[1]);
const fakeTypes = enemyNames.map(n => ({ name: n }));

const chanceMatch = config.match(/const BOSS_REMATCH_STAR5_CHANCE = ([0-9.]+);/);
const CHANCE = chanceMatch ? parseFloat(chanceMatch[1]) : NaN;

console.log('\n[boss-rematch-star5] 監査の固定 (星5の総数と確率の根拠)');
{
  const fixedStar5 = [...new Map(Object.values(fixedTable).filter(v => v.rarity === 5).map(v => [v.name, v])).values()]; // 旧/新ボスで同じ品を共有
  const plainBoss = [...new Map(Object.values(star5Table).filter(v => !v.effectEquipKey).map(v => [v.name, v])).values()];
  const variants = [...new Set(Object.values(star5Table).filter(v => v.effectEquipKey).map(v => v.plainName))];
  // gateMantle (おうごんのゲートマント) はボスラッシュ20連戦制覇限定のため
  // 再戦抽選プールの対象外 (入手は制覇報酬のみ)。プールの母数には入れない
  // 2026/12/10 追加(無限の島): abyssShoes も制覇限定で抽選プールには入らない
  const effectStar5 = effectDefs.filter(d => d.rarity === 5 && d.key !== 'gateMantle' && d.key !== 'abyssShoes');
  const skillStar5 = skillDefs.filter(d => d.rarity === 5);
  check('名前つき星5は全31品 (固定4 + ボス表16 + 振り替え5 + 効果3 + 特技変更3)',
    fixedStar5.length === 4 && plainBoss.length === 16 && variants.length === 5
    && effectStar5.length === 3 && skillStar5.length === 3
    && fixedStar5.length + plainBoss.length + variants.length + effectStar5.length + skillStar5.length === 31,
    JSON.stringify({ f: fixedStar5.length, p: plainBoss.length, v: variants.length, e: effectStar5.length, s: skillStar5.length }));
  const poolUniverse = plainBoss.length + variants.length + effectStar5.length + skillStar5.length;
  check('抽選プールの対象は27品 (固定星5の4品は確定経路のため除く)', poolUniverse === 27, String(poolUniverse));
  check('確率は定数1か所で 0.05 (数%程度・調整はこの定数だけ)',
    CHANCE === 0.05 && (config.match(/const BOSS_REMATCH_STAR5_CHANCE = /g) || []).length === 1
    && (maze.match(/const BOSS_REMATCH_STAR5_CHANCE = /g) || []).length === 0,
    String(CHANCE));
  const expected = poolUniverse / CHANCE;
  check('全種収集の期待再戦は数百回オーダー (27/0.05=540回)',
    expected >= 300 && expected <= 900, String(expected));
}

// ---- 実関数を読み込んで抽選を検証する ----
function makeFns({ chance = CHANCE, stage = 17, ownedNames = new Set(), inventory = [], bossName = 'バースデーケーキ王' } = {}) {
  return loadFunctions('js/maze-generate.ts',
    ['bossHomeStageForStar5', 'resolveBossStar5SpecForBoss', 'getBossRematchStar5Pool', 'rollBossRematchStar5', 'resolveBossRematchEquipSpec'],
    {
      BOSS_REMATCH_STAR5_CHANCE: chance,
      BOSS_STAR5_DROP_TABLE: star5Table,
      BOSS_FIXED_DROP_TABLE: fixedTable,
      STAGE_BOSS_TYPE_IDX: stageBossIdx,
      ENEMY_TYPES: fakeTypes,
      SKILL_CHANGE_EQUIP_DEFS: skillDefs,
      currentStageNo: stage,
      playerEquipInventory: inventory,
      ownsEquipNamed: (name) => ownedNames.has(name),
      getEffectEquipDef: (key) => effectByKey[key] || null,
      resolveBossNameForRewardChest: () => bossName,
    });
}

console.log('\n[boss-rematch-star5] 抽選の境界 (p=0 / p=1)');
{
  const f0 = makeFns({ chance: 0 });
  let hits0 = 0;
  for (let i = 0; i < 200; i++) if (f0.rollBossRematchStar5({})) hits0++;
  check('p=0 では星5は出ない', hits0 === 0, String(hits0));
  check('p=0 の再戦は固定ドロップ(未所持)になる', f0.resolveBossRematchEquipSpec({})?.name === '王のろうそく冠');

  const f1 = makeFns({ chance: 1 });
  let hits1 = 0;
  for (let i = 0; i < 200; i++) {
    const r = f1.rollBossRematchStar5({});
    if (r && r.fromStar5Lottery === true && r.rarity === 5) hits1++;
  }
  check('p=1 では必ず星5プールから1品出る (fromStar5Lottery付き)', hits1 === 200, String(hits1));
  check('p=1 では固定品が未所持でも星5抽選が先 (装備枠の格上げ)',
    f1.resolveBossRematchEquipSpec({})?.fromStar5Lottery === true);

  const allOwned = new Set([
    ...Object.values(star5Table).flatMap(s => [s.name, s.plainName].filter(Boolean)),
    ...skillDefs.filter(d => d.rarity === 5).map(d => d.name),
    '王のろうそく冠',
  ]);
  const fEmpty = makeFns({ chance: 1, ownedNames: allOwned });
  check('プールが空 (全種所持済み) なら p=1 でも星5は出ない', fEmpty.rollBossRematchStar5({}) === null);
  check('プール空・固定も所持済みならランダムへ (null)', fEmpty.resolveBossRematchEquipSpec({}) === null);
}

console.log('\n[boss-rematch-star5] プールの解禁と所持除外');
{
  const poolNames = (fns) => fns.getBossRematchStar5Pool({}).map(s => s.name);
  const at17 = poolNames(makeFns({ stage: 17 }));
  check('ステージ17・未所持では 素16 + 効果星5 3 + 特技変更星5 3 = 22品',
    at17.length === 22 && at17.includes('金色のろうそく冠') && at17.includes('うるおいの首飾り')
    && at17.includes('かぜのバンダナ') && at17.includes('ほくほくの帽子'),
    JSON.stringify(at17));
  check('星4の効果品 (はげましのマント・はやてのくつした) は星5プールに入らない',
    !at17.includes('はげましのマント') && !at17.includes('はやてのくつした'));
  check('振り替え先 (潮騒のティアラ等) は効果品の所持前は入らない',
    !at17.includes('潮騒のティアラ') && !at17.includes('黒フリルのケープ'));

  const at1 = poolNames(makeFns({ stage: 1 }));
  check('ステージ1ではステージ1のボスの星5だけ (ホームステージ解禁)',
    at1.length === 1 && at1[0] === '金色のろうそく冠', JSON.stringify(at1));
  const at9 = poolNames(makeFns({ stage: 9 }));
  const at10 = poolNames(makeFns({ stage: 10 }));
  check('特技変更星5は minStage 以降でだけ入る (かぜのバンダナ: 9では無し・10で有り)',
    !at9.includes('かぜのバンダナ') && at10.includes('かぜのバンダナ'));
  const at101 = poolNames(makeFns({ stage: 101 }));
  check('イベントステージは実効13として扱う (101・105のボスの星5が入り、ステージ14以降は入らない)',
    at101.includes('船長の黄金帽') && at101.includes('あら煮の黄金ヒレ') && !at101.includes('氷結のティアラ'));

  const ownedMoist = makeFns({ stage: 17, inventory: [{ effectEquipKey: 'moistNecklace', name: 'うるおいの首飾り' }] });
  const poolMoist = poolNames(ownedMoist);
  check('効果星5を所持したら振り替え先の素の星5がプールに入る',
    !poolMoist.includes('うるおいの首飾り') && poolMoist.includes('潮騒のティアラ'));
  const ownedCheer = makeFns({ stage: 17, ownedNames: new Set(['はげましのマント']) });
  const poolCheer = poolNames(ownedCheer);
  check('星4効果品を所持したら振り替え先の星5 (黒フリルのケープ) が入る',
    poolCheer.includes('黒フリルのケープ') && !poolCheer.includes('はげましのマント'));
  const ownedOne = poolNames(makeFns({ stage: 17, ownedNames: new Set(['金色のろうそく冠']) }));
  check('所持済みの星5はプールから外れる (重複なし)', !ownedOne.includes('金色のろうそく冠') && ownedOne.length === 21);
}

console.log('\n[boss-rematch-star5] 優先順位と一景品・初回証の不変');
{
  const f0 = makeFns({ chance: 0, ownedNames: new Set(['王のろうそく冠']) });
  check('抽選に外れて固定も所持済みならランダムへ (null)', f0.resolveBossRematchEquipSpec({}) === null);
  const fUnknown = makeFns({ chance: 1, bossName: null });
  check('ボスが解決できない宝箱では抽選しない (null)', fUnknown.resolveBossRematchEquipSpec({}) === null);
  check('再戦の解決は常に1品の spec か null (一宝箱には一景品)',
    (() => { const r = makeFns({ chance: 1 }).resolveBossRematchEquipSpec({}); return r && !Array.isArray(r) && typeof r.name === 'string'; })());
  check('星5抽選は通常ボスの再戦経路だけ (試練EXは getBossFixedDropSpec の確定優先のまま)',
    maze.includes("isExBossChest\n          ? (typeof getBossFixedDropSpec === 'function' ? getBossFixedDropSpec(chest) : null)\n          : resolveBossRematchEquipSpec(chest)")
    && (maze.match(/rollBossRematchStar5\(chest\)/g) || []).length === 1);
  check('初回クリアは証だけ (bossProofOnly の分岐は不変)',
    maze.includes('const bossProofOnly = chest.isBossReward && !isExBossChest && chest.isFirstClearReward === true;')
    && maze.includes('if (bossProofGranted)'));
  check('星5の当たりは発表で分かる (獲得行とポップアップに星5表示)',
    maze.includes('ごくまれな ★5そうびだ！') && maze.includes("star5LotteryHit ? '★5そうび' : ''"));
  check('星5抽選は1回だけ (main側の15%抽選と二重に働かない)',
    (maze.match(/rollBossRematchStar5\(chest\)/g) || []).length === 1
    && !/STAR5[^=]*=\s*0\.15/.test(maze) && !maze.includes('star5Chance: 0.15')
    && (config.match(/const BOSS_REMATCH_STAR5_CHANCE = 0\.05;/g) || []).length === 1);
  check('天井保証の仕組みは無い (抽選は毎回独立・確率定数のみ)',
    !maze.includes('star5Pity') && !maze.includes('天井保証つき') && maze.includes('天井保証は付けない'));
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
