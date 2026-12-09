/**
 * test/test_discount_sticker.js — 値引きシールの敵の見直し (2026/12/03 zip cy 追加)
 * 1) シールのデザインを送られた画像に似せる(赤い丸＋黄色いギザギザ＋「3割引き」の大きな赤文字。Canvasで描く)。
 * 2) 値引きシールの敵を初めて見つけたときに経験値稼ぎの敵だと説明するトーストを出す(種類ごとに1回ずつ)。
 * 3) 値引きシールの敵は全部逃げる(以前は55%だけ)。
 * 4) 半額シールの敵を追加(3割引きよりレア・経験値がさらに多い。色と文字で見分ける)。
 * 実行方法: node test/test_discount_sticker.js
 * maze-generate.ts / config.ts / main.ts は関数を抜き出して vm で動かす(既存のテストと同じ形)。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const mazeSrc = fs.readFileSync(path.join(root, 'js', 'maze-generate.ts'), 'utf8').replace(/\r\n/g, '\n');
const configSrc = fs.readFileSync(path.join(root, 'js', 'config.ts'), 'utf8');
const battleSrc = fs.readFileSync(path.join(root, 'js', 'battle-commands.ts'), 'utf8');
const mainSrc = fs.readFileSync(path.join(root, 'js', 'main.ts'), 'utf8').replace(/\r\n/g, '\n');
const sceneSrc = fs.readFileSync(path.join(root, 'js', 'battle-scene.ts'), 'utf8');
const renderSrc = fs.readFileSync(path.join(root, 'js', 'maze-render.ts'), 'utf8');
const styleSrc = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
const packageJson = fs.readFileSync(path.join(root, 'package.json'), 'utf8');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let depth = 0;
  let end = start;
  for (let i = start; i < lines.length; i++) {
    const line = lines[i];
    for (const ch of line) {
      if (ch === '{') depth++;
      if (ch === '}') depth--;
    }
    if (i > start && depth <= 0) { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}

function runJsIn(ctx, code, file, ret) {
  const js = transformSync(path.join(root, 'js', file), code).code;
  return vm.runInContext('(function(){\n' + js + '\n;return (' + ret + ');\n})()', ctx);
}

// ---------- 定数 ----------
console.log('--- 定数 ---');
const num = (re, src) => { const m = src.match(re); return m ? Number(m[1]) : null; };
check('3割引きの出現率が8%のまま', num(/const DISCOUNT_STICKER_CHANCE\s*=\s*([\d.]+)/, configSrc) === 0.08);
check('3割引きの経験値倍率が30倍(3000%)のまま', num(/const DISCOUNT_STICKER_EXP_MULT\s*=\s*([\d.]+)/, configSrc) === 30);
check('半額の出現率が2%(3割引きより低い)', num(/const HALF_PRICE_STICKER_CHANCE\s*=\s*([\d.]+)/, configSrc) === 0.02);
check('半額の経験値倍率が50倍(5000%、3割引きより高い)', num(/const HALF_PRICE_STICKER_EXP_MULT\s*=\s*([\d.]+)/, configSrc) === 50);
check('半額の定数が window へ公開されている',
  configSrc.includes('window.HALF_PRICE_STICKER_CHANCE') && configSrc.includes('window.HALF_PRICE_STICKER_EXP_MULT'));
check('種類から倍率を返すヘルパーがある', /function getDiscountStickerExpMult/.test(configSrc)
  && configSrc.includes('window.getDiscountStickerExpMult'));

// ヘルパーの動作
{
  const ctx = vm.createContext({ window: {}, console });
  const fn = extractFunction(configSrc, 'function getDiscountStickerExpMult');
  const getMult = runJsIn(ctx, fn + '\nconst HALF_PRICE_STICKER_EXP_MULT = 50;\nconst DISCOUNT_STICKER_EXP_MULT = 30;', 'config.ts', 'getDiscountStickerExpMult');
  check('ヘルパー: シール無しは1倍', getMult({}) === 1 && getMult(null) === 1);
  check('ヘルパー: 3割引きは30倍', getMult({ isDiscountSticker: true, discountTier: '30' }) === 30);
  check('ヘルパー: 半額は50倍', getMult({ isDiscountSticker: true, discountTier: '50' }) === 50);
  check('ヘルパー: tier無しの旧シールは30倍(後方互換)', getMult({ isDiscountSticker: true }) === 30);
}

// ---------- シールの描画 ----------
console.log('--- シールの描画 ---');
// 描画を記録する canvas 2d コンテキストのスタブ
function makeRecordingCtx() {
  const rec = { texts: [], arcs: [], fills: [], lineTo: 0, moveTo: 0 };
  const ctx = {
    _fillStyle: '', _font: '', textAlign: '', textBaseline: '',
    set fillStyle(v) { this._fillStyle = v; rec.fills.push(v); },
    get fillStyle() { return this._fillStyle; },
    set font(v) { this._font = v; },
    get font() { return this._font; },
    save() {}, restore() {}, translate() {}, rotate() {},
    beginPath() {}, closePath() {}, fill() {}, stroke() {},
    arc(x, y, r) { rec.arcs.push({ r, fillStyle: this._fillStyle }); },
    moveTo() { rec.moveTo++; },
    lineTo() { rec.lineTo++; },
    fillText(t, x, y) { rec.texts.push({ text: t, font: this._font, fillStyle: this._fillStyle }); },
  };
  return { ctx, rec };
}
function makeCanvas() {
  const { ctx, rec } = makeRecordingCtx();
  return { canvas: { width: 0, height: 0, getContext: () => ctx }, rec };
}
class StubSprite {
  constructor(mat) {
    this.material = mat;
    this.scale = { set: (x, y, z) => { this.scaleVal = [x, y, z]; } };
    this.position = { set: (x, y, z) => { this.posVal = [x, y, z]; } };
  }
}
class StubSpriteMaterial { constructor(o) { this.opts = o; } }
class StubCanvasTexture { constructor(c) { this.canvas = c; } }
class StubVector3 {
  constructor(x, y, z) { this.x = x || 0; this.y = y || 0; this.z = z || 0; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
}

function drawSticker(tier) {
  const made = makeCanvas();
  const mesh = { children: [], add(c) { this.children.push(c); }, userData: {} };
  const ctx = vm.createContext({
    document: { createElement: () => made.canvas },
    THREE: { Sprite: StubSprite, SpriteMaterial: StubSpriteMaterial, CanvasTexture: StubCanvasTexture },
    console,
  });
  const fn = extractFunction(mazeSrc, 'function addDiscountStickerToMesh');
  const draw = runJsIn(ctx, fn, 'maze-generate.ts', 'addDiscountStickerToMesh');
  draw(mesh, tier);
  return { mesh, rec: made.rec };
}

{
  const { mesh, rec } = drawSticker('30');
  const texts = rec.texts.map((t) => t.text);
  check('3割引きのシール: 「３割引き」の文字がある', texts.includes('３割引き'));
  check('3割引きのシール: 「EXP 3000％」の文字がある', texts.includes('EXP 3000％'));
  check('3割引きのシール: 「表示価格より」の文字がある', texts.includes('表示価格より'));
  check('3割引きのシール: 赤い丸がある(半径96の円弧・赤)', rec.arcs.some((a) => a.r === 96 && a.fillStyle === '#e73632'));
  check('3割引きのシール: 黄色いギザギザがある(直線が20本以上)', rec.lineTo >= 20);
  check('3割引きのシール: ギザギザが黄色(#ffe14d)', rec.fills.includes('#ffe14d'));
  check('3割引きのシール: スプライトが付く(名前 discount-sticker)', mesh.children.length === 1
    && mesh.children[0].name === 'discount-sticker' && mesh.userData.discountTier === '30');
}
{
  const { mesh, rec } = drawSticker('50');
  const texts = rec.texts.map((t) => t.text);
  check('半額のシール: 「半額」の文字がある', texts.includes('半額'));
  check('半額のシール: 「EXP 5000％」の文字がある', texts.includes('EXP 5000％'));
  check('半額のシール: 「３割引き」の文字は無い', !texts.includes('３割引き'));
  check('半額のシール: 青い丸がある(半径96の円弧・青)', rec.arcs.some((a) => a.r === 96 && a.fillStyle === '#1d4ed8'));
  check('半額のシール: 3割引きと丸の色が違う', rec.arcs.some((a) => a.fillStyle === '#1d4ed8'));
  check('半額のシール: ギザギザは3割引きと同じ黄色', rec.fills.includes('#ffe14d'));
  check('半額のシール: スプライトが付く(tier 50)', mesh.children.length === 1 && mesh.userData.discountTier === '50');
}
check('シールはCanvasで描く(画像ファイルを使わない)', !/\.png|\.jpg|\.webp/.test(extractFunction(mazeSrc, 'function addDiscountStickerToMesh') || ''));
check('シールの描画に roundRect(旧デザインの角丸長方形)を使わない', !/roundRect/.test(extractFunction(mazeSrc, 'function addDiscountStickerToMesh') || ''));

// ---------- 出現と逃げ (spawnEnemy) ----------
console.log('--- 出現と逃げ ---');
let randQueue = [];
const fixedMath = {
  random: () => (randQueue.length ? randQueue.shift() : 0.5),
  max: Math.max, min: Math.min, floor: Math.floor, round: Math.round,
  hypot: Math.hypot, cos: Math.cos, sin: Math.sin, abs: Math.abs, atan2: Math.atan2, PI: Math.PI,
};
function makeSpawnCtx() {
  const made = makeCanvas();
  const enemies = [];
  const ctx = vm.createContext({
    window: {
      ENEMY_TYPES: [{ name: 'テスト敵', color: 0xffffff, element: 'fire', baseHp: 50, build: () => makeMesh() }],
      DISCOUNT_STICKER_CHANCE: 0.08, HALF_PRICE_STICKER_CHANCE: 0.02,
      scene: { add() {} },
    },
    document: { createElement: () => made.canvas },
    THREE: { Sprite: StubSprite, SpriteMaterial: StubSpriteMaterial, CanvasTexture: StubCanvasTexture, Vector3: StubVector3 },
    Math: fixedMath,
    enemies,
    currentStageNo: 1,
    buildEnemyAlertMarker: () => ({ visible: false, material: { color: { setHex() {} } } }),
    rollDisplayLevelForStage: () => 1,
    console,
  });
  function makeMesh() {
    return {
      scale: { set() {} }, position: { set() {} }, rotation: { y: 0 },
      children: [], add(c) { this.children.push(c); }, userData: {},
    };
  }
  const stickerFn = extractFunction(mazeSrc, 'function addDiscountStickerToMesh');
  // 2026/12/03 追加(dg): spawnEnemy は手足の方針を付ける関数(applyFieldLimbPolicy)に
  // 依存しているので、抜き出して実行するときは一緒に抜き出す。
  const applyFn = extractFunction(mazeSrc, 'function applyFieldLimbPolicy');
  const spawnFn = extractFunction(mazeSrc, 'function spawnEnemy');
  // 2026/12/09 追加: spawnEnemy の守りボス分岐が使う大きさ正規化は、ここでは
  // シールの抽選が目的なので簡易スタブで置く(本物の検証は test_boss_field_scale)。
  const bossScaleStub = 'function normalizeFieldBossMesh(mesh, targetHeight, maxSpan) { mesh.userData.baseScale = 2; return { scale: 2, height: targetHeight, topY: 1.5 }; }\n'
    + 'function placeFieldBossMarker(marker, topY, scale, worldSize) {}';
  const spawn = runJsIn(ctx, stickerFn + '\n' + applyFn + '\n' + bossScaleStub + '\n' + spawnFn, 'maze-generate.ts', 'spawnEnemy');
  return { ctx, enemies, spawn, makeMesh };
}
// Math.random の呼び出し順: 1)敵の種類 2)シールの抽選 3)追跡速度 4)逃げ速度
function spawnOnce(rolls, standGuard) {
  const { ctx, enemies, spawn } = makeSpawnCtx();
  randQueue = rolls.slice();
  spawn(0, 0, [0], standGuard ? { standGuard: true } : {});
  return enemies[0];
}
{
  const e = spawnOnce([0, 0.01, 0.5, 0.5]);
  check('半額が出る(抽選0.01 < 2%)', e && e.isDiscountSticker === true && e.discountTier === '50');
  check('半額は全部逃げる', e && e.fleeWhenSpotted === true);
  check('半額の逃げ速度は1.05〜1.5倍', e && e.fleeSpeedMult >= 1.05 && e.fleeSpeedMult <= 1.5);
}
{
  const e = spawnOnce([0, 0.05, 0.5, 0.5]);
  check('3割引きが出る(抽選0.05: 半額2%を外れて8%に入る)', e && e.isDiscountSticker === true && e.discountTier === '30');
  check('3割引きは全部逃げる(以前は55%だけ)', e && e.fleeWhenSpotted === true);
}
{
  const e = spawnOnce([0, 0.5, 0.5, 0.5]);
  check('シール無し(抽選0.5)なら逃げない', e && e.isDiscountSticker === false && e.fleeWhenSpotted === false);
  check('シール無しの逃げ速度は1倍', e && e.fleeSpeedMult === 1);
}
{
  const e = spawnOnce([0, 0.01, 0.5, 0.5], true);
  check('ボス(standGuard)にはシールが付かない', e && e.isDiscountSticker === false && !e.discountTier);
  check('ボスは逃げない', e && e.fleeWhenSpotted === false);
}
check('spawnEnemy が discountTier を敵に載せる', /discountTier/.test(extractFunction(mazeSrc, 'function spawnEnemy') || ''));
check('MazeEnemy の型に discountTier がある', /discountTier\?: '30' \| '50'/.test(renderSrc));
check('BattleEnemy の型に discountTier がある', /discountTier\?: '30' \| '50'/.test(sceneSrc));

// ---------- 初めて見つけたときの説明 ----------
console.log('--- 初めて見つけたときの説明 ---');
const hookCode = extractFunction(mainSrc, 'if (e.isDiscountSticker && canSeePlayer');
check('説明のフックが main.ts にある', !!hookCode);
check('説明は storyFlags で種類ごとに1回(3割引き)', hookCode && hookCode.includes("seenDiscountSticker"));
check('説明は storyFlags で種類ごとに1回(半額)', hookCode && hookCode.includes("seenHalfPriceSticker"));
check('説明はトーストで出す(会話モーダルだと逃げられるため)', hookCode && hookCode.includes('showToast'));
{
  function runHook(e, storyFlags, toasts) {
    const ctx = vm.createContext({
      e, canSeePlayer: true, storyFlags,
      window: { showToast: (msg, opts) => { toasts.push({ msg, opts }); }, saveGame: () => {} },
      console,
    });
    vm.runInContext('(function(){\n' + hookCode + '\n})()', ctx);
  }
  const flags = {};
  const toasts = [];
  runHook({ isDiscountSticker: true, discountTier: '30' }, flags, toasts);
  check('3割引きを初めて見つけると説明トーストが出る', toasts.length === 1
    && toasts[0].msg.includes('経験値がたくさんもらえる') && toasts[0].msg.includes('★5確定')
    && toasts[0].msg.includes('逃げる'), `出た文面: ${toasts.map((t) => t.msg).join(' / ')}`);
  check('説明トーストは長めに表示される(5秒以上)', toasts[0] && toasts[0].opts && toasts[0].opts.duration >= 5000);
  runHook({ isDiscountSticker: true, discountTier: '30' }, flags, toasts);
  check('2回目以降は説明が出ない(3割引き)', toasts.length === 1);
  runHook({ isDiscountSticker: true, discountTier: '50' }, flags, toasts);
  check('半額は別フラグで初めてのときだけ説明が出る', toasts.length === 2
    && toasts[1].msg.includes('半額') && toasts[1].msg.includes('さらにたくさん'));
  runHook({ isDiscountSticker: true, discountTier: '50' }, flags, toasts);
  check('2回目以降は説明が出ない(半額)', toasts.length === 2);
  const noStickerToasts = [];
  runHook({ isDiscountSticker: false }, {}, noStickerToasts);
  check('シール無しの敵では説明が出ない', noStickerToasts.length === 0);
}

// ---------- 戦闘側(経験値・ログ・捕獲) ----------
console.log('--- 戦闘側 ---');
check('戦闘の経験値倍率がヘルパー経由(2か所: 撃破時と捕獲時)',
  (battleSrc.match(/window\.getDiscountStickerExpMult\(e\)/g) || []).length === 2);
check('撃破時のログが種類別(3割引き3000% / 半額5000%)',
  battleSrc.includes("log(`${e.discountTier === '50' ? '半額' : '３割引き'}！ 経験値${rareExpMult * 100}％！`)"));
check('捕獲時のログが種類別(半額個体/3割引き個体)',
  battleSrc.includes("log(`${e.discountTier === '50' ? '半額' : '３割引き'}個体だった"));
check('捕獲で★5確定は変わらない(rollFloor(5))',
  /e\.isDiscountSticker\s*\n?\s*\? rollFloor\(5\)/.test(battleSrc));
check('鮮度が2.5倍速で悪くなるのは変わらない',
  /if \(e\.isDiscountSticker\) captured\.freshnessDecayMult = 2\.5/.test(battleSrc));
check('3割引きの旧ログ文面が残っている箇所は無い(種類別に置き換え済み)',
  !battleSrc.includes("log('３割引き！ 経験値3000％！')"));

// ---------- CSS ----------
console.log('--- CSS ---');
check('シールの色はCanvasで指定し、CSSに直書きしない', !styleSrc.includes('#ffe14d') && !styleSrc.includes('discount-sticker'));

// ---------- チェーン ----------
console.log('--- チェーン ---');
check('npm test のチェーンに新しいテストが追加されている', packageJson.includes('test/test_discount_sticker.js'));

if (failed > 0) { console.error(`\n値引きシールのテスト: ${failed}件の失敗`); process.exit(1); }
console.log('\n値引きシールのテスト: all passed');
