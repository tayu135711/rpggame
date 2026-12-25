#!/usr/bin/env node
// 探索プレビューのボス表示 (2026/12/24 ユーザー指摘) の回帰テスト
//   - シルエットの表示高さが全ボス共通で、カメラも全ステージ共通
//   - 戦闘の構え(ファイターは拳ガード、手組みは腕を構える)で撮る
//   - ステージクリア後は本来の姿、未クリアはシルエット(キャッシュも分ける)
//   - 背景の小物を整理し、ボスが主役になる
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const islandStage = fs.readFileSync(path.join(root, 'js', 'island-stage.ts'), 'utf8');

let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
}

const fnAt = islandStage.indexOf('function getStagePreviewDioramaUrl');
const fn = islandStage.slice(fnAt, islandStage.indexOf('(window as any).getStagePreviewDioramaUrl', fnAt));

// 大きさ統一: 表示高さ1.95・幅上限4.6・共通カメラ
check('表示高さが全ボス共通(2.0・補正は目標高さだけ・上限2.3)', fn.includes('Math.min(2.0 * bossScaleComp / bossH, 4.8 / bossProjectedW, 2.3 / bossH)'));
check('カメラが全ステージ共通の目線位置', fn.includes('camera.position.set(1.05, 1.3, 4.35)')
  && fn.includes('new THREE.PerspectiveCamera(38,'));
check('ステージ別カメラ距離(PULL_BACK)が残っていない', !fn.includes('PULL_BACK'));

// 戦闘の構え
check('構え付け関数がある', islandStage.includes('function poseStagePreviewBoss'));
check('ファイターは拳ガード構えまで進める', islandStage.includes('ud.fighterPunchBones')
  && islandStage.includes('updateFoodMonsterMixer(model, ms)'));
check('素材クリップを待機の途中まで進める', islandStage.includes('mixer.update(0.06)'));
check('手組みは腕を前に構える', islandStage.includes('ud.armL.rotation.x += -0.55'));
check('構えを付けてから大きさを測る', fn.indexOf('poseStagePreviewBoss(bossModel)') < fn.indexOf('const measuredBoss'));

// クリア後は本来の姿
check('クリア判定関数がある', islandStage.includes('function isStagePreviewBossRevealed'));
check('メインはステージクリア記録で判定', islandStage.includes('isStageCleared(stageNo)'));
check('イベントは各クリア記録で判定', islandStage.includes('garden.wreckClears')
  && islandStage.includes('garden.warehouseClears')
  && islandStage.includes('garden.marketClears')
  && islandStage.includes('garden.stationClears')
  && islandStage.includes('garden.fishGrudgeClears'));
check('未クリアだけシルエット化する', fn.includes('if (!revealBoss) toSilhouetteModel(bossModel)'));
check('代替表示も未クリアはシルエット', fn.includes('if (!revealBoss) toSilhouetteModel(m1)')
  && fn.includes('if (!revealBoss) toSilhouetteModel(m2)'));
check('キャッシュが姿/シルエットで分かれる', fn.includes("revealBoss ? 'real' : 'silhouette'")
  && fn.includes('stageDioramaUrlCache[cacheKey] = dataUrl'));

// 背景整理・フィールド感
check('床の目地を出さない', fn.includes('gridLines.visible = false'));
check('地面の落ちものを散らさない', !fn.includes('dropColors'));
check('中央の門ランドマークを置かない', !fn.includes('addLandmarkArch(0,'));
// 2026/12/24 ユーザー感想「背景殺風景すぎない？」: 島らしい背景を戻すが
// ボスと重なる中央の小物は戻さない
check('島の上面は丸く、海と縁が見える', fn.includes('new THREE.CircleGeometry(5.4, 40)')
  && fn.includes('new THREE.RingGeometry(5.05, 5.42, 40)') && fn.includes('sea.position.y = -0.55'));
check('奥の島影と空の雲・太陽/月がある', fn.includes('奥の島影(丘の稜線)') && fn.includes('cloudMat')
  && fn.includes('darkSky'));
check('ステージ別の目印を左右奥に置く', fn.includes('sideSpots') && fn.includes('wallShape')
  && fn.includes('addTree') && fn.includes('addTower') && fn.includes('addHouse'));
check('目印は中央(|x|<2.6)を空ける', fn.includes('[-3.55, -2.9, 1.15], [3.55, -2.9, 1.15]'));
check('地面の模様と飛び石は左右だけ', fn.includes('patchMat') && fn.includes('[-1.62, 1.62]'));
check('接地の楕円影がある', fn.includes('blob.scale.set(1, 0.62, 1)') && fn.includes('opacity: 0.14'));
check('シルエットが霧を受けて奥行きになじむ', fn.includes('fog: true,'));
check('シルエット材質が骨変形を引き継ぐ(構えが描かれる)', fn.includes('skinning: !!(mat && mat.skinning)'));
check('素材未到着の仮姿をキャッシュに固定しない', fn.includes('if (!hasAssetFallback) stageDioramaUrlCache[cacheKey]'));
check('素材到着まで撮り直しを続ける(最大15回)', islandStage.includes('__stagePreviewBossRetryCount > 15'));
check('未解放・未発見ではジオラマを生成しない', islandStage.includes('st.unlocked && !sailDiscoveryBlocked ? getStagePreviewDioramaUrl(st.no) : null'));
check('イベント106ではジオラマを生成しない', islandStage.includes("unlocked && stageNo !== 106"));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
