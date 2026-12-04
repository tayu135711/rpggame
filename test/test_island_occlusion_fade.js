/**
 * test/test_island_occlusion_fade.js — 島の遮蔽フェード (2026/12/04 追加)
 * 症状: 島のカメラはプレイヤーの南・上方から見下ろすため、プレイヤーの
 *   手前(南側)に街灯・ヤシの木・背の高いデコレがあると、プレイヤーが
 *   隠れて見えなくなることがあった。
 * 直し方: カメラ→プレイヤーの視線を遮っている間だけ、その小道具を
 *   半透明(不透明度0.35)にする。判定は island-scene.ts の純粋関数
 *   islandOccluderBlocksView(視線と「縦軸の円柱」の最接近距離)で行い、
 *   フェード量は islandOcclusionStepLevel で滑らかに寄せる。
 *   マテリアルは対象オブジェクトごとに複製してから触るため、共有
 *   マテリアル経由で他の物まで透ける事故は起きない。
 * 実行方法: node test/test_island_occlusion_fade.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
const sceneSrc = read('js/island-scene.ts');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// ---------- 1. islandOccluderBlocksView の幾何判定(実物を抜き出して動かす) ----------
// 島の通常カメラ: プレイヤー(0,0,0)、視線の終点は胸〜頭の高さ(0, 0.85, 0)、
// カメラはプレイヤーの南・上方 (0, 3.2, 7.2)。
const blocks = loadActualFunction('js/island-scene.ts', 'islandOccluderBlocksView').invoke;
const CAM = [0, 3.2, 7.2], TGT = [0, 0.85, 0];
const hit = (x, y, z, r, h) => blocks(...CAM, ...TGT, x, y, z, r, h);

check('判定: 街灯が視線の真ん中にあると遮る', hit(0, 0, 3.6, 0.30, 1.97) === true);
check('判定: 街灯が視線の横(1.5m)にあると遮らない', hit(1.5, 0, 3.6, 0.30, 1.97) === false);
check('判定: プレイヤーより奥の物は遮らない', hit(0, 0, -2.0, 0.30, 1.97) === false);
check('判定: カメラより手前の物は遮らない', hit(0, 0, 9.0, 0.30, 1.97) === false);
check('判定: 低い物(高さ0.5)は視線が上を通るので遮らない', hit(0, 0, 3.6, 0.30, 0.5) === false);
check('判定: プレイヤーのすぐ手前のヤシの木は遮る', hit(0, 0, 0.5, 0.55, 2.05) === true);
check('判定: プレイヤーの真横のヤシの木は遮らない', hit(0.5, 0, 0, 0.55, 2.05) === false);
check('判定: カメラ際のヤシの木は視線が上を通るので遮らない', hit(0, 0, 6.8, 0.55, 2.05) === false);
check('判定: パラソルが視線の真ん中にあると遮る', hit(0, 0, 3.6, 0.70, 1.77) === true);
check('判定: 細いキャンディケーンは少し横だと遮らない', hit(0.4, 0, 3.6, 0.22, 1.19) === false);
check('判定: 細いキャンディケーンでもプレイヤーの手前で視線の高さにあれば遮る', hit(0, 0, 1.0, 0.22, 1.19) === true);
check('判定: 背の低い物は遠くでは視線の下に沈むので遮らない', hit(0, 0, 3.6, 0.22, 1.19) === false);
{
  // 食事・料理の寄りカメラ (0,1.65,3.35) → 終点 (0,0.92,0) でも判定できる
  const close = blocks(0, 1.65, 3.35, 0, 0.92, 0, 0, 0, 1.6, 0.30, 1.97);
  check('判定: 寄りカメラでも手前の街灯を遮ると判定する', close === true);
  const closeMiss = blocks(0, 1.65, 3.35, 0, 0.92, 0, 1.2, 0, 1.6, 0.30, 1.97);
  check('判定: 寄りカメラで横にある街灯は遮らない', closeMiss === false);
}

// ---------- 2. islandOcclusionStepLevel のフェード進行(実物) ----------
const speedMatch = sceneSrc.match(/ISLAND_OCCLUSION_FADE_SPEED = ([0-9.]+)/);
check('定数: フェード速度が定義されている', !!speedMatch);
const SPEED = speedMatch ? Number(speedMatch[1]) : 5;
const step = loadActualFunction('js/island-scene.ts', 'islandOcclusionStepLevel', { ISLAND_OCCLUSION_FADE_SPEED: SPEED }).invoke;
{
  const dt = 1 / 60;
  check('進行: 遮蔽中はレベルが上がる', Math.abs(step(0, true, dt) - SPEED * dt) < 1e-9, String(step(0, true, dt)));
  check('進行: 1を超えない', step(0.99, true, dt) === 1);
  check('進行: 離れるとレベルが下がる', Math.abs(step(0.5, false, dt) - (0.5 - SPEED * dt)) < 1e-9);
  check('進行: 0を下回らない', step(0.01, false, dt) === 0);
  check('進行: 大きなdtは0.05で頭打ち(カクつき防止)', Math.abs(step(0.5, false, 1.0) - (0.5 - SPEED * 0.05)) < 1e-9);
  check('進行: 0→1 は約0.2秒(速すぎず滑らか)', (() => { let lv = 0, frames = 0; while (lv < 1 && frames < 120) { lv = step(lv, true, dt); frames++; } return frames >= 10 && frames <= 15; })());
}

// ---------- 3. 対象選定(静的チェック) ----------
{
  const profMatch = sceneSrc.match(/ISLAND_OCCLUSION_DECOR_PROFILES[^=]*= \{([\s\S]*?)\};/);
  check('対象表: デコレの対象プロファイルが定義されている', !!profMatch);
  const body = profMatch ? profMatch[1] : '';
  ['lamppost', 'lantern', 'parasol', 'palmtree', 'candycane', 'cupcake', 'trophy'].forEach(key => {
    check(`対象表: ${key} は対象に含まれる`, new RegExp(`\\b${key}:`).test(body));
  });
  // 低い物・建造物・元から透ける物は対象外(近くを通るたびに点滅させない/見た目を壊さない)
  ['bench', 'flowerbed', 'cottage', 'rock', 'berrybush', 'fallenlog', 'signboard', 'dryingnet', 'cratebuoy', 'glowmushroom', 'willowisp'].forEach(key => {
    check(`対象表: ${key} は対象に含まれない`, !new RegExp(`\\b${key}:`).test(body));
  });
  const opacityMatch = sceneSrc.match(/ISLAND_OCCLUSION_FADE_OPACITY = ([0-9.]+)/);
  check('定数: 遮蔽中の不透明度は0.35前後(消さずに輪郭を残す)', !!opacityMatch && Number(opacityMatch[1]) >= 0.3 && Number(opacityMatch[1]) <= 0.4);
}

// ---------- 4. 配線と安全策(静的チェック) ----------
{
  const atmosphereStart = sceneSrc.indexOf('function updateIslandAtmosphere');
  const atmosphereEnd = sceneSrc.indexOf('function ', atmosphereStart + 10);
  const atmosphereBody = sceneSrc.slice(atmosphereStart, atmosphereEnd > 0 ? atmosphereEnd : undefined);
  check('配線: updateIslandAtmosphere から毎フレーム更新される', atmosphereBody.includes('updateIslandOcclusionFade(dt)'));
  check('配線: 島の街灯が対象に集められる', sceneSrc.includes('islandLamps.forEach'));
  check('配線: 島のヤシの木が対象に集められる', sceneSrc.includes('islandTrees.forEach'));
  check('配線: デコレ(スポット配置)が対象に集められる', sceneSrc.includes('decorationPlacedMeshes'));
  check('配線: デコレ(じゆう配置)が対象に集められる', sceneSrc.includes('decorationFreeMeshes'));
  check('安全策: マテリアルは複製してから触る(共有マテリアルの巻き込み防止)', /prepareIslandOccluderFade[\s\S]*?mat\.clone\(\)/.test(sceneSrc));
  check('安全策: 通常状態では元の透明設定へ戻す', sceneSrc.includes('baseTransparent'));
  check('安全策: シーンから外れた物は触らない', sceneSrc.includes('!root.parent'));
  check('安全策: デコモード中は遮蔽とみなさない', sceneSrc.includes('decorationModeActive'));
  check('配線: 拡張帯のヤシの木が遮蔽対象に登録される', /islandExpansionTallProps\.push/.test(sceneSrc) && sceneSrc.includes("prop.kind === 'palm'"));
  check('配線: 拡張帯のパラソルが遮蔽対象に登録される', sceneSrc.includes("prop.kind === 'parasol'"));
}

if (failed > 0) {
  console.error(`\n${failed} 件のチェックが失敗しました`);
  process.exit(1);
}
console.log('\nAll island occlusion fade checks passed.');
