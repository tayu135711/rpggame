// test_motion_loop39_island_1216.js — モーション点検ループ39 島系統(2026/12/16)の回帰固定
// 1. エンディングのスタッフロール(60秒)が reduced-motion でも流れ続けていた。
//    素の姿勢は画面外(translateY(100vh))のため、止めるだけでは文字が見えず
//    animationend も来ず閉じるボタンが出ない。静止した全文をスクロールで
//    読める形にし、閉じるボタンは最初から出す(通常時の長さ・流れは不変)。
// 2. 経験値/鮮度メーター(ループ36)・引き上げゲージ(ループ38)は止まって
//    いたのに、HPゲージ追従(.2秒)・パーティ欄開閉アイコン(.15秒)・
//    引き上げパネルの状態影(.15秒)の transition が残っていた。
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
const stopAt = css.indexOf('/* loop39島: エンディングのスタッフロール');
const stopBlock = stopAt > 0 ? css.slice(stopAt, stopAt + 1600) : '';

check('停止ブロックが存在する', stopAt > 0);

// 1. エンディング: 静止・全文スクロール・閉じるボタン固定
check('1 ロール停止+画面内姿勢', stopBlock.includes('#ending-overlay .ending-scroll {')
  && stopBlock.includes('animation: none; transform: none;'));
check('1 全文をスクロールで読める', stopBlock.includes('#ending-overlay { overflow-y: auto; }'));
check('1 閉じるボタンは画面固定', stopBlock.includes('#ending-overlay .ending-close { position: fixed; }'));
// 根拠: 素の姿勢は画面外で、通常時は60秒ロール+animationendで閉じるボタン
check('根拠: 素の姿勢は画面外・通常時は60秒ロール(不変)',
  css.includes('transform: translateY(100vh);\n  animation: ending-roll 60s linear forwards;'));
// 後勝ち: 停止指定が元の指定より後ろ
check('数値: 停止指定は元の指定より後ろ(後勝ち)',
  stopAt > css.indexOf('animation: ending-roll 60s linear forwards;')
  && stopAt > css.indexOf('.denpa-tray-hp-fill {')
  && stopAt > css.indexOf('.party-card-hp-fill {')
  && stopAt > css.indexOf('#party-panel-toggle-icon {')
  && stopAt > css.indexOf('.sail-salvage-panel {'));

// 2. ゲージ・アイコン・パネルの transition 停止
for (const sel of ['.denpa-tray-hp-fill', '.party-card-hp-fill',
  '#party-panel-toggle-icon', '.sail-salvage-panel']) {
  check('2 transition停止: ' + sel, stopBlock.includes(sel));
}
check('2 停止はtransition:none', stopBlock.includes('transition: none;'));
// 演出長は不変
check('演出長は不変(HPゲージ.2秒・アイコン/影.15秒)',
  (css.match(/transition: width 0\.2s ease;/g) || []).length >= 2
  && css.includes('#party-panel-toggle-icon {\n  display: inline-block;\n  transition: transform 0.15s ease;')
  && css.includes('transition: box-shadow .15s ease;'));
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

// 1b. ending.ts の実挙動: reduced では最初から閉じるボタン、通常時は従来どおり
{
  const { JSDOM } = require('jsdom');
  const { transformSync } = require('rolldown/experimental');
  const makeWorld = (reduced) => {
    const dom = new JSDOM('<!doctype html><html><body></body></html>',
      { runScripts: 'outside-only', pretendToBeVisual: true });
    const win = dom.window;
    win.storyFlags = {};
    win.saveGame = () => {};
    win.playBgm = () => {};
    win.BGM_PATHS = { title: 'audio/title.mp3' };
    win.matchMedia = (q) => ({ matches: reduced, media: q, addEventListener() {}, removeEventListener() {} });
    const f = path.join(root, 'js/ending.ts');
    win.eval(transformSync(f, fs.readFileSync(f, 'utf8')).code);
    return win;
  };
  const winR = makeWorld(true);
  let closedR = 0;
  winR.showEnding(() => { closedR++; });
  const ovR = winR.document.getElementById('ending-overlay');
  check('1b reduced: 閉じるボタンが最初から見える',
    !!ovR && ovR.querySelector('.ending-close').style.display === 'block'
    && ovR.querySelector('.ending-skip').style.display === 'none');
  ovR.querySelector('.ending-close').click();
  check('1b reduced: 閉じると後処理が1回呼ばれる',
    closedR === 1 && !winR.document.getElementById('ending-overlay'));

  const winN = makeWorld(false);
  winN.showEnding(() => {});
  const ovN = winN.document.getElementById('ending-overlay');
  check('1b 通常時: 流れている間はスキップのみ(従来どおり)',
    !!ovN && ovN.querySelector('.ending-close').style.display === 'none'
    && ovN.querySelector('.ending-skip').style.display !== 'none');
  ovN.querySelector('.ending-scroll').dispatchEvent(new winN.Event('animationend'));
  check('1b 通常時: 流れ終わると閉じるボタンが出る(従来どおり)',
    ovN.querySelector('.ending-close').style.display === 'block');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
