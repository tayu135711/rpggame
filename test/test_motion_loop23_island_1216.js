// test_motion_loop23_island_1216.js — モーション点検ループ23 島系統(2026/12/16)の回帰固定
// 1. 合成リビール: モーダル本体のフェードイン(0.3秒)も縦持ちゲートで一時停止する。
//    以前は子要素だけが paused で、本体だけゲート裏で終わっていた。
// 2. メニュー解放チュートリアル・全図鑑達成お祝いの待ちウォッチャーは、
//    島を出たら再予約を止める(以前は島外でも700msごとに回り続けていた)。
//    次に島を開いたとき openIslandOverlay から再判定されるため取りこぼさない。
// 3. 漂着演出: カメラの揺れを終盤10%で0へ寄せ、終了フレームの
//    CAM_END への複写で横へ約0.038跳ばない。揺れの最大値・経路・長さは不変。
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
const stage = read('js/island-stage.ts');

// 0. 数値モデル: 旧・終了フレームの揺れ残りと、新包絡の終端
{
  const oldSway = Math.sin(3600 * 0.0014) * 0.04;
  check('0 旧式は終了時に約-0.038残っていた', Math.abs(oldSway + 0.0379) < 0.001);
  const swayEnd = (panT) => {
    const raw = Math.max(0, Math.min(1, (panT - 0.9) / 0.1));
    return raw * raw * (3 - 2 * raw);
  };
  check('0 包絡はpanT=0.9で0・1で1', swayEnd(0.9) === 0 && swayEnd(1) === 1);
  check('0 包絡は単調', swayEnd(0.93) < swayEnd(0.97));
}

// 1. 合成本体の縦持ちpaused
check('1 合成本体もpaused対象', css.includes(
  'body.portrait-orientation-blocked #fusion-reveal-modal,\n  body.portrait-orientation-blocked #fusion-reveal-modal *,'));
check('1 本体フェード長0.3秒は不変', css.includes('animation: dexRegistrationFadeIn 0.3s ease;'));

// 2. ウォッチャーは島を出たら止まる
{
  const menuSeg = dex.slice(dex.indexOf('function checkIslandMenuUnlockTutorials'),
    dex.indexOf('function checkDexCompleteCelebration'));
  const dexSeg = dex.slice(dex.indexOf('function checkDexCompleteCelebration'),
    dex.indexOf('let partyBgmBeforeOpen'));
  for (const [label, seg] of [['メニュー解放', menuSeg], ['図鑑達成', dexSeg]]) {
    check(`2 ${label}: 島外で再予約せず止まる`, seg.includes('if (!islandOverlayOpen) return;'));
    check(`2 ${label}: 島外をbusy条件に束ねていない`, !seg.includes('!islandOverlayOpen || window.dialogueOpen'));
    check(`2 ${label}: 会話・縦持ち・メニュー中は700ms待ちを維持`,
      seg.includes('isPortraitOrientationBlocked') && seg.includes('setTimeout(waitForQuiet, 700)'));
  }
  check('2 島を開くたび両方再判定される',
    stage.includes('window.checkIslandMenuUnlockTutorials();')
    && stage.includes('window.checkDexCompleteCelebration();'));
}

// 3. 漂着カメラ揺れの終盤包絡
check('3 終盤10%の包絡を持つ', stage.includes(
  'const swayEndRaw = Math.max(0, Math.min(1, (panT - 0.9) / 0.1));'));
check('3 横揺れに包絡を掛ける', stage.includes('* (1 - swayEndEased);'));
check('3 縦揺れにも包絡を掛ける', stage.includes(
  'baseCameraPos.y += Math.sin(elapsed * 0.0017) * 0.008 * (1 - swayEndEased);'));
check('3 揺れの最大値・演出長は不変',
  stage.includes('Math.sin(elapsed * 0.0045) * 0.14') && stage.includes('const PAN_MS   = 3600;'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
