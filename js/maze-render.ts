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
  pattern: 'brick' | 'moss' | 'sand' | 'wave' | 'ice' | 'shell' | 'ember' | 'pastry' | 'royal' | 'crystal' | 'shrine' | 'berry' | 'wreck' | 'warehouse' | 'market' | 'space' | 'snow';
  wallShape: 'frosting' | 'bamboo' | 'dune' | 'coral' | 'ice-spire' | 'shell-ridge' | 'flame' | 'bread' | 'battlement' | 'shrine-roof' | 'crystal' | 'canopy' | 'berry-arch' | 'ship-hull' | 'storage-rack' | 'oven-arch' | 'orbit' | 'bone-ridge' | 'icicle' | 'dune-ridge' | 'candy-ridge' | 'mold-spire';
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
  // 2026/12/13 追加(実機指摘): 14〜17にテーマが無く、ステージ1のお菓子色(暖色)へ
  // フォールバックしていた。ステージ14「こおりの回廊」が暖かい床・壁だった原因。
  14: { name: 'ひえひえの雪国', wall: '#a9d2ec', floor: '#c2dfef', mortar: '#6f9cbd', shade: '#7fb0d2', light: '#eaf6ff', accent: '#7fd4f2', pattern: 'snow', wallShape: 'icicle' },
  15: { name: 'ほしがきの砂漠', wall: '#d9b078', floor: '#e8c88f', mortar: '#a87a48', shade: '#c49a5c', light: '#f7e2b0', accent: '#e08a4a', pattern: 'sand', wallShape: 'dune-ridge' },
  16: { name: '龍のひげ飴の谷', wall: '#8a3a2c', floor: '#4a2018', mortar: '#2e140e', shade: '#6e2c20', light: '#c46a4a', accent: '#ffb35d', pattern: 'ember', wallShape: 'candy-ridge' },
  17: { name: '最終決戦の間', wall: '#33523c', floor: '#223528', mortar: '#14231a', shade: '#27402e', light: '#5a7a5e', accent: '#7fe07a', pattern: 'crystal', wallShape: 'mold-spire' },
  101: { name: 'カビた難破船', wall: '#55736a', floor: '#183b3c', mortar: '#172c30', shade: '#35544e', light: '#87a79a', accent: '#5be0b8', pattern: 'wreck', wallShape: 'ship-hull' },
  102: { name: '忘れられた倉庫', wall: '#a18a62', floor: '#584a36', mortar: '#382f26', shade: '#776243', light: '#cbb27b', accent: '#ec513e', pattern: 'warehouse', wallShape: 'storage-rack' },
  103: { name: 'おかし工房の市場', wall: '#f0a74e', floor: '#8a492e', mortar: '#532d26', shade: '#c56c3a', light: '#ffd47c', accent: '#76bc65', pattern: 'market', wallShape: 'oven-arch' },
  104: { name: '星くず宇宙ステーション', wall: '#42658d', floor: '#111d3b', mortar: '#10152e', shade: '#263d6e', light: '#80b9df', accent: '#f4dc77', pattern: 'space', wallShape: 'orbit' },
  105: { name: '魚のうらみ', wall: '#3f7f9e', floor: '#1e4a5e', mortar: '#17384a', shade: '#2c637c', light: '#9fd8e8', accent: '#ffb35d', pattern: 'wave', wallShape: 'bone-ridge' },
};

const wallMat = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 1 });

/** フィールド敵が参照するモンスター定義の最小形 */
interface MazeEnemyType extends EnemyTypeLike {
  name: string;
  baseHp: number;
  atk?: number;
  /** 経験値・コインの基準HP(出現時倍率でHPだけ変えた敵が報酬を固定するために使う) */
  rewardBaseHp?: number;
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
  // 2026/12/09 追加(敵の離れすぎ対策): 配置位置(ホーム)。徘徊はこのまわりだけにし、
  // 追跡などで離れすぎたら経路で戻る。未設定の敵はAI初回に現在位置で初期化される。
  homeX?: number;
  homeZ?: number;
  returningHome?: boolean;
  homePath?: Array<{ r: number; c: number }>;
  homePathTimer?: number;
  isDiscountSticker?: boolean;
  discountTier?: '30' | '50'; // 値引きシールの種類(3割引き/半額)。2026/12/03 追加
  fleeWhenSpotted?: boolean;
  fleeSpeedMult?: number;
  chaseSpeedMult?: number;
  displayLevel?: number;
  /** 2026/12/09 追加: Lv表示を頭の上に出すための高さ(ボス級だけ。未設定は main.ts 側で1.9) */
  labelHeight?: number;
  enemyTypeIdx?: number;
  // 2026/12/07 追加(ステージ2もち兵隊): イベント敵の印と突進の状態
  eventGroupSize?: number;
  eventStoryKey?: string;
  fleeableEvent?: boolean;
  chargeEvent?: boolean;
  chargeToPlayer?: boolean;
  chargeStartedAt?: number;
  [key: string]: unknown;
}

/** 宝箱のレア度 (2026/12/06 追加・宝箱レア度)。ブロンズ/銀/金/ボスの金の4種 */
type ChestRarity = 'bronze' | 'silver' | 'gold' | 'bossGold';

interface MazeChest {
  mesh: any;
  opened: boolean;
  promptAnswered?: boolean;
  isGolden: boolean; // 金・ボスの金なら true (演出・互換用。レア度本体は rarity)
  rarity?: ChestRarity;
  isFirstClearReward?: boolean; // ボスの金: 初回クリアの宝箱か (true=証のみ / false=再戦で装備1品)
  id: string | null;
  isMimic: boolean;
  isSillyMimic?: boolean; // 2026/12/03 追加(db): あほなミミックの宝箱
  isBossReward: boolean;
  obstacle?: any; // 2026/12/13 追加: 宝箱の当たり判定(obstacles の丸)。開けたら外す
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
  warning?: string; // 2026/12/13追加: 裏ボスゲートの赤い警告(推奨レベル99など)
  appearing?: boolean; // 2026/12/13追加: ゴゴゴとせり上がる出現演出中(近接確認は出さない)
  appearElapsedMs?: number; // dt積算の出現経過(実時間だと停止中に山場を飛ばす)
  appearDurationMs?: number;
  appearMidSoundPlayed?: boolean;
  appearDust?: any;
  bossAhead?: boolean; // 2026/12/20追加: 見た目は階段(kind:'stairs')でも先がボス戦なら true(門前警告の対象にする)
  altarAction?: 'challenge' | 'unlock'; // 2026/12/20追加: 試練の鳥居の挑戦/解放だけの区別(解放だけは食中毒警告なし)
  altarBaseStage?: number; // 2026/12/24追加: 試練挑戦の門前警告で使う素のステージ番号(推奨Lvの基準)
  skipFinalConfirm?: boolean; // 2026/12/24追加: 島のEX選択から挑むときは警告だけ出して最終確認は出さない
  entryBlocked?: () => boolean; // 宝箱を開ける前など、まだ入れない間は true
  entryBlockedMessage?: string;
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
  obstacle?: any; // 水盤の当たり判定。使用後に泉ごと消すとき一緒に外す
  gone?: boolean; // 使用済みで消えている途中・消えた後(判定・ミニマップ対象外)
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
  onDialogueComplete?: () => void;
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

      // 2026/12/13 追加(実機指摘): 雪・氷はタイルごとにひび割れ線ときらめきを描き、
      // 青白い石だたみではなく凍った面として読めるようにする(乱数は使わない)。
      if (theme.pattern === 'snow' || theme.pattern === 'ice') {
        const cx = left + width * (0.3 + hash(col + 31, row + 17) * 0.4);
        const cy = top + height * (0.3 + hash(col + 13, row + 41) * 0.4);
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx - width * 0.32, cy + height * 0.18);
        ctx.lineTo(cx - width * 0.08, cy - height * 0.04);
        ctx.lineTo(cx + width * 0.14, cy + height * 0.1);
        ctx.lineTo(cx + width * 0.34, cy - height * 0.16);
        ctx.moveTo(cx - width * 0.08, cy - height * 0.04);
        ctx.lineTo(cx + width * 0.02, cy + height * 0.3);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(110,170,210,0.35)';
        ctx.beginPath();
        ctx.moveTo(cx - width * 0.32, cy + height * 0.22);
        ctx.lineTo(cx - width * 0.08, cy);
        ctx.lineTo(cx + width * 0.14, cy + height * 0.14);
        ctx.stroke();
        if (hash(col + 53, row + 3) > 0.45) {
          ctx.fillStyle = 'rgba(255,255,255,0.85)';
          const sx = left + width * (0.15 + hash(col + 7, row + 59) * 0.7);
          const sy = top + height * (0.15 + hash(col + 61, row + 23) * 0.7);
          ctx.fillRect(sx, sy, 2, 2);
          ctx.fillRect(sx - 2, sy + 0.5, 6, 1);
          ctx.fillRect(sx + 0.5, sy - 2, 1, 6);
        }
      }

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
        } else if (theme.pattern === 'wreck') {
          ctx.globalAlpha = 0.62;
          ctx.fillRect(left + width * 0.08, top + height * 0.42, width * 0.84, 2);
          ctx.fillRect(left + width * 0.2, top + height * 0.64, width * 0.6, 1);
          ctx.globalAlpha = 1;
        } else if (theme.pattern === 'warehouse') {
          ctx.globalAlpha = 0.8;
          ctx.fillRect(left + width * 0.58, top + height * 0.18, width * 0.3, height * 0.32);
          ctx.globalAlpha = 1;
        } else if (theme.pattern === 'market') {
          ctx.globalAlpha = 0.58;
          ctx.beginPath();
          ctx.arc(left + width * 0.5, top + height * 0.5, Math.min(width, height) * 0.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
        } else if (theme.pattern === 'space') {
          ctx.globalAlpha = 0.8;
          ctx.fillRect(left + width * 0.47, top + height * 0.28, 2, 2);
          ctx.fillRect(left + width * 0.26, top + height * 0.55, 1, 1);
          ctx.fillRect(left + width * 0.72, top + height * 0.7, 1, 1);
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
  // 2026/12/13 追加(実機指摘): 氷・雪・結晶はつやのある面にして、光の反射でも
  // 冷たさが読めるようにする。他テーマは従来どおり粗い面へ戻す。
  const glossy = theme.pattern === 'snow' || theme.pattern === 'ice';
  wallMat.roughness = glossy ? 0.38 : theme.pattern === 'crystal' ? 0.5 : 1;
  mazeFloorMat.roughness = glossy ? 0.28 : theme.pattern === 'crystal' ? 0.45 : 1;
  wallMat.metalness = glossy ? 0.05 : 0;
  mazeFloorMat.metalness = glossy ? 0.05 : 0;
  wallMat.needsUpdate = true;
  mazeFloorMat.needsUpdate = true;
}
window.applyMazeVisualTheme = applyMazeVisualTheme;
window.MAZE_VISUAL_THEMES = MAZE_VISUAL_THEMES;

function createMazeWallGeometry(width: number, height: number, depth: number, worldOffset = 0): any {
  /* 2026/12/05 追加(性能対策): 壁セグメントのジオメトリ共有キャッシュ。
     迷路の壁は1ステージで100〜200個のセグメントを並べるが、寸法は
     「1マス×壁厚」の2〜3種類しかなく、テーマ(壁の形)もステージ内で共通。
     それなのに従来はセグメントごとに ExtrudeGeometry を新規生成していた
     (実測: ステージ102で壁193個=ジオメトリ193種)。同一寸法・同一テーマの
     ジオメトリは1つを使い回し、生成コストとGPUメモリを削る。
     共有ジオメトリがステージ片付けで dispose されても、three.js が
     次回使用時に再アップロードするので見た目・仕様は変わらない
     (disposeStageGeometry の共有テクスチャと同じ考え方)。
     キャッシュは関数自身に持たせる (テストが関数単体を取り出して
     実行する作りなので、モジュール変数だと参照できないため)。 */
  const cache: Map<string, any> = ((createMazeWallGeometry as any).__geoCache ||= new Map<string, any>());
  const horizontal = Math.max(width, depth);
  const thickness = Math.min(width, depth);
  const theme = (MAZE_VISUAL_THEMES[activeMazeThemeStage] || MAZE_VISUAL_THEMES[1])!;
  // 2026/12/11 修正(実機報告): 胸壁(battlement)と棚(storage-rack)の凹凸は
  // セグメント内の相対位置ではなく世界座標の周期で決める。長さの違う壁が
  // つながっても凹凸の位相がずれない。周期の境目を正確に刻むため、
  // 刻み幅は周期の約数(0.25)で固定する。キャッシュは周期内の位相で分ける。
  const stepPattern = theme.wallShape === 'battlement'
    ? { period: 2.5, high: 1, low: 0.78 }
    : theme.wallShape === 'storage-rack'
      ? { period: 2, high: 1, low: 0.72 }
      : null;
  const phaseKey = stepPattern
    ? Math.round((((worldOffset % stepPattern.period) + stepPattern.period) % stepPattern.period) / 0.25)
    : 0;
  const cacheKey = [width, height, depth, activeMazeThemeStage, phaseKey].join('|');
  const cached = cache.get(cacheKey);
  if (cached) return cached;
  const shape = new THREE.Shape();
  const steps = stepPattern ? Math.max(40, Math.ceil(horizontal / 0.25)) : 40;
  const edgeFactor = (t: number) => Math.min(1, t * 5, (1 - t) * 5);
  const topFactor = (t: number) => {
    if (stepPattern) {
      const worldX = worldOffset + t * horizontal;
      const phase = ((worldX % stepPattern.period) + stepPattern.period) % stepPattern.period;
      return phase < stepPattern.period / 2 ? stepPattern.high : stepPattern.low;
    }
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
      case 'ship-hull': return 0.73 + 0.2 * (0.5 + 0.5 * wave(2, 0.12)) - 0.08 * Math.max(0, wave(5, 0.4));
      case 'storage-rack': return Math.floor((t * 10) % 2) === 0 ? 0.92 : 0.72;
      case 'oven-arch': return 0.78 + 0.18 * Math.pow(Math.max(0, wave(2, 0.2)), 0.6);
      case 'orbit': return 0.7 + 0.3 * (0.5 + 0.5 * wave(6, 0.08));
      case 'bone-ridge': return 0.72 + 0.26 * Math.pow(Math.max(0, wave(5, 0.3)), 1.6); // 魚の骨の背びれ
      case 'icicle': return 0.72 + 0.28 * Math.pow(1 - Math.abs(2 * ((t * 5) % 1) - 1), 1.5); // 氷柱の鋭い山
      case 'dune-ridge': return 0.78 + 0.2 * Math.pow((t * 3) % 1, 0.7); // 風紋の砂丘(のこぎり状)
      case 'candy-ridge': return 0.76 + 0.24 * Math.pow(Math.max(0, wave(3, 0.4)), 0.35); // あめ細工のうねり
      case 'mold-spire': return 0.7 + 0.3 * Math.pow(Math.max(0, wave(5, 0.15)), 2); // カビの胞子の柱
    }
  };
  shape.moveTo(-horizontal / 2, 0);
  shape.lineTo(-horizontal / 2, stepPattern ? height * topFactor(0) : height);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = (t - 0.5) * horizontal;
    // 周期模様(胸壁・棚)は継ぎ目で凹凸が続くよう、端のなじませをしない
    const factor = stepPattern ? topFactor(t) : 1 - edgeFactor(t) * (1 - topFactor(t));
    shape.lineTo(x, height * factor);
  }
  shape.lineTo(horizontal / 2, 0);
  shape.closePath();

  const geometry = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  geometry.translate(0, 0, -thickness / 2);
  cache.set(cacheKey, geometry);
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
  if (mazeFloorTexture) {
    mazeFloorTexture.repeat.set(cols * 0.9, rows * 0.9);
  }
  const geo = new THREE.PlaneGeometry(cols * mazeCellConst + 2, rows * mazeCellConst + 2);
  mazeFloorMesh = new THREE.Mesh(geo, mazeFloorMat);
  mazeFloorMesh.rotation.x = -Math.PI / 2;
  mazeFloorMesh.position.y = 0.01; // 地面との重なり(Zファイティング)を防ぐ
  mazeFloorMesh.receiveShadow = true;
  if (window.scene) window.scene.add(mazeFloorMesh);
  stageDecorations.push(mazeFloorMesh);
  // 2026/12/09 追加(実機報告): 迷宮の端では床の外側に何も無く、背景色の空白が
  // 大きく映っていた。床の下に暗い下地を広く敷き、空白にならないようにする
  // (見た目だけ。当たり判定・配置には関与しない)。
  // 2026/12/13 修正(実機指摘): 下地が暖かい茶色固定だと、氷のステージでは床の外が
  // 暖色に見えた。雪・氷テーマだけ青白い下地にする(他は従来どおり)。
  const backdropTheme = (MAZE_VISUAL_THEMES[stageNo] || MAZE_VISUAL_THEMES[1])!;
  const backdropColor = (backdropTheme.pattern === 'snow' || backdropTheme.pattern === 'ice')
    ? backdropTheme.shade : 0x2e241a;
  const backdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400),
    new THREE.MeshStandardMaterial({ color: backdropColor, roughness: 1 })
  );
  backdrop.rotation.x = -Math.PI / 2;
  backdrop.position.y = -0.02;
  backdrop.receiveShadow = true;
  if (window.scene) window.scene.add(backdrop);
  stageDecorations.push(backdrop);
  // フィールドの草（2026/12/18追加）: 短くまばらに、通路の真ん中を避けて壁際に置く。
  // 草があってもおかしくないステージだけに置く（わがしのしま・森のしま・
  // ベリーのしま）。お菓子・海・火山・雪・砂漠など草が不自然な場所には置かない。
  // 見た目だけの部品で、数値・判定・報酬・解放条件・セーブ形式には触らない。
  // 片付けは stageDecorations 経由で clearStageObjects() が行う。
  const FIELD_GRASS_STAGES = [2, 12, 13];
  if (FIELD_GRASS_STAGES.indexOf(stageNo) >= 0
    && typeof (window as any).createFieldGrass === 'function' && window.scene) {
    (window as any).fieldGrass = (window as any).createFieldGrass(cols, rows, mazeCellConst);
    window.scene.add((window as any).fieldGrass.mesh);
    stageDecorations.push((window as any).fieldGrass.mesh);
  }
  const landmarkFn = (window as any).spawnStageThemeLandmark;
  if (typeof landmarkFn === 'function') landmarkFn(cols, rows);
  if (typeof (window as any).scheduleSafeStagePropObstacles === 'function') {
    (window as any).scheduleSafeStagePropObstacles();
  }
}

/* ---------------------------------------------------------
   水面 (2026/12/03 追加: ステージ2の池・ステージ6の川用)
   歩けない水のセルの上に敷く、見た目だけの半透明の面。
   当たり判定・配置・セーブには一切関与しない(メッシュを置くだけで、
   片付けは stageDecorations 経由で clearStageObjects() が行う)。
   橋のセル(歩ける)では、水面を池・川の水面より低く、床(0.01)の
   すぐ上に敷く。橋の下にも水が続いて見えるようにするためで、
   歩く面を水が覆わないようにするのが目的。
   色は昼の光で自然に見える水色を基準にし、明るさはマテリアルが
   シーンの光(時間帯ライティング含む)を受ける形にしてある。
--------------------------------------------------------- */
const MAZE_WATER_COLOR: number    = 0x3fa7d6; // 水色
const MAZE_WATER_OPACITY: number  = 0.72;     // 基本の不透明度(±0.05で揺らぐ)
const MAZE_WATER_Y: number        = 0.09;     // 池・川の水面の高さ(床は0.01)
const MAZE_WATER_BRIDGE_Y: number = 0.03;     // 橋の下の水面の高さ
const MAZE_WATER_BOB: number      = 0.015;    // 上下の揺れ幅(±)
let mazeWaterSurfaces: any[] = [];

/**
 * 水面を1枚置く。(x, z) はセルの中心、size は1セルの一辺。
 * underBridge=true のときは橋の下用の低い水面にする。
 * phase は揺れの位相(セルごとにずらす。乱数は使わない)。
 */
function spawnMazeWaterSurface(x: number, z: number, size: number, underBridge: boolean, phase: number): void {
  const scene = window.scene;
  if (!scene) return;
  const mat = new THREE.MeshStandardMaterial({
    color: MAZE_WATER_COLOR,
    transparent: true,
    opacity: MAZE_WATER_OPACITY,
    roughness: 0.3,
    metalness: 0,
    depthWrite: false,
  });
  // 隣のセルとわずかに重ねて、つなぎ目のすき間が見えないようにする
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size + 0.06, size + 0.06), mat);
  mesh.rotation.x = -Math.PI / 2;
  const baseY = underBridge ? MAZE_WATER_BRIDGE_Y : MAZE_WATER_Y;
  mesh.position.set(x, baseY, z);
  mesh.renderOrder = 1;
  mesh.receiveShadow = true;
  mesh.userData.waterBaseY = baseY;
  mesh.userData.waterBaseOpacity = MAZE_WATER_OPACITY;
  mesh.userData.waterPhase = phase;
  scene.add(mesh);
  stageDecorations.push(mesh);
  mazeWaterSurfaces.push(mesh);
}
window.spawnMazeWaterSurface = spawnMazeWaterSurface;

/* ---------------------------------------------------------
   環境アニメーション用の積算時計 (2026/12/16 モーション点検ループ11)
   松明・水面・カプセル・湯気・滝・沼泡などの環境の位相を実時間で
   決めると、会話・メニュー・戦闘でフィールドが止まっている間も
   位相だけ進み、復帰した瞬間に炎や水面が跳んで見えた。
   main.ts のフィールド探索分岐でのみ advanceFieldEnvTime(dt) を
   呼び、各環境アニメーションは fieldEnvTimeSec() を読む。
--------------------------------------------------------- */
let fieldEnvTimeSecValue = 0;
function advanceFieldEnvTime(dt: number): number {
  fieldEnvTimeSecValue += Math.max(0, Math.min(0.1, dt || 0));
  return fieldEnvTimeSecValue;
}
function fieldEnvTimeSec(): number {
  return fieldEnvTimeSecValue;
}
if (typeof window !== 'undefined') {
  (window as any).advanceFieldEnvTime = advanceFieldEnvTime;
  (window as any).fieldEnvTimeSec = fieldEnvTimeSec;
}

/**
 * 調べるキーの押下エッジ (2026/12/16 追加・モーション点検ループ16)。
 * 近接判定は会話・メニュー・戦闘の間 main.ts の分岐で呼ばれないため、
 * 会話送りで押したまま閉じた Z/Enter/Space が、復帰した最初の
 * フレームで「新たに押した」ことになり、村人・鳥居・帰還の門などが
 * 即座に再発火していた。前回呼び出しから大きく空いた復帰フレームでは
 * エッジを立てず、離して押し直したときだけ反応させる。
 * 通常フレーム(最大FPS30でも約33ms)では従来どおり即反応する。
 */
const FIELD_INTERACT_RESUME_GAP_MS = 250;
function fieldInteractJustPressed(
  keyDown: boolean, wasDown: boolean, lastCallMs: number, nowMs: number,
): boolean {
  if (!keyDown || wasDown) return false;
  if (lastCallMs > 0 && nowMs - lastCallMs > FIELD_INTERACT_RESUME_GAP_MS) return false;
  return true;
}
if (typeof window !== 'undefined') {
  (window as any).fieldInteractJustPressed = fieldInteractJustPressed;
}

/** 水面の揺れを進める (main.js のアニメーションループから毎フレーム呼ぶ) */
function updateMazeWaterSurfaces(): void {
  // フィールドの草の風。動きを減らす設定（画面のゆれ・reduced-motion）では弱める
  const grass = window.fieldGrass;
  if (grass && grass.mesh && grass.mesh.parent) {
    const shakeScale = (typeof window.getScreenShakeScale === 'function')
      ? window.getScreenShakeScale() : 1;
    const reduced = !!(window.matchMedia
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    grass.setWindStrength(reduced ? 0.015 : 0.06 * Math.max(0.25, shakeScale));
    grass.update(fieldEnvTimeSec());
  }
  if (!mazeWaterSurfaces.length) return;
  // ステージ切り替えで片付けられた水面は参照を落とす
  mazeWaterSurfaces = mazeWaterSurfaces.filter(m => m && m.parent);
  if (!mazeWaterSurfaces.length) return;
  const t = (typeof fieldEnvTimeSec === 'function')
    ? fieldEnvTimeSec() : performance.now() * 0.001;
  for (const m of mazeWaterSurfaces) {
    const phase = typeof m.userData.waterPhase === 'number' ? m.userData.waterPhase : 0;
    m.position.y = m.userData.waterBaseY + Math.sin(t * 1.3 + phase) * MAZE_WATER_BOB;
    if (m.material) {
      m.material.opacity = m.userData.waterBaseOpacity + Math.sin(t * 0.8 + phase * 1.7) * 0.05;
    }
  }
}
window.updateMazeWaterSurfaces = updateMazeWaterSurfaces;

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

// 2026/12/14追加(最終点検): 実ブラウザ監査(e2e)から配置状態を読むための窓口。
// getHiddenRoomsDebug と同じ読み取り専用の形で、ゲームの挙動は変えない。
(window as any).getFieldObjectsDebug = () => ({
  chests: chests.map((c) => ({
    id: c.id ?? null, rarity: (c as any).rarity ?? null,
    isGolden: !!(c as any).isGolden, isMimic: !!(c as any).isMimic,
    isBossReward: !!(c as any).isBossReward, opened: !!c.opened,
    x: c.mesh ? c.mesh.position.x : null, z: c.mesh ? c.mesh.position.z : null,
  })),
  enemies: enemies.filter((e) => e && e.alive).map((e) => ({
    name: e.type ? e.type.name : null, isBoss: !!e.isBoss,
    isGuardBoss: !!(e as any).isGuardBoss, chaseEvent: !!(e as any).chaseEvent,
    ghost: !!(e as any).ghostReturnOnCatch,
    x: e.mesh ? e.mesh.position.x : null, z: e.mesh ? e.mesh.position.z : null,
  })),
  healSpots: healSpots.map((s) => ({ x: s.mesh ? s.mesh.position.x : null, z: s.mesh ? s.mesh.position.z : null, gone: !!s.gone, visible: !!(s.mesh && s.mesh.visible && !s.gone) })),
  obstacles: obstacles.map((o) => ({ x: o.x, z: o.z, r: o.r })),
  walls: mazeWallColliders.map((w) => ({ minX: w.minX, maxX: w.maxX, minZ: w.minZ, maxZ: w.maxZ })),
  torches: torches.map((t) => ({ x: t.position.x, z: t.position.z })),
  decorations: stageDecorations.map((d) => ({ x: d.position.x, z: d.position.z })),
  villagers: villagerNPCs.map((v) => ({ x: v.mesh ? v.mesh.position.x : null, z: v.mesh ? v.mesh.position.z : null })),
  corridor: corridorEntrances.map((c) => ({ x: c.mesh ? c.mesh.position.x : null, z: c.mesh ? c.mesh.position.z : null })),
  secrets: stageSecrets.map((s) => ({ id: s.id, kind: s.kind, x: s.x, z: s.z, resolved: !!s.resolved })),
  bossGate: bossGate && bossGate.x !== null
    ? { x: bossGate.x, z: bossGate.z, kind: bossGate.kind, label: bossGate.label, desc: bossGate.desc }
    : null,
});
// 実ブラウザ監査でエンカウントに歩行を止められないよう、雑魚だけを取り除く窓口。
// ボス・追跡イベント・(keepGuard時は)隠し部屋の番人は残す。通常プレイからは呼ばれない。
(window as any).clearFieldMobsDebug = (keepGuard: boolean) => {
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i]!;
    if ((e as any).chaseEvent || e.isBoss || (keepGuard && (e as any).isGuardBoss)) continue;
    if (e.mesh && typeof window !== 'undefined' && (window as any).scene) (window as any).scene.remove(e.mesh);
    // 2026/12/16 修正(モーション点検ループ15・横展開): enemies から外す以上、
    // 一括破棄にも掛からないためここで破棄する(監査用窓口でも資源を残さない)
    if (e.mesh) disposeStageGeometry(e.mesh);
    enemies.splice(i, 1);
  }
};
// 隠し部屋の番人を倒した状態を監査で模擬するための窓口(通常プレイからは呼ばれない)。
(window as any).defeatGuardBossDebug = () => {
  for (const e of enemies) {
    if ((e as any).isGuardBoss) {
      e.alive = false;
      if (e.mesh && typeof window !== 'undefined' && (window as any).scene) (window as any).scene.remove(e.mesh);
      // 2026/12/16 修正(モーション点検ループ51): clearFieldMobsDebug
      // (ループ15)と同じく、enemies からは外れないが場面片付けの
      // 一括破棄(enemies 経由)より先に姿を消すため、ここで破棄しないと
      // 形状・素材・テクスチャが場面切替まで残っていた。監査用窓口でも
      // 資源を残さない(二重破棄は無害。判定・表示は不変)
      if (e.mesh) disposeStageGeometry(e.mesh);
    }
  }
};

// 2026/08/17 追加(バグ対策): ステージ/フロアが切り替わるたびに増える世代カウンター。
let   mazeSceneGeneration: number = 0;

/**
 * ステージ切り替え時に3Dバッファを解放する。
 * 2026/12/05 修正(ソークテストで判明したテクスチャリーク対策): 以前はジオメトリしか
 * 解放しておらず、ステージを出るたびにマテリアルとそのテクスチャ(敵モデルや看板などの
 * CanvasTexture)がGPU側に残り続けていた(実測: ダンジョン訪問で約+5枚/回、村で約+8枚/回。
 * ジオメトリ・マテリアル数・ヒープは頭打ちだったのにテクスチャだけ単調増加)。
 * 戦闘側の disposeModel と同様に、マテリアルとそのテクスチャスロットも解放する。
 * 共有テクスチャを解放しても three.js が次回使用時に再アップロードするため、
 * 見た目・仕様は変わらない(二重解放も無害)。
 */
function disposeStageGeometry(mesh: any): void {
  if (!mesh || typeof mesh.traverse !== 'function') return;
  mesh.traverse((obj: any) => {
    if (obj.geometry && typeof obj.geometry.dispose === 'function') obj.geometry.dispose();
    if (obj.material) {
      (Array.isArray(obj.material) ? obj.material : [obj.material]).forEach((mat: any) => {
        if (!mat) return;
        for (const key in mat) {
          const v = mat[key];
          if (v && v.isTexture && typeof v.dispose === 'function') v.dispose();
        }
        if (mat.uniforms) {
          for (const name in mat.uniforms) {
            const uv = mat.uniforms[name];
            const v = uv && uv.value;
            if (v && v.isTexture && typeof v.dispose === 'function') v.dispose();
            if (Array.isArray(v)) v.forEach((t: any) => { if (t && t.isTexture && typeof t.dispose === 'function') t.dispose(); });
          }
        }
        if (typeof mat.dispose === 'function') mat.dispose();
      });
    }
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
/** 松明1本分のモデル+点光源をまとめて生成する。
 *  flameHex を渡すと炎と光の色を変える(2026/12/13: こおりの回廊の青白い炎用)。 */
function buildTorch(flameHex?: number, withLight = true): any {
  const cold = typeof flameHex === 'number';
  const g = new THREE.Group();

  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1a, flatShading: true });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 1.1, 6), poleMat);
  pole.position.y = 0.55;
  // 2026/12/11 追加(実機指摘): 影が無いと松明が床から浮いて見えた。柱に影を落とさせる
  // (影キャスター間引きは半径0.2未満を外すが、柱は高さ1.1で残る)。
  pole.castShadow = true;
  g.add(pole);

  const bowlMat = new THREE.MeshStandardMaterial({ color: 0x2a2420, flatShading: true });
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.08, 0.14, 8), bowlMat);
  bowl.position.y = 1.12;
  g.add(bowl);

  // 炎 (内側は明るい黄・外側はオレンジの2層 — ブルーム(発光)がかかる明るさにしてある)
  const flameOuter = new THREE.Mesh(
    new THREE.ConeGeometry(0.13, 0.34, 8),
    new THREE.MeshBasicMaterial({ color: cold ? flameHex : 0xff8a30 })
  );
  flameOuter.position.y = 1.34;
  g.add(flameOuter);

  const flameInner = new THREE.Mesh(
    new THREE.ConeGeometry(0.07, 0.22, 8),
    new THREE.MeshBasicMaterial({ color: cold ? 0xe8fbff : 0xffe45e })
  );
  flameInner.position.y = 1.32;
  g.add(flameInner);

  // 2026/09/08 修正: 「マップが暗すぎる」との指摘で、松明の明るさ・届く距離を拡張
  // (intensity 1.1→1.35, distance 6.5→8.5, decay 2→1.7でなめらかな減衰に)
  // 2026/12/13: 点光源は描画の重さの主因。飾りの松明は炎の見た目だけにできる
  const baseLightIntensity = cold ? 0.8 : 1.35;
  const light = withLight ? new THREE.PointLight(cold ? flameHex : 0xffaa55, baseLightIntensity, 8.5, 1.7) : null;
  if (light) {
    light.position.y = 1.3;
    light.castShadow = false; // 2026/12/16: 松明の影描き直しを止めて軽く(見た目は炎で保つ)
    // ちらつき更新側が夜間ブースト込みで光量を決める印(weather-time は上書きしない)
    light.userData._flickerManaged = true;
    g.add(light);
  }

  g.userData.flameOuter = flameOuter;
  g.userData.flameInner = flameInner;
  g.userData.light      = light;
  // 2026/12/15 修正(夜間点検): 設計値(通常1.35/冷たい炎0.8)を基準として保持する。
  // 以前はちらつきが 1.0 基準で上書きし、設計値も夜間ブーストも効いていなかった。
  g.userData.baseLightIntensity = baseLightIntensity;
  g.userData.phase      = Math.random() * Math.PI * 2;

  return g;
}

/** 松明をワールド座標(x, z)に設置する。flameHex で炎の色を変えられる。 */
function spawnTorch(x: number, z: number, flameHex?: number, withLight = true): void {
  const t = buildTorch(flameHex, withLight);
  t.position.set(x, 0, z);
  // 2026/12/11 修正(実機報告): 松明の柱に当たり判定が無く通り抜けられていた。
  // 飾りと同じ安全な障害物候補として登録する(到達可能性は機構側で守る)。
  t.userData = t.userData || {};
  t.userData.mazePropObstacleCandidate = true;
  if (window.scene) window.scene.add(t);
  torches.push(t);
}

/** 夜間ブースト倍率(weather-time.ts の applyNightLightBoost と同じ 1+0.35×夜の深さ) */
function nightLightBoostFactor(): number {
  const night = (typeof window !== 'undefined' && typeof (window as any).getNightFactor === 'function')
    ? (window as any).getNightFactor() : 0;
  return 1 + 0.35 * Math.max(0, Math.min(1, night || 0));
}
if (typeof window !== 'undefined') (window as any).nightLightBoostFactor = nightLightBoostFactor;

/**
 * 松明1本分の炎のゆらぎ(通常松明・パズル松明・あかりの捧げもので共通)。
 * 光量は基準光量(userData.baseLightIntensity)へ、ちらつきと夜間ブーストを掛ける。
 */
function applyTorchFlicker(torch: any, t0?: number): void {
  if (!torch || !torch.userData) return;
  if (typeof t0 !== 'number') {
    t0 = (typeof fieldEnvTimeSec === 'function')
      ? fieldEnvTimeSec() : performance.now() / 1000;
  }
  const phase = torch.userData.phase || 0;
  const flick = Math.sin(t0 * 9 + phase) * 0.5 + Math.sin(t0 * 17 + phase) * 0.3;
  // 点火・消灯の見た目フェード(0〜1)。判定は呼び出し側で即時確定し、
  // 炎の大きさと光量だけを短時間で寄せる。未設定の松明は従来どおり1。
  const fadeRaw = typeof torch.userData.flameFade01 === 'number'
    ? Math.max(0, Math.min(1, torch.userData.flameFade01)) : 1;
  // loop40: 点火・消灯フェードは線形進行のため、そのまま掛けると炎と
  // 光量の両端で速度が跳んでいた。包絡を掛ける(長さ・終端は不変。
  // flameFade01 未設定の通常松明は1のままで従来どおり)
  const fade = fadeRaw * fadeRaw * (3 - 2 * fadeRaw);
  const s = (1 + flick * 0.12) * fade;
  if (torch.userData.flameOuter) torch.userData.flameOuter.scale.set(s, (1 + flick * 0.18) * fade, s);
  if (torch.userData.flameInner) torch.userData.flameInner.scale.set(s, (1 + flick * 0.18) * fade, s);
  if (torch.userData.light) {
    const base = typeof torch.userData.baseLightIntensity === 'number'
      ? torch.userData.baseLightIntensity : 1.35;
    torch.userData.light.intensity = base * fade * (1 + flick * 0.35) * nightLightBoostFactor();
  }
}
if (typeof window !== 'undefined') (window as any).applyTorchFlicker = applyTorchFlicker;

/** 松明の炎のゆらぎアニメーション(毎フレーム呼び出す) */
function updateTorches(): void {
  if (torches.length === 0) return;
  const t0 = (typeof fieldEnvTimeSec === 'function')
    ? fieldEnvTimeSec() : performance.now() / 1000;
  for (const torch of torches) applyTorchFlicker(torch, t0);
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
/**
 * 迷宮グリッド上のセル間視線判定 (2026/12/09 追加: 敵Lvラベルの壁越し表示対策)。
 * from セル中心から to セル中心への線分が、壁のある辺を横切るかどうかを
 * DDA(格子走査)で判定する。斜めに角をかすめる場合は、角の両辺のどちらかに
 * 壁があれば遮られたものとして扱う(角の隙間から見えてしまうのを防ぐ)。
 * 外部ヘルパーに依存しない自己完結関数(test/test_traps_labels.js が抽出して検証する)。
 */
function mazeGridLineOfSightClear(
  grid: Array<Array<{ walls: { N: boolean; S: boolean; E: boolean; W: boolean } } | null>>,
  cols: number,
  rows: number,
  fromR: number,
  fromC: number,
  toR: number,
  toC: number
): boolean {
  const inBounds = (r: number, c: number): boolean => r >= 0 && r < rows && c >= 0 && c < cols;
  if (!grid || !inBounds(fromR, fromC) || !inBounds(toR, toC)) return false;
  if (fromR === toR && fromC === toC) return true;
  const cellAt = (r: number, c: number) => {
    const row = grid[r];
    return row && row[c] ? row[c]! : null;
  };
  // セル中心を始点・終点とする(セル座標系: x=列, z=行)
  const x0 = fromC + 0.5, z0 = fromR + 0.5;
  const x1 = toC + 0.5, z1 = toR + 0.5;
  const dx = x1 - x0, dz = z1 - z0;
  const stepX = dx > 0 ? 1 : -1;
  const stepZ = dz > 0 ? 1 : -1;
  // 次の格子線までの距離(パラメータ t: 0〜1)
  const tDeltaX = dx !== 0 ? Math.abs(1 / dx) : Infinity;
  const tDeltaZ = dz !== 0 ? Math.abs(1 / dz) : Infinity;
  let tMaxX = dx !== 0 ? ((stepX > 0 ? (fromC + 1 - x0) : (x0 - fromC)) / Math.abs(dx)) : Infinity;
  let tMaxZ = dz !== 0 ? ((stepZ > 0 ? (fromR + 1 - z0) : (z0 - fromR)) / Math.abs(dz)) : Infinity;
  let r = fromR, c = fromC;
  const EPS = 1e-9;
  // 辺を横切る回数は最大でも (cols+rows) 回程度。念のため上限を付ける。
  for (let guard = 0; guard < (cols + rows) * 2 + 4; guard++) {
    if (r === toR && c === toC) return true;
    const cell = cellAt(r, c);
    if (!cell || !cell.walls) return false;
    if (tMaxX < tMaxZ - EPS) {
      // 縦の辺(東/西)を横切る
      if (stepX > 0 ? cell.walls.E : cell.walls.W) return false;
      c += stepX;
      tMaxX += tDeltaX;
    } else if (tMaxZ < tMaxX - EPS) {
      // 横の辺(南/北)を横切る
      if (stepZ > 0 ? cell.walls.S : cell.walls.N) return false;
      r += stepZ;
      tMaxZ += tDeltaZ;
    } else {
      // 角をかすめる: 両辺のどちらかに壁があれば遮られる
      if (stepX > 0 ? cell.walls.E : cell.walls.W) return false;
      if (stepZ > 0 ? cell.walls.S : cell.walls.N) return false;
      c += stepX;
      r += stepZ;
      tMaxX += tDeltaX;
      tMaxZ += tDeltaZ;
    }
    if (!inBounds(r, c)) return false;
  }
  return r === toR && c === toC;
}
if (typeof window !== 'undefined') (window as any).mazeGridLineOfSightClear = mazeGridLineOfSightClear;

/**
 * 敵のLvラベル/「！」マーカーを出してよいか (2026/12/09 追加)。
 * 壁で視線が遮られている敵と、正体がばれていないミミックには出さない。
 * 外部ヘルパーに依存しない自己完結関数(test/test_traps_labels.js が抽出して検証する)。
 */
function shouldShowEnemyFieldLabel(
  enemy: { isMimic?: boolean; mimicRevealed?: boolean } | null | undefined,
  losClear: boolean
): boolean {
  if (!enemy) return false;
  if (!losClear) return false;
  if (enemy.isMimic && !enemy.mimicRevealed) return false;
  return true;
}
if (typeof window !== 'undefined') (window as any).shouldShowEnemyFieldLabel = shouldShowEnemyFieldLabel;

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
let currentMazeFloorIdx: number = 0;               // 今のフロアの階数(0=1かい, 1=2かい)。resetExploration がラベルから記録する
let exploredCells: boolean[][]   = [];     // [r][c] = true/false (訪れたことがあるか)
// 2026/12/16 追加(軽量化): ミニマップ静的レイヤーのキャッシュ判定用。
// 探索マスが新しく開いたときだけ進める(毎フレームの全描画を避ける)。
let exploredCellsVersion = 0;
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
function resetExploration(grid: MazeCell[][], stageLabel: string, startR: number = 0, startC: number = 0, hotspots: Array<{ r: number; c: number }> = []): void {
  currentMazeGrid = grid;
  // 2026/12/09 追加: わな配置が階数を使うため、ラベルから階数を記録する
  currentMazeFloorIdx = (stageLabel && stageLabel.indexOf('2かい') >= 0) ? 1 : 0;
  exploredCells = [];
  exploredCellsVersion++;
  const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
  const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
  for (let r = 0; r < rows; r++) exploredCells.push(new Array(cols).fill(false));
  // スタート地点はあらかじめ見えている(101の船内は船尾スタートなので(0,0)決め打ちにしない)
  if (startR >= 0 && startR < rows && startC >= 0 && startC < cols && exploredCells[startR]) exploredCells[startR][startC] = true;
  if (minimapFloorLabelEl) minimapFloorLabelEl.textContent = stageLabel;
  if (minimapWrapEl) minimapWrapEl.style.display = 'flex';
  renderMinimap();
  // 2026/12/03 追加(dh): 動くチョコ壁を置く(対象ステージのみ。グリッドから通路の狭所を探す)
  // 2026/12/11 修正(配置重なり): 実ゴール/固定宝箱セル(hotspots)を渡し、
  // 驚き要素・夜の宝箱・動くチョコ壁が門や固定宝箱へ重ならないようにする
  if (typeof spawnMovingChocolateWallsForStage === 'function') spawnMovingChocolateWallsForStage(grid, startR, startC, hotspots);
  // 2026/12/03 追加(dj): 驚き要素5つを置く(対象ステージのみ。ラベルで階数を判定する)
  if (typeof spawnSurpriseElementsForStage === 'function') spawnSurpriseElementsForStage(grid, startR, startC, stageLabel, hotspots);
  // 2026/12/03 追加(dk): 夜だけの宝箱を置く(夜の時間帯だけ。対象ステージのみ)
  if (typeof spawnNightChestForStage === 'function') spawnNightChestForStage(grid, startR, startC, stageLabel, hotspots);
  // わな4種は beginMazePlacement の最後で台帳を使って置く(ここでは置かない)
}

/** プレイヤーの現在位置に応じて探索マスを更新する(毎フレーム呼び出す) */
function updateExploration(): void {
  if (!currentMazeGrid || !window.player) return;
  const { r, c } = worldToCell(window.player.position.x, window.player.position.z);
  const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
  const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
  if (r < 0 || r >= rows || c < 0 || c >= cols) return;
  // 2026/12/14 修正(実機報告「ステージ1でマップとフィールドの実態が違う」):
  // 従来は踏んだマスだけが開くため、開けた部屋でもミニマップは1マス幅の
  // 軌跡になり、隣の開けたマスが黒く「壁・虚空」に見えてフィールドと食い違った。
  // フィールドのカメラは壁越しに隣のマスまで見えているので、周囲3x3マスを
  // 開いて、見えている範囲とマップを一致させる(宝箱・出口の方針は不変)。
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const rr = r + dr, cc = c + dc;
      if (rr < 0 || rr >= rows || cc < 0 || cc >= cols) continue;
      if (exploredCells[rr] && !exploredCells[rr][cc]) {
        exploredCells[rr][cc] = true;
        exploredCellsVersion++;
      }
    }
  }
  renderMinimap();
}

/**
 * ミニマップに描く川のマス集合 (2026/12/09 追加: 実機報告「マップと実際にフィールドが違う」)。
 * チョコの川のマスはグリッド上は通路なので、通常の床色のままだと「普通に歩ける道」に
 * 見えてしまう。川のマスだけ色を変えて、フィールドの見た目と対応させる。
 */
function minimapRiverCellKeys(): Set<string> {
  const keys = new Set<string>();
  if (typeof chocoRivers !== 'undefined' && Array.isArray(chocoRivers)) {
    for (const river of chocoRivers) {
      for (const cell of (river.cells ?? [])) keys.add(`${cell.r},${cell.c}`);
    }
  }
  return keys;
}
window.minimapRiverCellKeys = minimapRiverCellKeys;

/**
 * ミニマップに描くスイッチゲートの壁矩形 (2026/12/09 追加: 同上の実機報告)。
 * ステージ1の橋ゲートはグリッドの辺が開いているため、グリッドの壁だけ描くと
 * 「通れる」表示になるのに実際はゲートの壁で塞がれていた。開いていないゲートの
 * 当たり判定矩形を壁として描き、フィールドと一致させる(開いたら描かない)。
 */
function minimapGateWallRects(): Array<{ minX: number; maxX: number; minZ: number; maxZ: number }> {
  const rects: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }> = [];
  if (typeof switchGates !== 'undefined' && Array.isArray(switchGates)) {
    for (const gate of switchGates) {
      if (gate.opened || !gate.handle || !gate.handle.collider) continue;
      rects.push(gate.handle.collider);
    }
  }
  // 2026/12/14 追加(同系統の横展開): 壁ミミック(チョコのかべ)はグリッド上
  // 開いている抜け道の辺を塞ぐため、描かないとミニマップは「通れる」表示に
  // なるのにフィールドは壁で塞がれている。普通の壁として描く(正体は明かさない。
  // 剥がれたあとは抜け道が開くので描かない)。
  if (typeof wallMimics !== 'undefined' && Array.isArray(wallMimics)) {
    for (const m of wallMimics) {
      if (m.popped || !m.collider) continue;
      rects.push(m.collider);
    }
  }
  // 2026/12/14 追加(全ステージ点検の横展開): グリッド上は開いているのに
  // フィールドでは門・壁で塞がれている辺が、スイッチゲートと壁ミミック以外にも
  // あった。開いていないものだけ壁として描き、フィールドと一致させる。
  // 隠し要素(隠し部屋の壁・栄養の扉・干潮小部屋・隠しの泉の壁)は従来どおり
  // 描かない(隠しは隠しのまま)。
  const pushHandle = (handle: any): void => {
    if (handle && handle.collider) rects.push(handle.collider);
  };
  // 各ステージ固有の状態は離脱後も残るものがあるため、今いるステージの
  // ものだけ描く(前のステージの壁が別の迷宮に重なって出ないように)。
  const stageNo = typeof currentStageNo === 'number' ? currentStageNo : null;
  // ステージ5 光の近道ゲート(光を持っている間だけ開く)と光の壁
  if (stageNo === 5 && typeof spiritLightGates !== 'undefined' && Array.isArray(spiritLightGates)) {
    for (const gate of spiritLightGates) {
      if (!gate.open) pushHandle(gate.handle);
    }
  }
  if (stageNo === 5 && typeof spiritLightWalls !== 'undefined' && Array.isArray(spiritLightWalls)) {
    for (const wall of spiritLightWalls) {
      if (wall.solid && wall.collider) rects.push(wall.collider);
    }
  }
  // ステージ6 金の皿門(開くとハンドル自体が消える)
  if (stageNo === 6 && typeof stage6GoldGateHandle !== 'undefined') pushHandle(stage6GoldGateHandle);
  // 釣りゲート(ステージ6・7入口。釣るまで塞がる)
  if ((stageNo === 6 || stageNo === 7) && typeof mazeFishingGate !== 'undefined' && mazeFishingGate && !mazeFishingGate.resolved) {
    for (const handle of mazeFishingGate.wallHandles || []) pushHandle(handle);
  }
  // ステージ2 中央の池の周囲壁(水がある間)と橋の出入口(水を抜いた間)
  if (stageNo === 2 && typeof stage2PondPerimeterHandles !== 'undefined' && Array.isArray(stage2PondPerimeterHandles)) {
    for (const handle of stage2PondPerimeterHandles) pushHandle(handle);
  }
  if (stageNo === 2 && typeof stage2BridgeGateHandles !== 'undefined' && Array.isArray(stage2BridgeGateHandles)) {
    for (const handle of stage2BridgeGateHandles) pushHandle(handle);
  }
  // ステージ6 干潮で閉じる潮の橋(干潮小部屋の壁は隠しなので描かない)
  if (stageNo === 6 && typeof stage6TideBridgeHandles !== 'undefined' && Array.isArray(stage6TideBridgeHandles)) {
    for (const handle of stage6TideBridgeHandles) pushHandle(handle);
  }
  // ステージ8 発酵で閉じている近道の壁
  if (stageNo === 8 && typeof stage8Ferment !== 'undefined' && stage8Ferment && Array.isArray(stage8Ferment.edges)) {
    for (const edge of stage8Ferment.edges) pushHandle(edge.handle);
  }
  // ステージ3 偽の部屋で倒れた棚が塞いだ入口(発動後はフィールドでも壁)
  if (stageNo === 3 && typeof stage3FakeRoom !== 'undefined' && stage3FakeRoom && stage3FakeRoom.entryHandle) {
    pushHandle(stage3FakeRoom.entryHandle);
  }
  // 2026/12/25 追加(周AN): 動くチョコ壁も上がっている間は壁として描く。
  // グリッド上は開いた辺のため、描かないと「通れる」表示のまま壁に
  // 塞がれていた。敵Lv/「！」の視線判定もこの一覧を共用する。
  if (typeof movingChocolateWalls !== 'undefined' && Array.isArray(movingChocolateWalls)) {
    for (const wall of movingChocolateWalls) {
      if (wall.colliderActive && wall.collider) rects.push(wall.collider);
    }
  }
  return rects;
}
window.minimapGateWallRects = minimapGateWallRects;

/**
 * ミニマップに出さない「隠し」宝箱の判定 (2026/12/09 追加: ユーザー要望で
 * 宝箱・出口の印を未探索でも出すことになったが、隠しは隠しのままにする)。
 * 対象: 秘密/記憶/隠し部屋の宝箱・夜の宝箱・深い隠しの固定宝箱・
 * 果物屋の隠し部屋・潮の窪みの宝箱・紋章の隠し箱。
 * スイッチの宝物庫・精霊の聖域・2階奥の固定宝箱・イベントの宝箱・
 * ボス報酬・ミミック(見た目は宝箱)は通常の宝箱として出す。
 */
const MINIMAP_HIDDEN_CHEST_IDS: Record<string, boolean> = {
  'stage1-f1-cream-sofa': true,    // 深い隠し(ろうそく3本)
  'stage3-f1-fruit-parlor': true,  // 果物屋の隠し部屋
  'stage6-tide-niche-chest': true, // 潮が引いたときの窪み
  'stage9-crest-cache': true,      // 紋章パズルの隠し箱
};
function isMinimapHiddenChest(id: string | null | undefined): boolean {
  if (!id) return false;
  // 2026/12/14 修正(全ステージ点検): ステージ13〜16の刷新で通常宝箱化した箱
  // (思い出の箱・かき氷の山・埋蔵箱・飴の糸の山)は、IDに memory/secret が
  // 残っているため隠し扱いでマーカーに出ていなかった。通常宝箱として出す。
  // 隠し部屋・記憶の扉の金箱(hidden-…)は従来どおり出さない。
  if (/^stage13-memory-\d+-\d+$/.test(id)) return false;
  if (/^stage1[456]-secret-\d+-\d+$/.test(id)) return false;
  if (MINIMAP_HIDDEN_CHEST_IDS[id]) return true;
  if (/secret|memory|hidden/.test(id)) return true;
  if (/^night-chest-/.test(id)) return true;
  return false;
}
window.isMinimapHiddenChest = isMinimapHiddenChest;

/**
 * ミニマップに出す宝箱マーカーの一覧 (2026/12/09 追加)。
 * 未探索のマスでも出す。開封済みと隠し宝箱は出さない。
 * 空っぽ宝箱(チュートリアル)も宝箱の見た目なので含める。
 */
function minimapChestMarkers(): Array<{ r: number; c: number; id: string | null }> {
  const markers: Array<{ r: number; c: number; id: string | null }> = [];
  if (typeof chests !== 'undefined' && Array.isArray(chests)) {
    for (const ch of chests) {
      if (ch.opened || !ch.mesh) continue;
      if (isMinimapHiddenChest(ch.id)) continue;
      const { r, c } = worldToCell(ch.mesh.position.x, ch.mesh.position.z);
      markers.push({ r, c, id: ch.id ?? null });
    }
  }
  if (typeof stageSecrets !== 'undefined' && Array.isArray(stageSecrets)) {
    for (const secret of stageSecrets) {
      if (secret.resolved) continue;
      // 2026/12/14 修正(ステージ15見直し): かき氷の山(14)・埋蔵箱(15)・
      // 飴の糸の山(16)は、掘る前は kind='dialogue' の山として置かれるため
      // マーカーに出ていなかった。通常宝箱として見える形にした箱なので、
      // 掘る前から宝箱マーカーを出す。メモ・かけら等の会話は出さない。
      const isChestMound = secret.id === 'stage14-kakigori-mound'
        || secret.id === 'stage15-buried-chest'
        || secret.id === 'stage16-candy-mound';
      if (secret.kind !== 'emptyChest' && !isChestMound) continue;
      const { r, c } = worldToCell(secret.x, secret.z);
      markers.push({ r, c, id: secret.id ?? null });
    }
  }
  return markers;
}
window.minimapChestMarkers = minimapChestMarkers;

/**
 * ミニマップに出す出口(階段・ボスの間)マーカー (2026/12/09 追加)。
 * 未探索でも出す。偽の出口は本物と区別がつかなくなるため出さない(従来どおり)。
 */
function minimapExitMarker(): { r: number; c: number; kind: string } | null {
  if (typeof bossGate === 'undefined' || !bossGate || bossGate.x === null || bossGate.z === null || bossGate.triggered) return null;
  const { r, c } = worldToCell(bossGate.x, bossGate.z);
  return { r, c, kind: bossGate.kind };
}
window.minimapExitMarker = minimapExitMarker;


/* ---------------------------------------------------------
   ミニマップ静的レイヤーのキャッシュ (2026/12/16 追加・軽量化)
   探索マス・壁・ゲート・宝箱・回復地点は、変化したときだけ
   描き直せばよいのに、従来は毎フレーム全マス(最大225マス)を
   canvasへ描き直していた。静的な部分をオフスクリーンcanvasへ
   1回だけ描いて使い回し、毎フレームは drawImage と、動く
   敵・ボス・プレイヤー矢印・出口だけを描く。描く内容・色・
   順序は従来と同じで、見た目は変わらない。
   変化の検知: 探索マスの版数、グリッド/探索配列の差し替え、
   宝箱の開封数、秘密の解決数、回復地点の消滅数、ゲート壁の
   矩形一覧、川の本数とマス数。どれか変われば描き直す。
--------------------------------------------------------- */
interface MinimapStaticCacheEntry {
  canvas: HTMLCanvasElement;
  sig: string;
  grid: MazeCell[][] | null;
  explored: boolean[][];
}
const minimapStaticCache = new Map<number, MinimapStaticCacheEntry>();
let minimapStaticCacheHits = 0;
let minimapStaticCacheMisses = 0;
function minimapStaticSignature(size: number, rows: number, cols: number): string {
  let chestOpened = 0, chestTotal = 0;
  if (typeof chests !== 'undefined' && Array.isArray(chests)) {
    chestTotal = chests.length;
    for (const ch of chests) if (ch.opened) chestOpened++;
  }
  let secretResolved = 0, secretTotal = 0;
  if (typeof stageSecrets !== 'undefined' && Array.isArray(stageSecrets)) {
    secretTotal = stageSecrets.length;
    for (const secret of stageSecrets) if (secret.resolved) secretResolved++;
  }
  let healGone = 0, healTotal = 0;
  if (typeof healSpots !== 'undefined' && Array.isArray(healSpots)) {
    healTotal = healSpots.length;
    for (const spot of healSpots) if (spot.gone || !spot.mesh) healGone++;
  }
  let riverCells = 0, riverTotal = 0;
  if (typeof chocoRivers !== 'undefined' && Array.isArray(chocoRivers)) {
    riverTotal = chocoRivers.length;
    for (const river of chocoRivers) riverCells += (river.cells ?? []).length;
  }
  const gateSig = minimapGateWallRects()
    .map(r => `${r.minX},${r.maxX},${r.minZ},${r.maxZ}`).join(';');
  return [size, rows, cols, exploredCellsVersion,
    typeof currentStageNo === 'number' ? currentStageNo : -1,
    chestTotal, chestOpened, secretTotal, secretResolved,
    healTotal, healGone, riverTotal, riverCells, gateSig].join('|');
}
window.minimapStaticCacheStats = (): { hits: number; misses: number } =>
  ({ hits: minimapStaticCacheHits, misses: minimapStaticCacheMisses });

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
  // 静的レイヤー: 変化が無ければオフスクリーンの絵を使い回す
  const staticSig = minimapStaticSignature(size, rows, cols);
  let staticEntry = minimapStaticCache.get(size);
  const staticHit = !!staticEntry && staticEntry.sig === staticSig
    && staticEntry.grid === currentMazeGrid && staticEntry.explored === exploredCells;
  let sctx: CanvasRenderingContext2D | null = null;
  if (staticHit && staticEntry) {
    minimapStaticCacheHits++;
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(staticEntry.canvas, 0, 0);
  } else {
    minimapStaticCacheMisses++;
    try {
      const canvas = staticEntry ? staticEntry.canvas : document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      sctx = canvas.getContext('2d');
      if (sctx) {
        staticEntry = { canvas, sig: staticSig, grid: currentMazeGrid, explored: exploredCells };
        minimapStaticCache.set(size, staticEntry);
      }
    } catch (e) { sctx = null; }
    if (!sctx) sctx = ctx; // オフスクリーンが使えない環境では従来どおり直接描く
  }
  if (sctx) {
  sctx.clearRect(0, 0, size, size);
  sctx.fillStyle = '#0c0a10';
  sctx.fillRect(0, 0, size, size);

  const riverCells = minimapRiverCellKeys();
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!exploredCells[r] || !exploredCells[r]![c]) continue;
      const x = offsetX + c * cell, y = offsetY + r * cell;

      const wcell = currentMazeGrid?.[r]?.[c];
      // 開口が1つも無いマス(クリームの壁・スポンジの塊)はフィールドでは
      // 壁の塊なので、床色ではなく壁色で塗って実態と一致させる
      // (2026/12/14 追加: 周囲3x3開放でこうしたマスも見えるようになったため)。
      const solid = !!(wcell && wcell.walls && wcell.walls.N && wcell.walls.S && wcell.walls.E && wcell.walls.W);
      // 川のマスはチョコ色にして、流れのある場所だと分かるようにする
      sctx.fillStyle = solid ? '#8a7a5f' : (riverCells.has(`${r},${c}`) ? '#8a5a33' : '#5a4c3e');
      sctx.fillRect(x, y, cell, cell);

      if (wcell && wcell.walls) {
        sctx.strokeStyle = '#f0e6cc';
        sctx.lineWidth = Math.max(1, cell * 0.1);
        sctx.beginPath();
        if (wcell.walls.N) { sctx.moveTo(x, y);        sctx.lineTo(x + cell, y); }
        if (wcell.walls.S) { sctx.moveTo(x, y + cell);  sctx.lineTo(x + cell, y + cell); }
        if (wcell.walls.E) { sctx.moveTo(x + cell, y);  sctx.lineTo(x + cell, y + cell); }
        if (wcell.walls.W) { sctx.moveTo(x, y);         sctx.lineTo(x, y + cell); }
        sctx.stroke();
      }
    }
  }

  // スイッチゲートの壁 (開いていないものだけ。グリッドに無い壁をフィールドと一致させる)
  {
    const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
    const wx = (x: number): number => offsetX + (x / cellConst + (cols - 1) / 2 + 0.5) * cell;
    const wz = (z: number): number => offsetY + (z / cellConst + (rows - 1) / 2 + 0.5) * cell;
    const seen = (p: { r: number; c: number }): boolean =>
      p.r >= 0 && p.r < rows && p.c >= 0 && p.c < cols && !!exploredCells[p.r] && !!exploredCells[p.r]![p.c];
    sctx.fillStyle = '#f0e6cc';
    for (const rect of minimapGateWallRects()) {
      const cx = (rect.minX + rect.maxX) / 2, cz = (rect.minZ + rect.maxZ) / 2;
      const horiz = (rect.maxX - rect.minX) > (rect.maxZ - rect.minZ);
      const a = worldToCell(horiz ? cx : cx - 0.6, horiz ? cz - 0.6 : cz);
      const b = worldToCell(horiz ? cx : cx + 0.6, horiz ? cz + 0.6 : cz);
      if (!seen(a) && !seen(b)) continue;
      sctx.fillRect(wx(rect.minX), wz(rect.minZ), wx(rect.maxX) - wx(rect.minX), wz(rect.maxZ) - wz(rect.minZ));
    }
  }

  // 宝箱アイコン (2026/12/09 変更: ユーザー要望で未探索のマスでも出す。
  // 開封済みと隠し宝箱は minimapChestMarkers 側で除く)
  minimapChestMarkers().forEach(m => {
    if (m.r < 0 || m.r >= rows || m.c < 0 || m.c >= cols) return;
    const x = offsetX + m.c * cell + cell / 2, y = offsetY + m.r * cell + cell / 2;
    sctx.fillStyle = '#ffd24a';
    sctx.strokeStyle = '#2b1810';
    sctx.lineWidth = 1;
    sctx.beginPath();
    sctx.arc(x, y, cell * 0.16, 0, Math.PI * 2);
    sctx.fill(); sctx.stroke();
  });

  // 回復地点アイコン (見つけたマスのみ。使用済みで消えた泉は出さない)
  healSpots.forEach(spot => {
    if (!spot.mesh || spot.gone) return;
    const { r, c } = worldToCell(spot.mesh.position.x, spot.mesh.position.z);
    if (r < 0 || r >= rows || c < 0 || c >= cols || !exploredCells[r] || !exploredCells[r][c]) return;
    const x = offsetX + c * cell + cell / 2, y = offsetY + r * cell + cell / 2;
    sctx.fillStyle = '#6fe0d0';
    sctx.strokeStyle = '#0e5a50';
    sctx.lineWidth = 1;
    sctx.beginPath();
    sctx.moveTo(x, y - cell * 0.18);
    sctx.lineTo(x + cell * 0.14, y);
    sctx.lineTo(x, y + cell * 0.18);
    sctx.lineTo(x - cell * 0.14, y);
    sctx.closePath();
    sctx.fill(); sctx.stroke();
  });
  if (sctx !== ctx && staticEntry) {
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(staticEntry.canvas, 0, 0);
  }
  }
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

  // ゲート(階段・ボスの間)アイコン
  // 2026/12/05 追加(実機報告): 宝箱・回復・ボスは「見つけたマス」だけアイコンが
  // 出るのに、階段/ボスの間のゲートだけミニマップに一切出ず、探索済みのマスに
  // あっても分からなかった。
  // 2026/12/09 変更(ユーザー要望): 出口の印は未探索のマスでも出す。
  // 偽の出口は対象外: 見つけても本物と区別がつかなくなるため出さない。
  {
    const exit = minimapExitMarker();
    if (exit && exit.r >= 0 && exit.r < rows && exit.c >= 0 && exit.c < cols) {
      const r = exit.r, c = exit.c;
      const x = offsetX + c * cell + cell / 2, y = offsetY + r * cell + cell / 2;
      if (exit.kind === 'stairs') {
        // 階段: 青い上向き三角(のぼる目印)
        ctx.fillStyle = '#57b6e8';
        ctx.strokeStyle = '#0d3a52';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, y - cell * 0.22);
        ctx.lineTo(x + cell * 0.2, y + cell * 0.16);
        ctx.lineTo(x - cell * 0.2, y + cell * 0.16);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
      } else {
        // ボスの間: 金色の下向き三角(ボスの赤三角と色・向きで区別する)
        ctx.fillStyle = '#ffd24a';
        ctx.strokeStyle = '#5a3a08';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, y + cell * 0.22);
        ctx.lineTo(x + cell * 0.2, y - cell * 0.16);
        ctx.lineTo(x - cell * 0.2, y - cell * 0.16);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
      }
    }
  }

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
    // 2026/12/16 修正(モーション点検ループ38): 現在地矢印がマスの
    // 中心へ吸着し、マスを跨ぐたびに1マス分跳んでいた。自分の位置は
    // 連続座標で描く(敵・宝箱等のマーカーは探索情報のため従来どおり
    // マス単位。隠し部屋などグリッド外では端のマス中心へ寄せる)。
    const cellWorld = typeof window.CELL === 'number' ? window.CELL : 4;
    const pt = minimapPlayerPoint(window.player.position.x, window.player.position.z,
      cols, rows, cellWorld, cell, offsetX, offsetY);
    const px = pt.x, py = pt.y;
    const angle = typeof playerAngle === 'number' ? playerAngle : 0;
    ctx.save();
    ctx.translate(px, py);
    // 2026/12/09 修正(実機報告): playerAngle は atan2(dx, dz) で 0=南(+z)・π=北(-z)。
    // 上向きに描いた矢印へそのまま rotate すると南北が反転する(北向きで下を向く)ため、
    // π - angle で回す。東(+x)は従来どおり右を向く。
    ctx.rotate(minimapArrowRotation(angle));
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

/**
 * プレイヤー矢印の描画位置(px)。worldToCell の丸め前の連続マス座標を
 * そのまま写すので、マス中心では従来位置と一致し、移動中は滑らかに
 * 動く。グリッド外(隠し部屋等)は端のマス中心へ寄せ、マップ外へ
 * 消えない従来挙動を保つ(ループ38)。
 */
function minimapPlayerPoint(worldX: number, worldZ: number, cols: number, rows: number,
  cellWorld: number, cellPx: number, offsetX: number, offsetY: number): { x: number; y: number } {
  const cw = cellWorld > 0 ? cellWorld : 4;
  const cc = Math.max(0, Math.min(cols - 1, worldX / cw + (cols - 1) / 2));
  const rr = Math.max(0, Math.min(rows - 1, worldZ / cw + (rows - 1) / 2));
  return { x: offsetX + (cc + 0.5) * cellPx, y: offsetY + (rr + 0.5) * cellPx };
}
window.minimapPlayerPoint = minimapPlayerPoint;

/** プレイヤー矢印の回転量。上向きに描いた矢印を、playerAngle(atan2(dx,dz), 0=南)へ合わせる */
function minimapArrowRotation(playerAngleRad: number): number {
  return Math.PI - playerAngleRad;
}
window.minimapArrowRotation = minimapArrowRotation;

/** ミニマップ(小)と、開いていれば拡大表示も更新する */
function renderMinimap(): void {
  if (minimapCanvas) drawMinimapOn(minimapCtx, minimapCanvas.width);
  if (minimapZoomOpen && minimapZoomCanvas) drawMinimapOn(minimapZoomCtx, minimapZoomCanvas.width);
}

// 周DH: 迷宮探索の畳み入口(2026/12/26)。迷宮の状態は島へ戻っても
// メモリに残る(場面オブジェクト・グリッド・探索マス・現在ステージ・
// 捕獲回数・エンカウント猶予・敵Lvラベル)ため、セーブ置き換えの
// 共通入口からここでまとめて畳む。場面オブジェクトは参照を捨てるだけ
// だとメッシュが残るので clearStageObjects で片付け、場面世代も進めて
// 保留中のエンカウント/ゲート遷移を打ち切らせる。次のステージ入場は
// 従来どおり setup 側が置き直す(数値・判定・解放条件は不変)。
function resetMazeExplorationForSaveRestore(): void {
  if (typeof clearStageObjects === 'function') clearStageObjects();
  minimapZoomOpen = false;
  if (minimapZoomOverlay) minimapZoomOverlay.style.display = 'none';
  if (minimapWrapEl) minimapWrapEl.style.display = 'none';
  if (minimapFloorLabelEl) minimapFloorLabelEl.textContent = '';
  currentMazeGrid = null;
  currentMazeFloorIdx = 0;
  exploredCells = [];
  exploredCellsVersion++;
  minimapStaticCache.clear();
  currentStageNo = null;
  captureUsesLeft = typeof window.MAX_CAPTURE_USES === 'number' ? window.MAX_CAPTURE_USES : 3;
  if (typeof encounterGraceUntil === 'number') encounterGraceUntil = 0;
  // 凍結した敵Lvラベル(プールDOM)と追跡の暗転・案内も残さない
  if (typeof mapEnemyLabelsEl !== 'undefined' && mapEnemyLabelsEl) {
    for (const el of Array.from(mapEnemyLabelsEl.children)) {
      (el as HTMLElement).style.display = 'none';
    }
  }
  const chaseVignetteEl = document.getElementById('chase-vignette');
  if (chaseVignetteEl) chaseVignetteEl.style.display = 'none';
  const stageGuideHintEl = document.getElementById('stage-guide-hint');
  if (stageGuideHintEl) stageGuideHintEl.style.display = 'none';
}
if (typeof window !== 'undefined') (window as any).resetMazeExplorationForSaveRestore = resetMazeExplorationForSaveRestore;

// 2026/08/28 追加: let宣言がwindowに自動で乗らないバグの一括修正(詳細はconfig.ts参照)
window.mazeSceneGeneration = mazeSceneGeneration;
