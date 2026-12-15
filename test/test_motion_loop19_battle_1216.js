/**
 * test/test_motion_loop19_battle_1216.js — モーション点検ループ19(戦闘系統)
 * 対象: 協力の荒ぶり開始・指名切替・弱点変更の再生表示 /
 *       対戦cleanseSelfの足止め残り回数 / 対戦バフ合流のバッジ残りターン /
 *       対戦かばう・反撃の自己防御バッジ、かばう交代、盾の光の優先順位
 * 実行方法: node test/test_motion_loop19_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { stripTypeScriptTypes } = require('node:module');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const coopSrc = read('js/coop-battle.ts');
const pvpSrc = read('js/pvp-battle.ts');
const onlineSrc = read('js/online-room.ts');
const battleUiSrc = read('js/battle-ui.ts');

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

// ---------- 協力の実関数ロード ----------
const cctx = {
  console, window: {},
  document: { getElementById: () => null, querySelectorAll: () => [] },
  THREE: {},
};
vm.createContext(cctx);
vm.runInContext(
  `${stripTypeScriptTypes(coopSrc)}\nthis.api = { coopInitialState, coopResolveTurn };`,
  cctx);
const coop = cctx.api;
const cf = (name, over = {}) => ({
  name, element: 'nature', hp: 1000, maxHp: 1000, mp: 30, maxMp: 30,
  atk: 50, speed: 99, skill: null, ...over,
});
const guardAll = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [i, { action: 'guard' }]));

// ---------- 1(協力): 指名(focus)の切替イベントと再生反映 ----------
{
  const st = coop.coopInitialState('strongest', [cf('a'), cf('b', { hp: 500 })]);
  st.chargeTurns = -1;
  const evs = coop.coopResolveTurn(st, guardAll(2));
  const focusEv = evs.find((e) => typeof e.focusIdx === 'number');
  check('協力指名: 初回指名で focusIdx 付きイベントが出て状態と一致する',
    !!focusEv && focusEv.focusIdx === st.focusIdx && focusEv.text.includes('狙っている'),
    JSON.stringify({ focusIdx: st.focusIdx, ev: focusEv && focusEv.text }));
  // 同じ人を狙い直すターンではイベントを出さない(表示が変わらない)
  st.focusTurnsLeft = 1;
  const prevFocus = st.focusIdx;
  const evs2 = coop.coopResolveTurn(st, guardAll(2));
  check('協力指名: 同じ人の狙い直しではイベントを出さない',
    st.focusIdx === prevFocus && !evs2.some((e) => typeof e.focusIdx === 'number'),
    JSON.stringify({ prevFocus, focusIdx: st.focusIdx }));
  const seg = segment(coopSrc, "if (typeof ev.focusIdx === 'number'", 'if (ev.enrage');
  check('協力指名再生: 情報バーの指名先をその場で切り替える',
    seg.includes('s.displayState.focusIdx = ev.focusIdx')
    && seg.includes('s.displayState.focusTurnsLeft = 3'));
}

// ---------- 2(協力): 荒ぶり開始の目印と再生演出 ----------
{
  const st = coop.coopInitialState('normal', [cf('a'), cf('b')]);
  st.turn = 44; // 2体編成の荒ぶり開始ターン(34 + (12-2))
  st.chargeTurns = -1;
  const evs = coop.coopResolveTurn(st, guardAll(2));
  const enrage = evs.find((e) => e.enrage);
  check('協力荒ぶり: 開始イベントに enrage 目印と属性が載る',
    !!enrage && enrage.element === 'dark' && enrage.text.includes('荒ぶっている'),
    JSON.stringify(enrage));
  const seg = segment(coopSrc, 'if (ev.enrage', 'coopLog(ev.text);\n  coopUpdateInfoBar();\n  await coopWait(420);\n}\n\nasync function coopPlayFighterAttack');
  check('協力荒ぶり再生: フラッシュとボス位置の光を出し、旧文言も拾う',
    seg.includes("ev.text.includes('が荒ぶっている')")
    && seg.includes('triggerBattleFlash')
    && seg.includes('spawnSkillChargeEffect(enrageMesh'));
}

// ---------- 3(協力): 弱点変更で新しい弱点属性の光を出す ----------
{
  const seg = segment(coopSrc, 'if (ev.weakness && COOP_ELEMENTS.includes(ev.weakness) && s.displayState)', "if (typeof ev.focusIdx === 'number'");
  check('協力弱点変更再生: 表示更新に加えて弱点属性の光をボス位置に出す',
    seg.includes('s.displayState.weakness = ev.weakness')
    && seg.includes('spawnSkillChargeEffect(weaknessMesh, ev.weakness)'));
}

// ---------- 対戦の実関数ロード ----------
const pctx = {
  ELEMENT_AFFINITY: { fire: { nature: 1.5 }, water: { fire: 1.5 }, nature: { water: 1.5 }, light: { dark: 1.5 }, dark: { light: 1.5 } },
  ELEMENT_ATK_STAB: 1.25, DEFEND_DAMAGE_REDUCTION: 0.5, SKILL_ATTACK_POWER_BONUS: 1.3,
};
vm.createContext(pctx);
vm.runInContext(`${stripTypeScriptTypes(pvpSrc)}\nthis.api = { resolvePvpRound };`, pctx);
const pf = (name, over = {}) => ({
  name, element: 'nature', hp: 500, maxHp: 500, mp: 20, maxMp: 20,
  atk: 10, spd: 10, critChance: 0, skills: [], ...over,
});

// ---------- 4(対戦): cleanseSelf で足止めの残り回数まで消える ----------
{
  const skill = {
    id: 'cs', name: '浄化攻撃', role: 'attack', targetMode: 'enemy',
    dmgMult: 1, mpCost: 5, element: 'light', cleanseSelf: true,
  };
  const state = {
    parent: {
      name: 'p',
      fighters: [
        pf('使用者', { spd: 30, skills: [skill] }),
        pf('束縛中', { spd: 1, bound: true, boundTurns: 2, atkDebuffTurns: 2, atkDebuffMult: 0.7 }),
      ],
    },
    child: { name: 'c', fighters: [pf('相手', { spd: 1 })] },
    round: 1,
  };
  const r1 = pctx.api.resolvePvpRound(state,
    [{ fighterIdx: 0, type: 'skill', skillId: 'cs', targetIdx: 0 },
     { fighterIdx: 1, type: 'attack', targetIdx: 0 }],
    [{ fighterIdx: 0, type: 'defend' }], 7);
  const cleansed = r1.state.parent.fighters[1];
  check('対戦cleanseSelf: bound と boundTurns の両方が消え、同ラウンドに行動できる',
    cleansed.bound === false && cleansed.boundTurns === 0
    && r1.events.some((e) => e.type === 'buff' && e.stat === 'cleanse' && e.fighterIdx === 1)
    && !r1.events.some((e) => e.type === 'skip' && e.fighterIdx === 1)
    && r1.events.some((e) => e.type === 'damage' && e.side === 'parent' && e.fighterIdx === 1),
    JSON.stringify({ bound: cleansed.bound, boundTurns: cleansed.boundTurns, ev: r1.events.map((e) => e.type + ':' + (e.stat || '')) }));
}

{
  // 同系統横展開: 通常戦闘の敵側 cleanseSelf 3か所も残り回数を消す
  const sites = battleUiSrc.match(/e\.bound = false; \(e as any\)\.boundTurns = 0; \/\/ loop19/g) || [];
  check('通常戦闘cleanseSelf: 敵側3か所とも boundTurns まで消す(再束縛で復活しない)',
    sites.length === 3, `sites=${sites.length}`);
}

// ---------- 5(対戦): バフ/デバフ再付与の合流を再生側でも使う ----------
{
  const seg = segment(onlineSrc, 'if (viewTarget && skill) {', "if (event.stat === 'cleanse')");
  check('対戦バフ再生: atk/def/spd/crit は生成側と同じ合流でバッジ残りターンを出す',
    seg.includes("mergeBuff(viewTarget.atkBuffMult, viewTarget.atkBuffTurns, skill.atkBuffMult, skill.buffTurns || 3, 'higher')")
    && seg.includes('mergeShared(viewTarget.defBuffMult, viewTarget.defBuffTurns, skill.defBuffMult, skill.buffTurns || 3)')
    && seg.includes('mergeShared(viewTarget.spdBuffMult, viewTarget.spdBuffTurns, skill.spdBuffMult, skill.buffTurns || 3)')
    && seg.includes("mergeBuff(viewTarget.critBuffPct, viewTarget.critBuffTurns, skill.critBuffPct, skill.buffTurns || 3, 'higher')"));
  const seg2 = segment(onlineSrc, "if (event.stat === 'atkDown')", "if (event.stat === 'burn')");
  check('対戦デバフ再生: atkDown/defDown/spdDown も生成側と同じ向きの合流を使う',
    seg2.includes("skill.atkDebuffMult, skill.debuffTurns || 2, 'lower'")
    && seg2.includes("skill.defDebuffMult, skill.debuffTurns || 2, 'higher'")
    && seg2.includes('mergeShared(viewTarget.spdBuffMult, viewTarget.spdBuffTurns, skill.spdDebuffMult, skill.debuffTurns || 2)'));
}

// ---------- 6(対戦): かばう・反撃の自己防御バッジ / かばう交代 / 盾の優先 ----------
{
  // 前提: かばう+反撃+自己防御の複合技は cover→counter の順にイベントが出る
  const skill = {
    id: 'cv', name: '衛兵の盾号令', role: 'buff', targetMode: 'allyAll',
    coverTurns: 2, coverMult: 0.7, counterTurns: 2, counterMult: 0.7,
    selfDefBuffMult: 0.65, mpCost: 10, element: 'dark',
  };
  const state = {
    parent: { name: 'p', fighters: [pf('かばう役', { spd: 30, skills: [skill] }), pf('味方', { spd: 1 })] },
    child: { name: 'c', fighters: [pf('相手', { spd: 1 })] },
    round: 1,
  };
  const r = pctx.api.resolvePvpRound(state,
    [{ fighterIdx: 0, type: 'skill', skillId: 'cv' }, { fighterIdx: 1, type: 'defend' }],
    [{ fighterIdx: 0, type: 'defend' }], 7);
  const stats = r.events.filter((e) => e.type === 'buff').map((e) => e.stat);
  const actor = r.state.parent.fighters[0];
  check('対戦かばう複合技: cover→counter の順で、自己防御バフが付く(前提確認)',
    stats.join(',') === 'cover,counter' && actor.defBuffMult === 0.65 && actor.defBuffTurns === 1,
    JSON.stringify({ stats, defBuffMult: actor.defBuffMult, defBuffTurns: actor.defBuffTurns }));

  const counterSeg = segment(onlineSrc, "if (event.stat === 'counter') {", "if (event.stat === 'cover' && !isCoverTrigger)");
  check('対戦反撃再生: かばう無しのときだけ自己防御バフをバッジへ反映する',
    counterSeg.includes('skill.selfDefBuffMult && !skill.coverTurns')
    && counterSeg.includes('viewTarget.defBuffTurns = m.turns'));
  const coverSeg = segment(onlineSrc, "if (event.stat === 'cover' && !isCoverTrigger) {", '// 2026/12/11 追加(ため・反撃モーション)');
  check('対戦かばう再生: 交代で前の人のバッジ・盾を消し、自己防御バフも出す',
    coverSeg.includes('other.coverTurns = 0')
    && coverSeg.includes("const otherKind = (other.counterStanceTurns || 0) > 0 ? 'counter' : null")
    && coverSeg.includes('if (skill.selfDefBuffMult)')
    && coverSeg.includes('viewTarget.defBuffTurns = m.turns'));
  const glowSeg = segment(onlineSrc, 'const stanceModel = pvpModelForSide', "if (event.stat === 'charge')");
  check('対戦構え盾再生: かばう+反撃ではラウンド終了時と同じくかばう色を優先する',
    glowSeg.includes("const stanceKind = (viewTarget.coverTurns || 0) > 0 ? 'cover' : 'counter'")
    && glowSeg.includes('setStanceGlow(stanceModel, stanceKind, viewTarget, stanceFacing)'));
}

console.log(`モーション点検loop19 戦闘系統: ${failed ? failed + ' failed' : 'all passed'}`);
process.exitCode = failed ? 1 : 0;
