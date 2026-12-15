// test_motion_loop33_island_1216.js — モーション点検ループ33 島系統(2026/12/16)の回帰固定
// 1. アリーナ戦後の島復帰・結果表示(勝利900ms/敗北1200ms)が通常タイマーで、
//    縦持ち・タブ非表示の裏で消費され、結果モーダルの入りと戦後
//    ポップアップが見えないまま開いていた(loop32アリーナ発見の横展開漏れ)。
// 2. 無限の島の進行表示の入り(0.3秒)が縦持ちpaused対象外だった。
// 3. reduced-motion漏れ: ステータス/レベルアップカードの中身、ロード画面の
//    歩くアイコン(JS差し込み版)、出発スキップ案内、無限の島の入り、
//    協力開始/アリーナ報酬受け取りの脈動、汎用スピナー、ステージ選択の
//    指/太陽/小物、会話の次へ印、出航案内の脈動が止まらなかった。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}
const css = read('css/style.css');
const hub = read('js/online-hub.ts');
const portrait = css.slice(css.indexOf('@media (orientation: portrait)'),
  css.indexOf('#orientation-hint {', css.indexOf('@media (orientation: portrait)')));

// 1. アリーナ戦後タイマー
{
  check('1 数値: 勝利900ms・敗北1200msは保留タイマーで不変',
    hub.includes('scheduleHeldResult(showResult, 900)')
    && hub.includes('scheduleHeldResult(showResult, 1200)'));
  check('1 通常タイマーは保留タイマーが無い環境のフォールバックのみ',
    hub.includes('else setTimeout(showResult, 900);')
    && hub.includes('else setTimeout(showResult, 1200);')
    && !hub.includes('setTimeout(() => (window as any).showPostBattlePopups(finish), 900)'));
  check('1 戦後ポップアップ→島復帰→結果表示の順序は不変',
    hub.indexOf('(window as any).showPostBattlePopups(finish);')
      < hub.indexOf('scheduleHeldResult(showResult, 900)')
    && hub.includes("onlineShowArenaResult('win', report);")
    && hub.includes("onlineShowArenaResult('lose', report);"));
}

// 2. 無限の島の入り
{
  check('2 縦持ちpaused対象に無限の島の進行表示が入る',
    portrait.includes('body.portrait-orientation-blocked #infinite-island-indicator,')
    && portrait.includes('animation-play-state: paused !important;'));
  check('2 数値: 入り0.3秒・消え0.25秒は不変',
    css.includes('#infinite-island-indicator { animation: field-badge-in .3s ease-out; }')
    && css.includes('#infinite-island-indicator { transition: opacity .25s ease, visibility .25s ease; }'));
}

// 3. reduced-motion
{
  const stopAt = css.indexOf('/* loop33島: reduced-motion漏れの横展開。');
  check('3 停止ブロックが存在する', stopAt > 0);
  for (const sel of ['.denpa-gain', '.denpa-aura-flare', '.denpa-aura-rays',
    '.denpa-char-art', '.denpa-levelup-headline', '.scene-walker-icon',
    '#departure-skip-hint', '#infinite-island-indicator',
    '.coop-start-btn.ready', '.arena-reward-claim-btn-big',
    '.loading-spinner', '.stage-list-item.selected::before',
    '.stage-art-sun', '.stage-art-prop', '#dialogue-next-indicator',
    '#btn-sail-depart.sail-depart-guide']) {
    check('3 reduced停止: ' + sel,
      css.slice(stopAt, stopAt + 1400).includes(sel));
  }
  // 同特異度は後勝ち。停止指定が元の指定より後ろにあること
  check('3 数値: 停止指定は元の指定より後ろ(後勝ち)',
    stopAt > css.indexOf('animation: coop-start-pulse 1.1s ease-in-out infinite;')
    && stopAt > css.indexOf('animation: arenaRewardClaimPulse 1.2s ease-in-out infinite;')
    && stopAt > css.indexOf('animation: denpa-rays-rotate 20s linear infinite;')
    && stopAt > css.indexOf('animation: transition-food-walk 1.9s'));
  check('3 演出長は不変(後光回転20秒・キャラ浮遊2.5秒・協力脈動1.1秒・報酬脈動1.2秒)',
    css.includes('animation: denpa-rays-rotate 20s linear infinite;')
    && css.includes('animation: denpa-char-float 2.5s ease-in-out infinite alternate;')
    && css.includes('animation: coop-start-pulse 1.1s ease-in-out infinite;')
    && css.includes('animation: arenaRewardClaimPulse 1.2s ease-in-out infinite;'));
  // 素の姿勢が見える形(止めるだけで消えない)ことの固定
  check('3 素姿勢: 後光・キャラ・案内は不透明で見える',
    css.includes('opacity: 0.7;')
    && !css.includes('.denpa-char-art {\n  position: relative;\n  z-index: 2;\n  opacity: 0;'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
