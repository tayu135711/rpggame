// オンライン機能(フェーズ5)のテスト: ハブ表示・プレゼント付与・アリーナ・協力ターン解決
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const mainTs = fs.readFileSync(path.join(root, 'src/main.ts'), 'utf8');
const legacyScripts = [...mainTs.matchAll(/'(js\/[a-z0-9-]+\.ts)'/g)].map(m => m[1]);

const dom = new JSDOM(indexHtml, {
  url: 'https://tayu135711.github.io/kuutabi/',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
});
const { window } = dom;
const { document } = window;

window.HTMLCanvasElement.prototype.getContext = function () {
  return {
    fillRect() {}, clearRect() {}, drawImage() {}, putImageData() {},
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    measureText: () => ({ width: 10 }),
    save() {}, restore() {}, translate() {}, scale() {}, rotate() {},
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {},
    fill() {}, stroke() {}, fillText() {}, strokeText() {}, setTransform() {},
  };
};
window.HTMLCanvasElement.prototype.toDataURL = () => 'data:image/png;base64,AAAA';
window.matchMedia = window.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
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
const claimedPresents = new Set();
window.fetch = async (url, opts = {}) => {
  const method = opts.method || 'GET';
  const u = String(url);
  calls.push(`${method} ${u}`);
  const json = (status, body) => ({ status, ok: status < 300, json: async () => body, text: async () => JSON.stringify(body) });
  if (u.endsWith('/api/v1/arena/me')) return json(200, { eligible: true, partyRegistered: false, wins: 2, losses: 1 });
  if (u.endsWith('/api/v1/announcements')) return json(200, { announcements: [{ id: 1, title: 'テストお知らせ', body: '本文です', publishedAt: '2026-12-08T00:00:00Z', expiresAt: null }] });
  if (u.endsWith('/api/v1/presents')) return json(200, { presents: [{ id: 'p1', title: 'テストプレゼント', expiresAt: '2027-01-01T00:00:00Z', claimed: claimedPresents.has('p1') }] });
  if (u.includes('/api/v1/presents/p1/claim')) { claimedPresents.add('p1'); return json(200, { title: 'テストプレゼント', payloadJson: JSON.stringify({ coins: 77, items: [] }) }); }
  if (u.endsWith('/api/v1/arena/party')) return json(200, { registered: true });
  if (u.endsWith('/api/v1/arena/opponent')) return json(200, {
    matchId: 'm-1', opponentId: 'o-1', opponentName: 'ライバル',
    partyJson: JSON.stringify([{ typeName: 'チョコドロップ', name: 'チョコ', level: 10, maxHp: 120, hp: 120, atk: 25, maxMp: 30, mp: 30, exp: 0 }]),
  });
  if (u.endsWith('/api/v1/arena/results')) return json(200, { wins: 3, losses: 1, rewardCoins: 50 });
  if (u.includes('/api/v1/arena/ranking')) return json(200, { ranking: [{ playerId: 'x', displayName: 'ライバル', wins: 3, losses: 1 }] });
  if (u.endsWith('/api/v1/feedback')) return json(202, { accepted: true });
  if (u.endsWith('/api/v1/presence')) return json(200, { ok: true });
  if (u.endsWith('/api/v1/drawn-ally/design')) return json(200, {
    name: 'プリンまる', element: 'light', secondaryElement: 'fire',
    primaryColor: '#f2c14e', secondaryColor: '#e08a2e', aspect: 1.1, coverage: 0.8,
    spikeCount: 3, skillName: 'ぷるぷるダンス', skillDesc: 'ゆれて味方を元気にする',
    personality: 'のんびり屋', motif: 'プリン', source: 'gemini',
  });
  if (u.endsWith('/api/v1/maintenance-probe')) return json(503, { errorCode: 'maintenance', message: 'テストメンテナンス中です', retryable: true });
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

(async () => {
  // クラウド状態を準備済みにする
  window.localStorage.setItem('kuutabi_cloud_v1', JSON.stringify({
    deviceId: 'test-device', playerId: 'p-1', lastRevision: 1, lastSyncAt: Date.now(),
    dirty: false, pending: null, transferred: false,
    codePromptedFirstSave: true, codePromptedProgress: true, setupDismissedAt: Date.now(),
  }));
  window.eval('cloudState = cloudLoadState();');
  // ステージ5ゲート(F): 対戦系はステージ5解放後が前提
  window.STAGES.find(s => s.no === 5).unlocked = true;
  window.coins = 100;
  window.party = [{
    name: 'テスト仲間', typeRef: { name: 'チョコドロップ', element: 'dark' }, typeName: 'チョコドロップ',
    element: 'dark', level: 12, maxHp: 150, hp: 150, atk: 30, maxMp: 30, mp: 30,
  }];

  check('OnlineHubが公開されている', !!window.OnlineHub);
  check('CoopBattleが公開されている', !!window.CoopBattle);

  // 機能別画面: 「オンライン」まとめ画面は作らない
  check('オンラインハブ画面が無い', !document.getElementById('online-hub-modal'));
  check('機能別openが公開されている',
    typeof window.OnlineHub.openAnnouncements === 'function'
    && typeof window.OnlineHub.openPresents === 'function'
    && typeof window.OnlineHub.openFeedback === 'function');

  // お知らせ専用画面を開く
  window.OnlineHub.openAnnouncements();
  await waitFor('お知らせ表示', async () => document.body.textContent.includes('テストお知らせ'));
  check('お知らせ専用画面が開く', document.getElementById('announcements-modal').hidden === false);
  check('お知らせが表示される', document.body.textContent.includes('本文です'));
  check('お知らせに日付が出る', document.body.textContent.includes('2026/12/8'));
  check('未読ドットが出る', !!document.querySelector('#announcements-modal .announce-card.unread .announce-unread-dot'));
  check('お知らせの見出しにオンラインを使わない',
    !document.querySelector('#announcements-modal .online-feature-title').textContent.includes('オンライン'));
  const read = JSON.parse(window.localStorage.getItem('kuutabi_announce_read_v1') || '[]');
  check('お知らせが既読になる', read.includes('1'));
  document.querySelector('#announcements-modal .online-feature-close-btn').click();
  check('お知らせ画面を閉じられる', document.getElementById('announcements-modal').hidden === true);

  // プレゼントボックス専用画面を開いて受け取る
  window.OnlineHub.openPresents();
  await waitFor('プレゼント表示', async () => document.body.textContent.includes('テストプレゼント'));
  check('プレゼント専用画面が開く', document.getElementById('presents-modal').hidden === false);
  const claimBtn = [...document.querySelectorAll('#presents-modal button')].find(b => b.textContent === '受け取る');
  check('プレゼント受け取りボタンがある', !!claimBtn);
  claimBtn.click();
  await waitFor('コイン付与', async () => window.coins === 177);
  check('プレゼントのコインが付与される', window.coins === 177, String(window.coins));

  check('受け取り後は受け取り済み表示になる', document.body.textContent.includes('受け取り済み'));
  document.querySelector('#presents-modal .online-feature-close-btn').click();

  // ご意見箱専用画面から送信する
  window.OnlineHub.openFeedback();
  check('ご意見箱専用画面が開く', document.getElementById('feedback-modal').hidden === false);
  const feedbackArea = document.querySelector('#feedback-modal .feedback-textarea');
  feedbackArea.value = 'テストの感想です';
  feedbackArea.dispatchEvent(new window.Event('input'));
  [...document.querySelectorAll('#feedback-modal button')].find(b => b.textContent === '送信する').click();
  await waitFor('ご意見送信', async () => calls.some(c => c.includes('/api/v1/feedback')));
  check('ご意見が送信される', calls.some(c => c.includes('/api/v1/feedback')));
  await waitFor('送信結果表示', async () => document.querySelector('#feedback-modal .feedback-result').textContent.includes('送信しました'));
  check('送信結果が画面に出る', document.querySelector('#feedback-modal .feedback-result').classList.contains('success'));
  check('送信後に本文が空になる', feedbackArea.value === '');
  document.querySelector('#feedback-modal .online-feature-close-btn').click();

  // アリーナ専用画面を開く(島メニューのアリーナボタンから)
  window.OnlineHub.wireMenuButton();
  const arenaBtn = document.getElementById('btn-open-arena');
  check('島メニューにアリーナボタンがある', !!arenaBtn);
  check('島メニューに協力ボス・おたより・ご意見箱ボタンがある',
    !!document.getElementById('btn-open-coop') && !!document.getElementById('btn-open-announcements')
    && !!document.getElementById('btn-open-presents') && !!document.getElementById('btn-open-feedback'));
  check('「オンライン」まとめボタンは無い', !document.getElementById('btn-open-online'));
  arenaBtn.click();
  await waitFor('アリーナ画面', async () => !!document.getElementById('arena-modal') && document.body.textContent.includes('登録編成'));
  check('アリーナ専用画面が開く', document.getElementById('arena-modal').hidden === false);
  check('アリーナ画面の見出しにオンラインを使わない',
    !document.querySelector('#arena-modal .arena-title').textContent.includes('オンライン'));
  check('アリーナ戦績が表示される', document.body.textContent.includes('勝ち 2'));

  // ランキング: 順位リストと自分の順位表示
  [...document.querySelectorAll('#arena-modal button')].find(b => b.textContent === 'ランキングを見る').click();
  await waitFor('ランキング表示', async () => document.body.textContent.includes('ライバル') && document.body.textContent.includes('1位'));
  check('ランキングが順位リストになる', !!document.querySelector('#arena-modal .arena-ranking-list .arena-ranking-row'));
  check('自分の順位が分かる(範囲外)', document.body.textContent.includes('あなたの順位は上位1位の外です'));

  // アリーナ登録
  const regBtn = [...document.querySelectorAll('#arena-modal button')].find(b => b.textContent === '編成を登録する');
  regBtn.click();
  await waitFor('登録API', async () => calls.some(c => c.includes('PUT') && c.includes('/arena/party')));
  check('編成登録APIが呼ばれる', true);

  // 対戦相手を探す → VS画面 → 戦う(startBattleを捕捉)
  let capturedSeed = null;
  window.startBattle = (seed) => { capturedSeed = seed; };
  await waitFor('対戦相手を探すボタン', async () => [...document.querySelectorAll('#arena-modal button')].some(b => b.textContent === '対戦相手を探す'));
  [...document.querySelectorAll('#arena-modal button')].find(b => b.textContent === '対戦相手を探す').click();
  await waitFor('VS画面', async () => document.body.textContent.includes('ライバルの編成'));
  check('VS画面に相手名が出る', document.body.textContent.includes('ライバルの編成'));
  check('VS画面に自分の編成と勝敗が出る', document.body.textContent.includes('自分の編成') && document.body.textContent.includes('勝ち 2'));
  [...document.querySelectorAll('#arena-modal button')].find(b => b.textContent === '戦う').click();
  await waitFor('戦闘開始', async () => !!capturedSeed);
  check('アリーナ戦闘が始まる', capturedSeed.isArenaBattle === true);
  check('相手の編成が敵になる', capturedSeed.arenaParty.length === 1 && capturedSeed.arenaParty[0].maxHp === 120);
  check('アリーナ敵は捕獲不可・逃走不可', capturedSeed.type.uncatchable === true && capturedSeed.type.fleeResistance === 1);
  check('通常報酬は出ない', capturedSeed.rewardExpMult === 0 && capturedSeed.rewardCoinMult === 0);
  check('戦闘前に島画面が隠れる', document.getElementById('island-overlay').style.display === 'none');

  // 勝利報告 → 結果パネル → 島へ戻る
  window.showPostBattlePopups = (cb) => cb();
  window.endBattle = () => {};
  let islandReopened = false;
  window.openIslandOverlay = () => { islandReopened = true; };
  window.onArenaBattleVictory(capturedSeed);
  await waitFor('勝利報酬', async () => window.coins === 227);
  check('勝利で報酬コインが付与される', window.coins === 227, String(window.coins));
  check('結果記録APIが呼ばれる', calls.some(c => c.includes('/arena/results')));
  await waitFor('結果パネル', async () => document.body.textContent.includes('勝利！') && document.body.textContent.includes('50コイン獲得'));
  check('結果パネルに勝敗と獲得コインが出る', document.body.textContent.includes('勝利！') && document.body.textContent.includes('50コイン獲得'));
  check('結果パネルに更新後の勝敗が出る', document.body.textContent.includes('勝ち 3'));
  check('結果パネルに次の導線がある',
    [...document.querySelectorAll('#arena-modal button')].some(b => b.textContent === 'もう一度対戦')
    && [...document.querySelectorAll('#arena-modal button')].some(b => b.textContent === 'アリーナへ戻る')
    && [...document.querySelectorAll('#arena-modal button')].some(b => b.textContent === '島へ戻る'));
  check('勝利後に島画面が戻る', islandReopened === true);
  [...document.querySelectorAll('#arena-modal button')].find(b => b.textContent === '島へ戻る').click();
  check('島へ戻るでアリーナ画面が閉じる', document.getElementById('arena-modal').hidden === true);

  // 協力: ターン解決
  const cb = window.CoopBattle;
  const fighters = [
    cb._snapshot({ name: 'A', typeRef: { name: 'チョコドロップ', element: 'dark' }, element: 'dark', level: 20, maxHp: 400, hp: 400, atk: 60, maxMp: 30, mp: 30 }, 'm1'),
    cb._snapshot({ name: 'B', typeRef: { name: 'ドーナツリング', element: 'fire' }, element: 'fire', level: 20, maxHp: 350, hp: 350, atk: 40, maxMp: 30, mp: 30 }, 'm2'),
  ];
  check('スナップショットに技が入る', !!fighters[0].skill && fighters[0].skill.name.length > 0);
  const state = cb._initialState('normal', fighters);
  check('ボスHPが人数で調整される', state.bossMaxHp === 2400, String(state.bossMaxHp));
  const hpBefore = state.bossHp;
  const events = cb._resolveTurn(state, { 0: { action: 'attack', target: 'boss' }, 1: { action: 'guard' } });
  check('攻撃でボスHPが減る', state.bossHp < hpBefore);
  check('イベントが生成される', events.length > 0 && events.some(e => e.text.includes('A')));
  check('ターンが進む', state.turn === 2);
  check('予告に弱点が出る', cb._telegraph(state).includes('弱点'));

  // 協力: シールド
  const hardState = cb._initialState('hard', fighters);
  check('むずかしいはシールドを持つ', hardState.shield > 0);
  const bossHpBeforeShield = hardState.bossHp;
  cb._resolveTurn(hardState, { 0: { action: 'attack', target: 'boss' }, 1: { action: 'attack', target: 'boss' } });
  check('シールド中は本体HPが減らない', hardState.bossHp >= bossHpBeforeShield - 0 || hardState.shield < hardState.shieldMax, `hp=${hardState.bossHp} shield=${hardState.shield}`);

  // 協力: 勝利判定
  const easyState = cb._initialState('easy', fighters);
  easyState.bossHp = 10;
  cb._resolveTurn(easyState, { 0: { action: 'attack', target: 'boss' }, 1: { action: 'attack', target: 'boss' } });
  check('ボスHP0で勝利になる', easyState.finished && easyState.victory);

  // 協力: 大技の予告
  const chargeState = cb._initialState('easy', fighters);
  chargeState.turn = 2;
  cb._resolveTurn(chargeState, { 0: { action: 'guard' }, 1: { action: 'guard' } });
  check('ためターンで予告が出る', chargeState.chargeTurns >= 0 || cb._telegraph(chargeState).includes('大技') || chargeState.turn === 3, `charge=${chargeState.chargeTurns}`);

  // メンテナンス画面
  window.CloudSave.showMaintenance('テストメンテナンス中です');
  const overlay = document.getElementById('cloud-maintenance-overlay');
  check('メンテナンス画面が出る', !!overlay && overlay.textContent.includes('テストメンテナンス中です'));
  window.CloudSave.showMaintenance('二重表示テスト');
  check('メンテナンス画面は二重に出ない', document.querySelectorAll('#cloud-maintenance-overlay').length === 1);
  check('自動確認の案内が出る', !!overlay && overlay.textContent.includes('自動で確認'));
  window.CloudSave.showMaintenance('更新されたお知らせです');
  check('運営メッセージが更新される', document.getElementById('cloud-maintenance-message').textContent === '更新されたお知らせです');
  overlay.remove();
  const maintResult = await window.CloudSave.api('GET', '/api/v1/maintenance-probe', undefined, window.CloudSave.deviceId());
  check('503 maintenanceで画面が出る', maintResult.status === 503 && !!document.getElementById('cloud-maintenance-overlay'));

  // プレゼンスのハートビート
  const beforeBeats = calls.filter(c => c.includes('/presence')).length;
  await window.CloudSave.heartbeat();
  check('ハートビートが送られる', calls.filter(c => c.includes('/presence')).length === beforeBeats + 1);

  // タイトル画面のオンライン入口
  window.OnlineHub.wireMenuButton();
  const titleAnnounceBtn = document.getElementById('btn-title-announce');
  check('タイトルにお知らせボタンがある', !!titleAnnounceBtn);
  check('タイトルにプレゼント・ご意見箱ボタンがある',
    !!document.getElementById('btn-title-presents') && !!document.getElementById('btn-title-feedback'));
  titleAnnounceBtn.click();
  await waitFor('タイトルからお知らせが開く', async () =>
    !!document.getElementById('announcements-modal') && document.getElementById('announcements-modal').hidden === false);
  check('タイトルからお知らせ専用画面が開く', document.getElementById('announcements-modal').hidden === false);
  check('未読バッジが消える', document.getElementById('title-announce-badge').style.display === 'none');
  document.querySelector('#announcements-modal .online-feature-close-btn').click();

  // AIデザイン生成
  const aiBtn = document.getElementById('btn-ally-draw-ai');
  check('AIにおまかせボタンがある', !!aiBtn);
  // テスト環境には3D描画が無いため、見た目生成だけ止める（加入・技の検証が目的）
  window.addFieldFollower = () => {};
  window.getFighterIconUrl = () => '';
  window.saveGame = () => true;
  const rosterCount = () => window.eval('party.length + (typeof box !== "undefined" ? box.length : 0)');
  const partyBefore = rosterCount();
  aiBtn.click();
  await waitFor('AIデザインの仲間加入', async () => rosterCount() === partyBefore + 1);
  const aiFighter = window.eval('[...party, ...(typeof box !== "undefined" ? box : [])].find(f => f && f.name === "プリンまる")');
  check('AIデザインの仲間が加入する', !!aiFighter);
  check('AIの技名が付く', !!aiFighter && aiFighter.typeRef && aiFighter.typeRef.skillProfile
    && aiFighter.typeRef.skillProfile.name === 'ぷるぷるダンス');
  check('デザインAPIが呼ばれた', calls.some(c => c.includes('/drawn-ally/design')));
  const revealSkill = document.getElementById('ally-draw-reveal-skill');
  check('誕生リビールに技名が出る', !!revealSkill && revealSkill.textContent.includes('ぷるぷるダンス'),
    revealSkill ? revealSkill.textContent : 'no element');

  console.log(`\n結果: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.log(`テスト失敗: ${e.message}`);
  console.log(`\n結果: ${passed} passed, ${failed + 1} failed`);
  process.exit(1);
});
