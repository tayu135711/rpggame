/**
 * test/test_coop_attack.js — 栄養つき総攻撃「連携攻撃」の確認 (2026/10/14 追加)
 * 実行方法: node test/test_coop_attack.js   (jsdom が必要。test_boot_sequence.js と同じ起動方法で
 * 実際のゲームのスクリプトを全部読み込み、動きの計算・カメラ・栄養・セーブ・総攻撃への組み込みを確かめる)
 *
 * ※ 3D描画そのもの(見た目)は、ここでは確かめられない。確かめるのは
 *    「時間を渡したときの位置・カメラの計算が破綜していないか」「イベントが時刻どおりに起きるか」まで。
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
function check(name, cond, extra) { out.push((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  -> ' + extra : '')); }
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

// ======== 1. 動きの計算(純粋関数) ========
const E = 'ctx = { cx: 0.5, cz: -2.2, pullback: 0, i: 0, n: 4, baseX: -1.2, baseZ: 0.2, baseScale: 0.6 }';
ev(`var ${E};`);
ev('var __ctxFor = (i, n) => Object.assign({}, ctx, { i, n });');
check('連携攻撃の長さは7秒', ev('COOP_DURATION_MS') === 7000);
check('演出の前(t=0)は元の立ち位置・元の大きさ', (() => {
  const p = ev('computeCoopAllyPose(__ctxFor(0,4), 0)');
  return near(p.x, -1.2) && near(p.z, 0.2) && near(p.y, 0) && near(p.scale, 0.6);
})());
check('演出が終わった(t=7000)あとは元の立ち位置・元の大きさに戻る', [0, 1, 2, 3].every(i => {
  const p = ev(`computeCoopAllyPose(__ctxFor(${i},4), 7000)`);
  return near(p.x, -1.2) && near(p.z, 0.2) && near(p.y, 0) && near(p.scale, 0.6) && near(p.rotY, Math.PI);
}));
// 場面の境目で位置が飛ばない(前後1msの差が小さい)
const jumpOK = (() => {
  const bounds = [900, 2200, 5200, 6100, 6300];
  let worst = 0;
  for (const i of [0, 1, 2, 3]) for (const b of bounds) {
    const a = ev(`computeCoopAllyPose(__ctxFor(${i},4), ${b - 1})`);
    const c = ev(`computeCoopAllyPose(__ctxFor(${i},4), ${b})`);
    worst = Math.max(worst, Math.hypot(a.x - c.x, a.y - c.y, a.z - c.z));
  }
  return worst;
})();
check('場面の境目(0.9/2.2/5.2/6.1/6.3秒)で、味方の位置が飛ばない(1msで動く距離が小さい)', jumpOK < 0.05, 'worst=' + jumpOK.toFixed(4));
// 全時刻で有限の数値で、大きさがゼロ/負にならず、画面外へ飛ばない
const sane = (() => {
  let ok = true, maxAbs = 0, minScale = 9;
  for (let t = 0; t <= 7000; t += 20) for (const i of [0, 1, 2, 3]) {
    const p = ev(`computeCoopAllyPose(__ctxFor(${i},4), ${t})`);
    if (![p.x, p.y, p.z, p.rotY, p.scale].every(Number.isFinite)) ok = false;
    maxAbs = Math.max(maxAbs, Math.abs(p.x), Math.abs(p.z), Math.abs(p.y));
    minScale = Math.min(minScale, p.scale);
  }
  return { ok, maxAbs, minScale };
})();
check('味方の姿勢は全時刻で有限・大きさは正・範囲は常識的(±8以内)', sane.ok && sane.minScale > 0.3 && sane.maxAbs < 8, JSON.stringify(sane));
// 輪: 突撃のとき敵に近づく / それ以外は輪の半径
const ring = (() => {
  const cx = 0.5, cz = -2.2;
  const at = (t) => { const p = ev(`computeCoopAllyPose(__ctxFor(1,4), ${t})`); return Math.hypot(p.x - cx, p.z - cz); };
  const s = ev('coopStrikeStart(1,4)');
  return { fly: at(2200), dash: at(s + 520 * 0.45), after: at(s + 520), gather: at(6099) };
})();
check('輪の半径: 跳躍の終わりは約1.9、突撃の瞬間は約0.95まで近づき、突撃後は輪へ戻り、集結の終わりは頭上(約0.45)',
  near(ring.fly, 1.9, 0.05) && near(ring.dash, 0.95, 0.1) && near(ring.after, 1.9, 0.15) && near(ring.gather, 0.45, 0.08), JSON.stringify(ring));
check('空中: 跳躍の頂点と集結の終わりで、地面より高い位置に居る', (() => {
  const apex = ev('computeCoopAllyPose(__ctxFor(0,4), 1550)').y;
  const top = ev('computeCoopAllyPose(__ctxFor(0,4), 6099)').y;
  return apex > 1.4 && top > 2.5;
})());
// 突撃の順番と時刻
check('突撃は4人ぶんが2.4〜5.0秒に収まり、順番に並ぶ(間隔はおよそ等しい)', (() => {
  const s = [0, 1, 2, 3].map(i => ev(`coopStrikeStart(${i},4)`));
  const gaps = [s[1] - s[0], s[2] - s[1], s[3] - s[2]];
  return near(s[0], 2400, 1) && near(s[3] + 520, 5000, 1) && gaps.every(g => near(g, gaps[0], 1) && g > 400);
})(), JSON.stringify([0, 1, 2, 3].map(i => Math.round(ev(`coopStrikeStart(${i},4)`)))));
check('1人でも2人でも、突撃は演出の範囲(2.4〜5.0秒)に収まる', [1, 2, 3, 4].every(n => {
  const s0 = ev(`coopStrikeStart(0,${n})`), sl = ev(`coopStrikeStart(${n - 1},${n})`);
  return s0 >= 2400 - 1 && sl + 520 <= 5000 + 1;
}));
check('参加人数ごとの輪の角度: 1人は正面、2人以上はカメラ側の弧(±100°)に広がる', (() => {
  const a1 = ev('coopRingAngle(0,1)');
  const a4 = [0, 1, 2, 3].map(i => ev(`coopRingAngle(${i},4)`));
  return near(a1, 0) && near(a4[0], -100 * Math.PI / 180, 1e-6) && near(a4[3], 100 * Math.PI / 180, 1e-6) && a4.every((a, i, arr) => i === 0 || a > arr[i - 1]);
})());

// ======== 2. カメラの軌道 ========
const camSane = (() => {
  let ok = true, minZ = 99, maxY = -99, minY = 99, maxX = 0;
  for (let t = 0; t <= 7000; t += 20) {
    const c = ev(`computeCoopCamera({ cx: 0.5, cz: -2.2, pullback: 0 }, ${t})`);
    if (![c.px, c.py, c.pz, c.lx, c.ly, c.lz].every(Number.isFinite)) ok = false;
    minZ = Math.min(minZ, c.pz); minY = Math.min(minY, c.py); maxY = Math.max(maxY, c.py); maxX = Math.max(maxX, Math.abs(c.px - 0.5));
  }
  return { ok, minZ: +minZ.toFixed(2), minY: +minY.toFixed(2), maxY: +maxY.toFixed(2), maxX: +maxX.toFixed(2) };
})();
check('カメラは全時刻で有限の数値、常に敵より手前(カメラ側)・地面より上・横に出すぎない', camSane.ok && camSane.minZ > -2.2 + 2.5 && camSane.minY > 0.5 && camSane.maxY < 3.5 && camSane.maxX < 4, JSON.stringify(camSane));
check('カメラは場面の境目で飛ばない(1msの移動が小さい)', (() => {
  let worst = 0;
  for (const b of [900, 2200, 5200, 6100, 6300]) {
    const a = ev(`computeCoopCamera({ cx: 0.5, cz: -2.2, pullback: 0 }, ${b - 1})`);
    const c = ev(`computeCoopCamera({ cx: 0.5, cz: -2.2, pullback: 0 }, ${b})`);
    worst = Math.max(worst, Math.hypot(a.px - c.px, a.py - c.py, a.pz - c.pz), Math.hypot(a.lx - c.lx, a.ly - c.ly, a.lz - c.lz));
  }
  return worst < 0.05;
})());
check('カメラは乱舞で左(-)から右(+)へ回り込み、集結で真ん中へ戻る', (() => {
  const x = (t) => ev(`computeCoopCamera({ cx: 0, cz: 0, pullback: 0 }, ${t})`).px;
  return x(2300) < -1.5 && x(5100) > 1.5 && Math.abs(x(6000)) < 1.5;
})());
check('大きな敵(pullback)のときは、カメラが引く(敵から遠くなる)', (() => {
  const a = ev('computeCoopCamera({ cx: 0, cz: 0, pullback: 0 }, 3500)');
  const b = ev('computeCoopCamera({ cx: 0, cz: 0, pullback: 2 }, 3500)');
  return Math.hypot(b.px, b.pz) > Math.hypot(a.px, a.pz) + 1.5;
})());
check('集結のあいだカメラは見上げる: 見る先が頭上(高さ2.3付近)へ上がる', ev('computeCoopCamera({ cx: 0, cz: 0, pullback: 0 }, 6099)').ly > 2.2);

// ======== 3. 栄養(胃袋の中身) ========
ev('nutrientBuffer.length = 0;');
check('食べ物のジャンルから栄養が決まる: 肉・魚介=たんぱく質 / 果物=ビタミン / それ以外=炭水化物', (() => {
  const nutrientOf = (name) => ev(`getNutrientOfFighter({ name: ${JSON.stringify(name)}, typeRef: { name: ${JSON.stringify(name)} } })`);
  return nutrientOf('ニワトリ番長') === 'protein' && nutrientOf('まぐろ一太刀') === 'protein'
    && nutrientOf('いちごスライム') === 'vitamin' && nutrientOf('羊羹将軍') === 'carb' && nutrientOf('あんぱん地蔵') === 'carb';
})());
check('魚種ごとに栄養が増える: 青魚=たんぱく質 / 白身魚=ミネラル / 脂の多い魚=脂質', (() => {
  return ev('getNutrientOfFish("アジ")') === 'protein'
    && ev('getNutrientOfFish("タイ")') === 'mineral'
    && ev('getNutrientOfFish("ヒラメ")') === 'mineral'
    && ev('getNutrientOfFish("ブリ")') === 'fat'
    && ev('getNutrientOfFish("マグロ")') === 'fat';
})());
ev('addNutrient("carb"); addNutrient("protein");');
// 2026/10/15以降: 5栄養すべてに連携攻撃の属性がある(炭水化物=光)。いちばん新しい栄養が選ばれる
check('総攻撃を変える栄養は、いちばん新しいもの(たんぱく質)', ev('pickAllOutNutrient()') === 'protein');
ev('nutrientBuffer.length = 0; addNutrient("carb");');
check('炭水化物だけでも光の連携攻撃になる(carb)', ev('pickAllOutNutrient()') === 'carb');
ev('nutrientBuffer.length = 0; ["protein","carb","protein","vitamin","protein"].forEach(addNutrient);');
check('胃袋の中身は最大3つ。あふれたら古いものから消える', ev('nutrientBuffer.length') === 3 && ev('nutrientBuffer.join(",")') === 'protein,vitamin,protein');
check('栄養3枠が異なるとバランス良好になる', (() => {
  const a = ev('assessNutrition(["protein", "vitamin", "mineral"])');
  return a.state === 'balanced' && a.isBalanced && a.repeated.length === 0;
})());
check('栄養が3枠未満なら不足状態になる', ev('assessNutrition(["protein", "vitamin"]).state') === 'insufficient');
check('同じ栄養が続くと偏り状態になり、重複栄養を返す', (() => {
  const a = ev('assessNutrition(["protein", "protein", "vitamin"])');
  return a.state === 'biased' && a.repeated.join(',') === 'protein' && a.missing.includes('mineral');
})());
check('偏りから回復できる次の栄養を判定できる', (() => { const r = ev('assessNutrition(["protein", "protein", "vitamin"]).recoveryNutrients'); return r.includes('mineral') && r.includes('fat'); })());
check('バランス総攻撃は通常の連携攻撃と見分けられる', (() => {
  const source = fs.readFileSync(path.join(repoRoot, 'js/battle-coop.ts'), 'utf8');
  return /balanced \? 'バランス総攻撃！' : 'そうこうげき！'/.test(source)
    && /fx\.classList\.toggle\('balanced', balanced\)/.test(source);
})());
check('栄養カルテに3枠バランスのルールが表示される', /3枠すべて違うと バランス総攻撃！/.test(fs.readFileSync(path.join(repoRoot, 'js/stomach.ts'), 'utf8')));
check('栄養を使い切ると、その栄養が1つ減る(いちばん新しい同じ栄養から)', (() => {
  const ok = ev('consumeNutrient("protein")');
  return ok === true && ev('nutrientBuffer.join(",")') === 'protein,vitamin';
})());
check('持っていない栄養は使い切れない(false)', ev('consumeNutrient("mineral")') === false);
ev('nutrientBuffer.length = 0; addNutrient("protein");');
// 2026/11/19 変更: コマンドの総攻撃ボタンは常にふつうの総攻撃。属性バッジは出さず、特殊必殺技は胃袋パネルのボタンに出す
check('コマンドの総攻撃ボタンには栄養の属性バッジを出さない(ふつうの総攻撃のまま)', ev('document.getElementById("all-out-nutrient").style.display') === 'none');
check('胃袋パネルに「特殊必殺技」ボタンが出て、属性(炎)が書いてある', (() => {
  const b = window.document.getElementById('btn-nutrition-all-out');
  return !!b && b.textContent.includes('特殊必殺技') && b.textContent.includes('炎');
})());
ev('consumeNutrient("protein");');
check('栄養が無くなると「特殊必殺技」ボタンも消える', !window.document.getElementById('btn-nutrition-all-out'));

// ======== 4. 食べると栄養が入る(仲間・魚) ========
ev('nutrientBuffer.length = 0; pendingFoodPoisons.length = 0; stamina = 0;');
ev(`var __mk = (name, minutes) => ({ name, typeRef: { name }, hp: 10, maxHp: 10, mp: 1, maxMp: 1, freshnessElapsedMs: minutes * 60000, lastFreshnessTick: Date.now() });`);
ev('box.length = 0; party.length = 0; box.push(__mk("ニワトリ番長", 5)); performEat(0);');
check('新鮮な肉の仲間を食べると、たんぱく質が胃袋の中身に入る', ev('nutrientBuffer.join(",")') === 'protein');
ev('window.__r = Math.random; Math.random = () => 0;');   // 食中毒の抽選は必ず当たる設定
ev('nutrientBuffer.length = 0; stamina = 0; box.length = 0; box.push(__mk("ニワトリ番長", 400)); performEat(0);');
check('消費期限切れ(危険)を食べても、栄養は入らない(食中毒だけ)', ev('nutrientBuffer.length') === 0 && ev('pendingFoodPoisons.length') >= 1);
ev('Math.random = window.__r; pendingFoodPoisons.length = 0;');
ev('nutrientBuffer.length = 0; stamina = 0; box.length = 0; box.push(__mk("羊羹将軍", 8*60)); performEat(0);');
check('賞味期限切れ(安全)の羊羹を食べると、炭水化物が入る(光の「特殊必殺技」ボタンが出る)', ev('nutrientBuffer.join(",")') === 'carb' && (() => {
  const b = window.document.getElementById('btn-nutrition-all-out');
  return !!b && b.textContent.includes('光');
})());
ev('nutrientBuffer.length = 0; stamina = 0; fishStock.length = 0; fishStock.push({ name: "アジ", ageMs: 0, cold: false }); fishLastTickAt = Date.now(); syncFishCounts(); requestEatFish("FRESH");');
check('新鮮な魚を食べると、たんぱく質が入る。食べた時の表示に「連携攻撃」の一言が出る',
  ev('nutrientBuffer.join(",")') === 'protein' && /連携攻撃/.test(ev('document.getElementById("toast").innerHTML')), ev('document.getElementById("toast").innerHTML').slice(0, 100));
ev('nutrientBuffer.length = 0; stamina = 0; fishStock.length = 0; fishStock.push({ name: "アジ", ageMs: 50*60000, cold: false }); fishLastTickAt = Date.now(); syncFishCounts(); requestEatFish("SPOILED"); document.getElementById("btn-generic-confirm-yes").click();');
check('消費期限切れの魚を食べても、栄養は入らない', ev('nutrientBuffer.length') === 0);

// ======== 5. セーブ/ロード ========
// 2026/12/16 追随: ゲーム開始後はセーブ読み込み済みが前提(未読み込み保存は禁止)
ev('window.__kuutabiSaveStateLoaded = true');
ev('nutrientBuffer.length = 0; addNutrient("protein"); addNutrient("carb"); saveGame(false);');
const saved = JSON.parse(window.localStorage.getItem(ev('SAVE_KEY')));
check('セーブに胃袋の中身(栄養)が入る', JSON.stringify(saved.nutrientBuffer) === JSON.stringify(['protein', 'carb']), JSON.stringify(saved.nutrientBuffer));
ev('nutrientBuffer.length = 0;');
ev('loadGame(false)');
check('ロードで栄養が復元される', ev('nutrientBuffer.join(",")') === 'protein,carb');
saved.nutrientBuffer = ['protein', 'ばなな', 42, null, 'protein', 'carb', 'fat', 'vitamin'];
window.localStorage.setItem(ev('SAVE_KEY'), JSON.stringify(saved));
ev('loadGame(false)');
check('壊れた値・知らない名前は捨て、最大3つに収める', ev('nutrientBuffer.every(n => NUTRIENT_IDS.includes(n))') && ev('nutrientBuffer.length') === 3 && ev('nutrientBuffer.join(",")') === 'carb,fat,vitamin', ev('nutrientBuffer.join(",")'));
delete saved.nutrientBuffer;
window.localStorage.setItem(ev('SAVE_KEY'), JSON.stringify(saved));
ev('loadGame(false)');
check('旧セーブ(栄養の項目なし)は、空で始まる', ev('nutrientBuffer.length') === 0);

// ======== 6. 総攻撃への組み込み(戦闘のモデルを模擬して、進行役を実際に動かす) ========
// 時計・待ちを自前で進める(戦闘の仮想時計は実時間で進むので、ここでは手動で進めて決定的にする)
ev(`
  var __clock = { t: 100000 };
  battleNow = () => __clock.t;
  wait = (ms) => { __clock.t += Math.max(1, ms * 0.6); return Promise.resolve(); };   // 待ち=時計を進めるだけ
  var __logs = [];
  // TSのlexical bindingである内部関数logは外から代入できないため、実際のUIログ経路を監視する。
  window.__battleStatusSink = (m) => { __logs.push(String(m)); };
  updateAllyHpList = () => {}; updateHpBar = () => {};
  var __defeated = [];
  // 本物の handleEnemyDefeated は defeatHandled で二重処理を防ぐ(battle-commands.ts)。スタブも同じ形にする
  handleEnemyDefeated = (e) => { if (e.defeatHandled) return; e.defeatHandled = true; __defeated.push(e); };
  var __events = { popups: [], hits: [], flashes: 0, shakes: 0, effects: 0, shock: 0 };
  window.showDamagePopup = (d, big, h, side, crit) => __events.popups.push({ d, big, crit });
  window.triggerHitReaction = (m, o) => __events.hits.push(o && o.big);
  window.triggerBattleFlash = () => { __events.flashes++; };
  window.triggerCameraShake = () => { __events.shakes++; };
  window.spawnElementEffect = () => { __events.effects++; };
  window.triggerShockwave = () => { __events.shock++; };
  window.triggerSkillBurst = () => {};
  window.triggerSettleBounce = () => {};
  triggerSettleBounce = () => {};
`);
ev(`
  var __mesh = (x, z, scale) => ({ position: { x, y: 0, z, set(a, b, c) { this.x = a; this.y = b; this.z = c; } },
    rotation: { x: 0, y: Math.PI }, scale: { x: scale, y: scale, z: scale, set(a, b, c) { this.x = a; this.y = b; this.z = c; } },
    userData: { baseX: x, baseZ: z, baseScale: scale } });
  var __F = (name, atk) => ({ name, atk, hp: 50, maxHp: 50, mp: 5, maxMp: 5, element: 'light', typeRef: { name }, atkBuffTurns: 0, atkDebuffTurns: 0 });
  var __fighters = [__F('主人公', 20), __F('にく', 12), __F('さかな', 10)];
  var __meshes = __fighters.map((f, i) => __mesh(-1.5 + i * 1.5, 0.2, 0.6));
  var __enemy = { hp: 1000, maxHp: 1000, type: { name: 'テスト敵', element: 'nature' }, defBuffTurns: 0 };
  var __enemyMesh = __mesh(0.4, -2.2, 1);
  battleState = { enemies: [__enemy], targetIdx: 0, isLockedOn: false };
  window.currentEnemy = () => __enemy;
  window.enemyMeshFor = () => __enemyMesh;
  findModelFor = (f) => __meshes[__fighters.indexOf(f)] || null;
  window.findModelFor = findModelFor;
  fighterCritChance = () => 0;
  window.checkFreshnessImpairment = () => null;
  window.getFreshnessAtkMult = () => 1;
  window.computeSizePullbackFromEnemyBounds = () => 0;
  // 本物のTHREE.Sceneと同じくchildrenを持つ(ため光・構え盾の追従判定が参照する)
  window.battleScene = { children: [], add() {}, remove() {} };
`);
// 栄養なしなら、いつもの総攻撃(連携攻撃にならない)
ev('nutrientBuffer.length = 0; __logs.length = 0;');
await ev('executeAllOutAttack(__fighters)');
check('栄養なしの総攻撃は、いつもの総攻撃のまま(連携攻撃のログが出ない・演出も走らない)',
  !__logsHas('連携攻撃') && ev('window.battleCinematic') == null && ev('__fighters.every((f,i)=>!__meshes[i].userData.coopAnim)'));
function __logsHas(w) { return ev('__logs.join("|")').includes(w); }

// 栄養あり(たんぱく質)なら連携攻撃
ev('__enemy.hp = 1000; __logs.length = 0; __events.popups.length = 0; __events.hits.length = 0; __events.flashes = 0; __events.shakes = 0; __events.effects = 0; __events.shock = 0; nutrientBuffer.length = 0; addNutrient("protein"); __clock.t = 100000;');
const t0 = ev('__clock.t');
const p = ev('executeCoopLauncher = () => executeAllOutAttack(__fighters)');
// 途中経過の確認: 演出の途中で止めて、味方/カメラの状態を見る
let midChecked = false;
ev(`
  var __mid = null;
  var __origWait = wait;
  wait = (ms) => { 
    if (!__mid && (__clock.t - ${t0}) > 3000 && window.battleCinematic) {
      // loop54追随: 強調の前進を直接書かなくなったため、以前は残っていた
      // 強調オフセットではなく、毎フレーム処理で連携姿勢を1回反映して測る
      var __prevAllyModels = allyModels;
      var __prevEnemyBattleModels = enemyBattleModels;
      allyModels = __meshes;
      enemyBattleModels = [__enemyMesh];
      updateAttackMotions();
      allyModels = __prevAllyModels;
      enemyBattleModels = __prevEnemyBattleModels;
      __mid = {
        cinematic: !!window.battleCinematic.active,
        anims: __meshes.map(m => !!m.userData.coopAnim),
        moved: __meshes.map((m, i) => Math.hypot(m.position.x - (-1.5 + i * 1.5), m.position.z - 0.2) > 0.5),
        variant: battleActionVariant, locked: battleCameraActionLocked,
        banner: !!document.getElementById('coop-banner'),
      };
    }
    return __origWait(ms);
  };
`);
await ev('executeCoopLauncher()');
ev('wait = __origWait;');
const mid = ev('__mid');
const elapsed = ev('__clock.t') - t0;
check('連携攻撃の途中(3秒すぎ): 専用カメラが有効で、味方は全員が元の位置から動いていて、ワイドで固定されている',
  mid && mid.cinematic && mid.anims.every(Boolean) && mid.moved.every(Boolean) && mid.variant === 'wide' && mid.locked, JSON.stringify(mid));
check('連携攻撃のバナー(そうこうげき！)が出る', mid && mid.banner);
check('演出は約7秒(演出時間)かかって終わる', elapsed >= 6900 && elapsed < 7600, 'elapsed=' + Math.round(elapsed));
check('終わったら、専用カメラは解除され、カメラの固定も外れる', ev('window.battleCinematic') == null && ev('battleActionVariant') === 'default' && ev('battleCameraActionLocked') === false);
check('終わったら、味方は全員 元の位置・元の向き・元の大きさに戻っている', ev('__meshes.every((m, i) => !m.userData.coopAnim && Math.abs(m.position.x - (-1.5 + i * 1.5)) < 1e-9 && Math.abs(m.position.z - 0.2) < 1e-9 && Math.abs(m.scale.x - 0.6) < 1e-9 && Math.abs(m.rotation.y - Math.PI) < 1e-9)'));
check('栄養(たんぱく質)は1つ使い切られる', ev('nutrientBuffer.length') === 0);
check('ログに「連携攻撃」と合計ダメージが出る', __logsHas('連携攻撃') && __logsHas('合計'), ev('JSON.stringify(__logs)'));
const ev3 = ev('JSON.stringify({ pop: __events.popups, hits: __events.hits, shock: __events.shock, shakes: __events.shakes })');
const E3 = JSON.parse(ev3);
// 敵の弱点がたんぱく質なら、弱点ボーナスの表示が最後に+1回(2026/11/19: 単発でも弱点が効く・弱点の判定バグ修正)
// 2026/12/03 追加: 弱点ヒットのときは「弱点！」の演出表示も+1回出る(ダメージ数字ではない)
const weakBonus3 = ev(`getEnemyNutrientWeakness(__enemy.type) === 'protein'`) ? 1 : 0;
check('ダメージ表示は 3人ぶん+フィニッシュ1回 = 4回(+弱点ボーナス+「弱点！」表示)。フィニッシュは大きい表示', E3.pop.length === 4 + weakBonus3 * 2 && E3.pop[3].big === true && E3.pop.slice(0, 3).every(x => x.d > 0), ev3.slice(0, 160));
check('敵のダメージは、表示された合計と一致する(HPが減った量 = 3人ぶん+フィニッシュ)', 1000 - ev('__enemy.hp') === E3.pop.filter(x => typeof x.d === 'number').reduce((a, x) => a + x.d, 0), 'hp=' + ev('__enemy.hp'));
check('フィニッシュは3人ぶんの合計の約7.5割(COOP_FINISH_BONUS_RATE)', (() => {
  const sum = E3.pop.slice(0, 3).reduce((a, x) => a + x.d, 0);
  return Math.abs(E3.pop[3].d - Math.round(sum * 0.75)) <= 1;
})());
const proteinSingleMult = ev('NUTRIENT_SINGLE_TABLE.protein.dmgMult'); // 単発倍率は表(NUTRIENT_SINGLE_TABLE)から取る。調整してもテストが壊れない
// 2026/12/11 総攻撃の強さ調整: 連携攻撃の1人ぶんの土台に COOP_ALL_OUT_BASE_MULT(0.5)が掛かる
const allOutMult = ev('COOP_ALL_OUT_BASE_MULT');
check('火は草に強い: 敵が草属性(相性1.5)なので「こうかは ばつぐん」。1人ぶんは 攻撃力×総攻撃倍率×1.5×1.6×単発倍率(NUTRIENT_SINGLE_TABLE.protein) 前後', __logsHas('ばつぐん') && E3.pop.slice(0, 3).every((x, i) => { const atk = [20, 12, 10][i]; return x.d >= Math.round(atk * allOutMult * 1.5 * 1.6 * proteinSingleMult) - 1 && x.d <= Math.round((atk + 5) * allOutMult * 1.5 * 1.6 * proteinSingleMult) + 1; }));
check('当たった瞬間に 敵の被弾リアクション・画面の揺れ・衝撃波が起きる(フィニッシュは大きな被弾)', E3.hits.length === 4 && E3.hits[3] === true && E3.shock === 1 && E3.shakes >= 4);
check('敵は倒れていないので、撃破の処理は呼ばれない', ev('__defeated.length') === 0);

// 敵が途中で倒れるくらい弱い場合: 演出は最後まで流れ、終わってから撃破の処理が1回だけ呼ばれる
ev('__enemy.hp = 5; __defeated.length = 0; __logs.length = 0; nutrientBuffer.length = 0; addNutrient("protein"); __clock.t = 100000;');
await ev('executeAllOutAttack(__fighters)');
check('敵が途中で倒れても、演出は最後まで流れ、撃破の処理は終わったあとに1回だけ', ev('__defeated.length') === 1 && ev('window.battleCinematic') == null && ev('__meshes.every(m => !m.userData.coopAnim)'));

// 傷んだ仲間(症状で攻撃が出せない)は、攻撃が出ずログに理由が出る。ほかの人は攻撃できる
ev('__enemy.hp = 1000; __logs.length = 0; __events.popups.length = 0; nutrientBuffer.length = 0; addNutrient("protein"); __clock.t = 100000;');
ev('window.checkFreshnessImpairment = (f) => f.name === "にく" ? { failed: true, missed: false, reasonText: "おなかが いたくて うごけない" } : null;');
await ev('executeAllOutAttack(__fighters)');
check('症状で動けない仲間は攻撃せず(ダメージ表示は2人ぶん+フィニッシュ)、理由がログに出る', ev('__events.popups.length') === 3 + (ev(`getEnemyNutrientWeakness(__enemy.type) === 'protein'`) ? 2 : 0) && __logsHas('おなかが いたくて'), String(ev('__events.popups.length')));
ev('window.checkFreshnessImpairment = () => null;');

// 戦闘が途中で終わった(battleStateがnull)ときも、後片付けされて止まる
ev('__enemy.hp = 1000; nutrientBuffer.length = 0; addNutrient("protein"); __clock.t = 100000; var __cutAt = __clock.t + 3000; var __w2 = wait; wait = (ms) => { if (__clock.t > __cutAt) battleState = null; return __w2(ms); };');
await ev('executeAllOutAttack(__fighters)');
ev('wait = __w2;');
check('戦闘が途中で終わっても、演出が止まり、味方・カメラ・バナーが片付く', ev('window.battleCinematic') == null && ev('__meshes.every(m => !m.userData.coopAnim)') && !ev('!!document.getElementById("coop-banner")') );
ev('battleState = { enemies: [__enemy], targetIdx: 0, isLockedOn: false };');

// 演出に必要なもの(敵のモデル)が無いときは、いつもの総攻撃にフォールバックする
ev('window.enemyMeshFor = () => null; __enemy.hp = 1000; __logs.length = 0; nutrientBuffer.length = 0; addNutrient("protein"); __clock.t = 100000;');
await ev('executeAllOutAttack(__fighters)');
check('敵のモデルが無いときは、連携攻撃にせず いつもの総攻撃にする(栄養は使わない)', !__logsHas('連携攻撃') && ev('nutrientBuffer.length') === 1 && ev('__enemy.hp') < 1000);
ev('window.enemyMeshFor = () => __enemyMesh;');

// ======== 7. 毎フレームのフック ========
ev('nutrientBuffer.length = 0; addNutrient("protein"); __clock.t = 200000; __enemy.hp = 1000;');
let hookCheck;
{
  ev(`
    var __hook = { sawPose: false, camMoved: false };
    var __w3 = wait;
    wait = (ms) => {
      if (window.battleCinematic && !__hook.sawPose && (__clock.t - 200000) > 3000) {
        // 演出の最中に、updateAttackMotions と updateCameraShake を1フレームぶん回して、反映されるかを見る
        window.allyModels = __meshes; window.enemyBattleModels = [__enemyMesh];
        var before = __meshes.map(m => m.position.x + ',' + m.position.z).join('|');
        try { updateAttackMotions(); } catch (e) {}
        var after = __meshes.map(m => m.position.x + ',' + m.position.z).join('|');
        __hook.sawPose = true;
        __hook.poseApplied = __meshes.every(m => !!m.userData.coopAnim);
        __hook.changedOrStable = typeof after === 'string';
        var cam = { position: { x: 0, y: 0, z: 0, set(a,b,c){ this.x=a; this.y=b; this.z=c; }, copy(v){ this.x=v.x; this.y=v.y; this.z=v.z; } }, lookAt(v){ this.look = { x: v.x, y: v.y, z: v.z }; } };
        window.battleCamera = cam;
        battleCameraMode = 'action';
        var cp0 = { x: battleCameraCurrentPos.x, y: battleCameraCurrentPos.y, z: battleCameraCurrentPos.z };
        for (var k = 0; k < 40; k++) updateCameraShake();   // 40フレーム回すと、専用軌道へ追いつくはず
        var want = computeCoopCamera(window.battleCinematic.ctx, __clock.t - window.battleCinematic.start);
        __hook.camDist = Math.hypot(cam.position.x - want.px, cam.position.y - want.py, cam.position.z - want.pz);
        __hook.camLooks = !!cam.look;
      }
      return __w3(ms);
    };
  `);
  await ev('executeAllOutAttack(__fighters)');
  ev('wait = __w3;');
  hookCheck = JSON.parse(ev('JSON.stringify(__hook)'));
}
check('毎フレームのフック(updateAttackMotions): 連携中の味方は専用の動きの管理下にある(他のモーションに上書きされない)', hookCheck.sawPose && hookCheck.poseApplied, JSON.stringify(hookCheck));
check('毎フレームのフック(updateCameraShake): 専用軌道のカメラ位置へ追従して、そちらを向く', hookCheck.camDist < 1.6 && hookCheck.camLooks, JSON.stringify(hookCheck));

// --- 消費制(2026/11/18): 総攻撃のたびに栄養を1つ消費する。ステージ中の持続はしない ---
ev(`
  nutrientBuffer.length = 0;
  addNutrient('protein');
  resetActiveBattleNutrient();
`);
await ev('executeAllOutAttack(__fighters)');
const bufferLenAfter1st = ev('nutrientBuffer.length');
const logsHadCoop1st = __logsHas('連携攻撃');
const activeAfter1st = ev('pickAllOutNutrient()');
ev('__logs.length = 0;');
await ev('executeAllOutAttack(__fighters)');
const bufferLenAfter2nd = ev('nutrientBuffer.length');
const logsHadCoop2nd = __logsHas('連携攻撃');

check('消費制: 1回目の総攻撃で栄養を1つ消費して連携攻撃になる(ステージ中の持続はしない)', bufferLenAfter1st === 0 && logsHadCoop1st && activeAfter1st === null);
check('消費制: 栄養を使い切ったあとの2回目は、連携攻撃にならず通常の総攻撃になる', bufferLenAfter2nd === 0 && !logsHadCoop2nd);

// --- 使う栄養をパネルで選べる(2026/11/18) ---
ev(`__enemy.hp = 100000; __logs.length = 0; nutrientBuffer.length = 0; resetActiveBattleNutrient(); addNutrient('fat'); addNutrient('protein'); __clock.t = 340000;`);
check('選択: 何も選ばなければ、いちばん最近食べた栄養(たんぱく質)を使う', ev('pickAllOutNutrient()') === 'protein');
ev(`selectAllOutNutrient('fat');`);
check('選択: 脂質を選ぶと、次の総攻撃で使う栄養が脂質になる', ev('pickAllOutNutrient()') === 'fat');
check('選択: 胃袋にない栄養は選べない', (ev(`selectAllOutNutrient('mineral'); pickAllOutNutrient()`) === 'fat'));
await ev('executeAllOutAttack(__fighters)');
check('選択: 選んだ脂質(闇)で連携攻撃が出て、脂質だけが1つ消費される(たんぱく質は残る)',
  __logsHas('闇') && __logsHas('連携攻撃') && JSON.stringify(ev('nutrientBuffer.slice()')) === JSON.stringify(['protein']));
check('選択: 使い切った栄養の選択は自動で解除され、残りの栄養(たんぱく質)に戻る', ev('pickAllOutNutrient()') === 'protein');
ev('resetActiveBattleNutrient(); nutrientBuffer.length = 0;');

// --- 段階2: 4栄養属性 + タケオ込み5人編成 ---
ev(`
  __fighters.push(__F('タケオ', 14), __F('5人目', 11));
  __meshes.push(__mesh(3.0, 0.2, 0.6), __mesh(4.5, 0.2, 0.6));
  findModelFor = (f) => __meshes[__fighters.indexOf(f)] || null;
  window.findModelFor = findModelFor;
`);
for (const [nutrient, elementName] of [['protein', '炎'], ['mineral', '水'], ['vitamin', '自然'], ['fat', '闇']]) {
  ev(`__enemy.hp = 100000; __logs.length = 0; __events.popups.length = 0; nutrientBuffer.length = 0; resetActiveBattleNutrient(); addNutrient('${nutrient}'); __clock.t = 300000;`);
  await ev('executeAllOutAttack(__fighters)');
  check(`${nutrient}の連携攻撃が${elementName}属性で5人ぶん実行される`,
    // 5人ぶん+フィニッシュ=6回。敵の弱点がその栄養なら、弱点ボーナスの表示と「弱点！」表示が+1回ずつ(2026/11/19: 単発でも弱点が効く / 2026/12/03: 「弱点！」表示を追加)
    __logsHas('連携攻撃') && __logsHas(elementName) && ev('__events.popups.length') === 6 + (ev(`getEnemyNutrientWeakness(__enemy.type) === '${nutrient}'`) ? 2 : 0) &&
    ev('__meshes.every(m => !m.userData.coopAnim)'));
}
ev('resetActiveBattleNutrient(); nutrientBuffer.length = 0;');


// --- 段階3: 栄養コンボ (2026/11/18 追加) ---
ev(`
  nutrientBuffer.length = 0;
  nutrientBuffer.push('carb', 'protein');
  selectedNutrientSlotIndices = [];
`);
check('未選択時は直近の栄養(protein)の単発連携攻撃プランになる', ev('getNutrientComboPlan()').kind === 'single' && ev('getNutrientComboPlan()').primaryNutrient === 'protein' && ev('getNutrientComboPlan()').dmgMult === ev('NUTRIENT_SINGLE_TABLE.protein.dmgMult'));

ev('toggleNutrientSlotSelection(0);');
check('1つ選択時はその栄養の単発連携攻撃になる', ev('getNutrientComboPlan()').kind === 'single' && ev('getNutrientComboPlan()').primaryNutrient === 'carb');

ev('toggleNutrientSlotSelection(1);');
check('たんぱく質と炭水化物で「筋力チャージ」(1.60倍)コンボが判定される',
  ev('getNutrientComboPlan()').kind === 'combo' &&
  ev('getNutrientComboPlan()').name === '筋力チャージ' &&
  ev('getNutrientComboPlan()').dmgMult === 1.60 &&
  ev('getNutrientComboPlan()').ready === true);

// 筋力チャージの実行テスト
ev(`__enemy.hp = 100000; __logs.length = 0; __events.popups.length = 0; __clock.t = 400000;`);
await ev('executeAllOutAttack(__fighters)');
check('筋力チャージ発動で栄養が2つ消費され、ログにコンボ名が出る',
  __logsHas('筋力チャージ') && ev('nutrientBuffer.length') === 0);

// ダブル〇〇のテスト
ev(`
  nutrientBuffer.length = 0;
  nutrientBuffer.push('protein', 'protein');
  selectedNutrientSlotIndices = [];
  toggleNutrientSlotSelection(0);
  toggleNutrientSlotSelection(1);
`);
check('同じ栄養2つで「ダブルたんぱく質」(1.50倍)が判定される',
  ev('getNutrientComboPlan()').kind === 'combo' &&
  ev('getNutrientComboPlan()').name === 'ダブルたんぱく質' &&
  ev('getNutrientComboPlan()').dmgMult === 1.50 &&
  ev('getNutrientComboPlan()').ready === true);

// フルコース(3消費)のテスト
ev(`
  nutrientBuffer.length = 0;
  nutrientBuffer.push('protein', 'carb', 'vitamin');
  selectedNutrientSlotIndices = [];
  toggleNutrientSlotSelection(0);
  toggleNutrientSlotSelection(1);
  toggleNutrientSlotSelection(2);
`);
check('3種選択で「フルコース」(2.00倍)が判定される',
  ev('getNutrientComboPlan()').kind === 'full_course' &&
  ev('getNutrientComboPlan()').name === 'フルコース' &&
  ev('getNutrientComboPlan()').dmgMult === 2.00 &&
  ev('getNutrientComboPlan()').nutrientsToSpend.length === 3 &&
  ev('getNutrientComboPlan()').ready === true);

// 第2段階: 全コンボ ready:true になった (2026/11/18 第2段階実装で更新)
ev(`
  nutrientBuffer.length = 0;
  nutrientBuffer.push('fat', 'vitamin');
  selectedNutrientSlotIndices = [];
  toggleNutrientSlotSelection(0);
  toggleNutrientSlotSelection(1);
`);
check('第2段階実装後: ツヤツヤガード(fat+vitamin)はready:true(全コンボ解放済み)になる',
  ev('getNutrientComboPlan()').name === 'ツヤツヤガード' &&
  ev('getNutrientComboPlan()').ready === true);

ev('resetActiveBattleNutrient(); nutrientBuffer.length = 0;');

// --- 第2段階: コンボ効果 (バフ/デバフ/回復/弱点) のテスト ---
// applyNutrientComboEffects が各効果を正しく適用するかを直接テスト
{
  // テスト用 fighters と target を作成
  ev(`
    var _f1 = { name: 'テスト1', hp: 50, maxHp: 100, atk: 10, spd: 10, atkBuffTurns: 0, atkBuffMult: 1, defBuffTurns: 0, defBuffMult: 1, atkDebuffMult: 1, atkDebuffTurns: 0, bound: false };
    var _f2 = { name: 'テスト2', hp: 60, maxHp: 100, atk: 10, spd: 10, atkBuffTurns: 0, atkBuffMult: 1, defBuffTurns: 0, defBuffMult: 1, atkDebuffMult: 1, atkDebuffTurns: 0, bound: false };
    var _target = { hp: 500, maxHp: 500, isBoss: false, atkDebuffMult: 1, atkDebuffTurns: 0, defBuffMult: 1, defBuffTurns: 0, type: { name: '毒きのこ', element: 'nature' } };
    var _fList = [_f1, _f2];
  `);

  // HP回復テスト(エナジーサプライ: carb+vitamin)
  check('applyNutrientComboEffects: HP15%回復(エナジーサプライ)が全員に入る',
    (() => {
      ev(`
        _f1.hp = 50; _f2.hp = 60;
        var plan = { kind: 'combo', dmgMult: 1.15, healPct: 0.15, nutrientsToSpend: ['carb', 'vitamin'], ready: true };
        applyNutrientComboEffects(plan, _fList, _target, 100);
      `);
      const hp1 = ev('_f1.hp');
      const hp2 = ev('_f2.hp');
      return hp1 > 50 && hp2 > 60;
    })()
  );

  // 敵攻撃ダウンテスト(カルシウムボーン)
  check('applyNutrientComboEffects: 敵攻撃力ダウン(0.75)が入る',
    (() => {
      ev(`
        _target.atkDebuffMult = 1; _target.atkDebuffTurns = 0;
        var plan2 = { kind: 'combo', dmgMult: 1.15, atkDebuff: 0.75, nutrientsToSpend: ['mineral', 'protein'], ready: true };
        applyNutrientComboEffects(plan2, _fList, _target, 100);
      `);
      return ev('_target.atkDebuffMult') <= 0.75 && ev('_target.atkDebuffTurns') > 0;
    })()
  );

  // 弱点ヒットテスト: 毒きのこ の弱点は protein
  check('applyNutrientComboEffects: 毒きのこにprotein含みコンボで弱点ヒット → ボーナスダメージあり',
    (() => {
      ev(`
        _target.hp = 500; _target.bound = false;
        var plan3 = { kind: 'combo', dmgMult: 1.60, nutrientsToSpend: ['carb', 'protein'], ready: true };
        window._fxResult = applyNutrientComboEffects(plan3, _fList, _target, 100);
      `);
      return ev('_fxResult.weaknessHit') === true && ev('_fxResult.bonusDmg') > 0 && ev('_target.hp') < 500;
    })()
  );

  // 弱点ヒットなしテスト
  check('applyNutrientComboEffects: 弱点以外の栄養コンボでは弱点ヒットしない',
    (() => {
      ev(`
        _target.hp = 500;
        var plan4 = { kind: 'combo', dmgMult: 1.50, nutrientsToSpend: ['fat', 'fat'], ready: true };
        window._fxResult2 = applyNutrientComboEffects(plan4, _fList, _target, 100);
      `);
      return ev('_fxResult2.weaknessHit') === false && ev('_fxResult2.bonusDmg') === 0;
    })()
  );

  // 弱体解除テスト(リフレッシュ)
  check('applyNutrientComboEffects: cleanse=trueで弱体解除される',
    (() => {
      ev(`
        _f1.atkDebuffMult = 0.7; _f1.atkDebuffTurns = 2; _f1.bound = true;
        var plan5 = { kind: 'combo', dmgMult: 1.00, healPct: 0.25, cleanse: true, nutrientsToSpend: ['mineral', 'vitamin'], ready: true };
        applyNutrientComboEffects(plan5, _fList, _target, 100);
      `);
      return ev('_f1.atkDebuffMult') === 1 && ev('_f1.atkDebuffTurns') === 0 && ev('_f1.bound') === false;
    })()
  );
}


// ======== 8. 総攻撃の入口は2つ (2026/11/19 修正) ========
// コマンドの「総攻撃」=いつでもふつう / 胃袋パネルの「特殊必殺技」=栄養を使う連携攻撃。混ざらないことを確かめる。
ev(`
  var __origNextActor = nextActor; var __origSetBtns = setActionButtons;
  nextActor = () => {}; setActionButtons = () => {};
  var __resetQueue = () => {
    pendingActions = []; queuedFighters = [];
    activeFighter = __fighters[0]; turnQueue = __fighters.slice(1);
    document.getElementById('btn-all-out').disabled = false;
    __logs.length = 0; __events.popups.length = 0; __enemy.hp = 100000; __clock.t += 100000;
    battleState = { enemies: [__enemy], targetIdx: 0, isLockedOn: false };
  };
  var __cmdBtn = document.getElementById('btn-all-out');
`);
// (A) 胃袋に栄養があっても、コマンドの総攻撃はふつうの総攻撃で、栄養は減らない
ev(`nutrientBuffer.length = 0; clearNutrientSelection(); addNutrient('protein'); addNutrient('carb'); __resetQueue();`);
ev('__cmdBtn.click()');
// 2026/12/26修正(周CX): 総攻撃参加者は全員キュー済みとして記録される
check('コマンドの総攻撃: 栄養があっても1回で行動キューに積まれる', ev('pendingActions.length') === 1 && ev('queuedFighters.length') === ev('__fighters.length'));
await ev('pendingActions[0].run()');
check('コマンドの総攻撃: 連携攻撃にならず(ログ・演出なし)、栄養も減らない',
  !__logsHas('連携攻撃') && ev('window.battleCinematic') == null && ev('nutrientBuffer.join(",")') === 'protein,carb' && ev('__enemy.hp') < 100000);
check('コマンドの総攻撃: ログは「そうこうげき」で、栄養の力のログではない', __logsHas('なかまみんなで攻撃'));

// (B) 準備中コンボを選んでも、コマンドの総攻撃ボタンは押せなくならない
ev(`nutrientBuffer.length = 0; clearNutrientSelection(); nutrientBuffer.push('protein','carb'); __resetQueue();
    NUTRIENT_COMBO_TABLE['carb+protein'].ready = false; toggleNutrientSlotSelection(0); toggleNutrientSlotSelection(1); updateAllOutNutrientUI();`);
check('準備中コンボを選んでも、コマンドの総攻撃ボタンはグレーアウトされない', ev('__cmdBtn.disabled') === false);
ev('NUTRIENT_COMBO_TABLE["carb+protein"].ready = true; clearNutrientSelection();');

// (C) 特殊必殺技: 押した瞬間のプランで発動する(実行までに栄養パネルを触っても変わらない)
ev(`nutrientBuffer.length = 0; clearNutrientSelection(); addNutrient('fat'); addNutrient('protein'); __resetQueue(); updateNutritionBattleUI();`);
ev('triggerAllOutFromNutrition()');
check('特殊必殺技: 栄養があると1回で行動キューに積まれる', ev('pendingActions.length') === 1);
ev('toggleNutrientSlotSelection(0)'); // 押したあとに、別の栄養(脂質)へ選択を変えてしまっても…
await ev('pendingActions[0].run()');
check('特殊必殺技: 押した瞬間に決めた栄養(たんぱく質=炎)で発動し、その1つだけ消費される(あとから選んだ脂質は残る)',
  __logsHas('連携攻撃') && __logsHas('炎') && ev('nutrientBuffer.join(",")') === 'fat');
check('特殊必殺技: 使ったあとはパネルの選択が解除されている(ずれた番号が残らない)', ev('selectedNutrientSlotIndices.length') === 0 && ev('selectedAllOutNutrient') === null);

// (D) 特殊必殺技: コンボ(2消費)も、ふつうの攻撃にならず発動する
ev(`nutrientBuffer.length = 0; clearNutrientSelection(); nutrientBuffer.push('carb','protein'); toggleNutrientSlotSelection(0); toggleNutrientSlotSelection(1); __resetQueue();`);
ev('triggerAllOutFromNutrition()');
await ev('pendingActions[0].run()');
check('特殊必殺技: 2つ選んだコンボ(筋力チャージ)が発動して、栄養が2つ消費される', __logsHas('筋力チャージ') && ev('nutrientBuffer.length') === 0);

// (E) 特殊必殺技: 栄養が空なら何も積まない(行動を無駄にしない)
ev(`nutrientBuffer.length = 0; clearNutrientSelection(); __resetQueue();`);
ev('triggerAllOutFromNutrition()');
check('特殊必殺技: 栄養が空のときは、何も積まれず行動は消費されない', ev('pendingActions.length') === 0);

// (F) 仲間が2人以上行動できない番(総攻撃ボタンが使えない)は、特殊必殺技も積まれない
ev(`nutrientBuffer.length = 0; clearNutrientSelection(); addNutrient('protein'); __resetQueue(); __cmdBtn.disabled = true;`);
ev('triggerAllOutFromNutrition()');
check('総攻撃が使えない番は、特殊必殺技も積まれない', ev('pendingActions.length') === 0);
ev('__cmdBtn.disabled = false;');

// (G) 準備中コンボ/栄養が足りない控えは、何もせず消えず、ふつうの総攻撃に切り替わる(栄養は減らない)
ev(`nutrientBuffer.length = 0; clearNutrientSelection(); addNutrient('protein'); addNutrient('carb'); __resetQueue();`);
await ev(`executeAllOutAttack(__fighters, true, { kind: 'combo', name: 'テスト', desc: '', dmgMult: 1.15, primaryNutrient: 'protein', primaryElement: 'fire', nutrientsToSpend: ['protein', 'carb'], ready: false, isBalanced: false })`);
check('準備中のコンボでも、行動は消えず ふつうの総攻撃になる(栄養は減らない)', __logsHas('じゅんびちゅう') && ev('__enemy.hp') < 100000 && ev('nutrientBuffer.join(",")') === 'protein,carb');
ev(`__logs.length = 0; __enemy.hp = 100000;`);
await ev(`executeAllOutAttack(__fighters, true, { kind: 'single', name: 'テスト', desc: '', dmgMult: 1, primaryNutrient: 'mineral', primaryElement: 'water', nutrientsToSpend: ['mineral'], ready: true, isBalanced: false })`);
check('控えた栄養が もう胃袋に無いときは、ただで連携攻撃にならず ふつうの総攻撃になる', __logsHas('たりなくなった') && !__logsHas('連携攻撃！') && ev('__enemy.hp') < 100000);

// (H) 栄養の数え方・選択リセット
check('canSpendNutrients: 同じ栄養2つ(ダブル)は、2つ持っているときだけ使える', (() => {
  ev(`nutrientBuffer.length = 0; nutrientBuffer.push('protein');`);
  const one = ev(`canSpendNutrients(['protein','protein'])`);
  ev(`nutrientBuffer.push('protein');`);
  return one === false && ev(`canSpendNutrients(['protein','protein'])`) === true && ev(`canSpendNutrients([])`) === true;
})());
check('胃袋があふれて古い栄養が押し出されたら、選択はリセットされる', (() => {
  ev(`nutrientBuffer.length = 0; clearNutrientSelection(); nutrientBuffer.push('protein','carb','fat'); toggleNutrientSlotSelection(0);`);
  const before = ev('selectedNutrientSlotIndices.length') === 1;
  ev(`addNutrient('vitamin');`);
  return before && ev('selectedNutrientSlotIndices.length') === 0 && ev('nutrientBuffer.join(",")') === 'carb,fat,vitamin';
})());

// ======== 9. 栄養・弱点が何の役に立つかの見える化 (2026/11/19) ========
ev(`
  nextActor = () => {}; setActionButtons = () => {};
  window.currentEnemy = () => __enemy;
  __enemy.type = { name: 'テスト敵', element: 'nature', foodCategory: undefined };
  __enemy.isBoss = false;
`);
// 弱点は敵ごとの個別表を使う(毒きのこ=たんぱく質)
ev(`__enemy.type = { name: '毒きのこ', element: 'nature' };`);
// (a) 栄養が空でも「ふつうの総攻撃」ボタンがパネルにある
ev(`nutrientBuffer.length = 0; clearNutrientSelection(); __resetQueue(); updateNutritionBattleUI();`);
check('栄養が空でも、パネルに「ふつうの総攻撃」ボタンがあり、特殊必殺技ボタンは無い', !!window.document.getElementById('btn-normal-all-out') && !window.document.getElementById('btn-nutrition-all-out'));
ev('document.getElementById("btn-normal-all-out").click()');
check('「ふつうの総攻撃」ボタンで、栄養が空でも総攻撃が積まれる', ev('pendingActions.length') === 1);
// (b) 整理後(2026/11/19): 弱点の長い説明はパネルに常時出さない。弱点の栄養を持っていなければ、ボタンに弱点の印も付かない
check('弱点の栄養を持っていないとき、パネルに長い説明文は出ない(短く保つ)', (() => {
  const html = window.document.getElementById('battle-nutrition-feedback').innerHTML;
  return !html.includes('plan-weak') && !html.includes('+25%') && !html.includes('この敵の弱点');
})());
// (c) 弱点の栄養を選んでいるときは、ボタンに「弱点」の印が付く(くわしい効果は title と、攻撃後のメッセージ)
ev(`nutrientBuffer.length = 0; clearNutrientSelection(); addNutrient('fat'); addNutrient('protein'); updateNutritionBattleUI();`);
check('弱点の栄養(たんぱく質)を選んでいると、特殊必殺技ボタンに「弱点」の印と光る枠が付き、titleに効果が書いてある', (() => {
  const b = window.document.getElementById('btn-nutrition-all-out');
  return !!b && b.textContent.includes('弱点') && b.classList.contains('is-weak-hit') && b.title.includes('+25%') && b.title.includes('足止め') && b.textContent.includes('炎');
})());
check('単発の特殊必殺技は説明行を出さず、パネルが長くならない', !window.document.getElementById('battle-nutrition-feedback').innerHTML.includes('battle-nutrition-plan'));
ev(`toggleNutrientSlotSelection(0); updateNutritionBattleUI();`); // 脂質を選ぶ
check('弱点でない栄養(脂質)を選ぶと、「弱点」の印は消える', (() => {
  const b = window.document.getElementById('btn-nutrition-all-out');
  return !!b && !b.textContent.includes('弱点') && !b.classList.contains('is-weak-hit') && b.textContent.includes('闇');
})());
check('「ふつう総攻撃」ボタンは、特殊必殺技ボタンと同じ行(横並び)に入っている', (() => {
  const wrap = window.document.getElementById('btn-normal-all-out').parentElement;
  return wrap.classList.contains('has-special') && !!wrap.querySelector('#btn-nutrition-all-out');
})());
// 2026/11/25 総攻撃パネルの見た目刷新: 絵文字は使わず(見た目はCSSで描く)、倍率は「×1.50」と大きく見せる。「特殊必殺技」は小さな見出し、技名は大きく
check('パネルの文字に絵文字が出ない', !/\p{Extended_Pictographic}/u.test(window.document.getElementById('battle-nutrition-feedback').textContent));
ev(`nutrientBuffer.length = 0; clearNutrientSelection(); addNutrient('fat'); addNutrient('fat'); toggleNutrientSlotSelection(0); toggleNutrientSlotSelection(1); updateNutritionBattleUI();`);
check('ダブル(脂質×2)を選ぶと、倍率が「×1.50」と大きく出て、ボタンは見出し「特殊必殺技」+技名の2段になる', (() => {
  const panel = window.document.getElementById('battle-nutrition-feedback');
  const mult = panel.querySelector('.plan-mult b');
  const b = window.document.getElementById('btn-nutrition-all-out');
  return !!mult && mult.textContent === '×1.50' && !!b && b.querySelector('.btn-cap').textContent === '特殊必殺技' && b.querySelector('.btn-main').textContent.length > 0;
})());
check('「栄養が偏り中」などの状態文言と、常時の説明行は出さない(出来事のメモだけ出す)', (() => {
  const text = window.document.getElementById('battle-nutrition-feedback').textContent;
  return !text.includes('栄養が偏り中') && !text.includes('えらべるよ') && !text.includes('食べるたびに');
})());
check('スロットのtitleに、その栄養を使うと何が起きるかが書いてある', (() => {
  const slot = window.document.querySelector('#battle-nutrition-feedback .battle-nutrition-slots [title]');
  return !!slot && slot.title.includes('使うと');
})());
check('敵HPバー横の弱点バッジは戦闘UIでは非表示(内部の弱点判定・総攻撃効果は維持)', (() => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'js/battle-ui.ts'), 'utf8');
  return /weaknessBadgeEl\.style\.display\s*=\s*'none'/.test(src) && /weaknessBadgeEl\.removeAttribute\('title'\)/.test(src);
})());
// 弱点は「敵HPバー横」ではなく「胃袋パネルの栄養スロット」で見せる(2026/11/18〜)。バッジを消しても、弱点が分かる導線が残っていることを確認する
check('敵HPバー横の弱点バッジ要素は、表示されていない(display:none)', (() => {
  const el = window.document.getElementById('enemy-weakness-badge');
  return !!el && el.style.display === 'none';
})());
ev(`nutrientBuffer.length = 0; clearNutrientSelection(); var __w = getEnemyNutrientWeakness(__enemy.type); var __o = ['carb','protein','fat','vitamin','mineral'].find(k => k !== __w); addNutrient(__w); addNutrient(__o); updateNutritionBattleUI();`);
check('胃袋パネルでは、敵の弱点と同じ栄養のスロットにだけ「弱点」札が出る', (() => {
  const panel = window.document.getElementById('battle-nutrition-feedback');
  const badges = panel.querySelectorAll('.slot-weak-badge');
  const weak = ev('__w');
  return badges.length === 1 && badges[0].closest('.battle-nutrition-slot').dataset.nutrient === weak && panel.querySelectorAll('.battle-nutrition-slot.is-weakness').length === 1;
})());
// (d) 単発でも弱点が効く(追加ダメージ・足止め・日本語メッセージ)
ev(`nutrientBuffer.length = 0; clearNutrientSelection(); addNutrient('protein'); __resetQueue(); __enemy.bound = false; window.__toasts = []; var __origToast = window.showToast; window.showToast = (m) => { window.__toasts.push(String(m)); };`);
ev('triggerAllOutFromNutrition()');
await ev('pendingActions[0].run()');
check('単発でも、弱点の栄養を使うと弱点ヒット: 追加ダメージの表示が出て、ザコは足止めされる',
  ev('__events.popups.length') === 8); // 5人ぶん+フィニッシュ=6回 + 弱点ボーナス1回 + 「弱点！」表示1回(2026/12/03 追加)
check('弱点ヒットのメッセージは日本語で、効果が書いてある(「protein」などの内部名は出ない)', (() => {
  const toast = ev('window.__toasts.join("|")');
  return toast.includes('弱点ヒット') && toast.includes('たんぱく質') && toast.includes('足止め') && !/protein/.test(toast);
})());
check('単発の弱点ヒットで、敵が足止め状態になる', ev('__enemy.bound') === true);
// (e) 弱点でない栄養では弱点ヒットしない
ev(`nutrientBuffer.length = 0; clearNutrientSelection(); addNutrient('fat'); __resetQueue(); __enemy.bound = false; window.__toasts = [];`);
ev('triggerAllOutFromNutrition()');
await ev('pendingActions[0].run()');
check('弱点でない栄養(脂質)では、弱点ヒットも足止めも起きない', !ev('window.__toasts.join("|")').includes('弱点ヒット') && ev('__enemy.bound') !== true);
ev(`window.showToast = __origToast;`);

// ======== 10. 敵の弱点の栄養 (2026/11/19 修正: 「未指定の敵が全員ミネラル」になっていたバグ) ========
// 原因: 存在しない FOOD_CATEGORY.SWEETS と、敵の(未設定の)foodCategory を比べて「undefined === undefined」が真になっていた。
{
  const typesSrc = require('fs').readFileSync(require('path').join(__dirname, '..', 'js/models-enemy-types.ts'), 'utf8').replace(/\r\n/g, '\n');
  const realEnemies = [...typesSrc.matchAll(/\{ name: '([^']+)',\s+color: 0x[0-9a-fA-F]+, build: \w+,\s+baseHp: \d+(?:, captureBaseHp: \d+)?, atk: \d+,[^\n]*?element: '(\w+)'/g)].map(m => ({ name: m[1], element: m[2] }));
  const enemyTypesCount = ev('ENEMY_TYPES.length');
  check(`(弱点の確認) 敵の定義をENEMY_TYPES(${enemyTypesCount}種)と一致して読み取れている`, realEnemies.length === enemyTypesCount && realEnemies.length > 0, String(realEnemies.length));
  const weakOf = (e) => ev(`getEnemyNutrientWeakness(${JSON.stringify(e)})`);
  check('新しい原則どおり(羊羹将軍=タンパク質(お菓子) / ダークモンブラン=タンパク質(ケーキ) / カビカビ船長=ミネラル(塩はカビを抑える))',
    weakOf({ name: '羊羹将軍', element: 'dark' }) === 'protein' && weakOf({ name: '毒きのこ', element: 'nature' }) === 'protein' && weakOf({ name: 'ダークモンブラン', element: 'dark' }) === 'protein' && weakOf({ name: 'カビカビ船長', element: 'fire' }) === 'mineral');
  check('指定が無い敵は、属性で決まる(炎=ミネラル / 自然=たんぱく質 / 水=脂質 / 闇=炭水化物 / 光=ビタミン)',
    weakOf({ name: 'ないしょの敵', element: 'fire' }) === 'mineral' && weakOf({ name: 'ないしょの敵', element: 'nature' }) === 'protein' && weakOf({ name: 'ないしょの敵', element: 'water' }) === 'fat' && weakOf({ name: 'ないしょの敵', element: 'dark' }) === 'carb' && weakOf({ name: 'ないしょの敵', element: 'light' }) === 'vitamin');
  check('【バグの再現防止】食べ物の種類が未設定の敵が、全員ミネラルにならない(自然の敵はたんぱく質、水の敵は脂質)',
    weakOf({ name: 'ないしょの敵', element: 'nature', foodCategory: undefined }) === 'protein' && weakOf({ name: 'ないしょの敵', element: 'water', foodCategory: null }) === 'fat');
  const dist = {};
  realEnemies.forEach(e => { const w = weakOf(e); dist[w] = (dist[w] || 0) + 1; });
  check(`実際の${realEnemies.length}種の弱点が、5種類の栄養にばらけている(以前はほぼ全員ミネラル)`, Object.keys(dist).length === 5, JSON.stringify(dist));
  check('どの栄養も、全体の6割を超えない(ひとつの栄養に偏らない)', Math.max(...Object.values(dist)) <= Math.ceil(realEnemies.length * 0.6), JSON.stringify(dist));
  check('弱点は、必ず5種類の栄養のどれか(未定義にならない)', realEnemies.every(e => ['protein', 'carb', 'fat', 'vitamin', 'mineral'].includes(weakOf(e))));
  check('敵が未指定(null)でも落ちず、炭水化物になる', ev('getEnemyNutrientWeakness(null)') === 'carb');
  check('食べ物の種類が分かる敵は、種類で決まる(お菓子=たんぱく質 / 肉=ビタミン / 魚介=炭水化物 / パン=ミネラル / くだもの=たんぱく質)', (() => {
    const FC = ev('JSON.stringify(FOOD_CATEGORY)');
    const c = JSON.parse(FC);
    return weakOf({ name: 'ないしょの敵', element: 'light', foodCategory: c.DAIRY }) === 'protein' && weakOf({ name: 'ないしょの敵', element: 'light', foodCategory: c.MEAT }) === 'vitamin' && weakOf({ name: 'ないしょの敵', element: 'light', foodCategory: c.SEAFOOD }) === 'carb'
      && weakOf({ name: 'ないしょの敵', element: 'light', foodCategory: c.BREAD }) === 'mineral' && weakOf({ name: 'ないしょの敵', element: 'light', foodCategory: c.FRUIT }) === 'protein';
  })());
}
ev(`nextActor = __origNextActor; setActionButtons = __origSetBtns; nutrientBuffer.length = 0; clearNutrientSelection();`);

out.forEach(line => console.log('  [' + line.slice(0, 4) + '] ' + line.slice(5)));
const failed = out.filter(x => x.startsWith('FAIL')).length;
console.log(`\n連携攻撃のテスト: ${out.length - failed}件 合格 / ${failed}件 不合格`);
if (errors.length) { console.log('LOAD ERRORS:', errors.map(e => e.script + ': ' + (e.error.message || e.error))); }
process.exit(failed > 0 || errors.length > 0 ? 1 : 0);

})().catch(e => { console.error('TEST CRASH', e && e.stack || e); process.exit(2); });
