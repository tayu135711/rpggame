// アリーナ作り直し(C+H-3+PvP H-1/H-2)のテスト:
// スナップショット往復・敵MP技使用・戦闘後HP/MP復元・登録検証と予算ガード・PvPコード検証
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
// ---- APIモック(アリーナ登録などの通信用) ----
const calls = [];
let mockOpponentName = 'ライバル';
window.fetch = async (url, init = {}) => {
  const method = init.method || 'GET';
  calls.push(`${method} ${url}`);
  const ok = (obj) => ({ ok: true, status: 200, json: async () => obj, text: async () => JSON.stringify(obj) });
  if (url.includes('/api/v1/arena/me')) return ok({ wins: 3, losses: 1, rating: 1010, hasParty: false });
  if (url.includes('/api/v1/arena/party')) return ok({});
  if (url.includes('/api/v1/arena/opponent')) return ok({ matchId: 'm-1', opponentName: mockOpponentName, partyJson: JSON.stringify([
    { typeName: 'チョコドロップ', name: 'チョコ', element: 'dark', level: 20, maxHp: 300, hp: 300, atk: 40, maxMp: 40, mp: 40, spd: 5 },
    { typeName: 'チョコドロップ', name: 'チョコ2', element: 'dark', level: 22, maxHp: 320, hp: 320, atk: 42, maxMp: 40, mp: 40, spd: 6 },
  ]) });
  if (url.includes('/api/v1/arena/results')) return ok({ wins: 4, losses: 1, coins: 120 });
  if (url.includes('/api/v1/arena/history')) return ok({ history: [
    { defender: true, opponentName: 'ライバル', won: true, reportedAt: '2026-12-09T00:00:00Z' },
    { defender: false, opponentName: '', won: false, reportedAt: '2026-12-08T00:00:00Z' },
  ] });
  if (url.includes('/api/v1/arena/ranking')) return ok({ ranking: [
    { playerId: 'other-1', displayName: 'ライバル', wins: 9, losses: 1 },
    { playerId: 'p-1', displayName: 'あなた', wins: 3, losses: 1 },
  ] });
  if (url.includes('/api/v1/presence')) return ok({});
  return ok({});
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
const ev = (code) => window.eval(code);

(async () => {
  const ev = (code) => window.eval(code);
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  async function waitFor(label, fn, timeoutMs = 20000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (await fn()) return true;
      await sleep(120);
    }
    throw new Error(`タイムアウト(${label})`);
  }

  window.localStorage.setItem('kuutabi_cloud_v1', JSON.stringify({
    deviceId: 'test-device', playerId: 'p-1', lastRevision: 1, lastSyncAt: Date.now(),
    dirty: false, pending: null, transferred: false,
    codePromptedFirstSave: true, codePromptedProgress: true, setupDismissedAt: Date.now(),
  }));
  ev('cloudState = cloudLoadState();');
  // ステージ5ゲート(F): アリーナはステージ5解放後が前提
  window.STAGES.find(s => s.no === 5).unlocked = true;
  window.coins = 100;

  check('スクリプト読み込みエラーなし', loadErrors.length === 0, loadErrors.join(' / '));
  const OH = window.OnlineHub;
  check('OnlineHub.openArena が公開されている', typeof OH.openArena === 'function');
  check('PvpRoomCode が公開されている', !!window.PvpRoomCode);

  // ---------- 1. スナップショット往復(技・属性・進化・お絵かき) ----------
  const snap1 = OH.fighterSnapshot({
    name: 'チョコ', typeRef: { name: 'チョコドロップ', element: 'dark' }, typeName: 'チョコドロップ',
    element: 'dark', level: 20, maxHp: 300, hp: 300, atk: 55, maxMp: 40, mp: 40,
  });
  check('スナップショットに技が入る', !!snap1.skill && snap1.skill.name === 'チョコショット', JSON.stringify(snap1.skill));
  check('スナップショットに属性・速さが入る', snap1.element === 'dark' && typeof snap1.spd === 'number');
  const enemy1 = OH.buildArenaEnemy(snap1, 0);
  check('相手構築: 技を再現する', !!enemy1.arenaSkill && enemy1.arenaSkill.name === 'チョコショット' && enemy1.arenaSkill.mpCost === snap1.skill.mpCost);
  check('相手構築: 属性・HP・攻撃力・MP・速さを再現する',
    enemy1.type.element === 'dark' && enemy1.maxHp === 300 && enemy1.type.atk === 55
    && enemy1.arenaMp === 40 && enemy1.arenaMaxMp === 40 && enemy1.arenaSpeed === snap1.spd);
  check('相手構築: 名前は相手の名前', enemy1.type.name === 'チョコ');
  check('相手構築: 捕獲不可・通常報酬なし', enemy1.type.uncatchable === true && enemy1.rewardExpMult === 0 && enemy1.rewardCoinMult === 0);

  // 進化: evolvedフラグと進化名の両経路
  const snapEvo = OH.fighterSnapshot({
    name: 'ビター', typeRef: { name: 'チョコドロップ', element: 'dark' }, typeName: 'チョコドロップ',
    element: 'dark', level: 30, maxHp: 400, hp: 400, atk: 70, maxMp: 40, mp: 40, evolved: true,
  });
  const enemyEvo = OH.buildArenaEnemy(snapEvo, 0);
  const baseChoco = window.ENEMY_TYPES.find(t => t.name === 'チョコドロップ');
  check('相手構築: 進化は evolvedBuild で構築する', enemyEvo.arenaEvolved === true && enemyEvo.type.build !== baseChoco.build);
  const enemyByEvoName = OH.buildArenaEnemy({ typeName: 'ビターチョコドロップ', name: 'ビター2', level: 30, maxHp: 400, hp: 400, atk: 70, maxMp: 40, mp: 40, exp: 0 }, 0);
  check('相手構築: 進化名でも種族が引ける', enemyByEvoName.arenaEvolved === true && enemyByEvoName.type.name === 'ビター2');

  // お絵かき: drawnVisual から buildDrawnAllyModel で構築する
  let drawnBuildArg = null;
  window.buildDrawnAllyModel = (visual) => { drawnBuildArg = visual; return { drawnMarker: visual.primaryColor }; };
  const snapDrawn = OH.fighterSnapshot({
    name: 'ぷりんまる', isDrawnAlly: true, element: 'water', level: 15, maxHp: 220, hp: 220, atk: 40, maxMp: 35, mp: 35,
    typeRef: {
      name: 'ぷりんまる', element: 'water',
      skillProfile: { role: 'heal', name: 'ぷるぷるケア', healPct: 0.3, target: 'single', mpCost: 7, effectElement: 'water', motion: 'heal', desc: '回復する' },
      drawnVisual: { primaryElement: 'water', secondaryElement: null, primaryColor: 0x3366cc, secondaryColor: 0x99ccff, aspect: 1.1, coverage: 0.6, spikeCount: 2 },
    },
  });
  check('スナップショットにお絵かき情報が入る', !!snapDrawn.drawn && snapDrawn.drawn.primaryColor === 0x3366cc);
  const enemyDrawn = OH.buildArenaEnemy(snapDrawn, 0);
  const drawnModel = enemyDrawn.type.build();
  check('相手構築: お絵かきは drawnVisual から構築する', enemyDrawn.arenaDrawn === true && !!drawnModel && drawnModel.drawnMarker === 0x3366cc && !!drawnBuildArg);
  check('相手構築: お絵かきの技も再現する', !!enemyDrawn.arenaSkill && enemyDrawn.arenaSkill.name === 'ぷるぷるケア');

  // 不明な種族: types[0]に化けず、名前と属性を保つ
  const enemyUnknown = OH.buildArenaEnemy({
    typeName: '存在しない種族XYZ', name: 'なぞのこ', element: 'light', level: 10, maxHp: 150, hp: 150, atk: 30, maxMp: 20, mp: 20,
    skill: { role: 'attack', name: 'なぞのひかり', dmgMult: 1.2, mpCost: 5, effectElement: 'light' },
  }, 0);
  check('相手構築: 不明な種族でも名前は相手の名前', enemyUnknown.type.name === 'なぞのこ' && enemyUnknown.type.element === 'light');
  check('相手構築: 不明な種族は types[0] のモデルに化けない', enemyUnknown.type.build !== window.ENEMY_TYPES[0].build);
  check('相手構築: 不明な種族でも技は再現する', !!enemyUnknown.arenaSkill && enemyUnknown.arenaSkill.name === 'なぞのひかり');

  // 旧形式(技・属性なし)でも戦える
  const enemyOld = OH.buildArenaEnemy({ typeName: 'チョコドロップ', name: 'チョコ', level: 10, maxHp: 120, hp: 120, atk: 25, maxMp: 30, mp: 30, exp: 0 }, 0);
  check('相手構築: 旧形式でも技が補われる', !!enemyOld.arenaSkill && enemyOld.arenaSkill.name === 'チョコショット' && enemyOld.arenaMp === 30 && enemyOld.maxHp === 120);

  // ---------- 2. H-3: 検証適合・予算ガード・エラー分岐 ----------
  const sanitized = OH.sanitizeArenaSnapshot({
    typeName: 'あ'.repeat(100), name: 'テスト', level: 999, maxHp: 2000000, hp: 9999999,
    atk: 200000, maxMp: -5, mp: 200000, exp: -1,
    skill: { name: '技', mpCost: 999999, desc: 'y'.repeat(25000) },
    drawn: { primaryColor: 1, imageDataUrl: 'data:image/png;base64,' + 'A'.repeat(25000) },
  });
  check('H-3: typeNameは64字以内に丸める', sanitized.typeName.length === 64);
  check('H-3: level/maxHp/hp/atk/maxMp/expを範囲内に丸める',
    sanitized.level === 300 && sanitized.maxHp === 1000000 && sanitized.hp <= 2000000
    && sanitized.atk === 100000 && sanitized.maxMp === 0 && sanitized.exp === 0);
  check('H-3: 任意文字列は20,000字以内、画像は落とす',
    sanitized.skill.desc.length === 20000 && sanitized.skill.mpCost === 100000 && sanitized.drawn.imageDataUrl === undefined);

  const bigSnaps = [0, 1, 2].map(i => ({
    typeName: 'チョコドロップ', name: 'こ' + i, level: 10, maxHp: 100, hp: 100, atk: 10, maxMp: 10, mp: 10, exp: 0,
    drawn: { primaryElement: 'fire', primaryColor: 1, secondaryColor: 2, aspect: 1, coverage: 0.5, spikeCount: 1, imageDataUrl: 'data:image/jpeg;base64,' + 'B'.repeat(19000) },
  }));
  const prepared = OH.prepareArenaParty(bigSnaps);
  const preparedBytes = OH.arenaPartyJsonBytes(prepared);
  const imagesLeft = prepared.filter(s => s.drawn && s.drawn.imageDataUrl).length;
  check('H-3: 予算ガードで30KB以内に収まる', preparedBytes <= 30000, String(preparedBytes));
  check('H-3: 超過分は画像から落とす', imagesLeft < 3, String(imagesLeft));
  check('H-3: partyJsonは32KB以内', preparedBytes <= 32768);

  check('H-3: 400 invalid_party は専用表示', OH.arenaRegisterErrorMessage(400, { errorCode: 'invalid_party' }).includes('登録条件に合いませんでした'));
  check('H-3: 403 save_not_eligible は現行表示', OH.arenaRegisterErrorMessage(403, { errorCode: 'save_not_eligible' }).includes('検証を通っていないため登録できません'));
  check('H-3: 400 その他は汎用表示', OH.arenaRegisterErrorMessage(400, {}).includes('編成データを確認してください'));
  check('H-3: 401 はクラウド案内', OH.arenaRegisterErrorMessage(401, {}).includes('セーブの自動保存を始めると使えます'));

  // 登録ペイロードが検証制約に適合すること(大きなお絵かき画像つき編成)
  window.party = [{
    name: 'でかぷりん', isDrawnAlly: true, element: 'water', level: 15, maxHp: 220, hp: 220, atk: 40, maxMp: 35, mp: 35,
    typeRef: {
      name: 'でかぷりん', element: 'water',
      skillProfile: { role: 'heal', name: 'ぷるぷるケア', healPct: 0.3, target: 'single', mpCost: 7, effectElement: 'water', motion: 'heal', desc: '回復する' },
      drawnVisual: { primaryElement: 'water', secondaryElement: null, primaryColor: 0x3366cc, secondaryColor: 0x99ccff, aspect: 1, coverage: 0.5, spikeCount: 2, imageDataUrl: 'data:image/png;base64,' + 'C'.repeat(30000) },
    },
  }];
  await OH.registerArenaParty();
  const putCall = calls.filter(c => c.includes('PUT') && c.includes('/arena/party')).length;
  check('H-3: 登録APIが呼ばれる', putCall >= 1);
  check('H-3: 登録成功のトーストが出る', document.getElementById('toast').textContent.includes('編成を登録しました'));

  // ---------- 3. 戦闘後HP/MP復元 ----------
  ev(`
    TRAINER.hp = 180; TRAINER.maxHp = 200; TRAINER.mp = 25; TRAINER.maxMp = 30;
    TRAINER.equips = { '頭': null, '服': null, '足': null };
    party.length = 0;
    party.push({ name: 'なかま', typeRef: ENEMY_TYPES[0], element: ENEMY_TYPES[0].element, level: 10,
      hp: 150, maxHp: 200, mp: 20, maxMp: 30, atk: 30, equips: { '頭': null, '服': null, '足': null } });
  `);
  OH.captureArenaPreBattle();
  ev('TRAINER.hp = 5; TRAINER.mp = 0; party[0].hp = 0; party[0].mp = 1;');
  OH.restoreArenaPreBattle();
  check('戦闘後: 味方HP/MPが戦闘前に戻る',
    ev('TRAINER.hp') === 180 && ev('TRAINER.mp') === 25 && ev('party[0].hp') === 150 && ev('party[0].mp') === 20);

  // ---------- 4. アリーナ敵の行動(技・MP・役割) ----------
  // SEはモックAudioContextの範囲外を踏むため無音化する(演出はブラウザ確認側)
  ev('Object.keys(SFX).forEach(k => { if (typeof SFX[k] === "function") SFX[k] = () => {}; });');
  const realRandom = Math.random;
  window.Math.random = () => 0;
  const setupBattle = (enemies) => {
    window.__arenaEnemies = enemies;
    ev(`
      TRAINER.hp = 200; TRAINER.maxHp = 200; TRAINER.mp = 30; TRAINER.maxMp = 30;
      TRAINER.defending = false; TRAINER.defBuffTurns = 0; TRAINER.tauntTurns = 0;
      TRAINER.atkDebuffTurns = 0; TRAINER.bound = false;
      party[0].hp = 200; party[0].maxHp = 200; party[0].mp = 30; party[0].maxMp = 30;
      party[0].defending = false; party[0].defBuffTurns = 0; party[0].tauntTurns = 0;
      party[0].atkDebuffTurns = 0; party[0].bound = false;
      battleState = { enemies: window.__arenaEnemies, targetIdx: 0, isLockedOn: false, forkUsesRemaining: 2, faintedEnemies: [], arenaFaintedEnemies: [] };
      window.battleState = battleState;
      turnQueue = []; pendingActions = []; queuedFighters = [];
    `);
  };
  const mkEnemy = (skill, opts = {}) => OH.buildArenaEnemy({
    typeName: 'チョコドロップ', name: opts.name || 'あいて', element: 'dark', level: 20,
    maxHp: opts.maxHp || 300, hp: opts.maxHp || 300, atk: opts.atk || 40, maxMp: opts.maxMp ?? 40, mp: opts.maxMp ?? 40,
    skill,
  }, 0);
  const aliveFighters = () => ev('getAllFighters().filter(f => f.hp > 0)');

  // 攻撃技: MPを消費して技ダメージ
  const atkEnemy = mkEnemy({ role: 'attack', name: 'テスト技', dmgMult: 1.5, mpCost: 10, effectElement: 'dark', motion: 'spin' });
  setupBattle([atkEnemy]);
  await window.performArenaEnemyAction(atkEnemy, aliveFighters());
  check('敵技: MPが足りると技を使う(MP消費)', atkEnemy.arenaMp === 30, String(atkEnemy.arenaMp));
  check('敵技: 攻撃技で味方HPが減る', ev('TRAINER.hp') < 200, String(ev('TRAINER.hp')));

  // MP不足: 通常攻撃になりMPは減らない
  const poorEnemy = mkEnemy({ role: 'attack', name: 'テスト技', dmgMult: 1.5, mpCost: 10, effectElement: 'dark' }, { maxMp: 5 });
  setupBattle([poorEnemy]);
  await window.performArenaEnemyAction(poorEnemy, aliveFighters());
  check('敵技: MP不足では通常攻撃(MP不変)', poorEnemy.arenaMp === 5 && ev('TRAINER.hp') === 160,
    `mp=${poorEnemy.arenaMp} hp=${ev('TRAINER.hp')}`);

  // 回復技: 傷ついた敵側味方を回復する
  const healer = mkEnemy({ role: 'heal', name: 'いやし', healPct: 0.3, target: 'single', mpCost: 7, effectElement: 'water', motion: 'heal' }, { name: 'かいふくやく' });
  const hurt = mkEnemy({ role: 'attack', name: 'こうげき技', dmgMult: 1.1, mpCost: 5, effectElement: 'dark' }, { name: 'きずついた', maxHp: 200 });
  hurt.hp = 50;
  setupBattle([healer, hurt]);
  await window.performArenaEnemyAction(healer, aliveFighters());
  check('敵技: 回復は傷ついた敵側味方へ', hurt.hp === 110 && healer.arenaMp === 33, `hp=${hurt.hp} mp=${healer.arenaMp}`);

  // 復活技: 倒れた味方を復活させ、再復活はしない
  const reviver = mkEnemy({ role: 'revive', name: 'ふっかつ', revivePct: 0.55, mpCost: 13, effectElement: 'light', motion: 'revive' }, { name: 'ふっかつやく' });
  const fallen = mkEnemy({ role: 'attack', name: 'こうげき技', dmgMult: 1.1, mpCost: 5, effectElement: 'dark' }, { name: 'たおれた', maxHp: 200 });
  fallen.hp = 0; fallen.alive = false;
  setupBattle([reviver]);
  ev('battleState.arenaFaintedEnemies = [window.__arenaEnemies[0]];');
  window.__fallen = fallen;
  ev('battleState.arenaFaintedEnemies = [window.__fallen];');
  await window.performArenaEnemyAction(reviver, aliveFighters());
  check('敵技: 復活は倒れた味方へ', fallen.hp === 110 && ev('battleState.enemies.includes(window.__fallen)'), String(fallen.hp));
  fallen.hp = 0; fallen.alive = false;
  ev('battleState.enemies = [battleState.enemies[0]]; battleState.arenaFaintedEnemies = [window.__fallen];');
  await window.performArenaEnemyAction(reviver, aliveFighters());
  check('敵技: 復活は1体1回まで', fallen.hp === 0, String(fallen.hp));

  // バフ技
  const buffer = mkEnemy({ role: 'buff', name: 'まもり', defBuffMult: 0.7, buffTurns: 3, mpCost: 9, effectElement: 'nature', motion: 'buff' }, { name: 'まもりやく' });
  setupBattle([buffer]);
  await window.performArenaEnemyAction(buffer, aliveFighters());
  check('敵技: バフが敵側にかかる', buffer.defBuffMult === 0.7 && buffer.defBuffTurns === 3,
    `mult=${buffer.defBuffMult} turns=${buffer.defBuffTurns}`);

  // 挑発技
  const taunter = mkEnemy({ role: 'taunt', name: 'かまえ', tauntTurns: 3, selfDefBuffMult: 0.55, mpCost: 8, effectElement: 'nature', motion: 'guard' }, { name: 'たてやく' });
  const other = mkEnemy({ role: 'attack', name: 'こうげき技', dmgMult: 1.1, mpCost: 5, effectElement: 'dark' }, { name: 'もう1体' });
  setupBattle([other, taunter]);
  await window.performArenaEnemyAction(taunter, aliveFighters());
  check('敵技: 挑発で対象が寄り防御も上がる',
    taunter.tauntTurns === 3 && taunter.defBuffMult === 0.55 && ev('battleState.targetIdx') === 1,
    `taunt=${taunter.tauntTurns} idx=${ev('battleState.targetIdx')}`);

  // デバフ技
  const debuffer = mkEnemy({ role: 'debuff', name: 'のろい', atkDebuffMult: 0.6, debuffTurns: 2, hitRate: 1, mpCost: 9, effectElement: 'dark', motion: 'debuff' }, { name: 'のろいやく' });
  setupBattle([debuffer]);
  await window.performArenaEnemyAction(debuffer, aliveFighters());
  check('敵技: デバフが味方にかかる', ev('TRAINER.atkDebuffTurns') === 2 && ev('TRAINER.atkDebuffMult') === 0.6,
    `turns=${ev('TRAINER.atkDebuffTurns')}`);

  // 速さ: 行動順に arenaSpeed が使われる
  const speedy = mkEnemy({ role: 'attack', name: 'こうげき技', dmgMult: 1.1, mpCost: 5, effectElement: 'dark' }, { name: 'はやい' });
  speedy.arenaSpeed = 33;
  setupBattle([speedy]);
  const actions = ev('buildEnemyActions()');
  check('敵の速さ: arenaSpeed が行動順に使われる', actions.length === 1 && actions[0].speed === 33, String(actions[0] && actions[0].speed));

  // ---------- 5. コマンド無効化(アイテム/捕獲/にげる/栄養コンボ、総攻撃は可) ----------
  setupBattle([mkEnemy({ role: 'attack', name: 'こうげき技', dmgMult: 1.1, mpCost: 5, effectElement: 'dark' })]);
  check('アリーナ判定が立つ', ev('isArenaBattle()') === true);
  ev('setActionButtons(true);');
  check('無効化: アイテム・捕獲・にげるが押せない',
    document.getElementById('btn-item').disabled === true
    && document.getElementById('btn-capture').disabled === true
    && document.getElementById('btn-run').disabled === true);
  check('無効化: 通常の総攻撃ボタンは押せる', document.getElementById('btn-all-out').disabled === false);
  ev('activeFighter = getAllFighters()[0]; turnQueue = getAllFighters().slice(1); nutrientBuffer.length = 0; nutrientBuffer.push(Object.keys(NUTRIENT_NAMES)[0]); updateNutritionBattleUI(); updateCommandUI();');
  check('無効化: 栄養コンボ(特殊必殺技)だけ使えない',
    document.getElementById('btn-nutrition-all-out').classList.contains('is-unavailable')
    && !document.getElementById('btn-normal-all-out').classList.contains('is-unavailable'));
  check('無効化: 栄養コンボのキュー投入も止まる', ev('queueAllOut(true)') === false);
  check('無効化: 捕獲表示が「弁当につめられない」になる',
    document.getElementById('capture-text').textContent === '弁当につめられない');
  window.Math.random = realRandom;

  // BGM: アリーナはボス系BGM(boss3)を流す(ソース確認)
  const battleUiSrc = fs.readFileSync(path.join(root, 'js/battle-ui.ts'), 'utf8');
  check('BGM: アリーナ分岐で fight を流す', battleUiSrc.includes('isArenaBattle') && battleUiSrc.includes('BGM_PATHS.fight'));

  // ---------- 6. PvP部屋コード(H-1/H-2) ----------
  const PRC = window.PvpRoomCode;
  let genOk = true;
  for (let i = 0; i < 20; i++) {
    const code = PRC.generate();
    if (code.length !== 6 || ![...code].every(ch => PRC.alphabet.includes(ch))) genOk = false;
  }
  check('PvP: 生成コードは6文字で生成集合内', genOk);
  check('PvP: 旧4文字コードは受け付けない', PRC.validate('ab23').ok === false && PRC.validate('ab23').reason.includes('6文字'));
  check('PvP: 6文字コードを受け付ける', PRC.validate('ABC234').ok === true);
  check('PvP: 短すぎるコードは理由付きで拒否', PRC.validate('AB2').ok === false && PRC.validate('AB2').reason.includes('6文字'));
  check('PvP: 長すぎるコードは理由付きで拒否', PRC.validate('ABC2345').ok === false && PRC.validate('ABC2345').reason.includes('6文字'));
  check('PvP: 使えない文字は理由付きで拒否', PRC.validate('AB-234').ok === false && PRC.validate('AB-234').reason.includes('「-」'));
  check('PvP: 協力側と理由文が同じ作法',
    window.CoopBattle._validateCode('AB1').reason === PRC.validate('AB2').reason);
  // PvP封筒形式: relay封筒はほどいて中身だけを処理する
  const unwrapped = PRC.unwrapEnvelope({ type: 'relay', from: 'm2', data: { t: 'move', x: 1 } });
  check('PvP封筒: relay封筒をほどける', !!unwrapped && unwrapped.t === 'move' && unwrapped.x === 1);
  check('PvP封筒: 旧形式はそのまま通る', PRC.unwrapEnvelope({ t: 'move' }).t === 'move');
  check('PvP封筒: 文字列dataの偽装は無視する', PRC.unwrapEnvelope({ type: 'relay', from: 'm2', data: 'start' }) === null);
  check('PvP封筒: t無しdataは無視する', PRC.unwrapEnvelope({ type: 'relay', from: 'm2', data: { x: 1 } }) === null);

  // ---------- 8. みんなと対戦の体験(検索の間・履歴・制限時間・順位変化) ----------
  // 履歴タブを開くと対戦履歴(防衛側を含む)が出る
  // 2026/12/10 追加(監視係の指摘): 初回案内→返事→アリーナ画面が開く流れを明示確認する
  const guideFlagBefore = !!(window.storyFlags && window.storyFlags.arenaFirstGuideChoice);
  OH.openArena();
  // 2026/12/09 追加(会話選択肢の拡大): 初回は案内会話を先に流すので、選んで進める
  let guideChoiceSeen = false;
  // 回数上限(40回×60ms=2.4秒)ではなく時間予算で捌く(負荷で会話描画が遅れても進められる)
  const guideDeadline = Date.now() + 20000;
  while (Date.now() < guideDeadline) {
    const m = document.getElementById('arena-modal');
    if (m && m.hidden === false) break;
    if (window.dialogueChoiceOpen) {
      guideChoiceSeen = true;
      const opt = document.querySelector('#dialogue-choice-options button[data-idx="0"]');
      if (opt) opt.click();
    } else if (typeof window.advanceDialogue === 'function') {
      window.advanceDialogue();
    }
    await sleep(60);
  }
  check('初回案内: 案内会話の返事(選択肢)が出る', guideFlagBefore || guideChoiceSeen);
  // 最後のクリックで開く場合、ループ直後の即時判定では表示が間に合わないことがある
  await waitFor('アリーナ画面', () => document.getElementById('arena-modal').hidden === false);
  check('初回案内: 返事を選ぶとアリーナ画面が開く',
    document.getElementById('arena-modal').hidden === false);
  check('初回案内: 既読フラグが立って次回は案内を流さない',
    !!(window.storyFlags && window.storyFlags.arenaFirstGuideChoice));
  // 2026/12/12 作り直し: 履歴はタブで切り替える
  await waitFor('アリーナのタブ', () => !!document.querySelector('#arena-modal .arena-screen-tab[data-tab-key="history"]'));
  document.querySelector('#arena-modal .arena-screen-tab[data-tab-key="history"]').click();
  await waitFor('対戦履歴', () => document.body.textContent.includes('あなたの編成が戦いました'));
  check('履歴: 自分の編成が戦った分が見える',
    document.body.textContent.includes('あなたの編成が戦いました') && document.body.textContent.includes('ライバル'));
  check('履歴: 名前が空の相手は「なまえのないプレイヤー」と出る',
    document.body.textContent.includes('なまえのないプレイヤー'));
  check('履歴: 自分が挑戦した分も見える',
    document.body.textContent.includes('あなたが挑戦しました'));

  // 相手検索: 経過秒とキャンセルが出て、キャンセルでホームへ戻る
  document.querySelector('#arena-modal .arena-screen-tab[data-tab-key="battle"]').click();
  await waitFor('対戦画面', () => [...document.querySelectorAll('#arena-modal button')].some(b => b.textContent === '対戦相手を探す'));
  const findBtn2 = [...document.querySelectorAll('#arena-modal button')].find(b => b.textContent === '対戦相手を探す');
  check('検索: 対戦相手を探すボタンがある', !!findBtn2);
  findBtn2.click();
  await waitFor('検索中表示', () => document.body.textContent.includes('相手を探しています'));
  check('検索: 経過秒が表示される',
    !!document.querySelector('.arena-searching-count') && document.querySelector('.arena-searching-count').textContent.includes('秒'));
  const cancelBtn = [...document.querySelectorAll('#arena-modal button')].find(b => b.textContent === 'キャンセル');
  check('検索: キャンセルボタンがある', !!cancelBtn);
  cancelBtn.click();
  await waitFor('キャンセルでホームへ', () => !!document.querySelector('#arena-modal .arena-screen-tab.active[data-tab-key="battle"]'));
  check('検索: キャンセルでホーム(対戦画面)へ戻る', !!document.querySelector('#arena-modal .arena-screen-tab.active[data-tab-key="battle"]'));

  // コマンド制限時間60秒: ラウンド開始でタイマーが動き、切れるとぼうぎょで実行される
  const timerEnemy = mkEnemy({ role: 'attack', name: 'テスト技', dmgMult: 1.2, mpCost: 10, effectElement: 'dark', motion: 'spin' });
  setupBattle([timerEnemy]);
  ev('startRound()');
  await waitFor('制限時間表示', () => {
    const chip = document.getElementById('arena-timer-chip');
    return chip && chip.style.display !== 'none' && chip.textContent.includes('残り');
  });
  check('制限時間: コマンド残り秒数が表示される', true);
  check('制限時間: タイマーが動いている', ev('arenaCommandTimerState().active') === true);
  ev('arenaExpireCommandTimer()');
  await waitFor('時間切れぼうぎょ', () => ev('TRAINER.defending') === true);
  check('制限時間: 切れると選んでいない味方がぼうぎょする', ev('TRAINER.defending') === true);
  await waitFor('次ラウンドの制限時間開始', () => ev('arenaCommandTimerState().active') === true);

  // VS画面: 相手が決まった瞬間に登場演出が出て、タップでVS画面へ進む
  ev('TRAINER.spd = 30; party[0].spd = 25;');
  const findBtn3 = [...document.querySelectorAll('#arena-modal button')].find(b => b.textContent === '対戦相手を探す');
  findBtn3.click();
  await waitFor('登場演出', () => {
    const el = document.getElementById('arena-found');
    return el && el.textContent.includes('相手が見つかりました');
  });
  check('登場演出: 相手名と強さと先攻が出る',
    document.getElementById('arena-found').textContent.includes('ライバルの編成')
    && document.getElementById('arena-found').textContent.includes('Lv合計')
    && document.getElementById('arena-found').textContent.includes('すばやさ有利：あなた'));
  document.getElementById('arena-found').click();
  await waitFor('VS画面', () => [...document.querySelectorAll('#arena-modal button')].some(b => b.textContent === '戦う'));
  check('VS: 両編成の強さ(Lv合計)が出る',
    document.body.textContent.includes('Lv合計 42') && document.body.textContent.includes('Lv合計'));
  check('VS: すばやさ有利が分かる', document.body.textContent.includes('すばやさ有利：あなた'));
  check('VS: 相手名があるときは名前の編成と出る', document.body.textContent.includes('ライバルの編成'));
  check('VS: 先攻と後攻のバッジが両側に出る',
    document.querySelector('.arena-vs-mine .arena-vs-firstmove')?.textContent === '先攻'
    && document.querySelector('.arena-vs-opponent .arena-vs-firstmove')?.textContent === '後攻');
  const oppFirstCard = document.querySelector('.arena-vs-opponent .arena-fighter-card');
  const myFirstCard = document.querySelector('.arena-vs-mine .arena-fighter-card');
  check('VS: 両列の先頭カードの上端がそろう',
    !!oppFirstCard && !!myFirstCard
    && Math.abs(oppFirstCard.getBoundingClientRect().top - myFirstCard.getBoundingClientRect().top) <= 2,
    `${oppFirstCard?.getBoundingClientRect().top} vs ${myFirstCard?.getBoundingClientRect().top}`);
  check('VS: 戦う/やめるは中央に並ぶ',
    fs.readFileSync(path.join(root, 'css/style.css'), 'utf8').includes('.arena-actions { display: flex; gap: 10px; flex-wrap: wrap; justify-content: center;')
    && document.querySelector('.arena-actions .arena-fight-btn')?.textContent === '戦う');
  const oppStats = [...document.querySelectorAll('.arena-vs-opponent .arena-fighter-stats')].map(el => el.textContent);
  check('VS: 相手カードのHPが現在/最大の形で出る',
    oppStats.length === 2 && oppStats.every(t => /HP \d+\/\d+/.test(t)) && oppStats.some(t => t.includes('HP 300/300')),
    oppStats.join(' | '));
  const myStats = [...document.querySelectorAll('.arena-vs-mine .arena-fighter-stats')].map(el => el.textContent);
  check('VS: 自分カードのHPも現在/最大の形でそろう',
    myStats.length > 0 && myStats.every(t => /HP \d+\/\d+/.test(t)),
    myStats.join(' | '));

  // 表示名が空の相手: 「あいての編成」ではなく名前が無いことが分かる表示になる
  const backBtn = [...document.querySelectorAll('#arena-modal button')].find(b => b.textContent === 'やめる');
  backBtn.click();
  await waitFor('VSからホームへ', () => !!document.querySelector('#arena-modal .arena-screen-tab.active[data-tab-key="battle"]'));
  mockOpponentName = '';
  const findBtn4 = [...document.querySelectorAll('#arena-modal button')].find(b => b.textContent === '対戦相手を探す');
  findBtn4.click();
  await waitFor('名前なし登場演出', () => {
    const el = document.getElementById('arena-found');
    return el && el.textContent.includes('なまえのないプレイヤーの編成');
  });
  document.getElementById('arena-found').click();
  await waitFor('名前なしVS画面', () => [...document.querySelectorAll('#arena-modal button')].some(b => b.textContent === '戦う')
    && document.body.textContent.includes('なまえのないプレイヤーの編成'));
  check('VS: 名前が空の相手は「なまえのないプレイヤーの編成」と出る',
    document.body.textContent.includes('なまえのないプレイヤーの編成')
    && !document.body.textContent.includes('あいての編成'));
  ev('window.__realStartBattle = window.startBattle; window.startBattle = (seed) => { window.__arenaSeed = seed; };');
  const fightBtn = [...document.querySelectorAll('#arena-modal button')].find(b => b.textContent === '戦う');
  fightBtn.click();
  await waitFor('戦闘開始', () => !!ev('window.__arenaSeed'));
  check('戦闘開始: 登場演出は二重に出ない',
    !document.getElementById('arena-found') && !document.getElementById('arena-entrance'));
  ev('window.startBattle = window.__realStartBattle;');

  // 登場演出はタップしなくても1〜2秒で自動でVS画面へ進む
  ev('window.onlineOpenArena();');
  await waitFor('ホームへ戻る', () => [...document.querySelectorAll('#arena-modal button')].some(b => b.textContent === '対戦相手を探す'));
  [...document.querySelectorAll('#arena-modal button')].find(b => b.textContent === '対戦相手を探す').click();
  await waitFor('登場演出(自動進行確認)', () => !!document.getElementById('arena-found'));
  const introShownAt = Date.now();
  await waitFor('VS画面(自動進行)', () => [...document.querySelectorAll('#arena-modal button')].some(b => b.textContent === '戦う'), 8000);
  const autoMs = Date.now() - introShownAt;
  check('登場演出: 1〜2秒で自動で進む', autoMs >= 1000 && autoMs <= 3500, `${autoMs}ms`);

  // 結果表示: 順位の変化が出る
  ev('onlineArenaRankBeforeBattle = 5;');
  OH.showArenaResult('win', { ok: true, rewardCoins: 50, wins: 4, losses: 1 });
  await waitFor('順位変化表示', () => {
    const el = document.querySelector('.arena-result-rank');
    return el && el.textContent.includes('順位');
  });
  check('結果: 順位の変化が表示される',
    document.querySelector('.arena-result-rank').textContent.includes('5位 → 2位'),
    document.querySelector('.arena-result-rank').textContent);
  check('結果: 名前が空の相手は「なまえのないプレイヤーの編成との対戦」と出る',
    document.body.textContent.includes('なまえのないプレイヤーの編成との対戦'));

  const codeInput = document.getElementById('pvp-room-code');
  check('PvP: 入力欄の上限は6文字', codeInput.maxLength === 6);
  codeInput.value = 'ab-23x7';
  codeInput.dispatchEvent(new window.Event('input', { bubbles: true }));
  check('PvP: 入力時に大文字化＋文字種フィルタ', codeInput.value === 'AB23X7', codeInput.value);

  // 参加: 不正コードは送信前に理由表示、正しいコードは接続する
  const wsUrls = [];
  const wsListeners = {};
  window.WebSocket = class {
    constructor(url) { wsUrls.push(String(url)); this.readyState = 0; }
    addEventListener(type, fn) { wsListeners[type] = fn; }
    close() {}
  };
  codeInput.value = 'AB';
  document.getElementById('pvp-join-room').click();
  check('PvP: 不正コードは接続せず理由を表示',
    wsUrls.length === 0 && document.getElementById('pvp-room-status').textContent.includes('6文字'),
    document.getElementById('pvp-room-status').textContent);
  codeInput.value = 'ab23';
  document.getElementById('pvp-join-room').click();
  check('PvP: 旧4文字コードでは接続しない', wsUrls.length === 0, wsUrls.join(','));
  codeInput.value = 'abc234';
  document.getElementById('pvp-join-room').click();
  check('PvP: 6文字コードで接続できる(大文字化・封筒形式)', wsUrls.length === 1 && wsUrls[0].includes('code=ABC234') && wsUrls[0].includes('fmt=envelope'), wsUrls.join(','));
  // 1007切断: 部屋コード不正と表示する
  if (wsListeners.close) wsListeners.close({ code: 1007 });
  check('PvP: 1007は「部屋コードが正しくありません」と表示',
    document.getElementById('pvp-room-status').textContent.includes('部屋コードが正しくありません'),
    document.getElementById('pvp-room-status').textContent);

  console.log(`\n結果: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.log('テスト失敗: ' + e.message); console.log(e.stack);
  console.log(`\n結果: ${passed} passed, ${failed + 1} failed`);
  process.exit(1);
});
