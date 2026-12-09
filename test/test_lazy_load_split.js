/*
  後読み分割の回帰テスト (2026/12/04 追加・第2段で拡張)

  src/main.ts の legacyScripts は「コア集合(〜js/main.ts)」と「後読み分
  (ステージ用モデル・迷路・戦闘・対戦・画質設定・見た目選択)」に分かれ、
  タイトルはコアだけで操作可能になる。島へ入る操作は js/main.ts の関所
  waitForFullGameScripts が全本の完了を待つ。このテストは:
    (1) 一覧の境界が崩れていないこと(静的チェック)
    (2) 関所の配線が3か所(はじめから/つづきから/エラー復帰)にあること(静的)
    (3) jsdom 上でコアだけ読み込んだ状態では「はじめから」を押しても
        未ロードの見た目選択を呼ばず遷移ローディングで待ち、後読み分が
        そろって関所が開くと処理が続行されること(機能)
    (4) コアだけの状態でタイトル背景の島プレビュー(毎フレーム走る更新)を
        回しても例外が出ないこと(第2段で迷路・モデルを後読みにした際の
        タイトルフェーズの安全性)
  を見張る。jsdom のモックは test_boot_sequence.js と同じ流儀。
*/
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');

const repoRoot = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(repoRoot, p), 'utf8');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

// ---------- (1)(2) 静的チェック ----------
console.log('\n[後読み分割: 静的チェック]');
const entrySrc = read('src/main.ts');
const listMatch = entrySrc.match(/const legacyScripts = \[([\s\S]*?)\];/);
check('src/main.ts から legacyScripts を取り出せる', !!listMatch);
const cleaned = listMatch[1].replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
const legacyScripts = cleaned.split(',').map((s) => s.trim().replace(/['"]/g, '')).filter(Boolean);
const mainIdx = legacyScripts.indexOf('js/main.ts');
const loginIdx = legacyScripts.indexOf('js/login-bonus.ts');
check('js/main.ts は login-bonus.ts の直後(コア集合の末尾)', mainIdx === loginIdx + 1,
  `main=${mainIdx} login=${loginIdx}`);
const LAZY = [
  'js/battle-scene.ts', 'js/battle-camera.ts', 'js/battle-effects.ts', 'js/battle-ui.ts',
  'js/battle-commands.ts', 'js/battle-coop.ts', 'js/battle-skill-log.ts',
  'js/pvp-battle.ts', 'js/online-room.ts', 'js/graphics-settings.ts', 'js/appearance-chooser.ts',
];
check('後読み11ファイル(第1段)はすべて js/main.ts より後ろ',
  LAZY.every((f) => legacyScripts.indexOf(f) > mainIdx),
  LAZY.filter((f) => legacyScripts.indexOf(f) <= mainIdx).join(', '));
// 第2段: ステージ用モデルと迷路一式も後読み。相対順序(sculpt→enemy-types 等)は維持。
const LAZY2 = [
  'js/models-stage1.ts', 'js/models-stage2-3.ts', 'js/models-stage4-5.ts', 'js/models-stage6.ts',
  'js/models-stage7.ts', 'js/models-stage8.ts', 'js/models-stage9.ts', 'js/models-stage11.ts',
  'js/models-stage12.ts', 'js/models-stage14-16.ts', 'js/models-event-wreck.ts',
  'js/models-stage4-5-sculpt.ts', 'js/models-stage6-8-sculpt.ts', 'js/models-stage9-16-sculpt.ts',
  'js/models-enemy-types.ts',
  'js/maze-render.ts', 'js/maze-generate.ts', 'js/hidden-rooms.ts',
  'js/maze-stage1.ts', 'js/maze-stage2.ts', 'js/maze-stage3.ts', 'js/maze-stage4.ts',
  'js/maze-stage5.ts', 'js/maze-stage6.ts', 'js/maze-stage7.ts', 'js/maze-stage8.ts',
  'js/maze-stage9.ts', 'js/maze-stage10.ts', 'js/maze-stage11.ts', 'js/maze-stage12.ts',
  'js/maze-stage13.ts', 'js/maze-stage14-16.ts',
];
check('後読み32ファイル(第2段)はすべて js/main.ts より後ろ',
  LAZY2.every((f) => legacyScripts.indexOf(f) > mainIdx),
  LAZY2.filter((f) => legacyScripts.indexOf(f) <= mainIdx).join(', '));
check('第2段の相対順序が従来どおり(sculpt 群 → enemy-types、maze-generate → hidden-rooms → maze-stage 群)',
  legacyScripts.indexOf('js/models-stage9-16-sculpt.ts') < legacyScripts.indexOf('js/models-enemy-types.ts') &&
  legacyScripts.indexOf('js/models-enemy-types.ts') < legacyScripts.indexOf('js/maze-render.ts') &&
  legacyScripts.indexOf('js/maze-generate.ts') < legacyScripts.indexOf('js/hidden-rooms.ts') &&
  legacyScripts.indexOf('js/hidden-rooms.ts') < legacyScripts.indexOf('js/maze-stage1.ts'));
check('島一式が読み込み時に使うモデル5ファイルはコアに残っている',
  ['js/models-common.ts', 'js/models-trainer.ts', 'js/models-blocky-hero.ts', 'js/models-villagers.ts', 'js/models-scenery.ts']
    .every((f) => legacyScripts.indexOf(f) >= 0 && legacyScripts.indexOf(f) < mainIdx));
check('境界は indexOf で機械的に求めている', entrySrc.includes("legacyScripts.indexOf('js/main.ts')"));
check('入口が gameFullyLoaded / isGameFullyLoaded を公開している',
  entrySrc.includes('gameFullyLoaded') && entrySrc.includes('isGameFullyLoaded'));

const legacyMainSrc = read('js/main.ts');
check('js/main.ts に関所 waitForFullGameScripts がある', legacyMainSrc.includes('function waitForFullGameScripts'));
check('はじめから が関所を通る', legacyMainSrc.includes('waitForFullGameScripts(startNewGameConfirmed)'));
// 2026/12/09 更新: つづきからは読み込み中オーバーレイ付きの runContinue 経由になったため、
// 関所の呼び出し形に合わせて検査する(関所を通ること自体は不変)
check('つづきから が関所を通る', legacyMainSrc.includes('waitForFullGameScripts(runContinue)') && /const runContinue = \(\) => \{[\s\S]*?startContinueGame\(\)/.test(legacyMainSrc));
check('エラー復帰(島に戻る)が関所を通る', legacyMainSrc.includes('waitForFullGameScripts(goIsland)'));
check('リサイズの resizeBattleCanvas は存在確認してから呼ぶ',
  legacyMainSrc.includes("typeof window.resizeBattleCanvas === 'function'"));
const modalSrc = read('js/modal-manager.ts');
check("遷移ローディングに 'start'(ゲームの準備中) がある",
  modalSrc.includes("start: { title: 'ゲームの準備中…'"));

// ---------- (3) jsdom 機能チェック ----------
console.log('\n[後読み分割: jsdom 機能チェック]');
const htmlContent = read('index.html');
const dom = new JSDOM(htmlContent, {
  url: 'http://localhost:5173/',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
});
const { window } = dom;
window.requestAnimationFrame = (fn) => setTimeout(fn, 16);
window.cancelAnimationFrame = (id) => clearTimeout(id);
window.performance = performance;
window.matchMedia = (query) => ({
  matches: false, media: query, onchange: null,
  addListener: () => {}, removeListener: () => {},
  addEventListener: () => {}, removeEventListener: () => {},
  dispatchEvent: () => false,
});
const mockAudioParam = {
  value: 1, setValueAtTime: () => {},
  linearRampToValueAtTime: () => {}, exponentialRampToValueAtTime: () => {},
};
window.AudioContext = class {
  constructor() { this.currentTime = 0; this.destination = { connect: (d) => d }; }
  createGain() { return { gain: mockAudioParam, connect: (d) => d }; }
  createOscillator() { return { start: () => {}, stop: () => {}, connect: (d) => d, frequency: mockAudioParam, type: '' }; }
  createBufferSource() { return { start: () => {}, stop: () => {}, connect: (d) => d }; }
  createBiquadFilter() { return { connect: (d) => d, frequency: mockAudioParam, type: '' }; }
};
window.webkitAudioContext = window.AudioContext;
window.HTMLMediaElement.prototype.play = () => Promise.resolve();
window.HTMLMediaElement.prototype.pause = () => {};
window.HTMLMediaElement.prototype.load = () => {};
window.Image = class {
  constructor() { this.src = ''; setTimeout(() => { if (this.onload) this.onload(); }, 1); }
};
window.HTMLCanvasElement.prototype.getContext = function (type) {
  if (type === '2d') {
    return {
      fillRect: () => {}, clearRect: () => {}, strokeRect: () => {},
      getImageData: () => ({ data: new Uint8ClampedArray(4) }),
      putImageData: () => {}, createImageData: () => [], setTransform: () => {},
      drawImage: () => {}, save: () => {}, fillText: () => {}, restore: () => {},
      beginPath: () => {}, moveTo: () => {}, lineTo: () => {}, closePath: () => {},
      stroke: () => {}, fill: () => {}, arc: () => {},
      measureText: () => ({ width: 10 }),
      transform: () => {}, rect: () => {}, clip: () => {},
    };
  }
  return null;
};

const windowErrors = [];
window.addEventListener('error', (event) => {
  windowErrors.push(String(event.message || event.error || ''));
});

function loadScript(relPath) {
  const fullPath = path.join(repoRoot, relPath);
  const rawCode = fs.readFileSync(fullPath, 'utf8');
  let jsCode = rawCode;
  if (relPath.endsWith('.ts')) jsCode = transformSync(fullPath, rawCode).code;
  const scriptEl = window.document.createElement('script');
  scriptEl.textContent = jsCode;
  window.document.head.appendChild(scriptEl);
  if (relPath.includes('three.min.js') && window.THREE) {
    window.THREE.WebGLRenderer = function (opts) {
      return {
        domElement: (opts && opts.canvas) || window.document.createElement('canvas'),
        setSize: () => {}, setPixelRatio: () => {}, getPixelRatio: () => 1,
        setClearColor: () => {}, getClearColor: () => new window.THREE.Color(0),
        getClearAlpha: () => 1, render: () => {}, dispose: () => {},
        shadowMap: { enabled: false }, outputEncoding: 3001,
        capabilities: { isWebGL2: false },
        getSize: (t) => { if (t) { t.x = 800; t.y = 600; return t; } return { width: 800, height: 600 }; },
        getDrawingBufferSize: (t) => { if (t) { t.x = 800; t.y = 600; return t; } return { width: 800, height: 600 }; },
        setRenderTarget: () => {}, getRenderTarget: () => null, clear: () => {},
        getContext: () => ({}),
      };
    };
  }
}

const coreScripts = legacyScripts.slice(0, mainIdx + 1);
const lazyScripts = legacyScripts.slice(mainIdx + 1);
let coreLoadError = null;
try {
  for (const relPath of coreScripts) loadScript(relPath);
} catch (e) {
  coreLoadError = e;
}
check('コア集合だけを読み込んでも例外なく起動する', !coreLoadError,
  coreLoadError ? String(coreLoadError.stack || coreLoadError) : '');
check('コア時点で見た目選択はまだ無い', typeof window.openAppearanceChooser === 'undefined');
check('コア時点でタイトルのボタンが存在する', !!window.document.getElementById('btn-title-new'));
// 第2段: コア時点で迷路・敵レジストリはまだ無い(分割が実効していることの確認)
check('コア時点で ENEMY_TYPES はまだ無い', typeof window.ENEMY_TYPES === 'undefined');
check('コア時点で迷路生成(setupStage1)はまだ無い', typeof window.setupStage1 === 'undefined');
// (4) タイトル背景の島プレビューをコアだけで回しても壊れないこと。
// animate() のタイトル分岐が毎フレーム呼ぶ更新を直接回し、例外と
// window エラーの新規発生が無いことを見る。
const errorsBeforePreview = windowErrors.length;
let previewError = null;
try {
  for (let i = 0; i < 5; i++) {
    if (typeof window.updateTitleIslandPreview === 'function') window.updateTitleIslandPreview(0.016);
    if (typeof window.updateIslandAtmosphere === 'function') window.updateIslandAtmosphere(0.016);
    if (typeof window.updateWeatherTime === 'function') window.updateWeatherTime(0.016);
  }
} catch (e) {
  previewError = e;
}
check('コアだけでタイトルプレビューの更新を回しても例外が出ない', !previewError,
  previewError ? String(previewError.stack || previewError) : '');
const previewWindowErrors = windowErrors.slice(errorsBeforePreview)
  .filter((m) => /is not defined|is not a function|Cannot read/.test(m));
check('タイトルプレビュー中に未ロード参照のエラーが出ない', previewWindowErrors.length === 0,
  previewWindowErrors.join(' / '));

// 関所APIのスタブ(入口 src/main.ts の代わり)。閉じた状態にする。
let gateOpen = false;
let resolveGate;
window.isGameFullyLoaded = () => gateOpen;
window.gameFullyLoaded = new Promise((resolve) => { resolveGate = resolve; });

const errorsBeforeClick = windowErrors.length;
window.document.getElementById('btn-title-new').click();
const gateErrors = windowErrors.slice(errorsBeforeClick)
  .filter((m) => /openAppearanceChooser|is not defined|is not a function/.test(m));
check('関所が閉じている間は「はじめから」を押しても未ロード機能を呼ばず例外も出ない',
  gateErrors.length === 0, gateErrors.join(' / '));
const transitionEl = window.document.getElementById('scene-transition-screen');
check('関所で待つ間は遷移ローディングが出る',
  !!transitionEl && (transitionEl.classList.contains('is-active') || transitionEl.classList.contains('is-entering')),
  transitionEl ? `class=${transitionEl.className}` : 'no element');

let lazyLoadError = null;
try {
  for (const relPath of lazyScripts) loadScript(relPath);
} catch (e) {
  lazyLoadError = e;
}
check('後読み分も例外なく読み込める', !lazyLoadError,
  lazyLoadError ? String(lazyLoadError.stack || lazyLoadError) : '');
check('後読み後は resizeBattleCanvas が揃う', typeof window.resizeBattleCanvas === 'function');
check('後読み後は ENEMY_TYPES が揃う', typeof window.ENEMY_TYPES !== 'undefined' && Array.isArray(window.ENEMY_TYPES));
check('後読み後は迷路生成(setupStage1)が揃う', typeof window.setupStage1 === 'function');

// 見た目選択は記録用スタブに差し替えて、関所が開いた後の続行だけを見る
let chooserCalled = false;
window.openAppearanceChooser = () => { chooserCalled = true; };
gateOpen = true;
resolveGate();

// ローディングには最低表示時間(2600ms)と消去の後片付け(320ms)があるため、
// 消えるまでポーリングして待つ(固定600msでは消え終わらない)
const hideDeadline = Date.now() + 8000;
const hidePoll = setInterval(() => {
  const hidden = !!transitionEl && !transitionEl.classList.contains('is-active') && !transitionEl.classList.contains('is-entering');
  if ((chooserCalled && hidden) || Date.now() > hideDeadline) {
    clearInterval(hidePoll);
    check('関所が開くと「はじめから」の処理が続行される(見た目選択が呼ばれる)', chooserCalled);
    check('続行後は遷移ローディングが消える', hidden,
      transitionEl ? `class=${transitionEl.className}` : 'no element');
    console.log(`\n結果: ${passed} passed / ${failed} failed`);
    process.exit(failed > 0 ? 1 : 0);
  }
}, 100);
