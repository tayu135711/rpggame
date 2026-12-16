/**
 * test/test_allout_end_on_kill.js — 総攻撃の終了条件と強さの回帰チェック (2026/12/10 仕様変更)
 * 仕様(ユーザー決定):
 * - 総攻撃は選んだ対象に集中し、対象が倒れたら総攻撃はそこで終了する(次の敵へ乗り換えない)。
 *   余った味方の攻撃は行わない。連携攻撃も同じ(対象死亡で残りの突撃・フィニッシュは行わない)。
 * - 総攻撃の1撃は通常攻撃と同水準(ALL_OUT_DAMAGE_MULT=1.0、2026/12/11 ユーザー要望)。
 *   合計は同帯の雑魚HP中央の119〜202%・ボスHPの4〜31%(実測 scripts/measure-allout-power.mjs)。
 *   連携攻撃の基礎倍率は COOP_ALL_OUT_BASE_MULT=0.5 に分け、標準ケースで通常総攻撃の約1.75倍。
 * - 終了時のロック復元: 対象が倒れていたら次の生存敵へ移し、ロックは外れる(既存維持)。
 * 実行方法: node test/test_allout_end_on_kill.js
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const commands = fs.readFileSync(path.join(root, 'js', 'battle-commands.ts'), 'utf8');
const coop = fs.readFileSync(path.join(root, 'js', 'battle-coop.ts'), 'utf8');
const config = fs.readFileSync(path.join(root, 'js', 'config.ts'), 'utf8');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// --- 静的チェック ---
check('ALL_OUT_DAMAGE_MULT が 1.0 で config に定義されている', /const ALL_OUT_DAMAGE_MULT = 1\.0/.test(config));
check('COOP_ALL_OUT_BASE_MULT が 0.5 で config に定義されている', /const COOP_ALL_OUT_BASE_MULT = 0\.5/.test(config));
const fnMatch = commands.match(/async function executeAllOutAttack\([\s\S]*?\n}\n/);
check('executeAllOutAttack が見つかる', !!fnMatch);
const body = fnMatch ? fnMatch[0] : '';
check('通常総攻撃: 対象が倒れたら次の敵へ選び直さない', !/focusTarget = aliveEnemies\[0\]/.test(body),
  '乗り換え(focusTarget = aliveEnemies[0])が残っている');
check('通常総攻撃: 対象死亡でループを終える', /focusTarget\.hp <= 0[\s\S]{0,200}?break;/.test(body));
check('通常総攻撃: ダメージに ALL_OUT_DAMAGE_MULT が掛かる', /ALL_OUT_DAMAGE_MULT/.test(body));
check('連携攻撃: 乗り換え(retargetCoopIfNeeded)が無い', !/retargetCoopIfNeeded/.test(coop),
  '連携攻撃の乗り換え処理が残っている');
check('連携攻撃: ダメージ計画に COOP_ALL_OUT_BASE_MULT が掛かる', /COOP_ALL_OUT_BASE_MULT/.test(coop));

// =========================================================
// 挙動チェック (jsdom、起動方法は test_allout_single_target.js と同じ)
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
  } catch (err) { /* 起動時エラーは対象外 */ }
}

(async () => {
  const ev = (code) => window.eval(code);
  ev(`
    var __clock = { t: 100000 };
    battleNow = () => __clock.t;
    wait = (ms) => { __clock.t += Math.max(1, ms * 0.6); return Promise.resolve(); };
    updateAllyHpList = () => {}; updateHpBar = () => {};
    var __defeated = [];
    handleEnemyDefeated = (e) => { e.defeatHandled = true; __defeated.push(e); };
    var __popups = [];
    window.showDamagePopup = (dmg) => { __popups.push(dmg); };
    window.triggerHitReaction = () => {};
    window.triggerBattleFlash = () => {};
    window.triggerCameraShake = () => {};
    var __enemyFx = 0;
    window.spawnElementEffect = (mesh) => { if (__enemyMeshes && __enemyMeshes.includes(mesh)) __enemyFx++; };
    var __strikeSounds = 0;
    window.triggerShockwave = () => {};
    window.triggerSkillBurst = () => {};
    window.triggerSettleBounce = () => {};
    triggerSettleBounce = () => {};
    var __mesh = (x, z, scale) => ({ position: { x, y: 0, z, set(a, b, c) { this.x = a; this.y = b; this.z = c; } },
      rotation: { x: 0, y: Math.PI }, scale: { x: scale, y: scale, z: scale, set(a, b, c) { this.x = a; this.y = b; this.z = c; } },
      userData: { baseX: x, baseZ: z, baseScale: scale } });
    var __F = (name, atk) => ({ name, atk, hp: 50, maxHp: 50, mp: 5, maxMp: 5, element: 'light', typeRef: { name }, atkBuffTurns: 0, atkDebuffTurns: 0 });
    var __fighters = [__F('主人公', 50), __F('にく', 50), __F('さかな', 50), __F('やさい', 50)];
    var __meshes = __fighters.map((f, i) => __mesh(-1.5 + i * 1.5, 0.2, 0.6));
    var __E = (name, x) => ({ hp: 1000, maxHp: 1000, alive: true, type: { name, element: 'nature' }, defBuffTurns: 0, atkDebuffMult: 1, atkDebuffTurns: 0, bound: false, defeatHandled: false, __x: x });
    var __enemies = [__E('敵A', -1.2), __E('敵B', 0.4), __E('敵C', 1.8)];
    var __enemyMeshes = __enemies.map(e => __mesh(e.__x, -2.2, 1));
    battleState = { enemies: __enemies, targetIdx: 1, isLockedOn: true };
    window.currentEnemy = () => battleState.enemies[battleState.targetIdx];
    window.enemyMeshFor = (e) => __enemyMeshes[__enemies.indexOf(e)] || null;
    findModelFor = (f) => __meshes[__fighters.indexOf(f)] || null;
    window.findModelFor = findModelFor;
    fighterCritChance = () => 0;
    window.checkFreshnessImpairment = () => null;
    window.getFreshnessAtkMult = () => 1;
    window.computeSizePullbackFromEnemyBounds = () => 0;
    window.battleScene = { add() {}, remove() {} };
    var __reset = () => { __enemies.forEach(e => { e.hp = 1000; e.maxHp = 1000; e.defeatHandled = false; e.atkDebuffMult = 1; e.atkDebuffTurns = 0; e.defBuffMult = 1; e.defBuffTurns = 0; e.bound = false; }); __defeated.length = 0; __popups.length = 0; __enemyFx = 0; __strikeSounds = 0; __clock.t = 100000; battleState.targetIdx = 1; battleState.isLockedOn = true; };
    var __hps = () => __enemies.map(e => e.hp).join(',');
  `);

  // Case 1: 通常総攻撃で対象(敵B)が1人目の攻撃で倒れたら、総攻撃はそこで終了する。
  // 敵A・敵Cにはダメージが入らず、撃破処理は敵Bだけ。
  ev('__reset(); __enemies[1].hp = 5; nutrientBuffer.length = 0; queuedAllOutLockedTarget = __enemies[1]; queuedAllOutWasLocked = true;');
  await ev('executeAllOutAttack(__fighters, false, null)');
  check('挙動1: 対象が倒れたら総攻撃は終了し、他の敵にダメージが入らない',
    ev('__enemies[1].hp') <= 0 && ev('__enemies[0].hp') === 1000 && ev('__enemies[2].hp') === 1000,
    'hps=' + ev('__hps()'));
  // 2026/12/10 PR #155(ロック表示の修正)で、対象が倒れたあとは次の敵へ
  // 「ロック中」が移って対象になる形になった。ここでは対象が生存敵を指すことだけ固定する。
  check('挙動1c: 通常総攻撃はとどめの1回だけダメージ数字が出る',
    ev('__popups.length') === 1, 'popups=' + ev('JSON.stringify(__popups)'));
  check('挙動1b: 終了後の対象は次の生存敵を指す',
    ev('battleState.enemies[battleState.targetIdx].hp') > 0,
    'targetIdx=' + ev('battleState.targetIdx') + ' locked=' + ev('battleState.isLockedOn'));

  // Case 2: 合計ダメージの水準。atk50×4体、対象HP1000。
  // 期待値: 4 × (50+2.5) × 1.0 ≒ 210(1撃は通常攻撃と同じ50〜55)。乱数(rand*5)込みで 195〜225 に収まる。
  ev('__reset(); nutrientBuffer.length = 0; queuedAllOutLockedTarget = __enemies[1]; queuedAllOutWasLocked = true;');
  await ev('executeAllOutAttack(__fighters, false, null)');
  const total2 = 1000 - ev('__enemies[1].hp');
  check('挙動2: 総攻撃の合計ダメージが倍率1.0の水準(195〜225)に収まる',
    total2 >= 195 && total2 <= 225 && ev('__enemies[0].hp') === 1000 && ev('__enemies[2].hp') === 1000,
    'total=' + total2 + ' hps=' + ev('__hps()'));
  // Case 2b: 1撃が通常攻撃の水準(atk50なら50〜55)であること。倍率が戻るとここで落ちる。
  check('挙動2b: 1人ぶんの平均ダメージが通常攻撃の水準(48〜57)', total2 / 4 >= 48 && total2 / 4 <= 57,
    'perHit=' + (total2 / 4));

  // Case 3: 連携攻撃(特殊総攻撃)でも対象が倒れたら乗り換えない。
  // 敵BのHPを小さくし、敵A・敵Cにダメージが入らないことを確かめる。
  ev('__reset(); __enemies[1].hp = 5; nutrientBuffer.length = 0; addNutrient("protein"); queuedAllOutLockedTarget = __enemies[1]; queuedAllOutWasLocked = true; window.SFX = { attack: () => { __strikeSounds++; }, allOutStart: () => {}, allOutFinish: () => {} };');
  await ev('executeAllOutAttack(__fighters, true, null)');
  check('挙動3: 連携攻撃も対象死亡で乗り換えず、他の敵にダメージが入らない',
    ev('__enemies[1].hp') <= 0 && ev('__enemies[0].hp') === 1000 && ev('__enemies[2].hp') === 1000,
    'hps=' + ev('__hps()'));
  // 2026/12/16 追加: HPがなくなったあとは残りの参加者のダメージ数字・HP減少が出ない。
  // 数字は「とどめ」と撃破直前の再表示(同じ値)の2回だけ。フィニッシュ・弱点ボーナスは出ない。
  check('挙動3b: 連携攻撃は撃破後にダメージが追加で出ない(とどめ再表示のみ)',
    ev('__popups.length') === 2 && ev('__popups[0]') === ev('__popups[1]')
      && ev('__enemies[1].hp') === 5 - ev('__popups[0]'),
    'popups=' + ev('JSON.stringify(__popups)') + ' hp=' + ev('__enemies[1].hp'));
  check('挙動3c: 撃破後の突撃音・集結エフェクトが出ない',
    ev('__strikeSounds') === 1 && ev('__enemyFx') === 1,
    'strikeSounds=' + ev('__strikeSounds') + ' enemyFx=' + ev('__enemyFx'));

  console.log(`総攻撃終了条件チェック: ${failed ? failed + ' failed' : 'all passed'}`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('挙動チェックで例外:', e && e.stack || e); process.exit(1); });
