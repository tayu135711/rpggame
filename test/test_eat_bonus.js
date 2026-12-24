/**
 * test/test_eat_bonus.js — 仲間を食べたときの、主人公の永続強化の確認 (2026/10/15 追加)
 * 実行方法: node test/test_eat_bonus.js   (jsdom が必要。test_coop_attack.js と同じ起動方法)
 * 食材カテゴリ → 強くなる先(肉=こうげき・魚介=HP・果物=すばやさ・乳製品/菓子=MP)、
 * レベルで上昇量が増えること、上限、セーブ/ロード、レベルアップでMPが消えないこと、
 * すばやさが戦闘の行動順に効くこと、パーティ画面の表示、実際に「食べる」操作との結合を確かめる。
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
function check(name, cond, extra) { out.push((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  -> ' + extra : '')); }

// ======== 1. 食材カテゴリ → 強くなる先 ========
const stat = (name) => ev(`getEatStatOfFighter({ name: ${JSON.stringify(name)}, typeRef: { name: ${JSON.stringify(name)} } })`);
check('肉(ハンバーグ小僧)=こうげき', stat('ハンバーグ小僧') === 'atk');
check('魚介(カニマン)=HP', stat('カニマン') === 'hp');
check('果物(いちごスライム)=すばやさ', stat('いちごスライム') === 'spd');
check('乳製品・菓子(大福おばけ)=MP', stat('大福おばけ') === 'mp');
check('カテゴリ未登録(あんぱん地蔵・マロンライダー)は対象外(後で決める)', stat('あんぱん地蔵') === null && stat('マロンライダー') === null);
check('登録外の名前(桜餅)も対象外', stat('桜餅') === null);

// ======== 2. 上昇量(レベルで1.0〜1.5倍) ========
const fresh = () => ev('restoreEatenBonus({}); TRAINER.atk = 9; TRAINER.maxHp = 50; TRAINER.hp = 50; TRAINER.maxMp = 30; TRAINER.mp = 30;');
const eat = (name, level) => JSON.parse(ev(`JSON.stringify(grantEatenStatBonus({ name: ${JSON.stringify(name)}, level: ${level}, typeRef: { name: ${JSON.stringify(name)} } }))`));
fresh();
let r = eat('ハンバーグ小僧', 1);
check('Lv.1の肉: こうげき+1(主人公のATK 9→10)', r.stat === 'atk' && r.gain === 1 && ev('TRAINER.atk') === 10 && ev('eatenBonus.atk') === 1);
fresh();
r = eat('ハンバーグ小僧', 30);
check('Lv.30の肉: こうげき+2(1.5倍を四捨五入)', r.gain === 2 && ev('TRAINER.atk') === 11);
fresh();
r = eat('カニマン', 1);
check('Lv.1の魚介: HP+3(最大HPと現在HPの両方に足す)', r.stat === 'hp' && r.gain === 3 && ev('TRAINER.maxHp') === 53 && ev('TRAINER.hp') === 53);
fresh();
r = eat('カニマン', 30);
check('Lv.30の魚介: HP+5', r.gain === 5 && ev('TRAINER.maxHp') === 55);
fresh();
r = eat('いちごスライム', 1);
check('果物: すばやさ+1(主人公の数値は書き換えず、eatenBonus.spdに積む)', r.stat === 'spd' && r.gain === 1 && ev('eatenBonus.spd') === 1 && ev('TRAINER.atk') === 9);
fresh();
r = eat('大福おばけ', 1);
check('乳製品・菓子: MP+2(最大MPと現在MPの両方)', r.stat === 'mp' && r.gain === 2 && ev('TRAINER.maxMp') === 32 && ev('TRAINER.mp') === 32);
fresh();
const lvGain = (lv) => { fresh(); return eat('ハンバーグ小僧', lv).gain; };
check('レベルが上がるほど上昇量は減らない(Lv.1→10→20→30→99)', lvGain(1) <= lvGain(10) && lvGain(10) <= lvGain(20) && lvGain(20) <= lvGain(30) && lvGain(30) === lvGain(99), [1, 10, 20, 30, 99].map(lvGain).join(','));
fresh();
r = JSON.parse(ev('JSON.stringify(grantEatenStatBonus({ name: "あんぱん地蔵", level: 30, typeRef: { name: "あんぱん地蔵" } }))'));
check('対象外の仲間(あんぱん地蔵)を食べても、何も強くならない', r === null && ev('TRAINER.atk') === 9 && ev('JSON.stringify(eatenBonus)') === '{"atk":0,"hp":0,"spd":0,"mp":0}');

// ======== 3. 上限 ========
fresh();
let lastGain = -1;
for (let i = 0; i < 40; i++) lastGain = eat('ハンバーグ小僧', 1).gain;
check('こうげきは上限(+15)で止まり、主人公のATKもちょうど+15', ev('eatenBonus.atk') === 15 && ev('TRAINER.atk') === 9 + 15 && lastGain === 0, `bonus=${ev('eatenBonus.atk')} atk=${ev('TRAINER.atk')}`);
fresh();
for (let i = 0; i < 30; i++) eat('ハンバーグ小僧', 30);
check('上限の手前では上昇量が切り詰められ、上限を超えない(Lv.30で何度食べても+15)', ev('eatenBonus.atk') === 15 && ev('TRAINER.atk') === 24);
fresh();
for (let i = 0; i < 40; i++) { eat('カニマン', 30); eat('いちごスライム', 30); eat('大福おばけ', 30); }
check('HP・すばやさ・MPもそれぞれの上限(+45/+10/+30)で止まる', ev('eatenBonus.hp') === 45 && ev('eatenBonus.spd') === 10 && ev('eatenBonus.mp') === 30 && ev('TRAINER.maxHp') === 95 && ev('TRAINER.maxMp') === 60);
check('上限に達したときの一言(これいじょう のびない)', ev('getEatenBonusToastNote({ stat: "atk", gain: 0 })').includes('のびない'));
check('上昇したときの一言(+◯・たべたぶん)', ev('getEatenBonusToastNote({ stat: "atk", gain: 1 })').includes('+1') && ev('getEatenBonusToastNote({ stat: "atk", gain: 1 })').includes('たべたぶん'));
check('対象外のときは一言を出さない', ev('getEatenBonusToastNote(null)') === '');

// ======== 4. セーブ/ロード ========
// 2026/12/16 追随: ゲーム開始後はセーブ読み込み済みが前提(未読み込み保存は禁止)
ev('window.__kuutabiSaveStateLoaded = true');
fresh();
eat('ハンバーグ小僧', 1); eat('カニマン', 1); eat('いちごスライム', 1); eat('大福おばけ', 1);
ev('saveGame(false)');
const saved = JSON.parse(window.localStorage.getItem(ev('SAVE_KEY')));
check('セーブに「たべたぶん」が入る', JSON.stringify(saved.eatenBonus) === JSON.stringify({ atk: 1, hp: 3, spd: 1, mp: 2 }), JSON.stringify(saved.eatenBonus));
check('主人公の数値そのもの(ATK・最大HP・最大MP)もセーブされている', saved.trainer.atk === 10 && saved.trainer.maxHp === 53);
ev('restoreEatenBonus({}); TRAINER.atk = 9; TRAINER.maxHp = 50; TRAINER.hp = 50;');
ev('loadGame(false)');
check('ロードで「たべたぶん」と主人公の数値が元どおりになる', ev('JSON.stringify(eatenBonus)') === '{"atk":1,"hp":3,"spd":1,"mp":2}' && ev('TRAINER.atk') === 10 && ev('TRAINER.maxHp') === 53);
saved.eatenBonus = { atk: 999, hp: -5, spd: 'あ', mp: 2.7, unknown: 1 };
window.localStorage.setItem(ev('SAVE_KEY'), JSON.stringify(saved));
ev('loadGame(false)');
check('壊れた値は直す(上限超え→上限、マイナス・文字→0、小数→切り捨て、知らない項目は無視)', ev('JSON.stringify(eatenBonus)') === '{"atk":15,"hp":0,"spd":0,"mp":2}', ev('JSON.stringify(eatenBonus)'));
delete saved.eatenBonus;
window.localStorage.setItem(ev('SAVE_KEY'), JSON.stringify(saved));
ev('loadGame(false)');
check('旧セーブ(項目なし)は、0から始まる', ev('JSON.stringify(eatenBonus)') === '{"atk":0,"hp":0,"spd":0,"mp":0}');

// ======== 5. レベルアップでMPの強化が消えない / すばやさが行動順に効く ========
fresh();
for (let i = 0; i < 5; i++) eat('大福おばけ', 1);
const mpBonus = ev('eatenBonus.mp');
ev('TRAINER.level = 1; TRAINER.exp = 0; TRAINER.maxMp = mpMaxForLevel(1) + eatenBonus.mp; TRAINER.mp = TRAINER.maxMp;');
ev('gainExp(TRAINER, 1000000)');
const lvAfter = ev('TRAINER.level');
check('レベルアップ後の最大MP = そのレベルの最大MP + 食べて増えたMP(強化が消えない)', lvAfter > 1 && ev('TRAINER.maxMp') === ev(`mpMaxForLevel(${lvAfter})`) + mpBonus, `Lv${lvAfter} maxMp=${ev('TRAINER.maxMp')} base=${ev(`mpMaxForLevel(${lvAfter})`)} bonus=${mpBonus}`);
check('仲間(主人公以外)のレベルアップにはMPの強化は乗らない', (() => {
  ev('var __ally = { name: "テスト", level: 1, exp: 0, hp: 20, maxHp: 20, atk: 5, mp: 30, maxMp: 30, typeRef: { name: "ハンバーグ小僧" } }; gainExp(__ally, 1000000);');
  return ev('__ally.maxMp') === ev('mpMaxForLevel(__ally.level)');
})(), `ally maxMp=${ev('__ally.maxMp')} Lv${ev('__ally.level')}`);
fresh();
const spdMin = (n) => { let m = 1e9; for (let i = 0; i < 200; i++) m = Math.min(m, ev('getSpeed({ isTrainer: true })')); return m; };
const base = spdMin();
for (let i = 0; i < 10; i++) eat('いちごスライム', 1);
const boosted = spdMin();
check('主人公のすばやさは、食べたぶん(+10)だけ行動順の計算で上がる', base >= 14 && base < 16 && boosted >= 24 && boosted < 26, `base=${base.toFixed(2)} boosted=${boosted.toFixed(2)}`);
check('仲間のすばやさは変わらない(主人公だけ)', ev('getSpeed({ atk: 10 })') < 17);

// ======== 6. パーティ画面の表示 ========
fresh();
// 2026/12/03(dv): getEatenBonusHtml は削除済み。eatenBonus の値を直接見る(表示はパーティ画面側で eatenBonus から作る)
check('何も食べていないときは、たべたぶんのボーナスが全部0', ev('eatenBonus.atk') === 0 && ev('eatenBonus.hp') === 0 && ev('eatenBonus.spd') === 0 && ev('eatenBonus.mp') === 0);
eat('ハンバーグ小僧', 1); eat('カニマン', 1);
check('食べたあとは「たべたぶん こうげき +1 / HP +3」で、すばやさは上がらない', ev('eatenBonus.atk') === 1 && ev('eatenBonus.hp') === 3 && ev('eatenBonus.spd') === 0, `atk=${ev('eatenBonus.atk')} hp=${ev('eatenBonus.hp')} spd=${ev('eatenBonus.spd')}`);

// ======== 7. 実際の「食べる」操作との結合(performEat) ========
fresh();
ev('nutrientBuffer.length = 0;');
const eatTry = (() => {
  try {
    ev(`
      var __toasts = [];
      var __origToast = window.showToast;
      window.showToast = showToast = function (msg) { __toasts.push(String(msg)); };
      box.length = 0;
      var __meat = { name: 'ハンバーグ小僧', level: 12, hp: 30, maxHp: 30, atk: 8, mp: 10, maxMp: 10, typeRef: { name: 'ハンバーグ小僧' } };
      box.push(__meat);
    `);
    ev('performEat(0)');
    return { ok: true };
  } catch (e) { return { ok: false, err: String(e && e.stack || e) }; }
})();
check('食べる操作が最後まで動く(エラーが出ない)', eatTry.ok, eatTry.err);
if (eatTry.ok) {
  check('新鮮な肉の仲間を食べると、主人公のこうげきが+1(Lv.12)・たんぱく質も入る', ev('TRAINER.atk') === 10 && ev('eatenBonus.atk') === 1 && ev('nutrientBuffer.join(",")') === 'protein', `atk=${ev('TRAINER.atk')} bonus=${ev('eatenBonus.atk')} nutrient=${ev('nutrientBuffer.join(",")')}`);
}

// ======== 8. 食べたときのHP回復と探索中のボックス ========
ev(`
  TRAINER.hp = 10; TRAINER.maxHp = 100; TRAINER._iconUrl = 'data:,trainer';
  var __allyFighter = { name: 'テスト仲間', hp: 20, maxHp: 100, isTrainer: false, _iconUrl: 'data:,ally' };
  party.length = 0;
  party.push(__allyFighter);
  box.length = 0;
  box.push({ name: 'ハンバーグ小僧', level: 1, hp: 30, maxHp: 30, atk: 8, typeRef: { name: 'ハンバーグ小僧' }, _iconUrl: 'data:,meat' });
`);
ev('performEat(0)');
check('仲間を食べると生存メンバーのHPが大きく回復(約50%)する', ev('TRAINER.hp') === 60 && ev('party[0].hp') === 70, `trainerHp=${ev('TRAINER.hp')} allyHp=${ev('party[0].hp')}`);

// 探索中のボックス画面表示と制限
ev(`
  renderPartyRoster({ locked: true });
`);
const openBoxBtnDisplay = ev('document.getElementById("btn-open-box").style.display');
const openBoxBtnText = ev('document.getElementById("btn-open-box").textContent');
check('探索中でもパーティ画面の「ボックス」ボタンが表示される', openBoxBtnDisplay !== 'none' && openBoxBtnText.includes('ボックス'));

ev('box.length = 0; box.push({ name: "テスト箱仲間", level: 1, hp: 30, maxHp: 30, atk: 8, typeRef: { name: "テスト箱仲間" }, _iconUrl: "data:,box" });');
ev('renderBoxRoster()');
const boxHtml = ev('document.getElementById("party-roster").innerHTML');
check('探索中のボックス画面では「探索中入替不可」と「たべる」が表示される', boxHtml.includes('探索中入替不可') && boxHtml.includes('たべる'));

// ======== 9. 鮮度の「良い側」(2026/11/04 追加): 新鮮ボーナス・食べる強さ・食べ頃 ========
// 鮮度の経過時間(ミリ秒)を指定して仲間を作る。パーティにもボックスにも入れない(=劣化は進まず、指定した値のまま)
const mk = (name, elapsedMin, level) => `({ name: ${JSON.stringify(name)}, level: ${level || 1}, hp: 30, maxHp: 30, atk: 8, typeRef: { name: ${JSON.stringify(name)} }, freshnessElapsedMs: ${elapsedMin} * MINUTE_MS, lastFreshnessTick: Date.now() })`;
const q = (name, min) => JSON.parse(ev(`JSON.stringify(getFreshnessQuality(${mk(name, min)}))`));
const atkMultOf = (name, min) => ev(`getFreshnessEffects(${mk(name, min)}).atkMult`);

let qa = q('ハンバーグ小僧', 0);
check('新鮮な仲間は こうげき+5%(新鮮ボーナス)・食べる力は満額', qa.phase === 'fresh' && qa.atkMult === 1.05 && qa.eatMult === 1 && atkMultOf('ハンバーグ小僧', 0) === 1.05, JSON.stringify(qa));
qa = q('ハンバーグ小僧', 41); // 消費期限型: 40分で「もうすぐ期限」
check('消費期限型の「もうすぐ期限」: 新鮮ボーナスは消え(等倍)、食べる力は85%(途中の変化がある)', qa.phase === 'aging' && qa.atkMult === 1 && qa.eatMult === 0.85 && atkMultOf('ハンバーグ小僧', 41) === 1, JSON.stringify(qa));
qa = q('ケガ二マン', 5 * 60 + 1); // 賞味期限型: 4時間で賞味期限切れ
check('賞味期限型の賞味期限切れ: こうげき-10%・食べる力は半分', qa.phase === 'stale' && qa.atkMult === 0.9 && qa.eatMult === 0.5, JSON.stringify(qa));
qa = q('ハンバーグ小僧', 100);
check('消費期限切れ: 強化も回復も無し(食べる力0)・食中毒の症状は従来どおり', qa.phase === 'spoiled' && qa.eatMult === 0 && ev(`getFreshnessEffects(${mk('ハンバーグ小僧', 100)}).turnFailChance`) > 0, JSON.stringify(qa));

// 追熟: ココナッツ大将軍だけ「まだ固い → 食べ頃 → 熟しすぎ → 賞味期限切れ」
const melon = (min) => q('ココナッツ大将軍', min);
check('ココナッツ大将軍: 捕まえた直後は「まだ固い」(食べる力7割・ボーナスなし)', melon(0).phase === 'unripe' && melon(0).eatMult === 0.7 && melon(0).atkMult === 1);
check('ココナッツ大将軍: 1時間半〜3時間半が「食べ頃」(こうげき+15%・食べる力1.5倍)', melon(120).phase === 'peak' && melon(120).atkMult === 1.15 && melon(120).eatMult === 1.5 && atkMultOf('ココナッツ大将軍', 120) === 1.15);
check('ココナッツ大将軍: 食べ頃を過ぎると「熟しすぎ」(新鮮ボーナスだけ・食べる力は満額止まり)', melon(225).phase === 'overripe' && melon(225).atkMult === 1.05 && melon(225).eatMult === 1);
check('ココナッツ大将軍: 4時間を過ぎれば賞味期限切れ(ここから下がる)', melon(241).phase === 'stale');
check('食べ頃はいちばん強い(待つ価値がある)', melon(120).eatMult > melon(0).eatMult && melon(120).atkMult > q('ハンバーグ小僧', 0).atkMult);
const noRipen = ['パイナップル鎧武者', 'いちごスライム', 'ぶどう妖精トリオ'].every(n => [0, 10, 30, 50].every(m => ['fresh', 'aging', 'spoiled'].includes(q(n, m).phase)));
check('追熟しない果物(パイナップル・いちご・ぶどう)は食べ頃が無く、新鮮なときが最高', noRipen);

// 食べたときの永続強化の量(最低でも+1。魚介のHPは基本+3)
const gainOf = (name, min, lv) => { ev('restoreEatenBonus({}); TRAINER.maxHp = 50; TRAINER.hp = 50; TRAINER.maxMp = 30; TRAINER.mp = 30;'); return JSON.parse(ev(`JSON.stringify(grantEatenStatBonus(${mk(name, min, lv)}))`)).gain; };
check('魚介(ケガ二マン)のHP強化: 新鮮=+3 / 賞味期限切れ=+2(減る)', gainOf('ケガ二マン', 0) === 3 && gainOf('ケガ二マン', 5 * 60 + 1) === 2, `${gainOf('ケガ二マン', 0)} / ${gainOf('ケガ二マン', 5 * 60 + 1)}`);
check('果物(ココナッツ大将軍)のすばやさ強化: まだ固い=+1 / 食べ頃=+2', gainOf('ココナッツ大将軍', 0) === 1 && gainOf('ココナッツ大将軍', 120) === 2, `${gainOf('ココナッツ大将軍', 0)} / ${gainOf('ココナッツ大将軍', 120)}`);
check('食べ頃を食べると胃袋の回復が+1おまけ(整数なので差はここで出す)', ev(`getEatStomachRestore(${mk('ココナッツ大将軍', 120)})`) === 2 && ev(`getEatStomachRestore(${mk('ココナッツ大将軍', 0)})`) === 1 && ev(`getEatStomachRestore(${mk('ハンバーグ小僧', 0)})`) === 1);

// 食べたときの全員HP回復の強さ(新鮮=50% / 食べ頃=75% / 賞味期限切れ=25%)
const healAfterEating = (name, min) => {
  ev(`
    TRAINER.hp = 10; TRAINER.maxHp = 100; TRAINER._iconUrl = 'data:,trainer';
    party.length = 0; box.length = 0;
    box.push(${mk(name, min)});
    box[0]._iconUrl = 'data:,x';
  `);
  ev('restoreEatenBonus({}); performEat(0)');
  return ev('TRAINER.hp');
};
const hpFresh = healAfterEating('ハンバーグ小僧', 0), hpPeak = healAfterEating('ココナッツ大将軍', 120), hpStale = healAfterEating('溶岩ステーキ王', 7 * 60 + 1); // 肉(賞味期限型)は最大HPが変わらないので、回復量だけを比べられる
check('食べたあとの全員HP回復: 新鮮=+50 / 食べ頃=+75 / 賞味期限切れ=+25', hpFresh === 60 && hpPeak === 85 && hpStale === 35, `fresh=${hpFresh} peak=${hpPeak} stale=${hpStale}`);

out.forEach(line => console.log('  [' + line.slice(0, 4) + '] ' + line.slice(5)));
const failed = out.filter(x => x.startsWith('FAIL')).length;
console.log(`\n食べた仲間による主人公の永続強化のテスト: ${out.length - failed}件 合格 / ${failed}件 不合格`);
if (errors.length) { console.log('LOAD ERRORS:', errors.map(e => e.script + ': ' + (e.error.message || e.error))); }
process.exit(failed > 0 || errors.length > 0 ? 1 : 0);

})().catch(e => { console.error('TEST CRASH', e && e.stack || e); process.exit(2); });
