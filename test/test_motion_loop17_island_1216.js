// test_motion_loop17_island_1216.js — モーション点検ループ17 島系統(2026/12/16)の回帰固定
// 縦持ちゲート・タブ非表示の裏で消費されていた島演出の残りを、保留タイマー・
// 開始時刻ずらし・監視条件への縦持ち追加へ寄せた修正を数値モデルと文字列で固定する。
// 演出長(240/320/500/2200/2600ms)・数値・判定・カメラは不変。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}

const modal = read('js/modal-manager.ts');
const village = read('js/village-town.ts');
const dex = read('js/island-dex.ts');
const fishing = read('js/island-fishing.ts');
const stage = read('js/island-stage.ts');
const stomach = read('js/stomach.ts');

// 0. 開始時刻ずらしモデル: 縦持ち10秒を挟んでも経過は見えている分だけ
{
  let shownAt = 1000, lastAt = 1000;
  const tick = (now, held) => {
    const heldMs = held && lastAt ? Math.max(0, now - lastAt) : 0;
    shownAt += heldMs;
    lastAt = now;
    return now - shownAt;
  };
  check('0 表示500msで経過500ms', tick(1500, false) === 500);
  check('0 縦持ち10秒では経過が進まない', tick(11500, true) === 500);
  check('0 横に戻って2100msで最低表示2600msに届く', tick(13600, false) === 2600);
  // 保留タイマーモデル: 残りは保留中減らない
  let remaining = 240, last = 0;
  const heldTick = (now, held) => { if (!held) remaining -= now - last; last = now; };
  heldTick(100, false);
  heldTick(10100, true); // 縦持ち10秒
  check('0 村の暗転は縦持ち10秒後も残り140ms', remaining === 140);
  heldTick(10240, false);
  check('0 見えている合計240msで発火する(長さ不変)', remaining === 0);
}

// 1. ロード画面: 最低表示・進捗・片付けが保留中進まない(2600/320ms不変)
check('1 ロード画面は保留中に開始時刻をずらし、待ちは保留タイマー経由',
  modal.includes('function transitionHeldNow(): boolean {')
  && modal.includes('transitionLoadingShownAt += heldMs;')
  && modal.includes('if (transitionHideStartedAt) transitionHideStartedAt += heldMs;')
  && modal.includes('const dt = heldMs > 0 ? 0 : Math.min(100, Math.max(1, now - transitionProgressLastAt));')
  && modal.includes('transitionHideTimer = scheduleTransitionHeldTimeout(() => {')
  && modal.includes('const cleanupTimer = scheduleTransitionHeldTimeout(() => {')
  && modal.includes('}, 320);')
  && modal.includes('battle: 2600,')
  && !modal.includes('transitionHideTimer = window.setTimeout'));

// 2. 村の出入り暗転が保留タイマー(240ms不変)
check('2 村の暗転移動は保留タイマー経由、240ms不変',
  village.includes('(window as any).scheduleHeldTimeout(go, 240)')
  && village.includes('else setTimeout(go, 240);')
  && !village.includes('  }, 240);\n}'));

// 3. 図鑑まわりの案内監視が縦持ちで待つ(700/900ms不変)
check('3 メニュー解放案内・全図鑑お祝い・ボックス案内は縦持ちで進まない',
  (dex.match(/isPortraitOrientationBlocked\?\.\(\)/g) || []).length >= 3
  && dex.includes('islandMenuUnlockTutorialTimer = setTimeout(waitForQuiet, 700);')
  && dex.includes('dexCompleteCelebrationTimer = setTimeout(waitForQuiet, 700);')
  && dex.includes('islandMenuUnlockTutorialTimer = setTimeout(waitForQuiet, 900);'));

// 4. 竿プレゼント追いつき会話が縦持ちで待つ(500/900ms不変)
check('4 竿プレゼント会話は縦持ちで割り込まない',
  fishing.includes('(window as any).isPortraitOrientationBlocked?.()')
  && fishing.includes('takeoRodGiftWatchId = setTimeout(tick, 500);')
  && fishing.includes('takeoRodGiftWatchId = setTimeout(tick, 900);'));

// 5. 島の案内監視3件+ポストクレジット余韻が縦持ちで待つ(500/900/2200ms不変)
check('5 出迎え・店紹介・イベント解放通知は縦持ちで待つ',
  (stage.match(/isPortraitOrientationBlocked\?\.\(\)/g) || []).length >= 3
  && stage.includes('sakuraWelcomeWatchId = setTimeout(tickSakuraWelcome, 500);')
  && stage.includes('shopRevealWatchId = setTimeout(tick, 500);')
  && stage.includes('eventUnlockNoticeWatchId = setTimeout(tick, 500);'));
check('5 ポストクレジットの余韻2200msは保留タイマー経由',
  stage.includes('scheduleIslandFxHeldTimeout(() => runIfOnIsland(runStage9PostCredits), 2200);')
  && !stage.includes('setTimeout(() => runIfOnIsland(runStage9PostCredits), 2200)'));

// 6. 食中毒の画面揺れが保留タイマーで消える(500ms・振幅不変)
check('6 食中毒の揺れは保留タイマーで500ms、振幅不変',
  stomach.includes('foodPoisonShakeTimer = scheduleStomachHeldTimeout(() => {')
  && stomach.includes('}, 500);')
  && stomach.includes('if (!foodPoisonShakeActive) return { dx, dz };')
  && stomach.includes('if (!foodPoisonShakeActive) return { x: 0, y: 0 };')
  && stomach.includes('const jitter = 0.6;')
  // 2026/12/16 追随(期限モーション): 振幅の基準0.35は不変で、「画面のゆれ」設定の倍率が掛かる形になった。
  && stomach.includes('const t = 0.35 * shakeScale;')
  && !stomach.includes('foodPoisonShakeUntil'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
