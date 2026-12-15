/**
 * test/test_motion_loop22_battle_1216.js — モーション点検ループ22(戦闘系統)
 * 対象:
 *  1. 協力: しもべ撃破で表示配列が詰まっても、後続イベントの minionN 参照が
 *     生成側の番号のまま同じ個体を指す(召喚の番号も生成側とそろう)
 *  2. 対戦: ぼうぎょの構えはラウンド開始から効くのに、再生側に
 *     「ぼうぎょ中」バッジが無かった(通常戦闘・協力とそろえる)
 *  3. 通常: 菌王の腐敗で奪った攻撃力アップ(999ターン)が
 *     バッジに「あと999」と出ていた(永続級は残りターンを出さない)
 * 実行方法: node test/test_motion_loop22_battle_1216.js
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
  `${stripTypeScriptTypes(coopSrc)}\nthis.api = { coopInitialState, coopResolveTurn, coopEnemyForRef, setSession: (s) => { coopSession = s; } };`,
  cctx);
const coop = cctx.api;
const cf = (name, over = {}) => ({
  name, element: 'nature', hp: 1000, maxHp: 1000, mp: 30, maxMp: 30,
  atk: 50, speed: 99, skill: null, ...over,
});

// ---------- 1(協力): しもべ撃破後の minionN 参照ずれ ----------
{
  // 生成側: minion0 を倒したあとも、後続の攻撃・しもべ行動は
  // 生成配列の番号(minion1)のままイベントに載る(前提確認)
  const st = coop.coopInitialState('normal', [
    cf('速い役', { speed: 99, atk: 500 }),
    cf('遅い役', { speed: 50, atk: 10 }),
  ]);
  st.minions = [
    { hp: 10, maxHp: 10, atk: 1 },
    { hp: 500, maxHp: 500, atk: 1 },
  ];
  st.bossSpeed = 1;
  const evs = coop.coopResolveTurn(st, {
    0: { action: 'attack', target: 'minion0' },
    1: { action: 'attack', target: 'minion1' },
  });
  const refs = evs.map((e) => `${e.kind}:${e.actorRef || ''}->${e.targetRef || ''}`);
  check('協力生成: minion0撃破後も後続イベントは minion1 を指す(前提確認)',
    evs.some((e) => e.kind === 'attack' && e.targetRef === 'minion0' && e.targetDown)
    && evs.some((e) => e.kind === 'attack' && e.actorIndex === 1 && e.targetRef === 'minion1'),
    JSON.stringify(refs));

  // 再生側: minion0 が表示配列から消えたあとでも minion1 は同じ個体を指す
  const m0 = { name: 'm0', coopMinionIndex: 0 };
  const m1 = { name: 'm1', coopMinionIndex: 1 };
  const m2 = { name: 'm2', coopMinionIndex: 2 };
  coop.setSession({ bossEnemy: { name: 'boss' }, minionEnemies: [m1, m2] }); // m0 撃破・除去後
  check('協力再生: 撃破で配列が詰まっても minion1/minion2 は同じ個体を指す',
    coop.coopEnemyForRef('minion1') === m1 && coop.coopEnemyForRef('minion2') === m2,
    JSON.stringify({
      minion1: coop.coopEnemyForRef('minion1') && coop.coopEnemyForRef('minion1').name,
      minion2: coop.coopEnemyForRef('minion2') && coop.coopEnemyForRef('minion2').name,
    }));
  coop.setSession(null);

  const removeSeg = segment(coopSrc, 'async function coopRemoveMinionVisual', 'function coopApplyRetiredOwner');
  check('協力再生: しもべ除去で残りの coopMinionIndex を振り直さない',
    removeSeg.length > 0 && !removeSeg.includes('m.coopMinionIndex = i'));
  const playSeg = segment(coopSrc, 'async function coopPlayEvents', 'async function coopPlayEvent');
  const summonSeg = segment(coopSrc, 'async function coopPlaySummon', '/** しもべ撃破の見た目');
  check('協力再生: 召喚しもべの番号は生成側(ターン開始時の体数から連番)で付ける',
    playSeg.includes('replayNextMinionIndex = preState.minions.length')
    && summonSeg.includes('replayNextMinionIndex')
    && !summonSeg.includes('s.minionEnemies.length)'));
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

// ---------- 2(対戦): ぼうぎょ中バッジ ----------
{
  // 生成側: ぼうぎょは行動順の前に全員へ付く(速い敵の攻撃でも軽減される)
  const state = {
    parent: { name: 'p', fighters: [pf('守る役', { spd: 1 })] },
    child: { name: 'c', fighters: [pf('速い敵', { spd: 99, atk: 100 })] },
    round: 1, lastSkillBySide: {},
  };
  const r = pctx.api.resolvePvpRound(state,
    [{ fighterIdx: 0, type: 'defend' }],
    [{ fighterIdx: 0, type: 'attack', targetIdx: 0 }], 42);
  const dmg = r.events.find((e) => e.type === 'damage');
  check('対戦生成: defendイベントより先の攻撃でもぼうぎょ軽減が効く(前提確認)',
    r.events[0].type === 'damage' && dmg && dmg.damage < 100
    && r.events.some((e) => e.type === 'defend'),
    JSON.stringify(r.events.map((e) => `${e.type}:${e.damage || ''}`)));

  const badgeSeg = segment(onlineSrc, 'function pvpStatusBadges', 'function pvpRenderStatusBadges');
  check('対戦バッジ: defending で「ぼうぎょ中」を出す(通常戦闘とそろえる)',
    badgeSeg.includes('fighter.defending') && badgeSeg.includes('ぼうぎょ中'));
  const animateSeg = segment(onlineSrc, 'async function pvpAnimateRound', "if (event.type === 'damage')");
  check('対戦再生: defendイベントの者を再生開始時点でぼうぎょ中にする',
    animateSeg.includes("event.type === 'defend'")
    && animateSeg.includes('.defending = true'));
  check('通常戦闘バッジ: defending で「ぼうぎょ中」を出す(対称の根拠)',
    uiSrc.includes("if (e.defending)") && uiSrc.includes("'ぼうぎょ中'"));
}

// ---------- 3(通常): 永続級の攻撃力アップに残りターンを出さない ----------
{
  check('通常生成: 菌王の腐敗は攻撃力アップ999ターンで持つ(前提確認)',
    uiSrc.includes('e.atkBuffTurns = 999'));
  const badgeSeg = segment(uiSrc, 'function getStatusBadgesHtml', 'function refreshAllStatusOverheadIcons');
  const atkSeg = segment(badgeSeg, 'if ((e.atkBuffTurns || 0) > 0)', 'if ((e.defBuffTurns || 0) > 0)');
  check('通常バッジ: 攻撃力アップも永続級(90超)は残りターンを出さない',
    atkSeg.includes('e.atkBuffTurns > 90 ? null : e.atkBuffTurns'),
    atkSeg.trim());
  check('通常バッジ: 防御側は従来どおり永続級で残りターンを出さない(対称の根拠)',
    badgeSeg.includes('e.defBuffTurns > 90 ? null : e.defBuffTurns'));
}

if (failed) { console.error(`\n${failed} 件失敗`); process.exit(1); }
console.log('\n全件合格');
