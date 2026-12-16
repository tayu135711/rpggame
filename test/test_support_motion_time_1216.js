/*
  バフ・デバフ系モーションの時間配分テスト (2026/12/16 ユーザー要望)
   ・総尺: バフ/回復1750・デバフ/挑発1650・復活2050・桜餅全体バフ1950・受け側反応1100(仮想ms)
   ・効果発生は構えの山42%地点。通常/敵/アリーナは効果・数字・ログ・輪・反応をそこで出す
   ・協力/対戦は技宣言側だけ延長し、対象ごとの効果イベント待ちは延ばさない
   ・支援待ちは戦闘仮想時計基準(速度・ヒットストップ・縦持ち・非表示に追随)
   ・reduced-motion は長さ/発動点を変えず振幅だけ抑える
   ・攻撃技の追加デバフ(着弾結び付き)とフィールド戦闘の回復アイテムには触れない
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const strip = (file, src) => transformSync(file, src).code;
const fxSrc = read('js/battle-effects.ts');
const uiSrc = read('js/battle-ui.ts');
const cmdSrc = read('js/battle-commands.ts');
const coopSrc = read('js/coop-battle.ts');
const pvpSrc = read('js/online-room.ts');
const fieldSrc = read('js/field-battle.ts');
const between = (src, a, b) => {
  const i = src.indexOf(a); const j = src.indexOf(b, i);
  if (i < 0 || j < 0) throw new Error('marker not found: ' + a);
  return src.slice(i, j);
};

/* ---- 数値プローブ: 境界(開始・構え・42%発動・拡散・余韻・終了) ---- */
console.log('\n[数値プローブ] 支援モーションの境界');
let now = 100000;
const frames = [];
const raf = (fn) => { frames.push(fn); return frames.length; };
const drainOne = () => { const f = frames.shift(); if (f) f(); };
let reduced = false;
let sakuraEffectAt = null;
const ctx = {
  Math, console,
  window: {
    battleScene: null,
    matchMedia: () => ({ matches: reduced }),
    disposeModel: () => {},
  },
  battleNow: () => now,
  requestAnimationFrame: raf,
  triggerSakuramochiBuffEffect: () => { sakuraEffectAt = now - 100000; },
};
vm.createContext(ctx);
vm.runInContext(strip('fx-support.ts',
  between(fxSrc, 'const SAKURAMOCHI_BUFF_MOTION', 'function triggerItemUseMotion'))
  + '\nthis.api = { SAKURAMOCHI_BUFF_MOTION, getSupportSkillMotionDuration,'
  + ' getSupportSkillEffectDelayMs, getSupportSkillMotionExtensionMs,'
  + ' triggerSupportSkillMotion, triggerSupportTargetReaction };', ctx);
const api = ctx.api;

const expected = {
  buff: [1750, 735], heal: [1750, 735], debuff: [1650, 693],
  taunt: [1650, 693], revive: [2050, 861],
};
for (const [role, [dur, eff]] of Object.entries(expected)) {
  check(`${role}: 総尺${dur}ms・効果発生${eff}ms(42%)・残り${dur - eff}ms(58%)`,
    api.getSupportSkillMotionDuration(role) === dur
    && api.getSupportSkillEffectDelayMs(role) === eff
    && Math.abs(eff / dur - 0.42) < 0.001);
}
check('桜餅全体バフ: 総尺1950ms・粒発射819ms(42%)・粒子16個・境界の順序が保たれる',
  api.SAKURAMOCHI_BUFF_MOTION.durationMs === 1950
  && api.getSupportSkillEffectDelayMs('buff', 1950) === 819
  && api.SAKURAMOCHI_BUFF_MOTION.timeline.effectAt === 0.42
  && api.SAKURAMOCHI_BUFF_MOTION.particles.steamCount
    + api.SAKURAMOCHI_BUFF_MOTION.particles.grainCount === 16
  && api.SAKURAMOCHI_BUFF_MOTION.timeline.crouchEnd
    < api.SAKURAMOCHI_BUFF_MOTION.timeline.stretchEnd
  && api.SAKURAMOCHI_BUFF_MOTION.timeline.stretchEnd
    < api.SAKURAMOCHI_BUFF_MOTION.timeline.peakEnd
  && api.SAKURAMOCHI_BUFF_MOTION.timeline.peakEnd
    < api.SAKURAMOCHI_BUFF_MOTION.timeline.scatterEnd);
check('延長ぶん: バフ/回復/デバフ/挑発+350ms・復活+400ms(協力/対戦の宣言側用)',
  api.getSupportSkillMotionExtensionMs('buff') === 350
  && api.getSupportSkillMotionExtensionMs('heal') === 350
  && api.getSupportSkillMotionExtensionMs('debuff') === 350
  && api.getSupportSkillMotionExtensionMs('taunt') === 350
  && api.getSupportSkillMotionExtensionMs('revive') === 400);

/* ---- 姿勢プローブ: 構え→山(42%)→余韻→終了 / reduced-motion ---- */
console.log('\n[姿勢プローブ] 構え→発動→余韻と reduced-motion');
const rot = () => ({ x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } });
const makeMesh = () => ({
  position: { x: 0, y: 0, z: 0 }, rotation: rot(),
  scale: { x: 1, y: 1, z: 1, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
  userData: { baseScale: 1, armL: { rotation: rot() }, armR: { rotation: rot() } },
});
function poseAt(role, atMs, mesh) {
  frames.length = 0; now = 100000;
  api.triggerSupportSkillMotion(mesh, role);
  now = 100000 + atMs; drainOne();
  return mesh;
}
{
  const start = poseAt('buff', 0, makeMesh());
  const gather = poseAt('buff', 368, makeMesh()); // 21%: 構えの途中
  const peak = poseAt('buff', 735, makeMesh());   // 42%: 発動の山
  const spread = poseAt('buff', 1243, makeMesh()); // 71%: 拡散・余韻
  const end = poseAt('buff', 1750, makeMesh());
  check('バフ姿勢: 開始0 → 構えで上がる → 42%で山(跳び0.34/前進0.42/腕上げ1.25) → 余韻で下がる → 終了で戻る',
    Math.abs(start.position.y) < 0.001
    && gather.position.y > 0.1 && gather.position.y < peak.position.y
    && Math.abs(peak.position.y - 0.34) < 0.02 && Math.abs(peak.position.z - 0.42) < 0.02
    && Math.abs(peak.userData.armL.rotation.x + 1.25) < 0.02
    && spread.position.y > 0 && spread.position.y < peak.position.y
    && end.position.y === 0 && end.position.z === 0,
    `gather=${gather.position.y} peak=${peak.position.y} spread=${spread.position.y}`);
  reduced = true;
  const peakReduced = poseAt('buff', 735, makeMesh());
  const endReduced = poseAt('buff', 1750, makeMesh());
  reduced = false;
  check('reduced-motion: 同じ42%地点で山だが振幅は1/4、長さは1750msのまま',
    Math.abs(peakReduced.position.y - 0.34 * 0.25) < 0.02
    && Math.abs(peakReduced.userData.armL.rotation.x + 1.25 * 0.25) < 0.02
    && endReduced.position.y === 0);
  // 桜餅の粒は42%より前には出ず、42%で出る
  const sweet = makeMesh();
  sweet.userData.characterMotionProfile = { name: '桜餅', supportStyle: 'hokuhoku' };
  sakuraEffectAt = null;
  frames.length = 0; now = 100000;
  api.triggerSupportSkillMotion(sweet, 'buff');
  now = 100000 + 800; drainOne();
  const beforePeak = sakuraEffectAt;
  now = 100000 + 819; drainOne();
  check('桜餅: 粒は819ms(42%)より前に出ず、819msで発射される',
    beforePeak === null && sakuraEffectAt === 819, `before=${beforePeak} at=${sakuraEffectAt}`);
  // 受け側反応1100ms
  const react = makeMesh();
  frames.length = 0; now = 100000;
  api.triggerSupportTargetReaction(react, 'buff');
  now = 100000 + 550; drainOne();
  const reactMidY = react.position.y;
  now = 100000 + 1100; drainOne();
  check('受け側反応: 1100msで中間が山(0.14)・終了で戻る',
    Math.abs(reactMidY - 0.14) < 0.02 && react.position.y === 0);
}

/* ---- 仮想時計の待ち: 速度・保留で同じ仮想時刻に解決する ---- */
console.log('\n[仮想時計] waitBattleVirtualMs');
async function probeWait() {
  let virtual = 0;
  let portrait = false;
  let hidden = false;
  const timers = [];
  const wctx = {
    Math, console,
    window: {
      battleNow: () => virtual,
      battleState: {},
      isPortraitOrientationBlocked: () => portrait,
      setTimeout: (fn) => { timers.push(fn); return timers.length; },
      getSupportSkillMotionDuration: api.getSupportSkillMotionDuration,
      getSupportSkillEffectDelayMs: api.getSupportSkillEffectDelayMs,
      SUPPORT_AFTERGLOW_MS: 120,
    },
    document: { get hidden() { return hidden; } },
  };
  vm.createContext(wctx);
  vm.runInContext(strip('ui-wait.ts',
    between(uiSrc, 'function waitBattleVirtualMs', '/**\n * 2026/12/11 追加(ボス捕獲の一般化)'))
    + '\nthis.api = { waitBattleVirtualMs, supportEffectTiming };', wctx);
  const timing = wctx.api.supportEffectTiming('buff');
  check('supportEffectTiming(buff): 総尺1750・発動735・輪/余韻待ち1135(1015+120)',
    timing.durationMs === 1750 && timing.effectDelayMs === 735
    && timing.ringMs === 1135 && timing.remainderMs === 1135);
  const sakuraTiming = wctx.api.supportEffectTiming('buff', 1950);
  check('supportEffectTiming(桜餅1950): 発動819・輪/余韻待ち1251',
    sakuraTiming.effectDelayMs === 819 && sakuraTiming.ringMs === 1251);

  // 速度1.0相当(仮想が実時間の0.75倍で進む)と2.0倍相当(1.5倍)で、
  // どちらも仮想735msに到達した時点で解決する
  for (const [label, step] of [['速度1.0', 75], ['速度2.0', 150]]) {
    virtual = 0; timers.length = 0;
    let resolvedAt = null;
    const p = wctx.api.waitBattleVirtualMs(735, 0).then(() => { resolvedAt = virtual; });
    while (resolvedAt === null && timers.length) {
      virtual += step;
      const fn = timers.shift(); fn();
      await Promise.resolve();
    }
    await p;
    check(`${label}: 仮想735ms到達で解決する(実時間では消費しない)`,
      resolvedAt !== null && resolvedAt >= 735 && resolvedAt < 735 + step,
      `resolvedAt=${resolvedAt}`);
  }
  // 縦持ち・非表示の間は仮想が進んでも解決しない
  virtual = 0; timers.length = 0; portrait = true;
  let resolved = false;
  const p2 = wctx.api.waitBattleVirtualMs(735, 0).then(() => { resolved = true; });
  virtual = 5000;
  for (let i = 0; i < 5 && timers.length; i++) { const fn = timers.shift(); fn(); await Promise.resolve(); }
  check('縦持ち保留中は解決しない', resolved === false);
  portrait = false; hidden = true;
  for (let i = 0; i < 5 && timers.length; i++) { const fn = timers.shift(); fn(); await Promise.resolve(); }
  check('タブ非表示中は解決しない', resolved === false);
  hidden = false;
  for (let i = 0; i < 5 && timers.length && !resolved; i++) { const fn = timers.shift(); fn(); await Promise.resolve(); }
  await p2;
  check('保留が解けたら解決する', resolved === true);
}

/* ---- 経路の配線(通常/敵/アリーナ/協力/対戦/フィールド) ---- */
console.log('\n[経路] 効果発生の配線');
{
  const allySeg = between(cmdSrc, 'async function executeSupportSkill', 'function isDebuffImmuneTarget');
  const waitIdx = allySeg.indexOf('waitBattleVirtualMs(supportTiming.effectDelayMs, supportMotionStartAt)');
  const healIdx = allySeg.indexOf('if (skill.healPct && !skill.revivePct)');
  const ringIdx = allySeg.indexOf('spawnSupportSkillEffect(model, effectElement, skill.role');
  check('通常味方: 42%まで待ってから輪と効果(回復/バフ/デバフ/空振りログ)を出す',
    waitIdx > 0 && ringIdx > waitIdx && healIdx > waitIdx);
  check('通常味方: 終了+余韻まで仮想時計で待つ(実時間Date.now基準をやめた)',
    allySeg.includes('waitBattleVirtualMs(supportMotionMs + supportTiming.afterglowMs, supportMotionStartAt)')
    && !allySeg.includes('supportMotionStartAt + supportMotionMs - Date.now()'));
  check('通常味方: 桜餅は1950ms配分で待つ',
    allySeg.includes('fighter.isSweetPotatoAlly ? sakuraBuffMs : undefined'));

  for (const [label, seg] of [
    ['アリーナ回復', between(uiSrc, 'const arenaHealTiming', 'const arenaReviveTiming')],
    ['アリーナ復活', between(uiSrc, 'const arenaReviveTiming', 'const arenaTauntTiming')],
    ['アリーナ挑発', between(uiSrc, 'const arenaTauntTiming', 'const arenaBuffTiming')],
    ['アリーナバフ', between(uiSrc, 'const arenaBuffTiming', '// attack / debuff')],
    ['通常敵回復', between(uiSrc, 'if (skill && skill.healPct)', 'if (skill && skill.defBuffMult)')],
    ['通常敵バフ', between(uiSrc, 'if (skill && skill.defBuffMult)', '光(たおれた なかまを ふっかつ)')],
  ]) {
    check(`${label}: 旧280ms待ちをやめ、42%地点まで仮想時計で待つ`,
      seg.includes('waitBattleVirtualMs(') && seg.includes('effectDelayMs')
      && !seg.includes('await wait(280)'));
  }
  check('協力: 宣言側だけ延長(675+延長ぶん)し、効果イベント待ち780は不変',
    coopSrc.includes('waitBattleVirtualMs(675 + coopSupportExtensionMs)')
    && coopSrc.includes('await coopWait(780)'));
  check('対戦: 宣言側だけ延長(850+延長ぶん)し、効果イベント待ち450/600/650は不変',
    pvpSrc.includes('pvpWaitForBattleTime(850 + pvpSupportExtensionMs, epoch)')
    && pvpSrc.includes('pvpWaitForBattleTime(450, epoch)')
    && pvpSrc.includes('pvpWaitForBattleTime(600, epoch)')
    && pvpSrc.includes('pvpWaitForBattleTime(650, epoch)'));
  check('協力/対戦: イベント形式に新しい項目を足していない(宣言待ちの計算だけ)',
    !coopSrc.includes('supportExtensionMs:') && !pvpSrc.includes('supportExtensionMs:'));
  check('フィールド戦闘: 支援技モーションの経路は無く、回復アイテムの硬直は不変',
    !fieldSrc.includes('triggerSupportSkillMotion') && fieldSrc.includes('healLockUntil'));
  check('攻撃技の追加デバフ: 着弾側の輪は従来どおり(残り時間指定なし)',
    cmdSrc.includes("window.spawnSupportSkillEffect(bindMeshAtk, skill.effectElement || fighter.element || 'nature', 'debuff');"));
}

probeWait().then(() => {
  console.log(`\nPassed: ${passed}, Failed: ${failed}`);
  process.exit(failed ? 1 : 0);
}).catch((e) => { console.error(e); process.exit(1); });
