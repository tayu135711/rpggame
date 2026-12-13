/*
  船カスタマイズ画面の刷新 (2026/12/07) の回帰テスト
  - スロット構成 (船体/大砲/帆/船首像/旗 の5つ、各スロットに配置クラスがある)
  - 性能表示の行が装着中のパーツを反映する (表示のみ・数値は不変)
  - ムキムキマンのひとことが部位・構成で変わる
  - プレビュー船の組み立て (boatParts 等がそろい、applyShipParts が効く)
  - スロット選択でパーツが変わりセーブ (shipParts / flagChar) に反映される
  - 画面の配線 (index.html の新構造・プレビューの開始/停止・CSS の配置と44px)
  実行方法: node test/test_ship_customize_ui.js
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
ctx.ENEMY_TYPES = [{ name: 'いちごスライム', color: 0xff5c8a }];
ctx.caughtMonsters = new Set(['いちごスライム']);
loadFile('js/models-scenery.ts');
loadFile('js/ship-parts.ts');

/* ---------- (a) スロット構成 ---------- */
console.log('(a) スロット構成');
const slots = ctx.SHIP_CUSTOMIZE_SLOTS;
check('スロットは5つある (4部位+旗)', Array.isArray(slots) && slots.length === 5, String(slots && slots.length));
check('スロットの顔ぶれが船体/大砲/帆/船首像/旗',
  ['hull', 'cannon', 'sail', 'figurehead', 'flag'].every(k => slots.some(s => s.slot === k)));
check('各スロットに配置クラスがある', slots.every(s => typeof s.posClass === 'string' && s.posClass.startsWith('slot-')));
check('初期の選択スロットは船体', ctx.getShipPartsSelectedSlot() === 'hull');

/* ---------- (b) 性能表示 ---------- */
console.log('(b) 性能表示');
let rows = ctx.getShipPartsPerfRows();
check('性能の行は4つ (速度/魚影/船体/夜の視界)', rows.length === 4 && rows.map(r => r.label).join(',') === '航行速度,魚影,船体,夜の視界');
check('素の船では全部ふつう', rows.every(r => r.value === 'ふつう' && r.active === false));
ctx.grantShipPart('sail_stripe');
rows = ctx.getShipPartsPerfRows();
check('しましま帆で速度 +15% が有効になる', rows[0].value === '+15%' && rows[0].active === true, JSON.stringify(rows[0]));
ctx.grantShipPart('figurehead_moon');
rows = ctx.getShipPartsPerfRows();
check('つきの船首像で夜の視界が広くなる', rows[3].value === '広い' && rows[3].active === true, JSON.stringify(rows[3]));
ctx.grantShipPart('figurehead_whale');
ctx.equipShipPart('figurehead', 'figurehead_whale');
rows = ctx.getShipPartsPerfRows();
check('くじらの船首像で船体が傷みにくい表示になる', rows[2].value === '傷みにくい' && rows[2].active === true, JSON.stringify(rows[2]));
check('船首像を替えると夜の視界はふつうに戻る', rows[3].value === 'ふつう' && rows[3].active === false);
ctx.grantShipPart('figurehead_star');
ctx.equipShipPart('figurehead', 'figurehead_star');
rows = ctx.getShipPartsPerfRows();
check('ほしの船首像で魚影が近づきやすい表示になる', rows[1].value === '近づきやすい' && rows[1].active === true, JSON.stringify(rows[1]));

/* ---------- (c) ムキムキマンのひとこと ---------- */
console.log('(c) ひとこと');
const sailLine = ctx.shipPartsCommentFor('sail');
check('帆のひとことは帆に触れる', sailLine.includes('しましま帆') || sailLine.includes('帆'), sailLine);
const hullLine = ctx.shipPartsCommentFor('hull');
check('船体のひとことは帆のひとことと違う', hullLine !== sailLine, hullLine);
const flagLine0 = ctx.shipPartsCommentFor('flag');
check('旗未選択のひとことは図鑑に触れる', flagLine0.includes('ずかん'), flagLine0);
check('旗に図鑑登録キャラを選べる', ctx.setShipFlagChar('いちごスライム') === true);
const flagLine1 = ctx.shipPartsCommentFor('flag');
check('旗選択後のひとことはキャラ名に触れる', flagLine1.includes('いちごスライム'), flagLine1);

/* ---------- (d) プレビュー船 ---------- */
console.log('(d) プレビュー船');
const boat = ctx.buildShipPreviewBoat();
check('プレビュー船が組み立てられる', !!boat && !!boat.userData.boatParts);
const bp = boat.userData.boatParts;
check('boatParts に mast/sail/flag/hull/deck がそろう',
  ['mast', 'sail', 'flag', 'hull', 'deck'].every(k => !!bp[k]));
check('素の船体色と帆の素マテリアルが控えられている',
  boat.userData.boatBaseColors.hull === 0xc85a3a && !!bp.sail.userData.baseMaterial);
ctx.grantShipPart('hull_candy');
ctx.applyShipParts(boat, ctx.getEquippedShipParts());
check('キャンディ船体でプレビューの船体色が変わる',
  bp.hull.material.color.getHex() === 0xf28bb4, bp.hull.material.color.getHex().toString(16));
check('パーツグループが付く', !!boat.userData.partsGroup);
ctx.equipShipPart('hull', null);
ctx.applyShipParts(boat, ctx.getEquippedShipParts());
check('はずすと船体色が素に戻る', bp.hull.material.color.getHex() === 0xc85a3a);

/* ---------- (e) セーブ反映 (形式は不変) ---------- */
console.log('(e) セーブ反映');
const saveState = ctx.getShipPartsSaveState();
check('セーブ項目は owned/equipped/seenIntro/flagChar のまま',
  Array.isArray(saveState.owned) && typeof saveState.equipped === 'object'
  && typeof saveState.seenIntro === 'boolean' && 'flagChar' in saveState);
check('装着中の帆がセーブに反映される', saveState.equipped.sail === 'sail_stripe');
check('旗のキャラが flagChar に反映される', saveState.flagChar === 'いちごスライム');
ctx.restoreShipPartsSaveState(JSON.parse(JSON.stringify(saveState)));
check('復元しても装着と旗が保たれる',
  ctx.getEquippedShipParts().sail === 'sail_stripe' && ctx.getShipFlagChar() === 'いちごスライム');

/* ---------- (f) 画面の配線 ---------- */
console.log('(f) 画面の配線');
const htmlSrc = read('index.html');
check('index.html: プレビューの舞台と canvas がある',
  htmlSrc.includes('id="ship-parts-stage"') && htmlSrc.includes('id="ship-parts-preview-canvas"'));
check('index.html: スロット・性能・ひとことの置き場がある',
  htmlSrc.includes('id="ship-parts-slots"') && htmlSrc.includes('id="ship-parts-perf"') && htmlSrc.includes('id="ship-parts-comment"'));
check('index.html: パーツ一覧と閉じるボタンは従来どおり',
  htmlSrc.includes('id="ship-parts-list"') && htmlSrc.includes('id="btn-ship-parts-close"'));
const partsSrc = read('js/ship-parts.ts');
check('ship-parts.ts: 開くときにプレビューを始める', /openShipPartsUI[\s\S]{0,600}startShipPreview/.test(partsSrc));
check('ship-parts.ts: 閉じるときにプレビューを止める', /closeShipPartsUI[\s\S]{0,200}stopShipPreview/.test(partsSrc));
check('ship-parts.ts: 付け替えでプレビューを更新する', partsSrc.includes('refreshShipPreviewBoat()'));
check('ship-parts.ts: プレビューのレンダラーを破棄する', partsSrc.includes('forceContextLoss'));
check('ship-parts.ts: ドラッグで船を回せる', partsSrc.includes('pointerdown') && partsSrc.includes('userAngle'));
const cssSrc = read('css/style.css');
check('一画面一機能: ①部位を選ぶ→②パーツを選ぶの案内がある',
  htmlSrc.includes('① 部位を選ぶ') && partsSrc.includes('② ${shipCustomizeSlotLabel(slot)}を選ぶ'));
check('css: 部位ボタンはプレビューに重ねずタブとして並ぶ',
  /#ship-parts-slots \{[^}]*display: grid/.test(cssSrc) && !cssSrc.includes('.ship-slot-btn.slot-flag'));
check('css: スロットボタンは44px以上', /\.ship-slot-btn \{[^}]*min-height: (4[4-9]|[5-9]\d)px/.test(cssSrc));
check('css: パーツボタンは44px以上', /\.ship-part-btn \{[^}]*min-height: 44px/.test(cssSrc));
check('css: スマホ横持ち向けの詰めがある', cssSrc.includes('#ship-parts-stage { min-height: 190px'));

check('プレビューの⛵フォールバックは hidden で消える (重なり防止)',
  cssSrc.includes('#ship-parts-preview-fallback[hidden]'));
console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
