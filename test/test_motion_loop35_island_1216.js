// test_motion_loop35_island_1216.js — モーション点検ループ35 島系統(2026/12/16)の回帰固定
// 1. reduced-motion漏れ: 船体/上陸バッジの入り・引き上げ補助の案内と
//    水しぶき・ステージ場面プレビューの明転・クリア祝いのタイトル/帯/
//    スキップ案内点滅・鮮度の警告/腐敗脈動(無限)と編成チェックのポップが
//    止まらなかった(縦持ちpausedだけ直した横展開漏れを含む)。
// 2. 特異度負け: タイトルメニューの浮かび上がり(ID2つ+クラス)は既存の
//    #title-menu 停止に勝ち、起動画面スキップ後の食べ物の上下動(無限、
//    ID+クラス2つ)は .boot-food 停止に勝っていた。
// 3. 縦持ちpaused漏れ: 引き上げ補助の案内(0.3秒)と水しぶき(0.5秒)、
//    エンディングのスタッフロール(60秒)がゲート裏で終わっていた。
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
const portrait = css.slice(css.indexOf('@media (orientation: portrait)'),
  css.indexOf('#orientation-hint {', css.indexOf('@media (orientation: portrait)')));
const stopAt = css.indexOf('/* loop35島: reduced-motion漏れの横展開。');
const stopBlock = stopAt > 0 ? css.slice(stopAt, stopAt + 1400) : '';

// 1+2. reduced-motion停止ブロック
{
  check('1 停止ブロックが存在する', stopAt > 0);
  for (const sel of ['#sailing-hull-label', '#btn-sail-action',
    '.sail-salvage-assist', '.salvage-splash.is-on',
    '#stage-detail-scene-preview.has-image',
    '#stage-clear-celebration-title', '#stage-clear-celebration-stage',
    '.scc-skip-hint', '.denpa-slot.freshness-spoiled',
    '.denpa-slot-freshness.warn', '.denpa-slot-freshness.spoiled',
    '.denpa-freshness-pill.warn', '.denpa-freshness-pill.spoiled',
    '.denpa-tray-slot.freshness-spoiled', '.denpa-slot-check',
    '#title-screen.title-menu-open #title-menu',
    '#boot-loading-screen.boot-splash-skip .boot-food']) {
    check('1 reduced停止: ' + sel, stopBlock.includes(sel));
  }
  check('1 停止はanimation:none', stopBlock.includes('animation: none;'));
  // 同特異度は後勝ち。停止指定が元の指定より後ろにあること
  check('2 数値: 停止指定は元の指定より後ろ(後勝ち)',
    stopAt > css.indexOf('#title-screen.title-menu-open #title-menu { animation: title-rise .55s')
    && stopAt > css.indexOf('#boot-loading-screen.boot-splash-skip .boot-food { animation: boot-food-bob 2.2s')
    && stopAt > css.indexOf('animation: sccHintBlink 1.2s ease-in-out 0.8s infinite alternate;')
    && stopAt > css.indexOf('animation: stageSceneReveal 500ms ease-out both;'));
  // 演出長は不変
  check('1 演出長は不変(バッジ0.3/0.25秒・水しぶき0.5秒・プレビュー500ms・祝い0.6/0.4秒)',
    css.includes('animation: field-badge-in .3s ease-out;\n}\n#btn-sail-return')
    && css.includes('animation: field-badge-in .25s ease-out;')
    && css.includes('.salvage-splash.is-on { opacity: 1; animation: salvage-splash-pop .5s ease-out; }')
    && css.includes('animation: sccTitlePop 0.6s cubic-bezier(0.34, 1.56, 0.64, 1) both;')
    && css.includes('animation: goldenChestFxNameIn 0.4s ease-out 0.25s both;')
    && css.includes('animation: denpa-check-pop 0.2s cubic-bezier(0.18, 1.4, 0.4, 1);')
    && css.includes('animation: title-rise .55s cubic-bezier(.2,.8,.2,1) both;')
    && css.includes('animation: boot-food-bob 2.2s ease-in-out infinite; opacity: 1; }'));
  // 素の姿勢が見える形(止めるだけで消えない)ことの固定
  check('1 素姿勢: 水しぶきはis-onで不透明、スキップ案内は中央寄せのまま',
    css.includes('.salvage-splash.is-on { opacity: 1;')
    && css.slice(css.indexOf('.scc-skip-hint {'), css.indexOf('.scc-skip-hint {') + 400)
      .includes('transform: translateX(-50%);'));
}

// 3. 縦持ちpaused
{
  check('3 縦持ちpaused対象に補助案内と水しぶきとスタッフロールが入る',
    portrait.includes('body.portrait-orientation-blocked .sail-salvage-assist,')
    && portrait.includes('body.portrait-orientation-blocked .salvage-splash.is-on,')
    && portrait.includes('body.portrait-orientation-blocked #ending-overlay .ending-scroll {')
    && portrait.includes('animation-play-state: paused !important;'));
  check('3 数値: スタッフロールの60秒は不変',
    css.includes('animation: ending-roll 60s linear forwards;'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
