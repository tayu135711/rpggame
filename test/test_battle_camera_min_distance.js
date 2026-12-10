// test_battle_camera_min_distance.js — 戦闘カメラの近接ガードの確認
// 2026/12/10: 味方の通常攻撃でカメラが敵モデルに寄りすぎ、敵の体で画面が
// 埋まって攻撃が読めないコマがあった(モーション証拠 A-ally-maguro-normal)。
// カメラワーク(寄る→命中→引く)は変えず、注視点までの最小距離と
// モデル表面からの最小距離だけを保証するガードを入れた。その数値と
// 押し戻し処理を実関数で固定する。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const cameraSrc = fs.readFileSync(path.join(root, 'js/battle-camera.ts'), 'utf8');

let pass = 0, fail = 0;
function check(name, ok, detail = '') {
  if (ok) { pass++; console.log('ok - ' + name); }
  else { fail++; console.log('FAIL - ' + name + (detail ? ' ' + detail : '')); }
}

function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let end = start;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i] === '}') { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}
function loadFn(signature) {
  const src = extractFunction(cameraSrc, signature);
  if (!src) return null;
  const stripped = src.replace(/:\s*[A-Za-z<>[\]| ]+(?=[,)])/g, '').replace(/\):\s*[A-Za-z<>[\]| ]+\s*\{/, ') {');
  return eval('(' + stripped.replace(/^function\s+\w+/, 'function') + ')');
}

const cineMinLookDistance = loadFn('function cineMinLookDistance');
const cineEnforceMinLookDistance = loadFn('function cineEnforceMinLookDistance');
check('cineMinLookDistance を抜き出せる', typeof cineMinLookDistance === 'function');
check('cineEnforceMinLookDistance を抜き出せる', typeof cineEnforceMinLookDistance === 'function');

// ---------- 最小距離の決め方 ----------
// いちごスライム級(高さ約1.1・幅約1.0)の着弾: 下限2.0で全身が収まる距離になる
check('着弾: 小さい敵でも下限2.0', cineMinLookDistance('impact', 1.1, 1.0, 2.3) === 2.0,
  `実際: ${cineMinLookDistance('impact', 1.1, 1.0, 2.3)}`);
// 大きい敵(高さ3.6のボス級)は高さに比例して下限が上がる
check('着弾: ボス級は高さ×1.7', Math.abs(cineMinLookDistance('impact', 3.6, 2.0, 6) - 6.12) < 1e-9,
  `実際: ${cineMinLookDistance('impact', 3.6, 2.0, 6)}`);
// 横に広い敵の列は幅で決まる
check('着弾: 横長の列は幅×1.45', Math.abs(cineMinLookDistance('impact', 1.0, 4.0, 6) - 5.8) < 1e-9,
  `実際: ${cineMinLookDistance('impact', 1.0, 4.0, 6)}`);
// 顔アップは寄りが演出なので下限は低め(モデル内部への入り込み防止だけ)
check('顔: 下限0.95', cineMinLookDistance('face', 1.6, 1.6, 1.2) === 0.95,
  `実際: ${cineMinLookDistance('face', 1.6, 1.6, 1.2)}`);
check('顔: 基準距離の0.72倍が下限になる場合', Math.abs(cineMinLookDistance('face', 2.0, 2.0, 2.0) - 1.44) < 1e-9,
  `実際: ${cineMinLookDistance('face', 2.0, 2.0, 2.0)}`);
// 横・列は基準距離の0.85倍を下回らない
check('横: 下限2.2', cineMinLookDistance('side', 1.6, 1.6, 2.0) === 2.2,
  `実際: ${cineMinLookDistance('side', 1.6, 1.6, 2.0)}`);
check('横: 基準距離の0.85倍', Math.abs(cineMinLookDistance('side', 1.6, 1.6, 4.0) - 3.4) < 1e-9,
  `実際: ${cineMinLookDistance('side', 1.6, 1.6, 4.0)}`);
check('列: 下限2.6', cineMinLookDistance('row', 1.6, 1.6, 2.4) === 2.6,
  `実際: ${cineMinLookDistance('row', 1.6, 1.6, 2.4)}`);

// ---------- 押し戻し処理 ----------
{
  const look = { x: 0, y: 0.6, z: -1.2 };
  const pos = { x: 0, y: 0.6, z: -0.2 }; // 注視点まで1.0(近すぎ)
  cineEnforceMinLookDistance(pos, look, 2.0);
  const d = Math.hypot(pos.x - look.x, pos.y - look.y, pos.z - look.z);
  check('近すぎるカメラは下限まで押し戻される', Math.abs(d - 2.0) < 1e-9 && pos.z > look.z, `d=${d} z=${pos.z}`);
}
{
  const look = { x: 1, y: 0.5, z: 0 };
  const pos = { x: 1, y: 0.5, z: 3.0 }; // 十分遠い
  cineEnforceMinLookDistance(pos, look, 2.0);
  check('十分遠いカメラは動かさない(構図不変)', pos.z === 3.0 && pos.x === 1);
}
{
  const look = { x: 0, y: 0, z: 0 };
  const pos = { x: 0.3, y: 0.4, z: 0 }; // 斜め方向に0.5
  cineEnforceMinLookDistance(pos, look, 2.0);
  const d = Math.hypot(pos.x, pos.y, pos.z);
  check('斜め方向でも視線方向へ押し戻される', Math.abs(d - 2.0) < 1e-9 && Math.abs(pos.x / pos.y - 0.75) < 1e-9, `d=${d}`);
}
{
  const look = { x: 0, y: 0, z: 0 };
  const pos = { x: 0, y: 0, z: 0 }; // 注視点と同位置(退化ケース)
  cineEnforceMinLookDistance(pos, look, 2.0);
  check('注視点と同位置でも前に押し出される', pos.z === 2.0);
}
{
  const look = { x: 0, y: 0, z: 0 };
  const pos = { x: 0, y: 0, z: 0.5 };
  cineEnforceMinLookDistance(pos, look, 0); // 下限なし
  check('下限0のときは何もしない', pos.z === 0.5);
}

// ---------- 数値再現: いちごスライムへの通常攻撃(証拠Aの構図) ----------
// 配置: 味方の列 z=-0.1(ALLY_BATTLE_Z)、敵 z=-2.2。敵の高さ1.25・幅1.05・奥行き1.0。
// 旧: dist = max(0.9, min(2.3, (-0.1-0.55) - (-1.7))) = 1.05 → 終点の注視点距離1.36、
//     敵が画面の高さの約9割を占める(体で埋まる)。
// 新: dist下限1.5 + 注視点距離の下限2.13 → 敵は約6割に収まる。
{
  const h = 1.25, w = 1.05, depth = 1.0, homeZ = -0.1, enemyZ = -2.2;
  const boxMaxZ = enemyZ + depth / 2;
  const baseDist = Math.max(2.3, h * 1.8, w * 1.6);
  const oldDist = Math.max(0.9, Math.min(baseDist, (homeZ - 0.55) - boxMaxZ));
  const oldLook = oldDist * 0.82 + depth / 2;
  const oldFov = Math.min(58, Math.max(36, (2 * Math.atan((h * 0.72) / oldDist)) * 180 / Math.PI)) - 5;
  const oldCover = (2 * Math.atan((h / 2) / oldLook) * 180 / Math.PI) / oldFov;
  check('旧構図では敵が画面の8割以上を占める(再現)', oldCover >= 0.8, `cover=${oldCover.toFixed(2)} look=${oldLook.toFixed(2)}`);
  const newDist = Math.max(1.5, Math.min(baseDist, (homeZ - 0.55) - boxMaxZ));
  const minLook = cineMinLookDistance('impact', h, w, newDist);
  const newLook = Math.max(newDist * 0.82 + depth / 2, minLook);
  const newFov = Math.min(58, Math.max(36, (2 * Math.atan((h * 0.72) / newDist)) * 180 / Math.PI)) - 5;
  const newCover = (2 * Math.atan((h / 2) / newLook) * 180 / Math.PI) / newFov;
  check('新構図では敵が画面の7割以下に収まる', newCover <= 0.7, `cover=${newCover.toFixed(2)} look=${newLook.toFixed(2)}`);
  check('新構図でも寄りの近さは保たれる(注視点距離2.5以下)', newLook <= 2.5, `look=${newLook.toFixed(2)}`);
}

// ---------- 配線の確認 ----------
// 着弾の距離の下限が0.9から1.5へ上がっている
check('着弾の距離下限は1.5', cameraSrc.includes('dist = Math.max(1.5, Math.min(dist, (homeZ - 0.55) - box.max.z))'));
// 押し出しの余白の下限が0.30になっている(表面すれすれで画面が埋まるのを防ぐ)
check('押し出し余白の下限は0.30', cameraSrc.includes('const avoidMargin = 0.30 + 0.25 * (1 - b)'));
// 全カットで minLookDist が設定され、毎フレームの姿勢計算で保証される
check('全カットで最小距離を設定する', (cameraSrc.match(/minLookDist = cineMinLookDistance/g) || []).length === 4,
  `実際: ${(cameraSrc.match(/minLookDist = cineMinLookDistance/g) || []).length}`);
check('姿勢計算で最小距離を保証する', cameraSrc.includes('cineEnforceMinLookDistance(cinePos, cineLook, s.minLookDist || 0)'));

console.log(`\n結果: ${pass} passed / ${fail} failed`);
process.exit(fail ? 1 : 0);
