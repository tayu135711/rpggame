/* =========================================================
   maze-stage4.js — ステージ4: カニ軍団のしま
   (旧 maze.js を分割 / 2026/08/03 リファクタ)
   依存: maze-render.js, maze-generate.js
========================================================= */

/* ---------------------------------------------------------
   ステージ4: カニ軍団のしま (2026/07/28 追加)
--------------------------------------------------------- */
const STAGE4_SEED: number = 470401;
const STAGE4_HALF: number = 19;

/** ステージ4の入り口 */
function setupStage4(): void {
  captureUsesLeft = typeof window.MAX_CAPTURE_USES === 'number' ? window.MAX_CAPTURE_USES : 3;
  currentStageNo  = 4;
  currentMapMode  = 'stage';

  if (typeof window.playBgm === 'function' && typeof window.getStageBgm === 'function') {
    window.playBgm(window.getStageBgm(4));
  }
  withSeededRandom(STAGE4_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setSeaAtmosphere();
    setRaftVisual(true);

    mazeFloorMat.color.setHex(0x2a7ab0);
    if (minimapWrapEl) minimapWrapEl.style.display = 'none';

    const startX = 0, startZ = STAGE4_HALF - 2;
    const player = window.player;
    if (player) {
      player.position.set(startX, 0, startZ);
      player.rotation.y = Math.PI;
    }
    const fieldPartyModels: any[] = window.fieldPartyModels || [];
    fieldPartyModels.forEach((m, i) => {
      m.position.set(startX, 0, startZ + 1.6 * (i + 1));
    });

    const placed: { x: number; z: number; r: number }[] = [{ x: startX, z: startZ, r: 3.5 }];
    const bossX = 0, bossZ = -(STAGE4_HALF - 2);
    placed.push({ x: bossX, z: bossZ, r: 4 });

    function isFarEnough(x: number, z: number, minDist: number): boolean {
      return placed.every(p => Math.hypot(p.x - x, p.z - z) >= (minDist + (p.r || 0)));
    }
    function randomOpenSpot(minDist: number): { x: number; z: number } | null {
      let guard = 0;
      while (guard < 800) {
        guard++;
        const x = (Math.random() * 2 - 1) * STAGE4_HALF;
        const z = (Math.random() * 2 - 1) * STAGE4_HALF;
        if (isFarEnough(x, z, minDist)) return { x, z };
      }
      return null;
    }

    const scene = window.scene;
    for (let i = 0; i < 18; i++) {
      const spot = randomOpenSpot(3.2);
      if (!spot) break;
      placed.push({ x: spot.x, z: spot.z, r: 1.1 });
      if (typeof window.makeReefRock === 'function') {
        const rock = window.makeReefRock(spot.x, spot.z);
        if (scene) scene.add(rock);
        stageDecorations.push(rock);
      }
      obstacles.push({ x: spot.x, z: spot.z, r: 1.1 });
    }

    for (let i = 0; i < 10; i++) {
      const spot = randomOpenSpot(2.6);
      if (!spot) break;
      placed.push({ x: spot.x, z: spot.z, r: 1.2 });
      spawnEnemy(spot.x, spot.z, [14]);
    }

    for (let i = 0; i < 3; i++) {
      const spot = randomOpenSpot(2.6);
      if (!spot) break;
      placed.push({ x: spot.x, z: spot.z, r: 1.2 });
      spawnChest(spot.x, spot.z, false, `stage4-chest-${i}`);
    }

    // 眠っていたステージ4専用ギミックを実際のマップへ接続する。
    // 釣り場の周囲に短い防波堤を置き、魚を釣ると中央の海路が開く。
    // ボスへの本線を塞がない寄り道ルートとして配置する。
    {
      const fishingSpot = randomOpenSpot(3.0);
      if (fishingSpot && typeof placeMazeFishingGate === 'function') {
        placed.push({ x: fishingSpot.x, z: fishingSpot.z, r: 2.4 });
        placeMazeFishingGate(fishingSpot.x, fishingSpot.z, [
          { cx: fishingSpot.x - 1.45, cz: fishingSpot.z, w: 0.5, d: 3.0 },
          { cx: fishingSpot.x + 1.45, cz: fishingSpot.z, w: 0.5, d: 3.0 },
        ]);
      }
    }

    {
      const spot = randomOpenSpot(2.6);
      if (spot) {
        placed.push({ x: spot.x, z: spot.z, r: 1.2 });
        placeHiddenStageSecret(spot.x, spot.z, { kind: 'chest', id: 'stage4-secret-chest' });
      }
    }

    {
      const spot = randomOpenSpot(2.6);
      if (spot) {
        placed.push({ x: spot.x, z: spot.z, r: 1.2 });
        spawnCorridorEntrance(spot.x, spot.z, 4);
      }
    }

    {
      const spot = randomOpenSpot(2.4);
      if (spot && typeof spawnVillagerNPC === 'function' && typeof window.getVillageDialogueLines === 'function') {
        placed.push({ x: spot.x, z: spot.z, r: 1.2 });
        spawnVillagerNPC(spot.x, spot.z, window.getVillageDialogueLines(4));
        if (typeof window.makeReefRock === 'function' && scene) {
          const rock = window.makeReefRock(spot.x + 0.8, spot.z + 0.8);
          scene.add(rock);
          stageDecorations.push(rock);
          obstacles.push({ x: spot.x + 0.8, z: spot.z + 0.8, r: 1.0 });
        }
      }
    }

    spawnBossGate(bossX, bossZ, {
      label: 'ケガ二マンが 待ちうけている…！ すすみますか？',
      desc:  'この先に入ると、たおすまで もどれません',
    });

    // 2026/11/09 追加: 迷宮内モンスター会話イベント(行き止まりを探してNPC配置)
    if (typeof spawnStageMonsterDialogues === 'function') {
      spawnStageMonsterDialogues(4, null, 0, 0);
    }
  });
  if (typeof window.showDialogueOnce === 'function' && typeof window.STORY !== 'undefined' && window.STORY.stage4Intro) {
    if (typeof window.scopedStoryTimeout === 'function') {
      window.scopedStoryTimeout(() => window.showDialogueOnce('stage4-intro', window.STORY.stage4Intro), 350);
    }
  }
}
window.setupStage4 = setupStage4;
