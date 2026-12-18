/*
  フロント側セーブ不具合候補3〜8の回帰テスト(2026/12/14)
  - quota: 容量不足で控え(_backup)・保存時刻の書き込みが失敗しても本体保存が止まらない。
    本体が容量不足なら控えを消して再試行する。自動保存の記録(cloud state)も同様。
    ファイル読み込み(復元)でも控えの失敗で止まらない
  - pagehide: 離脱時保存が beforeunload だけでなく pagehide / visibilitychange(hidden) でも走る
  - offline-startup: 起動時オフラインでも、オンライン復帰時に起動時チェックが走り
    保存された続きを取り込む(競合ダイアログにならない)
  - double-bootstrap / double-redeem: 連打・二重実行で登録/引き継ぎが二重に走らない
  - restore-fail: 本体が壊れている状態でファイル読み込みの適用に失敗したら、
    失敗した内容が本体に残らない(控えは守る)
  - restore-resave-fail: 復元後の保存し直しが失敗しても、旧版の内容が同期へ渡らない
  - transferred-sync: 引き継ぎ済み端末で「今すぐ保存」を押したら無言にならない
  - merge-interplay: 統合確認。複数タブ判定(候補2)と容量不足の控え処理(候補3)が
    saveGame 内で両立し、見た目選択中の保存抑制(候補1)が pagehide 等の
    離脱時保存(候補4)でも旧進行を復活させない
  ケースごとに jsdom を作り直すため、引数なし実行時は子プロセスで各ケースを回す。
*/
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');

const caseName = process.argv[2];
if (!caseName) {
  const { spawnSync } = require('child_process');
  let failedCases = 0;
  for (const c of ['quota', 'pagehide', 'offline-startup', 'double-bootstrap', 'double-redeem', 'restore-fail', 'restore-resave-fail', 'transferred-sync', 'merge-interplay']) {
    console.log(`=== ${c} ===`);
    const r = spawnSync(process.execPath, [__filename, c], { stdio: 'inherit' });
    if (r.status !== 0) failedCases++;
  }
  console.log(failedCases === 0 ? 'セーブ候補3〜8点検: 全ケース合格' : `セーブ候補3〜8点検: ${failedCases}ケース不合格`);
  process.exit(failedCases === 0 ? 0 : 1);
}
const repoRoot = path.join(__dirname, '..');
const htmlContent = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');
const mainTs = fs.readFileSync(path.join(repoRoot, 'src/main.ts'), 'utf8');
const scriptListMatch = mainTs.match(/const legacyScripts = \[([\s\S]*?)\];/);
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
window.requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 16); // 2026/12/16 追随: rAFは時刻引数を渡す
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
  constructor() { this.destination = { connect: (n) => n }; this.currentTime = 0; this.sampleRate = 44100; }
  createGain() { const node = { gain: mockAudioParam, connect: (n) => n }; return node; }
  createOscillator() { const node = { start: () => {}, stop: () => {}, connect: (n) => n, frequency: mockAudioParam }; return node; }
  createBufferSource() { const node = { start: () => {}, stop: () => {}, connect: (n) => n }; return node; }
  createBuffer() { return { getChannelData: () => new Float32Array(1) }; }
  resume() { return Promise.resolve(); }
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

// ---- モックバックエンド(test_cloud_save.js と同等・種付け可能) ----
function makeMockBackend() {
  const players = new Map();
  const devices = new Map();
  const codes = new Map();
  let seq = 0;
  const json = (status, body) => ({ status, json: async () => body });
  const err = (status, errorCode) => json(status, { errorCode, message: errorCode, retryable: false });
  const auth = (headers) => {
    const token = (headers.Authorization || '').replace('Bearer ', '');
    const device = devices.get(token);
    if (!device) return { error: err(401, 'invalid_device') };
    if (device.status === 'pending') return { error: err(403, 'device_pending') };
    if (device.status === 'transferred') return { error: err(401, 'device_transferred') };
    if (device.status === 'revoked') return { error: err(401, 'device_revoked') };
    return { device, token };
  };
  const counts = {};
  let versionOffline = false;
  let delayMs = 0;
  const mockFetch = async function mockFetch(url, opts = {}) {
    const u0 = new URL(url);
    counts[u0.pathname] = (counts[u0.pathname] || 0) + 1;
    if (versionOffline && u0.pathname === '/api/v1/version') throw new TypeError('offline');
    if (delayMs && (u0.pathname === '/api/v1/saves/bootstrap' || u0.pathname === '/api/v1/transfer-codes/redeem')) {
      await new Promise(r => setTimeout(r, delayMs));
    }
    const u = new URL(url);
    const method = opts.method || 'GET';
    const headers = opts.headers || {};
    const body = opts.body ? JSON.parse(opts.body) : {};
    const p = u.pathname;
    if (p === '/api/v1/version') return json(200, { apiVersion: 1, minClientVersion: '1.0.0', latestClientVersion: '1.0.0', forceUpdateBelow: '1.0.0', updateMessage: '', cloudSaveEnabled: true });
    if (p === '/api/v1/health') return json(200, { status: 'ok', cloudSaveEnabled: true });
    if (p === '/api/v1/error-reports') return json(202, { accepted: true });
    if (p === '/api/v1/presence') return json(200, {});
    if (p === '/api/v1/telemetry/stage') return json(202, {});
    if (p === '/api/v1/saves/bootstrap') {
      const playerId = `player-${++seq}`;
      const deviceId = `device-${++seq}`;
      players.set(playerId, { save: null, revision: 0, displayName: null });
      devices.set(deviceId, { playerId, status: 'pending', operation: 'bootstrap' });
      return json(200, { deviceId, playerId, pendingExpiresAt: new Date(Date.now() + 1800000).toISOString() });
    }
    if (p === '/api/v1/devices/confirm') {
      const token = (headers.Authorization || '').replace('Bearer ', '');
      const device = devices.get(token);
      if (!device) return err(401, 'invalid_device');
      if (device.status === 'active') return json(200, { playerId: device.playerId, status: 'active' });
      if (device.status !== 'pending') return err(401, 'invalid_device');
      device.status = 'active';
      const player = players.get(device.playerId);
      if (device.operation === 'redeem' || device.operation === 'rotate') {
        for (const [id, d] of devices) {
          if (id !== token && d.playerId === device.playerId && d.status === 'active') {
            d.status = device.operation === 'redeem' ? 'transferred' : 'revoked';
          }
        }
      }
      if (device.operation === 'redeem') {
        for (const c of codes.values()) if (c.playerId === device.playerId && c.pendingDevice === token) c.used = true;
      }
      if (body.localSaveData) { player.save = body.localSaveData; player.revision += 1; }
      return json(200, { playerId: device.playerId, status: 'active' });
    }
    if (p === '/api/v1/saves/me' && method === 'GET') {
      const a = auth(headers); if (a.error) return a.error;
      const player = players.get(a.device.playerId);
      if (!player.save) return err(404, 'save_not_found');
      return json(200, { saveData: player.save, revision: player.revision, saveSchemaVersion: 4, updatedAt: new Date().toISOString(), arenaEligible: true });
    }
    if (p === '/api/v1/saves/me' && method === 'PUT') {
      const a = auth(headers); if (a.error) return a.error;
      const player = players.get(a.device.playerId);
      if (body.baseRevision !== player.revision) {
        return json(409, { errorCode: 'revision_conflict', message: 'conflict', retryable: false, currentRevision: player.revision });
      }
      // 本番バックエンドと同じく、保存済みより古い版数のPUTは弾く
      const storedSchema = player.save ? (JSON.parse(player.save).version || 0) : 0;
      if (typeof body.saveSchemaVersion === 'number' && body.saveSchemaVersion < storedSchema) {
        return json(409, { errorCode: 'save_schema_downgrade', message: 'downgrade', retryable: false });
      }
      player.save = body.saveData; player.revision += 1;
      return json(200, { revision: player.revision, updatedAt: new Date().toISOString() });
    }
    if (p === '/api/v1/transfer-codes' && method === 'POST') {
      const a = auth(headers); if (a.error) return a.error;
      for (const c of codes.values()) if (c.playerId === a.device.playerId && !c.used) c.used = true;
      const code = 'ABCD-EFGH-JKMN-PQRS';
      codes.set(code, { playerId: a.device.playerId, used: false, pendingDevice: null });
      return json(200, { code, expiresAt: new Date(Date.now() + 86400000).toISOString() });
    }
    if (p === '/api/v1/transfer-codes/redeem') {
      const normalized = String(body.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      let found = null;
      for (const [code, c] of codes) if (code.replace(/-/g, '') === normalized && !c.used) found = c;
      if (!found) return err(400, 'invalid_code');
      const deviceId = `device-${++seq}`;
      devices.set(deviceId, { playerId: found.playerId, status: 'pending', operation: 'redeem' });
      found.pendingDevice = deviceId;
      return json(200, { deviceId, playerId: found.playerId, pendingExpiresAt: new Date(Date.now() + 1800000).toISOString() });
    }
    if (p === '/api/v1/players/me' && method === 'GET') {
      const a = auth(headers); if (a.error) return a.error;
      return json(200, { playerId: a.device.playerId, displayName: players.get(a.device.playerId).displayName });
    }
    return err(404, 'not_found');
  };
  mockFetch.seed = ({ playerId, deviceId, save, revision, code }) => {
    players.set(playerId, { save, revision, displayName: null });
    if (deviceId) devices.set(deviceId, { playerId, status: 'active', operation: 'bootstrap' });
    if (code) codes.set(code, { playerId, used: false, pendingDevice: null });
  };
  mockFetch.playerSave = (playerId) => {
    const p = players.get(playerId);
    return p ? { save: p.save, revision: p.revision } : null;
  };
  mockFetch.counts = counts;
  mockFetch.setVersionOffline = (v) => { versionOffline = v; };
  mockFetch.setDelay = (ms) => { delayMs = ms; };
  return mockFetch;
}


const mock = makeMockBackend();
window.fetch = mock;
window.PVP_WS_BASE_URL = 'https://kuutabi-backend.onrender.com';

const SAVE_KEY = 'capture_rpg_save_v1';
function makeSave({ coins, maxStage, level, proofs, version = 7, extra = {} }) {
  const stages = [];
  for (let n = 1; n <= 17; n++) stages.push({ no: n, unlocked: n <= maxStage });
  return JSON.stringify({
    version, savedAt: 1000000, updatedAt: 1000000, ...extra,
    coins, diamonds: 0, stageProofs: proofs,
    trainer: { level, hp: 100, maxHp: 100, atk: 10, maxMp: 10, mp: 10, exp: 0 },
    party: [], box: [], equipInventory: [], stages,
    claimedPresentIds: [],
  });
}
function seedCloudState(overrides) {
  const state = {
    deviceId: 'device-1', playerId: 'player-1', lastRevision: 3, lastSyncAt: 1000000,
    dirty: false, pending: null, transferred: false,
    codePromptedFirstSave: true, codePromptedProgress: true, setupDismissedAt: 0,
    displayName: '', pendingDisplayName: '', redeemAdoptPending: false,
    serverAdoptPending: false, serverAdoptRevision: 0, serverAdoptStaleHash: '', serverAdoptSaveHash: '',
    ...overrides,
  };
  window.localStorage.setItem('kuutabi_cloud_v1', JSON.stringify(state));
}
const S_CUR = makeSave({ coins: 738, maxStage: 5, level: 18, proofs: 4 });
const S_OLD = makeSave({ coins: 100, maxStage: 3, level: 10, proofs: 2, version: 4, extra: { decorationInventory: { lookout: 2 } } });

if (caseName === 'quota' || caseName === 'pagehide' || caseName === 'restore-resave-fail' || caseName === 'merge-interplay') {
  window.localStorage.setItem(SAVE_KEY, S_CUR);
  window.localStorage.setItem(`${SAVE_KEY}_savedAt`, '1000000');
  seedCloudState({});
  mock.seed({ playerId: 'player-1', deviceId: 'device-1', save: S_CUR, revision: 3 });
} else if (caseName === 'offline-startup') {
  // この端末は古いセーブ(rev3相当・未同期の変更なし)、保存された続きは進んでいる(rev5)
  const S_LOCAL = makeSave({ coins: 100, maxStage: 3, level: 10, proofs: 2 });
  const S_REMOTE = makeSave({ coins: 999, maxStage: 6, level: 20, proofs: 5 });
  window.localStorage.setItem(SAVE_KEY, S_LOCAL);
  window.localStorage.setItem(`${SAVE_KEY}_savedAt`, '1000000');
  seedCloudState({ lastRevision: 3, lastSyncAt: 2000000, dirty: false });
  mock.seed({ playerId: 'player-1', deviceId: 'device-1', save: S_REMOTE, revision: 5 });
  mock.setVersionOffline(true);
} else if (caseName === 'double-bootstrap') {
  window.localStorage.setItem(SAVE_KEY, S_CUR);
  seedCloudState({ deviceId: null, playerId: null, lastRevision: 0, setupDismissedAt: Date.now() });
  mock.setDelay(300);
} else if (caseName === 'double-redeem') {
  window.localStorage.setItem(SAVE_KEY, S_CUR);
  seedCloudState({ deviceId: null, playerId: null, lastRevision: 0, setupDismissedAt: Date.now() });
  mock.seed({ playerId: 'player-9', save: S_CUR, revision: 3, code: 'ABCD-EFGH-JKMN-PQRS' });
  mock.setDelay(300);
} else if (caseName === 'restore-fail') {
  // 本体は壊れていて、控えに良いセーブがある状態
  window.localStorage.setItem(SAVE_KEY, '{broken-json');
  window.localStorage.setItem(`${SAVE_KEY}_backup`, S_CUR);
  seedCloudState({});
  mock.seed({ playerId: 'player-1', deviceId: 'device-1', save: S_CUR, revision: 3 });
} else if (caseName === 'transferred-sync') {
  window.localStorage.setItem(SAVE_KEY, S_CUR);
  seedCloudState({ transferred: true });
  mock.seed({ playerId: 'player-1', deviceId: 'device-1', save: S_CUR, revision: 3 });
} else {
  console.error('unknown case', caseName);
  process.exit(2);
}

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
// 同期の静止待ち: デバウンス(1500ms)と進行中の同期が終わり、1700ms静止するまで待つ。
// 「PUTを出さない」系の否定判定の前に置き、ガード破れのPUTを見逃す偽PASSを防ぐ
async function waitSyncQuiet(timeoutMs = 30000) {
  const t0 = Date.now();
  let quietSince = null;
  for (;;) {
    const quiet = ev(`(typeof cloudSyncTimer === 'undefined' || cloudSyncTimer === null) && (typeof cloudSyncInFlight === 'undefined' || !cloudSyncInFlight)`);
    if (quiet) {
      if (quietSince === null) quietSince = Date.now();
      if (Date.now() - quietSince >= 1700) return;
    } else quietSince = null;
    if (Date.now() - t0 > timeoutMs) throw new Error('タイムアウト(同期の静止待ち)');
    await sleep(100);
  }
}
let failed = 0;
function check(name, cond, detail) {
  if (cond) console.log(`  [PASS] ${name}`);
  else { failed++; console.log(`  [FAIL] ${name}${detail !== undefined ? ' => ' + detail : ''}`); }
}
const localSave = () => window.localStorage.getItem(SAVE_KEY);
const localCoins = () => { try { return JSON.parse(localSave()).coins; } catch (e) { return null; } };
const serverCoinsOf = (playerId) => { const s = mock.playerSave(playerId); return s && s.save ? JSON.parse(s.save).coins : null; };
/** 条件が満たされるまで読み直して待つ(固定待ちの置き換え)。上限を過ぎたら失敗として投げる */
async function waitUntil(desc, cond, timeoutMs = 15000) {
  const t0 = Date.now();
  for (;;) {
    let ok = false;
    try { ok = !!(await cond()); } catch (e) { ok = false; }
    if (ok) return;
    if (Date.now() - t0 > timeoutMs) throw new Error(`タイムアウト(${desc})`);
    await sleep(80);
  }
}
/** 窓の間ずっと条件が真にならないことを50ms間隔で見る(否定checkの強化)。一度でも真になれば false */
async function expectNever(cond, windowMs = 600) {
  const t0 = Date.now();
  while (Date.now() - t0 < windowMs) {
    let hit = false;
    try { hit = !!(await cond()); } catch (e) { hit = false; }
    if (hit) return false;
    await sleep(50);
  }
  return true;
}


async function run() {
  console.log(`case=${caseName} loadErrors=${loadErrors.length}`);
  if (loadErrors.length) console.log(loadErrors.slice(0, 5).join('\n'));
  const toastText = () => (document.getElementById('toast') || {}).textContent || '';
  // localStorage.setItem への容量不足の注入。window.__quotaRule(key, value) が true の間投げる
  const installQuota = () => ev(`(() => {
    if (window.__quotaInstalled) return;
    window.__quotaInstalled = true;
    const orig = Storage.prototype.setItem;
    window.__origSetItem = orig;
    Storage.prototype.setItem = function (k, v) {
      if (window.__quotaRule && window.__quotaRule(k, String(v))) {
        const e = new Error('quota'); e.name = 'QuotaExceededError'; e.code = 22; throw e;
      }
      return orig.call(this, k, v);
    };
  })()`);
  const setQuotaRule = (fnSrc) => ev(`window.__quotaRule = ${fnSrc};`);

  if (caseName === 'quota') {
    check('前提: loadGame が成功する', ev('loadGame(false)') === true);
    await waitSyncQuiet();
    installQuota();
    // 1) 控え(_backup)の書き込みだけ容量不足でも本体は保存される
    ev('coins = 801');
    setQuotaRule(`(k) => k === '${SAVE_KEY}_backup'`);
    check('控えの容量不足でも saveGame が成功する', ev('saveGame(false)') === true);
    check('本体に新しいコインが保存される', localCoins() === 801, `coins=${localCoins()}`);
    // 2) 保存時刻の書き込みだけ失敗しても本体保存は成功扱い
    ev('coins = 802');
    setQuotaRule(`(k) => k === '${SAVE_KEY}_savedAt'`);
    check('保存時刻の失敗でも saveGame が成功する', ev('saveGame(false)') === true);
    check('本体に新しいコインが保存される(2)', localCoins() === 802, `coins=${localCoins()}`);
    // 3) 本体が容量不足なら控えを消して再試行し、本体を優先する
    setQuotaRule('null');
    ev('saveGame(false)'); // 控えを作る
    check('前提: 控えがある', !!window.localStorage.getItem(`${SAVE_KEY}_backup`));
    ev('coins = 803');
    setQuotaRule(`(k) => k === '${SAVE_KEY}' && !!localStorage.getItem('${SAVE_KEY}_backup')`);
    check('本体の容量不足は控えを消して再試行し成功する', ev('saveGame(false)') === true);
    check('本体に新しいコインが保存される(3)', localCoins() === 803, `coins=${localCoins()}`);
    // 4) 自動保存の記録(cloud state)が容量不足でも、控えを消して記録を残す
    setQuotaRule('null');
    ev('saveGame(false)'); // 控えを作り直す
    check('前提: 控えがある(2)', !!window.localStorage.getItem(`${SAVE_KEY}_backup`));
    setQuotaRule(`(k) => k === 'kuutabi_cloud_v1' && !!localStorage.getItem('${SAVE_KEY}_backup')`);
    ev(`cloudState.lastRevision = 42; cloudSaveState(cloudState);`);
    const recorded = JSON.parse(window.localStorage.getItem('kuutabi_cloud_v1') || '{}');
    check('自動保存の記録が容量不足でも残る(端末登録を失わない)', recorded.lastRevision === 42 && !!recorded.deviceId,
      `recorded=${JSON.stringify({ lastRevision: recorded.lastRevision, deviceId: recorded.deviceId })}`);
    // 5) ファイル読み込み(復元)でも控えの失敗で止まらない
    setQuotaRule(`(k) => k === '${SAVE_KEY}_backup'`);
    const S_NEW = makeSave({ coins: 555, maxStage: 5, level: 18, proofs: 4 });
    ev(`restoreSaveContent(${JSON.stringify(S_NEW)}, 'ファイルから読み込みました！')`);
    check('復元で控えが容量不足でも読み込みが適用される', localCoins() === 555, `coins=${localCoins()}`);
    setQuotaRule('null');
    await waitSyncQuiet();
  }

  if (caseName === 'pagehide') {
    check('前提: loadGame が成功する', ev('loadGame(false)') === true);
    await waitSyncQuiet();
    ev('coins = 901');
    window.dispatchEvent(new window.Event('pagehide'));
    check('pagehide で離脱時保存が走る', localCoins() === 901, `coins=${localCoins()}`);
    ev('coins = 902');
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new window.Event('visibilitychange'));
    check('visibilitychange(hidden) で離脱時保存が走る', localCoins() === 902, `coins=${localCoins()}`);
    await waitSyncQuiet();
  }

  if (caseName === 'offline-startup') {
    // タイトルメニューを開いた時点で初期化が走る。起動時はオフライン(version取得失敗)
    ev('openTitleMenu()');
    await sleep(800);
    check('前提: オフライン中は取り込まれていない', localCoins() === 100, `coins=${localCoins()}`);
    mock.setVersionOffline(false);
    window.dispatchEvent(new window.Event('online'));
    await waitUntil('オンライン復帰で保存された続きが取り込まれる', () => localCoins() === 999, 10000)
      .catch(() => {});
    check('オンライン復帰で起動時チェックが走り取り込まれる', localCoins() === 999, `coins=${localCoins()}`);
    check('競合状態になっていない', ev(`typeof cloudConflictPending === 'undefined' || cloudConflictPending === false`));
  }

  if (caseName === 'double-bootstrap') {
    await sleep(500);
    const before = mock.counts['/api/v1/saves/bootstrap'] || 0;
    await ev(`Promise.all([cloudBootstrap(), cloudBootstrap()])`);
    const after = mock.counts['/api/v1/saves/bootstrap'] || 0;
    check('bootstrap の二重実行で登録が1回だけ走る', after - before === 1, `calls=${after - before}`);
  }

  if (caseName === 'double-redeem') {
    await sleep(500);
    const before = mock.counts['/api/v1/transfer-codes/redeem'] || 0;
    await ev(`Promise.all([cloudRedeem('ABCD-EFGH-JKMN-PQRS'), cloudRedeem('ABCD-EFGH-JKMN-PQRS')])`);
    const after = mock.counts['/api/v1/transfer-codes/redeem'] || 0;
    check('redeem の二重実行で引き継ぎが1回だけ走る', after - before === 1, `calls=${after - before}`);
  }

  if (caseName === 'restore-fail') {
    // 形は合っているが適用中に失敗する内容(パーティ要素に typeName が無い)
    const bad = JSON.parse(makeSave({ coins: 555, maxStage: 5, level: 18, proofs: 4 }));
    bad.party = [{ name: 'テストもん', level: 1, maxHp: 10, hp: 10, atk: 5, maxMp: 5, mp: 5, exp: 0 }];
    const S_NEW = JSON.stringify(bad);
    ev(`restoreSaveContent(${JSON.stringify(S_NEW)}, 'ファイルから読み込みました！')`);
    // 2026/12/15 追随: 壊れたパーティ要素は読み飛ばして残りを復元できる
    // ようになった(1要素でセーブ全体が読めなくならない)。本体には
    // 復元できた内容(コイン555)が入り、壊れた要素は残らない。
    check('壊れた要素を読み飛ばして残りが復元される', localCoins() === 555
      && !(JSON.parse(localSave()).party || []).some((m) => m && m.name === 'テストもん'),
      `save=${localSave() && localSave().slice(0, 60)}`);
    const backup = window.localStorage.getItem(`${SAVE_KEY}_backup`);
    check('控え(良いセーブ)は守られる', !!backup && JSON.parse(backup).coins === 738,
      `backupCoins=${backup && JSON.parse(backup).coins}`);
  }

  if (caseName === 'restore-resave-fail') {
    check('前提: loadGame が成功する', ev('loadGame(false)') === true);
    await waitSyncQuiet();
    installQuota();
    // 旧版(v4)読み込み後の保存し直し(v7の本体書き込み)だけ容量不足にする
    setQuotaRule(`(k, v) => k === '${SAVE_KEY}' && (() => { try { return JSON.parse(v).version === 8; } catch (e) { return false; } })()`);
    ev(`restoreSaveContent(${JSON.stringify(S_OLD)}, 'ファイルから読み込みました！')`);
    setQuotaRule('null');
    await waitSyncQuiet();
    const srv = mock.playerSave('player-1');
    const srvParsed = srv && srv.save ? JSON.parse(srv.save) : null;
    check('保存し直し失敗でも旧版が同期へ渡らない(移行済みが届く)',
      !!srvParsed && srvParsed.version === 8 && srvParsed.coins === 340,
      `server=${srvParsed && JSON.stringify({ version: srvParsed.version, coins: srvParsed.coins })}`);
  }

  if (caseName === 'transferred-sync') {
    ev('openTitleMenu()');
    await sleep(800);
    const btn = document.getElementById('btn-cloud-sync-now');
    check('前提: 今すぐ保存ボタンがある', !!btn);
    if (btn) btn.click();
    await sleep(300);
    check('引き継ぎ済みで今すぐ保存を押すと案内が出る', toastText().includes('引き継ぎ済み'),
      `toast=${toastText()}`);
  }

  if (caseName === 'merge-interplay') {
    check('前提: loadGame が成功する', ev('loadGame(false)') === true);
    await waitSyncQuiet();
    installQuota();
    // 1) 複数タブ判定で止まる保存は、容量不足の控え削除まで進まない
    //    (別タブの新しいセーブも控えも壊さない)
    ev('saveGame(false)'); // 控えを作る
    check('前提: 控えがある', !!window.localStorage.getItem(`${SAVE_KEY}_backup`));
    const S_OTHER_TAB = makeSave({ coins: 12345, maxStage: 6, level: 20, proofs: 5 });
    window.localStorage.setItem(SAVE_KEY, S_OTHER_TAB); // 別タブが進めたセーブ
    ev('coins = 111');
    setQuotaRule(`(k) => k === '${SAVE_KEY}' && !!localStorage.getItem('${SAVE_KEY}_backup')`);
    check('別タブ更新後の保存は複数タブ判定で止まる', ev('saveGame(false)') === false);
    check('別タブのセーブが上書きされていない', localCoins() === 12345, `coins=${localCoins()}`);
    check('止まった保存で控えが消されていない', !!window.localStorage.getItem(`${SAVE_KEY}_backup`));
    setQuotaRule('null');
    // 2) 別タブのセーブを読み込んだ後は、容量不足の控え削除→再試行が通常どおり効き、
    //    成功後は複数タブ判定の基準も更新されて続けて保存できる
    check('別タブのセーブを読み込める', ev('loadGame(false)') === true && ev('coins') === 12345);
    await waitSyncQuiet();
    ev('saveGame(false)'); // 控えを作り直す
    ev('coins = 12400');
    setQuotaRule(`(k) => k === '${SAVE_KEY}' && !!localStorage.getItem('${SAVE_KEY}_backup')`);
    check('読み込み後は容量不足でも控えを消して再試行し成功する', ev('saveGame(false)') === true);
    check('本体に新しいコインが保存される', localCoins() === 12400, `coins=${localCoins()}`);
    setQuotaRule('null');
    ev('coins = 12401');
    check('容量不足を乗り越えた後も続けて保存できる(基準更新)', ev('saveGame(false)') === true && localCoins() === 12401,
      `coins=${localCoins()}`);
    await waitSyncQuiet();
    // 3) 「はじめから」(deleteSave)後の見た目選択中は、pagehide /
    //    visibilitychange(hidden) / beforeunload の離脱時保存でも旧進行が復活しない
    ev('deleteSave()');
    check('前提: deleteSave でセーブが消え保存抑制が立つ',
      localSave() === null && ev('window.__kuutabiSuppressSaveUntilNewGameStarts') === true);
    window.dispatchEvent(new window.Event('pagehide'));
    check('見た目選択中の pagehide で旧進行が復活しない', localSave() === null);
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new window.Event('visibilitychange'));
    check('見た目選択中の visibilitychange(hidden) で旧進行が復活しない', localSave() === null);
    window.dispatchEvent(new window.Event('beforeunload'));
    check('見た目選択中の beforeunload で旧進行が復活しない', localSave() === null);
    await sleep(300);
    check('少し待ってもセーブ無しのまま(同期で復活しない)', localSave() === null);
  }

  console.log(failed === 0 ? 'RESULT: PASS' : `RESULT: FAIL (${failed})`);
  process.exit(failed === 0 ? 0 : 1);
}

run().catch((e) => { console.error('ERROR', e && e.stack || e); process.exit(2); });
