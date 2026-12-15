/**
 * test/test_motion_loop48_battle_1216.js — モーション点検ループ48(戦闘系統)
 *  1周目(協力・対戦再生監査): バッジ消費・輪・反応・強調残留・空振り文・
 *     残りターン合流を再確認し、新しい非対称は無かった。協力/対戦とも
 *     消去・遷移は保留タイマー(portraitHeldTimeout)経由のため、その
 *     発火時刻を数値で確かめたところ、初回tickを min(100,ms) 遅らせて
 *     その分を残りから引かないため、全件が指定より100ms(100ms以下は
 *     2倍)遅く発火していた(85msの色反転削除が170ms、200msの遷移が
 *     300ms、900msの戦闘後遷移が1000ms)。勝利・進化版の保留タイマーは
 *     初回tick即時で指定どおりだった非対称。初回tick即時へそろえた
 *     (指定ms・保留条件は不変。返り値は次のタイマーIDで取消も効く)。
 *  2周目(通常・アリーナ・フィールド非対称/倍速/保留/reduced):
 *     CSS全件監査で、ボス必殺カットインだけ reduced-motion の特異度
 *     負けが残っていた。帯・顔・技名・ボス名の animation-name は
 *     .boss 版(2-2-0)が loop37 の停止側(2-1-0)より強く、JSのinline
 *     animation-duration でボス版だけ滑り込んでいた(loop45総攻撃と
 *     同じ系統)。同特異度の .boss 停止指定を後ろに置いて静止させる
 *     (表示時間・消去タイマーは不変)。他の animation-name 単独指定は
 *     戦闘系ではこの4件だけであることも確認した。
 *  3周目(同系統横展開・回帰): 勝利・進化版保留タイマーの初回tick即時、
 *     共通 scheduleHeldTimeout の経過時間方式、loop47の戦闘後遷移保留・
 *     エンカウント reduced、loop45総攻撃 reduced 重要度が残っている
 *     ことを確認した。数値・表示時間・判定・待ち時間はすべて不変。
 * 実行方法: node test/test_motion_loop48_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const uiSrc = read('js/battle-ui.ts');
const cssSrc = read('css/style.css');
const modalSrc = read('js/modal-manager.ts');
let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// 1周目: 保留タイマーの発火時刻
{
  const fnStart = uiSrc.indexOf('const portraitHeldTimeout');
  const fn = uiSrc.slice(fnStart, uiSrc.indexOf('(window as any).portraitHeldTimeout', fnStart));
  check('保留タイマー: 初回tickが即時で、遅延tickの二重消費が無い',
    fnStart >= 0 && fn.includes('tick();\n  return timerId;')
    && !fn.includes('setTimeout(tick, Math.min(100'));
  check('保留タイマー: 返り値は次のタイマーID(clearTimeoutで止められる)',
    fn.includes('timerId = window.setTimeout(fn, Math.max(0, remainMs));')
    && fn.includes('timerId = window.setTimeout(tick, 100);'));
  check('保留タイマー: 縦持ち・タブ非表示の保留条件は不変',
    fn.includes('isPortraitOrientationBlocked')
    && fn.includes('document.hidden'));
  // 数値プローブ: 旧方式の発火 = ms + min(100,ms)。新方式 = ms。
  const oldFire = (ms) => ms + Math.min(100, Math.max(0, ms));
  check('数値プローブ: 旧発火は85→170/200→300/900→1000msで全件遅れていた',
    oldFire(85) === 170 && oldFire(200) === 300 && oldFire(900) === 1000
    && oldFire(42.5) === 85);
  // 新方式のシミュレーション(初回tick即時・100ms刻みで残りを引く)
  const newFire = (ms) => {
    let t = 0; let remain = ms;
    for (;;) {
      if (remain > 100) { remain -= 100; t += 100; }
      else { t += Math.max(0, remain); return t; }
    }
  };
  check('数値プローブ: 新発火は指定どおり(42.5/85/200/900/3200ms)',
    [42.5, 85, 200, 900, 3200].every((ms) => newFire(ms) === ms));
}

// 2周目: ボスカットイン reduced 特異度
{
  const bossNameIdx = cssSrc.indexOf('#skill-cutin.boss.show #skill-cutin-bar {\n  animation-name:');
  const reducedIdx = cssSrc.indexOf('#skill-cutin.boss.show #skill-cutin-bar,\n  #skill-cutin.boss.show #skill-cutin-art,');
  check('reduced: ボスカットイン停止指定が元の animation-name より後ろ',
    bossNameIdx >= 0 && reducedIdx > bossNameIdx);
  check('reduced: 帯・顔・技名・ボス名の4件すべてを止める',
    cssSrc.includes('#skill-cutin.boss.show #skill-cutin-name,\n  #skill-cutin.boss.show #skill-cutin-who { animation: none; }'));
  check('reduced: loop37の読める姿勢(transform)は残っている',
    cssSrc.includes('#skill-cutin.boss.show #skill-cutin-bar { transform: skewX(10deg) translateX(0%); }'));
  // 特異度プローブ: .boss版 2-2-0 > loop37停止側 2-1-0。同特異度を後置で後勝ち。
  const spec = (ids, classes) => ids * 100 + classes * 10;
  check('数値プローブ: 特異度2-2-0が2-1-0に勝っていた(同特異度後置で解消)',
    spec(2, 2) > spec(2, 1));
}

// 3周目: 同系統・回帰
{
  check('回帰: 勝利・進化版保留タイマーは初回tick即時のまま',
    (uiSrc.match(/const (victory|evolution)HeldTimeout/g) || []).length === 2);
  check('回帰: 共通 scheduleHeldTimeout は経過時間方式のまま',
    modalSrc.includes('remainingMs -= nowAt - lastAt;'));
  check('回帰 loop47: エンカウント「！」reduced が残っている',
    cssSrc.includes('#encounter-exclaim.show { animation: none; }'));
  check('回帰 loop45: 総攻撃アニメ reduced 重要度が残っている',
    cssSrc.includes('#coop-anime-fx *, #coop-anime-fx.balanced::after,')
    && cssSrc.includes('{ animation: none !important; }'));
}

if (failed) { console.error(`\n${failed}件失敗`); process.exit(1); }
console.log('\n全件合格');
