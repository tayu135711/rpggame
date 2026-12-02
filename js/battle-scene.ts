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
// 2026/09/30 改名: 以前は倍速ボタン用の window.battleTimeScale と同じ名前(battleTimeScale)だったため、
// 「どちらの値を読んでいるのか」が紛らわしかった。
//   window.battleTimeScale … 倍速ボタンで切り替わる「ユーザー設定の倍率」(battle-ui.ts)
//   battleAnimTimeScale    … 戦闘演出の仮想時計が実際に使う倍率(スローモーション中は上書きされる)
// 戦闘モーションの再生速度(「速度 1.0倍」のときの基準)。
// 2026/11/27: 「動きや間が速すぎて何が起きているか分かりにくい」との指摘で 1.0 → 0.75(約3割ゆっくり)。
// 待ち時間(battle-ui.ts の BATTLE_PACE_MULT)も同じ比率で伸ばして、動きと間のズレを防いでいる。
// 以前のテンポが好みなら、速度ボタンの「1.5倍」がほぼ同じ速さ。
const BATTLE_ANIMATION_BASE_SCALE = 0.75;
// 変数名は従来どおり独立させ、実際の通常速度は下の基準倍率を通して設定する。
let battleAnimTimeScale: number = 1;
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
    battleAnimTimeScale = BATTLE_ANIMATION_BASE_SCALE * ((typeof window.battleTimeScale === 'number') ? window.battleTimeScale : 1);
    battleSlowMoUntilReal = 0;
  }
  // 2026/09/24 修正: スローモーション中以外は、倍速設定(window.battleTimeScale)に追従する
  if (!battleSlowMoUntilReal) {
    battleAnimTimeScale = BATTLE_ANIMATION_BASE_SCALE * ((typeof window.battleTimeScale === 'number') ? window.battleTimeScale : 1);
  }
  battleVirtualTime += realDt * battleAnimTimeScale;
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
  battleAnimTimeScale = scale;
  battleSlowMoUntilReal = performance.now() + realDurationMs;
}

/**
 * 2026/10/16 追加: ヒットストップ(着弾の瞬間だけ、演出の時間をほぼ止める)。
 * 以前は triggerHitReaction が setBattleSlowMotion(0.04, ...) を直接呼んでいたため、ボス撃破などの長いスローモーション
 * (0.22倍で900ms)が動いている最中に被弾演出が入ると、短い止まりに「上書き」されて、その長い演出が途中で終わってしまう弱点があった。
 * ここでは、より長いスローモーションが動いている間は上書きしない。また、強い攻撃ほど長く止める
 * (通常55ms / 強い攻撃90ms / 会心150ms / 撃破110ms)ために、呼び出し側が時間を渡す。
 * 設定の「ヒットストップ」(なし=0 / よわい=0.5 / ふつう=1)の倍率も掛ける。
 */
function triggerHitStop(realDurationMs: number): void {
  const scale = (typeof window.getHitStopScale === 'function') ? window.getHitStopScale() : 1;
  const ms = realDurationMs * scale;
  if (ms <= 0) return;
  const now = performance.now();
  if (battleSlowMoUntilReal > now + ms) return;
  battleAnimTimeScale = 0.04;
  battleSlowMoUntilReal = now + ms;
}

/** 即座に通常速度へ戻す(演出の中断・バトル終了時の保険用)。 */
function resetBattleTimeScale(): void {
  battleAnimTimeScale = BATTLE_ANIMATION_BASE_SCALE;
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
/** 味方の立ち位置(奥行き)。2026/10/29: 手前ドアップ感を解消するため -0.1 に調整。
 *  攻撃モーションの大半は userData.baseZ からの相対で動くので、ここを変えれば追従する。
 *  戦闘中の「味方の位置」を直書きする場所は window.ALLY_BATTLE_Z を使うこと。 */
const ALLY_BATTLE_Z = -0.1;
window.ALLY_BATTLE_Z = ALLY_BATTLE_Z;
const battleCameraLookAt = new THREE.Vector3(0, 1.0, -1.2);
battleCamera.position.copy(battleCameraBase);
battleCamera.lookAt(battleCameraLookAt);
const battleRenderer = new THREE.WebGLRenderer({ canvas: battleCanvas || undefined, antialias: true, alpha: true });
// Three.js r128互換の色管理。キャラの肌・食べ物系の彩度を自然に保つ。
// 2026/09/30 修正: 島・フィールドと同じく、トーンマッピング+sRGB出力の二重適用による白っぽさを解消
// (詳細は island-scene.ts / main.ts のコメント参照)。光の強さはステージテーマ表側で再設定済み。
battleRenderer.outputEncoding = THREE.LinearEncoding;
battleRenderer.toneMapping = THREE.NoToneMapping;
battleRenderer.toneMappingExposure = 1.0;
// 2026/09/11 追加: モデル側(models-*.ts全般)は既にほぼ全メッシュにcastShadow=trueが
// 付いているのに、battleRenderer側でshadowMapが一度も有効化されていなかったため、
// 戦闘シーンだけ影が一切落ちず「のっぺり」して見えていた(フィールド探索のmain.tsの
// rendererは既にshadowMap有効・地面もreceiveShadow=true済みで、ここだけ抜けていた)。
// 戦闘アリーナは半径5.0の固定サイズなので、フラスタムをその範囲にぴったり絞って軽量に保つ。
battleRenderer.shadowMap.enabled = true;
battleRenderer.shadowMap.type = THREE.PCFSoftShadowMap;

// 2026/09/11 追加: 戦闘シーンのブルームエフェクト
// 2026/09/14 修正: 白飛びやまぶしすぎを抑えるため、strengthを控えめ(0.28)にしthresholdを0.88へ引き上げ
const battleComposer = new THREE.EffectComposer(battleRenderer);
battleComposer.addPass(new THREE.RenderPass(battleScene, battleCamera));
const battleBloomPass = new THREE.UnrealBloomPass(
  new THREE.Vector2(460, 210),
  0.28,  // strength (過度な発光を抑える)
  0.35,  // radius
  0.88,  // threshold (高輝度ピクセルのみに限定)
);
battleComposer.addPass(battleBloomPass);
battleBloomPass.basic.toneMapped = false; // ブルーム最終描画でのトーンマッピング二重適用を止める
battleBloomPass.basic.needsUpdate = true;
window.battleComposer = battleComposer;

// クリックで敵をロックオンできるようにする（3D上から直感的にターゲット選択）
interface BattleVector3Like {
  x: number;
  y: number;
  z: number;
  clone(): BattleVector3Like;
  project(camera: any): BattleVector3Like;
  copy(v: BattleVector3Like): BattleVector3Like;
}

// 2026/09/11 追加: battle-effects.jsが使い捨てで生成するTHREE.Mesh/Group(演出用パーティクル・
// リング・武器モデル等)もこのインターフェースで受けられるよう、scaleのx/y/z/setScalarと
// material(THREE本体がany宣言のためany止まり)・childrenを追加。既存のキャラクターモデル
// (allyModels/enemyBattleModels)側の扱いに影響はない(全フィールド実際のTHREE.Object3Dが持つもの)。
interface BattleObject3DLike {
  id: number;
  position: BattleVector3Like & { set(x: number, y: number, z: number): void };
  rotation: { x: number; y: number; z: number };
  scale: { x: number; y: number; z: number; set(x: number, y: number, z: number): void; setScalar(s: number): void };
  material: any;
  quaternion?: any;
  children: BattleObject3DLike[];
  userData: Record<string, any>;
  visible: boolean;
  add(...children: any[]): void;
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
// 2026/09/10 修正: ステージ別に空色・地色を変更できるよう変数として保持する(背景演出強化)。
const battleHemiLight = new THREE.HemisphereLight(0xffffff, 0xffd9ec, 0.71); // 旧: 0.75
battleScene.add(battleHemiLight);
const battleSun = new THREE.DirectionalLight(0xffffff, 0.52); // 旧: 0.65
battleSun.position.set(3, 5, 4);
battleSun.castShadow = true;
battleSun.shadow.mapSize.set(1024, 1024);
battleSun.shadow.camera.left = -6; battleSun.shadow.camera.right = 6;
battleSun.shadow.camera.top  =  6; battleSun.shadow.camera.bottom = -6;
battleSun.shadow.camera.near = 0.5; battleSun.shadow.camera.far = 20;
// 戦闘中のカメラ移動でも影の境界を安定させる。
battleSun.shadow.normalBias = 0.025;
battleSun.shadow.bias = -0.00015;
battleScene.add(battleSun);

// バトルフロア(半透明)
// 2026/09/10 修正: 地面テクスチャ(CanvasTexture)を貼れるようMeshStandardMaterialにmapを追加し、
// 円の半径も3.6→5.0に広げて奥行き感を強化(背景演出強化)。
const battleFloor = new THREE.Mesh(
  new THREE.CircleGeometry(5.0, 32),
  new THREE.MeshStandardMaterial({ color: 0xe6e6e6, transparent: true, opacity: 0.35 })
);
battleFloor.rotation.x = -Math.PI / 2;
battleFloor.position.z = -0.5;
battleFloor.receiveShadow = true;
// 2026/09/11 追記: opacity:0.35とかなり薄い半透明のため、影の映り方が薄く見える場合は
// このopacity値を上げる方向で実機調整するとよい(影自体は上のshadowMap有効化で機能する)。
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
  colorVariant?: { colorHex: number; emissiveHex?: number; intensity?: number };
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
  forkUsesRemaining?: number; // 2026/09/11 追加: 「魔法のフォーク」の1バトルあたりの残り使用回数
}

let battleBgGroup: any = null;
let battleState: BattleState | null = null; // 背景初期化より前に参照されるため先に宣言
// バトル開始直後のフラグ: 最初のコマンド選択時だけカメラを引いて全体を見せるために使う
let battleJustStarted: boolean = false;

/**
 * ステージごとの戦闘背景プロップ (2026/08/15 追加)。
 */
function createBattleBackgroundRandom(stageNo: number): () => number {
  let seed = (Math.imul(stageNo || 1, 0x45d9f3b) + 0x9e3779b9) >>> 0;
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
}

function getBattleBiomeBuilder(stageNo: number, random: () => number): (() => any) | null {
  switch (stageNo) {
    case 1: return () => random() < 0.5 ? window.buildBerryBushProp(0x6a5a34, 0xff8fa8) : window.buildRockClusterProp(0xc9a878, random);
    case 2: return () => random() < 0.6 ? window.buildPineTreeProp(0x3a6a2e, 0x4a3624) : window.buildLeafyTreeProp(0x4a8a3a, 0x5a4028);
    case 3: return () => random() < 0.6 ? window.buildBerryBushProp(0x5a7a2a, 0xffa83a) : window.buildLeafyTreeProp(0x8fbf4a, 0x8a5a2e);
    case 5: return () => random() < 0.5 ? window.buildLeafyTreeProp(0xbfe0e8, 0xd8e8ec) : window.buildRockClusterProp(0x9fc4d4, random);
    case 6: return () => window.buildRockClusterProp(0x7a7266, random);
    case 7: return () => window.buildRockClusterProp(0x4a2a22, random);
    case 8: return () => random() < 0.5 ? window.buildLeafyTreeProp(0xd8a850, 0x6a4a28) : window.buildBerryBushProp(0x7a8a3a, 0xf0d888);
    case 12: return () => window.buildPineTreeProp(0x223a24, 0x2a2018);
    default: return null; // 海上(4)・城内(9)・祭壇(10)・深淵(11)などは今まで通り無地
  }
}

/** 遠景プロップを弧状に並べる(2026/08/15 追加、上のgetBattleBiomeBuilderと対) */
function populateBattleBgDecorations(stageNo: number): void {
  const random = createBattleBackgroundRandom(stageNo);
  const builder = (typeof getBattleBiomeBuilder === 'function') ? getBattleBiomeBuilder(stageNo, random) : null;
  if (!builder || !battleBgGroup) return;
  const count = 6;
  for (let i = 0; i < count; i++) {
    const t     = i / (count - 1); // 0〜1
    const angle = (t - 0.5) * 2.0; // -1.0〜1.0 rad、カメラ正面に扇状に広げる
    const dist  = 9 + random() * 4;
    const obj = builder();
    if (!obj) continue;
    obj.position.set(Math.sin(angle) * dist, 0, -1.5 - Math.cos(angle) * dist);
    const s = 1.1 + random() * 0.6; // 遠景なので少し大きめにして存在感を出す
    obj.scale.set(s, s, s);
    obj.rotation.y = random() * Math.PI * 2;
    obj.traverse((o: any) => { o.castShadow = false; o.receiveShadow = false; }); // 遠景は影を落とさず軽量に
    battleBgGroup.add(obj);
  }
}

/* ---------------------------------------------------------
   戦闘背景の演出強化: グラデーション空・地面テクスチャ・地平線ヘイズ・
   ステージ別ライティング (2026/09/10 追加)
   課題: 単色background+霧+弧状プロップの3要素だけでは空がのっぺりして
        地面との境界が無く奥行き感が弱かった。
   対応: 画像は使わず、頂点カラーのスカイドーム・CanvasTextureの地面・
        地平線の薄いヘイズ帯・ステージ別ライト色の4点をこのブロックで追加する。
        既存の霧(Fog)・弧状プロップ(populateBattleBgDecorations)は維持し、
        あくまで空と地面の「隙間」を埋める追加演出として重ねる。
--------------------------------------------------------- */
interface StageSkyTheme {
  skyTop: string;      // 空ドーム上部の色
  skyHorizon: string;  // 空ドーム下部(地平線寄り)の色。霧・地平線ヘイズにも使う
  groundInner: string; // 地面テクスチャの中心(近景)の色
  groundOuter: string; // 地面テクスチャの外周(遠景)の色
  hemiSky: string;     // HemisphereLightの空側の色
  hemiGround: string;  // HemisphereLightの地面側の色
  hemiIntensity: number;
  sunColor: string;
  sunIntensity: number;
  groundOpacity?: number; // 省略時は0.9。ステージ11「闇(ほぼ透明)」用に低い値を指定できる
}

/** ステージ別の空・地面・ライティング配色表。表に無いステージはSTAGE_SKY_THEME_DEFAULTを使う。 */
const STAGE_SKY_THEMES: Record<number, StageSkyTheme> = {
  // 2026/10/16 修正: groundInner が #fff3f8(ほぼ純白)だと、地面の明るさ(0.96)×光の合計(hemi0.75+sun0.49≒1.24)が1.0を超えて
  // 画面の10%がほぼ真っ白に飛んでいた(全ステージの戦闘画面を計測して、このステージだけが突出: 他は0.2%以下)。
  // ピンク白大理石風は保ったまま、中心を少し濃いピンクにして白飛びを避ける。
  1:  { skyTop: '#ffd9ec', skyHorizon: '#ff5f9e', groundInner: '#efb4cc', groundOuter: '#d68db0', hemiSky: '#ffe6f2', hemiGround: '#ff9fc6', hemiIntensity: 0.75, sunColor: '#ffffff', sunIntensity: 0.49/*旧 1.05/0.8*/ }, // ケーキ: 淡ピンク→濃ピンク、ピンク白大理石風の地面
  2:  { skyTop: '#d8a878', skyHorizon: '#5a3a20', groundInner: '#a9713c', groundOuter: '#5a3a20', hemiSky: '#e8c8a0', hemiGround: '#6a4326', hemiIntensity: 0.71,  sunColor: '#ffdca0', sunIntensity: 0.52/*旧 0.9/0.8*/ }, // わがし: 暖茶色→深茶、木目風の暖色地面
  3:  { skyTop: '#ffe066', skyHorizon: '#e8792a', groundInner: '#9fc45a', groundOuter: '#5a7a2a', hemiSky: '#fff2b8', hemiGround: '#7a9a3a', hemiIntensity: 0.72,  sunColor: '#fff0c0', sunIntensity: 0.52/*旧 1/0.85*/ }, // フルーツ: 橙黄→濃橙、草地風の地面
  4:  { skyTop: '#ff8f5a', skyHorizon: '#b8241a', groundInner: '#e8c88a', groundOuter: '#b8905a', hemiSky: '#ffd8b0', hemiGround: '#b8503a', hemiIntensity: 0.72,  sunColor: '#ffcf9e', sunIntensity: 0.52/*旧 1/0.85*/ }, // カニ: 赤橙→深赤、砂地風の地面
  5:  { skyTop: '#c9a0f0', skyHorizon: '#4a1a78', groundInner: '#8a6ad0', groundOuter: '#3a1a60', hemiSky: '#e0cdfa', hemiGround: '#4a2a78', hemiIntensity: 0.76, sunColor: '#d8c0ff', sunIntensity: 0.48/*旧 0.85/0.6*/ }, // 海の精霊: 紫→深紫、霊的な光る地面
  6:  { skyTop: '#a8e0ec', skyHorizon: '#1a5a8a', groundInner: '#cfe8d8', groundOuter: '#2a6a8a', hemiSky: '#d8f0f6', hemiGround: '#1a4a70', hemiIntensity: 0.73,  sunColor: '#e8fbff', sunIntensity: 0.51/*旧 1/0.8*/ }, // 魚介: 水色→深青、海砂風の地面
  7:  { skyTop: '#ff6a3a', skyHorizon: '#5a1408', groundInner: '#7a2a12', groundOuter: '#2a0e08', hemiSky: '#ffb37a', hemiGround: '#4a1408', hemiIntensity: 0.68, sunColor: '#ff9a5a', sunIntensity: 0.54/*旧 1.05/1*/ }, // 焼肉: 赤橙炎→暗赤、溶岩岩盤風の地面
  8:  { skyTop: '#f0d888', skyHorizon: '#8a5a2e', groundInner: '#e0c060', groundOuter: '#8a6a2e', hemiSky: '#fbeec2', hemiGround: '#8a6636', hemiIntensity: 0.72,  sunColor: '#fff2c8', sunIntensity: 0.52/*旧 1/0.85*/ }, // パン屋: 麦わら黄→暖茶、麦畑風の地面
  10: { skyTop: '#c7f2df', skyHorizon: '#397d72', groundInner: '#d9ead0', groundOuter: '#436d65', hemiSky: '#e2fff0', hemiGround: '#47776b', hemiIntensity: 0.76, sunColor: '#fff1b8', sunIntensity: 0.5 }, // 証の祭壇: 青磁色の空と翡翠の床
  11: { skyTop: '#120a1a', skyHorizon: '#2a1040', groundInner: '#160a20', groundOuter: '#05030a', hemiSky: '#2a1848', hemiGround: '#05030a', hemiIntensity: 0.48, sunColor: '#6a4a9a', sunIntensity: 0.3/*旧 0.35/0.25*/, groundOpacity: 0.15 }, // 深淵: 漆黒→深紫、闇(ほぼ透明)の地面
  12: { skyTop: '#1a3020', skyHorizon: '#05080a', groundInner: '#243a2a', groundOuter: '#0a1410', hemiSky: '#3a5a3e', hemiGround: '#0a1410', hemiIntensity: 0.69, sunColor: '#7ab08a', sunIntensity: 0.44/*旧 0.55/0.4*/ }, // 不気味な森: 暗緑→黒、苔地面。緑よりの環境光+浮遊光点は下のspawnBattleBgWisps()
  13: { skyTop: '#e8925a', skyHorizon: '#5a2e4a', groundInner: '#d8a06a', groundOuter: '#4a2438', hemiSky: '#f5c898', hemiGround: '#5a2e4a', hemiIntensity: 0.74,  sunColor: '#ffcf9e', sunIntensity: 0.5/*旧 0.9/0.7*/ }, // スイートポテト: 夕焼け橙→紫、記憶の砂地
};
const STAGE_SKY_THEME_DEFAULT: StageSkyTheme = {
  skyTop: '#bcd4e8', skyHorizon: '#5f6870', groundInner: '#e8ecef', groundOuter: '#5f6870',
  hemiSky: '#ffffff', hemiGround: '#ffd9ec', hemiIntensity: 0.73, sunColor: '#ffffff', sunIntensity: 0.51/*旧 1/0.8*/,
};

function getStageSkyTheme(stageNo: number): StageSkyTheme {
  return STAGE_SKY_THEMES[stageNo] || STAGE_SKY_THEME_DEFAULT;
}

const STAGE_SKY_LANDMARK_COLORS: Record<number, number> = {
  1: 0xffe8f2, 2: 0xffd995, 3: 0xffef9a, 4: 0xffa180,
  5: 0xe4d5ff, 6: 0xbdeeff, 7: 0xffb06b, 8: 0xffe7a0,
  10: 0xe6ffe9, 11: 0xb693e6, 12: 0xd3ffb4, 13: 0xffc0a6,
};

/** ステージの空に遠景の光輪を置き、空のグラデーションに視線の目印を加える。 */
function buildBattleSkyLandmark(stageNo: number): any {
  const group = new THREE.Group();
  const accent = STAGE_SKY_LANDMARK_COLORS[stageNo] ?? 0xffffff;
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(1.15, 48),
    new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: stageNo === 11 ? 0.22 : 0.72, depthWrite: false })
  );
  disc.renderOrder = -18;
  group.add(disc);

  const ringCount = stageNo === 10 ? 3 : (stageNo === 5 || stageNo === 11 ? 2 : 1);
  for (let i = 0; i < ringCount; i++) {
    const inner = 1.32 + i * 0.2;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(inner, inner + 0.035, 64),
      new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.58 / (i + 1), side: THREE.DoubleSide, depthWrite: false })
    );
    ring.rotation.z = i % 2 === 0 ? -0.16 : 0.16;
    ring.renderOrder = -17;
    group.add(ring);
  }

  group.position.set(-4.2, 0.8, -22);
  return group;
}

/** 証の祭壇専用の遠景シルエット。地平線に石柱の門を置いて、背景に奥行きを加える。 */
function buildBattleAltarBackdrop(): any {
  const group = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: 0x397d72, transparent: true, opacity: 0.72, roughness: 0.9 });
  const columns = [
    { x: -3.6, height: 1.8 },
    { x: 0, height: 2.7 },
    { x: 3.6, height: 1.8 },
  ];
  columns.forEach(({ x, height }) => {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.2, height, 6), stone);
    pillar.position.set(x, height / 2, 0);
    group.add(pillar);
  });
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.18, 0.24), stone);
  lintel.position.set(0, 2.82, 0);
  group.add(lintel);
  group.position.z = -10;
  return group;
}

/** 0〜1の範囲でのsmoothstep(three.jsのバージョン差異を避けるための自前実装) */
function battleSmoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

let battleSkySphere: any = null;

/**
 * ステージテーマに応じたグラデーション空(内側から見る球)を作る。
 * 頂点カラーで上部(空色)→下部(地平線色)をなめらかに繋ぎ、地平線付近だけ
 * 変化を急にすることで「空と地面の境界」をはっきり見せる。
 */
function buildBattleSkySphere(stageNo: number): any {
  const theme = getStageSkyTheme(stageNo);
  const radius = 40;
  const geo = new THREE.SphereGeometry(radius, 24, 16);
  const skyColor = new THREE.Color(theme.skyTop);
  const horizonColor = new THREE.Color(theme.skyHorizon);
  const pos = geo.attributes.position;
  const colorArr: number[] = [];
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = THREE.MathUtils.clamp((y / radius + 1) / 2, 0, 1); // 0=球の底 1=球の天
    const mixT = battleSmoothstep(0.34, 0.58, t); // 地平線付近(t=0.34〜0.58)だけ急に色が変わるようにする
    tmp.copy(horizonColor).lerp(skyColor, mixT);
    colorArr.push(tmp.r, tmp.g, tmp.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colorArr, 3));
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -20; // 一番奥、プロップより後ろに描く
  mesh.position.set(0, 2, 0); // カメラの目線の高さ(y≒2.5)付近に地平線が来るよう少し持ち上げる
  return mesh;
}

/** ステージテーマに応じた地面のグラデーションCanvasTextureを作る(斑点でうっすら質感も加える) */
function buildBattleGroundTexture(stageNo: number): any {
  const theme = getStageSkyTheme(stageNo);
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const grad = ctx.createRadialGradient(128, 128, 8, 128, 128, 128);
  grad.addColorStop(0, theme.groundInner);
  grad.addColorStop(1, theme.groundOuter);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  // 木目・砂地・岩盤風の質感を出すための軽いムラ(色ではなく明暗のみ)
  ctx.globalAlpha = 0.08;
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = Math.random() < 0.5 ? '#ffffff' : '#000000';
    const r = 4 + Math.random() * 10;
    ctx.beginPath();
    ctx.arc(Math.random() * 256, Math.random() * 256, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

let battleHorizonLine: any = null;

/** 地平線付近を強調する薄い半透明ライン(遠景と地面の間に空気感を1本挟んで境界を強調する) */
function buildBattleHorizonLine(stageNo: number): any {
  const theme = getStageSkyTheme(stageNo);
  const canvas = document.createElement('canvas');
  canvas.width = 4; canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.5, theme.skyHorizon);
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 4, 128);
  const tex = new THREE.CanvasTexture(canvas);
  const size = computeCoveringPlaneSize(Math.abs(battleCameraBase.z - BATTLE_BG_HAZE_DEPTH_Z), 1.7);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(size.width, size.height * 0.22),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.55 })
  );
  mesh.position.set(0, 1.9, BATTLE_BG_HAZE_DEPTH_Z + 1); // 目線の高さ付近に薄い帯を1本
  return mesh;
}

/** ステージに応じてHemisphereLight/DirectionalLightの色・強度を変える(例: 森は緑よりの環境光) */
function updateBattleStageLighting(stageNo: number): void {
  const theme = getStageSkyTheme(stageNo);
  battleHemiLight.color.set(theme.hemiSky);
  battleHemiLight.groundColor.set(theme.hemiGround);
  battleHemiLight.intensity = theme.hemiIntensity;
  battleSun.color.set(theme.sunColor);
  battleSun.intensity = theme.sunIntensity;
}

/** 通常時(島オーバーレイが見えているプレビュー等)向けの既定ライティングに戻す */
function resetBattleStageLightingToDefault(): void {
  battleHemiLight.color.set(0xffffff);
  battleHemiLight.groundColor.set(0xffd9ec);
  battleHemiLight.intensity = 0.73; // 旧: 1.0(STAGE_SKY_THEME_DEFAULTと同じ値に揃える)
  battleSun.color.set(0xffffff);
  battleSun.intensity = 0.51; // 旧: 0.8
}

let battleBgWisps: any[] = [];

/** ステージ12「不気味な森」専用: 背景に浮遊する人魂のような光点を2〜3個追加する */
function spawnBattleBgWisps(): void {
  battleBgWisps = [];
  if (!battleBgGroup) return;
  const canvas = document.createElement('canvas');
  canvas.width = 64; canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, 'rgba(210,255,200,0.95)');
  grad.addColorStop(0.4, 'rgba(140,220,150,0.55)');
  grad.addColorStop(1, 'rgba(140,220,150,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  const positions = [
    { x: -3.4, y: 2.6, z: -6.5 },
    { x: 3.0, y: 3.4, z: -8.0 },
    { x: 0.4, y: 4.0, z: -10.5 },
  ];
  positions.forEach((p, i) => {
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(0.9, 0.9, 0.9);
    sprite.position.set(p.x, p.y, p.z);
    sprite.userData.bobPhase = i * 2.1;
    sprite.userData.baseY = p.y;
    battleBgGroup.add(sprite);
    battleBgWisps.push(sprite);
  });
}

/** 浮遊光点をふわふわ上下・明滅させる(バトル中は毎フレーム更新する) */
function updateBattleBgWisps(): void {
  if (!battleBgWisps.length) return;
  const t = battleNow() / 1000;
  battleBgWisps.forEach((w: any) => {
    if (!w) return;
    w.position.y = w.userData.baseY + Math.sin(t * 0.8 + w.userData.bobPhase) * 0.35;
    w.material.opacity = 0.6 + Math.sin(t * 1.3 + w.userData.bobPhase) * 0.3;
  });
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
    disposeModel(battleBgGroup);
  }
  if (battleFloor.material.map) {
    battleFloor.material.map.dispose();
    battleFloor.material.map = null;
  }
  battleBgGroup = new THREE.Group();
  battleScene.add(battleBgGroup);
  battleBgImagePlane = null;
  battleBgHazePlane  = null;
  // 2026/09/10 追加: スカイドーム・地平線ヘイズ・浮遊光点もbattleBgGroupと一緒に作り直す
  battleSkySphere    = null;
  battleHorizonLine   = null;
  battleBgWisps       = [];

  const currentStage: number = currentStageNo || 1;
  const bgImageUrl = STAGE_BG_IMAGES[currentStage];
  if (bgImageUrl) {
    battleScene.background = new THREE.Color(0x000000);
    battleFloor.material.map = null; // 描いた背景画像ステージではスカイドーム用の地面テクスチャを使わない
    battleFloor.material.color.setHex(0xffffff);
    battleFloor.material.opacity = 0.28;
    battleFloor.material.needsUpdate = true;
    resetBattleStageLightingToDefault();
    applyBattleBgImage(currentStage, bgImageUrl);
    populateBattleBgDecorations(currentStage);
    return;
  }
  battleBgImageToken++;

  const islandOverlay = document.getElementById('island-overlay');
  const islandVisible = islandOverlay ? islandOverlay.style.display !== 'none' : false;
  const stageColors = window.STAGE_THEME_COLORS;
  const defaultColors = window.STAGE_THEME_DEFAULT;
  const [themeC1] = (typeof stageColors !== 'undefined' && stageColors[currentStage])
    || (typeof defaultColors !== 'undefined' ? defaultColors : ['#9aa3ad', '#5f6870']);
  const roomBattleActive = (window as any).isRoomBattlePresentationActive === true;
  if ((battleState || roomBattleActive) && (!islandVisible || roomBattleActive)) {
    // 通常のバトル背景: グラデーション空(スカイドーム)+地面テクスチャ+地平線ヘイズ+ステージ別ライト
    const theme = getStageSkyTheme(currentStage);
    const horizon = new THREE.Color(theme.skyHorizon);
    battleScene.background = horizon; // スカイドームの外側が万一見えた場合の保険用フォールバック色
    battleScene.fog = new THREE.Fog(horizon.getHex(), 6, 14);

    battleFloor.material.map = buildBattleGroundTexture(currentStage);
    battleFloor.material.color.setHex(0xffffff);
    battleFloor.material.opacity = typeof theme.groundOpacity === 'number' ? theme.groundOpacity : 0.9;
    battleFloor.material.needsUpdate = true;

    battleSkySphere = buildBattleSkySphere(currentStage);
    battleBgGroup.add(battleSkySphere);
    battleBgGroup.add(buildBattleSkyLandmark(currentStage));
    if (currentStage === 10) battleBgGroup.add(buildBattleAltarBackdrop());

    battleHorizonLine = buildBattleHorizonLine(currentStage);
    if (battleHorizonLine) battleBgGroup.add(battleHorizonLine);

    updateBattleStageLighting(currentStage);

    if (currentStage === 12) spawnBattleBgWisps(); // 不気味な森だけ浮遊光点を追加
  } else {
    // 島のオーバーレイがまだ見えている状態(バトル画面をちらっと見せるプレビュー的な場面)は
    // 従来通りの明るい単色背景のままにする(スカイドーム等は不要)。
    const sky = new THREE.Color(themeC1).lerp(new THREE.Color(0x8fd0e8), 0.5);
    battleScene.background = sky;
    battleScene.fog = new THREE.Fog(sky.getHex(), 7, 15);
    battleFloor.material.map = null;
    battleFloor.material.color.setHex(0xffffff);
    battleFloor.material.opacity = 0.35;
    battleFloor.material.needsUpdate = true;
    resetBattleStageLightingToDefault();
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
  battleComposer.setSize(w, h);
  battleCamera.aspect = w / h;
  battleCamera.updateProjectionMatrix();
  refreshBattleBgImagePlaneSize();
}
window.resizeBattleCanvas = resizeBattleCanvas;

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
  // 2026/09/10 追加: 地平線ヘイズ帯もキャンバスの縦横比変化に追従させる
  if (battleHorizonLine) {
    const size = computeCoveringPlaneSize(Math.abs(battleCameraBase.z - BATTLE_BG_HAZE_DEPTH_Z), 1.7);
    battleHorizonLine.geometry.dispose();
    battleHorizonLine.geometry = new THREE.PlaneGeometry(size.width, size.height * 0.22);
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
  // 2026/10/15 変更: 食べた仲間(果物)で増えたすばやさ(eatenBonus.spd)を足す
  if (entity.isTrainer) return (14 + ((typeof eatenBonus !== 'undefined') ? eatenBonus.spd : 0) + Math.random() * 2) * spdMult;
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
  // ステージ固有のイベント敵は、通常のランダム増援ではなく指定数の同じ敵で出す。
  if (typeof (seedEnemy as any).eventGroupSize === 'number') {
    const count = Math.max(1, Math.floor((seedEnemy as any).eventGroupSize));
    const eventGroup = [seedEnemy];
    for (let i = 1; i < count; i++) {
      const type = seedEnemy.type;
      eventGroup.push({ type, hp: type.baseHp, maxHp: type.baseHp,
        alive: true, isBoss: false, mesh: null,
        isGuardBoss: !!seedEnemy.isGuardBoss,
        atkDebuffMult: 1, atkDebuffTurns: 0, bound: false,
        eventStoryKey: (seedEnemy as any).eventStoryKey,
      } as BattleEnemy);
    }
    return eventGroup;
  }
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

function extractModelTintColor(m: any): number {
  let foundHex = 0xf7e9d7;
  if (!m || typeof m.traverse !== 'function') return foundHex;
  m.traverse((child: any) => {
    if (foundHex !== 0xf7e9d7) return;
    if (child && child.isMesh && child.material) {
      const mat = Array.isArray(child.material) ? child.material[0] : child.material;
      if (mat && mat.color && typeof mat.color.getHex === 'function') {
        foundHex = mat.color.getHex();
      }
    }
  });
  return foundHex;
}

function buildMiniSwordMesh(): any {
  const grp = new THREE.Group();
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0xe6f2ff, roughness: 0.25, metalness: 0.6 });
  const hiltMat  = new THREE.MeshStandardMaterial({ color: 0xf0b840, roughness: 0.4, metalness: 0.4 });
  const gripMat  = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.8 });
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.36, 0.02), bladeMat);
  blade.position.y = 0.24;
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.035, 0.045), hiltMat);
  guard.position.y = 0.05;
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.1, 8), gripMat);
  grip.position.y = -0.01;
  grp.add(blade, guard, grip);
  grp.rotation.x = Math.PI * 0.42; // 前方へ構える角度
  return grp;
}

function ensureModelArmNodes(m: BattleObject3DLike, opts: { name?: string; withWeapon?: boolean } = {}): void {
  if (!m) return;
  if (!m.userData) m.userData = {};
  try {
    const needsArmL = !m.userData.armL;
    const needsArmR = !m.userData.armR;
    const needsLegL = !m.userData.legL;
    const needsLegR = !m.userData.legR;
    if (!needsArmL && !needsArmR) return;

    // テスト用簡易モックや空Object3Dの場合は軽量ノードのみ
    const hasMeshFn = typeof (m as any).traverse === 'function' && typeof THREE.Box3 === 'function';
    let rawW = 0.8, rawH = 1.0, minY = 0;
    let hasGeometry = false;
    if (hasMeshFn) {
      const savedScale = m.scale ? { x: m.scale.x, y: m.scale.y, z: m.scale.z } : { x: 1, y: 1, z: 1 };
      if (m.scale && typeof m.scale.set === 'function') m.scale.set(1, 1, 1);
      const box = new THREE.Box3().setFromObject(m);
      if (m.scale && typeof m.scale.set === 'function') m.scale.set(savedScale.x, savedScale.y, savedScale.z);
      if (!box.isEmpty()) {
        rawW = Math.max(0.25, box.max.x - box.min.x);
        rawH = Math.max(0.25, box.max.y - box.min.y);
        minY = box.min.y;
        hasGeometry = true;
      }
    }

    if (!hasGeometry) {
      if (needsArmL) {
        const aL = new THREE.Object3D(); aL.name = 'armL'; aL.position.set(0, 0.5, 0);
        m.add(aL); m.userData.armL = aL;
      }
      if (needsArmR) {
        const aR = new THREE.Object3D(); aR.name = 'armR'; aR.position.set(0, 0.5, 0);
        m.add(aR); m.userData.armR = aR;
      }
      return;
    }

    const nameStr = String(opts.name || '');
    const isBlobLike = /スライム|ゼリー|ぷよ|おばけ|ゴースト|雲|ほし|星|炎|火の玉/.test(nameStr);
    const bodyHex = extractModelTintColor(m);
    const gloveColor = new THREE.Color(bodyHex).lerp(new THREE.Color(0xffffff), 0.45);
    const limbMat = new THREE.MeshStandardMaterial({ color: gloveColor, roughness: 0.55, metalness: 0.05 });
    const footMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(bodyHex).lerp(new THREE.Color(0x2a2438), 0.35), roughness: 0.65 });

    const handR = Math.max(0.06, Math.min(0.16, Math.min(rawW, rawH) * 0.14));
    const armLen = isBlobLike ? 0 : Math.max(0.08, Math.min(0.22, rawH * 0.18));
    const shoulderY = minY + rawH * 0.48;
    const shoulderX = Math.min(0.75, rawW * 0.46);

    const makeCuteArm = (side: -1 | 1): any => {
      const pivot = new THREE.Group();
      pivot.name = side < 0 ? 'armL' : 'armR';
      pivot.position.set(side * shoulderX, shoulderY, 0);
      if (armLen > 0.01) {
        const upper = new THREE.Mesh(new THREE.CylinderGeometry(handR * 0.58, handR * 0.7, armLen, 8), limbMat);
        upper.position.set(side * handR * 0.4, -armLen * 0.45, 0);
        upper.rotation.z = side * 0.25;
        pivot.add(upper);
      }
      const hand = new THREE.Mesh(new THREE.SphereGeometry(handR, 10, 10), limbMat);
      hand.position.set(side * (handR * 0.6 + armLen * 0.18), -armLen * 0.85, handR * 0.3);
      hand.scale.set(1.0, 0.92, 1.12);
      pivot.add(hand);

      if (side > 0) {
        const sword = buildMiniSwordMesh();
        const swordScale = Math.max(0.65, Math.min(1.4, rawH * 0.85));
        sword.scale.set(swordScale, swordScale, swordScale);
        sword.position.set(hand.position.x, hand.position.y, hand.position.z + handR * 0.5);
        sword.visible = !!opts.withWeapon;
        pivot.add(sword);
        m.userData.weaponMesh = sword;
      }
      return pivot;
    };

    if (needsArmL) {
      const aL = makeCuteArm(-1);
      m.add(aL); m.userData.armL = aL;
    }
    if (needsArmR) {
      const aR = makeCuteArm(1);
      m.add(aR); m.userData.armR = aR;
    }

    // 浮遊・不定形系でなければ、足元にちょこんとした可愛い足を付ける
    if (!isBlobLike && (needsLegL || needsLegR)) {
      const footR = Math.max(0.06, Math.min(0.15, Math.min(rawW, rawH) * 0.13));
      const legX = Math.min(0.4, rawW * 0.22);
      const legY = minY + footR * 0.55;
      const makeCuteLeg = (side: -1 | 1): any => {
        const pivot = new THREE.Group();
        pivot.name = side < 0 ? 'legL' : 'legR';
        pivot.position.set(side * legX, legY, 0);
        const foot = new THREE.Mesh(new THREE.SphereGeometry(footR, 10, 8), footMat);
        foot.scale.set(0.95, 0.72, 1.35);
        foot.position.set(0, -footR * 0.15, footR * 0.25);
        pivot.add(foot);
        return pivot;
      };
      if (needsLegL) { const lL = makeCuteLeg(-1); m.add(lL); m.userData.legL = lL; }
      if (needsLegR) { const lR = makeCuteLeg(1); m.add(lR); m.userData.legR = lR; }
    }
  } catch (e) { /* noop */ }
}

function placeBattleModels(): void {
  clearBattleModels();
  const getFightersFn = window.getAllFighters;
  const fighters: any[] = typeof getFightersFn === 'function' ? getFightersFn() : [];
  const n        = fighters.length;
  const spacing  = Math.min(1.05, 4.6 / Math.max(n, 1));
  // 主人公・味方ともに小さく見えたため、戦闘中の表示サイズを引き上げる。
  // モンスターの元モデルの高さの差は補正しつつ、元のシルエット差も残す。
  const trainerBattleScale = typeof PLAYER_BATTLE_SCALE !== 'undefined'
    ? PLAYER_BATTLE_SCALE
    : (window.PLAYER_BATTLE_SCALE ?? 0.45);
  const defaultAllyScale = 0.68;

  fighters.forEach((f, i) => {
    const buildTrainerFn = window.buildTrainerModel;
    const isTrainer = Boolean(f.isTrainer);
    // 2026/11/12 追加: 主人公は、3Dモデル(Kenney Blocky Characters)が読み込めていればそれを使う。無ければ従来のモデル
    const blockyHero = (isTrainer && typeof window.buildBlockyHeroModel === 'function') ? window.buildBlockyHeroModel({ fighter: f }) : null;
    const m = blockyHero ? blockyHero : isTrainer
      ? (typeof buildTrainerFn === 'function' ? buildTrainerFn({ clothed: !!(f.equips && f.equips['服']), hatless: !!(f.equips && f.equips['頭']), bootless: !!(f.equips && f.equips['足']), appearance: f.appearance, gender: f.gender }) : new THREE.Object3D())
      : (f.evolved && f.typeRef && f.typeRef.evolvedBuild ? f.typeRef.evolvedBuild({ ally: true }) : (f.typeRef ? f.typeRef.build({ ally: true, hatless: !!(f.equips && f.equips['頭']) }) : new THREE.Object3D()));
    const allyAccent = typeof window.getCharacterAccentColor === 'function'
      ? window.getCharacterAccentColor(f.typeRef?.element || (f.isTrainer ? 'light' : undefined), 0x86c9ff)
      : 0x86c9ff;
    if (typeof window.enhanceCharacterModel === 'function') window.enhanceCharacterModel(m, { outlineColor: 0x272447, accentColor: allyAccent, accentIntensity: 0.28 });
    if (typeof window.attachEquipmentVisuals === 'function') window.attachEquipmentVisuals(m, f);
    if (typeof window.getFreshnessTintHex === 'function') {
      const tint = window.getFreshnessTintHex(f);
      if (tint && typeof window.applyColorVariantToMesh === 'function') {
        window.applyColorVariantToMesh(m, tint.colorHex, tint.emissiveHex, tint.intensity);
      }
    }

    let calculatedScale = defaultAllyScale;
    if (isTrainer) {
      calculatedScale = trainerBattleScale;
    } else {
      // 仲間モンスター: 元モデルの高さを測り、極端な大小差をマイルドに補正。
      const box = new THREE.Box3().setFromObject(m);
      const rawH = box.max.y - box.min.y;
      if (Number.isFinite(rawH) && rawH > 0.1) {
        const targetRatio = 0.70 / rawH;
        calculatedScale = defaultAllyScale * 0.65 + targetRatio * 0.35;
        calculatedScale = Math.max(0.52, Math.min(0.80, calculatedScale));
      }
    }

    const currentScale = calculatedScale;
    m.scale.set(currentScale, currentScale, currentScale);
    const px = (i - (n - 1) / 2) * spacing;
    const pz = ALLY_BATTLE_Z;
    m.position.set(px, 0, pz);
    m.rotation.y        = Math.PI; // 敵の方向を向く
    m.userData.fighter   = f;
    m.userData.baseScale = currentScale;
    if (m.userData.characterPresentation) {
      if (!m.userData.characterPresentation.baseScale) {
        m.userData.characterPresentation.baseScale = new THREE.Vector3();
      }
      m.userData.characterPresentation.baseScale.set(currentScale, currentScale, currentScale);
    }
    m.userData.baseX     = px;
    m.userData.baseZ     = pz;
    m.userData.baseRotationY = m.rotation.y;
    m.userData.battleIdleLife = 'ally'; // 2026/11/11: 待機の呼吸・上下ゆれを大きめにする目印(models-common.ts)
    m.visible            = true;
    const isKnightOrWeaponAlly = /騎士|剣|ナイト|ヒーロー|侍|ニンジャ|忍者/.test(String(f.name || ''));
    ensureModelArmNodes(m, { name: f.name, withWeapon: isKnightOrWeaponAlly });
    battleScene.add(m);
    allyModels.push(m);
  });

  // 敵モデル
  if (battleState && battleState.enemies) {
    const layout = getEnemyLayout(battleState.enemies.length);
    battleState.enemies.forEach((e: any, i: number) => {
      const pos = layout[i] || { x: 0, z: -2.2 };
      const m = e.type && typeof e.type.build === 'function' ? e.type.build() : new THREE.Object3D();
      const enemyAccent = typeof window.getCharacterAccentColor === 'function'
        ? window.getCharacterAccentColor(e.type?.element, 0xff617a)
        : 0xff617a;
      const isBossType = Boolean(e.isBoss || e.isGuardBoss || e.isExBoss);
      if (typeof window.enhanceCharacterModel === 'function') window.enhanceCharacterModel(m, isBossType
        ? { outlineColor: 0x2d2030, accentColor: enemyAccent, accentIntensity: 0.62 }
        : { outlineColor: 0x2d2030 });
      m.position.set(pos.x, 0, pos.z);
      m.rotation.y = 0;
      const bounds = new THREE.Box3().setFromObject(m);
      const rawHeight = bounds.max.y - bounds.min.y;
      const targetHeight = e.isMimic
        ? 1.55
        : isBossType
          ? (e.isBoss ? 2.35 : (e.isExBoss ? 2.45 : (e.isGuardBoss ? 1.95 : 2.2)))
          : e.isGuardBoss
            ? 1.95
            : (battleState?.enemies.length ?? 0) > 1 ? 1.4 : 1.6;
      const rawSpan = Math.max(bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z);
      // ドーナツ型のボスも含め、横幅が画面を占有しすぎないよう全モデルに幅の上限を適用する。
      const maxSpanScale = rawSpan > 0.1 ? 2.15 / rawSpan : 999;
      const bScale = Number.isFinite(rawHeight) && rawHeight > 0.1
        ? Math.min(targetHeight / rawHeight, maxSpanScale)
        : (e.isMimic ? 0.9 : isBossType ? 1.4 : 1.0);
      m.scale.set(bScale, bScale, bScale);
      m.userData.baseScale = bScale;
      if (m.userData.characterPresentation) {
        if (!m.userData.characterPresentation.baseScale) {
          m.userData.characterPresentation.baseScale = new THREE.Vector3();
        }
        m.userData.characterPresentation.baseScale.set(bScale, bScale, bScale);
      }
      m.userData.baseX     = pos.x;
      m.userData.baseZ     = pos.z;
      m.userData.battleIdleLife = 'enemy'; // 2026/11/11: 待機の呼吸・上下ゆれを大きめにする目印
      const isWeaponEnemy = /騎士|剣|ナイト|海賊|ガード/.test(String(e.type?.name || ''));
      ensureModelArmNodes(m, { name: e.type?.name, withWeapon: isWeaponEnemy });
      if (e.colorVariant && typeof window.applyColorVariantToMesh === 'function') {
        window.applyColorVariantToMesh(m, e.colorVariant.colorHex, e.colorVariant.emissiveHex, e.colorVariant.intensity);
      }
      battleScene.add(m);
      enemyBattleModels.push(m);
    });
  }
}

function buildRoomBattleFallbackModel(fighter: PvpFighter): any {
  const group = new THREE.Group();
  const color = Number.isInteger(fighter.model?.color)
    ? fighter.model!.color!
    : (window.getCharacterAccentColor?.(fighter.element, 0x86c9ff) ?? 0x86c9ff);
  const bodyMaterial = new THREE.MeshStandardMaterial({ color, roughness: 0.72 });
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.52, 1), bodyMaterial);
  body.position.y = 0.68;
  group.add(body);

  const eyeMaterial = new THREE.MeshStandardMaterial({ color: 0x29233a, roughness: 0.6 });
  [-0.16, 0.16].forEach((x) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), eyeMaterial);
    eye.position.set(x, 0.78, 0.45);
    group.add(eye);
  });
  return group;
}

function buildRoomBattleFighterModel(fighter: PvpFighter, side: 'ally' | 'enemy'): any {
  const descriptor = fighter.model;
  let model: any = null;
  let isTrainer = descriptor?.kind === 'trainer';

  if (isTrainer) {
    const trainer = {
      ...fighter,
      isTrainer: true,
      appearance: descriptor?.appearance || 'short',
      gender: descriptor?.gender || 'boy',
      skin: descriptor?.skin,
    };
    if (typeof window.buildBlockyHeroModel === 'function') {
      model = window.buildBlockyHeroModel({ fighter: trainer });
    }
    if (!model && typeof window.buildTrainerModel === 'function') {
      model = window.buildTrainerModel({
        appearance: trainer.appearance,
        gender: trainer.gender,
      });
    }
  } else {
    const typeName = descriptor?.typeName || fighter.name;
    const type = (window.ENEMY_TYPES || []).find((entry: any) => entry.name === typeName);
    if (type) {
      model = descriptor?.evolved && type.evolvedBuild
        ? type.evolvedBuild({ ally: side === 'ally' })
        : type.build({ ally: side === 'ally' });
    }
  }
  if (!model) model = buildRoomBattleFallbackModel(fighter);

  const accent = typeof window.getCharacterAccentColor === 'function'
    ? window.getCharacterAccentColor(fighter.element, side === 'ally' ? 0x86c9ff : 0xff617a)
    : (side === 'ally' ? 0x86c9ff : 0xff617a);
  if (typeof window.enhanceCharacterModel === 'function') {
    window.enhanceCharacterModel(model, {
      outlineColor: side === 'ally' ? 0x272447 : 0x2d2030,
      accentColor: accent,
      accentIntensity: 0.32,
    });
  }

  const bounds = new THREE.Box3().setFromObject(model);
  const rawHeight = bounds.max.y - bounds.min.y;
  const rawSpan = Math.max(bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z);
  const trainerScale = window.PLAYER_BATTLE_SCALE ?? 0.45;
  const scale = isTrainer
    ? trainerScale
    : Math.max(0.48, Math.min(1.05, rawHeight > 0.1 ? Math.min(1.12 / rawHeight, 1.65 / Math.max(rawSpan, 0.1)) : 0.72));
  model.scale.set(scale, scale, scale);

  model.userData.fighter = fighter;
  model.userData.baseScale = scale;
  if (model.userData.characterPresentation) {
    if (!model.userData.characterPresentation.baseScale) {
      model.userData.characterPresentation.baseScale = new THREE.Vector3();
    }
    model.userData.characterPresentation.baseScale.set(scale, scale, scale);
  }
  model.userData.battleIdleLife = side;
  model.userData.baseX = 0;
  model.userData.baseZ = side === 'ally' ? 0.12 : -2.25;
  ensureModelArmNodes(model, { name: fighter.name });
  return model;
}

function startRoomBattlePresentation(ownTeam: PvpFighter[], otherTeam: PvpFighter[]): void {
  (window as any).isRoomBattlePresentationActive = true;
  document.getElementById('battle-stage-wrap')?.classList.add('room-battle-presentation');
  clearBattleModels();
  if (typeof window.clearBattleTransientEffects === 'function') window.clearBattleTransientEffects();
  updateBattleBackground();

  const placeTeam = (fighters: PvpFighter[], side: 'ally' | 'enemy'): BattleObject3DLike[] => {
    const spacing = Math.min(1.05, 4.6 / Math.max(fighters.length, 1));
    return fighters.map((fighter, index) => {
      const model = buildRoomBattleFighterModel(fighter, side);
      const x = (index - (fighters.length - 1) / 2) * spacing;
      const z = side === 'ally' ? 0.12 : -2.25;
      model.position.set(x, 0, z);
      model.rotation.y = side === 'ally' ? Math.PI : 0;
      model.userData.baseX = x;
      model.userData.baseZ = z;
      model.userData.baseRotationY = model.rotation.y;
      model.visible = true;
      battleScene.add(model);
      return model;
    });
  };

  allyModels = placeTeam(ownTeam, 'ally');
  enemyBattleModels = placeTeam(otherTeam, 'enemy');
  window.allyModels = allyModels;
  window.enemyBattleModels = enemyBattleModels;
  window.updateRoomBattleCamera?.(ownTeam.length, otherTeam.length);
  window.setBattleCameraMode?.('room');
  resizeBattleCanvas();
}

/** 対戦に入る前のステージ番号。対戦用に背景を変えても、終わったら元に戻す(島の進行に影響させない) */
let roomBattleSavedStageNo: number | null | undefined;

/** 対戦の背景を、通常戦闘のステージ背景(ステージ番号)から選んで切り替える */
function setRoomBattleBackground(stageNo: number): void {
  if (!(window as any).isRoomBattlePresentationActive) return;
  if (roomBattleSavedStageNo === undefined) roomBattleSavedStageNo = currentStageNo;
  currentStageNo = stageNo;
  updateBattleBackground();
}

function endRoomBattlePresentation(): void {
  if (!(window as any).isRoomBattlePresentationActive) return;
  (window as any).isRoomBattlePresentationActive = false;
  if (roomBattleSavedStageNo !== undefined) {
    currentStageNo = roomBattleSavedStageNo;
    roomBattleSavedStageNo = undefined;
  }
  document.getElementById('battle-stage-wrap')?.classList.remove('room-battle-presentation');
  if (typeof window.clearBattleTransientEffects === 'function') window.clearBattleTransientEffects();
  clearBattleModels();
  window.resetBattleCameraState?.();
  updateBattleBackground();
  resizeBattleCanvas();
}
window.startRoomBattlePresentation = startRoomBattlePresentation;
window.endRoomBattlePresentation = endRoomBattlePresentation;
window.setRoomBattleBackground = setRoomBattleBackground;

/* ---------------------------------------------------------
   ロックオン演出 (2026/07/28 追加)
--------------------------------------------------------- */
let lockOnReticle: any = null;
let lockOnReticleTrackedMesh: any = null; // 2026/09/16 追加: ターゲット切り替え検出用
let lockOnReacquireAt = 0;                // 2026/09/16 追加: 切り替わった瞬間の演出タイミング

/**
 * ロックオン表示 (2026/10/20 作り直し)。以前は赤い枠のスプライト1枚をくるくる回すだけで、安っぽく見えた。
 * 3つの層で「狙っている」ことを見せる:
 *   ① 四隅の枠   … 捕捉した瞬間に大きな枠がぎゅっと絞り込まれる(回転はしない。ゆっくり脈打つ)
 *   ② 頭上の▼    … 上下にゆれる目印。遠くからでも誰が狙われているか分かる
 *   ③ 足元の光る輪 … 地面に、ゆっくり回る点線の輪。総攻撃中は速く回って脈打つ
 * 色は常に赤で、属性色とは分離する。
 */
function makeLockOnTexture(draw: (ctx: CanvasRenderingContext2D, size: number) => void, size: number = 128): any {
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, size);
  return new THREE.CanvasTexture(canvas);
}

function buildLockOnReticleSprite(): any {
  // 2026/10/29: 赤いロックオン枠(四隅のL字・頭上の逆三角・足元のリング)は
  // 画面の視認性を損ねるため完全廃止。空のGroupを返し、描画しない。
  const group: any = new THREE.Group();
  group.visible = false;
  return group;
}

/** 現在ターゲット中の敵の頭上にロックオン枠を表示・追従・回転させる (現在は背景演出の更新のみ行い、レティクルは描画しない) */
function updateLockOnReticle(): void {
  // 2026/09/10 追加: 背景の浮遊光点アニメを進める
  updateBattleBgWisps();

  // 赤いロックオン枠・総攻撃時のレティクルは常時完全に非表示
  if (lockOnReticle) {
    lockOnReticle.visible = false;
  }
}

/* ---------------------------------------------------------
   演出: ダメージポップアップ
--------------------------------------------------------- */
const damagePopupContainer = document.getElementById('damage-popup-container');

/**
 * バトル3D画面上にダメージ数値を浮かぶ
 */
function showDamagePopup(
  dmg: number | string,
  big: boolean = false,
  heal: boolean = false,
  side: 'enemy' | 'ally' = 'enemy',
  crit: boolean = false,
  anchor: BattleObject3DLike | null = null,
  areaTarget: boolean = false,
): void {
  if (!damagePopupContainer) return;
  const el = document.createElement('div');
  el.className = 'damage-popup' + (big ? ' big' : '') + (heal ? ' heal' : '')
    + (crit ? ' crit' : '') + (areaTarget ? ' area-target' : '');
  let x = side === 'enemy' ? 35 + Math.random() * 30 : 60 + Math.random() * 30;
  let y = side === 'enemy' ? 20 + Math.random() * 20 : 45 + Math.random() * 20;
  if (anchor && battleCanvas) {
    const worldPos = anchor.position.clone();
    worldPos.y += side === 'ally' ? 1.15 : 1.35;
    const projected = projectToCanvasPos(worldPos);
    const width = battleCanvas.clientWidth || battleCanvas.width || 1;
    const height = battleCanvas.clientHeight || battleCanvas.height || 1;
    x = Math.max(8, Math.min(92, (projected.x / width) * 100));
    y = Math.max(10, Math.min(82, (projected.y / height) * 100));
    el.style.transform = 'translate(-50%, -50%)';
  }
  el.style.left = x + '%';
  el.style.top  = y + '%';
  el.textContent = heal ? '+' + dmg : String(dmg);
  damagePopupContainer.appendChild(el);
  setTimeout(() => el.remove(), 1200);

  // 2026/09 追加: 会心の一撃なら、赤文字ポップアップに加えてフラッシュ・カメラズーム・
  // カットインスタンプをまとめて発火する(演出本体はbattle-camera.jsのtriggerCriticalHitEffect)。
  if (crit && typeof window.triggerCriticalHitEffect === 'function') window.triggerCriticalHitEffect();
}

/** 全体攻撃の個別表示を補足する、画面中央の合計ダメージ表示。 */
function showAreaDamageSummary(totalDmg: number, targetCount: number): void {
  if (!damagePopupContainer) return;
  const el = document.createElement('div');
  el.className = 'damage-popup area-summary';
  el.textContent = `全体攻撃！　合計 ${totalDmg} ダメージ（${targetCount}人）`;
  damagePopupContainer.appendChild(el);
  setTimeout(() => el.remove(), 1400);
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
  // 2026/09/11 追加: 敵ボス(BattleEnemy、.typeを持つ/.equipsを持たない)を渡された場合は
  // fighterインスタンス専用のgetFighterIconUrl()(内部でfighter.equipsを参照するため敵には使えない)
  // ではなく、種族(type)だけから作れるgetMonsterTypeIconUrl()を使う。
  let iconUrl = '';
  if (fighter && !fighter.equips && fighter.type && typeof window.getMonsterTypeIconUrl === 'function') {
    iconUrl = window.getMonsterTypeIconUrl(fighter.type, !!fighter.isPhase2) || '';
  } else if (fighter && typeof window.getFighterIconUrl === 'function') {
    iconUrl = window.getFighterIconUrl(fighter);
  }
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
window.showAreaDamageSummary = showAreaDamageSummary;
window.spawnVictoryParticles = spawnVictoryParticles;
window.triggerShockwave = triggerShockwave;
window.triggerSkillBurst = triggerSkillBurst;
window.showSkillBanner = showSkillBanner;

/* ---------------------------------------------------------
   ボスのセリフ (2026/10/23 追加)
   ボスが技を出すとき、画面上のふきだしで台詞をしゃべる(台詞は config.ts の BOSS_SPEECH_LINES)。
   技名バナー(38%)・カットイン(54%)より上の14%に出すので重ならない。ふきだしは画面固定(モデルには追従しない)。
--------------------------------------------------------- */
let bossSpeechTimer: ReturnType<typeof setTimeout> | null = null;

function pickBossSpeechLine(bossName: string, kind: 'attack' | 'skill' | 'ultimate'): string | null {
  const table = (typeof BOSS_SPEECH_LINES !== 'undefined') ? BOSS_SPEECH_LINES : null;
  if (!table) return null;
  const key = bossName.replace(/^怒りの/, '');
  const own = table[key]?.[kind] ?? table[key]?.attack;
  const pool = (own && own.length) ? own : (table['default']?.[kind] ?? []);
  return pool.length ? pool[Math.floor(Math.random() * pool.length)]! : null;
}

function hideBossSpeech(): void {
  if (bossSpeechTimer) { clearTimeout(bossSpeechTimer); bossSpeechTimer = null; }
  document.getElementById('boss-speech')?.classList.remove('show');
}

/** ボス(isBoss / isGuardBoss / isExBoss)だけがしゃべる。chance<1 のときはその確率でだけ出す(通常こうげきが毎回うるさくならないように) */
function showBossSpeech(e: BattleEnemy, kind: 'attack' | 'skill' | 'ultimate', chance: number = 1, holdMs: number = 1900): void {
  if (!e || !(e.isBoss || e.isGuardBoss || e.isExBoss)) return;
  if (chance < 1 && Math.random() > chance) return;
  const overlay = document.getElementById('battle-overlay');
  if (!overlay) return;
  const bossName = String(e.type?.name || '');
  const line = pickBossSpeechLine(bossName, kind);
  if (!line) return;
  let el = document.getElementById('boss-speech');
  if (!el) {
    el = document.createElement('div');
    el.id = 'boss-speech';
    el.innerHTML = '<span class="boss-speech-name"></span><span class="boss-speech-text"></span>';
    overlay.appendChild(el);
  }
  const nameEl = el.querySelector('.boss-speech-name');
  const textEl = el.querySelector('.boss-speech-text');
  if (nameEl) nameEl.textContent = bossName;
  if (textEl) textEl.textContent = `「${line}」`;
  // 主人公以外の発話は、意味のある音声ではなく短い「ほにゃほにゃ」系の
  // 発声チップで統一する。ボスの吹き出しもストーリー会話と同じ扱いにする。
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.dialogueBlip === 'function') {
    window.SFX.dialogueBlip(kind === 'ultimate' ? 0.05 : -0.03);
  }
  el.classList.remove('show');
  void el.offsetWidth; // reflow でアニメーションを再スタートさせる
  el.classList.add('show');
  if (bossSpeechTimer) clearTimeout(bossSpeechTimer);
  // 2026/11/26 修正: 戦闘スコープのタイマーにする。endBattle() の clearAllBattleTimeouts() と
  // hideBossSpeech() の両方で確実に止まり、次の戦闘へ「消える演出」が持ち越されない。
  const scopedTimeout = (typeof window.setBattleTimeout === 'function') ? window.setBattleTimeout : setTimeout;
  bossSpeechTimer = scopedTimeout(hideBossSpeech, holdMs) as unknown as ReturnType<typeof setTimeout>;
}
window.showBossSpeech = showBossSpeech;
window.hideBossSpeech = hideBossSpeech;
window.triggerSkillCutIn = triggerSkillCutIn;
window.updateBattleBackground = updateBattleBackground;
window.resizeBattleCanvas = resizeBattleCanvas;
