// test_boss_dialogue_view_1217.js — ボス会話の視点切り替え (2026/12/17)
// - ボス発話: 主人公の真後ろ / プレイヤー発話・返事選択中: ボスの少し上後方
// - 地の文は直前の視点を保ち、その他の話者(タケオ等)はボス側構図
// - 切り替えは横へ膨らむ弧で回り込み、体の真上を通らない。両端は構図に一致
// - 画面のゆれ設定 / reduced-motion で切り替えが短く静かになる
// - 両視点とも壁フェード対象にし、門そのものは背景として薄くしない
// - 戦闘中の主人公の返事でもカメラが主人公へ寄る
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}

const bossShotFn = loadActualFunction('js/main.ts', 'computeBossDialogueShot', {
  FIELD_CAMERA_BASE_FOV: 45,
}).invoke;
const playerShotFn = loadActualFunction('js/main.ts', 'computeBossDialoguePlayerShot', {}).invoke;
const viewTarget = loadActualFunction('js/main.ts', 'bossDialogueViewTarget', {}).invoke;
const viewDuration = loadActualFunction('js/main.ts', 'bossDialogueViewDurationMs', {}).invoke;
const viewShotAt = loadActualFunction('js/main.ts', 'bossDialogueViewShotAt', {}).invoke;

// 通常の門: ボスは北(門の手前)、主人公は南
const opts = {
  bossX: 0, bossZ: -1.65, playerX: 0, playerZ: 1.35,
  bossHeight: 3.6, bossSpan: 3.0, aspect: 1280 / 720, sideSign: 1,
};
const bossShot = bossShotFn(opts);
const playerShot = playerShotFn(opts);

check('ボス発話は主人公の肩越しからボスを見る(背中で塞がない)',
  bossShot.camZ > opts.playerZ && Math.abs(bossShot.camX) > 0.9
    && Math.abs(bossShot.lookX - opts.bossX) < 0.3
    && Math.abs(bossShot.lookZ - opts.bossZ) < 0.3,
  `cam=(${bossShot.camX.toFixed(2)},${bossShot.camZ.toFixed(2)})`);
// カメラ→主人公 と カメラ→ボス の角度が開き、背中がボス中心を塞がない
{
  const v1 = [opts.playerX - bossShot.camX, opts.playerZ - bossShot.camZ];
  const v2 = [opts.bossX - bossShot.camX, opts.bossZ - bossShot.camZ];
  const cos = (v1[0]*v2[0]+v1[1]*v2[1]) /
    (Math.hypot(...v1) * Math.hypot(...v2));
  const angleDeg = Math.acos(Math.max(-1, Math.min(1, cos))) * 180 / Math.PI;
  check('肩越し角度で主人公とボス中心が分かれる', angleDeg > 7.5,
    `angle=${angleDeg.toFixed(1)}deg`);
  const small = bossShotFn({ ...opts, bossHeight: 2.2, bossSpan: 1.2 });
  check('小さいボスでも肩越しの横ずらしを保つ', Math.abs(small.camX) > 0.85,
    `camX=${small.camX.toFixed(2)}`);
}
check('プレイヤー発話はボスの後方(門の向こうへ出ない)・少し上から主人公を見る',
  playerShot.camZ < opts.bossZ && playerShot.camZ > opts.bossZ - 1.65
    && playerShot.camY > bossShot.lookY + 1.2
    && Math.abs(playerShot.lookX - opts.playerX) < 0.4
    && playerShot.lookZ > opts.bossZ,
  `cam=(${playerShot.camX.toFixed(2)},${playerShot.camY.toFixed(2)},${playerShot.camZ.toFixed(2)})`);
check('プレイヤー発話のカメラはボスの体にめり込まない(横へずらす)',
  Math.hypot(playerShot.camX - opts.bossX, playerShot.camZ - opts.bossZ) > opts.bossSpan * 0.72,
  `dist=${Math.hypot(playerShot.camX - opts.bossX, playerShot.camZ - opts.bossZ).toFixed(2)}`);

// 巨大ボス(スマホ横持ち)でも門の向こうへ出ず、高すぎない
const giant = playerShotFn({
  bossX: 0, bossZ: -1.65, playerX: 0, playerZ: 1.85,
  bossHeight: 4.3, bossSpan: 5.5, aspect: 740 / 360, sideSign: 1,
});
check('巨大ボスでもカメラは門の手前・高さ上限内',
  giant.camZ > -1.65 - 1.8 && giant.camY <= 5.4 && Math.abs(giant.camX) > 1.5,
  `cam=(${giant.camX.toFixed(2)},${giant.camY.toFixed(2)},${giant.camZ.toFixed(2)})`);

// 離れた二人(衛兵会話)は少し寄せて主人公が小さくなりすぎない
const guard = playerShotFn({
  bossX: 0, bossZ: -7, playerX: 0, playerZ: 7,
  bossHeight: 3.1, bossSpan: 3.5, aspect: 1280 / 720, sideSign: 1,
});
check('衛兵会話のプレイヤー視点も成立する',
  guard.camZ < -7 && guard.distance < 17,
  `camZ=${guard.camZ.toFixed(2)} dist=${guard.distance.toFixed(2)}`);

check('話者→視点(ボス/主人公/選択中/地の文/タケオ)',
  viewTarget('バースデーケーキ王', false, 'player') === 'boss'
    && viewTarget('あなた', false, 'boss') === 'player'
    && viewTarget('主人公', false, 'boss') === 'player'
    && viewTarget('バースデーケーキ王', true, 'boss') === 'player'
    && viewTarget('', false, 'player') === 'player'
    && viewTarget('', false, 'boss') === 'boss'
    && viewTarget('タケオ', false, 'player') === 'boss');

check('ゆれ設定/reduced-motionで切り替えが短くなる',
  viewDuration(1, false) === 680
    && viewDuration(0.5, false) === 380
    && viewDuration(0, false) === 140
    && viewDuration(1, true) === 140);

const at0 = viewShotAt(bossShot, playerShot, 0, 1);
const at1 = viewShotAt(bossShot, playerShot, 1, 1);
const mid = viewShotAt(bossShot, playerShot, 0.5, 1);
const midQuiet = viewShotAt(bossShot, playerShot, 0.5, 0);
check('弧の両端は両構図に一致する',
  Math.abs(at0.camX - bossShot.camX) < 1e-9 && Math.abs(at0.camZ - bossShot.camZ) < 1e-9
    && Math.abs(at1.camX - playerShot.camX) < 1e-9 && Math.abs(at1.camZ - playerShot.camZ) < 1e-9
    && Math.abs(at1.lookZ - playerShot.lookZ) < 1e-9);
check('弧の途中は横へ膨らんで二人の体を通らない',
  Math.abs(mid.camX) > 1.2
    && Math.hypot(mid.camX - opts.bossX, mid.camZ - opts.bossZ) > 1.2
    && Math.hypot(mid.camX - opts.playerX, mid.camZ - opts.playerZ) > 1.2,
  `mid=(${mid.camX.toFixed(2)},${mid.camZ.toFixed(2)})`);
check('ゆれOFFでも最小限の膨らみは残る(静かだが体を通らない)',
  Math.abs(midQuiet.camX) > 0.4 && Math.abs(midQuiet.camX) < Math.abs(mid.camX),
  `midQuiet.x=${midQuiet.camX.toFixed(2)}`);

{
  const narrow = playerShotFn({ ...opts, bossSpan: 5.6, aspect: 1280 / 720 });
  const wideAspect = playerShotFn({ ...opts, bossSpan: 5.6, aspect: 740 / 360 });
  check('主人公発話構図は画面比で引き量が変わる(狭いPCほど引く)',
    Math.abs(narrow.camX) > Math.abs(wideAspect.camX),
    `narrow=${narrow.camX.toFixed(2)} wide=${wideAspect.camX.toFixed(2)}`);
  const d189 = bossShotFn({ ...opts, aspect: 1.89 }).distance;
  const d191 = bossShotFn({ ...opts, aspect: 1.91 }).distance;
  check('ボス発話の距離は画面比で段差なく連続する',
    Math.abs(d191 - d189) / d189 < 0.03, `d189=${d189.toFixed(2)} d191=${d191.toFixed(2)}`);
}
const main = read('js/main.ts');
check('会話カメラ寸法は実測寸法をbind pose箱より優先する',
  main.includes('enemy.mesh.userData.measuredSize')
    && main.includes('measured.height * meshScale'));
const battleUi = read('js/battle-ui.ts');
check('両視点の壁フェードを行い、同じ壁を二重に差し替えない',
  main.includes('fadeBossDialogueWalls(st, playerShot)')
    && main.includes('st.fadedWallObjs.includes(obj)'));
check('門そのものは背景として薄くしない(従来どおり)',
  main.includes('ボスの門は背景の主役なので薄くしない'));
check('視点切り替えはゆれ設定とreduced-motionに連動する',
  main.includes('bossDialogueViewDurationMs(shakeScale, reduced)')
    && main.includes("matchMedia('(prefers-reduced-motion: reduce)')"));
check('縦持ち・非表示で止まった分だけ切り替え時刻も繰り延べる',
  main.includes('if (st.viewStartedAt) st.viewStartedAt += frozenMs;'));
check('戦闘中の主人公の返事でカメラが主人公へ寄る',
  battleUi.includes("speaker === 'あなた'") && battleUi.includes('fighters[0]'));
check('舞台セット(光輪・絨毯等)は足していない',
  !main.includes('boss-dialogue-vignette') && main.includes('舞台セットは置かない'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
