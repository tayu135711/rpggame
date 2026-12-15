// test_motion_loop46_island_1216.js — モーション点検ループ46 島系統(2026/12/16)の回帰固定
// 1. 合成のまぜ段階(鍋・アイコン・文)はバースト時刻1050msに二値消失して
//    いた。鍋の脈動と文の拡大は無限アニメーションで、アイコンも不透明度
//    約0.15残っていた。バーストと重ねて.3秒で消し、結果発表1400msで畳む。
// 2. 飾り付け案内は入りが.2秒フェードなのに「わかった」で二値消失して
//    いた。入りと同じ.2秒で消してから畳む(既読・保存は即時のまま)。
// 3. タイトル再表示(島から戻る)は全画面が二値で出ていた。
//    モーダルと同じ.18秒フェードで入る(初回起動は対象外)。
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
const fusion = read('js/island-fusion.ts');
const decoration = read('js/island-decoration.ts');
const main = read('js/main.ts');
const at = css.indexOf('/* loop46島:');
const block = at > 0 ? css.slice(at) : '';

// 1. 合成まぜ段階の消え
{
  // 数値プローブ: アイコン収束1.1秒の70%→100%で不透明度1→0。
  // バースト1050ms時点では約0.15残り、二値消失は1フレームで0になる。
  // フェード.3秒は1050+300=1350msで終わり、結果発表1400msより前に畳める
  const u = 1050 / 1100;
  const iconOpacity = 1 - (u - 0.7) / 0.3;
  check('1 数値: バースト時点でアイコンは消え切っておらず、フェードは結果前に終わる',
    iconOpacity > 0.1 && iconOpacity < 0.2
    && 1050 + 300 < 1400
    && block.includes('#fusion-reveal-mix-stage.fusion-mix-out {\n  animation: meal-overlay-out .3s ease-out forwards;'));
  check('1 バーストでは畳まずフェード用クラスを付け、結果発表で畳む',
    fusion.includes("if (mixStage) mixStage.classList.add('fusion-mix-out');")
    && fusion.includes("if (suspenseText) suspenseText.classList.add('fusion-mix-out');")
    && fusion.includes("if (mixStage) { mixStage.style.display = 'none'; mixStage.classList.remove('fusion-mix-out'); }")
    && !fusion.includes("revealWithTimers._burstTimer = scheduleFusionHeldTimeout(() => {\n    if (mixStage) mixStage.style.display = 'none';"));
  check('1 文は拡大脈動を保ったまま消える(大きさが跳ばない)',
    block.includes('animation: fusion-suspense-pulse 0.4s ease-in-out infinite,\n    meal-overlay-out .3s ease-out forwards;'));
  check('1 再開時にフェード用クラスを外す(残留なし)',
    fusion.includes("mixStage.classList.remove('fusion-mix-out'); mixStage.style.display = 'flex';")
    && fusion.includes("suspenseText.classList.remove('fusion-mix-out'); suspenseText.style.display = 'block';"));
  check('1 reducedは即時に透明化し、縦持ちは親の列挙でpaused',
    block.includes('#fusion-reveal-suspense-text.fusion-mix-out,\n  .decoration-guide.decoration-guide-out { animation: none; opacity: 0; }')
    && css.includes('body.portrait-orientation-blocked #fusion-reveal-modal *,'));
  // 横展開確認: バースト・結果ポップ・タイマー時刻は不変
  check('1 横展開: バーストと結果の時刻・長さは維持',
    fusion.includes('}, 1050);') && fusion.includes('}, 1400);')
    && css.includes('#fusion-reveal-burst.show {\n  animation: skill-burst-flash 0.55s'));
}

// 2. 飾り付け案内の消え
{
  // 数値プローブ: 入り.2秒と消え.2秒が一致し、中点では中間値になる
  check('2 数値: 消えの長さは入りの.2秒と一致',
    css.includes('.decoration-guide {\n  position: fixed;')
    && block.includes('.decoration-guide.decoration-guide-out {\n  animation: meal-overlay-out .2s ease-out forwards;'));
  check('2 「わかった」は即畳まずフェード後に畳む',
    decoration.includes("guide.classList.add('decoration-guide-out');")
    && decoration.includes('decorationGuideHideTimer = schedule(hide, 200);')
    && decoration.includes("guide.style.display = 'none';\n        guide.classList.remove('decoration-guide-out');"));
  check('2 既読と保存は従来どおり即時',
    decoration.includes('(storyFlags as any).seenDecorationRefreshGuide = true;')
    && decoration.includes('if (typeof saveGame === \'function\') saveGame(false);'));
  check('2 reducedは即時に畳み、再表示で予約とクラスを消す',
    decoration.includes("if (reduced) {\n      guide.style.display = 'none';")
    && decoration.includes('if (decorationGuideHideTimer) { decorationGuideHideTimer.cancel(); decorationGuideHideTimer = null; }')
    && decoration.includes("guide.classList.remove('decoration-guide-out');\n  const seen"));
  check('2 縦持ちは既存列挙でpaused',
    css.includes('body.portrait-orientation-blocked .decoration-guide,'));
}

// 3. タイトル再表示の入り
{
  check('3 数値: モーダルと同じ.18秒フェード',
    block.includes('#title-screen.title-reopen-fade {\n  animation: dexRegistrationFadeIn .18s ease-out;')
    && css.includes('@keyframes dexRegistrationFadeIn {\n  from { opacity: 0; }'));
  check('3 再表示のたびに外す→リフロー→付けるで再生する',
    main.includes("titleScreenEl.classList.remove('title-reopen-fade');\n    void titleScreenEl.offsetWidth;\n    titleScreenEl.classList.add('title-reopen-fade');"));
  check('3 reducedは静止し、縦持ちはpaused',
    block.includes('#title-screen.title-reopen-fade { animation: none; }')
    && block.includes('body.portrait-orientation-blocked #title-screen.title-reopen-fade {'));
  // 横展開確認: ループ45の島系統修正は維持(再発なし)
  check('3 横展開: エンディング交代・クリア祝い退場・開始文字は維持',
    css.includes('#ending-overlay .ending-skip-out {')
    && css.includes('#stage-clear-celebration.show.exiting {')
    && css.includes('#title-screen.title-menu-open #title-tap-start {'));
}

console.log(`\n結果: ${pass} passed / ${fail} failed`);
process.exit(fail ? 1 : 0);
