/**
 * test/test_motion_loop15_battle_1216.js — モーション点検ループ15 2周目(戦闘系統)
 * 対象: 対戦かばう成立表示/盾閃光 / フィールド潮柱の結果フェーズ残留 /
 *       協力ボス回復0 / 協力爆発自傷再生 / 協力バフ・構え残りターンとMP先取り /
 *       協力ためバッジと中断・downでの消去 / 防御ダウンの頭上・バッジ表示 /
 *       足元リング2種の実寸追随 / 協力単体クリーン・単体回復+バフの対象限定
 * 実行方法: node test/test_motion_loop15_battle_1216.js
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
const sceneSrc = read('js/battle-scene.ts');
const uiSrc = read('js/battle-ui.ts');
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
  return new Function(...params, stripTypeScriptTypes(code) + `\nreturn ${returnExpr};`)(...args);
}

// ---------- 1(対戦): かばう成立イベントと再生表示 ----------
{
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
  const st = {
    parent: { name: 'parent', fighters: [pf('攻撃側', { spd: 30 })] },
    child: { name: 'child', fighters: [pf('まもられる', { spd: 1 }), pf('かばう側', { spd: 1, coverTurns: 2, coverMult: 0.7 })] },
    round: 1,
  };
  const res = pctx.api.resolvePvpRound(st,
    [{ fighterIdx: 0, type: 'attack', targetIdx: 0 }],
    [{ fighterIdx: 0, type: 'defend' }, { fighterIdx: 1, type: 'defend' }], 42);
  const trigger = res.events.find((e) => e.type === 'buff' && e.stat === 'cover' && e.moveName === 'かばう');
  check('対戦かばう成立: 合図イベントが出る(旧互換の形のまま)', !!trigger && trigger.fighterIdx === 1,
    JSON.stringify(res.events.map((e) => [e.type, e.stat, e.moveName])));
  const buffSeg = segment(onlineSrc, "if (event.type === 'buff' || event.type === 'debuff')", "if (event.type === 'miss')");
  check('対戦かばう成立: 「構えをとった」ではなく「かばった」と出す',
    buffSeg.includes('isCoverTrigger') && buffSeg.includes('が みかたを かばった！'));
  check('対戦かばう成立: 盾閃光は技名検索の外で実行される',
    buffSeg.indexOf('flashStanceShield(model)') >= 0
    && buffSeg.indexOf('flashStanceShield(model)') < buffSeg.indexOf('const skill = pvpBattleState'));
  check('対戦かばう成立: 構え残りターンを成立イベントで上書きしない',
    buffSeg.includes("event.stat === 'cover' && !isCoverTrigger"));
}

// ---------- 2(フィールド): 結果フェーズで潮柱を隠す ----------
{
  const seg = segment(fieldSrc, 'function fbSyncMeshes', '\nfunction updateFieldBattle');
  check('フィールド潮柱: phase!==fight では隠す(時計停止で凍結しない)',
    seg.includes("fbState.phase !== 'fight'") && seg.includes('fbSpoutMesh.visible = false;')
    && seg.indexOf("fbState.phase !== 'fight'") < seg.indexOf('spoutHideAt'));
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
function coopSetup(fighters, bossKey = 'easy') {
  const st = coop.coopInitialState(bossKey, fighters);
  st.turn = 2; // ボスのため開始(turn%3===1)を避ける
  st.chargeTurns = -1;
  return st;
}
const guardAll = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [i, { action: 'guard' }]));

// ---------- 3(協力): ボスターン終了回復0 ----------
{
  // summon ギミック: しもべがいてもボス満タンなら回復イベントなし
  const st = coopSetup([cf('a'), cf('b')], 'normal');
  st.turn = 3;
  st.minions = [{ hp: 100, maxHp: 100, atk: 1 }];
  st.bossHp = st.bossMaxHp;
  const evs = coop.coopResolveTurn(st, guardAll(2));
  check('協力ボス回復: 満タンでは0回復イベントを出さない(召喚側)',
    !evs.some((e) => e.kind === 'heal' && (e.amount || 0) <= 0),
    JSON.stringify(evs.filter((e) => e.kind === 'heal')));
  // shield ギミック: シールド中でも満タンならなし、減っていれば出る
  const st2 = coopSetup([cf('a'), cf('b')], 'hard');
  st2.shield = 100; st2.shieldMax = 100;
  st2.bossHp = st2.bossMaxHp;
  const evs2 = coop.coopResolveTurn(st2, guardAll(2));
  check('協力ボス回復: 満タンでは0回復イベントを出さない(シールド側)',
    !evs2.some((e) => e.kind === 'heal'));
  const st3 = coopSetup([cf('a'), cf('b')], 'hard');
  st3.shield = 100; st3.shieldMax = 100;
  st3.bossHp = st3.bossMaxHp - 500;
  const evs3 = coop.coopResolveTurn(st3, guardAll(2));
  check('協力ボス回復: 実際に回復したら従来どおり出る',
    evs3.some((e) => e.kind === 'heal' && e.amount > 0));
  const healSeg = segment(coopSrc, 'async function coopPlayHeal', '\nasync function coopPlaySummon');
  check('協力ボス回復: 旧ホストの0回復も再生側で出さない',
    healSeg.includes('if (amount <= 0) return;'));
}

// ---------- 4(協力): 爆発系自傷 ----------
{
  const boom = {
    name: 'ばくはつ', role: 'attack', target: 'single', dmgMult: 1.5,
    mpCost: 5, element: 'fire', effectElement: 'fire', motion: 'smash',
    explosion: true, selfDamagePct: 0.1,
  };
  const st = coopSetup([cf('爆発側', { skill: boom }), cf('味方')]);
  const evs = coop.coopResolveTurn(st, { 0: { action: 'skill', target: 'boss' }, 1: { action: 'guard' } });
  const self = evs.find((e) => e.kind === 'attack' && e.targetRef === 'ally0');
  check('協力自傷: selfDamage の任意項目付きでイベントが出る',
    !!self && self.selfDamage === true && self.amount === 100 && self.targetIndex === 0,
    JSON.stringify(evs.map((e) => [e.kind, e.targetRef, e.amount])));
  const seg = segment(coopSrc, 'async function coopPlayFighterAttack', '\n/**\n * 2026/12/16 追加(モーション点検): ボス大技');
  check('協力自傷: 再生側は味方モデルへ被弾・数字・HP反映を出す',
    seg.includes('ev.selfDamage') && seg.includes("ev.targetRef.startsWith('ally')")
    && seg.includes('target.hp = Math.max(0, target.hp - selfAmount)')
    && seg.includes("'ally', false, selfModel"));
}

// ---------- 5(協力): バフ・構え残りターンとMP ----------
{
  const buffSkill = {
    name: 'ちからアップ', role: 'buff', target: 'single', atkBuffMult: 1.5,
    buffTurns: 3, mpCost: 5, element: 'nature', motion: 'buff',
  };
  const st = coopSetup([cf('支援', { skill: buffSkill }), cf('対象')]);
  const evs = coop.coopResolveTurn(st, { 0: { action: 'skill', target: 'ally1' }, 1: { action: 'guard' } });
  const buffEv = evs.find((e) => e.kind === 'buff');
  const snap = buffEv && buffEv.buffStates && buffEv.buffStates.find((e) => e.index === 1);
  check('協力バフ: 付与時点の残りターン(3)が任意項目に載る',
    !!snap && snap.atkBuffTurns === 3, JSON.stringify(buffEv));
  check('協力バフ: ターン終了後の状態は2ターン(表示は付与時点を使う前提)',
    st.fighters[1].atkBuffTurns === 2);
  check('協力バフ: MPはイベント時点値(ターン終了+6を先取りしない)',
    !!snap && snap.mp === 30 && st.fighters[1].mp === 30,
    `snap=${snap && snap.mp} post=${st.fighters[1].mp}`);
  const skillEv = evs.find((e) => e.kind === 'skill');
  const skillSnap0 = skillEv && skillEv.buffStates && skillEv.buffStates.find((e) => e.index === 0);
  check('協力バフ: skillイベントのMP控えは消費直後(25)で先取りしない',
    !!skillSnap0 && skillSnap0.mp === 25 && st.fighters[0].mp === 30, // 終了後+6で上限30
    `snap=${skillSnap0 && skillSnap0.mp} post=${st.fighters[0].mp}`);
  // かばう構え
  const coverSkill = {
    name: 'まもりの構え', role: 'buff', target: 'single', coverTurns: 3,
    coverMult: 0.7, mpCost: 0, element: 'nature', motion: 'buff',
  };
  const st2 = coopSetup([cf('盾役', { skill: coverSkill }), cf('味方')]);
  const evs2 = coop.coopResolveTurn(st2, { 0: { action: 'skill', target: 'ally0' }, 1: { action: 'guard' } });
  const coverEv = evs2.find((e) => e.kind === 'buff');
  const coverSnap = coverEv && coverEv.buffStates && coverEv.buffStates[0];
  check('協力構え: かばう残りターンは付与時点の3が載る(終了後は2)',
    !!coverSnap && coverSnap.coverTurns === 3 && st2.fighters[0].coverTurns === 2,
    JSON.stringify(coverEv));
  const buffPlaySeg = segment(coopSrc, "if (ev.kind === 'buff')", "if (ev.kind === 'debuff')");
  check('協力バフ再生: buffStates を優先し、旧イベントでもMPを先取りしない',
    buffPlaySeg.includes('ev.buffStates') && !buffPlaySeg.includes('post.mp > (t.mp'));
}

// ---------- 6(協力): ためバッジと中断・down ----------
{
  const chargeSkill = {
    name: 'ため攻撃', role: 'attack', target: 'single', dmgMult: 1,
    chargeMult: 2, mpCost: 5, element: 'fire', effectElement: 'fire', motion: 'smash',
  };
  const st = coopSetup([cf('ため側', { skill: chargeSkill }), cf('味方')]);
  const evs = coop.coopResolveTurn(st, { 0: { action: 'skill', target: 'boss' }, 1: { action: 'guard' } });
  check('協力ため: 開始イベントが出る', evs.some((e) => e.fighterChargeStart));
  // 次ターンに足止めで中断
  st.fighters[0].bound = true;
  st.fighters[0].boundTurns = 2;
  const evs2 = coop.coopResolveTurn(st, guardAll(2));
  check('協力ため: 足止め中断に chargeInterrupted が載る',
    evs2.some((e) => e.chargeInterrupted === true) && !st.fighters[0].chargingSkill,
    JSON.stringify(evs2.map((e) => [e.kind, e.text])));
  const startSeg = segment(coopSrc, 'if (ev.fighterChargeStart)', 'if (ev.chargeStart)');
  check('協力ため再生: 開始直後に chargingSkill 相当と entity 結び付けをする',
    startSeg.includes('fighter.chargingSkill = {')
    && startSeg.includes('model.userData.chargeGlow.entity = fighter'));
  check('協力ため再生: 中断(旧ホスト文言含む)で表示を消す',
    startSeg.includes('ev.chargeInterrupted') && startSeg.includes('coopClearChargeDisplay'));
  const downSeg = segment(coopSrc, "if (ev.kind === 'down')", '// info系');
  check('協力ため再生: down でもため表示を消す', downSeg.includes('coopClearChargeDisplay(fighter)'));
  check('協力ため再生: 発動(chargeRelease)でもバッジを消す',
    coopSrc.includes('if (ev.chargeRelease) {') && coopSrc.includes('coopClearChargeDisplay(fighter);'));
}

// ---------- 7: 防御ダウン表示 ----------
{
  const emoji = evalSegment(
    segment(sceneSrc, 'function getStatusOverheadEmoji', '\nconst statusOverheadTextureCache'),
    [], [], 'getStatusOverheadEmoji');
  check('頭上アイコン: 防御ダウンは下向き(🔻)で防御アップの盾と違う',
    emoji({ defBuffTurns: 2, defBuffMult: 1.3 }) === '🔻'
    && emoji({ defBuffTurns: 2, defBuffMult: 0.7 }) === '🛡️');
  check('頭上アイコン: 優先順位はバッジ定義(攻↑→防→速)に合う',
    emoji({ atkBuffTurns: 2, defBuffTurns: 2, defBuffMult: 1.3 }) === '🔺'
    && emoji({ defBuffTurns: 2, defBuffMult: 1.3, spdBuffTurns: 2, spdBuffMult: 0.7 }) === '🔻');
  check('バッジ: 防御ダウンのアイコンも下向き',
    uiSrc.includes("icon: isDown ? '🔻' : '🛡️'"));
}

// ---------- 8: 足元リング2種の実寸追随 ----------
{
  const layoutCode = segment(fxSrc, 'function whiteHealRingLayout', '\nfunction spawnWhiteHealRing')
    + segment(fxSrc, 'function bossChargeGlowLayout', '\nfunction spawnBossChargeGlow');
  const layouts = evalSegment(layoutCode,
    ['window', 'battleModelWorldMetrics'],
    [{}, (mesh) => mesh.userData.metrics],
    '({ whiteHealRingLayout, bossChargeGlowLayout })');
  const small = { userData: { metrics: { height: 0.95, frontRadius: 0.33, baseScale: 1 } } };
  const big = { userData: { metrics: { height: 1.9, frontRadius: 0.66, baseScale: 2 } } };
  const hs = layouts.whiteHealRingLayout(small);
  const hb = layouts.whiteHealRingLayout(big);
  check('回復リング: 大きいモデルほどワールド外径が大きく、標準体格は従来寸法に近い',
    hb.outerWorld > hs.outerWorld && Math.abs(hs.outerWorld - 0.41) < 0.01,
    `small=${hs.outerWorld} big=${hb.outerWorld}`);
  check('回復リング: ローカル倍率は baseScale で割ってワールド寸法を一定にする',
    Math.abs(hb.localScale * 0.38 * 2 - hb.outerWorld) < 1e-9);
  const bs = layouts.bossChargeGlowLayout(small);
  const bb = layouts.bossChargeGlowLayout(
    { userData: { metrics: { height: 2.6, frontRadius: 0.9, baseScale: 2 } } });
  check('ボスため輪: 大きいボスほど輪が大きく、味方サイズは従来寸法に近い',
    bb.outerWorld > bs.outerWorld && Math.abs(bs.outerWorld - 0.58) < 0.01
    && Math.abs(bb.groupScale * 0.60 - bb.outerWorld) < 1e-9,
    `small=${bs.outerWorld} big=${bb.outerWorld}`);
  // 2026/12/16 変更: ボスための足元輪は削除済み。回復リング(一瞬の演出)は従来どおり
  check('足元リング: 回復リングは実寸倍率を掛け続け、ボスため輪は無い',
    fxSrc.includes('healRingLayout.localScale * (1 + eased * 1.9)')
    && !fxSrc.includes('bossGlowLayout.groupScale * pulse'));
}

// ---------- 9(協力): 単体クリーン / 単体回復+バフ ----------
{
  const cleanseHeal = {
    name: 'いやしのクリーン', role: 'heal', target: 'single', healPct: 0.3,
    cleanse: true, mpCost: 5, element: 'light', motion: 'heal',
  };
  const st = coopSetup([cf('支援', { skill: cleanseHeal }), cf('対象', { hp: 500 }), cf('他人')]);
  st.fighters[1].bound = true; st.fighters[1].boundTurns = 2;
  const evs = coop.coopResolveTurn(st, { 0: { action: 'skill', target: 'ally1' }, 1: { action: 'guard' }, 2: { action: 'guard' } });
  const cleanseEv = evs.find((e) => e.kind === 'buff');
  check('協力単体クリーン: 対象indexが載り演出は1人だけになる',
    !!cleanseEv && cleanseEv.targetIndex === 1 && cleanseEv.targetRef === 'ally1',
    JSON.stringify(cleanseEv));

  const healBuff = {
    name: 'いちごケア', role: 'heal', target: 'single', healPct: 0.3,
    atkBuffMult: 1.4, buffTurns: 2, mpCost: 5, element: 'light', motion: 'heal',
  };
  const st2 = coopSetup([cf('支援', { skill: healBuff }), cf('対象', { hp: 500 }), cf('他人')]);
  const evs2 = coop.coopResolveTurn(st2, { 0: { action: 'skill', target: 'ally1' }, 1: { action: 'guard' }, 2: { action: 'guard' } });
  const hbEv = evs2.find((e) => e.kind === 'buff');
  check('協力単体回復+バフ: 対象indexが載り演出は1人だけになる',
    !!hbEv && hbEv.targetIndex === 1
    && hbEv.buffStates && hbEv.buffStates.length === 1 && hbEv.buffStates[0].atkBuffTurns === 2,
    JSON.stringify(hbEv));

  const buffCleanse = {
    name: '浄化バフ', role: 'buff', target: 'single', atkBuffMult: 1.4,
    buffTurns: 2, cleanse: true, mpCost: 5, element: 'light', motion: 'buff',
  };
  const st3 = coopSetup([cf('支援', { skill: buffCleanse }), cf('対象'), cf('他人')]);
  st3.fighters[1].bound = true; st3.fighters[1].boundTurns = 2;
  const evs3 = coop.coopResolveTurn(st3, { 0: { action: 'skill', target: 'ally1' }, 1: { action: 'guard' }, 2: { action: 'guard' } });
  const buffEvs3 = evs3.filter((e) => e.kind === 'buff');
  check('協力単体バフ+クリーン: どちらの buff イベントも対象1人',
    buffEvs3.length === 2 && buffEvs3.every((e) => e.targetIndex === 1),
    JSON.stringify(buffEvs3.map((e) => e.targetIndex)));

  const allCleanse = {
    name: '全体クリーン', role: 'heal', target: 'all', healPct: 0.3,
    cleanse: 'all', mpCost: 5, element: 'light', motion: 'heal',
  };
  const st4 = coopSetup([cf('支援', { skill: allCleanse }), cf('対象', { hp: 500 }), cf('他人', { hp: 500 })]);
  st4.fighters[1].bound = true; st4.fighters[1].boundTurns = 2;
  st4.fighters[2].bound = true; st4.fighters[2].boundTurns = 2;
  const evs4 = coop.coopResolveTurn(st4, { 0: { action: 'skill', target: 'ally1' }, 1: { action: 'guard' }, 2: { action: 'guard' } });
  const allEv = evs4.find((e) => e.kind === 'buff');
  check('協力全体クリーン: 従来どおり対象indexなし(全員演出)',
    !!allEv && allEv.targetIndex === undefined, JSON.stringify(allEv));
}

console.log(`モーション点検loop15 戦闘系統: ${failed ? failed + ' failed' : 'all passed'}`);
process.exitCode = failed ? 1 : 0;
