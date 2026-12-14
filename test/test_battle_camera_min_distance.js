// test_battle_camera_min_distance.js — 戦闘カメラの近接ガードの確認
// 2026/12/10: 味方の通常攻撃でカメラが敵モデルに寄りすぎ、敵の体で画面が
// 埋まって攻撃が読めないコマがあった(モーション証拠 A-ally-maguro-normal)。
// カメラワーク(寄る→命中→引く)は変えず、注視点までの最小距離と
// モデル表面からの最小距離だけを保証するガードを入れた。その数値と
// 押し戻し処理を実関数で固定する。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const cameraSrc = fs.readFileSync(path.join(root, 'js/battle-camera.ts'), 'utf8').replace(/\r\n/g, '\n');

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

// ---------- 数値再現: 大きい敵への着弾(味方の列より前に置く制約つき) ----------
// test_cine_shots の構図: 味方の元の位置 baseZ=0.3、敵 z=-2.5・高さ1.8・幅1.4・奥行き1.4。
// カメラは味方の列より前(z <= 0.3-0.55=-0.25)に置く制約がある。
// 旧: dist=1.55、終点の注視点距離2.01、画角53° → 敵が画面の高さの約9割を占める。
// 新: 列を越えない範囲で注視点距離を2.30まで押し戻し、足りない分は画角を
//     広げる(61.5°) → 敵は約7割に収まり、カメラは列より前に残る。
{
  const h = 1.8, w = 1.4, depth = 1.4, homeZ = 0.3, enemyZ = -2.5;
  const boxMaxZ = enemyZ + depth / 2;
  const limitZ = homeZ - 0.55;
  const baseDist = Math.max(2.3, h * 1.8, w * 1.6);
  const dist = Math.max(0.9, Math.min(baseDist, limitZ - boxMaxZ));
  // 終点(toPos)と注視点(fromLook)。横ずらし0.14・低めの高さは代表値
  const look = { x: 0, y: h * 0.55, z: enemyZ };
  const toPos = { x: 0.14, y: h * 0.55 - 0.22 * h, z: boxMaxZ + dist * 0.82 };
  const toDist = Math.hypot(toPos.x - look.x, toPos.y - look.y, toPos.z - look.z);
  const oldFov = Math.min(58, Math.max(36, (2 * Math.atan((h * 0.72) / dist)) * 180 / Math.PI)) - 5;
  const oldCover = (2 * Math.atan((h / 2) / toDist) * 180 / Math.PI) / oldFov;
  check('旧構図では敵が画面の8割以上を占める(再現)', oldCover >= 0.8, `cover=${oldCover.toFixed(2)} look=${toDist.toFixed(2)}`);
  const desired = cineMinLookDistance('impact', h, w, dist);
  const cap = toDist * Math.max(0, (limitZ - look.z) / (toPos.z - look.z));
  const minLook = Math.min(desired, cap);
  const effDist = Math.max(toDist, minLook);
  const newFov = Math.min(88, Math.max(36, (2 * Math.atan((h * 0.84) / effDist)) * 180 / Math.PI)) - 5;
  const newCover = (2 * Math.atan((h / 2) / effDist) * 180 / Math.PI) / newFov;
  check('新構図では敵が画面の7割半以下に収まる', newCover <= 0.75, `cover=${newCover.toFixed(2)} look=${effDist.toFixed(2)} fov=${newFov.toFixed(1)}`);
  check('押し戻してもカメラは味方の列より前に残る', look.z + (toPos.z - look.z) * (effDist / toDist) <= limitZ + 1e-9,
    `z=${(look.z + (toPos.z - look.z) * (effDist / toDist)).toFixed(2)} limit=${limitZ}`);
  check('新構図でも寄りの近さは保たれる(注視点距離2.5以下)', effDist <= 2.5, `look=${effDist.toFixed(2)}`);
}

// ---------- 数値再現: 巨大ボスの顔アップ(おにぎりロード戦の実機動画) ----------
// 2026/12/11: 常時武器を含む箱は 高さ4.53・前面z=1.53(ボス位置z=-2.9、前面までの
// 距離 frontOffset=4.43)。旧: dist=高さ×1.35×0.9=5.50、終点z=-2.9+5.50×0.78=1.39 で
// 箱の中に入り、押し出しで武器先端の0.3手前に張り付いた。溜めの拡大1.2倍で
// 前面はz=2.42まで迫る。新: 終点が前面+clearanceで止まる距離まで dist を上げる。
{
  const h = 4.53, cz = -2.9, boxFrontZ = 1.53;
  const frontOffset = boxFrontZ - cz;
  const oldDist = Math.max(1.0, h * 1.35) * 0.9;
  const oldToZ = cz + oldDist * 0.78;
  check('旧構図では顔アップの終点が箱の中に入る(再現)', oldToZ < boxFrontZ,
    `toZ=${oldToZ.toFixed(2)} front=${boxFrontZ}`);
  const clearance = Math.max(0.6, frontOffset * 0.25);
  const newDist = Math.max(oldDist, (frontOffset + clearance) / 0.78);
  const newToZ = cz + newDist * 0.78;
  check('新構図では終点が箱の前面より手前で止まる', newToZ >= boxFrontZ + clearance - 1e-9,
    `toZ=${newToZ.toFixed(2)} front=${boxFrontZ} clearance=${clearance.toFixed(2)}`);
  const chargedFrontZ = cz + frontOffset * 1.2; // 溜めの拡大1.2倍
  check('溜めの拡大後も終点は箱の前面より手前にある', newToZ > chargedFrontZ,
    `toZ=${newToZ.toFixed(2)} chargedFront=${chargedFrontZ.toFixed(2)}`);
  check('顔アップの最小距離も新しい基準距離に連動する',
    Math.abs(cineMinLookDistance('face', h, h, newDist) - newDist * 0.72) < 1e-9,
    `実際: ${cineMinLookDistance('face', h, h, newDist)}`);
  // 通常サイズの敵では従来の距離が勝ち、構図は変わらない
  const smallFront = 0.8, smallOld = Math.max(1.0, 1.6 * 1.35) * 0.9;
  const smallNew = Math.max(smallOld, (smallFront + Math.max(0.6, smallFront * 0.25)) / 0.78);
  check('通常サイズの敵では顔アップの距離は変わらない', smallNew === smallOld,
    `old=${smallOld.toFixed(2)} new=${smallNew.toFixed(2)}`);
}

// ---------- 押し出し: 底面へは出さない ----------
const cinePushCameraOutOfBoxes = loadFn('function cinePushCameraOutOfBoxes');
check('cinePushCameraOutOfBoxes を抜き出せる', typeof cinePushCameraOutOfBoxes === 'function');
{
  const mkBox = (min, max) => ({
    min, max,
    containsPoint(p) { return p.x >= min.x && p.x <= max.x && p.y >= min.y && p.y <= max.y && p.z >= min.z && p.z <= max.z; },
  });
  // 巨大ボスの箱(余白込み)。カメラが低い位置で箱の中にある(底が最も近い)
  const box = mkBox({ x: -5.23, y: -0.42, z: -7.18 }, { x: 3.78, y: 4.71, z: 1.83 });
  const pos = { x: 0, y: 0.4, z: 0.2 }; // 底まで0.82、前面まで1.63、上面まで4.31
  cinePushCameraOutOfBoxes(pos, [box]);
  check('底が最も近くても地面より下へは出されない', pos.y >= 0.25 && !box.containsPoint(pos),
    `y=${pos.y} z=${pos.z}`);
  check('底の代わりに前面へ押し出される', Math.abs(pos.z - (box.max.z + 0.02)) < 1e-9, `z=${pos.z}`);
  // 上面が最も近いときは上面へ出る(従来どおり)
  const pos2 = { x: 0, y: 4.5, z: -2.0 };
  cinePushCameraOutOfBoxes(pos2, [box]);
  check('上面が最も近いときは上面へ押し出される', Math.abs(pos2.y - (box.max.y + 0.02)) < 1e-9, `y=${pos2.y}`);
  // 箱の外にあるカメラは動かさない
  const pos3 = { x: 0, y: 2.0, z: 5.0 };
  cinePushCameraOutOfBoxes(pos3, [box]);
  check('箱の外のカメラは動かさない', pos3.z === 5.0 && pos3.y === 2.0);
}

// ---------- 配線の確認 ----------
// 着弾は味方の列より前に置く制約を守り、距離の下限は列を越えない範囲で決まる
check('着弾は味方の列より前の制約を守る', cameraSrc.includes('limitZ = homeZ - 0.55') && cameraSrc.includes('minLookDist = Math.min(minLookDist, cap)'));
// 押し出しの余白: 映す相手・本人は下限0.30(表面すれすれで画面が埋まるのを防ぐ)、
// それ以外のモデルは移行後0.02に戻る(避けた構図を後から動かさない)
check('押し出し余白の下限は0.30', cameraSrc.includes('const modelMargin = 0.30 + 0.25 * (1 - b)') && cameraSrc.includes('const blendMargin = 0.02 + 0.33 * (1 - b)'));
// 全カットで minLookDist が設定され、毎フレームの姿勢計算で保証される
check('全カットで最小距離を設定する', (cameraSrc.match(/minLookDist = cineMinLookDistance/g) || []).length === 4,
  `実際: ${(cameraSrc.match(/minLookDist = cineMinLookDistance/g) || []).length}`);
check('姿勢計算で最小距離を保証する', cameraSrc.includes('cineEnforceMinLookDistance(cinePos, cineLook, s.minLookDist || 0)'));
// 顔アップは箱の前面までの距離で下限を上げ、地面より下へは出さない
check('顔アップの距離は箱の前面で下限を上げる', cameraSrc.includes('const frontOffset = facing === 1 ? (box.max.z - cz) : (cz - box.min.z)') && cameraSrc.includes('dist = Math.max(dist, (frontOffset + clearance) / 0.78)'));
check('カメラは地面より下へ出ない', cameraSrc.includes('if (cinePos.y < 0.25) cinePos.y = 0.25;'));

console.log(`\n結果: ${pass} passed / ${fail} failed`);
process.exit(fail ? 1 : 0);
