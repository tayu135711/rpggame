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
const STAGE4_BRIDGE_HALF_LENGTH = 9;
const STAGE4_BRIDGE_MAX_OFFSET = 0.72;
const STAGE4_BRIDGE_ANCHOR_Z = [-5, 0, 5];
const STAGE4_BRIDGE_ANCHOR_HALF_LENGTH = 1.1;
const STAGE4_BRIDGE_ANCHOR_HALF_WIDTH = 1.65;
const STAGE4_ISLAND_RADIUS_X = 16.4;
const STAGE4_ISLAND_RADIUS_Z = 6.1;
const STAGE4_ISLAND_CENTER_Z = 14;
// 2026/12/07 追加(実機報告: 橋が岩で渡れない): 橋の出入口は島側の細い
// 通行帯(|x|<=0.72)へ絞られるため、出入口付近に岩・釣り場の防波堤・
// NPCの岩などが置かれると通行帯が塞がって進行不能になる。出入口の
// 前後この範囲にはランダム配置を一切置かない。
const STAGE4_BRIDGE_ENTRANCE_CLEAR_HALF_WIDTH = 3.0;
const STAGE4_BRIDGE_ENTRANCE_CLEAR_Z_MIN = 6.5;
const STAGE4_BRIDGE_ENTRANCE_CLEAR_Z_MAX = 11.5;
const STAGE4_ISLAND_MATERIAL = new THREE.MeshStandardMaterial({ color: 0xcbb57d, roughness: 1 });
const STAGE4_BRIDGE_MATERIAL = new THREE.MeshStandardMaterial({ color: 0x795637, roughness: 0.95 });
const STAGE4_ROPE_MATERIAL = new THREE.MeshStandardMaterial({ color: 0x493522, roughness: 1 });

let stage4BridgeElapsedMs = 0;
let stage4BridgeWasEntered = false;
let stage4BridgeWarningCycle = -1;
let stage4BridgeGustCycle = -1;
let stage4LastAnchorIndex = -1;

function isStage4IslandPosition(x: number, z: number): boolean {
  const insideEllipse = (centerZ: number) => {
    const nx = x / STAGE4_ISLAND_RADIUS_X;
    const nz = (z - centerZ) / STAGE4_ISLAND_RADIUS_Z;
    return nx * nx + nz * nz <= 0.86;
  };
  return insideEllipse(STAGE4_ISLAND_CENTER_Z) || insideEllipse(-STAGE4_ISLAND_CENTER_Z);
}

function getStage4BridgeAnchorIndex(x: number, z: number): number {
  return STAGE4_BRIDGE_ANCHOR_Z.findIndex(anchorZ =>
    Math.abs(z - anchorZ) <= STAGE4_BRIDGE_ANCHOR_HALF_LENGTH
      && Math.abs(x) <= STAGE4_BRIDGE_ANCHOR_HALF_WIDTH,
  );
}

function isStage4BridgePosition(x: number, z: number): boolean {
  const onAnchor = getStage4BridgeAnchorIndex(x, z) >= 0;
  const onNarrowSpan = Math.abs(x) <= STAGE4_BRIDGE_MAX_OFFSET
    && Math.abs(z) <= STAGE4_BRIDGE_HALF_LENGTH + 0.2;
  return onAnchor || onNarrowSpan;
}

function isStage4SafePosition(x: number, z: number): boolean {
  return isStage4IslandPosition(x, z) || isStage4BridgePosition(x, z);
}

/** 橋の出入口(南北両方)の通行を塞ぎうる範囲か。ランダム配置の除外に使う。 */
function isStage4BridgeEntranceBlockedZone(x: number, z: number): boolean {
  const az = Math.abs(z);
  return Math.abs(x) <= STAGE4_BRIDGE_ENTRANCE_CLEAR_HALF_WIDTH
    && az >= STAGE4_BRIDGE_ENTRANCE_CLEAR_Z_MIN
    && az <= STAGE4_BRIDGE_ENTRANCE_CLEAR_Z_MAX;
}

function calculateStage4BridgeDrift(x: number, z: number, elapsedMs: number): { dx: number; dz: number } {
  if (!isStage4BridgePosition(x, z)) return { dx: 0, dz: 0 };
  if (getStage4BridgeAnchorIndex(x, z) >= 0) return { dx: 0, dz: 0 };
  const cycleMs = 6200;
  const phase = elapsedMs % cycleMs;
  const gustDirection = Math.floor(elapsedMs / cycleMs) % 2 === 0 ? 1 : -1;
  const gust = phase >= 3200 && phase < 4400 ? gustDirection * 1.25 : 0;
  return { dx: Math.sin(elapsedMs / 620) * 0.14 + gust, dz: 0 };
}

function buildStage4OceanRoute(): void {
  const scene = window.scene;
  if (!scene) return;

  [STAGE4_ISLAND_CENTER_Z, -STAGE4_ISLAND_CENTER_Z].forEach((z) => {
    const island = new THREE.Mesh(new THREE.CircleGeometry(1, 40), STAGE4_ISLAND_MATERIAL);
    island.rotation.x = -Math.PI / 2;
    island.scale.set(STAGE4_ISLAND_RADIUS_X * 1.08, STAGE4_ISLAND_RADIUS_Z * 1.08, 1);
    island.position.set(0, 0.035, z);
    island.receiveShadow = false;
    scene.add(island);
    stageDecorations.push(island);
  });

  const bridge = new THREE.Group();
  const plankCount = 24;
  const plankSpacing = (STAGE4_BRIDGE_HALF_LENGTH * 2) / plankCount;
  for (let i = 0; i < plankCount; i++) {
    const z = STAGE4_BRIDGE_HALF_LENGTH - (i + 0.5) * plankSpacing;
    const isAnchorPlank = STAGE4_BRIDGE_ANCHOR_Z.some(anchorZ =>
      Math.abs(z - anchorZ) <= STAGE4_BRIDGE_ANCHOR_HALF_LENGTH,
    );
    const plank = new THREE.Mesh(
      new THREE.BoxGeometry(isAnchorPlank ? 3.4 : 1.9, 0.14, plankSpacing * 0.88),
      STAGE4_BRIDGE_MATERIAL,
    );
    plank.position.set(0, 0.1, z);
    plank.rotation.y = Math.sin(i * 1.7) * 0.025;
    plank.castShadow = false;
    plank.receiveShadow = false;
    bridge.add(plank);
  }

  STAGE4_BRIDGE_ANCHOR_Z.forEach((z) => {
    const marker = new THREE.Mesh(
      new THREE.RingGeometry(0.72, 0.88, 12),
      new THREE.MeshBasicMaterial({ color: 0x78dce8, transparent: true, opacity: 0.85 }),
    );
    marker.rotation.x = -Math.PI / 2;
    marker.position.set(0, 0.19, z);
    bridge.add(marker);
  });

  for (let i = 0; i <= 8; i++) {
    const z = STAGE4_BRIDGE_HALF_LENGTH - i * (STAGE4_BRIDGE_HALF_LENGTH * 2 / 8);
    [-1, 1].forEach((side) => {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.075, 1.45, 5),
        STAGE4_BRIDGE_MATERIAL,
      );
      post.position.set(side * 1.12, 0.79, z);
      post.castShadow = false;
      bridge.add(post);
    });
  }

  [-1, 1].forEach((side) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 1.12, 1.42, STAGE4_BRIDGE_HALF_LENGTH),
      new THREE.Vector3(side * 1.12, 1.12, STAGE4_BRIDGE_HALF_LENGTH / 2),
      new THREE.Vector3(side * 1.12, 1.05, 0),
      new THREE.Vector3(side * 1.12, 1.12, -STAGE4_BRIDGE_HALF_LENGTH / 2),
      new THREE.Vector3(side * 1.12, 1.42, -STAGE4_BRIDGE_HALF_LENGTH),
    ]);
    const rope = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 32, 0.055, 5, false),
      STAGE4_ROPE_MATERIAL,
    );
    rope.castShadow = false;
    bridge.add(rope);
  });

  scene.add(bridge);
  stageDecorations.push(bridge);
}

function resetStage4Bridge(): void {
  stage4BridgeElapsedMs = 0;
  stage4BridgeWasEntered = false;
  stage4BridgeWarningCycle = -1;
  stage4BridgeGustCycle = -1;
  stage4LastAnchorIndex = -1;
}

function updateStage4RopeBridge(dt: number): void {
  if (currentStageNo !== 4 || currentMapMode !== 'stage') return;
  const player = window.player;
  if (!player) return;

  const x = player.position.x;
  const z = player.position.z;
  if (!isStage4SafePosition(x, z)) {
    const shoreSide = z >= 0 ? 1 : -1;
    const shoreZ = shoreSide * (STAGE4_HALF - 2);
    player.position.set(0, 0, shoreZ);
    (window.fieldPartyModels || []).forEach((member: any, i: number) => {
      member.position.set(0, 0, shoreZ + shoreSide * 0.6 * (i + 1));
    });
    resetStage4Bridge();
    if (typeof window.showToast === 'function') window.showToast('ちゃぷん！ 岸から もう一度わたろう');
    return;
  }

  if (!isStage4BridgePosition(x, z)) {
    resetStage4Bridge();
    return;
  }

  if (!stage4BridgeWasEntered) {
    stage4BridgeWasEntered = true;
    if (typeof window.showToast === 'function') window.showToast('細い綱橋！ 左右でバランスを取り、横風にそなえよう');
  }
  const anchorIndex = getStage4BridgeAnchorIndex(x, z);
  if (anchorIndex >= 0 && stage4LastAnchorIndex !== anchorIndex) {
    if (typeof window.showToast === 'function') {
      window.showToast(`風よけの踊り場 ${anchorIndex + 1}/3。ここでは横風をしのげる`);
    }
  }
  stage4LastAnchorIndex = anchorIndex;
  stage4BridgeElapsedMs += Math.max(0, dt) * 1000;
  const cycleMs = 6200;
  const cycle = Math.floor(stage4BridgeElapsedMs / cycleMs);
  const phase = stage4BridgeElapsedMs % cycleMs;
  if (phase >= 2100 && phase < 3200 && stage4BridgeWarningCycle !== cycle) {
    stage4BridgeWarningCycle = cycle;
    if (typeof window.showToast === 'function') window.showToast('横風が来る！ 風に逆らってバランスを取ろう');
  }
  if (phase >= 3200 && phase < 4400 && stage4BridgeGustCycle !== cycle) {
    stage4BridgeGustCycle = cycle;
    if (typeof window.showToast === 'function') window.showToast('横風！');
  }
}

(window as any).updateStage4RopeBridge = updateStage4RopeBridge;
(window as any).isStage4SafePosition = isStage4SafePosition;
(window as any).getStage4RopeBridgeDrift = () => {
  const player = window.player;
  if (!player || currentStageNo !== 4 || currentMapMode !== 'stage') return { dx: 0, dz: 0 };
  return calculateStage4BridgeDrift(player.position.x, player.position.z, stage4BridgeElapsedMs);
};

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
    resetStage4Bridge();
    setupMazeFloor();
    setSeaAtmosphere();
    setRaftVisual(false);

    mazeFloorMat.color.setHex(0x2a7ab0);
    buildStage4OceanRoute();
    if (minimapWrapEl) minimapWrapEl.style.display = 'none';

    const startX = 0, startZ = STAGE4_HALF - 2;
    const player = window.player;
    if (player) {
      player.position.set(startX, 0, startZ);
      player.rotation.y = Math.PI;
    }
    const fieldPartyModels: any[] = window.fieldPartyModels || [];
    fieldPartyModels.forEach((m, i) => {
      m.position.set(startX, 0, startZ + 0.6 * (i + 1));
    });

    const placed: { x: number; z: number; r: number }[] = [
      { x: startX, z: startZ, r: 3.5 },
      // 2026/12/03 追加(dm): 隠し部屋（北の島の東側）の場所も空けておく。ランダム配置の岩・敵・宝箱が部屋の中に出ないようにする
      { x: 11, z: -14, r: 3.5 },
    ];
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
        if (!isStage4IslandPosition(x, z)) continue;
        // 橋の出入口付近には置かない(岩・防波堤などで通行帯が塞がるため)
        if (isStage4BridgeEntranceBlockedZone(x, z)) continue;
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

    // 2026/12/05 変更(敵カーブ監査): カニマンの底上げ(72/14)に合わせ、配置も10→14体に増やした
    // 2026/12/09 変更(監視監査): 1種だけの単調さを解消し、3種を回して配置する
    const stage4MobPool = [14, 11, 12];
    for (let i = 0; i < 14; i++) {
      const spot = randomOpenSpot(2.6);
      if (!spot) break;
      placed.push({ x: spot.x, z: spot.z, r: 1.2 });
      spawnEnemy(spot.x, spot.z, [stage4MobPool[i % stage4MobPool.length]!]);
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

    // 2026/12/03 修正(de): ステージ4はグリッド迷路ではないため spawnStageMonsterDialogues
    // (grid必須)では配置できなかった。空き地に直接ペアを置く。
    {
      const spot = randomOpenSpot(2.6);
      if (spot && typeof spawnFriendlyPairAt === 'function') {
        placed.push({ x: spot.x, z: spot.z, r: 1.2 });
        spawnFriendlyPairAt(4, 0, spot.x, spot.z);
      }
    }

    // 2026/12/03 追加(dm): 隠し部屋（自立式。壁が無い海のステージなので部屋自体を4面の壁で建てる）。
    // 北の島の東側、ひび割れた壁は南向き（島の中心・橋のほうを向く）。
    if (typeof spawnHiddenRoomFreestanding === 'function') spawnHiddenRoomFreestanding(4, 0, 11, -14, 'S');
  });
  if (typeof window.showDialogueOnce === 'function' && typeof window.STORY !== 'undefined' && window.STORY.stage4Intro) {
    if (typeof window.scopedStoryTimeout === 'function') {
      window.scopedStoryTimeout(() => window.showDialogueOnce('stage4-intro', window.STORY.stage4Intro), 350);
    }
  }
}
window.setupStage4 = setupStage4;
