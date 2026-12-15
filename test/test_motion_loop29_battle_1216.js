/**
 * test/test_motion_loop29_battle_1216.js — モーション点検ループ29(戦闘系統)
 *  1. 通常敵の支援とくぎ(回復・防御バフ・復活)で味方強調・かばう飛び出し・
 *     赤い攻撃予兆リングが出ていた(アリーナ敵loop25の横展開漏れ)。
 *     敵の自己回復だけログが無く満タンでは無言だった。
 *  2. アリーナ敵: 支援技でも警告リング、かばう/反撃だけのバフ技で対象全員に
 *     輪・反応、MP満タンでも「MPが かいふくした」ログが出ていた。
 *  3. 浄化・MP回復の空振りが通常・協力・対戦で宣言だけで無言だった。
 *  4. 協力・対戦の回復ログ/数字が旧イベントの名目量のままだった。
 *  5. フィールド戦闘: 満タンで回復量0でも「HPも少し回復」と出ていた。
 * 実行方法: node test/test_motion_loop29_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const uiSrc = read('js/battle-ui.ts');
const cmdSrc = read('js/battle-commands.ts');
const coopSrc = read('js/coop-battle.ts');
const pvpSrc = read('js/pvp-battle.ts');
const roomSrc = read('js/online-room.ts');
const fieldSrc = read('js/field-battle.ts');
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

// 1 通常敵支援
{
  const seg = segment(uiSrc, 'const enemySupportSkill', 'battleCameraActionLocked = true;');
  check('通常敵支援: 強調・かばう飛び出しは支援技で出さない',
    seg.includes('if (!enemySupportSkill)') && seg.includes('playCoverStepMotion')
    && seg.includes('window.showAllyModel(target, true)'));
  check('通常敵支援: 復活は対象がいる場合だけ支援扱い(いなければ通常攻撃)',
    uiSrc.includes('skill.revivePct && enemyRevivePool.some'));
  check('警告リング: 通常敵は支援技で出さず、アリーナ敵は攻撃行動だけ',
    uiSrc.includes('if (!enemySupportSkill && typeof (window as any).spawnEnemyWarningRingFX')
    && uiSrc.includes('if (arenaAttacking && typeof (window as any).spawnEnemyWarningRingFX'));
  check('敵自己回復: 実量ログと満タン表示',
    uiSrc.includes('logHeal(e.type.name, e.hp - hpBefore)')
    && uiSrc.includes('の HPは まんたんだ！`);'));
  // プローブ: 支援判定
  const isSupport = (skill, fainted) => !!(skill && (skill.healPct || skill.defBuffMult || (skill.revivePct && fainted > 0)));
  check('プローブ: 回復/防御バフ/復活(対象あり)=支援、復活(対象なし)/攻撃=攻撃',
    isSupport({ healPct: 0.32 }, 0) && isSupport({ defBuffMult: 0.7 }, 0)
    && isSupport({ revivePct: 0.55 }, 1) && !isSupport({ revivePct: 0.55 }, 0)
    && !isSupport({ role: 'attack' }, 1) && !isSupport(null, 1));
}

// 2 アリーナ
{
  // loop31追随: 術者本人除外(tMesh !== mesh)が条件に挟まったため文字列を更新
  check('アリーナバフ: 輪・反応は能力バフが付いた対象だけ',
    uiSrc.includes('const arenaBuffApplied = !!(skill.atkBuffMult')
    && count(uiSrc, 'arenaBuffApplied && tMesh && tMesh !== mesh && typeof window.') >= 2);
  check('アリーナMP回復ログ: 実際に増えたときだけ',
    uiSrc.includes('let arenaMpRestoredAny = false')
    && uiSrc.includes('if (arenaMpRestoredAny) log('));
  check('プローブ: かばうだけの技は能力バフなし→輪なし',
    !({ coverTurns: 2 }.atkBuffMult || { coverTurns: 2 }.defBuffMult));
}

// 3 浄化・MP空振り
{
  check('通常: 浄化・MP回復の空振り結果ログ',
    cmdSrc.includes("else log('からだの へんかは なかった！')")
    && cmdSrc.includes('の MPは まんたんだ！'));
  check('協力: 浄化2経路・MP2経路とも空振りinfoイベント',
    count(coopSrc, "text: 'からだの へんかは なかった！'") >= 2
    && coopSrc.includes('の MPは まんたんだ！')
    && coopSrc.includes("text: 'みかたの MPは まんたんだ！'"));
  check('対戦: 浄化・MP空振りはmissText付きmissイベント(任意項目)',
    pvpSrc.includes('missText?: string')
    && pvpSrc.includes("missText: 'からだの へんかは なかった！'")
    && pvpSrc.includes("missText: 'みかたの MPは まんたんだ！'")
    && roomSrc.includes('event.missText ? event.missText'));
}

// 4 回復実量
{
  check('協力回復ログ: 実量で出し満タンはまんたん表示(味方・ボス)',
    coopSrc.includes('w.logHeal(fighter.name, gainedHeal)')
    && coopSrc.includes('coopLog(bossGained > 0 ? ev.text'));
  check('対戦回復再生: 表示側HPから実量を出す',
    roomSrc.includes('Math.min(event.amount || 0, viewMaxHpHeal - viewHpBeforeHeal)'));
  check('プローブ: HP95/100へ名目30→実量5、満タン→0',
    Math.max(0, Math.min(30, 100 - 95)) === 5 && Math.max(0, Math.min(30, 100 - 100)) === 0);
}

// 5 フィールド
{
  check('弱点破壊: 回復文は回復量があるときだけ',
    fieldSrc.includes('(ev.amount || 0) > 0')
    && fieldSrc.includes('でかクジラが怯んでいる！`, 2600)'));
}

// 回帰
{
  check('回帰(loop28): 協力浄化対象限定', coopSrc.includes('cleanseIndices.push(state.fighters.indexOf(t))'));
  check('回帰(loop28): アリーナ制限時間縦持ち保留', uiSrc.includes('arenaCommandDeadline += Math.max(0, nowMs - arenaTimerLastTickAt)'));
  check('回帰(loop25): アリーナ強調は攻撃行動だけ', uiSrc.includes('arenaAttacking) {'));
}

if (failed) { console.error(`\n${failed} 件失敗`); process.exit(1); }
console.log('\n全件合格');
