/**
 * test/test_allout_single_target.js — 総攻撃は単体攻撃の回帰チェック (2026/12/07 仕様確定)
 * 仕様(ユーザー確定): 総攻撃は全体攻撃ではなく、選んでいる敵1体への単体攻撃。
 * - 通常総攻撃: ロックの有無にかかわらず、押した時点で選ばれていた敵に全員で集中する。
 *   2026/12/10 仕様変更: 対象が倒れたら次の敵へ乗り換えず、総攻撃はそこで終了する。
 * - 特殊総攻撃(連携攻撃): coopPickTarget で1体だけを狙い、ダメージはその敵だけに入る。
 *   2026/12/10 仕様変更: 途中で倒れたら乗り換えずに終了する(全体には当たらない)。
 * 実行方法: node test/test_allout_single_target.js
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const commands = fs.readFileSync(path.join(root, 'js', 'battle-commands.ts'), 'utf8');
const coop = fs.readFileSync(path.join(root, 'js', 'battle-coop.ts'), 'utf8');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// --- 通常総攻撃 ---
const fnMatch = commands.match(/async function executeAllOutAttack\([\s\S]*?\n}\n/);
check('executeAllOutAttack が見つかる', !!fnMatch);
const body = fnMatch ? fnMatch[0] : '';

check('分散ローテーション(enemyRotation)が無い', !/enemyRotation/.test(body),
  'ロックなしで敵を順番に分散して狙う処理が残っている');
check('押した時点の選択対象を集中先にする(focusEnemyAtStart)', /focusEnemyAtStart/.test(body));
check('集中先が倒れたら総攻撃は終了する(乗り換えない)', !/focusTarget = aliveEnemies\[0\]/.test(body) && /focusTarget\.hp <= 0[\s\S]{0,200}?break;/.test(body));
check('ダメージは集中先の敵だけに入る', /target\.hp -= dmg/.test(body) && !/enemies\.forEach\([^)]*hp -=/.test(body));

// --- 特殊総攻撃(連携攻撃) ---
check('連携攻撃の対象は coopPickTarget で1体に決まる', /function coopPickTarget/.test(coop) && /let target = coopPickTarget\(lockedTarget\)/.test(coop));
check('連携攻撃のダメージは対象1体だけに入る', /target\.hp -= row\.dmg/.test(coop) && /target\.hp -= plan\.finisher/.test(coop));
check('連携攻撃に全体ダメージのループが無い', !/enemies\.forEach\([^)]*hp -=/.test(coop) && !/aliveEnemies\.forEach/.test(coop));
check('対象が倒れたら乗り換えずに終了する(retargetCoopIfNeededが無い)', !/retargetCoopIfNeeded/.test(coop) && /coopTargetAlive/.test(coop));

// =========================================================
// 挙動チェック: 実際の関数を jsdom 上で動かし、敵3体のHPの減り方で単体か確かめる
// (起動方法は test_coop_attack.js と同じ)
// =========================================================
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');

const htmlContent = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const mainTs = fs.readFileSync(path.join(root, 'src/main.ts'), 'utf8');
const scriptListMatch = mainTs.match(/const legacyScripts = \[([\s\S]*?)\];/);
if (!scriptListMatch) { console.error('legacyScripts not found'); process.exit(1); }
const legacyScripts = scriptListMatch[1].replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
  .split(',').map(s => s.trim().replace(/['"]/g, '')).filter(Boolean);

const dom = new JSDOM(htmlContent, { url: 'http://localhost:5173/', runScripts: 'dangerously', pretendToBeVisual: true });
const { window } = dom;
window.requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 16); // 2026/12/16 追随: rAFは時刻引数を渡す
window.cancelAnimationFrame = (id) => clearTimeout(id);
window.performance = performance;
window.matchMedia = (query) => ({ matches: false, media: query, onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false });
const mockAudioParam = { value: 1, setValueAtTime: () => {}, linearRampToValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} };
window.AudioContext = class {
  constructor() { this.destination = {}; this.currentTime = 0; }
  createGain() { return { gain: mockAudioParam, connect: function () { return this; } }; }
  createOscillator() { return { start: () => {}, stop: () => {}, connect: function () { return this; }, frequency: mockAudioParam }; }
  createBuffer() { return { getChannelData: () => new Float32Array(1) }; }
  createBiquadFilter() { return { type: 'lowpass', frequency: mockAudioParam, connect: function () { return this; } }; }
  createBufferSource() { return { start: () => {}, stop: () => {}, connect: function () { return this; } }; }
};
window.webkitAudioContext = window.AudioContext;
window.HTMLMediaElement.prototype.play = () => Promise.resolve();
window.HTMLMediaElement.prototype.pause = () => {};
window.HTMLMediaElement.prototype.load = () => {};
window.Image = class { constructor() { this.src = ''; setTimeout(() => { if (this.onload) this.onload(); }, 1); } };
window.HTMLCanvasElement.prototype.getContext = function (type) {
  if (type === '2d') return { fillRect: () => {}, clearRect: () => {}, strokeRect: () => {}, getImageData: () => ({ data: new Uint8ClampedArray(4) }), putImageData: () => {}, createImageData: () => [], setTransform: () => {}, drawImage: () => {}, save: () => {}, fillText: () => {}, restore: () => {}, beginPath: () => {}, moveTo: () => {}, lineTo: () => {}, closePath: () => {}, stroke: () => {}, fill: () => {}, arc: () => {}, measureText: () => ({ width: 10 }), transform: () => {}, rect: () => {}, clip: () => {} };
  return null;
};

for (const relPath of legacyScripts) {
  const fullPath = path.join(root, relPath);
  if (!fs.existsSync(fullPath)) continue;
  const rawCode = fs.readFileSync(fullPath, 'utf8');
  let jsCode = rawCode;
  if (relPath.endsWith('.ts')) {
    try { jsCode = transformSync(fullPath, rawCode).code; } catch (e) { continue; }
  }
  try {
    const scriptEl = window.document.createElement('script');
    scriptEl.textContent = jsCode;
    window.document.head.appendChild(scriptEl);
    if (relPath.includes('three.min.js') && window.THREE) {
      window.THREE.WebGLRenderer = function (opts) {
        return { domElement: (opts && opts.canvas) || window.document.createElement('canvas'), setSize: () => {}, setPixelRatio: () => {}, getPixelRatio: () => 1, setClearColor: () => {}, getClearColor: () => new window.THREE.Color(0), getClearAlpha: () => 1, render: () => {}, dispose: () => {}, shadowMap: { enabled: false }, outputEncoding: 3001, capabilities: { isWebGL2: false }, getSize: (t) => { if (t) { t.x = 800; t.y = 600; return t; } return { width: 800, height: 600 }; }, getDrawingBufferSize: (t) => { if (t) { t.x = 800; t.y = 600; return t; } return { width: 800, height: 600 }; }, setRenderTarget: () => {}, getRenderTarget: () => null, clear: () => {}, getContext: () => ({}) };
      };
    }
  } catch (err) { /* 起動時エラーは対象外(対象範囲の挙動だけを見る) */ }
}

(async () => {
  const ev = (code) => window.eval(code);
  ev(`
    var __clock = { t: 100000 };
    battleNow = () => __clock.t;
    wait = (ms) => { __clock.t += Math.max(1, ms * 0.6); return Promise.resolve(); };
    var __logs = [];
    window.__battleStatusSink = (m) => { __logs.push(String(m)); };
    updateAllyHpList = () => {}; updateHpBar = () => {};
    var __defeated = [];
    handleEnemyDefeated = (e) => { e.defeatHandled = true; __defeated.push(e); };
    window.showDamagePopup = () => {};
    window.triggerHitReaction = () => {};
    window.triggerBattleFlash = () => {};
    window.triggerCameraShake = () => {};
    window.spawnElementEffect = () => {};
    window.triggerShockwave = () => {};
    window.triggerSkillBurst = () => {};
    window.triggerSettleBounce = () => {};
    triggerSettleBounce = () => {};
    var __mesh = (x, z, scale) => ({ position: { x, y: 0, z, set(a, b, c) { this.x = a; this.y = b; this.z = c; } },
      rotation: { x: 0, y: Math.PI }, scale: { x: scale, y: scale, z: scale, set(a, b, c) { this.x = a; this.y = b; this.z = c; } },
      userData: { baseX: x, baseZ: z, baseScale: scale } });
    var __F = (name, atk) => ({ name, atk, hp: 50, maxHp: 50, mp: 5, maxMp: 5, element: 'light', typeRef: { name }, atkBuffTurns: 0, atkDebuffTurns: 0 });
    var __fighters = [__F('主人公', 20), __F('にく', 12), __F('さかな', 10)];
    var __meshes = __fighters.map((f, i) => __mesh(-1.5 + i * 1.5, 0.2, 0.6));
    var __E = (name, x) => ({ hp: 1000, maxHp: 1000, alive: true, type: { name, element: 'nature' }, defBuffTurns: 0, atkDebuffMult: 1, atkDebuffTurns: 0, bound: false, defeatHandled: false, __x: x });
    var __enemies = [__E('敵A', -1.2), __E('敵B', 0.4), __E('敵C', 1.8)];
    var __enemyMeshes = __enemies.map(e => __mesh(e.__x, -2.2, 1));
    battleState = { enemies: __enemies, targetIdx: 1, isLockedOn: false };
    window.currentEnemy = () => battleState.enemies[battleState.targetIdx];
    window.enemyMeshFor = (e) => __enemyMeshes[__enemies.indexOf(e)] || null;
    findModelFor = (f) => __meshes[__fighters.indexOf(f)] || null;
    window.findModelFor = findModelFor;
    fighterCritChance = () => 0;
    window.checkFreshnessImpairment = () => null;
    window.getFreshnessAtkMult = () => 1;
    window.computeSizePullbackFromEnemyBounds = () => 0;
    window.battleScene = { add() {}, remove() {} };
    var __reset = () => { __enemies.forEach(e => { e.hp = 1000; e.maxHp = 1000; e.defeatHandled = false; e.atkDebuffMult = 1; e.atkDebuffTurns = 0; e.defBuffMult = 1; e.defBuffTurns = 0; e.bound = false; }); __defeated.length = 0; __clock.t = 100000; };
    var __hps = () => __enemies.map(e => e.hp).join(',');
  `);

  // Case A: 通常総攻撃(ロックなし、選択は敵B)。全員が敵Bだけを攻撃する。
  ev('__reset(); nutrientBuffer.length = 0; battleState.targetIdx = 1; battleState.isLockedOn = false; queuedAllOutLockedTarget = __enemies[1]; queuedAllOutWasLocked = false;');
  await ev('executeAllOutAttack(__fighters, false, null)');
  check('挙動A: 通常総攻撃(ロックなし)は選択中の敵Bだけに当たる',
    ev('__enemies[1].hp') < 1000 && ev('__enemies[0].hp') === 1000 && ev('__enemies[2].hp') === 1000,
    'hps=' + ev('__hps()'));

  // Case B: 特殊総攻撃(連携攻撃、ロック対象は敵C)。敵Cだけに当たる。
  ev('__reset(); nutrientBuffer.length = 0; addNutrient("protein"); battleState.targetIdx = 2; battleState.isLockedOn = true; queuedAllOutLockedTarget = __enemies[2]; queuedAllOutWasLocked = true;');
  await ev('executeAllOutAttack(__fighters, true, null)');
  check('挙動B: 特殊総攻撃(連携攻撃)はロック対象の敵Cだけに当たる',
    ev('__enemies[2].hp') < 1000 && ev('__enemies[0].hp') === 1000 && ev('__enemies[1].hp') === 1000,
    'hps=' + ev('__hps()'));

  // Case C: 通常総攻撃で対象(敵B)が途中で倒れたら、総攻撃はそこで終了する。
  // 2026/12/10 仕様変更: 次の生存敵(敵A)へ乗り換えず、敵A・敵Cには当たらない。
  ev('__reset(); __enemies[1].hp = 5; nutrientBuffer.length = 0; battleState.targetIdx = 1; battleState.isLockedOn = false; queuedAllOutLockedTarget = __enemies[1]; queuedAllOutWasLocked = false;');
  await ev('executeAllOutAttack(__fighters, false, null)');
  check('挙動C: 対象が途中で倒れたら総攻撃は終了し、他の敵には当たらない',
    ev('__enemies[1].hp') <= 0 && ev('__enemies[0].hp') === 1000 && ev('__enemies[2].hp') === 1000,
    'hps=' + ev('__hps()'));

  console.log(`総攻撃単体チェック: ${failed ? failed + ' failed' : 'all passed'}`);
  // jsdom 上のゲーム側タイマーがイベントループを掴んだままになるため、明示的に終了する
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('挙動チェックで例外:', e && e.stack || e); process.exit(1); });
