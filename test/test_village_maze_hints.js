/*
  村で迷宮のヒントが誤発火しないことの回帰テスト (2026/12/09 追加)

  背景: ステージ1は村マップから始まるが、村でも currentMapMode='stage'・
  currentStageNo=1・stage1Floor=1 を満たすため、村でプレイヤーが迷宮座標
  cellToWorldX(4), cellToWorldZ(3) の近く(階段・看板のあたり)へ行くと
  橋ヒント会話が村で開いてしまっていた(ユーザーの実機報告)。
  ステージ3のデジャヴ表示も、タイマー初期値0のため村で即発火していた。

  検証項目:
  - ステージ1の村では橋ヒント・ろうそくヒントが発火しない
  - ステージ1の迷宮1階では橋ヒント・ろうそくヒントが従来どおり発火する
  - 迷宮から村へ戻ったあともヒントが発火しない
  - ステージ3の村ではデジャヴ表示が発火せず、迷宮1階では発火する

  実行方法: node test/test_village_maze_hints.js
*/
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');

const repoRoot = path.join(__dirname, '..');
const htmlContent = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');

const mainTs = fs.readFileSync(path.join(repoRoot, 'src/main.ts'), 'utf8');
const scriptListMatch = mainTs.match(/const legacyScripts = \[([\s\S]*?)\];/);
if (!scriptListMatch) { console.error('legacyScripts not found in src/main.ts'); process.exit(1); }
const legacyScripts = scriptListMatch[1]
  .replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
  .split(',').map(s => s.trim().replace(/['"]/g, '')).filter(Boolean);

const dom = new JSDOM(htmlContent, {
  url: 'http://localhost:5173/',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
});
const { window } = dom;
const document = window.document;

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
  createGain() { return { gain: mockAudioParam, connect: () => {} }; }
  createOscillator() { return { start: () => {}, stop: () => {}, connect: () => {}, frequency: mockAudioParam }; }
  createBufferSource() { return { start: () => {}, stop: () => {}, connect: () => {} }; }
};
window.webkitAudioContext = window.AudioContext;
window.HTMLMediaElement.prototype.play = () => Promise.resolve();
window.HTMLMediaElement.prototype.pause = () => {};
window.HTMLMediaElement.prototype.load = () => {};
window.Image = class {
  constructor() { this.src = ''; setTimeout(() => { if (this.onload) this.onload(); }, 1); }
};
window.HTMLCanvasElement.prototype.getContext = function (type, ...args) {
  if (type === '2d') {
    return new Proxy({
      fillRect: () => {}, clearRect: () => {}, strokeRect: () => {},
      getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(Math.max(4, (w | 0) * (h | 0) * 4)), width: w, height: h }),
      putImageData: () => {}, createImageData: (w, h) => ({ data: new Uint8ClampedArray(Math.max(4, (w | 0) * (h | 0) * 4)), width: w, height: h }),
      setTransform: () => {}, drawImage: () => {}, save: () => {}, fillText: () => {}, restore: () => {},
      beginPath: () => {}, moveTo: () => {}, lineTo: () => {}, closePath: () => {}, stroke: () => {}, fill: () => {},
      arc: () => {}, measureText: () => ({ width: 10 }), transform: () => {}, rect: () => {}, clip: () => {},
    }, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' ? () => ({ addColorStop: () => {} }) : undefined)), set: (t, k, v) => { t[k] = v; return true; } });
  }
  return null;
};

const loadErrors = [];
for (const relPath of legacyScripts) {
  const fullPath = path.join(repoRoot, relPath);
  if (!fs.existsSync(fullPath)) { loadErrors.push(`${relPath}: ファイルが無い`); continue; }
  const rawCode = fs.readFileSync(fullPath, 'utf8');
  let jsCode = rawCode;
  if (relPath.endsWith('.ts')) {
    try { jsCode = transformSync(fullPath, rawCode).code; }
    catch (e) { loadErrors.push(`${relPath}: transpile失敗 ${e.message}`); continue; }
  }
  try {
    const scriptEl = document.createElement('script');
    scriptEl.textContent = jsCode;
    document.head.appendChild(scriptEl);
    if (relPath.includes('three.min.js') && window.THREE) {
      window.THREE.WebGLRenderer = function (opts) {
        return {
          domElement: (opts && opts.canvas) || document.createElement('canvas'),
          setSize: () => {}, setPixelRatio: () => {}, getPixelRatio: () => 1,
          setClearColor: () => {}, getClearColor: () => new window.THREE.Color(0),
          getClearAlpha: () => 1, render: () => {}, dispose: () => {},
          shadowMap: { enabled: false }, outputEncoding: 3001,
          capabilities: { isWebGL2: false },
          getSize: (t) => { if (t) { t.x = 800; t.y = 600; return t; } return { width: 800, height: 600 }; },
          getDrawingBufferSize: (t) => { if (t) { t.x = 800; t.y = 600; return t; } return { width: 800, height: 600 }; },
          setRenderTarget: () => {}, getRenderTarget: () => null, clear: () => {}, getContext: () => ({}),
        };
      };
    }
  } catch (err) {
    loadErrors.push(`${relPath}: ${err && err.message}`);
  }
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const ev = (code) => window.eval(code);
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

async function drainDialogues() {
  // 会話を読み進めつつ、「会話が閉じた状態が1秒続く」まで見届ける。
  // 遅れて開く会話(村チュートリアル・階のにおい等、数百ms後の予約表示)を
  // 拾い損ねると、無関係の会話が開いた状態で判定してしまうため。
  const t0 = Date.now();
  let quietSince = null;
  while (Date.now() - t0 < 30000) {
    const busy = ev(`(typeof dialogueOpen !== 'undefined' && dialogueOpen) || (typeof isDialogueStartPending === 'function' && isDialogueStartPending())`);
    if (busy) {
      quietSince = null;
      // 選択肢つきの会話は advanceDialogue では進まないため、先頭の選択肢を選ぶ
      const clicked = ev(`(() => { const b = document.querySelector('.dialogue-choice-btn'); if (b) { b.click(); return true; } return false; })()`);
      if (!clicked && ev(`typeof dialogueOpen !== 'undefined' && dialogueOpen`)) ev(`advanceDialogue();`);
      await sleep(90);
    } else {
      if (quietSince === null) quietSince = Date.now();
      if (Date.now() - quietSince >= 1000) return;
      await sleep(120);
    }
  }
}

(async () => {
  for (let i = 0; i < 100; i++) {
    if (ev(`typeof setupStage1 === 'function' && typeof scene !== 'undefined' && !!scene && typeof window.player !== 'undefined' && !!window.player`)) break;
    await sleep(200);
  }
  check('ゲームが読み込める', loadErrors.length === 0, loadErrors.slice(0, 3).join(' / '));
  // jsdomのAudioContextモックは不完全で効果音でエラーになるため無音にする(e2eスモークと同じ流儀)
  ev(`for (const k in SFX) { if (typeof SFX[k] === 'function') SFX[k] = () => {}; }`);

  /* ---- ステージ1: 村ではヒントが発火しない ---- */
  ev(`setupStage1();`);
  await sleep(300);
  await drainDialogues();
  check('ステージ1の村に入れている', ev(`isCurrentVillage === true && currentStageNo === 1 && stage1Floor === 1`));

  const villageBridge = ev(`(() => {
    storyFlags.seenStage1BridgeHint = false;
    storyFlags.seenStage1CandleHint = false;
    stage1HintCooldownUntil = 0;
    window.player.position.set(cellToWorldX(4), 0, cellToWorldZ(3));
    updateStage1FieldObjects();
    return JSON.stringify({ dialogue: !!dialogueOpen, bridge: !!storyFlags.seenStage1BridgeHint, candle: !!storyFlags.seenStage1CandleHint });
  })()`);
  const vb = JSON.parse(villageBridge);
  check('村で橋ヒントの発火地点に立っても会話が開かない', vb.dialogue === false && vb.bridge === false, villageBridge);
  await drainDialogues();

  const villageCandle = ev(`(() => {
    storyFlags.seenStage1CandleHint = false;
    stage1HintCooldownUntil = 0;
    const cell = SPONGE_CANDLE_CELLS[0];
    window.player.position.set(cellToWorldX(cell.c), 0, cellToWorldZ(cell.r));
    updateStage1FieldObjects();
    return JSON.stringify({ dialogue: !!dialogueOpen, candle: !!storyFlags.seenStage1CandleHint });
  })()`);
  const vc = JSON.parse(villageCandle);
  check('村でろうそくヒントの発火地点に立っても会話が開かない', vc.dialogue === false && vc.candle === false, villageCandle);
  await drainDialogues();

  /* ---- ステージ1: 迷宮1階ではヒントが発火する ---- */
  ev(`setupStage1Floor1();`);
  await sleep(300);
  await drainDialogues();
  check('迷宮1階に入れている', ev(`isCurrentVillage === false && stage1Floor === 1`));

  const mazeBridge = ev(`(() => {
    storyFlags.seenStage1BridgeHint = false;
    storyFlags.seenStage1CandleHint = false;
    stage1HintCooldownUntil = 0;
    window.player.position.set(cellToWorldX(4), 0, cellToWorldZ(3));
    updateStage1FieldObjects();
    return JSON.stringify({ dialogue: !!dialogueOpen, bridge: !!storyFlags.seenStage1BridgeHint });
  })()`);
  const mb = JSON.parse(mazeBridge);
  check('迷宮1階で橋ヒントが発火する', mb.dialogue === true || mb.bridge === true, mazeBridge);
  await drainDialogues();

  const mazeCandle = ev(`(() => {
    storyFlags.seenStage1CandleHint = false;
    stage1HintCooldownUntil = 0;
    const cell = SPONGE_CANDLE_CELLS[0];
    window.player.position.set(cellToWorldX(cell.c), 0, cellToWorldZ(cell.r));
    updateStage1FieldObjects();
    return JSON.stringify({ dialogue: !!dialogueOpen, candle: !!storyFlags.seenStage1CandleHint });
  })()`);
  const mc = JSON.parse(mazeCandle);
  check('迷宮1階でろうそくヒントが発火する', mc.dialogue === true || mc.candle === true, mazeCandle);
  await drainDialogues();

  /* ---- 迷宮から村へ戻っても発火しない ---- */
  ev(`setupStage1();`);
  await sleep(300);
  await drainDialogues();
  const backVillage = ev(`(() => {
    storyFlags.seenStage1BridgeHint = false;
    storyFlags.seenStage1CandleHint = false;
    stage1HintCooldownUntil = 0;
    window.player.position.set(cellToWorldX(4), 0, cellToWorldZ(3));
    updateStage1FieldObjects();
    return JSON.stringify({ dialogue: !!dialogueOpen, bridge: !!storyFlags.seenStage1BridgeHint });
  })()`);
  const bv = JSON.parse(backVillage);
  check('迷宮から村へ戻ったあとも橋ヒントが発火しない', bv.dialogue === false && bv.bridge === false, backVillage);
  await drainDialogues();

  /* ---- ステージ3: デジャヴ表示 ---- */
  ev(`setupStage3();`);
  await sleep(300);
  await drainDialogues();
  const villageDejavu = ev(`(() => {
    stage3DejavuShownF1 = false;
    stage3DejavuTimerStart = 0;
    updateStage3Dejavu();
    return JSON.stringify({ shown: stage3DejavuShownF1, village: isCurrentVillage });
  })()`);
  const vd = JSON.parse(villageDejavu);
  check('ステージ3の村でデジャヴ表示が発火しない', vd.shown === false, villageDejavu);

  ev(`setupStage3Floor1();`);
  await sleep(300);
  await drainDialogues();
  const mazeDejavu = ev(`(() => {
    stage3DejavuShownF1 = false;
    stage3DejavuTimerStart = 0;
    updateStage3Dejavu();
    return JSON.stringify({ shown: stage3DejavuShownF1, village: isCurrentVillage, dialogue: !!dialogueOpen });
  })()`);
  const md = JSON.parse(mazeDejavu);
  check('ステージ3の迷宮1階でデジャヴ表示が発火する', md.shown === true, mazeDejavu);

  console.log(`\n結果: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('テスト失敗:', e); process.exit(1); });
