// test_motion_loop20_island_1216.js — モーション点検ループ20 島系統(2026/12/16)の回帰固定
// 食事・釣り成果・お絵かき誕生/小屋解放・ステージ場面プレビューのCSS
// 一回限り演出を縦持ちゲート中一時停止し、ログインボーナス7日目追いかけ
// 紹介と冷蔵庫ガイド完了をゲート裏で消費しないようにした修正を固定する。
// 演出長・待ち時間・報酬・既読条件は不変。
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
const draw = read('js/character-draw.ts');
const stomach = read('js/stomach.ts');

// 0. 数値モデル: CSS演出長とJS保留タイマーの対応が従来どおり
check('0 食事リング3.2s=JS終了3200ms', css.includes('meal-stage-glow 3.2s') && stomach.includes('}, 3200));'));
check('0 小屋解放1.6s・クラス外し1700ms', css.includes('ally-draw-hut-reveal 1.6s') && draw.includes("btn.classList.remove('reveal'), 1700"));
check('0 釣り成果ポップ0.35s/跳ね0.9s不変', css.includes('fish-catch-pop-in 0.35s') && css.includes('fish-art-flop 0.9s ease-out 0.15s'));

// 1. CSS一回限り演出は縦持ち中paused(ループ19の合成・料理に横展開)
for (const sel of ['#meal-eat-animation,', '#meal-eat-animation *', '#fish-catch-modal *',
  '#ally-draw-reveal *', '#btn-open-ally-draw-hut.reveal', '#stage-detail-scene-preview.has-image']) {
  check('1 縦持ちpaused: ' + sel, css.includes('body.portrait-orientation-blocked ' + sel));
}
check('1 paused指定は既存ブロック内', css.includes('animation-play-state: paused !important;'));

// 2. ログインボーナス7日目追いかけ紹介は縦持ちで待つ(900/500ms不変)
{
  const seg = login.slice(login.indexOf('function checkLoginBonusDay7Intro'));
  const tick = seg.slice(0, seg.indexOf('loginBonusDay7IntroWatchId = setTimeout(tick, 900);'));
  check('2 7日目紹介tickに縦持ち待ち', tick.includes('isPortraitOrientationBlocked?.()')
    && tick.includes('loginBonusDay7IntroWatchId = setTimeout(tick, 500);'));
  check('2 縦持ち待ちは表示(showLoginBonusDay7Intro)より前',
    tick.indexOf('isPortraitOrientationBlocked') < tick.indexOf('showLoginBonusDay7Intro();'));
}

// 3. 冷蔵庫ガイド完了は自由判定の後(ゲート/会話裏で消費しない)
{
  const seg = dex.slice(dex.indexOf('function boxGuideTick'));
  const freeAt = seg.indexOf('if (!boxGuideFieldIsFree())');
  const finishAt = seg.indexOf('boxGuideFinish(); return;');
  check('3 ガイド完了判定はboxGuideFieldIsFreeの後', freeAt >= 0 && finishAt > freeAt);
  check('3 預けた判定(sentOnce)は完了前に残る', seg.indexOf('boxGuideSentOnce = true') < finishAt);
}

// 4. 小屋解放のクラス外しは保留タイマー
check('4 小屋解放クラス外しはscheduleHeldTimeout優先',
  draw.includes('const scheduleRevealHeld = (window as any).scheduleHeldTimeout;')
  && draw.includes("scheduleRevealHeld(() => btn.classList.remove('reveal'), 1700)"));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
