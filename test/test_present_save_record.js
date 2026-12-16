// H-5: プレゼント二重付与防止をセーブ記録(claimedPresentIds)で効かせるテスト
// セーブ往復・別端末相当・旧セーブ互換と旧localStorage移行・alreadyClaimed救済・pending救済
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
  const hub = window.OnlineHub;
  check('OnlineHubが公開されている', !!hub && typeof hub.grantPresentIfNeeded === 'function');
  const tick = () => new Promise((r) => setTimeout(r, 30));
  const SAVE_KEY = 'capture_rpg_save_v1';
  const LEGACY_KEY = 'kuutabi_present_granted_v1';
  const PENDING_KEY = 'kuutabi_present_pending_v1';

  ev('coins = 100');
  // 2026/12/09 変更: タイトル画面での付与は保存済みセーブJSONへ直接入る形になったため、
  // このテストの前提(ゲーム開始後の変数付与)に合わせてタイトル画面を閉じた状態にする
  // 2026/12/10 追随: 開始判定は titleScreenOpen フラグ優先になったため、フラグも落とす
  ev("document.getElementById('title-screen').style.display = 'none'");
  ev('titleScreenOpen = false');
  // 2026/12/16 追随: ゲーム開始後はセーブ読み込み済みが前提(未読み込み保存は禁止)
  ev('window.__kuutabiSaveStateLoaded = true');
  window.localStorage.removeItem(LEGACY_KEY);
  window.localStorage.removeItem(PENDING_KEY);
  ev('claimedPresentIds = new Set(); window.claimedPresentIds = claimedPresentIds;');

  // ---- 同一端末で二度受け取っても一度だけ ----
  check('H-5: 初回付与される', hub.grantPresentIfNeeded({ id: 'p1', payload: { coins: 50, items: [] } }) === true);
  check('H-5: コインが増える', ev('coins') === 150, String(ev('coins')));
  check('H-5: 二度目は付与されない', hub.grantPresentIfNeeded({ id: 'p1', payload: { coins: 50, items: [] } }) === false);
  check('H-5: コインが二重に増えない', ev('coins') === 150);

  // ---- セーブに記録が残る ----
  ev('saveGame(false)');
  const saved = JSON.parse(window.localStorage.getItem(SAVE_KEY));
  check('H-5: セーブに claimedPresentIds が入る', Array.isArray(saved.claimedPresentIds) && saved.claimedPresentIds.includes('p1'),
    JSON.stringify(saved.claimedPresentIds));

  // ---- 別端末相当: 記録の無い端末がセーブ(クラウド同期分)を読む ----
  ev('claimedPresentIds = new Set(); window.claimedPresentIds = claimedPresentIds;');
  window.localStorage.removeItem(LEGACY_KEY);
  window.localStorage.removeItem(PENDING_KEY);
  check('H-5: セーブ読み込みが成功する', ev('loadGame(false)') === true);
  check('H-5: 読み込みで記録が復元される', hub.presentGrantedSet().has('p1'));
  const coinsAfterLoad = ev('coins');
  check('H-5: 別端末相当でも二重付与されない', hub.grantPresentIfNeeded({ id: 'p1', payload: { coins: 50, items: [] } }) === false);
  check('H-5: 別端末相当でコインが増えない', ev('coins') === coinsAfterLoad);

  // ---- 旧セーブ互換: claimedPresentIds 無し + 旧localStorage記録あり → 移行 ----
  const oldSave = JSON.parse(window.localStorage.getItem(SAVE_KEY));
  delete oldSave.claimedPresentIds;
  window.localStorage.setItem(SAVE_KEY, JSON.stringify(oldSave));
  window.localStorage.setItem(LEGACY_KEY, JSON.stringify(['pLegacy']));
  ev('claimedPresentIds = new Set(); window.claimedPresentIds = claimedPresentIds;');
  check('H-5: 旧セーブ(項目なし)でも読み込める', ev('loadGame(false)') === true);
  check('H-5: 旧localStorage記録がセーブ側へ移行される', hub.presentGrantedSet().has('pLegacy'));
  const coinsLegacy = ev('coins');
  check('H-5: 移行済みプレゼントは付与されない', hub.grantPresentIfNeeded({ id: 'pLegacy', payload: { coins: 999, items: [] } }) === false);
  check('H-5: 移行済みでコインが増えない', ev('coins') === coinsLegacy);
  ev('saveGame(false)');
  const migratedSave = JSON.parse(window.localStorage.getItem(SAVE_KEY));
  check('H-5: 移行した記録がセーブへ永続化される', Array.isArray(migratedSave.claimedPresentIds) && migratedSave.claimedPresentIds.includes('pLegacy'));

  // ---- 旧セーブ互換: 項目も旧記録も無い ----
  const bareSave = JSON.parse(window.localStorage.getItem(SAVE_KEY));
  delete bareSave.claimedPresentIds;
  window.localStorage.setItem(SAVE_KEY, JSON.stringify(bareSave));
  window.localStorage.removeItem(LEGACY_KEY);
  ev('claimedPresentIds = new Set(); window.claimedPresentIds = claimedPresentIds;');
  check('H-5: 記録なし旧セーブでも読み込める', ev('loadGame(false)') === true);
  check('H-5: 記録なしでは新規付与できる', hub.grantPresentIfNeeded({ id: 'p2', payload: { coins: 20, items: [] } }) === true);

  // ---- alreadyClaimed(409)救済: セーブに記録が無ければ一度だけ付与 ----
  window.CloudSave = {
    api: async (method, path) => {
      if (path.includes('/claim')) {
        return { status: 409, body: { errorCode: 'already_claimed', payloadJson: JSON.stringify({ coins: 30, items: [] }) } };
      }
      return { status: 200, body: {} };
    },
    deviceId: () => 'dev-test',
    isReady: () => true,
    apiBase: () => 'http://localhost',
    init: async () => {},
    wireSettings: () => {},
  };
  const coinsBeforeRescue = ev('coins');
  await hub.claimPresent({ id: 'p3' });
  await tick();
  check('H-5: 409救済で一度だけ付与される', ev('coins') === coinsBeforeRescue + 30, `${coinsBeforeRescue} -> ${ev('coins')}`);
  check('H-5: 409救済で記録が残る', hub.presentGrantedSet().has('p3'));
  await hub.claimPresent({ id: 'p3' });
  await tick();
  check('H-5: 409救済の二度目は付与されない', ev('coins') === coinsBeforeRescue + 30);

  // 409で付与内容が分からない場合は付与も記録もしない(内容を捏造しない)
  window.CloudSave.api = async () => ({ status: 409, body: { errorCode: 'already_claimed' } });
  const coinsNoPayload = ev('coins');
  await hub.claimPresent({ id: 'p4' });
  await tick();
  check('H-5: 内容不明の409では付与しない', ev('coins') === coinsNoPayload && !hub.presentGrantedSet().has('p4'));

  // ---- pending救済: 控えから一度だけ付与され、控えが片付く ----
  // p2 は記録済み(記録なし旧セーブの段で付与済み)。p5 は未付与
  window.localStorage.setItem(PENDING_KEY, JSON.stringify({ p5: { coins: 10, items: [] }, p2: { coins: 20, items: [] } }));
  const coinsBeforePending = ev('coins');
  hub.processPendingPresentGrants();
  check('H-5: pendingから付与される', ev('coins') === coinsBeforePending + 10, `${coinsBeforePending} -> ${ev('coins')}`);
  const pendingAfter = JSON.parse(window.localStorage.getItem(PENDING_KEY) || '{}');
  check('H-5: 付与済み・記録済みのpendingが片付く', !pendingAfter.p5 && !pendingAfter.p2, JSON.stringify(pendingAfter));
  hub.processPendingPresentGrants();
  check('H-5: pending再処理で二重付与されない', ev('coins') === coinsBeforePending + 10);

  // ---- アイテム付与も記録で止まる ----
  const potionBefore = ev('consumables.potion');
  check('H-5: アイテム付与される', hub.grantPresentIfNeeded({ id: 'p6', payload: { items: [{ id: 'potion', qty: 2 }] } }) === true);
  check('H-5: アイテムが増える', ev('consumables.potion') === potionBefore + 2);
  check('H-5: アイテム二度目は付与されない', hub.grantPresentIfNeeded({ id: 'p6', payload: { items: [{ id: 'potion', qty: 2 }] } }) === false);

  // ---- セーブ初期化・復旧後: 記録項目あり(空)+旧localStorage記録 → 移行しない ----
  // 中身が入っていないセーブでも旧記録で付与済み扱いにならず、受け取り直せること
  const resetSave = JSON.parse(window.localStorage.getItem(SAVE_KEY));
  resetSave.claimedPresentIds = [];
  window.localStorage.setItem(SAVE_KEY, JSON.stringify(resetSave));
  window.localStorage.setItem(LEGACY_KEY, JSON.stringify(['pReset']));
  ev('claimedPresentIds = new Set(); window.claimedPresentIds = claimedPresentIds;');
  check('受け取り直し: 初期化相当セーブが読み込める', ev('loadGame(false)') === true);
  check('受け取り直し: 旧記録が取り込まれない', !hub.presentGrantedSet().has('pReset'));
  const coinsReset = ev('coins');
  check('受け取り直し: 中身を入れ直せる', hub.grantPresentIfNeeded({ id: 'pReset', payload: { coins: 400, items: [] } }) === true);
  check('受け取り直し: コインが入る', ev('coins') === coinsReset + 400);
  check('受け取り直し: 入れ直し後は二重にならない', hub.grantPresentIfNeeded({ id: 'pReset', payload: { coins: 400, items: [] } }) === false);

  // ---- サーバー新規受け取り(200): セーブ側に記録が残っていても付与する ----
  hub.presentGrantedSet().add('pForce');
  window.CloudSave.api = async (method, path) => {
    if (path.includes('/claim')) {
      return { status: 200, body: { payloadJson: JSON.stringify({ coins: 40, items: [] }) } };
    }
    return { status: 200, body: {} };
  };
  const coinsForce = ev('coins');
  await hub.claimPresent({ id: 'pForce' });
  await tick();
  check('受け取り直し: 200応答では記録があっても付与される', ev('coins') === coinsForce + 40, `${coinsForce} -> ${ev('coins')}`);

  // ---- 適用済みで再押し(409): 付与されない ----
  window.CloudSave.api = async (method, path) => {
    if (path.includes('/claim')) {
      return { status: 409, body: { errorCode: 'already_claimed', payloadJson: JSON.stringify({ coins: 40, items: [] }) } };
    }
    return { status: 200, body: {} };
  };
  await hub.claimPresent({ id: 'pForce' });
  await tick();
  check('受け取り直し: 適用済みの409再押しでは付与されない', ev('coins') === coinsForce + 40);

  console.log(`\n結果: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
