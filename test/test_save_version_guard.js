/*
  旧クライアントのバージョンずれ対策の回帰テスト(2026/12/10)
  実測で確定した問題: 古いクライアントが新しいセーブを読み込んで保存・同期すると
  新項目が無言で消える。原因はセーブのバージョン番号が項目追加後も version 4 の
  まま据え置きで、未来版ガードが効いていなかったこと。
  - v5: SAVE_VERSION が 8 で、v4 セーブの移行(不足項目の補完)と未知項目の保持が効く
  - v6: みはらし台と朝の拾い物の撤去(v5→v6 移行で返金・取り除き)が効く
  - future: 未来版セーブは「新しいバージョンのセーブです。ゲームを更新してください」と
    案内され、バックアップ復元の案内経路へ回らない。ファイル経由も同じ
  - cloud: サーバーのセーブが未来版のとき、競合・上書き・取り込みでサーバーの
    セーブを古い形式で上書きしない
  - update409: サーバーが古いクライアントとして409(save_schema_downgrade /
    client_downgrade / client_update_required)を返したら、同期を止めて
    「ゲームを更新してください」と案内し、上書きの再試行をしない。
    revision_conflict は従来どおり競合として扱う
  - pins: 版数まわりの固定(SAVE_VERSION・CLOUD_CLIENT_VERSION と package.json の一致)
  ケースごとに jsdom を作り直すため、引数なし実行時は子プロセスで各ケースを回す。
*/
const fs = require('fs');
const path = require('path');

const caseName = process.argv[2];
if (!caseName) {
  const { spawnSync } = require('child_process');
  let failedCases = 0;
  for (const c of ['v5', 'future', 'cloud', 'update409', 'pins']) {
    console.log(`=== ${c} ===`);
    const r = spawnSync(process.execPath, [__filename, c], { stdio: 'inherit' });
    if (r.status !== 0) failedCases++;
  }
  console.log(failedCases === 0 ? 'バージョンずれ対策: 全ケース合格' : `バージョンずれ対策: ${failedCases}ケース不合格`);
  process.exit(failedCases === 0 ? 0 : 1);
}

const repoRoot = path.join(__dirname, '..');
let failed = 0;
function check(name, cond, detail) {
  if (cond) console.log(`  [PASS] ${name}`);
  else { failed++; console.log(`  [FAIL] ${name}${detail !== undefined ? ' => ' + detail : ''}`); }
}

// ---------- pins: 静的固定 ----------
if (caseName === 'pins') {
  const configSrc = fs.readFileSync(path.join(repoRoot, 'js/config.ts'), 'utf8');
  const saveSrc = fs.readFileSync(path.join(repoRoot, 'js/save.ts'), 'utf8');
  const cloudSrc = fs.readFileSync(path.join(repoRoot, 'js/cloud-save.ts'), 'utf8');
  const mainSrc = fs.readFileSync(path.join(repoRoot, 'js/main.ts'), 'utf8');
  const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));

  const saveVersionMatch = configSrc.match(/const SAVE_VERSION = (\d+);/);
  check('SAVE_VERSION が 8 である', saveVersionMatch && saveVersionMatch[1] === '8', saveVersionMatch && saveVersionMatch[1]);
  check('項目追加時は版を上げる運用が config のコメントに明記されている',
    /項目の追加・削除・型変更のいずれでも SAVE_VERSION を上げる/.test(configSrc));
  check('migrateSaveData に v4→v5 の移行がある', /v < 5/.test(saveSrc) && /data\.version = 5/.test(saveSrc));
  check('migrateSaveData に v5→v6 の移行(みはらし台の返金・取り除き)がある', /v < 6/.test(saveSrc) && /data\.version = 6/.test(saveSrc) && saveSrc.includes('LOOKOUT_REFUND_COINS'));
  check('migrateSaveData に v6→v7 の移行(fieldBattle の補完)がある', /v < 7/.test(saveSrc) && /data\.version = 7/.test(saveSrc) && saveSrc.includes('fieldBattle'));
  check('migrateSaveData に v7→v8 の移行(冷蔵庫フィールドの補完)がある', /v < 8/.test(saveSrc) && /data\.version = 8/.test(saveSrc) && saveSrc.includes('fridgeShelf'));
  check('未来版の案内文言が固定されている',
    saveSrc.includes("const FUTURE_SAVE_MESSAGE = '新しいバージョンのセーブです。ゲームを更新してください';"));
  check('未知項目の保持(SAVE_KNOWN_FIELDS と持ち越し)がある',
    saveSrc.includes('SAVE_KNOWN_FIELDS') && saveSrc.includes('preservedUnknownSaveFields'));
  check('main.ts が未来版の読み込み失敗を汎用文言と分けて扱う',
    mainSrc.includes('isFutureSaveLoadFailed'));
  check('cloud-save.ts が未来版サーバーセーブを判定する',
    cloudSrc.includes('isFutureSaveVersion'));
  const clientVersionMatch = cloudSrc.match(/const CLOUD_CLIENT_VERSION = '([^']+)';/);
  check('CLOUD_CLIENT_VERSION が package.json の version と一致する',
    clientVersionMatch && clientVersionMatch[1] === pkg.version,
    `client=${clientVersionMatch && clientVersionMatch[1]} pkg=${pkg.version}`);
  check('CLOUD_CLIENT_VERSION の更新手順がコメントに明記されている',
    /リリースごとに.*CLOUD_CLIENT_VERSION/.test(cloudSrc) || /CLOUD_CLIENT_VERSION.*リリースごと/.test(cloudSrc));
  check('サーバー409(更新必須3種)の受け止めがある',
    cloudSrc.includes('save_schema_downgrade') && cloudSrc.includes('client_downgrade')
    && cloudSrc.includes('client_update_required') && cloudSrc.includes('cloudStopForUpdateRequired'));
  check('更新必須409の案内文言が「ゲームを更新してください」である',
    cloudSrc.includes("cloudShowUpdateGuidance('ゲームを更新してください。"));
  console.log(failed === 0 ? 'pins: 合格' : `pins: ${failed}件不合格`);
  process.exit(failed === 0 ? 0 : 1);
}

// ---------- jsdom ケース ----------
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');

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

// ---- モックバックエンド(test_save_overwrite_sweep.js と同等・種付け可能) ----
function makeMockBackend() {
  const players = new Map();
  const devices = new Map();
  let seq = 0;
  let putErrorCode = null;
  let putAttempts = 0;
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
    if (p === '/api/v1/version') return json(200, { apiVersion: 1, minClientVersion: '1.0.0', latestClientVersion: '1.1.0', forceUpdateBelow: '1.0.0', updateMessage: '', cloudSaveEnabled: true });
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
      if (body.localSaveData) { player.save = body.localSaveData; player.revision += 1; }
      return json(200, { playerId: device.playerId, status: 'active' });
    }
    if (p === '/api/v1/saves/me' && method === 'GET') {
      const a = auth(headers); if (a.error) return a.error;
      const player = players.get(a.device.playerId);
      if (!player.save) return err(404, 'save_not_found');
      return json(200, { saveData: player.save, revision: player.revision, saveSchemaVersion: 5, updatedAt: new Date().toISOString(), arenaEligible: true });
    }
    if (p === '/api/v1/saves/me' && method === 'PUT') {
      putAttempts++;
      const a = auth(headers); if (a.error) return a.error;
      const player = players.get(a.device.playerId);
      if (putErrorCode) {
        return json(409, { errorCode: putErrorCode, message: 'ゲームを更新してください', retryable: false, currentRevision: player.revision });
      }
      if (body.baseRevision !== player.revision) {
        return json(409, { errorCode: 'revision_conflict', message: 'conflict', retryable: false, currentRevision: player.revision });
      }
      player.save = body.saveData; player.revision += 1;
      return json(200, { revision: player.revision, updatedAt: new Date().toISOString() });
    }
    if (p === '/api/v1/players/me' && method === 'GET') {
      const a = auth(headers); if (a.error) return a.error;
      return json(200, { playerId: a.device.playerId, displayName: players.get(a.device.playerId).displayName });
    }
    return err(404, 'not_found');
  };
  mockFetch.seed = ({ playerId, deviceId, save, revision }) => {
    players.set(playerId, { save, revision, displayName: null });
    if (deviceId) devices.set(deviceId, { playerId, status: 'active', operation: 'bootstrap' });
  };
  mockFetch.playerSave = (playerId) => {
    const p = players.get(playerId);
    return p ? { save: p.save, revision: p.revision } : null;
  };
  mockFetch.setPutError = (code) => { putErrorCode = code; };
  mockFetch.putCount = () => putAttempts;
  return mockFetch;
}

const mock = makeMockBackend();
window.fetch = mock;
window.PVP_WS_BASE_URL = 'https://kuutabi-backend.onrender.com';

const SAVE_KEY = 'capture_rpg_save_v1';
function makeSave({ version, coins, maxStage, level, proofs, extra }) {
  const stages = [];
  for (let n = 1; n <= 17; n++) stages.push({ no: n, unlocked: n <= maxStage });
  return JSON.stringify({
    version, savedAt: 1000000, updatedAt: 1000000,
    coins, diamonds: 0, stageProofs: proofs,
    trainer: { level, hp: 100, maxHp: 100, atk: 10, maxMp: 10, mp: 10, exp: 0 },
    party: [], box: [], equipInventory: [], stages,
    ...(extra || {}),
  });
}
// v4 セーブ(v5 で補う項目を持たず、未知項目 futureFieldX を持つ)
const S_V4 = makeSave({ version: 4, coins: 100, maxStage: 5, level: 18, proofs: 4, extra: { futureFieldX: { nested: [1, 2], note: 'keep-me' } } });
// 未来版セーブ(version 9。現行 SAVE_VERSION=8 の次)
const S_FUTURE = makeSave({ version: 9, coins: 999, maxStage: 9, level: 30, proofs: 8, extra: { futureFieldX: 'from-the-future' } });
// バックアップ欄の正常な v4 セーブ
const S_BACKUP = makeSave({ version: 4, coins: 555, maxStage: 3, level: 10, proofs: 2 });

function seedCloudState(overrides) {
  const state = {
    deviceId: 'device-1', playerId: 'player-1', lastRevision: 1, lastSyncAt: 1000000,
    dirty: false, pending: null, transferred: false,
    codePromptedFirstSave: true, codePromptedProgress: true, setupDismissedAt: 0,
    displayName: '', pendingDisplayName: '', redeemAdoptPending: false,
    serverAdoptPending: false, serverAdoptRevision: 0, serverAdoptStaleHash: '', serverAdoptSaveHash: '',
    ...overrides,
  };
  window.localStorage.setItem('kuutabi_cloud_v1', JSON.stringify(state));
}

if (caseName === 'v5') {
  window.localStorage.setItem(SAVE_KEY, S_V4);
  window.localStorage.setItem(`${SAVE_KEY}_savedAt`, '1000000');
  seedCloudState({});
  mock.seed({ playerId: 'player-1', deviceId: 'device-1', save: S_V4, revision: 1 });
} else if (caseName === 'future') {
  window.localStorage.setItem(SAVE_KEY, S_FUTURE);
  window.localStorage.setItem(`${SAVE_KEY}_backup`, S_BACKUP);
  window.localStorage.setItem(`${SAVE_KEY}_savedAt`, '1000000');
  seedCloudState({});
  mock.seed({ playerId: 'player-1', deviceId: 'device-1', save: S_FUTURE, revision: 1 });
} else if (caseName === 'cloud') {
  window.localStorage.setItem(SAVE_KEY, S_V4);
  window.localStorage.setItem(`${SAVE_KEY}_savedAt`, '1000000');
  seedCloudState({ lastRevision: 1 });
  mock.seed({ playerId: 'player-1', deviceId: 'device-1', save: S_FUTURE, revision: 5 });
} else if (caseName === 'update409') {
  window.localStorage.setItem(SAVE_KEY, S_V4);
  window.localStorage.setItem(`${SAVE_KEY}_savedAt`, '1000000');
  seedCloudState({ lastRevision: 1 });
  mock.seed({ playerId: 'player-1', deviceId: 'device-1', save: S_V4, revision: 1 });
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
          setSize: () => {}, setScale: () => {}, setPixelRatio: () => {}, getPixelRatio: () => 1,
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
const localSave = () => window.localStorage.getItem(SAVE_KEY);
const toastText = () => (document.getElementById('toast') || {}).textContent || '';
const bodyText = () => document.body.textContent || '';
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

  if (caseName === 'v5') {
    check('SAVE_VERSION が 8 である', ev('SAVE_VERSION') === 8, ev('SAVE_VERSION'));
    const loaded = ev('loadGame(false)');
    check('v4 セーブが読み込める', loaded === true, `loaded=${loaded}`);
    const built = JSON.parse(ev('JSON.stringify(buildSaveData())'));
    check('セーブ組み立てで version が現行 SAVE_VERSION(8) になる', built.version === 8, `version=${built.version}`);
    check('未知項目 futureFieldX が組み立て結果に持ち越される',
      built.futureFieldX && built.futureFieldX.note === 'keep-me' && built.futureFieldX.nested[1] === 2,
      JSON.stringify(built.futureFieldX));
    check('既知項目は現行値で上書きされる(coins)', built.coins === 100, `coins=${built.coins}`);
    const known = ev('Array.from(SAVE_KNOWN_FIELDS)');
    const builtKeys = Object.keys(built).filter(k => k !== 'futureFieldX');
    const missing = builtKeys.filter(k => !known.includes(k));
    check('SAVE_KNOWN_FIELDS が buildSaveData の全キーを網羅する(ずれ固定)', missing.length === 0, missing.join(','));
    const migrated = JSON.parse(ev(`JSON.stringify(migrateSaveData(JSON.parse(${JSON.stringify(S_V4)})))`));
    check('v4→移行で version が 8 になる', migrated.version === 8, `version=${migrated.version}`);
    check('移行で不足項目が補われる(claimedPresentIds 等)',
      Array.isArray(migrated.claimedPresentIds) && migrated.decoHpBonusApplied === 0
      && migrated.seenShopAssortmentTier === 0 && migrated.dexCompletedAt === null,
      JSON.stringify({ c: migrated.claimedPresentIds, h: migrated.decoHpBonusApplied, s: migrated.seenShopAssortmentTier, d: migrated.dexCompletedAt }));
    check('移行で既存の値は壊れない', migrated.coins === 100 && migrated.futureFieldX.note === 'keep-me');
    // v5→v6: みはらし台の所持・設置を取り除き、1個120コインで返金する
    const v5WithLookout = JSON.parse(S_V4);
    v5WithLookout.version = 5;
    v5WithLookout.coins = 1000;
    v5WithLookout.decorationInventory = { lookout: 2, bench: 1 };
    v5WithLookout.placedDecorations = { decoB1: 'lookout', decoB2: 'bench' };
    v5WithLookout.freeDecorations = [
      { id: 'f1', itemKey: 'lookout', x: 1, z: 2, rotation: 0 },
      { id: 'f2', itemKey: 'bench', x: 3, z: 4, rotation: 0 },
    ];
    v5WithLookout.storyFlags = { foundIslandDiscovery_morningHerb: true, keepMe: true };
    const migrated6 = JSON.parse(ev(`JSON.stringify(migrateSaveData(${JSON.stringify(v5WithLookout)}))`));
    check('v5→v6 移行でみはらし台が所持・設置から消える',
      !('lookout' in migrated6.decorationInventory) && migrated6.decorationInventory.bench === 1
      && !('decoB1' in migrated6.placedDecorations) && migrated6.placedDecorations.decoB2 === 'bench'
      && migrated6.freeDecorations.length === 1 && migrated6.freeDecorations[0].itemKey === 'bench',
      JSON.stringify({ inv: migrated6.decorationInventory, placed: migrated6.placedDecorations, free: migrated6.freeDecorations }));
    check('v5→v6 移行でみはらし台4個ぶん480コインが返金される', migrated6.coins === 1480, `coins=${migrated6.coins}`);
    check('v5→v6 移行で朝露ハーブの取得フラグだけ消える',
      !('foundIslandDiscovery_morningHerb' in migrated6.storyFlags) && migrated6.storyFlags.keepMe === true);
    const migrated6again = JSON.parse(ev(`JSON.stringify(migrateSaveData(${JSON.stringify(migrated6)}))`));
    check('移行済みセーブを再移行しても返金は二重にならない', migrated6again.coins === 1480 && migrated6again.version === 8, `coins=${migrated6again.coins}`);
    // 2026/12/17 夜間点検: 読み込み専用の旧項目は未知項目として持ち越さない
    // (保存のたびに永久に残り続けるため)。巨大な未知項目も持ち越さない
    // (以後の保存が容量不足で恒常的に失敗する詰みになるため)。
    ev(`captureUnknownSaveFields({ bossRush: { totalWins: 1 }, bossRushDefeatedCounts: { a: 1 }, festival: { totalServed: 1 }, futureSmall: { note: 'keep' }, futureHuge: 'x'.repeat(300 * 1024) })`);
    const preservedKeys = ev('Object.keys(preservedUnknownSaveFields)');
    check('旧項目(bossRush等)は未知項目として持ち越されない',
      !preservedKeys.includes('bossRush') && !preservedKeys.includes('bossRushDefeatedCounts') && !preservedKeys.includes('festival'),
      preservedKeys.join(','));
    check('小さい未知項目は持ち越される', preservedKeys.includes('futureSmall'));
    check('巨大な未知項目は持ち越されない', !preservedKeys.includes('futureHuge'));
    ev(`captureUnknownSaveFields(JSON.parse(${JSON.stringify(S_V4)}))`); // 後続の保存テスト用に戻す
    // 2026/12/17 夜間点検: 型が壊れた festival でも移行が例外で飛ばない
    const v2BrokenFestival = { version: 2, coins: 0, festival: 'x', compost: { berries: 3, nuts: 1 } };
    const migratedBroken = JSON.parse(ev(`JSON.stringify(migrateSaveData(${JSON.stringify(v2BrokenFestival)}))`));
    check('型が壊れた festival でも移行が完了する',
      migratedBroken.version === 8 && migratedBroken.festival && typeof migratedBroken.festival === 'object'
      && migratedBroken.compost.berries === 0,
      JSON.stringify(migratedBroken.festival));
    // 保存→再読み込みでも未知項目が残る
    ev('saveGame(false)');
    await waitUntil('保存後のセーブが書き込まれる', async () => { try { return JSON.parse(localSave()).version === 8; } catch (e) { return false; } });
    const persisted = JSON.parse(localSave());
    check('保存後のセーブにも未知項目が残る', persisted.futureFieldX && persisted.futureFieldX.note === 'keep-me' && persisted.version === 8);
    // はじめから(deleteSave)では未知項目を持ち越さない
    // (見た目選択が終わるまでは保存が抑制されるため、選択完了を模して解除する)
    ev('deleteSave()');
    ev('window.__kuutabiSuppressSaveUntilNewGameStarts = false');
    ev('saveGame(false)');
    await waitUntil('はじめからのセーブが書き込まれる', async () => { try { const f = JSON.parse(localSave()); return !!f && !('futureFieldX' in f); } catch (e) { return false; } });
    const fresh = JSON.parse(localSave());
    check('はじめからのセーブに前の未知項目が残らない', !('futureFieldX' in fresh), JSON.stringify(fresh.futureFieldX));
  }

  if (caseName === 'future') {
    const loaded = ev('loadGame(false)');
    check('未来版セーブは読み込めない', loaded === false, `loaded=${loaded}`);
    check('未来版として判定される', ev('isFutureSaveLoadFailed()') === true);
    ev('tryRestoreSaveBackup()');
    await waitUntil('未来版の更新案内が出る', async () => toastText().includes('新しいバージョンのセーブです。ゲームを更新してください'));
    check('未来版では更新案内が出る', toastText().includes('新しいバージョンのセーブです。ゲームを更新してください'), toastText());
    check('未来版ではバックアップ復元の案内へ回らない', !bodyText().includes('バックアップから 戻しますか'));
    check('未来版セーブが上書きされていない', localSave() === S_FUTURE);
    // ファイル経由(restoreSaveContent / importSaveFromFile)も同じ文言
    ev(`restoreSaveContent(${JSON.stringify(S_FUTURE)}, 'ファイルから読み込みました！')`);
    await waitUntil('restoreSaveContent(未来版)の更新案内が出る', async () => toastText().includes('新しいバージョンのセーブです。ゲームを更新してください'));
    check('restoreSaveContent(未来版)で更新案内が出る', toastText().includes('新しいバージョンのセーブです。ゲームを更新してください'), toastText());
    check('restoreSaveContent(未来版)でローカルが書き換わらない', localSave() === S_FUTURE);
    ev(`(function(){ const f = new File([${JSON.stringify(S_FUTURE)}], 'save.json', { type: 'application/json' }); importSaveFromFile(f); })()`);
    await waitUntil('ファイル読み込み(未来版)の更新案内が出る', async () => toastText().includes('新しいバージョンのセーブです。ゲームを更新してください'));
    check('ファイル読み込み(未来版)で更新案内が出る', toastText().includes('新しいバージョンのセーブです。ゲームを更新してください'), toastText());
    check('ファイル読み込み(未来版)でローカルが書き換わらない', localSave() === S_FUTURE);
  }

  if (caseName === 'cloud') {
    const loaded = ev('loadGame(false)');
    check('前提: ローカル(v4)が読み込める', loaded === true, `loaded=${loaded}`);
    // 読み込み時の移行でローカルは v5 形に書き直されることがある。その状態を基準にする
    const localAfterLoad = localSave();
    const localAfterLoadParsed = JSON.parse(localAfterLoad);
    check('前提: 移行後のローカルは進行が同じ(coins 100・未知項目保持)',
      localAfterLoadParsed.coins === 100 && localAfterLoadParsed.futureFieldX.note === 'keep-me');
    await ev('cloudCheckRemoteAtStartup()');
    // 未来版の案内が出ることを処理完了の合図として待ってから、書き換わっていないことを見る
    await waitUntil('未来版の案内が出る', async () => toastText().includes('新しいバージョンのセーブです') || bodyText().includes('新しいバージョンのセーブです'));
    const server = mock.playerSave('player-1');
    check('起動時チェックでサーバーの未来版セーブが上書きされない', server && server.save === S_FUTURE);
    check('ローカルセーブが未来版で書き換わらない', localSave() === localAfterLoad);
    check('未来版の案内が出る(トーストかダイアログ)',
      toastText().includes('新しいバージョンのセーブです') || bodyText().includes('新しいバージョンのセーブです'),
      toastText());
    check('競合の選択(どちらの続きから遊びますか)が出ない', !bodyText().includes('どちらの続きから遊びますか'));
    // 上書き経路を直接呼んでも止まる
    await ev('cloudForceOverwrite()');
      await waitSyncQuiet();
    check('cloudForceOverwrite でもサーバーの未来版セーブが上書きされない',
      await expectNever(async () => { const s = mock.playerSave('player-1'); return !s || s.save !== S_FUTURE; }, 600)
        && mock.playerSave('player-1').save === S_FUTURE);
    // 取り込みも未来版を受け付けない
    const adopt = await ev('cloudAdoptCloudSaveDetailed()');
    check('取り込みが未来版を受け付けない', adopt === 'failed', `adopt=${adopt}`);
    check('取り込み失敗後もローカルが書き換わらない', localSave() === localAfterLoad);
  }

  if (caseName === 'update409') {
    const loaded = ev('loadGame(false)');
    check('前提: ローカル(v4)が読み込める', loaded === true, `loaded=${loaded}`);
    const dialogVisible = () => {
      const panel = document.getElementById('generic-confirm-panel');
      return !!panel && panel.style.display === 'block';
    };
    const dialogText = () => (document.getElementById('generic-confirm-message') || {}).textContent || '';
    // 起動時同期などが済むのを待ってから基準を取る(PUT回数が安定するまで待つ)
    {
      const t0 = Date.now();
      let lastCount = mock.putCount();
      let stableSince = Date.now();
      while (Date.now() - stableSince < 400) {
        if (Date.now() - t0 > 10000) throw new Error('タイムアウト(起動時同期の安定)');
        await sleep(80);
        const c = mock.putCount();
        if (c !== lastCount) { lastCount = c; stableSince = Date.now(); }
      }
    }
    for (const code of ['save_schema_downgrade', 'client_downgrade', 'client_update_required']) {
      ev('cloudCommStopped = false; cloudUpdateRequiredShown = false; cloudConflictPending = false; cloudLatestSaveData = null; cloudLastSyncedSaveData = null; cloudPermanentFailSaveData = null; cloudRetryAt = 0;');
      ev("closeConfirmDialog()");
      mock.setPutError(code);
      const before = mock.putCount();
      const serverBefore = mock.playerSave('player-1');
      await ev('cloudSyncNow(true)');
      await waitSyncQuiet();
      await waitUntil(`${code}: 同期PUTと停止・案内がそろう`, async () =>
        mock.putCount() === before + 1 && ev('cloudCommStopped') === true && dialogVisible());
      check(`${code}: 同期PUTが1回だけ出る`, mock.putCount() === before + 1, `before=${before} after=${mock.putCount()}`);
      check(`${code}: 同期が止まる(cloudCommStopped)`, ev('cloudCommStopped') === true);
      check(`${code}: 「ゲームを更新してください」の案内が出る`,
        dialogVisible() && dialogText().includes('ゲームを更新してください'), dialogText());
      const server = mock.playerSave('player-1');
      check(`${code}: サーバーのセーブが上書きされない`,
        server && serverBefore && server.save === serverBefore.save && server.revision === serverBefore.revision);
      // 再試行してもPUTは出ない
      await ev('cloudSyncNow(true)');
      await waitSyncQuiet();
      check(`${code}: 再試行してもPUTが出ない`,
        await expectNever(async () => mock.putCount() !== before + 1, 600) && mock.putCount() === before + 1,
        `count=${mock.putCount()}`);
    }
    // revision_conflict は競合として自動解決する(更新必須と混同しない)。
    // 2026/12/18: 選択画面は出さず、実質差が無ければ保存された続きに寄せる
    ev('cloudCommStopped = false; cloudUpdateRequiredShown = false; cloudConflictPending = false; cloudLatestSaveData = null; cloudLastSyncedSaveData = null; cloudPermanentFailSaveData = null; cloudRetryAt = 0;');
    ev("closeConfirmDialog()");
    mock.setPutError(null);
    mock.seed({ playerId: 'player-1', deviceId: 'device-1', save: S_V4, revision: 5 });
    await ev('cloudSyncNow(true)');
    // 自動解決の完了(競合が解けて同期済みになる)を合図として待ってから見る。
    // ローカルは移行で保存日時が新しくなり、進み具合は同じためこの端末が使われる
    await waitUntil('revision_conflict: 自動解決で同期済みになる', async () =>
      ev('cloudConflictPending') === false && ev('cloudStatus') === 'synced');
    check('revision_conflict: 同期停止にならない', ev('cloudCommStopped') === false);
    check('revision_conflict: 競合の選択画面が出ない', !bodyText().includes('どちらの続きから遊びますか'), toastText());
    check('revision_conflict: サーバー側の内容も保たれる(coins 100・未知項目保持)',
      JSON.parse(mock.playerSave('player-1').save).coins === 100
      && JSON.parse(mock.playerSave('player-1').save).futureFieldX.note === 'keep-me');
    check('revision_conflict: 内容が保たれる(coins 100・未知項目保持)',
      JSON.parse(localSave()).coins === 100 && JSON.parse(localSave()).futureFieldX.note === 'keep-me');
  }

  console.log(failed === 0 ? `${caseName}: 合格` : `${caseName}: ${failed}件不合格`);
  process.exit(failed === 0 ? 0 : 1);
}

run().catch((err) => { console.error(err); process.exit(1); });
