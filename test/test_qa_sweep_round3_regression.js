/*
  test/test_qa_sweep_round3_regression.js — 第3周QA(R3-1)の回帰テスト (2026/12/03 追加)
  第3周の全テスト個別実行で見つかった、HEAD(3a983f3)では通っていたのに現行ツリーで
  失敗していた項目の回帰テスト。ゲーム側の本物の不具合2件を直したことの確認が中心。
  ほかの5件は、ゲーム側が正しくテストの期待値だけが古かったもの(各テスト側で期待値を更新済み)。
  実行方法: node test/test_qa_sweep_round3_regression.js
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

console.log(`[village-town] ${legacyScripts.length}本のスクリプトを読み込んで、村の動作を確認します...\n`);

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
  createGain() { return { gain: mockAudioParam, connect: () => {} }; }
  createOscillator() { return { start: () => {}, stop: () => {}, connect: () => {}, frequency: mockAudioParam }; }
  createBufferSource() { return { start: () => {}, stop: () => {}, connect: () => {} }; }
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
    return new Proxy({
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
    }, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' ? () => ({ addColorStop: () => {} }) : undefined)), set: (t, k, v) => { t[k] = v; return true; } });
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

/* =========================================================
   回帰テスト本体
========================================================= */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let passed = 0, failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${extra !== undefined ? ' => ' + extra : ''}`); }
}
const ev = (code) => window.eval(code);
/** 条件が満たされるまで状態を読み直して待つ(固定待ちの置き換え)。上限を過ぎたら失敗として投げる */
async function waitUntil(desc, cond, timeoutMs = 15000) {
  const t0 = Date.now();
  for (;;) {
    let ok = false;
    try { ok = typeof cond === 'string' ? !!ev(cond) : !!(await cond()); } catch (e) { ok = false; }
    if (ok) return;
    if (Date.now() - t0 > timeoutMs) throw new Error(`タイムアウト(${desc})`);
    await sleep(80);
  }
}
async function press() {
  // 環境負荷で update 間隔が120msを超えると誤爆防止の抑制 (vtSuppressUntil) が入り、
  // press が効かなくなる。抑制は updateVillageTown の冒頭で再武装されるため、
  // 同じ ev の中で直前に1回 update して間隔を詰めてから抑制を外して押す
  // (入店の確認が目的のため)。
  ev("window.keys = window.keys || {}; updateVillageTown(); vtSuppressUntil = 0; window.keys['z'] = true; updateVillageTown(); window.keys['z'] = false; updateVillageTown();");
}
function stand(x, z) { ev(`window.player.position.set(${x}, 0, ${z});`); }
async function warm() { for (let i = 0; i < 16; i++) { ev('updateVillageTown();'); await sleep(30); } }

/* ---- A. 静的チェック: 村の室内背景と天気・時間帯の雰囲気 ---- */
console.log('\n[round3-regression] 村の室内背景が天気・時間帯の雰囲気で上書きされないこと');
const villageSrc = fs.readFileSync(path.join(repoRoot, 'js/village-town.ts'), 'utf8');
const weatherSrc = fs.readFileSync(path.join(repoRoot, 'js/weather-time.ts'), 'utf8');
check('vtSetIndoor() が家の中かどうかを window.vtIndoor に記録する',
  /function vtSetIndoor\(indoor: boolean\): void \{\n  if \(!vtLook\) return;\n[\s\S]*?\(window as any\)\.vtIndoor = indoor;/.test(villageSrc));
check('村の組み立て直し(buildVillageTown)で vtIndoor が false に戻る',
  villageSrc.includes('(window as any).vtIndoor = false; // 村の組み立て直後は屋外'));
check('村の雰囲気の復元(vtRestoreAtmo)でも vtIndoor が false に戻る',
  /function vtRestoreAtmo\(\): void \{[\s\S]*?\(window as any\)\.vtIndoor = false;/.test(villageSrc));
check('applyFieldAtmosphere() が家の中(vtIndoor)のとき、「元」の取り直しも含めて何もしない',
  (() => {
    const fn = weatherSrc.slice(weatherSrc.indexOf('function applyFieldAtmosphere()'));
    const head = fn.slice(0, fn.indexOf('const generation'));
    return head.includes('(window as any).vtIndoor') && head.includes('return;');
  })());

/* ---- B. 静的＋vmチェック: TRAINER_PALETTES の window ガード ---- */
console.log('\n[round3-regression] models-trainer.ts が window の無い環境でも読めること');
const trainerSrc = fs.readFileSync(path.join(repoRoot, 'js/models-trainer.ts'), 'utf8');
check('TRAINER_PALETTES の window への代入が typeof window ガード付き',
  trainerSrc.includes("if (typeof window !== 'undefined') (window as any).TRAINER_PALETTES = TRAINER_PALETTES;"));
check('window が無い vm でも models-trainer.ts を評価でき、buildTrainerModel が取れる', (() => {
  try {
    const vm = require('vm');
    const { transformSync } = require('rolldown/experimental');
    const THREE = require(path.join(repoRoot, 'js/vendor/three.min.js'));
    const mctx = { THREE, console, Math };
    vm.createContext(mctx);
    vm.runInContext(transformSync('models-trainer.ts', trainerSrc).code + '\nthis.build = buildTrainerModel;', mctx);
    return typeof mctx.build === 'function';
  } catch (e) {
    console.log('         ' + (e && e.message));
    return false;
  }
})());

/* ---- C. 動作チェック: 家の中では applyFieldAtmosphere() が背景を変えない ---- */
(async () => {
  ev('window.startOpeningSequence = function () {};');
  if (errors.length) { console.log('スクリプト読み込みエラーあり'); errors.forEach(e => console.log('  - ' + e.script + ': ' + (e.error.message || e.error))); process.exit(1); }
  try {
    ev('window.keys = window.keys || {};');
    ev("for (const k in SFX) { if (typeof SFX[k] === 'function') SFX[k] = () => {}; }");
    ev("window.showDialogueOnce = function () {}; showDialogueOnce = function () {};");
    ev('setupStage1();');
    ev('dialogueOpen = false; window.dialogueOpen = false;');
    check('ステージ1の村が立つ', ev('vtActive') === true);
    const indoorSky = ev('VILLAGE_INDOOR_LOOK.sky');
    const villageSky = ev('VILLAGE_LOOK[1].sky');

    // どうぐやに入る(test_village_town.js と同じ流れ)
    const itemDoor = ev("vtTargets.find(t => t.label === 'どうぐやに はいる')");
    stand(itemDoor.x, itemDoor.z);
    await warm();
    await press();
    // 家遷移は240msタイマーのため、固定400ms待ちではなく入室完了を条件で待つ
    await waitUntil('家の中に入る', `window.vtIndoor === true`);
    check('家の中に入ると vtIndoor が true になる', ev('window.vtIndoor') === true);
    check('家の中は暗い背景に切り替わる', ev('window.scene.background.getHex()') === indoorSky,
      ev('window.scene.background.getHex()'));

    // 最悪条件を強制する: 「元」を捨てて適用キーも消し、applyFieldAtmosphere() を直に呼ぶ。
    // 修正前はここで「元」が家の中の色で取り直され、夜・雨の色へ上書きされて背景が変わった。
    ev('fieldAtmosphereBase = null; lastFieldAtmosphereKey = ""; applyFieldAtmosphere();');
    check('家の中で applyFieldAtmosphere() を呼んでも背景は室内のまま',
      ev('window.scene.background.getHex()') === indoorSky, ev('window.scene.background.getHex()'));
    check('家の中では「元」が室内の色で取り直されない',
      ev('fieldAtmosphereBase === null || fieldAtmosphereBase.bg') !== indoorSky);

    // 外へ出ればフラグが落ち、雰囲気の適用がまた動く(村の空→時間帯・天気の色)。
    ev('vtSetIndoor(false);');
    check('外へ出ると vtIndoor が false に戻る', ev('window.vtIndoor') === false);
    check('外へ出ると村の空に戻る', ev('window.scene.background.getHex()') === villageSky,
      ev('window.scene.background.getHex()'));
    ev('fieldAtmosphereBase = null; lastFieldAtmosphereKey = ""; applyFieldAtmosphere();');
    check('屋外では applyFieldAtmosphere() がまた適用される(室内の色にはならない)',
      ev('window.scene.background.getHex()') !== indoorSky, ev('window.scene.background.getHex()'));
  } catch (e) {
    failed++; console.log('  [ERROR] ' + (e && e.stack || e));
  }
  console.log(`\n第3周QA回帰テスト: ${passed}件 合格 / ${failed}件 不合格`);
  process.exit(failed ? 1 : 0);
})();
