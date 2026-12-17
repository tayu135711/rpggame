// おこげ龍・ロックチョコゴーレムをゆっくり威厳のある動きにする回帰テスト
// (2026/12/16 ユーザー依頼)
// - 常駐クリップ(待機・飛行・歩行・構え・咆哮)は遅くする
// - 攻撃クリップ/長さ指定クリップは着弾・終了時刻を守るため速さを変えない
// - reduced-motion では常駐ループをさらに落とす
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' :: ' + detail : '')); }
}
function extractFn(src, name) {
  const i = src.indexOf('function ' + name + '(');
  if (i < 0) return null;
  let j = src.indexOf('{\n', i), d = 0, k = j;
  for (; k < src.length; k++) {
    if (src[k] === '{') d++;
    else if (src[k] === '}') { d--; if (!d) break; }
  }
  return src.slice(i, k + 1);
}
function extractConstObject(src, name) {
  const i = src.indexOf('const ' + name);
  if (i < 0) return null;
  const j = src.indexOf('};', i);
  return j < 0 ? null : src.slice(i, j + 2);
}
const { stripTypeScriptTypes } = require('node:module');
const strip = (code) => stripTypeScriptTypes(code);

// --- 龍: pace表と周期 ---
{
  const src = read('js/models-dragon-glb.ts');
  const paceObj = extractConstObject(src, 'DRAGON_MOTION_PACE');
  const ctx = { window: { matchMedia: () => ({ matches: false }) } };
  vm.createContext(ctx);
  vm.runInContext(strip(paceObj) + '\n' + strip(extractFn(src, 'dragonReducedMotion'))
    + '\nconst DRAGON_REDUCED_PACE = 0.75;\n' + strip(extractFn(src, 'dragonClipPace'))
    + '\nthis.api = { DRAGON_MOTION_PACE, dragonClipPace };', ctx);
  const { DRAGON_MOTION_PACE: P, dragonClipPace } = ctx.api;
  check('龍 Flying_loop は約3秒周期(1.67/0.55)', Math.abs(1.67 / P.Flying_loop - 3.04) < 0.05, String(P.Flying_loop));
  check('龍 Idle_loop は約6.7秒周期(5/0.75)', Math.abs(5 / P.Idle_loop - 6.67) < 0.05);
  check('龍 歩行・構え・飛び立ちも遅い', P.Walk_menacing_loop < 1 && P.AttackPose < 1 && P.GroundToFly < 1);
  check('龍 Attack は着弾を守り等速', P.Attack === 1 && dragonClipPace('Attack', false) === 1);
  // 2026/12/17 変更(実機動画指摘): 付け根への開閉の重ね掛けはクリップの
  // 羽ばたきと干渉して翼が折れて見えたため撤去。呼吸の上下だけ残す。
  check('龍 翼はクリップ本来の羽ばたきだけ(付け根の開閉重ね掛けなし)と呼吸がある',
    !src.includes('Math.sin(nowMs / 1100) * 0.07') && src.includes('Math.sin(nowMs / 950) * 0.10'));
  // reduced-motion
  const ctx2 = { window: { matchMedia: () => ({ matches: true }) } };
  vm.createContext(ctx2);
  vm.runInContext(strip(paceObj) + '\n' + strip(extractFn(src, 'dragonReducedMotion'))
    + '\nconst DRAGON_REDUCED_PACE = 0.75;\n' + strip(extractFn(src, 'dragonClipPace'))
    + '\nthis.api = { dragonClipPace };', ctx2);
  check('龍 reduced-motion で常駐ループがさらに遅い',
    ctx2.api.dragonClipPace('Flying_loop', true) < dragonClipPace('Flying_loop', true)
    && ctx2.api.dragonClipPace('Attack', false) === 1);
  check('龍 同じ待機クリップでも速度指定が効く(溜め中の低速飛行)',
    src.includes('next.timeScale = effectiveTimeScale;'));
}

// --- ゴーレム: pace表と周期、長さ指定は不変 ---
{
  const src = read('js/models-stone-golem.ts');
  const paceObj = extractConstObject(src, 'STONE_GOLEM_MOTION_PACE');
  const clipsObj = extractConstObject(src, 'STONE_GOLEM_CLIPS');
  const ctx = {
    window: { matchMedia: () => ({ matches: false }) },
    THREE: { LoopRepeat: 'repeat', LoopOnce: 'once' },
  };
  vm.createContext(ctx);
  vm.runInContext(strip(paceObj) + '\n' + strip(extractFn(src, 'stoneGolemClipPace'))
    + '\n' + strip(clipsObj) + '\n' + strip(extractFn(src, 'playStoneGolemClip'))
    + '\nthis.api = { STONE_GOLEM_MOTION_PACE, stoneGolemClipPace, playStoneGolemClip };', ctx);
  const { STONE_GOLEM_MOTION_PACE: P, playStoneGolemClip } = ctx.api;
  check('ゴーレム Idle は約4.6秒周期(3/0.65)', Math.abs(3 / P.idle - 4.62) < 0.05);
  check('ゴーレム Walk/Run/Roar も遅い', P.walk < 1 && P.run < 1 && P.charge < 1);
  const mk = (dur) => ({
    timeScale: 1, enabled: false, clampWhenFinished: false,
    reset() {}, setLoop() {}, crossFadeFrom() {}, play() {}, getClip() { return { duration: dur }; },
  });
  const actions = { Idle: mk(3), Walk: mk(1.7), Run: mk(0.95), Attack: mk(1.5), Roar: mk(2.6) };
  const model = { userData: { golemMixer: { addEventListener() {}, removeEventListener() {} }, golemActions: actions, golemCurrent: null } };
  playStoneGolemClip(model, 'idle');
  check('ゴーレム 待機再生が低速', actions.Idle.timeScale === P.idle, String(actions.Idle.timeScale));
  playStoneGolemClip(model, 'attack', 1150);
  check('ゴーレム 攻撃は長さ指定どおり(着弾不変)',
    Math.abs(actions.Attack.timeScale - 1.5 / 1.15) < 0.001, String(actions.Attack.timeScale));
  playStoneGolemClip(model, 'charge');
  check('ゴーレム 咆哮(構え)が低速', actions.Roar.timeScale === P.charge);
  const ctx2 = { window: { matchMedia: () => ({ matches: true }) } };
  vm.createContext(ctx2);
  vm.runInContext(strip(paceObj) + '\n' + strip(extractFn(src, 'stoneGolemClipPace'))
    + '\nthis.api = { stoneGolemClipPace };', ctx2);
  check('ゴーレム reduced-motion でさらに遅い', ctx2.api.stoneGolemClipPace('idle') < P.idle);
}

// --- 外側の待機(戦闘)も遅い ---
{
  const be = read('js/battle-effects.ts');
  check('龍 外側待機 idleSpeed 0.45(周期約5.4秒)',
    be.includes("idleStyle: 'float', idleSpeed: 0.45, idleAmp: 1.2"));
  check('ゴーレム 外側待機 idleSpeed 0.42(周期約5.7秒)',
    be.includes("'ロックチョコゴーレム': { idleStyle: 'stomp', idleSpeed: 0.42, idleAmp: 1.15 }"));
  check('攻撃時間・着弾は不変(dragonClaw 1450ms・0.6)',
    be.includes("if (type === 'spin' || type === 'dragonClaw') return 1450;")
    && be.includes('dragonClaw: 0.6'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
