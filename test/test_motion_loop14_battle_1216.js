/**
 * test/test_motion_loop14_battle_1216.js — モーション点検ループ14 2周目(戦闘系統)
 * 対象: 対戦まねる(攻撃=両陣営検索/支援=宣言一本化+role・element・viaMimic) /
 *       協力まねる(info先行+記録技role) / フィールド戦闘の潮柱座標と入力ラッチ /
 *       連携攻撃の栄養完成演出 / 回復・復活・MPの数字表示 /
 *       協力バッジ即時反映 / 敵チップ選択強調の待機追随
 * 実行方法: node test/test_motion_loop14_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { stripTypeScriptTypes } = require('node:module');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const pvpSrc = read('js/pvp-battle.ts');
const onlineSrc = read('js/online-room.ts');
const coopSrc = read('js/coop-battle.ts');
const fieldSrc = read('js/field-battle.ts');
const coopAtkSrc = read('js/battle-coop.ts');
const cmdSrc = read('js/battle-commands.ts');
const fxSrc = read('js/battle-effects.ts');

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

// ---------- 1・2・7(対戦): まねる宣言とイベント情報 ----------
const pvpContext = {
  ELEMENT_AFFINITY: { fire: { nature: 1.5 }, water: { fire: 1.5 }, nature: { water: 1.5 }, light: { dark: 1.5 }, dark: { light: 1.5 } },
  ELEMENT_ATK_STAB: 1.25,
  DEFEND_DAMAGE_REDUCTION: 0.5,
  SKILL_ATTACK_POWER_BONUS: 1.3,
};
vm.createContext(pvpContext);
vm.runInContext(
  `${stripTypeScriptTypes(pvpSrc)}\nthis.api = { resolvePvpRound };`,
  pvpContext,
);
const resolvePvp = pvpContext.api.resolvePvpRound;
function pvpFighter(name, overrides = {}) {
  return {
    name, element: 'nature', hp: 100, maxHp: 100, mp: 30, maxMp: 30,
    atk: 10, spd: 10, critChance: 0, skills: [], ...overrides,
  };
}
const mimicSkill = {
  id: 'まねっこ', name: 'まねっこ', element: 'dark', dmgMult: 1, critChance: 0,
  mpCost: 0, role: 'attack', targetMode: 'enemy', mimic: true, motion: 'spin',
};
function mimicState(recorded) {
  return {
    parent: { name: 'parent', fighters: [
      pvpFighter('まねる側', { hp: 50, skills: [mimicSkill] }),
      pvpFighter('味方', { hp: 40 }),
    ] },
    child: { name: 'child', fighters: [pvpFighter('敵')] },
    round: 1,
    lastSkillBySide: { child: { skill: recorded, fighterIdx: 0 } },
  };
}
const mimicActions = [
  [{ fighterIdx: 0, type: 'skill', skillId: 'まねっこ', targetIdx: 0 }, { fighterIdx: 1, type: 'defend' }],
  [{ fighterIdx: 0, type: 'defend' }],
];
{
  // 支援技まねる: 宣言は記録技の1本だけ、role/element/viaMimic が載る
  const healSkill = {
    id: 'かいふくのうた', name: 'かいふくのうた', element: 'water', dmgMult: 1,
    critChance: 0, mpCost: 5, role: 'heal', targetMode: 'allyAll', healPct: 0.3,
  };
  const result = resolvePvp(mimicState(healSkill), mimicActions[0], mimicActions[1], 42);
  const declarations = result.events.filter((e) => e.type === 'skill');
  check('対戦まねる(支援): 宣言が二重にならない', declarations.length === 1,
    JSON.stringify(result.events.map((e) => [e.type, e.moveName])));
  check('対戦まねる(支援): 宣言に記録技のrole/element/viaMimicが載る',
    declarations[0] && declarations[0].moveName === 'かいふくのうた'
    && declarations[0].skillRole === 'heal' && declarations[0].skillElement === 'water'
    && declarations[0].viaMimic === true);
  const heals = result.events.filter((e) => e.type === 'heal');
  check('対戦まねる(支援): 回復イベントは実際に増えた量',
    heals.length === 2 && heals.every((e) => e.amount === 30),
    JSON.stringify(heals));
}
{
  // 攻撃技まねる: まねる宣言→記録技名のダメージ(従来の形を保つ)
  const boomSkill = {
    id: 'ばくはつ', name: 'ばくはつ', element: 'fire', dmgMult: 1.5, critChance: 0,
    mpCost: 6, role: 'attack', targetMode: 'enemy', explosion: true, motion: 'smash',
  };
  const result = resolvePvp(mimicState(boomSkill), mimicActions[0], mimicActions[1], 42);
  const declarations = result.events.filter((e) => e.type === 'skill');
  const damage = result.events.find((e) => e.type === 'damage' && e.actionType === 'skill');
  check('対戦まねる(攻撃): まねる宣言と記録技ダメージが出る',
    declarations.length === 1 && declarations[0].moveName === 'まねっこ'
    && !!damage && damage.moveName === 'ばくはつ');
}
{
  // 復活まねるの不発: miss にも role/viaMimic が載る
  const reviveSkill = {
    id: 'ふっかつのうた', name: 'ふっかつのうた', element: 'light', dmgMult: 1,
    critChance: 0, mpCost: 8, role: 'revive', targetMode: 'fainted', revivePct: 0.5,
  };
  const result = resolvePvp(mimicState(reviveSkill), mimicActions[0], mimicActions[1], 42);
  const declarations = result.events.filter((e) => e.type === 'skill');
  const miss = result.events.find((e) => e.type === 'miss');
  check('対戦まねる(復活不発): 宣言1本+missにrole/viaMimic',
    declarations.length === 1 && declarations[0].viaMimic === true
    && !!miss && miss.skillRole === 'revive' && miss.viaMimic === true,
    JSON.stringify(result.events.map((e) => [e.type, e.moveName, e.skillRole])));
}
check('対戦まねる(攻撃)再生: 記録技を両陣営から探す',
  (onlineSrc.match(/event\.side === 'parent' \? 'child' : 'parent'/g) || []).length >= 3
  && onlineSrc.includes('両陣営から探す'));
check('対戦再生: 宣言/missはイベントのrole・属性を優先し、まねる合図を出す',
  onlineSrc.includes('event.skillRole || skill?.role')
  && onlineSrc.includes('event.skillElement || skill?.element')
  && onlineSrc.includes('event.viaMimic')
  && onlineSrc.includes('playMimicPose'));
check('対戦再生: 回復・復活・MPの数字を頭上に出す(満タンでは出さない)',
  onlineSrc.includes("window.showDamagePopup(amount, false, true,")
  && onlineSrc.includes("window.showDamagePopup(event.amount || 0, false, true,")
  && onlineSrc.includes("event.stat === 'mpRestore'"));

// ---------- 3・8(協力): まねる順序/role、バッジ即時反映 ----------
{
  const applySeg = segment(coopSrc, 'function coopApplySkill', '\nfunction coopBossAction');
  const mimicInfoAt = applySeg.indexOf('mimic: true');
  const declarationAt = applySeg.indexOf("kind: 'skill', actor: f.name, ...actorBase");
  check('協力まねる: infoがskill宣言より前に出る',
    mimicInfoAt >= 0 && declarationAt > mimicInfoAt);
  check('協力まねる: イベントに記録技roleが載り再生側が使う',
    coopSrc.includes('skillRole: skill.role')
    && coopSrc.includes('ev.skillRole || (fighter.skillProfile'));
  // 2026/12/16 追随(loop15): MPは postState の先取りではなく
  // buffStates のイベント時点値だけを反映する形に変わった
  check('協力バッジ: buff再生がすばやさ・会心・クリーン・MPもコピーする',
    coopSrc.includes('t.spdBuffMult = post.spdBuffMult')
    && coopSrc.includes('t.critBuffPct = post.critBuffPct')
    && coopSrc.includes('t.boundTurns = post.boundTurns')
    && coopSrc.includes('if (typeof snap.mp === \'number\') t.mp = snap.mp;')
    && !coopSrc.includes('post.mp > (t.mp || 0)'));
  check('協力バッジ: debuffイベントに状態種別が載り表示用敵へ即反映+チップ更新',
    coopSrc.includes("status: 'atkDown'") && coopSrc.includes("status: 'confuse'")
    && coopSrc.includes("status: label === 'やけど' ? 'burn' : 'poison'")
    && coopSrc.includes('debuffTarget.atkDebuffTurns = turns')
    && coopSrc.includes('debuffTarget.dotLabel'));
  check('協力MP回復: 対象と回復量がイベントに載り再生で即反映する',
    coopSrc.includes('mpRestoreTargets') && coopSrc.includes('ev.mpRestoreTargets'));
}

// ---------- 4・5(フィールド): 潮柱座標と入力ラッチ ----------
{
  const pure = segment(fieldSrc, 'const FB_ARENA_RADIUS', '\n// ---------------------------------------------------------\n// 記録');
  const api = evalSegment(pure, [], [],
    '({ createFieldBattleState, stepFieldBattle })');
  const idle = { mx: 0, mz: 0, dash: false, attack: false, skill: false, ult: false, heal: false, leave: false };
  for (const [kind, label] of [['spout', '潮の柱'], ['tail', '尾びれの波'], ['charge', '潜行突進']]) {
    const state = api.createFieldBattleState({ heroMaxHp: 100, heroAtk: 10, rng: () => 0.5 });
    state.boss.mode = 'telegraph';
    state.boss.telegraph = {
      kind, label, startedAt: 0, fireAt: 0.1, x: 3, z: -4, dirX: 0.6, dirZ: 0.8,
      radius: 3.4, halfAngle: 0.62, width: 5.2, length: 30, damageRatio: 0.1,
    };
    state.hero.x = 10; state.hero.z = 10; // 予告範囲外
    const events = api.stepFieldBattle(state, idle, 0.2);
    const fire = events.find((e) => e.type === 'bossAttackFire');
    check(`フィールド${label}: 発動イベントに座標・種類・向きが残る`,
      !!fire && fire.x === 3 && fire.z === -4 && fire.kind === kind
      && fire.dirX === 0.6 && fire.dirZ === 0.8 && state.boss.telegraph === null,
      JSON.stringify(fire));
  }
  check('フィールド潮柱: 描画はイベント座標を使いspoutWorldに控える',
    fieldSrc.includes('const spoutWorld = (typeof ev.x === \'number\'')
    && fieldSrc.includes('spoutWorld = spoutWorld')
    && !fieldSrc.includes('const tg = fbState && fbState.boss.telegraph'));
  check('フィールド突進/尾びれ: 発動表示がイベント向き・発動時刻基準',
    fieldSrc.includes('fbLungeDir = { x: ev.dirX, z: ev.dirZ }')
    && fieldSrc.includes('fbTailSwingUntil'));
  check('フィールド入力: 開始時と終了時にラッチを全て落とす(タッチも同じラッチ)',
    (fieldSrc.match(/fbClearPressed\(\);/g) || []).length >= 2
    && fieldSrc.includes('fbPressed[key] = true'));
}

// ---------- 6(連携): 栄養完成演出はフィニッシュまで残る ----------
{
  const burstSeg = segment(coopAtkSrc, 'function showBalancedNutritionBurst', '\nfunction shatterBalancedNutritionBurst');
  check('連携栄養演出: 実時間タイマーで砕けたり消えたりしない',
    burstSeg.length > 0 && !burstSeg.includes('setTimeout'));
  check('連携栄養演出: フィニッシュで砕け、後片付けで消える',
    coopAtkSrc.includes('if (balanced) shatterBalancedNutritionBurst();')
    && coopAtkSrc.includes('removeBalancedNutritionBurst();'));
  check('連携バナー: 宣言は短く出す意図のまま(据え置き)',
    coopAtkSrc.includes('宣言バナーは短く出す意図'));
}

// ---------- 7(通常): 回復・復活・MPの数字 ----------
{
  const calls = [];
  const helpers = evalSegment(
    segment(cmdSrc, 'function showAllyHealPopup', '\nif (btnNormalAtk)'),
    ['window'], [{ showDamagePopup: (...args) => calls.push(args) }],
    '({ showAllyHealPopup, showAllyMpPopup })');
  helpers.showAllyHealPopup(0, { id: 'mesh' });
  helpers.showAllyHealPopup(25, { id: 'mesh' });
  helpers.showAllyHealPopup(10, { id: 'mesh' }, 'なかま');
  helpers.showAllyMpPopup(0, { id: 'mesh' });
  helpers.showAllyMpPopup(6, { id: 'mesh' });
  check('回復数字: 増えた量だけ出し、満タンでは出さない',
    calls.length === 3 && calls[0][0] === 25 && calls[0][2] === true
    && calls[1][8] === 'なかま' && calls[2][0] === 6 && calls[2][8] === 'MP',
    JSON.stringify(calls));
  check('回復数字: 支援・復活・ライダー・吸収・必殺吸収へ横展開済み',
    (cmdSrc.match(/showAllyHealPopup\(/g) || []).length >= 8
    && (cmdSrc.match(/showAllyMpPopup\(/g) || []).length >= 2);
}

// ---------- 9(選択強調): 待機更新が1.06倍を含む ----------
// loop54追随: 対象拡大は二値の targetScale ではなく常駐表示の寄せで
// 基準大きさへ織り込む形になった(待機中1.06倍という約束は不変)
check('敵チップ選択強調: 待機の全分岐がisTargetedの1.06倍を含む',
  fxSrc.includes('(mesh.userData.isTargeted && idleOnly) ? 1 : 0, 12)')
  && fxSrc.includes('highlightFactor * (1 + 0.06 * targetBlend) * chargeFactor'));

console.log(`モーション点検loop14 戦闘系統: ${failed ? failed + ' failed' : 'all passed'}`);
process.exitCode = failed ? 1 : 0;
