/*
  宝箱・装備見直し Phase 3 (2026/12/06) の回帰テスト
  ・戦闘ドロップ受け口: 対象種の雑魚を倒したときだけ 10〜15% で抽選し、
    勝利リザルト (pendingBattleDrops) に1行で出す。ボス・分身・召喚は対象外
  ・雑魚専用装備 (案A・第1弾6種): 種専用枠1つ。入手は撃破ドロップと捕獲時の所持の2経路。
    付け替え・取り外し・個体消滅時の付け戻し・ロード時の整合性チェックまで通す
  ・効果は役割を伸ばす範囲 (±10〜15% 相当) で、技・敵の基礎数値は変えない
  ・ボス報酬箱の固定ドロップ表: 全ボス分そろい、表の解決 (通常/試練/ステージ11) が正しい
  ・セーブ互換: 追加は任意項目のみ。旧セーブに項目が無くても壊れない作り
  ・PvP にドロップ・専用装備を持ち込まない (pvp-battle / online-room / getFighterSkillInfo)
  実行方法: node test/test_loot_drops.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const config = read('js/config.ts');
const party = read('js/party.ts');
const save = read('js/save.ts');
const battleCommands = read('js/battle-commands.ts');
const battleUi = read('js/battle-ui.ts');
const maze = read('js/maze-generate.ts');
const shop = read('js/island-shop.ts');
const dex = read('js/island-dex.ts');
const enemyTypesSrc = read('js/models-enemy-types.ts');
const pvp = read('js/pvp-battle.ts');
const onlineRoom = read('js/online-room.ts');
const indexHtml = read('index.html');
const styleCss = read('css/style.css');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

// ---- ソースからリテラルを抜き出して評価する小物 (test_loot_chests.js と同じ流儀) ----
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
// 関数を1つ抜き出す (actual_logic_loader と同じ括弧数え)
function extractFunctionSource(src, functionName) {
  const start = src.search(new RegExp(`(?:async\\s+)?function\\s+${functionName}\\s*\\(`));
  if (start < 0) throw new Error(`Function not found: ${functionName}`);
  const paramStart = src.indexOf('(', start);
  let paramDepth = 0, paramEnd = -1, inQuote = null, isEscaped = false;
  for (let i = paramStart; i < src.length; i++) {
    const ch = src[i];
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
  const bodyStart = (() => {
    // 戻り値の型注釈 (`): { ... } | null {` など) を読み飛ばして本体の '{' を探す
    let i = (paramEnd >= 0 ? paramEnd : start) + 1;
    while (i < src.length && /\s/.test(src[i])) i++;
    if (src[i] !== ':') return src.indexOf('{', paramEnd >= 0 ? paramEnd : start);
    const typeStart = i + 1;
    let d = 0, closedPairs = 0;
    for (let j = typeStart; j < src.length; j++) {
      const c = src[j];
      if (c === '{') {
        const soFar = src.slice(typeStart, j).trim();
        if (d === 0 && (closedPairs > 0 || (soFar.length > 0 && !soFar.startsWith('{')))) return j;
        d++;
      } else if (c === '}') { d--; if (d === 0) closedPairs++; }
    }
    return src.indexOf('{', paramEnd >= 0 ? paramEnd : start);
  })();
  let depth = 0, quote = null, escaped = false, lineComment = false, blockComment = false;
  for (let i = bodyStart; i < src.length; i++) {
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
    if (ch === '{') depth++;
    if (ch === '}' && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error(`Unclosed function: ${functionName}`);
}
function buildContext(snippets, globals) {
  const joined = snippets.join('\n');
  const stripped = transformSync('ctx.ts', joined);
  if (stripped.errors.length > 0) throw new Error('型除去に失敗: ' + stripped.errors.map(e => e.message).join('; '));
  const ctx = vm.createContext({ ...globals });
  vm.runInContext(stripped.code, ctx);
  return ctx;
}

// ENEMY_TYPES の名前一覧 (index が STAGE_BOSS_TYPE_IDX と対応する)
const enemyTypesRegion = enemyTypesSrc.slice(enemyTypesSrc.indexOf('const ENEMY_TYPES'), enemyTypesSrc.indexOf('window.ENEMY_TYPES'));
const enemyNames = [...enemyTypesRegion.matchAll(/\{\s*name:\s*'([^']+)'/g)].map(m => m[1]);

const sigDefs = evalLiteral(config, 'SIGNATURE_EQUIP_DEFS');
const sigValues = evalLiteral(config, 'SIGNATURE_EFFECT_VALUES');
const skillProfiles = evalLiteral(config, 'ALLY_SKILL_PROFILES');
const stageBossIdx = evalLiteral(config, 'STAGE_BOSS_TYPE_IDX');
const exStages = evalLiteral(config, 'EX_STAGES');
const effectLabels = evalLiteral(config, 'SPECIAL_EQUIP_EFFECT_LABELS');
const fixedTable = evalLiteral(maze, 'BOSS_FIXED_DROP_TABLE');

console.log('\n[loot-drops] 専用装備の定義 (第1弾6種)');
{
  const expected = [
    ['チョコドロップ', 'カカオのかけら', 'darkSkillUp'],
    ['大福おばけ', 'もちもちお守り', 'bindSticky'],
    ['いちごタルト姫', 'ベリーのティアラ', 'healUp'],
    ['カニマン', 'ハサミの勲章', 'tauntGuard'],
    ['たこやき一舟ボンバー', 'ソースの極意書', 'aoeSkillUp'],
    ['たい焼き忍者', 'あんこの手裏剣', 'confuseUp'],
  ];
  check('定義は6種ちょうど', sigDefs.length === 6, `len=${sigDefs.length}`);
  expected.forEach(([species, itemName, effectId]) => {
    const def = sigDefs.find(d => d.speciesName === species);
    check(`${species}: 定義があり、装備名と効果が設計どおり`, !!def && def.name === itemName && def.effectId === effectId,
      def ? JSON.stringify(def) : '定義なし');
    check(`${species}: 実在する種族`, enemyNames.includes(species));
    check(`${species}: ドロップ率は設計範囲 10〜15%`, !!def && def.dropRate >= 0.10 && def.dropRate <= 0.15, def && String(def.dropRate));
    check(`${species}: 捕獲時の所持率は低確率 (0より大きく20%以下)`, !!def && def.captureHoldRate > 0 && def.captureHoldRate <= 0.20, def && String(def.captureHoldRate));
  });
  check('key は全て相異なる', new Set(sigDefs.map(d => d.key)).size === sigDefs.length);
  check('売却価格の項目は持たない (売って稼ぐ対象にしない)', sigDefs.every(d => !('sellPrice' in d) && !('price' in d)));
}

console.log('\n[loot-drops] 効果量は ±10〜15% 相当の範囲で、各種の役割に合っている');
{
  check('闇技アップは +15% 以内', sigValues.darkSkillMult > 1 && sigValues.darkSkillMult <= 1.15, String(sigValues.darkSkillMult));
  check('全体攻撃アップは +10% 以内', sigValues.aoeSkillMult > 1 && sigValues.aoeSkillMult <= 1.10, String(sigValues.aoeSkillMult));
  check('回復アップは +15% 以内', sigValues.healMult > 1 && sigValues.healMult <= 1.15, String(sigValues.healMult));
  check('挑発中の軽減は -15% 以内 (0.85以上)', sigValues.tauntDamageMult >= 0.85 && sigValues.tauntDamageMult < 1, String(sigValues.tauntDamageMult));
  check('こんらん加算は +15pt 以内', sigValues.confuseBonus > 0 && sigValues.confuseBonus <= 0.15, String(sigValues.confuseBonus));
  // 各種の素の技が、専用装備の前提どおりの役割を持っている (技の数値そのものは変えていない)
  const choco = skillProfiles['チョコドロップ'];
  check('チョコドロップの技は闇属性の攻撃', !!choco && choco.role === 'attack' && choco.effectElement === 'dark', JSON.stringify(choco && choco.name));
  const tako = skillProfiles['たこやき一舟ボンバー'];
  check('たこやき一舟ボンバーの技は全体攻撃', !!tako && tako.aoe === true, JSON.stringify(tako && tako.name));
  const tart = skillProfiles['いちごタルト姫'];
  check('いちごタルト姫の技は回復', !!tart && (tart.healPct || 0) > 0, JSON.stringify(tart && tart.name));
  const crab = skillProfiles['カニマン'];
  check('カニマンの技はかばう', !!crab && (crab.coverTurns || 0) > 0, JSON.stringify(crab && crab.name));
  const ninja = skillProfiles['たい焼き忍者'];
  check('たい焼き忍者の技は背水の一撃', !!ninja && ninja.desperate === true, JSON.stringify(ninja && ninja.name));
  const daifuku = skillProfiles['大福おばけ'];
  check('大福おばけの技は足止め', !!daifuku && daifuku.bindTarget === true, JSON.stringify(daifuku && daifuku.name));
}

console.log('\n[loot-drops] 専用装備の所持・付け替え・効果 (実関数の振る舞い)');
{
  const obtained = new Set();
  const ctx = buildContext([
    `const SIGNATURE_EQUIP_DEFS = ${JSON.stringify(sigDefs)};`,
    `const SIGNATURE_EFFECT_VALUES = ${JSON.stringify(sigValues)};`,
    extractFunctionSource(config, 'getSignatureEquipDef'),
    extractFunctionSource(config, 'getSignatureEquipDefForSpecies'),
    extractFunctionSource(config, 'markSignatureEquipObtained'),
    'const signatureEquipInventory = [];',
    'let party = []; let box = []; const TRAINER = { name: "主人公", equips: { "頭": null, "服": null, "足": null } };',
    extractFunctionSource(party, 'getFighterSpeciesName'),
    extractFunctionSource(party, 'getSignatureEquipDefOf'),
    extractFunctionSource(party, 'createSignatureEquipInstance'),
    extractFunctionSource(party, 'grantSignatureEquip'),
    extractFunctionSource(party, 'getEquippedSignature'),
    extractFunctionSource(party, 'hasSignatureEffect'),
    extractFunctionSource(party, 'equipSignatureItem'),
    extractFunctionSource(party, 'unequipSignatureItem'),
    extractFunctionSource(party, 'detachSignatureEquip'),
    extractFunctionSource(party, 'normalizeSignatureEquips'),
    extractFunctionSource(party, 'signatureEffectValues'),
    extractFunctionSource(party, 'getSignatureSkillDamageMult'),
    extractFunctionSource(party, 'getSignatureHealMult'),
    extractFunctionSource(party, 'getSignatureTauntDamageMult'),
    extractFunctionSource(party, 'applySignatureSkillAdjust'),
    extractFunctionSource(party, 'rollSignatureBindSticky'),
    'this.api = { signatureEquipInventory, grantSignatureEquip, equipSignatureItem, unequipSignatureItem, detachSignatureEquip, normalizeSignatureEquips, getEquippedSignature, getSignatureSkillDamageMult, getSignatureHealMult, getSignatureTauntDamageMult, applySignatureSkillAdjust, rollSignatureBindSticky, setRosters: (p, b) => { party = p; box = b; } };',
  ], {
    window: {},
    performance: { now: () => 1000 + Math.random() * 1000 },
    signatureEquipObtained: obtained,
  });
  const api = ctx.api;
  const mkFighter = (species) => ({ name: species, typeRef: { name: species }, typeName: species, equips: { '頭': null, '服': null, '足': null }, signatureEquip: null, _iconUrl: 'x' });

  // 入手 (ドロップ/捕獲所持の共通入口)
  const g1 = api.grantSignatureEquip('cacaoFragment');
  check('入手すると所持リストに1個増える', !!g1 && api.signatureEquipInventory.length === 1);
  check('初入手は図鑑記録つき (isFirstForSpecies)', !!g1 && g1.isFirstForSpecies === true && obtained.has('チョコドロップ'));
  const g2 = api.grantSignatureEquip('cacaoFragment');
  check('2個目は図鑑記録なしで、別アイテムとして増える', !!g2 && g2.isFirstForSpecies === false && api.signatureEquipInventory.length === 2 && g2.item !== g1.item);
  check('未知の key では入手できない', api.grantSignatureEquip('no-such-key') === null && api.signatureEquipInventory.length === 2);

  // 付け替え
  const choco = mkFighter('チョコドロップ');
  const slime = mkFighter('スライム');
  check('種が合えば付けられる', api.equipSignatureItem(choco, g1.item) === true && choco.signatureEquip === g1.item && g1.item.equippedTo === choco);
  check('付けている個体からは効果が見える', !!api.getEquippedSignature(choco) && api.getEquippedSignature(choco).def.effectId === 'darkSkillUp');
  check('種が違う個体には付けられない', api.equipSignatureItem(slime, g2.item) === false && !slime.signatureEquip);
  check('他の個体が付けているアイテムは付けられない', api.equipSignatureItem(mkFighter('チョコドロップ'), g1.item) === false);
  check('付け替えると前のものは外れる', api.equipSignatureItem(choco, g2.item) === true && g1.item.equippedTo === null && choco.signatureEquip === g2.item);
  check('外すと所持に戻る (アイテムは消えない)', api.unequipSignatureItem(choco) === true && !choco.signatureEquip && g2.item.equippedTo === null && api.signatureEquipInventory.length === 2);

  // 効果ヘルパー
  api.equipSignatureItem(choco, g1.item);
  check('カカオのかけら: 闇技だけ 1.15倍', api.getSignatureSkillDamageMult(choco, { aoe: false }, 'dark') === 1.15
    && api.getSignatureSkillDamageMult(choco, { aoe: false }, 'fire') === 1);
  check('未装備では倍率は 1', api.getSignatureSkillDamageMult(slime, { aoe: true }, 'dark') === 1);
  const tako = mkFighter('たこやき一舟ボンバー');
  const gSauce = api.grantSignatureEquip('sauceManual');
  api.equipSignatureItem(tako, gSauce.item);
  check('ソースの極意書: 全体攻撃だけ 1.10倍', api.getSignatureSkillDamageMult(tako, { aoe: true }, 'fire') === 1.10
    && api.getSignatureSkillDamageMult(tako, { aoe: false }, 'fire') === 1);
  const tart = mkFighter('いちごタルト姫');
  api.equipSignatureItem(tart, api.grantSignatureEquip('berryTiara').item);
  check('ベリーのティアラ: 回復 1.15倍', api.getSignatureHealMult(tart) === 1.15 && api.getSignatureHealMult(choco) === 1);
  const crab = mkFighter('カニマン');
  api.equipSignatureItem(crab, api.grantSignatureEquip('crabMedal').item);
  crab.tauntTurns = 0;
  check('ハサミの勲章: 挑発していないと軽減なし', api.getSignatureTauntDamageMult(crab) === 1);
  crab.tauntTurns = 2;
  check('ハサミの勲章: 挑発中は被ダメージ 0.85倍', api.getSignatureTauntDamageMult(crab) === 0.85);
  const ninja = mkFighter('たい焼き忍者');
  api.equipSignatureItem(ninja, api.grantSignatureEquip('ankoShuriken').item);
  const baseSkill = { confuseChance: 0.5, confuseTurns: 2 };
  const adjusted = api.applySignatureSkillAdjust(ninja, baseSkill);
  check('あんこの手裏剣: こんらん率 +0.10 (元の定義は書き換えない)', adjusted !== baseSkill && Math.abs(adjusted.confuseChance - 0.6) < 1e-9 && baseSkill.confuseChance === 0.5);
  check('あんこの手裏剣: こんらん率は 0.95 で頭打ち', api.applySignatureSkillAdjust(ninja, { confuseChance: 0.9 }).confuseChance === 0.95);
  check('専用装備なしでは技はそのまま (コピーを作らない)', api.applySignatureSkillAdjust(choco, baseSkill) === baseSkill);
  const daifuku = mkFighter('大福おばけ');
  api.equipSignatureItem(daifuku, api.grantSignatureEquip('mochiCharm').item);
  const bindAdjusted = api.applySignatureSkillAdjust(daifuku, { bindTarget: true, hitRate: 0.9 });
  check('もちもちお守り: デバフ命中率が上がる (上限1)', bindAdjusted.hitRate === 1);
  check('もちもちお守り: ねばり抽選は装備中だけ当たる可能性がある', (() => { let hit = false; for (let i = 0; i < 200 && !hit; i++) hit = api.rollSignatureBindSticky(daifuku); return hit; })()
    && api.rollSignatureBindSticky(choco) === false);

  // 個体が消えるときの付け戻し
  api.detachSignatureEquip(daifuku);
  check('個体が消えるときは装備だけ所持に戻る', !daifuku.signatureEquip && api.signatureEquipInventory.some(it => it.key === 'mochiCharm' && !it.equippedTo));

  // ロード後の整合性チェック
  const wrong = mkFighter('スライム');
  const stray = api.grantSignatureEquip('cacaoFragment').item;
  wrong.signatureEquip = stray; stray.equippedTo = wrong;
  const good = mkFighter('チョコドロップ');
  const goodItem = api.grantSignatureEquip('cacaoFragment').item;
  good.signatureEquip = goodItem; goodItem.equippedTo = good;
  api.setRosters([good], [wrong]);
  api.normalizeSignatureEquips();
  check('整合性チェック: 種が合わない装備は外れて所持に戻る', !wrong.signatureEquip && stray.equippedTo === null);
  check('整合性チェック: 正しい装備はそのまま残る', good.signatureEquip === goodItem && goodItem.equippedTo === good);
}

console.log('\n[loot-drops] 戦闘ドロップの抽選 (実関数の振る舞い)');
{
  let randVal = 0;
  const grantedKeys = [];
  const seenKeys = new Set();
  const drops = [];
  const dropFn = loadActualFunction('js/battle-commands.ts', 'maybeDropSignatureEquip', {
    window: {},
    Math: { random: () => randVal, floor: Math.floor, max: Math.max, min: Math.min },
    getSignatureEquipDefForSpecies: (name) => sigDefs.find(d => d.speciesName === name) || null,
    grantSignatureEquip: (key) => { grantedKeys.push(key); const first = !seenKeys.has(key); seenKeys.add(key); return { item: { key }, isFirstForSpecies: first }; },
    pendingBattleDrops: drops,
    log: () => {},
  }).invoke;
  const mob = (name, extra = {}) => ({ type: { name }, isBoss: false, isExBoss: false, ...extra });

  randVal = 0; dropFn(mob('チョコドロップ'));
  check('対象種を倒して抽選に当たれば入手し、表示行が積まれる', grantedKeys.length === 1 && drops.some(l => l.includes('カカオのかけら')));
  check('初入手のときは図鑑記録の行も積まれる', drops.some(l => l.includes('ずかん')));
  randVal = 0; dropFn(mob('大福おばけ'));
  check('2種目も落とす (図鑑記録の行は種ごとに初回だけ)', grantedKeys.length === 2 && drops.filter(l => l.includes('ずかん')).length === 2);
  randVal = 0.99; dropFn(mob('チョコドロップ'));
  check('抽選に外れたら何も起きない', grantedKeys.length === 2);
  randVal = 0; dropFn(mob('スライム'));
  check('対象外の種は落とさない', grantedKeys.length === 2);
  randVal = 0; dropFn(mob('チョコドロップ', { isBoss: true }));
  check('ボス扱いの個体は落とさない', grantedKeys.length === 2);
  randVal = 0; dropFn(mob('チョコドロップ', { isSummoned: true }));
  check('召喚された個体は落とさない', grantedKeys.length === 2);
  randVal = 0; dropFn(mob('チョコドロップ', { isClone: true }));
  check('分身は落とさない', grantedKeys.length === 2);

  // 実際の出現率が定義の率に近い (統計チェック)
  let realRand = Math.random;
  let hits = 0; const trials = 20000;
  const statFn = loadActualFunction('js/battle-commands.ts', 'maybeDropSignatureEquip', {
    window: {},
    Math: { random: () => realRand(), floor: Math.floor, max: Math.max, min: Math.min },
    getSignatureEquipDefForSpecies: (name) => sigDefs.find(d => d.speciesName === name) || null,
    grantSignatureEquip: () => { hits++; return { item: {}, isFirstForSpecies: false }; },
    pendingBattleDrops: [],
    log: () => {},
  }).invoke;
  for (let i = 0; i < trials; i++) statFn(mob('カニマン'));
  check('実出現率は定義どおり約12% (10〜15%の範囲)', Math.abs(hits / trials - 0.12) < 0.02, `rate=${(hits / trials).toFixed(3)}`);
}

console.log('\n[loot-drops] ドロップ受け口の配線 (撃破・捕獲・勝利表示・戦闘開始リセット)');
{
  const defeatedSrc = extractFunctionSource(battleCommands, 'handleEnemyDefeated');
  check('撃破ハンドラがドロップ抽選を呼ぶ (EXP/コインと同じ撃破時点)', defeatedSrc.includes('maybeDropSignatureEquip(e)'));
  const captureStart = battleCommands.indexOf('async function executeCapture');
  const captureSrc = battleCommands.slice(captureStart, captureStart + 12000);
  check('捕獲時は所持率で抽選し、捕まえた個体に付けて仲間にする', captureSrc.includes('captureHoldRate') && captureSrc.includes('equipSignatureItem(captured, granted.item)'));
  check('捕獲時の所持も勝利表示に積まれる', captureSrc.includes('pendingBattleDrops.push'));
  const victorySrc = extractFunctionSource(battleUi, 'showBattleVictoryResults');
  check('勝利リザルトがドロップ行を表示して消費する', victorySrc.includes("getElementById('battle-victory-drops')") && victorySrc.includes('pendingBattleDrops.length = 0'));
  check('勝利モーダルにドロップ表示の置き場がある', indexHtml.includes('id="battle-victory-drops"'));
  check('ドロップ行のスタイルがある', styleCss.includes('.battle-victory-drop-line'));
  const startSrc = extractFunctionSource(battleUi, 'actuallyStartBattle');
  check('戦闘開始でドロップ表示の保留が空になる', startSrc.includes('pendingBattleDrops.length = 0'));
  const boundIdx = battleUi.indexOf('boundSticky');
  check('もちもちお守りの「ねばり」が足止め消費側にある', boundIdx >= 0 && battleUi.includes('(e as any).boundSticky'));
  check('ハサミの勲章の軽減が敵の攻撃側 (通常+必殺) に入っている',
    (battleUi.match(/getSignatureTauntDamageMult/g) || []).length >= 3);
  const coreSrc = extractFunctionSource(battleCommands, 'executeSkillAttackCore');
  check('攻撃技の威力に専用装備の倍率が重なる', coreSrc.includes('getSignatureSkillDamageMult'));
  const supportSrc = extractFunctionSource(battleCommands, 'executeSupportSkill');
  check('回復量にティアラの倍率が重なる', supportSrc.includes('getSignatureHealMult'));
  check('デバフ判定は専用装備調整済みのコピーで回る', supportSrc.includes('applySignatureSkillAdjust') && supportSrc.includes('applySkillStatusEffects(effSkill'));
}

console.log('\n[loot-drops] ボス固定ドロップ表');
{
  const allBossNames = new Set();
  Object.values(stageBossIdx).forEach(idx => allBossNames.add(enemyNames[idx]));
  allBossNames.add(enemyNames[40]); // ステージ11 おにぎりロード (特別管理)
  check('ボスは全部で21体', allBossNames.size === 21, `size=${allBossNames.size}`);
  const missing = [...allBossNames].filter(n => !fixedTable[n]);
  check('全ボスに固定ドロップがある', missing.length === 0, missing.join(','));
  const unknownKeys = Object.keys(fixedTable).filter(n => !enemyNames.includes(n));
  check('表のキーは全て実在するボス名', unknownKeys.length === 0, unknownKeys.join(','));
  check('表の品は部位・レア度・名前が正しい形',
    Object.values(fixedTable).every(s => ['頭', '服', '足'].includes(s.part) && s.rarity >= 1 && s.rarity <= 5 && typeof s.name === 'string' && s.name.length > 0));
  check('特殊効果は既存の nutritionEcho だけ (新しい効果の発明をしない)',
    Object.values(fixedTable).every(s => !s.specialEffect || s.specialEffect === 'nutritionEcho')
    && Object.values(fixedTable).some(s => s.specialEffect === 'nutritionEcho')
    && typeof effectLabels.nutritionEcho === 'string');

  // 宝箱 → ボス名の解決 (実関数)
  const fakeTypes = enemyNames.map(name => ({ name }));
  const resolveCtx = buildContext([
    'let currentStageNo = 1;',
    extractFunctionSource(maze, 'resolveBossNameForRewardChest'),
    extractFunctionSource(maze, 'getBossFixedDropSpec'),
    'this.api = { resolveBossNameForRewardChest, getBossFixedDropSpec, setStage: (n) => { currentStageNo = n; } };',
  ], {
    window: {},
    EX_STAGES: exStages,
    STAGE_BOSS_TYPE_IDX: stageBossIdx,
    ENEMY_TYPES: fakeTypes,
    BOSS_FIXED_DROP_TABLE: fixedTable,
    // 2026/12/08 追加(夜間監査): getBossFixedDropSpec が所持済み固定品を
    // 重複付与しないよう ownsEquipNamed を引くようになった
    ownsEquipNamed: () => false,
  });
  const resolve = resolveCtx.api.resolveBossNameForRewardChest;
  const spec = resolveCtx.api.getBossFixedDropSpec;
  const setStage = resolveCtx.api.setStage;
  setStage(1);
  check('通常のボス報酬箱はそのステージのボスに解決する', resolve({ id: 'stage1-boss-reward-chest' }) === 'バースデーケーキ王');
  setStage(11);
  check('ステージ11は特別管理のバーガーファイターに解決する', resolve({ id: 'stage11-boss-reward-chest' }) === 'バーガーファイター');
  setStage(17);
  check('最終ステージは のこりび菌王 に解決する', resolve({ id: 'stage17-boss-reward-chest' }) === 'のこりび菌王'
    && spec({ id: 'stage17-boss-reward-chest' }).name === 'のこりびの王冠');
  setStage(10);
  check('試練の宝箱は土台ステージのボスに解決する', resolve({ id: 'stage10-ex0-boss-reward-chest' }) === 'バースデーケーキ王'
    && resolve({ id: 'stage10-ex8-boss-reward-chest' }) === 'カニロード');
  check('固定品の生成は部位スケール (getEquipStat) を使う', shop.includes('function createFixedEquipItem') && shop.includes('getEquipStat(spec.part, spec.rarity)'));
  const openChestSrc = extractFunctionSource(maze, 'openChest');
  check('ボス報酬箱は固定表を先に引き、無ければランダムに落ちる',
    openChestSrc.includes('getBossFixedDropSpec(chest)') && openChestSrc.indexOf('getBossFixedDropSpec(chest)') < openChestSrc.indexOf('window.createEquipItem(rolledRarity)'));
}

console.log('\n[loot-drops] セーブ互換 (追加は任意項目のみ)');
{
  check('SaveData の専用装備項目は任意項目', save.includes('signatureEquipInventory?:') && save.includes('signatureEquipObtained?:'));
  check('仲間の保存は付けているときだけ id を書く', save.includes('...(f.signatureEquip ? { signatureEquipId: f.signatureEquip.id } : {})'));
  check('保存データに所持 (id+key) と図鑑記録が入る', save.includes('signatureEquipInventory:') && save.includes('signatureEquipObtained:'));
  check('読み込みは配列でないデータを弾く (旧セーブ=項目なしでも空で始まる)',
    save.includes("Array.isArray((data as any).signatureEquipInventory)"));
  check('読み込みで定義に無い key は捨てる', save.includes('getSignatureEquipDef(it.key)'));
  check('読み込み後に整合性チェックが走る', save.includes('normalizeSignatureEquips()'));
  check('復元は種族が合うときだけ付ける', save.includes('sig.speciesName === resolvedTypeName'));
  check('専用装備は汎用装備の所持リストとは別管理 (売却・ガチャ対象に混ざらない)',
    !shop.includes('signatureEquipInventory') && party.includes('const signatureEquipInventory'));
}

console.log('\n[loot-drops] 装備画面・図鑑の配線');
{
  check('ステータス画面に専用装備ボックスがある', indexHtml.includes('id="denpa-signature-box"'));
  check('ステータス画面が付け替えボックスを描く', dex.includes('renderDenpaSignatureBox(fighter)'));
  check('図鑑詳細に専用装備の記録欄がある', dex.includes('buildDexSignatureEquipHtml(type)'));
  check('図鑑の記録は入手記録 (signatureEquipObtained) で出し分ける', dex.includes('signatureEquipObtained.has(type.name)'));
  check('食べる・合成で個体が消えるとき装備を付け戻す',
    read('js/stomach.ts').includes('detachSignatureEquip(fighter)')
    && read('js/island-fusion.ts').includes('detachSignatureEquip(fighter)'));
}

console.log('\n[loot-drops] PvP に持ち込まない');
{
  // 2026/12/16 追随(loop12・37621b05): online-room.ts に PvP カード/チップの
  // DOM 再利用判定用 signature 変数(_pvpCardSignature 等)が入った。これは専用装備とは
  // 無関係なので、素の /signature/i ではなく専用装備系の識別子だけを見る形に絞る
  // (SignatureEquip / SignatureSkill / grantSignatureEquip / maybeDropSignatureEquip 等)。
  const sigEquipRef = /signature_?(equip|skill|heal|taunt|effect)|equipSignature|unequipSignature|grantSignature|maybeDropSignature|detachSignature|getEquippedSignature|hasSignatureEffect|isSignatureHeadwear|normalizeSignature|markSignature|findSignatureEquip|createSignatureEquip|rollSignature/i;
  check('pvp-battle.ts に専用装備・ドロップの参照が無い', !sigEquipRef.test(pvp) && !pvp.includes('専用装備'));
  check('online-room.ts に専用装備・ドロップの参照が無い', !sigEquipRef.test(onlineRoom) && !onlineRoom.includes('専用装備'));
  const skillInfoSrc = extractFunctionSource(battleCommands, 'getFighterSkillInfo');
  check('対戦の技生成 (getFighterSkillInfo) は専用装備に触らない', !sigEquipRef.test(skillInfoSrc));
  check('専用装備の効果は通常戦闘の経路だけに付いている',
    battleCommands.includes('getSignatureSkillDamageMult') && battleUi.includes('getSignatureTauntDamageMult'));
}

console.log(`\n宝箱見直し Phase 3 テスト: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
