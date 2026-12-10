/**
 * test/test_cutin_overlap_camera.js — 実機動画の演出重なり2件の修正 (2026/12/09)
 *
 * 1. とくぎ選択ダイアログがボス必殺技カットインの冒頭に残って重なる。
 *    カットインのCSSアニメーションは実時間(2秒)で進むが、戦闘の待ちは倍速設定で
 *    短くなるため、倍速ではカットインが次のラウンドのコマンド選択まで残りうる。
 *    直し方: 表示時間を倍速に合わせて縮め、終わったらJSでクラスを外す。
 *    あわせてカットイン開始時にコマンド系パネルを閉じ、コマンド選択に戻る
 *    startRound でもカットインを消す。
 *
 * 2. 主人公のとくぎカットイン中、カメラがモデル内部に入ったような画が一瞬出る。
 *    カットの始点・終点は隠れ回避で置き直せるが、いまのカメラ位置からショットへ
 *    移る途中(blend)の直線経路は未検査で、前のカットの位置によっては主人公の
 *    体を通り抜けていた。
 *    直し方: 移行中は少し持ち上げ、カメラがモデルの箱の中に入ったら外へ押し出す。
 *
 * 実行方法: node test/test_cutin_overlap_camera.js
 */
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
const sceneSrc = read('js/battle-scene.ts');
const uiSrc = read('js/battle-ui.ts');
const cameraSrc = read('js/battle-camera.ts');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// ---------- 1. カットインとパネルの重なり ----------
{
  const start = sceneSrc.indexOf('function triggerSkillCutIn(');
  const end = sceneSrc.indexOf('window.battleCanvas = battleCanvas;', start);
  const body = sceneSrc.slice(start, end);
  check('カットイン開始時にとくぎパネルを閉じる',
    body.includes("document.getElementById('skill-panel')") && body.includes("skillPanelEl.style.display = 'none'"));
  check('カットイン開始時にアイテムパネルを閉じる',
    body.includes("document.getElementById('item-panel')") && body.includes("itemPanelEl.style.display = 'none'"));
  check('カットインの表示時間を倍速で割る',
    body.includes('(big ? 2000 : 1050)') && body.includes('window.battleTimeScale'));
  check('カットインのアニメーション長も倍速に合わせる',
    body.includes('skillCutinEl.style.animationDuration = cutinDurCss')
    && body.includes("document.getElementById('skill-cutin-bar')")
    && body.includes("document.getElementById('skill-cutin-name')"));
  check('カットイン終了時にクラスを外す予約がある',
    body.includes("skillCutinEl.classList.remove('show', 'big', 'boss', 'phase2')")
    && body.includes('window.setBattleTimeout'));
  check('次のカットインが出ていたら古い終了予約で消さない',
    body.includes('cutinSeq !== skillCutinSeq'));
}
{
  const start = uiSrc.indexOf('function startRound(): void {');
  const body = uiSrc.slice(start, start + 2600);
  check('startRound でカットインを消す',
    body.includes("document.getElementById('skill-cutin')")
    && body.includes("classList.remove('show', 'big', 'boss', 'phase2')"));
}

// ---------- 2. カメラがモデルの中を通らない ----------
const pushOut = loadActualFunction('js/battle-camera.ts', 'cinePushCameraOutOfBoxes').invoke;
function box(minX, minY, minZ, maxX, maxY, maxZ) {
  return {
    min: { x: minX, y: minY, z: minZ },
    max: { x: maxX, y: maxY, z: maxZ },
    containsPoint(p) {
      return p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY && p.z >= minZ && p.z <= maxZ;
    },
  };
}
{
  const b = box(-0.5, 0, -0.5, 0.5, 1.6, 0.5);
  const inside = { x: 0.1, y: 1.2, z: 0.42 }; // 前面に近い内側
  pushOut(inside, [b]);
  check('箱の中のカメラは外へ押し出される', !b.containsPoint(inside), JSON.stringify(inside));
  check('押し出しは近い面(前面)から出る', inside.z > 0.5 && Math.abs(inside.x - 0.1) < 1e-9, JSON.stringify(inside));

  const outside = { x: 2, y: 1, z: 2 };
  pushOut(outside, [b]);
  check('箱の外のカメラは動かない', outside.x === 2 && outside.y === 1 && outside.z === 2, JSON.stringify(outside));

  const nearTop = { x: 0, y: 1.55, z: 0 };
  pushOut(nearTop, [b]);
  check('頭の近くでは上へ押し出される', nearTop.y > 1.6, JSON.stringify(nearTop));

  const two = { x: 0, y: 0.8, z: 0 };
  pushOut(two, [box(-0.5, 0, -0.5, 0.5, 1.6, 0.5), box(-0.6, 0, -0.6, 0.6, 1.7, 0.6)]);
  check('重なった箱でも外まで出る', two.x < -0.6 || two.x > 0.6 || two.z < -0.6 || two.z > 0.6 || two.y > 1.7, JSON.stringify(two));
}
check('CineShot に avoidBoxes / avoidModels がある',
  cameraSrc.includes('avoidBoxes?: any[];') && cameraSrc.includes('avoidModels?: any[];'));
check('cineCut が avoidBoxes / avoidModels を入れる',
  cameraSrc.includes('avoidBoxes: cineCollectAvoidBoxes(excludes.filter(Boolean))')
  && cameraSrc.includes('avoidModels: excludes.filter(Boolean)'));
{
  const poseStart = cameraSrc.indexOf('function cineComputePose(');
  const pose = cameraSrc.slice(poseStart, cameraSrc.indexOf('function cineCut(', poseStart));
  check('移行中はカメラを持ち上げる', pose.includes('Math.sin(Math.PI * b)') && pose.includes('cinePos.y +='));
  check('姿勢計算で箱の外へ押し出す', pose.includes('cinePushCameraOutOfBoxes(cinePos, boxes)'));
  check('動く対象の箱は毎フレーム測り直す', pose.includes('cineAvoidBoxFor(m, modelMargin)'));
  check('箱を広げる量は移行中だけ大きく、終点の構図は動かさない',
    pose.includes('const blendMargin = 0.02 + 0.33 * (1 - b);')
    && pose.includes('const modelMargin = 0.30 + 0.25 * (1 - b);'));
  const followIdx = pose.indexOf('const follow = cineFollowOffset(s);');
  const pushIdx = pose.indexOf('cinePushCameraOutOfBoxes(cinePos, boxes)');
  check('押し出しは追従の後に行う', followIdx >= 0 && pushIdx > followIdx);
}

console.log(failed === 0 ? '\n結果: 全て合格' : `\n結果: ${failed}件 不合格`);
process.exit(failed === 0 ? 0 : 1);
