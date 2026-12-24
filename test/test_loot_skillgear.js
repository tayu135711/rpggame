/*
  宝箱・装備見直し Phase 4 (2026/12/06) の回帰テスト
  ・特技変更装備 第1弾3品 (主人公=ゆうきの連撃 / タケオ=大物一本釣り /
    桜餅=やさしいお茶会): 装備中だけ第1のとくぎが差し替わり、
    外せば完全に元の技に戻る。本人以外が付けても発動しない
  ・数値検証: 新技の期待値は元の技の ±15% 以内 (監査ハーネスと同じ式での
    解析値 + 実ダメージ式のモンテカルロ)。既存技の数値は変えていない
  ・多段ヒット (skill.hits): ヒットごとに抽選し、合計の期待値は dmgMult 通り
  ・入手経路: 金の宝箱の目玉プール (未所持・加入後ステージでのみ) と
    試練 (EX1/EX5) のボス報酬箱。ガチャには入れない
  ・PvP 除外: チーム構築は getFighterSkillInfoForPvp (装備技を見ない) で解決する
  ・セーブ互換: 追加は任意項目 (skillChangeKey) のみ。旧セーブの装備でも壊れない
  実行方法: node test/test_loot_skillgear.js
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
const maze = read('js/maze-generate.ts');
const shop = read('js/island-shop.ts');
const dex = read('js/island-dex.ts');
const fusion = read('js/island-fusion.ts');
const onlineRoom = read('js/online-room.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

// ---- ソースからリテラルを抜き出して評価する小物 (test_loot_drops.js と同じ流儀) ----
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
// 型除去済みソースから関数を複数抜き出し、1つの vm コンテキストで実行する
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

/* ================= 定義表 ================= */
console.log('\n[loot-skillgear] 特技変更装備の定義表');
const defs = evalLiteral(config, 'SKILL_CHANGE_EQUIP_DEFS');
const defByKey = Object.fromEntries(defs.map(d => [d.key, d]));
check('定義は6品 (主人公・タケオ・桜餅に2品ずつ)',
  // 2026/12/06 変更(装備拡充): 星5の2品目 (かぜのバンダナ/おどるはっぴ/ほくほくの帽子) が加わり全6品
  defs.length === 6
  && defByKey.bravePendant && defByKey.bravePendant.forChara === 'trainer'
  && defByKey.bigGameHook && defByKey.bigGameHook.forChara === 'takeo'
  && defByKey.matchingRibbon && defByKey.matchingRibbon.forChara === 'sweetPotato'
  && defByKey.windBandana && defByKey.windBandana.forChara === 'trainer' && defByKey.windBandana.rarity === 5
  && defByKey.danceHappi && defByKey.danceHappi.forChara === 'takeo' && defByKey.danceHappi.rarity === 5
  && defByKey.hokuhokuHat && defByKey.hokuhokuHat.forChara === 'sweetPotato' && defByKey.hokuhokuHat.rarity === 5,
  JSON.stringify(defs.map(d => d.key)));
check('装備名と技名は設計どおり',
  defByKey.bravePendant.name === 'ゆうきのペンダント' && defByKey.bravePendant.skill.name === 'ゆうきの連撃'
  && defByKey.bigGameHook.name === '大物の釣り針' && defByKey.bigGameHook.skill.name === '大物一本釣り'
  && defByKey.matchingRibbon.name === 'おそろいのリボン' && defByKey.matchingRibbon.skill.name === 'やさしいお茶会'
  && defByKey.windBandana.name === 'かぜのバンダナ' && defByKey.windBandana.skill.name === 'かぜきり'
  && defByKey.danceHappi.name === 'おどるはっぴ' && defByKey.danceHappi.skill.name === 'さかなダンス'
  && defByKey.hokuhokuHat.name === 'ほくほくの帽子' && defByKey.hokuhokuHat.skill.name === 'ほくほくガード');
check('目玉プールの解禁ステージは加入後+段階分け (主人公5 / タケオ7 / 桜餅13)',
  // 2026/12/11 変更(入手経路監査): リボンは14だと目玉枠を出せる金箱 (実効最大13) が無く入手不能のため13
  defByKey.bravePendant.minStage === 5 && defByKey.bigGameHook.minStage === 7 && defByKey.matchingRibbon.minStage === 13
  && defByKey.windBandana.minStage === 10 && defByKey.danceHappi.minStage === 12 && defByKey.hokuhokuHat.minStage === 15);
check('部位は頭/服/足のいずれか、レア度は範囲内',
  defs.every(d => ['頭', '服', '足'].includes(d.part) && d.rarity >= 1 && d.rarity <= 5));

/* ================= 数値検証 (期待値) ================= */
console.log('\n[loot-skillgear] 数値検証: 解析値 (監査ハーネスと同じ式)');
const SKILL_BONUS = 1.3; // SKILL_ATTACK_POWER_BONUS (test_balance_audit.js が実在を固定)
const critFactor = (p) => (1 - p) + 1.7 * p;
const skillFactor = (s) => (s.dmgMult ?? 1) * SKILL_BONUS * critFactor(s.critChance ?? 0);
const BASE_HERO = { dmgMult: 1.3, mpCost: 8, critChance: 0 };
const BASE_TAKEO = { dmgMult: 1.35, mpCost: 9, critChance: 0 };
const evRatioHero = skillFactor(defByKey.bravePendant.skill) / skillFactor(BASE_HERO);
const evRatioTakeo = skillFactor(defByKey.bigGameHook.skill) / skillFactor(BASE_TAKEO);
console.log(`  ゆうきの連撃: 実効×${skillFactor(defByKey.bravePendant.skill).toFixed(3)} vs ゆうきの一撃 ×${skillFactor(BASE_HERO).toFixed(3)} → 比 ${evRatioHero.toFixed(3)} (MP ${BASE_HERO.mpCost}→${defByKey.bravePendant.skill.mpCost})`);
console.log(`  大物一本釣り: 実効×${skillFactor(defByKey.bigGameHook.skill).toFixed(3)} vs 一本釣りスラッシュ ×${skillFactor(BASE_TAKEO).toFixed(3)} → 比 ${evRatioTakeo.toFixed(3)} (MP ${BASE_TAKEO.mpCost}→${defByKey.bigGameHook.skill.mpCost})`);
check('ゆうきの連撃の期待値は元の技の±15%以内', evRatioHero >= 0.85 && evRatioHero <= 1.15, `ratio=${evRatioHero}`);
check('大物一本釣りの期待値は元の技の±15%以内', evRatioTakeo >= 0.85 && evRatioTakeo <= 1.15, `ratio=${evRatioTakeo}`);
check('大物一本釣りは足止め25% (hitRate) つきで、追加効果の対価としてMPが増えている',
  defByKey.bigGameHook.skill.bindTarget === true && defByKey.bigGameHook.skill.hitRate === 0.25
  && defByKey.bigGameHook.skill.mpCost > BASE_TAKEO.mpCost);
const waterSkill = evalLiteral(config, 'ELEMENT_SKILLS').water;
const healRatio = defByKey.matchingRibbon.skill.healPct / waterSkill.healPct;
console.log(`  やさしいお茶会: 全体回復 ${Math.round(defByKey.matchingRibbon.skill.healPct * 100)}% vs いやしのしずく ${Math.round(waterSkill.healPct * 100)}% → 比 ${healRatio.toFixed(3)} (MP ${waterSkill.mpCost}→${defByKey.matchingRibbon.skill.mpCost})`);
check('やさしいお茶会は全体回復で、回復量は既存の全体回復の±15%以内',
  defByKey.matchingRibbon.skill.role === 'heal' && !defByKey.matchingRibbon.skill.target
  && healRatio >= 0.85 && healRatio <= 1.15, `ratio=${healRatio}`);

console.log('\n[loot-skillgear] 数値検証: モンテカルロ (実ダメージ式の再現)');
function simAttackMean(atk, skill, n) {
  let sum = 0;
  for (let i = 0; i < n; i++) {
    if (skill.hits && skill.hits > 1) {
      let total = 0;
      for (let h = 0; h < skill.hits; h++) {
        let d = Math.max(1, Math.round(atk + Math.random() * 5));
        if (Math.random() < (skill.critChance || 0)) d = Math.round(d * 1.7);
        total += Math.max(1, Math.round(d * (skill.dmgMult * SKILL_BONUS / skill.hits)));
      }
      sum += total;
    } else {
      let d = Math.max(1, Math.round(atk + Math.random() * 5));
      if (Math.random() < (skill.critChance || 0)) d = Math.round(d * 1.7);
      sum += Math.round(d * skill.dmgMult * SKILL_BONUS);
    }
  }
  return sum / n;
}
for (const atk of [9, 40]) {
  const base = simAttackMean(atk, BASE_HERO, 60000);
  const rengeki = simAttackMean(atk, defByKey.bravePendant.skill, 60000);
  const ratio = rengeki / base;
  console.log(`  ATK${atk}: ゆうきの一撃 平均 ${base.toFixed(2)} / ゆうきの連撃 平均 ${rengeki.toFixed(2)} → 比 ${ratio.toFixed(3)}`);
  check(`ATK${atk}: 連撃の実測平均は一撃の±15%以内`, ratio >= 0.85 && ratio <= 1.15, `ratio=${ratio}`);
  const takeoBase = simAttackMean(atk, BASE_TAKEO, 60000);
  const takeoNew = simAttackMean(atk, defByKey.bigGameHook.skill, 60000);
  const tRatio = takeoNew / takeoBase;
  console.log(`  ATK${atk}: 一本釣りスラッシュ 平均 ${takeoBase.toFixed(2)} / 大物一本釣り 平均 ${takeoNew.toFixed(2)} → 比 ${tRatio.toFixed(3)}`);
  check(`ATK${atk}: 大物一本釣りの実測平均は元の±15%以内`, tRatio >= 0.85 && tRatio <= 1.15, `ratio=${tRatio}`);
}
{
  // 多段ヒットは「2回に分かれて当たる」こと自体も確認する (1ヒットの表示分割ではない)
  const src = battleCommands;
  check('battle-commands に多段ヒットの実抽選 (skill.hits) がある',
    src.includes('skillHitCount') && src.includes('skill.hits') && src.includes('rollSkillBaseDmg'));
  const rollDebuff = loadActualFunction('js/config.ts', 'rollDebuffHit', {}).invoke;
  let hits = 0; const N = 40000;
  for (let i = 0; i < N; i++) if (rollDebuff(defByKey.bigGameHook.skill)) hits++;
  const rate = hits / N;
  console.log(`  大物一本釣りの足止め判定: ${hits}/${N} = ${rate.toFixed(3)} (設計 0.25)`);
  check('足止めの実測率は約25%', Math.abs(rate - 0.25) < 0.02, `rate=${rate}`);
}

/* ================= 技の解決 (装備で差し替え・外すと復帰・PvP除外) ================= */
console.log('\n[loot-skillgear] 技の解決');
const getDefStub = (key) => defByKey[key] || null;
const partyFns = loadFunctions('js/party.ts', ['getSkillChangeCharaKey', 'getEquippedSkillChangeSkill'], {
  getSkillChangeEquipDef: getDefStub,
});
const mkItem = (key) => ({ id: Math.random(), name: 'x', part: '頭', rarity: 4, hpBonus: 0, atkBonus: 0, skillChangeKey: key, equippedTo: null });
const emptySlots = () => ({ '頭': null, '服': null, '足': null });
const trainerWith = (item) => { const e = emptySlots(); if (item) e[item.part] = item; return { name: 'あなた', isTrainer: true, element: 'light', equips: e, skillProfile: { role: 'attack', name: 'ゆうきの一撃', dmgMult: 1.3, mpCost: 8 } }; };
{
  const pendant = { ...mkItem('bravePendant'), part: defByKey.bravePendant.part };
  const got = partyFns.getEquippedSkillChangeSkill(trainerWith(pendant));
  check('主人公がペンダントを付けると ゆうきの連撃 になる', got && got.name === 'ゆうきの連撃' && got.hits === 2, JSON.stringify(got));
  check('返る技は定義のコピー (書き換えても定義は無事)',
    got !== defByKey.bravePendant.skill && (got.name = '改竄', defByKey.bravePendant.skill.name === 'ゆうきの連撃'));
  check('何も付けていなければ null (通常解決に進む)', partyFns.getEquippedSkillChangeSkill(trainerWith(null)) === null);
  const takeoWithPendant = { name: 'タケオ', isTakeoAlly: true, element: 'light', equips: (() => { const e = emptySlots(); e[pendant.part] = pendant; return e; })() };
  check('タケオが主人公のペンダントを付けても発動しない', partyFns.getEquippedSkillChangeSkill(takeoWithPendant) === null);
  const hook = { ...mkItem('bigGameHook'), part: defByKey.bigGameHook.part };
  const takeoWithHook = { name: 'タケオ', isTakeoAlly: true, element: 'light', equips: (() => { const e = emptySlots(); e[hook.part] = hook; return e; })() };
  check('タケオが釣り針を付けると 大物一本釣り になる',
    (partyFns.getEquippedSkillChangeSkill(takeoWithHook) || {}).name === '大物一本釣り');
  const ribbon = { ...mkItem('matchingRibbon'), part: defByKey.matchingRibbon.part };
  const spWithRibbon = { name: '桜餅', isSweetPotatoAlly: true, element: 'water', equips: (() => { const e = emptySlots(); e[ribbon.part] = ribbon; return e; })() };
  const spSkill = partyFns.getEquippedSkillChangeSkill(spWithRibbon);
  check('桜餅がリボンを付けると やさしいお茶会 (全体回復) になる',
    spSkill && spSkill.name === 'やさしいお茶会' && spSkill.role === 'heal' && spSkill.healPct === 0.30, JSON.stringify(spSkill));
  const monster = { name: 'チョコドロップ', element: 'dark', equips: (() => { const e = emptySlots(); e[pendant.part] = pendant; return e; })() };
  check('捕獲モンスターには発動しない', partyFns.getEquippedSkillChangeSkill(monster) === null);
  const oldItem = { id: 1, name: 'ふつうのぼうし', part: '頭', rarity: 1, hpBonus: 3, atkBonus: 0, equippedTo: null };
  const trainerOld = { name: 'あなた', isTrainer: true, element: 'light', equips: { '頭': oldItem, '服': null, '足': null } };
  check('旧セーブの装備 (skillChangeKey 無し) でも壊れず null', partyFns.getEquippedSkillChangeSkill(trainerOld) === null);
}
{
  const bcFns = loadFunctions('js/battle-commands.ts', ['getFighterSkillInfo', 'getFighterSkillInfoForPvp'], {
    window: { ELEMENT_SKILLS: { light: { role: 'attack', name: '属性技', dmgMult: 1, mpCost: 5 } }, ALLY_SKILL_PROFILES: {} },
    getEquippedSkillChangeSkill: partyFns.getEquippedSkillChangeSkill,
  });
  const pendant = { ...mkItem('bravePendant'), part: defByKey.bravePendant.part };
  const withPendant = trainerWith(pendant);
  check('getFighterSkillInfo: 装備中は装備技が最優先',
    (bcFns.getFighterSkillInfo(withPendant) || {}).name === 'ゆうきの連撃');
  check('getFighterSkillInfo: 外せば元の ゆうきの一撃 に戻る',
    (bcFns.getFighterSkillInfo(trainerWith(null)) || {}).name === 'ゆうきの一撃');
  check('getFighterSkillInfoForPvp: 装備中でも素の ゆうきの一撃 (PvP除外)',
    (bcFns.getFighterSkillInfoForPvp(withPendant) || {}).name === 'ゆうきの一撃');
  check('PvP構築 (online-room) は ForPvp で解決している', onlineRoom.includes('getFighterSkillInfoForPvp'));
  check('battle-commands は ForPvp を公開している', battleCommands.includes('window.getFighterSkillInfoForPvp = getFighterSkillInfoForPvp'));
}

/* ================= アイテム生成 ================= */
console.log('\n[loot-skillgear] アイテム生成');
{
  const shopFns = loadFunctions('js/island-shop.ts', ['createSkillChangeEquipItem', 'createFixedEquipItem'], {
    getSkillChangeEquipDef: getDefStub,
    getEquipStat: () => ({ hp: 11, atk: 7 }),
    performance: { now: () => 1000 },
  });
  const item = shopFns.createSkillChangeEquipItem('bravePendant');
  check('createSkillChangeEquipItem: 定義どおりの名前・部位・skillChangeKey',
    item && item.name === 'ゆうきのペンダント' && item.part === '頭' && item.skillChangeKey === 'bravePendant' && item.hpBonus === 11 && item.atkBonus === 7,
    JSON.stringify(item));
  check('createSkillChangeEquipItem: 未知のキーは null', shopFns.createSkillChangeEquipItem('no-such') === null);
  const fixed = shopFns.createFixedEquipItem({ name: 'ゆうきのペンダント', part: '頭', rarity: 4, skillChangeKey: 'bravePendant' });
  check('createFixedEquipItem: skillChangeKey を載せられる (試練ドロップ用)',
    fixed && fixed.skillChangeKey === 'bravePendant');
}

/* ================= 入手経路: 目玉プール ================= */
console.log('\n[loot-skillgear] 入手経路: 金の宝箱の目玉プール');
const specialPool = evalLiteral(maze, 'CHEST_SPECIAL_POOL');
check('CHEST_SPECIAL_POOL に特技変更装備6品のキーが入っている',
  // 2026/12/06 変更(船移動 Phase 4): 船パーツ7品 (kind: 'shipPart') が加わり全10品になった
  // 2026/12/08 変更: 店売りの基本船パーツ4品が加わり全22品になった
  // 2026/12/06 変更(装備拡充): 特技変更3品+効果つき5品が加わり全18品になった
  specialPool.length === 11 && ['bravePendant', 'bigGameHook', 'matchingRibbon', 'windBandana', 'danceHappi', 'hokuhokuHat'].every(k => specialPool.some(e => e.key === k)));
{
  const mazeFns2 = loadFunctions('js/maze-generate.ts', ['getAvailableChestSpecialEntries'], {
    CHEST_SPECIAL_POOL: specialPool,
    getSkillChangeEquipDef: getDefStub,
    playerEquipInventory: [],
  });
  check('ステージ1では何も出ない (解禁前)', mazeFns2.getAvailableChestSpecialEntries(1).length === 0);
  check('ステージ3ではまだ出ない (段階分けでペンダントは5から)', mazeFns2.getAvailableChestSpecialEntries(3).length === 0);
  check('ステージ5ではペンダントだけ (釣り針は7から)', JSON.stringify(mazeFns2.getAvailableChestSpecialEntries(5).map(e => e.key)) === '["bravePendant"]');
  check('ステージ7ではペンダント+釣り針', JSON.stringify(mazeFns2.getAvailableChestSpecialEntries(7).map(e => e.key)) === '["bravePendant","bigGameHook"]');
  // 2026/12/06 変更(装備拡充): 2品目 (バンダナ10/はっぴ12) が加わり、ステージ14では特技変更5品
  // (このハーネスでは効果つき・船パーツは定義スタブが無いため出ない)
  check('ステージ14では特技変更5品 (ほくほくの帽子は15から)', JSON.stringify(mazeFns2.getAvailableChestSpecialEntries(14).map(e => e.key)) === '["bravePendant","bigGameHook","matchingRibbon","windBandana","danceHappi"]');
  // 2026/12/11 変更(入手経路監査): リボンの解禁を14→13に下げたため実効13で出る (帽子は15からで出ない)
  check('イベント (101) は実効13扱いでリボンは出るが帽子は出ない', JSON.stringify(mazeFns2.getAvailableChestSpecialEntries(101).map(e => e.key)) === '["bravePendant","bigGameHook","matchingRibbon","windBandana","danceHappi"]');
  const mazeFnsOwned = loadFunctions('js/maze-generate.ts', ['getAvailableChestSpecialEntries'], {
    CHEST_SPECIAL_POOL: specialPool,
    getSkillChangeEquipDef: getDefStub,
    playerEquipInventory: [{ skillChangeKey: 'bravePendant' }],
  });
  check('所持済みのペンダントはプールから外れる',
    JSON.stringify(mazeFnsOwned.getAvailableChestSpecialEntries(14).map(e => e.key)) === '["bigGameHook","matchingRibbon","windBandana","danceHappi"]');
  // カテゴリ抽選: 目玉帯を引いたとき、出せる項目があれば special、無ければ equip
  // (2026/12/06 宝箱レア度: 金の重みは 家具55/装備25/目玉15/コイン5、目玉帯は80〜95%)
  const fakeMath = { random: () => 0.85, floor: Math.floor, max: Math.max, min: Math.min };
  const rollWith = loadFunctions('js/maze-generate.ts', ['rollChestLootCategory'], {
    CHEST_SPECIAL_POOL: specialPool,
    getAvailableChestSpecialEntries: () => [{ key: 'bravePendant' }],
    window: { GOLDEN_CHEST_LOOT_WEIGHTS: { furniture: 55, equip: 25, special: 15, coin: 5 }, CHEST_LOOT_WEIGHTS: { coin: 40, item: 35, equip: 25 } },
    Math: fakeMath,
    currentStageNo: 5,
  });
  check('金: 目玉帯+出せる項目あり → special', rollWith.rollChestLootCategory('gold') === 'special');
  const rollWithout = loadFunctions('js/maze-generate.ts', ['rollChestLootCategory'], {
    CHEST_SPECIAL_POOL: specialPool,
    getAvailableChestSpecialEntries: () => [],
    window: { GOLDEN_CHEST_LOOT_WEIGHTS: { furniture: 55, equip: 25, special: 15, coin: 5 }, CHEST_LOOT_WEIGHTS: { coin: 40, item: 35, equip: 25 } },
    Math: fakeMath,
    currentStageNo: 5,
  });
  check('金: 目玉帯+出せる項目なし → equip に合流', rollWithout.rollChestLootCategory('gold') === 'equip');
  check('openChest に special 分岐がある', maze.includes("lootCategory === 'special'") && maze.includes('createSkillChangeEquipItem'));
  const gachaBody = extractFunctionSource(stripTypes('js/island-shop.ts'), 'createEquipItem');
  check('ガチャ・通常生成 (createEquipItem) は skillChangeKey を付けない',
    !gachaBody.includes('skillChangeKey'), gachaBody.slice(0, 80));
}

/* ================= 入手経路: 試練のボス報酬箱 ================= */
console.log('\n[loot-skillgear] 入手経路: 試練 (EX) のボス報酬箱');
{
  const exStages = evalLiteral(config, 'EX_STAGES');
  const fixedTable = evalLiteral(maze, 'BOSS_FIXED_DROP_TABLE');
  const exDropMap = evalLiteral(maze, 'EX_SKILL_CHANGE_DROP_BY_BASE_STAGE');
  check('EX特技ドロップ対応は baseStage 1 と 5', exDropMap[1] === 'bravePendant' && exDropMap[5] === 'bigGameHook', JSON.stringify(exDropMap));
  const enemyTypes = [];
  enemyTypes[1] = { name: 'バースデーケーキ王' };
  enemyTypes[9] = { name: '羊羹将軍' };
  enemyTypes[17] = { name: '海の精霊' };
  const mkMazeFns = (inv, stageNo) => loadFunctions('js/maze-generate.ts', ['resolveBossNameForRewardChest', 'getBossFixedDropSpec'], {
    EX_STAGES: exStages,
    BOSS_FIXED_DROP_TABLE: fixedTable,
    EX_SKILL_CHANGE_DROP_BY_BASE_STAGE: exDropMap,
    STAGE_BOSS_TYPE_IDX: { 1: 1, 2: 9, 5: 17 },
    ENEMY_TYPES: enemyTypes,
    getSkillChangeEquipDef: getDefStub,
    // 2026/12/08 追加(夜間監査): 固定品の重複付与防止で ownsEquipNamed を引く
    ownsEquipNamed: (name) => inv.some(e => e && e.name === name),
    playerEquipInventory: inv,
    currentStageNo: stageNo,
  });
  const fnsFresh = mkMazeFns([], 10);
  const ex1 = fnsFresh.getBossFixedDropSpec({ id: 'stage10-ex0-boss-reward-chest' });
  check('試練1 (バースデーケーキ王) 未所持 → ゆうきのペンダント',
    ex1 && ex1.skillChangeKey === 'bravePendant' && ex1.name === 'ゆうきのペンダント', JSON.stringify(ex1));
  const ex5 = fnsFresh.getBossFixedDropSpec({ id: 'stage10-ex4-boss-reward-chest' });
  check('試練5 (海の精霊) 未所持 → 大物の釣り針',
    ex5 && ex5.skillChangeKey === 'bigGameHook', JSON.stringify(ex5));
  const ex2 = fnsFresh.getBossFixedDropSpec({ id: 'stage10-ex1-boss-reward-chest' });
  check('試練2 (羊羹将軍) は通常の固定品のまま', ex2 && ex2.name === '将軍の陣羽織' && !ex2.skillChangeKey, JSON.stringify(ex2));
  const fnsOwned = mkMazeFns([{ skillChangeKey: 'bravePendant' }], 10);
  const ex1Owned = fnsOwned.getBossFixedDropSpec({ id: 'stage10-ex0-boss-reward-chest' });
  check('試練1 所持済み → 通常の固定品 (王のろうそく冠) に戻る',
    ex1Owned && ex1Owned.name === '王のろうそく冠' && !ex1Owned.skillChangeKey, JSON.stringify(ex1Owned));
  const normal1 = mkMazeFns([], 1).getBossFixedDropSpec({ id: 'stage1-boss-reward-chest' });
  check('通常ステージのボス報酬箱は固定表どおり (Phase 3 不変)',
    normal1 && normal1.name === '王のろうそく冠', JSON.stringify(normal1));
}

/* ================= ラベルとセーブ互換 ================= */
console.log('\n[loot-skillgear] ラベル表示とセーブ互換');
{
  const cfgFns = loadFunctions('js/config.ts', ['getSkillChangeEquipDef', 'getEquipSkillChangeLabel'], {
    SKILL_CHANGE_EQUIP_DEFS: defs,
  });
  check('ラベルは「とくぎ変更：技名（キャラ専用・部屋コード対戦では効かない）」',
    cfgFns.getEquipSkillChangeLabel({ skillChangeKey: 'bravePendant' }) === 'とくぎ変更：ゆうきの連撃（主人公専用・部屋コード対戦では効かない）',
    cfgFns.getEquipSkillChangeLabel({ skillChangeKey: 'bravePendant' }));
  check('通常装備のラベルは空', cfgFns.getEquipSkillChangeLabel({}) === '' && cfgFns.getEquipSkillChangeLabel(null) === '');
  check('装備画面にラベル表示がある', dex.includes('getEquipSkillChangeLabel'));
  check('ダイヤショップの購入結果の表示にラベルがある(旧ガチャ結果の置き換え)', shop.includes('getEquipEffectLabels'));
  check('ダイヤショップの星4装備はステージ10以降に解禁 (段階分け)', shop.includes('isStageCleared(9)') && shop.includes('ステージ10で買えるよ'));
  check('宝箱ポップアップにラベルがある', maze.includes('getEquipSkillChangeLabel'));
  check('セーブに skillChangeKey を書き出す', save.includes('skillChangeKey: it.skillChangeKey'));
  check('EquipItemLike の skillChangeKey は任意項目 (旧セーブ安全)', save.includes('skillChangeKey?: string'));
  check('ロードは Object.assign で項目を引き継ぐ (未知項目でも壊れない)',
    save.includes('Object.assign({}, it, { equippedTo: null })'));
  check('既存技の数値は不変 (ゆうきの一撃 1.3/MP8、一本釣り 1.35/MP9)',
    party.includes("name: 'ゆうきの一撃', dmgMult: 1.3, mpCost: 8")
    && party.includes("name: '一本釣りスラッシュ', dmgMult: 1.35, mpCost: 9"));
}

console.log(`\n宝箱見直し Phase 4 テスト: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
