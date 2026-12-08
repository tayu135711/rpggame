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
const q = (sel) => document.querySelector(sel);
const qa = (sel) => Array.from(document.querySelectorAll(sel));
const click = (el) => { if (el) el.dispatchEvent(new window.MouseEvent('click', { bubbles: true })); };

(async () => {
  check('スクリプト読み込みエラーなし', loadErrors.length === 0, loadErrors.join(' / '));
  const cb = window.CoopBattle;
  check('CoopBattleが公開されている', !!cb);

  // ---- 偽WebSocketとタイマー捕捉 ----
  const wsInstances = [];
  class FakeWebSocket {
    static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
    constructor(url) { this.url = url; this.readyState = 0; this.sent = []; this.listeners = {}; wsInstances.push(this); }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    dispatch(type, ev = {}) { (this.listeners[type] || []).forEach((fn) => fn(ev)); }
    send(data) { this.sent.push(data); }
    close() { this.readyState = 3; this.dispatch('close', { code: 1000 }); }
  }
  window.WebSocket = FakeWebSocket;
  const intervals = new Map();
  let nextTimerId = 1;
  const realSetInterval = window.setInterval;
  const realClearInterval = window.clearInterval;
  window.setInterval = (fn, ms) => { const id = nextTimerId++; intervals.set(id, { fn, ms }); return id; };
  window.clearInterval = (id) => { intervals.delete(id); };
  const pingIntervals = () => Array.from(intervals.values()).filter((t) => t.ms === 25000);

  window.CloudSave = { isReady: () => true, apiBase: () => 'https://example.invalid' };
  ev('window.storyFlags = {}');
  window.STAGES.find(s => s.no === 5).unlocked = true;
  const fakeFighters = [
    { name: '主人公', isTrainer: true, appearance: 'cap', gender: 'girl', form: 'human', formColor: 0, skin: 'c', element: 'light', level: 20, hp: 380, maxHp: 400, atk: 60, mp: 25, maxMp: 30, equips: { '頭': null, '服': null, '足': null } },
    { name: 'チョコ', element: 'dark', level: 18, hp: 300, maxHp: 350, atk: 45, mp: 20, maxMp: 28, equips: { '頭': null, '服': null, '足': null }, typeRef: { name: 'チョコドロップ', element: 'dark', build: () => new window.THREE.Group(), skillProfile: { role: 'attack', name: 'チョコスラッシュ', dmgMult: 1.3, mpCost: 8, effectElement: 'dark', motion: 'slash', desc: 'テスト技' } } },
  ];
  window.getPlayerFighters = () => fakeFighters;
  window.TRAINER = fakeFighters[0];

  // ---- H-8: PvP ping ----
  ev("pvpConnect('ABC234')");
  const pvpWs = wsInstances[wsInstances.length - 1];
  check('PvP接続でWebSocketが作られる', !!pvpWs);
  pvpWs.readyState = 1;
  pvpWs.dispatch('open');
  check('PvP接続中に25秒pingタイマーが起動する', pingIntervals().length === 1, String(pingIntervals().length));
  pingIntervals()[0].fn();
  check('PvP pingが {"type":"ping"} で送られる', pvpWs.sent.includes('{"type":"ping"}'), pvpWs.sent.join(','));
  pvpWs.dispatch('open');
  check('PvP pingタイマーが二重起動しない', pingIntervals().length === 1, String(pingIntervals().length));
  pvpWs.dispatch('close', { code: 1006 });
  check('PvP切断でpingタイマーが止まる', pingIntervals().length === 0, String(pingIntervals().length));

  // ---- H-9: PvP未知メッセージ ----
  ev("pvpConnect('ABC234')");
  const pvpWs2 = wsInstances[wsInstances.length - 1];
  pvpWs2.readyState = 1;
  pvpWs2.dispatch('open');
  const pvpMsg = (data) => ev(`pvpHandleMessage(${JSON.stringify(data)})`);
  let threw = false;
  try {
    pvpMsg('garbage-text');
    pvpMsg('{"type":"server-notice","text":"メンテナンス予告"}');
    pvpMsg('{"t":"future-kind","x":1}');
    pvpMsg('123');
    pvpMsg('{"t":42}');
    pvpMsg('null');
  } catch (e) { threw = true; }
  check('PvP未知メッセージで例外にならない', !threw);
  check('PvP未知メッセージで対戦が中断しない', ev('pvpFinished') === false && ev('pvpSocket') === pvpWs2);
  pvpMsg('rejected');
  check('rejectedで入室拒否が表示される', (q('#pvp-room-status')?.textContent || '').includes('入れません'), q('#pvp-room-status')?.textContent);
  threw = false;
  try { pvpMsg('{"t":"cmd","round":1,"actions":[]}'); } catch (e) { threw = true; }
  check('既知種類(cmd)の不正データは従来どおり例外になる', threw);
  pvpMsg('{"t":"hello","v":999999,"nonce":1,"name":"x"}');
  check('既知種類(hello)のバージョン不一致は中断する', ev('pvpFinished') === true);
  ev('pvpClose()');
  check('PvP離脱でpingタイマーが止まる', pingIntervals().length === 0, String(pingIntervals().length));

  // ---- H-8: 協力 ping ----
  cb._joinRoom('ABC234');
  const coopWs = wsInstances[wsInstances.length - 1];
  check('協力接続でWebSocketが作られる', !!coopWs && coopWs !== pvpWs2);
  coopWs.readyState = 1;
  coopWs.dispatch('open');
  check('協力接続中に25秒pingタイマーが起動する', pingIntervals().length === 1 && cb._session().pingTimer !== null);
  pingIntervals()[0].fn();
  check('協力 pingが {"type":"ping"} で送られる', coopWs.sent.includes('{"type":"ping"}'), coopWs.sent.join(','));
  coopWs.dispatch('open');
  check('協力 pingタイマーが二重起動しない', pingIntervals().length === 1, String(pingIntervals().length));
  coopWs.dispatch('close', { code: 1006 });
  check('協力切断でpingタイマーが止まる', pingIntervals().length === 0 && cb._session().pingTimer === null);

  // ---- H-9: 協力未知メッセージ ----
  cb._joinRoom('ABC234');
  const coopWs2 = wsInstances[wsInstances.length - 1];
  coopWs2.readyState = 1;
  coopWs2.dispatch('open');
  threw = false;
  try {
    cb._onMessage('not json');
    cb._onMessage('{"type":"future-notice","x":1}');
    cb._onMessage('{"type":"relay","from":"m2","data":{"kind":"future-kind","x":1}}');
    cb._onRelay('m2', { kind: 'future-kind' });
    cb._onRelay('m2', null);
  } catch (e) { threw = true; }
  check('協力未知メッセージで例外にならない', !threw);
  check('協力未知メッセージでセッションが壊れない', !!cb._session() && cb._session().started === false);
  ev('coopClose()');
  check('協力離脱でpingタイマーが止まる', pingIntervals().length === 0, String(pingIntervals().length));

  // ---- WS受信上限64KB: 協力の開始・ターン結果が収まる ----
  const longName = 'あ'.repeat(200);
  const bigImage = 'data:image/png;base64,' + 'A'.repeat(19000);
  const mkFighter = (i) => cb._snapshot({
    name: longName + i, element: 'dark', level: 99, hp: 9999, maxHp: 9999, atk: 999, mp: 999, maxMp: 999,
    isDrawnAlly: true,
    equips: { '頭': null, '服': null, '足': null },
    typeRef: { name: longName, element: 'dark', build: () => new window.THREE.Group(), skillProfile: { role: 'attack', name: longName, dmgMult: 1.3, mpCost: 8, effectElement: 'dark', motion: 'slash', desc: longName }, drawnVisual: { primaryElement: 'dark', secondaryElement: 'fire', primaryColor: 0x123456, secondaryColor: 0x654321, aspect: 1.1, coverage: 0.8, spikeCount: 3, imageDataUrl: bigImage, iconUrl: bigImage } },
  }, 'm' + (1 + (i % 4)));
  const fighters16 = Array.from({ length: 16 }, (_, i) => mkFighter(i));
  // ホスト開始時と同じ予算ガード(45KB)を通した fighters で測る
  const budgeted = cb._budget(fighters16.map((f) => cb._normalize(f, f.owner)), 45000);
  const state = cb._initialState('emperor', budgeted);
  const commands = {};
  fighters16.forEach((f, i) => { commands[i] = { action: 'attack', target: 'boss' }; });
  const resolvedEvents = cb._resolveTurn(state, commands);
  const bytes = (obj) => Buffer.byteLength(JSON.stringify(obj), 'utf8');
  const startBytes = bytes({ kind: 'start', state });
  const resultBytes = bytes({ kind: 'turn_result', events: resolvedEvents, state });
  const readyBytes = bytes({ kind: 'ready', fighters: cb._budget(fighters16.slice(0, 4)), displayName: longName });
  check('協力startが64KB以内に収まる', startBytes + 200 < 65536, String(startBytes));
  check('協力turn_resultが64KB以内に収まる', resultBytes + 200 < 65536, String(resultBytes));
  check('協力readyが64KB以内に収まる', readyBytes + 200 < 65536, String(readyBytes));
  console.log(`  [INFO] start=${startBytes}B turn_result=${resultBytes}B ready=${readyBytes}B events=${resolvedEvents.length}`);

  window.setInterval = realSetInterval;
  window.clearInterval = realClearInterval;
  console.log(`\n結果: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
