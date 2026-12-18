// 白画面の記録 (2026/12/18): context-lost時刻・メモリ変化・画面遷移を
// 端末内に残し、設定から書き出せること。原因の断定はしない。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let passed = 0;
const check = (name, cond) => { if (!cond) throw new Error(`FAIL: ${name}`); passed++; console.log(`  [PASS] ${name}`); };

const lifecycle = read('js/runtime-lifecycle.ts');
const html = read('index.html');
const soak = read('scripts/soak-test.mjs');
check('診断ログはセーブとは別のキーに上限付きで残る',
  lifecycle.includes('kuutabi_white_screen_diagnostics_v1') && lifecycle.includes('WHITE_SCREEN_DIAGNOSTICS_MAX_EVENTS = 360'));
check('context-lost/restored・定期メモリ・画面遷移を記録する',
  lifecycle.includes("recordWhiteScreenEvent('context-lost'") && lifecycle.includes("recordWhiteScreenEvent('context-restored')")
  && lifecycle.includes("recordWhiteScreenEvent('memory-sample')") && lifecycle.includes("recordWhiteScreenEvent('scene-transition'"));
check('画質(影など)とメモリ・コンテキスト数を一緒に残す',
  lifecycle.includes("capture-rpg-graphics-v1") && lifecycle.includes('memoryMB') && lifecycle.includes('contextLabels'));
check('設定セーブタブに書き出し案内とボタンがある',
  html.includes('id="white-screen-diagnostics-details"') && html.includes('btn-white-screen-diagnostics-download')
  && html.includes('btn-white-screen-diagnostics-copy') && html.includes('保存されたJSONファイルを報告に添付'));
check('ロスト画面からも診断ログを書き出せる', lifecycle.includes('wgl-export-diagnostics') && lifecycle.includes('診断ログを書き出す'));
check('自動テストは遷移回数とメモリ変化を数値で出し、前後ラベルで比べられる',
  soak.includes('transitionSummary') && soak.includes('diagnosticsSceneTransitions') && soak.includes('heapDeltaMB')
  && soak.includes('before-shadow-map') && soak.includes('断定しない'));

// 実行: localStorageへ残り、要約が計算できる
const store = new Map([['capture-rpg-graphics-v1', JSON.stringify({ shadow: 'normal', renderScale: '1' })]]);
const elements = {};
const makeEl = (id) => (elements[id] ||= {
  id, style: {}, classList: { contains: () => false }, textContent: '', innerHTML: '',
  addEventListener() {}, querySelector: () => ({ addEventListener() {} }), appendChild() {}, remove() {},
});
let memoryBytes = 100 * 1048576;
const sandbox = {
  console, setTimeout, clearTimeout, setInterval: () => 1, clearInterval,
  location: { reload() {} },
  navigator: { userAgent: 'test', clipboard: { writeText: async () => {} } },
  localStorage: {
    getItem: (k) => store.has(k) ? store.get(k) : null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  },
  performance: { get memory() { return { usedJSHeapSize: memoryBytes, totalJSHeapSize: memoryBytes * 2, jsHeapSizeLimit: 1024 * 1048576 }; } },
  document: {
    hidden: false,
    body: { appendChild() {} },
    createElement: () => makeEl(`created-${Math.random()}`),
    getElementById: (id) => makeEl(id),
    addEventListener() {},
  },
  getComputedStyle: () => ({ display: 'none', visibility: 'visible' }),
  MutationObserver: class { observe() {} },
  addEventListener() {},
  innerWidth: 740, innerHeight: 360, devicePixelRatio: 2,
};
sandbox.window = sandbox; sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(transformSync('runtime-lifecycle.ts', lifecycle).code, sandbox);
const rt = sandbox.gameRuntime;
check('gameRuntimeに診断ログAPIが出る', typeof rt.getWhiteScreenDiagnostics === 'function' && typeof rt.recordWhiteScreenEvent === 'function');
rt.registerWebglContext('島', {});
memoryBytes = 130 * 1048576;
rt.handleWebglContextLost('島');
memoryBytes = 125 * 1048576;
rt.handleWebglContextRestored();
const diag = rt.getWhiteScreenDiagnostics();
check('context-lost時刻と画面・影設定が残る',
  diag.summary.contextLostCount === 1 && diag.events.some(e => e.type === 'context-lost' && e.screen === '島' && e.graphics?.shadow === 'normal' && !!e.time));
check('メモリ変化の要約が出る', diag.summary.firstMemoryMB === 100 && diag.summary.lastMemoryMB === 125 && diag.summary.memoryDeltaMB === 25 && diag.summary.maxMemoryMB === 130);
check('端末内記録として保存されている', store.has('kuutabi_white_screen_diagnostics_v1'));
rt.clearWhiteScreenDiagnostics();
check('記録を消すと消去イベントだけから再開する', rt.getWhiteScreenDiagnostics().summary.eventCount === 1);

console.log(`\nwhite_screen_diagnostics_1218: ${passed} checks passed`);
