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
// 2026/12/10 修正(実機指摘「判定が厳しい」): 橋板の見た目の半幅は0.95なのに
// 安全判定は0.72しかなく、板の上に見えても縁で落下していた。見た目いっぱいまで
// 安全にし、さらに足場・戻り板の判定へ余裕(マージン)を足して、縁に多少
// はみ出しても落ちない形にした。
const STAGE4_BRIDGE_MAX_OFFSET = 1.0;
const STAGE4_SAFE_MARGIN = 0.3;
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
    // 2026/12/10 修正(実機動画): 戻り板の南端(z=19.5)が南の島の安全範囲
    // (x=-11.5 では z>=20.3)へ届かず、足場から岸へ戻れなかった。
    // 板を島の内側まで伸ばして確実に接続する。connector は足場と橋を
    // つなぐ横板で、足場から橋へも段差なく上がれるようにする。
    returnPlank: { x: -11.5, zSouth: 21.6, zNorth: 13 },
    connector: { cx: -9.4, cz: 13, hw: 1.1, hl: 1.3 },
  },
  {
    x: 9, zSouth: -3.5, zNorth: -16, anchors: [-7, -11.5],
    windDir: -1, windStrength: 1.3, cycleMs: 6000,
    scaffold: { cx: 12.5, cz: -9.5, hw: 1.8, hl: 4.5 },
    // 同上: 中島の安全範囲は x=12.5 で z>=-2.25。旧 zSouth=-4 では届かなかった。
    returnPlank: { x: 12.5, zSouth: -1.2, zNorth: -9.5 },
    connector: { cx: 10.0, cz: -9.5, hw: 1.1, hl: 1.3 },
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
// 2026/12/10 修正(実機指摘): 足場が橋と同じ茶色で戻り道が読み取れなかった。
// 足場は明るい板色にし、戻り道には黄色い矢印と岸側の旗で目印を付ける。
const STAGE4_SCAFFOLD_MATERIAL = new THREE.MeshStandardMaterial({ color: 0xb08a56, roughness: 1 });
const STAGE4_GUIDE_MATERIAL = new THREE.MeshBasicMaterial({ color: 0xffd34d });
const STAGE4_FLAG_MATERIAL = new THREE.MeshBasicMaterial({ color: 0xe8483f, side: THREE.DoubleSide });

let stage4BridgeElapsedMs = 0;
let stage4BridgeWasEntered = false;
let stage4BridgeWarningCycle = -1;
let stage4BridgeGustCycle = -1;
let stage4LastAnchorIndex = -1;
let stage4CurrentBridgeIndex = -1;
// 案A(落下なし): 直近の安全位置。海へ出ようとしたらここを基準に縁で止める。
let stage4LastSafeX = NaN;
let stage4LastSafeZ = NaN;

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
    if (Math.abs(x - s.cx) <= s.hw + STAGE4_SAFE_MARGIN
      && Math.abs(z - s.cz) <= s.hl + STAGE4_SAFE_MARGIN) return true;
    const c = bridge.connector;
    if (Math.abs(x - c.cx) <= c.hw + STAGE4_SAFE_MARGIN
      && Math.abs(z - c.cz) <= c.hl + STAGE4_SAFE_MARGIN) return true;
    const p = bridge.returnPlank;
    return Math.abs(x - p.x) <= STAGE4_BRIDGE_MAX_OFFSET + STAGE4_SAFE_MARGIN
      && z >= Math.min(p.zSouth, p.zNorth) - 0.2 && z <= Math.max(p.zSouth, p.zNorth) + 0.2;
  });
}

function isStage4SafePosition(x: number, z: number): boolean {
  return isStage4IslandPosition(x, z) || isStage4BridgePosition(x, z) || isStage4ScaffoldPosition(x, z);
}

/** 綱橋まわりの床面高さ(橋板の天面0.17、足場・戻り板・横板も各天面)。共通地面高さ判定用。 */
function stage4BridgeHeightAt(x: number, z: number): number {
  if (typeof currentStageNo !== 'undefined' && currentStageNo !== 4) return 0;
  if (typeof currentMapMode !== 'undefined' && currentMapMode !== 'stage') return 0;
  let h = 0;
  for (const bridge of STAGE4_BRIDGES) {
    if (z >= bridge.zNorth && z <= bridge.zSouth) {
      const halfW = bridge.anchors.some(anchorZ => Math.abs(z - anchorZ) <= STAGE4_BRIDGE_ANCHOR_HALF_LENGTH)
        ? 1.7 : 0.95; // 踊り場の板は幅3.4、通常の板は幅1.9
      if (Math.abs(x - bridge.x) <= halfW) h = Math.max(h, 0.17);
    }
    const s = bridge.scaffold;
    if (Math.abs(x - s.cx) <= s.hw && Math.abs(z - s.cz) <= s.hl) h = Math.max(h, 0.14);
    const c = bridge.connector;
    if (Math.abs(x - c.cx) <= c.hw && Math.abs(z - c.cz) <= c.hl) h = Math.max(h, 0.16);
    const p = bridge.returnPlank;
    if (Math.abs(x - p.x) <= 0.85
      && z >= Math.min(p.zSouth, p.zNorth) && z <= Math.max(p.zSouth, p.zNorth)) h = Math.max(h, 0.15);
  }
  return h;
}
if (typeof window !== 'undefined') (window as any).stage4BridgeHeightAt = stage4BridgeHeightAt;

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
  // 2026/12/10 変更(案A: 落下なし): 風は橋から落とす力ではなく、
  // 横へ少し押して進みを遅らせる程度に弱めた。縁では落下せず止まる。
  const gust = phase >= 3200 && phase < 4400 ? bridge.windDir * bridge.windStrength * 0.55 : 0;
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
    // 足場の縁取り(橋と色が紛れないよう、足場の輪郭を明るくする)
    const trimMat = STAGE4_GUIDE_MATERIAL;
    ([[0, -s.hl, s.hw * 2 + 0.2, 0.18], [0, s.hl, s.hw * 2 + 0.2, 0.18],
     [-s.hw, 0, 0.18, s.hl * 2 + 0.2], [s.hw, 0, 0.18, s.hl * 2 + 0.2]] as [number, number, number, number][]).forEach(([ox, oz, w, d]) => {
      const trim = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, d), trimMat);
      trim.position.set(s.cx + ox, 0.16, s.cz + oz);
      group.add(trim);
    });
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
    // 足場と橋をつなぐ横板(足場から橋へ段差なく上がれる)
    const c = bridge.connector;
    const connector = new THREE.Mesh(
      new THREE.BoxGeometry(c.hw * 2, 0.14, c.hl * 2),
      STAGE4_SCAFFOLD_MATERIAL,
    );
    connector.position.set(c.cx, 0.09, c.cz);
    connector.castShadow = false;
    connector.receiveShadow = false;
    group.add(connector);
    // 戻り道の矢印: 戻り板の上では岸(南)向き、横板の上では橋向き
    const arrowGeo = new THREE.ConeGeometry(0.34, 0.8, 3);
    arrowGeo.scale(1, 0.22, 1);
    arrowGeo.rotateX(Math.PI / 2); // 先端を+z(南)へ向ける
    const addArrow = (ax: number, az: number, rotY: number) => {
      const arrow = new THREE.Mesh(arrowGeo, STAGE4_GUIDE_MATERIAL);
      arrow.rotation.y = rotY;
      arrow.position.set(ax, 0.18, az);
      group.add(arrow);
    };
    const plankSouth = Math.max(p.zSouth, p.zNorth);
    const plankNorth = Math.min(p.zSouth, p.zNorth);
    for (let az = plankNorth + 1.2; az < plankSouth - 0.4; az += 1.7) {
      addArrow(p.x, az, 0); // +z(岸)向き
    }
    addArrow(c.cx, c.cz, bridge.x > c.cx ? Math.PI / 2 : -Math.PI / 2);
    // 岸側の目印の旗(戻り板の南端)
    const flagPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.08, 2.4, 5),
      STAGE4_ROPE_MATERIAL,
    );
    flagPole.position.set(p.x + 0.9, 1.2, plankSouth - 0.4);
    group.add(flagPole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.55), STAGE4_FLAG_MATERIAL);
    flag.position.set(p.x + 1.4, 2.15, plankSouth - 0.4);
    group.add(flag);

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
  stage4LastSafeX = NaN;
  stage4LastSafeZ = NaN;
}

function updateStage4RopeBridge(dt: number): void {
  if (currentStageNo !== 4 || currentMapMode !== 'stage') return;
  const player = window.player;
  if (!player) return;

  const x = player.position.x;
  const z = player.position.z;
  if (!isStage4SafePosition(x, z)) {
    // 2026/12/10 変更(案A: 落下なし、ユーザー決定): 橋や島の縁から
    // 海へは出られず、縁で止まる。軸ごとに安全な成分だけ残すので、
    // 縁に沿って滑るように進める。落下・足場へのテレポートは廃止。
    if (Number.isFinite(stage4LastSafeX) && Number.isFinite(stage4LastSafeZ)) {
      if (isStage4SafePosition(x, stage4LastSafeZ)) {
        player.position.z = stage4LastSafeZ;
      } else if (isStage4SafePosition(stage4LastSafeX, z)) {
        player.position.x = stage4LastSafeX;
      } else {
        player.position.x = stage4LastSafeX;
        player.position.z = stage4LastSafeZ;
      }
    }
    return;
  }
  stage4LastSafeX = x;
  stage4LastSafeZ = z;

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
    if (typeof window.showToast === 'function') window.showToast('綱橋。横風が吹く');
  }
  const anchorIndex = getStage4BridgeAnchorIndex(x, z);
  if (anchorIndex >= 0 && stage4LastAnchorIndex !== anchorIndex) {
    if (typeof window.showToast === 'function') {
      window.showToast(`風よけの踊り場 ${anchorIndex + 1}/${STAGE4_ANCHOR_TOTAL}。横風を受けない`);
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
      window.showToast(bridge.windDir > 0 ? '東への横風' : '西への横風');
    }
  }
  if (phase >= 3200 && phase < 4400 && stage4BridgeGustCycle !== cycle) {
    stage4BridgeGustCycle = cycle;
    if (typeof window.showToast === 'function') window.showToast('横風。進みが遅くなる');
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
    // 2026/12/11 修正(ストーリー発火監査): 空き地が見つからないと村人・宝箱・
    // 秘密の宝箱などが静かに消えていた(seedによって秘密の宝箱が欠落)。
    // 必須の配置は距離を緩めて再試行し、欠落しないようにする。
    function randomOpenSpotRetry(minDist: number, islandIndex?: number): { x: number; z: number } | null {
      return randomOpenSpot(minDist, islandIndex)
        || randomOpenSpot(Math.max(1.4, minDist - 0.8), islandIndex)
        || randomOpenSpot(1.0, islandIndex);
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
      const spot = randomOpenSpotRetry(2.6, i % STAGE4_ISLANDS.length);
      if (!spot) break;
      placed.push({ x: spot.x, z: spot.z, r: 1.2 });
      spawnEnemy(spot.x, spot.z, [stage4MobPool[i % stage4MobPool.length]!]);
    }

    // 宝箱は3個(総数とIDは従来どおり)。2026/12/10 変更(案A): 落下先だった
    // 下の足場は橋からの枝道になり、真ん中の宝箱(stage4-chest-1)は
    // 西の橋の足場へ置く。横板から足場へ渡って取りに行く寄り道になる。
    for (let i = 0; i < 3; i++) {
      if (i === 1) {
        const s = STAGE4_BRIDGES[0]!.scaffold;
        const spot = { x: s.cx - 0.6, z: s.cz + 3.0 };
        placed.push({ x: spot.x, z: spot.z, r: 1.2 });
        spawnChest(spot.x, spot.z, false, `stage4-chest-${i}`);
        continue;
      }
      const spot = randomOpenSpotRetry(2.6, i % STAGE4_ISLANDS.length);
      if (!spot) continue;
      placed.push({ x: spot.x, z: spot.z, r: 1.2 });
      spawnChest(spot.x, spot.z, false, `stage4-chest-${i}`);
    }

    // 釣り場の周囲に短い防波堤を置き、魚を釣ると中央の海路が開く。
    // ボスへの本線を塞がない寄り道ルートとして中島に置く。
    {
      const fishingSpot = randomOpenSpotRetry(3.0, 1);
      if (fishingSpot && typeof placeMazeFishingGate === 'function') {
        placed.push({ x: fishingSpot.x, z: fishingSpot.z, r: 2.4 });
        placeMazeFishingGate(fishingSpot.x, fishingSpot.z, [
          { cx: fishingSpot.x - 1.45, cz: fishingSpot.z, w: 0.5, d: 3.0 },
          { cx: fishingSpot.x + 1.45, cz: fishingSpot.z, w: 0.5, d: 3.0 },
        ]);
      }
    }

    {
      const spot = randomOpenSpotRetry(2.6, 2);
      if (spot) {
        placed.push({ x: spot.x, z: spot.z, r: 1.2 });
        placeHiddenStageSecret(spot.x, spot.z, { kind: 'chest', id: 'stage4-secret-chest' });
      }
    }

    {
      const spot = randomOpenSpotRetry(2.6, 1);
      if (spot) {
        placed.push({ x: spot.x, z: spot.z, r: 1.2 });
        spawnCorridorEntrance(spot.x, spot.z, 4);
      }
    }

    {
      const spot = randomOpenSpotRetry(2.4, 0);
      if (spot && typeof spawnVillagerNPC === 'function' && typeof window.getVillageDialogueLines === 'function') {
        placed.push({ x: spot.x, z: spot.z, r: 1.2 });
        spawnVillagerNPC(spot.x, spot.z, () => window.getVillageDialogueLines(4), '年老いた漁師'); // 周DG: 話しかけた時点のクリア状態で出す(セーブ置き換え境界)
        if (typeof window.makeReefRock === 'function' && scene) {
          const rock = window.makeReefRock(spot.x + 0.8, spot.z + 0.8);
          scene.add(rock);
          stageDecorations.push(rock);
          obstacles.push({ x: spot.x + 0.8, z: spot.z + 0.8, r: 1.0 });
        }
      }
    }

    spawnBossGate(STAGE4_BOSS_X, STAGE4_BOSS_Z, {
      label: 'ケガ二マンが 待ちうけている……！ すすみますか？',
      desc:  'この先に入ると、たおすまで もどれません',
    });

    // 2026/12/03 修正(de): ステージ4はグリッド迷路ではないため spawnStageMonsterDialogues
    // (grid必須)では配置できなかった。空き地に直接ペアを置く。
    {
      const spot = randomOpenSpotRetry(2.6, 1);
      if (spot && typeof spawnFriendlyPairAt === 'function') {
        placed.push({ x: spot.x, z: spot.z, r: 1.2 });
        spawnFriendlyPairAt(4, 0, spot.x, spot.z);
      }
    }

    // 2026/12/14 追加(全ステージ点検): 回復スポットが無かったため、中島に
    // 1つ足す。配置台帳(placed)へ登録し、敵・宝箱・門・橋の出入口と
    // 重ならない空き地に置く(回復の数値は既存ステージと同じ spawnHealSpot)。
    {
      const spot = randomOpenSpotRetry(2.6, 1);
      if (spot) {
        placed.push({ x: spot.x, z: spot.z, r: 1.2 });
        spawnHealSpot(spot.x, spot.z);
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
