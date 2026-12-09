/*
  船の旗カスタマイズ (図鑑登録済みキャラを旗に出す) の回帰テスト (2026/12/06)
  - 候補は図鑑登録済み (捕獲済み) の種族だけ
  - 未登録キャラは選べない / 素の旗に戻せる
  - セーブの保存と復元・旧セーブ互換・壊れたデータの除菌
  - 見た目への反映 (本物の THREE で船を組み立て、旗のマテリアルと倍率を確認)
  - 成長段階と両立し、付け直しで増殖しない
  - FEATURE_FLAGS.sailing=false で素の旗に戻る
  - 各ファイルへの配線 (ソース文字列チェック)
  実行方法: node test/test_ship_flag.js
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
  fillRect() {}, strokeRect() {}, fillText() {}, beginPath() {}, arc() {}, fill() {},
  stroke() {}, save() {}, restore() {}, clip() {}, drawImage() {},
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
ctx.ENEMY_TYPES = [
  { name: 'チョコドロップ', color: 0x4a2c17, build: () => null },
  { name: 'いちごタルト姫', color: 0xd6304a, build: () => null },
  { name: '大福おばけ', color: 0xfaf3e6, build: () => null },
  { name: 'たい焼き忍者', color: 0xc98a3e, build: () => null },
];
ctx.caughtMonsters = new Set(['いちごタルト姫', 'チョコドロップ']);
loadFile('js/models-scenery.ts');
loadFile('js/ship-parts.ts');

const ALL_NULL = { hull: null, cannon: null, sail: null, figurehead: null };

/* ---------- (a) 候補は図鑑登録済みだけ ---------- */
console.log('(a) 候補の絞り込み');
const cands = ctx.getShipFlagCandidates();
check('候補は捕獲済みの2種だけ', cands.length === 2, JSON.stringify(cands));
check('候補は図鑑の並び順', cands.map(c => c.name).join(',') === 'チョコドロップ,いちごタルト姫');
check('候補に種族の色が付く', cands[0].color === 0x4a2c17 && cands[1].color === 0xd6304a);
ctx.caughtMonsters = new Set();
check('誰も捕まえていなければ候補は空', ctx.getShipFlagCandidates().length === 0);
ctx.caughtMonsters = new Set(['いちごタルト姫', 'チョコドロップ']);

/* ---------- (b) 選択の可否 ---------- */
console.log('(b) 選択の可否');
check('初期状態は素の旗', ctx.getShipFlagChar() === null);
check('未登録キャラは選べない', ctx.setShipFlagChar('大福おばけ') === false && ctx.getShipFlagChar() === null);
check('存在しないキャラは選べない', ctx.setShipFlagChar('いないキャラ') === false);
check('登録済みキャラは選べる', ctx.setShipFlagChar('いちごタルト姫') === true && ctx.getShipFlagChar() === 'いちごタルト姫');
check('素の旗に戻せる', ctx.setShipFlagChar(null) === true && ctx.getShipFlagChar() === null);
ctx.setShipFlagChar('いちごタルト姫');

/* ---------- (c) セーブの保存と復元 ---------- */
console.log('(c) セーブの保存と復元');
const saved = JSON.parse(JSON.stringify(ctx.getShipPartsSaveState()));
check('保存データに flagChar が入る', saved.flagChar === 'いちごタルト姫', JSON.stringify(saved.flagChar));
ctx.restoreShipPartsSaveState(undefined);
check('旧セーブ (項目なし) は素の旗になる', ctx.getShipFlagChar() === null);
ctx.restoreShipPartsSaveState({ owned: [], equipped: {}, seenIntro: false });
check('flagChar のない旧形式でも素の旗になる', ctx.getShipFlagChar() === null);
ctx.restoreShipPartsSaveState(saved);
check('復元で旗のキャラが戻る', ctx.getShipFlagChar() === 'いちごタルト姫');
ctx.restoreShipPartsSaveState({ owned: [], equipped: {}, seenIntro: false, flagChar: 'いないキャラ' });
check('壊れた flagChar は素の旗に落ちる', ctx.getShipFlagChar() === null);
ctx.restoreShipPartsSaveState({ owned: [], equipped: {}, seenIntro: false, flagChar: 42 });
check('文字列でない flagChar は素の旗に落ちる', ctx.getShipFlagChar() === null);
ctx.setShipFlagChar('いちごタルト姫');

/* ---------- (d) 見た目への反映 (本物の船モデル) ---------- */
console.log('(d) 見た目への反映');
const dock = ctx.buildPortDock();
const boat = dock.userData.boat;
const flag = boat.userData.boatParts.flag;
const baseMaterial = flag.material;
check('素の旗の色は 0xc8362a', baseMaterial.color.getHex() === 0xc8362a, baseMaterial.color.getHex().toString(16));

ctx.setShipFlagChar(null);
ctx.applyShipParts(boat, ALL_NULL);
check('素の旗ではマテリアルが素のまま', flag.material === baseMaterial);
check('素の旗の倍率は1', near(flag.scale.x, 1), String(flag.scale.x));

ctx.setShipFlagChar('いちごタルト姫');
ctx.applyShipParts(boat, ALL_NULL);
check('キャラ旗ではマテリアルが差し替わる', flag.material !== baseMaterial);
check('キャラ旗には布のテクスチャが付く', !!flag.material.map);
check('キャラ旗は大きくなる (×2.85)', near(flag.scale.x, 2.85), String(flag.scale.x));
check('旗の下端は従来のキャラ旗 (×1.9) とそろう', near(flag.position.y - 0.09 * flag.scale.x, 2.15 - 0.09 * 1.9), String(flag.position.y));
const charMaterial = flag.material;
ctx.applyShipParts(boat, ALL_NULL);
check('付け直しても同じマテリアルを使い回す (増殖しない)', flag.material === charMaterial);

ctx.applyBoatGrowthTier(boat, 3);
ctx.applyShipParts(boat, ALL_NULL);
check('成長レベル3では成長倍率×キャラ倍率になる', near(flag.scale.x, 1.5 * 2.85), String(flag.scale.x));
check('成長レベル3でもキャラ旗のまま', flag.material === charMaterial);
const lv3BaseY = 0.35 + 1.7 * 1.35 + 0.14;
check('成長レベル3でも旗の下端は従来とそろう', near(flag.position.y - 0.09 * flag.scale.x, lv3BaseY - 0.09 * 1.5 * 1.9), String(flag.position.y));
const trimGroup = boat.userData.growthGroup.children.find(c => c.userData && c.userData.growthPart === 'flagTrim');
check('旗の縁取り・紋章が旗の中心Yに追従する', !!trimGroup && trimGroup.children.every(c => near(c.position.y, flag.position.y)), trimGroup ? trimGroup.children.map(c => c.position.y).join(',') : 'no trim');

ctx.applyShipParts(boat, { hull: 'hull_gold', cannon: null, sail: null, figurehead: null });
check('船パーツとキャラ旗は両立する', boat.userData.partsGroup !== null && flag.material === charMaterial);

ctx.setShipFlagChar(null);
ctx.applyShipParts(boat, ALL_NULL);
check('素の旗に戻すとマテリアルが素に戻る', flag.material === baseMaterial);
check('素の旗に戻すと倍率は成長ぶんだけになる', near(flag.scale.x, 1.5), String(flag.scale.x));
check('素の旗に戻すと中心Yも成長の基準に戻る', near(flag.position.y, lv3BaseY), String(flag.position.y));

/* ---------- (e) FEATURE_FLAGS.sailing=false で素に戻る ---------- */
console.log('(e) 機能OFF時の素戻り');
ctx.setShipFlagChar('チョコドロップ');
ctx.applyShipParts(boat, ALL_NULL);
check('ON のときはキャラ旗が出る', flag.material !== baseMaterial);
ctx.FEATURE_FLAGS.sailing = false;
ctx.applyShipParts(boat, ALL_NULL);
check('OFF のときは素の旗に戻る', flag.material === baseMaterial && near(flag.scale.x, 1.5));
ctx.FEATURE_FLAGS.sailing = true;
ctx.setShipFlagChar(null);

/* ---------- (f) 配線 (ソース文字列チェック) ---------- */
console.log('(f) 配線');
const partsSrc = read('js/ship-parts.ts');
check('ship-parts.ts: 候補は図鑑登録済みで絞る', partsSrc.includes('getShipFlagCandidates') && partsSrc.includes('caughtMonsters'));
check('ship-parts.ts: カスタマイズ画面に旗の項目がある',
  partsSrc.includes("slot: 'flag', label: '旗', icon: '🚩'") && partsSrc.includes('data-action="flag"')
  && partsSrc.includes('renderShipPartsSlots'));
check('ship-parts.ts: 旗の適用が applyShipParts に入る', partsSrc.includes('applyShipFlagVisual(boat)'));
// 2026/12/09 追加: 紋章の撮影画像は円の直径(240)以内で描く (大きく描くと顔の端が切れる)
{
  const m = partsSrc.match(/drawImage\(img, 256 - (\d+), 168 - (\d+), (\d+), (\d+)\)/);
  check('ship-parts.ts: 紋章の画像が円に収まる大きさで描かれる',
    !!m && Number(m[3]) <= 240 && Number(m[4]) <= 240 && Number(m[1]) * 2 === Number(m[3]),
    m ? m[0] : 'drawImage not found');
}
check('ship-parts.ts: セーブに flagChar を含める', partsSrc.includes('flagChar: shipFlagCharName'));
const saveSrc = read('js/save.ts');
check('save.ts: sailing の型に flagChar がある', saveSrc.includes('flagChar?:'));
const cssSrc = read('css/style.css');
check('style.css: 旗グリッドのスタイルがある', cssSrc.includes('.ship-flag-grid'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
