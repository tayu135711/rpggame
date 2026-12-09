/* =========================================================
   maze-stage4.js — ステージ4: カニ軍団のしま
   (旧 maze.js を分割 / 2026/08/03 リファクタ)
   依存: maze-render.js, maze-generate.js
========================================================= */

/* ---------------------------------------------------------
   ステージ4: カニ軍団のしま (2026/07/28 追加)
   2026/12/09 作り直し(実機指摘): 南北2島＋直線の綱橋1本で
   「橋を渡って終わり」と短く、ボスの門が入口から一直線に見えていた。
   3つの島を2本の綱橋でつなぐ千鳥配置に広げ、横風の区間ごとに
   向きと強さを変え、風で落ちたら下の足場から戻れる形にした。
   ボスの門は北の島の西端で岩の目隠しの奥に置く。
--------------------------------------------------------- */
const STAGE4_SEED: number = 470401;
const STAGE4_HALF: number = 30;
const STAGE4_BRIDGE_MAX_OFFSET = 0.72;
const STAGE4_BRIDGE_ANCHOR_HALF_LENGTH = 1.1;
const STAGE4_BRIDGE_ANCHOR_HALF_WIDTH = 1.65;
// 島は南・中・北の3つ。中島が探索の中心になる。
const STAGE4_ISLANDS = [
  { cx: 0, cz: 24, rx: 16.4, rz: 6.1 },   // 南の島(入口)
  { cx: 0, cz: 2, rx: 19, rz: 6.5 },      // 中島(釣り場・宝箱・敵の探索)
  { cx: 0, cz: -20, rx: 16.4, rz: 6.1 },  // 北の島(ボスの門と隠し部屋)
];
// 綱橋は西・東にずらした2本。区間ごとに風の向きと強さが違う。
// scaffold は橋の下の足場。風で落ちたらここに着地し、returnPlank で
// 橋の南側の岸へ戻れる(詰みにならない)。
const STAGE4_BRIDGES = [
  {
    x: -8, zSouth: 20, zNorth: 7, anchors: [16.5, 12],
    windDir: 1, windStrength: 1.1, cycleMs: 6200,
    scaffold: { cx: -11.5, cz: 13, hw: 1.8, hl: 4.5 },
    returnPlank: { x: -11.5, zSouth: 19.5, zNorth: 13 },
  },
  {
    x: 9, zSouth: -3.5, zNorth: -16, anchors: [-7, -11.5],
    windDir: -1, windStrength: 1.5, cycleMs: 5400,
    scaffold: { cx: 12.5, cz: -9.5, hw: 1.8, hl: 4.5 },
    returnPlank: { x: 12.5, zSouth: -4, zNorth: -9.5 },
  },
];
const STAGE4_ANCHOR_TOTAL = STAGE4_BRIDGES.reduce((n, b) => n + b.anchors.length, 0);
// ボスの門は北の島の西端。岩の目隠しで入口・中島からの直視を切る。
const STAGE4_BOSS_X = -10;
const STAGE4_BOSS_Z = -22.5;
const STAGE4_BOSS_SCREEN_ROCKS = [
  { x: -5, z: -20.4, r: 1.3 },
  { x: -8, z: -20.2, r: 1.3 },
  { x: -9.5, z: -20.3, r: 1.4 },
  { x: -12.5, z: -20.6, r: 1.2 },
];
// 2026/12/07 追加(実機報告: 橋が岩で渡れない): 橋の出入口は島側の細い
// 通行帯(|x-橋のx|<=0.72)へ絞られるため、出入口付近に岩・釣り場の
// 防波堤・NPCの岩などが置かれると通行帯が塞がって進行不能になる。
// 各橋の両端の前後この範囲にはランダム配置を一切置かない。
const STAGE4_BRIDGE_ENTRANCE_CLEAR_HALF_WIDTH = 3.0;
const STAGE4_BRIDGE_ENTRANCE_CLEAR_Z = 3.5;
const STAGE4_ISLAND_MATERIAL = new THREE.MeshStandardMaterial({ color: 0xcbb57d, roughness: 1 });
const STAGE4_BRIDGE_MATERIAL = new THREE.MeshStandardMaterial({ color: 0x795637, roughness: 0.95 });
const STAGE4_ROPE_MATERIAL = new THREE.MeshStandardMaterial({ color: 0x493522, roughness: 1 });
const STAGE4_SCAFFOLD_MATERIAL = new THREE.MeshStandardMaterial({ color: 0x8a6a44, roughness: 1 });

let stage4BridgeElapsedMs = 0;
let stage4BridgeWasEntered = false;
let stage4BridgeWarningCycle = -1;
let stage4BridgeGustCycle = -1;
let stage4LastAnchorIndex = -1;
let stage4CurrentBridgeIndex = -1;

function isStage4IslandPosition(x: number, z: number): boolean {
  return STAGE4_ISLANDS.some(island => {
    const nx = (x - island.cx) / island.rx;
    const nz = (z - island.cz) / island.rz;
    return nx * nx + nz * nz <= 0.86;
  });
}

function getStage4BridgeAt(x: number, z: number): number {
  return STAGE4_BRIDGES.findIndex(bridge =>
    Math.abs(x - bridge.x) <= STAGE4_BRIDGE_ANCHOR_HALF_WIDTH
      && z >= bridge.zNorth - 0.2 && z <= bridge.zSouth + 0.2,
  );
}

function getStage4BridgeAnchorIndex(x: number, z: number): number {
  let base = 0;
  for (const bridge of STAGE4_BRIDGES) {
    const idx = bridge.anchors.findIndex(anchorZ =>
      Math.abs(z - anchorZ) <= STAGE4_BRIDGE_ANCHOR_HALF_LENGTH
        && Math.abs(x - bridge.x) <= STAGE4_BRIDGE_ANCHOR_HALF_WIDTH,
    );
    if (idx >= 0) return base + idx;
    base += bridge.anchors.length;
  }
  return -1;
}

function isStage4BridgePosition(x: number, z: number): boolean {
  if (getStage4BridgeAnchorIndex(x, z) >= 0) return true;
  return STAGE4_BRIDGES.some(bridge =>
    Math.abs(x - bridge.x) <= STAGE4_BRIDGE_MAX_OFFSET
      && z >= bridge.zNorth - 0.2 && z <= bridge.zSouth + 0.2,
  );
}

function isStage4ScaffoldPosition(x: number, z: number): boolean {
  return STAGE4_BRIDGES.some(bridge => {
    const s = bridge.scaffold;
    if (Math.abs(x - s.cx) <= s.hw && Math.abs(z - s.cz) <= s.hl) return true;
    const p = bridge.returnPlank;
    return Math.abs(x - p.x) <= STAGE4_BRIDGE_MAX_OFFSET
      && z >= Math.min(p.zSouth, p.zNorth) - 0.2 && z <= Math.max(p.zSouth, p.zNorth) + 0.2;
  });
}

function isStage4SafePosition(x: number, z: number): boolean {
  return isStage4IslandPosition(x, z) || isStage4BridgePosition(x, z) || isStage4ScaffoldPosition(x, z);
}

/** 橋の出入口(各橋の両端)の通行を塞ぎうる範囲か。ランダム配置の除外に使う。 */
function isStage4BridgeEntranceBlockedZone(x: number, z: number): boolean {
  return STAGE4_BRIDGES.some(bridge =>
    Math.abs(x - bridge.x) <= STAGE4_BRIDGE_ENTRANCE_CLEAR_HALF_WIDTH
      && (Math.abs(z - bridge.zSouth) <= STAGE4_BRIDGE_ENTRANCE_CLEAR_Z
        || Math.abs(z - bridge.zNorth) <= STAGE4_BRIDGE_ENTRANCE_CLEAR_Z),
  );
}

function calculateStage4BridgeDrift(x: number, z: number, elapsedMs: number): { dx: number; dz: number } {
  if (!isStage4BridgePosition(x, z)) return { dx: 0, dz: 0 };
  if (getStage4BridgeAnchorIndex(x, z) >= 0) return { dx: 0, dz: 0 };
  const bridgeIndex = getStage4BridgeAt(x, z);
  const bridge = bridgeIndex >= 0 ? STAGE4_BRIDGES[bridgeIndex]! : STAGE4_BRIDGES[0]!;
  const phase = elapsedMs % bridge.cycleMs;
  // 区間ごとに風の向きが決まっており、周期ごとに強弱がつく。
  const gust = phase >= 3200 && phase < 4400 ? bridge.windDir * bridge.windStrength : 0;
  return { dx: Math.sin(elapsedMs / 620) * 0.14 + gust, dz: 0 };
}

function buildStage4OceanRoute(): void {
  const scene = window.scene;
  if (!scene) return;

  STAGE4_ISLANDS.forEach((island) => {
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(1, 40), STAGE4_ISLAND_MATERIAL);
    mesh.rotation.x = -Math.PI / 2;
    mesh.scale.set(island.rx * 1.08, island.rz * 1.08, 1);
    mesh.position.set(island.cx, 0.035, island.cz);
    mesh.receiveShadow = false;
    scene.add(mesh);
    stageDecorations.push(mesh);
  });

  STAGE4_BRIDGES.forEach((bridge) => {
    const group = new THREE.Group();
    const length = bridge.zSouth - bridge.zNorth;
    const plankCount = Math.round(length * 1.6);
    const plankSpacing = length / plankCount;
    for (let i = 0; i < plankCount; i++) {
      const z = bridge.zSouth - (i + 0.5) * plankSpacing;
      const isAnchorPlank = bridge.anchors.some(anchorZ =>
        Math.abs(z - anchorZ) <= STAGE4_BRIDGE_ANCHOR_HALF_LENGTH,
      );
      const plank = new THREE.Mesh(
        new THREE.BoxGeometry(isAnchorPlank ? 3.4 : 1.9, 0.14, plankSpacing * 0.88),
        STAGE4_BRIDGE_MATERIAL,
      );
      plank.position.set(bridge.x, 0.1, z);
      plank.rotation.y = Math.sin(i * 1.7) * 0.025;
      plank.castShadow = false;
      plank.receiveShadow = false;
      group.add(plank);
    }

    bridge.anchors.forEach((z) => {
      const marker = new THREE.Mesh(
        new THREE.RingGeometry(0.72, 0.88, 12),
        new THREE.MeshBasicMaterial({ color: 0x78dce8, transparent: true, opacity: 0.85 }),
      );
      marker.rotation.x = -Math.PI / 2;
      marker.position.set(bridge.x, 0.19, z);
      group.add(marker);
    });

    for (let i = 0; i <= 8; i++) {
      const z = bridge.zSouth - i * (length / 8);
      [-1, 1].forEach((side) => {
        const post = new THREE.Mesh(
          new THREE.CylinderGeometry(0.055, 0.075, 1.45, 5),
          STAGE4_BRIDGE_MATERIAL,
        );
        post.position.set(bridge.x + side * 1.12, 0.79, z);
        post.castShadow = false;
        group.add(post);
      });
    }

    [-1, 1].forEach((side) => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(bridge.x + side * 1.12, 1.42, bridge.zSouth),
        new THREE.Vector3(bridge.x + side * 1.12, 1.12, (bridge.zSouth + bridge.zNorth) / 2),
        new THREE.Vector3(bridge.x + side * 1.12, 1.42, bridge.zNorth),
      ]);
      const rope = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 32, 0.055, 5, false),
        STAGE4_ROPE_MATERIAL,
      );
      rope.castShadow = false;
      group.add(rope);
    });

    // 橋の下の足場と、南側の岸への戻り板
    const s = bridge.scaffold;
    const scaffold = new THREE.Mesh(
      new THREE.BoxGeometry(s.hw * 2, 0.16, s.hl * 2),
      STAGE4_SCAFFOLD_MATERIAL,
    );
    scaffold.position.set(s.cx, 0.06, s.cz);
    scaffold.castShadow = false;
    scaffold.receiveShadow = false;
    group.add(scaffold);
    const p = bridge.returnPlank;
    const plankLength = Math.abs(p.zSouth - p.zNorth);
    const returnPlank = new THREE.Mesh(
      new THREE.BoxGeometry(1.7, 0.14, plankLength),
      STAGE4_SCAFFOLD_MATERIAL,
    );
    returnPlank.position.set(p.x, 0.08, (p.zSouth + p.zNorth) / 2);
    returnPlank.castShadow = false;
    returnPlank.receiveShadow = false;
    group.add(returnPlank);

    scene.add(group);
    stageDecorations.push(group);
  });
}

function resetStage4Bridge(): void {
  stage4BridgeElapsedMs = 0;
  stage4BridgeWasEntered = false;
  stage4BridgeWarningCycle = -1;
  stage4BridgeGustCycle = -1;
  stage4LastAnchorIndex = -1;
  stage4CurrentBridgeIndex = -1;
}

function updateStage4RopeBridge(dt: number): void {
  if (currentStageNo !== 4 || currentMapMode !== 'stage') return;
  const player = window.player;
  if (!player) return;

  const x = player.position.x;
  const z = player.position.z;
  if (!isStage4SafePosition(x, z)) {
    // 風で橋から落ちたら下の足場へ。橋の区間外なら南側の岸へ戻す。
    const bridgeIndex = STAGE4_BRIDGES.findIndex(bridge =>
      z >= bridge.zNorth - 2 && z <= bridge.zSouth + 2,
    );
    let landX = 0;
    let landZ = STAGE4_ISLANDS[0]!.cz + 3;
    let message = 'ちゃぷん！ 岸から もう一度わたろう';
    if (bridgeIndex >= 0) {
      const s = STAGE4_BRIDGES[bridgeIndex]!.scaffold;
      landX = s.cx;
      landZ = s.cz;
      message = '下の足場に落ちた。板をたどって岸へ戻ろう';
    } else if (z < STAGE4_ISLANDS[1]!.cz) {
      landZ = STAGE4_ISLANDS[1]!.cz + 3;
    }
    player.position.set(landX, 0, landZ);
    (window.fieldPartyModels || []).forEach((member: any, i: number) => {
      member.position.set(landX, 0, landZ + 0.6 * (i + 1));
    });
    resetStage4Bridge();
    if (typeof window.showToast === 'function') window.showToast(message);
    return;
  }

  if (!isStage4BridgePosition(x, z)) {
    resetStage4Bridge();
    return;
  }

  const bridgeIndex = getStage4BridgeAt(x, z);
  if (bridgeIndex !== stage4CurrentBridgeIndex) {
    stage4CurrentBridgeIndex = bridgeIndex;
    stage4BridgeElapsedMs = 0;
    stage4BridgeWarningCycle = -1;
    stage4BridgeGustCycle = -1;
  }
  const bridge = bridgeIndex >= 0 ? STAGE4_BRIDGES[bridgeIndex]! : STAGE4_BRIDGES[0]!;

  if (!stage4BridgeWasEntered) {
    stage4BridgeWasEntered = true;
    if (typeof window.showToast === 'function') window.showToast('綱橋！ 風よけの踊り場で横風をしのごう');
  }
  const anchorIndex = getStage4BridgeAnchorIndex(x, z);
  if (anchorIndex >= 0 && stage4LastAnchorIndex !== anchorIndex) {
    if (typeof window.showToast === 'function') {
      window.showToast(`風よけの踊り場 ${anchorIndex + 1}/${STAGE4_ANCHOR_TOTAL}。ここでは横風をしのげる`);
    }
  }
  stage4LastAnchorIndex = anchorIndex;
  stage4BridgeElapsedMs += Math.max(0, dt) * 1000;
  const cycleMs = bridge.cycleMs;
  const cycle = Math.floor(stage4BridgeElapsedMs / cycleMs);
  const phase = stage4BridgeElapsedMs % cycleMs;
  if (phase >= 2100 && phase < 3200 && stage4BridgeWarningCycle !== cycle) {
    stage4BridgeWarningCycle = cycle;
    if (typeof window.showToast === 'function') {
      window.showToast(bridge.windDir > 0 ? '東への横風が来る！' : '西への横風が来る！');
    }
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

    const startX = 0, startZ = STAGE4_ISLANDS[0]!.cz + 3;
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
      // 隠し部屋（北の島の東側）の場所も空けておく。ランダム配置の岩・敵・宝箱が部屋の中に出ないようにする
      { x: 11, z: -21, r: 3.5 },
      { x: STAGE4_BOSS_X, z: STAGE4_BOSS_Z, r: 4 },
      ...STAGE4_BOSS_SCREEN_ROCKS.map(rock => ({ x: rock.x, z: rock.z, r: rock.r })),
    ];

    function isFarEnough(x: number, z: number, minDist: number): boolean {
      return placed.every(p => Math.hypot(p.x - x, p.z - z) >= (minDist + (p.r || 0)));
    }
    function randomOpenSpot(minDist: number, islandIndex?: number): { x: number; z: number } | null {
      let guard = 0;
      while (guard < 800) {
        guard++;
        const x = (Math.random() * 2 - 1) * STAGE4_HALF;
        const z = (Math.random() * 2 - 1) * STAGE4_HALF;
        if (!isStage4IslandPosition(x, z)) continue;
        if (typeof islandIndex === 'number') {
          const island = STAGE4_ISLANDS[islandIndex]!;
          const nx = (x - island.cx) / island.rx;
          const nz = (z - island.cz) / island.rz;
          if (nx * nx + nz * nz > 0.86) continue;
        }
        // 橋の出入口付近には置かない(岩・防波堤などで通行帯が塞がるため)
        if (isStage4BridgeEntranceBlockedZone(x, z)) continue;
        if (isFarEnough(x, z, minDist)) return { x, z };
      }
      return null;
    }

    const scene = window.scene;
    // ボスの門の目隠し岩(入口・中島から門が直視できないようにする)
    STAGE4_BOSS_SCREEN_ROCKS.forEach((rock) => {
      if (typeof window.makeReefRock === 'function' && scene) {
        const mesh = window.makeReefRock(rock.x, rock.z);
        scene.add(mesh);
        stageDecorations.push(mesh);
      }
      obstacles.push({ x: rock.x, z: rock.z, r: rock.r });
    });

    for (let i = 0; i < 18; i++) {
      const spot = randomOpenSpot(3.2, i % STAGE4_ISLANDS.length);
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
    // 2026/12/09 作り直し: 3つの島へ回して配置し、どの島にも敵がいる形にした(総数は14体のまま)
    const stage4MobPool = [14, 11, 12];
    for (let i = 0; i < 14; i++) {
      const spot = randomOpenSpot(2.6, i % STAGE4_ISLANDS.length);
      if (!spot) break;
      placed.push({ x: spot.x, z: spot.z, r: 1.2 });
      spawnEnemy(spot.x, spot.z, [stage4MobPool[i % stage4MobPool.length]!]);
    }

    // 宝箱は島ごとに1個ずつ(総数は3個のまま。IDは従来どおり)
    for (let i = 0; i < 3; i++) {
      const spot = randomOpenSpot(2.6, i % STAGE4_ISLANDS.length);
      if (!spot) break;
      placed.push({ x: spot.x, z: spot.z, r: 1.2 });
      spawnChest(spot.x, spot.z, false, `stage4-chest-${i}`);
    }

    // 釣り場の周囲に短い防波堤を置き、魚を釣ると中央の海路が開く。
    // ボスへの本線を塞がない寄り道ルートとして中島に置く。
    {
      const fishingSpot = randomOpenSpot(3.0, 1);
      if (fishingSpot && typeof placeMazeFishingGate === 'function') {
        placed.push({ x: fishingSpot.x, z: fishingSpot.z, r: 2.4 });
        placeMazeFishingGate(fishingSpot.x, fishingSpot.z, [
          { cx: fishingSpot.x - 1.45, cz: fishingSpot.z, w: 0.5, d: 3.0 },
          { cx: fishingSpot.x + 1.45, cz: fishingSpot.z, w: 0.5, d: 3.0 },
        ]);
      }
    }

    {
      const spot = randomOpenSpot(2.6, 2);
      if (spot) {
        placed.push({ x: spot.x, z: spot.z, r: 1.2 });
        placeHiddenStageSecret(spot.x, spot.z, { kind: 'chest', id: 'stage4-secret-chest' });
      }
    }

    {
      const spot = randomOpenSpot(2.6, 1);
      if (spot) {
        placed.push({ x: spot.x, z: spot.z, r: 1.2 });
        spawnCorridorEntrance(spot.x, spot.z, 4);
      }
    }

    {
      const spot = randomOpenSpot(2.4, 0);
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

    spawnBossGate(STAGE4_BOSS_X, STAGE4_BOSS_Z, {
      label: 'ケガ二マンが 待ちうけている…！ すすみますか？',
      desc:  'この先に入ると、たおすまで もどれません',
    });

    // 2026/12/03 修正(de): ステージ4はグリッド迷路ではないため spawnStageMonsterDialogues
    // (grid必須)では配置できなかった。空き地に直接ペアを置く。
    {
      const spot = randomOpenSpot(2.6, 1);
      if (spot && typeof spawnFriendlyPairAt === 'function') {
        placed.push({ x: spot.x, z: spot.z, r: 1.2 });
        spawnFriendlyPairAt(4, 0, spot.x, spot.z);
      }
    }

    // 隠し部屋（自立式。壁が無い海のステージなので部屋自体を4面の壁で建てる）。
    // 北の島の東側、ひび割れた壁は南向き（島の中心・橋のほうを向く）。
    if (typeof spawnHiddenRoomFreestanding === 'function') spawnHiddenRoomFreestanding(4, 0, 11, -21, 'S');
  });
  if (typeof window.showDialogueOnce === 'function' && typeof window.STORY !== 'undefined' && window.STORY.stage4Intro) {
    if (typeof window.scopedStoryTimeout === 'function') {
      window.scopedStoryTimeout(() => window.showDialogueOnce('stage4-intro', window.STORY.stage4Intro), 350);
    }
  }
}
window.setupStage4 = setupStage4;
