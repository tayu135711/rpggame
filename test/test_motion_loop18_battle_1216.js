/**
 * test/test_motion_loop18_battle_1216.js — モーション点検ループ18(戦闘系統)
 * 対象: 協力大技の全員強調(keepOthers)/協力単体敵攻撃の対象強調 /
 *       対戦足止めバッジの残りターンと消費 / 協力しもべ足止め消費表示
 * 実行方法: node test/test_motion_loop18_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { stripTypeScriptTypes } = require('node:module');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const cameraSrc = read('js/battle-camera.ts');
const coopSrc = read('js/coop-battle.ts');
const onlineSrc = read('js/online-room.ts');
const pvpSrc = read('js/pvp-battle.ts');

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

// ---------- 1: showAllyModel の keepOthers ----------
{
  const seg = segment(cameraSrc, 'function showAllyModel', '/**\n * そうこうげき専用');
  check('showAllyModel: keepOthers のときだけ全体リセットを省く(既定は従来どおり)',
    seg.includes('keepOthers: boolean = false')
    && seg.includes('if (!keepOthers) resetAllAllyPoses();'));
}

// ---------- 2(協力): 大技は対象全員を強調し、かばい重複は1回 ----------
{
  const seg = segment(coopSrc, 'async function coopPlayBossBigAttack', '/**\n * 2026/12/16 追加(モーション点検): 継続ダメージ');
  check('協力大技再生: 2人目以降は keepOthers で前の強調・かばう飛び出しを消さない',
    seg.includes('const highlighted = new Set<number>();')
    && seg.includes('!highlighted.has(hit.targetIndex)')
    && seg.includes('w.showAllyModel(fighter, true, highlighted.size > 1)'));
  check('協力大技再生: かばう飛び出しは強調の後に重ねる順序を保つ',
    seg.indexOf('showAllyModel(fighter, true, highlighted.size > 1)')
      < seg.indexOf('playCoverStepMotion(allyModel, coveredModel)'));
}

// ---------- 3(協力): 単体敵攻撃でも対象を強調する ----------
{
  const seg = segment(coopSrc, 'async function coopPlayEnemyAttack', 'async function coopPlayHeal');
  check('協力単体敵攻撃: 通常戦闘と同じく対象を前に出してから被弾させる',
    seg.includes('w.showAllyModel(fighter, true);')
    && seg.indexOf('showAllyModel(fighter, true)') < seg.indexOf('playCoverStepMotion(allyModel, coveredModel)')
    && seg.indexOf('showAllyModel(fighter, true)') < seg.indexOf('triggerAttackMotion(mesh'));
}

// ---------- 4(協力): しもべ足止め消費でバッジ残りターンを減らす ----------
{
  const seg = segment(coopSrc, "ev.actorKind === 'minion'", 'if (ev.chargeStart)');
  check('協力しもべうごけない再生: boundTurns を消費し bound とHUDを更新する',
    seg.includes("ev.text.includes('うごけない')")
    && seg.includes('boundMinion.boundTurns -= 1')
    && seg.includes('boundMinion.bound = (boundMinion.boundTurns || 0) > 0')
    && seg.includes('coopRefreshBattleHud()'));
}

// ---------- 対戦の実関数ロード(前提: 生成側の boundTurns の動き) ----------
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

// ---------- 5(対戦): bindTurns:2 の生成側の動きと再生側の追随 ----------
{
  const bindSkill = {
    id: 'bind2', name: 'もちもちバインド', role: 'debuff', targetMode: 'enemy',
    bindTarget: true, bindTurns: 2, hitRate: 1, mpCost: 5, element: 'dark',
  };
  const state = {
    parent: { name: 'p', fighters: [pf('使い手', { spd: 30, skills: [bindSkill] })] },
    child: { name: 'c', fighters: [pf('対象', { spd: 1 })] },
    round: 1,
  };
  const r1 = pctx.api.resolvePvpRound(state,
    [{ fighterIdx: 0, type: 'skill', skillId: 'bind2', targetIdx: 0 }],
    [{ fighterIdx: 0, type: 'attack', targetIdx: 0 }], 7);
  const t1 = r1.state.child.fighters[0];
  check('対戦足止め生成: bindTurns:2 で同ラウンド消費後も残り1・継続する(前提確認)',
    r1.events.some((e) => e.type === 'debuff' && e.stat === 'bind')
    && r1.events.some((e) => e.type === 'skip' && e.stat === 'bind')
    && t1.bound === true && t1.boundTurns === 1,
    JSON.stringify({ bound: t1.bound, boundTurns: t1.boundTurns, ev: r1.events.map((e) => e.type + ':' + (e.stat || '')) }));
  const bindSeg = segment(onlineSrc, "if (event.stat === 'bind') {", "if (event.stat === 'confuse')");
  check('対戦足止め再生: 表示側も boundTurns を積みバッジに残りターンを出す',
    bindSeg.includes('viewTarget.bound = true;')
    && bindSeg.includes('viewTarget.boundTurns = Math.max(viewTarget.boundTurns || 0, skill.bindTurns || 1)'));
  const skipSeg = segment(onlineSrc, "if (event.type === 'skip')", "if (event.type === 'poison')");
  check('対戦足止め消費再生: 残りがあればバッジを消さず1減らすだけにする',
    skipSeg.includes('viewTarget.boundTurns = (viewTarget.boundTurns || 0) - 1')
    && skipSeg.includes('viewTarget.bound = (viewTarget.boundTurns || 0) > 0')
    && !skipSeg.includes('viewTarget.bound = false'));
}

console.log(`モーション点検loop18 戦闘系統: ${failed ? failed + ' failed' : 'all passed'}`);
process.exitCode = failed ? 1 : 0;
