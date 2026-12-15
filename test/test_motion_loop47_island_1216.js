// test_motion_loop47_island_1216.js — モーション点検ループ47 島系統(2026/12/16)の回帰固定
// 1. 読み込み中オーバーレイと更新案内は display 切替で二値出現していた。
//    モーダルと同じ.18秒フェード(カードは箱ポップ.2秒)で入る。
// 2. 合成のスクロール案内は最下部到達で二値消失し、候補グリッドの
//    高さも案内分跳んでいた。場所を確保し.18秒遷移で出し入れする。
// 3. 発見ヒントの上下動は .show の間だけ付いていたため、離れた瞬間に
//    最大3pxの位置が1フレームで戻っていた。bob を土台にも付ける。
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
const main = read('js/main.ts');
const srcMain = read('src/main.ts');
const at = css.indexOf('/* loop47島:');
const block = at > 0 ? css.slice(at) : '';

// 1. 読み込み中オーバーレイ・更新案内の入り
{
  // 数値プローブ: 二値出現は1フレームで不透明度0→1。
  // .18秒フェードは中点(90ms)で中間値になり、モーダル入りと一致する
  check('1 数値: 入りはモーダルと同じ.18秒・カードは箱ポップ.2秒',
    block.includes('#loading-overlay.show {\n  animation: dexRegistrationFadeIn .18s ease-out;')
    && block.includes('#loading-overlay.show .loading-overlay-card {\n  animation: modal-box-pop-in .2s ease-out;')
    && block.includes('#app-update-hint.show {\n  animation: dexRegistrationFadeIn .18s ease-out;')
    && css.includes('@keyframes dexRegistrationFadeIn {\n  from { opacity: 0; }'));
  check('1 到達: 表示は従来どおり show クラス切替(遮断は即時)',
    main.includes("el.classList.add('show');")
    && css.includes('#loading-overlay.show { display: flex; }')
    && srcMain.includes("hint.classList.add('show');")
    && css.includes('#app-update-hint.show { display: flex; }'));
  check('1 reducedは静止し、縦持ちはスピナーごとpaused',
    block.includes('#loading-overlay.show,\n  #loading-overlay.show .loading-overlay-card,\n  #app-update-hint.show,')
    && block.includes('body.portrait-orientation-blocked #loading-overlay .loading-spinner,')
    && block.includes('body.portrait-orientation-blocked #app-update-hint.show,'));
  // 横展開確認: スピナーのreduced停止(ループ33)は維持
  check('1 横展開: スピナー回転0.9秒とreduced停止は維持',
    css.includes('animation: loading-spin 0.9s linear infinite;')
    && css.includes('.arena-reward-claim-btn-big, .loading-spinner,'));
}

// 2. 合成スクロール案内の出入り
{
  // 数値プローブ: 案内は12px文字+上余白2pxで約20px。
  // display切替ではグリッド(flex:1)がその分1フレームで伸縮していた
  const hintHeight = 12 * 1.5 + 2;
  check('2 数値: 案内分約20pxの高さ跳びを場所確保でなくす',
    hintHeight === 20
    && block.includes('.fusion-scroll-hint {\n  opacity: 0;\n  visibility: hidden;\n  transition: opacity .18s ease, visibility .18s ease;')
    && block.includes('.fusion-scroll-hint.fusion-scroll-hint-visible {\n  opacity: 1;\n  visibility: visible;'));
  check('2 出し入れはクラス切替で、display切替は残っていない',
    fusion.includes("scrollHint.classList.toggle('fusion-scroll-hint-visible', scrollable && !atBottom);")
    && !fusion.includes("scrollHint.style.display")
    && fusion.includes('<div class="fusion-scroll-hint">'));
  check('2 判定条件(はみ出し・最下部)は不変',
    fusion.includes('const scrollable = gridEl.scrollHeight > gridEl.clientHeight + 2;')
    && fusion.includes('const atBottom = gridEl.scrollTop + gridEl.clientHeight >= gridEl.scrollHeight - 4;'));
  check('2 reducedは即時反映',
    block.includes('.fusion-scroll-hint { transition: none; }'));
}

// 3. 発見ヒントの消え跳び
{
  // 数値プローブ: bobは周期1.15秒・振幅3px。頂点で離れると
  // 位置が3px→0へ1フレームで戻っていた(不透明度は.18秒かけて消える)
  const bobY = (phase) => -3 * Math.sin(Math.PI * phase);
  check('3 数値: 頂点の跳びは3px、周期と振幅は不変',
    bobY(0.5) === -3 && bobY(0) === 0
    && css.includes('@keyframes discovery-hint-bob { 0%,100% { transform: translate(-50%, 0); } 50% { transform: translate(-50%, -3px); } }')
    && block.includes('#island-discovery-hint {\n  animation: discovery-hint-bob 1.15s ease-in-out infinite;'));
  check('3 入り包絡(bob+field-badge-in)と遷移は維持',
    css.includes('#island-discovery-hint.show { opacity: 1; visibility: visible; animation: discovery-hint-bob 1.15s ease-in-out infinite, field-badge-in .25s ease-out; }')
    && css.includes('transition: opacity .18s ease, visibility .18s ease;'));
  check('3 reducedは土台も止め、縦持ちは土台もpaused',
    block.includes('#island-discovery-hint { animation: none; }')
    && block.includes('body.portrait-orientation-blocked #island-discovery-hint {'));
  // 横展開確認: ループ46の島系統修正は維持(再発なし)
  check('3 横展開: 合成まぜ・飾り付け案内・タイトル再表示は維持',
    css.includes('#fusion-reveal-mix-stage.fusion-mix-out {')
    && css.includes('.decoration-guide.decoration-guide-out {')
    && css.includes('#title-screen.title-reopen-fade {'));
}

console.log(`\n結果: ${pass} passed / ${fail} failed`);
process.exit(fail ? 1 : 0);
