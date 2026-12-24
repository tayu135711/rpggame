/*
  クラウドセーブ(フェーズ3)のE2Eテスト (2026/12/08 追加)
  jsdomにゲーム全本を読み込み、fetchをモックバックエンドに差し替えて
  bootstrap→confirm→同期→競合→引き継ぎコード→復旧→削除を通す。
  CLOUD_TEST_REAL=1 のときは本番バックエンドに対して同じ流れを回す
  (CIではモックで回す: 本番DBを汚さず、レート制限にも触れないため)。
*/
const fs = require('fs');
const crypto = require('crypto');
const path = require('path');
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');

const repoRoot = path.join(__dirname, '..');
const htmlContent = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');
const mainTs = fs.readFileSync(path.join(repoRoot, 'src/main.ts'), 'utf8');
const scriptListMatch = mainTs.match(/const legacyScripts = \[([\s\S]*?)\];/);
if (!scriptListMatch) { console.error('legacyScripts not found'); process.exit(1); }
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
// 2026/12/18: 競合の選択画面は出さず自動で決める。選択画面が出ていないことを見る
const noConflictDialog = () => !document.body.textContent.includes('どちらの続きから遊びますか？');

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

// ---- モックバックエンド（本番APIのセマンティクスを再現） ----
function makeMockBackend() {
  const players = new Map(); // playerId -> {save, revision, displayName}
  const devices = new Map(); // deviceId -> {playerId, status, operation}
  const codes = new Map(); // code -> {playerId, used}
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
  let versionOverride = null;
  // 2026/12/09 追加: 引き継ぎ取り込み失敗・未同期発行中止のテスト用制御
  let failSaveGetOnce = false;
  let failSaveGetSkip = 0;
  let putFailure = false;
  let delaySaveGetMs = 0;
  let delaySaveGetSkip = 0;
  // 2026/12/11 追加(夜間点検): 次のPUTの直前に別端末の保存が入った状態を作る
  let advanceOnPutSave = null;
  // 2026/12/14 追加(リリース前点検): 発行/redeem/confirmの失敗注入
  let issueFailureStatus = 0;
  let redeemFailureStatus = 0;
  let confirmFailureOnce = false;
  const counts = { put: 0, issue: 0 };
  // 2026/12/20 追加: 前の続き(世代)のモック。本番と同じく、保存で前の内容が
  // 残り、戻すと今の内容が pre_restore として残って版が1つ進む
  const checksumOf = (save) => crypto.createHash('sha256').update(String(save)).digest('hex');
  const pushGeneration = (player, kind) => {
    if (!player.save) return;
    player.generations.unshift({
      generationId: `gen-${++seq}`, revision: player.revision, kind,
      createdAt: new Date(Date.now() - player.generations.length * 60000).toISOString(),
      checksum: checksumOf(player.save), sizeBytes: String(player.save).length,
      isConflictBackup: kind === 'conflict_local', save: player.save,
    });
  };
  const mockFetch = async function mockFetch(url, opts = {}) {
    const u = new URL(url);
    const method = opts.method || 'GET';
    const headers = opts.headers || {};
    const body = opts.body ? JSON.parse(opts.body) : {};
    const p = u.pathname;
    if (p === '/api/v1/version') return json(200, versionOverride || { apiVersion: 1, minClientVersion: '1.0.0', latestClientVersion: '1.0.0', forceUpdateBelow: '1.0.0', updateMessage: '', cloudSaveEnabled: true });
    if (p === '/api/v1/health') return json(200, { status: 'ok', cloudSaveEnabled: true });
    if (p === '/api/v1/error-reports') return json(202, { accepted: true });
    if (p === '/api/v1/saves/bootstrap') {
      const playerId = `player-${++seq}`;
      const deviceId = `device-${++seq}`;
      players.set(playerId, { save: null, revision: 0, displayName: null, generations: [] });
      devices.set(deviceId, { playerId, status: 'pending', operation: 'bootstrap' });
      return json(200, { deviceId, playerId, pendingExpiresAt: new Date(Date.now() + 1800000).toISOString() });
    }
    if (p === '/api/v1/devices/confirm') {
      if (confirmFailureOnce) { confirmFailureOnce = false; return err(500, 'server_error'); }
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
      if (body.localSaveData) {
        pushGeneration(player, 'transfer');
        player.save = body.localSaveData; player.revision += 1;
        if (!player.generations.length) pushGeneration(player, 'initial');
      }
      return json(200, { playerId: device.playerId, status: 'active' });
    }
    if (p === '/api/v1/saves/me' && method === 'GET') {
      if (delaySaveGetMs > 0) { if (delaySaveGetSkip > 0) { delaySaveGetSkip--; } else { const d = delaySaveGetMs; delaySaveGetMs = 0; await new Promise((r) => setTimeout(r, d)); } }
      if (failSaveGetOnce) { if (failSaveGetSkip > 0) { failSaveGetSkip--; } else { failSaveGetOnce = false; return err(500, 'server_error'); } }
      const a = auth(headers); if (a.error) return a.error;
      const player = players.get(a.device.playerId);
      if (!player.save) return err(404, 'save_not_found');
      return json(200, { saveData: player.save, revision: player.revision, saveSchemaVersion: 3, updatedAt: new Date().toISOString(), arenaEligible: true, checksum: checksumOf(player.save) });
    }
    if (p === '/api/v1/saves/me' && method === 'PUT') {
      counts.put++;
      if (putFailure) return err(500, 'server_error');
      const a = auth(headers); if (a.error) return a.error;
      const player = players.get(a.device.playerId);
      if (advanceOnPutSave) { player.save = advanceOnPutSave; player.revision += 1; advanceOnPutSave = null; }
      if (body.baseRevision !== player.revision) {
        return json(409, { errorCode: 'revision_conflict', message: 'conflict', retryable: false, currentRevision: player.revision });
      }
      if (player.save && player.save !== body.saveData) pushGeneration(player, 'interval');
      player.save = body.saveData; player.revision += 1;
      return json(200, { revision: player.revision, updatedAt: new Date().toISOString(), checksum: checksumOf(player.save) });
    }
    if (p === '/api/v1/saves/me/generations' && method === 'GET') {
      const a = auth(headers); if (a.error) return a.error;
      const player = players.get(a.device.playerId);
      return json(200, { generations: player.generations.map(({ save, ...meta }) => meta), serverTime: new Date().toISOString() });
    }
    const genRestore = p.match(/^\/api\/v1\/saves\/me\/generations\/([^/]+)\/restore$/);
    if (genRestore && method === 'POST') {
      const a = auth(headers); if (a.error) return a.error;
      const player = players.get(a.device.playerId);
      const gen = player.generations.find((g) => g.generationId === decodeURIComponent(genRestore[1]));
      if (!gen) return err(404, 'generation_not_found');
      if (body.baseRevision != null && body.baseRevision !== player.revision) {
        return json(409, { errorCode: 'revision_conflict', message: 'conflict', retryable: false, currentRevision: player.revision, recommendedAction: 'reload_generations' });
      }
      pushGeneration(player, 'pre_restore');
      player.save = gen.save; player.revision += 1;
      return json(200, { revision: player.revision, serverTime: new Date().toISOString() });
    }
    if (p === '/api/v1/transfer-codes' && method === 'POST') {
      counts.issue++;
      if (issueFailureStatus) return err(issueFailureStatus, issueFailureStatus === 429 ? 'rate_limited' : 'server_error');
      const a = auth(headers); if (a.error) return a.error;
      for (const c of codes.values()) if (c.playerId === a.device.playerId && !c.used) c.used = true;
      const code = 'ABCD-EFGH-JKMN-PQRS';
      codes.set(code, { playerId: a.device.playerId, used: false, pendingDevice: null });
      return json(200, { code, expiresAt: new Date(Date.now() + 86400000).toISOString() });
    }
    if (p === '/api/v1/transfer-codes/redeem') {
      if (redeemFailureStatus) return err(redeemFailureStatus, redeemFailureStatus === 429 ? 'rate_limited' : 'server_error');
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
    if (p === '/api/v1/players/me/display-name') {
      const a = auth(headers); if (a.error) return a.error;
      const name = String(body.displayName || '');
      if (!name || name.length > 12 || /[^\p{L}\p{N} ]/u.test(name)) return err(400, 'invalid_display_name');
      players.get(a.device.playerId).displayName = name;
      return json(200, { playerId: a.device.playerId, displayName: name });
    }
    if (p === '/api/v1/players/me' && method === 'DELETE') {
      const a = auth(headers); if (a.error) return a.error;
      if (body.confirm !== true) return err(400, 'confirmation_required');
      players.delete(a.device.playerId);
      for (const [id, d] of devices) if (d.playerId === a.device.playerId) devices.delete(id);
      return json(200, { deleted: true });
    }
    return err(404, 'not_found');
  };
  mockFetch.setVersionOverride = (v) => { versionOverride = v; };
  mockFetch.wipeDevices = () => { devices.clear(); };
  mockFetch.failNextSaveGet = () => { failSaveGetOnce = true; };
  mockFetch.failSaveGetAfter = (skip) => { failSaveGetSkip = skip; failSaveGetOnce = true; };
  mockFetch.setPutFailure = (v) => { putFailure = !!v; };
  mockFetch.delaySaveGetAfter = (skip, ms) => { delaySaveGetSkip = skip; delaySaveGetMs = ms; };
  mockFetch.advanceServerSaveOnNextPut = (save) => { advanceOnPutSave = save; };
  mockFetch.setIssueFailure = (st) => { issueFailureStatus = st || 0; };
  mockFetch.setRedeemFailure = (st) => { redeemFailureStatus = st || 0; };
  mockFetch.failNextConfirm = () => { confirmFailureOnce = true; };
  mockFetch.counts = counts;
  return mockFetch;
}

const useReal = process.env.CLOUD_TEST_REAL === '1';
// jsdomのAbortSignalはNodeのfetch(undici)が受け付けないため、実接続時はsignalを外す
window.fetch = useReal
  ? async (url, opts = {}) => {
      const { signal, ...rest } = opts;
      const res = await fetch(url, rest);
      console.log(`[fetch] ${rest.method || 'GET'} ${url} -> ${res.status}`);
      return res;
    }
  : makeMockBackend();
window.PVP_WS_BASE_URL = 'https://kuutabi-backend.onrender.com';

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
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail !== undefined ? ' => ' + detail : ''}`); }
}
async function waitFor(desc, cond, timeoutMs = 30000) {
  const t0 = Date.now();
  for (;;) {
    let ok = false;
    try { ok = !!(await cond()); } catch (e) { ok = false; }
    if (ok) return;
    if (Date.now() - t0 > timeoutMs) throw new Error(`タイムアウト(${desc})`);
    await sleep(150);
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
const confirmOpen = () => ev(`window.confirmDialogOpen === true`);
const confirmMessage = () => (document.getElementById('generic-confirm-message') || {}).textContent || '';
async function clickConfirm(yes) {
  await waitFor('確認ダイアログ', confirmOpen);
  document.getElementById(yes ? 'btn-generic-confirm-yes' : 'btn-generic-confirm-no').click();
  await waitFor('確認ダイアログが閉じる', async () => !(await confirmOpen()));
}
async function clickButtonText(text) {
  await waitFor(`ボタン「${text}」`, async () => [...document.querySelectorAll('button')].some(b => b.textContent === text));
  [...document.querySelectorAll('button')].find(b => b.textContent === text)?.click();
}
async function dismissCodePromptIfAny() {
  // 案内は遅れて出ることがあるため、固定600msではなく最大3秒ポーリングして、出たら閉じる
  const t0 = Date.now();
  while (Date.now() - t0 < 3000) {
    if (await confirmOpen() && confirmMessage().includes('引き継ぎコード')) {
      document.getElementById('btn-generic-confirm-no').click();
      await waitFor('案内が閉じる', async () => !(await confirmOpen()));
      return;
    }
    await sleep(80);
  }
}
const cloudState = () => JSON.parse(window.localStorage.getItem('kuutabi_cloud_v1') || '{}');
// 2026/12/19 採点対応: 初回発行前の引き継ぎ実習をとばす/コード表示は控えた確認をしてから閉じる
async function skipPracticeIfAny() {
  await waitFor('引き継ぎの練習', async () => !!document.getElementById('cloud-practice-dialog'));
  check('初回発行前に引き継ぎの練習が出る', document.body.textContent.includes('練習コード：'));
  document.getElementById('cloud-practice-close').click();
}
function shownCode() {
  const el = document.getElementById('cloud-code-close');
  const text = el && el.closest('.modal-overlay') ? el.closest('.modal-overlay').textContent : '';
  const m = text.match(/[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}/);
  return m ? m[0] : null;
}
function closeCodeDialog() {
  const checkEl = document.getElementById('cloud-code-saved-check');
  const closeEl = document.getElementById('cloud-code-close');
  check('コード表示は控えた確認まで閉じられない', !!checkEl && !!closeEl && closeEl.disabled === true);
  if (checkEl) { checkEl.checked = true; checkEl.dispatchEvent(new window.Event('change')); }
  if (closeEl) closeEl.click();
}
const localSave = () => window.localStorage.getItem('capture_rpg_save_v1');

function makeSave(coins) {
  return JSON.stringify({
    version: 3, coins, diamonds: 0, stageProofs: 0,
    trainer: { name: 'テスト', level: 1 },
    party: [{ name: 'テストもん', level: 1, maxHp: 10, hp: 10, atk: 5, maxMp: 5, mp: 5, exp: 0 }],
    box: [], consumables: { potion: 4 },
  });
}

function makeProgressedSave() {
  return JSON.stringify({
    version: 3, coins: 5000, diamonds: 0, stageProofs: 3,
    trainer: { name: 'テスト', level: 5 },
    party: [{ name: 'テストもん', level: 5, maxHp: 50, hp: 50, atk: 20, maxMp: 20, mp: 20, exp: 0 }],
    box: [], consumables: { potion: 4 },
    stages: [{ no: 1, unlocked: true }, { no: 5, unlocked: true }],
  });
}

(async () => {
  console.log(`[cloud-save] 読み込みエラー: ${loadErrors.length}件 ${loadErrors.slice(0, 3).join(' / ')}`);
  check('CloudSaveが公開されている', ev(`typeof window.CloudSave === 'object'`));
  // 2026/12/19 厳し目評価: 主操作(発行・引き継ぐ)を先頭に置き、
  // 状態表示・表示名はその後ろ。スマホ横持ちで主ボタンが画面外に落ちない並び
  check('設定画面: 引き継ぎの主操作が状態表示・表示名より先にある',
    htmlContent.indexOf('id="btn-cloud-issue-code"') > 0 &&
    htmlContent.indexOf('id="btn-cloud-issue-code"') < htmlContent.indexOf('id="cloud-settings-status"') &&
    htmlContent.indexOf('id="btn-cloud-redeem"') < htmlContent.indexOf('id="cloud-display-name"') &&
    htmlContent.indexOf('id="cloud-settings-section"') < htmlContent.indexOf('くわしい人向けのバックアップ'));
  check('設定画面: クラウドセーブについての注記がある',
    htmlContent.includes('セーブの引き継ぎについて') &&
    htmlContent.includes('90日で自動的に消えます') &&
    htmlContent.includes('端末内のセーブは消えません'));

  // 2026/12/09 追加: 登録前に決めた表示名が保留され、登録完了時に送られる
  ev(`window.CloudSave.setDisplayName('テスト太郎')`);
  check('登録前の表示名が保留される', cloudState().pendingDisplayName === 'テスト太郎', JSON.stringify(cloudState()));
  check('保留中の表示名が読み取れる', ev(`window.CloudSave.displayName()`) === 'テスト太郎');

  // ローカルセーブあり・クラウド未設定の状態を作る
  window.localStorage.setItem('capture_rpg_save_v1', makeSave(100));
  ev(`window.CloudSave.wireSettings();`);
  const initPromise = ev(`window.CloudSave.init()`);
  // セットアップ案内 → クラウドを始める
  await clickButtonText('始める');
  await initPromise;
  await waitFor('deviceIdが発行される', async () => !!cloudState().deviceId);
  check('bootstrap+confirmでdeviceIdが保存される', !!cloudState().deviceId);
  await waitFor('初期同期', async () => cloudState().lastRevision >= 1, 60000).catch(() => {});
  check('初期セーブがクラウドへ送られる(revision>=1)', cloudState().lastRevision >= 1, JSON.stringify(cloudState()));
  await waitFor('保留した表示名が送られる', async () => cloudState().displayName === 'テスト太郎', 30000).catch(() => {});
  check('登録完了で保留した表示名がサーバーへ送られる', cloudState().displayName === 'テスト太郎' && cloudState().pendingDisplayName === '', JSON.stringify(cloudState()));
  await dismissCodePromptIfAny();

  // セーブ更新 → 同期でrevisionが進む
  const revBefore = cloudState().lastRevision;
  window.localStorage.setItem('capture_rpg_save_v1', makeSave(200));
  ev(`window.CloudSave.onLocalSave(localStorage.getItem('capture_rpg_save_v1'))`);
  await ev(`window.CloudSave.syncNow()`);
  check('セーブ更新が同期される', cloudState().lastRevision > revBefore, JSON.stringify(cloudState()));
  await dismissCodePromptIfAny();

  // 競合: サーバー側を直接進めてから同期 → 選択画面は出ず自動で決まる
  // (2026/12/18 ユーザー指示「最新のデータから遊ぶのが自然」)。
  // 両方とも保存日時が無い場合は進んでいる方(コイン999)を採用し、
  // 選ばなかったこの端末の続き(coins=300)は競合専用控えに残る。
  const deviceId = cloudState().deviceId;
  const direct = await window.fetch('https://kuutabi-backend.onrender.com/api/v1/saves/me', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${deviceId}` },
    body: JSON.stringify({ saveData: makeSave(999), baseRevision: cloudState().lastRevision, saveSchemaVersion: 3, clientVersion: '1.0.0', idempotencyKey: 'test-direct' }),
  });
  check('直接PUTでサーバーを進められる', direct.status === 200, `status=${direct.status}`);
  window.localStorage.setItem('capture_rpg_save_v1', makeSave(300));
  ev(`window.CloudSave.onLocalSave(localStorage.getItem('capture_rpg_save_v1'))`);
  await ev(`window.CloudSave.syncNow()`);
  await waitFor('競合が自動で解決され保存された続きが読み込まれる', async () => {
    const sv = localSave();
    return sv && JSON.parse(sv).coins === 999;
  });
  check('競合でも選択画面が出ない', noConflictDialog());
  check('自動で決めた続き(coins=999)が読み込まれる', JSON.parse(localSave()).coins === 999);
  check('選ばなかったこの端末の続きが競合専用控えに残る',
    JSON.parse(window.localStorage.getItem('capture_rpg_save_v1_conflictBackup') || '{}').coins === 300);
  check('自動採用の短い通知が出る', document.body.textContent.includes('保存された続きで遊びます'));

  // 引き継ぎコード発行（設定ボタン経由）
  document.getElementById('btn-cloud-issue-code').click();
  await skipPracticeIfAny();
  await clickConfirm(true);
  await waitFor('コード表示', async () => !!document.getElementById('cloud-code-close'));
  const codeMatch = shownCode() ? [shownCode()] : null;
  check('引き継ぎコードが表示される', !!codeMatch, document.body.textContent.slice(0, 200));
  const code = codeMatch[0];
  // コード表示モーダルを閉じる
  closeCodeDialog();

  // 別端末をシミュレート: クラウド状態とローカルセーブを消して復旧する
  window.localStorage.removeItem('kuutabi_cloud_v1');
  window.localStorage.removeItem('capture_rpg_save_v1');
  ev(`cloudState = cloudLoadState(); cloudStarted = false;`);
  const init2 = ev(`window.CloudSave.init()`);
  await clickButtonText('コードで引き継ぐ'); // コードで復旧
  await waitFor('コード入力欄', async () => !!document.querySelector('input[placeholder*="XXXX"]'));
  const input = document.querySelector('input[placeholder*="XXXX"]');
  input.value = code;
  [...document.querySelectorAll('button')].find(b => b.textContent === '引き継ぐ')?.click();
  await waitFor('復旧でセーブが戻る', async () => {
    const s = localSave();
    return s && JSON.parse(s).coins === 999;
  });
  check('引き継ぎコードでセーブ(coins=999)が引き継がれる', JSON.parse(localSave()).coins === 999);
  await dismissCodePromptIfAny();
  await init2.catch(() => {});

  // 2026/12/09 追加: 引き継ぎの取り込みに失敗したら成功扱いにせず、
  // 同期PUTを止めて取り込み待ちになり、再起動時はPUTを出さずに
  // 取り込み再試行へ直接進むこと(実機で競合ダイアログになった不具合の回帰)
  if (!useReal && window.fetch.failNextSaveGet) {
    // 現在の端末(同期済み)で新しいコードを発行する
    document.getElementById('btn-cloud-issue-code').click();
    await clickConfirm(true);
    await waitFor('コード表示(取り込み失敗テスト)', async () => !!document.getElementById('cloud-code-close'));
    const code2 = shownCode();
    closeCodeDialog();

    // 別端末をシミュレートし、取り込みのGETを1回だけ失敗させる
    window.localStorage.removeItem('kuutabi_cloud_v1');
    window.localStorage.removeItem('capture_rpg_save_v1');
    ev(`cloudState = cloudLoadState(); cloudStarted = false; cloudRetryAt = 0;`);
    window.fetch.failNextSaveGet();
    const initFail = ev(`window.CloudSave.init()`);
    await clickButtonText('コードで引き継ぐ');
    await waitFor('コード入力欄(取り込み失敗テスト)', async () => !!document.querySelector('input[placeholder*="XXXX"]'));
    document.querySelector('input[placeholder*="XXXX"]').value = code2;
    [...document.querySelectorAll('button')].find(b => b.textContent === '引き継ぐ')?.click();
    await waitFor('取り込み失敗の再試行ダイアログ', async () => cloudState().redeemAdoptPending === true && [...document.querySelectorAll('button')].some(b => b.textContent === 'もう一度読み込む'));
    check('取り込み失敗時は成功扱いにならず再試行ダイアログが出る', document.body.textContent.includes('もう一度読み込む') && document.body.textContent.includes('この端末の続きで保存する'));
    check('取り込み失敗時はローカルセーブが置き換わらない', !localSave());
    check('取り込み待ち状態が保存される', cloudState().redeemAdoptPending === true, JSON.stringify(cloudState()));
    check('状態表示が取り込み待ちになる', ev(`window.CloudSave.status()`) === 'adopt-pending', ev(`window.CloudSave.status()`));
    await initFail.catch(() => {});

    // 取り込み待ちの間は同期PUTを出さず、サーバーのセーブが守られる
    const putsBeforeBlock = window.fetch.counts.put;
    window.localStorage.setItem('capture_rpg_save_v1', makeSave(111));
    ev(`window.CloudSave.onLocalSave(localStorage.getItem('capture_rpg_save_v1'))`);
    await ev(`window.CloudSave.syncNow()`);
    await waitSyncQuiet();
    check('取り込み待ちの間は同期PUTを出さない',
      await expectNever(async () => window.fetch.counts.put !== putsBeforeBlock, 600), `puts=${window.fetch.counts.put}`);
    const serverSaveRes = await window.fetch('https://kuutabi-backend.onrender.com/api/v1/saves/me', {
      headers: { Authorization: `Bearer ${cloudState().deviceId}` },
    });
    const serverSaveBody = await serverSaveRes.json();
    check('サーバーのセーブ(coins=999)が上書きされていない', JSON.parse(serverSaveBody.saveData).coins === 999);

    // 「あとで」で閉じて再起動すると、PUTを出さずに取り込み再試行へ進む
    await clickButtonText('あとで');
    ev(`cloudState = cloudLoadState(); cloudStarted = false; cloudRetryAt = 0;`);
    const putsBeforeRestart = window.fetch.counts.put;
    const initRestart = ev(`window.CloudSave.init()`);
    await waitFor('再起動で取り込みが完了する', async () => {
      const s = localSave();
      return s && JSON.parse(s).coins === 999;
    });
    await initRestart.catch(() => {});
    check('再起動時に取り込み再試行でセーブ(coins=999)が戻る', JSON.parse(localSave()).coins === 999);
    check('再起動の取り込みでは同期PUTを出さない', window.fetch.counts.put === putsBeforeRestart, `puts=${window.fetch.counts.put}`);
    check('取り込み完了で取り込み待ちが解消される', cloudState().redeemAdoptPending === false, JSON.stringify(cloudState()));
    check('再起動時に競合ダイアログへ回らない', !document.body.textContent.includes('どちらの続きから遊びますか？'));
    await dismissCodePromptIfAny();
  }

  // 2026/12/09 追加: 未同期のセーブがあるときはコード発行を中止する
  if (!useReal && window.fetch.setPutFailure) {
    window.fetch.setPutFailure(true);
    window.localStorage.setItem('capture_rpg_save_v1', makeSave(777));
    ev(`window.CloudSave.onLocalSave(localStorage.getItem('capture_rpg_save_v1'))`);
    await ev(`window.CloudSave.syncNow()`);
    check('同期失敗時は未同期(dirty)が残る', cloudState().dirty === true, JSON.stringify(cloudState()));
    const issuesBefore = window.fetch.counts.issue;
    document.getElementById('btn-cloud-issue-code').click();
    await clickConfirm(true);
    check('未同期のときはコード発行が中止される',
      await expectNever(async () => window.fetch.counts.issue !== issuesBefore, 1200), `issue=${window.fetch.counts.issue}`);
    check('発行中止の理由が表示される', document.body.textContent.includes('まだ保存できていないため'));
    window.fetch.setPutFailure(false);
    ev(`cloudRetryAt = 0;`);
    document.getElementById('btn-cloud-issue-code').click();
    await clickConfirm(true);
    await waitFor('同期後のコード表示', async () => window.fetch.counts.issue > issuesBefore);
    check('同期できればコードを発行できる', window.fetch.counts.issue > issuesBefore);
    closeCodeDialog();
    await dismissCodePromptIfAny();
  }

  // 2026/12/09 追加: サーバー側が初期状態でローカルが進行済みのとき、
  // 確認なしにローカルが置き換わらないこと(実機で初期セーブを読み込んだ事故の回帰)
  if (!useReal) {
    const directPut = async (saveData) => {
      // サーバーの現在の版数を取ってからPUTする(表示後の更新も再現できるように)
      const cur = await window.fetch('https://kuutabi-backend.onrender.com/api/v1/saves/me', {
        headers: { Authorization: `Bearer ${cloudState().deviceId}` },
      });
      const curBody = cur.status === 200 ? await cur.json() : {};
      return window.fetch('https://kuutabi-backend.onrender.com/api/v1/saves/me', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cloudState().deviceId}` },
        body: JSON.stringify({ saveData, baseRevision: typeof curBody.revision === 'number' ? curBody.revision : cloudState().lastRevision, saveSchemaVersion: 3, clientVersion: '1.0.0', idempotencyKey: `test-guard-${Date.now()}-${Math.random()}` }),
      });
    };
    const serverCoins = async () => {
      const res = await window.fetch('https://kuutabi-backend.onrender.com/api/v1/saves/me', {
        headers: { Authorization: `Bearer ${cloudState().deviceId}` },
      });
      const body = await res.json();
      return JSON.parse(body.saveData).coins;
    };

    // 同期済みの状態でコードを発行し、その後サーバー側だけ初期状態にする
    document.getElementById('btn-cloud-issue-code').click();
    await clickConfirm(true);
    await waitFor('コード表示(進行度確認テスト)', async () => !!document.getElementById('cloud-code-close'));
    const code3 = shownCode();
    closeCodeDialog();
    const putInitial = await directPut(makeSave(0));
    check('サーバー側を初期状態にできる', putInitial.status === 200, `status=${putInitial.status}`);
    // ローカルは進行済みセーブにする(同期はさせない)
    window.localStorage.setItem('capture_rpg_save_v1', makeProgressedSave());

    // 引き継ぎで取り込むと、進行度の確認が出て確認なしには置き換わらない
    ev(`cloudOpenRedeemDialog()`);
    await waitFor('コード入力欄(進行度確認テスト)', async () => !!document.querySelector('input[placeholder*="XXXX"]'));
    document.querySelector('input[placeholder*="XXXX"]').value = code3;
    [...document.querySelectorAll('button')].find(b => b.textContent === '引き継ぐ')?.click();
    await waitFor('進行度の確認ダイアログ', async () => (await confirmOpen()) && confirmMessage().includes('進んでいない'));
    check('サーバーが進んでいないとき進行度の確認が出る',
      confirmMessage().includes('保存された続き:') && confirmMessage().includes('この端末:') && confirmMessage().includes('5000'),
      confirmMessage());
    check('確認前はローカルセーブが置き換わらない', JSON.parse(localSave()).coins === 5000);
    await clickConfirm(false); // やめる
    // やめた後に遅れて置き換わらないことを、観測窓の間ずっと不変であることで確かめる
    check('やめたらローカルセーブが守られる',
      await expectNever(async () => { const s = localSave(); return !s || JSON.parse(s).coins !== 5000; }, 600)
        && JSON.parse(localSave()).coins === 5000);
    check('やめたら取り込み待ちで同期が止まる', cloudState().redeemAdoptPending === true, JSON.stringify(cloudState()));
    const putsBeforeGuardSync = window.fetch.counts.put;
    await ev(`window.CloudSave.syncNow()`);
    check('やめた後も同期PUTを出さない', window.fetch.counts.put === putsBeforeGuardSync, `puts=${window.fetch.counts.put}`);

    // 再試行して確認で読み込むと、初めて置き換わる
    ev(`void cloudRetryRedeemAdopt()`);
    await waitFor('再試行でも進行度の確認が出る', async () => (await confirmOpen()) && confirmMessage().includes('進んでいない'));
    await clickConfirm(true); // サーバーのセーブを読み込む
    await waitFor('確認後にサーバーのセーブが読み込まれる', async () => {
      const s = localSave();
      return s && JSON.parse(s).coins === 0;
    });
    check('確認したらサーバーのセーブ(coins=0)が読み込まれる', JSON.parse(localSave()).coins === 0);
    check('読み込み完了で取り込み待ちが解消される', cloudState().redeemAdoptPending === false, JSON.stringify(cloudState()));
    // 取り込み直後はガードが残り、再読み込み後の検証(ここでは同期)で解ける
    check('取り込み直後は取り込みガードが残る', cloudState().serverAdoptPending === true, JSON.stringify(cloudState()));
    await ev(`window.CloudSave.syncNow()`);
    check('一致の検証で取り込みガードが解ける', cloudState().serverAdoptPending === false, JSON.stringify(cloudState()));

    // 競合の自動解決: 日時が信用できる場合は新しい方を採用する。
    // 進み具合が大きく戻る場合でも選択画面は出さず、選ばなかった続きは
    // 競合専用控えに残る(2026/12/18)。進行度の確認も重ねない。
    const progressedOldLocal = JSON.parse(makeProgressedSave());
    progressedOldLocal.savedAt = Date.now() - 120000;
    window.localStorage.setItem('capture_rpg_save_v1', JSON.stringify(progressedOldLocal));
    ev(`window.CloudSave.onLocalSave(localStorage.getItem('capture_rpg_save_v1'))`);
    const serverNewerBehind = JSON.parse(makeSave(10));
    serverNewerBehind.savedAt = Date.now() - 1000;
    const putInitial2 = await directPut(JSON.stringify(serverNewerBehind));
    check('競合テスト用にサーバーを進められる', putInitial2.status === 200, `status=${putInitial2.status}`);
    await ev(`window.CloudSave.syncNow()`);
    await waitFor('新しい保存された続きが自動で読み込まれる', async () => {
      const sv = localSave();
      return sv && JSON.parse(sv).coins === 10;
    });
    check('進み具合が戻っても選択画面が出ない', noConflictDialog());
    check('新しい保存された続き(coins=10)が読み込まれる', JSON.parse(localSave()).coins === 10);
    check('進行度の確認ダイアログは重ならない', !(await confirmOpen()));
    check('選ばなかった進んだこの端末の続きが競合専用控えに残る',
      JSON.parse(window.localStorage.getItem('capture_rpg_save_v1_conflictBackup') || '{}').coins === 5000);
    await ev(`window.CloudSave.syncNow()`); // 再読み込み後の検証を模す(ガード解除)
    check('自動解決の取り込み後もガードが解ける', cloudState().serverAdoptPending === false, JSON.stringify(cloudState()));
    // この端末が新しい場合は、この端末の続きを保存し、保存された続きを控えに残す
    const progressedNewLocal = JSON.parse(makeProgressedSave());
    progressedNewLocal.savedAt = Date.now() - 1000;
    window.localStorage.setItem('capture_rpg_save_v1', JSON.stringify(progressedNewLocal));
    ev(`window.CloudSave.onLocalSave(localStorage.getItem('capture_rpg_save_v1'))`);
    const serverOlderBehind = JSON.parse(makeSave(20));
    serverOlderBehind.savedAt = Date.now() - 120000;
    const putInitial3 = await directPut(JSON.stringify(serverOlderBehind));
    check('競合テスト用にサーバーを進められる(2回目)', putInitial3.status === 200, `status=${putInitial3.status}`);
    await ev(`window.CloudSave.syncNow()`);
    await waitFor('新しいこの端末のセーブが自動で保存される', async () => (await serverCoins()) === 5000);
    check('この端末が新しい場合も選択画面が出ない', noConflictDialog());
    check('新しいこの端末の続きが保存される', (await serverCoins()) === 5000);
    check('選ばなかった保存された続きが競合専用控えに残る',
      JSON.parse(window.localStorage.getItem('capture_rpg_save_v1_conflictBackup') || '{}').coins === 20);

    // 2026/12/11 追加(安定性試験で検出): 上書き処理のGET待ちの間に定期同期が
    // 古いrevisionでPUTして409になると、上書きPUTが飲み込まれて競合が
    // 解消できない形になる回帰。上書き中・自動解決中は定期同期を止める。
    const progressedRace = JSON.parse(makeProgressedSave()); progressedRace.coins = 5002;
    window.localStorage.setItem('capture_rpg_save_v1', JSON.stringify(progressedRace));
    ev(`window.CloudSave.onLocalSave(localStorage.getItem('capture_rpg_save_v1'))`);
    const putInitialRace = await directPut(makeSave(40));
    check('競合テスト用にサーバーを進められる(競合再現)', putInitialRace.status === 200, `status=${putInitialRace.status}`);
    // 同期409の確認GETは通し、自動解決の取得GETだけ遅らせる
    window.fetch.delaySaveGetAfter(1, 900);
    await ev(`window.CloudSave.syncNow()`);
    await new Promise((r) => setTimeout(r, 250));
    ev(`window.CloudSave.syncNow()`); // 定期同期の割り込みを模す
    await waitFor('割り込みがあってもこの端末のセーブが保存される', async () => (await serverCoins()) === 5002);
    check('定期同期の割り込みがあっても自動解決が完了する', (await serverCoins()) === 5002);
    check('自動解決の完了後に選択画面が出ない', noConflictDialog());


    // 競合の自動解決で保存された続きを取得できない場合は、見ていない
    // 内容を上書きせず競合状態のままにし、設定の「今すぐ保存」で
    // 自動解決を再試行できる(2026/12/18。選択画面は出さない)。
    const progressed2 = JSON.parse(makeProgressedSave()); progressed2.coins = 5001;
    window.localStorage.setItem('capture_rpg_save_v1', JSON.stringify(progressed2));
    ev(`window.CloudSave.onLocalSave(localStorage.getItem('capture_rpg_save_v1'))`);
    const putInitial4 = await directPut(makeSave(30));
    check('取得失敗テスト用にサーバーを進められる', putInitial4.status === 200, `status=${putInitial4.status}`);
    window.fetch.failSaveGetAfter(1); // 同期409の確認GETは通し、自動解決の取得GETだけ失敗させる
    await ev(`window.CloudSave.syncNow()`);
    await waitFor('取得失敗で競合状態のままになる', async () =>
      ev(`window.CloudSave.status()`) === 'conflict' && ev(`cloudConflictResolving`) === false);
    await dismissCodePromptIfAny();
    check('取得失敗でも選択画面が出ない', noConflictDialog());
    check('取得失敗時はこの端末のセーブが守られる', JSON.parse(localSave()).coins === 5001);
    check('取得失敗時に保存された続きが上書きされない', (await serverCoins()) === 30);
    check('状態表示が確認中になる',
      (document.getElementById('cloud-settings-status') || {}).textContent.includes('続きを確認中です'),
      (document.getElementById('cloud-settings-status') || {}).textContent);
    document.getElementById('btn-cloud-sync-now')?.click();
    await waitFor('今すぐ保存で自動解決を再試行できる', async () => (await serverCoins()) === 5001);
    check('再試行でこの端末の続きが保存される', (await serverCoins()) === 5001);
    check('再試行でも選択画面が出ない', noConflictDialog());

    // 2026/12/11 追加(夜間点検): 上書き処理のGETとPUTの間に別端末が保存すると
    // 上書きPUTが409になる。2026/12/18 からは選択画面へ戻さず、最新の
    // 両方を見比べて自動で判定し直す。見ていない続きは競合専用控えに残す。
    const progressedRace2 = JSON.parse(makeProgressedSave()); progressedRace2.coins = 5003;
    window.localStorage.setItem('capture_rpg_save_v1', JSON.stringify(progressedRace2));
    ev(`window.CloudSave.onLocalSave(localStorage.getItem('capture_rpg_save_v1'))`);
    const putInitialRace2 = await directPut(makeSave(50));
    check('競合テスト用にサーバーを進められる(上書き409)', putInitialRace2.status === 200, `status=${putInitialRace2.status}`);
    window.fetch.advanceServerSaveOnNextPut(makeSave(5151)); // 上書きPUTの直前に別端末の保存が入る
    await ev(`window.CloudSave.syncNow()`);
    await waitFor('上書き409でも自動で判定し直して保存される', async () => (await serverCoins()) === 5003);
    check('上書き409でも選択画面が出ない', noConflictDialog());
    check('判定し直しでこの端末の続きが保存される', (await serverCoins()) === 5003);
    check('上書き409でこの端末のセーブも残る', JSON.parse(localSave()).coins === 5003);
    check('判定し直しで見た保存された続きが競合専用控えに残る',
      JSON.parse(window.localStorage.getItem('capture_rpg_save_v1_conflictBackup') || '{}').coins === 5151);
    await dismissCodePromptIfAny();

    // 2026/12/11 追加(夜間点検): 競合状態のとき、設定の「今すぐ保存」から
    // 自動解決・案内へ戻れること。未来版セーブの案内を閉じた状態
    // (競合状態のまま画面だけ閉じた形)で確認する。
    const futureSave = JSON.parse(makeSave(60)); futureSave.version = 99;
    const putFuture = await directPut(JSON.stringify(futureSave));
    check('未来版テスト用にサーバーを進められる', putFuture.status === 200, `status=${putFuture.status}`);
    const progressedFuture = JSON.parse(localSave()); progressedFuture.coins = 5004;
    window.localStorage.setItem('capture_rpg_save_v1', JSON.stringify(progressedFuture));
    ev(`window.CloudSave.onLocalSave(localStorage.getItem('capture_rpg_save_v1'))`);
    await ev(`window.CloudSave.syncNow()`);
    await waitFor('未来版の案内モーダル', async () => document.body.textContent.includes('セーブの更新が必要です'));
    check('未来版では更新案内が出る', document.body.textContent.includes('新しいバージョンのセーブです'));
    [...document.querySelectorAll('button')].find(b => b.textContent === 'とじる' && b.closest('.modal-overlay')?.textContent.includes('セーブの更新が必要です'))?.click();
    await waitFor('未来版モーダルが閉じる', async () => !document.body.textContent.includes('セーブの更新が必要です'));
    document.getElementById('btn-cloud-sync-now')?.click();
    await waitFor('今すぐ保存で未来版の案内へ戻れる', async () => document.body.textContent.includes('セーブの更新が必要です'));
    check('競合状態では今すぐ保存で更新案内へ戻れる', document.body.textContent.includes('セーブの更新が必要です'));
    check('未来版でも競合の選択画面は出ない', noConflictDialog());
    [...document.querySelectorAll('button')].find(b => b.textContent === 'とじる' && b.closest('.modal-overlay')?.textContent.includes('セーブの更新が必要です'))?.click();
    await waitFor('未来版モーダルが再び閉じる', async () => !document.body.textContent.includes('セーブの更新が必要です'));
    check('未来版のセーブは上書きされていない', (await serverCoins()) === 60);
    // 後続テストへ競合状態を持ち越さない: サーバーを通常版に戻し、
    // 設定の「今すぐ保存」で自動解決して同期済みに戻す
    const progressedBack = JSON.parse(makeProgressedSave()); progressedBack.coins = 5001;
    window.localStorage.setItem('capture_rpg_save_v1', JSON.stringify(progressedBack));
    ev(`window.CloudSave.onLocalSave(localStorage.getItem('capture_rpg_save_v1'))`);
    const putBack = await directPut(makeSave(40));
    check('後始末用にサーバーを通常版へ戻せる', putBack.status === 200, `status=${putBack.status}`);
    document.getElementById('btn-cloud-sync-now')?.click();
    await waitFor('後始末で同期済みに戻る', async () => (await serverCoins()) === 5001);
    check('後始末で同期済みに戻る', (await serverCoins()) === 5001);
    check('後始末でも選択画面が出ない', noConflictDialog());
    // 後続テストは「変更あり」の状態から同期で競合を作るため、変更ありに戻しておく
    ev(`window.CloudSave.onLocalSave(localStorage.getItem('capture_rpg_save_v1'))`);


    // 進み具合(開けた宝箱)に差があっても選択画面は出さず、日時が新しい
    // この端末の続きを自動で使う(2026/12/18)。選ばなかった保存された
    // 続きは競合専用控えに残る。
    const equalBase = { version: 3, coins: 988, diamonds: 0, stageProofs: 4, savedAt: 1700000000000,
      trainer: { name: 'テスト', level: 18 },
      party: [{ name: 'テストもん', level: 18, maxHp: 50, hp: 50, atk: 20, maxMp: 20, mp: 20, exp: 0 }],
      box: [], consumables: { potion: 4 }, stages: [{ no: 1, unlocked: true }, { no: 5, unlocked: true }] };
    window.localStorage.setItem('capture_rpg_save_v1', JSON.stringify(
      { ...equalBase, savedAt: 1700003600000, coins: 1138, diamonds: 2, stamina: 0, openedChests: ['a'] }));
    ev(`window.CloudSave.onLocalSave(localStorage.getItem('capture_rpg_save_v1'))`);
    const putEqual = await directPut(JSON.stringify({ ...equalBase, stamina: 1 }));
    check('進み具合の差テスト用にサーバーを進められる', putEqual.status === 200, `status=${putEqual.status}`);
    await ev(`window.CloudSave.syncNow()`);
    await waitFor('進み具合の差でも新しいこの端末の続きが自動で保存される', async () => (await serverCoins()) === 1138);
    check('進み具合に差があっても選択画面が出ない', noConflictDialog());
    check('新しいこの端末の内容が保たれる', JSON.parse(localSave()).diamonds === 2);
    check('選ばなかった保存された続きが競合専用控えに残る',
      JSON.parse(window.localStorage.getItem('capture_rpg_save_v1_conflictBackup') || '{}').coins === 988);
    check('自動保存の短い通知が出る', document.body.textContent.includes('この端末の続きを保存しました'));
    await dismissCodePromptIfAny();
    check('自動解決後は取り込みガードが残らない', cloudState().serverAdoptPending === false, JSON.stringify(cloudState()));

    // 実質差の判定項目を固定する(メタデータだけの差は実質差なし)
    const eq = (a, b) => ev(`window.CloudSave.savesSubstantivelyEqual(${JSON.stringify(JSON.stringify(a))}, ${JSON.stringify(JSON.stringify(b))})`);
    check('実質差判定: 保存時刻・版数だけの差は実質差なし', eq(
      { ...equalBase, version: 5, savedAt: 1700000060000, updatedAt: 1700000060000, lastStaminaTick: 1700000060000 },
      { ...equalBase, version: 4, savedAt: 1700000000000 }) === true);
    check('実質差判定: v5補完項目の有無は実質差なし', eq(
      { ...equalBase, version: 5, claimedPresentIds: [], loginBonusCyclesCompleted: 0, dexCompletedAt: null },
      { ...equalBase, version: 4 }) === true);
    check('実質差判定: 魚の傷み(ageMs)だけの差は実質差なし', eq(
      { ...equalBase, fishStock: [{ name: 'アジ', ageMs: 99999, cold: false }] },
      { ...equalBase, fishStock: [{ name: 'アジ', ageMs: 0, cold: false }] }) === true);
    check('実質差判定: 初期値だけの記録項目(bossRushGate等)の有無は実質差なし', eq(
      { ...equalBase, version: 7,
        bossRushGate: { bestStreak: 0, cleared: false, claimedMilestones: [], letterOwned: false, thanksSeen: false, gateNoticeSeen: false },
        infiniteIsland: { bestFloor: 0, checkpoint: 0, cleared: false, claimedMilestones: [], runSeedCounter: 0, noticeSeen: false, thanksSeen: false },
        fieldBattle: { whaleCleared: false, whaleWins: 0, whaleProof: false },
        cooking: { cookedMeals: [], activeMealName: null, activeMealFishName: null, unlockedRecipes: ['ぽかぽかおべんとう'], noMeal: false },
        compost: { berries: 0, nuts: 0 }, field: { vegetable: 0, herb: 0, melon: 0 } },
      { ...equalBase, version: 6 }) === true);
    check('実質差判定: 記録が進んでいれば実質差あり', eq(
      { ...equalBase, bossRushGate: { bestStreak: 3, cleared: false, claimedMilestones: [], letterOwned: false, thanksSeen: false, gateNoticeSeen: false } },
      equalBase) === false);
    check('実質差判定: 冷蔵庫項目の初期値だけの差は実質差なし', eq(
      { ...equalBase, version: 8, party: [{ ...equalBase.party[0], fridgeShelf: null, fridgeSlot: null, fridgePage: null, expiryPrintPos: 'back', expiryChecked: false, wrapResult: null, wrapped: false }] },
      equalBase) === true);
    check('実質差判定: 期限確認済みの差は実質差あり', eq(
      { ...equalBase, version: 8, party: [{ ...equalBase.party[0], expiryPrintPos: 'back', expiryChecked: true }] },
      equalBase) === false);
    check('実質差判定: コインの差は実質差あり', eq({ ...equalBase, coins: 989 }, equalBase) === false);
    check('実質差判定: ダイヤの差は実質差あり', eq({ ...equalBase, diamonds: 1 }, equalBase) === false);
    check('実質差判定: 開けた宝箱の差は実質差あり', eq({ ...equalBase, openedChests: ['a'] }, equalBase) === false);
    check('実質差判定: 壊れたJSONは実質差なしにしない', ev(`window.CloudSave.savesSubstantivelyEqual('{broken', ${JSON.stringify(JSON.stringify(equalBase))})`) === false);
    // 要約一致判定: 日時・コイン・ダイヤ・胃袋だけの差は一致、進み具合の差は不一致
    const summaryMatch = (a, b) => ev(`window.CloudSave.saveSummariesMatchExceptTime(window.CloudSave.summarizeSave(${JSON.stringify(JSON.stringify(a))}), window.CloudSave.summarizeSave(${JSON.stringify(JSON.stringify(b))}))`);
    check('要約一致判定: 日時と胃袋だけの差は一致', summaryMatch(
      { ...equalBase, savedAt: 1700003600000, stamina: 10 },
      { ...equalBase, savedAt: 1700000000000, stamina: 90 }) === true);
    check('要約一致判定: コインとダイヤと胃袋の差は一致', summaryMatch(
      { ...equalBase, coins: 4827, diamonds: 3, stamina: 0 },
      { ...equalBase, coins: 4677, diamonds: 1, stamina: 1 }) === true);
    check('要約一致判定: 到達ステージの差は不一致', summaryMatch(
      { ...equalBase, stages: [{ no: 1, unlocked: true }, { no: 6, unlocked: true }] }, equalBase) === false);
    check('要約一致判定: レベルの差は不一致', summaryMatch(
      { ...equalBase, trainer: { name: 'テスト', level: 19 } }, equalBase) === false);
    check('要約一致判定: 証の差は不一致', summaryMatch({ ...equalBase, stageProofs: 5 }, equalBase) === false);
    check('要約一致判定: ボックスの差は不一致', summaryMatch(
      { ...equalBase, box: [{ name: 'ボックスもん', level: 1 }] }, equalBase) === false);
    check('要約一致判定: 開けた宝箱の差は不一致', summaryMatch(
      { ...equalBase, openedChests: ['a'] }, equalBase) === false);
    // 小さい違いだけの判定: 要約に出ない進行の差では自動採用しない
    const smallDiff = (a, b) => ev(`window.CloudSave.savesDifferOnlySmallValues(${JSON.stringify(JSON.stringify(a))}, ${JSON.stringify(JSON.stringify(b))})`);
    check('小さい違い判定: コイン・ダイヤ・胃袋だけの差は小さい違い', smallDiff(
      { ...equalBase, coins: 4827, diamonds: 3, stamina: 0 },
      { ...equalBase, coins: 4677, diamonds: 1, stamina: 1 }) === true);
    check('小さい違い判定: 装備の差は小さい違いにしない', smallDiff(
      { ...equalBase, playerEquipInventory: [{ name: '星5の剣' }] }, equalBase) === false);
    check('小さい違い判定: 受取記録の差は小さい違いにしない', smallDiff(
      { ...equalBase, claimedPresentIds: ['p1'] }, equalBase) === false);
    check('小さい違い判定: 壊れたJSONは小さい違いにしない',
      ev(`window.CloudSave.savesDifferOnlySmallValues('{broken', ${JSON.stringify(JSON.stringify(equalBase))})`) === false);
    check('要約一致判定: 要約が取れなければ一致にしない',
      ev(`window.CloudSave.saveSummariesMatchExceptTime(null, window.CloudSave.summarizeSave(${JSON.stringify(JSON.stringify(equalBase))}))`) === false);

    // メタデータだけの差ではダイアログを出さず、新しい方を自動採用する(2026/12/11 実機報告)
    const metaBase = { ...equalBase, version: 5, coins: 777, savedAt: 1700001000000, updatedAt: 1700001000000, lastStaminaTick: 1700001000000 };
    const putMeta1 = await directPut(JSON.stringify(metaBase));
    check('メタデータ差テスト用にサーバーを進められる', putMeta1.status === 200, `status=${putMeta1.status}`);
    window.localStorage.setItem('capture_rpg_save_v1', JSON.stringify({ ...metaBase, savedAt: 1700001060000, updatedAt: 1700001060000, lastStaminaTick: 1700001060000 }));
    ev(`window.CloudSave.onLocalSave(localStorage.getItem('capture_rpg_save_v1'))`);
    await ev(`window.CloudSave.syncNow()`);
    await waitFor('メタデータ差(この端末が新しい)は自動で同期される', async () => {
      const res = await window.fetch('https://kuutabi-backend.onrender.com/api/v1/saves/me', { headers: { Authorization: `Bearer ${cloudState().deviceId}` } });
      const body = await res.json();
      return body.saveData && JSON.parse(body.saveData).savedAt === 1700001060000;
    });
    check('メタデータ差ではダイアログが出ない(この端末が新しい)', !document.body.textContent.includes('どちらの続きから遊びますか？'));
    check('メタデータ差では内容が保たれる', JSON.parse(localSave()).coins === 777);
    const putMeta2 = await directPut(JSON.stringify({ ...metaBase, savedAt: 1700001120000, updatedAt: 1700001120000, lastStaminaTick: 1700001120000 }));
    check('メタデータ差テスト用にサーバーを進められる(2回目)', putMeta2.status === 200, `status=${putMeta2.status}`);
    // この端末側も保存し直し(メタデータだけ進む)で同期を起こす。保存された続きの方が新しい
    window.localStorage.setItem('capture_rpg_save_v1', JSON.stringify({ ...metaBase, savedAt: 1700001070000, updatedAt: 1700001070000, lastStaminaTick: 1700001070000 }));
    ev(`window.CloudSave.onLocalSave(localStorage.getItem('capture_rpg_save_v1'))`);
    await ev(`window.CloudSave.syncNow()`);
    await waitFor('メタデータ差(保存された続きが新しい)は自動で読み込まれる', async () => {
      const sv = localSave();
      return sv && JSON.parse(sv).savedAt === 1700001120000;
    });
    check('メタデータ差ではダイアログが出ない(保存された続きが新しい)', !document.body.textContent.includes('どちらの続きから遊びますか？'));
    check('自動採用後も内容が保たれる', JSON.parse(localSave()).coins === 777);
    await ev(`window.CloudSave.syncNow()`); // 再読み込み後の検証を模す(ガード解除)
    check('メタデータ差の自動採用後もガードが解ける', cloudState().serverAdoptPending === false, JSON.stringify(cloudState()));

    // 2026/12/17 実機報告＋夜間点検、2026/12/18 変更: 要約が同じで
    // 持ち物・記録に差があっても選択画面は出さず、新しい方を自動で使う。
    // 選ばなかった続きは競合専用控えに残る。
    const summaryBase = { version: 7, coins: 4677, diamonds: 3, stageProofs: 7, stamina: 80,
      trainer: { name: 'テスト', level: 86 },
      party: [{ name: 'テストもん', level: 86, maxHp: 500, hp: 500, atk: 100, maxMp: 100, mp: 100, exp: 0 }],
      box: [{ name: 'ボックスもん', level: 10, maxHp: 50, hp: 50, atk: 10, maxMp: 10, mp: 10, exp: 0 }],
      consumables: { potion: 4 }, openedChests: ['a', 'b'],
      stages: [{ no: 1, unlocked: true }, { no: 17, unlocked: true }] };
    const summaryServerOld = { ...summaryBase, savedAt: 1700002000000, updatedAt: 1700002000000,
      storyFlags: { seenOld: true }, consumables: { potion: 3 } };
    const summaryLocalNew = { ...summaryBase, savedAt: 1700003000000, updatedAt: 1700003000000,
      storyFlags: { seenNew: true }, consumables: { potion: 4 } };
    const putSummary1 = await directPut(JSON.stringify(summaryServerOld));
    check('要約一致テスト用にサーバーを進められる', putSummary1.status === 200, `status=${putSummary1.status}`);
    window.localStorage.setItem('capture_rpg_save_v1', JSON.stringify(summaryLocalNew));
    ev(`window.CloudSave.onLocalSave(localStorage.getItem('capture_rpg_save_v1'))`);
    await ev(`window.CloudSave.syncNow()`);
    await waitFor('持ち物・記録の差でも新しいこの端末の続きが自動で保存される', async () => {
      const res = await window.fetch('https://kuutabi-backend.onrender.com/api/v1/saves/me', { headers: { Authorization: `Bearer ${cloudState().deviceId}` } });
      const body = await res.json();
      return body.saveData && JSON.parse(body.saveData).savedAt === 1700003000000;
    });
    check('持ち物・記録の差でも選択画面が出ない', noConflictDialog());
    check('新しいこの端末の内容が保たれる', JSON.parse(localSave()).storyFlags.seenNew === true);
    check('選ばなかった保存された続きが競合専用控えに残る',
      JSON.parse(window.localStorage.getItem('capture_rpg_save_v1_conflictBackup') || '{}').savedAt === 1700002000000);
    const summaryServerNew = { ...summaryBase, savedAt: 1700004000000, updatedAt: 1700004000000,
      storyFlags: { seenServerNew: true }, consumables: { potion: 5 } };
    const putSummary2 = await directPut(JSON.stringify(summaryServerNew));
    check('要約一致テスト用にサーバーを進められる(2回目)', putSummary2.status === 200, `status=${putSummary2.status}`);
    // この端末側も少しだけ保存し直して同期を起こす(要約は同じ・日時は古いまま)
    const summaryLocalOlder = { ...summaryLocalNew, savedAt: 1700003100000, updatedAt: 1700003100000,
      storyFlags: { seenLocalAgain: true } };
    window.localStorage.setItem('capture_rpg_save_v1', JSON.stringify(summaryLocalOlder));
    ev(`window.CloudSave.onLocalSave(localStorage.getItem('capture_rpg_save_v1'))`);
    await ev(`window.CloudSave.syncNow()`);
    await waitFor('持ち物・記録の差でも新しい保存された続きが自動で読み込まれる', async () => {
      const sv = localSave();
      return sv && JSON.parse(sv).savedAt === 1700004000000;
    });
    check('持ち物・記録の差でも選択画面が出ない(2回目)', noConflictDialog());
    check('新しい保存された内容が読み込まれる', JSON.parse(localSave()).storyFlags.seenServerNew === true);
    check('選ばなかった古いこの端末の続きが控えに残る',
      JSON.parse(window.localStorage.getItem('capture_rpg_save_v1_backup') || '{}').savedAt === 1700003100000);
    check('選ばなかった古いこの端末の続きが競合専用控えにも残る',
      JSON.parse(window.localStorage.getItem('capture_rpg_save_v1_conflictBackup') || '{}').savedAt === 1700003100000);
    await ev(`window.CloudSave.syncNow()`); // 再読み込み後の検証を模す(ガード解除)
    check('自動解決の取り込みでもガードが解ける', cloudState().serverAdoptPending === false, JSON.stringify(cloudState()));

    // 2026/12/17 実機報告: 進み具合が同じでコイン・胃袋だけ違う場合も
    // 選ばせず、あとで保存した方を自動で使う(コイン4827/胃袋0 と 4677/1)
    const smallServerOld = { ...summaryBase, coins: 4677, stamina: 1,
      savedAt: 1700005000000, updatedAt: 1700005000000 };
    const smallLocalNew = { ...summaryBase, coins: 4827, stamina: 0,
      savedAt: 1700006000000, updatedAt: 1700006000000 };
    const putSmall1 = await directPut(JSON.stringify(smallServerOld));
    check('小さい違いテスト用にサーバーを進められる', putSmall1.status === 200, `status=${putSmall1.status}`);
    window.localStorage.setItem('capture_rpg_save_v1', JSON.stringify(smallLocalNew));
    ev(`window.CloudSave.onLocalSave(localStorage.getItem('capture_rpg_save_v1'))`);
    await ev(`window.CloudSave.syncNow()`);
    await waitFor('小さい違い・この端末が新しい場合は自動で保存される', async () => {
      const res = await window.fetch('https://kuutabi-backend.onrender.com/api/v1/saves/me', { headers: { Authorization: `Bearer ${cloudState().deviceId}` } });
      const body = await res.json();
      return body.saveData && JSON.parse(body.saveData).savedAt === 1700006000000;
    });
    check('小さい違いではダイアログが出ない(この端末が新しい)', !document.body.textContent.includes('どちらの続きから遊びますか？'));
    check('小さい違いでは新しいこの端末の内容が保たれる', JSON.parse(localSave()).coins === 4827);
    const smallServerNew = { ...summaryBase, coins: 4900, diamonds: 4, stamina: 50,
      savedAt: 1700007000000, updatedAt: 1700007000000 };
    const putSmall2 = await directPut(JSON.stringify(smallServerNew));
    check('小さい違いテスト用にサーバーを進められる(2回目)', putSmall2.status === 200, `status=${putSmall2.status}`);
    const smallLocalOlder = { ...smallLocalNew, savedAt: 1700006100000, updatedAt: 1700006100000 };
    window.localStorage.setItem('capture_rpg_save_v1', JSON.stringify(smallLocalOlder));
    ev(`window.CloudSave.onLocalSave(localStorage.getItem('capture_rpg_save_v1'))`);
    await ev(`window.CloudSave.syncNow()`);
    await waitFor('小さい違い・保存された続きが新しい場合は自動で読み込まれる', async () => {
      const sv = localSave();
      return sv && JSON.parse(sv).savedAt === 1700007000000;
    });
    check('小さい違いではダイアログが出ない(保存された続きが新しい)', !document.body.textContent.includes('どちらの続きから遊びますか？'));
    check('小さい違いでは新しい保存された内容が読み込まれる', JSON.parse(localSave()).coins === 4900);
    check('小さい違いの自動採用でも古いこの端末の続きが控えに残る',
      JSON.parse(window.localStorage.getItem('capture_rpg_save_v1_backup') || '{}').savedAt === 1700006100000);
    // 2026/12/17 夜間点検: 通常保存で上書きされる控えとは別に、競合専用の
    // 控えスロットにも残る(次のオートセーブで消えない)
    check('競合で選ばなかった続きが専用控えにも残る',
      JSON.parse(window.localStorage.getItem('capture_rpg_save_v1_conflictBackup') || '{}').savedAt === 1700006100000);
    await ev(`window.CloudSave.syncNow()`); // 再読み込み後の検証を模す(ガード解除)
    check('小さい違いの自動採用後もガードが解ける', cloudState().serverAdoptPending === false, JSON.stringify(cloudState()));

    // 2026/12/17 夜間点検、2026/12/18 変更: 端末時計が大きく進んだ側の
    // 保存日時は順序判定に使わず、進み具合で決める。未来日時の側を
    // 「新しい」と誤判定して進行を巻き戻さず、選択画面も出さない。
    const skewFuture = Date.now() + 12 * 60 * 60 * 1000;
    const skewServer = { ...summaryBase, coins: 1111, savedAt: skewFuture, updatedAt: skewFuture,
      storyFlags: { seenSkewServer: true } };
    const putSkew1 = await directPut(JSON.stringify(skewServer));
    check('時計ずれテスト用にサーバーを進められる', putSkew1.status === 200, `status=${putSkew1.status}`);
    const skewLocal = { ...summaryBase, coins: 2222, savedAt: Date.now() - 60000, updatedAt: Date.now() - 60000,
      storyFlags: { seenSkewLocal: true } };
    window.localStorage.setItem('capture_rpg_save_v1', JSON.stringify(skewLocal));
    ev(`window.CloudSave.onLocalSave(localStorage.getItem('capture_rpg_save_v1'))`);
    await ev(`window.CloudSave.syncNow()`);
    await waitFor('未来日時の保存された続きでは進んでいるこの端末が使われる', async () => (await serverCoins()) === 2222);
    check('未来日時でも選択画面が出ない', noConflictDialog());
    check('未来日時の側を新しいと誤判定しない', JSON.parse(localSave()).coins === 2222);
    check('選ばなかった未来日時の続きが競合専用控えに残る',
      JSON.parse(window.localStorage.getItem('capture_rpg_save_v1_conflictBackup') || '{}').coins === 1111);
    await dismissCodePromptIfAny();
    const skewServer2 = { ...summaryBase, coins: 3333, savedAt: Date.now() - 120000, updatedAt: Date.now() - 120000,
      storyFlags: { seenSkewServer2: true } };
    const putSkew2 = await directPut(JSON.stringify(skewServer2));
    check('時計ずれテスト用にサーバーを進められる(2回目)', putSkew2.status === 200, `status=${putSkew2.status}`);
    const skewLocalFuture = { ...summaryBase, coins: 2222, savedAt: skewFuture, updatedAt: skewFuture,
      storyFlags: { seenSkewLocalFuture: true } };
    window.localStorage.setItem('capture_rpg_save_v1', JSON.stringify(skewLocalFuture));
    ev(`window.CloudSave.onLocalSave(localStorage.getItem('capture_rpg_save_v1'))`);
    await ev(`window.CloudSave.syncNow()`);
    await waitFor('未来日時のこの端末では進んでいる保存された続きが使われる', async () => {
      const sv = localSave();
      return sv && JSON.parse(sv).coins === 3333;
    });
    check('未来日時のこの端末でも選択画面が出ない', noConflictDialog());
    check('未来日時のこの端末を新しいと誤判定しない', JSON.parse(localSave()).coins === 3333);
    await ev(`window.CloudSave.syncNow()`); // 再読み込み後の検証を模す(ガード解除)
    check('時計ずれテスト後もガードが解ける', cloudState().serverAdoptPending === false, JSON.stringify(cloudState()));

    // 自動解決の判定を固定する(同時刻・日時なし・未来日時・未プレイ)
    const decide = (local, server, equal = false) => ev(
      `window.CloudSave.decideConflictSide(${JSON.stringify(local)}, ${JSON.stringify(server)}, ${equal})`);
    const sum = (savedAt, maxStage, level, coins) => ({ savedAt, maxStage, level, coins,
      proofs: 0, diamonds: 0, partyCount: 1, partyLevelSum: level, boxCount: 0, chestCount: 0, stamina: 0 });
    const trustedOld = Date.now() - 120000;
    const trustedNew = Date.now() - 1000;
    check('判定: 日時が信用できれば進み具合が戻っても新しい方',
      decide(sum(trustedOld, 17, 86, 9000), sum(trustedNew, 1, 1, 10)) === 'server');
    check('判定: 同時刻なら進んでいる方',
      decide(sum(trustedOld, 17, 86, 9000), sum(trustedOld, 5, 18, 988)) === 'local');
    check('判定: 同時刻で進み具合も同じなら保存された続き',
      decide(sum(trustedOld, 5, 18, 988), sum(trustedOld, 5, 18, 988)) === 'server');
    check('判定: 未来日時は順序に使わず進んでいる方',
      decide(sum(trustedOld, 17, 86, 9000), sum(skewFuture, 5, 18, 988)) === 'local');
    check('判定: 日時が無い場合は進んでいる方',
      decide(sum(0, 5, 18, 988), sum(0, 17, 86, 9000)) === 'server');
    check('判定: 片方が未プレイなら進んでいる方(日時より優先)',
      decide(sum(trustedNew, 0, 1, 0), sum(trustedOld, 17, 86, 9000)) === 'server');
    check('判定: 実質差が無く日時で分けられなければ保存された続き',
      decide(sum(0, 5, 18, 988), sum(0, 5, 18, 988), true) === 'server');

    // 同時刻の競合も選択画面なしで進んでいる方を使う
    const equalTime = Date.now() - 60000;
    const putEqualTime = await directPut(JSON.stringify({ ...summaryBase, coins: 4444, savedAt: equalTime, updatedAt: equalTime }));
    check('同時刻テスト用にサーバーを進められる', putEqualTime.status === 200, `status=${putEqualTime.status}`);
    window.localStorage.setItem('capture_rpg_save_v1', JSON.stringify(
      { ...summaryBase, coins: 5555, savedAt: equalTime, updatedAt: equalTime, storyFlags: { seenEqualTime: true } }));
    ev(`window.CloudSave.onLocalSave(localStorage.getItem('capture_rpg_save_v1'))`);
    await ev(`window.CloudSave.syncNow()`);
    await waitFor('同時刻でも進んでいるこの端末の続きが使われる', async () => (await serverCoins()) === 5555);
    check('同時刻でも選択画面が出ない', noConflictDialog());
    check('同時刻で選ばなかった続きが競合専用控えに残る',
      JSON.parse(window.localStorage.getItem('capture_rpg_save_v1_conflictBackup') || '{}').coins === 4444);

    // 判定後に保存された続きが更新されていたら、古い判定のまま実行せず
    // 最新の内容で判定し直す(2026/12/18。選択画面は出さない)。
    const refetchLocal = JSON.parse(makeProgressedSave());
    refetchLocal.savedAt = Date.now() - 120000;
    window.localStorage.setItem('capture_rpg_save_v1', JSON.stringify(refetchLocal));
    ev(`window.CloudSave.onLocalSave(localStorage.getItem('capture_rpg_save_v1'))`);
    const refetchServer = JSON.parse(makeSave(40));
    refetchServer.savedAt = Date.now() - 60000;
    const putRefetch = await directPut(JSON.stringify(refetchServer));
    check('再判定テスト用にサーバーを進められる', putRefetch.status === 200, `status=${putRefetch.status}`);
    // 同期409の確認GETと自動解決の取得GETは通し、取り込みGETだけ遅らせる
    window.fetch.delaySaveGetAfter(2, 900);
    await ev(`window.CloudSave.syncNow()`);
    await new Promise((r) => setTimeout(r, 300));
    const refetchServer2 = JSON.parse(makeSave(41));
    refetchServer2.savedAt = Date.now() - 1000;
    const putRefetch2 = await directPut(JSON.stringify(refetchServer2)); // 判定後にサーバーが更新される
    check('判定後にサーバーを更新できる', putRefetch2.status === 200, `status=${putRefetch2.status}`);
    await dismissCodePromptIfAny();
    const putsBeforeRefetch = window.fetch.counts.put;
    await waitFor('更新されていたら最新で判定し直して読み込まれる', async () => {
      const sv = localSave();
      return sv && JSON.parse(sv).coins === 41;
    });
    check('判定し直しでも選択画面が出ない', noConflictDialog());
    check('最新のセーブ(coins=41)が読み込まれる', JSON.parse(localSave()).coins === 41);
    check('取り込みの判定し直しではPUTが出ない', window.fetch.counts.put === putsBeforeRefetch, `puts=${window.fetch.counts.put}`);
    check('選ばなかったこの端末の続きが競合専用控えに残る',
      JSON.parse(window.localStorage.getItem('capture_rpg_save_v1_conflictBackup') || '{}').coins === 5000);
    await dismissCodePromptIfAny();

    // 2026/12/09 追加(実機事故対策): 片方が未プレイの初期セーブなら自動採用し、
    // 取り込み後に古い状態が書き戻されてもサーバーを上書きしない
    await ev(`window.CloudSave.syncNow()`); // 再読み込み後の検証を模す(ガード解除)
    check('再取得テスト後もガードが解ける', cloudState().serverAdoptPending === false, JSON.stringify(cloudState()));

    // この端末が初期・サーバーが進行あり → ダイアログなしでサーバー採用
    window.localStorage.setItem('capture_rpg_save_v1', makeSave(0));
    ev(`window.CloudSave.onLocalSave(localStorage.getItem('capture_rpg_save_v1'))`);
    const putAutoServer = await directPut(makeProgressedSave());
    check('自動採用テスト用にサーバーを進行済みにできる', putAutoServer.status === 200, `status=${putAutoServer.status}`);
    await ev(`window.CloudSave.syncNow()`);
    await waitFor('初期セーブ側は自動でサーバーが採用される', async () => {
      const sv = localSave();
      return sv && JSON.parse(sv).coins === 5000;
    });
    check('この端末が初期ならダイアログなしでサーバーの続きが読み込まれる', JSON.parse(localSave()).coins === 5000);
    check('自動採用では選択ダイアログが出ない', !document.body.textContent.includes('どちらの続きから遊びますか？'));
    check('自動採用でサーバーが初期セーブに上書きされない', (await serverCoins()) === 5000);
    check('自動採用後は取り込みガードが残る', cloudState().serverAdoptPending === true, JSON.stringify(cloudState()));

    // 取り込み後に古い状態(初期セーブ)が書き戻されてもPUTされず、取り込み直して回復する
    window.localStorage.setItem('capture_rpg_save_v1', makeSave(0));
    ev(`window.CloudSave.onLocalSave(localStorage.getItem('capture_rpg_save_v1'))`);
    const putsBeforeStale = window.fetch.counts.put;
    await ev(`window.CloudSave.syncNow()`);
    check('古い状態の書き戻しではPUTが出ない', window.fetch.counts.put === putsBeforeStale, `puts=${window.fetch.counts.put}`);
    check('古い状態の書き戻しでサーバーが上書きされない', (await serverCoins()) === 5000);
    check('古い状態の書き戻しから取り込み直して回復する', JSON.parse(localSave()).coins === 5000);
    await ev(`window.CloudSave.syncNow()`);
    check('回復後の検証でガードが解ける', cloudState().serverAdoptPending === false, JSON.stringify(cloudState()));

    // サーバーが初期・この端末が進行あり → ダイアログなしでこの端末を保存
    const progressedLocal = JSON.parse(makeProgressedSave()); progressedLocal.coins = 5003;
    window.localStorage.setItem('capture_rpg_save_v1', JSON.stringify(progressedLocal));
    ev(`window.CloudSave.onLocalSave(localStorage.getItem('capture_rpg_save_v1'))`);
    const putAutoLocal = await directPut(makeSave(0));
    check('自動保存テスト用にサーバーを初期状態にできる', putAutoLocal.status === 200, `status=${putAutoLocal.status}`);
    await ev(`window.CloudSave.syncNow()`);
    await waitFor('サーバーが初期なら自動でこの端末が保存される', async () => (await serverCoins()) === 5003);
    check('サーバーが初期ならダイアログなしでこの端末の続きが保存される', (await serverCoins()) === 5003);
    check('自動保存では選択ダイアログが出ない', !document.body.textContent.includes('どちらの続きから遊びますか？'));

    // 両方に進行ありでも選択画面は出さず、新しい方を自動で使う。
    // 取り込みGET失敗時は競合を保持し、設定の「今すぐ保存」で再試行できる
    const progressed3 = JSON.parse(makeProgressedSave());
    progressed3.coins = 5002;
    progressed3.savedAt = Date.now() - 120000;
    window.localStorage.setItem('capture_rpg_save_v1', JSON.stringify(progressed3));
    ev(`window.CloudSave.onLocalSave(localStorage.getItem('capture_rpg_save_v1'))`);
    const bothServer = JSON.parse(makeSave(60));
    bothServer.savedAt = Date.now() - 60000;
    const putBoth = await directPut(JSON.stringify(bothServer));
    check('両方進行テスト用にサーバーを進められる', putBoth.status === 200, `status=${putBoth.status}`);
    window.fetch.failSaveGetAfter(2); // 同期409の確認GETと判定GETは通し、取り込みGETだけ失敗させる
    await ev(`window.CloudSave.syncNow()`);
    await waitFor('取り込み失敗で競合状態のままになる', async () =>
      ev(`window.CloudSave.status()`) === 'conflict' && ev(`cloudConflictResolving`) === false);
    check('両方に進行があっても選択画面が出ない', noConflictDialog());
    const putsBeforeFail = window.fetch.counts.put;
    check('取り込み失敗時はこの端末のセーブが守られる', JSON.parse(localSave()).coins === 5002);
    check('取り込み失敗時にPUTが出ない', window.fetch.counts.put === putsBeforeFail, `puts=${window.fetch.counts.put}`);
    check('取り込み失敗時もサーバーが上書きされない', (await serverCoins()) === 60);
    document.getElementById('btn-cloud-sync-now')?.click();
    await waitFor('再試行で保存された続きが読み込まれる', async () => {
      const sv = localSave();
      return sv && JSON.parse(sv).coins === 60;
    });
    check('取り込み失敗後に再試行できる', JSON.parse(localSave()).coins === 60);
    check('再試行でも選択画面が出ない', noConflictDialog());
    check('選ばなかったこの端末の続きが競合専用控えに残る',
      JSON.parse(window.localStorage.getItem('capture_rpg_save_v1_conflictBackup') || '{}').coins === 5002);
    await dismissCodePromptIfAny();

    // 2026/12/19 追加(セーブ点検): 選ばれなかった続きへ戻る入口。
    // 控えは書かれるだけで戻れず、自動採用の通知も再読み込みで消えていた。
    check('保存された続きの採用で再読み込み後の通知印が残る',
      window.localStorage.getItem('capture_rpg_save_v1_conflictNotice') === '1');
    await ev(`window.CloudSave.syncNow()`); // 再読み込み後の検証を模す(ガード解除)
    ev(`window.refreshConflictBackupEntry()`);
    const backupRow = document.getElementById('conflict-backup-entry');
    const backupBtn = document.getElementById('btn-restore-conflict-backup');
    check('前の続きがあるときだけ入口が出る',
      !!backupRow && backupRow.style.display !== 'none' && !!backupBtn && backupBtn.style.display !== 'none',
      backupRow ? backupRow.style.display : 'rowなし');
    check('入口に前の続きの進み具合が出る',
      (document.getElementById('conflict-backup-summary') || {}).textContent.includes('コイン 5002'),
      (document.getElementById('conflict-backup-summary') || {}).textContent);
    backupBtn.click();
    await waitFor('前の続きへ戻す確認', async () => (await confirmOpen()) && confirmMessage().includes('もうひとつの続きに戻しますか'));
    check('確認に今の続きと前の続きの両方が出る',
      confirmMessage().includes('コイン 5002') && confirmMessage().includes('コイン 60'), confirmMessage());
    await clickConfirm(false); // やめる
    check('やめたら今の続きのまま', JSON.parse(localSave()).coins === 60);
    check('やめたら前の続きも残る',
      JSON.parse(window.localStorage.getItem('capture_rpg_save_v1_conflictBackup') || '{}').coins === 5002);
    const restoreStartedAt = Date.now();
    backupBtn.click();
    await clickConfirm(true); // 前の続きに戻す
    await waitFor('戻した続きが保存される', async () => (await serverCoins()) === 5002);
    check('前の続きに戻れて保存も確定する', JSON.parse(localSave()).coins === 5002 && (await serverCoins()) === 5002);
    check('戻した続きの保存日時は戻した時刻になる(次回同期で再置換されない)',
      JSON.parse(localSave()).savedAt >= restoreStartedAt - 1000, String(JSON.parse(localSave()).savedAt));
    check('今だった続きが前の続きとして残る(入れ替え)',
      JSON.parse(window.localStorage.getItem('capture_rpg_save_v1_conflictBackup') || '{}').coins === 60,
      window.localStorage.getItem('capture_rpg_save_v1_conflictBackup'));
    check('保存が確定したら復帰優先の印が消える',
      window.localStorage.getItem('capture_rpg_save_v1_conflictRestorePending') === null);
    await dismissCodePromptIfAny();

    // 入れ替えた前の続きへも戻れる(往復できる)
    ev(`window.refreshConflictBackupEntry()`);
    backupBtn.click();
    await clickConfirm(true);
    await waitFor('入れ替えた続きへ戻れる', async () => (await serverCoins()) === 60);
    check('入れ替えた前の続きへも戻れる', JSON.parse(localSave()).coins === 60);
    check('往復後も反対側が前の続きとして残る',
      JSON.parse(window.localStorage.getItem('capture_rpg_save_v1_conflictBackup') || '{}').coins === 5002);
    await dismissCodePromptIfAny();

    // 保存時刻だけ違う取り込みで、本当の前の続きを上書きして消さない
    const metaLocal = JSON.parse(makeSave(60)); metaLocal.savedAt = Date.now() - 120000;
    window.localStorage.setItem('capture_rpg_save_v1', JSON.stringify(metaLocal));
    ev(`window.CloudSave.onLocalSave(localStorage.getItem('capture_rpg_save_v1'))`);
    const metaServer = JSON.parse(makeSave(60)); metaServer.savedAt = Date.now() - 1000;
    const putMeta = await directPut(JSON.stringify(metaServer));
    check('メタデータ差テスト用にサーバーを進められる', putMeta.status === 200, `status=${putMeta.status}`);
    await ev(`window.CloudSave.syncNow()`);
    await waitFor('メタデータ差だけなら新しい方が読み込まれる', async () => {
      const sv = localSave();
      return sv && JSON.parse(sv).savedAt === metaServer.savedAt;
    });
    check('保存時刻だけの差では前の続きが消えない',
      JSON.parse(window.localStorage.getItem('capture_rpg_save_v1_conflictBackup') || '{}').coins === 5002);
    await ev(`window.CloudSave.syncNow()`); // ガード解除
    await dismissCodePromptIfAny();
  }

  // 表示名
  const nameResult = await ev(`cloudSaveDisplayName('テスト太郎')`);
  // 2026/12/25 修正(周AC点検): 戻り値は失敗の内訳つき('saved'/'invalid'/'failed')
  check('表示名を保存できる', nameResult === 'saved');
  const badName = await ev(`cloudSaveDisplayName('公式テスト')`);
  check('なりすまし語の表示名は弾かれる（モックでは記号のみ弾く）', useReal ? badName === 'invalid' : true);

  // 削除
  await ev(`cloudDeleteAccount()`);
  check('削除でクラウド状態が初期化される', !cloudState().deviceId);

  // invalid_device復旧: サーバー側の端末登録が消えたら再登録して同期できる
  if (!useReal && window.fetch.wipeDevices) {
    ev(`cloudStarted = false; cloudInvalidDeviceRecoveryTried = false; cloudState.setupDismissedAt = 0; cloudSaveState(cloudState);`);
    window.localStorage.setItem('capture_rpg_save_v1', makeSave(500));
    const init4 = ev(`window.CloudSave.init()`);
    await clickButtonText('始める'); // クラウドを始める
    await init4.catch(() => {});
    await waitFor('再登録前の同期', async () => cloudState().lastRevision >= 1, 60000).catch(() => {});
    await dismissCodePromptIfAny();
    const oldDeviceId = cloudState().deviceId;
    check('復旧テスト用に同期できている', !!oldDeviceId && cloudState().lastRevision >= 1, JSON.stringify(cloudState()));
    window.fetch.wipeDevices(); // サーバーの登録が消えた状態
    window.localStorage.setItem('capture_rpg_save_v1', makeSave(600));
    ev(`window.CloudSave.onLocalSave(localStorage.getItem('capture_rpg_save_v1'))`);
    await ev(`window.CloudSave.syncNow()`);
    await waitFor('再登録ダイアログ', confirmOpen, 60000);
    check('invalid_deviceで再登録の案内が出る', confirmMessage().includes('再開しました'), confirmMessage());
    await clickConfirm(false); // あとで
    await waitFor('再登録後の同期', async () => cloudState().deviceId && cloudState().deviceId !== oldDeviceId && cloudState().lastRevision >= 1, 60000);
    check('新しい端末登録で同期が復旧する',
      cloudState().deviceId !== oldDeviceId && ev(`window.CloudSave.status()`) === 'synced',
      JSON.stringify(cloudState()));
    check('再登録後もローカルセーブが保たれる', JSON.parse(localSave()).coins === 600);
  }

  // 2026/12/09 追加: 引き継ぎ先のlastRevisionとサーバーのrevisionが偶然一致しても、
  // 取り込み完了までは同期PUTを一切出さないこと(実機で初期セーブが上書きした経路の回帰)。
  // この時点のサーバー側セーブは revision 1(coins=600)。
  if (!useReal && window.fetch.failNextSaveGet) {
    document.getElementById('btn-cloud-issue-code').click();
    await clickConfirm(true);
    await waitFor('コード表示(revision一致テスト)', async () => !!document.getElementById('cloud-code-close'));
    const code4 = shownCode();
    closeCodeDialog();

    // 引き継ぎ先端末: 自前の登録で revision 1 まで同期しておく
    window.localStorage.removeItem('kuutabi_cloud_v1');
    window.localStorage.setItem('capture_rpg_save_v1', makeSave(111));
    ev(`cloudState = cloudLoadState(); cloudStarted = false; cloudRetryAt = 0; cloudLastSyncedSaveData = null;`);
    const initOwn = ev(`window.CloudSave.init()`);
    await clickButtonText('始める'); // 自動保存を始める
    await initOwn.catch(() => {});
    await waitFor('引き継ぎ先の自前同期(revision 1)', async () => cloudState().lastRevision === 1, 60000);
    await dismissCodePromptIfAny();
    check('引き継ぎ先のlastRevisionが1になっている', cloudState().lastRevision === 1, JSON.stringify(cloudState()));

    // 取り込みを失敗させて引き継ぐ
    window.fetch.failNextSaveGet();
    ev(`cloudOpenRedeemDialog()`);
    await waitFor('コード入力欄(revision一致テスト)', async () => !!document.querySelector('input[placeholder*="XXXX"]'));
    document.querySelector('input[placeholder*="XXXX"]').value = code4;
    [...document.querySelectorAll('button')].find(b => b.textContent === '引き継ぐ')?.click();
    await waitFor('取り込み失敗の再試行ダイアログ(revision一致)', async () => cloudState().redeemAdoptPending === true && [...document.querySelectorAll('button')].some(b => b.textContent === 'もう一度読み込む'));
    check('revision一致でも取り込み待ちになる', cloudState().redeemAdoptPending === true, JSON.stringify(cloudState()));
    check('取り込み失敗後もlastRevisionは古い値(1)のまま', cloudState().lastRevision === 1, JSON.stringify(cloudState()));

    // この状態で同期してもPUTを出さず、サーバーのセーブが上書きされない
    const putsBeforeMatch = window.fetch.counts.put;
    window.localStorage.setItem('capture_rpg_save_v1', makeSave(222));
    ev(`window.CloudSave.onLocalSave(localStorage.getItem('capture_rpg_save_v1'))`);
    await ev(`window.CloudSave.syncNow()`);
    await waitSyncQuiet();
    check('revisionが一致していても取り込み完了までPUTを出さない',
      await expectNever(async () => window.fetch.counts.put !== putsBeforeMatch, 600), `puts=${window.fetch.counts.put}`);
    const matchServerRes = await window.fetch('https://kuutabi-backend.onrender.com/api/v1/saves/me', {
      headers: { Authorization: `Bearer ${cloudState().deviceId}` },
    });
    const matchServerBody = await matchServerRes.json();
    check('revision一致でもサーバーのセーブ(coins=600)が上書きされていない',
      matchServerBody.revision === 1 && JSON.parse(matchServerBody.saveData).coins === 600,
      JSON.stringify(matchServerBody).slice(0, 200));

    // 再試行で取り込みが完了する
    await clickButtonText('もう一度読み込む');
    await waitFor('再試行で取り込み完了(revision一致)', async () => {
      const s = localSave();
      return s && JSON.parse(s).coins === 600;
    });
    check('再試行でサーバーのセーブ(coins=600)が読み込まれる', JSON.parse(localSave()).coins === 600);
    check('取り込み完了で取り込み待ちが解消される(revision一致)', cloudState().redeemAdoptPending === false, JSON.stringify(cloudState()));
    await dismissCodePromptIfAny();
  }


  // 2026/12/14 追加(リリース前点検): 引き継ぎまわりのエラー表示と復旧の歯止め
  if (!useReal && window.fetch.setIssueFailure) {
    const toastText = () => (document.getElementById('toast') || {}).textContent || '';
    // コピー不可でも「コピーしました」と出さない
    ev(`cloudShowCodeDialog('ABCD-EFGH-JKMN-PQRS')`);
    const copyBtn = Array.from(document.querySelectorAll('button')).find((b) => b.textContent === 'コピーする');
    check('コード表示にコピーボタンがある', !!copyBtn);
    if (copyBtn) copyBtn.click();
    await sleep(100);
    check('コピー不可時は正直に案内する', toastText().includes('コピーできませんでした'), toastText());
    check('コード表示に180日・1回限りの案内がある', document.body.textContent.includes('180日間・1回だけ'));
    const closeBtn = Array.from(document.querySelectorAll('button')).find((b) => b.textContent === 'とじる');
    if (closeBtn) closeBtn.click();

    // 未プレイ判定: ダイヤ/ボックス/宝箱/仲間Lvがあるセーブは未プレイでない
    check('ダイヤ所持セーブは未プレイでない',
      ev(`cloudIsUnplayedSave({maxStage:1,level:1,coins:0,proofs:0,diamonds:5,boxCount:0,chestCount:0,partyCount:1,partyLevelSum:1})`) === false);
    check('ボックスに仲間がいるセーブは未プレイでない',
      ev(`cloudIsUnplayedSave({maxStage:1,level:1,coins:0,proofs:0,diamonds:0,boxCount:3,chestCount:0,partyCount:1,partyLevelSum:1})`) === false);
    check('初期セーブ相当は未プレイ',
      ev(`cloudIsUnplayedSave({maxStage:1,level:1,coins:0,proofs:0,diamonds:0,boxCount:0,chestCount:0,partyCount:1,partyLevelSum:1})`) === true);

    // ファイル読み込みの断片JSON拒否
    check('断片JSONはセーブファイルとして受け付けない', ev(`isPlausibleSaveFileData({coins:1})`) === false);
    check('実セーブ相当は受け付ける', ev(`isPlausibleSaveFileData(JSON.parse(localStorage.getItem('capture_rpg_save_v1')))`) === true);

    // 発行上限429の案内
    window.fetch.setIssueFailure(429);
    await ev(`cloudIssueCode()`);
    check('発行上限では1日3回までと案内する', toastText().includes('1日3回まで'), toastText());
    window.fetch.setIssueFailure(0);

    // redeemの503を「コードが違う」と言わない
    window.fetch.setRedeemFailure(503);
    await ev(`cloudRedeem('ABCD-EFGH-JKMN-PQRS')`);
    check('redeem503はコード違いと言わない', toastText().includes('いま引き継ぎできません'), toastText());
    window.fetch.setRedeemFailure(0);

    // 短いコードは通信せず16文字と案内
    await ev(`cloudRedeem('ABCD')`);
    check('短いコードは16文字と案内する', toastText().includes('16文字'), toastText());
    check('短いコードでは発行元を確認するよう案内する', toastText().includes('前の端末で発行したコード'), toastText());

    // redeem失敗上限429は待ち時間とコードが無効でないことを案内する
    window.fetch.setRedeemFailure(429);
    await ev(`cloudRedeem('ABCD-EFGH-JKMN-PQRS')`);
    check('redeem429は10分ほど待つよう案内する', toastText().includes('10分ほど待って'), toastText());
    check('redeem429はコードが無効でないと案内する', toastText().includes('コードは無効になっていません'), toastText());
    window.fetch.setRedeemFailure(0);

    // redeem無効400は次の手順(前の端末で再発行)を案内する
    window.fetch.setRedeemFailure(400);
    await ev(`cloudRedeem('ABCD-EFGH-JKMN-PQRS')`);
    check('redeem400は正しくないと伝える', toastText().includes('引き継ぎコードが 正しくありません'), toastText());
    check('redeem400は前の端末で新しいコードを発行するよう案内する',
      toastText().includes('前の端末で新しいコードを発行してください'), toastText());
    window.fetch.setRedeemFailure(0);

    // 全角コードでも引き継げる
    await ev(`cloudIssueCode()`);
    const closeBtn2 = Array.from(document.querySelectorAll('button')).find((b) => b.textContent === 'とじる');
    if (closeBtn2) closeBtn2.click();
    const redeemOk = await ev(`cloudRedeem('ＡＢＣＤ－ＥＦＧＨ－ＪＫＭＮ－ＰＱＲＳ')`);
    check('全角コードで引き継げる', redeemOk === true && cloudState().redeemAdoptPending === false, JSON.stringify(cloudState()));
    await dismissCodePromptIfAny();

    // confirm通信失敗は無言にせず、pending保持で自動再開できる
    await ev(`cloudIssueCode()`);
    const closeBtn3 = Array.from(document.querySelectorAll('button')).find((b) => b.textContent === 'とじる');
    if (closeBtn3) closeBtn3.click();
    window.fetch.failNextConfirm();
    const confirmFailOk = await ev(`cloudRedeem('ABCD-EFGH-JKMN-PQRS')`);
    check('confirm失敗時は自動再開を案内する', confirmFailOk === false && toastText().includes('自動で再開'), toastText());
    check('confirm失敗でもpendingが保持される', !!cloudState().pending, JSON.stringify(cloudState()));
    ev(`cloudResumePending()`);
    await waitFor('pending自動再開で確定する', async () => !cloudState().pending);
    check('pending自動再開で引き継ぎが完了する', cloudState().redeemAdoptPending === false, JSON.stringify(cloudState()));
    await dismissCodePromptIfAny();

    // バックアップ復元で壊れた本体が良い控えを上書きしない
    // (2026/12/14: makeSave のパーティは typeName が無く適用に失敗するため、
    //  読み込める形に直して使う。適用失敗時に失敗内容を本体へ残さない修正で、
    //  以前は失敗した内容が残ることで偶然通っていた)
    window.localStorage.setItem('capture_rpg_save_v1', '{broken');
    const backupSave777 = JSON.parse(makeSave(777));
    backupSave777.party = [];
    window.localStorage.setItem('capture_rpg_save_v1_backup', JSON.stringify(backupSave777));
    ev(`restoreSaveContent(localStorage.getItem('capture_rpg_save_v1_backup'), 'バックアップから戻しました！')`);
    check('復元で本体がバックアップ内容になる', JSON.parse(localSave()).coins === 777);
    check('復元後もバックアップ控えが残る',
      JSON.parse(window.localStorage.getItem('capture_rpg_save_v1_backup')).coins === 777);
    await waitSyncQuiet();
  }

  // 2026/12/20 追加: 前の続きに戻す入口(自動で残した続きの一覧→確認→戻す)。
  // 戻す前の今の続きが控えに残り、次回同期で再び置き換わらないことまで見る
  if (!useReal) {
    check('設定画面: 前の続きに戻す入口がある', !!document.getElementById('btn-cloud-generations'));
    const genSave = JSON.parse(makeSave(1001));
    genSave.savedAt = Date.now();
    window.localStorage.setItem('capture_rpg_save_v1', JSON.stringify(genSave));
    ev(`window.CloudSave.onLocalSave(localStorage.getItem('capture_rpg_save_v1'))`);
    await ev(`window.CloudSave.syncNow()`);
    await waitFor('前の続きテスト用の同期', async () => !cloudState().dirty);
    await dismissCodePromptIfAny();
    const revBeforeRestore = cloudState().lastRevision;
    document.getElementById('btn-cloud-generations').click();
    await waitFor('前の続きの一覧', async () =>
      [...document.querySelectorAll('.cloud-generation-btn')].some((b) => !b.disabled));
    const genDialogText = (document.getElementById('cloud-generations-dialog') || {}).textContent || '';
    check('前の続きの一覧に専門用語が出ない',
      !/クラウド|サーバー|復元|復旧/.test(genDialogText), genDialogText.slice(0, 200));
    check('前の続きの一覧に残した日時が出る', /に残した続き/.test(genDialogText), genDialogText.slice(0, 200));
    check('前の続きの一覧が設定画面より前に出る',
      document.getElementById('cloud-generations-dialog').closest('.modal-overlay').style.zIndex.includes('--z-modal'));
    [...document.querySelectorAll('.cloud-generation-btn')].find((b) => !b.disabled).click();
    await clickConfirm(true);
    await waitFor('前の続きに戻る', async () => {
      const sv = localSave();
      return sv && JSON.parse(sv).coins !== 1001;
    });
    const restoredCoins = JSON.parse(localSave()).coins;
    check('前の続きに戻れる', restoredCoins !== 1001, `coins=${restoredCoins}`);
    check('戻す前の今の続きがもうひとつの続きに残る',
      JSON.parse(window.localStorage.getItem('capture_rpg_save_v1_conflictBackup') || '{}').coins === 1001);
    check('戻したあとは取り込み待ちが解消される', cloudState().redeemAdoptPending === false, JSON.stringify(cloudState()));
    // 取り込みガードは定期検証で先に解けることがあるため、残っているか
    // 検証済みで未同期が無いかのどちらかを見る(次回同期の確認で上書きも見る)
    check('戻したあとは取り込みガード中か検証済みで未同期が無い',
      cloudState().serverAdoptPending === true || cloudState().dirty === false, JSON.stringify(cloudState()));
    check('戻した版が新しい版として記録される', cloudState().lastRevision > revBeforeRestore, JSON.stringify(cloudState()));
    const genListRes = await window.fetch('https://kuutabi-backend.onrender.com/api/v1/saves/me/generations', {
      headers: { Authorization: `Bearer ${cloudState().deviceId}` },
    });
    const genListBody = await genListRes.json();
    check('戻す前の続きが一覧にも残る',
      (genListBody.generations || []).some((g) => g.kind === 'pre_restore'),
      JSON.stringify(genListBody).slice(0, 200));
    // ガードの一致検証→通常同期に戻っても、戻した続きが上書きされない
    await ev(`window.CloudSave.syncNow()`);
    await waitFor('取り込みガードが解ける', async () => cloudState().serverAdoptPending === false);
    const afterRestoreRes = await window.fetch('https://kuutabi-backend.onrender.com/api/v1/saves/me', {
      headers: { Authorization: `Bearer ${cloudState().deviceId}` },
    });
    const afterRestoreBody = await afterRestoreRes.json();
    check('次回同期で戻した続きが置き換わらない',
      JSON.parse(afterRestoreBody.saveData).coins === restoredCoins,
      `server=${JSON.parse(afterRestoreBody.saveData).coins} local=${restoredCoins}`);
    await dismissCodePromptIfAny();
  }

  // バージョン条件: minClientVersion 未満は通信停止＋更新案内
  if (!useReal && window.fetch.setVersionOverride) {
    let putCount = 0;
    const origFetch = window.fetch;
    window.fetch = async (u, o = {}) => {
      if ((o.method || 'GET') === 'PUT' && String(u).includes('/saves/me')) putCount++;
      return origFetch(u, o);
    };
    origFetch.setVersionOverride({ apiVersion: 1, minClientVersion: '9.9.9', latestClientVersion: '9.9.9', forceUpdateBelow: '1.0.0', updateMessage: 'テスト更新案内です', cloudSaveEnabled: true });
    ev(`cloudStarted = false; cloudCommStopped = false;`);
    const init3 = ev(`window.CloudSave.init()`);
    await waitFor('更新案内ダイアログ', confirmOpen);
    check('minClientVersion未満で更新案内が出る',
      confirmMessage().includes('テスト更新案内です') && confirmMessage().includes('セーブの自動保存は停止中'),
      confirmMessage());
    await clickConfirm(false);
    await init3.catch(() => {});
    check('minClientVersion未満で状態が停止中になる', ev(`window.CloudSave.status()`) === 'stopped');
    const putsBefore = putCount;
    await ev(`window.CloudSave.syncNow()`);
    check('通信停止中はセーブ同期を送らない',
      await expectNever(async () => putCount !== putsBefore, 600), `puts=${putCount}`);
    origFetch.setVersionOverride(null);
    window.fetch = origFetch;
  }

  console.log(`\n結果: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
})().catch((e) => {
  console.error('テスト失敗:', e.message);
  console.log(`\n結果: ${passed} passed, ${failed + 1} failed`);
  process.exit(1);
});
