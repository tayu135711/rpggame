/* =========================================================
   battle-scene.js — バトル: 3Dシーン初期化・敵配置・基本エフェクト
   (旧 battle.js を分割 / 2026/08/03 リファクタ)
   内容: バトル用ミニ3Dシーン, キャンバスリサイズ, バトル状態(battleState)の
        中心的な変数群, モデル配置, ロックオン演出, ダメージポップアップ,
        衝撃波, とくぎ技名バナー
   依存: THREE, config.js, models-*.js(旧models.js。2026/08/11分割: common→trainer→scenery→stage1→stage2-3→stage4-5→stage6〜9→enemy-types), party.js, island.js
   読み込み順: config.js → ... → island.js →
        battle-scene.js → battle-camera.js → battle-effects.js →
        battle-ui.js → battle-commands.js → main.js
========================================================= */

/* ---------------------------------------------------------
   バトル内タイムスケール (スローモーション用の仮想時計) (2026/09 追加)
   目的: ボス撃破時などで「時間の流れそのもの」を遅くする。
   battle-effects.js / battle-camera.js の各種演出(atkAnim/defeatAnim/
   faintAnim/enterAnim/カメラシェイク等)は元々すべて performance.now() を
   直接参照する「start時刻 + duration」方式で動いていたので、その参照先を
   ここで管理する仮想時刻 battleNow() に差し替えるだけで、演出全体の
   再生速度をまとめてコントロールできる。
   setTimeoutベースの wait()(battle-ui.js)や SFX 再生には一切触れないので、
   コマンド選択のテンポや効果音のピッチには影響しない。
   main.js の animate() のうち「バトル中」の分岐からのみ毎フレーム
   updateBattleClock() を呼ぶ設計にしており、フィールド探索側の分岐には
   一切登場しないため、副作用はバトル演出の中だけに閉じている。
--------------------------------------------------------- */
let battleTimeScale: number = 1;
let battleVirtualTime: number = performance.now();
let battleClockLastReal: number = performance.now();
let battleSlowMoUntilReal: number = 0; // 実時間でこのタイムスタンプまでスロー状態を維持する

/** 毎フレーム(バトル中のみ)呼び出して仮想時計を進める。main.jsのanimate()から呼ぶ。 */
function updateBattleClock(): void {
  const nowReal = performance.now();
  let realDt = nowReal - battleClockLastReal;
  battleClockLastReal = nowReal;
  if (realDt < 0) realDt = 0;
  if (realDt > 250) realDt = 250; // タブが非アクティブだった場合等の巨大ジャンプを防ぐ
  if (battleSlowMoUntilReal && nowReal >= battleSlowMoUntilReal) {
    battleTimeScale = 1;
    battleSlowMoUntilReal = 0;
  }
  battleVirtualTime += realDt * battleTimeScale;
}

/** バトル演出用の「現在時刻」。atkAnim/defeatAnim等のstart記録・経過時間の計算はすべてこれを使う。 */
function battleNow(): number {
  return battleVirtualTime;
}

/**
 * バトル演出の時間の流れを scale 倍速にする(例: 0.22 = 通常の22%の速さ = スローモーション)。
 * realDurationMs で指定した実時間が経過すると自動的に通常速度(1倍)へ戻る。
 * ボス撃破演出などの一発演出専用。
 */
function setBattleSlowMotion(scale: number, realDurationMs: number): void {
  battleTimeScale = scale;
  battleSlowMoUntilReal = performance.now() + realDurationMs;
}

/** 即座に通常速度へ戻す(演出の中断・バトル終了時の保険用)。 */
function resetBattleTimeScale(): void {
  battleTimeScale = 1;
  battleSlowMoUntilReal = 0;
}

window.updateBattleClock = updateBattleClock;
window.battleNow = battleNow;
window.setBattleSlowMotion = setBattleSlowMotion;
window.resetBattleTimeScale = resetBattleTimeScale;

/* ---------------------------------------------------------
   バトル用ミニ3Dシーン (敵が正面奥、味方が手前)
--------------------------------------------------------- */
const battleCanvas   = document.getElementById('battle-canvas') as HTMLCanvasElement | null;
const battleScene    = new THREE.Scene();
const battleCamera   = new THREE.PerspectiveCamera(42, 1, 0.1, 50);
const battleCameraBase = new THREE.Vector3(0, 2.5, 4.6);
const battleCameraLookAt = new THREE.Vector3(0, 1.0, -1.2);
battleCamera.position.copy(battleCameraBase);
battleCamera.lookAt(battleCameraLookAt);
const battleRenderer = new THREE.WebGLRenderer({ canvas: battleCanvas || undefined, antialias: true, alpha: true });

// クリックで敵をロックオンできるようにする（3D上から直感的にターゲット選択）
interface BattleVector3Like {
  x: number;
  y: number;
  z: number;
  clone(): BattleVector3Like;
  project(camera: any): BattleVector3Like;
}

interface BattleObject3DLike {
  id: number;
  position: BattleVector3Like & { set(x: number, y: number, z: number): void };
  rotation: { x: number; y: number; z: number };
  scale: { set(x: number, y: number, z: number): void };
  userData: Record<string, any>;
  visible: boolean;
  add(child: any): void;
  traverse(callback: (object: BattleObject3DLike) => void): void;
}

function projectToCanvasPos(vec3: BattleVector3Like): { x: number; y: number } {
  if (!battleCanvas) return { x: 0, y: 0 };
  const v = vec3.clone();
  v.project(battleCamera);
  const w = battleCanvas.clientWidth || battleCanvas.width;
  const h = battleCanvas.clientHeight || battleCanvas.height;
  return { x: (v.x * 0.5 + 0.5) * w, y: ( -v.y * 0.5 + 0.5) * h };
}

function pickEnemyAtCanvas(px: number, py: number): number | null {
  if (!battleState || !enemyBattleModels || !battleCanvas) return null;
  const state = battleState;
  let best: number | null = null;
  let bestDist = Infinity;
  enemyBattleModels.forEach((m: any, i: number) => {
    if (!m || !state.enemies[i] || state.enemies[i].hp <= 0) return;
    const p = projectToCanvasPos(m.position);
    const d = Math.hypot(p.x - px, p.y - py);
    if (d < bestDist) { bestDist = d; best = i; }
  });
  // クリックは近ければターゲット、閾値はキャンバスの最小辺の6%程度
  const minSide = Math.min(battleCanvas.clientWidth || battleCanvas.width, battleCanvas.clientHeight || battleCanvas.height);
  if (best !== null && bestDist < Math.max(24, minSide * 0.06)) return best;
  return null;
}

if (battleCanvas) {
  battleCanvas.addEventListener('click', (ev: MouseEvent) => {
    const rect = battleCanvas.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const y = ev.clientY - rect.top;
    const idx = pickEnemyAtCanvas(x, y);
    if (idx !== null && battleState && battleState.enemies[idx] && battleState.enemies[idx].hp > 0) {
      battleState.targetIdx = idx;
      battleState.isLockedOn = true; // 2026/08/06 追加: 明示的にロックオンした状態にする(総攻撃でも固定される)
      if (typeof window.updateHpBar === 'function') window.updateHpBar();
      // 小さなフィードバック音
      if (typeof window.SFX !== 'undefined') window.SFX.menu();
    }
  });
}

// ライティング
battleScene.add(new THREE.HemisphereLight(0xffffff, 0xffd9ec, 1.0));
const battleSun = new THREE.DirectionalLight(0xffffff, 0.8);
battleSun.position.set(3, 5, 4);
battleScene.add(battleSun);

// バトルフロア(半透明)
const battleFloor = new THREE.Mesh(
  new THREE.CircleGeometry(3.6, 24),
  new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 })
);
battleFloor.rotation.x = -Math.PI / 2;
battleFloor.position.z = -0.5;
battleScene.add(battleFloor);

/* ---------------------------------------------------------
   戦闘背景の動的生成 (ステージに応じた背景)
--------------------------------------------------------- */
interface BattleEnemyType extends EnemyTypeLike {
  name: string;
  baseHp: number;
  atk?: number;
  element?: ElementKey;
  captureBaseHp?: number;
  battleScale?: number;
  fleeResistance?: number;
  summonMoveName?: string;
  summonAllyIndices?: number[];
  build?: (opts?: Record<string, unknown>) => any;
}

interface BattleEnemy {
  type: BattleEnemyType;
  hp: number;
  maxHp: number;
  alive?: boolean;
  isBoss?: boolean;
  isPhase2?: boolean;
  isGuardBoss?: boolean;
  isSummoned?: boolean;
  isDiscountSticker?: boolean;
  isExBoss?: boolean;
  exIdx?: number;
  mesh?: any;
  colorVariant?: { colorHex: number; emissiveHex?: number };
  atkDebuffMult?: number;
  atkDebuffTurns?: number;
  bound?: boolean;
  stunTurns?: number;
  isMimic?: boolean;
  summonUsed?: boolean;
  // 2026/09/08 追加: 仲間になったボスが「毒/やけど」必殺技を使った際、敵側に付与する継続ダメージ状態
  dotTurns?: number;
  dotPctPerTurn?: number;
  dotLabel?: string;
  dotColorVar?: string;
  // 2026/09/08 追加: ボスの自己強化必殺技(壱=ぼうぎょ上昇, マロンライダー=こうげき上昇)用
  atkBuffMult?: number;
  atkBuffTurns?: number;
  defBuffMult?: number;
  defBuffTurns?: number;
  // 2026/09/09 追加: 仲間になったボスの「すばやさダウン」必殺技用
  spdBuffMult?: number;
  spdBuffTurns?: number;
  [key: string]: unknown;
}

interface BattleState {
  enemies: BattleEnemy[];
  targetIdx: number;
  isLockedOn: boolean;
}

let battleBgGroup: any = null;
let battleState: BattleState | null = null; // 背景初期化より前に参照されるため先に宣言
// バトル開始直後のフラグ: 最初のコマンド選択時だけカメラを引いて全体を見せるために使う
let battleJustStarted: boolean = false;

/**
 * ステージごとの戦闘背景プロップ (2026/08/15 追加)。
 */
function getBattleBiomeBuilder(stageNo: number): (() => any) | null {
  switch (stageNo) {
    case 1: return () => Math.random() < 0.5 ? window.buildBerryBushProp(0x6a5a34, 0xff8fa8) : window.buildRockClusterProp(0xc9a878);
    case 2: return () => Math.random() < 0.6 ? window.buildPineTreeProp(0x3a6a2e, 0x4a3624) : window.buildLeafyTreeProp(0x4a8a3a, 0x5a4028);
    case 3: return () => Math.random() < 0.6 ? window.buildBerryBushProp(0x5a7a2a, 0xffa83a) : window.buildLeafyTreeProp(0x8fbf4a, 0x8a5a2e);
    case 5: return () => Math.random() < 0.5 ? window.buildLeafyTreeProp(0xbfe0e8, 0xd8e8ec) : window.buildRockClusterProp(0x9fc4d4);
    case 6: return () => window.buildRockClusterProp(0x7a7266);
    case 7: return () => window.buildRockClusterProp(0x4a2a22);
    case 8: return () => Math.random() < 0.5 ? window.buildLeafyTreeProp(0xd8a850, 0x6a4a28) : window.buildBerryBushProp(0x7a8a3a, 0xf0d888);
    case 12: return () => window.buildPineTreeProp(0x223a24, 0x2a2018);
    default: return null; // 海上(4)・城内(9)・祭壇(10)・深淵(11)などは今まで通り無地
  }
}

/** 遠景プロップを弧状に並べる(2026/08/15 追加、上のgetBattleBiomeBuilderと対) */
function populateBattleBgDecorations(stageNo: number): void {
  const builder = (typeof getBattleBiomeBuilder === 'function') ? getBattleBiomeBuilder(stageNo) : null;
  if (!builder || !battleBgGroup) return;
  const count = 6;
  for (let i = 0; i < count; i++) {
    const t     = i / (count - 1); // 0〜1
    const angle = (t - 0.5) * 2.0; // -1.0〜1.0 rad、カメラ正面に扇状に広げる
    const dist  = 9 + Math.random() * 4;
    const obj = builder();
    if (!obj) continue;
    obj.position.set(Math.sin(angle) * dist, 0, -1.5 - Math.cos(angle) * dist);
    const s = 1.1 + Math.random() * 0.6; // 遠景なので少し大きめにして存在感を出す
    obj.scale.set(s, s, s);
    obj.rotation.y = Math.random() * Math.PI * 2;
    obj.traverse((o: any) => { o.castShadow = false; o.receiveShadow = false; }); // 遠景は影を落とさず軽量に
    battleBgGroup.add(obj);
  }
}

/* ---------------------------------------------------------
   戦闘背景: 描いた1枚絵の背景画像 (2026/08/16 追加)
--------------------------------------------------------- */
const STAGE_BG_IMAGES: Record<number, string> = {
  9: 'images/backgrounds/BB_entrance001.png', // カニロードの城: 大広間の入口イラスト
};

const battleBgTextureCache: Record<string, any> = {}; // url → THREE.Texture (一度読み込んだら使い回す)
const battleBgTextureLoader = (typeof THREE !== 'undefined') ? new THREE.TextureLoader() : null;

/** 画像を(キャッシュがあればそれを、無ければ読み込んで)Promiseで返す */
function loadBattleBgTexture(url: string): Promise<any> {
  if (battleBgTextureCache[url]) return Promise.resolve(battleBgTextureCache[url]);
  return new Promise((resolve, reject) => {
    if (!battleBgTextureLoader) {
      reject(new Error('TextureLoader not available'));
      return;
    }
    battleBgTextureLoader.load(
      url,
      (tex: any) => {
        battleBgTextureCache[url] = tex;
        resolve(tex);
      },
      undefined,
      (err: any) => reject(err)
    );
  });
}

/**
 * テクスチャをplaneWxplaneHの板に「はみ出す分はトリミングして隙間なく敷き詰める」
 * (CSSのbackground-size:coverと同じ考え方)UVに設定する。
 */
function fitTextureCover(tex: any, planeW: number, planeH: number): void {
  const img = tex.image;
  if (!img || !img.width) return;
  const imgAspect   = img.width / img.height;
  const planeAspect = planeW / planeH;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  if (imgAspect > planeAspect) {
    // 画像の方が横長 → 左右をトリミング
    const repeatX = planeAspect / imgAspect;
    tex.repeat.set(repeatX, 1);
    tex.offset.set((1 - repeatX) / 2, 0);
  } else {
    // 画像の方が縦長(または同じ) → 上下をトリミング
    const repeatY = imgAspect / planeAspect;
    tex.repeat.set(1, repeatY);
    tex.offset.set(0, (1 - repeatY) / 2);
  }
}

/** そのdepth(カメラからのおおよその距離)で画面を確実に覆えるplaneサイズを、現在のcanvas縦横比から計算する */
function computeCoveringPlaneSize(depthFromCamera: number, marginMult: number = 1.4): { width: number; height: number } {
  const vFovRad  = THREE.MathUtils.degToRad(battleCamera.fov);
  const fullH    = 2 * Math.tan(vFovRad / 2) * depthFromCamera;
  const w        = (battleCanvas && battleCanvas.clientWidth)  || 460;
  const h        = (battleCanvas && battleCanvas.clientHeight) || 210;
  const aspect   = w / h;
  const fullW    = fullH * aspect;
  return { width: fullW * marginMult, height: fullH * marginMult };
}

const BATTLE_BG_IMAGE_DEPTH_Z = -15;      // 遠景イラストのワールドZ座標(カメラは概ねz=3〜8を移動する)
const BATTLE_BG_HAZE_DEPTH_Z  = -8;       // 中景ヘイズ(雰囲気づけの半透明レイヤー)のワールドZ座標

let battleBgImagePlane: any = null;
let battleBgHazePlane: any  = null;
let battleBgImageToken = 0; // 読み込み中にステージが切り替わった場合の競合防止用

/** 中景の半透明ヘイズ板を作る(遠景イラストと手前の床の間に空気感を1枚挟むことで奥行きを強調する) */
function buildBattleBgHazePlane(themeColorHex: number): any {
  const canvas = document.createElement('canvas');
  canvas.width = 128; canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const grad = ctx.createRadialGradient(64, 96, 4, 64, 96, 96);
  grad.addColorStop(0, 'rgba(255,255,255,0.22)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.08)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  const size = computeCoveringPlaneSize(Math.abs(battleCameraBase.z - BATTLE_BG_HAZE_DEPTH_Z), 1.6);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(size.width, size.height),
    new THREE.MeshBasicMaterial({ map: tex, color: themeColorHex, transparent: true, depthWrite: false })
  );
  mesh.position.set(0, size.height * 0.28, BATTLE_BG_HAZE_DEPTH_Z);
  return mesh;
}

/**
 * ステージに割り当てられた背景イラストを読み込み、遠景プレーン+中景ヘイズの
 * 2層をbattleBgGroupへ追加する。
 */
function applyBattleBgImage(stageNo: number, url: string): void {
  const myToken = ++battleBgImageToken;
  battleScene.fog = null; // 描いた背景を霧でぼかしたくないので、画像ステージでは無効化
  loadBattleBgTexture(url).then((tex: any) => {
    if (myToken !== battleBgImageToken || !battleBgGroup) return;
    const size = computeCoveringPlaneSize(Math.abs(battleCameraBase.z - BATTLE_BG_IMAGE_DEPTH_Z));
    const planeTex = tex.clone();
    planeTex.needsUpdate = true;
    fitTextureCover(planeTex, size.width, size.height);
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(size.width, size.height),
      new THREE.MeshBasicMaterial({ map: planeTex })
    );
    plane.position.set(0, size.height * 0.34, BATTLE_BG_IMAGE_DEPTH_Z);
    battleBgImagePlane = plane;
    battleBgGroup.add(plane);

    // 中景ヘイズ(パララックスの中間層)
    const stageColors = window.STAGE_THEME_COLORS;
    const defaultColors = window.STAGE_THEME_DEFAULT;
    const [, themeC2] = (typeof stageColors !== 'undefined' && stageColors[stageNo])
      || (typeof defaultColors !== 'undefined' ? defaultColors : ['#9aa3ad', '#5f6870']);
    battleBgHazePlane = buildBattleBgHazePlane(new THREE.Color(themeC2).getHex());
    if (battleBgHazePlane) battleBgGroup.add(battleBgHazePlane);
  }).catch((err: any) => {
    console.warn('[battle-bg] 背景イラストの読み込みに失敗しました:', url, err);
  });
}

function updateBattleBackground(): void {
  if (battleBgGroup) {
    battleScene.remove(battleBgGroup);
  }
  battleBgGroup = new THREE.Group();
  battleScene.add(battleBgGroup);
  battleBgImagePlane = null;
  battleBgHazePlane  = null;

  const currentStage: number = currentStageNo || 1;
  const bgImageUrl = STAGE_BG_IMAGES[currentStage];
  if (bgImageUrl) {
    battleScene.background = new THREE.Color(0x000000);
    battleFloor.material.color.setHex(0xffffff);
    battleFloor.material.opacity = 0.28;
    applyBattleBgImage(currentStage, bgImageUrl);
    populateBattleBgDecorations(currentStage);
    return;
  }
  battleBgImageToken++;

  const islandOverlay = document.getElementById('island-overlay');
  const islandVisible = islandOverlay ? islandOverlay.style.display !== 'none' : false;
  const stageColors = window.STAGE_THEME_COLORS;
  const defaultColors = window.STAGE_THEME_DEFAULT;
  const [themeC1, themeC2] = (typeof stageColors !== 'undefined' && stageColors[currentStage])
    || (typeof defaultColors !== 'undefined' ? defaultColors : ['#9aa3ad', '#5f6870']);
  if (battleState && !islandVisible) {
    const dark = new THREE.Color(themeC2);
    battleScene.background = dark;
    battleScene.fog = new THREE.Fog(dark.getHex(), 6, 14);
    battleFloor.material.color.copy(dark).lerp(new THREE.Color(0xffffff), 0.3);
    battleFloor.material.opacity = 0.85;
  } else {
    const sky = new THREE.Color(themeC1).lerp(new THREE.Color(0x8fd0e8), 0.5);
    battleScene.background = sky;
    battleScene.fog = new THREE.Fog(sky.getHex(), 7, 15);
    battleFloor.material.color.setHex(0xffffff);
    battleFloor.material.opacity = 0.35;
  }
  populateBattleBgDecorations(currentStage);
}
updateBattleBackground();

/* ---------------------------------------------------------
   バトルキャンバスのリサイズ
--------------------------------------------------------- */
function resizeBattleCanvas(): void {
  if (!battleCanvas) return;
  const w = battleCanvas.clientWidth  || 460;
  const h = battleCanvas.clientHeight || 210;
  battleRenderer.setSize(w, h, false);
  battleCamera.aspect = w / h;
  battleCamera.updateProjectionMatrix();
  refreshBattleBgImagePlaneSize();
}

function refreshBattleBgImagePlaneSize(): void {
  if (battleBgImagePlane && battleBgImagePlane.material.map) {
    const size = computeCoveringPlaneSize(Math.abs(battleCameraBase.z - BATTLE_BG_IMAGE_DEPTH_Z));
    battleBgImagePlane.geometry.dispose();
    battleBgImagePlane.geometry = new THREE.PlaneGeometry(size.width, size.height);
    battleBgImagePlane.position.y = size.height * 0.34;
    fitTextureCover(battleBgImagePlane.material.map, size.width, size.height);
  }
  if (battleBgHazePlane) {
    const size = computeCoveringPlaneSize(Math.abs(battleCameraBase.z - BATTLE_BG_HAZE_DEPTH_Z), 1.6);
    battleBgHazePlane.geometry.dispose();
    battleBgHazePlane.geometry = new THREE.PlaneGeometry(size.width, size.height);
    battleBgHazePlane.position.y = size.height * 0.28;
  }
}

if (typeof ResizeObserver !== 'undefined') {
  const battleCanvasWrapEl = document.getElementById('battle-stage-wrap');
  if (battleCanvasWrapEl) {
    new ResizeObserver(() => resizeBattleCanvas()).observe(battleCanvasWrapEl);
  }
}

/* ---------------------------------------------------------
   バトル状態
--------------------------------------------------------- */
let allyModels: BattleObject3DLike[]        = [];   // 各要素.userData.fighter で対応するfighterを参照
let enemyBattleModels: BattleObject3DLike[] = [];   // battleState.enemies と同じ並び順(複数体対応。2026/07/25 追加)
// 2026/09/03 追加: 撃破時の消滅演出(縮小+フェード)を再生している間だけモデルを保持する配列。
// battleState.enemies/enemyBattleModelsからは既に外れているが、見た目上はまだ少しだけ残す。
let defeatingModels: BattleObject3DLike[] = [];

/** 現在ターゲット中の敵を返す (battleState.enemies[targetIdx]) */
/** 現在ターゲット中の敵を返す (battleState.enemies[targetIdx]) */
function currentEnemy(): BattleEnemy | null {
  if (!battleState || !battleState.enemies) return null;
  return battleState.enemies[battleState.targetIdx] || battleState.enemies[0] || null;
}

/** 敵1体に対応する3Dモデルを返す */
function enemyMeshFor(e: BattleEnemy): BattleObject3DLike | null {
  if (!battleState) return null;
  const idx = battleState.enemies.indexOf(e);
  return idx !== -1 ? enemyBattleModels[idx] ?? null : null;
}

/**
 * 素早さを返す(専用のステータス値は持たず、こうげき力から簡易的に算出する。
 */
function getSpeed(entity: any): number {
  if (!entity) return 10;
  const spdMult = (entity.spdBuffTurns > 0 && entity.spdBuffMult) ? entity.spdBuffMult : 1;
  const freshnessSpdMult = (typeof window.getFreshnessEffects === 'function') ? window.getFreshnessEffects(entity).spdMult : 1;
  if (entity.isTrainer) return (14 + Math.random() * 2) * spdMult;
  const atk = typeof entity.atk === 'number'
    ? entity.atk
    : ((entity.type && entity.type.atk) || (entity.typeRef && entity.typeRef.atk) || 5);
  return (6 + atk * 0.9 + Math.random() * 2) * spdMult * freshnessSpdMult;
}

/** 敵の人数に応じた配置 */
function getEnemyLayout(count: number): { x: number; z: number }[] {
  if (count <= 1) return [{ x: 0, z: -2.2 }];
  if (count === 2) return [{ x: -1.3, z: -2.4 }, { x: 1.3, z: -2.4 }];
  return [{ x: -1.9, z: -2.3 }, { x: 0, z: -2.9 }, { x: 1.9, z: -2.3 }];
}

/**
 * 遭遇時に一緒に出す敵グループを作る。ボスは単体のまま。
 */
function buildEncounterGroup(seedEnemy: BattleEnemy): BattleEnemy[] {
  if (seedEnemy.isBoss) return [seedEnemy];
  const roll = Math.random();
  const extraCount = roll < 0.45 ? 0 : (roll < 0.8 ? 1 : 2); // 45%単体 / 35%2体 / 20%3体
  const group = [seedEnemy];
  const mobTypeIdx = window.STAGE_MOB_TYPE_IDX;
  const stageNo = currentStageNo || 1;
  const mobPool = (mobTypeIdx && mobTypeIdx[stageNo]) || [0, 2, 3, 4, 5];
  const enemyTypes = window.ENEMY_TYPES;
  for (let i = 0; i < extraCount; i++) {
    const type = Math.random() < 0.6
      ? seedEnemy.type
      : (enemyTypes ? enemyTypes[mobPool[Math.floor(Math.random() * mobPool.length)]] : seedEnemy.type);
    group.push({
      type, hp: type.baseHp, maxHp: type.baseHp,
      alive: true, isBoss: false, mesh: null,
      atkDebuffMult: 1, atkDebuffTurns: 0, bound: false,
    });
  }
  return group;
}

/* ---------------------------------------------------------
   バトルモデル配置
--------------------------------------------------------- */
function disposeModel(m: BattleObject3DLike): void {
  if (!m) return;
  m.traverse((o: any) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      (Array.isArray(o.material) ? o.material : [o.material]).forEach((mat: any) => {
        if (mat.map) mat.map.dispose();
        mat.dispose();
      });
    }
  });
}

function clearBattleModels(): void {
  allyModels.forEach(m => { battleScene.remove(m); disposeModel(m); });
  allyModels = [];
  enemyBattleModels.forEach(m => { if (m) { battleScene.remove(m); disposeModel(m); } });
  enemyBattleModels = [];
  // 2026/09/03 追加: 前の戦闘の撃破演出が終わりきらないまま次の戦闘に入るケースの保険。
  defeatingModels.forEach(m => { if (m) { battleScene.remove(m); disposeModel(m); } });
  defeatingModels = [];
  // 2026/09/01 修正: TS移行(var→let)でwindow.allyModels/window.enemyBattleModelsが
  // 初回読み込み時の空配列のまま固定されてしまい、findModelFor()などwindow経由の参照が
  // 常に古い(空の)配列を見てしまっていたバグを修正。再代入のたびにwindow側も同じ配列を
  // 指すように連動させ直す(この後のpush()はin-place変更なので、これだけで以降も追従する)。
  window.allyModels = allyModels;
  window.enemyBattleModels = enemyBattleModels;
  window.defeatingModels = defeatingModels;
}

function ensureModelArmNodes(m: BattleObject3DLike): void {
  if (!m) return;
  if (!m.userData) m.userData = {};
  try {
    if (!m.userData.armL) {
      const aL = new THREE.Object3D(); aL.name = 'armL'; aL.position.set(0, 0.5, 0);
      m.add(aL); m.userData.armL = aL;
    }
    if (!m.userData.armR) {
      const aR = new THREE.Object3D(); aR.name = 'armR'; aR.position.set(0, 0.5, 0);
      m.add(aR); m.userData.armR = aR;
    }
  } catch (e) { /* noop */ }
}

function placeBattleModels(): void {
  clearBattleModels();
  const getFightersFn = window.getAllFighters;
  const fighters: any[] = typeof getFightersFn === 'function' ? getFightersFn() : [];
  const n        = fighters.length;
  const spacing  = Math.min(1.05, 4.6 / Math.max(n, 1));
  const scale    = 0.6;

  fighters.forEach((f, i) => {
    const buildTrainerFn = window.buildTrainerModel;
    const m = f.isTrainer
      ? (typeof buildTrainerFn === 'function' ? buildTrainerFn({ clothed: !!(f.equips && f.equips['服']), hatless: !!(f.equips && f.equips['頭']), bootless: !!(f.equips && f.equips['足']) }) : new THREE.Object3D())
      : (f.evolved && f.typeRef && f.typeRef.evolvedBuild ? f.typeRef.evolvedBuild({ ally: true }) : (f.typeRef ? f.typeRef.build({ ally: true, hatless: !!(f.equips && f.equips['頭']) }) : new THREE.Object3D()));
    if (typeof window.attachEquipmentVisuals === 'function') window.attachEquipmentVisuals(m, f);
    if (typeof window.getFreshnessTintHex === 'function') {
      const tint = window.getFreshnessTintHex(f);
      if (tint && typeof window.applyColorVariantToMesh === 'function') {
        window.applyColorVariantToMesh(m, tint.colorHex, tint.emissiveHex, tint.intensity);
      }
    }
    m.scale.set(scale, scale, scale);
    const px = (i - (n - 1) / 2) * spacing;
    const pz = 1.4;
    m.position.set(px, 0, pz);
    m.rotation.y        = Math.PI; // 敵の方向を向く
    m.userData.fighter   = f;
    m.userData.baseScale = scale;
    m.userData.baseX     = px;
    m.userData.baseZ     = pz;
    m.visible            = true;
    ensureModelArmNodes(m);
    battleScene.add(m);
    allyModels.push(m);
  });

  // 敵モデル
  if (battleState && battleState.enemies) {
    const layout     = getEnemyLayout(battleState.enemies.length);
    const groupScale = battleState.enemies.length > 1 ? 0.86 : 1;
    battleState.enemies.forEach((e: any, i: number) => {
      const pos = layout[i] || { x: 0, z: -2.2 };
      const m = e.type && typeof e.type.build === 'function' ? e.type.build() : new THREE.Object3D();
      m.position.set(pos.x, 0, pos.z);
      m.rotation.y = 0;
      const bScale = (e.type?.battleScale || 1) * groupScale;
      m.scale.set(bScale, bScale, bScale);
      m.userData.baseScale = bScale;
      m.userData.baseX     = pos.x;
      m.userData.baseZ     = pos.z;
      ensureModelArmNodes(m);
      if (e.colorVariant && typeof window.applyColorVariantToMesh === 'function') {
        window.applyColorVariantToMesh(m, e.colorVariant.colorHex, e.colorVariant.emissiveHex);
      }
      battleScene.add(m);
      enemyBattleModels.push(m);
    });
  }
}

/* ---------------------------------------------------------
   ロックオン演出 (2026/07/28 追加)
--------------------------------------------------------- */
let lockOnReticle: any = null;

function buildLockOnReticleSprite(): any {
  const canvas = document.createElement('canvas');
  canvas.width = 128; canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.Object3D();
  ctx.clearRect(0, 0, 128, 128);
  const cx = 64, cy = 64, r = 46, bracket = 22;

  // 4隅の「かぎかっこ」ブラケット
  ctx.strokeStyle = '#ff3b3b';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sy]) => {
    const x = sx!;
    const y = sy!;
    const bx = cx + x * r, by = cy + y * r;
    ctx.beginPath();
    ctx.moveTo(bx - x * bracket, by);
    ctx.lineTo(bx, by);
    ctx.lineTo(bx, by - y * bracket);
    ctx.stroke();
  });

  // 中心の小さな照準ひし形
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 10); ctx.lineTo(cx + 10, cy); ctx.lineTo(cx, cy + 10); ctx.lineTo(cx - 10, cy);
  ctx.closePath();
  ctx.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.85, 0.85, 0.85);
  sprite.renderOrder = 999;
  return sprite;
}

/** 現在ターゲット中の敵の頭上にロックオン枠を表示・追従・回転させる */
function updateLockOnReticle(): void {
  const targetMesh = battleState ? enemyBattleModels[battleState.targetIdx] : null;
  if (!targetMesh) {
    if (lockOnReticle) lockOnReticle.visible = false;
    return;
  }
  if (!lockOnReticle) {
    lockOnReticle = buildLockOnReticleSprite();
    battleScene.add(lockOnReticle);
  }
  lockOnReticle.visible = true;
  const headY = 1.5 * (targetMesh.userData.baseScale || 1) + 0.3;
  lockOnReticle.position.set(targetMesh.position.x, targetMesh.position.y + headY, targetMesh.position.z);

  const t = battleNow() / 1000;
  lockOnReticle.material.rotation = t * 1.6; // くるくる回転してロックオン感を出す
  const pulse = 1 + Math.sin(t * 4) * 0.07;
  lockOnReticle.scale.set(0.85 * pulse, 0.85 * pulse, 0.85 * pulse);
}

/* ---------------------------------------------------------
   演出: ダメージポップアップ
--------------------------------------------------------- */
const damagePopupContainer = document.getElementById('damage-popup-container');

/**
 * バトル3D画面上にダメージ数値を浮かぶ
 */
function showDamagePopup(dmg: number | string, big: boolean = false, heal: boolean = false, side: 'enemy' | 'ally' = 'enemy', crit: boolean = false): void {
  if (!damagePopupContainer) return;
  const el = document.createElement('div');
  el.className = 'damage-popup' + (big ? ' big' : '') + (heal ? ' heal' : '') + (crit ? ' crit' : '');
  const x = side === 'enemy'
    ? 35 + Math.random() * 30
    : 60 + Math.random() * 30;
  const y = side === 'enemy' ? 20 + Math.random() * 20 : 45 + Math.random() * 20;
  el.style.left = x + '%';
  el.style.top  = y + '%';
  el.textContent = heal ? '+' + dmg : String(dmg);
  damagePopupContainer.appendChild(el);
  setTimeout(() => el.remove(), 1200);

  // 2026/09 追加: 会心の一撃なら、赤文字ポップアップに加えてフラッシュ・カメラズーム・
  // カットインスタンプをまとめて発火する(演出本体はbattle-camera.jsのtriggerCriticalHitEffect)。
  if (crit && typeof window.triggerCriticalHitEffect === 'function') window.triggerCriticalHitEffect();
}

/** コンボヒットパーティクル (敵を倒した時のきらきら) */
function spawnVictoryParticles(): void {
  const container = damagePopupContainer;
  if (!container) return;
  const colors = ['#ffd700','#ff6b6b','#6bffb8','#6bb8ff','#ff6bff'];
  for (let i = 0; i < 18; i++) {
    const p = document.createElement('div');
    p.className = 'battle-particle';
    const size = 6 + Math.random() * 10;
    p.style.width  = size + 'px';
    p.style.height = size + 'px';
    p.style.background = colors[Math.floor(Math.random() * colors.length)] ?? colors[0]!;
    p.style.left = (20 + Math.random() * 60) + '%';
    p.style.top  = (30 + Math.random() * 30) + '%';
    p.style.animationDelay = (Math.random() * 0.4) + 's';
    container.appendChild(p);
    setTimeout(() => p.remove(), 1400);
  }
}

/* ---------------------------------------------------------
   演出: 衝撃波 (のしかかり専用)
--------------------------------------------------------- */
const shockwaveEl = document.getElementById('battle-shockwave');

function triggerShockwave(): void {
  if (!shockwaveEl) return;
  shockwaveEl.style.animation = 'none';
  void shockwaveEl.offsetWidth;
  shockwaveEl.style.animation = 'shockwave-burst 0.55s ease-out forwards';
}

/* ---------------------------------------------------------
   演出: とくぎ技名バナー (2026/07/28 追加)
--------------------------------------------------------- */
const skillBannerEl     = document.getElementById('skill-banner');
const skillBannerTextEl = document.getElementById('skill-banner-text');
const skillBurstEl      = document.getElementById('skill-burst');

/** カメラがキャラ単独クローズアップにカットする瞬間の光条バースト (2026/07/28 追加) */
function triggerSkillBurst(element: string): void {
  if (!skillBurstEl) return;
  const elemColors = window.ELEMENT_EFFECT_COLORS || {};
  const color = '#' + (elemColors[element] || 0xffe066).toString(16).padStart(6, '0');
  skillBurstEl.style.setProperty('--skill-color', color);
  skillBurstEl.classList.remove('show');
  void skillBurstEl.offsetWidth; // reflow
  skillBurstEl.classList.add('show');
}

function showSkillBanner(name: string, element: string): void {
  if (!skillBannerEl || !skillBannerTextEl) return;
  const elemColors = window.ELEMENT_EFFECT_COLORS || {};
  const color = '#' + (elemColors[element] || 0xffe066).toString(16).padStart(6, '0');
  skillBannerEl.style.setProperty('--skill-color', color);
  skillBannerTextEl.textContent = name;
  skillBannerEl.classList.remove('show');
  void skillBannerEl.offsetWidth; // reflow でアニメーションを再スタートさせる
  skillBannerEl.classList.add('show');
  if (typeof window.SFX !== 'undefined') window.SFX.skillReady();
}

/* ---------------------------------------------------------
   演出: とくぎ専用カットイン (2026/09 追加)
   技名バナー(showSkillBanner)がテキストのみなのに対し、こちらは
   使い手の顔アイコン(getFighterIconUrlのdataURL)を添えて画面斜めから
   スライドインさせる、いわゆる「必殺技カットイン」演出。
   バナー・光条バーストと同じ「とくぎ発動の瞬間」に併せて呼び出す想定。
--------------------------------------------------------- */
const skillCutinEl     = document.getElementById('skill-cutin');
const skillCutinArtEl  = document.getElementById('skill-cutin-art');
const skillCutinNameEl = document.getElementById('skill-cutin-name-text');

function triggerSkillCutIn(fighter: any, name: string, element: string, big: boolean = false): void {
  if (!skillCutinEl || !skillCutinArtEl || !skillCutinNameEl) return;
  const elemColors = window.ELEMENT_EFFECT_COLORS || {};
  const color = '#' + (elemColors[element] || 0xffe066).toString(16).padStart(6, '0');
  skillCutinEl.style.setProperty('--skill-color', color);
  const iconUrl = (fighter && typeof window.getFighterIconUrl === 'function') ? window.getFighterIconUrl(fighter) : '';
  skillCutinArtEl.style.backgroundImage = iconUrl ? `url(${iconUrl})` : 'none';
  skillCutinNameEl.textContent = name;
  skillCutinEl.classList.remove('show', 'big');
  void skillCutinEl.offsetWidth; // reflow でアニメーションを再スタートさせる
  if (big) skillCutinEl.classList.add('big');
  skillCutinEl.classList.add('show');
}

window.battleCanvas = battleCanvas;
window.battleScene = battleScene;
window.battleCamera = battleCamera;
window.battleCameraBase = battleCameraBase;
window.battleCameraLookAt = battleCameraLookAt;
window.battleRenderer = battleRenderer;
window.battleState = battleState;
window.battleJustStarted = battleJustStarted;
window.STAGE_BG_IMAGES = STAGE_BG_IMAGES;
window.allyModels = allyModels;
window.enemyBattleModels = enemyBattleModels;
window.defeatingModels = defeatingModels;
window.currentEnemy = currentEnemy;
window.enemyMeshFor = enemyMeshFor;
window.getSpeed = getSpeed;
window.getEnemyLayout = getEnemyLayout;
window.buildEncounterGroup = buildEncounterGroup;
window.clearBattleModels = clearBattleModels;
window.placeBattleModels = placeBattleModels;
window.updateLockOnReticle = updateLockOnReticle;
window.showDamagePopup = showDamagePopup;
window.spawnVictoryParticles = spawnVictoryParticles;
window.triggerShockwave = triggerShockwave;
window.triggerSkillBurst = triggerSkillBurst;
window.showSkillBanner = showSkillBanner;
window.triggerSkillCutIn = triggerSkillCutIn;
window.updateBattleBackground = updateBattleBackground;
window.resizeBattleCanvas = resizeBattleCanvas;
