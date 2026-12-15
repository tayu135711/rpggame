// test_motion_loop29_island_1216.js — モーション点検ループ29 島系統(2026/12/16)の回帰固定
// 1. 料理「まぜまぜ」開始: カメラ・材料・鍋の無限アニメが非中立キーフレームから
//    始まり、mixing 付与の瞬間に跳んでいた。中立姿勢から始め、周期・振幅の端は保つ。
//    仕上げ(complete)は mixing 開始650ms後の orbit 姿勢から始めて差し替えの跳びを消す。
// 2. 食事の光: bite で光のアニメを差し替えると付与時に跳び、外すと光が最初から
//    再生されていた。光はそのままに、舞台の明るさを bite 区間ちょうど1周期で swell。
// 3. 数値変化カード: show の入場 fill forwards が hide を上書きし二値消失していた。
// 4. でんせつの竿の光: ポップインの animation 指定に上書きされ一度も動いていなかった。
// 5. 料理モーダル: 入り終わりに is-entering を外すと汎用ポップが再再生されていた。
// 6. 縦持ちpaused漏れ: 村人ヒント・汎用モーダル入り・数値変化カード入り。
// 7. 島メニュー: 閉じる側が display 切替で二値消失していた。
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
const life = read('js/island-life.ts');
const stomach = read('js/stomach.ts');

// 1. 料理まぜまぜ開始と仕上げ
{
  check('1 カメラは中立姿勢から寄る(終端・1.15秒は不変)',
    css.includes('@keyframes cooking-camera-orbit { from { transform: translate3d(0,0,0) scale(1) rotateY(0deg); } to { transform: translate3d(5px,-3px,18px) scale(1.075) rotateY(-1.8deg); } }')
    && css.includes('animation: cooking-camera-orbit 1.15s ease-in-out infinite alternate;'));
  check('1 材料は中立から振れる(±18px/±8度・0.7秒は不変)',
    css.includes('@keyframes cooking-ingredients-mix { 0%,100% { transform: translateX(0) rotate(0deg); } 25% { transform: translateX(-18px) rotate(-8deg); } 75% { transform: translateX(18px) rotate(8deg); } }')
    && css.includes('animation: cooking-ingredients-mix .7s ease-in-out infinite;'));
  check('1 鍋は中立から振れる(±4度・全周期0.64秒は従来の往復と同じ)',
    css.includes('@keyframes cooking-pot-shake { 0%,100% { transform: rotate(0deg) translateY(0); } 25% { transform: rotate(-4deg) translateY(0); } 75% { transform: rotate(4deg) translateY(-3px); } }')
    && css.includes('animation: cooking-pot-shake .64s ease-in-out infinite;'));
  // mixing は250ms、complete は900ms(保持タイマー)。orbit 650/1150 の ease-in-out
  // 進行率は約0.611で、姿勢は translate(3.06,-1.83,11) scale1.046 rotateY-1.1
  check('1 仕上げは orbit の650ms時点の姿勢から始まる(65%/100%・0.55秒は不変)',
    life.includes("animation.classList.add('mixing'); }, 250);")
    && css.includes('@keyframes cooking-camera-finish { 0% { transform: translate3d(3.06px,-1.83px,11px) scale(1.046) rotateY(-1.1deg); } 65% { transform: scale(.97) translateY(2px); } 100% { transform: scale(1) translateY(0); } }')
    && css.includes('animation: cooking-camera-finish .55s cubic-bezier(.18,.8,.25,1) both;'));
  const bez = (t, p1, p2) => 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t * t * p2 + t ** 3;
  let lo = 0, hi = 1;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (bez(m, .42, .58) < 650 / 1150) lo = m; else hi = m; }
  const p = bez((lo + hi) / 2, 0, 1);
  check('1 数値: 650ms時点の orbit 姿勢と仕上げ開始が一致する',
    Math.abs(5 * p - 3.06) < 0.01 && Math.abs(-3 * p + 1.83) < 0.01
    && Math.abs(18 * p - 11) < 0.01 && Math.abs(1 + .075 * p - 1.046) < 0.001
    && Math.abs(-1.8 * p + 1.1) < 0.01);
}

// 2. 食事の光と bite
{
  check('2 bite は光を差し替えず舞台の明るさだけを swell させる',
    css.includes('#meal-eat-animation.bite #meal-eat-stage { animation: meal-stage-bite .9s ease-in-out both; }')
    && !css.includes('#meal-eat-animation.bite .meal-eat-stage-glow { animation: meal-stage-bite')
    && css.includes('#meal-eat-animation.show .meal-eat-stage-glow { animation: meal-stage-glow 3.2s ease-out both; }'));
  check('2 swell は両端で明るさ1(bite 区間1000→1900msちょうど1周期)',
    css.includes('@keyframes meal-stage-bite { 0%,100% { filter: brightness(1); } 50% { filter: brightness(1.22); } }')
    && stomach.includes("overlay.classList.add('bite');")
    && stomach.includes('}, 1000));') && stomach.includes('}, 1900));'));
  check('2 reduced-motion でも光・輪の停止と bite 停止が残る',
    css.includes('#meal-eat-animation.show .meal-eat-stage-ring-front { animation: none; opacity: .45; transform: translate(-50%, -50%); }')
    && css.includes('#meal-eat-animation.bite #meal-eat-stage { animation: none; }'));
}

// 3. 数値変化カードの消え側
{
  check('3 hide では入場アニメを止めて遷移を効かせる',
    css.includes('.stat-change-overlay.show.hide { animation: none; }')
    && css.includes('.stat-change-overlay.hide { opacity: 0; transform: translate(-50%, -8px) scale(.95); pointer-events: none; }')
    && css.includes('transition: opacity .3s ease, transform .3s ease;'));
}

// 4. でんせつの竿の光
{
  check('4 ポップインと光を併記する(transform/opacity と filter)',
    css.includes('#fish-catch-modal.fish-catch-pop #fish-catch-box.fish-legendary-rod {\n  animation: fish-catch-pop-in 0.35s cubic-bezier(0.2, 1.4, 0.4, 1) forwards, fish-legendary-glow 1.1s ease-in-out infinite alternate;\n}'));
  check('4 reduced-motion では光だけ止めポップは従来どおり',
    css.includes('#fish-catch-modal.fish-catch-pop #fish-catch-box.fish-legendary-rod { animation: fish-catch-pop-in 0.35s cubic-bezier(0.2, 1.4, 0.4, 1) forwards; }'));
}

// 5. 料理モーダルの入り再再生
{
  check('5 is-entering は付けたまま(外すのは次回オープン時だけ)',
    life.includes("modal.classList.add('is-entering');")
    && !life.includes("scheduleCookingHeldTimeout(() => modal.classList.remove('is-entering'), 900);")
    && css.includes('#cooking-modal.is-entering #cooking-box { animation: scene-box-reveal .72s cubic-bezier(.18,.84,.24,1) both; }'));
}

// 6. 縦持ちpaused漏れ
{
  for (const sel of ['#villager-talk-hint', '.modal-overlay', '.modal-box',
    '.stat-change-overlay.show', '#dialogue-box',
    '#eat-confirm-panel', '#fishing-start-confirm-panel']) {
    check('6 縦持ちpaused: ' + sel,
      css.includes('body.portrait-orientation-blocked ' + sel));
  }
  check('6 演出長は不変(モーダル0.18/0.2秒・カード0.32秒・ヒント0.25秒)',
    css.includes('animation: dexRegistrationFadeIn 0.18s ease;')
    && css.includes('animation: modal-box-pop-in 0.2s ease-out;')
    && css.includes('animation: stat-card-enter .32s cubic-bezier(.2,1.4,.4,1) forwards;'));
}

// 7. 島メニューの閉じ側
{
  check('7 閉じ側は不透明度・visibility・変形の遷移で消す',
    css.includes('transition: opacity .18s ease, visibility .18s ease, transform .18s ease;')
    && css.includes('#island-menu-dropdown-panel.open {\n  display: flex;\n  opacity: 1;\n  visibility: visible;\n  pointer-events: auto;\n}'));
  check('7 入りポップ(0.2秒)と reduced-motion の遷移短縮は不変',
    css.includes('#island-menu-dropdown-panel.open { animation: kuutabi-panel-in .2s cubic-bezier(.2,.8,.2,1) both; }')
    && css.includes('#island-menu-dropdown-panel { transition-duration: .01ms; }'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
