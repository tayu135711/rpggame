// H-7: ロビー・戦闘中の切断表示と離脱導線のテスト
// 戦闘中の切断で報酬が付与されないこと、ホスト引き継ぎでは戦闘が続くこと、
// ロビー待機中の切断で表示と導線が出ることを確かめる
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
  window.STAGES.find(s => s.no === 5).unlocked = true;
  const cb = window.CoopBattle;
  check('CoopBattleが公開されている', !!cb && typeof cb._handleDisconnect === 'function');
  const tick = () => new Promise((r) => setTimeout(r, 40));

  ev(`
    wait = () => Promise.resolve();
    window.wait = wait;
    window.setBattleActionStatus = () => {};
    window.updateAllyHpList = () => {};
    window.updateHpBar = () => {};
    window.updateEnemyTargetRow = () => {};
    window.placeBattleModels = () => {};
    window.openIslandOverlay = () => {};
    window.showToast = () => {};
    showToast = window.showToast;
    endBattle = () => {};
    window.endBattle = endBattle;
    startRound = () => {};
    window.startRound = startRound;
  `);

  const mkFighters = () => [
    cb._snapshot({ name: 'A', typeRef: { name: 'チョコドロップ', element: 'dark' }, element: 'dark', level: 20, maxHp: 400, hp: 400, atk: 30, maxMp: 30, mp: 30 }, 'm1'),
    cb._snapshot({ name: 'B', typeRef: { name: 'ドーナツリング', element: 'fire' }, element: 'fire', level: 20, maxHp: 350, hp: 350, atk: 25, maxMp: 30, mp: 30 }, 'm2'),
  ];
  const setupBattle = (myId, hostId) => {
    const state = cb._initialState('normal', mkFighters());
    cb._setupDisplay(state, myId, hostId);
    const s = cb._session();
    window.__coopBoss = s.bossEnemy;
    ev('battleState = { enemies: [window.__coopBoss], targetIdx: 0, isLockedOn: false, forkUsesRemaining: 2, faintedEnemies: [] }; window.battleState = battleState;');
    // 戦闘入場(coopShowBattleChrome)で前回の切断パネルは隠れる
    const stale = document.getElementById('coop-disconnect-panel');
    if (stale) stale.style.display = 'none';
    return { state, s };
  };

  // ---- 戦闘中の切断: 表示が出て、報酬は付与されない ----
  ev('coins = 500');
  {
    const { state, s } = setupBattle('m2', 'm1');
    s.timer = 999;
    cb._handleDisconnect(s, 1006);
    check('H-7: 戦闘中の切断で異常終了になる', s.disconnected === true && s.aborted === true);
    check('H-7: 切断でタイマーが止まる', s.timer === null);
    const panel = document.getElementById('coop-disconnect-panel');
    check('H-7: 切断パネルが表示される', !!panel && panel.style.display === 'flex');
    check('H-7: 切断パネルに離脱導線がある',
      [...panel.querySelectorAll('button')].some((b) => b.textContent === '島へ戻る')
      && [...panel.querySelectorAll('button')].some((b) => b.textContent === 'ロビーへ戻る'));
    check('H-7: 切断時に報酬が付与されない', s.rewardsGranted === false && ev('coins') === 500);

    // 切断後にホスト発の勝利 turn_result が届いても報酬は付与されない
    const victory = cb._cloneState(state);
    victory.turn = state.turn + 1;
    victory.finished = true;
    victory.victory = true;
    victory.bossHp = 0;
    cb._onRelay('m1', { kind: 'turn_result', events: [], state: victory });
    await tick();
    check('H-7: 切断後の turn_result が受け付けられない', !s.state.finished && s.rewardsGranted === false);
    cb._showResultPanel();
    check('H-7: 異常終了では結果パネルも報酬も出ない', s.rewardsGranted === false && ev('coins') === 500);

    // 「島へ戻る」で離脱できる
    [...panel.querySelectorAll('button')].find((b) => b.textContent === '島へ戻る').click();
    check('H-7: 島へ戻るでセッションが終わる', cb._session() === null);
  }

  // ---- 勝敗確定後の切断: 結果の流れを邪魔しない ----
  {
    const { state, s } = setupBattle('m2', 'm1');
    s.state.finished = true;
    s.state.victory = true;
    cb._handleDisconnect(s, 1006);
    check('H-7: 勝敗確定後は異常終了扱いにならない', s.aborted === false);
    const panel = document.getElementById('coop-disconnect-panel');
    check('H-7: 勝敗確定後は切断パネルが出ない', !panel || panel.style.display !== 'flex');
  }

  // ---- ホスト切断→引き継ぎ: 戦闘が続き、引き継ぎ時点では報酬なし ----
  {
    const { state, s } = setupBattle('m2', 'm1');
    const turnBefore = s.state.turn;
    cb._onMessage(JSON.stringify({ type: 'member_left', member: 'm1', host: 'm2', hostChanged: true, members: ['m2'] }));
    check('H-7: ホストを引き継ぐ', s.hostId === 'm2');
    check('H-7: 引き継ぎ時点で報酬は付与されない', s.rewardsGranted === false && ev('coins') === 500);
    // 自分のコマンドを提出すると新しいホストとして解決が進む(m1のキャラはぼうぎょ扱い)
    cb._submitLocal([{ fighterIndex: 1, action: 'attack', targetRef: 'boss' }]);
    await tick();
    check('H-7: 引き継ぎ後に戦闘が続く(ターンが進む)', s.state.turn === turnBefore + 1, `turn=${s.state.turn}`);
    check('H-7: 継続中の戦闘ではまだ報酬なし', s.rewardsGranted === false && !s.state.finished);
  }

  // ---- ロビー待機中の切断: 表示と導線 ----
  {
    const { s } = setupBattle('m2', 'm1');
    s.started = false;
    s.state = null;
    cb._handleDisconnect(s, 1006);
    const disc = document.querySelector('.coop-disconnected');
    check('H-7: ロビー切断表示が出る', !!disc && disc.textContent.includes('接続が切れました'));
    check('H-7: ロビー切断に離脱導線がある',
      [...disc.querySelectorAll('button')].some((b) => b.textContent === 'ロビーへ戻る')
      && [...disc.querySelectorAll('button')].some((b) => b.textContent === '島へ戻る'));
    [...disc.querySelectorAll('button')].find((b) => b.textContent === 'ロビーへ戻る').click();
    check('H-7: ロビーへ戻るで入口画面(ボス選択)になる', cb._session() === null && !!document.querySelector('.coop-boss-grid-portrait'));
  }

  // ---- 1007(部屋コード不正)の切断表示 ----
  {
    const { s } = setupBattle('m2', 'm1');
    s.started = false;
    s.state = null;
    cb._handleDisconnect(s, 1007);
    const disc = document.querySelector('.coop-disconnected');
    check('H-7: 1007は部屋コード不正と分かる表示', !!disc && disc.textContent.includes('部屋コードが正しくありません'));
    [...disc.querySelectorAll('button')].find((b) => b.textContent === '島へ戻る').click();
    check('H-7: 島へ戻るでロビーが閉じる', cb._session() === null);
  }

  // ---- 二重の切断通知で壊れない ----
  {
    const { s } = setupBattle('m2', 'm1');
    cb._handleDisconnect(s, 1006);
    cb._handleDisconnect(s, 1006);
    check('H-7: 切断通知が重なっても一度だけ処理される', s.aborted === true && s.disconnectCode === 1006);
    const panel = document.getElementById('coop-disconnect-panel');
    [...panel.querySelectorAll('button')].find((b) => b.textContent === 'ロビーへ戻る').click();
    check('H-7: 戦闘の切断からロビー入口(ボス選択)へ戻れる', cb._session() === null && !!document.querySelector('.coop-boss-grid-portrait'));
  }

  console.log(`\n結果: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
