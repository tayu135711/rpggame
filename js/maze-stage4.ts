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
  captureUsesLeft = typeof (window as any).MAX_CAPTURE_USES === 'number' ? (window as any).MAX_CAPTURE_USES : 3;
  currentStageNo  = 4;
  currentMapMode  = 'stage';

  if (typeof (window as any).playBgm === 'function' && typeof (window as any).getStageBgm === 'function') {
    (window as any).playBgm((window as any).getStageBgm(4));
  }
  withSeededRandom(STAGE4_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setSeaAtmosphere();
    setRaftVisual(true);

    mazeFloorMat.color.setHex(0x2a7ab0);
    if (minimapWrapEl) minimapWrapEl.style.display = 'none';

    const startX = 0, startZ = STAGE4_HALF - 2;
    const player = (window as any).player;
    if (player) {
      player.position.set(startX, 0, startZ);
      player.rotation.y = Math.PI;
    }
    const fieldPartyModels: any[] = (window as any).fieldPartyModels || [];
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

    const scene = (window as any).scene;
    for (let i = 0; i < 18; i++) {
      const spot = randomOpenSpot(3.2);
      if (!spot) break;
      placed.push({ x: spot.x, z: spot.z, r: 1.1 });
      if (typeof (window as any).makeReefRock === 'function') {
        const rock = (window as any).makeReefRock(spot.x, spot.z);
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

    spawnBossGate(bossX, bossZ, {
      label: 'ケガ二マンが 待ちうけている…！ すすみますか？',
      desc:  'この先に入ると、たおすまで もどれません',
    });
  });
  if (typeof (window as any).showDialogueOnce === 'function' && typeof (window as any).STORY !== 'undefined' && (window as any).STORY.stage4Intro) {
    if (typeof (window as any).scopedStoryTimeout === 'function') {
      (window as any).scopedStoryTimeout(() => (window as any).showDialogueOnce('stage4-intro', (window as any).STORY.stage4Intro), 350);
    }
  }
}
(window as any).setupStage4 = setupStage4;
