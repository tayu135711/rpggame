// test_motion_loop36_island_1216.js — モーション点検ループ36 島系統(2026/12/16)の回帰固定
// 1. reduced-motion漏れ: 金の宝箱発表一式(1.75秒)と宝箱カードの入りが
//    動いたままだった(縦持ちpausedだけ直した横展開漏れ)。
// 2. ステージクリアバナー(2.6秒)は reduced でもポップし、縦持ちでは
//    CSSが進むうえ消去タイマー(戦闘スコープ生タイマー)もゲート裏で
//    .show を外していた。終端姿勢で静止+paused+保留タイマー化。
// 3. アニメーションだけ止まって transition が残っていた起動画面・
//    豆知識カード・タイトル読み込み表示・航行ヒント・進化オーラ・
//    島到着の海・経験値/鮮度メーターの即時反映化。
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
const stopAt = css.indexOf('/* loop36島: reduced-motion漏れの横展開。');
const stopBlock = stopAt > 0 ? css.slice(stopAt, stopAt + 1800) : '';

// 1+3. reduced-motion停止ブロック
{
  check('1 停止ブロックが存在する', stopAt > 0);
  for (const sel of ['.golden-chest-fx-inner', '#golden-chest-fx-icon',
    '.golden-chest-fx-ring', '.gcfx-sparkle', '#golden-chest-fx-banner',
    '.chest-loot-card']) {
    check('1 reduced停止: ' + sel, stopBlock.includes(sel));
  }
  check('1 停止はanimation:none', stopBlock.includes('animation: none;'));
  for (const sel of ['#boot-loading-screen', '#boot-loading-tip-card',
    '#title-load-status', '#sailing-hint', '#evolution-light-aura',
    '#opening-sea-overlay', '.denpa-exp-bar-fill',
    '.denpa-freshness-box-meter-fill', '.denpa-freshness-meter-fill']) {
    check('3 transition停止: ' + sel, stopBlock.includes(sel));
  }
  check('3 停止はtransition:none', stopBlock.includes('transition: none;'));
  // 同特異度は後勝ち。停止指定が元の指定より後ろにあること
  check('1 数値: 停止指定は元の指定より後ろ(後勝ち)',
    stopAt > css.indexOf('animation: goldenChestFxLife 1.75s ease-out forwards;')
    && stopAt > css.indexOf('animation: lootCardSlideIn 0.2s ease-out backwards;')
    && stopAt > css.indexOf('#boot-loading-tip-card { margin-top: 14px;')
    && stopAt > css.indexOf('transition: opacity 0.6s ease, visibility 0.6s;'));
  // 演出長は不変
  check('1 演出長は不変(発表1.75秒・カード0.2秒・バナー入り0.45秒)',
    css.includes('animation: goldenChestFxLife 1.75s ease-out forwards;')
    && css.includes('animation: goldenChestFxPop 0.55s cubic-bezier(0.34, 1.56, 0.64, 1) both;')
    && css.includes('animation: goldenChestFxBannerIn 0.45s cubic-bezier(0.34, 1.56, 0.64, 1) 0.1s both,') // loop51追随: 退場アニメーション追加でカンマ続き(入り0.45秒/遅延0.1秒は不変)
    && css.includes('animation: lootCardSlideIn 0.2s ease-out backwards;'));
  // 輪ときらめきは素が透明(止めても居座らない)、発表の消去はJS保留タイマー
  const maze = read('js/maze-generate.ts');
  check('1 素姿勢: 輪/きらめきは透明、発表消去は保留タイマー1750ms',
    css.slice(css.indexOf('.golden-chest-fx-ring {'), css.indexOf('.golden-chest-fx-ring {') + 300)
      .includes('opacity: 0;')
    && maze.includes('goldenChestFxTimer = schedulePortraitHeldTimeout(')
    && maze.includes('}, 1750, typeof chestPresentationHeldByMenu'));
}

// 2. ステージクリアバナー
{
  check('2 reducedは終端姿勢で静止(不透明・等倍)',
    stopBlock.includes('#stage-clear-banner.show {')
    && stopBlock.includes('animation: none; opacity: 1;')
    && stopBlock.includes('transform: translate(-50%, -50%) scale(1);'));
  check('2 縦持ちpaused対象にバナーと宝箱カードが入る',
    portrait.includes('body.portrait-orientation-blocked #stage-clear-banner.show,')
    && portrait.includes('body.portrait-orientation-blocked .chest-loot-card,')
    && portrait.includes('animation-play-state: paused !important;'));
  check('2 数値: バナーの2.6秒は不変',
    css.includes('animation: stage-clear-pop 2.6s cubic-bezier(0.16, 1, 0.3, 1) forwards;'));
  const bc = read('js/battle-commands.ts');
  const fn = bc.slice(bc.indexOf('function showStageClearBanner'),
    bc.indexOf('window.showStageClearBanner'));
  check('2 消去は縦持ち保留タイマー+世代ガード(2700ms不変)',
    fn.includes('portraitHeldTimeout')
    && fn.includes('stageClearBannerGeneration')
    // loop36統合: 戦闘系統のdataset世代ガードと統合し呼び出し名が変わった
    && fn.includes('bannerHeld(hideBannerIfCurrent, 2700)')
    && !fn.includes('battleScopedTimeout(() => el.classList.remove'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
