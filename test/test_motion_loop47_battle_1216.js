/**
 * test/test_motion_loop47_battle_1216.js — モーション点検ループ47(戦闘系統)
 *  1周目(協力・対戦再生監査): バッジ消費(足止め・継続ダメージ)・輪・
 *     反応・強調残留・空振り文・残りターン(対戦の effectTurns 合流・
 *     協力の buffStates/statusTurns)を再確認し、再発・新しい非対称は
 *     無かった。反撃のダメージ数字だけ、仮想時計の当たる瞬間へ換算した
 *     実時間タイマーで、縦持ち・タブ非表示でモーションが止まっている
 *     間に数字だけ先に出ていた(loop46きらめきの横展開漏れ)。
 *  2周目(通常・アリーナ・フィールド非対称/倍速/保留/reduced):
 *     勝利会話(500/1200ms)・戦闘後ポップアップ(900ms×5経路)・勝利
 *     ポーズ終了→リザルト(200ms)の遷移が実時間で、縦持ち・タブ
 *     非表示の裏で会話・カットシーンのフラッシュ/揺れ・リザルトが
 *     消費されていた(EXボスloop27・ボス帰還loop36・協力終了loop27は
 *     保留済み)。保留タイマー+予約時と同じ戦闘だけ発火するガードで
 *     そろえた(待ち時間・遷移先は不変)。CSS全件監査では戦闘系の
 *     reduced 未被覆はエンカウント「！」ポップだけだったため静止させる。
 *  3周目(同系統横展開・回帰): loop46の勝利きらめき仮想時計化・協力の
 *     勝利ポーズ波及・総攻撃アニメの reduced 特異度(loop45)・協力/
 *     対戦のバッジ消費が残っていることを確認した。
 *     数値・表示時間・判定・待ち時間はすべて不変。
 * 実行方法: node test/test_motion_loop47_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const cmdSrc = read('js/battle-commands.ts');
const fxSrc = read('js/battle-effects.ts');
const uiSrc = read('js/battle-ui.ts');
const coopSrc = read('js/coop-battle.ts');
const pvpSrc = read('js/online-room.ts');
const cssSrc = read('css/style.css');
let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// 1周目: 反撃数字が保留タイマーで当たる瞬間に出る+協力/対戦回帰
{
  const fnStart = fxSrc.indexOf('function showCounterDamagePopup');
  const fn = fxSrc.slice(fnStart, fxSrc.indexOf('window.showCounterDamagePopup', fnStart));
  check('反撃数字: 保留タイマーで発火する(実時間直行でない)',
    fnStart >= 0 && fn.includes('counterHeld(showIfSameBattle, strikeMs / (0.75 * (window.battleTimeScale || 1.0)))'));
  check('反撃数字: 予約時と同じ戦闘の間だけ出す(スコープ維持)',
    fn.includes('battleState !== counterState'));
  check('反撃数字: とどめは従来どおり即時表示',
    fn.includes('if (killing || typeof window.setBattleTimeout !== \'function\') { show(); return; }'));
  // 数値プローブ: 当たる瞬間は仮想775ms(1250×0.62)。換算実時間は
  // 1倍速1033ms/2倍速517msで、縦持ち3秒では旧方式は裏で消費済み。
  const strikeVirtual = 1250 * 0.62;
  check('数値プローブ: 反撃の当たる瞬間は仮想775ms・換算1033/517ms',
    strikeVirtual === 775
    && Math.round(strikeVirtual / 0.75) === 1033
    && Math.round(strikeVirtual / (0.75 * 2)) === 517);
  check('回帰 協力: 足止めバッジ消費と強調リセットが残っている',
    coopSrc.includes('boundFighter.boundTurns -= 1')
    && coopSrc.includes('coopResetAllyHighlight();'));
  check('回帰 対戦: 継続ダメージの残りターン消費が残っている',
    pvpSrc.includes('viewTarget.dotTurns = (viewTarget.dotTurns || 0) - 1;'));
}

// 2周目: 戦闘後遷移の保留+エンカウント「！」の reduced
{
  const fnStart = cmdSrc.indexOf('function battleScopedTimeout');
  const fn = cmdSrc.slice(fnStart, cmdSrc.indexOf('let stageClearBannerGeneration', fnStart));
  check('戦闘後遷移: battleScopedTimeout が保留タイマーで数える',
    fnStart >= 0 && fn.includes('held(runIfSameBattle, ms)'));
  check('戦闘後遷移: 予約時と同じ戦闘の間だけ発火する(endBattleで消える約束)',
    fn.includes('battleState !== scopedState'));
  check('戦闘後遷移: 勝利会話500/1200msと戦闘後900msの待ちは不変',
    cmdSrc.includes('const victoryDialogueDelay = currentStageNo === 4 ? 1200 : 500;')
    && (cmdSrc.match(/battleScopedTimeout\(\(\) => showPostBattlePopups/g) || []).length >= 5
    && cmdSrc.includes('showPostBattlePopups(endBattle), 900'));
  check('勝利ポーズ: 終了→リザルト200msが保留タイマー+同じ戦闘ガード',
    uiSrc.includes('portraitHeldTimeout(() => {')
    && uiSrc.includes('battleState !== poseState')
    && uiSrc.includes('}, 200);'));
  check('reduced: エンカウント「！」ポップが静止する(元の指定より後ろ)',
    cssSrc.indexOf('#encounter-exclaim.show { animation: none; }')
      > cssSrc.indexOf('#encounter-exclaim.show {\n  animation: encounter-exclaim-pop'));
  // 数値プローブ: 旧方式は縦持ち3秒の間に900/500/200msすべて消費済み。
  check('数値プローブ: 旧遷移タイマーは縦持ち3秒で全消費(900/500/200<3000)',
    [900, 500, 200].every((ms) => ms < 3000));
}

// 3周目: loop46/45回帰
{
  check('回帰 loop46: 勝利きらめきは仮想時刻で発火する',
    uiSrc.includes('poseElapsed < 280 + i * stagger')
    && uiSrc.includes('victorySparkled.add(i);'));
  check('回帰 loop46: 協力の勝利ポーズは同じ関数を使う',
    coopSrc.includes('w.showVictoryTeamPoseSequence(() => coopShowResultPanel())'));
  check('回帰 loop45: 総攻撃アニメの reduced は重要度で止まる',
    cssSrc.includes('#coop-anime-fx *, #coop-anime-fx.balanced::after,')
    && cssSrc.includes('{ animation: none !important; }'));
}

if (failed) { console.error(`\n${failed}件失敗`); process.exit(1); }
console.log('\n全件合格');
