/**
 * test/test_party_nutrition_bonus.js — 「編成ボーナス」(編成時の栄養ボーナス) の確認 (2026/12/03 追加)
 * 実行方法: node test/test_party_nutrition_bonus.js   (jsdom が必要。test_nutrition_learning.js と同じ
 * 起動方法で実際のゲームのスクリプトを全部読み込み、編成の栄養の種類数によるボーナス計算・
 * 編成画面の表示・戦闘への適用・対戦に適用されないことを確かめる)
 *
 * ※ 3D描画そのもの(見た目)は、ここでは確かめられない。確かめるのは
 *    「計算が正しいか」「表示用の文字列が正しく作られるか」「ダメージに実際に乗るか」まで。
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

// ======== 準備: 編成を差し替えるための道具 ========
ev(`
var __mkAlly = (name, atk) => ({ name, atk: atk || 10, hp: 50, maxHp: 50, mp: 5, maxMp: 5, level: 1,
  equips: { '頭': null, '服': null, '足': null }, typeRef: { name }, _iconUrl: 'x',
  atkBuffTurns: 0, atkDebuffTurns: 0 });
var __setParty = (names) => { party.length = 0; names.forEach(n => party.push(__mkAlly(n))); };
TRAINER._iconUrl = 'x';
if (typeof nutrientBuffer !== 'undefined') nutrientBuffer.length = 0;
`);

// ======== 1. ボーナス計算: 種類数ごとの率 ========
ev('__setParty([]);');
check('計算: 主人公だけ(栄養1種類)なら 0', ev('getPartyFormationBonusRate()') === 0);
check('計算: 主人公の栄養は既存の割り当て通り 炭水化物',
  ev('getPartyFormationBonusInfo().entries[0].nutrient') === 'carb'
  && ev('getPartyFormationBonusInfo().entries[0].memberName') === 'あなた');
ev('__setParty(["カニマン"]);');
check('計算: 2種類(炭水化物+タンパク質)で +2%',
  near(ev('getPartyFormationBonusRate()'), 0.02) && ev('getPartyFormationBonusInfo().distinctCount') === 2);
ev('__setParty(["カニマン", "ハンバーグ小僧"]);');
check('計算: 同じ栄養の仲間を重ねても種類は増えず +2% のまま',
  near(ev('getPartyFormationBonusRate()'), 0.02) && ev('getPartyFormationBonusInfo().distinctCount') === 2);
ev('__setParty(["カニマン", "いちごスライム"]);');
check('計算: 3種類で +4%',
  near(ev('getPartyFormationBonusRate()'), 0.04) && ev('getPartyFormationBonusInfo().distinctCount') === 3);
ev('__setParty(["カニマン", "いちごスライム", "ケガ二マン"]);');
check('計算: 4種類で +6%',
  near(ev('getPartyFormationBonusRate()'), 0.06) && ev('getPartyFormationBonusInfo().distinctCount') === 4);
ev('__setParty(["カニマン", "いちごスライム", "ケガ二マン", "チョコドロップ"]);');
check('計算: 5種類でも上限 +6% を超えない',
  near(ev('getPartyFormationBonusRate()'), 0.06) && ev('PARTY_FORMATION_BONUS_MAX') === 0.06);
check('計算: ボーナスは負にならない(下げる調整なし)',
  ev('getPartyFormationBonusRate()') >= 0 && ev('getPartyFormationBonusInfo().rate') >= 0);
check('計算: 連携ボーナス(胃袋)とは別物 — 胃袋が空でも編成ボーナスは付き、胃袋側は 0 のまま',
  near(ev('getPartyFormationBonusRate()'), 0.06) && ev('getNutritionBalanceBonusRate([])') === 0);

// ======== 2. 編成画面の表示 ========
ev('__setParty(["カニマン", "いちごスライム", "ケガ二マン"]);');
const trayBonus = ev('renderDenpaPartyTray()');
check('編成画面: トレイに「編成ボーナス +6%」と種類数が出る',
  typeof trayBonus === 'string' && trayBonus.includes('編成ボーナス +6%') && trayBonus.includes('栄養4種類'),
  typeof trayBonus === 'string' ? trayBonus.replace(/<[^>]+>/g, ' ').slice(0, 160) : String(trayBonus));
check('編成画面: 顔ぶれ(栄養の名前)が並ぶ',
  trayBonus.includes('たんぱく質') && trayBonus.includes('ビタミン') && trayBonus.includes('ミネラル') && trayBonus.includes('炭水化物'));
ev('__setParty([]);');
const trayNone = ev('renderDenpaPartyTray()');
check('編成画面: ボーナスが無いときは、付く条件の案内が出る(数値付き表示は出ない)',
  typeof trayNone === 'string' && trayNone.includes('違う栄養の仲間を入れると') && !trayNone.includes('編成ボーナス +'));
check('編成画面: 表示は island-dex.ts が getPartyFormationBonusInfo を読んで作っている',
  fsx('js/island-dex.ts').includes('getPartyFormationBonusInfo'));

// ======== 3. 戦闘への適用 ========
ev('__setParty(["カニマン", "いちごスライム"]); endPartyFormationBonus();');
check('戦闘: 戦闘の外では倍率は 1(編成が多様でも勝手には付かない)',
  ev('getPartyFormationBonusMult(TRAINER)') === 1 && ev('getActivePartyFormationBonusRate()') === 0);
check('戦闘: 開始で確定し、倍率が 1.04 になる',
  near(ev('beginPartyFormationBonus()'), 0.04) && near(ev('getPartyFormationBonusMult(TRAINER)'), 1.04));
const headerOn = ev('updateBattleHeader(); document.getElementById("battle-top-bonus").innerHTML');
check('戦闘: ヘッダーに「編成ボーナス +4%」のチップが出る',
  typeof headerOn === 'string' && headerOn.includes('編成ボーナス +4%'), String(headerOn).slice(0, 160));
ev(`
window.checkFreshnessImpairment = () => null;
window.getFreshnessAtkMult = () => 1;
fighterCritChance = () => 0;
var __origRandom = Math.random; Math.random = () => 0;
var __coopFighter = { name: 'テスト', atk: 1000, hp: 50, maxHp: 50, mp: 5, maxMp: 5, element: 'light', typeRef: { name: 'テスト' }, atkBuffTurns: 0, atkDebuffTurns: 0 };
var __coopTarget = { hp: 100000, maxHp: 100000, type: { name: 'テスト敵', element: 'light' }, defBuffTurns: 0 };
`);
const dmgOff = ev('endPartyFormationBonus(); coopPlanDamage([__coopFighter], __coopTarget, "light", 1.0).rows[0].dmg');
const dmgOn = ev('beginPartyFormationBonus(); coopPlanDamage([__coopFighter], __coopTarget, "light", 1.0).rows[0].dmg');
ev('Math.random = __origRandom;');
check('戦闘: 連携攻撃の実ダメージに +4% が乗る(鮮度と同じ並びの別枠。上限2.50とは別計算)',
  dmgOn > dmgOff && near(dmgOn / dmgOff, 1.04, 0.01), `${dmgOff} -> ${dmgOn}`);
ev('endPartyFormationBonus();');
const headerOff = ev('updateBattleHeader(); document.getElementById("battle-top-bonus").innerHTML');
check('戦闘: 終了でボーナスが手放され、ヘッダーのチップも消える',
  ev('getPartyFormationBonusMult(TRAINER)') === 1 && typeof headerOff === 'string' && !headerOff.includes('編成ボーナス'));
// 2026/12/03 修正(第2周QA・R2-2): 5→7。6箇所目は必殺技の追撃(doubleStrike)で
// 第1周QAが追加した正当な配線。7箇所目はこんらん中の味方の攻撃で、party.ts の仕様
// 「鮮度倍率と同じ並びで、味方のダメージ式に掛ける」に沿って R2-2 で追加した。
// (鮮度はもとから7箇所。テストは「鮮度と同じ数」も同時に assert する)
// 2026/12/08 修正(夜間監査): 7→8。8箇所目は★5王冠の追撃で、本撃と同じ式で
// 引き直すようになったため鮮度と対で増えた正当な配線。
check('戦闘: ダメージ式への配線は battle-commands.ts に9箇所、battle-coop.ts に1箇所(鮮度と同じ場所・同じ数・全攻撃全体化含む)',
  fsx('js/battle-commands.ts').split('getPartyFormationBonusMult(').length - 1 === 9
  && fsx('js/battle-commands.ts').split('getPartyFormationBonusMult(').length - 1 === fsx('js/battle-commands.ts').split('getFreshnessAtkMult(').length - 1
  && fsx('js/battle-coop.ts').split('getPartyFormationBonusMult(').length - 1 === 1
  && fsx('js/battle-coop.ts').split('getPartyFormationBonusMult(').length - 1 === fsx('js/battle-coop.ts').split('getFreshnessAtkMult(').length - 1);
check('戦闘: 開始・終了のフックは通常戦闘の actuallyStartBattle / endBattle にある',
  fsx('js/battle-ui.ts').includes('beginPartyFormationBonus') && fsx('js/battle-ui.ts').includes('endPartyFormationBonus'));

// ======== 4. 対戦(PvP)に適用されないこと ========
check('対戦: pvp-battle.ts / online-room.ts は編成ボーナスを一切参照しない',
  !fsx('js/pvp-battle.ts').includes('PartyFormation') && !fsx('js/online-room.ts').includes('PartyFormation'));
check('対戦: 対戦の開始経路は beginPartyFormationBonus を呼ばない(通常戦闘専用のフック)',
  !fsx('js/pvp-battle.ts').includes('beginPartyFormationBonus')
  && ev('getActivePartyFormationBonusRate()') === 0);

// ======== 5. セーブ形式は変えていないこと ========
check('セーブ: save.ts は編成ボーナスを保存していない(編成から都度計算する)',
  !fsx('js/save.ts').includes('PartyFormation'));
ev('__setParty(["カニマン", "いちごスライム"]); saveGame(false);');
const savedRaw = window.localStorage.getItem(ev('SAVE_KEY')) || '';
check('セーブ: セーブデータに編成ボーナスの項目は入っていない',
  !/formation/i.test(savedRaw));
ev('loadGame(false);');
check('セーブ: ロード後も編成から再計算される(+4%)',
  near(ev('getPartyFormationBonusRate()'), 0.04));

out.forEach(line => console.log(' [' + line.slice(0, 4) + '] ' + line.slice(5)));
const failed = out.filter(x => x.startsWith('FAIL')).length;
console.log(`\n編成ボーナスのテスト: ${out.length - failed}件 合格 / ${failed}件 不合格`);
if (errors.length) { console.log('LOAD ERRORS:', errors.map(e => e.script + ': ' + (e.error.message || e.error)));}
process.exit(failed > 0 || errors.length > 0? 1: 0);

})().catch(e => { console.error('TEST CRASH', e && e.stack || e); process.exit(2);});
