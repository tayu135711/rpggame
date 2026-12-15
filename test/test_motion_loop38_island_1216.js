// test_motion_loop38_island_1216.js — モーション点検ループ38 島系統(2026/12/16)の回帰固定
// reduced-motionでアニメーションだけ止まって transition が残っていた島系統
// (ループ37の横展開漏れ):
// 1. 話しかけヒント7種の出し入れ(.18秒)はアニメーション停止済みでも
//    遷移が残っていた。
// 2. 会話中の島UI非表示(.2秒)は body.dialogue-active 付き指定が
//    ループ37のID停止(#island-guide-hint等)に特異度で勝ち、会話の
//    出入りでだけ遷移が復活していた。同特異度で止める。
// 3. 会話窓の上下ずれ(.25秒)・パーティ欄/操作UIの明滅(.2〜.25秒)・
//    無限の島進行表示の消え(.25秒)・引き上げ警告/ゲージ追従・
//    シーン切替バーの伸びも即時反映化(演出長・表示条件は不変)。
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
const stopAt = css.indexOf('/* loop38島: reduced-motionでアニメーションだけ止まって');
const stopBlock = stopAt > 0 ? css.slice(stopAt, stopAt + 2200) : '';

check('停止ブロックが存在する', stopAt > 0);
check('停止はtransition:none', stopBlock.includes('transition: none;'));

// 1. 話しかけヒント7種
for (const sel of ['#villager-talk-hint', '#takeo-talk-hint', '#mukimuki-talk-hint',
  '#fishing-talk-hint', '#corridor-talk-hint', '#decoration-talk-hint',
  '#dexstand-talk-hint']) {
  check('1 transition停止: ' + sel, stopBlock.includes(sel + ',') || stopBlock.includes(sel + ' '));
}
// 2. 会話中非表示は同特異度(body.dialogue-active付き)で止める
for (const sel of ['body.dialogue-active #island-guide-hint',
  'body.dialogue-active #island-discovery-hint',
  'body.dialogue-active #stage-guide-hint',
  'body.dialogue-active #villager-talk-hint',
  'body.dialogue-active #explore-menu-buttons',
  'body.dialogue-active #mobile-controls',
  'body.dialogue-active #mobile-action',
  'body.dialogue-active #hud',
  'body.boss-dialogue-staging #stage-guide-hint']) {
  check('2 同特異度でtransition停止: ' + sel, stopBlock.includes(sel));
}
// 3. その他島系統
for (const sel of ['#stage-guide-hint', '#infinite-island-indicator',
  '#dialogue-box', '#party-panel', '#explore-menu-buttons',
  '#mobile-controls', '#mobile-action', '#hud',
  '.sail-salvage-wave', '.salvage-wave-shape', '.sail-salvage-fill',
  '.sail-salvage-tension-needle', '.scene-transition-bar']) {
  check('3 transition停止: ' + sel, stopBlock.includes(sel));
}
// 後勝ち: 停止指定が元の指定より後ろ
check('数値: 停止指定は元の指定より後ろ(後勝ち)',
  stopAt > css.indexOf('transition: bottom 0.25s ease-out;')
  && stopAt > css.indexOf('body.dialogue-active #island-guide-hint,')
  && stopAt > css.indexOf('#infinite-island-indicator { transition: opacity .25s ease, visibility .25s ease; }')
  && stopAt > css.indexOf('.scene-transition-bar { width: 0%;'));
// 演出長は不変
check('演出長は不変(ヒント.18秒・会話非表示.2秒・会話窓.25秒・進行表示.25秒)',
  css.includes('#takeo-talk-hint, #mukimuki-talk-hint, #fishing-talk-hint,\n#corridor-talk-hint, #decoration-talk-hint, #dexstand-talk-hint {\n  transition: opacity .18s ease, visibility .18s ease;\n}')
  && css.includes('transition: opacity 0.2s ease;\n}\n\n/* 2026/12/15 追加(ボスのフィールド会話)')
  && css.includes('transition: bottom 0.25s ease-out;')
  && css.includes('#infinite-island-indicator { transition: opacity .25s ease, visibility .25s ease; }'));
// 根拠: ループ37のID停止だけでは会話中指定(特異度が高い)に勝てない
check('根拠: 会話中指定はtransitionを持ち特異度が高い形',
  css.includes('body.dialogue-active #dexstand-talk-hint {')
  && css.includes('opacity: 0 !important;\n  pointer-events: none !important;\n  transition: opacity 0.2s ease;'));
// transitionend依存で即時化の待ちが壊れないこと
// (loop43島で漂着明転の後始末にtransitionendが入ったが、reducedで
//  遷移が止まっても1100msの保留タイマー保険で必ず外れる形)
{
  const jsDir = path.join(root, 'js');
  const withTransitionEnd = fs.readdirSync(jsDir)
    .filter((f) => f.endsWith('.ts'))
    .filter((f) => read('js/' + f).includes("addEventListener('transitionend'"));
  const island = read('js/island-stage.ts');
  check('根拠: transitionend待ちは保険タイマー付きのみ',
    withTransitionEnd.length === 1 && withTransitionEnd[0] === 'island-stage.ts'
    && island.includes('scheduleHeldTimeout(clearInline, 1100)')
    && island.includes('setTimeout(clearInline, 1100)'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
