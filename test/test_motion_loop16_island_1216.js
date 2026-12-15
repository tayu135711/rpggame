// test_motion_loop16_island_1216.js — モーション点検ループ16 島系統(2026/12/16)の回帰固定
// 実時間(performance.now絶対値・通常setTimeout)で進んでいた島演出を
// dt積算の仮想経過・保留タイマーへ寄せた修正を、数値モデルと文字列で固定する。
// 演出長・カメラ経路・数値・判定は不変。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

const scene = read('js/island-scene.ts');
const life = read('js/island-life.ts');
const stage = read('js/island-stage.ts');
const draw = read('js/character-draw.ts');
const village = read('js/village-town.ts');

// 仮想経過モデル: 縦持ち中は0、タブ復帰(5秒空き)でも100msまでしか進まない
{
  const advance = (elapsed, frameMs, portrait) =>
    elapsed + (portrait ? 0 : Math.min(100, Math.max(0, frameMs)));
  check('0 縦持ち5秒では経過が進まない', advance(800, 5000, true) === 800);
  check('0 タブ復帰5秒でも100msぶんだけ進む', advance(800, 5000, false) === 900);
  check('0 通常フレーム(16.7ms)はそのまま進む', near(advance(800, 16.7, false), 816.7));
  // 島拡張1600ms: 縦持ちを挟んでも合計の非保留時間で完了する
  let e = 0;
  for (let i = 0; i < 50; i++) e = advance(e, 16, false); // 800ms
  e = advance(e, 10000, true); // 縦持ち10秒
  check('0 拡張演出は縦持ち10秒後も中間(800/1600)のまま', e === 800 && near(e / 1600, 0.5));
  for (let i = 0; i < 50; i++) e = advance(e, 16, false);
  check('0 非保留1600msで完了する(演出長不変)', e === 1600);
}

// 1. 島拡張演出(輪・粒・岩・拡張帯)が仮想経過
check('1 拡張演出はdt積算・縦持ち0・上限100ms、1600ms不変',
  scene.includes('growthElapsedMs += (window as any).isPortraitOrientationBlocked?.()')
  && scene.includes('? 0 : Math.min(100, Math.max(0, growthNowAt - growthLastAt));')
  && scene.includes('const t = Math.min(1, growthElapsedMs / DURATION);')
  && scene.includes('const DURATION = 1600;')
  && !scene.includes('(performance.now() - start) / DURATION'));

// 2. 道しるべフェードが縦持ちで進まない(基準0.58・0.35秒不変)
check('2 道しるべフェードは縦持ちdt=0、基準値不変',
  scene.includes('const dt = islandGuideFadeLastMs && !(window as any).isPortraitOrientationBlocked?.()')
  && scene.includes('const ISLAND_GUIDE_BASE_OPACITY = 0.58;')
  && scene.includes('const ISLAND_GUIDE_FADE_SEC = 0.35;'));

// 3. ムキムキマン工事がdt積算の仮想時計(3000/3500/4000ms・ブレンド0.25秒不変)
{
  // 仮想時計モデル: メニュー凍結(dt未供給=更新なし)では工事が終わらない
  let virtualMs = 100000;
  const startedAt = virtualMs, until = startedAt + 3000;
  for (let i = 0; i < 60; i++) virtualMs += Math.min(0.1, 1 / 60) * 1000; // 1秒ぶん更新
  check('3 工事1秒後は残り2秒(凍結中は進まない)', near(until - virtualMs, 2000, 1));
  const blend = (elapsedSec, remainSec) => Math.min(1, elapsedSec / 0.25, remainSec / 0.25);
  check('3 ブレンドは開始・終了0.25秒で0→1→0', blend(0, 3) === 0 && blend(0.25, 2.75) === 1 && blend(2.9, 0.1) === 0.4);
  check('3 工事は仮想時計で数え、長さ・ブレンド不変',
    scene.includes('let mukimukiHammerVirtualMs =') && scene.includes('performance.now()')
    && scene.includes('mukimukiHammerVirtualMs += Math.min(0.1, Math.max(0, dt)) * 1000;')
    && scene.includes('const hammerNow = mukimukiHammerVirtualMs;')
    && scene.includes('startMukimukiHammering(3000);')
    && scene.includes('startMukimukiHammering(3500);')
    && scene.includes('startMukimukiHammering(4000);')
    && scene.includes('hammerElapsed / 0.25, hammerRemain / 0.25'));
}

// 4. 島住民の待機上下動・共通表示が仮想時計(振幅・速さ不変)
// 2026/12/16 公開CI修正: performance が無い抽出環境(vm)でも落ちないよう
// 初期値はガード付きになった。ブラウザでは従来どおり performance.now() が
// 初期値で位相は不変のため、期待文字列をガード付きの形へ更新する。
check('4 住民はdt積算の仮想時計、上下動の式は不変',
  life.includes('let islandLifeVirtualMs = (typeof performance !== \'undefined\' && typeof performance.now === \'function\')\n  ? performance.now() : Date.now();')
  && life.includes('islandLifeVirtualMs += Math.min(0.1, Math.max(0, dt)) * 1000;')
  && life.includes('const now = islandLifeVirtualMs;')
  && !life.includes('syncIslandResidents(); const now = performance.now();')
  && life.includes('const idleBob = (0.5 + 0.5 * Math.sin(now / 390 + r.phase)) * 0.018 * (1 - r.walkAmp);')
  && life.includes('window.updateCharacterPresentation(r.model, now);'));

// 5. お絵かき誕生リビールのタイマーが保留経由(250ms・最短3600/上限7000ms不変)
check('5 誕生リビールは保留タイマー経由、長さ不変',
  draw.includes('scheduleDrawHeldTimeout(() => {')
  && draw.includes('}, 250);')
  && draw.includes('scheduleDrawHeldTimeout(finishReveal, revealDurationMs);')
  && draw.includes('Math.max(3600, Math.min(7000, 3600 + revealTextLength * 18))')
  && !draw.includes('setTimeout(finishReveal, revealDurationMs);'));

// 6. 漂着オープニングが仮想経過+保留待ち(パン3600・晴れ2200・待ち300ms不変)
check('6 漂着はdt積算・縦持ち0・上限100ms、長さ不変',
  stage.includes('arrivalElapsedMs += (window as any).isPortraitOrientationBlocked?.()')
  && stage.includes('const elapsed = arrivalElapsedMs;')
  && stage.includes('const PAN_MS   = 3600;')
  && stage.includes('const CLEAR_MS = 2200;')
  && stage.includes('(window as any).scheduleHeldTimeout(() => requestAnimationFrame(frame), 300);')
  && !stage.includes('const elapsed = now - t0;\n    const panT  = Math.min(1, elapsed / PAN_MS);\n    const eased = 1 - Math.pow(1 - panT, 3);'));

// 7. 出航(乗船1100・パン2700・暗転600+60・スキップ280ms)が仮想経過+保留タイマー
check('7 出航はdt積算・縦持ち0、長さ・スキップ条件不変',
  stage.includes('boardElapsedMs += boardFrameDtMs;')
  && stage.includes('panElapsedMs += departureFrameDtMs(now, panPrevAt);')
  && stage.includes('const BOARD_MS = 1100;')
  && stage.includes('const PAN_MS  = 2700;')
  && stage.includes('const FADE_MS = 600;')
  && stage.includes('(window as any).scheduleHeldTimeout(finishDeparture, 280);')
  && stage.includes('(window as any).scheduleHeldTimeout(finishDeparture, FADE_MS + 60);')
  && !stage.includes('const elapsed = now - tBoard0;')
  && stage.includes('window.updateCharacterPresentation(islandPlayer, tBoard0 + elapsed);'));

// 8. 村の魚実習の会話待ちが仮想経過(4000ms不変)
{
  let waitMs = 0, lastAt = 0;
  const tick = (nowAt, portrait) => {
    waitMs += portrait ? 0 : Math.min(100, Math.max(0, nowAt - lastAt));
    lastAt = nowAt;
  };
  lastAt = 1000;
  tick(2000, false); // 1秒空きでも100msまで
  check('8 会話待ちはタブ復帰でも100msまでしか進まない', waitMs === 100);
  tick(12000, true); // 縦持ち10秒
  check('8 縦持ち中は会話待ちが進まない', waitMs === 100);
  check('8 実習待ちは仮想経過、4000ms不変',
    village.includes('vtFishPracticeWaitMs += (window as any).isPortraitOrientationBlocked?.()')
    && village.includes('if (vtFishPracticeWaitMs > 4000) vtStartFishPractice();'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
