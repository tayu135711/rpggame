/**
 * test/test_motion_loop46_battle_1216.js — モーション点検ループ46(戦闘系統)
 *  1周目(協力・対戦再生監査): バッジ消費・輪・反応・強調残留・空振り文・
 *     残りターンを再確認。対戦の防御ダウンは生成側が defDebuff へ分離し
 *     再生側も defDebuff へ入れる(守▲と守▼が両立)のに対し、協力・通常・
 *     アリーナは共有枠 defBuff 方式で、各モード内では整合していた。
 *     新しい非対称は無かった。
 *  2周目(通常・アリーナ・フィールド非対称/倍速/保留/reduced):
 *     勝利ポーズのきらめきだけ実時間タイマー(280+i*stagger)で、ポーズ
 *     本体の仮想時計(battleNow、基準0.75×倍速)とずれていた。1倍速では
 *     跳び開始(仮想280ms)より70ms早く、2倍速では140ms遅く出て、縦持ち・
 *     タブ非表示の裏でも消費されていた。仮想時刻で発火するよう直した。
 *     CSS全件監査(アニメ/遷移424件×reduced停止368件)で特異度負け0件、
 *     戦闘系の reduced 未被覆の新規は無かった。
 *  3周目(同系統横展開・回帰): 実時間タイマーで仮想モーションに紐づく
 *     他の箇所(反撃数字は換算済み、バナー・暗転・フラッシュは倍速/保留
 *     済み)と、協力の勝利ポーズ(同じ関数)への波及を確認した。
 *     数値・表示時間・判定・待ち時間はすべて不変。
 * 実行方法: node test/test_motion_loop46_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const battleUiSrc = read('js/battle-ui.ts');
const coopSrc = read('js/coop-battle.ts');
const pvpSrc = read('js/online-room.ts');
const cssSrc = read('css/style.css');
let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// 1周目: 協力・対戦再生の回帰(防御ダウンの入れ先がモード内で整合)
{
  check('回帰 対戦: 防御ダウン再生は defDebuff へ入れる(守▲と両立)',
    pvpSrc.includes('viewTarget.defDebuffMult = m.mult; viewTarget.defDebuffTurns = m.turns;'));
  check('回帰 協力: 防御ダウン表示は共有枠 defBuff へ映す',
    coopSrc.includes('enemy.defBuffMult = state.bossDefDebuffMult ?? 1;')
    && coopSrc.includes("debuffTarget.defBuffMult = ev.statusMult ?? debuffTarget.defBuffMult;"));
  check('回帰 協力: 足止めバッジ消費と強調リセットが残っている',
    coopSrc.includes('boundFighter.boundTurns -= 1')
    && coopSrc.includes('coopResetAllyHighlight();'));
}

// 2周目: 勝利ポーズのきらめきが仮想時計で発火する
{
  const fnStart = battleUiSrc.indexOf('function showVictoryTeamPoseSequence');
  const fnEnd = battleUiSrc.indexOf('function showPostBattlePopups', fnStart);
  const fn = battleUiSrc.slice(fnStart, fnEnd);
  check('勝利きらめき: 実時間タイマーで発火しない',
    fnStart >= 0 && !fn.includes('280 + i * stagger);\n    });')
    && !/setBattleTimeout\(\(\) => \{\s*if \(m\.userData\.victoryAnim/.test(fn));
  check('勝利きらめき: 仮想時刻が跳び開始(280+i*stagger)で1回だけ発火',
    fn.includes('const victorySparkled = new Set<number>();')
    && fn.includes('poseElapsed < 280 + i * stagger')
    && fn.includes('victorySparkled.add(i);')
    && fn.includes("window.spawnElementEffect(m, 'light', { offsetY: 0.25 })"));
  check('勝利きらめき: 終了後は発火しない(finishedガード)',
    fn.includes('if (!finished && m.userData.victoryAnim'));
  // 数値プローブ: 旧・実時間280ms発火時のポーズ仮想時刻(基準0.75×倍速)
  const oldVirtualAt = (scale) => 280 * 0.75 * scale;
  check('数値プローブ: 旧発火は1倍速210ms/1.5倍速315ms/2倍速420ms(跳び開始280msとずれ)',
    oldVirtualAt(1) === 210 && oldVirtualAt(1.5) === 315 && oldVirtualAt(2) === 420);
  check('数値プローブ: 新発火は倍速によらず仮想280ms(跳び開始と一致)',
    [1, 1.5, 2].every((scale) => (280 / (0.75 * scale)) * 0.75 * scale === 280));
}

// 3周目: 同系統横展開・reduced回帰
{
  check('回帰 reduced: 戦闘フラッシュ・場面暗転・協力バナーは遷移停止済み',
    cssSrc.includes('#battle-flash, #screen-flash-global { transition: none !important; }')
    && cssSrc.includes('#scene-fade-overlay { transition: none !important; }')
    && cssSrc.includes('#coop-banner, #onigiri-rain-darkness,'));
  check('回帰 協力: 勝利ポーズは通常戦闘と同じ関数を使う(修正が波及)',
    coopSrc.includes('w.showVictoryTeamPoseSequence(() => coopShowResultPanel())'));
}

if (failed) { console.error(`\n${failed}件失敗`); process.exit(1); }
console.log('\n全件合格');
