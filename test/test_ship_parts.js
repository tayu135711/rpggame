/*
  船移動 Phase 4 (船パーツのカスタマイズ) の回帰テスト (2026/12/06)
  - パーツ定義の健全性 (12品・4部位×3・入手経路のフィールド)
  - 入手 (grant) / 付け替え (equip) / 空き部位への自動装着
  - 効果倍率 (帆=速度 / くじら=岩の傷み半分 / ほし=魚影半径 / つき=夜の視界)
  - セーブの保存と復元・旧セーブ互換・壊れたデータの除菌
  - FEATURE_FLAGS.sailing=false で効果が素に戻ること
  - 見た目への反映 (本物の THREE で船を組み立て、パーツグループと色を確認)
  - 購入フロー (コイン消費・所持・装着)
  - 各ファイルへの配線 (ソース文字列チェック)
  実行方法: node test/test_ship_parts.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const near = (a, b) => Math.abs(a - b) < 1e-9;

/* ---------- 環境 (本物の THREE + 最小スタブ) ---------- */
const ctx = vm.createContext({ console, performance, setTimeout, Math });
ctx.window = ctx;
ctx.self = ctx;
ctx.globalThis = ctx;
const fakeCtx2d = {
  fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: '', textBaseline: '',
  fillRect() {}, strokeRect() {}, fillText() {},
  measureText() { return { width: 10 }; },
};
ctx.document = {
  createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx2d }),
  getElementById: () => null,
};
vm.runInContext(read('js/vendor/three.min.js'), ctx);
function loadFile(f) {
  const code = transformSync(path.join(root, f), read(f));
  if (code.errors.length) throw new Error(code.errors.map((e) => e.message).join('\n'));
  vm.runInContext(code.code, ctx, { filename: f });
}
ctx.FEATURE_FLAGS = { sailing: true };
ctx.updateCurrencyUI = () => {};
ctx.saveGame = () => {};
loadFile('js/models-scenery.ts');
loadFile('js/ship-parts.ts');

const ALL_NULL = { hull: null, cannon: null, sail: null, figurehead: null };

/* ---------- (a) パーツ定義 ---------- */
console.log('(a) パーツ定義');
const defs = ctx.SHIP_PART_DEFS;
check('パーツは16品ある (2026/12/13 食べ物カスタマイズ3種を追加)', Array.isArray(defs) && defs.length === 16, String(defs && defs.length));
// 2026/12/13 食べ物カスタマイズ3種 (パンの船体・のりの帆・おにぎりの船首像) を追加し
// hull 4 / cannon 3 / sail 4 / figurehead 5、店売り7品・宝箱品14品になった
const slotCounts = { hull: 4, cannon: 3, sail: 4, figurehead: 5 };
Object.keys(slotCounts).forEach(slot => {
  const inSlot = defs.filter(d => d.slot === slot);
  check(`${slot} は${slotCounts[slot]}品ある`, inSlot.length === slotCounts[slot], String(inSlot.length));
});
check('キーは重複しない', new Set(defs.map(d => d.key)).size === defs.length);
check('全品に名前と説明がある', defs.every(d => d.name && d.desc));
check('店売り品は7品で値段がある', defs.filter(d => d.price).length === 7 && defs.filter(d => d.price).every(d => d.price > 0));
// 2026/12/08 変更: 店売りの基本4品も金の宝箱で出るようになり、宝箱品は11品
// 2026/12/13 食べ物カスタマイズ3種も店売り+宝箱で、宝箱品は14品
check('宝箱品は14品で解禁ステージがある', defs.filter(d => d.chestMinStage).length === 14 && defs.filter(d => d.chestMinStage).every(d => d.chestMinStage >= 1));
check('基本4品は店売りと宝箱の両方で手に入る',
  ['hull_sturdy', 'cannon_bronze', 'sail_big', 'figurehead_star']
    .every(k => { const d = ctx.getShipPartDef(k); return d.price > 0 && d.chestMinStage >= 1; }));
check('基本4品の宝箱解禁ステージは 2/2/3/4',
  ctx.getShipPartDef('figurehead_star').chestMinStage === 2
  && ctx.getShipPartDef('sail_big').chestMinStage === 2
  && ctx.getShipPartDef('cannon_bronze').chestMinStage === 3
  && ctx.getShipPartDef('hull_sturdy').chestMinStage === 4);
check('基本品の入手先表示は店と宝箱の両方',
  ctx.shipPartSourceLabel(ctx.getShipPartDef('sail_big')) === 'ムキムキマンの店 / 金の宝箱'
  && ctx.shipPartSourceLabel(ctx.getShipPartDef('sail_stripe')) === '金の宝箱の目玉'
  && ctx.shipPartSourceLabel(ctx.getShipPartDef('sail_spirit')) === '試練のごほうび');
check('EX品は sail_spirit だけ', defs.filter(d => d.exBaseStage).map(d => d.key).join(',') === 'sail_spirit');
check('帆の速度倍率は 1.10/1.15/1.20', ['sail_big', 'sail_stripe', 'sail_spirit'].map(k => ctx.getShipPartDef(k).speedMult).join(',') === '1.1,1.15,1.2');

/* ---------- (b) 入手・付け替え・効果 ---------- */
console.log('(b) 入手・付け替え・効果');
check('初期状態は素 (倍率すべて1・夜視なし)',
  near(ctx.getShipSailSpeedMult(), 1) && near(ctx.getShipHullDamageMult(), 1)
  && near(ctx.getShipFishRadiusMult(), 1) && ctx.hasShipNightVision() === false);
check('未所持は ownsShipPart=false', ctx.ownsShipPart('sail_big') === false);
check('sail_big を入手できる', ctx.grantShipPart('sail_big') === true);
check('空き部位には自動で付く', ctx.getEquippedShipParts().sail === 'sail_big');
check('帆の効果: 速度 ×1.10', near(ctx.getShipSailSpeedMult(), 1.10));
check('同じパーツは二重に入手できない', ctx.grantShipPart('sail_big') === false);
check('sail_stripe を入手 (部位が埋まっているので装着はされない)',
  ctx.grantShipPart('sail_stripe') === true && ctx.getEquippedShipParts().sail === 'sail_big');
check('付け替えると効果が切り替わる',
  ctx.equipShipPart('sail', 'sail_stripe') === true && near(ctx.getShipSailSpeedMult(), 1.15));
check('外すと効果が消える',
  ctx.equipShipPart('sail', null) === true && near(ctx.getShipSailSpeedMult(), 1));
check('未所持は付けられない', ctx.equipShipPart('sail', 'sail_spirit') === false);
check('部位違いは付けられない', ctx.equipShipPart('hull', 'sail_big') === false);
check('存在しないキーは入手できない', ctx.grantShipPart('nope') === false);

ctx.grantShipPart('figurehead_star');
check('ほしの船首像: 魚影の半径 ×1.6', near(ctx.getShipFishRadiusMult(), 1.6));
ctx.grantShipPart('figurehead_whale');
ctx.equipShipPart('figurehead', 'figurehead_whale');
check('くじらの船首像: 岩の傷み ×0.5', near(ctx.getShipHullDamageMult(), 0.5));
ctx.grantShipPart('figurehead_moon');
ctx.equipShipPart('figurehead', 'figurehead_moon');
check('つきの船首像: 夜の視界あり', ctx.hasShipNightVision() === true);
check('船首像を付け替えると前の効果は消える', near(ctx.getShipFishRadiusMult(), 1));

/* ---------- (c) セーブの保存と復元 ---------- */
console.log('(c) セーブの保存と復元');
const saved = JSON.parse(JSON.stringify(ctx.getShipPartsSaveState()));
check('保存データに所持と装着が入る',
  saved.owned.includes('sail_big') && saved.equipped.figurehead === 'figurehead_moon');
ctx.restoreShipPartsSaveState(undefined);
check('旧セーブ (項目なし) は素の船になる',
  ctx.getShipPartsSaveState().owned.length === 0 && near(ctx.getShipSailSpeedMult(), 1));
ctx.restoreShipPartsSaveState(saved);
check('復元で所持と装着が戻る',
  ctx.ownsShipPart('sail_big') && ctx.getEquippedShipParts().figurehead === 'figurehead_moon');
ctx.restoreShipPartsSaveState({ owned: ['nope', 'sail_big', 'sail_big'], equipped: { sail: 'hull_gold', bogus: 'x' }, seenIntro: 1 });
check('壊れたデータは除菌される (不明キー・重複・部位違いを落とす)',
  ctx.getShipPartsSaveState().owned.join(',') === 'sail_big' && ctx.getEquippedShipParts().sail === null);
ctx.restoreShipPartsSaveState(undefined);

/* ---------- (d) FEATURE_FLAGS.sailing=false で素に戻る ---------- */
console.log('(d) 機能OFF時の素戻り');
ctx.grantShipPart('sail_big');
check('ON のときは効果あり', near(ctx.getShipSailSpeedMult(), 1.10));
ctx.FEATURE_FLAGS.sailing = false;
check('OFF のときは倍率がすべて素に戻る',
  near(ctx.getShipSailSpeedMult(), 1) && near(ctx.getShipFishRadiusMult(), 1) && ctx.hasShipNightVision() === false);
ctx.FEATURE_FLAGS.sailing = true;
ctx.restoreShipPartsSaveState(undefined);

/* ---------- (e) 購入フロー ---------- */
console.log('(e) ムキムキマンの店で買う');
ctx.coins = 1000;
check('hull_sturdy (800G) を買える', ctx.buyShipPart('hull_sturdy') === true);
check('コインが 200G になる', ctx.coins === 200, String(ctx.coins));
check('買うと所持して自動で付く',
  ctx.ownsShipPart('hull_sturdy') && ctx.getEquippedShipParts().hull === 'hull_sturdy');
check('所持済みは買えない', ctx.buyShipPart('hull_sturdy') === false);
check('コイン不足では買えない', ctx.buyShipPart('sail_big') === false);
check('宝箱品は店で買えない', ctx.buyShipPart('hull_candy') === false);
ctx.restoreShipPartsSaveState(undefined);

/* ---------- (f) 見た目への反映 (本物の船モデル) ---------- */
console.log('(f) 見た目への反映');
const dock = ctx.buildPortDock();
const boat = dock.userData.boat;
check('船が組み立てられる', !!boat);
check('土台の豪華化: 舵輪 (トーラス) や船尾楼などの基礎装飾がある',
  boat.children.length >= 16
  && boat.children.some(c => c.geometry && c.geometry.type === 'TorusGeometry'),
  String(boat.children.length));
const baseHullColor = boat.userData.boatParts.hull.material.color.getHex();
check('素の船体色は 0xc85a3a', baseHullColor === 0xc85a3a, baseHullColor.toString(16));

ctx.applyShipParts(boat, ALL_NULL);
check('素の状態ではパーツグループが付かない', boat.userData.partsGroup === null);

const full = { hull: 'hull_gold', cannon: 'cannon_gold', sail: 'sail_big', figurehead: 'figurehead_star' };
ctx.applyShipParts(boat, full);
const partKeys = [];
boat.userData.partsGroup.traverse(o => { if (o.userData && o.userData.shipPart) partKeys.push(o.userData.shipPart); });
check('4部位のパーツが全部付く',
  ['hull_gold', 'cannon_gold', 'sail_big', 'figurehead_star'].every(k => partKeys.includes(k)), partKeys.join(','));
let barrelCount = 0;
boat.userData.partsGroup.traverse(o => {
  if (o.isMesh && o.geometry && o.geometry.type === 'CylinderGeometry') barrelCount++;
});
check('大砲は4門出る (黄金づくり)', barrelCount === 4, String(barrelCount));
check('大きな帆の上張りが出て元の帆は隠れる',
  boat.userData.boatParts.sail.visible === false);
check('船体色が黄金づくりの色になる',
  boat.userData.boatParts.hull.material.color.getHex() === 0xa03d2a,
  boat.userData.boatParts.hull.material.color.getHex().toString(16));

const groupCount = () => {
  let n = 0;
  boat.userData.partsGroup.traverse(o => { if (o.userData && o.userData.shipPart) n++; });
  return n;
};
const countAfterReapply = groupCount();
ctx.applyShipParts(boat, full);
check('付け直しても部品が増殖しない (冪等)', groupCount() === countAfterReapply);

ctx.applyBoatGrowthTier(boat, 3);
ctx.applyShipParts(boat, full);
const growthTags = [];
boat.userData.growthGroup.traverse(o => { if (o.userData && o.userData.growthPart) growthTags.push(o.userData.growthPart); });
check('成長レベル3とパーツは両立する',
  growthTags.length > 0 && boat.userData.partsGroup !== null);

ctx.applyShipParts(boat, ALL_NULL);
check('全部外すとパーツグループが消える', boat.userData.partsGroup === null);
check('船体色が元の色に戻る',
  boat.userData.boatParts.hull.material.color.getHex() === 0xc85a3a);
check('帆が元に戻る (表示される)',
  boat.userData.boatParts.sail.visible === true);

/* ---------- (g) 配線 (ソース文字列チェック) ---------- */
console.log('(g) 配線');
const sailingSrc = read('js/sailing.ts');
check('sailing.ts: セーブに shipParts を含める', sailingSrc.includes('getShipPartsSaveState'));
check('sailing.ts: 復元で shipParts を読む', sailingSrc.includes('restoreShipPartsSaveState'));
check('sailing.ts: 帆の速度倍率が航行に効く', sailingSrc.includes('getShipSailSpeedMult'));
check('sailing.ts: 岩の傷み軽減が効く', sailingSrc.includes('getShipHullDamageMult'));
check('sailing.ts: 魚影の半径倍率が効く', sailingSrc.includes('getShipFishRadiusMult'));
check('sailing.ts: 夜の視界がフォグに効く', sailingSrc.includes('hasShipNightVision'));
const saveSrc = read('js/save.ts');
check('save.ts: sailing の型に shipParts がある', saveSrc.includes('shipParts?:'));
const sceneSrc = read('js/island-scene.ts');
check('island-scene.ts: 成長のあとにパーツを付け直す', sceneSrc.includes('refreshShipParts'));
check('island-scene.ts: ムキムキマンの用件メニューに船カスタマイズが入る', sceneSrc.includes('openShipPartsFromMenu') && sceneSrc.includes('船をカスタマイズする'));
const mazeSrc = read('js/maze-generate.ts');
check('maze-generate.ts: 目玉プールに船パーツがある', mazeSrc.includes("kind: 'shipPart'"));
check('maze-generate.ts: 試練のボスドロップ枠がある',
  mazeSrc.includes('EX_SHIP_PART_DROP_BY_BASE_STAGE') && mazeSrc.includes('getBossShipPartDrop'));
const htmlSrc = read('index.html');
check('index.html: パーツ画面のモーダルがある', htmlSrc.includes('id="ship-parts-modal"'));
check('index.html: ship-parts.ts を読み込む', htmlSrc.includes('js/ship-parts.ts'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
