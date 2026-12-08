// H-4: 協力のホスト権限・所有権チェックのテスト
// ゲスト発の turn_result 偽装・他人の commands・ready 上限超過・turn 不整合が
// すべて捨てられること、ホスト発の正規メッセージは通ることを確かめる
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
  check('CoopBattleが公開されている', !!cb);
  check('H-4テスト用フックが公開されている', typeof cb._onRelay === 'function' && typeof cb._sanitizeReady === 'function');

  // 再生系の待ちと演出をスタブ化(数値と受理判定だけを見る)
  ev(`
    wait = () => Promise.resolve();
    window.wait = wait;
    window.setBattleActionStatus = () => {};
    window.updateAllyHpList = () => {};
    window.updateHpBar = () => {};
    window.updateEnemyTargetRow = () => {};
    window.placeBattleModels = () => {};
  `);
  const tick = () => new Promise((r) => setTimeout(r, 30));

  const mkFighters = () => [
    cb._snapshot({ name: 'A', typeRef: { name: 'チョコドロップ', element: 'dark' }, element: 'dark', level: 20, maxHp: 400, hp: 400, atk: 60, maxMp: 30, mp: 30 }, 'm1'),
    cb._snapshot({ name: 'B', typeRef: { name: 'ドーナツリング', element: 'fire' }, element: 'fire', level: 20, maxHp: 350, hp: 350, atk: 40, maxMp: 30, mp: 30 }, 'm2'),
  ];

  // ---- ゲスト視点(myId=m2, host=m1) ----
  const state = cb._initialState('normal', mkFighters());
  cb._setupDisplay(state, 'm2', 'm1');
  const s = cb._session();
  // 再生(coopPlayEvents)が進むよう戦闘状態を用意する
  window.__coopBoss = s.bossEnemy;
  ev('battleState = { enemies: [window.__coopBoss], targetIdx: 0, isLockedOn: false, forkUsesRemaining: 2, faintedEnemies: [] }; window.battleState = battleState;');
  const coinsBefore = ev('coins');

  // ゲスト発 turn_result 偽装(勝利+報酬狙い)は捨てられる
  const forged = cb._cloneState(state);
  forged.turn = state.turn + 1;
  forged.finished = true;
  forged.victory = true;
  forged.bossHp = 0;
  cb._onRelay('m2', { kind: 'turn_result', events: [], state: forged });
  await tick();
  check('H-4: ゲスト発 turn_result が捨てられる', s.state.turn === state.turn && !s.state.finished && s.lastResultTurn === 0);
  check('H-4: 偽装で報酬が付与されない', s.rewardsGranted === false && ev('coins') === coinsBefore);

  // ホスト発でも turn が合わない turn_result は捨てられる
  const wrongTurn = cb._cloneState(state);
  wrongTurn.turn = state.turn + 5;
  cb._onRelay('m1', { kind: 'turn_result', events: [], state: wrongTurn });
  await tick();
  check('H-4: turn不一致の turn_result が捨てられる', s.state.turn === state.turn && s.lastResultTurn === 0);

  // ホスト発・turn整合の turn_result は受理される
  const post = cb._cloneState(state);
  post.turn = state.turn + 1;
  cb._onRelay('m1', { kind: 'turn_result', events: [], state: post });
  await tick();
  check('H-4: 正規の turn_result が受理される', s.state.turn === state.turn + 1 && s.lastResultTurn === state.turn + 1,
    `state.turn=${s.state.turn} last=${s.lastResultTurn}`);

  // 同じ turn_result の再送(重複)は捨てられる
  cb._onRelay('m1', { kind: 'turn_result', events: [], state: post });
  await tick();
  check('H-4: 重複 turn_result が捨てられる', s.state.turn === state.turn + 1);

  // ゲスト発 settings / submitted / start / turn_start は無視される
  cb._onRelay('m2', { kind: 'settings', format: 'single', difficulty: 'hard' });
  check('H-4: ゲスト発 settings が無視される', s.format === 'party' && s.difficulty !== 'hard');
  cb._onRelay('m2', { kind: 'submitted', owners: ['m1', 'm2'] });
  check('H-4: ゲスト発 submitted が無視される', s.submittedOwnersAll.size === 0);
  const staleStart = cb._cloneState(s.state);
  staleStart.turn = s.state.turn - 1;
  cb._onRelay('m1', { kind: 'turn_start', state: staleStart });
  check('H-4: 古い turn_start が捨てられる', s.state.turn === state.turn + 1);
  const futureStart = cb._cloneState(s.state);
  futureStart.turn = s.state.turn + 3;
  cb._onRelay('m1', { kind: 'turn_start', state: futureStart });
  check('H-4: 飛びすぎた turn_start が捨てられる', s.state.turn === state.turn + 1);

  // ホスト発 settings は通る(ゲスト側で適用)
  cb._onRelay('m1', { kind: 'settings', format: 'single', difficulty: 'hard' });
  check('H-4: ホスト発 settings が適用される', s.format === 'single' && s.difficulty === 'hard');
  s.format = 'party';

  // hostId 未確定の間はホスト専用メッセージを無視する
  const savedHost = s.hostId;
  s.hostId = '';
  const post2 = cb._cloneState(s.state);
  post2.turn = s.state.turn + 1;
  cb._onRelay('m1', { kind: 'turn_result', events: [], state: post2 });
  await tick();
  check('H-4: hostId未確定では turn_result を無視する', s.state.turn === state.turn + 1);
  s.hostId = savedHost;

  // ---- ready の上限検証 ----
  const evilReady = Array.from({ length: 10 }, (_, i) => ({
    owner: 'm1', name: `悪${i}`, typeName: 'x', element: 'fire',
    level: 99999, hp: 1e12, maxHp: 1e12, atk: 1e9, mp: 1e9, maxMp: 1e9, speed: 99999,
    skill: { role: 'attack', name: '悪技', dmgMult: 999, critChance: 5, mpCost: 99999, effectElement: 'fire', motion: 'smash', desc: 'x' },
  }));
  cb._onRelay('m2', { kind: 'ready', fighters: evilReady });
  const stored = s.readyFighters.m2 || [];
  check('H-4: ready の人数が形式上限(パーティ=4)で切り捨てられる', stored.length === 4, `len=${stored.length}`);
  check('H-4: ready の所有者が送信者に固定される', stored.every((f) => f.owner === 'm2'));
  check('H-4: ready の数値が上限で切り捨てられる',
    stored.every((f) => f.level <= 300 && f.maxHp <= 1000000 && f.atk <= 100000 && f.maxMp <= 100000 && f.speed <= 200));
  check('H-4: ready の技数値が上限で切り捨てられる',
    stored.every((f) => !f.skill || (f.skill.dmgMult <= 5 && f.skill.critChance <= 1 && f.skill.mpCost <= 999)));
  s.format = 'single';
  cb._onRelay('m2', { kind: 'ready', fighters: evilReady.slice(0, 3) });
  check('H-4: 1体戦では ready が1体に切り捨てられる', (s.readyFighters.m2 || []).length === 1);
  s.format = 'party';
  cb._onRelay('m9', { kind: 'ready', fighters: evilReady.slice(0, 1) });
  check('H-4: メンバー外の ready が捨てられる', !s.readyFighters.m9);

  // ---- start の検証(直接) ----
  const startState = cb._initialState('normal', mkFighters());
  startState.fighters.push({ owner: 'm9', name: '部外者', typeName: 'x', element: 'fire', level: 1, hp: 10, maxHp: 10, atk: 5, mp: 0, maxMp: 0, speed: 20, skill: null });
  const sanitized = cb._sanitizeStart(startState, ['m1', 'm2'], 'party');
  check('H-4: start からメンバー外の fighter が除かれる', !!sanitized && sanitized.fighters.length === 2);
  check('H-4: 壊れた start は null になる', cb._sanitizeStart({ fighters: 'x' }, ['m1'], 'party') === null
    && cb._sanitizeStart(null, ['m1'], 'party') === null);

  // ゲスト発 start は無視される
  s.started = false;
  cb._onRelay('m2', { kind: 'start', state: cb._initialState('normal', mkFighters()) });
  check('H-4: ゲスト発 start が無視される', s.started === false);

  // ---- ホスト視点(myId=m1): commands の所有権 ----
  const state2 = cb._initialState('normal', mkFighters());
  cb._setupDisplay(state2, 'm1', 'm1');
  const hs = cb._session();
  cb._onRelay('m2', {
    kind: 'commands', turn: state2.turn,
    actions: [
      { fighter: 0, action: 'attack', target: 'boss' }, // m1 の fighter(他人) → 捨てる
      { fighter: 1, action: 'skill', target: 'boss' },  // m2 自身 → 格納
      { fighter: 99, action: 'attack' },                // 範囲外 → 捨てる
      { fighter: 'x', action: 'attack' },               // 型不正 → 捨てる
    ],
  });
  check('H-4: 他人の fighter への commands が格納されない', !hs.collectedCommands[0]);
  check('H-4: 自分の fighter への commands は格納される', !!hs.collectedCommands[1] && hs.collectedCommands[1].action === 'skill');
  check('H-4: 範囲外・型不正の commands が格納されない', !hs.collectedCommands[99] && Object.keys(hs.collectedCommands).length === 1);
  cb._onRelay('m9', { kind: 'commands', turn: state2.turn, actions: [{ fighter: 1, action: 'guard' }] });
  check('H-4: メンバー外の commands が捨てられる', hs.collectedCommands[1].action === 'skill' && !hs.submittedOwners.has('m9'));
  cb._onRelay('m2', { kind: 'commands', turn: state2.turn + 1, actions: [{ fighter: 1, action: 'guard' }] });
  check('H-4: turn不一致の commands が捨てられる', hs.collectedCommands[1].action === 'skill');

  // ---- 正規化の上限(直接) ----
  const clamped = cb._normalize({ name: 'x', typeName: 'x', level: 99999, maxHp: 1e12, atk: 1e9, maxMp: 1e9, speed: 99999, skill: { name: 'k', dmgMult: 999, healPct: 50, mpCost: 99999 } }, 'm1');
  check('H-4: 正規化で数値上限が効く', clamped.level === 300 && clamped.maxHp === 1000000 && clamped.atk === 100000 && clamped.maxMp === 100000 && clamped.speed === 200);
  check('H-4: 正規化で技上限が効く', clamped.skill.dmgMult === 5 && clamped.skill.healPct === 1 && clamped.skill.mpCost === 999);
  const normal = cb._normalize({ name: 'ふつう', typeName: 'チョコドロップ', level: 20, maxHp: 400, atk: 60, maxMp: 30, speed: 23, skill: { name: '技', dmgMult: 1.45, critChance: 0.2, mpCost: 11 } }, 'm1');
  check('H-4: 通常の数値は上限で壊れない', normal.level === 20 && normal.maxHp === 400 && normal.atk === 60 && normal.skill.dmgMult === 1.45 && normal.skill.critChance === 0.2);

  console.log(`\n結果: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
