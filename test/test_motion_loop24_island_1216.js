// test_motion_loop24_island_1216.js — モーション点検ループ24 島系統(2026/12/16)の回帰固定
// 1. 日替わりお知らせ/ログインボーナス: 縦持ちゲート裏で開かず、表示音と
//    1日1回の既読記録を裏で消費しない(他の島ウォッチャーは対応済みでここだけ漏れ)。
// 2. 図鑑ビューアの星: transition(縦持ちで止められない)からCSSアニメーションへ
//    寄せ、paused対象にする。軌跡・0.8秒・ease-out・消去待ち800msは不変。
// 3. 図鑑新規登録: フェードイン(0.35秒)も縦持ちゲートで一時停止する。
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
const login = read('js/login-bonus.ts');
const dex = read('js/island-dex.ts');

// 1. 日替わりお知らせの縦持ちガード
{
  const seg = login.slice(login.indexOf('function canShowDailyNotice'),
    login.indexOf('function pumpDailyNoticeQueue'));
  check('1 縦持ち中は表示しない', seg.includes(
    'if ((window as any).isPortraitOrientationBlocked?.()) return false;'));
  check('1 既存の表示条件は不変', seg.includes('isSailingActive')
    && seg.includes('dialogueOpen') && seg.includes('isIslandMenuOpen')
    && seg.includes('isAnyOverlayVisible'));
  check('1 待機中は500ms再判定を維持', login.includes(
    'dailyNoticeWatchId = setTimeout(() => { dailyNoticeWatchId = null; pumpDailyNoticeQueue(); }, 500);'));
  check('1 既読記録は表示時に付ける形を維持', login.includes('marks.forEach(mark =>'));
}

// 2. 図鑑ビューアの星
check('2 transitionを使わない', !dex.includes("heart.style.transition"));
check('2 CSSアニメーション用クラスを付ける', dex.includes("heart.className = 'dex-viewer-heart';"));
check('2 軌跡・長さは従来同一', css.includes(
  'animation: dex-viewer-heart-rise 0.8s ease-out forwards;')
  && css.includes('from { opacity: 1; transform: translateY(0) scale(0.6); }')
  && css.includes('to   { opacity: 0; transform: translateY(-60px) scale(1.4); }'));
check('2 消去待ち800msは保留タイマーのまま', dex.includes(
  'scheduleHeldTimeout(() => { heart.remove(); }, 800)'));

// 3. 縦持ちpaused対象
{
  const paused = css.slice(
    css.indexOf('body.portrait-orientation-blocked #fusion-reveal-modal'),
    css.indexOf('animation-play-state: paused'));
  check('3 図鑑新規登録もpaused対象', paused.includes(
    'body.portrait-orientation-blocked #dex-new-registration,'));
  check('3 図鑑ビューアの星もpaused対象', paused.includes(
    'body.portrait-orientation-blocked #dex-viewer-effect-layer *'));
  check('3 既存のpaused対象は不変', paused.includes('#fusion-reveal-modal')
    && paused.includes('#cooking-animation')
    && paused.includes('#meal-eat-animation')
    && paused.includes('#fish-catch-modal *')
    && paused.includes('#ally-draw-reveal *'));
  check('3 図鑑登録フェード長0.35秒は不変', css.includes(
    'animation: dexRegistrationFadeIn 0.35s ease;'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
