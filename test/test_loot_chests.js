/*
  宝箱見直し Phase 1+2 (2026/12/06) の回帰テスト
  ・宝箱の報酬は「カテゴリを1つだけ引いて1品だけ」
    ふつう=コイン/消耗アイテム/装備(★2まで)、金=装備(進行ティア)/目玉/コイン大
  ・金の目玉プールが空の間は、目玉を引いても装備に合流する
  ・消耗アイテムのプールはステージ進行で上位ティアが混ざる
  ・宝箱から家具は出ない。旧・宝箱限定家具3種は屋台/どうぐやで手に入る
  ・金の格下げ: 村の家Bと夜の宝箱はふつうの宝箱に(ID不変)。お礼・隠し・隠し部屋・ボス報酬は金のまま
  ・旧セーブ互換: 宝箱IDと開封記録(openedChestIds)の仕組みは不変
  実行方法: node test/test_loot_chests.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const config = read('js/config.ts');
const maze = read('js/maze-generate.ts');
const village = read('js/village-town.ts');
const deco = read('js/island-decoration.ts');
const festival = read('js/festival-stage.ts');
const shop = read('js/island-shop.ts');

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
  // オブジェクトリテラルは文として解釈されないよう括弧で包む
  const expr = literal.startsWith('{') ? `(${literal})` : literal;
  const stripped = transformSync('eval.ts', expr);
  if (stripped.errors.length > 0) throw new Error(`型除去に失敗(${constName})`);
  const ctx = vm.createContext({});
  vm.runInContext(`this.__evaled = ${stripped.code}`, ctx);
  return ctx.__evaled;
}

const normalWeights = evalLiteral(config, 'CHEST_LOOT_WEIGHTS');
const goldenWeights = evalLiteral(config, 'GOLDEN_CHEST_LOOT_WEIGHTS');
const consumablePool = evalLiteral(maze, 'CHEST_CONSUMABLE_POOL');
const specialPool = evalLiteral(maze, 'CHEST_SPECIAL_POOL');
const decoDefs = evalLiteral(deco, 'DECORATION_ITEM_DEFS');
const specialTrades = evalLiteral(festival, 'FESTIVAL_SPECIAL_TRADES');

console.log('\n[loot-chests] カテゴリ抽選の重み(金/普通のプール分離)');
check('ふつうの重みは コイン40/アイテム35/装備25',
  normalWeights.coin === 40 && normalWeights.item === 35 && normalWeights.equip === 25,
  JSON.stringify(normalWeights));
check('金の重みは 装備55/目玉25/コイン大20 で、消耗アイテムは混ざらない',
  goldenWeights.equip === 55 && goldenWeights.special === 25 && goldenWeights.coin === 20
  && !('item' in goldenWeights),
  JSON.stringify(goldenWeights));
check('金の目玉プールには特技変更装備3品が入った (Phase 4)',
  Array.isArray(specialPool)
  && ['bravePendant', 'bigGameHook', 'matchingRibbon'].every(k => specialPool.some(e => e.key === k)),
  JSON.stringify(specialPool));
check('金の目玉プールには船パーツ7品も入った (船移動 Phase 4)',
  // 2026/12/06 変更(装備拡充): 特技変更3品+効果つき5品が加わり全18品になった
  Array.isArray(specialPool) && specialPool.length === 18
  && specialPool.filter(e => e.kind === 'shipPart').length === 7
  && ['sail_stripe', 'hull_candy', 'figurehead_whale', 'cannon_silver', 'figurehead_moon', 'hull_gold', 'cannon_gold']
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
  && config.includes('window.GOLDEN_CHEST_LOOT_WEIGHTS = GOLDEN_CHEST_LOOT_WEIGHTS'));
check('旧い家具確率・装備ドロップ率の定数は廃止された',
  !config.includes('CHEST_FURNITURE_CHANCE') && !config.includes('const CHEST_EQUIP_DROP_CHANCE'));

console.log('\n[loot-chests] カテゴリ抽選の振る舞い');
let randFn = Math.random;
const fakeMath = { random: () => randFn(), floor: Math.floor, max: Math.max, min: Math.min };
const categoryFn = loadActualFunction('js/maze-generate.ts', 'rollChestLootCategory', {
  window: { CHEST_LOOT_WEIGHTS: normalWeights, GOLDEN_CHEST_LOOT_WEIGHTS: goldenWeights },
  CHEST_SPECIAL_POOL: specialPool,
  Math: fakeMath,
}).invoke;
{
  randFn = Math.random;
  const counts = { coin: 0, item: 0, equip: 0 };
  for (let i = 0; i < 4000; i++) counts[categoryFn(false)]++;
  check('ふつう: 3カテゴリ全部出る', counts.coin > 0 && counts.item > 0 && counts.equip > 0, JSON.stringify(counts));
  check('ふつう: 比率は重み通り(コイン約40%)', Math.abs(counts.coin / 4000 - 0.40) < 0.06, `coin=${counts.coin}`);
  check('ふつう: 比率は重み通り(アイテム約35%)', Math.abs(counts.item / 4000 - 0.35) < 0.06, `item=${counts.item}`);
  check('ふつう: 比率は重み通り(装備約25%)', Math.abs(counts.equip / 4000 - 0.25) < 0.06, `equip=${counts.equip}`);
  const gCounts = { coin: 0, item: 0, equip: 0 };
  for (let i = 0; i < 4000; i++) gCounts[categoryFn(true)]++;
  check('金: 消耗アイテムは絶対に出ない', gCounts.item === 0, JSON.stringify(gCounts));
  check('金: 目玉(25%)は装備に合流するので装備が約80%', Math.abs(gCounts.equip / 4000 - 0.80) < 0.05, `equip=${gCounts.equip}`);
  check('金: コイン大が約20%', Math.abs(gCounts.coin / 4000 - 0.20) < 0.05, `coin=${gCounts.coin}`);
}
{
  // 決定的な境界: 乱数を固定して「目玉を引いたら装備に合流」を直接見る
  randFn = () => 0; check('ふつう: 乱数0なら先頭カテゴリ(コイン)', categoryFn(false) === 'coin');
  randFn = () => 0.999; check('ふつう: 乱数最大なら末尾カテゴリ(装備)', categoryFn(false) === 'equip');
  randFn = () => 0.60; check('金: 目玉の帯(55〜80%)を引くと装備に合流する', categoryFn(true) === 'equip');
  randFn = () => 0.10; check('金: 装備の帯なら装備', categoryFn(true) === 'equip');
  randFn = () => 0.95; check('金: コインの帯ならコイン', categoryFn(true) === 'coin');
  randFn = Math.random;
}

console.log('\n[loot-chests] 消耗アイテムのプール');
check('プールは8種(基本3+段階5種)', consumablePool.length === 8, `len=${consumablePool.length}`);
const consumableFn = loadActualFunction('js/maze-generate.ts', 'rollChestConsumable', {
  CHEST_CONSUMABLE_POOL: consumablePool,
  Math: fakeMath,
}).invoke;
{
  randFn = Math.random;
  const seenAt = (stage, n) => { const s = new Set(); for (let i = 0; i < n; i++) s.add(consumableFn(stage).key); return s; };
  const s1 = seenAt(1, 600);
  check('ステージ1では基本3種だけ', [...s1].every(k => ['potion', 'mpPotion', 'revive'].includes(k)) && s1.size === 3, [...s1].join(','));
  const s5 = seenAt(5, 1200);
  check('ステージ5から中位(いいきずぐすり等)が混ざる', s5.has('potionM') && s5.has('reviveM') && !s5.has('potionL'), [...s5].join(','));
  const s13 = seenAt(13, 2400);
  check('ステージ13では全8種出る', s13.size === 8, [...s13].join(','));
  const s101 = seenAt(101, 2400);
  check('イベントステージ(101)は後半扱いで上位も出る', s101.has('potionMax'), [...s101].join(','));
}
{
  const fakeConsumables = { potion: 4, mpPotion: 2 };
  const grantFn = loadActualFunction('js/maze-generate.ts', 'grantChestConsumable', {
    consumables: fakeConsumables,
  }).invoke;
  check('付与すると所持数が増える', grantFn('potion') === true && fakeConsumables.potion === 5);
  check('存在しないキーには付与しない', grantFn('no-such-item') === false && !('no-such-item' in fakeConsumables));
}

console.log('\n[loot-chests] openChest の配線(1品だけ・表示2行)');
check('openChest はカテゴリを1つだけ引く', maze.includes("chest.isBossReward ? 'equip' : rollChestLootCategory(chest.isGolden)"));
check('ボス報酬は例外(証は確定で別枠)', maze.includes("chest.isBossReward && typeof collectStoryItem === 'function'"));
check('コインの行は「コインが出たときだけ」出る', maze.includes('if (gotCoins > 0)'));
check('消耗アイテムの獲得行がある', maze.includes('どうぐ「${gotConsumableDef.name}」を手に入れた！'));
check('宝箱から家具は出ない(家具抽選の残骸が無い)',
  !maze.includes('CHEST_FURNITURE_KEYS') && !maze.includes('gotFurnitureKey') && !maze.includes('rollChestFurnitureKey'));
check('装備のレア度は従来通り(金・ボス報酬=進行ティア / ふつう=★2まで)',
  maze.includes('rollGoldenChestRarity(currentStageNo)') && maze.includes('rollRarityCapped(2)'));
check('金の演出(showGoldenChestFx)は金とボス報酬だけのまま',
  maze.includes('if (sameScene && (chest.isGolden || chest.isBossReward))'));
check('消耗アイテムのポップアップ用バッジCSSがある(varのみ)',
  (() => { const css = read('css/style.css'); const m = css.match(/\.badge-item \{[^}]*\}/); return !!m && m[0].includes('var('); })());

console.log('\n[loot-chests] 家具3種の移行先');
check('カップケーキは特別屋台の実り交換で手に入る',
  specialTrades.some(t => t.decorationKey === 'cupcake' && t.kind === 'decoration'));
check('光るキノコも特別屋台のまま(説明文は実態通り)',
  specialTrades.some(t => t.decorationKey === 'glowmushroom')
  && !specialTrades.some(t => (t.desc || '').includes('宝箱でしか')));
check('キャンディケーンはどうぐやで買える(source=shop・100コイン)',
  decoDefs.find(d => d.key === 'candycane').source === 'shop'
  && decoDefs.find(d => d.key === 'candycane').price === 100
  && shop.includes("def.source === 'shop'"));
check('宝箱ルート(source=chest)の家具はもう無い', decoDefs.every(d => d.source !== 'chest'));

console.log('\n[loot-chests] 金の格下げとセーブ互換');
check('村の家Bは ふつうの宝箱に格下げ(IDは不変)',
  village.includes('spawnChest(cx - 3.9, cz - 0.8, false, `village-${vtStageNo}-house-b`)'));
check('村のお礼宝箱は金のまま(IDは不変)',
  village.includes('spawnChest(spot[0]!, spot[1]!, true, `village-${stageNo}-thanks`)'));
check('夜の宝箱は ふつうの宝箱に格下げ(ID形式は不変・日替わり復活も維持)',
  maze.includes('spawnChest(cellToWorldX(pick.c), cellToWorldZ(pick.r), false, id)')
  && maze.includes('const id = `night-chest-${stageNo}-${floorIdx}-${dayKey}`;'));
check('隠し金箱は金のまま(ステージ2のスイッチ宝箱)',
  read('js/maze-stage2.ts').includes("spawnChest(roomCx, roomCz, true, 'stage2-f1-switch-treasure')"));
check('隠し部屋の金箱は金のまま',
  read('js/hidden-rooms.ts').includes("spawnChest(x, z, true, `${room.id}-chest`, false)"));
check('spawnChest の引数と開封記録の仕組みは不変(旧セーブ互換)',
  maze.includes('function spawnChest(x: number, z: number, isGolden: boolean = false, id: string | null = null, isBossReward: boolean = false)')
  && maze.includes('if (id && openedChestIds.has(id)) return false;'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
