/*
  ファイルに保存／ファイルから読み込む の最終点検の回帰テスト(2026/12/14)
  - oldver: 旧版(v4)ファイルを読み込んだあと、移行済みの現行版で保存・同期される
    (旧版のまま同期するとサーバーに版数ダウンとして弾かれ、同期が止まって
     「ゲームを更新してください」と誤案内になる)
  - weakjson: セーブでないJSON({version:7}等)で今のセーブが置き換わらない
  - exportnosave: セーブが無い状態で「ファイルに保存」を押しても初期状態の
    セーブが作られない
  - badfile: 巨大ファイル・読めないファイルで読み込み中表示が残らない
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
  for (const c of ['oldver', 'weakjson', 'exportnosave', 'badfile']) {
    console.log(`=== ${c} ===`);
    const r = spawnSync(process.execPath, [__filename, c], { stdio: 'inherit' });
    if (r.status !== 0) failedCases++;
  }
  console.log(failedCases === 0 ? 'ファイル保存・読み込み点検: 全ケース合格' : `ファイル保存・読み込み点検: ${failedCases}ケース不合格`);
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
  const mockFetch = async function mockFetch(url, opts = {}) {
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
const S0 = makeSave({ coins: 0, maxStage: 1, level: 1, proofs: 0 });
const S_A = makeSave({ coins: 100, maxStage: 5, level: 18, proofs: 4 });
const S_B = makeSave({ coins: 738, maxStage: 5, level: 18, proofs: 4 });
const S_C = makeSave({ coins: 50, maxStage: 2, level: 5, proofs: 1 });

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

// ケースごとの種付け(スクリプト読み込み前)
const S_CUR = makeSave({ coins: 738, maxStage: 5, level: 18, proofs: 4 });
const S_OLD = makeSave({ coins: 100, maxStage: 3, level: 10, proofs: 2, version: 4, extra: { decorationInventory: { lookout: 2 } } });
if (caseName === 'oldver' || caseName === 'weakjson' || caseName === 'badfile') {
  window.localStorage.setItem(SAVE_KEY, S_CUR);
  window.localStorage.setItem(`${SAVE_KEY}_savedAt`, '1000000');
  seedCloudState({});
  mock.seed({ playerId: 'player-1', deviceId: 'device-1', save: S_CUR, revision: 3 });
} else if (caseName === 'exportnosave') {
  seedCloudState({ deviceId: null, playerId: null, lastRevision: 0 });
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
  const localVersion = () => { try { return JSON.parse(localSave()).version; } catch (e) { return null; } };
  const serverSaveOf = (playerId) => { const s = mock.playerSave(playerId); return s && s.save ? JSON.parse(s.save) : null; };

  if (caseName === 'oldver') {
    check('前提: loadGame(現行)が成功する', ev('loadGame(false)') === true);
    // 旧版(v4、みはらし台2個=返金240コイン)ファイルを読み込む
    ev(`restoreSaveContent(${JSON.stringify(S_OLD)}, 'ファイルから読み込みました！')`);
    check('旧版読み込みでローカルが移行済み現行版になる', localVersion() === 8, `version=${localVersion()}`);
    check('旧版読み込みで返金込みのコインになる(100+240)', localCoins() === 340, `coins=${localCoins()}`);
    check('読み込み前の続きが前の続きとして残る(設定から戻せる)',
      JSON.parse(window.localStorage.getItem(`${SAVE_KEY}_conflictBackup`) || '{}').coins === 738,
      window.localStorage.getItem(`${SAVE_KEY}_conflictBackup`));
    await waitSyncQuiet();
    const srv = serverSaveOf('player-1');
    check('同期でサーバーにも移行済み現行版が届く', !!srv && srv.version === 8 && srv.coins === 340,
      `server=${srv && JSON.stringify({ version: srv.version, coins: srv.coins })}`);
    check('同期が止まっていない(更新案内の誤表示にならない)',
      ev(`typeof cloudCommStopped === 'undefined' || cloudCommStopped === false`));
  }

  if (caseName === 'weakjson') {
    check('前提: loadGame(現行)が成功する', ev('loadGame(false)') === true);
    for (const bad of ['{"version":7}', '{"party":[]}', '{"trainer":{}}', '{"coins":100}', '{"version":4,"coins":100}']) {
      ev(`restoreSaveContent(${JSON.stringify(bad)}, 'ファイルから読み込みました！')`);
      check(`セーブでないJSON ${bad} で今のセーブが置き換わらない`, localCoins() === 738, `coins=${localCoins()}`);
    }
    await waitSyncQuiet();
    check('サーバーのセーブも置き換わらない', serverCoinsOf('player-1') === 738, `serverCoins=${serverCoinsOf('player-1')}`);
  }

  if (caseName === 'exportnosave') {
    check('前提: セーブが無い', localSave() === null);
    ev('exportSaveToFile()');
    await sleep(300);
    check('セーブが無い状態で書き出しても初期状態のセーブが作られない', localSave() === null,
      `save=${localSave() && localSave().slice(0, 60)}`);
  }

  if (caseName === 'badfile') {
    check('前提: loadGame(現行)が成功する', ev('loadGame(false)') === true);
    const overlayShown = () => document.getElementById('loading-overlay').classList.contains('show');
    // 巨大ファイルは読み込む前に弾き、表示も残らない
    ev(`importSaveFromFile(new window.File(['x'.repeat(11 * 1024 * 1024)], 'big.json', { type: 'application/json' }))`);
    await sleep(500);
    check('巨大ファイルで読み込み中表示が残らない', !overlayShown());
    check('巨大ファイルで今のセーブが置き換わらない', localCoins() === 738, `coins=${localCoins()}`);
    // 読めないもの(Blobでない)を渡しても表示が残らず、例外で固まらない
    let threw = false;
    try { ev(`importSaveFromFile({ size: 10, name: 'broken.json' })`); } catch (e) { threw = true; }
    await sleep(500);
    check('読めないファイルで例外が外へ漏れない', !threw);
    check('読めないファイルで読み込み中表示が残らない', !overlayShown());
    check('読めないファイルで今のセーブが置き換わらない', localCoins() === 738, `coins=${localCoins()}`);
  }

  console.log(failed === 0 ? 'RESULT: PASS' : `RESULT: FAIL (${failed})`);
  process.exit(failed === 0 ? 0 : 1);
}

run().catch((e) => { console.error('ERROR', e && e.stack || e); process.exit(2); });
