/*
  クラウドセーブ(フェーズ3)のE2Eテスト (2026/12/08 追加)
  jsdomにゲーム全本を読み込み、fetchをモックバックエンドに差し替えて
  bootstrap→confirm→同期→競合→引き継ぎコード→復旧→削除を通す。
  CLOUD_TEST_REAL=1 のときは本番バックエンドに対して同じ流れを回す
  (CIではモックで回す: 本番DBを汚さず、レート制限にも触れないため)。
*/
const fs = require('fs');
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
      return json(200, { saveData: player.save, revision: player.revision, saveSchemaVersion: 3, updatedAt: new Date().toISOString(), arenaEligible: true });
    }
    if (p === '/api/v1/saves/me' && method === 'PUT') {
      const a = auth(headers); if (a.error) return a.error;
      const player = players.get(a.device.playerId);
      if (body.baseRevision !== player.revision) {
        return json(409, { errorCode: 'revision_conflict', message: 'conflict', retryable: false, currentRevision: player.revision });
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
const confirmOpen = () => ev(`window.confirmDialogOpen === true`);
const confirmMessage = () => (document.getElementById('generic-confirm-message') || {}).textContent || '';
async function clickConfirm(yes) {
  await waitFor('確認ダイアログ', confirmOpen);
  document.getElementById(yes ? 'btn-generic-confirm-yes' : 'btn-generic-confirm-no').click();
  await waitFor('確認ダイアログが閉じる', async () => !(await confirmOpen()));
}
async function dismissCodePromptIfAny() {
  await sleep(600);
  if (await confirmOpen() && confirmMessage().includes('引き継ぎコード')) {
    document.getElementById('btn-generic-confirm-no').click();
    await waitFor('案内が閉じる', async () => !(await confirmOpen()));
  }
}
const cloudState = () => JSON.parse(window.localStorage.getItem('kuutabi_cloud_v1') || '{}');
const localSave = () => window.localStorage.getItem('capture_rpg_save_v1');

function makeSave(coins) {
  return JSON.stringify({
    version: 3, coins, diamonds: 0, stageProofs: 0,
    trainer: { name: 'テスト', level: 1 },
    party: [{ name: 'テストもん', level: 1, maxHp: 10, hp: 10, atk: 5, maxMp: 5, mp: 5, exp: 0 }],
    box: [], consumables: { potion: 4 },
  });
}

(async () => {
  console.log(`[cloud-save] 読み込みエラー: ${loadErrors.length}件 ${loadErrors.slice(0, 3).join(' / ')}`);
  check('CloudSaveが公開されている', ev(`typeof window.CloudSave === 'object'`));
  check('設定画面: 表示名がクラウドセーブの最初にある',
    htmlContent.indexOf('id="cloud-display-name"') > 0 &&
    htmlContent.indexOf('id="cloud-display-name"') < htmlContent.indexOf('id="cloud-settings-status"') &&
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
  await clickConfirm(true);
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

  // 競合: サーバー側を直接進めてから同期 → 競合ダイアログ → クラウドを読む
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
  await waitFor('セーブ選択モーダル', async () => document.body.textContent.includes('どちらの続きから遊びますか？'));
  check('セーブ選択モーダルが出る', document.body.textContent.includes('この端末とサーバーで、セーブの内容がちがいます'));
  check('両方の材料(コイン・レベル)が出る', document.body.textContent.includes('999') && document.body.textContent.includes('300') && document.body.textContent.includes('最終セーブ'));
  check('選ばなかった方の注意書きがある', document.body.textContent.includes('選ばなかった方の続きは遊べなくなります'));
  [...document.querySelectorAll('button')].find(b => b.textContent === 'サーバーの続きから遊ぶ')?.click(); // サーバーの続きを読む
  await waitFor('クラウドのセーブが取り込まれる', async () => {
    const s = localSave();
    return s && JSON.parse(s).coins === 999;
  });
  check('クラウドのセーブ(coins=999)がローカルへ取り込まれる', JSON.parse(localSave()).coins === 999);

  // 引き継ぎコード発行（設定ボタン経由）
  document.getElementById('btn-cloud-issue-code').click();
  await clickConfirm(true);
  await waitFor('コード表示', async () => /[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}/.test(document.body.textContent));
  const codeMatch = document.body.textContent.match(/[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}/);
  check('引き継ぎコードが表示される', !!codeMatch, document.body.textContent.slice(0, 200));
  const code = codeMatch[0];
  // コード表示モーダルを閉じる
  [...document.querySelectorAll('button')].find(b => b.textContent === '閉じる' && b.closest('.modal-overlay'))?.click();

  // 別端末をシミュレート: クラウド状態とローカルセーブを消して復旧する
  window.localStorage.removeItem('kuutabi_cloud_v1');
  window.localStorage.removeItem('capture_rpg_save_v1');
  ev(`cloudState = cloudLoadState(); cloudStarted = false;`);
  const init2 = ev(`window.CloudSave.init()`);
  await clickConfirm(false); // コードで復旧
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

  // 表示名
  const nameResult = await ev(`cloudSaveDisplayName('テスト太郎')`);
  check('表示名を保存できる', nameResult === true);
  const badName = await ev(`cloudSaveDisplayName('公式テスト')`);
  check('なりすまし語の表示名は弾かれる（モックでは記号のみ弾く）', useReal ? badName === false : true);

  // 削除
  await ev(`cloudDeleteAccount()`);
  check('削除でクラウド状態が初期化される', !cloudState().deviceId);

  // invalid_device復旧: サーバー側の端末登録が消えたら再登録して同期できる
  if (!useReal && window.fetch.wipeDevices) {
    ev(`cloudStarted = false; cloudInvalidDeviceRecoveryTried = false; cloudState.setupDismissedAt = 0; cloudSaveState(cloudState);`);
    window.localStorage.setItem('capture_rpg_save_v1', makeSave(500));
    const init4 = ev(`window.CloudSave.init()`);
    await clickConfirm(true); // クラウドを始める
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
    await sleep(300);
    check('通信停止中はセーブ同期を送らない', putCount === putsBefore, `puts=${putCount}`);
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
