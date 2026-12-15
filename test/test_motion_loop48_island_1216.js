// test_motion_loop48_island_1216.js — モーション点検ループ48 島系統(2026/12/16)の回帰固定
// 1. 読み込み中カードの箱ポップ(.2秒)だけ縦持ちpaused列挙から漏れ、
//    覆いとスピナーは止まるのにカードだけゲート裏で終えていた。
// 2. タイトル読み込み表示は不透明度0で残り、透明な帯がタップを遮っていた。
// 3. 試練詳細バーは未選択時も透明なまま残り、中のボタンへ
//    Tabフォーカスが入って見えないまま読み上げられていた。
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
const main = read('js/main.ts');
const stage = read('js/island-stage.ts');
const html = read('index.html');
const at = css.indexOf('/* loop48島:');
const block = at > 0 ? css.slice(at) : '';

// 1. 読み込み中カードの縦持ちpaused
{
  // 数値プローブ: 箱ポップは.2秒で scale(.93)→1・不透明度0→1。
  // 縦持ちが.2秒以上続けば入り全体がゲート裏で終わっていた
  const popMs = 200;
  const scaleAt = (t) => 0.93 + 0.07 * Math.min(1, t / popMs);
  check('1 数値: ポップは.2秒・scale.93→1で、ゲート裏で終えていた',
    scaleAt(0) === 0.93 && scaleAt(popMs) === 1
    && css.includes('@keyframes modal-box-pop-in {\n  from { opacity: 0; transform: scale(0.93); }')
    && css.includes('#loading-overlay.show .loading-overlay-card {\n  animation: modal-box-pop-in .2s ease-out;'));
  check('1 カードも縦持ちpausedで横復帰に続きから再生する',
    block.includes('body.portrait-orientation-blocked #loading-overlay.show .loading-overlay-card {\n    animation-play-state: paused !important;'));
  // 横展開確認: 覆い・スピナー・更新案内のpausedとreduced静止は維持
  check('1 横展開: 覆い・スピナー・更新案内のpaused/reducedは維持',
    css.includes('body.portrait-orientation-blocked #loading-overlay.show,')
    && css.includes('body.portrait-orientation-blocked #loading-overlay .loading-spinner,')
    && css.includes('body.portrait-orientation-blocked #app-update-hint.show,')
    && css.includes('#loading-overlay.show .loading-overlay-card,\n  #app-update-hint.show,'));
}

// 2. タイトル読み込み表示の透明残留
{
  // 数値プローブ: フェード.6秒のあとも要素は中央下部(bottom40px・
  // 文字高約18px)に不透明度0で残り、幅は文言分(最大92vw)あった
  const bandBottom = 40, bandHeight = Math.round(12.5 * 1.4);
  check('2 数値: 透明な帯は下端40px・高さ約18pxで残っていた',
    bandBottom === 40 && bandHeight === 18
    && css.includes('#title-load-status.title-load-done { opacity: 0; }')
    && css.includes('transition: opacity .6s ease;'));
  check('2 状態表示は常時タップを遮らない',
    block.includes('#title-load-status { pointer-events: none; }')
    && html.includes('<div id="title-load-status" role="status" aria-live="polite"></div>'));
  check('2 文言・消去予約(1500ms)・表示条件は不変',
    main.includes("titleLoadStatusEl.textContent = '準備ができました！';")
    && main.includes('const handle = scheduleHeld(hide, 1500);')
    && main.includes("titleLoadStatusEl.classList.add('title-load-done');"));
}

// 3. 試練詳細バーの透明残留とフォーカス
{
  // 数値プローブ: 未選択時は不透明度0だがボタンは有効なまま。
  // 開くたび show を外すため、毎回透明なボタンがTab順に入っていた
  check('3 到達: 開くたび未選択に戻り、ボタンはDOMに残る',
    stage.includes('selectedExIdx = null;')
    && stage.includes("exStageDetailBarEl.classList.remove('show');")
    && html.includes('<button class="btn" id="btn-ex-stage-action">えらんでね</button>')
    && css.includes('#ex-stage-detail-bar {')
    && css.includes('opacity: 0;\n  pointer-events: none;'));
  check('3 消えている間はvisibilityでフォーカス対象から外す',
    block.includes('#ex-stage-detail-bar {\n  visibility: hidden;\n  transition: opacity 0.18s ease, transform 0.18s ease, visibility 0.18s ease;\n}')
    && block.includes('#ex-stage-detail-bar.show { visibility: visible; }'));
  check('3 入り.18秒・表示条件・reduced即時は維持',
    css.includes('#ex-stage-detail-bar.show {\n  opacity: 1;\n  pointer-events: auto;')
    && stage.includes("exStageDetailBarEl.classList.add('show');")
    && block.includes('@media (prefers-reduced-motion: reduce) {\n  #ex-stage-detail-bar { transition: none; }'));
  // 横展開確認: ループ47の島系統修正は維持(再発なし)
  check('3 横展開: 合成スクロール案内・発見ヒントbobは維持',
    css.includes('.fusion-scroll-hint.fusion-scroll-hint-visible {')
    && css.includes('#island-discovery-hint {\n  animation: discovery-hint-bob 1.15s ease-in-out infinite;'));
}

console.log(`\n結果: ${pass} passed / ${fail} failed`);
process.exit(fail ? 1 : 0);
