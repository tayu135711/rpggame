// ステージ5ゲート(F)・タイトル整理(E)・常時全画面(I) のテスト
// 実行方法: node test/test_title_gate_fullscreen.js
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'public', 'manifest.json'), 'utf8'));
const mainTs = fs.readFileSync(path.join(root, 'src/main.ts'), 'utf8');
// three.min.js を含む全スクリプトを実順序で読む(test_coop_battle_screen.js と同じ方式)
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
window.PVP_WS_BASE_URL = 'wss://kuutabi-backend.onrender.com';

// モックバックエンド
const calls = [];
const putSaveBodies = [];
const OLD_SAVE = JSON.stringify({ version: 3, marker: 'old-save' });
const NEW_SAVE = JSON.stringify({ version: 3, marker: 'new-save' });
window.fetch = async (url, opts = {}) => {
  const method = opts.method || 'GET';
  const u = String(url);
  calls.push(`${method} ${u}`);
  const json = (status, body) => ({ status, ok: status < 300, json: async () => body, text: async () => JSON.stringify(body) });
  if (u.endsWith('/api/v1/saves/me') && method === 'GET') return json(200, { revision: 1, saveData: OLD_SAVE });
  if (u.endsWith('/api/v1/saves/me') && method === 'PUT') {
    putSaveBodies.push(JSON.parse(opts.body || '{}'));
    return json(200, { revision: 2 });
  }
  if (u.endsWith('/api/v1/arena/me')) return json(200, { eligible: true, partyRegistered: false, wins: 0, losses: 0 });
  if (u.includes('/api/v1/announcements')) return json(200, { announcements: [] });
  if (u.endsWith('/api/v1/presents')) return json(200, { presents: [] });
  if (u.endsWith('/api/v1/presence')) return json(200, { ok: true });
  if (u.endsWith('/api/v1/version')) return json(200, { apiVersion: 1, minClientVersion: '1.0.0', latestClientVersion: '1.0.0', forceUpdateBelow: '1.0.0', updateMessage: '', cloudSaveEnabled: true });
  return json(404, { errorCode: 'not_found', message: 'x' });
};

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
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function waitFor(label, fn, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await fn()) return true;
    await sleep(120);
  }
  throw new Error(`タイムアウト(${label})`);
}
const ev = (code) => window.eval(code);

(async () => {
  check('スクリプト読み込みエラーなし', loadErrors.length === 0, loadErrors.join(' / '));

  // トースト記録
  const toasts = [];
  window.showToast = (msg) => { toasts.push(String(msg)); };

  // クラウド状態を準備済みにする
  window.localStorage.setItem('kuutabi_cloud_v1', JSON.stringify({
    deviceId: 'test-device', playerId: 'p-1', lastRevision: 1, lastSyncAt: Date.now(),
    dirty: false, pending: null, transferred: false,
    codePromptedFirstSave: true, codePromptedProgress: true, setupDismissedAt: Date.now(),
  }));
  ev('cloudState = cloudLoadState();');

  // ---------- F: ステージ5ゲート(未解放) ----------
  console.log('[F] ステージ5ゲート');
  check('初期状態は未解放', ev('isVersusUnlocked()') === false);
  window.OnlineHub.wireMenuButton();
  for (const id of ['btn-open-pvp', 'btn-open-arena', 'btn-open-coop']) {
    const btn = document.getElementById(id);
    check(`${id} はロック表示で条件が分かる`,
      !!btn && btn.classList.contains('menu-btn-locked')
      && btn.querySelector('.menu-btn-desc').textContent.includes('ステージ5が開くと遊べるよ'));
  }
  // 島メニューを開くたびにロック状態が合う(updateIslandMenuUnlocks 経由)
  document.getElementById('btn-island-menu-toggle').click();
  check('メニューを開いてもロック表示が保たれる',
    document.getElementById('btn-open-arena').querySelector('.menu-btn-desc').textContent.includes('ステージ5が開くと遊べるよ'));

  // アリーナ: ロック表示
  window.OnlineHub.openArena();
  check('アリーナはロック表示になる',
    document.getElementById('arena-modal').hidden === false
    && document.body.textContent.includes('まだ遊べません')
    && document.body.textContent.includes('ステージ5が開くと遊べるよ'));
  check('ロック中は対戦相手を探せない',
    ![...document.querySelectorAll('#arena-modal button')].some(b => b.textContent === '対戦相手を探す'));
  await window.OnlineHub.findArenaOpponent();
  check('開始処理でも止まる(対戦相手探し)', document.body.textContent.includes('まだ遊べません'));
  document.querySelector('#arena-modal .arena-close-btn').click();

  // 協力ボス: ロック表示
  window.CoopBattle.openLobby();
  check('協力ボスはロック表示になる',
    document.getElementById('coop-modal').hidden === false
    && document.body.textContent.includes('まだ遊べません')
    && ![...document.querySelectorAll('#coop-modal button')].some(b => b.textContent === '部屋を作る'));
  document.querySelector('#coop-modal .coop-lobby-close-btn').click();

  // 部屋コード対戦: 押すと条件を伝え、画面は開かない
  toasts.length = 0;
  document.getElementById('btn-open-pvp').click();
  check('部屋コード対戦は開かず条件を伝える',
    document.getElementById('pvp-room-overlay').hidden === true
    && toasts.some(t => t.includes('ステージ5が開くと遊べるよ')), toasts.join('/'));

  // 対象外(お知らせ)は未解放でも開く
  window.OnlineHub.openAnnouncements();
  await waitFor('お知らせ表示', async () => document.body.textContent.includes('お知らせはありません'));
  check('お知らせはゲート対象外で開く', document.getElementById('announcements-modal').hidden === false);
  document.querySelector('#announcements-modal .online-feature-close-btn').click();

  // ---------- F: ステージ5解放と一度だけの通知 ----------
  toasts.length = 0;
  ev('currentStageNo = 4;');
  ev('unlockNextStageAndSave();');
  check('ステージ5が解放される', ev('isVersusUnlocked()') === true);
  check('解放通知の記録が一度だけ付く', ev('storyFlags.versusUnlockNotified') === true
    && ev('markVersusUnlockNotified()') === false);
  // 解放通知は1400msタイマーのため、固定1700ms待ちではなくトースト出現を条件で待つ
  await waitFor('解放通知トーストが出る', async () => toasts.some(t => t.includes('部屋コード対戦・みんなと対戦・協力ボスが解放されました')));
  check('解放通知トーストが出る', toasts.some(t => t.includes('部屋コード対戦・みんなと対戦・協力ボスが解放されました')), toasts.join('/'));
  check('島メニューの説明文が通常に戻る',
    document.getElementById('btn-open-arena').querySelector('.menu-btn-desc').textContent === 'ほかのプレイヤーの編成と戦う'
    && !document.getElementById('btn-open-arena').classList.contains('menu-btn-locked'));

  // 解放後は各画面が開く
  window.OnlineHub.openArena();
  // 2026/12/09 追加(会話選択肢の拡大): 初回は案内会話を先に流すので、選んで進める
  // 回数上限ではなく時間予算で捌く(負荷で会話描画が遅れても進められる)
  const arenaGuideDeadline = Date.now() + 20000;
  while (Date.now() < arenaGuideDeadline) {
    const arenaModal = document.getElementById('arena-modal');
    if (arenaModal && arenaModal.hidden === false) break;
    if (window.dialogueChoiceOpen) {
      const opt = document.querySelector('#dialogue-choice-options button[data-idx="0"]');
      if (opt) opt.click();
    } else if (typeof window.advanceDialogue === 'function') {
      window.advanceDialogue();
    }
    await sleep(80);
  }
  await waitFor('アリーナ画面', async () => !!document.querySelector('#arena-modal .arena-screen-tab'));
  check('解放後はアリーナが開く', document.getElementById('arena-modal').hidden === false);
  document.querySelector('#arena-modal .arena-close-btn').click();
  window.CoopBattle.openLobby();
  // 2026/12/12 作り直し: 入口は一画面一機能(①ボス選択→②遊び方)。
  // 「部屋を作る」は②遊び方画面にあるため、開いた直後はボス選択画面で確認する
  check('解放後は協力ロビーが開く',
    document.getElementById('coop-modal').hidden === false
    && [...document.querySelectorAll('#coop-modal button')].some(b => b.textContent.includes('ボス選択')));
  document.querySelector('#coop-modal .coop-lobby-close-btn').click();
  document.getElementById('btn-open-pvp').click();
  check('解放後は部屋コード対戦が開く', document.getElementById('pvp-room-overlay').hidden === false);
  document.getElementById('pvp-close').click();

  // ---------- E: タイトルの出し分け ----------
  console.log('[E] タイトル画面');
  const rail = document.getElementById('title-icon-rail');
  const railIds = [...rail.querySelectorAll('button')].map(b => b.id);
  check('右上入口の並びが指定通り',
    JSON.stringify(railIds) === JSON.stringify(['btn-title-settings', 'btn-title-announce', 'btn-title-feedback', 'btn-title-presents']),
    railIds.join(','));
  check('右上入口にラベルがある',
    [...rail.querySelectorAll('.title-icon-label')].map(e => e.textContent).join('/') === '設定/お知らせ/ご意見箱/プレゼント');

  // セーブなし: 「はじめから」だけ
  window.localStorage.removeItem('capture_rpg_save_v1');
  ev('refreshTitleSaveButtons();');
  const btnContinue = document.getElementById('btn-title-continue');
  const btnNew = document.getElementById('btn-title-new');
  check('セーブなしは「つづきから」が非表示', btnContinue.hidden === true);
  check('セーブなしは「はじめから」が主', btnNew.classList.contains('title-btn-primary') && !btnNew.classList.contains('title-btn-sub'));
  ev('openTitleMenu();');
  check('メニューを開くと「はじめから」にフォーカス', document.activeElement === btnNew);
  check('非表示ボタンはフォーカス不可', btnContinue.tabIndex === -1);
  document.activeElement.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  check('矢印キーで非表示ボタンに止まらない', document.activeElement === btnNew);

  // セーブあり: 「つづきから」が主、「はじめから」は副
  const saveJson = JSON.stringify({
    version: 3,
    stages: [1, 2, 3, 4, 5].map(no => ({ no, unlocked: true })),
    party: [{}, {}], box: [{}],
  });
  window.localStorage.setItem('capture_rpg_save_v1', saveJson);
  ev('refreshTitleSaveButtons();');
  check('セーブありは「つづきから」が表示され主',
    btnContinue.hidden === false && btnContinue.classList.contains('title-btn-primary'));
  check('セーブありは「はじめから」が副(小さく控えめ)',
    btnNew.classList.contains('title-btn-sub') && !btnNew.classList.contains('title-btn-primary'));
  check('消える進行を安全に読める', ev('describeCurrentSaveProgress()').includes('ステージ5')
    && ev('describeCurrentSaveProgress()').includes('仲間3人'), ev('describeCurrentSaveProgress()'));

  // はじめから: 確認ダイアログ(進行明記・やめる初期フォーカス・Enterでキャンセル)
  // 保存された続きがある状態にして、注意文が出ることも確認する
  ev('window.__origCloudSave = window.CloudSave; window.CloudSave = { isReady: () => true };');
  btnNew.click();
  const confirmPanel = document.getElementById('generic-confirm-panel');
  check('確認ダイアログが出る', confirmPanel.style.display === 'block');
  const confirmMsg = document.getElementById('generic-confirm-message').textContent;
  check('警告文に消える進行が明記される', confirmMsg.includes('ステージ5') && confirmMsg.includes('消えて'), confirmMsg);
  check('保存された続きが変わる注意も出る', confirmMsg.includes('保存された続きも'), confirmMsg);
  check('安全側の「やめる」に初期フォーカス', document.activeElement === document.getElementById('btn-generic-confirm-no'));
  document.activeElement.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  check('Enterでキャンセルされセーブが残る',
    confirmPanel.style.display === 'none' && window.localStorage.getItem('capture_rpg_save_v1') === saveJson);
  check('キャンセル後は「はじめから」へフォーカスが戻る', document.activeElement === btnNew);
  ev('window.CloudSave = window.__origCloudSave;');

  // 矢印キーで「はじめから」へ移して決定すると新規開始になる
  btnNew.click();
  document.activeElement.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  check('矢印キーで選択を移せる', document.activeElement === document.getElementById('btn-generic-confirm-yes'));
  document.getElementById('btn-generic-confirm-yes').click();
  // 2026/12/13 変更: うっかり消さないよう確認が2回ある。1回目ではまだ消えず、
  // 「本当に消しますか？」の2回目で確定する
  check('1回目の確認ではまだセーブが消えない',
    window.localStorage.getItem('capture_rpg_save_v1') === saveJson
    && document.getElementById('generic-confirm-message').textContent.includes('本当に消しますか'));
  document.getElementById('btn-generic-confirm-yes').click();
  // 2026/12/09 修正: 新規開始は読み込み中オーバーレイ(2フレーム待ち)を挟むようになったため、
  // セーブ削除の完了を待ってから確認する
  await waitFor('はじめから確定のセーブ削除', () => window.localStorage.getItem('capture_rpg_save_v1') === null);
  check('はじめから確定でセーブが消える', window.localStorage.getItem('capture_rpg_save_v1') === null);
  check('見た目選択へ進む', document.getElementById('appearance-modal').classList.contains('show'));

  // ---------- E: クラウド旧セーブの復活防止 ----------
  console.log('[E] クラウド復活防止');
  check('削除で旧セーブ取り込みが止まる', ev('cloudSuppressAdoptAfterDelete') === true);
  await ev('cloudCheckRemoteAtStartup()');
  check('起動時チェックで旧セーブが復活しない', window.localStorage.getItem('capture_rpg_save_v1') === null);
  putSaveBodies.length = 0;
  ev(`cloudOnLocalSave(${JSON.stringify(NEW_SAVE)});`);
  check('新しいセーブで抑制が解除される', ev('cloudSuppressAdoptAfterDelete') === false);
  await waitFor('新しいセーブの同期', async () => putSaveBodies.length > 0);
  check('新しい冒険のセーブでクラウドを上書きする',
    putSaveBodies.some(b => String(b.saveData || '').includes('new-save')), JSON.stringify(putSaveBodies));

  // ---------- I: 常時全画面 ----------
  console.log('[I] 常時全画面');
  check('全画面切替ボタンが無い', !document.getElementById('btn-fullscreen-toggle'));
  check('manifest は fullscreen + landscape', manifest.display === 'fullscreen' && manifest.orientation === 'landscape');

  let fsCalls = 0;
  let fsElement = null;
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => fsElement });
  document.documentElement.requestFullscreen = () => { fsCalls++; fsElement = document.documentElement; return Promise.resolve(); };
  ev('gameFullscreenWanted = false; gameFullscreenHintShown = false; titleMenuOpen = false;');
  ev('openTitleMenu();');
  check('タップしてスタートで全画面化する', fsCalls === 1, String(fsCalls));
  // 解除 → 案内 → 次のタップで戻る
  fsElement = null;
  toasts.length = 0;
  document.dispatchEvent(new window.Event('fullscreenchange'));
  check('解除時に控えめな案内が出る', toasts.some(t => t.includes('タップで全画面に戻ります')), toasts.join('/'));
  document.body.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true }));
  check('次のタップで全画面に戻る', fsCalls === 2, String(fsCalls));
  // 入力中は再要求しない
  fsElement = null;
  const feedbackArea = document.createElement('textarea');
  document.body.append(feedbackArea);
  feedbackArea.focus();
  document.body.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true }));
  check('入力中は全画面を再要求しない', fsCalls === 2, String(fsCalls));
  feedbackArea.blur();
  // 非対応環境では何も起きない(例外で止まらない)
  delete document.documentElement.requestFullscreen;
  let threw = false;
  try { document.body.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true })); } catch (err) { threw = true; }
  check('非対応環境でも止まらない', threw === false);

  console.log(`\n結果: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.log(`テスト失敗: ${e.message}`);
  console.log(`\n結果: ${passed} passed, ${failed + 1} failed`);
  process.exit(1);
});
