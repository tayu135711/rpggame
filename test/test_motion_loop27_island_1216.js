// test_motion_loop27_island_1216.js — モーション点検ループ27 島系統(2026/12/16)の回帰固定
// 1. 島の話しかけヒント: 入りは field-badge-in で寄せ済みだったが離れた
//    瞬間は display 切替で二値消失していた(村人ヒントのループ26と同系統)。
//    display を残し不透明度・visibility の遷移(.18秒)で出し入れする。
//    道しるべ案内・発見ヒントも同じく消える側を遷移にする(判定・文言不変)。
// 2. 会話で隠れる島HUD: 遷移が dialogue-active 側にしか無く、消える側は
//    0.2秒かかるのに会話終了で戻る側は二値で跳んでいた。土台に遷移を置く。
// 3. 線形フェードの終端速度跳び: 釣り水しぶき輪・島拡張の輪/粒・回復の
//    輪/粒は消える側が線形で、消え切りの瞬間に明るさの速度が跳んでいた。
//    両端速度0の包絡へ(長さ・最大値・中点は不変)。
// 4. 釣り場の波紋: 周期の頭で不透明度が0→振幅へ跳んでいた。入り15%と
//    消える側の両方に包絡を掛ける(周期・振幅・中点0.5倍は不変)。
// 5. CSS一回限り演出の縦持ちpaused漏れ: 島ヒントの入り・ログイン結果・
//    島メニュー開閉・パーティのチェック出現。ログイン結果は二値出現
//    だったため入り包絡も足す(文言・報酬不変)。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}
const scene = read('js/island-scene.ts');
const fishing = read('js/island-fishing.ts');
const decoration = read('js/island-decoration.ts');
const corridor = read('js/island-corridor.ts');
const stage = read('js/island-stage.ts');
const css = read('css/style.css');
const smooth = (v) => { const c = Math.max(0, Math.min(1, v)); return c * c * (3 - 2 * c); };

// 1. ヒントの消える側
{
  check('1 共通ヘルパーが display を残して遷移で消す',
    scene.includes('function setIslandTalkHintVisible')
    && scene.includes("el.style.opacity = '0';")
    && scene.includes("el.style.visibility = 'hidden';")
    && scene.includes('(window as any).setIslandTalkHintVisible = setIslandTalkHintVisible;'));
  check('1 タケオ/ムキムキはヘルパー経由で二値消失しない',
    scene.includes('setIslandTalkHintVisible(takeoTalkHintEl, near && !shouldHideIslandTalkHints());')
    && scene.includes('setIslandTalkHintVisible(mukimukiTalkHintEl, near && !shouldHideIslandTalkHints());')
    && !scene.includes('takeoTalkHintEl.style.display')
    && !scene.includes('mukimukiTalkHintEl.style.display'));
  check('1 釣り/回廊/図鑑台もヘルパー経由',
    fishing.includes('setIslandTalkHintVisible?.(fishingTalkHintEl, near')
    && corridor.includes('setIslandTalkHintVisible?.(el, visible)')
    && decoration.includes('setIslandTalkHintVisible?.(dexstandTalkHintEl, near')
    && !decoration.includes('dexstandTalkHintEl.style.display')
    && !decoration.includes('decorationTalkHintEl.style.display'));
  check('1 ヒント群に消える側の遷移がある',
    css.includes('#takeo-talk-hint, #mukimuki-talk-hint, #fishing-talk-hint,')
    && css.includes('transition: opacity .18s ease, visibility .18s ease;'));
  check('1 道しるべ案内は display でなく遷移で出し入れ',
    css.includes('#island-guide-hint.show {\n  opacity: 1;')
    && !css.includes('#island-guide-hint {\n  display: none;'));
  check('1 発見ヒントも遷移で出し入れ(入り包絡は不変)',
    css.includes('#island-discovery-hint.show { opacity: 1; visibility: visible; animation: discovery-hint-bob 1.15s ease-in-out infinite, field-badge-in .25s ease-out; }'));
}

// 2. 会話HUDの戻り
{
  check('2 島HUDの土台に0.2秒遷移がある',
    css.includes('#island-menu-buttons, #island-currency, #explore-menu-buttons,')
    && css.includes('#mobile-controls, #mobile-action, #hud {\n  transition: opacity 0.2s ease;'));
  check('2 会話中の非表示0.2秒は不変',
    css.includes('body.dialogue-active #island-menu-buttons,')
    && css.includes('transition: opacity 0.2s ease;\n}'));
}

// 3. 線形フェードの包絡
{
  check('3 釣り水しぶき輪の消える側が包絡',
    fishing.includes('ring.material.opacity = 0.8 * splashFadeOut * splashFadeIn;')
    && !fishing.includes('0.8 * (1 - t)'));
  check('3 島拡張の輪/粒の消える側が包絡',
    scene.includes('ring.material.opacity = 0.55 * growthFadeOut * growthFadeIn;')
    && scene.includes('sp.material.opacity = 0.9 * growthFadeOut * growthFadeIn;')
    && !scene.includes('0.55 * (1 - t)') && !scene.includes('0.9 * (1 - t)'));
  check('3 回復の輪/粒の入り・消えが包絡',
    stage.includes('fxRing.material.opacity = 0.85 * smooth(1 - ringT) * ringFadeIn;')
    && stage.includes('const fadeIn = smooth(life / 0.16);')
    && stage.includes('const fadeOut = 1 - smooth((life - 0.72) / 0.28);'));
  check('3 水しぶき/虹の粒も最後の20%に尾の包絡',
    fishing.includes('d.m.material.opacity = (1 - t * t) * dropTail * splashFadeIn;')
    && fishing.includes('p.m.material.opacity = (1 - t * t) * rainbowTail * rainbowFadeIn;'));
  const dropF = (t) => (1 - t * t) * (1 - smooth((t - 0.8) / 0.2));
  check('3 粒の数値: 中点0.75・t=0.8で0.36・終端速度ほぼ0',
    Math.abs(dropF(0.5) - 0.75) < 1e-9 && Math.abs(dropF(0.8) - 0.36) < 1e-9
    && Math.abs((dropF(1) - dropF(0.99)) / 0.01) < 0.02);
  check('3 数値: 中点は線形と同一・両端速度はほぼ0',
    Math.abs(0.8 * smooth(0.5) - 0.4) < 1e-9
    && Math.abs(0.55 * smooth(0.5) - 0.275) < 1e-9
    && Math.abs(0.85 * smooth(0.5) - 0.425) < 1e-9
    && Math.abs(smooth(0.01) - smooth(0)) < 0.001
    && Math.abs(smooth(1) - smooth(0.99)) < 0.001);
}

// 4. 釣り場の波紋
{
  check('4 波紋の入り・消え両方に包絡',
    fishing.includes('r.material.opacity = rippleFadeIn * rippleFadeOut * fishingRippleAmp;')
    && !fishing.includes('(1 - ph) * fishingRippleAmp'));
  const ripple = (ph) => smooth(Math.min(1, ph / 0.15)) * smooth(1 - ph);
  check('4 数値: 周期頭0・中点0.5倍・周期末0で跳ばない',
    ripple(0) === 0 && Math.abs(ripple(0.5) - 0.5) < 1e-9
    && ripple(0.999) < 0.001 && ripple(0.15) > 0.9);
  check('4 周期500/1800/2600msと振幅0.45/0.75は不変',
    fishing.includes('const period = bite ? 500 : (active ? 1800 : 2600);')
    && fishing.includes('const rippleAmpTarget = bite ? 0.75 : 0.45;'));
}

// 5. paused漏れとログイン結果
{
  for (const sel of ['#takeo-talk-hint', '#mukimuki-talk-hint', '#fishing-talk-hint',
    '#corridor-talk-hint', '#dexstand-talk-hint', '#island-discovery-hint.show',
    '#island-guide-hint.show', '#login-bonus-result',
    '#island-menu-dropdown-panel.open', '.denpa-slot-check']) {
    check('5 縦持ちpaused: ' + sel,
      css.includes('body.portrait-orientation-blocked ' + sel));
  }
  check('5 ログイン結果に入り包絡',
    css.includes('animation: field-badge-in .25s ease-out;')
    && css.slice(css.indexOf('#login-bonus-result {'),
      css.indexOf('#login-bonus-result {') + 300).includes('field-badge-in'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
