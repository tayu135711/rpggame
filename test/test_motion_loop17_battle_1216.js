/**
 * test/test_motion_loop17_battle_1216.js — モーション点検ループ17(戦闘系統)
 * 対象: 協力シールド再生の表示反映 / ボス大技・足止めのため表示 /
 *       協力召喚の複数体まとめ再生 / 対戦気絶時のため表示・中断
 * 実行方法: node test/test_motion_loop17_battle_1216.js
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

// ---------- 1(協力): シールド再生イベントと再生側の表示反映 ----------
{
  const st = coop.coopInitialState('hard', [cf('a'), cf('b')]);
  st.turn = 2;
  st.chargeTurns = -1;
  st.shield = 0;
  st.shieldMax = 100; // 割れた旧シールドの最大(再生で作り直される)
  st.shieldRegenTurns = 1;
  st.shieldRegenCount = 0;
  const evs = coop.coopResolveTurn(st, guardAll(2));
  const regen = evs.find((e) => e.shieldRegen);
  check('協力シールド再生: shieldRegen 目印と再生後残量が載る',
    !!regen && regen.shieldAfter === st.shield && st.shield > 0 && st.shieldMax === st.shield,
    JSON.stringify(regen));
  const seg = segment(coopSrc, 'if (ev.shieldRegen', 'if (ev.weakness && COOP_ELEMENTS.includes(ev.weakness) && s.displayState)');
  check('協力シールド再生再生: 表示残量/最大を更新し光と情報バーを出す(旧文言も拾う)',
    seg.length > 0
    && seg.includes('s.displayState.shield = ev.shieldAfter')
    && seg.includes('s.displayState.shieldMax = ev.shieldAfter')
    && seg.includes('spawnSkillChargeEffect')
    && seg.includes("ev.text.includes('が再生した')")
    && seg.includes('coopUpdateInfoBar()'));
}

// ---------- 2(協力): ボスため表示(大技で消える・足止めで遅れる) ----------
{
  const bigSeg = segment(coopSrc, 'async function coopPlayBossBigAttack', 'async function coopPlayDotDamage');
  check('協力大技再生: 撃った時点でため表示(chargeTurns)を消す',
    bigSeg.includes('s.displayState.chargeTurns = -1') && bigSeg.includes('coopUpdateInfoBar()'));
  const singleSeg = segment(coopSrc, "if (ev.kind === 'boss') {", "if (ev.kind === 'down')");
  check('協力大技単体再生: 被弾が無い場合もため表示を消す',
    singleSeg.includes('s.displayState.chargeTurns = -1'));
  // 2026/12/16 追随(loop41): おこり・にらみを拾うため状態種別は
  // coopDebuffStatus に寄せられた(足止めでため表示を遅らせる挙動は不変)。
  const bindSeg = segment(coopSrc, "else if (coopDebuffStatus === 'bind')", "else if (coopDebuffStatus === 'confuse')");
  check('協力足止め再生: ボスの大技遅延ぶんため表示も遅らせる',
    bindSeg.includes('s.displayState.chargeTurns >= 0')
    && bindSeg.includes('s.displayState.chargeTurns += turns'));
}

// ---------- 3(協力): 召喚は複数体まとめて1モーション ----------
{
  // 9体編成では1回の召喚で2体呼ぶ(addCount = ceil(9/8))
  const fighters = Array.from({ length: 9 }, (_, i) => cf(`f${i}`));
  const st = coop.coopInitialState('normal', fighters);
  st.turn = 6; // 召喚ターン(turn % 4 === 2)
  st.chargeTurns = -1;
  const evs = coop.coopResolveTurn(st, guardAll(9));
  const summons = evs.filter((e) => e.summon && e.minion);
  check('協力召喚: 9体編成の1行動で召喚イベントが2件出る(前提確認)',
    summons.length === 2, JSON.stringify(evs.map((e) => [e.kind, e.summon])));
  const groupSeg = segment(coopSrc, '召喚は1回のボス行動で複数体呼ぶ', "if (ev.kind === 'boss' && ev.bigAttack)");
  check('協力召喚再生: 連続する召喚イベントをまとめて1回で再生する',
    groupSeg.includes('next.summon && next.minion')
    && groupSeg.includes('coopPlaySummon(summonEvs[0]!, summonEvs.slice(1))'));
  const playSeg = segment(coopSrc, 'async function coopPlaySummon', '/** しもべ撃破の見た目');
  check('協力召喚再生: モーション・バナーは1回、全員を出現させ入場姿勢も全員分',
    (playSeg.match(/w\.triggerAttackMotion\(bossMesh/g) || []).length === 1
    && (playSeg.match(/showSkillBanner\('しもべを よぶ'/g) || []).length === 1
    && playSeg.includes('for (const summonEv of summonEvs)')
    && playSeg.includes('newMinions.map'));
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

// ---------- 4(対戦): こんらん攻撃で倒れたらためも中断する ----------
{
  const chargeSkill = {
    id: 'charge1', name: 'ため技', role: 'attack', targetMode: 'enemy',
    dmgMult: 2, chargeMult: 3, mpCost: 5, element: 'fire',
  };
  const reviveAll = {
    id: 'rev', name: '全体復活', role: 'revive', targetMode: 'faintedAll',
    revivePct: 0.5, mpCost: 5, element: 'light',
  };
  const mkState = () => ({
    parent: {
      name: 'p',
      fighters: [
        pf('こんらん側', { spd: 30, atk: 100, confuseTurns: 2 }),
        pf('ため中', { spd: 1, hp: 1, chargingSkillId: 'charge1', skills: [chargeSkill] }),
        pf('復活役', { spd: 20, skills: [reviveAll] }),
      ],
    },
    child: { name: 'c', fighters: [pf('相手', { spd: 1 })] },
    round: 1,
  });
  // こんらんが「ため中」を倒す種を探す(乱数は種で決定的)
  let found = null;
  for (let seed = 1; seed <= 300 && !found; seed++) {
    const res = pctx.api.resolvePvpRound(mkState(),
      [
        { fighterIdx: 0, type: 'attack', targetIdx: 0 },
        { fighterIdx: 1, type: 'defend' },
        { fighterIdx: 2, type: 'skill', skillId: 'rev' },
      ],
      [{ fighterIdx: 0, type: 'defend' }], seed);
    const fainted = res.events.some((e) => e.type === 'faint' && e.side === 'parent' && e.fighterIdx === 1);
    const revived = res.events.some((e) => e.type === 'revive' && e.side === 'parent' && e.fighterIdx === 1);
    if (fainted && revived) found = res;
  }
  check('対戦こんらん気絶: 倒れて同ラウンド復活する形が再現できる(前提確認)', !!found);
  if (found) {
    const target = found.state.parent.fighters[1];
    const chargeFired = found.events.some((e) => e.type === 'damage' && e.side === 'parent' && e.fighterIdx === 1);
    check('対戦こんらん気絶: 復活してもため攻撃は発動せず、ため控えも消える',
      !chargeFired && !target.chargingSkillId && target.hp === 250,
      JSON.stringify({ chargeFired, charging: target.chargingSkillId, hp: target.hp }));
  }
  const seg = segment(onlineSrc, "if (event.type === 'faint')", "if (event.type === 'skill')");
  check('対戦気絶再生: 表示側のため控え・ため光を消してバッジを更新する',
    seg.includes('viewFainted.chargingSkillId = undefined')
    && seg.includes('setChargeGlow(model, false)')
    && seg.includes('pvpRefreshHud()'));
}

console.log(`モーション点検loop17 戦闘系統: ${failed ? failed + ' failed' : 'all passed'}`);
process.exitCode = failed ? 1 : 0;
