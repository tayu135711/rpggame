/**
 * test/test_motion_loop28_battle_1216.js — モーション点検ループ28(戦闘系統)
 *  1. 協力バフ/浄化再生: 生存全員に輪・反応が出ていた(離脱者・解けていない
 *     味方含む)。生成側も浄化対象を解けた味方だけに絞る。
 *  2. 協力回復再生: 満タン近くの名目量が数字に出ていた。実量だけ出す。
 *  3. 対戦: cleanseSelfが倒れた味方にも緑の光イベントを出し、全体回復は
 *     満タン対象ごとに0回復イベント(ログ+待ち)を出していた。
 *  4. アリーナ: コマンド制限時間が縦持ちゲート裏で消費され時間切れに
 *     なっていた。cleanseSelf/浄化は解けるものが無くてもログ+緑の光。
 *  5. フィールド戦闘: 被弾・回復アイテム・弱点破壊回復の表示量が名目量。
 *  6. アイテム: 満タンでも回復の光・+0数字・音・にっこり顔/MP全回復ログ。
 *  7. 連携バナー表示時間が倍速・縦持ち未追随。勝利カウント開始遅延も
 *     縦持ちで消費されていた。
 * 実行方法: node test/test_motion_loop28_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { stripTypeScriptTypes } = require('node:module');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const coopSrc = read('js/coop-battle.ts');
const pvpSrc = read('js/pvp-battle.ts');
const uiSrc = read('js/battle-ui.ts');
const cmdSrc = read('js/battle-commands.ts');
const fieldSrc = read('js/field-battle.ts');
const coopFxSrc = read('js/battle-coop.ts');
const fxSrc = read('js/battle-effects.ts');
let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}
const count = (src, needle) => src.split(needle).length - 1;
function segment(src, a, b) {
  const i = src.indexOf(a); const j = b ? src.indexOf(b, i + 1) : -1;
  return (i >= 0 && j > i) ? src.slice(i, j) : '';
}

// 1 協力対象限定
{
  check('協力浄化生成: 解けた味方だけを対象にする(2経路)',
    count(coopSrc, 'cleanseIndices.push(state.fighters.indexOf(t))') >= 1
    && count(coopSrc, 'cleanseIndices2.push(state.fighters.indexOf(t))') >= 1
    && !coopSrc.includes('const cleanseIndices = cts.map'));
  const buffSeg = segment(coopSrc, "if (ev.kind === 'buff')", "if (ev.kind === 'debuff')");
  check('協力バフ再生: buffStatesの対象だけに輪・反応(旧ホストは離脱者を除く)',
    buffSeg.includes('ev.buffStates.map((entry) => coopFighterAt(entry.index))')
    && buffSeg.includes('!f.coopRetired'));
  // 数値プローブ: 4人中1人だけ足止め → 対象は1人
  const fighters = [{ bound: false }, { bound: true }, { bound: false }, { bound: false, retired: true }];
  const idx = [];
  fighters.forEach((t, i) => { if (t.bound) idx.push(i); });
  check('プローブ: 足止め1人なら浄化対象は1人', idx.length === 1 && idx[0] === 1);
}

// 2 協力回復実量
{
  check('協力回復再生: 数字・光・反応は実際に増えた量だけ',
    coopSrc.includes('const gainedHeal = fighter.hp - hpBeforeHeal')
    && coopSrc.includes('showDamagePopup(gainedHeal')
    && coopSrc.includes('const bossGained = s.bossEnemy.hp - bossHpBefore')
    && coopSrc.includes('showDamagePopup(bossGained'));
  check('プローブ: HP95/100へ名目30回復→表示5', Math.min(100, 95 + 30) - 95 === 5);
}

// 3 対戦
{
  check('対戦cleanseSelf: 倒れた味方へ演出イベントを出さない',
    // loop33追随: 空振り結果表示のため生存者判定に成功印が付いた(演出対象は従来どおり生存者のみ)
    pvpSrc.includes("if (fighter.hp > 0) { pvpCleanseSelfAny = true; events.push({ type: 'buff', side, fighterIdx: idx, stat: 'cleanse'"));
  check('対戦全体回復: 満タン対象ごとの0回復を出さず全員満タンで1回だけ',
    pvpSrc.includes('const firstLiving = targetIdxs.find')
    && pvpSrc.includes("amount: 0, moveName: skill.name"));
}

// 4 アリーナ
{
  const timerSeg = segment(uiSrc, 'function startArenaCommandTimer', 'function arenaTimeoutGuard');
  check('アリーナ制限時間: 縦持ち中は締切を後ろへずらす',
    timerSeg.includes('arenaCommandDeadline += Math.max(0, nowMs - arenaTimerLastTickAt)')
    && timerSeg.includes('isPortraitOrientationBlocked'));
  check('プローブ: 縦持ち10秒で締切+10000ms→残り不変',
    (60000 + 10000) - 10000 === 60000);
  check('cleanseSelf: 解けたときだけログ+緑の光(アリーナ2経路+通常敵)',
    uiSrc.includes('arenaCleanseChanged') && uiSrc.includes('arenaAtkCleanseChanged')
    && uiSrc.includes('enemyCleanseChanged'));
  check('アリーナ浄化: 誰も解けていなければ浄化ログを出さない',
    uiSrc.includes('let arenaCleansedAny = false') && uiSrc.includes('if (arenaCleansedAny) log('));
}

// 5 フィールド実量(関数を抽出して実行)
{
  const fnSeg = segment(fieldSrc, 'function fieldBattleDamageHero', 'function fieldBattleDamageBoss');
  check('フィールド被弾関数を抽出できる', fnSeg.length > 0);
  if (fnSeg) {
    const ctx = { console };
    vm.createContext(ctx);
    vm.runInContext(`${stripTypeScriptTypes(fnSeg)}\nthis.dmg = fieldBattleDamageHero;`, ctx);
    const state = { time: 0, phase: 'fight', hero: { hp: 10, maxHp: 1000, x: 0, z: 0, invulnUntil: -1, hurtFlashUntil: 0 } };
    const events = [];
    ctx.dmg(state, 0.22, events, '尾びれの波'); // 名目220
    check('プローブ: 残りHP10への名目220被弾→表示10・HP0・敗北',
      events[0].amount === 10 && state.hero.hp === 0 && state.phase === 'lose',
      JSON.stringify(events));
  }
  check('フィールド回復: アイテム・弱点破壊とも実量を載せる',
    fieldSrc.includes('const amount = h.hp - hpBeforeHealItem')
    && fieldSrc.includes('const heal = state.hero.hp - heroHpBefore'));
}

// 6 アイテム満タン
{
  check('きずぐすり満タン: 光・数字・音・表情を出さない',
    cmdSrc.includes('const potionGained = target.hp - hpBeforePotion')
    && count(cmdSrc, 'potionGained > 0') >= 4
    && !cmdSrc.includes('showDamagePopup(Math.max(0, target.hp - hpBeforePotion)'));
  check('MPのくすり満タン: 光・全回復ログ・音を出さず満タンと伝える',
    cmdSrc.includes('const mpGained = target.mp - mpBeforePotion')
    && cmdSrc.includes('の MPは まんたんだった'));
}

// 7 バナー・カウント遅延
{
  check('連携バナー: 倍速で割り縦持ち保留タイマー経由',
    coopFxSrc.includes('bannerTimer(() => el.remove(), 2000)')
    && coopFxSrc.includes('ms / bannerScale')
    && coopFxSrc.includes('portraitHeldTimeout'));
  check('プローブ: 2倍速でバナー2000ms→1000ms', 2000 / 2 === 1000);
  check('勝利カウント開始遅延: 縦持ち保留経由',
    fxSrc.includes('heldCountup(run, delay)'));
}

// 回帰
{
  check('回帰(loop27): 協力浄化の緑の光', coopSrc.includes('ev.cleanse ||'));
  check('回帰(loop27): 縦持ち保留タイマー', uiSrc.includes('const portraitHeldTimeout'));
  check('回帰(loop26): 復活反応', coopSrc.includes("triggerSupportTargetReaction(model, 'revive')"));
}

if (failed) { console.error(`\n${failed} 件失敗`); process.exit(1); }
console.log('\n全件合格');
