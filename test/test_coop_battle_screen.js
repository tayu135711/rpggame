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

(async () => {
  check('スクリプト読み込みエラーなし', loadErrors.length === 0, loadErrors.join(' / '));
  // ステージ5ゲート(F): 協力ボスはステージ5解放後が前提
  window.STAGES.find(s => s.no === 5).unlocked = true;
  const cb = window.CoopBattle;
  check('CoopBattleが公開されている', !!cb);

  // ---- スナップショット拡張 ----
  const trainerSnap = cb._snapshot({
    name: '主人公', isTrainer: true, appearance: 'cap', gender: 'girl', form: 'slime', formColor: 0, skin: 'c',
    element: 'light', level: 20, maxHp: 400, hp: 400, atk: 60, maxMp: 30, mp: 30,
  }, 'm1');
  check('主人公スナップショットに見た目が入る',
    trainerSnap.isTrainer === true && trainerSnap.appearance === 'cap' && trainerSnap.gender === 'girl'
    && trainerSnap.form === 'slime' && trainerSnap.skin === 'c');
  check('スナップショットに技の完全情報が入る',
    !!trainerSnap.skill && typeof trainerSnap.skill.name === 'string'
    && 'targetKind' in trainerSnap.skill && 'motion' in trainerSnap.skill && 'desc' in trainerSnap.skill);
  check('スナップショットに spd が入る', typeof trainerSnap.spd === 'number' && trainerSnap.spd > 0);

  const drawnSnap = cb._snapshot({
    name: 'らくがき', isDrawnAlly: true, element: 'fire', level: 10, maxHp: 200, hp: 200, atk: 30, maxMp: 20, mp: 20,
    typeRef: {
      name: 'らくがき', element: 'fire',
      drawnVisual: {
        primaryElement: 'fire', secondaryElement: 'water', primaryColor: 0xff0000, secondaryColor: 0x0000ff,
        aspect: 1.2, coverage: 0.7, spikeCount: 3,
        imageDataUrl: 'data:image/png;base64,' + 'A'.repeat(30000),
        iconUrl: 'data:image/png;base64,AAAA',
      },
      skillProfile: { role: 'attack', name: 'らくがきアタック', dmgMult: 1.25, mpCost: 8, effectElement: 'fire', motion: 'smash', desc: 'テスト技' },
    },
  }, 'm1');
  check('お絵かきスナップショットに drawn が入る', !!drawnSnap.drawn && drawnSnap.drawn.primaryColor === 0xff0000 && drawnSnap.drawn.spikeCount === 3);
  check('H-3: 20,000文字超の画像は落とされる', drawnSnap.drawn.imageDataUrl === undefined);
  check('H-3: 小さいアイコンは残る', typeof drawnSnap.drawn.iconUrl === 'string');

  // 旧形式の後方互換
  const oldSnap = cb._normalize({ typeName: 'チョコドロップ', name: 'チョコ', level: 10, maxHp: 120, hp: 120, atk: 25, maxMp: 30, mp: 30 }, 'm9');
  check('旧スナップショットでも落ちず既定値が入る',
    oldSnap.owner === 'm9' && oldSnap.element === 'fire' && oldSnap.hp === 120 && oldSnap.drawn === null && oldSnap.skill === null);
  const oldFighter = cb._buildBattleFighter(oldSnap, 0);
  check('旧スナップショットからFighterを構築できる', !!oldFighter && oldFighter.maxHp === 120 && !!oldFighter.typeRef);

  // 容量ガード: 全体30KB超で画像から落とす
  const bigSnaps = [0, 1, 2].map((i) => ({
    owner: 'm1', name: `x${i}`, typeName: 'x', element: 'fire', level: 1, hp: 10, maxHp: 10, atk: 5, mp: 0, maxMp: 0, speed: 20, skill: null,
    drawn: { primaryElement: 'fire', primaryColor: 1, secondaryColor: 2, aspect: 1, coverage: 0.5, spikeCount: 2, imageDataUrl: 'A'.repeat(15000), iconUrl: 'B'.repeat(100) },
  }));
  const guarded = cb._budget(bigSnaps.map((s) => ({ ...s, drawn: { ...s.drawn } })));
  const guardedSize = new TextEncoder().encode(JSON.stringify(guarded)).length;
  check('H-3: 容量ガードで30KB以内に収まる', guardedSize <= 30000, String(guardedSize));

  // ---- 部屋コード H-1/H-2(協力側) ----
  const generated = cb._generateCode();
  check('H-1: 生成コードは6文字', generated.length === 6, generated);
  check('H-1: 生成コードは検証を通る', cb._validateCode(generated).ok === true);
  check('H-2: 小文字は大文字化して通る', cb._validateCode('abc234').ok === true && cb._validateCode('abc234').code === 'ABC234');
  check('H-2: 4文字の旧コードは通らない', cb._validateCode('AB23').ok === false && cb._validateCode('AB23').reason.includes('6文字'));
  check('H-2: 短すぎると理由が出る', cb._validateCode('AB2').ok === false && cb._validateCode('AB2').reason.length > 0);
  check('H-2: 使えない文字は理由が出る', cb._validateCode('ABIO23').ok === false && cb._validateCode('ABIO23').reason.includes('使えない'));

  // ---- getAllFighters 注入と実パーティ非汚染 ----
  const realTrainerHp = ev('TRAINER.hp');
  const realParty = ev('party.slice()');
  const fighters = [
    cb._snapshot({ name: 'A', typeRef: { name: 'チョコドロップ', element: 'dark' }, element: 'dark', level: 20, maxHp: 400, hp: 400, atk: 60, maxMp: 30, mp: 30 }, 'm1'),
    cb._snapshot({ name: 'B', typeRef: { name: 'ドーナツリング', element: 'fire' }, element: 'fire', level: 20, maxHp: 350, hp: 350, atk: 40, maxMp: 30, mp: 30 }, 'm2'),
  ];
  const state = cb._initialState('normal', fighters);
  cb._setupDisplay(state, 'm2', 'm1');
  const session = cb._session();
  check('getAllFightersが協力用Fighterを返す',
    ev('getAllFighters().length') === 2 && ev('getAllFighters()[0].name') === 'A');
  check('協力Fighterは実パーティと別オブジェクト',
    session.battleFighters[0] !== ev('TRAINER') && !realParty.includes(session.battleFighters[0]));
  window.coopBattleFighters = undefined;
  check('注入を外すと実パーティに戻る', ev('getAllFighters()[0]') === ev('TRAINER'));
  window.coopBattleFighters = session.battleFighters;

  // ---- 意図キャプチャ(queueAction→resolveRound協力分岐) ----
  ev(`
    battleState = { enemies: [__coopBoss], targetIdx: 0, isLockedOn: false, forkUsesRemaining: 2, faintedEnemies: [] };
    window.battleState = battleState;
    turnQueue = [];
    pendingActions = [];
    queuedFighters = [];
  `.replace('__coopBoss', 'window.__coopBoss'));
  window.__coopBoss = session.bossEnemy;
  ev('battleState = { enemies: [window.__coopBoss], targetIdx: 0, isLockedOn: false, forkUsesRemaining: 2, faintedEnemies: [] }; window.battleState = battleState; turnQueue = []; pendingActions = []; queuedFighters = [];');
  check('協力戦闘判定が立つ', ev('isCoopBattle()') === true);
  let captured = null;
  window.coopSubmitLocalCommands = (intents) => { captured = intents; };
  ev(`
    var __f0 = getAllFighters()[0];
    var __f1 = getAllFighters()[1];
    turnQueue = [__f0, __f1];
    nextActor();
    queueAction(__f0, () => {}, { coopIntent: { action: 'attack', targetRef: 'boss' } });
    queueAction(__f1, () => {}, { coopIntent: { action: 'guard', targetRef: 'boss' } });
  `);
  // queueAction→送信口まではフレームを跨ぐことがあるため、固定待ちでなく
  // キャプチャされるまで状態を読み直して待つ
  {
    const t0 = Date.now();
    while (captured === null && Date.now() - t0 < 10000) await new Promise((r) => setTimeout(r, 10));
  }
  check('意図がキャプチャされてホスト送信口へ渡る',
    Array.isArray(captured) && captured.length === 2
    && captured[0].fighterIndex === 0 && captured[0].action === 'attack' && captured[0].targetRef === 'boss'
    && captured[1].fighterIndex === 1 && captured[1].action === 'guard',
    JSON.stringify(captured));

  // ---- 解決→再生でHPが権威stateと一致 ----
  // 演出部品と待ちをスタブ化する(3D描画なしで再生の数値反映だけを確かめる)
  ev(`
    wait = () => Promise.resolve();
    window.wait = wait;
    var __fakeModel = () => ({ userData: {}, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scale: { set() {} }, traverse() {} });
    window.findModelFor = () => __fakeModel();
    findModelFor = window.findModelFor;
    window.enemyMeshFor = () => __fakeModel();
    window.showAllyModel = () => {};
    window.hideAllAllyModels = () => {};
    window.resetAllAllyPoses = () => {};
    window.setBattleCameraMode = () => {};
    window.triggerAttackMotion = () => {};
    window.triggerHitReaction = () => {};
    window.triggerDefendMotion = () => {};
    window.showDamagePopup = () => {};
    window.showSkillBanner = () => {};
    window.spawnSkillChargeEffect = () => {};
    window.spawnElementEffect = () => {};
    window.spawnHealEffect = () => {};
    window.spawnSupportSkillEffect = () => {};
    window.triggerSupportTargetReaction = () => {};
    window.spawnReviveEffect = () => {};
    window.triggerFaintEffect = () => {};
    window.triggerBattleFlash = () => {};
    window.triggerCameraShake = () => {};
    window.spawnBossChargeGlow = () => {};
    window.placeBattleModels = () => {};
    window.updateHpBar = () => {};
    window.updateEnemyTargetRow = () => {};
    window.updateAllyHpList = () => {};
    window.getAttackMotionDuration = () => 100;
    window.getAttackMotionStrikeDelay = () => 10;
    window.setBattleActionStatus = () => {};
  `);
  const preState = cb._cloneState(state);
  const events = cb._resolveTurn(state, {
    0: { action: 'attack', target: 'boss' },
    1: { action: 'skill', target: 'boss' },
  });
  check('解決イベントに再生用情報が付く',
    events.some((e) => e.kind === 'attack' && e.actorIndex === 0 && e.targetRef === 'boss')
    && events.some((e) => e.kind === 'skill' && e.skillName),
    JSON.stringify(events.map((e) => e.kind)));
  await cb._playEvents(events, preState, state);
  const disp = cb._session();
  check('再生後、味方HPが権威stateと一致する',
    disp.battleFighters.every((f, i) => f.hp === state.fighters[i].hp),
    JSON.stringify(disp.battleFighters.map((f) => f.hp)) + ' vs ' + JSON.stringify(state.fighters.map((f) => f.hp)));
  check('再生後、味方MPが権威stateと一致する',
    disp.battleFighters.every((f, i) => f.mp === state.fighters[i].mp));
  check('再生後、ボスHPが権威stateと一致する', disp.bossEnemy.hp === state.bossHp,
    `${disp.bossEnemy.hp} vs ${state.bossHp}`);
  check('再生後、しもべが権威stateと一致する',
    disp.minionEnemies.length === state.minions.length
    && disp.minionEnemies.every((m, i) => m.hp === state.minions[i].hp));
  check('実パーティのHPは汚れていない', ev('TRAINER.hp') === realTrainerHp);

  // しもべ召喚→撃破の再生(sync一致)
  const summonState = cb._initialState('normal', fighters);
  summonState.turn = 6; // 2026/12/09 変更: 召喚は5ターン周期(turn%5===1)で、初回は6ターン目
  cb._setupDisplay(summonState, 'm2', 'm1');
  ev('battleState = { enemies: [window.__coopBoss2], targetIdx: 0, isLockedOn: false, forkUsesRemaining: 2, faintedEnemies: [] };');
  window.__coopBoss2 = cb._session().bossEnemy;
  ev('battleState = { enemies: [window.__coopBoss2], targetIdx: 0, isLockedOn: false, forkUsesRemaining: 2, faintedEnemies: [] }; window.battleState = battleState;');
  const summonPre = cb._cloneState(summonState);
  const summonEvents = cb._resolveTurn(summonState, { 0: { action: 'guard' }, 1: { action: 'guard' } });
  check('召喚イベントにしもべ情報が付く', summonEvents.some((e) => e.summon && e.minion && e.minion.hp > 0),
    JSON.stringify(summonEvents.map((e) => e.kind)));
  await cb._playEvents(summonEvents, summonPre, summonState);
  check('召喚後、しもべ表示が権威stateと一致する',
    cb._session().minionEnemies.length === summonState.minions.length && summonState.minions.length > 0);
  // しもべを倒すターン
  summonState.minions[0].hp = 1;
  cb._sync(summonState);
  const killPre = cb._cloneState(summonState);
  const killEvents = cb._resolveTurn(summonState, { 0: { action: 'attack', target: 'minion0' }, 1: { action: 'guard' } });
  await cb._playEvents(killEvents, killPre, summonState);
  check('しもべ撃破後、表示が権威stateと一致する',
    cb._session().minionEnemies.length === summonState.minions.length
    && cb._session().bossEnemy.hp === summonState.bossHp,
    `minions ${cb._session().minionEnemies.length} vs ${summonState.minions.length}`);

  // ホストは再生後に次のターンのコマンド選択を開く(startRoundが呼ばれる)
  const hostState = cb._initialState('normal', fighters);
  cb._setupDisplay(hostState, 'm1', 'm1');
  window.__coopBoss3 = cb._session().bossEnemy;
  ev('battleState = { enemies: [window.__coopBoss3], targetIdx: 0, isLockedOn: false, forkUsesRemaining: 2, faintedEnemies: [] }; window.battleState = battleState;');
  let roundStarts = 0;
  window.startRound = () => { roundStarts++; };
  const hostPre = cb._cloneState(hostState);
  const hostEvents = cb._resolveTurn(hostState, { 0: { action: 'guard' }, 1: { action: 'guard' } });
  await cb._playEvents(hostEvents, hostPre, hostState);
  check('ホストは再生後に次ターンのコマンド選択を開く', roundStarts === 1, `roundStarts=${roundStarts}`);

  // 協力で無効化されるボタン
  ev('setActionButtons(true);');
  check('協力では総攻撃・捕獲・アイテム・にげるが無効',
    document.getElementById('btn-all-out').disabled === true
    && document.getElementById('btn-capture').disabled === true
    && document.getElementById('btn-item').disabled === true
    && document.getElementById('btn-run').disabled === true);
  check('協力では こうげき・ぼうぎょ が有効',
    document.getElementById('btn-normal-atk').disabled === false
    && document.getElementById('btn-defend').disabled === false);

  console.log(`\n結果: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.log(`テスト失敗: ${e.stack || e.message}`);
  console.log(`\n結果: ${passed} passed, ${failed + 1} failed`);
  process.exit(1);
});
