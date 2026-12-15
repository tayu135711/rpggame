// test_motion_loop25_island_1216.js — モーション点検ループ25 島系統(2026/12/16)の回帰固定
// 1. ステージクリア祝い: タイトルポップ(0.6秒)・ステージ名帯(0.4秒+遅延0.25秒)が
//    縦持ちゲート裏で終わらず、JS側の演出仮想時計とそろって一時停止する。
// 2. 島の近接ヒント(タケオ/ムキムキ・釣り・回廊・飾り付け・発見・目的地案内):
//    近づいた瞬間に最大不透明度で二値出現せず、入り0.25秒の包絡が掛かる
//    (図鑑台・村人ヒントには既に入っており、島側だけ漏れていた横展開)。
// 3. 図鑑ビューア: よろこぶの星が残ったまま閉じて別の仲間を開いても、
//    前の星が新しいモデルの上で上昇し続けない。
// 演出長・判定・文言・星の軌跡/800msは不変。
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
const dex = read('js/island-dex.ts');

// 1. ステージクリア祝いのpaused
{
  const paused = css.slice(
    css.indexOf('body.portrait-orientation-blocked #fusion-reveal-modal'),
    css.indexOf('animation-play-state: paused'));
  check('1 クリア祝いもpaused対象', paused.includes(
    'body.portrait-orientation-blocked #stage-clear-celebration.show *'));
  check('1 既存のpaused対象は不変', paused.includes('#fusion-reveal-modal')
    && paused.includes('#cooking-animation')
    && paused.includes('#meal-eat-animation')
    && paused.includes('#fish-catch-modal *')
    && paused.includes('#ally-draw-reveal *')
    && paused.includes('#dex-new-registration')
    && paused.includes('#dex-viewer-effect-layer *'));
  check('1 タイトルポップ長0.6秒は不変', css.includes(
    'animation: sccTitlePop 0.6s cubic-bezier(0.34, 1.56, 0.64, 1) both;'));
  check('1 ステージ名帯0.4秒+遅延0.25秒は不変', css.includes(
    'animation: goldenChestFxNameIn 0.4s ease-out 0.25s both;'));
}

// 2. 島ヒントの入り包絡
{
  const seg = (sel) => {
    const i = css.indexOf(sel);
    return i < 0 ? '' : css.slice(i, i + 900);
  };
  const bobBadge = 'animation: takeoHintBob 1.1s ease-in-out infinite, field-badge-in .25s ease-out;';
  check('2 タケオ/ムキムキヒントに入り包絡', seg('#takeo-talk-hint, #mukimuki-talk-hint').includes(bobBadge));
  check('2 釣りヒントに入り包絡', seg('#fishing-talk-hint {').includes(bobBadge));
  check('2 回廊ヒントに入り包絡', seg('#corridor-talk-hint {').includes(bobBadge));
  check('2 飾り付けヒントに入り包絡', seg('#decoration-talk-hint {').includes(bobBadge));
  // ループ27で消える側を display から不透明度・visibility 遷移へ変えたため
  // 期待値を追随(入り包絡 bob+field-badge-in 自体は不変)
  check('2 発見ヒントに入り包絡', css.includes(
    '#island-discovery-hint.show { opacity: 1; visibility: visible; animation: discovery-hint-bob 1.15s ease-in-out infinite, field-badge-in .25s ease-out; }'));
  check('2 目的地案内に入り包絡', seg('#island-guide-hint.show').includes(
    'animation: field-badge-in .25s ease-out;'));
  // 包絡は不透明度0→1の0.25秒で、上下動(bob)の周期・振幅は従来同一
  check('2 包絡の定義は不変', css.includes('@keyframes field-badge-in {')
    && css.includes('from { filter: opacity(0); }')
    && css.includes('@keyframes takeoHintBob {'));
  // 既に入っていた図鑑台・村人ヒントもそのまま
  check('2 図鑑台ヒントは従来どおり', seg('#dexstand-talk-hint {').includes(
    'animation: takeoHintBob 1.1s ease-in-out infinite, field-badge-in .3s ease-out;'));
}

// 3. 図鑑ビューアの星残留
{
  const close = dex.slice(dex.indexOf('function closeDex3DViewer'),
    dex.indexOf('// 外部連携用グローバル関数'));
  check('3 閉じるとき星レイヤーを空にする', close.includes(
    "const heartLayer = document.getElementById('dex-viewer-effect-layer');")
    && close.includes("if (heartLayer) heartLayer.innerHTML = '';"));
  check('3 星の消去待ち800msは保留タイマーのまま', dex.includes(
    'scheduleHeldTimeout(() => { heart.remove(); }, 800)'));
  check('3 星の上昇0.8秒は不変', css.includes(
    'animation: dex-viewer-heart-rise 0.8s ease-out forwards;'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
