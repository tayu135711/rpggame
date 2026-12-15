/**
 * test/test_motion_loop20_battle_1216.js — モーション点検ループ20(戦闘系統)
 * 対象: 対戦cleanseSelf部分浄化の再生表示 / おこり・こんらん強制攻撃での
 *       ためバッジ・ため光の消去 / 気絶中のかばう・反撃の盾表示(通常・協力・対戦)
 * 実行方法: node test/test_motion_loop20_battle_1216.js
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
const effectsSrc = read('js/battle-effects.ts');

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

// ---------- 1(対戦): cleanseSelf は部分浄化で、イベントに目印が載る ----------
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
        pf('味方', { spd: 1, confuseTurns: 2, dotTurns: 2, dotLabel: 'どく', atkDebuffTurns: 2, atkDebuffMult: 0.7, bound: true, boundTurns: 1 }),
      ],
    },
    child: { name: 'c', fighters: [pf('敵', { spd: 1 })] },
    round: 1, lastSkillBySide: {},
  };
  const r = pctx.api.resolvePvpRound(state,
    [{ fighterIdx: 0, type: 'skill', skillId: 'cs', targetIdx: 0 }, { fighterIdx: 1, type: 'defend' }],
    [{ fighterIdx: 0, type: 'defend' }], 12345);
  const ev = r.events.find((e) => e.stat === 'cleanse');
  const ally = r.state.parent.fighters[1];
  check('対戦cleanseSelf生成: 部分浄化の目印が載り、こんらん・どくは残る(前提確認)',
    !!ev && ev.cleanseSelf === true && ally.atkDebuffTurns === 0 && ally.boundTurns === 0
    && ally.confuseTurns > 0 && ally.dotTurns > 0,
    JSON.stringify({ ev, confuse: ally.confuseTurns, dot: ally.dotTurns }));
  const seg = segment(onlineSrc, "if (event.stat === 'cleanse')", "if (event.stat === 'atkDown')");
  check('対戦cleanse再生: 部分浄化では他の状態バッジを消さない(旧イベントは技で拾う)',
    seg.includes('const partialCleanse = !!event.cleanseSelf || !!(skill as any).cleanseSelf;')
    && seg.includes('if (!partialCleanse) {')
    && seg.indexOf('viewTarget.confuseTurns = 0') > seg.indexOf('if (!partialCleanse) {'));
}

// ---------- 2(対戦): おこり・こんらん強制攻撃でためが中断し、再生でも消える ----------
{
  const charge = {
    id: 'ch', name: 'ため技', role: 'attack', targetMode: 'enemy',
    dmgMult: 1, chargeMult: 2, mpCost: 5, element: 'fire',
  };
  const state = {
    parent: { name: 'p', fighters: [pf('ため中', { spd: 30, skills: [charge], chargingSkillId: 'ch', chargeTargetIdx: 0, angerTurns: 2 })] },
    child: { name: 'c', fighters: [pf('敵', { spd: 1 })] },
    round: 2, lastSkillBySide: {},
  };
  const r = pctx.api.resolvePvpRound(state,
    [{ fighterIdx: 0, type: 'attack', targetIdx: 0 }],
    [{ fighterIdx: 0, type: 'defend' }], 999);
  check('対戦おこり生成: 強制攻撃でためが中断する(前提確認)',
    r.events.some((e) => e.type === 'damage' && e.forced === 'anger')
    && r.state.parent.fighters[0].chargingSkillId === undefined,
    JSON.stringify(r.events));
  const seg = segment(onlineSrc, 'if (event.forced && pvpView)', 'const isEnemyAttacker');
  check('対戦強制攻撃再生: ためバッジ控えとため光をその場で消す',
    seg.includes('forcedActor.chargingSkillId = undefined;')
    && seg.includes('setChargeGlow(attackerModel, false)')
    && seg.includes('pvpRefreshHud();'));
}

// ---------- 3(通常・協力・対戦): 気絶中はかばう/反撃の盾を出さない ----------
{
  const seg = segment(effectsSrc, 'function stanceGlowDesiredKind', 'function stanceGlowFacingFor');
  check('構え盾の希望判定: hp<=0 では盾を出さない(残りターンは消さない)',
    seg.includes('if (typeof entity.hp === \'number\' && entity.hp <= 0) return null;')
    && !seg.includes('coverTurns = 0') && !seg.includes('counterStanceTurns = 0'));
  const coopRefresh = segment(coopSrc, 'function coopRefreshStanceGlows', 'function coopClearChargeDisplay');
  check('協力構え盾再同期: 気絶中は付け直さない',
    coopRefresh.includes('const kind = f.hp <= 0 ? null'));
  const coopDown = segment(coopSrc, "if (ev.kind === 'down')", '// info系');
  check('協力down再生: 倒れたら盾をその場で消す',
    coopDown.includes('w.setStanceGlow(model, null, fighter, -1)'));
  const pvpRefresh = segment(onlineSrc, 'function pvpRefreshStanceGlows', 'function pvpAfterRound');
  check('対戦構え盾再同期: 気絶中は付け直さない',
    pvpRefresh.includes('const kind = fighter.hp <= 0 ? null'));
  const pvpFaint = segment(onlineSrc, "if (event.type === 'faint')", "if (event.type === 'skill')");
  check('対戦気絶再生: 倒れたら盾をその場で消す',
    pvpFaint.includes('setStanceGlow(model, null, faintedView'));
}

if (failed) { console.error(`\n${failed} 件失敗`); process.exit(1); }
console.log('\n全件合格');
