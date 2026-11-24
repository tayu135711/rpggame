/* =========================================================
   maze-render.js — 迷路: プロシージャルテクスチャ・松明・座標変換・ミニマップ
   (旧 maze.js を分割 / 2026/08/03 リファクタ)
   依存: THREE, config.js
   読み込み順: config.js → ... → models-*.js(旧models.js。2026/08/11分割: common→trainer→scenery→stage1→stage2-3→stage4-5→stage6〜9→enemy-types) →
        maze-render.js → maze-generate.js → maze-stage1〜5.js → party.js → ...
========================================================= */

/* ---- 迷路のステージ別タイルテーマ ---- */
interface MazeVisualTheme {
  name: string;
  wall: string;
  floor: string;
  mortar: string;
  shade: string;
  light: string;
  accent: string;
  pattern: 'brick' | 'moss' | 'sand' | 'wave' | 'ice' | 'shell' | 'ember' | 'pastry' | 'royal' | 'crystal' | 'shrine' | 'berry';
  wallShape: 'frosting' | 'bamboo' | 'dune' | 'coral' | 'ice-spire' | 'shell-ridge' | 'flame' | 'bread' | 'battlement' | 'shrine-roof' | 'crystal' | 'canopy' | 'berry-arch';
}

const MAZE_VISUAL_THEMES: Record<number, MazeVisualTheme> = {
  1:  { name: 'おかしのしま', wall: '#efb9a2', floor: '#d99a61', mortar: '#8b5146', shade: '#c98270', light: '#ffe1bc', accent: '#fff0d4', pattern: 'pastry', wallShape: 'frosting' },
  2:  { name: 'わがしのしま', wall: '#73b866', floor: '#4d8c57', mortar: '#315b3c', shade: '#548d50', light: '#a9db7c', accent: '#e5c27b', pattern: 'moss', wallShape: 'bamboo' },
  3:  { name: 'フルーツパーラー', wall: '#f0c35c', floor: '#e58a4d', mortar: '#9e533d', shade: '#d89347', light: '#ffe28a', accent: '#ee6d73', pattern: 'sand', wallShape: 'dune' },
  4:  { name: 'カニ軍団のしま', wall: '#55b8cb', floor: '#287f9e', mortar: '#20566e', shade: '#398ba4', light: '#a6e5df', accent: '#ff8b67', pattern: 'wave', wallShape: 'coral' },
  5:  { name: '海の精霊のしま', wall: '#a5e3eb', floor: '#648ac4', mortar: '#405b96', shade: '#80bdd7', light: '#e0ffff', accent: '#c4aaff', pattern: 'ice', wallShape: 'ice-spire' },
  6:  { name: '魚介のしま', wall: '#d9a968', floor: '#4b9b9d', mortar: '#37686c', shade: '#b67c4d', light: '#f5d795', accent: '#d7f0c2', pattern: 'shell', wallShape: 'shell-ridge' },
  7:  { name: 'やきもののしま', wall: '#d76b42', floor: '#873e32', mortar: '#542d2b', shade: '#a84a37', light: '#ffb35d', accent: '#ffe084', pattern: 'ember', wallShape: 'flame' },
  8:  { name: 'パンのしま', wall: '#efc77a', floor: '#cf9050', mortar: '#96603e', shade: '#d5a35b', light: '#fff0b2', accent: '#e88e9c', pattern: 'pastry', wallShape: 'bread' },
  9:  { name: 'カニのおしろ', wall: '#9b91bd', floor: '#685a86', mortar: '#433d67', shade: '#756997', light: '#d7c9f0', accent: '#e9a1a2', pattern: 'royal', wallShape: 'battlement' },
  10: { name: '祭壇のま', wall: '#8d72af', floor: '#51467d', mortar: '#332c58', shade: '#69558e', light: '#c4a4e8', accent: '#f2b5d5', pattern: 'shrine', wallShape: 'shrine-roof' },
  11: { name: '深淵のしま', wall: '#7656a0', floor: '#334f82', mortar: '#282a58', shade: '#493b7b', light: '#9f8be0', accent: '#66d5d1', pattern: 'crystal', wallShape: 'crystal' },
  12: { name: '森のしま', wall: '#79ad5b', floor: '#527b43', mortar: '#344d36', shade: '#5e8c48', light: '#c2d979', accent: '#edc66b', pattern: 'moss', wallShape: 'canopy' },
  13: { name: 'ベリーのしま', wall: '#c27691', floor: '#785171', mortar: '#51394f', shade: '#995b78', light: '#f2b1ad', accent: '#f4d18c', pattern: 'berry', wallShape: 'berry-arch' },
};

const wallMat = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 1 });

/** フィールド敵が参照するモンスター定義の最小形 */
interface MazeEnemyType extends EnemyTypeLike {
  name: string;
  baseHp: number;
  atk?: number;
  build: (opts?: Record<string, unknown>) => any;
  element?: ElementKey;
  fleeResistance?: number;
  battleScale?: number;
}

/** 迷路上で管理する敵個体の共通形 */
interface MazeEnemy {
  mesh: any;
  type: MazeEnemyType;
  hp: number;
  maxHp: number;
  alive: boolean;
  isBoss?: boolean;
  isGuardBoss?: boolean;
  isMimic?: boolean;
  wasChasing?: boolean;
  visionRange?: number;
  visionAngle?: number;
  wanderTarget?: any;
  wanderTimer: number;
  isDiscountSticker?: boolean;
  chaseSpeedMult?: number;
  displayLevel?: number;
  enemyTypeIdx?: number;
  [key: string]: unknown;
}

interface MazeChest {
  mesh: any;
  opened: boolean;
  promptAnswered?: boolean;
  isGolden: boolean;
  id: string | null;
  isMimic: boolean;
  isBossReward: boolean;
}

interface MazeBossGate {
  mesh: any;
  x: number | null;
  z: number | null;
  triggered: boolean;
  promptOpen: boolean;
  promptAnswered: boolean;
  kind: string;
  label: string;
  desc: string;
  nextAction: () => void;
}

interface MazeSwitchButton {
  mesh: any;
  x: number;
  z: number;
  groupId: string | number;
  pressed: boolean;
  id?: string | null;
}

interface MazeSwitchGate {
  handle: any;
  groupId: string | number;
  requiredCount: number;
  opened: boolean;
}

interface MazeStageSecret {
  x: number;
  z: number;
  mesh: any;
  resolved: boolean;
  kind?: string;
  id?: string | null;
  allowedIndices?: number[];
  [key: string]: unknown;
}

interface MazeHealSpot {
  mesh: any;
  promptOpen: boolean;
  promptAnswered: boolean;
}

interface MazeCorridorEntrance {
  mesh: any;
  stageNo: number;
  spawnY: number;
  promptOpen?: boolean;
  promptAnswered?: boolean;
}

interface MazeVillagerNPC {
  mesh: any;
  dialogueLines: any;
  cooldownUntil: number;
}

/* ---------------------------------------------------------
   苔むした石だたみ風テクスチャ (プロシージャル生成・外部画像なし)
--------------------------------------------------------- */
function createStoneTexture(theme: MazeVisualTheme, wall: boolean): any {
  const size = 256;
  const cvs  = document.createElement('canvas');
  cvs.width = size; cvs.height = size;
  const ctx = cvs.getContext('2d');
  if (!ctx) return null;

  const base = wall ? theme.wall : theme.floor;
  const tileW = wall ? 48 : 40;
  const tileH = wall ? 32 : 40;
  ctx.fillStyle = theme.mortar;
  ctx.fillRect(0, 0, size, size);
  const hash = (x: number, y: number) => {
    const n = Math.sin((x + 1) * 127.1 + (y + 3) * 311.7) * 43758.5453;
    return n - Math.floor(n);
  };
  for (let y = 0; y < size; y += tileH) {
    const row = Math.floor(y / tileH);
    const offset = wall && row % 2 ? tileW / 2 : 0;
    for (let x = -tileW; x < size + tileW; x += tileW) {
      const col = Math.floor((x + offset) / tileW);
      const left = x + offset + 2;
      const top = y + 2;
      const width = tileW - 4;
      const height = tileH - 4;
      const variation = hash(col, row);
      ctx.fillStyle = variation > 0.72 ? theme.light : variation < 0.22 ? theme.shade : base;
      ctx.fillRect(left, top, width, height);
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(left, top, width, Math.max(2, tileH * 0.08));
      ctx.fillStyle = 'rgba(0,0,0,0.13)';
      ctx.fillRect(left, top + height - 3, width, 3);

      if (hash(col + 11, row + 7) > 0.83) {
        ctx.fillStyle = theme.accent;
        if (theme.pattern === 'wave') {
          ctx.globalAlpha = 0.48;
          ctx.beginPath();
          ctx.arc(left + width / 2, top + height / 2, Math.min(width, height) * 0.24, 0.15, Math.PI - 0.15);
          ctx.lineWidth = 3;
          ctx.stroke();
          ctx.globalAlpha = 1;
        } else if (theme.pattern === 'ice' || theme.pattern === 'crystal') {
          ctx.globalAlpha = 0.5;
          ctx.beginPath();
          ctx.moveTo(left + width * 0.5, top + height * 0.24);
          ctx.lineTo(left + width * 0.7, top + height * 0.5);
          ctx.lineTo(left + width * 0.5, top + height * 0.76);
          ctx.lineTo(left + width * 0.3, top + height * 0.5);
          ctx.closePath();
          ctx.fill();
          ctx.globalAlpha = 1;
        } else if (theme.pattern === 'moss' || theme.pattern === 'berry') {
          ctx.globalAlpha = 0.5;
          ctx.beginPath();
          ctx.arc(left + width * (0.25 + hash(col, row + 19) * 0.5), top + height * 0.58, Math.min(width, height) * 0.12, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
        } else {
          ctx.globalAlpha = 0.45;
          ctx.fillRect(left + width * 0.3, top + height * 0.35, width * 0.4, Math.max(2, height * 0.12));
          ctx.globalAlpha = 1;
        }
      }
    }
  }

  const tex = new THREE.CanvasTexture(cvs);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

let activeMazeThemeStage = 1;
let wallStoneTexture = createStoneTexture(MAZE_VISUAL_THEMES[1]!, true);
if (wallStoneTexture) {
  wallStoneTexture.repeat.set(1.4, 1);
  wallMat.map = wallStoneTexture;
  wallMat.needsUpdate = true;
}

const mazeColsConst = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
const mazeRowsConst = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
const mazeCellConst = typeof window.CELL === 'number' ? window.CELL : 4;

let mazeFloorTexture = createStoneTexture(MAZE_VISUAL_THEMES[1]!, false);
if (mazeFloorTexture) {
  mazeFloorTexture.repeat.set(mazeColsConst * 0.9, mazeRowsConst * 0.9);
}
const mazeFloorMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: mazeFloorTexture || undefined, roughness: 1 });
let mazeFloorMesh: any = null;
let mazeThemeNeedsColorRefresh = false;

/* ---------------------------------------------------------
   Kenney stage environment
   床・壁・テーマ小物はステージ番号からKenney GLBを選ぶ。迷路のセル、
   壁コリジョン、敵や宝箱の座標はこの層から参照しない。
--------------------------------------------------------- */
interface StageKenneyVisualSet {
  floor: string;
  wall: string;
  props: string[];
}

const STAGE_KENNEY_VISUALS: Record<number, StageKenneyVisualSet> = {
  1:  { floor: 'nature/ground_grass.glb', wall: 'building/wall-low.glb', props: ['food/apple.glb', 'forest/tree-high.glb'] },
  2:  { floor: 'nature/ground_grass.glb', wall: 'nature/cliff_block_stone.glb', props: ['food/orange.glb', 'nature/tree_oak.glb'] },
  3:  { floor: 'building/floor.glb', wall: 'building/wall.glb', props: ['food/cake.glb', 'food/apple.glb'] },
  4:  { floor: 'platformer/platform.glb', wall: 'platformer/platform-fortified.glb', props: ['platformer/barrel.glb', 'platformer/tree-pine.glb'] },
  5:  { floor: 'platformer/platform.glb', wall: 'building/wall-window-square.glb', props: ['nature/rock_largeA.glb', 'forest/rocks-high.glb'] },
  6:  { floor: 'platformer/platform.glb', wall: 'building/wall-doorway-wide-square.glb', props: ['platformer/crate.glb', 'platformer/barrel.glb'] },
  7:  { floor: 'retro-fantasy/floor.glb', wall: 'retro-fantasy/wall-fortified.glb', props: ['food/bread.glb', 'retro-fantasy/barrels.glb'] },
  8:  { floor: 'retro-fantasy/floor.glb', wall: 'building/wall.glb', props: ['food/pie.glb', 'food/bread.glb'] },
  9:  { floor: 'castle/ground.glb', wall: 'castle/wall.glb', props: ['castle/tower-square.glb', 'food/cake.glb'] },
  10: { floor: 'dungeon/floor.glb', wall: 'dungeon/wall.glb', props: ['dungeon/column.glb', 'dungeon/gate.glb'] },
  11: { floor: 'dungeon/floor.glb', wall: 'retro-fantasy/wall-fortified.glb', props: ['retro-fantasy/column.glb', 'retro-fantasy/tower.glb'] },
  12: { floor: 'nature/ground_grass.glb', wall: 'nature/cliff_block_stone.glb', props: ['forest/tree-high.glb', 'food/mushroom.glb'] },
  13: { floor: 'nature/ground_grass.glb', wall: 'nature/cliff_block_stone.glb', props: ['nature/plant_bushLarge.glb', 'food/candy-bar.glb'] },
  14: { floor: 'castle/ground.glb', wall: 'castle/wall.glb', props: ['castle/tower-square-mid.glb', 'castle/tower-square-roof.glb'] },
  15: { floor: 'retro-fantasy/floor.glb', wall: 'retro-fantasy/wall-fortified.glb', props: ['retro-fantasy/tower.glb', 'nature/rock_largeA.glb'] },
  16: { floor: 'castle/ground.glb', wall: 'castle/wall-doorway.glb', props: ['castle/tower-square.glb', 'food/candy-bar.glb'] },
  101: { floor: 'platformer/platform.glb', wall: 'urban/wall-a-garage.glb', props: ['platformer/crate.glb', 'platformer/barrel.glb'] },
  102: { floor: 'building/floor.glb', wall: 'urban/wall-a-flat.glb', props: ['platformer/crate.glb', 'retro-fantasy/detail-crate.glb'] },
};

const stageKenneyLoader: any = (THREE as any).GLTFLoader
  ? new (THREE as any).GLTFLoader()
  : null;
const stageKenneyModelCache: Record<string, Promise<any | null>> = {};

function prepareStageKenneyModel(root: any, targetHeight: number): any {
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  if (size.y > 0.001) root.scale.setScalar(targetHeight / size.y);
  root.position.x -= center.x * root.scale.x;
  root.position.z -= center.z * root.scale.z;
  root.position.y -= box.min.y * root.scale.y;
  root.traverse((child: any) => {
    if (!child.isMesh) return;
    child.castShadow = true;
    child.receiveShadow = true;
    if (child.material) {
      child.material = Array.isArray(child.material)
        ? child.material.map((mat: any) => mat.clone ? mat.clone() : mat)
        : (child.material.clone ? child.material.clone() : child.material);
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      materials.forEach((mat: any) => {
        // 景観用Kenney素材は金属反射よりも、ステージ照明下の色再現を優先する。
        if (mat && typeof mat.metalness === 'number') mat.metalness = Math.min(mat.metalness, 0.08);
        if (mat && typeof mat.roughness === 'number') mat.roughness = Math.max(mat.roughness, 0.72);
      });
    }
  });
  return root;
}

function loadKenneyStageModel(path: string, targetHeight: number): Promise<any | null> {
  const key = `${path}|${targetHeight}`;
  if (stageKenneyModelCache[key]) return stageKenneyModelCache[key];
  stageKenneyModelCache[key] = new Promise((resolve) => {
    if (!stageKenneyLoader) { resolve(null); return; }
    stageKenneyLoader.load(`images/models/stages/${path}`, (result: any) => {
      resolve(prepareStageKenneyModel(result.scene || result.scenes?.[0], targetHeight));
    }, undefined, () => resolve(null));
  });
  return stageKenneyModelCache[key];
}

function cloneKenneyStageModel(source: any): any {
  const clone = source.clone(true);
  clone.userData.kenneySharedGeometry = true;
  clone.traverse((child: any) => {
    if (!child.isMesh || !child.material) return;
    child.userData.kenneySharedGeometry = true;
    child.material = Array.isArray(child.material)
      ? child.material.map((mat: any) => mat.clone ? mat.clone() : mat)
      : (child.material.clone ? child.material.clone() : child.material);
  });
  return clone;
}

function fitKenneyStageFootprint(model: any, width: number, depth: number): void {
  const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
  if (size.x > 0.001) model.scale.x *= width / size.x;
  if (size.z > 0.001) model.scale.z *= depth / size.z;
}

function getStageKenneyVisualSet(stageNo: number): StageKenneyVisualSet {
  return STAGE_KENNEY_VISUALS[stageNo] || STAGE_KENNEY_VISUALS[1]!;
}

function spawnKenneyStageDecorations(stageNo: number, cols: number, rows: number, parent: any): void {
  const set = getStageKenneyVisualSet(stageNo);
  const decoration = new THREE.Group();
  decoration.name = `kenney-stage-${stageNo}-decorations`;
  parent.add(decoration);
  stageDecorations.push(decoration);
  loadKenneyStageModel(set.props[0]!, stageNo >= 14 ? 3.5 : 2.2).then((source) => {
    if (!source) return;
    const radius = Math.max(5, Math.min(cols, rows) * 1.55);
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2 + stageNo * 0.17;
      const model = cloneKenneyStageModel(source);
      model.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
      model.rotation.y = angle + Math.PI / 2;
      model.scale.multiplyScalar(0.62 + (i % 3) * 0.12);
      decoration.add(model);
    }
  });
  loadKenneyStageModel(set.props[1]!, stageNo >= 14 ? 3.0 : 1.8).then((source) => {
    if (!source) return;
    const radius = Math.max(4.5, Math.min(cols, rows) * 1.25);
    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * Math.PI * 2 + 0.4;
      const model = cloneKenneyStageModel(source);
      model.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
      model.rotation.y = i * 1.2;
      model.scale.multiplyScalar(0.58 + (i % 2) * 0.14);
      decoration.add(model);
    }
  });
  spawnKenneySpecialKitSet(stageNo, decoration, Math.max(6, Math.min(cols, rows) * 1.25));
}

function addKenneySpecialClone(parent: any, path: string, height: number, x: number, z: number, scale = 1, rotation = 0): void {
  loadKenneyStageModel(path, height).then((source) => {
    if (!source) return;
    const model = cloneKenneyStageModel(source);
    model.position.set(x, 0, z);
    model.rotation.y = rotation;
    model.scale.multiplyScalar(scale);
    parent.add(model);
  });
}

function spawnKenneySpecialKitSet(stageNo: number, parent: any, radius: number): void {
  if (stageNo === 2) {
    // 鉱山・洞窟: 線路と貨物列車を迷路の外周に沿わせる。
    for (let i = -2; i <= 2; i++) addKenneySpecialClone(parent, 'train/railroad-straight.glb', 0.26, i * 3.0, -radius, 1.1, 0);
    addKenneySpecialClone(parent, 'train/train-locomotive-a.glb', 1.5, -3.4, -radius + 0.25, 0.78, 0);
    addKenneySpecialClone(parent, 'train/train-carriage-box.glb', 1.25, 0.0, -radius + 0.25, 0.78, 0);
    addKenneySpecialClone(parent, 'train/train-carriage-coal.glb', 1.25, 3.0, -radius + 0.25, 0.78, 0);
  } else if (stageNo === 15) {
    // 砂漠要塞: タワーディフェンスの防衛塔と結晶を決戦外周へ。
    for (let i = 0; i < 4; i++) {
      const angle = (i / 4) * Math.PI * 2 + 0.3;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      addKenneySpecialClone(parent, 'tower-defense/tower-round-base.glb', 2.8, x, z, 0.9, angle);
      addKenneySpecialClone(parent, 'tower-defense/tower-round-build-a.glb', 2.2, x, z, 0.9, angle);
    }
    addKenneySpecialClone(parent, 'tower-defense/detail-crystal-large.glb', 2.0, -3.5, -3.0, 0.8, 0.2);
    addKenneySpecialClone(parent, 'tower-defense/detail-crystal-large.glb', 2.0, 3.5, -3.0, 0.8, 1.1);
  } else if (stageNo === 16) {
    // 最終決戦: modular-spaceの回廊・レーザーゲート・宇宙ステーション端末。
    addKenneySpecialClone(parent, 'modular-space/corridor.glb', 2.5, 0, -radius, 1.2, 0);
    addKenneySpecialClone(parent, 'modular-space/gate-lasers.glb', 2.2, 0, -radius + 2.2, 1.0, 0);
    addKenneySpecialClone(parent, 'space/computer-screen.glb', 1.4, -4.0, -2.8, 0.9, 0.2);
    addKenneySpecialClone(parent, 'space/computer.glb', 1.2, 4.0, -2.8, 0.9, -0.2);
    addKenneySpecialClone(parent, 'space/structure-panel.glb', 1.8, -radius, 2.0, 0.9, Math.PI / 2);
    addKenneySpecialClone(parent, 'space/structure-panel.glb', 1.8, radius, 2.0, 0.9, -Math.PI / 2);
  } else if (stageNo === 10 || stageNo === 11) {
    // 試練・回廊: 宇宙モジュールを古代遺跡の異質な中枢として再利用。
    addKenneySpecialClone(parent, 'modular-space/room-large.glb', 3.0, 0, -radius, 0.85, 0);
    addKenneySpecialClone(parent, 'modular-space/cables.glb', 1.4, -radius, 0, 0.9, Math.PI / 2);
  }
}

function spawnKenneyStageLandmark(stageNo: number, cols: number, rows: number): void {
  if (!window.scene || stageNo === 10) return;
  const set = getStageKenneyVisualSet(stageNo);
  const group = new THREE.Group();
  group.name = `kenney-stage-${stageNo}-landmark`;
  const cell = typeof window.CELL === 'number' ? window.CELL : 4;
  group.position.set(cellToWorldX(Math.max(1, cols - 2)), 0, cellToWorldZ(Math.max(1, Math.floor(rows * 0.2))));
  window.scene.add(group);
  stageDecorations.push(group);
  loadKenneyStageModel(set.props[0]!, stageNo >= 14 ? 5.5 : 3.4).then((source) => {
    if (!source) return;
    const model = cloneKenneyStageModel(source);
    model.scale.multiplyScalar(1.2);
    group.add(model);
  });
}

function spawnKenneyVillageDecorations(stageNo: number, half: number): void {
  if (!window.scene) return;
  const set = getStageKenneyVisualSet(stageNo);
  const group = new THREE.Group();
  group.name = `kenney-village-${stageNo}`;
  window.scene.add(group);
  stageDecorations.push(group);
  loadKenneyStageModel(set.props[0]!, 2.4).then((source) => {
    if (!source) return;
    for (let i = 0; i < 4 + (stageNo % 3); i++) {
      const angle = (i / (4 + (stageNo % 3))) * Math.PI * 2 + 0.25;
      const model = cloneKenneyStageModel(source);
      model.position.set(Math.cos(angle) * (half - 2.0), 0, Math.sin(angle) * (half - 2.0));
      model.rotation.y = angle;
      model.scale.multiplyScalar(0.72 + (i % 2) * 0.15);
      group.add(model);
    }
  });
  loadKenneyStageModel(set.props[1]!, 2.0).then((source) => {
    if (!source) return;
    const model = cloneKenneyStageModel(source);
    model.position.set(0, 0, half - 2.4);
    model.scale.multiplyScalar(0.85);
    group.add(model);
  });
}

function spawnKenneyVillageTown(stageNo: number, half: number): void {
  if (!window.scene) return;
  const group = new THREE.Group();
  group.name = `kenney-village-buildings-${stageNo}`;
  window.scene.add(group);
  stageDecorations.push(group);
  const buildingSet = stageNo >= 9 && stageNo <= 16
    ? { wall: 'castle/wall.glb', roof: 'castle/tower-square-roof.glb', door: 'castle/wall-doorway.glb' }
    : { wall: 'building/wall-window-square.glb', roof: 'building/roof-flat-square.glb', door: 'building/wall-doorway-wide-square.glb' };
  Promise.all([
    loadKenneyStageModel(buildingSet.wall, 2.8),
    loadKenneyStageModel(buildingSet.roof, 1.7),
    loadKenneyStageModel(buildingSet.door, 2.8),
  ]).then(([wall, roof, door]) => {
    if (!wall || !roof || !door) return;
    const spots = [[-half + 3.0, -half + 3.0], [half - 3.0, -half + 3.0], [-half + 3.0, half - 3.0], [half - 3.0, half - 3.0]];
    spots.forEach(([x, z], index) => {
      const building = new THREE.Group();
      const body = cloneKenneyStageModel(wall);
      const roofPart = cloneKenneyStageModel(roof);
      const entrance = cloneKenneyStageModel(door);
      body.position.y = 0;
      roofPart.position.y = 2.55;
      entrance.position.set(0, 0, 1.05);
      building.add(body, roofPart, entrance);
      building.position.set(x, 0, z);
      building.rotation.y = index * Math.PI / 2;
      building.scale.multiplyScalar(0.9);
      group.add(building);
    });
  });
}

function spawnKenneyBossArenaDecorations(stageNo: number): void {
  if (!window.scene) return;
  const set = getStageKenneyVisualSet(stageNo);
  const group = new THREE.Group();
  group.name = `kenney-boss-arena-${stageNo}`;
  window.scene.add(group);
  stageDecorations.push(group);
  spawnKenneySpecialKitSet(stageNo, group, 10.5);
  loadKenneyStageModel(set.props[1]!, stageNo >= 14 ? 3.8 : 2.6).then((source) => {
    if (!source) return;
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      const model = cloneKenneyStageModel(source);
      model.position.set(Math.cos(angle) * 10.5, 0, Math.sin(angle) * 10.5);
      model.rotation.y = angle + Math.PI / 2;
      model.scale.multiplyScalar(0.65 + (i % 2) * 0.12);
      group.add(model);
    }
  });
}

function addKenneyWallVisual(container: any, width: number, wallH: number, depth: number, stageNo: number): void {
  const set = getStageKenneyVisualSet(stageNo);
  loadKenneyStageModel(set.wall, wallH).then((source) => {
    if (!source) return;
    const length = Math.max(width, depth);
    const thickness = Math.min(width, depth);
    const tileLength = Math.min(4.0, Math.max(1.6, length));
    const count = Math.max(1, Math.ceil(length / tileLength));
    const actualLength = length / count;
    for (let i = 0; i < count; i++) {
      const model = cloneKenneyStageModel(source);
      fitKenneyStageFootprint(model, actualLength * 1.03, Math.max(0.45, thickness * 1.25));
      model.position.x = -length / 2 + actualLength * (i + 0.5);
      model.position.z = 0;
      container.add(model);
    }
  });
}
(window as any).addKenneyWallVisual = addKenneyWallVisual;

(window as any).loadKenneyStageModel = loadKenneyStageModel;
(window as any).getKenneyStageVisualSet = getStageKenneyVisualSet;
(window as any).spawnKenneyStageLandmark = spawnKenneyStageLandmark;
(window as any).spawnKenneyVillageDecorations = spawnKenneyVillageDecorations;
(window as any).spawnKenneyVillageTown = spawnKenneyVillageTown;
(window as any).spawnKenneyBossArenaDecorations = spawnKenneyBossArenaDecorations;

function applyMazeVisualTheme(stageNo: number): void {
  const theme = (MAZE_VISUAL_THEMES[stageNo] || MAZE_VISUAL_THEMES[1])!;
  if (activeMazeThemeStage !== stageNo) {
    activeMazeThemeStage = stageNo;
    const wallTexture = createStoneTexture(theme, true);
    const floorTexture = createStoneTexture(theme, false);
    if (wallTexture) {
      wallTexture.repeat.set(1.4, 1);
      wallStoneTexture?.dispose();
      wallStoneTexture = wallTexture;
      wallMat.map = wallTexture;
    }
    if (floorTexture) {
      floorTexture.repeat.set(mazeFloorTexture?.repeat.x || mazeColsConst * 0.9, mazeFloorTexture?.repeat.y || mazeRowsConst * 0.9);
      mazeFloorTexture?.dispose();
      mazeFloorTexture = floorTexture;
      mazeFloorMat.map = floorTexture;
    }
    wallMat.needsUpdate = true;
    mazeFloorMat.needsUpdate = true;
  }
  wallMat.color.set(0xffffff);
  mazeFloorMat.color.set(0xffffff);
}
window.applyMazeVisualTheme = applyMazeVisualTheme;

function createMazeWallGeometry(width: number, height: number, depth: number): any {
  const horizontal = Math.max(width, depth);
  const thickness = Math.min(width, depth);
  const theme = (MAZE_VISUAL_THEMES[activeMazeThemeStage] || MAZE_VISUAL_THEMES[1])!;
  const shape = new THREE.Shape();
  const steps = 40;
  const edgeFactor = (t: number) => Math.min(1, t * 5, (1 - t) * 5);
  const topFactor = (t: number) => {
    const wave = (cycles: number, phase = 0) => Math.sin((t * cycles + phase) * Math.PI * 2);
    switch (theme.wallShape) {
      case 'frosting': return 0.78 + 0.14 * (0.5 + 0.5 * wave(3)) - 0.06 * Math.max(0, wave(3) - 0.6);
      case 'bamboo': return 0.78 + 0.2 * Math.pow(Math.max(0, wave(3, 0.25)), 0.55);
      case 'dune': return 0.82 + 0.12 * (0.5 + 0.5 * wave(2, 0.15));
      case 'coral': return 0.76 + 0.21 * Math.pow(Math.max(0, wave(3, 0.12)), 0.7);
      case 'ice-spire': return 0.74 + 0.25 * (1 - Math.abs(2 * ((t * 3) % 1) - 1));
      case 'shell-ridge': return 0.8 + 0.16 * Math.pow(Math.max(0, wave(2, 0.25)), 0.6);
      case 'flame': return 0.76 + 0.24 * Math.pow(Math.max(0, wave(4, 0.18)), 0.45);
      case 'bread': return 0.84 + 0.12 * Math.pow(Math.max(0, wave(2, 0.25)), 0.55);
      case 'battlement': return Math.floor((t * 8) % 2) === 0 ? 1 : 0.78;
      case 'shrine-roof': return 0.82 + 0.16 * Math.pow(Math.max(0, wave(3, 0.25)), 0.75);
      case 'crystal': return 0.72 + 0.28 * (1 - Math.abs(2 * ((t * 4) % 1) - 1));
      case 'canopy': return 0.8 + 0.17 * (0.5 + 0.5 * wave(2, 0.1));
      case 'berry-arch': return 0.8 + 0.17 * Math.pow(Math.max(0, wave(3, 0.25)), 0.8);
    }
  };
  shape.moveTo(-horizontal / 2, 0);
  shape.lineTo(-horizontal / 2, height);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = (t - 0.5) * horizontal;
    const factor = 1 - edgeFactor(t) * (1 - topFactor(t));
    shape.lineTo(x, height * factor);
  }
  shape.lineTo(horizontal / 2, 0);
  shape.closePath();

  const geometry = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  geometry.translate(0, 0, -thickness / 2);
  return geometry;
}
window.createMazeWallGeometry = createMazeWallGeometry;

/** 迷路の広さに合わせた苔石だたみの床を敷く (ステージ開始時に呼ぶ)
 * 2026/09/09 修正(ダンジョン探索刷新 Phase2): 以前はスクリプト読み込み時に一度だけ
 * 計算したmazeColsConst/mazeRowsConst(常に9x9基準)を使っていたため、
 * ステージごとに迷路サイズを変えても床の広さが9x9のまま変わらなかった。
 * 呼び出し時点のwindow.MAZE_COLS/MAZE_ROWSを毎回読み直し、床のテクスチャ繰り返し数・
 * ジオメトリの両方をそのステージのサイズに合わせる。 */
function setupMazeFloor(): void {
  const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : mazeColsConst;
  const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : mazeRowsConst;
  const stageNo = typeof currentStageNo === 'number' ? currentStageNo : 1;
  applyMazeVisualTheme(stageNo);
  mazeThemeNeedsColorRefresh = true;
  // 旧PlaneGeometry+プロシージャルテクスチャ床を廃止し、テーマ別Kenney床タイルへ。
  mazeFloorMesh = new THREE.Group();
  mazeFloorMesh.name = `kenney-maze-floor-${stageNo}`;
  mazeFloorMesh.position.y = 0.01; // 地面との重なり(Zファイティング)を防ぐ
  if (window.scene) window.scene.add(mazeFloorMesh);
  stageDecorations.push(mazeFloorMesh);
  const set = getStageKenneyVisualSet(stageNo);
  loadKenneyStageModel(set.floor, 0.28).then((source) => {
    if (!source) return;
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        const tile = cloneKenneyStageModel(source);
        fitKenneyStageFootprint(tile, mazeCellConst * 1.05, mazeCellConst * 1.05);
        // Kenneyの共通colormapには黒いパレット領域も含まれるため、床を
        // そのままUV展開するとステージ上に黒い三角形が出ることがある。
        // 床だけはテーマ色の単色材質にして、壁・小物のテクスチャ感は残す。
        tile.traverse((child: any) => {
          if (!child.isMesh || !child.material) return;
          const materials = Array.isArray(child.material) ? child.material : [child.material];
          materials.forEach((mat: any) => {
            if (!mat) return;
            if (mat.map) mat.map = null;
            if (mat.color) mat.color.set(MAZE_VISUAL_THEMES[stageNo]?.floor || 0x8f7890);
            mat.needsUpdate = true;
          });
        });
        tile.position.set(cellToWorldX(c), 0, cellToWorldZ(r));
        mazeFloorMesh.add(tile);
      }
    }
  });
  spawnKenneyStageDecorations(stageNo, cols, rows, mazeFloorMesh);
  const landmarkFn = (window as any).spawnKenneyStageLandmark;
  if (typeof landmarkFn === 'function') landmarkFn(stageNo, cols, rows);
}

/* ---- シーン上のオブジェクトリスト (scene は main.js で定義) ---- */
const obstacles: any[]       = []; // 丸型障害物(当たり判定付き装飾岩など)
let   mazeWallMeshes: any[]  = [];
let   mazeWallColliders: MazeWallCollider[] = [];
let   stageDecorations: any[] = [];
let   torches: any[]          = [];
let   chests: MazeChest[]     = [];
let   chestInteractKeyWasDown = false;
let   chestHintUntil = 0;
let   healSpots: MazeHealSpot[] = []; // { mesh, active } — active=trueの間は発動済み(再度離れるとfalseに戻る)
let   bossGate: MazeBossGate | null = null;
let   stageSecrets: MazeStageSecret[] = [];
let   corridorEntrances: MazeCorridorEntrance[] = []; // 学びの回廊の入口 (2026/08/04 追加。16シート) { mesh, stageNo, opened }
let   villagerNPCs: MazeVillagerNPC[] = []; // ステージの村人NPC (2026/08/05 追加、試作) { mesh, dialogueLines, cooldownUntil }
let   currentMapMode: string  = 'stage'; // stage / bossArena
const enemies: MazeEnemy[]   = []; // { mesh, type, hp, maxHp, alive, isBoss, wanderTarget, wanderTimer }

// 2026/08/17 追加(バグ対策): ステージ/フロアが切り替わるたびに増える世代カウンター。
let   mazeSceneGeneration: number = 0;

/**
 * ステージ切り替え時に3Dバッファを解放する。
 */
function disposeStageGeometry(mesh: any): void {
  if (!mesh || typeof mesh.traverse !== 'function') return;
  mesh.traverse((obj: any) => {
    // Kenney GLBのcloneはキャッシュ元とgeometryを共有するため、個別の
    // ステージ切り替えでdisposeすると次のステージの表示まで壊してしまう。
    if (obj.geometry && !obj.userData?.kenneySharedGeometry && typeof obj.geometry.dispose === 'function') obj.geometry.dispose();
  });
}

/**
 * 開封済みの宝箱ID一覧 (2026/07/25 追加)
 */
let openedChestIds: Set<string> = new Set<string>();

/**
 * 押下済みのスイッチボタンID一覧 (2026/09/11 追加)
 * openedChestIdsと同じ考え方: clearStageObjects()では消えないため、学びの回廊(鳥居)から
 * 戻ってステージが再セットアップされても、既に押したボタンは押されたまま復元できる。
 */
let pressedSwitchIds: Set<string> = new Set<string>();

// ものがたりアイテム (2026/07/27 追加。金の宝箱から手に入る、ステージクリアの証)
let storyItems: Set<string> = new Set<string>();

/**
 * ものがたりアイテムを1つ手に入れる。既に持っていれば何も起きない(2重取得防止)。
 */
function collectStoryItem(stageNo: number): { id: string; name: string; desc: string } | null {
  const item = (typeof window.STORY_ITEMS !== 'undefined') ? window.STORY_ITEMS[stageNo] : null;
  if (!item || storyItems.has(item.id)) return null;
  storyItems.add(item.id);
  return item;
}

/**
 * シード付き疑似乱数生成器 (mulberry32)。同じseedなら毎回同じ数列を返す。
 */
function mulberry32(seed: number): () => number {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * fn()の実行中だけ Math.random を指定seedの疑似乱数に差し替える。
 */
function withSeededRandom<T>(seed: number, fn: () => T): T {
  const original = Math.random;
  Math.random = mulberry32(seed);
  try {
    return fn();
  } finally {
    Math.random = original;
  }
}

/* ---------------------------------------------------------
   松明 (迷路の暗がりを照らす明かり)
--------------------------------------------------------- */
/** 松明1本分のモデル+点光源をまとめて生成する */
function buildTorch(): any {
  const g = new THREE.Group();

  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1a, flatShading: true });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 1.1, 6), poleMat);
  pole.position.y = 0.55;
  g.add(pole);

  const bowlMat = new THREE.MeshStandardMaterial({ color: 0x2a2420, flatShading: true });
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.08, 0.14, 8), bowlMat);
  bowl.position.y = 1.12;
  g.add(bowl);

  // 炎 (内側は明るい黄・外側はオレンジの2層 — ブルーム(発光)がかかる明るさにしてある)
  const flameOuter = new THREE.Mesh(
    new THREE.ConeGeometry(0.13, 0.34, 8),
    new THREE.MeshBasicMaterial({ color: 0xff8a30 })
  );
  flameOuter.position.y = 1.34;
  g.add(flameOuter);

  const flameInner = new THREE.Mesh(
    new THREE.ConeGeometry(0.07, 0.22, 8),
    new THREE.MeshBasicMaterial({ color: 0xffe45e })
  );
  flameInner.position.y = 1.32;
  g.add(flameInner);

  // 2026/09/08 修正: 「マップが暗すぎる」との指摘で、松明の明るさ・届く距離を拡張
  // (intensity 1.1→1.35, distance 6.5→8.5, decay 2→1.7でなめらかな減衰に)
  const light = new THREE.PointLight(0xffaa55, 1.35, 8.5, 1.7);
  light.position.y = 1.3;
  g.add(light);

  g.userData.flameOuter = flameOuter;
  g.userData.flameInner = flameInner;
  g.userData.light      = light;
  g.userData.phase      = Math.random() * Math.PI * 2;

  return g;
}

/** 松明をワールド座標(x, z)に設置する */
function spawnTorch(x: number, z: number): void {
  const t = buildTorch();
  t.position.set(x, 0, z);
  if (window.scene) window.scene.add(t);
  torches.push(t);
}

/** 松明の炎のゆらぎアニメーション(毎フレーム呼び出す) */
function updateTorches(): void {
  if (torches.length === 0) return;
  const t0 = performance.now() / 1000;
  for (const torch of torches) {
    const phase = torch.userData.phase;
    const flick = Math.sin(t0 * 9 + phase) * 0.5 + Math.sin(t0 * 17 + phase) * 0.3;
    const s = 1 + flick * 0.12;
    torch.userData.flameOuter.scale.set(s, 1 + flick * 0.18, s);
    torch.userData.flameInner.scale.set(s, 1 + flick * 0.18, s);
    torch.userData.light.intensity = 1.0 + flick * 0.35;
  }
}

/* ---------------------------------------------------------
   座標変換ヘルパー
--------------------------------------------------------- */
function cellToWorldX(c: number): number {
  const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
  const cell = typeof window.CELL === 'number' ? window.CELL : 4;
  return (c - (cols - 1) / 2) * cell;
}
function cellToWorldZ(r: number): number {
  const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
  const cell = typeof window.CELL === 'number' ? window.CELL : 4;
  return (r - (rows - 1) / 2) * cell;
}
/** ワールド座標→迷路のマス目(行・列)に変換する (ミニマップ探索判定用) */
function worldToCell(x: number, z: number): { c: number; r: number } {
  const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
  const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
  const cell = typeof window.CELL === 'number' ? window.CELL : 4;
  return {
    c: Math.round(x / cell + (cols - 1) / 2),
    r: Math.round(z / cell + (rows - 1) / 2),
  };
}

/* ---------------------------------------------------------
   ミニマップ (じわじわ開放方式)
--------------------------------------------------------- */
const minimapWrapEl       = document.getElementById('minimap-wrap') as HTMLElement | null;
const minimapFloorLabelEl = document.getElementById('minimap-floor-label') as HTMLElement | null;
const minimapCanvas       = document.getElementById('minimap-canvas') as HTMLCanvasElement | null;
const minimapCtx          = minimapCanvas ? minimapCanvas.getContext('2d') : null;
const minimapZoomOverlay  = document.getElementById('minimap-zoom-overlay') as HTMLElement | null;
const minimapZoomCanvas   = document.getElementById('minimap-zoom-canvas') as HTMLCanvasElement | null;
const minimapZoomCtx      = minimapZoomCanvas ? minimapZoomCanvas.getContext('2d') : null;

let currentMazeGrid: MazeCell[][] | null = null;   // setupStage時点の grid (壁情報)
let exploredCells: boolean[][]   = [];     // [r][c] = true/false (訪れたことがあるか)
let minimapZoomOpen: boolean  = false;
/** 現在挑戦中のステージ番号 */
let currentStageNo: number | null   = null;
/** つかまえるの残り回数 */
let captureUsesLeft: number  = typeof window.MAX_CAPTURE_USES === 'number' ? window.MAX_CAPTURE_USES : 3;

const btnMinimapZoom = document.getElementById('btn-minimap-zoom');
if (btnMinimapZoom) {
  btnMinimapZoom.addEventListener('click', () => {
    minimapZoomOpen = true;
    if (minimapZoomOverlay) minimapZoomOverlay.style.display = 'flex';
    renderMinimap();
  });
}
const btnMinimapZoomClose = document.getElementById('btn-minimap-zoom-close');
if (btnMinimapZoomClose) {
  btnMinimapZoomClose.addEventListener('click', () => {
    minimapZoomOpen = false;
    if (minimapZoomOverlay) minimapZoomOverlay.style.display = 'none';
  });
}

/** ステージ開始時に呼び出す。探索状況をリセットしてミニマップを表示する */
function resetExploration(grid: MazeCell[][], stageLabel: string): void {
  currentMazeGrid = grid;
  exploredCells = [];
  const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
  const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
  for (let r = 0; r < rows; r++) exploredCells.push(new Array(cols).fill(false));
  if (exploredCells[0]) exploredCells[0][0] = true; // スタート地点はあらかじめ見えている
  if (minimapFloorLabelEl) minimapFloorLabelEl.textContent = stageLabel;
  if (minimapWrapEl) minimapWrapEl.style.display = 'flex';
  renderMinimap();
}

/** プレイヤーの現在位置に応じて探索マスを更新する(毎フレーム呼び出す) */
function updateExploration(): void {
  if (!currentMazeGrid || !window.player) return;
  const { r, c } = worldToCell(window.player.position.x, window.player.position.z);
  const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
  const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
  if (r < 0 || r >= rows || c < 0 || c >= cols) return;
  if (exploredCells[r] && !exploredCells[r][c]) {
    exploredCells[r][c] = true;
  }
  renderMinimap();
}

/** 1つのcanvasにミニマップを描画する共通処理 */
function drawMinimapOn(ctx: CanvasRenderingContext2D | null, size: number): void {
  if (!ctx || !currentMazeGrid) return;
  const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
  const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
  // 2026/09/09 修正(ダンジョン探索刷新 Phase2): cols===rows前提でcell = size / cols を
  // 縦横共通に使っていたため、縦横比の違うステージ(例: 15x5の渓谷型)だとマス目が
  // 正方形からつぶれた長方形になり見づらかった。Math.max(cols, rows)基準の正方形マス目
  // で描画し、余白はoffsetX/offsetYで中央寄せする。
  const cell = size / Math.max(cols, rows);
  const offsetX = (size - cols * cell) / 2;
  const offsetY = (size - rows * cell) / 2;
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = '#0c0a10';
  ctx.fillRect(0, 0, size, size);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!exploredCells[r] || !exploredCells[r]![c]) continue;
      const x = offsetX + c * cell, y = offsetY + r * cell;

      ctx.fillStyle = '#5a4c3e';
      ctx.fillRect(x, y, cell, cell);

      const wcell = currentMazeGrid?.[r]?.[c];
      if (wcell && wcell.walls) {
        ctx.strokeStyle = '#f0e6cc';
        ctx.lineWidth = Math.max(1, cell * 0.1);
        ctx.beginPath();
        if (wcell.walls.N) { ctx.moveTo(x, y);        ctx.lineTo(x + cell, y); }
        if (wcell.walls.S) { ctx.moveTo(x, y + cell);  ctx.lineTo(x + cell, y + cell); }
        if (wcell.walls.E) { ctx.moveTo(x + cell, y);  ctx.lineTo(x + cell, y + cell); }
        if (wcell.walls.W) { ctx.moveTo(x, y);         ctx.lineTo(x, y + cell); }
        ctx.stroke();
      }
    }
  }

  // 宝箱アイコン (見つけたマスのみ)
  chests.forEach(ch => {
    if (ch.opened || !ch.mesh) return;
    const { r, c } = worldToCell(ch.mesh.position.x, ch.mesh.position.z);
    if (r < 0 || r >= rows || c < 0 || c >= cols || !exploredCells[r] || !exploredCells[r][c]) return;
    const x = offsetX + c * cell + cell / 2, y = offsetY + r * cell + cell / 2;
    ctx.fillStyle = '#ffd24a';
    ctx.strokeStyle = '#2b1810';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, cell * 0.16, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  });

  // 回復地点アイコン (見つけたマスのみ)
  healSpots.forEach(spot => {
    if (!spot.mesh) return;
    const { r, c } = worldToCell(spot.mesh.position.x, spot.mesh.position.z);
    if (r < 0 || r >= rows || c < 0 || c >= cols || !exploredCells[r] || !exploredCells[r][c]) return;
    const x = offsetX + c * cell + cell / 2, y = offsetY + r * cell + cell / 2;
    ctx.fillStyle = '#6fe0d0';
    ctx.strokeStyle = '#0e5a50';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y - cell * 0.18);
    ctx.lineTo(x + cell * 0.14, y);
    ctx.lineTo(x, y + cell * 0.18);
    ctx.lineTo(x - cell * 0.14, y);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
  });

  // ボスアイコン (見つけたマスのみ)
  enemies.forEach(e => {
    if (!e.isBoss || !e.alive || !e.mesh) return;
    const { r, c } = worldToCell(e.mesh.position.x, e.mesh.position.z);
    if (r < 0 || r >= rows || c < 0 || c >= cols || !exploredCells[r] || !exploredCells[r][c]) return;
    const x = offsetX + c * cell + cell / 2, y = offsetY + r * cell + cell / 2;
    ctx.fillStyle = '#ff4444';
    ctx.beginPath();
    ctx.moveTo(x, y - cell * 0.22);
    ctx.lineTo(x + cell * 0.2, y + cell * 0.16);
    ctx.lineTo(x - cell * 0.2, y + cell * 0.16);
    ctx.closePath();
    ctx.fill();
  });

  // 通常の敵も赤い点で表示する
  enemies.forEach(e => {
    if (e.isBoss || !e.alive || !e.mesh) return;
    const { r, c } = worldToCell(e.mesh.position.x, e.mesh.position.z);
    if (r < 0 || r >= rows || c < 0 || c >= cols || !exploredCells[r] || !exploredCells[r][c]) return;
    const x = offsetX + c * cell + cell / 2, y = offsetY + r * cell + cell / 2;
    ctx.fillStyle = '#ff5050';
    ctx.beginPath();
    ctx.arc(x, y, cell * 0.12, 0, Math.PI * 2);
    ctx.fill();
  });

  // プレイヤー(現在地は常に表示)
  if (window.player) {
    const { r: pr, c: pc } = worldToCell(window.player.position.x, window.player.position.z);
    const px = offsetX + pc * cell + cell / 2, py = offsetY + pr * cell + cell / 2;
    const angle = typeof playerAngle === 'number' ? playerAngle : 0;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(angle);
    ctx.fillStyle = '#4a90d9';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, -cell * 0.28);
    ctx.lineTo(cell * 0.18, cell * 0.2);
    ctx.lineTo(-cell * 0.18, cell * 0.2);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }
}

/** ミニマップ(小)と、開いていれば拡大表示も更新する */
function renderMinimap(): void {
  if (minimapCanvas) drawMinimapOn(minimapCtx, minimapCanvas.width);
  if (minimapZoomOpen && minimapZoomCanvas) drawMinimapOn(minimapZoomCtx, minimapZoomCanvas.width);
}

// 2026/08/28 追加: let宣言がwindowに自動で乗らないバグの一括修正(詳細はconfig.ts参照)
window.mazeSceneGeneration = mazeSceneGeneration;
