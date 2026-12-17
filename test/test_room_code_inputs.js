// H-6: 参加コード入力の文字集合検証(協力・PvP 全経路)のテスト
// 入力欄フィルタ・送信前検証・接続関数の内部検証の三重で不正コードを通さないこと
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

(async () => {
  check('スクリプト読み込みエラーなし', loadErrors.length === 0, loadErrors.join(' / '));
  window.STAGES.find(s => s.no === 5).unlocked = true;
  const cb = window.CoopBattle;
  const PRC = window.PvpRoomCode;
  check('検証フックが公開されている', !!cb && !!PRC && typeof cb._joinRoom === 'function' && typeof PRC.connect === 'function');

  const toasts = [];
  window.showToast = (msg) => { toasts.push(String(msg)); };
  ev('showToast = window.showToast;');
  const wsUrls = [];
  window.WebSocket = class {
    constructor(url) { wsUrls.push(String(url)); this.readyState = 0; this.listeners = {}; }
    addEventListener(type, fn) { this.listeners[type] = fn; }
    send() {}
    close() {}
  };

  // ---- 協力: 検証器(発行集合 ABCDEFGHJKMNPQRSTUVWXYZ23456789、受付は L も可) ----
  check('H-6協力: 小文字は大文字化して通る', cb._validateCode('abc234').ok === true && cb._validateCode('abc234').code === 'ABC234');
  check('H-6協力: 前後の空白は取り除かれる', cb._validateCode('  ABC234 ').ok === true);
  check('H-6協力: 4文字の旧コードは通らない', cb._validateCode('AB23').ok === false && cb._validateCode('AB23').reason.includes('6文字'));
  check('H-6協力: 旧4文字コードは受付終了と新しいコードの聞き方を案内する',
    cb._validateCode('AB23').reason.includes('旧4文字の部屋コードは使えなくなりました')
    && cb._validateCode('AB23').reason.includes('ホストに6文字の新しい部屋コードを聞いてください'),
    cb._validateCode('AB23').reason);
  for (const ch of ['I', 'O', '0', '1']) {
    const r = cb._validateCode(`AB${ch}234`);
    check(`H-6協力: 受付集合に無い「${ch}」は理由付きで拒否`, r.ok === false && r.reason.includes(`「${ch}」`), r.reason);
  }
  check('H-6協力: 受付では L も通る(発行はしない)', cb._validateCode('ABL234').ok === true);
  check('H-6協力: 記号は拒否', cb._validateCode('AB-234').ok === false);
  check('H-6協力: 3文字は拒否', cb._validateCode('AB2').ok === false && cb._validateCode('AB2').reason.includes('6文字'));
  check('H-6協力: 7文字は拒否', cb._validateCode('ABC2345').ok === false && cb._validateCode('ABC2345').reason.includes('6文字'));
  check('H-6協力: 空は拒否', cb._validateCode('').ok === false);

  // ---- 協力: 接続関数の内部検証(入力欄を経由しない経路でも塞ぐ) ----
  toasts.length = 0;
  cb._joinRoom('abio23');
  check('H-6協力: 不正コードでは接続しない', wsUrls.length === 0 && cb._session() === null);
  check('H-6協力: 不正コードの理由が表示される', toasts.some((t) => t.includes('使えない')), toasts.join('/'));
  cb._joinRoom('AB2');
  check('H-6協力: 短すぎるコードでは接続しない', wsUrls.length === 0 && cb._session() === null);
  cb._joinRoom('abc234');
  check('H-6協力: 正しいコードで接続する(大文字化)', wsUrls.length === 1 && wsUrls[0].includes('code=ABC234'), wsUrls.join(','));
  check('H-6協力: セッションのコードが正規化される', !!cb._session() && cb._session().code === 'ABC234');
  cb._close();

  // ---- 協力: ロビー入力欄の経路 ----
  cb._renderLobby();
  // 2026/12/12 作り直し: コード入力は「遊び方」画面にある
  [...document.querySelectorAll('.coop-screen-tab')].find((b) => b.dataset.tabKey === 'play').click();
  const codeInput = document.querySelector('.coop-code-input');
  check('H-6協力: ロビー入力欄がある', !!codeInput);
  codeInput.value = 'l0o1i2';
  codeInput.dispatchEvent(new window.Event('input', { bubbles: true }));
  check('H-6協力: 入力時に大文字化＋文字種フィルタ(Lは受付可)', codeInput.value === 'L2', codeInput.value);
  // 入力イベントを経由せず不正値を入れて参加を押しても送信前に止まる
  codeInput.value = 'ABIO23';
  [...document.querySelectorAll('.coop-entry-btn')].find((b) => b.textContent === '参加する').click();
  const codeError = document.querySelector('.coop-code-error');
  check('H-6協力: 不正コードは送信前に理由表示', !!codeError && codeError.hidden === false && codeError.textContent.includes('使えない'),
    codeError && codeError.textContent);
  check('H-6協力: 不正コードでは部屋に入らない', cb._session() === null && wsUrls.length === 1);
  codeInput.value = 'k7qx2m';
  codeInput.dispatchEvent(new window.Event('input', { bubbles: true }));
  [...document.querySelectorAll('.coop-entry-btn')].find((b) => b.textContent === '参加する').click();
  check('H-6協力: 正しいコードで参加できる', wsUrls.length === 2 && wsUrls[1].includes('code=K7QX2M'), wsUrls.join(','));
  cb._close();

  // ---- PvP: 検証器(生成集合 ABCDEFGHJKLMNPQRSTUVWXYZ23456789) ----
  check('H-6 PvP: LがあってもOがあれば不可', PRC.validate('ABLO23').ok === false);
  check('H-6 PvP: Lだけなら通る', PRC.validate('ABL234').ok === true);
  for (const ch of ['I', 'O', '0', '1']) {
    const r = PRC.validate(`AB${ch}234`);
    check(`H-6 PvP: 生成集合に無い「${ch}」は理由付きで拒否`, r.ok === false && r.reason.includes(`「${ch}」`), r.reason);
  }
  check('H-6 PvP: 7文字は拒否', PRC.validate('ABC2345').ok === false);
  check('H-6 PvP: 旧4文字コードは受付終了と新しいコードの聞き方を案内する',
    PRC.validate('AB23').ok === false
    && PRC.validate('AB23').reason.includes('旧4文字の部屋コードは使えなくなりました')
    && PRC.validate('AB23').reason.includes('ホストに6文字の新しい部屋コードを聞いてください'),
    PRC.validate('AB23').reason);
  check('H-6: 受付は協力・PvPともL可(発行集合だけ協力がLなし)', cb._validateCode('ABL234').ok === true && PRC.validate('ABL234').ok === true);

  // ---- PvP: 接続関数の内部検証 ----
  const pvpStatus = () => document.getElementById('pvp-room-status').textContent;
  const wsBefore = wsUrls.length;
  PRC.connect('abio23');
  check('H-6 PvP: 不正コードでは接続しない', wsUrls.length === wsBefore);
  check('H-6 PvP: 不正コードの理由が表示される', pvpStatus().includes('使えない'), pvpStatus());
  PRC.connect('AB2');
  check('H-6 PvP: 短すぎるコードでは接続しない', wsUrls.length === wsBefore && pvpStatus().includes('6文字'), pvpStatus());
  PRC.connect('k7qx2m');
  check('H-6 PvP: 正しいコードで接続する(大文字化)', wsUrls.length === wsBefore + 1 && wsUrls[wsBefore].includes('code=K7QX2M'), wsUrls.join(','));

  // ---- PvP: 入力欄の経路 ----
  const pvpInput = document.getElementById('pvp-room-code');
  pvpInput.value = 'i0o1ab';
  pvpInput.dispatchEvent(new window.Event('input', { bubbles: true }));
  check('H-6 PvP: 入力時に大文字化＋文字種フィルタ', pvpInput.value === 'AB', pvpInput.value);
  pvpInput.value = 'ABIO23';
  document.getElementById('pvp-join-room').click();
  check('H-6 PvP: 不正コードは送信前に理由表示', pvpStatus().includes('使えない'), pvpStatus());

  console.log(`\n結果: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
