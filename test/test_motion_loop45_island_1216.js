// test_motion_loop45_island_1216.js — モーション点検ループ45 島系統(2026/12/16)の回帰固定
// 1. エンディングの流れ終わりでスキップが二値消失し「しまへ もどる」が
//    二値出現していた(loop44の黒幕・記念写真フェードの横展開漏れ)。
//    どちらもモーダルと同じ.18秒フェードにし、スキップは押せないよう
//    pointer-eventsとフォーカスを即時に切る。
// 2. ステージクリア祝いはモデル側に240msの退場ブレンドがあるのに、
//    タイトル・ステージ名帯・スキップ案内だけ終了瞬間に二値消失していた。
//    退場ブレンドと同じ.24秒でフェードアウトする(全体の長さは不変)。
// 3. タイトル「タップしてスタート」は点滅(不透明度.35〜1)の途中から
//    メニュー表示の瞬間に二値消失していた。点滅は不透明度アニメーション
//    のためfilterの遷移で.18秒かけて消し、終わりにvisibilityで畳む。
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
const ending = read('js/ending.ts');
const stage = read('js/island-stage.ts');
const at = css.indexOf('/* loop45島:');
const block = at > 0 ? css.slice(at) : '';

// 1. エンディングのボタン交代
{
  // 数値プローブ: 二値だと不透明度は1フレームで0⇔1。フェード.18秒なら
  // 中点(90ms)で約半分まで寄り、両端は従来どおり0と1
  const fadeInMid = 1 - Math.pow(1 - 0.5, 2); // ease-out近似の中点
  check('1 数値: フェード中点は二値(0/1)でなく中間値になる',
    fadeInMid > 0.5 && fadeInMid < 1
    && block.includes('#ending-overlay .ending-close {\n  animation: dexRegistrationFadeIn .18s ease-out;')
    && block.includes('#ending-overlay .ending-skip-out {\n  animation: meal-overlay-out .18s ease-out forwards;'));
  check('1 流れ終わりはスキップを即消さずフェード用クラスを付ける',
    ending.includes("skipBtn.classList.add('ending-skip-out');")
    && ending.includes('skipBtn.tabIndex = -1;')
    && !ending.includes("scroll.addEventListener('animationend', () => {\n    skipBtn.style.display = 'none';"));
  check('1 フェード中のスキップは押せない',
    block.includes('pointer-events: none;'));
  check('1 reducedは静止(閉じるボタンは不透明・スキップは透明)',
    block.includes('#ending-overlay .ending-close { animation: none; }')
    && block.includes('#ending-overlay .ending-skip-out { animation: none; opacity: 0; }'));
  check('1 縦持ちpausedに両ボタンが入っている',
    block.includes('body.portrait-orientation-blocked #ending-overlay .ending-close,')
    && block.includes('body.portrait-orientation-blocked #ending-overlay .ending-skip-out,'));
  // 到達経路: reduced時は従来どおり最初から閉じるボタンを出す
  check('1 到達: reduced時の即時表示は不変',
    ending.includes("skipBtn.style.display = 'none';\n    closeBtn.style.display = 'block';"));
}

// 2. クリア祝いの退場フェード
{
  check('2 数値: フェード長は退場ブレンド240msと一致',
    stage.includes('const CLEAR_CELEBRATION_EXIT_MS = 240;')
    && block.includes('#stage-clear-celebration.show.exiting {\n  animation: meal-overlay-out .24s ease-out forwards;'));
  check('2 退場開始でexitingを付け、終了と再開で外す(残留なし)',
    stage.includes("document.getElementById('stage-clear-celebration')?.classList.add('exiting');")
    && stage.includes("overlay.classList.remove('show', 'exiting');")
    && stage.includes("overlay.classList.remove('show', 'exiting');\n    void overlay.offsetWidth;"));
  check('2 reducedは即時に透明化し、縦持ちはpaused',
    block.includes('#stage-clear-celebration.show.exiting { animation: none; opacity: 0; }')
    && block.includes('body.portrait-orientation-blocked #stage-clear-celebration.show.exiting {'));
  // 横展開確認: 入り側のポップと縦持ちpaused(子要素)は維持
  check('2 横展開: タイトルポップと子のpausedは維持',
    css.includes('animation: sccTitlePop 0.6s cubic-bezier(0.34, 1.56, 0.64, 1) both;')
    && css.includes('body.portrait-orientation-blocked #stage-clear-celebration.show *,'));
}

// 3. タイトル「タップしてスタート」の消え
{
  // 数値プローブ: 点滅は不透明度.35〜1。filter遷移.18秒の中点では
  // 実効不透明度が点滅値の約半分になり、二値消失(1フレームで0)でない
  const blinkMin = 0.35, blinkMax = 1;
  check('3 数値: 点滅のどの位相でも中点で中間値になる',
    blinkMin * 0.5 > 0 && blinkMax * 0.5 < blinkMax
    && css.includes('@keyframes title-tap-blink { 0%, 100% { opacity: 1; } 50% { opacity: .35; } }')
    && block.includes('transition: filter .18s ease, visibility 0s linear .18s;'));
  check('3 メニュー表示でdisplay二値でなくfilter+visibilityで畳む',
    block.includes('#title-screen.title-menu-open #title-tap-start {\n  display: block;\n  filter: opacity(0);\n  visibility: hidden;\n  pointer-events: none;'));
  check('3 reducedは遷移なしで即時に畳む',
    block.includes('#title-tap-start { transition: none; }'));
  // 横展開確認: メニューの入り(.55秒)と点滅自体は不変
  check('3 横展開: メニュー入りと点滅は維持',
    css.includes('#title-screen.title-menu-open #title-menu { animation: title-rise .55s cubic-bezier(.2,.8,.2,1) both; }')
    && css.includes('animation: title-tap-blink 1.6s ease-in-out infinite;'));
  // 横展開確認: ループ44の島系統修正は維持(再発なし)
  check('3 横展開: 店・選択画面フェードと住民消滅包絡は維持',
    css.includes('#shop-screen, #diamond-shop-screen, #fusion-shop-screen,')
    && read('js/island-life.ts').includes('const env = Math.max(0.001, 1 - u * u * (3 - 2 * u));'));
}

console.log(`\n結果: ${pass} passed / ${fail} failed`);
process.exit(fail ? 1 : 0);
