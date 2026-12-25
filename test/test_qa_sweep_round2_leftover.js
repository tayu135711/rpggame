/**
 * test/test_qa_sweep_round2_leftover.js — 全体バグ検査・第2周 R2-2 の残り物の検証 (2026/12/03 追加)
 * 第1周Bが「自分の変更が原因でないことを対照実験で確認」と報告したチェーン外テストの
 * 失敗3+1件の原因特定と、第1周Cの残り(ガチャのボタン残り)の検証をまとめる。
 * 実行方法: node test/test_qa_sweep_round2_leftover.js (jsdom が必要。test_party_nutrition_bonus.js と
 * 同じ起動方法で実際のゲームのスクリプトを全部読み込む)
 *
 * 検証する内容:
 *  (a) 旧セーブの魚の傷み ageMs===0 の厳密チェック → loadGame 自身の実行時間ぶん進むため
 *      <5000ms で見る(原因は save.ts:1033/1041 の fishLastTickAt=loadNow → updateFishUI→tickFish)。
 *  (b) 消費期限切れの魚を食べても胃袋は回復しない(0)が仕様(バグ修正の弾で決定)。
 *  (c) FRESHNESS_TABLE は65種(板チョコが dq で追加)。テストの期待64種が古かった。
 *  (d) 編成ボーナスの配線は battle-commands.ts に7箇所(鮮度と同じ数)。6箇所目は必殺技の追撃
 *      (第1周QAの正当な追加)、7箇所目はこんらん中の味方の攻撃(R2-2で追加)。
 *      こんらん攻撃に編成ボーナスが実際に乗ることを実ダメージでも確かめる。
 *  (e) ガチャ削除(2026/12/06): ガチャモーダルが無く、栄養装備はダイヤショップの
 *      直接購入(確認→ダイヤ20減算→星4・栄養の余韻つき装備)で買えることの確認。
 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');

const repoRoot = path.join(__dirname, '..');
const htmlContent = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');

// src/main.ts から legacyScripts の一覧を抽出 (コメントを除去)
const mainTs = fs.readFileSync(path.join(repoRoot, 'src/main.ts'), 'utf8');
const scriptListMatch = mainTs.match(/const legacyScripts = \[([\s\S]*?)\];/);
if (!scriptListMatch) {
  console.error('legacyScripts not found in src/main.ts');
  process.exit(1);
}

const cleanedListStr = scriptListMatch[1].replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
const legacyScripts = cleanedListStr
  .split(',')
  .map(s => s.trim().replace(/['"]/g, ''))
  .filter(Boolean);

console.log(`Testing boot sequence for ${legacyScripts.length} legacy scripts in jsdom...\n`);

const dom = new JSDOM(htmlContent, {
  url: 'http://localhost:5173/',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
});

const { window } = dom;

// ブラウザ環境モック
window.requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 16); // 2026/12/16 追随: rAFは時刻引数を渡す
window.cancelAnimationFrame = (id) => clearTimeout(id);
window.performance = performance;

// matchMedia モック
window.matchMedia = (query) => ({
  matches: false,
  media: query,
  onchange: null,
  addListener: () => {},
  removeListener: () => {},
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => false,
});

// AudioContext & HTMLMediaElement モック
const mockAudioParam = {
  value: 1,
  setValueAtTime: () => {},
  linearRampToValueAtTime: () => {},
  exponentialRampToValueAtTime: () => {},
};

window.AudioContext = class {
  constructor() { this.destination = {}; this.currentTime = 0; }
  createGain() { return { gain: mockAudioParam, connect: function () { return this; } }; }
  createOscillator() { return { start: () => {}, stop: () => {}, connect: function () { return this; }, frequency: mockAudioParam }; }
  createBuffer() { return { getChannelData: () => new Float32Array(1) }; }
  createBiquadFilter() { return { type: 'lowpass', frequency: mockAudioParam, connect: function () { return this; } }; }
  createBufferSource() { return { start: () => {}, stop: () => {}, connect: function () { return this; } }; }
};
window.webkitAudioContext = window.AudioContext;

window.HTMLMediaElement.prototype.play = () => Promise.resolve();
window.HTMLMediaElement.prototype.pause = () => {};
window.HTMLMediaElement.prototype.load = () => {};

// Image モック
window.Image = class {
  constructor() {
    this.src = '';
    setTimeout(() => { if (this.onload) this.onload(); }, 1);
  }
};

// Canvas 2D コンテキストの安全なスタブ
const originalGetContext = window.HTMLCanvasElement.prototype.getContext;
window.HTMLCanvasElement.prototype.getContext = function (type, ...args) {
  if (type === '2d') {
    return {
      fillRect: () => {},
      clearRect: () => {},
      strokeRect: () => {},
      getImageData: () => ({ data: new Uint8ClampedArray(4) }),
      putImageData: () => {},
      createImageData: () => [],
      setTransform: () => {},
      drawImage: () => {},
      save: () => {},
      fillText: () => {},
      restore: () => {},
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      closePath: () => {},
      stroke: () => {},
      fill: () => {},
      arc: () => {},
      measureText: () => ({ width: 10 }),
      transform: () => {},
      rect: () => {},
      clip: () => {},
    };
  }
  return null;
};

let loadedCount = 0;
let errors = [];

// jsdom内のエラーを捕捉
window.addEventListener('error', (event) => {
  errors.push({ script: 'window.onerror', error: event.error || event.message });
  console.error(`  [WINDOW ERROR] ${event.message}`);
});

for (const relPath of legacyScripts) {
  const fullPath = path.join(repoRoot, relPath);
  if (!fs.existsSync(fullPath)) {
    errors.push({ script: relPath, error: 'File does not exist' });
    console.error(`  [MISSING] ${relPath}`);
    continue;
  }

  const rawCode = fs.readFileSync(fullPath, 'utf8');
  let jsCode = rawCode;
  if (relPath.endsWith('.ts')) {
    try {
      jsCode = transformSync(fullPath, rawCode).code;
    } catch (e) {
      errors.push({ script: relPath, error: `Transpile error: ${e.message}` });
      console.error(`  [TRANSPILE FAIL] ${relPath}: ${e.message}`);
      continue;
    }
  }

  try {
    const scriptEl = window.document.createElement('script');
    scriptEl.textContent = jsCode;
    window.document.head.appendChild(scriptEl);

    // Three.js 読み込み直後に WebGLRenderer を安全なモックに差し替える
    if (relPath.includes('three.min.js') && window.THREE) {
      window.THREE.WebGLRenderer = function(opts) {
        return {
          domElement: (opts && opts.canvas) || window.document.createElement('canvas'),
          setSize: () => {},
          setPixelRatio: () => {},
          getPixelRatio: () => 1,
          setClearColor: () => {},
          getClearColor: () => new window.THREE.Color(0),
          getClearAlpha: () => 1,
          render: () => {},
          dispose: () => {},
          shadowMap: { enabled: false },
          outputEncoding: 3001,
          capabilities: { isWebGL2: false },
          getSize: (target) => {
            if (target) { target.x = 800; target.y = 600; return target; }
            return { width: 800, height: 600 };
          },
          getDrawingBufferSize: (target) => {
            if (target) { target.x = 800; target.y = 600; return target; }
            return { width: 800, height: 600 };
          },
          setRenderTarget: () => {},
          getRenderTarget: () => null,
          clear: () => {},
          getContext: () => ({}),
        };
      };
    }

    loadedCount++;
    
  } catch (err) {
    errors.push({ script: relPath, error: err });
    console.error(`  [RUNTIME ERROR] ${relPath}`);
    console.error(`    ${err.stack || err.message}`);
  }
}

(async () => {

const ev = (code) => window.eval(code);
const out = [];
function check(name, cond, extra) { out.push((cond? 'PASS ': 'FAIL ') + name + (extra? ' -> ' + extra: ''));}
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const fsx = (p) => fs.readFileSync(path.join(repoRoot, p), 'utf8');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// ======== (a) 旧セーブの魚: 10時間放置でも傷みは0から(数十msの誤差は許す) ========
ev(`
  fishStock.length = 0;
  fishStock.push({ name: 'アジ', ageMs: 0, cold: false });
  fishStock.push({ name: 'タイ', ageMs: 0, cold: false });
  fishStock.push({ name: 'マグロ', ageMs: 0, cold: true });
  syncFishCounts();
`);
// 2026/12/16 追随: ゲーム開始後はセーブ読み込み済みが前提(未読み込み保存は禁止)
ev('window.__kuutabiSaveStateLoaded = true');
ev('saveGame(false)');
const rawA = window.localStorage.getItem(ev('SAVE_KEY'));
const legacy = JSON.parse(rawA);
delete legacy.fishStock;
legacy.fishInventory = { 'アジ': 2, 'ブリ': 1 };
legacy.fishFoodCount = 3;
legacy.savedAt = Date.now() - 10 * 3600000; // 10時間放置
window.localStorage.setItem(ev('SAVE_KEY'), JSON.stringify(legacy));
ev('fishStock.length = 0; syncFishCounts();');
ev('loadGame(false)');
check('(a) 旧セーブ: 10時間放置でも魚の傷みは数十ms以内(0から。5000ms許容)',
  ev('fishStock.every(f => f.ageMs < 5000 && f.cold === false)'),
  ev('JSON.stringify(fishStock.map(f=>f.ageMs))'));
check('(a) 旧セーブ: 魚は傷んでいない(消費期限40分には程遠い)',
  ev('fishStock.every(f => getFishFreshnessStatus(f) === "FRESH")'));
check('(a) 旧セーブ: fishInventory の数だけ復元(アジ2+ブリ1)',
  ev('fishStock.length') === 3 && ev('fishInventory["アジ"]') === 2 && ev('fishInventory["ブリ"]') === 1);

// ======== (b) 消費期限切れの魚: 胃袋は回復しない(0)が仕様。罰は遅延発動 ========
ev(`
  fishStock.length = 0;
  fishStock.push({ name: 'アジ', ageMs: 50 * 60000, cold: false }); // 消費期限切れ(40分超)
  fishLastTickAt = Date.now();
  syncFishCounts();
  stamina = 0;
  pendingFoodPoisons.length = 0;
`);
ev('window.__r = Math.random; Math.random = () => 0;');
ev('requestEatFish("SPOILED")');
check('(b) 消費期限切れの魚: 確認ダイアログが出て、まだ食べていない',
  ev('confirmDialogOpen') === true && ev('fishFoodCount') === 1 && ev('stamina') === 0);
ev('document.getElementById("btn-generic-confirm-yes").click()');
check('(b) 消費期限切れの魚を食べた(必ず当たる設定): 食中毒がキューに積まれる',
  ev('pendingFoodPoisons.length') === 1 && ev('pendingFoodPoisons[0].severityKey') === 'SPOILED' && ev('pendingFoodPoisons[0].name') === 'アジ');
check('(b) 消費期限切れの魚を食べても胃袋は回復しない(仕様: SPOILEDの回復は0)。魚は消費される',
  ev('stamina') === 0 && ev('fishFoodCount') === 0);
ev('Math.random = window.__r;');
// 対照: 新鮮な魚は食べられるが胃袋は回復しない(2026/12/09 仕様変更。栄養は入る)
ev(`
  fishStock.length = 0;
  fishStock.push({ name: 'アジ', ageMs: 0, cold: false });
  fishLastTickAt = Date.now();
  syncFishCounts();
  stamina = 0;
`);
ev('requestEatFish("FRESH")');
check('(b) 対照: 新鮮な魚を食べても胃袋は回復せず、栄養が入る(食べる機能は生きている)',
  ev('stamina') === 0 && ev('fishFoodCount') === 0 && ev('nutrientBuffer.includes("protein")'));

// ======== (c) FRESHNESS_TABLE は102種(消費期限型52+賞味期限型50) ========
// 2026/12/14 更新(仲間化): 78→83。龍(賞味)+ゆでたまご・チーズケーキ・アボカド(消費)+クロワッサン(賞味)。ゴーレムは石で対象外。
// 2026/12/04 更新(eb): 65→68。寄生虫ビブリオ(賞味期限型)と腐った食べ物2種(消費期限型)が追加された。
// 2026/12/04 更新(103・104専用化): 68→74。市場の専用敵4種+宇宙ステーションの専用2種
// (消費期限型はシュークリームぼうずのみ、残り5種は賞味期限型)。
check('(c) FRESHNESS_TABLE は102種(消費期限型52+賞味期限型50)',
  ev('Object.values(FRESHNESS_TABLE).length') === 102
  && ev('Object.values(FRESHNESS_TABLE).filter(t => t.deadlineType === "use").length') === 52
  && ev('Object.values(FRESHNESS_TABLE).filter(t => t.deadlineType === "best").length') === 50);
check('(c) 65種目は dq で追加された板チョコ(賞味期限型)',
  ev('FRESHNESS_TABLE["板チョコ"] && FRESHNESS_TABLE["板チョコ"].deadlineType') === 'best');
check('(c) eb で追加された3種(寄生虫ビブリオ=賞味期限型 / 腐った食べ物2種=消費期限型)',
  ev('FRESHNESS_TABLE["寄生虫ビブリオ"] && FRESHNESS_TABLE["寄生虫ビブリオ"].deadlineType') === 'best'
  && ev('FRESHNESS_TABLE["くされおにぎり"] && FRESHNESS_TABLE["くされおにぎり"].deadlineType') === 'use'
  && ev('FRESHNESS_TABLE["くさりたまご"] && FRESHNESS_TABLE["くさりたまご"].deadlineType') === 'use');

// ======== (d) 編成ボーナスの配線: 鮮度と同じ数・同じ場所 ========
const formationCmd = fsx('js/battle-commands.ts').split('getPartyFormationBonusMult(').length - 1;
const freshnessCmd = fsx('js/battle-commands.ts').split('getFreshnessAtkMult(').length - 1;
const formationCoop = fsx('js/battle-coop.ts').split('getPartyFormationBonusMult(').length - 1;
const freshnessCoop = fsx('js/battle-coop.ts').split('getFreshnessAtkMult(').length - 1;
// 2026/12/08 変更(夜間監査): ★5王冠の追撃が再抽選方式になり、追撃の
// ダメージ式にも鮮度・編成ボーナスが対で入って 7→8 箇所になった
check('(d) battle-commands.ts: 編成ボーナス9箇所 = 鮮度9箇所(同じ場所・全攻撃全体化の通常攻撃含む)',
  formationCmd === 9 && formationCmd === freshnessCmd, `formation=${formationCmd} freshness=${freshnessCmd}`);
check('(d) battle-coop.ts: 編成ボーナス1箇所 = 鮮度1箇所',
  formationCoop === 1 && formationCoop === freshnessCoop, `formation=${formationCoop} freshness=${freshnessCoop}`);

// こんらん中の味方の攻撃に編成ボーナスが実ダメージで乗ること
ev(`
var __mkAlly2 = (name, atk) => ({ name, atk: atk || 10, hp: 50, maxHp: 50, mp: 5, maxMp: 5, level: 1,
  equips: { '頭': null, '服': null, '足': null }, typeRef: { name }, _iconUrl: 'x',
  atkBuffTurns: 0, atkDebuffTurns: 0 });
var __setParty2 = (names) => { party.length = 0; names.forEach(n => party.push(__mkAlly2(n))); };
TRAINER._iconUrl = 'x';
if (typeof nutrientBuffer !== 'undefined') nutrientBuffer.length = 0;
window.getFreshnessAtkMult = () => 1;
window.triggerAttackMotion = () => {};
window.showAllyModel = () => {};
window.showDamagePopup = () => {};
window.triggerHitReaction = () => {};
window.updateAllyHpList = () => {};
`);
ev('__setParty2(["カニマン", "いちごスライム"]);');
check('(d) 準備: 2栄養の編成でボーナス+4%が確定する', near(ev('beginPartyFormationBonus()'), 0.04));
ev('window.__r2 = Math.random; Math.random = () => 0;');
ev('battleState = { enemies: [] };');
// 攻撃する側: atk 1000。受ける側: hp 5000。Math.random=0 なので被害者は allies[0]
const victimHpOff = await (async () => {
  ev('var __f = { name: "テスト", atk: 1000, hp: 50, maxHp: 50, mp: 5, maxMp: 5, element: "light", typeRef: { name: "テスト" }, atkBuffTurns: 0, atkDebuffTurns: 0 };');
  ev('var __v = { name: "被害者", atk: 10, hp: 5000, maxHp: 5000, mp: 5, maxMp: 5, typeRef: { name: "被害者" } };');
  ev('window.getAllFighters = () => [__v, __f];');
  ev('endPartyFormationBonus();');
  await ev('executeConfusedAllyAttack(__f)');
  return ev('__v.hp');
})();
check('(d) こんらん攻撃: ボーナス無しなら atk 1000 がそのまま通る', victimHpOff === 4000, 'victimHp=' + victimHpOff);
const victimHpOn = await (async () => {
  ev('__v.hp = 5000;');
  ev('beginPartyFormationBonus();');
  await ev('executeConfusedAllyAttack(__f)');
  return ev('__v.hp');
})();
check('(d) こんらん攻撃: ボーナス+4%が乗り 1040 ダメージになる(5000→3960)', victimHpOn === 3960, 'victimHp=' + victimHpOn);
ev('Math.random = window.__r2;');
ev('endPartyFormationBonus();');

// ======== (e) ガチャ削除: 栄養装備はダイヤショップの直接購入で買える ========
check('(e) ガチャモーダルが存在しない', ev('document.getElementById("gacha-modal")') === null);
const equipBefore = ev('playerEquipInventory.length');
ev('diamonds = 50;');
// 2026/12/09 段階分け: 星4栄養装備はステージ10以降。まず未解禁では買えないことを確認する
ev('renderDiamondShopList();');
check('(e) 栄養装備: ステージ10前は購入ボタンが無く「ステージ10で買えるよ」表示',
  ev('document.getElementById("btn-buy-nutrition-equip-head")') === null
  && ev('document.getElementById("diamond-shop-list") ? document.getElementById("diamond-shop-list").textContent.includes("ステージ10で買えるよ") : document.body.textContent.includes("ステージ10で買えるよ")') === true);
ev('openedChestIds.add("stage-cleared:9");');
// 2026/12/25修正(周AZ): 購入はダイヤショップが開いている間だけ成立する。
// 実フローと同じく店を開いた状態にしてから買う。
ev('document.getElementById("diamond-shop-screen").style.display = "block";');
ev('renderDiamondShopList();');
ev('document.getElementById("btn-buy-nutrition-equip-head").click()');
check('(e) 栄養装備: 確認ダイアログが出る', ev('confirmDialogOpen') === true);
ev('document.getElementById("btn-generic-confirm-yes").click()');
check('(e) 栄養装備: ダイヤが20減り、装備が1つ増える',
  ev('diamonds') === 30 && ev('playerEquipInventory.length') === equipBefore + 1,
  'diamonds=' + ev('diamonds') + ' equips=' + ev('playerEquipInventory.length'));
check('(e) 栄養装備: 星4・栄養の余韻つき・頭の装備が手に入る',
  ev('playerEquipInventory[playerEquipInventory.length - 1].rarity') === 4
  && ev('playerEquipInventory[playerEquipInventory.length - 1].specialEffect') === 'nutritionEcho'
  && ev('playerEquipInventory[playerEquipInventory.length - 1].part') === '頭');
ev('diamonds = 10;');
ev('renderDiamondShopList();');
ev('document.getElementById("btn-buy-nutrition-equip-feet").click()');
ev('document.getElementById("btn-generic-confirm-yes").click()');
check('(e) 栄養装備: ダイヤが足りなければ買えない',
  ev('diamonds') === 10 && ev('playerEquipInventory.length') === equipBefore + 1,
  'diamonds=' + ev('diamonds') + ' equips=' + ev('playerEquipInventory.length'));

out.forEach(line => console.log(' [' + line.slice(0, 4) + '] ' + line.slice(5)));
const failed = out.filter(x => x.startsWith('FAIL')).length;
console.log(`\n第2周R2-2のテスト: ${out.length - failed}件 合格 / ${failed}件 不合格`);
if (errors.length) { console.log('LOAD ERRORS:', errors.map(e => e.script + ': ' + (e.error.message || e.error)));}
process.exit(failed > 0 || errors.length > 0? 1: 0);

})().catch(e => { console.error('TEST CRASH', e && e.stack || e); process.exit(2);});
