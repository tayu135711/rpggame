/*
  宝箱レア度 (2026/12/06) の回帰テスト
  ・レア度はブロンズ/銀/金/ボスの金の4種。配置は従来の spawnChest 引数とIDから導出する
  ・一宝箱には一景品 (例外なし)。ボスの金は初回クリア=証だけ、再戦=装備1品、再戦でも出現する
  ・金は家具が主役 (全18種・未所持優先)。銀は回復薬寄り＋コイン多め＋装備★3まで
  ・開封済み宝箱のIDと記録は不変 (ボス宝箱だけ再戦で再出現する)
  実行方法: node test/test_loot_chests.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const readOptional = (p) => { try { return read(p); } catch (e) { return ''; } };
const config = read('js/config.ts');
const maze = read('js/maze-generate.ts');
const village = read('js/village-town.ts');
const deco = read('js/island-decoration.ts');
const shop = read('js/island-shop.ts');
const battleCmd = read('js/battle-commands.ts');
const islandStage = read('js/island-stage.ts');
const html = read('index.html');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

// ---- ソースから配列/オブジェクトリテラルを抜き出して評価する小物 ----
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

const bronzeWeights = evalLiteral(config, 'CHEST_LOOT_WEIGHTS');
const silverWeights = evalLiteral(config, 'SILVER_CHEST_LOOT_WEIGHTS');
const goldenWeights = evalLiteral(config, 'GOLDEN_CHEST_LOOT_WEIGHTS');
const consumablePool = evalLiteral(maze, 'CHEST_CONSUMABLE_POOL');
const specialPool = evalLiteral(maze, 'CHEST_SPECIAL_POOL');
const decoDefs = evalLiteral(deco, 'DECORATION_ITEM_DEFS');

console.log('\n[loot-chests] レア度ごとの重み');
check('ブロンズは コイン40/アイテム35/装備25 (従来のふつう)',
  bronzeWeights.coin === 40 && bronzeWeights.item === 35 && bronzeWeights.equip === 25,
  JSON.stringify(bronzeWeights));
check('銀は 回復薬寄りアイテム45/コイン35/装備20',
  silverWeights.item === 45 && silverWeights.coin === 35 && silverWeights.equip === 20,
  JSON.stringify(silverWeights));
check('金は 家具55/装備25/目玉15/コイン5 (家具が主役)',
  goldenWeights.furniture === 55 && goldenWeights.equip === 25 && goldenWeights.special === 15 && goldenWeights.coin === 5,
  JSON.stringify(goldenWeights));
check('金の目玉プールには特技変更装備3品が入った (Phase 4)',
  Array.isArray(specialPool)
  && ['bravePendant', 'bigGameHook', 'matchingRibbon'].every(k => specialPool.some(e => e.key === k)),
  JSON.stringify(specialPool));
check('金の目玉プールには船パーツ11品も入った (船移動 Phase 4 + 基本4品)',
  // 2026/12/06 変更(装備拡充): 特技変更3品+効果つき5品が加わり全18品になった
  // 2026/12/08 変更: 店売りの基本船パーツ4品が加わり全22品・船パーツ11品になった
  Array.isArray(specialPool) && specialPool.length === 22
  && specialPool.filter(e => e.kind === 'shipPart').length === 11
  && ['figurehead_star', 'sail_big', 'cannon_bronze', 'hull_sturdy', 'sail_stripe', 'hull_candy', 'figurehead_whale', 'cannon_silver', 'figurehead_moon', 'hull_gold', 'cannon_gold']
    .every(k => specialPool.some(e => e.key === k && e.kind === 'shipPart')),
  JSON.stringify(specialPool));
check('金の目玉プールには効果つき装備5品も入った (装備拡充)',
  Array.isArray(specialPool)
  && specialPool.filter(e => e.kind === 'effectEquip').length === 5
  && ['cheerMantle', 'windSocks', 'manpukuHat', 'moistNecklace', 'stickyApron']
    .every(k => specialPool.some(e => e.key === k && e.kind === 'effectEquip')),
  JSON.stringify(specialPool));
check('重みは window に公開される(他ファイルから読める)',
  config.includes('window.CHEST_LOOT_WEIGHTS = CHEST_LOOT_WEIGHTS')
  && config.includes('window.SILVER_CHEST_LOOT_WEIGHTS = SILVER_CHEST_LOOT_WEIGHTS')
  && config.includes('window.GOLDEN_CHEST_LOOT_WEIGHTS = GOLDEN_CHEST_LOOT_WEIGHTS'));

console.log('\n[loot-chests] レア度の導出 (配置・IDから)');
const rarityFn = loadActualFunction('js/maze-generate.ts', 'chestRarityForSpawn', {}).invoke;
check('ボス報酬はボスの金', rarityFn(true, 'stage1-boss-reward-chest', true) === 'bossGold');
check('金色指定は金 (隠し部屋・お礼・スイッチ宝箱)', rarityFn(true, 'stage2-f1-switch-treasure', false) === 'gold'
  && rarityFn(true, 'village-1-thanks', false) === 'gold');
check('奥の固定宝箱は銀', rarityFn(false, 'stage3-f2-fixed-chest', false) === 'silver');
check('村の家Bは銀', rarityFn(false, 'village-1-house-b', false) === 'silver');
check('村の裏の隠し宝箱は銀', rarityFn(false, 'village-5-back', false) === 'silver');
check('夜の宝箱は銀', rarityFn(false, 'night-chest-3-0-20261206', false) === 'silver');
check('秘密の宝箱は銀', rarityFn(false, 'stage4-secret-chest', false) === 'silver'
  && rarityFn(false, 'stage11-memory-3-4', false) === 'silver');
check('紋章の隠し箱・ステージ12の部屋・101船長室は銀',
  rarityFn(false, 'stage9-crest-cache', false) === 'silver'
  && rarityFn(false, 'stage12-room6-chest', false) === 'silver'
  && rarityFn(false, 'stage101-cabin-chest', false) === 'silver');
check('通常の迷路宝箱・村の家A/Cはブロンズ',
  rarityFn(false, 'stage3-f1-chest-2-5', false) === 'bronze'
  && rarityFn(false, 'village-1-house-a', false) === 'bronze'
  && rarityFn(false, 'stage101-cargo-chest', false) === 'bronze');
check('ミミック化はブロンズだけ', maze.includes("rarity === 'bronze' && isMimicChestId(id, currentStageNo)"));
check('見た目はレア度で色分けされる', maze.includes('CHEST_RARITY_COLORS') && maze.includes("silver:") && maze.includes("bossGold:"));

console.log('\n[loot-chests] カテゴリ抽選の振る舞い');
let randFn = Math.random;
const fakeMath = { random: () => randFn(), floor: Math.floor, max: Math.max, min: Math.min };
const categoryFn = loadActualFunction('js/maze-generate.ts', 'rollChestLootCategory', {
  window: { CHEST_LOOT_WEIGHTS: bronzeWeights, SILVER_CHEST_LOOT_WEIGHTS: silverWeights, GOLDEN_CHEST_LOOT_WEIGHTS: goldenWeights },
  CHEST_SPECIAL_POOL: specialPool,
  getAvailableChestSpecialEntries: () => [{ key: 'bravePendant' }],
  Math: fakeMath,
  currentStageNo: 5,
}).invoke;
{
  randFn = Math.random;
  const count = (rarity, n) => { const c = {}; for (let i = 0; i < n; i++) { const k = categoryFn(rarity); c[k] = (c[k] || 0) + 1; } return c; };
  const b = count('bronze', 4000);
  check('ブロンズ: コイン約40%・アイテム約35%・装備約25%',
    Math.abs(b.coin / 4000 - 0.40) < 0.06 && Math.abs(b.item / 4000 - 0.35) < 0.06 && Math.abs(b.equip / 4000 - 0.25) < 0.06,
    JSON.stringify(b));
  check('ブロンズ: 家具・目玉は出ない', !b.furniture && !b.special, JSON.stringify(b));
  const s = count('silver', 4000);
  check('銀: アイテム約45%・コイン約35%・装備約20%',
    Math.abs(s.item / 4000 - 0.45) < 0.06 && Math.abs(s.coin / 4000 - 0.35) < 0.06 && Math.abs(s.equip / 4000 - 0.20) < 0.06,
    JSON.stringify(s));
  check('銀: 家具・目玉は出ない', !s.furniture && !s.special, JSON.stringify(s));
  const g = count('gold', 4000);
  check('金: 家具約55%・装備約25%・目玉約15%・コイン約5%',
    Math.abs(g.furniture / 4000 - 0.55) < 0.06 && Math.abs(g.equip / 4000 - 0.25) < 0.06
    && Math.abs(g.special / 4000 - 0.15) < 0.05 && Math.abs(g.coin / 4000 - 0.05) < 0.04,
    JSON.stringify(g));
  check('金: 消耗アイテムは出ない', !g.item, JSON.stringify(g));
}
{
  randFn = () => 0.10; check('金: 家具の帯なら家具', categoryFn('gold') === 'furniture');
  randFn = () => 0.85; check('金: 目玉の帯+出せる項目あり → special', categoryFn('gold') === 'special');
  randFn = () => 0.97; check('金: コインの帯ならコイン', categoryFn('gold') === 'coin');
  randFn = () => 0.10; check('銀: アイテムの帯ならアイテム', categoryFn('silver') === 'item');
  randFn = Math.random;
}
{
  const categoryNoSpecial = loadActualFunction('js/maze-generate.ts', 'rollChestLootCategory', {
    window: { GOLDEN_CHEST_LOOT_WEIGHTS: goldenWeights },
    CHEST_SPECIAL_POOL: specialPool,
    getAvailableChestSpecialEntries: () => [],
    Math: { random: () => 0.85, floor: Math.floor, max: Math.max, min: Math.min },
    currentStageNo: 5,
  }).invoke;
  check('金: 目玉帯+出せる項目なし → equip に合流', categoryNoSpecial('gold') === 'equip');
}

console.log('\n[loot-chests] 目玉の二段抽選 (船パーツ枠50%)');
{
  // 2026/12/08 追加: 船パーツと装備系の両方があるときは50%で船パーツ枠を引く
  const pickFn = loadActualFunction('js/maze-generate.ts', 'pickChestSpecialEntry', {
    Math: fakeMath,
  }).invoke;
  const mixed = [
    { key: 'sail_big', kind: 'shipPart' },
    { key: 'bravePendant' },
    { key: 'cheerMantle', kind: 'effectEquip' },
  ];
  randFn = Math.random;
  let shipCount = 0;
  const N = 4000;
  for (let i = 0; i < N; i++) {
    const e = pickFn(mixed);
    if (e && e.kind === 'shipPart') shipCount++;
  }
  check('船パーツと装備系が両方あると約50%で船パーツ', Math.abs(shipCount / N - 0.5) < 0.06, String(shipCount));
  check('船パーツだけなら必ず船パーツ',
    pickFn([{ key: 'sail_big', kind: 'shipPart' }]).key === 'sail_big');
  check('装備系だけなら必ず装備系',
    pickFn([{ key: 'bravePendant' }]).key === 'bravePendant');
  check('空なら null', pickFn([]) === null && pickFn(null) === null);
  randFn = () => 0.10;
  check('乱数が船パーツ帯なら船パーツ', pickFn(mixed).kind === 'shipPart');
  randFn = () => 0.90;
  check('乱数が装備帯なら装備系', pickFn(mixed).kind !== 'shipPart');
  randFn = Math.random;
}

console.log('\n[loot-chests] 消耗アイテム (銀は回復薬寄り)');
const consumableFn = loadActualFunction('js/maze-generate.ts', 'rollChestConsumable', {
  CHEST_CONSUMABLE_POOL: consumablePool,
  Math: fakeMath,
}).invoke;
{
  randFn = Math.random;
  const seenAt = (stage, rarity, n) => { const s = new Set(); for (let i = 0; i < n; i++) s.add(consumableFn(stage, rarity).key); return s; };
  const b1 = seenAt(1, 'bronze', 600);
  check('ブロンズ・ステージ1では基本3種だけ', [...b1].every(k => ['potion', 'mpPotion', 'revive'].includes(k)) && b1.size === 3, [...b1].join(','));
  const s13 = seenAt(13, 'silver', 2400);
  check('銀: 回復薬寄り (MPのくすりは出ない・上位の回復薬が出る)',
    !s13.has('mpPotion') && s13.has('potionMax') && s13.has('reviveMax') && [...s13].every(k => /^(potion|revive)/.test(k)),
    [...s13].join(','));
  const s1 = seenAt(1, 'silver', 600);
  check('銀・ステージ1ではきずぐすりとふっかつのくすりだけ',
    [...s1].every(k => ['potion', 'revive'].includes(k)) && s1.size === 2, [...s1].join(','));
}
{
  const fakeConsumables = { potion: 4, mpPotion: 2 };
  const grantFn = loadActualFunction('js/maze-generate.ts', 'grantChestConsumable', {
    consumables: fakeConsumables,
  }).invoke;
  check('付与すると所持数が増える', grantFn('potion') === true && fakeConsumables.potion === 5);
  check('存在しないキーには付与しない', grantFn('no-such-item') === false && !('no-such-item' in fakeConsumables));
}

console.log('\n[loot-chests] 家具 (金の宝箱・図鑑台と隠し家具を除く・未所持優先)');
check('家具は39種すべて定義されている(うち黄金の図鑑台と隠し家具12種と無限の島の記念碑は宝箱対象外)',
  decoDefs.length === 39 && !decoDefs.some(d => d.key === 'lookout')
  && decoDefs.find(d => d.key === 'dexstand')?.source === 'dex'
  && decoDefs.filter(d => d.source === 'hidden').length === 12
  && decoDefs.find(d => d.key === 'abyssmonument')?.source === 'infinite', `len=${decoDefs.length}`);
check('おまつり・ボスラッシュ・ダイヤ限定だった4種は宝箱入手に移行',
  ['cupcake', 'glowmushroom', 'willowisp', 'trophy'].every(k => decoDefs.find(d => d.key === k).source === 'chest'));
check('どうぐやの家具販売は残る (価格不変)',
  decoDefs.find(d => d.key === 'candycane').source === 'shop'
  && decoDefs.find(d => d.key === 'candycane').price === 100
  && shop.includes("def.source === 'shop'"));
check('ダイヤショップにウィルオウィスプの掲載が無い',
  !shop.includes('btn-buy-decoration-willowisp') && !shop.includes('function buyWillOWispDecoration'));
{
  const ownedCount = (inv, placed) => (key) => (inv[key] || 0) + Object.values(placed).filter(k => k === key).length;
  const inv = {}; const placed = {};
  const rollFurniture = loadActualFunction('js/island-decoration.ts', 'rollChestFurnitureKey', {
    DECORATION_ITEM_DEFS: decoDefs,
    getDecorationOwnedCount: ownedCount(inv, placed),
    Math: fakeMath,
  }).invoke;
  randFn = Math.random;
  const seen = new Set();
  for (let i = 0; i < 600; i++) seen.add(rollFurniture());
  check('未所持の間は宝箱対象の18種が出うる(図鑑台・クリームのソファは出ない)', seen.size === 18 && !seen.has('dexstand') && !seen.has('creamsofa'), [...seen].join(','));
  // 17種所持済みにすると、残り1種だけが出る (未所持優先)
  decoDefs.forEach(d => { if (d.key !== 'trophy') inv[d.key] = 1; });
  let onlyTrophy = true;
  for (let i = 0; i < 200; i++) if (rollFurniture() !== 'trophy') onlyTrophy = false;
  check('未所持が1種だけなら必ずそれが出る', onlyTrophy);
  // 配置済みも所持として数える
  inv.trophy = 0; placed.slot1 = 'trophy';
  const seen2 = new Set();
  for (let i = 0; i < 600; i++) seen2.add(rollFurniture());
  check('全種類所持済みなら重複も出る (配置済みも所持扱い)', seen2.size > 1 && seen2.has('trophy'), [...seen2].join(','));
  // 宝箱限定の4種は未所持プールで3倍出やすい (金の宝箱28個で集め切れるように)
  Object.keys(inv).forEach(k => { delete inv[k]; }); delete placed.slot1;
  let chestOnlyHits = 0;
  const N = 4000;
  for (let i = 0; i < N; i++) {
    const k = rollFurniture();
    if (['cupcake', 'glowmushroom', 'willowisp', 'trophy'].includes(k)) chestOnlyHits++;
  }
  check('宝箱限定4種は未所持プールで出やすい (約46%)', chestOnlyHits / N > 0.38 && chestOnlyHits / N < 0.54, `${chestOnlyHits}/${N}`);
}
check('openChest に家具分岐がある', maze.includes("lootCategory === 'furniture'") && maze.includes('grantChestFurniture()'));
check('家具の獲得行がある', maze.includes('家具「${gotFurnitureDef.label}」を手に入れた！'));


console.log('\n[loot-chests] ボスの金 (初回=証のみ / 再戦=装備1品)');
check('ボス宝箱は開封済みでも出現する (再戦で再出現)',
  maze.includes('if (!isBossReward && id && openedChestIds.has(id)) return false;'));
check('初回判定は開封記録で持つ', maze.includes('isFirstClearReward') && maze.includes('bossProofOnly'));
check('初回は証だけ (証を渡したらカテゴリ付与をしない)',
  maze.includes('bossProofGranted') && maze.includes('if (bossProofGranted)'));
check('証＋装備の二重付与は廃止された',
  !maze.includes("chest.isBossReward && typeof collectStoryItem === 'function'"));
check('再戦の装備は星5抽選→再戦表→固定ドロップ(未所持)→ランダムの順',
  maze.includes('resolveBossRematchEquipSpec') && maze.includes('BOSS_REMATCH_DROP_TABLE') && maze.includes('rollBossRematchStar5(chest)'));
// 2026/12/09 変更(星5の希少化): 星5は確定ではなく確率抽選。抽選の境界・プールの
// 解禁/所持除外は test_boss_rematch_star5.js が固定し、ここでは優先順位だけを見る
{
  const owned = new Set();
  let lotteryHit = false;
  const resolveRematch = loadActualFunction('js/maze-generate.ts', 'resolveBossRematchEquipSpec', {
    resolveBossNameForRewardChest: () => 'テストボス',
    BOSS_FIXED_DROP_TABLE: { 'テストボス': { name: '固定の帽子', part: '頭', rarity: 4 } },
    rollBossRematchStar5: () => (lotteryHit ? { name: '星5の帽子', part: '頭', rarity: 5, fromStar5Lottery: true } : null),
    ownsEquipNamed: (name) => owned.has(name),
  }).invoke;
  check('星5抽選: 外れたら固定品(未所持)が出る', resolveRematch({})?.name === '固定の帽子');
  lotteryHit = true;
  check('星5抽選: 当たったら固定品が未所持でも星5が先 (装備枠の格上げ)', resolveRematch({})?.name === '星5の帽子');
  lotteryHit = false;
  owned.add('固定の帽子');
  check('星5抽選: 外れて固定も所持済みならランダムへ(null)', resolveRematch({}) === null);
  const resolveEx = loadActualFunction('js/maze-generate.ts', 'getBossFixedDropSpec', {
    resolveBossNameForRewardChest: () => 'テストボス',
    BOSS_FIXED_DROP_TABLE: { 'テストボス': { name: '固定の帽子', part: '頭', rarity: 4 } },
    ownsEquipNamed: (name) => owned.has(name),
    EX_STAGES: {},
  }).invoke;
  check('EX固定ドロップ: 所持済みなら重複付与しない(null)', resolveEx({ id: 'stage10-ex1-boss-reward-chest' }) === null);
  owned.delete('固定の帽子');
  check('EX固定ドロップ: 未所持なら固定品が出る', resolveEx({ id: 'stage10-ex1-boss-reward-chest' })?.name === '固定の帽子');
}
check('開封記録は付与と同一コールバック内(中断で中身が消えない)',
  maze.includes('開封記録は付与と同一のコールバック内で行い'));
check('開封記録は中身の付与が終わってから付ける(付与の例外で中身が消えない)',
  maze.indexOf('if (chest.id) openedChestIds.add(chest.id);') > maze.indexOf('updateCurrencyUI') &&
  maze.indexOf('if (chest.id) openedChestIds.add(chest.id);') < maze.indexOf('if (typeof window.saveGame', maze.indexOf('updateCurrencyUI')));
check('試練(EX)の箱は従来の優先 (特技変更装備・船パーツ) を維持',
  maze.includes('isExBossChest') && maze.includes('getBossShipPartDrop(chest)') && maze.includes('getBossFixedDropSpec(chest)'));
check('ボス撃破の案内は出現前提になった',
  !battleCmd.includes('金の宝箱は もう取っているよ') && battleCmd.includes('金の宝箱が出現した！'));
check('試練の案内も再挑戦で宝箱をねらえる表示',
  islandStage.includes('もう一度いどんで、金の宝箱（装備）をねらおう'));
check('装備レア度は段階化 (ブロンズ★2・銀は序盤★2/ステージ5以降★3・金/ボス=進行ティア)',
  maze.includes('const silverCap')
  && maze.includes("rollRarityCapped(chestRarity === 'silver' ? silverCap : 2)")
  && maze.includes('rollGoldenChestRarity(currentStageNo)'));
check('コイン額はレア度で段階化 (ブロンズ10〜30 / 銀40〜80 / 金80〜140)',
  maze.includes("chestRarity === 'silver' ? 40 + Math.floor(Math.random() * 41)")
  && maze.includes("chestRarity === 'gold' || chestRarity === 'bossGold' ? 80 + Math.floor(Math.random() * 61)"));

console.log('\n[loot-chests] 一宝箱には一景品・開封記録の不変');
check('openChest はカテゴリを1つだけ引く', maze.includes("chest.isBossReward ? 'equip'")
  && maze.includes("fixedFurnitureKey ? 'furniture'")
  && maze.includes("fixedConsumableKey ? 'item'")
  && (maze.match(/rollChestLootCategory\(chestRarity\)/g) || []).length === 1);
check('獲得行は最大1行 (証・家具・どうぐ・装備・コインのどれか1つ)',
  maze.includes('if (gotCoins > 0)') && maze.includes('if (gotFurnitureDef)') && maze.includes('if (gotItem)'));
check('通常宝箱の開封済み抑制は不変 (開けた宝箱は復活しない)',
  maze.includes('if (!isBossReward && id && openedChestIds.has(id)) return false;')
  // ループ22追随: 末尾に riseIn(既定false)が増えただけで抑制条件は不変
  && maze.includes('function spawnChest(x: number, z: number, isGolden: boolean = false, id: string | null = null, isBossReward: boolean = false, riseIn: boolean = false)'));
check('宝箱IDは不変 (村の家B・お礼・夜の宝箱)',
  village.includes('spawnChest(cx - 3.0, cz - 0.8, false, `village-${vtStageNo}-house-b`)')
  && village.includes('spawnChest(spot[0]!, spot[1]!, true, `village-${stageNo}-thanks`)')
  && maze.includes('const id = `night-chest-${stageNo}-${floorIdx}-${dayKey}`;'));
check('金の演出(showGoldenChestFx)は金とボスの金だけ',
  maze.includes('if (sameScene && (chest.isGolden || chest.isBossReward))'));

console.log('\n[loot-chests] 店の星5制限と案内文');
check('村のぶきやはステージ帯の上限まで (星5は宝箱入手)',
  village.includes('const stageCap = (vtStageNo >= 10 ? 4 : vtStageNo >= 5 ? 3 : 2)')
  && village.includes('Math.min(stageCap, Math.max(1, th.rarity))') && village.includes('Math.min(stageCap, r + 1)'));
check('あそびかたに宝箱レア度の説明がある',
  html.includes('宝箱にはレア度があります') && html.includes('1つの宝箱から出るのは1品だけです'));
check('家具ピッカーの入手ヒントが金の宝箱になっている',
  deco.includes("case 'chest': return '金の宝箱から出るよ'"));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
