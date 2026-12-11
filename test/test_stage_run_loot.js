/* ステージクリア時に「その入場で獲得したもの」を全部表示する台帳のテスト (2026/12/11)
   - 台帳の集計そのもの (コイン・経験値・どうぐ・レベルアップ・仲間・図鑑・装備・家具・
     船パーツ・証・お宝地図・しんか) を実コードで確認する
   - 実際の付与経路に記録フックが入っていることを文字列で固定する
     (記録と表示が食い違わないための担保) */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

let passed = 0;
let failed = 0;
function check(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  PASS: ${name}`); }
  else { failed++; console.log(`  FAIL: ${name}${detail ? ' — ' + detail : ''}`); }
}
const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

console.log('=== ステージ獲得台帳 (クリア結果の一覧) ===');

// ---------- 台帳の集計 (実コード) ----------
const hero = { name: 'あなた', level: 10, rarity: 3, equips: { '頭': null, '服': null, '足': null }, isTrainer: true };
const ally = { name: 'まぐろ一太刀', level: 10, rarity: 3, equips: { '頭': null, '服': null, '足': null } };
const party = [ally];
const box = [];
const shipOwned = [];
const ctx = {
  console,
  party,
  box,
  playerEquipInventory: [],
  signatureEquipInventory: [],
  caughtMonsters: new Set(['チョコドロップ']),
  dexClaimedMilestones: new Set(),
  DEX_MILESTONES: [{ count: 10, label: 'なかま全員の 最大HP +20！' }],
  decorationInventory: {},
  placedDecorations: {},
  storyItems: new Set(),
  STORY_ITEMS: { 1: { id: 'proof-stage1', name: 'いちごの証', desc: '' } },
  storyFlags: {},
  getAllFighters: () => [hero, ...party, ...box],
  getDecorationItemDef: (key) => ({ key, label: 'テスト家具', icon: '🪑' }),
  getOwnedShipParts: () => [...shipOwned],
  getShipPartDef: (key) => ({ key, name: 'テスト船首像' }),
  getSignatureEquipDef: () => null,
};
ctx.window = ctx;
vm.createContext(ctx);
const ledgerSrc = transformSync('stage-run-loot.ts', read('js/stage-run-loot.ts')).code;
vm.runInContext(ledgerSrc, ctx, { filename: 'stage-run-loot.ts' });

check('台帳が無い間は記録しても何も起きない', (() => {
  ctx.recordStageRunCoins(100);
  return ctx.buildStageRunLootEntries().length === 0;
})());

ctx.beginStageRunLedger({ kind: 'main', stageNo: 1 });
ctx.recordStageRunCoins(120);
ctx.recordStageRunCoins(30);
ctx.recordStageRunExp(45);
ctx.recordStageRunDiamonds(1);
ctx.recordStageRunProofs(1);
ctx.recordStageRunItem('consumable:potion', 'きずぐすり', 2, '🧪');
ctx.recordStageRunItem('berries', '野いちご', 3, '🍓');
ctx.recordStageRunEvolution('チョコドロップ', 'チョコドロップ・改');
ally.level = 13;
party.push({ name: 'プリン', level: 5, rarity: 2, equips: { '頭': null, '服': null, '足': null } });
ctx.caughtMonsters.add('プリン');
ctx.dexClaimedMilestones.add(10);
ctx.playerEquipInventory.push({ name: 'テストのぼうし', part: '頭', rarity: 4 });
ctx.decorationInventory.testfurniture = 1;
shipOwned.push('figurehead_test');
ctx.storyItems.add('proof-stage1');
ctx.storyFlags.treasure_map_t1a = true;

const entries = ctx.buildStageRunLootEntries();
const labels = entries.map((e) => e.label);
const has = (sub) => labels.some((l) => l.includes(sub));
check('コインが合計で出る', has('コイン +150'), labels.join(' / '));
check('経験値が出る', has('けいけんち +45'));
check('ダイヤが出る', has('ダイヤ +1'));
check('証が出る', has('証 +1'));
check('レベルアップが範囲で出る', has('まぐろ一太刀 Lv.10 → Lv.13'));
check('しんかが出る', has('しんか：チョコドロップ → チョコドロップ・改'));
check('新しく仲間になった個体が出る', has('なかま：プリン Lv.5'));
check('図鑑の新規登録が出る', has('ずかんに新規登録：プリン'));
check('図鑑マイルストーンが出る', has('ずかん 10種たっせい'));
check('どうぐが個数つきで出る', has('きずぐすり ×2'));
check('実りが出る', has('野いちご ×3'));
check('装備が星つきで出る', has('テストのぼうし ★★★★'));
check('家具が出る', has('家具：テスト家具'));
check('船パーツが出る', has('船パーツ：テスト船首像'));
check('証アイテムが出る', has('いちごの証'));
check('お宝地図が出る', has('お宝地図'));
check('入場前から持っていたものは出ない', !has('チョコドロップ Lv.') && labels.filter((l) => l.includes('ずかんに新規登録')).length === 1);

const finished = ctx.finishStageRunLedger();
check('finish で台帳が閉じる', finished.length === entries.length && !ctx.isStageRunLedgerActive());
ctx.beginStageRunLedger({ kind: 'main', stageNo: 2 });
ctx.recordStageRunCoins(10);
ctx.discardStageRunLedger();
check('discard で台帳が捨てられる', !ctx.isStageRunLedgerActive() && ctx.buildStageRunLootEntries().length === 0);

// ---------- 付与経路へのフック固定 ----------
const battle = read('js/battle-commands.ts');
check('戦闘報酬(撃破・捕獲)が台帳に記録される',
  (battle.match(/recordStageRunCoins\(gainedCoins\)/g) || []).length >= 2
  && (battle.match(/recordStageRunExp\(gainedExpShown\)/g) || []).length >= 2);
check('初回クリアのダイヤ・証が記録される',
  battle.includes('recordStageRunDiamonds(1)') && battle.includes('recordStageRunProofs(1)'));
check('ステージ5の修行経験値が記録される', battle.includes('recordStageRunExp(TRAINING_BONUS_EXP)'));
check('finishClear の保留データは台帳から集計される',
  battle.includes('buildStageRunLootEntries()') && !battle.includes('loot: [] as any[]'));

const mazeGen = read('js/maze-generate.ts');
check('宝箱のコイン・どうぐが記録される',
  mazeGen.includes('recordStageRunCoins(gotCoins)') && mazeGen.includes("recordStageRunItem(`consumable:${key}`"));
check('ボス報酬箱は台帳の集計で保留データを更新する (宝箱の中身だけにしない)',
  mazeGen.includes("pendingClear.loot = (typeof window !== 'undefined' && typeof (window as any).buildStageRunLootEntries")
  && !mazeGen.includes('pendingClear.loot = lootItems;'));
check('クリア結果に見出しと件数が出る',
  mazeGen.includes('stage-clear-loot-heading') && mazeGen.includes('この入場で手に入れたもの'));

const islandStage = read('js/island-stage.ts');
check('入場確定で台帳が始まる', islandStage.includes('beginStageRunLedger({ kind: req.kind, stageNo: req.stageNo })'));
check('島帰還の結果表示で台帳を閉じて集計する', islandStage.includes('finishStageRunLedger()'));
check('クリア演出が無い帰還では台帳を捨てる', islandStage.includes('discardStageRunLedger'));

check('イベントクリア報酬が記録される', read('js/event-stage.ts').includes('recordStageRunCoins(coins)'));
check('しんかが記録される', read('js/party.ts').includes('recordStageRunEvolution(preEvoName, fighter.name)'));
check('実り・素材が記録される', read('js/island-compost.ts').includes("recordStageRunItem('berries'"));
check('魚・えさが記録される', read('js/island-fishing.ts').includes("recordStageRunItem('bait'"));
check('ボスラッシュ制覇で同じ一覧が出る',
  read('js/boss-rush.ts').includes("showStageClearResultModal(loot, 'ボスラッシュ20連戦'"));
check('無限の島制覇で同じ一覧が出る',
  read('js/infinite-island.ts').includes("showStageClearResultModal(loot, '無限の島'"));
check('台帳スクリプトが3か所のリストに入っている',
  read('src/main.ts').includes("'js/stage-run-loot.ts'")
  && read('sw.js').includes("'./js/stage-run-loot.js'")
  && read('index.html').includes('<script src="js/stage-run-loot.ts"></script>'));
check('一覧はスクロールできる', read('css/style.css').includes('#stage-clear-loot-list') && read('css/style.css').includes('overflow-y: auto'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
