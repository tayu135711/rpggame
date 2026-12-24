/*
  装備拡充 (2026/12/06) の回帰テスト
  ・星5装備は店に置かない: 村のぶきやは星4まで、プレミアムそうびガチャは星4確定。
    星5の入手はボス再戦宝箱 (BOSS_STAR5_DROP_TABLE 全20ボス)・金の宝箱 (低確率)・
    試練の報酬箱。全ての星5装備が入手可能であることを固定する
  ・効果つき装備5品 (栄養素+1 / 戦闘開始バフ2種 / 継続回復 / 攻撃時デバフ) と
    特技変更装備の星5第2弾3品: 定義・生成・入手経路・発動・ログ表示を固定する
  ・数値検証: 星4効果品は同格ステータス装備を上回り、星5効果品・新技は
    最強格として元の技/同格装備を一段上回る (実ダメージ式のモンテカルロ)。
    既存の特技・敵の数値は変えていない
  ・PvP 除外: 効果は本編の戦闘経路だけに付き、対戦エンジンには入らない
  ・セーブ互換: 追加は任意項目 (effectEquipKey) のみ
  実行方法: node test/test_loot_star5_effects.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const config = read('js/config.ts');
const party = read('js/party.ts');
const save = read('js/save.ts');
const battleUi = read('js/battle-ui.ts');
const battleCommands = read('js/battle-commands.ts');
const maze = read('js/maze-generate.ts');
const shop = read('js/island-shop.ts');
const fusion = read('js/island-fusion.ts');
const village = read('js/village-town.ts');
const pvpBattle = read('js/pvp-battle.ts');
const onlineRoom = read('js/online-room.ts');
const enemyTypesSrc = read('js/models-enemy-types.ts');
const indexHtml = read('index.html');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

// ---- ソースからリテラルを抜き出して評価する小物 (test_loot_skillgear.js と同じ流儀) ----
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

// ---- 共通データ ----
const effectDefs = evalLiteral(config, 'EFFECT_EQUIP_DEFS');
const effectByKey = Object.fromEntries(effectDefs.map(d => [d.key, d]));
const skillDefs = evalLiteral(config, 'SKILL_CHANGE_EQUIP_DEFS');
const skillByKey = Object.fromEntries(skillDefs.map(d => [d.key, d]));
const effectLabels = evalLiteral(config, 'SPECIAL_EQUIP_EFFECT_LABELS');
const statByRarity = evalLiteral(config, 'EQUIP_STAT_BY_RARITY');
const partBias = evalLiteral(config, 'EQUIP_PART_STAT_BIAS');
const star5Table = evalLiteral(maze, 'BOSS_STAR5_DROP_TABLE');
const fixedTable = evalLiteral(maze, 'BOSS_FIXED_DROP_TABLE');
const exEffectDrops = evalLiteral(maze, 'EX_EFFECT_DROP_BY_BASE_STAGE');
const specialPool = evalLiteral(maze, 'CHEST_SPECIAL_POOL');
const goldenTiers = evalLiteral(config, 'GOLDEN_CHEST_RARITY_TIERS');
const stageBossIdx = evalLiteral(config, 'STAGE_BOSS_TYPE_IDX');
const exStages = evalLiteral(config, 'EX_STAGES');
const enemyTypesRegion = enemyTypesSrc.slice(enemyTypesSrc.indexOf('const ENEMY_TYPES'), enemyTypesSrc.indexOf('window.ENEMY_TYPES'));
const enemyNames = [...enemyTypesRegion.matchAll(/\{\s*name:\s*'([^']+)'/g)].map(m => m[1]);

const getEquipStat = (part, rarity) => {
  const base = statByRarity[rarity];
  const bias = partBias[part];
  return {
    hp: Math.max(1, Math.round(base.hp * bias.hp)),
    atk: Math.max(1, Math.round(base.atk * bias.atk)),
  };
};
const getEffectEquipDefStub = (key) => effectByKey[key] || null;
const getSkillChangeEquipDefStub = (key) => skillByKey[key] || null;

/* ================= 星5は店に置かない ================= */
console.log('\n[star5-effects] 星5は店に置かない');
{
  // 村のぶきや: テーマ星5の村 (12/13) でも全品星4以下
  const villageFns = loadFunctions('js/village-town.ts', ['vtWares', 'vtMakeEquip'], {
    POTION_TIERS: [], REVIVE_TIERS: [], consumables: {},
    POTION_PRICE: 30, MP_POTION_PRICE: 30, REVIVE_PRICE: 100,
    vtStageNo: 13,
    vtIsCleared: () => true,
    VILLAGE_EQUIP_PRICE: { 1: 50, 2: 90, 3: 180, 4: 350, 5: 700 },
    playerEquipInventory: [],
    EQUIP_PREFIXES: { 1: ['ボロい'], 2: ['てつの'], 3: ['ぎんの'], 4: ['きんの'], 5: ['でんせつの'] },
    EQUIP_PART_NAMES: { '頭': 'ヘッドギア', '服': 'ブルージャケット', '足': 'ブーツ' },
    getEquipPartDisplayName: (part, rarity) => `${part}装備${rarity}`,
    getEquipStat,
    performance: { now: () => 1000 },
  });
  const wares13 = villageFns.vtWares('arms', { rarity: 5 });
  check('村のぶきや (星5テーマの村) の全品が星4以下',
    wares13.length === 4 && wares13.every(w => !w.desc.includes('★★★★★') && !w.name.includes('でんせつの')),
    JSON.stringify(wares13.map(w => w.name + ' / ' + w.desc)));
  const wares6 = villageFns.vtWares('arms', { rarity: 4 });
  check('村のぶきや (星4テーマ) のとっておきも星4止まり',
    wares6.every(w => !w.desc.includes('★★★★★')),
    JSON.stringify(wares6.map(w => w.name + ' / ' + w.desc)));
  check('vtWares の星はステージ帯で頭打ち (ソース)',
    village.includes('const stageCap = (vtStageNo >= 10 ? 4 : vtStageNo >= 5 ? 3 : 2)')
    && village.includes('const r = Math.min(stageCap, Math.max(1, th.rarity))')
    && village.includes('const rUp = Math.min(stageCap, r + 1)'));
  // ガチャ削除(2026/12/06): 栄養の余韻つき装備はダイヤショップの直接購入(星4・確定)
  check('ガチャが無く、栄養装備は星4の直接購入になっている',
    !config.includes('PREMIUM_GACHA_RARITY') && !fusion.includes('executeEquipGachaPull')
    && shop.includes("rarity: 4, specialEffect: 'nutritionEcho'")
    && shop.includes('DIAMOND_NUTRITION_EQUIP_PRICE'));
  check('店の表示文に星5確定・ガチャの文言が残っていない',
    !shop.includes('栄養装備ガチャ') && !shop.includes('星5確定')
    && !fusion.includes('栄養装備ガチャ')
    && !indexHtml.includes('星5以上確定') && !indexHtml.includes('そうびガチャ'));
  // 島のどうぐや・ムキムキマンの店に装備販売が無い (既存仕様の再確認)
  check('ムキムキマンの店は船パーツ専用で装備を売らない',
    !read('js/ship-parts.ts').includes('createEquipItem'));
}

/* ================= ボス再戦の星5表 ================= */
console.log('\n[star5-effects] ボス再戦の星5表 (BOSS_STAR5_DROP_TABLE)');
{
  const bossNames = new Set(Object.values(stageBossIdx).map(i => enemyNames[i]));
  bossNames.add(enemyNames[40]); // ステージ11 おにぎりロード(中ボス)
  bossNames.add(enemyNames[95]); // ステージ11 バーガーファイター
  for (const i of [9, 17, 23, 29, 35, 48, 51]) bossNames.add(enemyNames[i]); // 中ボスの旧ボス
  check('全29ボスに星5の割り当てがある(あおカニ大王・中ボスの旧ボス含む)',
    bossNames.size === 29 && [...bossNames].every(n => star5Table[n]),
    JSON.stringify([...bossNames].filter(n => !star5Table[n])));
  check('星5表のキーは実在ボス名だけ',
    Object.keys(star5Table).every(n => bossNames.has(n)),
    JSON.stringify(Object.keys(star5Table).filter(n => !bossNames.has(n))));
  check('全品 星5・部位は頭/服/足',
    Object.values(star5Table).every(s => s.rarity === 5 && ['頭', '服', '足'].includes(s.part)));
  const trapSuffixes = ['ヘッドギア', 'ブルージャケット', 'ブーツ', 'ウェア'];
  const allNames = Object.values(star5Table).flatMap(s => [s.name, s.plainName].filter(Boolean));
  check('名前が旧部位名で終わらない (リロード時の改名回避)',
    allNames.every(n => !trapSuffixes.some(suf => n.endsWith(suf))),
    JSON.stringify(allNames.filter(n => trapSuffixes.some(suf => n.endsWith(suf)))));
  check('初回固定品が星5の4ボスは再戦品が別アイテム',
    ['おにぎりロード', 'ダークモンブラン', '龍のひげ飴の精', 'のこりび菌王']
      .every(n => fixedTable[n].rarity === 5 && star5Table[n].name !== fixedTable[n].name));
  check('効果品の割り当ては5種類で、部位が効果品と一致し振り替え先がある',
    new Set(Object.values(star5Table).filter(s => s.effectEquipKey).map(s => s.effectEquipKey)).size === 5
    && Object.values(star5Table).filter(s => s.effectEquipKey)
      .every(s => effectByKey[s.effectEquipKey] && effectByKey[s.effectEquipKey].part === s.part && !!s.plainName));
  check('ゲッターが window に公開される (宝箱レア度側が参照できる)',
    maze.includes('window.getBossStar5DropSpec = getBossStar5DropSpec')
    && maze.includes('window.BOSS_STAR5_DROP_TABLE = BOSS_STAR5_DROP_TABLE'));
}
{
  const fakeTypes = enemyNames.map(n => ({ name: n }));
  const mazeFns = loadFunctions('js/maze-generate.ts', ['resolveBossNameForRewardChest', 'resolveBossStar5SpecForBoss', 'getBossStar5DropSpec'], {
    BOSS_STAR5_DROP_TABLE: star5Table,
    EX_STAGES: exStages,
    STAGE_BOSS_TYPE_IDX: stageBossIdx,
    ENEMY_TYPES: fakeTypes,
    currentStageNo: 9,
    playerEquipInventory: [],
    ownsEquipNamed: () => false,
  });
  const spec9 = mazeFns.getBossStar5DropSpec({ id: 'stage9-boss-rematch-chest' });
  check('ステージ9 (カニロード) の再戦星5は ねばねばエプロン',
    spec9 && spec9.effectEquipKey === 'stickyApron' && spec9.rarity === 5, JSON.stringify(spec9));
  const mazeFnsOwned = loadFunctions('js/maze-generate.ts', ['resolveBossNameForRewardChest', 'resolveBossStar5SpecForBoss', 'getBossStar5DropSpec'], {
    BOSS_STAR5_DROP_TABLE: star5Table,
    EX_STAGES: exStages,
    STAGE_BOSS_TYPE_IDX: stageBossIdx,
    ENEMY_TYPES: fakeTypes,
    currentStageNo: 9,
    playerEquipInventory: [{ effectEquipKey: 'stickyApron' }],
    ownsEquipNamed: () => false,
  });
  const specOwned = mazeFnsOwned.getBossStar5DropSpec({ id: 'stage9-boss-rematch-chest' });
  check('効果品を所持済みなら同部位の素の星5 (カニの甲羅マント) に振り替わる',
    specOwned && specOwned.name === 'カニの甲羅マント' && specOwned.rarity === 5 && !specOwned.effectEquipKey,
    JSON.stringify(specOwned));
  const exIdx5 = exStages.findIndex(e => e.baseStage === 5);
  const specEx = mazeFns.getBossStar5DropSpec({ id: `stage10-ex${exIdx5}-boss-reward-chest` });
  check('試練の宝箱は土台ボス (海の精霊) で解決され うるおいの首飾り',
    specEx && specEx.effectEquipKey === 'moistNecklace', JSON.stringify(specEx));
  const mazeFns11 = loadFunctions('js/maze-generate.ts', ['resolveBossNameForRewardChest', 'resolveBossStar5SpecForBoss', 'getBossStar5DropSpec'], {
    BOSS_STAR5_DROP_TABLE: star5Table,
    EX_STAGES: exStages,
    STAGE_BOSS_TYPE_IDX: stageBossIdx,
    ENEMY_TYPES: fakeTypes,
    currentStageNo: 11,
    playerEquipInventory: [],
    ownsEquipNamed: () => false,
  });
  const spec11 = mazeFns11.getBossStar5DropSpec({ id: 'stage11-boss-rematch-chest' });
  check('ステージ11 (おにぎりロード) の再戦星5は まんぷくの帽子',
    spec11 && spec11.effectEquipKey === 'manpukuHat', JSON.stringify(spec11));
  const mazeFns10 = loadFunctions('js/maze-generate.ts', ['resolveBossNameForRewardChest', 'resolveBossStar5SpecForBoss', 'getBossStar5DropSpec'], {
    BOSS_STAR5_DROP_TABLE: star5Table,
    EX_STAGES: exStages,
    STAGE_BOSS_TYPE_IDX: stageBossIdx,
    ENEMY_TYPES: fakeTypes,
    currentStageNo: 10,
    playerEquipInventory: [],
    ownsEquipNamed: () => false,
  });
  check('ボスの無いステージ10では null (呼び出し側フォールバック)',
    mazeFns10.getBossStar5DropSpec({ id: 'stage10-boss-rematch-chest' }) === null);
}

/* ================= 効果つき装備の定義と生成 ================= */
console.log('\n[star5-effects] 効果つき装備の定義と生成');
{
  // 2026/12/09 追加(ボスラッシュ20連戦): gateMantle は制覇限定の6品目で、目玉プール・
  // 星−1スケール・複数入手経路の規則の対象外 (入手は20連戦制覇のみ)。
  // 2026/12/10 追加(無限の島): abyssShoes も制覇限定の7品目で同じ扱い (入手は無限の島制覇のみ)。
  check('効果つき装備は7品 (栄養/攻撃バフ/すばやさバフ/継続回復/攻撃時デバフ/制覇マント/しんかいのくつ)',
    effectDefs.length === 7
    && ['nutrientBoost', 'startAtkBuff', 'startSpdBuff', 'regen', 'atkDownOnHit', 'gateRegen']
      .every(id => effectDefs.some(d => d.effectId === id)),
    JSON.stringify(effectDefs.map(d => d.key)));
  check('効果文が SPECIAL_EQUIP_EFFECT_LABELS に登録されている (説明文に出る)',
    effectDefs.every(d => typeof effectLabels[d.effectId] === 'string' && effectLabels[d.effectId].length > 0));
  check('ステータス補正は星と同じスケール (2026/12/09: 効果の差し引きを廃止)',
    effectDefs.every(d => d.statRarity === d.rarity));
  check('効果品の名前が旧部位名で終わらない',
    effectDefs.every(d => !['ヘッドギア', 'ブルージャケット', 'ブーツ', 'ウェア'].some(suf => d.name.endsWith(suf))));
  const shopFns = loadFunctions('js/island-shop.ts', ['createEffectEquipItem', 'createFixedEquipItem'], {
    getEffectEquipDef: getEffectEquipDefStub,
    getEquipStat,
    performance: { now: () => 1000 },
  });
  const hat = shopFns.createEffectEquipItem('manpukuHat');
  const hatStat = getEquipStat('頭', 5);
  check('createEffectEquipItem: 星5表示・星5スケールの補正・効果IDとキーを載せる',
    hat && hat.name === 'まんぷくの帽子' && hat.rarity === 5
    && hat.hpBonus === hatStat.hp && hat.atkBonus === hatStat.atk
    && hat.specialEffect === 'nutrientBoost' && hat.effectEquipKey === 'manpukuHat',
    JSON.stringify(hat));
  check('createEffectEquipItem: 未知のキーは null', shopFns.createEffectEquipItem('no-such') === null);
  const viaFixed = shopFns.createFixedEquipItem({ name: 'まんぷくの帽子', part: '頭', rarity: 5, effectEquipKey: 'manpukuHat' });
  check('createFixedEquipItem: effectEquipKey があれば効果品として生成する (ボス再戦・試練用)',
    viaFixed && viaFixed.effectEquipKey === 'manpukuHat' && viaFixed.hpBonus === hatStat.hp);
  const plainFixed = shopFns.createFixedEquipItem({ name: 'カニの甲羅マント', part: '服', rarity: 5 });
  const plainStat = getEquipStat('服', 5);
  check('createFixedEquipItem: 素の星5は星5スケールの補正',
    plainFixed && plainFixed.hpBonus === plainStat.hp && plainFixed.atkBonus === plainStat.atk && !plainFixed.effectEquipKey);
}

/* ================= 入手経路 ================= */
console.log('\n[star5-effects] 入手経路 (全ての星5・効果品が入手可能)');
{
  check('目玉プールに効果品5品と特技変更の星5第2弾3品が入っている (制覇マント・しんかいのくつは入っていない)',
    effectDefs.filter(d => d.key !== 'gateMantle' && d.key !== 'abyssShoes').every(d => specialPool.some(e => e.key === d.key && e.kind === 'effectEquip'))
    && !specialPool.some(e => e.key === 'gateMantle')
    && !specialPool.some(e => e.key === 'abyssShoes')
    && ['windBandana', 'danceHappi', 'hokuhokuHat'].every(k => specialPool.some(e => e.key === k && !e.kind)));
  const mazeFns = loadFunctions('js/maze-generate.ts', ['getAvailableChestSpecialEntries'], {
    CHEST_SPECIAL_POOL: specialPool,
    getSkillChangeEquipDef: getSkillChangeEquipDefStub,
    getEffectEquipDef: getEffectEquipDefStub,
    playerEquipInventory: [],
  });
  const keysAt = (stage) => mazeFns.getAvailableChestSpecialEntries(stage).map(e => e.key);
  check('ステージ8で はげましのマントが出る (段階分けで解禁を後ろ倒し)',
    keysAt(8).includes('cheerMantle') && !keysAt(7).includes('cheerMantle'));
  check('ステージ9で はやてのくつしたが出る (段階分けで解禁を後ろ倒し)',
    keysAt(9).includes('windSocks') && !keysAt(8).includes('windSocks'));
  check('ステージ9で まんぷくの帽子が出る', keysAt(9).includes('manpukuHat'));
  check('ステージ12で ねばねばエプロンと おどるはっぴが出る',
    keysAt(12).includes('stickyApron') && keysAt(12).includes('danceHappi'));
  check('ステージ15で ほくほくの帽子が出る (イベント実効13では出ない)',
    keysAt(15).includes('hokuhokuHat') && !keysAt(101).includes('hokuhokuHat'));
  check('ステージ17では全11品 (特技変更6+効果5) が出る',
    keysAt(17).length === 11, JSON.stringify(keysAt(17)));
  const mazeFnsOwned = loadFunctions('js/maze-generate.ts', ['getAvailableChestSpecialEntries'], {
    CHEST_SPECIAL_POOL: specialPool,
    getSkillChangeEquipDef: getSkillChangeEquipDefStub,
    getEffectEquipDef: getEffectEquipDefStub,
    playerEquipInventory: [{ effectEquipKey: 'manpukuHat' }, { skillChangeKey: 'windBandana' }],
  });
  check('所持済みの効果品・特技変更品はプールから外れる',
    !mazeFnsOwned.getAvailableChestSpecialEntries(17).some(e => e.key === 'manpukuHat')
    && !mazeFnsOwned.getAvailableChestSpecialEntries(17).some(e => e.key === 'windBandana'));
  // 試練の予約枠
  check('試練の効果品予約枠は 土台3/6/8 → マント/くつした/帽子',
    exEffectDrops[3] === 'cheerMantle' && exEffectDrops[6] === 'windSocks' && exEffectDrops[8] === 'manpukuHat');
  const fakeTypes = enemyNames.map(n => ({ name: n }));
  const bossFns = loadFunctions('js/maze-generate.ts', ['resolveBossNameForRewardChest', 'getBossFixedDropSpec'], {
    BOSS_FIXED_DROP_TABLE: fixedTable,
    EX_STAGES: exStages,
    EX_SKILL_CHANGE_DROP_BY_BASE_STAGE: { 1: 'bravePendant', 5: 'bigGameHook' },
    EX_EFFECT_DROP_BY_BASE_STAGE: exEffectDrops,
    STAGE_BOSS_TYPE_IDX: stageBossIdx,
    ENEMY_TYPES: fakeTypes,
    currentStageNo: 10,
    playerEquipInventory: [],
    ownsEquipNamed: () => false,
    getSkillChangeEquipDef: getSkillChangeEquipDefStub,
    getEffectEquipDef: getEffectEquipDefStub,
  });
  const exIdx3 = exStages.findIndex(e => e.baseStage === 3);
  const exSpec = bossFns.getBossFixedDropSpec({ id: `stage10-ex${exIdx3}-boss-reward-chest` });
  check('試練 (土台3) の報酬箱は未所持なら はげましのマント',
    exSpec && exSpec.effectEquipKey === 'cheerMantle', JSON.stringify(exSpec));
  const bossFnsOwned = loadFunctions('js/maze-generate.ts', ['resolveBossNameForRewardChest', 'getBossFixedDropSpec'], {
    BOSS_FIXED_DROP_TABLE: fixedTable,
    EX_STAGES: exStages,
    EX_SKILL_CHANGE_DROP_BY_BASE_STAGE: { 1: 'bravePendant', 5: 'bigGameHook' },
    EX_EFFECT_DROP_BY_BASE_STAGE: exEffectDrops,
    STAGE_BOSS_TYPE_IDX: stageBossIdx,
    ENEMY_TYPES: fakeTypes,
    currentStageNo: 10,
    playerEquipInventory: [{ effectEquipKey: 'cheerMantle' }],
    ownsEquipNamed: (name) => name === 'はげましのマント',
    getSkillChangeEquipDef: getSkillChangeEquipDefStub,
    getEffectEquipDef: getEffectEquipDefStub,
  });
  const exSpecOwned = bossFnsOwned.getBossFixedDropSpec({ id: `stage10-ex${exIdx3}-boss-reward-chest` });
  check('試練 (土台3) で効果品所持済みなら通常の固定品に戻る',
    exSpecOwned && exSpecOwned.name === 'ココナッツの兜' && !exSpecOwned.effectEquipKey, JSON.stringify(exSpecOwned));
  // 全品に2経路以上あること (目玉プール + 試練 or ボス再戦)
  const star5EffectKeys = new Set(Object.values(star5Table).map(s => s.effectEquipKey).filter(Boolean));
  const exEffectKeys = new Set(Object.values(exEffectDrops));
  check('効果品5品すべてに目玉プール以外の入手経路もある (試練 or ボス再戦)。制覇マントは20連戦制覇のみ、しんかいのくつは無限の島制覇のみ',
    effectDefs.filter(d => d.key !== 'gateMantle' && d.key !== 'abyssShoes').every(d => star5EffectKeys.has(d.key) || exEffectKeys.has(d.key))
    && !star5EffectKeys.has('gateMantle') && !exEffectKeys.has('gateMantle')
    && !star5EffectKeys.has('abyssShoes') && !exEffectKeys.has('abyssShoes'));
  check('金の宝箱の星5抽選はステージ5以降で残っている (低確率の汎用経路)',
    goldenTiers.some(t => t.minStage >= 5 && t.weights[4] > 0)
    && goldenTiers.filter(t => t.minStage >= 5).every(t => t.weights[4] > 0));
  check('開封処理が効果品を渡す分岐を持つ (ソース)',
    maze.includes("entry.kind === 'effectEquip'") && maze.includes('window.createEffectEquipItem'));
}

/* ================= 効果の発動 ================= */
console.log('\n[star5-effects] 効果の発動 (実関数)');
{
  const mkFighter = (name, equips, extra = {}) => ({
    name, hp: 100, maxHp: 200, atk: 40,
    atkBuffMult: 1, atkBuffTurns: 0, spdBuffMult: 1, spdBuffTurns: 0,
    equips, ...extra,
  });
  const itemOf = (key) => ({ effectEquipKey: key, name: effectByKey[key].name, part: effectByKey[key].part });
  const logs = [];
  const nutrients = [];
  const partyFns = loadFunctions('js/party.ts',
    ['getEquippedEffectEquips', 'getFighterEquipEffects', 'equipEffectLog', 'applyBattleStartEquipEffects', 'applyEquipRegenTick', 'maybeApplyEquipDebuffOnHit'],
    {
      getEffectEquipDef: getEffectEquipDefStub,
      getAllFighters: () => partyFns._fighters,
      log: (m) => logs.push(m),
      escapeHtml: (s) => s,
      addNutrient: (n) => nutrients.push(n),
      findModelFor: () => null,
      window: {
        getNutritionBuffer: () => partyFns._buffer,
        skillLogBuffApplied: () => {},
        updateNutritionBattleUI: () => {},
        updateAllyHpList: () => {},
        updateHpBar: () => {},
        spawnHealEffect: () => {},
      },
    });
  // 戦闘開始: 攻撃バフ・すばやさバフ・栄養素+1
  partyFns._buffer = [];
  partyFns._fighters = [
    mkFighter('主人公', { '頭': itemOf('manpukuHat'), '服': itemOf('cheerMantle'), '足': itemOf('windSocks') }),
    mkFighter('タケオ', { '頭': itemOf('manpukuHat'), '服': null, '足': null }),
  ];
  logs.length = 0; nutrients.length = 0;
  partyFns.applyBattleStartEquipEffects();
  const hero = partyFns._fighters[0];
  check('戦闘開始: 攻撃力が15%・2ターンのバフが付く',
    hero.atkBuffMult === 1.15 && hero.atkBuffTurns === 2, JSON.stringify({ m: hero.atkBuffMult, t: hero.atkBuffTurns }));
  check('戦闘開始: すばやさが20%・3ターンのバフが付く',
    hero.spdBuffMult === 1.2 && hero.spdBuffTurns === 3);
  check('戦闘開始: 栄養素が3つ増える (2026/12/14 星5異次元強化。2人付けていても1回分)',
    nutrients.length === 3 && nutrients.every(n => ['protein', 'carb', 'fat', 'vitamin', 'mineral'].includes(n)),
    JSON.stringify(nutrients));
  check('戦闘開始: 発動が戦闘ログに出る (装備名と効果)',
    logs.some(l => l.includes('まんぷくの帽子') && l.includes('増えた'))
    && logs.some(l => l.includes('はげましのマント') && l.includes('こうげきりょくが 上がった'))
    && logs.some(l => l.includes('はやてのくつした') && l.includes('すばやくなった')),
    JSON.stringify(logs));
  // 胃袋が満杯なら増やさない
  partyFns._buffer = ['protein', 'carb', 'fat'];
  nutrients.length = 0;
  partyFns.applyBattleStartEquipEffects();
  check('戦闘開始: 胃袋が満杯 (3つ) なら栄養素を増やさない', nutrients.length === 0);
  // 既により強いバフがある場合は弱めない
  partyFns._buffer = [];
  partyFns._fighters = [mkFighter('主人公', { '頭': null, '服': itemOf('cheerMantle'), '足': null }, { atkBuffMult: 1.3, atkBuffTurns: 1 })];
  partyFns.applyBattleStartEquipEffects();
  check('戦闘開始: 既存の強いバフは弱めず、持続だけ延ばす',
    partyFns._fighters[0].atkBuffMult === 1.3 && partyFns._fighters[0].atkBuffTurns === 2);
  // 継続回復
  partyFns._fighters = [
    mkFighter('主人公', { '頭': itemOf('moistNecklace'), '服': null, '足': null }, { hp: 100, mp: 10, maxMp: 30 }),
    mkFighter('タケオ', { '頭': itemOf('moistNecklace'), '服': null, '足': null }, { hp: 200 }),
    mkFighter('桜餅', { '頭': itemOf('moistNecklace'), '服': null, '足': null }, { hp: 0 }),
  ];
  logs.length = 0;
  partyFns.applyEquipRegenTick();
  check('ラウンド終了: 最大HPの15% (30) とMP8を回復する (2026/12/14 星5異次元強化)',
    partyFns._fighters[0].hp === 130 && partyFns._fighters[0].mp === 18,
    JSON.stringify({ hp: partyFns._fighters[0].hp, mp: partyFns._fighters[0].mp }));
  check('ラウンド終了: 満タン・戦闘不能には回復しない',
    partyFns._fighters[1].hp === 200 && partyFns._fighters[2].hp === 0);
  check('ラウンド終了: 回復が戦闘ログに出る',
    logs.some(l => l.includes('うるおいの首飾り') && l.includes('HPが 30 回復した'))
    && logs.some(l => l.includes('MPが 8 回復した')), JSON.stringify(logs));
  partyFns._fighters = [mkFighter('主人公', { '頭': itemOf('moistNecklace'), '服': null, '足': null }, { hp: 198 })];
  partyFns.applyEquipRegenTick();
  check('ラウンド終了: 回復は最大HPで頭打ち', partyFns._fighters[0].hp === 200);
  // 攻撃時デバフ
  const wearer = mkFighter('主人公', { '頭': null, '服': itemOf('stickyApron'), '足': null });
  const mkEnemy = (hp) => ({ hp, type: { name: 'テスト敵' }, atkDebuffMult: 1, atkDebuffTurns: 0 });
  const debuffFns = loadFunctions('js/party.ts',
    ['getEquippedEffectEquips', 'getFighterEquipEffects', 'equipEffectLog', 'maybeApplyEquipDebuffOnHit'],
    {
      getEffectEquipDef: getEffectEquipDefStub,
      log: (m) => logs.push(m),
      escapeHtml: (s) => s,
      Math: { random: () => 0.1, floor: Math.floor, max: Math.max, min: Math.min, round: Math.round },
      window: { skillLogBuffApplied: () => {}, updateHpBar: () => {} },
    });
  logs.length = 0;
  const enemy1 = mkEnemy(50);
  debuffFns.maybeApplyEquipDebuffOnHit(wearer, enemy1);
  check('攻撃時: 抽選に当たれば敵のこうげき力が50%・3ターン下がる (2026/12/14 星5異次元強化)',
    enemy1.atkDebuffMult === 0.50 && enemy1.atkDebuffTurns === 3, JSON.stringify(enemy1));
  check('攻撃時: デバフが戦闘ログに出る',
    logs.some(l => l.includes('ねばねばエプロン') && l.includes('さがった')), JSON.stringify(logs));
  const missFns = loadFunctions('js/party.ts',
    ['getEquippedEffectEquips', 'getFighterEquipEffects', 'equipEffectLog', 'maybeApplyEquipDebuffOnHit'],
    {
      getEffectEquipDef: getEffectEquipDefStub,
      log: () => {},
      escapeHtml: (s) => s,
      Math: { random: () => 0.9, floor: Math.floor, max: Math.max, min: Math.min, round: Math.round },
      window: { skillLogBuffApplied: () => {}, updateHpBar: () => {} },
    });
  const enemy2 = mkEnemy(50);
  missFns.maybeApplyEquipDebuffOnHit(wearer, enemy2);
  check('攻撃時: 抽選に外れれば何も付かない', enemy2.atkDebuffMult === 1 && enemy2.atkDebuffTurns === 0);
  const enemy3 = mkEnemy(0);
  debuffFns.maybeApplyEquipDebuffOnHit(wearer, enemy3);
  check('攻撃時: 倒れた敵には付かない', enemy3.atkDebuffMult === 1);
  const enemy4 = { ...mkEnemy(50), atkDebuffMult: 0.4, atkDebuffTurns: 1 };
  debuffFns.maybeApplyEquipDebuffOnHit(wearer, enemy4);
  check('攻撃時: 既存の強いデバフは上書きしない', enemy4.atkDebuffMult === 0.4 && enemy4.atkDebuffTurns === 1);
  // 戦闘経路への配線
  check('戦闘開始・ラウンド終了・攻撃時の各経路から効果が呼ばれる (ソース)',
    battleUi.includes('window.applyBattleStartEquipEffects()')
    && battleUi.includes('window.applyEquipRegenTick()')
    && (battleCommands.match(/window\.maybeApplyEquipDebuffOnHit/g) || []).length >= 3);
}

/* ================= 特技変更装備 第2弾 ================= */
console.log('\n[star5-effects] 特技変更装備 第2弾 (星5)');
{
  const partyFns = loadFunctions('js/party.ts', ['getSkillChangeCharaKey', 'getEquippedSkillChangeSkill'], {
    getSkillChangeEquipDef: getSkillChangeEquipDefStub,
  });
  const hero = { isTrainer: true, equips: { '頭': { skillChangeKey: 'windBandana' }, '服': null, '足': null } };
  const heroSkill = partyFns.getEquippedSkillChangeSkill(hero);
  check('かぜのバンダナ: 主人公のとくぎが かぜきり に差し替わる',
    heroSkill && heroSkill.name === 'かぜきり' && heroSkill.dmgMult === 2.2 && heroSkill.atkDebuffMult === 0.60 && heroSkill.hitRate === 0.6 && heroSkill.mpCost === 11); // 2026/12/14 星5異次元強化
  const takeoWrong = { isTakeoAlly: true, equips: { '頭': { skillChangeKey: 'windBandana' }, '服': null, '足': null } };
  check('かぜのバンダナ: タケオが付けても発動しない',
    partyFns.getEquippedSkillChangeSkill(takeoWrong) === null);
  const potato = { isSweetPotatoAlly: true, equips: { '頭': { skillChangeKey: 'hokuhokuHat' }, '服': null, '足': null } };
  const potatoSkill = partyFns.getEquippedSkillChangeSkill(potato);
  check('ほくほくの帽子: 回復+攻撃アップの複合技になる',
    potatoSkill && potatoSkill.name === 'ほくほくガード' && potatoSkill.healPct === 0.60 && potatoSkill.atkBuffMult === 1.60 && potatoSkill.critBuffPct === 0.20 && potatoSkill.mpCost === 13); // 2026/12/14 星5異次元強化
  check('補助技の実行部は回復とバフを両方適用する (ソース)',
    battleCommands.includes('if (skill.healPct)') && battleCommands.includes('if (skill.atkBuffMult)'));
}

/* ================= 数値検証 (モンテカルロ) ================= */
console.log('\n[star5-effects] 数値検証: 効果品 vs 同格ステータス装備 (モンテカルロ)');
{
  // 標準モデル: 攻撃40・最大HP200の味方が4ラウンド戦う。毎ラウンド通常攻撃1回
  // (ダメージ = 攻撃力 + rand*5、会心5%で1.7倍)、敵から毎ラウンド15ダメージ。
  // 価値 = 与ダメージの増加 + 被ダメージの軽減・吸収の増加 (HP補正は1:1で数える)。
  // すばやさバフの価値は「バフ中ラウンドに20%で敵の行動を先回りして15ダメージを
  // 防ぐ」前提、栄養素の価値は「3つそろえば総攻撃の上乗せ25、そろわなければ
  // 次の戦闘への持ち越しとして半分 (12.5)」前提で測る。MP回復は1MP=1.5の価値で数える。
  const ROUNDS = 4, ENEMY_DMG = 15, BASE_ATK = 40, BASE_HP = 200;
  const simDamage = (atk, rounds, multForRound) => {
    let total = 0;
    for (let r = 0; r < rounds; r++) {
      let dmg = atk + Math.random() * 5;
      if (Math.random() < 0.05) dmg *= 1.7;
      total += dmg * (multForRound ? multForRound(r) : 1);
    }
    return total;
  };
  const statGearValue = (part, rarity) => {
    const s = getEquipStat(part, rarity);
    const N = 20000;
    let gain = 0;
    for (let i = 0; i < N; i++) gain += simDamage(BASE_ATK + s.atk, ROUNDS) - simDamage(BASE_ATK, ROUNDS);
    return gain / N + s.hp; // HP補正は被ダメージの吸収として1:1
  };
  const effectValue = (def) => {
    const s = getEquipStat(def.part, def.statRarity);
    const N = 20000;
    let total = 0;
    for (let i = 0; i < N; i++) {
      let value = simDamage(BASE_ATK + s.atk, ROUNDS) - simDamage(BASE_ATK, ROUNDS) + s.hp;
      if (def.effectId === 'startAtkBuff') {
        value += simDamage(BASE_ATK + s.atk, ROUNDS, (r) => (r < def.buffTurns ? def.buffMult : 1))
          - simDamage(BASE_ATK + s.atk, ROUNDS);
      } else if (def.effectId === 'startSpdBuff') {
        for (let r = 0; r < def.buffTurns; r++) if (Math.random() < 0.2) value += ENEMY_DMG;
      } else if (def.effectId === 'regen' || def.effectId === 'gateRegen') {
        let hp = BASE_HP + s.hp;
        let healed = 0;
        for (let r = 0; r < ROUNDS; r++) {
          hp -= ENEMY_DMG;
          const heal = Math.min(BASE_HP + s.hp - hp, Math.round((BASE_HP + s.hp) * def.regenPct));
          hp += heal; healed += heal;
        }
        value += healed + (def.mpRegen || 0) * ROUNDS * 1.5;
      } else if (def.effectId === 'atkDownOnHit') {
        let debuffLeft = 0, prevented = 0;
        for (let r = 0; r < ROUNDS; r++) {
          if (Math.random() < def.debuffChance) debuffLeft = def.debuffTurns;
          if (debuffLeft > 0) { prevented += ENEMY_DMG * (1 - def.debuffMult); debuffLeft--; }
        }
        value += prevented;
      } else if (def.effectId === 'nutrientBoost') {
        const bufferSize = Math.floor(Math.random() * 3); // 0〜2
        value += (bufferSize + (def.nutrientCount || 1) >= 3) ? 25 : 12.5;
      }
      total += value;
    }
    return total / N;
  };
  effectDefs.forEach(def => {
    const base = statGearValue(def.part, def.rarity);
    const mine = effectValue(def);
    const ratio = mine / base;
    console.log(`  ${def.name}: 効果品 ${mine.toFixed(1)} vs 星${def.rarity}${def.part}ステータス装備 ${base.toFixed(1)} → 比 ${ratio.toFixed(3)}`);
    // 2026/12/09: 星4は効果ぶん上回り、星5は最強格として一段上回る。
    // 2026/12/14 星5異次元強化: ステータス自体が星4の5倍になったため、
    // 効果の相対比は下がる (下限1.15→1.05)。上限は歯止めとして維持。
    const lo = def.rarity === 5 ? 1.05 : 1.10;
    const hi = def.rarity === 5 ? 2.05 : 1.60;
    check(`${def.name} の合計期待値は同格ステータス装備を上回る (星${def.rarity}帯)`,
      ratio >= lo && ratio <= hi, `比 ${ratio.toFixed(3)} (期待 ${lo}〜${hi})`);
  });
}
console.log('\n[star5-effects] 数値検証: 新技 vs 元の技 (モンテカルロ)');
{
  const simSkillDamage = (atk, skill) => {
    let dmg = atk + Math.random() * 5;
    if (Math.random() < 0.05 + (skill.critChance || 0)) dmg *= 1.7;
    return dmg * (skill.dmgMult || 1) * 1.3;
  };
  const N = 30000;
  // かぜきり vs ゆうきの一撃 (ダメージ + 攻撃力ダウンの期待値)
  {
    const newSkill = skillByKey.windBandana.skill;
    const baseSkill = { dmgMult: 1.3 };
    let newTotal = 0, baseTotal = 0;
    for (let i = 0; i < N; i++) {
      newTotal += simSkillDamage(40, newSkill);
      baseTotal += simSkillDamage(40, baseSkill);
      if (Math.random() < newSkill.hitRate) newTotal += 15 * (1 - newSkill.atkDebuffMult) * newSkill.debuffTurns;
    }
    const ratio = newTotal / baseTotal;
    console.log(`  かぜきり: ${(newTotal / N).toFixed(1)} vs ゆうきの一撃 ${(baseTotal / N).toFixed(1)} → 比 ${ratio.toFixed(3)} (MP 8→${newSkill.mpCost})`);
    check('かぜきりの期待値は ゆうきの一撃 を大きく上回る (2026/12/14 星5異次元強化)', ratio >= 1.45 && ratio <= 1.95, `比 ${ratio.toFixed(3)}`);
  }
  // さかなダンス vs 一本釣りスラッシュ (ダメージ + こんらんの期待値:
  // こんらん中は50%で敵が味方側を攻撃する = 被ダメ15回避 + 敵へ15ダメージ)
  {
    const newSkill = skillByKey.danceHappi.skill;
    const baseSkill = { dmgMult: 1.35 };
    let newTotal = 0, baseTotal = 0;
    for (let i = 0; i < N; i++) {
      newTotal += simSkillDamage(40, newSkill);
      baseTotal += simSkillDamage(40, baseSkill);
      if (Math.random() < newSkill.confuseChance) {
        for (let t = 0; t < newSkill.confuseTurns; t++) if (Math.random() < 0.5) newTotal += 30;
      }
    }
    const ratio = newTotal / baseTotal;
    console.log(`  さかなダンス: ${(newTotal / N).toFixed(1)} vs 一本釣りスラッシュ ${(baseTotal / N).toFixed(1)} → 比 ${ratio.toFixed(3)} (MP 9→${newSkill.mpCost})`);
    check('さかなダンスの期待値は 一本釣りスラッシュ を大きく上回る (2026/12/14 星5異次元強化)', ratio >= 1.45 && ratio <= 1.95, `比 ${ratio.toFixed(3)}`);
  }
  // ほくほくガード vs みんな応援！ (3人パーティ・5ラウンド。味方はHP60%から開始し、
  // 1ラウンド目に技を使う。スコア = 与ダメージ + 回復量)
  {
    const simParty = (skill) => {
      let score = 0;
      const hps = [120, 120, 120];
      for (let r = 0; r < 5; r++) {
        if (r === 0 && skill.healPct) {
          hps.forEach((hp, i) => {
            const heal = Math.min(200 - hp, Math.round(200 * skill.healPct));
            hps[i] += heal; score += heal;
          });
        }
        const buffed = r < (skill.buffTurns || 3);
        for (let a = 0; a < 3; a++) {
          let dmg = 40 + Math.random() * 5;
          const critP = 0.05 + (buffed ? (skill.critBuffPct || 0) : 0);
          if (Math.random() < critP) dmg *= 1.7;
          if (buffed && skill.atkBuffMult) dmg *= skill.atkBuffMult;
          score += dmg;
        }
        for (let a = 0; a < 3; a++) hps[a] -= 15;
      }
      return score;
    };
    const baseSkill = { atkBuffMult: 1.25, critBuffPct: 0.15, buffTurns: 2 }; // みんな応援！は2026/12/16委任判断で2ターン
    const newSkill = skillByKey.hokuhokuHat.skill;
    let newTotal = 0, baseTotal = 0;
    for (let i = 0; i < N; i++) { newTotal += simParty(newSkill); baseTotal += simParty(baseSkill); }
    const ratio = newTotal / baseTotal;
    console.log(`  ほくほくガード: ${(newTotal / N).toFixed(1)} vs みんな応援！ ${(baseTotal / N).toFixed(1)} → 比 ${ratio.toFixed(3)} (MP 10→${newSkill.mpCost})`);
    check('ほくほくガードの期待値は みんな応援！ を大きく上回る (2026/12/14 星5異次元強化)', ratio >= 1.35 && ratio <= 1.75, `比 ${ratio.toFixed(3)}`);
  }
}

/* ================= PvP 除外・セーブ互換 ================= */
console.log('\n[star5-effects] PvP 除外・セーブ互換');
{
  const effectApis = ['applyBattleStartEquipEffects', 'applyEquipRegenTick', 'maybeApplyEquipDebuffOnHit', 'getEquippedEffectEquips', 'effectEquipKey'];
  check('対戦エンジン (pvp-battle / online-room) は効果品に触らない',
    effectApis.every(api => !pvpBattle.includes(api) && !onlineRoom.includes(api)));
  check('セーブは effectEquipKey を任意項目として保存する',
    save.includes('effectEquipKey?: string') && save.includes('effectEquipKey: it.effectEquipKey'));
  check('既存の特技・敵の数値を変えていない (元の技の定義が残っている)',
    party.includes("name: 'ゆうきの一撃'") || party.includes('ゆうきの一撃'));
  check('効果の説明文が装備画面に出る経路がある (getEquipEffectLabels)',
    read('js/island-dex.ts').includes('getEquipEffectLabels(item)'));
}

console.log(`\n装備拡充テスト: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
