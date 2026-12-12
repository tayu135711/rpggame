// 協力ボスロビー作り直し(B)のテスト: ボスカード描画・未解放表示・コード検証の再利用・開始ボタンの準備状態・コピー・ロビー再描画
// 協力ボス戦を通常戦闘画面で戦う統合(A)のテスト:
// スナップショット拡張・意図キャプチャ→解決→再生でHPが権威stateと一致すること・
// 実パーティを汚さないこと・部屋コード6文字化/検証(H-1/H-2協力側)・容量ガード(H-3)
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
const q = (sel) => document.querySelector(sel);
const qa = (sel) => Array.from(document.querySelectorAll(sel));
const click = (el) => { if (el) el.dispatchEvent(new window.MouseEvent('click', { bubbles: true })); };
// 2026/12/12 作り直し: 一画面一機能のタブ/画面を切り替える
const coopTab = (key) => click(qa('.coop-screen-tab').find((b) => b.dataset.tabKey === key));

(async () => {
  check('スクリプト読み込みエラーなし', loadErrors.length === 0, loadErrors.join(' / '));
  const cb = window.CoopBattle;
  check('CoopBattleが公開されている', !!cb);

  // ---- テスト用モック(クラウドセーブ準備済み・パーティ2体) ----
  window.CloudSave = { isReady: () => true, apiBase: () => 'https://example.invalid' };
  ev('window.storyFlags = {}');
  const fakeFighters = [
    {
      name: '主人公', isTrainer: true, appearance: 'cap', gender: 'girl', form: 'slime', formColor: 0, skin: 'c',
      element: 'light', level: 20, hp: 380, maxHp: 400, atk: 60, mp: 25, maxMp: 30,
      equips: { '頭': null, '服': null, '足': null },
    },
    {
      name: 'チョコ', element: 'dark', level: 18, hp: 300, maxHp: 350, atk: 45, mp: 20, maxMp: 28,
      equips: { '頭': null, '服': null, '足': null },
      typeRef: {
        name: 'チョコドロップ', element: 'dark',
        build: () => new window.THREE.Group(),
        skillProfile: { role: 'attack', name: 'チョコスラッシュ', dmgMult: 1.3, mpCost: 8, effectElement: 'dark', motion: 'slash', desc: 'テスト技' },
      },
    },
  ];
  window.getPlayerFighters = () => fakeFighters;
  window.TRAINER = fakeFighters[0];

  // ステージ5ゲート(F): 協力ボスはステージ5解放後が前提
  window.STAGES.find(s => s.no === 5).unlocked = true;

  // ---- 入口画面 ----
  cb.openLobby();
  check('ロビーモーダルが開く', !!q('#coop-modal') && q('#coop-modal').hidden === false);
  check('見出しは「協力ボスバトル」', q('.coop-lobby-title') && q('.coop-lobby-title').textContent === '協力ボスバトル');
  check('見出しに「オンライン」を使わない', qa('#coop-body h2').every((h) => !h.textContent.includes('オンライン')));

  const bossCards = qa('.coop-boss-card');
  check('ボスカードが4枚ある', bossCards.length === 4, String(bossCards.length));
  check('各カードに3Dプレビューcanvasがある', bossCards.every((c) => !!c.querySelector('canvas.coop-boss-canvas')));
  check('各カードに名前と属性チップがある', bossCards.every((c) => c.querySelector('.coop-boss-name') && c.querySelector('.coop-element-chip')));
  check('各カードに難易度星と報酬コインがある', bossCards.every((c) => /★/.test(c.querySelector('.coop-boss-stars').textContent) && /コイン \d+/.test(c.querySelector('.coop-boss-reward').textContent)));
  check('ギミックチップ数が定義と一致する', bossCards.every((c, i) => c.querySelectorAll('.coop-gimmick-chip').length === cb._bosses[i].gimmicks.length));
  check('ギミックチップにアイコンと説明がある', bossCards.every((c) => Array.from(c.querySelectorAll('.coop-gimmick-chip')).every((chip) => chip.querySelector('svg') && chip.textContent.trim().length > 0)));
  check('難易度の星が段階表示になっている',
    bossCards[0].querySelector('.coop-boss-stars').textContent.startsWith('★☆')
    && bossCards[3].querySelector('.coop-boss-stars').textContent === '★★★★');

  // 未解放(カビの皇帝)
  const emperor = bossCards[3];
  check('カビの皇帝は未解放表示', emperor.classList.contains('locked') && emperor.querySelector('.coop-boss-lock').textContent.includes('むずかしいクリアで解放'));
  click(emperor);
  check('未解放カードを押しても選択は変わらない', qa('.coop-boss-card')[0].classList.contains('selected'));
  click(qa('.coop-boss-card')[1]);
  check('ボスカードで選択が切り替わる', qa('.coop-boss-card')[1].classList.contains('selected') && !qa('.coop-boss-card')[0].classList.contains('selected'));

  // ---- 一画面一機能: ボス選択画面に遊び方カードは集まっていない ----
  check('ボス選択画面に遊び方カードはない', qa('.coop-entry-card').length === 0 && !!q('.coop-entry-next-btn'));
  click(q('.coop-entry-next-btn'));
  check('遊び方画面に3カードと選んだボスの要約がある', qa('.coop-entry-card').length === 3
    && q('.coop-entry-boss-summary-name').textContent.includes('カビ寿司職人'));
  check('遊び方画面にボスカードはない', qa('.coop-boss-card').length === 0);

  // ---- 部屋コード手入力(H-2再利用) ----
  const codeInput = q('.coop-code-input');
  check('コード入力欄がある', !!codeInput);
  codeInput.value = 'abio23';
  codeInput.dispatchEvent(new window.Event('input', { bubbles: true }));
  check('入力時に大文字化＋文字種フィルタが効く', codeInput.value === 'AB23', codeInput.value);
  codeInput.value = 'AB2';
  codeInput.dispatchEvent(new window.Event('input', { bubbles: true }));
  click(qa('.coop-entry-btn').find((b) => b.textContent === '参加する'));
  const codeError = q('.coop-code-error');
  check('不正コードは送信前に理由が表示される', codeError && codeError.hidden === false && codeError.textContent.includes('6文字'), codeError && codeError.textContent);
  check('不正コードでは部屋に入らない', cb._session() === null);
  check('コード検証はcoopValidateRoomCodeを再利用している', cb._validateCode('AB2').ok === false && cb._validateCode('ABC234').ok === true);

  // ---- 1人で挑戦(入口で選んだボスを引き継ぐ) ----
  click(q('.coop-solo-btn'));
  const s1 = cb._session();
  check('1人挑戦でセッションが始まる', !!s1 && s1.solo === true);
  check('入口で選んだボスが引き継がれる', s1.difficulty === 'normal', s1.difficulty);
  check('部屋コード欄の代わりに1人挑戦表示', q('.coop-room-label').textContent === '1人で挑戦');
  check('形式選択は画面に出ない(1体編成だけ)', qa('.coop-segment-btn').length === 0 && !document.getElementById('coop-body').textContent.includes('パーティ戦'));
  check('1人挑戦は1体編成で始まる', s1.format === 'single' && cb._partyFormatEnabled === false && cb._newSessionFormat('party') === 'single');
  check('ロビーは参加キャラ画面から始まる', !!q('.coop-screen-tab.active') && q('.coop-screen-tab.active').dataset.tabKey === 'pick');
  coopTab('members');
  const memberRows = qa('.coop-member-row');
  check('メンバー一覧に自分が準備OKで出る', memberRows.length === 1 && memberRows[0].querySelector('.coop-ready-badge').textContent === '準備OK');
  check('メンバーにアイコンが出る', !!memberRows[0].querySelector('img.coop-member-icon, .coop-member-icon-empty'));
  coopTab('pick');
  const fighterCards = qa('.coop-fighter-card');
  check('参加キャラカードが2枚ある', fighterCards.length === 2, String(fighterCards.length));
  check('参加キャラカードにLv・HP/MP・技名がある', fighterCards.every((c) => /Lv\d+/.test(c.querySelector('.coop-fighter-name').textContent)
    && /HP \d+\/\d+/.test(c.querySelector('.coop-fighter-stats').textContent)
    && /MP \d+\/\d+/.test(c.querySelector('.coop-fighter-stats').textContent)
    && c.querySelector('.coop-fighter-skill').textContent.includes('とくぎ：')));
  check('先頭1体だけが選択状態', fighterCards[0].classList.contains('selected') && !fighterCards[1].classList.contains('selected') && s1.readyFighters.m1.length === 1);
  const startBtn = q('.coop-start-btn');
  check('全員準備で開始ボタンが目立つ状態になる', startBtn.classList.contains('ready') && startBtn.disabled === false && startBtn.textContent === '戦闘開始！');
  check('_allReady が真', cb._allReady(s1) === true);

  // ---- 参加キャラの選び直し(1体だけ) ----
  click(qa('.coop-fighter-card')[1]);
  check('キャラを選ぶと準備OKになる', cb._allReady(cb._session()) === true && q('.coop-start-btn').classList.contains('ready'));
  check('選んだキャラだけ選択状態', qa('.coop-fighter-card')[1].classList.contains('selected') && !qa('.coop-fighter-card')[0].classList.contains('selected'));
  check('準備編成は選んだ1体だけ', cb._session().readyFighters.m1.length === 1 && cb._session().readyFighters.m1[0].name === 'チョコ');

  // ---- ボス切替と未解放の扱い(ホスト) ----
  coopTab('boss');
  click(qa('.coop-boss-card')[2]);
  check('ホストはボスを切り替えられる', cb._session().difficulty === 'hard');
  click(qa('.coop-boss-card')[3]);
  check('未解放ボスは選べない', cb._session().difficulty === 'hard');
  ev('window.storyFlags.coopClear_hard = true');
  cb._renderLobby();
  check('むずかしいクリアで解放表示になる', !qa('.coop-boss-card')[3].classList.contains('locked'));
  click(qa('.coop-boss-card')[3]);
  check('解放後はカビの皇帝を選べる', cb._session().difficulty === 'strongest');
  check('クリア済みバッジが出る', qa('.coop-boss-card')[2].querySelector('.coop-boss-cleared') !== null);
  ev('window.storyFlags.coopClear_hard = false');

  // ---- 他メンバーの準備状態と開始ボタン ----
  const s2 = cb._session();
  s2.solo = false;
  s2.code = 'ABC234';
  s2.members = ['m1', 'm2'];
  s2.displayNames.m2 = 'ともだち';
  cb._renderLobby();
  check('部屋コードが大きく表示される', q('.coop-room-code') && q('.coop-room-code').value === 'ABC234' && q('.coop-room-code').readOnly === true);
  check('コピーボタンがある', !!q('.coop-copy-btn'));
  check('他メンバー未準備では開始できない', q('.coop-start-btn').disabled === true && q('.coop-start-btn').textContent.includes('1/2'));
  coopTab('members');
  check('他メンバー行が準備中', qa('.coop-member-row').length === 2 && qa('.coop-member-row')[1].querySelector('.coop-ready-badge').textContent === '準備中');
  s2.readyFighters.m2 = [{
    owner: 'm2', name: 'らくがき', typeName: 'らくがき', element: 'fire', level: 10, hp: 200, maxHp: 200, atk: 30, mp: 20, maxMp: 20, speed: 20,
    skill: null, drawn: { primaryElement: 'fire', primaryColor: 1, secondaryColor: 2, aspect: 1, coverage: 0.5, spikeCount: 2, iconUrl: 'data:image/png;base64,AAAA' },
  }];
  cb._renderLobby();
  coopTab('members');
  check('他メンバー準備OKで開始できる', q('.coop-start-btn').classList.contains('ready') && q('.coop-start-btn').disabled === false);
  check('他メンバーの参加キャラ名が出る', qa('.coop-member-row')[1].querySelector('.coop-member-fighters').textContent.includes('らくがき'));
  check('他メンバーにお絵かきアイコンが出る', qa('.coop-member-row')[1].querySelector('img.coop-member-icon').src === 'data:image/png;base64,AAAA');

  // ---- 部屋コードのコピー(クリップボードあり/なし) ----
  let copied = '';
  Object.defineProperty(window.navigator, 'clipboard', {
    value: { writeText: (t) => { copied = t; return Promise.resolve(); } }, configurable: true,
  });
  click(q('.coop-copy-btn'));
  await new Promise((r) => setTimeout(r, 10));
  check('コピーボタンでコードがコピーされる', copied === 'ABC234', copied);
  Object.defineProperty(window.navigator, 'clipboard', { value: undefined, configurable: true });
  let copyThrew = false;
  try { click(q('.coop-copy-btn')); } catch (err) { copyThrew = true; }
  check('クリップボード不可でも落ちず選択フォールバックする', !copyThrew && q('.coop-room-code').value === 'ABC234');

  // ---- ロビーへ戻る再描画(結果パネル戻りと同経路) ----
  cb._startSolo('hard', 'single');
  const s3 = cb._session();
  coopTab('boss');
  check('ロビー再描画でボスが引き継がれ1体編成のまま', s3.difficulty === 'hard' && s3.format === 'single'
    && qa('.coop-boss-card')[2].classList.contains('selected')
    && qa('.coop-segment-btn').length === 0);
  coopTab('pick');
  check('戻りでは先頭キャラが準備済み', cb._allReady(s3) === true && qa('.coop-fighter-card')[0].classList.contains('selected'));
  cb._renderLobby();
  cb._renderLobby();
  check('再描画してもモーダルは1つだけ', qa('#coop-modal').length === 1 && q('#coop-modal').hidden === false);
  cb._close();
  check('とじるとモーダルが隠れる', q('#coop-modal').hidden === true && cb._session() === null);
  cb.openLobby();
  check('閉じた後に開き直すとボス選択画面に戻る', qa('.coop-boss-card').length === 4 && !q('.coop-solo-btn') && q('#coop-modal').hidden === false);
  coopTab('play');
  check('遊び方タブで1人挑戦ボタンが出る', !!q('.coop-solo-btn'));

  // ---- ロビー組み直し(2026/12/10): 固定バー・手順順・空き枠・ボット反映 ----
  cb._startSolo('easy', 'party'); // パーティ戦を指定しても1体編成になる
  const s4 = cb._session();
  s4.solo = false;
  s4.code = 'XYZ789';
  s4.members = ['m1', 'm2'];
  s4.displayNames.m2 = 'ともだち';
  const mkCand = (key, total) => ({
    key, displayName: `候補${key}`, levelTotal: total, mine: false,
    partyJson: [{ name: `なかま${key}`, typeName: `なかま${key}`, element: 'fire', level: total, hp: 200, maxHp: 200, atk: 30, mp: 20, maxMp: 20, speed: 20 }],
  });
  // 自分の参加キャラは先頭のLv20。近い順はB(40)→C(55)→A(64)
  s4.botParties = [mkCand('A', 64), mkCand('B', 40), mkCand('C', 55)];
  cb._addBot(s4.botParties[2]); // 候補C が参加中
  cb._renderLobby();
  check('開始ボタンは固定バーの中にある', !!q('.coop-lobby-footer .coop-start-btn'));
  check('固定バーにボス・準備数が要約される(形式名は出ない)', q('.coop-footer-summary').textContent.includes('でかプリン') && !q('.coop-footer-summary').textContent.includes('パーティ戦') && q('.coop-footer-summary').textContent.includes('ボット1体'));
  check('パーティ戦指定でも1体編成になる', s4.format === 'single');
  check('準備待ちの理由が固定バーに出る', q('.coop-footer-reason').textContent.includes('ともだち'));
  const tabTexts = qa('.coop-screen-tab').map((t) => t.textContent);
  check('タブがボス→メンバー→参加キャラ→ボット参戦の順に並ぶ',
    tabTexts.length === 4
    && tabTexts[0].includes('ボス')
    && tabTexts[1].includes('メンバー')
    && tabTexts[2].includes('参加キャラ')
    && tabTexts[3].includes('ボット参戦'), tabTexts.join(' / '));
  check('一画面には選んだ機能だけが出る', qa('.coop-lobby-section').length === 1);
  coopTab('members');
  check('参加中のボットがメンバー欄に反映される', qa('.coop-member-row').length === 3 && qa('.coop-bot-member-row').length === 1 && q('.coop-bot-member-row').textContent.includes('候補C（ボット）'));
  check('メンバー欄のボットに外すボタンがある', !!q('.coop-bot-member-row .coop-bot-remove-btn'));
  check('空き枠が4枠まで出る', qa('.coop-member-slot-empty').length === 1, String(qa('.coop-member-slot-empty').length));
  coopTab('bots');
  check('ボット候補は最初は畳まれている', !!q('.coop-bot-toggle') && q('.coop-bot-candidates').hidden === true);
  click(q('.coop-bot-toggle'));
  const candNames = qa('.coop-bot-candidates .coop-bot-row .coop-member-name').map((n) => n.textContent);
  check('候補は強さの近い順に並ぶ', candNames.length === 3 && candNames[0].includes('候補B') && candNames[1].includes('候補C') && candNames[2].includes('候補A'), candNames.join(' / '));
  check('参加中の候補は「参加中」で押せない', qa('.coop-bot-candidates .coop-bot-call-btn')[1].disabled === true && qa('.coop-bot-candidates .coop-bot-call-btn')[1].textContent === '参加中');
  click(qa('.coop-bot-candidates .coop-bot-call-btn')[0]); // 候補B を呼ぶ
  check('候補を呼ぶとボットが増える', cb._session().bots.length === 2);
  coopTab('members');
  check('呼んだボットがメンバー欄に増える', qa('.coop-bot-member-row').length === 2 && qa('.coop-member-slot-empty').length === 0);
  click(qa('.coop-bot-member-row .coop-bot-remove-btn')[0]); // 先頭のボットを外す
  check('メンバー欄からボットを外せる', cb._session().bots.length === 1 && qa('.coop-bot-member-row').length === 1);
  s4.readyFighters.m2 = [{ owner: 'm2', name: 'らくがき', typeName: 'らくがき', element: 'fire', level: 10, hp: 200, maxHp: 200, atk: 30, mp: 20, maxMp: 20, speed: 20, skill: null }];
  s4.readyAvailable.m2 = 1;
  cb._renderLobby();
  check('全員準備で固定バーの開始ボタンが押せる', q('.coop-lobby-footer .coop-start-btn').disabled === false && q('.coop-footer-reason').textContent.includes('みんな準備OK'));

  // ---- 既存のパーティ戦の部屋(旧クライアントのホスト)に入っても落ちない ----
  cb._sessionForTest(); // format:'party' の既存部屋を模す
  const s5 = cb._session();
  s5.myId = 'm2'; s5.hostId = 'm1'; s5.members = ['m1', 'm2'];
  s5.displayNames = { m1: 'ホスト', m2: '自分' };
  cb._onRelay('m1', { kind: 'settings', format: 'party', difficulty: 'normal', bots: [] });
  check('既存のパーティ戦の部屋の形式を受け付ける', cb._session().format === 'party' && cb._session().difficulty === 'normal');
  check('既存部屋でも形式選択とパーティ戦の文言は出ない', qa('.coop-segment-btn').length === 0 && !document.getElementById('coop-body').textContent.includes('パーティ戦'));
  coopTab('pick');
  click(q('.coop-ready-btn'));
  check('既存部屋では編成全員で準備OKにできる', cb._session().readyFighters.m2.length === 2);
  cb._close();

  // ---- CSS/インラインスタイル ----
  const css = fs.readFileSync(path.join(root, 'css/style.css'), 'utf8');
  check('ロビー用CSSクラスがある', css.includes('.coop-boss-card') && css.includes('.coop-segment-btn') && css.includes('.coop-start-btn.ready') && css.includes('.coop-member-row'));
  check('ボス肖像カードはPCで4枚横並び', css.includes('.coop-boss-grid-portrait { grid-template-columns: repeat(4, minmax(0, 1fr))'));
  const coopSrc = fs.readFileSync(path.join(root, 'js/coop-battle.ts'), 'utf8');
  check('ロビーのインラインスタイルが残っていない', !coopSrc.includes('max-width:820px') && !coopSrc.includes("style.cssText = 'margin:4px") && !coopSrc.includes("style.cssText = 'font-size:16px"));
  check('オンラインハブへの導線を作っていない', !/onlineOpenHub|btn-open-online/.test(coopSrc.slice(coopSrc.indexOf('function coopRenderLobby'), coopSrc.indexOf('function coopHardCleared'))));
  // ---- デザイン格上げ(2026/12/12): 見出し帯・説明文を切り捨てない ----
  cb.openLobby();
  check('見出しに副題がある', !!q('.coop-lobby-subtitle') && q('.coop-lobby-subtitle').textContent.includes('1人につき1体'));
  coopTab('play');
  check('入口カードにバッジがある', qa('.coop-entry-badge').length === 3);
  const designCss = css.slice(css.indexOf('協力ボス・みんなと対戦 デザイン格上げ'));
  check('デザイン格上げCSSがある', designCss.length > 1000 && designCss.includes('.coop-boss-card'));
  check('ボス説明は折り返して全部読める指定', /\.coop-boss-mini \{[^}]*white-space: normal/.test(designCss) && /\.coop-gimmick-chip span \{ display: inline; \}/.test(designCss));
  check('スマホ横持ちでも説明を消さない指定', designCss.includes('.coop-boss-mini { display: block; }') && designCss.includes('.coop-format-note { display: block; }') && designCss.includes('.coop-fighter-stats, .coop-fighter-skill { display: block; }'));
  check('画面切り替えタブのCSSがある', designCss.includes('.coop-screen-tab.active') && designCss.includes('.arena-screen-tab.active'));
  check('ボス肖像エリアのCSSがある', designCss.includes('.coop-boss-portrait') && designCss.includes('.coop-boss-ribbon'));
  cb._close();

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.log('  [FAIL] 例外: ' + (err && err.stack || err));
  console.log(`\n${passed} passed, ${failed + 1} failed`);
  process.exit(1);
});
