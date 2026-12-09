// 協力ボスロビー作り直し(B)のテスト: ボスカード描画・未解放表示・コード検証の再利用・開始ボタンの準備状態・コピー・ロビー再描画
// 協力ボス戦を通常戦闘画面で戦う統合(A)のテスト:
// スナップショット拡張・意図キャプチャ→解決→再生でHPが権威stateと一致すること・
// 実パーティを汚さないこと・部屋コード6文字化/検証(H-1/H-2協力側)・容量ガード(H-3)
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const mainTs = fs.readFileSync(path.join(root, 'src/main.ts'), 'utf8');
const scriptListMatch = mainTs.match(/const legacyScripts = \[([\s\S]*?)\];/);
const cleanedListStr = scriptListMatch[1].replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
const legacyScripts = cleanedListStr
  .split(',')
  .map(s => s.trim().replace(/['"]/g, ''))
  .filter(Boolean);

const dom = new JSDOM(indexHtml, {
  url: 'https://tayu135711.github.io/kuutabi/',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
});
const { window } = dom;
const { document } = window;

window.performance = performance;
window.Image = class {
  constructor() {
    this.src = '';
    setTimeout(() => { if (this.onload) this.onload(); }, 1);
  }
};
window.HTMLCanvasElement.prototype.getContext = function (type) {
  if (type === '2d') {
    return {
      fillRect() {}, clearRect() {}, strokeRect() {}, drawImage() {}, putImageData() {},
      getImageData: () => ({ data: new Uint8ClampedArray(4) }),
      createImageData: () => [],
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
      measureText: () => ({ width: 10 }),
      save() {}, restore() {}, translate() {}, scale() {}, rotate() {},
      beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {},
      fill() {}, stroke() {}, fillText() {}, strokeText() {}, setTransform() {},
    };
  }
  return null;
};
window.HTMLCanvasElement.prototype.toDataURL = () => 'data:image/png;base64,AAAA';
window.matchMedia = (query) => ({
  matches: false, media: query, onchange: null,
  addListener: () => {}, removeListener: () => {},
  addEventListener: () => {}, removeEventListener: () => {},
  dispatchEvent: () => false,
});
window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
window.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
window.scrollTo = () => {};
window.AudioContext = class {
  constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; this.sampleRate = 44100; }
  createOscillator() { const n = { connect: () => n, start() {}, stop() {}, frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, type: 'sine' }; return n; }
  createGain() { const n = { connect: () => n, gain: { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} } }; return n; }
  createBuffer() { return { getChannelData: () => new Float32Array(8) }; }
  createBufferSource() { const n = { connect: () => n, start() {}, stop() {}, buffer: null }; return n; }
  createBiquadFilter() { const n = { connect: () => n, frequency: { value: 0 }, Q: { value: 0 }, type: 'lowpass' }; return n; }
  resume() { return Promise.resolve(); }
};
window.webkitAudioContext = window.AudioContext;
window.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 16);
window.cancelAnimationFrame = (id) => clearTimeout(id);
window.navigator.vibrate = () => true;

const { transformSync } = require('rolldown/experimental');
const loadErrors = [];
for (const relPath of legacyScripts) {
  const fullPath = path.join(root, relPath);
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

let passed = 0, failed = 0;
function check(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? ' => ' + detail : ''}`); }
}

const ev = (code) => window.eval(code);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const q = (sel) => document.querySelector(sel);
const qa = (sel) => Array.from(document.querySelectorAll(sel));
const click = (el) => { if (el) el.dispatchEvent(new window.MouseEvent('click', { bubbles: true })); };

(async () => {
  check('スクリプト読み込みエラーなし', loadErrors.length === 0, loadErrors.join(' / '));
  const cb = window.CoopBattle;
  check('CoopBattleが公開されている', !!cb);
  check('isDialogueOpenNowが公開されている', typeof window.isDialogueOpenNow === 'function');

  window.CloudSave = {
    isReady: () => true,
    apiBase: () => 'https://example.invalid',
    deviceId: () => 'test-device',
    api: async () => ({ status: 200, body: { eligible: true, partyRegistered: false, wins: 0, losses: 0 } }),
  };
  ev('window.storyFlags = {}');
  window.STAGES.find(s => s.no === 5).unlocked = true;
  const panel = q('#island-menu-dropdown-panel');
  const toggle = q('#btn-island-menu-toggle');
  check('島メニューのトグルとパネルがある', !!panel && !!toggle);

  const setDialogue = (open) => { ev(`dialogueOpen = ${open}`); window.dialogueOpen = open; };

  // ---- 会話中は島メニューが開かない ----
  setDialogue(true);
  check('会話中フラグが立つ', window.isDialogueOpenNow() === true);
  click(toggle);
  check('会話中にトグルを押してもメニューが開かない', !panel.classList.contains('open'));
  setDialogue(false);
  click(toggle);
  check('会話が終わればメニューが開く', panel.classList.contains('open'));
  setDialogue(true);
  click(toggle);
  check('会話中でも開いているメニューは閉じられる', !panel.classList.contains('open'));
  setDialogue(false);

  // ---- 会話中は協力ロビーが開かない ----
  setDialogue(true);
  cb.openLobby();
  check('会話中に協力入口を押してもロビーが開かない', !q('#coop-modal') || q('#coop-modal').hidden === true);
  setDialogue(false);
  cb.openLobby();
  check('会話が終われば協力ロビーが開く', !!q('#coop-modal') && q('#coop-modal').hidden === false);

  // ---- 会話中はアリーナ・機能別画面が開かない ----
  setDialogue(true);
  window.onlineOpenArena();
  check('会話中にアリーナが開かない', !q('#arena-modal') || q('#arena-modal').hidden === true);
  window.onlineOpenAnnouncements();
  check('会話中にお知らせが開かない', !q('#announcements-modal') || q('#announcements-modal').hidden === true);
  window.onlineOpenPresents();
  check('会話中にプレゼントが開かない', !q('#presents-modal') || q('#presents-modal').hidden === true);
  window.onlineOpenFeedback();
  check('会話中にご意見箱が開かない', !q('#feedback-modal') || q('#feedback-modal').hidden === true);
  setDialogue(false);
  window.onlineOpenArena();
  // 2026/12/09 追加(会話選択肢の拡大): 初回は案内会話を先に流すので、選んで進める
  for (let i = 0; i < 40; i++) {
    const m = q('#arena-modal');
    if (m && m.hidden === false) break;
    if (window.dialogueChoiceOpen) {
      const opt = q('#dialogue-choice-options button[data-idx="0"]');
      if (opt) click(opt);
    } else if (typeof window.advanceDialogue === 'function') {
      window.advanceDialogue();
    }
    await sleep(30);
  }
  check('会話が終わればアリーナが開く', !!q('#arena-modal') && q('#arena-modal').hidden === false);

  // ---- 戦闘開始時の掃除: 開いているモーダルが閉じ、開き直せる ----
  check('戦闘開始(startBattle)がモーダル掃除を呼ぶ', /closeAllVisibleOverlays/.test(ev('String(startBattle)')));
  window.closeAllVisibleOverlays();
  check('掃除で協力モーダルが閉じる', q('#coop-modal').hidden === true || q('#coop-modal').style.display === 'none');
  check('掃除でアリーナモーダルが閉じる', q('#arena-modal').hidden === true || q('#arena-modal').style.display === 'none');
  cb.openLobby();
  check('掃除の後に協力ロビーを開き直せる', q('#coop-modal').hidden === false && q('#coop-modal').style.display !== 'none');
  window.onlineOpenArena();
  check('掃除の後にアリーナを開き直せる', q('#arena-modal').hidden === false && q('#arena-modal').style.display !== 'none');

  // ---- 協力以外の戦闘開始で協力戦闘画面が閉じる ----
  check('CoopBattle.exitBattleScreenが公開されている', typeof cb.exitBattleScreen === 'function');
  check('startBattleが協力以外の戦闘で協力画面を閉じる', /exitBattleScreen/.test(ev('String(startBattle)')));
  window.coopBattleActive = true;
  cb.exitBattleScreen();
  check('協力戦闘アクティブが解除される', window.coopBattleActive === false);
  check('協力戦闘の表示用ファイターが戻る', window.coopBattleFighters === undefined);

  console.log(`\n結果: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
