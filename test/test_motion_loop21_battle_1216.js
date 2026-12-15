/**
 * test/test_motion_loop21_battle_1216.js — モーション点検ループ21(戦闘系統)
 * 対象: 復活時のかばう/反撃の盾の付け直し(協力・対戦) /
 *       継続ダメージ再生での残りターン消費表示(協力ボス・しもべ/対戦)
 * 実行方法: node test/test_motion_loop21_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { stripTypeScriptTypes } = require('node:module');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const coopSrc = read('js/coop-battle.ts');
const onlineSrc = read('js/online-room.ts');
const pvpSrc = read('js/pvp-battle.ts');
const uiSrc = read('js/battle-ui.ts');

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

// ---------- 1(協力): 復活で構えの残りターンが残り、再生で盾を付け直す ----------
{
  const reviveSkill = { name: 'ふっかつ', role: 'revive', revivePct: 0.5, mpCost: 0, element: 'light' };
  const st = coop.coopInitialState('normal', [cf('回復役', { skill: reviveSkill }), cf('かばう役')]);
  st.fighters[1].hp = 0;
  st.fighters[1].coverTurns = 2;
  const evs = coop.coopResolveTurn(st, {
    0: { action: 'skill', target: 'ally1' },
    1: { action: 'guard' },
  });
  check('協力復活生成: reviveイベントが出て構えの残りターンが残る(前提確認)',
    evs.some((e) => e.kind === 'revive' && e.targetIndex === 1)
    && st.fighters[1].hp > 0 && (st.fighters[1].coverTurns || 0) > 0,
    JSON.stringify({ evs: evs.map((e) => e.kind), hp: st.fighters[1].hp, cover: st.fighters[1].coverTurns }));
  const seg = segment(coopSrc, "if (ev.kind === 'revive')", "if (ev.kind === 'buff')");
  check('協力復活再生: hp反映後にかばう優先で盾を付け直す',
    seg.indexOf('fighter.hp = Math.max(1') >= 0
    && seg.indexOf('fighter.hp = Math.max(1') < seg.indexOf('w.setStanceGlow(model, reviveKind, fighter, -1)')
    && seg.includes("(fighter.coverTurns || 0) > 0 ? 'cover'")
    && seg.includes("(fighter.counterStanceTurns || 0) > 0 ? 'counter' : null"));
}

// ---------- 2(協力): 継続ダメージで残りターンが減り、再生でも消費する ----------
{
  const st = coop.coopInitialState('normal', [cf('a'), cf('b')]);
  st.bossDotTurns = 1;
  st.bossDotPct = 0.06;
  st.bossDotLabel = 'どく';
  st.minions = [{ hp: 500, maxHp: 500, atk: 10, dotTurns: 2, dotPct: 0.06, dotLabel: 'やけど' }];
  const evs = coop.coopResolveTurn(st, { 0: { action: 'guard' }, 1: { action: 'guard' } });
  check('協力継続ダメージ生成: ボス・しもべとも残りターンが1減る(前提確認)',
    evs.filter((e) => e.dot).length >= 2
    && st.bossDotTurns === 0
    && st.minions.length === 1 && st.minions[0].dotTurns === 1,
    JSON.stringify({ dot: evs.filter((e) => e.dot).map((e) => e.targetRef), boss: st.bossDotTurns, minion: st.minions[0] && st.minions[0].dotTurns }));
  const seg = segment(coopSrc, 'async function coopPlayDotDamage', 'async function coopPlayEnemyAttack');
  check('協力継続ダメージ再生: 表示用敵の dotTurns をその場で消費する',
    seg.includes('if ((enemy.dotTurns || 0) > 0) enemy.dotTurns -= 1;')
    && seg.indexOf('enemy.hp = Math.max(0, enemy.hp - amount);') < seg.indexOf('enemy.dotTurns -= 1'));
  check('通常戦闘の継続ダメージはダメージ直後に残りターンを減らす(対称の根拠)',
    uiSrc.includes('f.dotTurns = (f.dotTurns || 0) - 1;')
    && uiSrc.includes('e.dotTurns = (e.dotTurns || 0) - 1;'));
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

// ---------- 3(対戦): 復活で構えの残りターンが残り、再生で盾を付け直す ----------
{
  const reviveSkill = {
    id: 'rv', name: 'ふっかつ', role: 'revive', targetMode: 'fainted',
    revivePct: 0.5, mpCost: 5, element: 'light',
  };
  const state = {
    parent: {
      name: 'p',
      fighters: [
        pf('回復役', { spd: 30, skills: [reviveSkill] }),
        pf('反撃役', { hp: 0, counterStanceTurns: 2, counterMult: 0.7 }),
      ],
    },
    child: { name: 'c', fighters: [pf('敵', { spd: 1 })] },
    round: 1, lastSkillBySide: {},
  };
  const r = pctx.api.resolvePvpRound(state,
    [{ fighterIdx: 0, type: 'skill', skillId: 'rv', targetIdx: 1 }],
    [{ fighterIdx: 0, type: 'defend' }], 777);
  const revived = r.state.parent.fighters[1];
  check('対戦復活生成: reviveイベントが出て構えの残りターンが残る(前提確認)',
    r.events.some((e) => e.type === 'revive' && e.fighterIdx === 1)
    && revived.hp > 0 && (revived.counterStanceTurns || 0) > 0,
    JSON.stringify({ evs: r.events.map((e) => e.type), hp: revived.hp, counter: revived.counterStanceTurns }));
  const seg = segment(onlineSrc, "if (event.type === 'revive')", "if (event.type === 'buff'");
  check('対戦復活再生: hp反映後にかばう優先・陣営向きで盾を付け直す',
    seg.indexOf('viewTarget.hp = event.amount') >= 0
    && seg.indexOf('viewTarget.hp = event.amount') < seg.indexOf('setStanceGlow(model, reviveKind, viewTarget')
    && seg.includes("(viewTarget.coverTurns || 0) > 0 ? 'cover'")
    && seg.includes('pvpIsLocalSide(event.side) ? -1 : 1'));
}

// ---------- 4(対戦): 継続ダメージで残りターンが減り、再生でも消費する ----------
{
  const state = {
    parent: { name: 'p', fighters: [pf('毒中', { dotTurns: 1, dotPctPerTurn: 0.06, dotLabel: 'どく' })] },
    child: { name: 'c', fighters: [pf('敵')] },
    round: 1, lastSkillBySide: {},
  };
  const r = pctx.api.resolvePvpRound(state,
    [{ fighterIdx: 0, type: 'defend' }],
    [{ fighterIdx: 0, type: 'defend' }], 42);
  check('対戦継続ダメージ生成: poisonイベントのあと残りターンが0になる(前提確認)',
    r.events.some((e) => e.type === 'poison' && e.damage === 30)
    && r.state.parent.fighters[0].dotTurns === 0,
    JSON.stringify({ evs: r.events, dot: r.state.parent.fighters[0].dotTurns }));
  const seg = segment(onlineSrc, "if (event.type === 'poison')", 'return epoch === pvpPresentationEpoch');
  check('対戦継続ダメージ再生: 表示側 dotTurns を消費し切れたらラベルも消す',
    seg.includes('viewTarget.dotTurns = (viewTarget.dotTurns || 0) - 1;')
    && seg.includes('viewTarget.dotLabel = undefined;'));
}

if (failed) { console.error(`\n${failed} 件失敗`); process.exit(1); }
console.log('\n全件合格');
