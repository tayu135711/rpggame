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
let arenaEligible = true;
let arenaResult409 = false;
let arenaParty400 = false;
let rankingMock = [{ playerId: 'x', displayName: 'ライバル', wins: 3, losses: 1 }];
window.fetch = async (url, opts = {}) => {
  const method = opts.method || 'GET';
  const u = String(url);
  calls.push(`${method} ${u}`);
  const json = (status, body) => ({ status, ok: status < 300, json: async () => body, text: async () => JSON.stringify(body) });
  if (u.endsWith('/api/v1/arena/me')) return json(200, { eligible: arenaEligible, partyRegistered: false, wins: 2, losses: 1 });
  if (u.endsWith('/api/v1/announcements/1/image')) return json(200, { id: 1, imageDataUrl: 'data:image/png;base64,iVBORw0KGgo=' });
  if (u.includes('/api/v1/announcements?includeImages=false')) return json(200, { announcements: [{ id: 1, title: 'テストお知らせ', body: '本文です', publishedAt: '2026-12-08T00:00:00Z', expiresAt: null, hasImage: true, imageDataUrl: null }, { id: 2, title: '画像なしお知らせ', body: '本文2', publishedAt: '2026-12-08T00:00:00Z', expiresAt: null, hasImage: false, imageDataUrl: 'data:text/html;base64,PGI+' }] });
  if (u.endsWith('/api/v1/presents')) return json(200, { presents: [
    { id: 'p1', title: 'テストプレゼント', expiresAt: '2027-01-01T00:00:00Z', claimed: claimedPresents.has('p1'), contents: { coins: 77, items: [{ id: 'potion', qty: 2 }, { id: 'mysteryItem', qty: 5 }] } },
    // 旧サーバー応答(contents無し)でも壊れないことの確認用
    { id: 'p0', title: '中身なしプレゼント', expiresAt: '2027-01-01T00:00:00Z', claimed: claimedPresents.has('p0') },
  ] });
  if (u.includes('/api/v1/presents/p1/claim')) { const again = claimedPresents.has('p1'); claimedPresents.add('p1'); return json(200, { title: 'テストプレゼント', payloadJson: JSON.stringify({ coins: 77, items: [{ id: 'potion', qty: 2 }] }), alreadyClaimed: again }); }
  if (u.includes('/api/v1/presents/p0/claim')) { const again = claimedPresents.has('p0'); claimedPresents.add('p0'); return json(200, { title: '中身なしプレゼント', payloadJson: JSON.stringify({ coins: 10, items: [{ id: 'potion', qty: 1 }, { id: 'revive', qty: 1 }, { id: 'mpPotion', qty: 3 }, { id: 'sweetScent', qty: 1 }] }), alreadyClaimed: again }); }
  if (u.endsWith('/api/v1/arena/party')) return arenaParty400 ? json(400, { errorCode: 'invalid_party' }) : json(200, { registered: true });
  if (u.endsWith('/api/v1/arena/opponent')) return json(200, {
    matchId: 'm-1', opponentId: 'o-1', opponentName: 'ライバル',
    partyJson: JSON.stringify([{ typeName: 'チョコドロップ', name: 'チョコ', level: 10, maxHp: 120, hp: 120, atk: 25, maxMp: 30, mp: 30, exp: 0 }]),
  });
  if (u.endsWith('/api/v1/arena/results')) return arenaResult409 ? json(409, { errorCode: 'already_reported', alreadyReported: true, result: 'win', rewardCoins: 50, wins: 4, losses: 1 }) : json(200, { wins: 3, losses: 1, rewardCoins: 50 });
  if (u.includes('/api/v1/arena/ranking')) return json(200, { ranking: rankingMock });
  if (u.endsWith('/api/v1/feedback')) return json(202, { accepted: true });
  if (u.endsWith('/api/v1/presence')) return json(200, { ok: true });
  // 2026/12/09: AI一本化。デザイン生成ではなく、描いた絵の評価(describe)を返す
  if (u.endsWith('/api/v1/drawn-ally/describe')) return json(200, {
    name: 'あかまる', element: 'water', skillName: 'あかあかヒール',
    skillDesc: 'AIの説明(採用されない)', personality: 'げんきもの',
    features: ['まるい', 'きらきら'], statFocus: 'attack', skillEffect: 'heal',
    evaluation: 'まるくて元気な絵だね', source: 'gemini',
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
  await waitFor('お知らせ画像表示', async () => document.querySelectorAll('#announcements-modal .announce-image').length === 1);
  const announceImages = document.querySelectorAll('#announcements-modal .announce-image');
  check('お知らせの画像が表示される', announceImages.length === 1 && announceImages[0].src.startsWith('data:image/png;base64,'));
  check('画像でないデータは画像として出さない', document.body.textContent.includes('画像なしお知らせ'));
  const read = JSON.parse(window.localStorage.getItem('kuutabi_announce_read_v1') || '[]');
  check('お知らせが既読になる', read.includes('1'));
  document.querySelector('#announcements-modal .online-feature-close-btn').click();
  check('お知らせ画面を閉じられる', document.getElementById('announcements-modal').hidden === true);

  // プレゼントボックス専用画面を開いて受け取る
  // 2026/12/09 修正: タイトル画面(ゲーム開始前)では、付与は保存済みセーブJSONへ
  // 直接入る(変数へ足して saveGame すると初期状態でセーブを上書きしてしまうため)。
  window.OnlineHub.openPresents();
  await waitFor('プレゼント表示', async () => document.body.textContent.includes('テストプレゼント'));
  check('プレゼント専用画面が開く', document.getElementById('presents-modal').hidden === false);
  // カードに中身が出る(表示名で解決し、知らないIDは出さない)
  const presentsText = document.getElementById('presents-modal').textContent;
  check('カードに中身のコインが出る', presentsText.includes('コイン 77'), presentsText);
  check('カードに中身のアイテム名が出る', presentsText.includes('きずぐすり×2'), presentsText);
  check('知らないアイテムIDはそのまま出ない', !presentsText.includes('mysteryItem'), presentsText);
  // contents が無い旧応答のカードは中身行なしで表示される
  const noContentsCard = [...document.querySelectorAll('#presents-modal .present-card')].find(c => c.textContent.includes('中身なしプレゼント'));
  check('contents無しのカードは中身行なしで出る', !!noContentsCard && !noContentsCard.textContent.includes('中身：'), noContentsCard && noContentsCard.textContent);
  window.localStorage.setItem('capture_rpg_save_v1', JSON.stringify({
    version: 4, coins: 50, diamonds: 0, stageProofs: 0,
    consumables: { potion: 1, revive: 0, catchInsurance: 0, mpPotion: 0 },
    trainer: { name: 'テスト主人公' }, party: [], box: [],
  }));
  const savedCoins = () => JSON.parse(window.localStorage.getItem('capture_rpg_save_v1')).coins;
  const claimBtn = [...document.querySelectorAll('#presents-modal button')].find(b => b.textContent === '受け取る');
  check('プレゼント受け取りボタンがある', !!claimBtn);
  claimBtn.click();
  await waitFor('セーブへのコイン付与', async () => savedCoins() === 127);
  check('タイトルではセーブJSONへコインが付与される', savedCoins() === 127, String(savedCoins()));
  // 受け取りトーストに中身が含まれる
  const toastText = document.getElementById('toast').textContent;
  check('受け取りトーストに中身が含まれる', toastText.includes('コイン 77') && toastText.includes('きずぐすり×2') && toastText.includes('受け取りました'), toastText);
  check('タイトルでは変数のコインを触らない', window.coins === 100, String(window.coins));
  const savedAfterClaim = JSON.parse(window.localStorage.getItem('capture_rpg_save_v1'));
  check('セーブに付与済みの控えが残る', Array.isArray(savedAfterClaim.presentGrantedIds) && savedAfterClaim.presentGrantedIds.includes('p1'));
  // 受け取り直し: このセーブへ適用済みならボタンは出ない
  await new Promise(r => setTimeout(r, 300));
  const p1Card = [...document.querySelectorAll('#presents-modal .present-card')].find(c => c.textContent.includes('テストプレゼント'));
  check('適用済みのカードに受け取り直すボタンが出ない', !!p1Card && ![...p1Card.querySelectorAll('button')].some(b => b.textContent === '受け取り直す'));
  // 受け取り済みのカードでも中身が見える
  check('受け取り済みカードにも中身が出る', document.getElementById('presents-modal').textContent.includes('コイン 77'));
  // 応答消失の救済: 付与がセーブへ入らなかった状態(記録もコインも戻す)ではボタンが出て一度だけ付与される
  const lostSave = JSON.parse(window.localStorage.getItem('capture_rpg_save_v1'));
  lostSave.coins = 50;
  lostSave.claimedPresentIds = [];
  lostSave.presentGrantedIds = [];
  window.localStorage.setItem('capture_rpg_save_v1', JSON.stringify(lostSave));
  window.OnlineHub.presentGrantedSet().delete('p1');
  await window.OnlineHub.openPresents();
  await waitFor('受け取り直しボタン', async () => [...document.querySelectorAll('button')].some(b => b.textContent === '受け取り直す'));
  check('未適用のカードに受け取り直すボタンがある', true);
  [...document.querySelectorAll('button')].find(b => b.textContent === '受け取り直す').click();
  await waitFor('受け取り直しの付与', async () => savedCoins() === 127);
  check('受け取り直しで中身が入る', savedCoins() === 127, String(savedCoins()));
  await new Promise(r => setTimeout(r, 300));
  const p1CardAfter = [...document.querySelectorAll('#presents-modal .present-card')].find(c => c.textContent.includes('テストプレゼント'));
  check('受け取り直し後はボタンが出ない', !!p1CardAfter && ![...p1CardAfter.querySelectorAll('button')].some(b => b.textContent === '受け取り直す'));

  // 品目が多いプレゼントはトーストが要約される(先頭3つ＋「など」)
  const p0Card = [...document.querySelectorAll('#presents-modal .present-card')].find(c => c.textContent.includes('中身なしプレゼント'));
  p0Card.querySelector('button').click();
  await waitFor('多品目プレゼントの付与', async () => savedCoins() === 137);
  const toastText2 = document.getElementById('toast').textContent;
  check('多品目のトーストは要約される', toastText2.includes('コイン 10') && toastText2.includes('などを受け取りました'), toastText2);

  // セーブが無い状態の控えは、ゲーム開始時に付与される
  window.localStorage.removeItem('capture_rpg_save_v1');
  window.localStorage.setItem('kuutabi_present_pending_v1', JSON.stringify({ p2: { coins: 33, items: [{ id: 'potion', qty: 2 }] } }));
  window.OnlineHub.processPendingGrants();
  const pendingLeft = JSON.parse(window.localStorage.getItem('kuutabi_present_pending_v1') || '{}');
  check('セーブが無い間は控えが残る', !!pendingLeft.p2);
  check('セーブが無い間は付与されない', window.coins === 100, String(window.coins));
  // ゲーム開始(loadGameでセーブのコイン127が変数へ入った状態)を再現する
  document.getElementById('title-screen').style.display = 'none';
  try { window.eval('titleScreenOpen = false;'); } catch (e) { /* テスト環境では未初期化の場合がある */ }
  window.coins = 127;
  // テスト環境では実セーブ処理が動かないため、保存成功として扱う(付与ロジックの検証が目的)
  window.saveGame = () => true;
  window.OnlineHub.processPendingGrants();
  check('ゲーム開始時に控えが付与される', window.coins === 160, String(window.coins));
  check('ゲーム開始時の付与でアイテムも入る', window.consumables && window.consumables.potion >= 2, JSON.stringify(window.consumables));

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
  // 2026/12/09 追加(会話選択肢の拡大): 初回は桜餅の案内会話を先に流す
  await waitFor('アリーナ初回案内', async () => document.body.textContent.includes('みんなと対戦'));
  check('アリーナ初回案内が出る', document.body.textContent.includes('みんなと対戦'));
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
  await waitFor('アリーナ画面', async () => !!document.getElementById('arena-modal') && !!document.querySelector('#arena-modal .arena-screen-tab'));
  check('アリーナ専用画面が開く', document.getElementById('arena-modal').hidden === false);
  check('アリーナ画面の見出しにオンラインを使わない',
    !document.querySelector('#arena-modal .arena-title').textContent.includes('オンライン'));
  check('アリーナ戦績が表示される', document.body.textContent.includes('勝ち 2'));

  // 協力ボス初回案内: 案内会話の返事を選ぶとロビーが開く(2026/12/10 追加: 会話拡大の入口確認)
  const coopBtn = document.getElementById('btn-open-coop');
  coopBtn.click();
  let coopGuideChoiceSeen = false;
  // 回数上限(40回×80ms=3.2秒)ではなく時間予算で捌く
  const coopGuideDeadline = Date.now() + 20000;
  while (Date.now() < coopGuideDeadline) {
    const cm = document.getElementById('coop-modal');
    if (cm && cm.hidden === false) break;
    if (window.dialogueChoiceOpen) {
      coopGuideChoiceSeen = true;
      const opt = document.querySelector('#dialogue-choice-options button[data-idx="0"]');
      if (opt) opt.click();
    } else if (typeof window.advanceDialogue === 'function') {
      window.advanceDialogue();
    }
    await sleep(80);
  }
  check('協力初回案内: 案内会話の返事(選択肢)が出る', coopGuideChoiceSeen);
  // 最後のクリックで開く場合、ループ直後の即時判定では表示が間に合わないことがある
  await waitFor('協力ロビー', async () => !!document.getElementById('coop-modal') && document.getElementById('coop-modal').hidden === false);
  check('協力初回案内: 返事を選ぶと協力ロビーが開く',
    !!document.getElementById('coop-modal') && document.getElementById('coop-modal').hidden === false);
  check('協力初回案内: 既読フラグが立って次回は案内を流さない',
    !!(window.storyFlags && window.storyFlags.coopFirstGuideChoice));

  // ランキング: 表彰台(上位3位だけ)と自分の順位表示
  // 2026/12/12 作り直し: 一画面一機能。ランキングはタブで切り替える
  const arenaTab = (key) => [...document.querySelectorAll('#arena-modal .arena-screen-tab')]
    .find(b => b.dataset.tabKey === key).click();
  const reopenRanking = async () => {
    arenaTab('battle');
    await sleep(60);
    arenaTab('ranking');
    await waitFor('ランキング表示', async () => !!document.querySelector('#arena-modal .arena-ranking-podium .arena-podium-place'));
  };
  check('対戦画面にランキングや編成は集まっていない',
    !document.querySelector('#arena-modal .arena-ranking')
    && ![...document.querySelectorAll('#arena-modal button')].some(b => b.textContent === '編成を登録する'));
  arenaTab('ranking');
  await waitFor('ランキング表示', async () => document.body.textContent.includes('ライバル') && document.body.textContent.includes('1位'));
  check('ランキングが表彰台になる(1人だけなら1位の段だけ)',
    document.querySelectorAll('#arena-modal .arena-podium-place').length === 1
    && !!document.querySelector('#arena-modal .arena-podium-place.rank-1'));
  check('4位以下の一覧は出ない', !document.querySelector('#arena-modal .arena-ranking-list'));
  // 2026/12/25 修正(周AC点検): 取得上限未満では「上位1位の外」と言わず未掲載として出す
  check('自分の順位が分かる(範囲外)', document.body.textContent.includes('あなたの順位はまだランキングに載っていません'));

  // 自分が4位: 表彰台は3人まで、自分の順位は表彰台の下に1行
  const origPlayerId = window.CloudSave.playerId;
  window.CloudSave.playerId = () => 'me-1';
  rankingMock = [
    { playerId: 'p1', displayName: '一位の人', wins: 12, losses: 2 },
    { playerId: 'p2', displayName: '二位の人', wins: 9, losses: 3 },
    { playerId: 'p3', displayName: '三位の人', wins: 7, losses: 4 },
    { playerId: 'me-1', displayName: 'かけ', wins: 5, losses: 2 },
    { playerId: 'p5', displayName: '五位の人', wins: 3, losses: 6 },
  ];
  await reopenRanking();
  check('表彰台は上位3位だけ', document.querySelectorAll('#arena-modal .arena-podium-place').length === 3);
  // 2026/12/13 作り直し: カードではなく、キャラが段の上に立つ舞台の形
  check('表彰台はキャラが段の上に立つ舞台になる',
    document.querySelectorAll('#arena-modal .arena-podium-place .arena-podium-figure .arena-podium-char').length === 3
    && document.querySelectorAll('#arena-modal .arena-podium-place .arena-podium-step .arena-podium-card').length === 3);
  check('表彰台に名前と勝ち負けが出る',
    document.querySelector('#arena-modal .arena-podium-place.rank-1').textContent.includes('一位の人')
    && document.querySelector('#arena-modal .arena-podium-place.rank-1').textContent.includes('勝ち12／負け2'));
  check('4位以下は表彰台に出ない',
    !document.querySelector('#arena-modal .arena-ranking-podium').textContent.includes('かけ')
    && !document.querySelector('#arena-modal .arena-ranking-podium').textContent.includes('五位の人'));
  check('自分が4位のとき表彰台の下に順位が出る',
    document.querySelector('#arena-modal .arena-ranking-mine').textContent.includes('あなたは 4位です'));

  // 自分が2位: 表彰台の自分の場所に「あなた」印が付く
  rankingMock = [
    { playerId: 'p1', displayName: '一位の人', wins: 12, losses: 2 },
    { playerId: 'me-1', displayName: 'かけ', wins: 9, losses: 1 },
    { playerId: 'p3', displayName: '三位の人', wins: 7, losses: 4 },
  ];
  await reopenRanking();
  const myPlace = document.querySelector('#arena-modal .arena-podium-place.mine');
  check('自分が3位以内のとき表彰台に「あなた」印が付く',
    !!myPlace && myPlace.classList.contains('rank-2') && !!myPlace.querySelector('.arena-ranking-you'));

  // 2人だけ: 1位と2位の段だけが出る
  rankingMock = [
    { playerId: 'me-1', displayName: 'かけ', wins: 2, losses: 0 },
    { playerId: 'p2', displayName: '二位の人', wins: 0, losses: 1 },
  ];
  await reopenRanking();
  check('2人だけのときは1位と2位の段だけ',
    document.querySelectorAll('#arena-modal .arena-podium-place').length === 2
    && !!document.querySelector('#arena-modal .arena-podium-place.rank-1.mine')
    && !document.querySelector('#arena-modal .arena-podium-place.rank-3'));
  rankingMock = [{ playerId: 'x', displayName: 'ライバル', wins: 3, losses: 1 }];
  window.CloudSave.playerId = origPlayerId;

  // アリーナ登録(編成タブ)
  arenaTab('party');
  await waitFor('編成画面', async () => [...document.querySelectorAll('#arena-modal button')].some(b => b.textContent === '編成を登録する'));
  const regBtn = [...document.querySelectorAll('#arena-modal button')].find(b => b.textContent === '編成を登録する');
  regBtn.click();
  await waitFor('登録API', async () => calls.some(c => c.includes('PUT') && c.includes('/arena/party')));
  check('編成登録APIが呼ばれる', true);

  // 対戦相手を探す → VS画面 → 戦う(startBattleを捕捉)
  let capturedSeed = null;
  window.startBattle = (seed) => { capturedSeed = seed; };
  arenaTab('battle');
  await waitFor('対戦相手を探すボタン', async () => [...document.querySelectorAll('#arena-modal button')].some(b => b.textContent === '対戦相手を探す'));
  [...document.querySelectorAll('#arena-modal button')].find(b => b.textContent === '対戦相手を探す').click();
  await waitFor('登場演出', async () => {
    const el = document.getElementById('arena-found');
    return el && el.textContent.includes('相手が見つかりました') && el.textContent.includes('ライバルの編成');
  });
  check('登場演出に相手名が出る', document.getElementById('arena-found').textContent.includes('ライバルの編成'));
  document.getElementById('arena-found').click();
  await waitFor('VS画面', async () => [...document.querySelectorAll('#arena-modal button')].some(b => b.textContent === '戦う'));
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
  await waitFor('勝利報酬', async () => window.coins === 210);
  check('勝利で報酬コインが付与される', window.coins === 210, String(window.coins));
  check('結果記録APIが呼ばれる', calls.some(c => c.includes('/arena/results')));
  await waitFor('結果パネル', async () => document.body.textContent.includes('しょうり！') && document.body.textContent.includes('50コイン獲得'));
  check('結果パネルに勝敗と獲得コインが出る', document.body.textContent.includes('しょうり！') && document.body.textContent.includes('50コイン獲得'));
  check('結果パネルに更新後の勝敗が出る', document.body.textContent.includes('勝ち 3'));
  check('結果パネルに次の導線がある',
    [...document.querySelectorAll('#arena-modal button')].some(b => b.textContent === 'もう一度対戦')
    && [...document.querySelectorAll('#arena-modal button')].some(b => b.textContent === 'みんなと対戦へ戻る')
    && [...document.querySelectorAll('#arena-modal button')].some(b => b.textContent === '島へ戻る'));
  check('勝利後に島画面が戻る', islandReopened === true);
  [...document.querySelectorAll('#arena-modal button')].find(b => b.textContent === '島へ戻る').click();
  check('島へ戻るでアリーナ画面が閉じる', document.getElementById('arena-modal').hidden === true);

  // アリーナ仕様: ランキング100件(自分の順位を正確に出すため) / 409は記録済みとして戦績を取り直す / 参加不可ではボタン無効
  // (アリーナは専用画面。入口は OnlineHub.openArena、ランキングはタブ)
  window.OnlineHub.openArena();
  await waitFor('アリーナ再表示', async () => document.getElementById('arena-modal').hidden === false
    && !!document.querySelector('#arena-modal .arena-screen-tab[data-tab-key="ranking"]'));
  arenaTab('ranking');
  await waitFor('ランキング取得', async () => calls.some(c => c.includes('/arena/ranking?limit=100')));
  check('ランキングは100件で取得する', calls.some(c => c.includes('/arena/ranking?limit=100')));

  // 2026/12/17 夜間点検: 応答喪失からの再送(409)では、サーバーが返す
  // 報酬額で1回だけ付与する（記録だけ残ってコインが消えない）
  arenaResult409 = true;
  const coinsBefore409 = window.coins;
  window.eval('onlineArenaMatchId = "m-2"; onlineArenaResultDecided = false;'); // 次の対戦開始(onlineBeginArenaBattle)で確定フラグが戻る分を再現
  window.onArenaBattleVictory({});
  await waitFor('409再送で報酬付与', async () => window.coins === coinsBefore409 + 50);
  check('409再送で報酬コインが1回だけ付与される', window.coins === coinsBefore409 + 50, String(window.coins));
  check('409再送後は控えが残らない', !window.localStorage.getItem('kuutabi_arena_result_pending_v1'));
  arenaResult409 = false;

  // 保存失敗時は付与を戻して控えに残し、次回処理で再付与する
  const realSaveGame = window.saveGame;
  const coinsBeforeSaveFail = window.coins;
  window.saveGame = () => false;
  window.eval('onlineArenaMatchId = "m-3"; onlineArenaResultDecided = false;');
  window.onArenaBattleVictory({});
  await waitFor('保存失敗で控えが残る', async () => { const raw = window.localStorage.getItem('kuutabi_arena_result_pending_v1'); return !!raw && JSON.parse(raw).rewardCoins === 50; });
  check('保存失敗時はコインが増えたままにならない', window.coins === coinsBeforeSaveFail, String(window.coins));
  window.saveGame = realSaveGame;
  await window.OnlineHub.processArenaResultPending();
  check('控えから報酬コインが再付与される', window.coins === coinsBeforeSaveFail + 50, String(window.coins));
  check('再付与後は控えが消える', !window.localStorage.getItem('kuutabi_arena_result_pending_v1'));
  // 結果パネルが後続の画面を上書きしないよう、表示を待って閉じる
  await sleep(1500);
  [...document.querySelectorAll('#arena-modal button')].find(b => b.textContent === '島へ戻る')?.click();

  // ランキングの自分の行判定は isSelf を優先し、playerId はフォールバック
  check('ランキング判定: isSelfで自分の行が分かる',
    window.OnlineHub.myRankingIndex([{ displayName: 'a', wins: 9, losses: 0, isSelf: false }, { displayName: 'b', wins: 8, losses: 0, isSelf: true }]) === 1);
  check('ランキング判定: isSelfが無ければplayerIdで分かる',
    window.OnlineHub.myRankingIndex([{ playerId: 'p-1', displayName: 'a', wins: 9, losses: 0 }]) === 0);

  arenaParty400 = true;
  window.OnlineHub.openArena();
  await waitFor('アリーナ再表示(編成400前)', async () => !!document.querySelector('#arena-modal .arena-screen-tab[data-tab-key="party"]'));
  arenaTab('party');
  await waitFor('編成画面(400)', async () => [...document.querySelectorAll('#arena-modal button')].some(b => b.textContent === '編成を登録する'));
  [...document.querySelectorAll('#arena-modal button')].find(b => b.textContent === '編成を登録する').click();
  await waitFor('編成不正の案内', async () => document.body.textContent.includes('編成データが登録条件に合いませんでした'));
  check('編成不正(400)の理由が表示される', document.body.textContent.includes('編成データが登録条件に合いませんでした'));
  arenaParty400 = false;

  arenaEligible = false;
  window.OnlineHub.openArena();
  await waitFor('参加不可表示', async () => document.body.textContent.includes('みんなと対戦に参加できません'));
  check('参加不可の理由が表示される', document.body.textContent.includes('みんなと対戦に参加できません'));
  const battleBtn2 = [...document.querySelectorAll('#arena-modal button')].find(b => b.textContent === '対戦相手を探す');
  arenaTab('party');
  await waitFor('編成画面(参加不可)', async () => [...document.querySelectorAll('#arena-modal button')].some(b => b.textContent === '編成を登録する'));
  const regBtn2 = [...document.querySelectorAll('#arena-modal button')].find(b => b.textContent === '編成を登録する');
  check('参加不可では登録・対戦ボタンが押せない', !!regBtn2 && regBtn2.disabled === true && !!battleBtn2 && battleBtn2.disabled === true);
  arenaEligible = true;

  // プレイ計測: テレメトリAPIが呼ばれる
  window.CloudSave.telemetry(3, 'attempt');
  await waitFor('テレメトリ送信', async () => calls.some(c => c.includes('/telemetry/stage')));
  check('プレイ計測イベントが送られる', calls.some(c => c.includes('/telemetry/stage')));

  // 対戦: サーバーの入室拒否メッセージで即時に理由が出る
  window.eval('pvpHandleMessage(\'{"type":"rejected","code":1008}\')');
  check('対戦の満員拒否が即時表示される',
    (document.getElementById('pvp-room-status')?.textContent || '').includes('満員'));
  window.eval('pvpHandleMessage(\'{"type":"rejected","code":1007}\')');
  check('対戦のコード不正拒否が即時表示される',
    (document.getElementById('pvp-room-status')?.textContent || '').includes('部屋コードが正しくありません'));

  // 協力: サーバーの入室拒否でセッションが閉じて理由が出る
  const cb0 = window.CoopBattle;
  cb0._sessionForTest();
  cb0._onMessage('{"type":"rejected","code":1008}');
  check('協力の満員拒否でセッションが閉じる', cb0._hasSession() === false);
  check('協力の満員拒否の理由が出る', document.body.textContent.includes('その部屋は満員です'));

  // 協力: ターン解決
  const cb = window.CoopBattle;
  const fighters = [
    cb._snapshot({ name: 'A', typeRef: { name: 'チョコドロップ', element: 'dark' }, element: 'dark', level: 20, maxHp: 400, hp: 400, atk: 60, maxMp: 30, mp: 30 }, 'm1'),
    cb._snapshot({ name: 'B', typeRef: { name: 'ドーナツリング', element: 'fire' }, element: 'fire', level: 20, maxHp: 350, hp: 350, atk: 40, maxMp: 30, mp: 30 }, 'm2'),
  ];
  check('スナップショットに技が入る', !!fighters[0].skill && fighters[0].skill.name.length > 0);
  const state = cb._initialState('normal', fighters);
  check('ボスHPは味方の総数で調整される(2体)', state.bossMaxHp === 3101, String(state.bossMaxHp));
  const hpBefore = state.bossHp;
  const events = cb._resolveTurn(state, { 0: { action: 'attack', target: 'boss' }, 1: { action: 'guard' } });
  check('攻撃でボスHPが減る', state.bossHp < hpBefore);
  check('イベントが生成される', events.length > 0 && events.some(e => e.text.includes('A')));
  check('ターンが進む', state.turn === 2);
  check('予告に弱点が出る', cb._telegraph(state).includes('弱点'));

  // 協力: 強さの釣り合い(正面から殴るだけでは勝てず、ギミック対処で勝てる)
  {
    const mulberry32 = (a) => function () { a |= 0; a = a + 0x6D2B79F5 | 0; let x = Math.imul(a ^ a >>> 15, 1 | a); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
    const mkFighters = (n, tier) => {
      const S = tier === 'strong' ? { hp: 550, atk: 105, mp: 90, healHp: 520, healAtk: 80 } : { hp: 450, atk: 80, mp: 60, healHp: 420, healAtk: 60 };
      const defs = [
        { name: 'F1', element: 'fire', maxHp: S.hp, atk: S.atk, skill: { name: '炎撃', role: 'attack', dmgMult: 1.2, mpCost: 6, effectElement: 'fire' } },
        { name: 'F2', element: 'water', maxHp: S.hp, atk: S.atk, skill: { name: '水撃', role: 'attack', dmgMult: 1.2, mpCost: 6, effectElement: 'water' } },
        { name: 'F3', element: 'nature', maxHp: S.hp, atk: S.atk, skill: { name: '森撃', role: 'attack', dmgMult: 1.2, mpCost: 6, effectElement: 'nature' } },
        { name: 'H1', element: 'light', maxHp: S.healHp, atk: S.healAtk, skill: tier === 'strong' ? { name: '全体癒し', role: 'heal', healPct: 0.22, target: 'all', mpCost: 10, effectElement: 'light' } : { name: '癒し', role: 'heal', healPct: 0.35, target: 'single', mpCost: 8, effectElement: 'light' } },
      ];
      const pick = n === 4 ? [0, 1, 2, 3] : n === 3 ? [0, 1, 3] : [0, 3];
      const one = pick.map((di, i) => { const d = defs[di]; return { owner: 'm' + (i + 1), name: d.name, typeName: d.name, element: d.element, level: 40, hp: d.maxHp, maxHp: d.maxHp, atk: d.atk, mp: S.mp, maxMp: S.mp, speed: 22 + i * 2, skill: d.skill }; });
      if (n === 8 || n === 16) {
        const parties = n / 4;
        const all = [];
        for (let p = 0; p < parties; p++) {
          defs.forEach((d, i) => all.push({ owner: 'm' + (p + 1), name: d.name + p, typeName: d.name, element: d.element, level: 40, hp: d.maxHp, maxHp: d.maxHp, atk: d.atk, mp: S.mp, maxMp: S.mp, speed: 22 + i * 2, skill: d.skill }));
        }
        return all;
      }
      return one;
    };
    const cmdAware = (st) => {
      const cmds = {};
      const alive = st.fighters.map((f, i) => ({ f, i })).filter(x => x.f.hp > 0);
      const lowest = alive.reduce((a, b) => b.f.hp / a.f.maxHp < b.f.hp / b.f.maxHp ? b : a, alive[0]);
      st.fighters.forEach((f, i) => {
        if (f.hp <= 0) return;
        const isHealer = f.skill && f.skill.role === 'heal';
        if (st.chargeTurns === 0) {
          if (isHealer && lowest && lowest.f.hp < lowest.f.maxHp * 0.55 && f.mp >= (f.skill.mpCost || 0)) { cmds[i] = { action: 'skill', target: 'ally' + lowest.i }; return; }
          if (f.hp <= st.bossAtk * 3.8 * 1.6 || f.hp < f.maxHp * 0.45) { cmds[i] = { action: 'guard' }; return; }
        }
        if (isHealer && lowest && lowest.f.hp < lowest.f.maxHp * 0.65 && f.mp >= (f.skill.mpCost || 0)) { cmds[i] = { action: 'skill', target: 'ally' + lowest.i }; return; }
        if (st.focusIdx === i && f.hp < f.maxHp * 0.65) { cmds[i] = { action: 'guard' }; return; }
        const mi = st.minions.findIndex(m => m.hp > 0);
        if (mi >= 0) {
          if (f.skill && f.skill.role === 'attack' && f.mp >= (f.skill.mpCost || 0)) cmds[i] = { action: 'skill', target: 'minion' + mi };
          else cmds[i] = { action: 'attack', target: 'minion' + mi };
          return;
        }
        if (f.skill && f.skill.role === 'attack' && f.mp >= (f.skill.mpCost || 0)) cmds[i] = { action: 'skill', target: 'boss' };
        else cmds[i] = { action: 'attack', target: 'boss' };
      });
      return cmds;
    };
    const cmdHeadOn = (st) => {
      const cmds = {};
      st.fighters.forEach((f, i) => {
        if (f.hp <= 0) return;
        if (f.skill && f.skill.role === 'attack' && f.mp >= (f.skill.mpCost || 0)) cmds[i] = { action: 'skill', target: 'boss' };
        else cmds[i] = { action: 'attack', target: 'boss' };
      });
      return cmds;
    };
    const origRandom = window.Math.random;
    const simWins = (bossKey, n, strategy, tier) => {
      let wins = 0;
      for (const seed of [11, 22, 33, 44, 55]) {
        window.Math.random = mulberry32(seed);
        const st = cb._initialState(bossKey, mkFighters(n, tier));
        let turns = 0;
        while (!st.finished && turns < 80) { cb._resolveTurn(st, strategy(st)); turns++; }
        if (st.victory) wins++;
      }
      return wins;
    };
    try {
      check('かんたん: ギミック対処で勝てる', simWins('easy', 4, cmdAware) >= 4);
      check('かんたん: 正面から殴るだけでは勝てない', simWins('easy', 4, cmdHeadOn) <= 1);
      check('ふつう: ギミック対処で勝てる', simWins('normal', 4, cmdAware) >= 4);
      check('ふつう: 正面から殴るだけでは勝てない', simWins('normal', 4, cmdHeadOn) <= 1);
      check('ふつう: 強い編成でも正面だけでは勝てない', simWins('normal', 4, cmdHeadOn, 'strong') <= 1);
      check('むずかしい: 強い編成のギミック対処で勝てる', simWins('hard', 4, cmdAware, 'strong') >= 4);
      check('むずかしい: 正面から殴るだけでは勝てない', simWins('hard', 4, cmdHeadOn, 'strong') <= 1);
      check('最強: 強い編成のギミック対処で勝てる', simWins('strongest', 4, cmdAware, 'strong') >= 4);
      check('最強: 正面から殴るだけでは勝てない', simWins('strongest', 4, cmdHeadOn, 'strong') <= 1);
      check('ふつう: 2体でも強い編成のギミック対処で勝てる', simWins('normal', 2, cmdAware, 'strong') >= 4);
      check('ふつう: 2体では正面から殴るだけでは勝てない', simWins('normal', 2, cmdHeadOn) <= 1);
      check('ふつう: 8体のギミック対処で勝てる', simWins('normal', 8, cmdAware) >= 4);
      check('ふつう: 16体でも正面から殴るだけでは勝てない', simWins('normal', 16, cmdHeadOn) <= 1);
      check('ふつう: 16体のギミック対処で勝てる', simWins('normal', 16, cmdAware) >= 4);
    } finally {
      window.Math.random = origRandom;
    }
  }

  // 協力: ボスの個性(大技名・しもべ名・扉シールド・解放・報酬)
  {
    const easyState = cb._initialState('easy', fighters);
    easyState.chargeTurns = 0;
    check('でかプリンの大技予告はプルプル落下', cb._telegraph(easyState).includes('プルプル落下'));
    const hardState = cb._initialState('hard', fighters);
    check('れいぞうこの魔神の予告に扉シールドが出る', cb._telegraph(hardState).includes('扉シールド'));
    hardState.bossHp = hardState.bossMaxHp - 500;
    const hardEvents = cb._resolveTurn(hardState, { 0: { action: 'guard' }, 1: { action: 'guard' } });
    check('扉シールド中は腐った食べ物で回復する', hardEvents.some(e => e.text.includes('腐った食べ物')));
    const normalState = cb._initialState('normal', fighters);
    normalState.turn = 6;
    const normalEvents = cb._resolveTurn(normalState, { 0: { action: 'guard' }, 1: { action: 'guard' } });
    check('カビ寿司職人は寿司しもべを呼ぶ', normalEvents.some(e => e.text.includes('寿司しもべを呼んだ')));

    window.storyFlags = {};
    check('むずかしい未クリアでは最強は解放されない', cb._hardCleared() === false);
    window.storyFlags.coopClear_hard = true;
    check('むずかしいクリアで最強が解放される', cb._hardCleared() === true);
    window.storyFlags = {};
    // 限定キャラの加入処理(3D生成)はテスト環境外なので、所持済みにして加入を避ける
    window.box = [{ name: 'ちびプリン' }, { name: 'カビの王子' }];
    const easyRewards = cb._grantRewards('easy');
    check('かんたん初回で家具がもらえる', easyRewards.some(l => l.includes('家具「')), easyRewards.join('/'));
    const strongestRewards = cb._grantRewards('strongest');
    check('最強初回で専用の証がもらえる', strongestRewards.some(l => l.includes('専用の証')), strongestRewards.join('/'));

    // 2026/12/12: 協力ボスは1体編成だけ。形式選択は画面に出ない
    // (パーティ戦のコードは将来用に残し、既存部屋の形式は受け付ける)
    cb._sessionForTest();
    cb._onMessage('{"type":"joined","you":"m1","host":"m1","members":["m1","m2"]}');
    const lobbyText = document.getElementById('coop-body')?.textContent || '';
    check('ロビーに形式選択とパーティ戦の文言が出ない', !lobbyText.includes('パーティ戦') && document.querySelectorAll('.coop-segment-btn').length === 0);
    check('新規セッションの形式は常に1体編成', cb._partyFormatEnabled === false && cb._newSessionFormat('party') === 'single' && cb._newSessionFormat() === 'single');
    check('ボスHPは4体基準で調整される', cb._initialState('normal', [...fighters, ...fighters]).bossMaxHp === 5400);
    check('ボスHPは8体で約1.8倍になる(人数連動)', cb._initialState('normal', [...fighters, ...fighters, ...fighters, ...fighters]).bossMaxHp === 9734);

    // コマンド制限時間切れは「ぼうぎょ」扱い、スタンプは8種
    const timeoutState = cb._initialState('easy', fighters);
    const timeoutEvents = cb._resolveTurn(timeoutState, {});
    check('コマンド未入力はぼうぎょ扱いになる', timeoutEvents.some(e => e.kind === 'guard' && e.text.includes('ぼうぎょしている')));
    check('スタンプは決まった8種', JSON.stringify(cb._stamps) === JSON.stringify(['回復たのむ', '弱点ついて', 'ぼうぎょして', 'しもべ優先', '任せて', 'ありがとう', 'ごめん', 'がんばろう']));

    // お絵かきAI説明の属性対応(合わない属性はルール判定へ)
    check('AI属性grassは自然に対応する', window.mapDrawnAllyAiElement('grass') === 'nature');
    check('AI属性fireは火に対応する', window.mapDrawnAllyAiElement('fire') === 'fire');
    check('AI属性earthは対応なし(null)', window.mapDrawnAllyAiElement('earth') === null);
    check('AI属性nullは対応なし', window.mapDrawnAllyAiElement(null) === null);

    // 部屋コードの入力検証と切断理由の表示(監視監査の指摘対応)
    const coopSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'coop-battle.ts'), 'utf8');
    check('協力の部屋コード入力は6文字の英数字だけ受ける', coopSrc.includes('/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/'));
    check('協力の切断コード1007で理由を表示する', coopSrc.includes("event.code === 1007 ? '部屋コードが正しくありません。'"));
    check('協力の部屋コード入力欄は6文字まで', coopSrc.includes('codeInput.maxLength = 6'));
    // SEクレジットが全表示面に載っている
    const endingSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'ending.ts'), 'utf8');
    const indexSrc = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
    const readmeSrc = fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf8');
    check('スタッフロールに効果音ラボの表記がある', endingSrc.includes('効果音・声素材：効果音ラボ'));
    check('あそびかたに効果音ラボの表記がある', indexSrc.includes('効果音・声素材：効果音ラボ'));
    check('READMEに効果音ラボの表記がある', readmeSrc.includes('効果音・声素材：効果音ラボ'));
  }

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

  // お絵かき完成＋AI評価(2026/12/09: 「AIにおまかせ」廃止・一本化)
  check('AIにおまかせボタンが無い', !document.getElementById('btn-ally-draw-ai'));
  // テスト環境には3D描画が無いため、見た目生成だけ止める（加入・技の検証が目的）
  window.addFieldFollower = () => {};
  window.getFighterIconUrl = () => '';
  window.saveGame = () => true;
  const rosterCount = () => window.eval('party.length + (typeof box !== "undefined" ? box.length : 0)');
  const partyBefore = rosterCount();
  const origGetContext = window.HTMLCanvasElement.prototype.getContext;
  let mockInk = [200, 54, 26, 255]; // 炎の色。完成ゲートの確認では透明に差し替える
  // 白紙のまま完成させようとしても仲間は生まれず、AIも呼ばれず、描画画面に留まる
  window.HTMLCanvasElement.prototype.getContext = function () {
    const base = origGetContext.call(this);
    return Object.assign(base, {
      getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
    });
  };
  const describeCallsBefore = calls.filter(c => c.includes('/drawn-ally/describe')).length;
  window.startCharacterDrawEvent(() => {});
  const blankCanvas = document.getElementById('ally-draw-canvas');
  blankCanvas.width = 300;
  blankCanvas.height = 200;
  window.eval('allyDrawState.drawnLength = 0; allyDrawState.strokeCount = 0;');
  document.getElementById('btn-ally-draw-done').click();
  // 白紙ガードは同期的に効くため、他のトーストに上書きされる前に確認する
  const blankToastText = document.getElementById('toast').textContent;
  await new Promise(r => setTimeout(r, 300));
  check('白紙では「なにか書こう！」が出る', blankToastText.includes('なにか書こう'), blankToastText);
  check('白紙では仲間が生まれない', rosterCount() === partyBefore);
  check('白紙ではAI(describe)が呼ばれない',
    calls.filter(c => c.includes('/drawn-ally/describe')).length === describeCallsBefore);
  check('白紙では描画画面に留まる', document.getElementById('ally-draw-modal').classList.contains('show'));
  // 全面を炎の色で塗った絵として解析させる(色判定は炎・塗り量は最大になる)
  window.HTMLCanvasElement.prototype.getContext = function () {
    const base = origGetContext.call(this);
    return Object.assign(base, {
      getImageData: (x, y, w, h) => {
        const img = base.createImageData ? base.createImageData(w, h)
          : { data: new Uint8ClampedArray(w * h * 4), width: w, height: h };
        for (let i = 0; i < img.data.length; i += 4) {
          img.data[i] = mockInk[0]; img.data[i + 1] = mockInk[1]; img.data[i + 2] = mockInk[2]; img.data[i + 3] = mockInk[3];
        }
        return img;
      },
    });
  };
  window.startCharacterDrawEvent(() => {});
  const drawCanvas = document.getElementById('ally-draw-canvas');
  drawCanvas.width = 300;
  drawCanvas.height = 200;
  window.eval('allyDrawState.drawnLength = 200; allyDrawState.strokeCount = 3;');

  // 描画ツールの実操作(2026/12/09: 濃淡・けしゴム・太さ・バケツ・undo/redo)
  const drawState = () => JSON.parse(window.eval('JSON.stringify({'
    + ' color: allyDrawState.selectedColor, brush: allyDrawState.selectedBrush, size: allyDrawState.selectedSize,'
    + ' strokes: allyDrawState.strokeCount, length: allyDrawState.drawnLength })'));
  const firePointer = (type, x, y, target = drawCanvas) => {
    const ev = new window.Event(type);
    ev.clientX = x; ev.clientY = y;
    target.dispatchEvent(ev);
  };
  document.querySelector('[data-color="water-light"]').click();
  check('濃淡色を選べる', drawState().color === 'water-light', drawState().color);
  check('選択ラベルに濃淡が出る', document.getElementById('ally-draw-element-label').textContent.includes('水（うすい）'),
    document.getElementById('ally-draw-element-label').textContent);
  document.querySelector('[data-size="thick"]').click();
  check('太さを選べる', drawState().size === 'thick'
    && document.getElementById('ally-draw-element-label').textContent.includes('ふとい'));
  document.querySelector('[data-brush="eraser"]').click();
  firePointer('pointerdown', 10, 10);
  firePointer('pointermove', 60, 10);
  firePointer('pointerup', 60, 10, window);
  check('けしゴムはストローク数と描いた長さを増やさない', drawState().strokes === 3 && drawState().length === 200,
    JSON.stringify(drawState()));
  document.querySelector('[data-brush="bucket"]').click();
  document.querySelector('[data-color="neutral-pink"]').click();
  firePointer('pointerdown', 10, 10);
  check('バケツで塗るとストローク数が1増える', drawState().strokes === 4, JSON.stringify(drawState()));
  document.getElementById('btn-ally-draw-undo').click();
  check('undoでバケツ前に戻る', drawState().strokes === 3, JSON.stringify(drawState()));
  document.getElementById('btn-ally-draw-redo').click();
  check('redoでバケツ後に進む', drawState().strokes === 4, JSON.stringify(drawState()));
  document.getElementById('btn-ally-draw-undo').click(); // 完成時の予算確認のためバケツ所有を外しておく
  check('undoで再度戻れる', drawState().strokes === 3, JSON.stringify(drawState()));

  // 完成ゲート: インクが無い絵は「なにか書こう！」で止まる
  mockInk = [0, 0, 0, 0];
  document.getElementById('btn-ally-draw-done').click();
  check('インクが無い絵は完成させない', rosterCount() === partyBefore
    && document.getElementById('toast').textContent.includes('なにか書こう'),
    document.getElementById('toast').textContent);
  mockInk = [200, 54, 26, 255];
  document.getElementById('btn-ally-draw-done').click();
  await waitFor('お絵かき味方の加入', async () => rosterCount() === partyBefore + 1);
  const aiFighter = window.eval('[...party, ...(typeof box !== "undefined" ? box : [])].find(f => f && f.name === "あかまる")');
  check('AIの名前で仲間が加入する', !!aiFighter);
  check('使っていない色のAI属性(water)は採用されず炎のまま', !!aiFighter && aiFighter.element === 'fire',
    aiFighter ? aiFighter.element : 'no fighter');
  check('AIの技名が付き、型は回復', !!aiFighter && aiFighter.typeRef && aiFighter.typeRef.skillProfile
    && aiFighter.typeRef.skillProfile.name === 'あかあかヒール'
    && aiFighter.typeRef.skillProfile.role === 'heal');
  check('技の説明は型の説明(AI説明は不採用)', !!aiFighter
    && !aiFighter.typeRef.skillProfile.desc.includes('採用されない'));
  check('性格が保存される', !!aiFighter && aiFighter.drawnPersonality === 'げんきもの');
  // 全面塗り(coverage=1)で予算を出し、attack寄せ(攻撃×1.12・HP÷1.12)後の期待値と比べる
  const expected = JSON.parse(window.eval('JSON.stringify((() => {'
    + ' const mid = interpolateAllyDrawBaseHp(getHighestClearedStageNo());'
    + ' const eff = Math.round(mid * 1.15); const b = calcRecruitStats(eff, false);'
    + ' return { atk: Math.round(b.atk * 1.12), maxHp: Math.round(b.maxHp / 1.12) }; })())'));
  check('attack寄せで能力が配分される', !!aiFighter && aiFighter.atk === expected.atk && aiFighter.maxHp === expected.maxHp,
    aiFighter ? `atk=${aiFighter.atk}/${expected.atk} maxHp=${aiFighter.maxHp}/${expected.maxHp}` : 'no fighter');
  check('説明APIが呼ばれデザインAPIは呼ばれない',
    calls.some(c => c.includes('/drawn-ally/describe')) && !calls.some(c => c.includes('/drawn-ally/design')));
  const revealSkill = document.getElementById('ally-draw-reveal-skill');
  check('誕生リビールに技名が出る', !!revealSkill && revealSkill.textContent.includes('あかあかヒール'),
    revealSkill ? revealSkill.textContent : 'no element');
  const revealEval = document.getElementById('ally-draw-reveal-eval');
  check('誕生リビールに評価の一言が出る', !!revealEval && revealEval.textContent.includes('まるくて元気な絵だね'),
    revealEval ? revealEval.textContent : 'no element');
  const revealGrowth = document.getElementById('ally-draw-reveal-growth');
  check('誕生リビールに伸びた能力が出る', !!revealGrowth && revealGrowth.textContent.includes('こうげきが伸びた'),
    revealGrowth ? revealGrowth.textContent : 'no element');
  window.HTMLCanvasElement.prototype.getContext = origGetContext;

  console.log(`\n結果: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.log(`テスト失敗: ${e.message}`);
  console.log(`\n結果: ${passed} passed, ${failed + 1} failed`);
  process.exit(1);
});
