// test_motion_loop34_island_1216.js — モーション点検ループ34 島系統(2026/12/16)の回帰固定
// 1. 無限の島のガイド文(#stage-guide-hint、入り0.3秒)が縦持ちpaused対象外で、
//    reduced-motionでも止まらなかった(loop33で進行表示だけ直した横展開漏れ)。
// 2. 同じ見た目のボスラッシュ進行表示だけ入り・消えが二値で、
//    無限の島の進行表示(入り0.3秒・消え0.25秒)と揃っていなかった。
// 3. reduced-motion漏れ: 島到着の海のきらめき(横移動の無限往復)と
//    進化オーラの回転/脈動が止まらなかった。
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
const bossRush = read('js/boss-rush.ts');
const portrait = css.slice(css.indexOf('@media (orientation: portrait)'),
  css.indexOf('#orientation-hint {', css.indexOf('@media (orientation: portrait)')));

// 1. ガイド文・ボスラッシュ表示の入りが縦持ちで止まる
{
  check('1 縦持ちpaused対象にガイド文とボスラッシュ表示が入る',
    portrait.includes('body.portrait-orientation-blocked #stage-guide-hint,')
    && portrait.includes('body.portrait-orientation-blocked #boss-rush-indicator,')
    && portrait.includes('animation-play-state: paused !important;'));
  check('1 数値: ガイド文の入り0.3秒は不変',
    css.includes('animation: field-badge-in .3s ease-out;')
    && css.slice(css.indexOf('\n#stage-guide-hint {'),
      css.indexOf('\n#stage-guide-hint {') + 700)
      .includes('animation: field-badge-in .3s ease-out;'));
}

// 2. ボスラッシュ表示の入り・消えが無限の島と同値
{
  check('2 数値: 入り0.3秒・消え0.25秒は無限の島と同値',
    css.includes('#boss-rush-indicator { animation: field-badge-in .3s ease-out; }')
    && css.includes('#boss-rush-indicator { transition: opacity .25s ease, visibility .25s ease; }')
    && css.includes('#infinite-island-indicator { animation: field-badge-in .3s ease-out; }')
    && css.includes('#infinite-island-indicator { transition: opacity .25s ease, visibility .25s ease; }'));
  check('2 消え側はdisplayを残してフェードし、再表示で濃さと可視を戻す',
    bossRush.includes("el.style.opacity = '1';")
    && bossRush.includes("el.style.visibility = 'visible';")
    && bossRush.includes("} else if (el.style.display !== 'none') {")
    && bossRush.includes("el.style.opacity = '0';")
    && bossRush.includes("el.style.visibility = 'hidden';")
    && !bossRush.includes("el.style.display = 'none';\n  }\n}\n\n/** 決戦アリーナ"));
  check('2 表示内容(戦目/総数/相手名)は不変',
    bossRush.includes('bossRushRun.fightIndex + 1}戦目 / ${BOSS_RUSH_TOTAL_FIGHTS}'));
}

// 3. reduced-motion
{
  const stopAt = css.indexOf('/* loop34島: reduced-motion漏れの横展開。');
  check('3 停止ブロックが存在する', stopAt > 0);
  for (const sel of ['#stage-guide-hint', '#boss-rush-indicator',
    '#opening-sea-overlay.active', '#evolution-light-aura.active']) {
    check('3 reduced停止: ' + sel,
      css.slice(stopAt, stopAt + 700).includes(sel));
  }
  // 同特異度は後勝ち。停止指定が元の指定より後ろにあること
  check('3 数値: 停止指定は元の指定より後ろ(後勝ち)',
    stopAt > css.indexOf('animation: opening-sea-shimmer 2.4s ease-in-out infinite alternate;')
    && stopAt > css.indexOf('animation: evoAuraSpin 3s linear infinite, evoAuraPulse 1.2s ease-in-out infinite alternate;')
    && stopAt > css.indexOf('#boss-rush-indicator { animation: field-badge-in .3s ease-out; }'));
  check('3 演出長は不変(海のきらめき2.4秒・オーラ回転3秒/脈動1.2秒)',
    css.includes('animation: opening-sea-shimmer 2.4s ease-in-out infinite alternate;')
    && css.includes('animation: evoAuraSpin 3s linear infinite, evoAuraPulse 1.2s ease-in-out infinite alternate;'));
  // 素の姿勢が見える形(止めるだけで消えない)ことの固定
  check('3 素姿勢: 海とオーラはactiveで不透明・等倍以上で見える',
    css.includes('#opening-sea-overlay.active {\n  opacity: 1;')
    && css.includes('#evolution-light-aura.active {\n  opacity: 1;\n  transform: scale(1.15);'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
