/* =========================================================
   maze-stage4.js — ステージ4: カニ軍団のしま
   (旧 maze.js を分割 / 2026/08/03 リファクタ)
   依存: maze-render.js, maze-generate.js
========================================================= */

/* ---------------------------------------------------------
   ステージ4: カニ軍団のしま (2026/07/28 追加)
   これまでの「壁だらけの迷路」ではなく、開けた海面をイカダで自由に進む構成。
   浮き岩(obstacles配列に登録した丸型障害物)だけを避けながら進む。
--------------------------------------------------------- */
const STAGE4_SEED = 470401;
const STAGE4_HALF  = 19; // 移動できる範囲(原点からの最大距離、正方形の半分)

/** ステージ4の入り口 */
function setupStage4() {
  captureUsesLeft = MAX_CAPTURE_USES;
  currentStageNo  = 4;
  currentMapMode  = 'stage';

  if (typeof playBgm === 'function') playBgm(getStageBgm(4));
  withSeededRandom(STAGE4_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setSeaAtmosphere();
    setRaftVisual(true);

    // 床(このステージだけ海面として青くする)
    mazeFloorMat.color.setHex(0x2a7ab0);
    if (minimapWrapEl) minimapWrapEl.style.display = 'none'; // 壁のない開けた海なのでミニマップは非表示

    // プレイヤーをスタート位置(手前の岸)へ。奥(-Z方向)がボスのいる沖合
    const startX = 0, startZ = STAGE4_HALF - 2;
    player.position.set(startX, 0, startZ);
    player.rotation.y = Math.PI;
    fieldPartyModels.forEach((m, i) => {
      m.position.set(startX, 0, startZ + 1.6 * (i + 1));
    });

    const placed = [{ x: startX, z: startZ, r: 3.5 }];
    const bossX = 0, bossZ = -(STAGE4_HALF - 2);
    placed.push({ x: bossX, z: bossZ, r: 4 });

    // 村人NPC (2026/08/10 追加、ステージ1試作の展開)。開けた海なので小屋は置かず、岸辺に漁師だけ立たせる
    if (typeof spawnVillagerNPC === 'function' && typeof getVillageDialogueLines === 'function') {
      const villagerX = startX + 2.2, villagerZ = startZ;
      spawnVillagerNPC(villagerX, villagerZ, getVillageDialogueLines(4));
      placed.push({ x: villagerX, z: villagerZ, r: 1.0 });
    }

    function isFarEnough(x, z, minDist) {
      return placed.every(p => Math.hypot(p.x - x, p.z - z) >= (minDist + (p.r || 0)));
    }
    function randomOpenSpot(minDist) {
      let guard = 0;
      while (guard < 800) {
        guard++;
        const x = (Math.random() * 2 - 1) * STAGE4_HALF;
        const z = (Math.random() * 2 - 1) * STAGE4_HALF;
        if (isFarEnough(x, z, minDist)) return { x, z };
      }
      return null;
    }

    // 浮き岩(当たり判定つき障害物)を配置
    for (let i = 0; i < 18; i++) {
      const spot = randomOpenSpot(3.2);
      if (!spot) break;
      placed.push({ x: spot.x, z: spot.z, r: 1.1 });
      const rock = makeReefRock(spot.x, spot.z);
      scene.add(rock);
      stageDecorations.push(rock);
      obstacles.push({ x: spot.x, z: spot.z, r: 1.1 });
    }

    // 雑魚敵(カニマンのみ) 10体
    for (let i = 0; i < 10; i++) {
      const spot = randomOpenSpot(2.6);
      if (!spot) break;
      placed.push({ x: spot.x, z: spot.z, r: 1.2 });
      spawnEnemy(spot.x, spot.z, [14]);
    }

    // 宝箱3個
    for (let i = 0; i < 3; i++) {
      const spot = randomOpenSpot(2.6);
      if (!spot) break;
      placed.push({ x: spot.x, z: spot.z, r: 1.2 });
      spawnChest(spot.x, spot.z, false, `stage4-chest-${i}`);
    }

    // 隠し宝箱 (Zキー/決定で調べると出現)
    {
      const spot = randomOpenSpot(2.6);
      if (spot) {
        placed.push({ x: spot.x, z: spot.z, r: 1.2 });
        placeHiddenStageSecret(spot.x, spot.z, { kind: 'chest', id: 'stage4-secret-chest' });
      }
    }

    // 学びの回廊 入口 (2026/08/04 追加。16シート参照)
    {
      const spot = randomOpenSpot(2.6);
      if (spot) {
        placed.push({ x: spot.x, z: spot.z, r: 1.2 });
        spawnCorridorEntrance(spot.x, spot.z, 4);
      }
    }

    // いやしのいずみ (2026/08/03 修正: ゲート前ではなく、ゲートを抜けてボスの間に
    // 入ってすぐの場所(setupBossArena側)に1箇所だけ置くよう変更したため、ここでは配置しない

    // ボスの間へのゲート(ケガ二マン)
    spawnBossGate(bossX, bossZ, {
      label: 'ケガ二マンが 待ちうけている…！ すすみますか？',
      desc:  'この先に入ると、たおすまで もどれません',
    });
  });
}

