/**
 * test/test_motion_loop13_battle_1216.js — モーション点検ループ13 2周目(戦闘系統)
 * 対象: 主人公クリップ長合わせ / 逃走専用モーションと仮想時計終了 /
 *       状態アイコン・防御盾の寸法追随 / フィールド戦闘の弱点・潮吹き包絡線 /
 *       協力シールドゲージ要素保持
 * 実行方法: node test/test_motion_loop13_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const { stripTypeScriptTypes } = require('node:module');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const heroSrc = read('js/models-blocky-hero.ts');
const fxSrc = read('js/battle-effects.ts');
const cmdSrc = read('js/battle-commands.ts');
const sceneSrc = read('js/battle-scene.ts');
const fieldSrc = read('js/field-battle.ts');
const coopSrc = read('js/coop-battle.ts');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}
function segment(src, startMarker, endMarker) {
  const a = src.indexOf(startMarker);
  const b = endMarker ? src.indexOf(endMarker, a + 1) : -1;
  return (a >= 0 && b > a) ? src.slice(a, b) : '';
}
function evalSegment(code, params, args, returnExpr) {
  const stripped = stripTypeScriptTypes(code);
  return new Function(...params, stripped + `\nreturn ${returnExpr};`)(...args);
}
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

// ---------- 1. 主人公クリップ長合わせ ----------
const playClip = evalSegment(
  segment(heroSrc, 'function playBlockyHeroClip', '\nfunction applyBlockyHeroDieFinalPose'),
  ['THREE'], [{ LoopRepeat: 'repeat', LoopOnce: 'once' }],
  'playBlockyHeroClip');
function mkAction(duration) {
  return {
    timeScale: 1, enabled: false, loopMode: null,
    reset() {}, setLoop(mode) { this.loopMode = mode; },
    crossFadeFrom() {}, play() {}, getClip() { return { duration }; },
  };
}
function mkHero() {
  const listeners = new Set();
  const mixer = {
    addEventListener: (ev, fn) => { if (ev === 'finished') listeners.add(fn); },
    removeEventListener: (ev, fn) => { listeners.delete(fn); },
    fire: (action) => [...listeners].forEach((fn) => fn({ action })),
    listenerCount: () => listeners.size,
  };
  const actions = {
    idle: mkAction(2), walk: mkAction(0.667),
    'attack-melee-right': mkAction(0.417), 'attack-kick-right': mkAction(0.583),
    'emote-yes': mkAction(0.667), 'interact-right': mkAction(0.667),
  };
  return { model: { userData: { blockyMixer: mixer, blockyActions: actions, blockyCurrent: actions.idle } }, mixer, actions };
}
{
  const { model, actions } = mkHero();
  playClip(model, 'attack-melee-right', { durationMs: 1150 });
  const ts = actions['attack-melee-right'].timeScale;
  check('通常攻撃クリップ終端がモーション長1150msに合う',
    near(0.417 / ts, 1.15, 1e-9), `timeScale=${ts}`);
  playClip(model, 'attack-melee-right', { durationMs: 1750 });
  check('武器系1750msでも終端が合う(下限クランプで止まらない)',
    near(0.417 / actions['attack-melee-right'].timeScale, 1.75, 1e-9),
    `timeScale=${actions['attack-melee-right'].timeScale}`);
  playClip(model, 'attack-kick-right', { durationMs: 1450 });
  check('spinキッククリップ終端が1450msに合う',
    near(0.583 / actions['attack-kick-right'].timeScale, 1.45, 1e-9));
  playClip(model, 'emote-yes', { durationMs: 1400 });
  check('支援クリップ終端が1400msに合う',
    near(0.667 / actions['emote-yes'].timeScale, 1.40, 1e-9));
  playClip(model, 'interact-right', { durationMs: 1050 });
  check('アイテムクリップ終端が1050msに合う',
    near(0.667 / actions['interact-right'].timeScale, 1.05, 1e-9));
  playClip(model, 'attack-melee-right');
  check('duration無し再生では伸ばした timeScale が残らない',
    actions['attack-melee-right'].timeScale === 1);
}
{
  const { model, mixer, actions } = mkHero();
  playClip(model, 'attack-melee-right', { durationMs: 1150 });
  check('再生中は finished リスナーが1つ', mixer.listenerCount() === 1);
  playClip(model, 'emote-yes', { durationMs: 1400 });
  check('クリップ差し替えで古い finished リスナーが外れる', mixer.listenerCount() === 1,
    `count=${mixer.listenerCount()}`);
  mixer.fire(actions['attack-melee-right']);
  check('古いクリップの終了通知で待機へ戻らない',
    model.userData.blockyCurrent === actions['emote-yes']);
  mixer.fire(actions['emote-yes']);
  check('現クリップ終了で待機へ戻りリスナーも消える',
    model.userData.blockyCurrent === actions.idle && mixer.listenerCount() === 0
    && actions.idle.timeScale === 1);
  playClip(model, 'attack-melee-right', { durationMs: 1150 });
  playClip(model, 'idle', { loop: true });
  check('待機ループ切替でも pending リスナーが残らない', mixer.listenerCount() === 0);
}
check('攻撃/支援/アイテム呼び出し側がモーション長を渡す',
  fxSrc.includes("durationMs: duration") && fxSrc.includes('durationMs: profile.duration')
  && fxSrc.includes('durationMs: ITEM_USE_MOTION_MS'));

// ---------- 2. 逃走専用モーション ----------
const fleePose = evalSegment(
  segment(fxSrc, 'function fleeMotionPose', '\nfunction getAttackMotionDuration'),
  [], [], 'fleeMotionPose');
{
  const p0 = fleePose(0), pTurn = fleePose(0.18), pMid = fleePose(0.55), pEnd = fleePose(1);
  check('逃走は最初に手前へ振り向く(turn 0→1)', p0.turn === 0 && near(pTurn.turn, 1));
  check('逃走は戻らない(距離が単調増加し最後が最大)',
    p0.dist === 0 && pMid.dist > 0 && pEnd.dist > pMid.dist && near(pEnd.dist, 2.8));
  let mono = true, prev = -1;
  for (let i = 0; i <= 20; i++) { const d = fleePose(i / 20).dist; if (d < prev - 1e-9) mono = false; prev = d; }
  check('逃走距離は全区間で単調', mono);
  check('逃走の終わりは跳ねが収まる', near(pEnd.bob, 0, 1e-9));
}
check('逃走は専用モーションで終了は仮想時計基準(wait換算)',
  cmdSrc.includes("triggerAttackMotion(model, { x: 0, z: 1 }, 'flee', {})")
  && cmdSrc.includes('await wait(fleeMotionMs / 1.15)')
  && !cmdSrc.includes('}, 1200)'));
check('逃走分岐は最終位置を保持し主人公は歩行→待機クリップ',
  fxSrc.includes("a.type === 'flee'") && fxSrc.includes('a.fleeDone')
  && fxSrc.includes("playBlockyHeroClip(mesh, 'walk', { loop: true })")
  && fxSrc.includes('const FLEE_MOTION_MS = 1100'));

// ---------- 3. 状態アイコン・防御盾の寸法追随 ----------
const layouts = evalSegment(
  segment(sceneSrc, 'const STATUS_OVERHEAD_ICON_WORLD_SIZE', '\n/**\n * 対象の状態を読み取り'),
  ['window'], [{}],
  '({ computeStatusOverheadIconLayout, computeDefendFrontShieldLayout, relayoutStatusOverheadForModel })');
function mkNode() {
  return {
    position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
    scale: { x: 1, y: 1, z: 1, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
    rotation: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
  };
}
{
  const icon = mkNode(), shield = mkNode();
  // 2026/12/16: 防御盾はモデルの子からシーン直下へ移し、ワールド座標で置く形に
  // 変えた(待機モーションと一緒に動いて見にくい指摘への修正)。寸法・隙間の
  // ワールド値は従来どおりで、期待値もワールド基準に合わせる。
  const model = {
    position: { x: 0, y: 0, z: 0 },
    userData: { baseScale: 1, baseRotationY: 0, modelTopY: 1.2, defendShieldFrontR: 0.4, statusOverheadIcon: icon, defendFrontShield: shield },
  };
  layouts.relayoutStatusOverheadForModel(model);
  check('アイコン/盾の初期寸法(枠アイコン ワールド0.30・前面+0.26)',
    near(icon.scale.x, 0.30) && near(icon.position.y, 1.43)
    && near(shield.scale.x, 1) && near(shield.position.z, 0.66));
  model.userData.baseScale = 2; // 第2形態の拡大
  layouts.relayoutStatusOverheadForModel(model);
  check('拡大後もアイコン/盾のワールド寸法・隙間が保たれる',
    near(icon.scale.x * 2, 0.30) && near((icon.position.y - 1.2) * 2, 0.23)
    && near(shield.scale.x, 1) && near(shield.position.z - 0.4 * 2, 0.26),
    `iconScale=${icon.scale.x} iconY=${icon.position.y} shieldScale=${shield.scale.x} shieldZ=${shield.position.z}`);
}
check('同じ状態の更新でも寸法を当て直し、第2形態アニメ中も追随する',
  sceneSrc.includes('applyStatusOverheadIconLayout(model, existing)')
  && sceneSrc.includes('applyDefendFrontShieldLayout(model, existing)')
  && (fxSrc.match(/relayoutStatusOverheadForModel\(mesh\)/g) || []).length >= 2);

// ---------- 4. フィールド戦闘の弱点・潮吹き包絡線 ----------
const envelopes = evalSegment(
  segment(fieldSrc, 'function fieldBattleWeakpointEnvelope', '\n/** 攻撃が当たる弱点'),
  ['FB_WEAKPOINT_BREAK_ANIM', 'FB_WEAKPOINT_REGEN_ANIM'], [0.35, 0.45],
  '({ fieldBattleWeakpointEnvelope, fieldBattleSpoutEnvelope })');
{
  const wp = { broken: false, brokenAt: -9999, regenStartedAt: 10 };
  const at0 = envelopes.fieldBattleWeakpointEnvelope(wp, 10);
  const mid = envelopes.fieldBattleWeakpointEnvelope(wp, 10.2);
  const over = envelopes.fieldBattleWeakpointEnvelope(wp, 10.32);
  const done = envelopes.fieldBattleWeakpointEnvelope(wp, 10.45);
  check('再生直後は0から育ち、少し行き過ぎて収まる',
    at0.scale === 0 && at0.opacity === 0 && mid.scale > 0 && mid.opacity > 0
    && over.scale > 1 && near(done.scale, 1, 1e-3) && done.opacity === 1,
    `mid=${JSON.stringify(mid)} over=${JSON.stringify(over)}`);
  const broken = { broken: true, brokenAt: 20, regenStartedAt: 0 };
  const b0 = envelopes.fieldBattleWeakpointEnvelope(broken, 20);
  const bMid = envelopes.fieldBattleWeakpointEnvelope(broken, 20.175);
  const bDone = envelopes.fieldBattleWeakpointEnvelope(broken, 20.35);
  check('壊れた直後は縮んで消える',
    b0.scale === 1 && bMid.scale < 1 && bMid.scale > 0 && bDone.scale === 0 && bDone.opacity === 0);
  const s0 = envelopes.fieldBattleSpoutEnvelope(0);
  const sMid = envelopes.fieldBattleSpoutEnvelope(0.35);
  const sEnd = envelopes.fieldBattleSpoutEnvelope(0.7);
  check('潮吹きは伸び上がって消え際が付く(表示時間は不変)',
    s0.opacity === 0 && sMid.opacity === 1 && sMid.scale === 1 && sEnd.opacity === 0);
}
check('弱点の破壊/再生時刻を記録し描画へ包絡線を掛ける',
  fieldSrc.includes('weakpoint.brokenAt = state.time')
  && fieldSrc.includes('wp.regenStartedAt = state.time')
  && fieldSrc.includes('fieldBattleWeakpointEnvelope(wp,')
  && fieldSrc.includes('transparent: true }));'));

// ---------- 5. 協力シールドゲージ要素保持 ----------
{
  const state = {
    turn: 1, bossKey: 'x', weakness: 'fire', weaknessTurnsLeft: 2,
    shield: 50, shieldMax: 100, chargeTurns: 3, phase2: false,
    focusIdx: -1, fighters: [], minions: [], botOwners: [],
  };
  const session = {
    displayState: state, state, members: [], displayNames: {}, myId: 'me',
    playing: false, retiredOwners: new Set(), submittedOwnersAll: new Set(),
  };
  let gaugeSeq = 0;
  const bar = {
    _gauge: null, _html: '',
    querySelector(sel) { return sel === '.coop-shield-gauge' ? this._gauge : null; },
    set innerHTML(html) {
      this._html = html;
      const m = html.match(/--shield-pct:(\d+)%/);
      if (!m) { this._gauge = null; return; }
      const fill = { style: { width: '', setProperty(k, v) { this[k] = v; } } };
      const gauge = {
        id: ++gaugeSeq, fill,
        querySelector: () => fill,
        replaceWith(el) { bar._gauge = el; },
      };
      this._gauge = gauge;
    },
    get innerHTML() { return this._html; },
  };
  const updateInfoBar = evalSegment(
    segment(coopSrc, 'function coopUpdateInfoBar', '\nfunction coopShowStamp'),
    ['document', 'coopSession', 'coopBossDef', 'COOP_ELEMENT_NAMES', 'escapeHtml', 'coopMemberStatusText'],
    [{ getElementById: () => bar }, session,
      () => ({ gimmicks: [], element: 'fire', shieldName: 'シールド' }),
      { fire: '火' }, (s) => String(s), () => ''],
    'coopUpdateInfoBar');
  updateInfoBar();
  const firstGauge = bar._gauge;
  check('初回はゲージが生成される', !!firstGauge && bar._html.includes('50/100'));
  state.shield = 25;
  updateInfoBar();
  check('再描画でもゲージ要素が保持され幅だけ更新される(transitionが効く)',
    bar._gauge === firstGauge && firstGauge.fill.style.width === '25%'
    && bar._html.includes('25/100'),
    `same=${bar._gauge === firstGauge} width=${firstGauge && firstGauge.fill.style.width}`);
  state.shield = 0;
  updateInfoBar();
  check('シールド0でも要素保持のまま幅0%になる',
    bar._gauge === firstGauge && firstGauge.fill.style.width === '0%');
  state.shieldMax = 0;
  updateInfoBar();
  check('シールド無しボスではゲージが消える', bar._gauge === null);
}

console.log(`モーション点検loop13 戦闘系統: ${failed ? failed + ' failed' : 'all passed'}`);
process.exitCode = failed ? 1 : 0;
