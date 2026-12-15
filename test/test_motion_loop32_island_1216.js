// test_motion_loop32_island_1216.js — モーション点検ループ32 島系統(2026/12/16)の回帰固定
// 1. アリーナ相手発見: CSS入り(0.35〜0.45秒)が縦持ちpaused対象外で、
//    自動進行1600msも通常タイマーだった。検索完了が縦持ち・タブ非表示の
//    裏だと登場演出とファンファーレだけ消費されていた。
// 2. アリーナを閉じても世代が進まず、検索完了後に閉じた画面の裏で
//    登場演出・ファンファーレが再生されていた(汎用掃除経路も同様)。
// 3. 起動画面のロゴ文字・副題・スキップ案内(遅延込み最大1.8秒)が
//    縦持ちpaused対象外だった。
// 4. タイトル「準備ができました！」消去(1500ms)が通常タイマーで、
//    縦持ち・タブ非表示で消費され、閉じて開き直した表示も古い予約が消していた。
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
const main = read('js/main.ts');
const portrait = css.slice(css.indexOf('@media (orientation: portrait)'),
  css.indexOf('#orientation-hint {', css.indexOf('@media (orientation: portrait)')));

// 1. アリーナ相手発見
{
  check('1 数値: 入りは0.35/0.4/0.4/0.45秒で不変',
    css.includes('animation: arena-found-in .35s ease-out;')
    && css.includes('animation: arena-found-left .4s ease-out;')
    && css.includes('animation: arena-found-right .4s ease-out;')
    && css.includes('animation: arena-found-pop .45s ease-out;'));
  check('1 縦持ちpaused対象にアリーナ発見が入る',
    portrait.includes('body.portrait-orientation-blocked .arena-found,')
    && portrait.includes('body.portrait-orientation-blocked .arena-found *,')
    && portrait.includes('animation-play-state: paused !important;'));
  check('1 登場自体を縦持ち・タブ非表示中は保留する',
    hub.includes('const introHeld = !!((window as any).isPortraitOrientationBlocked?.()')
    && hub.includes('|| (typeof document !== \'undefined\' && document.hidden));')
    && hub.includes('if (seqAtDefer !== onlineArenaViewSeq) return;'));
  check('1 数値: 自動進行1600msは保留タイマーで不変',
    hub.includes('scheduleHeldAdvance(advance, 1600)')
    && (hub.match(/window\.setTimeout\(advance, 1600\)/g) || []).length === 1); // 保留タイマーが無い環境のフォールバックのみ
  check('1 reduced-motionの停止は既存どおり',
    css.includes('.arena-found, .arena-found-opponent, .arena-found-mine, .arena-found-mark { animation: none; }'));
}

// 2. 閉じたら世代を進める
{
  const closeFn = hub.slice(hub.indexOf('function onlineCloseArena'),
    hub.indexOf('/** 対戦系が未解放'));
  check('2 onlineCloseArenaが世代を進める', closeFn.includes('onlineArenaViewSeq++;'));
  check('2 汎用掃除でも閉じ経路を通る(data-close)',
    hub.includes("closeBtn.dataset.close = 'arena';")
    && read('js/modal-manager.ts').includes("'[data-close]'") === false
    && read('js/modal-manager.ts').includes('[data-close]'));
}

// 3. 起動画面
{
  check('3 縦持ちpaused対象に起動画面の中身が入る',
    portrait.includes('body.portrait-orientation-blocked #boot-loading-screen *'));
  check('3 数値: ロゴ0.55秒・副題遅延1.05秒・スキップ遅延1.3秒は不変',
    css.includes('animation: boot-logo-letter .55s cubic-bezier(.2,1.4,.4,1) both;')
    && css.includes('animation: boot-fade-in .5s 1.05s ease both;')
    && css.includes('animation: boot-fade-in .5s 1.3s ease both;'));
}

// 4. タイトル読み込み表示
{
  check('4 数値: 消去1500msは保留タイマーで不変',
    main.includes('const handle = scheduleHeld(hide, 1500);')
    && !main.includes("window.setTimeout(() => titleLoadStatusEl.classList.add('title-load-done'), 1500)"));
  check('4 閉じる・開き直しで古い消去予約を取り消す',
    (main.match(/cancelTitleLoadStatusHide\(\);/g) || []).length >= 2);
  check('4 予約済みなら二重に張らない(開き直し直後のポーリング対策)',
    main.includes('if (!titleLoadStatusHideCancel) {'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
