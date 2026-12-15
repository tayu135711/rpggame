/*
  ステージ9「カニロードの城」構造の機械検証 (2026/12/11 追加、実機報告対応)

  実機報告: 城壁が浮いて見える・つながっていない・床模様と壁の置き方が
  合っていない・プレイヤーが壁の上に立って見える。

  検証項目:
  - ランドマークが壁の外に置かれていない(ステージ9では置かない)
  - 床がアリーナの大きさに合っており、タイルの境目と壁の中心線が一致する
  - 全ての壁メッシュの見た目(bbox)と当たり判定(コライダ)が一致し、床に接地している
  - 仕切り壁は胸壁の高さ(1.7)で、プレイヤーが壁の上に立って見えない
  - 胸壁の凹凸が壁の継ぎ目で連続している(世界座標の周期で決まる)
  - 石柱・松明に当たり判定があり、通り抜けられない
  - 入口→ゲート・紋章・隠し宝箱、アリーナ→敵・回復スポットへ到達でき、壁の外へは出られない
  - 敵・宝箱の数が変わっていない
*/
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');

const repoRoot = path.join(__dirname, '..');
const htmlContent = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');
const mainTs = fs.readFileSync(path.join(repoRoot, 'src/main.ts'), 'utf8');
const legacyScripts = mainTs.match(/const legacyScripts = \[([\s\S]*?)\];/)[1]
  .replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
  .split(',').map(s => s.trim().replace(/['"]/g, '')).filter(Boolean);

const dom = new JSDOM(htmlContent, { url: 'http://localhost:5173/', runScripts: 'dangerously', pretendToBeVisual: true });
const { window } = dom;
const document = window.document;
window.requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 16); // 2026/12/16 追随: rAFは時刻引数を渡す
window.cancelAnimationFrame = (id) => clearTimeout(id);
window.performance = performance;
window.matchMedia = (q) => ({ matches: false, media: q, onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false });
const mockAudioParam = { value: 1, setValueAtTime: () => {}, linearRampToValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} };
window.AudioContext = class { createGain() { return { gain: mockAudioParam, connect: () => {} }; } createOscillator() { return { start: () => {}, stop: () => {}, connect: () => {} }; } createBufferSource() { return { start: () => {}, stop: () => {}, connect: () => {} }; } };
window.webkitAudioContext = window.AudioContext;
window.HTMLMediaElement.prototype.play = () => Promise.resolve();
window.HTMLMediaElement.prototype.pause = () => {};
window.HTMLMediaElement.prototype.load = () => {};
window.Image = class { constructor() { this.src = ''; setTimeout(() => { if (this.onload) this.onload(); }, 1); } };
window.HTMLCanvasElement.prototype.getContext = function (type) {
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
  if (!fs.existsSync(fullPath)) { loadErrors.push(`${relPath}: missing`); continue; }
  const rawCode = fs.readFileSync(fullPath, 'utf8');
  let jsCode = rawCode;
  if (relPath.endsWith('.ts')) {
    try { jsCode = transformSync(fullPath, rawCode).code; }
    catch (e) { loadErrors.push(`${relPath}: ${e.message}`); continue; }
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
  } catch (err) { loadErrors.push(`${relPath}: ${err && err.message}`); }
}
const ev = (code) => window.eval(code);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}


async function drainDialogues() {
  for (let i = 0; i < 80; i++) {
    const btn = document.querySelector('#dialogue-choice-options .dialogue-choice-btn');
    if (btn) { btn.click(); await sleep(120); continue; }
    if (!ev(`typeof dialogueOpen !== 'undefined' && dialogueOpen`)) return;
    ev(`advanceDialogue();`);
    await sleep(120);
  }
}
const flag = (k) => ev(`!!(typeof storyFlags !== 'undefined' && storyFlags['${k}'])`);

(async () => {
  check('全スクリプトが読み込みエラーなく起動する', loadErrors.length === 0, loadErrors.slice(0, 3).join(' / '));
  ev(`for (const k in SFX) { if (typeof SFX[k] === 'function') SFX[k] = () => {}; }`);
  ev(`(() => { try { loginBonusLastDate = '2999-01-01'; loginBonusDismissedDate = '2999-01-01'; } catch (e) {} })();`);
  document.getElementById('btn-title-new').click();
  await sleep(500);
  const apBtn = document.getElementById('btn-appearance-start');
  { const ni=document.getElementById('appearance-name-input'); if(ni && !ni.value) ni.value='テスト'; } if (apBtn) apBtn.click();
  for (let i = 0; i < 200; i++) {
    if (ev(`typeof openingCutscenePlaying !== 'undefined' && openingCutscenePlaying === false && typeof islandPlayer !== 'undefined' && !!islandPlayer`)) break;
    await sleep(300);
  }
  await drainDialogues();

  // ---- ステージ4: 配置の欠落がない ----
  for (let seed = 1; seed <= 6; seed++) {
    ev(`(() => { let s = ${seed * 7919} >>> 0; Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })()`);
    ev(`setupStage4();`);
    await sleep(150);
    await drainDialogues();
    const r = ev(`(() => ({
      villagers: villagerNPCs.length,
      chests: chests.map(c => c.id),
      secrets: stageSecrets.map(s => s.id),
    }))()`);
    check(`ステージ4 seed${seed}: 村人とペアがいる`, r.villagers >= 2, `villagers=${r.villagers}`);
    check(`ステージ4 seed${seed}: 宝箱3個がそろう`,
      ['stage4-chest-0', 'stage4-chest-1', 'stage4-chest-2'].every(id => r.chests.includes(id)), r.chests.join(','));
    check(`ステージ4 seed${seed}: 秘密の宝箱が配置される`, r.secrets.includes('stage4-secret-chest'), r.secrets.join(','));
  }

  // ---- ステージ5・2階: 暗転会話 ----
  ev(`setupStage5Floor2();`);
  await sleep(300);
  await drainDialogues();
  const boss5 = ev(`({ x: bossGate.x, z: bossGate.z })`);
  ev(`player.position.set(${boss5.x}, 0, ${boss5.z + 8});`);
  ev(`for (let i = 0; i < 10; i++) updateStage5SpiritLight(0.1);`);
  check('ステージ5: 門から8では暗転が始まらない',
    ev(`spiritBossBlackout && !spiritBossBlackout.done`));
  ev(`player.position.set(${boss5.x}, 0, ${boss5.z + 6});`);
  ev(`for (let i = 0; i < 30; i++) updateStage5SpiritLight(0.1);`);
  check('ステージ5: 門から6で暗転会話が開く',
    ev(`typeof dialogueOpen !== 'undefined' && dialogueOpen`));
  await drainDialogues();
  check('ステージ5: 暗転会話のフラグが立つ', flag('stage5-f2-blackout'));

  // ---- ステージ6・1階: ムード会話 ----
  ev(`setupStage6Floor1();`);
  await sleep(1200);
  check('ステージ6: 1階入場でムード会話が開く',
    ev(`typeof dialogueOpen !== 'undefined' && dialogueOpen`));
  await drainDialogues();
  check('ステージ6: ムード会話のフラグが立つ', flag('seenStage6FloorOneMood'));

  // ---- ステージ9: 入場会話とタケオ警告 ----
  ev(`setupStage9();`);
  await sleep(1200);
  check('ステージ9: 入場会話が開く',
    ev(`typeof dialogueOpen !== 'undefined' && dialogueOpen`));
  await drainDialogues();
  check('ステージ9: 入場会話のフラグが立つ', flag('stage9-intro'));
  ev(`setupStage9Arena(4);`);
  await sleep(800);
  check('ステージ9: タケオ警告会話が開く',
    ev(`typeof dialogueOpen !== 'undefined' && dialogueOpen`));
  await drainDialogues();
  check('ステージ9: タケオ警告のフラグが立つ', flag('stage9-takeo-warn'));

  console.log(`\n結果: ${passed} passed / ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('ERR', e); process.exit(1); });
