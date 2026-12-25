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
let battleVirtualTime: number = (typeof performance !== 'undefined' ? performance.now() : Date.now());
let battleClockLastReal: number = (typeof performance !== 'undefined' ? performance.now() : Date.now());
let battleSlowMoUntilReal: number = 0; // 実時間でこのタイムスタンプまでスロー状態を維持する

/** 毎フレーム(バトル中のみ)呼び出して仮想時計を進める。main.jsのanimate()から呼ぶ。 */
function updateBattleClock(): void {
  const nowReal = performance.now();
  let realDt = nowReal - battleClockLastReal;
  battleClockLastReal = nowReal;
  if (realDt < 0) realDt = 0;
  // 2026/12/20 夜点検: 戦闘外・縦持ち・タブ非表示の間は時計が止まるため、
  // 復帰初フレームで上限250ms分モーションだけ跳んでいた。長い空白は進めない。
  if (realDt > 250) realDt = 0;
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

/**
 * 2026/12/16 追加(モーション点検): triggerHitStop と同じ考え方で、
 * より長いスローモーションが動いている間は上書きしない版。
 * 撃破時の短いスロー予約(115ms後に0.35倍・220ms)が、ボス撃破などの
 * 長いスローを途中で終わらせていた。予約が発火する時点で呼ぶこと。
 */
function setBattleSlowMotionUnlessLonger(scale: number, realDurationMs: number): boolean {
  const now = performance.now();
  if (battleSlowMoUntilReal > now + realDurationMs) return false;
  battleAnimTimeScale = scale;
  battleSlowMoUntilReal = now + realDurationMs;
  return true;
}

/** 即座に通常速度へ戻す(演出の中断・バトル終了時の保険用)。 */
function resetBattleTimeScale(): void {
  battleAnimTimeScale = BATTLE_ANIMATION_BASE_SCALE;
  battleSlowMoUntilReal = 0;
}

window.updateBattleClock = updateBattleClock;
window.battleNow = battleNow;
window.setBattleSlowMotion = setBattleSlowMotion;
window.setBattleSlowMotionUnlessLonger = setBattleSlowMotionUnlessLonger;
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
// 2026/12/03 追加: ステージ11のおにぎりロード専用の巨大化(戦闘中のみ)。
// ユーザーの理想形(電波人間の動画に出てくる、パーティを見下ろす巨大ボス)に合わせる。
// 素のモデルは金の槌が横に大きく広がり(幅4.92・高さ2.83)、通常ボスの決まり
// (高さ2.35・幅の上限2.15)だと幅の上限に引っかかって高さが約1.24に潰れてしまうため、
// このボスだけ目標の高さと幅の上限を専用の値にする。大きさだけの変更で数値は変えない。
const ONIGIRI_LORD_GIANT_HEIGHT = 4.3;
const ONIGIRI_LORD_GIANT_SPAN = 7.6;
window.ONIGIRI_LORD_GIANT_HEIGHT = ONIGIRI_LORD_GIANT_HEIGHT;
window.ONIGIRI_LORD_GIANT_SPAN = ONIGIRI_LORD_GIANT_SPAN;
// 2026/12/13 追加: カビカビ船長の戦闘での目標高さ(通常/ボス時)。テストから参照する
const MOLDY_CAPTAIN_HEIGHT = 2.15;
const MOLDY_CAPTAIN_BOSS_HEIGHT = 2.6;
window.MOLDY_CAPTAIN_HEIGHT = MOLDY_CAPTAIN_HEIGHT;
window.MOLDY_CAPTAIN_BOSS_HEIGHT = MOLDY_CAPTAIN_BOSS_HEIGHT;
const battleCameraLookAt = new THREE.Vector3(0, 1.0, -1.2);
battleCamera.position.copy(battleCameraBase);
battleCamera.lookAt(battleCameraLookAt);
const battleRenderer = new THREE.WebGLRenderer({ canvas: battleCanvas || undefined, antialias: true, alpha: true });
// 2026/12/03 追加: WebGLコンテキストロスト対策。スマホで失われると描画が止まって白い画面に
// なる(例外が出ないのでエラーバウンダリにも引っかからない)。lost で preventDefault しないと
// 復旧できないので必ず呼ぶ。メッセージの表示と復旧は runtime-lifecycle.ts の共通処理へ。
if (typeof (window as any).gameRuntime !== 'undefined') {
  battleRenderer.domElement.addEventListener('webglcontextlost', (e: Event) => {
    e.preventDefault();
    if (typeof (window as any).gameRuntime.handleWebglContextLost === 'function') (window as any).gameRuntime.handleWebglContextLost('戦闘');
  });
  battleRenderer.domElement.addEventListener('webglcontextrestored', () => {
    if (typeof (window as any).gameRuntime.handleWebglContextRestored === 'function') (window as any).gameRuntime.handleWebglContextRestored();
  });
  // 2026/12/03 追加(cu): 生きているコンテキストの台帳へ登録(ロスト時の数表示用)。
  if (typeof (window as any).gameRuntime.registerWebglContext === 'function') (window as any).gameRuntime.registerWebglContext('戦闘', battleRenderer.domElement);
}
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
  remove(...children: any[]): void;
  geometry?: any;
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

// 2026/12/09 追加: 戦闘画面の背景クリックでロックだけを行う battle-ui.ts 側からも
// 同じ敵判定を使えるよう公開する(攻撃の実行はしない)。
window.pickEnemyAtCanvas = pickEnemyAtCanvas;

if (battleCanvas) {
  battleCanvas.addEventListener('click', (ev: MouseEvent) => {
    // 2026/12/03 追加(cn): 総攻撃の進行中はターゲット変更を無効化する。
    // 従来は総攻撃の約7秒間もクリックが効き、表示だけ別の敵へ移ってダメージ先と食い違っていた。
    if ((window as any).isAllOutAttackInProgress) return;
    // 2026/12/04 追加: ラウンド実行中(全員のコマンド選択が終わり、行動が進んでいる間)も
    // ターゲット変更を無効化する。(2026/12/07 仕様変更で攻撃対象は選択時に固定されるが、
    // 実行中の切り替えは表示と次のラウンドの初期ロックを紛らわしくするため無効のまま)
    if ((window as any).isBattleResolving) return;
    // 部屋コード対戦の表示中は通常戦闘の対象選択を動かさない(対戦側が受け持つ)
    if ((window as any).isRoomBattlePresentationActive) return;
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
  fleeableEvent?: boolean; // 2026/12/07 追加: 衛兵ボス級でも逃走できるイベント敵(ステージ2もち兵隊)
  isEventBattle?: boolean; // 2026/12/10 追加: 汎用イベント戦(仲良し2人組の勝負など)。逃走不可の判定に使う
  isSummoned?: boolean;
  isDiscountSticker?: boolean;
  discountTier?: '30' | '50'; // 値引きシールの種類(3割引き/半額)。2026/12/03 追加
  isExBoss?: boolean;
  exIdx?: number;
  mesh?: any;
  colorVariant?: { colorHex: number; emissiveHex?: number; intensity?: number };
  atkDebuffMult?: number;
  atkDebuffTurns?: number;
  bound?: boolean;
  stunTurns?: number;
  isMimic?: boolean;
  isSillyMimic?: boolean; // 2026/12/03 追加(db): あほなミミック
  summonUsed?: boolean;
  // 2026/12/03 追加(da): 召喚の回数・分身・新しい状態異常(こんらん/おこり/にらみ)。
  // summonCount: この戦闘で仲間を呼んだ回数(上限 BOSS_SUMMON_MAX)。
  // cloneCount: この戦闘で分身を出した回数(上限 BOSS_CLONE_MAX)。
  // isClone: 分身(本体のコピーでHP少なめ)。cloneOf: 分身元の本体。
  // isMukimukiChallenge: ムキムキマン挑戦の1対1ボス戦の敵。
  // ultimateCharged: 前ターンに必殺技をためた(次ターン確定で必殺技を使う)。
  // ultimateCooldown: 必殺技のクールダウン(ターンの開始時に1減る。0より大きい間はためない)。
  ultimateCharged?: boolean;
  ultimateCooldown?: number;
  summonCount?: number;
  cloneCount?: number;
  isClone?: boolean;
  cloneOf?: BattleEnemy;
  isMukimukiChallenge?: boolean;
  confuseTurns?: number;
  angerTurns?: number;
  angerAtkMult?: number;
  glareTurns?: number;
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
  // 2026/12/03 追加(小バグB9): 敵の会心バフ(表示・ターン経過で参照)。今まで型に無かった。
  critBuffPct?: number;
  critBuffTurns?: number;
  // 2026/12/08 追加(アリーナ作り直しC): アリーナ敵が相手本人の技・MP・速さを使うための項目。
  // arenaSkill: 相手の技(skillProfile相当)。arenaMp/arenaMaxMp: 敵MP。
  // arenaSpeed: 行動順に使う速さ。arenaLevel/arenaTypeName/arenaEvolved/arenaDrawn: 再現情報。
  // arenaRevived: アリーナの復活技で1回復活した印(再復活しない)。
  arenaSkill?: SkillDef | null;
  arenaMp?: number;
  arenaMaxMp?: number;
  arenaSpeed?: number;
  arenaLevel?: number;
  arenaTypeName?: string;
  arenaEvolved?: boolean;
  arenaDrawn?: boolean;
  arenaRevived?: boolean;
  [key: string]: unknown;
}

interface BattleState {
  enemies: BattleEnemy[];
  targetIdx: number;
  isLockedOn: boolean;
  forkUsesRemaining?: number; // 2026/09/11 追加: 「魔法のフォーク」の1バトルあたりの残り使用回数
  faintedEnemies?: BattleEnemy[]; // 2026/12/04 追加(eb): 光復活の対象プール(たおれたザコの控え)
  foodPoisonRoundsLeft?: number | null; // 2026/12/16 追加: 食中毒中の残りターン(3以内に勝てなければゲームオーバー)
  foodPoisonGameOver?: boolean;
  foodPoisonCarryOver?: boolean; // にげる・リタイアで残りターンを持ち越す印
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
    case 901: return () => window.buildRockClusterProp(0x5a7a8a, random); // 海上戦闘: 海の岩礁
    case 916: return () => window.buildRockClusterProp(0x3a2a24, random); // 龍のマグマ: 黒い岩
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
   戦闘の舞台(アリーナ)を立体的にする (2026-12-02 追加: D)
   課題: 遠景の小物は dist 9〜13 と遠くて小さく、地面は平らなテクスチャの
        平面だけだったため、動画の洞窟・神殿のような「囲まれたアリーナ」の
        感じになっていなかった。
   対応: (1)敵の列の後ろに中景の大きな立体物を 3〜5個置く、
        (2)戦闘の中心に薄い石の円形の台を置く、
        (3)上からの光の筋を 2〜4本入れる。
        既存の空・地面・ライトの色や、遠景の6個は変えない。
        影は落とさない(遠景と同じく軽量のため)。
--------------------------------------------------------- */

/** 中景のアリーナ要素の種類 */
type ArenaMidgroundKind = 'rockWall' | 'pillar' | 'torii' | 'crystal' | 'pineTree' | 'leafyTree' | 'rockCluster' | 'cupcake' | 'candyCane' | 'mushroom';

/** ステージごとの中景の組み合わせ。3〜5個。表に無いステージは既定の組み合わせを使う。 */
const BATTLE_ARENA_MIDGROUND_KINDS: Record<number, ArenaMidgroundKind[]> = {
  1: ['cupcake', 'candyCane', 'cupcake', 'rockCluster'], // ケーキ: 大きなカップケーキとキャンディケイン
  2: ['torii', 'pineTree', 'torii'], // わがし: 朱の鳥居と松
  3: ['leafyTree', 'crystal', 'leafyTree'], // フルーツ: 果樹と結晶
  4: ['rockWall', 'rockCluster', 'rockWall'], // カニ: 砂岩の岩壁
  5: ['crystal', 'rockCluster', 'crystal'], // 海の精霊: 光る結晶
  6: ['rockCluster', 'crystal', 'rockCluster'], // 魚介: 岩と水色の結晶
  7: ['rockWall', 'crystal', 'rockCluster'], // 焼肉: 溶岩の岩壁と燃える結晶
  8: ['leafyTree', 'rockCluster', 'leafyTree'], // パン屋: 麦色の木
  9: ['pillar', 'pillar', 'pillar'], // カニロードの城: 石柱の列
  10: ['pillar', 'torii', 'pillar'], // 証の祭壇: 石柱と鳥居
  11: ['crystal', 'rockCluster', 'crystal'], // 深淵: 紫の結晶
  12: ['pineTree', 'mushroom', 'pineTree'], // 不気味な森: 大きな松と光るキノコ
  13: ['rockWall', 'torii', 'rockCluster'], // 桜餅: 夕焼けの岩壁と鳥居
  // 2026/12/14 追加: 14〜17は表に無く既定(岩・結晶・岩)に落ちていた。
  // 特に16は大きな龍の背後に暗い岩が並び、龍と重なって見えにくかったため、
  // 光る結晶とキャンディケイン(あめ細工の回廊)に替える。14/15/17も舞台に合わせる。
  14: ['crystal', 'pillar', 'crystal'], // こおりの宮殿: 氷の結晶と石柱
  15: ['rockCluster', 'crystal', 'rockCluster'], // かわいた砂の道: 砂色の岩と結晶
  16: ['crystal', 'candyCane', 'crystal'], // あめ細工の回廊: 燃える結晶とキャンディケイン(岩は置かない)
  17: ['pillar', 'crystal', 'pillar'], // 最終決戦の間: 石柱と菌の結晶
  // 2026/12/14 夜間点検: イベント101〜105は中景が無く既定に落ちていた。舞台に合わせる。
  101: ['rockCluster', 'pillar', 'rockCluster'], // 難破船: 岩礁と折れた柱
  102: ['pillar', 'rockCluster', 'pillar'], // 倉庫: 棚の柱と荷物の山
  103: ['cupcake', 'candyCane', 'cupcake'], // おかし工房の市場: おかしの屋台
  104: ['crystal', 'pillar', 'crystal'], // 宇宙ステーション: 結晶と柱
  105: ['rockCluster', 'crystal', 'rockCluster'], // 魚のうらみ: 岩と水色の結晶(魚介のステージ6と同じ)
  901: ['rockCluster', 'rockCluster', 'rockCluster'], // 海上戦闘: 岩礁
  916: ['rockWall', 'crystal', 'rockWall'], // 龍のマグマ: 黒い岩壁と燃える結晶(左右へ逃がして龍を塞がない)
};
const BATTLE_ARENA_MIDGROUND_DEFAULT: ArenaMidgroundKind[] = ['rockCluster', 'crystal', 'rockCluster'];

/** 中景の色。ステージのテーマ色(STAGE_SKY_THEMES)から取る。 */
function arenaMidgroundColors(stageNo: number): { rock: number; pillar: number; torii: number; crystal: number; leaf: number; trunk: number } {
  const theme = getStageSkyTheme(stageNo);
  const groundOuter = parseInt(theme.groundOuter.replace('#', ''), 16);
  // 2026/12/14 修正: 岩の色が groundOuter そのままだと、暗いステージ(7/11/13/16等)では
  // ほぼ黒い塊になり敵の背後でシルエットを潰していた。groundInner と半分混ぜて持ち上げる。
  const groundInner = parseInt(theme.groundInner.replace('#', ''), 16);
  const rockR = Math.round((((groundOuter >> 16) & 255) + ((groundInner >> 16) & 255)) / 2);
  const rockG = Math.round((((groundOuter >> 8) & 255) + ((groundInner >> 8) & 255)) / 2);
  const rockB = Math.round(((groundOuter & 255) + (groundInner & 255)) / 2);
  const rockColor = (rockR << 16) | (rockG << 8) | rockB;
  const base = { rock: rockColor, pillar: 0xd8d0c0, torii: 0xc8402a, crystal: 0xfff0d4, leaf: 0x4a8a3a, trunk: 0x5a4028 };
  switch (stageNo) {
    case 2: return { ...base, leaf: 0x3a6a2e, trunk: 0x4a3624 };
    case 3: return { ...base, crystal: 0xffa83a, leaf: 0x8fbf4a, trunk: 0x8a5a2e };
    case 5: return { ...base, crystal: 0xb48ae8 };
    case 6: return { ...base, crystal: 0x7ad0e8 };
    case 7: return { ...base, crystal: 0xff7a2a };
    case 8: return { ...base, leaf: 0xd8a850, trunk: 0x6a4a28 };
    case 11: return { ...base, crystal: 0x9a6ae8 };
    case 12: return { ...base, leaf: 0x223a24, trunk: 0x2a2018 };
    // 2026/12/05 追加: 専用テーマを持たせたステージの中景色
    case 14: return { ...base, crystal: 0xbfe8ff };
    case 16: return { ...base, crystal: 0xff7a3a };
    case 916: return { ...base, rock: 0x4a3428, crystal: 0xff7a2a }; // 龍のマグマ: 岩は真っ黒にせず龍の輪郭を残す
    case 17: return { ...base, leaf: 0x2a4a2e, trunk: 0x1c1410 };
    case 104: return { ...base, crystal: 0x8fd9ff };
    default: return base;
  }
}

/** 大きな岩壁: 2〜3個の箱をずらして重ねる。高さ約 2.5〜3。 */
function buildArenaRockWall(colorHex: number): any {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.95 });
  const parts = [
    { x: -0.55, y: 1.05, z: 0, sx: 1.15, sy: 2.1, sz: 0.7 },
    { x: 0.5, y: 0.85, z: 0.08, sx: 1.0, sy: 1.7, sz: 0.7 },
    { x: 0.05, y: 2.25, z: -0.05, sx: 1.5, sy: 0.7, sz: 0.6 },
  ];
  parts.forEach((p) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(p.sx, p.sy, p.sz), mat);
    m.position.set(p.x, p.y, p.z);
    group.add(m);
  });
  return group;
}

/** 石柱: 円柱＋台座＋柱頭。高さ約 2.8。 */
function buildArenaPillar(colorHex: number): any {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.85 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.25, 0.7), mat);
  base.position.set(0, 0.125, 0);
  group.add(base);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 2.3, 8), mat);
  shaft.position.set(0, 1.4, 0);
  group.add(shaft);
  const cap = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.2, 0.65), mat);
  cap.position.set(0, 2.65, 0);
  group.add(cap);
  return group;
}

/** 鳥居: 2本の柱と2本の横木。朱色。高さ約 2.6。 */
function buildArenaTorii(colorHex: number): any {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.8 });
  [-0.85, 0.85].forEach((x) => {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 2.4, 8), mat);
    pillar.position.set(x, 1.2, 0);
    group.add(pillar);
  });
  const top = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.18, 0.22), mat);
  top.position.set(0, 2.5, 0);
  group.add(top);
  const second = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.14, 0.18), mat);
  second.position.set(0, 2.05, 0);
  group.add(second);
  return group;
}

/** 結晶: 八面体を縦に伸ばし、少し光らせる。高さ約 1.6。 */
function buildArenaCrystal(colorHex: number): any {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.35, emissive: colorHex, emissiveIntensity: 0.45 });
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), mat);
  crystal.position.set(0, 0.85, 0);
  crystal.scale.y = 1.5;
  group.add(crystal);
  const small = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), mat);
  small.position.set(0.55, 0.45, 0.2);
  small.scale.y = 1.4;
  group.add(small);
  return group;
}

/** 中景の要素1個を作る。既存の風景プロップ(build*Prop)はそのまま使い、大きさだけ上げる。 */
function buildArenaMidgroundElement(kind: ArenaMidgroundKind, colors: { rock: number; pillar: number; torii: number; crystal: number; leaf: number; trunk: number }, random: () => number): any {
  switch (kind) {
    case 'rockWall': return buildArenaRockWall(colors.rock);
    case 'pillar': return buildArenaPillar(colors.pillar);
    case 'torii': return buildArenaTorii(colors.torii);
    case 'crystal': return buildArenaCrystal(colors.crystal);
    case 'pineTree': return (typeof window.buildPineTreeProp === 'function') ? window.buildPineTreeProp(colors.leaf, colors.trunk) : null;
    case 'leafyTree': return (typeof window.buildLeafyTreeProp === 'function') ? window.buildLeafyTreeProp(colors.leaf, colors.trunk) : null;
    case 'rockCluster': return (typeof window.buildRockClusterProp === 'function') ? window.buildRockClusterProp(colors.rock, random) : null;
    case 'cupcake': return (typeof window.buildCupcakeProp === 'function') ? window.buildCupcakeProp() : null;
    case 'candyCane': return (typeof window.buildCandyCaneProp === 'function') ? window.buildCandyCaneProp() : null;
    case 'mushroom': return (typeof window.buildGlowMushroomClusterProp === 'function') ? window.buildGlowMushroomClusterProp() : null;
    default: return null;
  }
}

/** 中景の要素ごとの大きさ。建築物(岩壁・柱・鳥居・結晶)はそのままの大きさで作ってある。風景プロップは遠景の 1.5〜2倍くらいに上げる。 */
const BATTLE_ARENA_MIDGROUND_SCALE: Record<ArenaMidgroundKind, number> = {
  rockWall: 1, pillar: 1, torii: 1, crystal: 1,
  pineTree: 2.0, leafyTree: 2.0, rockCluster: 1.8,
  cupcake: 2.4, candyCane: 2.4, mushroom: 2.2,
};

/** 中景のアリーナ要素を置く。敵の列(z=-2.9〜-3.8)の後ろ(z=-4.9〜-6.9)に、ステージの象徴を 3〜5個置く。 */
function populateBattleArenaMidground(stageNo: number): void {
  if (!battleBgGroup) return;
  const random = createBattleBackgroundRandom(stageNo + 1000); // 遠景とは別の種にする
  const kinds = BATTLE_ARENA_MIDGROUND_KINDS[stageNo] || BATTLE_ARENA_MIDGROUND_DEFAULT;
  const colors = arenaMidgroundColors(stageNo);
  const count = kinds.length;
  for (let i = 0; i < count; i++) {
    const kind = kinds[i];
    if (!kind) continue;
    const obj = buildArenaMidgroundElement(kind, colors, random);
    if (!obj) continue;
    // x は -3.1〜3.1 に均等に広げ、z は -4.9〜-6.9 に置く(敵の後列が -3.8 まで下がったので奥へずらした)
    let x = count > 1 ? -3.1 + (6.2 * i) / (count - 1) + (random() - 0.5) * 0.4 : 0;
    let z = -4.9 - random() * 2.0;
    let scaleMul = 1;
    if (stageNo === 16 || stageNo === 916) {
      // 2026/12/14 実機指摘「龍の戦闘が岩などで見えない」: 大きな龍の
      // 後ろ中央に岩が重ならないよう、左右へ逃がして奥へ下げ、小さくする。
      // 916(龍のマグマ戦闘背景)も同じ扱いにする。
      x = (i === 0 ? -3.9 : i === count - 1 ? 3.9 : (x < 0 ? -2.6 : 2.6));
      z = -6.4 - random() * 1.2;
      scaleMul = 0.72;
    }
    obj.position.set(x, 0, z);
    const s = (BATTLE_ARENA_MIDGROUND_SCALE[kind] || 1) * (0.9 + random() * 0.2) * scaleMul;
    obj.scale.set(s, s, s);
    obj.rotation.y = random() * Math.PI * 2;
    obj.traverse((o: any) => { o.castShadow = false; o.receiveShadow = false; }); // 中景も影を落とさず軽量に
    battleBgGroup.add(obj);
  }
}

/** 戦闘の中心に薄い石の円形の台(アリーナの床)を置く。味方(z=-0.1)と敵(z=-2.9〜-3.8)の列がこの台の上に立つ(半径3.5で後列まで届く)。 */
function spawnBattleArenaPlatform(stageNo: number): void {
  if (!battleBgGroup) return;
  const theme = getStageSkyTheme(stageNo);
  const base = new THREE.Color(theme.groundInner);
  base.multiplyScalar(0.82); // 地面より少し濃くする
  const mat = new THREE.MeshStandardMaterial({ color: base.getHex(), roughness: 0.9 });
  const platform = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.6, 0.06, 48), mat);
  platform.position.set(0, 0.03, -1.3); // 味方と敵の列の中間
  platform.castShadow = false;
  platform.receiveShadow = false;
  battleBgGroup.add(platform);
  // 2026/12/16 変更: 台の縁の輪は削除(ユーザーの「足元のわっか全部削除」)。
  // 台そのものは床として残す。
}

/** 上からの光の筋のステージごとの設定。神殿・森・洞窟で目立たせ、他は薄くする。 */
const BATTLE_LIGHT_SHAFT_CONFIG: Record<number, { count: number; opacity: number; color: number }> = {
  7: { count: 3, opacity: 0.13, color: 0xffb36b }, // 焼肉: 炎色の光
  10: { count: 4, opacity: 0.15, color: 0xfff2c8 }, // 証の祭壇: 神殿の光
  11: { count: 3, opacity: 0.14, color: 0xb693e6 }, // 深淵: 紫の光
  12: { count: 4, opacity: 0.15, color: 0xd3ffb4 }, // 不気味な森: 緑の木漏れ日
  16: { count: 3, opacity: 0.13, color: 0xffb36b }, // あめ細工の回廊: 夕方の暖色の光(暗い背景で龍の輪郭を出す)
  916: { count: 3, opacity: 0.12, color: 0xff9a4a }, // 龍のマグマ: 熱気の橙の光(黒と赤の龍の輪郭を出す)
  17: { count: 3, opacity: 0.13, color: 0x9fe89a }, // 最終決戦の間: 菌の緑の光
};
const BATTLE_LIGHT_SHAFT_DEFAULT = { count: 2, opacity: 0.07, color: 0xfff2c8 };

/** 上からの光の筋を入れる。半透明の細長い平面を 2〜4本、斜めに置く。 */
function spawnBattleLightShafts(stageNo: number): void {
  if (!battleBgGroup) return;
  const cfg = BATTLE_LIGHT_SHAFT_CONFIG[stageNo] || BATTLE_LIGHT_SHAFT_DEFAULT;
  const random = createBattleBackgroundRandom(stageNo + 2000); // 遠景・中景とは別の種にする
  for (let i = 0; i < cfg.count; i++) {
    const width = 0.5 + random() * 0.4;
    const mat = new THREE.MeshBasicMaterial({ color: cfg.color, transparent: true, opacity: cfg.opacity, depthWrite: false, side: THREE.DoubleSide });
    const shaft = new THREE.Mesh(new THREE.PlaneGeometry(width, 5.5), mat);
    const x = cfg.count > 1 ? -2.4 + (4.8 * i) / (cfg.count - 1) + (random() - 0.5) * 0.6 : 0;
    shaft.position.set(x, 2.8, -3.4 - random() * 2.2); // z = -3.4〜-5.6(敵の列が奥へ下がったので、筋も奥寄りに)
    shaft.rotation.z = 0.3 + random() * 0.15; // 斜めに傾ける
    battleBgGroup.add(shaft);
  }
}

/** アリーナの追加要素(中景・台・光の筋)をまとめて置く。updateBattleBackground の両方の経路から呼ぶ。 */
function populateBattleArenaExtras(stageNo: number): void {
  populateBattleArenaMidground(stageNo);
  spawnBattleArenaPlatform(stageNo);
  spawnBattleLightShafts(stageNo);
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
  fogNear?: number;       // 省略時は9。霧が効き始める距離(ステージ11はボスが霧で沈まないよう遠ざける)
  fogFar?: number;        // 省略時は22。霧が完全に効く距離
}

/** ステージ別の空・地面・ライティング配色表。表に無いステージはSTAGE_SKY_THEME_DEFAULTを使う。 */
const STAGE_SKY_THEMES: Record<number, StageSkyTheme> = {
  // 2026/10/16 修正: groundInner が #fff3f8(ほぼ純白)だと、地面の明るさ(0.96)×光の合計(hemi0.75+sun0.49≒1.24)が1.0を超えて
  // 画面の10%がほぼ真っ白に飛んでいた(全ステージの戦闘画面を計測して、このステージだけが突出: 他は0.2%以下)。
  // ピンク白大理石風は保ったまま、中心を少し濃いピンクにして白飛びを避ける。
  1:  { skyTop: '#ffd9ec', skyHorizon: '#ff5f9e', groundInner: '#efb4cc', groundOuter: '#d68db0', hemiSky: '#ffe6f2', hemiGround: '#ff9fc6', hemiIntensity: 0.75, sunColor: '#ffffff', sunIntensity: 0.49/*旧 1.05/0.8*/, fogNear: 9, fogFar: 22 }, // ケーキ: 淡ピンク→濃ピンク、ピンク白大理石風の地面
  2:  { skyTop: '#d8a878', skyHorizon: '#7a4e2a', groundInner: '#a9713c', groundOuter: '#6e4526', hemiSky: '#e8c8a0', hemiGround: '#6a4326', hemiIntensity: 0.71,  sunColor: '#ffdca0', sunIntensity: 0.52/*旧 0.9/0.8*/, fogNear: 9, fogFar: 22 }, // わがし: 暖茶色→深茶、木目風の暖色地面
  3:  { skyTop: '#ffe066', skyHorizon: '#e8792a', groundInner: '#9fc45a', groundOuter: '#5a7a2a', hemiSky: '#fff2b8', hemiGround: '#7a9a3a', hemiIntensity: 0.72,  sunColor: '#fff0c0', sunIntensity: 0.52/*旧 1/0.85*/, fogNear: 9, fogFar: 22 }, // フルーツ: 橙黄→濃橙、草地風の地面
  4:  { skyTop: '#ff8f5a', skyHorizon: '#b8241a', groundInner: '#e8c88a', groundOuter: '#b8905a', hemiSky: '#ffd8b0', hemiGround: '#b8503a', hemiIntensity: 0.72,  sunColor: '#ffcf9e', sunIntensity: 0.52/*旧 1/0.85*/, fogNear: 9, fogFar: 22 }, // カニ: 赤橙→深赤、砂地風の地面
  5:  { skyTop: '#c9a0f0', skyHorizon: '#5a2a8a', groundInner: '#8a6ad0', groundOuter: '#3a1a60', hemiSky: '#e0cdfa', hemiGround: '#4a2a78', hemiIntensity: 0.76, sunColor: '#d8c0ff', sunIntensity: 0.48/*旧 0.85/0.6*/, fogNear: 9, fogFar: 22 }, // 海の精霊: 紫→深紫、霊的な光る地面
  6:  { skyTop: '#a8e0ec', skyHorizon: '#1a5a8a', groundInner: '#cfe8d8', groundOuter: '#2a6a8a', hemiSky: '#d8f0f6', hemiGround: '#1a4a70', hemiIntensity: 0.73,  sunColor: '#e8fbff', sunIntensity: 0.51/*旧 1/0.8*/, fogNear: 9, fogFar: 22 }, // 魚介: 水色→深青、海砂風の地面
  // 2026/12/05 底上げ: 地面色は test_battle_arena で固定されているため色は変えず、光(hemi/sun)と
  // hemiGround の持ち上げだけで読みやすさを確保した(指標 0.27→0.30。炭化した岩盤の暗さ自体は
  // 焼肉ステージの個性として残す。キャラ側の光量は他ステージ並みだった)。
  7:  { skyTop: '#ff6a3a', skyHorizon: '#7a2410', groundInner: '#7a2a12', groundOuter: '#2a0e08', hemiSky: '#ffb37a', hemiGround: '#5f1e0c', hemiIntensity: 0.78, sunColor: '#ff9a5a', sunIntensity: 0.6/*旧 1.05/1*/, fogNear: 9, fogFar: 22 }, // 焼肉: 赤橙炎→暗赤、溶岩岩盤風の地面
  8:  { skyTop: '#f0d888', skyHorizon: '#8a5a2e', groundInner: '#e0c060', groundOuter: '#8a6a2e', hemiSky: '#fbeec2', hemiGround: '#8a6636', hemiIntensity: 0.72,  sunColor: '#fff2c8', sunIntensity: 0.52/*旧 1/0.85*/, fogNear: 9, fogFar: 22 }, // パン屋: 麦わら黄→暖茶、麦畑風の地面
  9:  { skyTop: '#8a7ab8', skyHorizon: '#3a2a5e', groundInner: '#9a8ab8', groundOuter: '#4a3a6e', hemiSky: '#d8ccf2', hemiGround: '#4a3a66', hemiIntensity: 0.74, sunColor: '#ffe8c8', sunIntensity: 0.5, fogNear: 9, fogFar: 22 }, // カニロードの城: 紫紺の空と石畳風の地面(既定の灰色に落とさない)
  10: { skyTop: '#c7f2df', skyHorizon: '#397d72', groundInner: '#d9ead0', groundOuter: '#436d65', hemiSky: '#e2fff0', hemiGround: '#47776b', hemiIntensity: 0.76, sunColor: '#fff1b8', sunIntensity: 0.5, fogNear: 9, fogFar: 22 }, // 証の祭壇: 青磁色の空と翡翠の床
  // 2026/12/05 底上げ: 指標が 0.04 と全ステージ中最暗で、フィールド側(合計1.38に引き上げ済み)と
  // 落差が大きすぎた。漆黒の空と groundOpacity 0.15(闇の地面)は深淵の個性として残し、
  // 地面色を明るい紫へ・光を合計 0.78→1.04 へ引き上げて指標 0.14 まで戻した(それでも最暗級)。
  // 2026/12/07 修正: それでも実機でボス(おにぎりロード)がほぼシルエットでしか見えなかった。
  // 原因は強さよりも光の色自体がほぼ黒(hemiSky #2a1848 等)で、実効の光量が他ステージの
  // 1/10ほどしかなかったこと。空・地面・不透明度は深淵の個性として変えず、光の色と強さだけを
  // 持ち上げて「暗い中でボスの姿が分かる」明るさにする(ステージ5の紫よりは暗いまま)。
  // あわせて霧の開始距離も遠ざける: 既定の霧(6〜14)はカメラから約9〜10離れる
  // 待機/行動カメラでボスを約4割も霧色(ほぼ黒)へ寄せてしまい、光を上げても
  // シルエットに戻っていた。霧は遠景の演出として残し、ボスまでの距離では効かせない。
  11: { skyTop: '#120a1a', skyHorizon: '#2a1040', groundInner: '#341a4d', groundOuter: '#0d0616', hemiSky: '#8a6fc0', hemiGround: '#3d2560', hemiIntensity: 0.72, sunColor: '#c4a6e8', sunIntensity: 0.5/*旧 0.62/0.42・色もほぼ黒だった*/, groundOpacity: 0.15, fogNear: 11, fogFar: 30 }, // 深淵: 漆黒→深紫、闇(ほぼ透明)の地面
  // 2026/12/05 底上げ: 指標 0.23 はステージ11に次ぐ暗さで、フィールド側(合計1.38)と落差が
  // 大きかった。苔地面を一段明るい緑へ・光を合計 1.13→1.22 へ寄せて指標 0.33 にした。
  // 不気味さは空の暗さと浮遊光点(spawnBattleBgWisps)で担保する。
  12: { skyTop: '#2c5238', skyHorizon: '#14261a', groundInner: '#3f6b46', groundOuter: '#1c3324', hemiSky: '#7fae8a', hemiGround: '#2a4a34', hemiIntensity: 0.78, sunColor: '#a8d8b0', sunIntensity: 0.52, fogNear: 9, fogFar: 22 }, // 不気味な森: 暗緑の森、苔地面。2026/12/14 実効光量が全ステージ最低(0.54)で敵が沈んでいたため、光の色と強さを持ち上げ霧を遠ざけた(不気味さは空の暗さと浮遊光点で担保)
  13: { skyTop: '#e8925a', skyHorizon: '#8a4a5e', groundInner: '#d8a06a', groundOuter: '#7a4258', hemiSky: '#f5c898', hemiGround: '#8a5a6a', hemiIntensity: 0.78,  sunColor: '#ffcf9e', sunIntensity: 0.54, fogNear: 9, fogFar: 22 }, // 桜餅: 夕焼け橙→紫、記憶の砂地。2026/12/14 夕方の地平線・外周地面が暗く岩と敵が沈んでいたため持ち上げ、霧を遠ざけた
  // 2026/12/05 追加: ここから下は従来テーマ表に無く、灰色の既定テーマ(STAGE_SKY_THEME_DEFAULT)に
  // 落ちていたステージ。フィールド側のテーマ色(maze-stage14-16.ts の LATE_STAGE_THEMES 等)に
  // そろえて専用テーマを持たせた。いずれも指標(地面の明るさ×光の合計)は上限1.15以内。
  14: { skyTop: '#bfe0f2', skyHorizon: '#5f8ab0', groundInner: '#d6e8f4', groundOuter: '#8fb2cc', hemiSky: '#e8f4ff', hemiGround: '#7a9cc0', hemiIntensity: 0.76, sunColor: '#ffffff', sunIntensity: 0.48, fogNear: 9, fogFar: 22 }, // こおりの宮殿: 淡氷色→青灰、雪氷の地面(指標1.11)
  15: { skyTop: '#f2c98a', skyHorizon: '#c07f3e', groundInner: '#e3c58e', groundOuter: '#a87a3e', hemiSky: '#ffedc8', hemiGround: '#a87a3e', hemiIntensity: 0.78, sunColor: '#ffe9bb', sunIntensity: 0.5, fogNear: 9, fogFar: 22 }, // かわいた砂の道: 乾いた黄→橙茶、砂漠の地面
  16: { skyTop: '#c96a3e', skyHorizon: '#7a3420', groundInner: '#a85a34', groundOuter: '#5f2c1a', hemiSky: '#ffb08a', hemiGround: '#7a3a22', hemiIntensity: 0.78, sunColor: '#ff9a5a', sunIntensity: 0.56, fogNear: 9, fogFar: 22 }, // あめ細工の回廊: 夕方の赤茶→暖色、灼けた谷の地面。2026/12/14 実機で「背景が夕方で暗くて龍が見えない」ため、夕方の色味は残して空・地面・光を持ち上げ、霧は龍までの距離で効かせない
  17: { skyTop: '#1d3d28', skyHorizon: '#3f6b48', groundInner: '#3f6b52', groundOuter: '#1d3d28', hemiSky: '#9fd8a8', hemiGround: '#24402c', hemiIntensity: 0.74, sunColor: '#a8e6b0', sunIntensity: 0.5, fogNear: 9, fogFar: 22 }, // 最終決戦の間: 暗緑→菌の緑、カビに覆われた決戦の地面。2026/12/14 光が弱く敵が沈んでいたため持ち上げ、霧を遠ざけた(重さは空の暗さで担保)
  101: { skyTop: '#7fa8a0', skyHorizon: '#2a4a42', groundInner: '#6b5a3a', groundOuter: '#3a2f1e', hemiSky: '#cfe8dd', hemiGround: '#3a4a3a', hemiIntensity: 0.74, sunColor: '#ffe8c0', sunIntensity: 0.5, fogNear: 9, fogFar: 22 }, // 難破船: 海霧の緑→深緑、木の甲板風の地面
  102: { skyTop: '#5a6470', skyHorizon: '#2a2e34', groundInner: '#4a5058', groundOuter: '#26292e', hemiSky: '#cfd8e2', hemiGround: '#2a2e34', hemiIntensity: 0.72, sunColor: '#ffe2ae', sunIntensity: 0.46, fogNear: 9, fogFar: 22 }, // 忘れられた倉庫: 灰青→暗灰、倉庫のコンクリ風の地面(光だけ暖色で電灯の感じを出す)
  103: { skyTop: '#ffd9a0', skyHorizon: '#e08a4a', groundInner: '#f0c47a', groundOuter: '#b8693d', hemiSky: '#fff0d0', hemiGround: '#b8693d', hemiIntensity: 0.78, sunColor: '#fff2c8', sunIntensity: 0.5, fogNear: 9, fogFar: 22 }, // おかし工房の市場: 甘い黄→焼き色、市場の石畳風の地面
  104: { skyTop: '#0a1830', skyHorizon: '#2a4a7a', groundInner: '#2c4a6e', groundOuter: '#101f38', hemiSky: '#a8c8ee', hemiGround: '#14263f', hemiIntensity: 0.7, sunColor: '#bfe0ff', sunIntensity: 0.5, fogNear: 9, fogFar: 22 }, // 星くず宇宙ステーション: 濃紺→鋼青、ステーションの床風の地面
  // 2026/12/14 夜間点検: 105だけ専用テーマが無く灰色の既定に落ちていた。魚介のステージ6寄りの青緑にする。
  105: { skyTop: '#8fd0dc', skyHorizon: '#14506e', groundInner: '#bfe0d2', groundOuter: '#1e5a72', hemiSky: '#d8f4f6', hemiGround: '#1a4a5e', hemiIntensity: 0.74, sunColor: '#e8fbff', sunIntensity: 0.51, fogNear: 9, fogFar: 24 }, // 魚のうらみ: 水色→深い海の青、海砂風の地面
  // 2026/12/06 追加: 海上の敵船との戦闘 (船の甲板の上)。青い海と空、木の甲板風の地面。
  901: { skyTop: '#7ec8ee', skyHorizon: '#cfeef8', groundInner: '#a9713c', groundOuter: '#5a3a20', hemiSky: '#e8f6ff', hemiGround: '#2a6a8a', hemiIntensity: 0.76, sunColor: '#ffffff', sunIntensity: 0.5, fogNear: 9, fogFar: 22 },
  // 2026/12/16 追加: 裏ボス龍の戦闘だけのマグマ背景(916)。ステージ16通常戦闘(16)は変えない。
  // 地平線は龍の黒い体がシルエットで読める明るさの橙にし、地面は黒い岩盤寄りにする。
  // 光は暖色で味方も沈まない強さにし、霧は龍までの距離で効かせない。
  916: { skyTop: '#5e2414', skyHorizon: '#c65a24', groundInner: '#6e3a22', groundOuter: '#33201a', hemiSky: '#ffd2ae', hemiGround: '#662a16', hemiIntensity: 0.82, sunColor: '#ffb37a', sunIntensity: 0.56, fogNear: 9, fogFar: 24 }, // 龍のマグマ: 煙る赤茶の空→橙の地平線、黒い岩盤の地面
};
const STAGE_SKY_THEME_DEFAULT: StageSkyTheme = {
  skyTop: '#bcd4e8', skyHorizon: '#5f6870', groundInner: '#e8ecef', groundOuter: '#5f6870',
  hemiSky: '#ffffff', hemiGround: '#ffd9ec', hemiIntensity: 0.73, sunColor: '#ffffff', sunIntensity: 0.51/*旧 1/0.8*/, fogNear: 9, fogFar: 22,
}; // 2026/12/24 修正: 既定テーマだけ霧が旧設定(6〜14)で、表に無いステージではボスが地平線色へ半分寄って沈んでいた。全テーマと同じ9〜22にそろえる

function getStageSkyTheme(stageNo: number): StageSkyTheme {
  return STAGE_SKY_THEMES[stageNo] || STAGE_SKY_THEME_DEFAULT;
}

const STAGE_SKY_LANDMARK_COLORS: Record<number, number> = {
  1: 0xffe8f2, 2: 0xffd995, 3: 0xffef9a, 4: 0xffa180,
  5: 0xe4d5ff, 6: 0xbdeeff, 7: 0xffb06b, 8: 0xffe7a0,
  10: 0xe6ffe9, 11: 0xb693e6, 12: 0xd3ffb4, 13: 0xffc0a6,
  // 2026/12/05 追加: 専用テーマを持たせたステージの光輪色(各ステージの glow 色に合わせた)
  14: 0xcfeaff, 15: 0xffd9a0, 16: 0xff8a5a, 17: 0x9fe89a,
  101: 0xa8ecd8, 102: 0xffc86a, 103: 0xffe09b, 104: 0x8fd9ff, 105: 0xbdeeff,
  901: 0xfff2b8, // 海上戦闘: 太陽の光輪
  916: 0xffa04a, // 龍のマグマ: 溶岩の光輪
};

/** ステージの空に遠景の光輪を置き、空のグラデーションに視線の目印を加える。 */
function buildBattleSkyLandmark(stageNo: number): any {
  const group = new THREE.Group();
  const accent = STAGE_SKY_LANDMARK_COLORS[stageNo] ?? 0xffffff;
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(1.15, 48),
    new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: stageNo === 11 ? 0.22 : 0.72, depthWrite: false, fog: false }) // 空の光輪は遠景の目印なので霧で消さない
  );
  disc.renderOrder = -18;
  group.add(disc);

  const ringCount = stageNo === 10 ? 3 : (stageNo === 5 || stageNo === 11 ? 2 : 1);
  for (let i = 0; i < ringCount; i++) {
    const inner = 1.32 + i * 0.2;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(inner, inner + 0.035, 64),
      new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.58 / (i + 1), side: THREE.DoubleSide, depthWrite: false, fog: false })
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
  if (!ctx || typeof ctx.createRadialGradient !== 'function') return null;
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
  // 2026/12/16 追加(龍のマグマ916): 黒い岩盤に赤いマグマのひび割れを描く。
  // 味方・龍の足元が真っ赤に染まらないよう、ひびは細くまばらにする。
  if (stageNo === 916) {
    const cracks: { x: number; y: number }[][] = [];
    for (let i = 0; i < 18; i++) {
      let x = Math.random() * 256, y = Math.random() * 256;
      let ang = Math.random() * Math.PI * 2;
      const pts = [{ x, y }];
      const segs = 3 + Math.floor(Math.random() * 4);
      for (let s = 0; s < segs; s++) {
        ang += (Math.random() - 0.5) * 1.1;
        x += Math.cos(ang) * (14 + Math.random() * 24);
        y += Math.sin(ang) * (14 + Math.random() * 24);
        pts.push({ x, y });
      }
      cracks.push(pts);
    }
    const strokeCracks = (style: string, width: number) => {
      ctx.strokeStyle = style;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      cracks.forEach((pts) => {
        ctx.beginPath();
        pts.forEach((p, i) => { if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); });
        ctx.stroke();
      });
    };
    strokeCracks('rgba(156,36,6,0.65)', 3);
    strokeCracks('#e64e0a', 1.6);
    strokeCracks('#ffb02e', 0.8);
  }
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
  if (!ctx || typeof ctx.createRadialGradient !== 'function') return;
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
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }); // 浮遊光点は霧で沈ませない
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
// 2026/12/08: ステージ9の大広間イラストは出どころ不明のため削除した。
// ステージ9の戦闘背景は通常の3D背景で表示する。
const STAGE_BG_IMAGES: Record<number, string> = {};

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
  if (!ctx || typeof ctx.createRadialGradient !== 'function') return null;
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
    console.warn('[battle-bg] 背景イラストの読み込みに失敗しました：', url, err);
  });
}

// ============================================================
// 戦闘背景のキャッシュ (2026/12/03 追加)
// 通常戦闘の背景(スカイドーム・地面テクスチャ・地平線・遠景・中景アリーナ)は
// ステージ番号だけで決まる(飾りの配置はシード付き乱数で決め打ち)。それなのに
// 従来は戦闘のたびに全部を破棄して作り直していた(スカイドーム生成+地面テクスチャの
// Canvas描画などで、実測でも数ms〜十数msの同期処理になっていた)。
// 同じステージの戦闘では前回の背景を使い回し、エンカウント直後の処理を軽くする。
// キャッシュは1ステージ分だけ持ち、ステージが変わる・背景画像や島プレビューなど
// 別経路が来たら破棄する(メモリは最小限に保つ)。
// ============================================================
interface BattleBgCacheEntry {
  stage: number;
  group: any;
  sky: any;
  horizon: any;
  wisps: any[];
  floorTex: any;
}
let battleBgCache: BattleBgCacheEntry | null = null;

function disposeBattleBgCache(): void {
  if (!battleBgCache) return;
  const entry = battleBgCache;
  battleBgCache = null;
  // 画面に付いているグループと床テクスチャは、呼び出し側の通常処理が破棄するので触らない
  if (entry.group && entry.group !== battleBgGroup) disposeModel(entry.group);
  if (entry.floorTex && entry.floorTex !== battleFloor.material.map) entry.floorTex.dispose();
}

/**
 * 海上戦闘の背景 (2026/12/06 追加): 甲板の周りに広がる海と、遠くの敵船の影。
 * 甲板 (地面テクスチャ) の外側に水面の円盤を敷き、敵船のシルエットと
 * 白波の輪を遠景に置く。影は落とさない。
 */
function buildSeaBattleBackdrop(): any {
  const group = new THREE.Group();
  const water = new THREE.Mesh(
    new THREE.CircleGeometry(34, 36),
    new THREE.MeshStandardMaterial({ color: 0x2a86c4, flatShading: true, roughness: 0.85 })
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = -0.06;
  group.add(water);
  // 白波の輪 (水面の動きの目印)
  for (let i = 0; i < 5; i++) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.8, 1.05, 20),
      new THREE.MeshBasicMaterial({ color: 0xd8f4ff, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    const a = -0.9 + i * 0.45;
    const d = 8.5 + (i % 3) * 2.2;
    ring.position.set(Math.sin(a) * d, 0.0, -1.5 - Math.cos(a) * d);
    ring.scale.setScalar(1.6 + (i % 3) * 0.5);
    group.add(ring);
  }
  // 遠くの敵船のシルエット (船体・マスト・帆)
  const shipMat = new THREE.MeshStandardMaterial({ color: 0x3a3f4a, flatShading: true, roughness: 1 });
  const ship = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.7, 1.1), shipMat);
  hull.position.y = 0.35;
  ship.add(hull);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 3.2, 6), shipMat);
  mast.position.y = 2.2;
  ship.add(mast);
  const sail = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.2), new THREE.MeshStandardMaterial({ color: 0x454b57, flatShading: true, roughness: 1, side: THREE.DoubleSide }));
  sail.position.y = 2.3;
  ship.add(sail);
  ship.position.set(-6.5, 0, -11.5);
  ship.rotation.y = 0.5;
  group.add(ship);
  group.traverse((o: any) => { o.castShadow = false; o.receiveShadow = false; });
  return group;
}

/**
 * 龍のマグマ戦闘背景 (2026/12/16 追加): 黒い岩壁・マグマだまり・
 * 岩を伝う流れ・火の粉。発光素材だけで表現し点光源は増やさない。
 * 龍の真後ろ中央は空けて、黒と赤の体が背景の赤に同化しないようにする。
 */
function buildDragonMagmaBattleBackdrop(): any {
  const group = new THREE.Group();
  group.name = 'dragon-magma-battle-backdrop';
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x3a2a24, flatShading: true, roughness: 1 });
  const rockDarkMat = new THREE.MeshStandardMaterial({ color: 0x2a1d17, flatShading: true, roughness: 1 });
  // 奥の岩壁: 中央を空けて左右に大きな岩の柱を立てる
  const spires: [number, number, number, number][] = [
    [-7.5, -10.5, 1.5, 5.2], [-5.2, -11.5, 1.2, 4.0], [-3.4, -12.5, 1.0, 3.0],
    [3.4, -12.5, 1.0, 3.2], [5.2, -11.5, 1.2, 4.2], [7.5, -10.5, 1.5, 5.0],
    [-9.5, -7.5, 1.3, 4.2], [9.5, -7.5, 1.3, 4.4],
  ];
  spires.forEach(([x, z, r, h], i) => {
    const spire = new THREE.Mesh(new THREE.ConeGeometry(r, h, 6), i % 2 === 0 ? rockMat : rockDarkMat);
    spire.name = 'dragon-magma-battle-rock';
    spire.position.set(x, h / 2 - 0.1, z);
    spire.rotation.y = i * 0.7;
    group.add(spire);
  });
  // マグマだまり: 敵・味方の列の左右と奥に置く(足元中央は空ける)
  const poolMats = [0x9c2406, 0xf05a0c, 0xffa02a].map((hex) => new THREE.MeshBasicMaterial({ color: hex }));
  const pools: [number, number, number][] = [
    [-5.6, -5.2, 1.5], [5.8, -5.6, 1.35], [-6.8, -1.8, 1.1],
    [7.0, -1.4, 1.0], [-4.2, -8.6, 1.25], [4.4, -8.8, 1.15],
  ];
  pools.forEach(([x, z, r]) => {
    [1, 0.58, 0.24].forEach((s, layer) => {
      const pool = new THREE.Mesh(new THREE.CircleGeometry(r * s, 24), poolMats[layer]);
      pool.name = layer === 0 ? 'dragon-magma-battle-pool' : 'dragon-magma-battle-pool-core';
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(x + layer * 0.22, 0.045 + layer * 0.008, z + layer * 0.1);
      pool.scale.set(1 - layer * 0.12, 0.72 * (1 + layer * 0.1), 1);
      group.add(pool);
    });
  });
  // 岩を伝うマグマの流れ(奥の左右。中央は空ける)
  const fallMat = new THREE.MeshBasicMaterial({ color: 0xff6a12, transparent: true, opacity: 0.92 });
  const fallCoreMat = new THREE.MeshBasicMaterial({ color: 0xffb02e, transparent: true, opacity: 0.95 });
  ([[-6.4, -10.2], [-4.4, -11.2], [4.4, -11.2], [6.4, -10.2]] as [number, number][]).forEach(([x, z]) => {
    const fall = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 3.4), fallMat);
    fall.name = 'dragon-magma-battle-fall';
    fall.position.set(x, 1.7, z);
    group.add(fall);
    const core = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 3.4), fallCoreMat);
    core.position.set(x, 1.7, z + 0.02);
    group.add(core);
  });
  // 火の粉(Points1つ、点光源なし)
  const emberCount = 90;
  const emberPos = new Float32Array(emberCount * 3);
  const random = createBattleBackgroundRandom(916);
  for (let i = 0; i < emberCount; i++) {
    emberPos[i * 3] = (random() - 0.5) * 15;
    emberPos[i * 3 + 1] = 0.3 + random() * 3.2;
    emberPos[i * 3 + 2] = -1 - random() * 9;
  }
  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
  const embers = new THREE.Points(emberGeo, new THREE.PointsMaterial({
    color: 0xffa03a, size: 0.08, transparent: true, opacity: 0.8, depthWrite: false,
  }));
  embers.name = 'dragon-magma-battle-embers';
  group.add(embers);
  group.traverse((o: any) => { o.castShadow = false; o.receiveShadow = false; });
  return group;
}
(window as any).buildDragonMagmaBattleBackdrop = buildDragonMagmaBattleBackdrop;

function updateBattleBackground(): void {
  // 2026/12/06 追加: 海上の敵船との戦闘は専用の海の背景 (901) を使う。
  // 2026/12/16 追加: 裏ボス龍との戦闘は専用のマグマ背景 (916) を使う。
  // currentStageNo 自体は代表ステージ (レベル・捕獲・BGMの帯) のまま変えない。
  const isDragonMagmaBattle = (window as any).dragonBossActive === true && currentStageNo === 16;
  const currentStage: number = (window as any).__seaBattleBg ? 901 : isDragonMagmaBattle ? 916 : (currentStageNo || 1);
  const bgImageUrl = STAGE_BG_IMAGES[currentStage];
  const islandOverlayForBg = document.getElementById('island-overlay');
  const islandVisibleForBg = islandOverlayForBg ? islandOverlayForBg.style.display !== 'none' : false;
  const roomBattleActiveForBg = (window as any).isRoomBattlePresentationActive === true;
  // 通常の戦闘経路(背景画像なし)かどうか。キャッシュの対象はこの経路だけ
  const isBattlePath = !bgImageUrl && !!((battleState || roomBattleActiveForBg) && (!islandVisibleForBg || roomBattleActiveForBg));

  // --- キャッシュヒット: 同じステージの背景を使い回し、作り直しをしない ---
  if (isBattlePath && battleBgCache && battleBgCache.stage === currentStage) {
    if (battleBgGroup !== battleBgCache.group) {
      if (battleBgGroup) {
        battleScene.remove(battleBgGroup);
        disposeModel(battleBgGroup);
      }
      if (battleFloor.material.map && battleFloor.material.map !== battleBgCache.floorTex) {
        battleFloor.material.map.dispose();
      }
      battleBgGroup = battleBgCache.group;
      battleScene.add(battleBgGroup);
      (window as any).battleBgGroup = battleBgGroup; // 戦闘カメラの遮蔽判定用
    }
    battleBgImageToken++; // 進行中の背景画像読み込みがあれば無効化しておく
    battleBgImagePlane = null;
    battleBgHazePlane  = null;
    battleSkySphere    = battleBgCache.sky;
    battleHorizonLine  = battleBgCache.horizon;
    battleBgWisps      = battleBgCache.wisps;
    // 床・空・霧・照明の設定だけは毎回そろえる(安い処理で、テーマ変更にも追従できる)
    const cacheTheme = getStageSkyTheme(currentStage);
    const cacheHorizon = new THREE.Color(cacheTheme.skyHorizon);
    battleScene.background = cacheHorizon;
    battleScene.fog = new THREE.Fog(cacheHorizon.getHex(), cacheTheme.fogNear ?? 9, cacheTheme.fogFar ?? 22);
    battleFloor.material.map = battleBgCache.floorTex;
    battleFloor.material.color.setHex(0xffffff);
    battleFloor.material.opacity = typeof cacheTheme.groundOpacity === 'number' ? cacheTheme.groundOpacity : 0.9;
    battleFloor.material.needsUpdate = true;
    updateBattleStageLighting(currentStage);
    (window as any).battleBgGroup = battleBgGroup; // 戦闘カメラの遮蔽判定用
    return;
  }

  // キャッシュが今回の表示と合わない場合は破棄する
  // (画面に付いているグループ・床テクスチャは、この後の通常処理で破棄される)
  if (battleBgCache) {
    if (battleBgGroup !== battleBgCache.group) disposeBattleBgCache();
    else battleBgCache = null;
  }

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
  (window as any).battleBgGroup = battleBgGroup; // 戦闘カメラの遮蔽判定用
  battleBgImagePlane = null;
  battleBgHazePlane  = null;
  // 2026/09/10 追加: スカイドーム・地平線ヘイズ・浮遊光点もbattleBgGroupと一緒に作り直す
  battleSkySphere    = null;
  battleHorizonLine   = null;
  battleBgWisps       = [];

  if (bgImageUrl) {
    battleScene.background = new THREE.Color(0x000000);
    battleFloor.material.map = null; // 描いた背景画像ステージではスカイドーム用の地面テクスチャを使わない
    battleFloor.material.color.setHex(0xffffff);
    battleFloor.material.opacity = 0.28;
    battleFloor.material.needsUpdate = true;
    resetBattleStageLightingToDefault();
    applyBattleBgImage(currentStage, bgImageUrl);
    populateBattleBgDecorations(currentStage);
    populateBattleArenaExtras(currentStage);
    return;
  }
  battleBgImageToken++;

  const stageColors = window.STAGE_THEME_COLORS;
  const defaultColors = window.STAGE_THEME_DEFAULT;
  const [themeC1] = (typeof stageColors !== 'undefined' && stageColors[currentStage])
    || (typeof defaultColors !== 'undefined' ? defaultColors : ['#9aa3ad', '#5f6870']);
  if ((battleState || roomBattleActiveForBg) && (!islandVisibleForBg || roomBattleActiveForBg)) {
    // 通常のバトル背景: グラデーション空(スカイドーム)+地面テクスチャ+地平線ヘイズ+ステージ別ライト
    const theme = getStageSkyTheme(currentStage);
    const horizon = new THREE.Color(theme.skyHorizon);
    battleScene.background = horizon; // スカイドームの外側が万一見えた場合の保険用フォールバック色
    battleScene.fog = new THREE.Fog(horizon.getHex(), theme.fogNear ?? 9, theme.fogFar ?? 22);

    battleFloor.material.map = buildBattleGroundTexture(currentStage);
    battleFloor.material.color.setHex(0xffffff);
    battleFloor.material.opacity = typeof theme.groundOpacity === 'number' ? theme.groundOpacity : 0.9;
    battleFloor.material.needsUpdate = true;

    battleSkySphere = buildBattleSkySphere(currentStage);
    battleBgGroup.add(battleSkySphere);
    battleBgGroup.add(buildBattleSkyLandmark(currentStage));
    if (currentStage === 10) battleBgGroup.add(buildBattleAltarBackdrop());
    if (currentStage === 901) battleBgGroup.add(buildSeaBattleBackdrop());
    if (currentStage === 916) battleBgGroup.add(buildDragonMagmaBattleBackdrop());

    battleHorizonLine = buildBattleHorizonLine(currentStage);
    if (battleHorizonLine) battleBgGroup.add(battleHorizonLine);

    updateBattleStageLighting(currentStage);

    if (currentStage === 12) spawnBattleBgWisps(); // 不気味な森だけ浮遊光点を追加
  } else {
    // 島のオーバーレイがまだ見えている状態(バトル画面をちらっと見せるプレビュー的な場面)は
    // 従来通りの明るい単色背景のままにする(スカイドーム等は不要)。
    const sky = new THREE.Color(themeC1).lerp(new THREE.Color(0x8fd0e8), 0.5);
    battleScene.background = sky;
    battleScene.fog = new THREE.Fog(sky.getHex(), 9, 22); // プレビュー経路も通常戦闘と同じ霧距離
    battleFloor.material.map = null;
    battleFloor.material.color.setHex(0xffffff);
    battleFloor.material.opacity = 0.35;
    battleFloor.material.needsUpdate = true;
    resetBattleStageLightingToDefault();
  }
  populateBattleBgDecorations(currentStage);
  populateBattleArenaExtras(currentStage);
  // 通常戦闘の背景は、同じステージの次の戦闘で使い回せるようキャッシュしておく
  if (isBattlePath && battleBgGroup) {
    battleBgCache = {
      stage: currentStage,
      group: battleBgGroup,
      sky: battleSkySphere,
      horizon: battleHorizonLine,
      wisps: battleBgWisps,
      floorTex: battleFloor.material.map,
    };
  }
}
updateBattleBackground();

/* ---------------------------------------------------------
   バトルキャンバスのリサイズ
--------------------------------------------------------- */
/** 戦闘カメラの基準FOV(横画面ではこの値のまま。縦画面の補正は gfxPortraitFov) */
const BATTLE_CAMERA_BASE_FOV = 42;
/** 直近に resize で設定した基準FOV。演出(カット割り)が画角を握っている間は差し替えないための目印 */
let battleBaseFovApplied = BATTLE_CAMERA_BASE_FOV;
function resizeBattleCanvas(): void {
  if (!battleCanvas) return;
  const w = battleCanvas.clientWidth  || 460;
  const h = battleCanvas.clientHeight || 210;
  battleRenderer.setSize(w, h, false);
  battleComposer.setSize(w, h);
  battleCamera.aspect = w / h;
  // 2026/12/05 追加(実機報告): 縦画面ではFOV42固定だと水平視野が約21°しかなく、
  // 端の敵(x=±1.9)が画面端で半分ほど切れていた。縦画面だけFOVを広げる。
  // ただし現在の画角が「直近の基準FOV」と一致するときだけ差し替える。
  // カット割り等の演出が画角を変えている最中にリサイズが来ても、演出の画角は壊さない。
  // 2026/12/15 修正(夜間バグ探し第3周): 演出終了時に「新しい基準へ戻る」と
  // 書いてあったが、戻り先(cine.baseFov)はカット開始時の古い基準のままで、
  // カット中にアスペクトが1を跨ぐと古い画角へ戻っていた。新しい基準を
  // カメラ側へ伝えて戻り先を差し替える(余韻中・パンチ中も同様)。
  const nextBaseFov = (typeof window.getPortraitFov === 'function')
    ? window.getPortraitFov(BATTLE_CAMERA_BASE_FOV, battleCamera.aspect)
    : BATTLE_CAMERA_BASE_FOV;
  if (Math.abs(battleCamera.fov - battleBaseFovApplied) < 0.01) {
    battleCamera.fov = nextBaseFov;
  }
  if (typeof (window as any).cineNoteBaseFov === 'function') {
    (window as any).cineNoteBaseFov(nextBaseFov, battleBaseFovApplied);
  }
  battleBaseFovApplied = nextBaseFov;
  battleCamera.updateProjectionMatrix();
  refreshBattleBgImagePlaneSize();
  // 2026/12/15 修正(夜間バグ探し第2周): リサイズで画面比が変わっても
  // 待機・行動カメラの引きが古いaspectのままだった。戦闘中は再計算する。
  try {
    if ((window as any).isRoomBattlePresentationActive) {
      const ownCount = Array.isArray(allyModels) ? allyModels.length : 1;
      const otherCount = Array.isArray(enemyBattleModels) ? enemyBattleModels.length : 1;
      if (typeof window.updateRoomBattleCamera === 'function') window.updateRoomBattleCamera(ownCount, otherCount);
      if (typeof window.updateActionCameraForEnemyScale === 'function') window.updateActionCameraForEnemyScale(0, ownCount);
    } else if (battleState && Array.isArray(battleState.enemies) && battleState.enemies.length > 0
      && typeof window.computeSizePullbackFromEnemyBounds === 'function'
      && typeof window.updateIdleCameraForEnemyCount === 'function') {
      const sizePullback = window.computeSizePullbackFromEnemyBounds();
      const fightersNow: any[] = (typeof window.getAllFighters === 'function') ? window.getAllFighters() : [];
      window.updateIdleCameraForEnemyCount(battleState.enemies.length, fightersNow.length || 1, sizePullback);
      if (typeof window.updateActionCameraForEnemyScale === 'function') window.updateActionCameraForEnemyScale(sizePullback);
    }
  } catch (err) { /* カメラ再計算の失敗でリサイズ自体を止めない */ }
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

/**
 * 2026/12/07 仕様変更: 通常コマンドの対象は「コマンドを選んだ時点で
 * ロックしていた敵」に固定する。選択の瞬間にこの関数で対象の実体を控え、
 * 実行時は resolveCommandTarget() で解決する。
 * 味方ごとに控えるので、ロックを変えてから次の味方を選べば対象が分かれる。
 */
function snapshotCommandTarget(): BattleEnemy | null {
  return currentEnemy();
}

/**
 * 控えておいた対象を解決する。対象が生きていればその敵を返し、
 * 実行前に倒れていたら空振りにせず現在の対象（次の生存敵）へ流れる。
 * 控えが無い（旧経路）ときは従来どおり実行時点の対象を返す。
 */
function resolveCommandTarget(snapshot: BattleEnemy | null | undefined): BattleEnemy | null {
  if (!battleState || !battleState.enemies) return null;
  if (snapshot && snapshot.hp > 0 && battleState.enemies.indexOf(snapshot) !== -1) return snapshot;
  const cur = currentEnemy();
  if (cur && cur.hp > 0) return cur;
  return battleState.enemies.find((en: BattleEnemy) => en.hp > 0) || cur || null;
}

/** 敵1体に対応する3Dモデルを返す */
function enemyMeshFor(e: BattleEnemy): BattleObject3DLike | null {
  if (!battleState) return null;
  const idx = battleState.enemies.indexOf(e);
  return idx !== -1 ? enemyBattleModels[idx] ?? null : null;
}

/* ---------------------------------------------------------
   2026/12/02 追加(F): 状態異常の頭上アイコン。
   状態があるキャラの3Dモデルの頭上に、絵文字のフローティングスプライトを1つだけ出す。
   スプライトはモデルのグループの子として付け、モデルと一緒に動く(毎フレーム追従はしない)。
   テクスチャはキャンバスに絵文字を描いて作り、絵文字ごとに1枚だけ作って使い回す。
   新しい画像ファイルは作らない。
--------------------------------------------------------- */

/** 頭上に出す状態を1つだけ選ぶ。優先順位: どく/やけど > 足止め/ねむけ > 攻撃力↓ > 防御力↓ > SPD↓ > その他 */
function getStatusOverheadEmoji(entity: any): string | null {
  if (!entity) return null;
  if ((entity.dotTurns || 0) > 0) return (entity.dotLabel === 'やけど') ? '🔥' : '☠️';
  if (entity.bound) return '💤';
  // 2026/12/04 修正(全面点検): 気絶も行動を封じる状態なので頭上に出す(バッジ側とあわせて追加)
  if ((entity.stunTurns || 0) > 0) return '💫';
  // loop30: ボス大技のため・腐敗・龍の覚醒・味方のため中はバッジだけ/無表示で
  // 頭上に出なかった(予告として一番見たい状態)。
  if (entity.ultimateCharged) return '⚠️';
  if (entity.coconutTaken) return '🥥';
  if (entity.rotting) return '🍂';
  if (entity.dragonAwakened) return '🐉';
  if (entity.chargingSkill) return '💥';
  // 2026/12/03 追加(da): こんらん・おこり・にらみの頭上アイコン(行動に直結するので優先的に出す)。
  if ((entity.confuseTurns || 0) > 0) return '🌀';
  if ((entity.glareTurns || 0) > 0) return '👁️';
  if ((entity.angerTurns || 0) > 0) return '💢';
  // 2026/12/16 修正(モーション点検loop15): 能力変化の優先順位は
  // バッジ定義(battle-ui.ts getStatusBadgesHtml)の並び
  // (攻↓→攻↑→防→速)に合わせ、防御ダウンは防御アップの盾ではなく
  // 下向き(🔻)で出す。
  if ((entity.atkDebuffTurns || 0) > 0) return '🔻';
  if ((entity.atkBuffTurns || 0) > 0) return '🔺';
  if ((entity.defBuffTurns || 0) > 0 && (entity.defBuffMult ?? 1) > 1) return '🔻';
  if ((entity.defBuffTurns || 0) > 0) return '🛡️';
  if ((entity.spdBuffTurns || 0) > 0 && (entity.spdBuffMult ?? 1) < 1) return '💨';
  if ((entity.spdBuffTurns || 0) > 0) return '⚡';
  if ((entity.critBuffTurns || 0) > 0) return '✨';
  if ((entity.tauntTurns || 0) > 0) return '😡';
  // 2026/12/25 修正(周AU): 反撃の構え・かばうも頭上に出す(バッジのアイコンとそろえる)
  if ((entity.counterStanceTurns || 0) > 0) return '↩️';
  if ((entity.coverTurns || 0) > 0) return '🛡️';
  // ぼうぎょ中は頭上アイコンでは出さない(目の前の盾マークで出す。updateDefendFrontShield を参照)。
  return null;
}


/* ---------------------------------------------------------
   2026/12/18 追加: 状態文法＋枠の形。
   体の姿勢が有利/不利と種類の軸を、頭上の枠の形が有利/不利/中立/両方/
   行動不能を、バッジが正確な名前と残りターンを担う。表示だけの変更で、
   数値・判定・報酬・解放条件・セーブ形式・攻撃時間・当たる瞬間は不変。
   丸い球状キャラにも手足は足さず、体全体の開閉・伸縮・傾きで示す。
--------------------------------------------------------- */
interface StatusGrammarState {
  polarity: 'buff' | 'debuff' | 'neutral' | 'both' | null;
  unable: boolean;
  lastTurn: boolean;
  danger: boolean;
  atk: number; def: number; spd: number; crit: number;
  ailment: string | null;
  tempo: number;
  key: string;
}

/** 状態の極性・軸・行動不能・残り1ターンを判定する(表示専用) */
function getStatusGrammarState(entity: any): StatusGrammarState {
  const st: StatusGrammarState = {
    polarity: null, unable: false, lastTurn: false, danger: false,
    atk: 0, def: 0, spd: 0, crit: 0, ailment: null, tempo: 1, key: '',
  };
  if (!entity || (entity.hp ?? 1) <= 0) return st;
  let buff = false; let debuff = false; let neutral = false;
  const turns: number[] = [];
  const note = (t: any) => { if (typeof t === 'number' && t > 0 && t <= 90) turns.push(t); };
  if ((entity.atkBuffTurns || 0) > 0) { buff = true; st.atk = 1; note(entity.atkBuffTurns); }
  if ((entity.atkDebuffTurns || 0) > 0) { debuff = true; st.atk = -1; note(entity.atkDebuffTurns); }
  if ((entity.defBuffTurns || 0) > 0) {
    // defBuffMult は受けるダメージ倍率。1未満=守りが固い(有利)、1超=弱い(不利)
    if ((entity.defBuffMult ?? 1) > 1) { debuff = true; st.def = -1; } else { buff = true; st.def = 1; }
    note(entity.defBuffTurns);
  }
  if ((entity.spdBuffTurns || 0) > 0) {
    if ((entity.spdBuffMult ?? 1) < 1) { debuff = true; st.spd = -1; } else { buff = true; st.spd = 1; }
    note(entity.spdBuffTurns);
  }
  if ((entity.critBuffTurns || 0) > 0) { buff = true; st.crit = 1; note(entity.critBuffTurns); }
  if (entity.dragonAwakened) { buff = true; st.atk = st.atk || 1; }
  if ((entity.tauntTurns || 0) > 0) { neutral = true; note(entity.tauntTurns); }
  // 2026/12/25 修正(周AU): 反撃の構え・かばうはバッジだけ出て姿勢文法・枠が
  // 無かった(挑発・ため中は出るのに構え系だけ無表示)。有利な構えとして
  // バフ側の開く枠・姿勢にそろえる(数値・持続ターンは不変)。
  if ((entity.counterStanceTurns || 0) > 0) { buff = true; note(entity.counterStanceTurns); }
  if ((entity.coverTurns || 0) > 0) { buff = true; note(entity.coverTurns); }
  // 状態異常は全身の振る舞いで分ける。おこりは攻撃力が上がっても指示できないため不利優先。
  if ((entity.dotTurns || 0) > 0) { debuff = true; st.ailment = entity.dotLabel === 'やけど' ? 'burn' : 'poison'; note(entity.dotTurns); }
  if ((entity.confuseTurns || 0) > 0) { debuff = true; st.ailment = st.ailment || 'confuse'; note(entity.confuseTurns); }
  if ((entity.angerTurns || 0) > 0) { debuff = true; st.ailment = st.ailment || 'anger'; st.atk = st.atk || 1; note(entity.angerTurns); }
  if ((entity.glareTurns || 0) > 0) { debuff = true; st.ailment = st.ailment || 'glare'; st.unable = true; note(entity.glareTurns); } // 周AU: 残り1ターンの半戻し判定にも入れる
  if (entity.bound) { debuff = true; st.ailment = st.ailment || 'bound'; st.unable = true; note(entity.boundTurns); }
  if ((entity.stunTurns || 0) > 0) { debuff = true; st.ailment = st.ailment || 'stun'; st.unable = true; note(entity.stunTurns); }
  if (entity.coconutTaken) { debuff = true; st.ailment = 'coconut'; st.unable = true; }
  else if (entity.rotting) { debuff = true; st.ailment = 'rot'; st.unable = true; }
  if (entity.ultimateCharged) { st.danger = true; }
  if (entity.chargingSkill) { buff = true; }
  st.polarity = (buff && debuff) ? 'both' : buff ? 'buff' : debuff ? 'debuff' : neutral ? 'neutral' : null;
  st.lastTurn = turns.length > 0 && Math.min.apply(null, turns) <= 1;
  st.tempo = st.unable ? 0.25 : st.spd > 0 ? 1.45 : st.spd < 0 ? 0.62 : st.ailment === 'anger' ? 1.5 : 1;
  st.key = [st.polarity || '', st.unable ? 'u' : '', st.lastTurn ? 'l' : '', st.danger ? 'd' : '',
    st.atk, st.def, st.spd, st.crit, st.ailment || ''].join('|');
  return st;
}

/**
 * 状態文法の姿勢オフセット(純粋関数)。
 * 有利=開く・伸びる・軽い・上、不利=閉じる・沈む・重い・下。
 * 攻撃=前後、防御=左右の広がり、速さ=上下の速さ、会心=一点の伸び、
 * 状態異常=止まる/ふらつく/暴れる/固まる/傷む/燃える/泡立つ。
 * reduced では大きな振動だけ抑え、姿勢そのもの(開閉・沈み)は残す。
 */
function computeStatusGrammarPose(st: StatusGrammarState, tSec: number, reduced: boolean): any {
  const p = { y: 0, z: 0, rotX: 0, rotZ: 0, scaleX: 1, scaleY: 1, scaleZ: 1, armSpread: 0, tempo: st.tempo };
  if (!st.polarity && !st.danger) return p;
  const amp = st.lastTurn ? 0.55 : 1; // 残り1ターンは半分まで戻す
  const vib = reduced ? 0.35 : 1;
  const s = Math.sin(tSec * 2.6 * st.tempo);
  const fav = (st.polarity === 'buff' || st.polarity === 'both') ? 1 : 0;
  const unf = (st.polarity === 'debuff' || st.polarity === 'both') ? 1 : 0;
  if (fav) { p.y += 0.045 * amp; p.scaleY *= 1 + 0.045 * amp; p.scaleX *= 1 + 0.03 * amp; p.armSpread += 0.35 * amp; }
  if (unf) { p.y -= 0.04 * amp; p.scaleY *= 1 - 0.05 * amp; p.scaleX *= 1 - 0.025 * amp; p.rotX += 0.07 * amp; p.armSpread -= 0.3 * amp; }
  if (st.atk > 0) { p.z += 0.05 * amp; p.rotX -= 0.09 * amp; p.scaleZ *= 1 + 0.04 * amp; }
  if (st.atk < 0) { p.z -= 0.045 * amp; p.rotX += 0.06 * amp; }
  if (st.def > 0) { p.scaleX *= 1 + 0.055 * amp; p.scaleZ *= 1 + 0.03 * amp; p.y += 0.015 * amp; }
  if (st.def < 0) { p.scaleX *= 1 - 0.05 * amp; p.rotZ += 0.05 * amp; }
  if (st.spd > 0) { p.y += Math.abs(Math.sin(tSec * 5.2)) * 0.05 * amp * vib; p.rotX -= 0.05 * amp; }
  if (st.spd < 0) { p.y -= 0.02 * amp; p.rotZ += s * 0.03 * amp * vib; }
  if (st.crit > 0) { const flash = Math.pow(Math.max(0, Math.sin(tSec * 3.1)), 8); p.scaleY *= 1 + flash * 0.05 * amp * vib; p.y += flash * 0.03 * amp * vib; }
  switch (st.ailment) {
    case 'bound': case 'stun': case 'glare': // 止まる・固まる
      p.y -= 0.03; p.scaleY *= 0.96; p.rotX += 0.05; break;
    case 'coconut': // 離脱中は姿が見えないため、枠だけ行動不能として扱う
      p.y -= 0.03; p.scaleY *= 0.96; break;
    case 'rot': // 傷む・沈む
      p.y -= 0.05; p.scaleY *= 0.93; p.rotZ += Math.sin(tSec * 0.9) * 0.04 * vib; break;
    case 'confuse': // ふらつく
      p.rotZ += Math.sin(tSec * 2.2) * 0.14 * vib; p.rotX += Math.cos(tSec * 1.7) * 0.08 * vib; break;
    case 'anger': // 暴れる
      p.y += Math.abs(Math.sin(tSec * 6.5)) * 0.06 * vib; p.rotZ += Math.sin(tSec * 9) * 0.06 * vib; p.armSpread += 0.3; break;
    case 'burn': // 燃える
      p.rotZ += Math.sin(tSec * 7) * 0.045 * vib; p.scaleY *= 1 + Math.sin(tSec * 9) * 0.02 * vib; break;
    case 'poison': // 泡立つ・うずくまる
      p.y += Math.sin(tSec * 3.4) * 0.02 * vib; p.scaleX *= 1 + Math.sin(tSec * 4.2) * 0.025 * vib; p.rotX += 0.05; break;
    default: break;
  }
  if (st.danger) { p.rotZ += Math.sin(tSec * 11) * 0.03 * vib; p.scaleY *= 1.03; }
  return p;
}

function statusGrammarReduced(): boolean {
  try {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
    const w: any = typeof window !== 'undefined' ? window : null;
    if (w && typeof w.getScreenShakeScale === 'function' && w.getScreenShakeScale() <= 0) return true;
  } catch (e) { /* noop */ }
  return false;
}

/** 枠の角を描く。開く=外へ反る、折れる=内へ折れる、中立=直角 */
function drawStatusFrameCorners(ctx: any, cx: number, cy: number, half: number, bend: number, color: string, width: number): void {
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const arm = half * 0.68;
  const corners: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (const c of corners) {
    const sx = c[0]; const sy = c[1];
    const cornerX = cx + sx * half; const cornerY = cy + sy * half;
    // 角の頂点を bend ぶん外(正)/内(負)へずらし、腕の先も同じ向きへ反らせる
    const vx = cornerX + sx * bend; const vy = cornerY + sy * bend;
    ctx.beginPath();
    ctx.moveTo(cornerX - sx * arm, cornerY + sy * bend * 1.6);
    ctx.lineTo(vx, vy);
    ctx.lineTo(cornerX + sx * bend * 1.6, cornerY - sy * arm);
    ctx.stroke();
  }
}

const statusOverheadTextureCache: { [emoji: string]: any } = {};

/** 枠の形＋中央記号をキャンバスに描いたテクスチャを返す(キーごとに1枚だけ作って使い回す) */
function getStatusOverheadTexture(emoji: string, st?: StatusGrammarState): any | null {
  const key = st ? emoji + '|' + st.key : emoji;
  if (statusOverheadTextureCache[key]) return statusOverheadTextureCache[key];
  if (typeof document === 'undefined' || typeof THREE === 'undefined' || typeof THREE.CanvasTexture !== 'function') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128; canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const polarity = st ? st.polarity : null;
  const bendBase = st && st.lastTurn ? 5 : 10; // 残り1ターンは半分まで戻す
  // 中央の暗い板(明るい背景・マグマでも記号が読める)
  ctx.fillStyle = 'rgba(24,18,24,0.82)';
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(30, 30, 68, 68, 14); else if (typeof ctx.rect === 'function') ctx.rect(30, 30, 68, 68); else ctx.fillRect(30, 30, 68, 68);
  ctx.fill();
  // 枠: バフ=外へ開く金、デバフ=内へ折れる赤系、中立=直角の白、両方=二重
  if (polarity === 'both') {
    drawStatusFrameCorners(ctx, 64, 64, 52, bendBase, '#ffd166', 9);
    drawStatusFrameCorners(ctx, 64, 64, 38, -bendBase * 0.8, '#ff8a7a', 6);
  } else if (polarity === 'buff') {
    drawStatusFrameCorners(ctx, 64, 64, 50, bendBase, '#ffd166', 10);
  } else if (polarity === 'debuff') {
    drawStatusFrameCorners(ctx, 64, 64, 50, -bendBase, '#ff8a7a', 10);
  } else if (polarity === 'neutral') {
    drawStatusFrameCorners(ctx, 64, 64, 50, 0, '#ffffff', 9);
  }
  if (st && st.unable) { // 行動不能: 下辺の太い横棒
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 11; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(34, 112); ctx.lineTo(94, 112); ctx.stroke();
  }
  ctx.font = '46px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(emoji, 64, 68);
  const tex = new THREE.CanvasTexture(canvas);
  statusOverheadTextureCache[key] = tex;
  return tex;
}


/**
 * 防御の殻・攻撃の楔粒子・速さの残像・会心の閃き・状態異常の泡/炎などを
 * モデル直下の小さなグループで常駐させる(上限16粒)。形が主役で色は補助。
 */
function syncStatusGrammarVisual(entity: any, model: any): void {
  if (!model || typeof THREE === 'undefined' || typeof THREE.Group !== 'function') return;
  const st = getStatusGrammarState(entity);
  // 2026/12/25 修正(周V): 決着済みモデルでは状態文法表示を残さない
  const alive = entity && (entity.hp ?? 1) > 0 && !(model.userData && model.userData.battleEndSettled);
  const existing = model.userData ? model.userData.statusGrammarVisual : null;
  const disposeVisual = (g: any) => {
    if (!g) return;
    try { model.remove(g); } catch (e) { /* noop */ }
    if (typeof g.traverse === 'function') g.traverse((o: any) => {
      if (o.geometry && o.geometry.dispose) { try { o.geometry.dispose(); } catch (e) { /* noop */ } }
      if (o.material && o.material.dispose) { try { o.material.dispose(); } catch (e) { /* noop */ } }
    });
  };
  if (!alive || (!st.polarity && !st.danger)) {
    if (existing) { disposeVisual(existing); if (model.userData) { model.userData.statusGrammarVisual = null; model.userData.statusGrammarKey = ''; } }
    return;
  }
  if (existing && model.userData && model.userData.statusGrammarKey === st.key) return;
  if (existing) disposeVisual(existing);
  const group = new THREE.Group();
  group.userData.statusGrammarVisual = true;
  const base = (model.userData && model.userData.baseScale > 0) ? model.userData.baseScale : 1;
  const inv = 1 / base; // ワールド寸法をそろえる
  const mat = (color: number, opacity: number) => new THREE.MeshBasicMaterial({
    color, transparent: true, opacity, depthWrite: false,
  });
  const addMesh = (geo: any, color: number, opacity: number, x: number, y: number, z: number, kind: string, phase: number) => {
    const m = new THREE.Mesh(geo, mat(color, opacity));
    m.position.set(x * inv, y * inv, z * inv);
    m.scale.set(inv, inv, inv);
    m.userData.grammarKind = kind; m.userData.grammarPhase = phase;
    m.userData.grammarBase = { x: x * inv, y: y * inv, z: z * inv };
    group.add(m); return m;
  };
  // 防御: 左右の殻のような弧(正面の防御盾とは別物)。防御ダウンは内へ寄った短い弧。
  if (st.def !== 0 && typeof THREE.TorusGeometry === 'function') {
    const r = st.def > 0 ? 0.52 : 0.42;
    const arc = st.def > 0 ? 1.5 : 0.8;
    const color = st.def > 0 ? 0x8fd0ff : 0xff9a8a;
    [-1, 1].forEach((side) => {
      const m = addMesh(new THREE.TorusGeometry(r, 0.035, 6, 18, arc), color, 0.75, side * 0.08, 0.55, 0, 'shell', side);
      m.rotation.z = side > 0 ? -arc / 2 : Math.PI - arc / 2;
    });
  }
  // 攻撃: 前後方向の楔粒子(有利=前へ、不利=後ろへ沈む)
  if (st.atk !== 0 && typeof THREE.ConeGeometry === 'function') {
    for (let i = 0; i < 5; i++) {
      const m = addMesh(new THREE.ConeGeometry(0.045, 0.16, 5), st.atk > 0 ? 0xffd166 : 0x9aa3b2, 0.85,
        (i - 2) * 0.16, 0.35 + (i % 2) * 0.3, st.atk > 0 ? 0.45 : -0.4, 'wedge', i * 1.26);
      m.rotation.x = st.atk > 0 ? Math.PI / 2 : -Math.PI / 2;
    }
  }
  // 速さ: 残像の薄い板(速い=後ろへ流れる、遅い=足元に重い板)
  if (st.spd !== 0 && typeof THREE.PlaneGeometry === 'function') {
    for (let i = 0; i < 3; i++) {
      const m = addMesh(new THREE.PlaneGeometry(0.5, 0.08), st.spd > 0 ? 0xaef3ff : 0x8a93a6, 0.4,
        0, 0.25 + i * 0.3, st.spd > 0 ? -0.35 - i * 0.12 : 0.1, 'afterimage', i * 2.1);
      m.rotation.y = Math.PI / 2;
    }
  }
  // 会心: 一点の閃き(星型の薄板2枚)
  if (st.crit > 0 && typeof THREE.PlaneGeometry === 'function') {
    for (let i = 0; i < 2; i++) {
      const m = addMesh(new THREE.PlaneGeometry(0.34, 0.07), 0xfff3a6, 0.9, 0.3, 1.05, 0.25, 'crit', i * Math.PI / 2);
      m.rotation.z = i * Math.PI / 2;
    }
  }
  // 状態異常: 泡・炎・渦・怒り粒などを体のまわりに小さく
  const ailmentFx: { [k: string]: { color: number; n: number } } = {
    poison: { color: 0xb6f09a, n: 7 }, burn: { color: 0xff8a4a, n: 7 },
    confuse: { color: 0xd6b6ff, n: 5 }, anger: { color: 0xff6b6b, n: 6 },
    bound: { color: 0xcfd8ff, n: 4 }, stun: { color: 0xffe89a, n: 5 },
    glare: { color: 0xffd1dc, n: 3 }, rot: { color: 0xc9a86a, n: 6 },
  };
  if (st.ailment && ailmentFx[st.ailment] && typeof THREE.SphereGeometry === 'function') {
    const fx = ailmentFx[st.ailment] as { color: number; n: number };
    for (let i = 0; i < fx.n; i++) {
      const a = (i / fx.n) * Math.PI * 2;
      addMesh(new THREE.SphereGeometry(0.045, 6, 5), fx.color, 0.8,
        Math.cos(a) * 0.42, 0.25 + (i % 3) * 0.32, Math.sin(a) * 0.42, 'ailment', i * 0.9);
    }
  }
  if (group.children.length) {
    model.add(group);
    if (model.userData) { model.userData.statusGrammarVisual = group; model.userData.statusGrammarKey = st.key; }
  } else if (model.userData) {
    model.userData.statusGrammarVisual = null; model.userData.statusGrammarKey = st.key;
  }
}

/**
 * 待機姿勢の上に状態文法を重ねる(battle-effects の待機分岐から呼ぶ)。
 * 攻撃・被弾などの本体モーションには触らない。腕があるモデルだけ開閉を足し、
 * 丸いキャラには手足を足さない。
 */
function applyStatusGrammarPose(mesh: any, tSec: number): void {
  if (!mesh || !mesh.userData) return;
  // 2026/12/25 修正(周V): 決着済みモデルは中立の待機姿勢のままにする
  if (mesh.userData.battleEndSettled) return;
  const entity = mesh.userData.fighter || mesh.userData.enemy || null;
  if (!entity) return;
  const st = getStatusGrammarState(entity);
  if (!st.polarity && !st.danger) return;
  const reduced = statusGrammarReduced();
  const pose = computeStatusGrammarPose(st, tSec, reduced);
  const base = (typeof mesh.userData.baseScale === 'number' && mesh.userData.baseScale > 0) ? mesh.userData.baseScale : 1;
  mesh.position.y += pose.y;
  const rotY = typeof mesh.userData.baseRotationY === 'number' ? mesh.userData.baseRotationY : 0;
  mesh.position.x += Math.sin(rotY) * pose.z;
  mesh.position.z += Math.cos(rotY) * pose.z;
  mesh.rotation.x += pose.rotX;
  mesh.rotation.z += pose.rotZ;
  if (mesh.scale && typeof mesh.scale.set === 'function') {
    mesh.scale.set(mesh.scale.x * pose.scaleX, mesh.scale.y * pose.scaleY, mesh.scale.z * pose.scaleZ);
  }
  if (mesh.userData.armL && mesh.userData.armR && pose.armSpread) {
    const signFn = (window as any).armOutwardSign;
    const lSign = typeof signFn === 'function' ? signFn(mesh.userData.armL) : -1;
    const rSign = typeof signFn === 'function' ? signFn(mesh.userData.armR) : 1;
    mesh.userData.armL.rotation.z += lSign * pose.armSpread * 0.5;
    mesh.userData.armR.rotation.z += rSign * pose.armSpread * 0.5;
  }
  // 常駐粒子の小さな動き(動きを減らす設定では静止し、形は残す)
  const visual = mesh.userData.statusGrammarVisual;
  if (visual && Array.isArray(visual.children)) {
    const vib = reduced ? 0 : 1;
    for (const m of visual.children) {
      const b = m.userData.grammarBase; if (!b) continue;
      const ph = m.userData.grammarPhase || 0;
      const kind = m.userData.grammarKind;
      if (kind === 'ailment') {
        m.position.y = b.y + Math.sin(tSec * 3 + ph) * 0.05 * vib / base;
        m.position.x = b.x + Math.cos(tSec * 2 + ph) * 0.03 * vib / base;
      } else if (kind === 'wedge') {
        m.position.z = b.z + Math.sin(tSec * 4 + ph) * 0.06 * vib / base * (st.atk > 0 ? 1 : -1);
      } else if (kind === 'afterimage') {
        m.position.z = b.z - Math.abs(Math.sin(tSec * 5 + ph)) * 0.12 * vib / base;
        if (m.material) m.material.opacity = 0.25 + Math.abs(Math.sin(tSec * 5 + ph)) * 0.3;
      } else if (kind === 'crit') {
        const flash = Math.pow(Math.max(0, Math.sin(tSec * 3.1)), 8);
        if (m.material) m.material.opacity = reduced ? 0.7 : 0.25 + flash * 0.75;
      } else if (kind === 'shell') {
        m.position.y = b.y + Math.sin(tSec * 2 + ph) * 0.02 * vib / base;
      }
    }
  }
}

/** 状態異常の対象(Fighter/BattleEnemy)に対応する3Dモデルを返す */
function modelForStatusEntity(entity: any): any | null {
  if (!entity) return null;
  if (Array.isArray(allyModels)) {
    const allyModel = allyModels.find((m) => m && m.userData && m.userData.fighter === entity);
    if (allyModel) return allyModel;
  }
  if (typeof enemyMeshFor === 'function') {
    const enemyModel = enemyMeshFor(entity);
    if (enemyModel) return enemyModel;
  }
  return null;
}

/** 配置時に modelTopY が覚えられていないモデル用に、頭のローカルYをその場で測る */
function measureModelTopY(model: any): number {
  // 2026/12/20: 素材ボスは実測寸法を優先(bind箱だと頭位置がずれる)
  const measuredTop = model && model.userData && model.userData.measuredSize;
  if (measuredTop && measuredTop.height > 0.1) return measuredTop.bottom + measuredTop.height;
  if (!model || typeof THREE === 'undefined' || typeof THREE.Box3 !== 'function') return 1.2;
  try {
    const box = new THREE.Box3().setFromObject(model);
    if (!Number.isFinite(box.max.y)) return 1.2;
    const posY = (model.position && typeof model.position.y === 'number') ? model.position.y : 0;
    const scaleY = (model.scale && typeof model.scale.y === 'number' && model.scale.y > 0) ? model.scale.y : 1;
    const top = (box.max.y - posY) / scaleY;
    return (Number.isFinite(top) && top > 0.1) ? top : 1.2;
  } catch (e) { return 1.2; }
}

/**
 * 頭上アイコンの寸法(ワールド単位)。
 * 2026/12/07 修正: 以前はワールドで0.5あり、味方(高さ1前後)の半分近い大きさで
 * 頭からも離れて浮いていたため、状態アイコンではなく宙に浮く図形に見えていた。
 * 小さくして頭のすぐ上に寄せる(大きさ0.26・アイコン下端と頭の隙間は約0.07)。
 */
const STATUS_OVERHEAD_ICON_WORLD_SIZE = 0.30;
const STATUS_OVERHEAD_ICON_CENTER_GAP = 0.23; // 頭の上端からアイコン中心までのワールド距離

/** モデルのスケールと頭のローカルYから、頭上アイコンのローカル寸法・位置を決める */
function computeStatusOverheadIconLayout(baseScale: number, topY: number): { scale: number; y: number } {
  const base = (typeof baseScale === 'number' && baseScale > 0) ? baseScale : 1;
  return {
    scale: STATUS_OVERHEAD_ICON_WORLD_SIZE / base,
    y: topY + STATUS_OVERHEAD_ICON_CENTER_GAP / base,
  };
}

/** モデルの現在の baseScale / modelTopY から頭上アイコンの寸法・位置を当て直す */
/**
 * loop54: 頭上アイコン・防御盾は常駐表示なのに出現/消去/切替が二値だった。
 * 濃さと大きさを仮想時計で寄せる(倍速・縦持ち保留では止まる)。
 * 消去側は userData から外してから薄れさせ、終わってから破棄する。
 */
function animateResidentDisplay(node: any, target: number, apply: (v: number) => void, onGone?: () => void): void {
  if (!node) return;
  node.userData = node.userData || {};
  const st = node.userData._residentDisplay || (node.userData._residentDisplay = { value: 0, target: 0, running: false });
  st.target = target;
  st.apply = apply;
  st.onGone = onGone;
  if (st.running) { apply(st.value); return; }
  st.running = true;
  const battleAt = (window as any).battleState;
  const nowFn = () => battleAt ? battleNow() : performance.now();
  let prevMs = nowFn();
  const step = () => {
    if (battleAt && (window as any).battleState !== battleAt) {
      st.running = false;
      if (st.target <= 0 && typeof st.onGone === 'function') st.onGone();
      return;
    }
    const nowMs = nowFn();
    const stepFn = (window as any).battleFxStepSeconds;
    const dt = typeof stepFn === 'function' ? stepFn(prevMs, nowMs)
      : Math.min(0.05, Math.max(0, (nowMs - prevMs) / 1000));
    prevMs = nowMs;
    st.value += (st.target - st.value) * (1 - Math.exp(-14 * dt));
    if (Math.abs(st.target - st.value) < 0.01) st.value = st.target;
    if (typeof st.apply === 'function') st.apply(st.value);
    if (st.value !== st.target) { requestAnimationFrame(step); return; }
    st.running = false;
    if (st.target <= 0 && typeof st.onGone === 'function') st.onGone();
  };
  apply(st.value);
  requestAnimationFrame(step);
}

function applyStatusOverheadIconLayout(model: any, sprite: any): void {
  if (!model || !sprite || !sprite.position || !sprite.scale) return;
  const base = (model.userData && typeof model.userData.baseScale === 'number' && model.userData.baseScale > 0) ? model.userData.baseScale : 1;
  let topY = (model.userData && typeof model.userData.modelTopY === 'number') ? model.userData.modelTopY : NaN;
  if (!Number.isFinite(topY)) {
    topY = measureModelTopY(model);
    if (model.userData) model.userData.modelTopY = topY;
  }
  const layout = computeStatusOverheadIconLayout(base, topY);
  sprite.position.set(0, layout.y, 0);
  sprite.userData = sprite.userData || {};
  sprite.userData._layoutScale = layout.scale;
  const env = sprite.userData._residentDisplay ? sprite.userData._residentDisplay.value : 1;
  const sc = layout.scale * (0.7 + 0.3 * env);
  sprite.scale.set(sc, sc, 1);
}

/**
 * 防御盾のワールド寸法・位置(幅0.62・高さ0.84・前面から0.26離す)。
 * 2026/12/16 修正: 盾はモデルの子ではなくシーン直下に置き、待機モーションの
 * 上下動・揺れ・回転・伸縮を受けないようにした(「防御したときの盾が待機
 * モーション中同時に動くから見にくい」という指摘)。大きさと前面距離は
 * 従来の見え方(常駐倍率ぶんだけ拡大)と同じで、待機の伸縮だけ外れる。
 */
function computeDefendFrontShieldLayout(baseScale: number, frontR: number, residentFactor: number): { scale: number; y: number; frontDist: number } {
  const base = (typeof baseScale === 'number' && baseScale > 0) ? baseScale : 1;
  const resident = (typeof residentFactor === 'number' && residentFactor > 0) ? residentFactor : 1;
  return { scale: resident, y: 0.02 * resident, frontDist: (frontR * base + 0.26) * resident };
}

/** 表示中・消去フェード中の防御盾の一覧(毎フレームの位置合わせと片付け用) */
const defendFrontShieldNodes = new Set<any>();

/**
 * 盾を置く基準点。待機モーションのずれ(_shieldIdleDeviation、battle-effects が
 * 待機姿勢を決めた時点で記録する)を差し引くので、待機の上下動・揺れでは
 * 盾が動かず、かばうの飛び出し・反撃・被弾などの意図した移動には付いていく。
 */
function defendShieldAnchorForModel(model: any): { x: number; y: number; z: number } {
  const d = model && model.userData ? model.userData._shieldIdleDeviation : null;
  return {
    x: model.position.x - (d && typeof d.x === 'number' ? d.x : 0),
    y: model.position.y - (d && typeof d.y === 'number' ? d.y : 0),
    z: model.position.z - (d && typeof d.z === 'number' ? d.z : 0),
  };
}

/** モデルの現在の baseScale / 前面半径 / 基準点から防御盾の寸法・位置・向きを当て直す */
function applyDefendFrontShieldLayout(model: any, shield: any): void {
  if (!model || !shield || !shield.position || !shield.scale) return;
  const base = (model.userData && typeof model.userData.baseScale === 'number' && model.userData.baseScale > 0) ? model.userData.baseScale : 1;
  let frontR = (model.userData && typeof model.userData.defendShieldFrontR === 'number') ? model.userData.defendShieldFrontR : NaN;
  if (!Number.isFinite(frontR)) {
    frontR = measureModelFrontRadius(model);
    if (model.userData) model.userData.defendShieldFrontR = frontR;
  }
  const resident = (model.userData && typeof model.userData._residentScaleFactor === 'number' && model.userData._residentScaleFactor > 0)
    ? model.userData._residentScaleFactor : 1;
  const layout = computeDefendFrontShieldLayout(base, frontR, resident);
  shield.userData = shield.userData || {};
  shield.userData._layoutScale = layout.scale;
  const env = shield.userData._residentDisplay ? shield.userData._residentDisplay.value : 1;
  const sc = layout.scale * (0.85 + 0.15 * env);
  shield.scale.set(sc, sc, sc);
  // 向きは待機の傾き・回転を受けず、相手を向く基準の向きで直立させる
  const rotY = (model.userData && typeof model.userData.baseRotationY === 'number')
    ? model.userData.baseRotationY
    : ((Array.isArray(allyModels) && allyModels.includes(model)) ? Math.PI : 0);
  const anchor = defendShieldAnchorForModel(model);
  shield.position.set(
    anchor.x + Math.sin(rotY) * layout.frontDist,
    anchor.y + layout.y,
    anchor.z + Math.cos(rotY) * layout.frontDist,
  );
  if (shield.rotation && typeof shield.rotation.set === 'function') shield.rotation.set(0, rotY, 0);
}

/** 全ての防御盾(消去フェード中を含む)の位置を毎フレーム合わせ直す */
function syncDefendFrontShields(): void {
  if (!defendFrontShieldNodes.size) return;
  defendFrontShieldNodes.forEach((shield: any) => {
    const model = shield && shield.userData ? shield.userData._defendShieldModel : null;
    if (!shield || !shield.parent || !model) { defendFrontShieldNodes.delete(shield); return; }
    applyDefendFrontShieldLayout(model, shield);
  });
}
(window as any).syncDefendFrontShields = syncDefendFrontShields;

/** 防御盾をシーンから外して破棄する */
function removeDefendFrontShieldNode(shield: any): void {
  if (!shield) return;
  defendFrontShieldNodes.delete(shield);
  try { if (shield.parent) shield.parent.remove(shield); } catch (e) { /* noop */ }
  disposeDefendFrontShield(shield);
}

/**
 * 2026/12/16 追加(loop13): baseScale が変わったとき(ボスの第2形態の拡大など)に
 * 頭上アイコンと防御盾のローカル寸法・位置を当て直す。従来は作った時点の
 * 寸法のままだったため、拡大後もアイコン・盾だけ古い大きさ・位置だった。
 * 持続・数値は不変。
 */
function relayoutStatusOverheadForModel(model: any): void {
  if (!model || !model.userData) return;
  if (model.userData.statusOverheadIcon) applyStatusOverheadIconLayout(model, model.userData.statusOverheadIcon);
  if (model.userData.defendFrontShield) applyDefendFrontShieldLayout(model, model.userData.defendFrontShield);
}
(window as any).relayoutStatusOverheadForModel = relayoutStatusOverheadForModel;

/**
 * 対象の状態を読み取り、頭上のアイコンを作る・変える・消す。
 * 状態が無くなったとき・たおれたときは消す。同じ状態のままなら何もしない。
 */
function updateStatusOverheadIcon(entity: Fighter | BattleEnemy | null | undefined): void {
  if (!entity) return;
  if (typeof THREE === 'undefined' || typeof THREE.Sprite !== 'function') return;
  const model = modelForStatusEntity(entity);
  if (!model || typeof model.add !== 'function' || typeof model.remove !== 'function') return;
  // 2026/12/25 修正(周V): 決着済みモデルへ頭上アイコンを付け直さない
  // (状態の残りターンは endBattle まで残るが、もう次の行動は無い)。
  const battleEndSettled = !!(model.userData && model.userData.battleEndSettled);
  // 2026/12/04 追加: ぼうぎょ中の盾は頭上ではなく目の前に出すので、ここで一緒に更新する
  updateDefendFrontShield(entity, model);
  syncStatusGrammarVisual(entity, model);
  const emoji = battleEndSettled ? null : getStatusOverheadEmoji(entity);
  const grammarState = getStatusGrammarState(entity);
  const iconKey = emoji ? emoji + '|' + grammarState.key : '';
  const alive = (entity.hp ?? 1) > 0;
  const existing = (model.userData && model.userData.statusOverheadIcon) || null;
  const applyIconEnv = (sprite: any) => (v: number) => {
    if (sprite.material) sprite.material.opacity = v;
    const ls = typeof sprite.userData._layoutScale === 'number' ? sprite.userData._layoutScale : 1;
    const sc = ls * (0.7 + 0.3 * v);
    if (sprite.scale && typeof sprite.scale.set === 'function') sprite.scale.set(sc, sc, 1);
  };
  const removeExisting = () => {
    if (!existing) return;
    if (model.userData) { model.userData.statusOverheadIcon = null; model.userData.statusOverheadEmoji = ''; }
    // loop54: 即時消去ではなく薄れて消える。終わってから外して破棄する
    // (マテリアルだけ。テクスチャは絵文字ごとに使い回す共有物)
    animateResidentDisplay(existing, 0, applyIconEnv(existing), () => {
      try { model.remove(existing); } catch (e) { /* noop */ }
      if (existing.material && typeof existing.material.dispose === 'function') {
        try { existing.material.dispose(); } catch (e) { /* noop */ }
      }
    });
  };
  if (!emoji || !alive) {
    removeExisting();
    return;
  }
  if (existing && model.userData && model.userData.statusOverheadEmoji === iconKey) {
    // 2026/12/16 修正(loop13): 同じ状態でも寸法・位置は当て直す
    // (第2形態の拡大後も古い寸法のままだった)。
    applyStatusOverheadIconLayout(model, existing);
    return;
  }
  removeExisting();
  const tex = getStatusOverheadTexture(emoji, grammarState);
  if (!tex) return;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(mat);
  // スプライトはモデルの子なので、位置・大きさはローカル単位。
  // ワールド上ではどのモデルでも同じ小ささ・頭のすぐ上になるよう、スケールで割って決める。
  applyStatusOverheadIconLayout(model, sprite);
  sprite.userData.statusOverheadIcon = true;
  model.add(sprite);
  // loop12: 再配置前の濃さから始める(一瞬消えない)
  const iconSeed = model.userData && model.userData._residentSeed;
  if (iconSeed && typeof iconSeed.iconValue === 'number') {
    sprite.userData._residentDisplay = { value: iconSeed.iconValue, target: iconSeed.iconValue, running: false };
    delete iconSeed.iconValue;
  }
  animateResidentDisplay(sprite, 1, applyIconEnv(sprite));
  if (model.userData) {
    model.userData.statusOverheadIcon = sprite;
    model.userData.statusOverheadEmoji = iconKey;
  }
}

/* ---------------------------------------------------------
   2026/12/04 追加: ぼうぎょ中の盾マーク。
   以前は頭上アイコンの1つとして盾の絵文字を頭の上に浮かせていたが、
   「頭上ではなく、キャラの目の前に青い盾が立っている方が分かりやすい」
   という要望を受けて、ぼうぎょ中だけ表示の場所と形を変えた。
   盾はシーン直下に置き、毎フレーム位置を合わせる。待機モーションの
   上下動・揺れ・回転・伸縮では動かさず、かばうの飛び出し・反撃・被弾など
   意図した移動にだけ付いていく(2026/12/16、見にくいという指摘への修正)。
   味方・敵とも基準の向き(baseRotationY)の正面に置くので、どちらも
   「そのキャラの目の前」になる。
   大きさはワールド上では常に同じくらい(幅0.62・高さ0.84)に見えるようにする。
   ぼうぎょの効果・続く長さ・解除のタイミングは今まで通りで、表示だけの変更。
--------------------------------------------------------- */

/** モデルの前面(+Z側)の半径をローカル単位で測る(盾を置く距離の基準。頭の modelTopY と同じ考え方) */
function measureModelFrontRadius(model: any): number {
  const measuredFront = model && model.userData && model.userData.measuredSize;
  if (measuredFront && measuredFront.depth > 0.1) return measuredFront.depth / 2;
  if (!model || typeof THREE === 'undefined' || typeof THREE.Box3 !== 'function') return 0.35;
  // 頭上アイコンのスプライトは正面の測量に混ざるので、測る間だけ外す
  const icon = (model.userData && model.userData.statusOverheadIcon) || null;
  if (icon) { try { model.remove(icon); } catch (e) { /* noop */ } }
  let radius = 0.35;
  try {
    const box = new THREE.Box3().setFromObject(model);
    const size = new THREE.Vector3();
    box.getSize(size);
    if (Number.isFinite(size.z)) {
      const scale = (model.scale && typeof model.scale.z === 'number' && model.scale.z > 0) ? model.scale.z : 1;
      const r = (size.z / 2) / scale;
      if (Number.isFinite(r) && r > 0.05) radius = r;
    }
  } catch (e) { /* 測れなければ既定値のまま */ }
  if (icon) { try { model.add(icon); } catch (e) { /* noop */ } }
  return radius;
}
// 2026/12/16 モーション点検loop12: 構え盾・ため光の実寸計算(battle-effects)から使う
(window as any).measureModelTopY = measureModelTopY;
(window as any).measureModelFrontRadius = measureModelFrontRadius;


/** 盾マークを作る。寸法はワールド単位で組み、呼び出し側でモデルのスケールに合わせて縮める */
function createDefendFrontShield(): any {
  const shape = new THREE.Shape();
  // 盾の輪郭: 上辺が平らで、両側がふくらみながら下に向かい、先端で尖る
  shape.moveTo(-0.31, 0.84);
  shape.lineTo(0.31, 0.84);
  shape.quadraticCurveTo(0.33, 0.48, 0.20, 0.27);
  shape.quadraticCurveTo(0.12, 0.13, 0, 0);
  shape.quadraticCurveTo(-0.12, 0.13, -0.20, 0.27);
  shape.quadraticCurveTo(-0.33, 0.48, -0.31, 0.84);
  const group = new THREE.Group();
  const outerGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.07, bevelEnabled: false });
  outerGeo.translate(0, 0, -0.035);
  const outer = new THREE.Mesh(outerGeo, new THREE.MeshStandardMaterial({
    color: 0x2b6fd6, emissive: 0x0a2a5e, roughness: 0.5, metalness: 0.1, flatShading: true, transparent: true,
  }));
  group.add(outer);
  // 内側の明るい板: 輪郭を少し小さくして前面に重ね、盾の面に見せる
  const innerGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: false });
  innerGeo.scale(0.76, 0.82, 1);
  innerGeo.translate(0, 0.075, 0.045);
  const inner = new THREE.Mesh(innerGeo, new THREE.MeshStandardMaterial({
    color: 0x8fd0ff, emissive: 0x1a4a7d, roughness: 0.4, metalness: 0.05, flatShading: true, transparent: true,
  }));
  group.add(inner);
  // 中央の丸い飾り
  const bossGeo = new THREE.SphereGeometry(0.075, 10, 8);
  bossGeo.scale(1, 1, 0.55);
  const boss = new THREE.Mesh(bossGeo, new THREE.MeshStandardMaterial({
    color: 0xe2f3ff, emissive: 0x27567f, roughness: 0.35, metalness: 0.05, flatShading: true, transparent: true,
  }));
  boss.position.set(0, 0.47, 0.08);
  group.add(boss);
  return group;
}

/** 盾マークを片付ける(ジオメトリとマテリアルは使い回さないので破棄する) */
function disposeDefendFrontShield(shield: any): void {
  if (!shield || typeof shield.traverse !== 'function') return;
  shield.traverse((o: any) => {
    if (!o || !o.isMesh) return;
    if (o.geometry && typeof o.geometry.dispose === 'function') { try { o.geometry.dispose(); } catch (e) { /* noop */ } }
    if (o.material && typeof o.material.dispose === 'function') { try { o.material.dispose(); } catch (e) { /* noop */ } }
  });
}

/**
 * ぼうぎょ中のあいだ、キャラの目の前に盾マークを出す・消す。
 * updateStatusOverheadIcon から毎回呼ばれるので、ぼうぎょの開始・解除・
 * たおれたときに従来の頭上アイコンと同じタイミングで追従する。
 */
function updateDefendFrontShield(entity: any, model: any): void {
  if (!entity || !model || typeof model.add !== 'function' || typeof model.remove !== 'function') return;
  const existing = (model.userData && model.userData.defendFrontShield) || null;
  // 2026/12/16 修正: 盾マークは守る実行中だけ出す。コマンド選択中は
  // defending が残っていても出さない(防御効果・カードのバッジは不変)。
  const show = !!entity.defending && (entity.hp ?? 1) > 0 && model.visible !== false && !entity.coconutTaken && !entity.coopRetired // loop11: 隠れた体に盾だけ浮かせない
    && !(model.userData && model.userData.battleEndSettled) // 2026/12/25 修正(周V): 決着後は出さない
    && !!(window as any).isBattleResolving;
  const applyShieldEnv = (shield: any) => (v: number) => {
    if (typeof shield.traverse === 'function') {
      shield.traverse((o: any) => {
        if (o && o.isMesh && o.material) o.material.opacity = v;
      });
    }
    const ls = typeof shield.userData._layoutScale === 'number' ? shield.userData._layoutScale : 1;
    const sc = ls * (0.85 + 0.15 * v);
    if (shield.scale && typeof shield.scale.set === 'function') shield.scale.set(sc, sc, sc);
  };
  if (!show) {
    if (existing) {
      if (model.userData) model.userData.defendFrontShield = null;
      // loop54: 即時消去ではなく薄れて消える。終わってから外して破棄する
      animateResidentDisplay(existing, 0, applyShieldEnv(existing), () => {
        removeDefendFrontShieldNode(existing);
      });
    }
    return;
  }
  if (existing) {
    // 2026/12/16 修正(loop13): ぼうぎょ継続中でも寸法・位置は当て直す
    // (第2形態の拡大後も古い寸法のままだった)。
    applyDefendFrontShieldLayout(model, existing);
    return;
  }
  if (typeof THREE === 'undefined' || typeof THREE.Group !== 'function'
    || typeof THREE.Shape !== 'function' || typeof THREE.ExtrudeGeometry !== 'function') return;
  const shield = createDefendFrontShield();
  if (!shield) return;
  // シーン直下に置く(待機モーションを受けないため)。戦闘終了の片付けでも消えるよう印を付ける。
  shield.userData = shield.userData || {};
  shield.userData.battleTransient = true;
  shield.userData._defendShieldModel = model;
  battleScene.add(shield);
  defendFrontShieldNodes.add(shield);
  applyDefendFrontShieldLayout(model, shield);
  if (model.userData) model.userData.defendFrontShield = shield;
  // loop12: 再配置前の濃さから始める(一瞬消えない)
  const shieldSeed = model.userData && model.userData._residentSeed;
  if (shieldSeed && typeof shieldSeed.shieldValue === 'number') {
    shield.userData._residentDisplay = { value: shieldSeed.shieldValue, target: shieldSeed.shieldValue, running: false };
    delete shieldSeed.shieldValue;
  }
  animateResidentDisplay(shield, 1, applyShieldEnv(shield));
}

/**
 * 2026/12/25 追加(周V): 決着時に、そのモデルの常駐表示(防御盾・頭上
 * アイコン・状態文法の粒)を片付ける。settleBattleEndPoses から呼ぶ。
 * 状態の残りターン自体は endBattle のリセットまで変えない(表示だけ)。
 * 再適用側(updateStatusOverheadIcon 等)は battleEndSettled で止まる。
 */
function clearBattleEndResidentDisplays(model: any): void {
  if (!model || !model.userData) return;
  const shield = model.userData.defendFrontShield || null;
  if (shield) {
    model.userData.defendFrontShield = null;
    const applyShieldEnv = (v: number) => {
      if (typeof shield.traverse === 'function') {
        shield.traverse((o: any) => {
          if (o && o.isMesh && o.material) o.material.opacity = v;
        });
      }
      const ls = typeof shield.userData._layoutScale === 'number' ? shield.userData._layoutScale : 1;
      const sc = ls * (0.85 + 0.15 * v);
      if (shield.scale && typeof shield.scale.set === 'function') shield.scale.set(sc, sc, sc);
    };
    animateResidentDisplay(shield, 0, applyShieldEnv, () => {
      removeDefendFrontShieldNode(shield);
    });
  }
  const icon = model.userData.statusOverheadIcon || null;
  if (icon) {
    model.userData.statusOverheadIcon = null;
    model.userData.statusOverheadEmoji = '';
    const applyIconEnv = (v: number) => {
      if (icon.material) icon.material.opacity = v;
      const ls = typeof icon.userData._layoutScale === 'number' ? icon.userData._layoutScale : 1;
      const sc = ls * (0.7 + 0.3 * v);
      if (icon.scale && typeof icon.scale.set === 'function') icon.scale.set(sc, sc, 1);
    };
    animateResidentDisplay(icon, 0, applyIconEnv, () => {
      try { model.remove(icon); } catch (e) { /* noop */ }
      if (icon.material && typeof icon.material.dispose === 'function') {
        try { icon.material.dispose(); } catch (e) { /* noop */ }
      }
    });
  }
  const visual = model.userData.statusGrammarVisual || null;
  if (visual) {
    model.userData.statusGrammarVisual = null;
    model.userData.statusGrammarKey = '';
    try { model.remove(visual); } catch (e) { /* noop */ }
    if (typeof visual.traverse === 'function') visual.traverse((o: any) => {
      if (o.geometry && o.geometry.dispose) { try { o.geometry.dispose(); } catch (e) { /* noop */ } }
      if (o.material && o.material.dispose) { try { o.material.dispose(); } catch (e) { /* noop */ } }
    });
  }
}
(window as any).clearBattleEndResidentDisplays = clearBattleEndResidentDisplays;

/**
 * 素早さを返す(専用のステータス値は持たず、こうげき力から簡易的に算出する。
 */
// 2026/12/16 修正(判断待ち対応): ステータス表示と行動順判定で同じ基礎値を
// 使うため、乱数・バフなしの基礎すばやさを切り出した。表示はこの値を出し、
// 実判定はここへ乱数+0〜2とバフ倍率を掛ける(鮮度倍率は基礎値に含める)。
function getBaseSpeed(entity: any): number {
  if (!entity) return 10;
  if (entity.isTrainer) return 14 + ((typeof eatenBonus !== 'undefined') ? eatenBonus.spd : 0);
  const freshnessSpdMult = (typeof window.getFreshnessEffects === 'function') ? window.getFreshnessEffects(entity).spdMult : 1;
  const atk = typeof entity.atk === 'number'
    ? entity.atk
    : ((entity.type && entity.type.atk) || (entity.typeRef && entity.typeRef.atk) || 5);
  const drawnSpdBonus = (entity.isDrawnAlly && typeof entity.spd === 'number')
    ? Math.max(0, entity.spd - 10) : 0;
  return (6 + atk * 0.9 + drawnSpdBonus) * freshnessSpdMult;
}
function getSpeed(entity: any): number {
  if (!entity) return 10;
  const spdMult = (entity.spdBuffTurns > 0 && entity.spdBuffMult) ? entity.spdBuffMult : 1;
  // 主人公は鮮度倍率なし・仲間/敵は基礎値に鮮度込みのため、乱数分だけ鮮度を掛け直す
  const freshnessSpdMult = (!entity.isTrainer && typeof window.getFreshnessEffects === 'function')
    ? window.getFreshnessEffects(entity).spdMult : 1;
  return (getBaseSpeed(entity) + Math.random() * 2 * freshnessSpdMult) * spdMult;
}

/** 敵の人数に応じた配置 */
// 2026/12/03 変更: 味方との間隔を少し広げた(単体で約2.1→2.8)。
// 広げた分、近接攻撃は「相手の前まで近づく」動き(battle-effects.ts の
// computeAttackApproachTravel)で詰める。カメラの注視点も敵側へ寄せてある
// (battle-camera.ts の updateIdleCameraForEnemyCount / updateActionCameraForEnemyScale)。
function getEnemyLayout(count: number): { x: number; z: number }[] {
  if (count <= 1) return [{ x: 0, z: -2.9 }];
  if (count === 2) return [{ x: -1.3, z: -3.1 }, { x: 1.3, z: -3.1 }];
  if (count === 3) return [{ x: -1.9, z: -3.0 }, { x: 0, z: -3.8 }, { x: 1.9, z: -3.0 }];
  if (count === 4) return [{ x: -2.4, z: -3.0 }, { x: -0.8, z: -3.8 }, { x: 0.8, z: -3.8 }, { x: 2.4, z: -3.0 }];
  // 2026/12/16 修正(夜間バグ探し第4周): 召喚で5〜6体になると5体目以降が
  // 同じ代替位置に重なっていた。2列に分けて全員分の位置を返す。
  if (count === 5) return [
    { x: -2.2, z: -2.8 }, { x: 0, z: -2.8 }, { x: 2.2, z: -2.8 },
    { x: -1.1, z: -4.0 }, { x: 1.1, z: -4.0 },
  ];
  const layout: { x: number; z: number }[] = [];
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / 3);
    const col = i % 3;
    layout.push({ x: (col - 1) * 2.2 + (row % 2 ? 0.55 : 0), z: -2.8 - row * 1.2 });
  }
  return layout;
}

/**
 * 遭遇時に一緒に出す敵グループを作る。ボスは単体のまま。
 */
function buildEncounterGroup(seedEnemy: BattleEnemy): BattleEnemy[] {
  // 2026/12/08 追加(協力戦闘統合): 協力ボスは coopParty(ボス単体)で出す。
  // しもべは再生中に召喚手順(enemies.push→placeBattleModels)で足すため、
  // ここではボスだけを返す。isBoss の単体返しより先に判定する。
  if (Array.isArray((seedEnemy as any).coopParty) && (seedEnemy as any).coopParty.length > 0) {
    return (seedEnemy as any).coopParty;
  }
  if (seedEnemy.isBoss) return [seedEnemy];
  // 2026/12/14 修正(最後の全点検): 板チョコ・ミミック(あほなミミック含む)は
  // 出現時にステージ帯へ調整済みのHP・攻撃を持つ型のため、通常の増援抽選に
  // 入ると調整済みの型へ倍率が二重に掛かり、本体より約5倍硬い増援が出ていた。
  // 守りボスとして単体で出す
  if ((seedEnemy as any).isChocoBar || (seedEnemy as any).isMimic) return [seedEnemy];
  // 2026/12/03 追加(df): 迷宮のトレーナー戦は、指定したパーティ(違う種類の敵)で出す。
  // trainerParty は型の配列(先頭が seedEnemy.type と同じ)。勝利フラグ類は全員に付ける
  // (最後に倒されたのがどの敵でも、勝利処理の分岐が働くようにする)。
  if (Array.isArray((seedEnemy as any).trainerParty) && (seedEnemy as any).trainerParty.length > 0) {
    const partyTypes = (seedEnemy as any).trainerParty;
    const trainerGroup = [seedEnemy];
    for (let i = 1; i < partyTypes.length; i++) {
      const type = partyTypes[i];
      const scaledHp = (typeof window.scaleEnemyHp === 'function') ? window.scaleEnemyHp(type.baseHp, (typeof currentStageNo === 'number' ? currentStageNo : null)) : type.baseHp;
      trainerGroup.push({ type, hp: scaledHp, maxHp: scaledHp,
        alive: true, isBoss: false, mesh: null,
        isTrainerBattle: true,
        trainerKey: (seedEnemy as any).trainerKey,
        trainerName: (seedEnemy as any).trainerName,
        trainerGender: (seedEnemy as any).trainerGender,
        trainerPalette: (seedEnemy as any).trainerPalette,
        trainerWinLines: (seedEnemy as any).trainerWinLines,
        atkDebuffMult: 1, atkDebuffTurns: 0, bound: false,
      } as BattleEnemy);
    }
    // 2026/12/08 追加: トレーナー本人もバトルに参加する(ユーザーの指定)。
    // 支援役として、味方モンスターを回復しながら戦う。強さはその場所の敵の平均に寄せる
    // (HPは平均の1.6倍で粘り強く、攻撃は平均の0.7倍)。捕獲は不可、経験値・コインは出さない。
    const localTypes = partyTypes.filter(Boolean);
    const avgHp = localTypes.reduce((a: number, t: any) => a + (t.baseHp || 0), 0) / Math.max(1, localTypes.length);
    const avgAtk = localTypes.reduce((a: number, t: any) => a + (t.atk || 0), 0) / Math.max(1, localTypes.length);
    const trainerGender = (seedEnemy as any).trainerGender === 'girl' ? 'girl' : 'boy';
    const trainerPaletteKey = (seedEnemy as any).trainerPalette;
    const trainerType: any = {
      name: (seedEnemy as any).trainerName || 'トレーナー',
      color: 0x2f6fd0,
      build: () => {
        const palettes = (window as any).TRAINER_PALETTES || {};
        if (typeof (window as any).buildTrainerModel === 'function') {
          return (window as any).buildTrainerModel({ gender: trainerGender, palette: palettes[trainerPaletteKey] || undefined });
        }
        return new THREE.Group();
      },
      baseHp: Math.max(1, Math.round(avgHp * 1.6)),
      atk: Math.max(1, Math.round(avgAtk * 0.7)),
      catchMod: 0,
      element: 'light',
      fleeResistance: 1,
      moveName: 'おうえんパンチ',
      uncatchable: true,
      isTrainerFighterType: true,
    };
    const trainerHp = (typeof window.scaleEnemyHp === 'function') ? window.scaleEnemyHp(trainerType.baseHp, (typeof currentStageNo === 'number' ? currentStageNo : null)) : trainerType.baseHp;
    trainerGroup.push({ type: trainerType, hp: trainerHp, maxHp: trainerHp,
      alive: true, isBoss: false, mesh: null,
      isTrainerBattle: true,
      isTrainerFighter: true,
      trainerKey: (seedEnemy as any).trainerKey,
      trainerName: (seedEnemy as any).trainerName,
      trainerGender: (seedEnemy as any).trainerGender,
      trainerPalette: (seedEnemy as any).trainerPalette,
      trainerWinLines: (seedEnemy as any).trainerWinLines,
      rewardExpMult: 0, rewardCoinMult: 0,
      atkDebuffMult: 1, atkDebuffTurns: 0, bound: false,
    } as BattleEnemy);
    return trainerGroup;
  }
  // 2026/12/08 追加(フェーズ5): アリーナ戦は相手の編成スナップショットで出す。
  // 各敵は arenaStats(HP・攻撃力)を持ち、経験値・コインの通常報酬は出さない
  // (報酬はアリーナ結果記録の応答で別途付与する)。
  // 2026/12/08 変更(アリーナ作り直しC): 相手本人の技・MP・速さ・進化・お絵かき再現を
  // 持つ敵オブジェクト(onlineBuildArenaEnemy)をそのまま使う。旧形式の
  // {type,hp,maxHp} だけの編成でも壊れないよう、欠けた項目は既定値で補う。
  if (Array.isArray((seedEnemy as any).arenaParty) && (seedEnemy as any).arenaParty.length > 0) {
    const arenaGroup = [seedEnemy];
    const members = (seedEnemy as any).arenaParty;
    for (let i = 1; i < members.length; i++) {
      const member = members[i];
      arenaGroup.push({ ...member,
        alive: true, isBoss: false, mesh: null,
        isArenaBattle: true,
        arenaMatchId: (seedEnemy as any).arenaMatchId,
        arenaOpponentName: (seedEnemy as any).arenaOpponentName,
        arenaSkill: member.arenaSkill ?? null,
        arenaMp: (typeof member.arenaMp === 'number') ? member.arenaMp : ((typeof member.arenaMaxMp === 'number') ? member.arenaMaxMp : 0),
        // loop6: 未設定は undefined のまま(0に化けさせると最大MP0と区別できない)
        arenaMaxMp: (typeof member.arenaMaxMp === 'number') ? member.arenaMaxMp : undefined,
        rewardExpMult: 0, rewardCoinMult: 0,
        atkDebuffMult: 1, atkDebuffTurns: 0, bound: false,
      } as BattleEnemy);
    }
    return arenaGroup;
  }
  // 2026/12/06 追加: 海上の敵船との戦闘は、海域ごとに決めた編成 (seaParty) で出す。
  // trainerParty と同じ作法で、全員に isSeaEncounter を付けて勝利処理が働くようにする。
  if (Array.isArray((seedEnemy as any).seaParty) && (seedEnemy as any).seaParty.length > 0) {
    const partyTypes = (seedEnemy as any).seaParty;
    const seaGroup = [seedEnemy];
    for (let i = 1; i < partyTypes.length; i++) {
      const type = partyTypes[i];
      const scaledHp = (typeof window.scaleEnemyHp === 'function') ? window.scaleEnemyHp(type.baseHp) : type.baseHp;
      seaGroup.push({ type, hp: scaledHp, maxHp: scaledHp,
        alive: true, isBoss: false, mesh: null,
        isSeaEncounter: true,
        seaAreaId: (seedEnemy as any).seaAreaId,
        atkDebuffMult: 1, atkDebuffTurns: 0, bound: false,
      } as BattleEnemy);
    }
    return seaGroup;
  }
  // ステージ固有のイベント敵は、通常のランダム増援ではなく指定数の同じ敵で出す。
  if (typeof (seedEnemy as any).eventGroupSize === 'number') {
    const count = Math.max(1, Math.floor((seedEnemy as any).eventGroupSize));
    const eventGroup = [seedEnemy];
    for (let i = 1; i < count; i++) {
      const type = seedEnemy.type;
      // 2026/12/02(タスクC): 雑魚のHPは ENEMY_HP_MULT(1.3倍)でまとめて調整する。
      const scaledHp = (typeof window.scaleEnemyHp === 'function') ? window.scaleEnemyHp(type.baseHp, (typeof currentStageNo === 'number' ? currentStageNo : null)) : type.baseHp;
      eventGroup.push({ type, hp: scaledHp, maxHp: scaledHp,
        alive: true, isBoss: false, mesh: null,
        isGuardBoss: !!seedEnemy.isGuardBoss,
        atkDebuffMult: 1, atkDebuffTurns: 0, bound: false,
        eventStoryKey: (seedEnemy as any).eventStoryKey,
        // 2026/12/07 追加(ステージ2もち兵隊): 逃走できるイベント敵の印を全員に付ける
        // (逃走判定は生存中のボス級を全員見るため、先頭だけでは足りない)。
        fleeableEvent: !!(seedEnemy as any).fleeableEvent,
        // 2026/12/10 追加(逃走フラグ棚卸し): 汎用イベント戦の印も編成の全員に付ける
        isEventBattle: !!(seedEnemy as any).isEventBattle,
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
  // loop12: 衛兵隊長・旧ボス中ボス(isBoss が立たないボス種の守り配置)は
  // 増援の同種抽選に入ると、捕獲ロックもボス補正も無い同名コピーが
  // 初回から捕獲できていた(約38%)。人数は変えず、増援は雑魚プール
  // (ボス種を含まない)からだけ選ぶ。
  const seedIsBossSpeciesGuard = !!((seedEnemy as any).isGuardBoss || (seedEnemy as any).isOldBossMidboss)
    && typeof (window as any).isBossSpeciesForCapture === 'function'
    && (window as any).isBossSpeciesForCapture(seedEnemy);
  for (let i = 0; i < extraCount; i++) {
    const type = (!seedIsBossSpeciesGuard && Math.random() < 0.6)
      ? seedEnemy.type
      : (enemyTypes ? enemyTypes[mobPool[Math.floor(Math.random() * mobPool.length)]] : seedEnemy.type);
    // 2026/12/02(タスクC): 雑魚のHPは ENEMY_HP_MULT(1.3倍)でまとめて調整する。
    const scaledHp = (typeof window.scaleEnemyHp === 'function') ? window.scaleEnemyHp(type.baseHp, stageNo) : type.baseHp;
    group.push({
      type, hp: scaledHp, maxHp: scaledHp,
      alive: true, isBoss: false, mesh: null,
      atkDebuffMult: 1, atkDebuffTurns: 0, bound: false,
    });
  }
  // 2026/12/10 追加(無限の島): 増援も階層の強さへ寄せる (先頭は出現時に調整済み)
  if ((seedEnemy as any).isInfiniteEnemy && typeof (window as any).infiniteScaleReinforcement === 'function') {
    for (let i = 1; i < group.length; i++) (window as any).infiniteScaleReinforcement(group[i]);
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

function clearBattleModels(keepDefeating: boolean = false): void {
  // loop9: 戦闘中の再配置(placeBattleModels)では、同じ戦闘で撃破演出中の
  // モデル(defeatingModels)を残す。殻の480msフェードやボスの倒れる演出が
  // 召喚・復活・ココナッツ解除の再配置で即消えしていた。戦闘開始・終了・
  // 対戦の開始/終了は引数なしで全消去する(従来どおり)。
  const keptDefeating = keepDefeating && battleState
    ? defeatingModels.filter(m => !!(m && m.userData && m.userData.defeatAnim
        && m.userData.defeatAnim.battleStateRef === battleState))
    : [];
  const droppedDefeating = defeatingModels.filter(m => !keptDefeating.includes(m));
  const modelsToClear = [...allyModels, ...enemyBattleModels, ...droppedDefeating];
  // 2026/12/03 追加: 巨大ボス(おにぎりロード)の高さフラグも戦闘ごとに消す。
  (window as any).battleGiantBossHeight = 0;
  // 2026/12/14 夜間点検: 戦闘中の再生成(第2形態など)で旧モデルのため光・構え盾が
  // シーンに凍結して残っていた。モデルを消す前に重ね演出も消す。
  // 2026/12/16 モーション点検loop12: 再配置で捨てる旧モデルの overlay rAF を
  // 止める(支援・登場などが古いモデルを動かし続け、終了処理で姿勢を戻すため)。
  if (typeof (window as any).cancelOverlayMotionsForModels === 'function') {
    (window as any).cancelOverlayMotionsForModels(modelsToClear);
  }
  modelsToClear.forEach(m => {
    if (!m || !m.userData) return;
    if (m.userData.chargeGlow && typeof window.setChargeGlow === 'function') window.setChargeGlow(m, false);
    if (m.userData.stanceGlow && typeof window.setStanceGlow === 'function') window.setStanceGlow(m, null);
    // 防御盾はシーン直下なので、モデルを消す前に盾も外す(消去フェード中も含む)
    if (m.userData.defendFrontShield) { removeDefendFrontShieldNode(m.userData.defendFrontShield); m.userData.defendFrontShield = null; }
    if (m.userData.sakuramochiBuffAura) m.userData.sakuramochiBuffAura = null;
    if (typeof m.userData.clearSakuramochiExpressionReturn === 'function') m.userData.clearSakuramochiExpressionReturn();
  });
  // 消去フェード中の防御盾(持ち主が既に外れている分)も残さない。
  // loop9: 残す撃破中モデルの盾だけは一緒に残す。
  defendFrontShieldNodes.forEach((shield: any) => {
    if (shield && shield.userData && keptDefeating.includes(shield.userData._defendShieldModel)) return;
    removeDefendFrontShieldNode(shield);
  });
  allyModels.forEach(m => { battleScene.remove(m); disposeModel(m); });
  allyModels = [];
  enemyBattleModels.forEach(m => { if (m) { battleScene.remove(m); disposeModel(m); } });
  enemyBattleModels = [];
  // 2026/09/03 追加: 前の戦闘の撃破演出が終わりきらないまま次の戦闘に入るケースの保険。
  // loop9: 同じ戦闘の再配置で残す分(keptDefeating)以外はここで消す。
  droppedDefeating.forEach(m => { if (m) { battleScene.remove(m); disposeModel(m); } });
  defeatingModels = keptDefeating;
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

/** 常時武器(2026/12/02 追加): ミニハンマー。柄 + 四角い頭。 */
function buildMiniHammerMesh(): any {
  const grp = new THREE.Group();
  const headMat = new THREE.MeshStandardMaterial({ color: 0x8a93a6, roughness: 0.35, metalness: 0.6 });
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.8 });
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.3, 8), gripMat);
  grip.position.y = 0.05;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.08), headMat);
  head.position.y = 0.24;
  grp.add(head, grip);
  grp.rotation.x = Math.PI * 0.42; // 前方へ構える角度(剣と同じ)
  return grp;
}

/** 常時武器(2026/12/02 追加): ミニ槍。長い柄 + 穂先。 */
function buildMiniSpearMesh(): any {
  const grp = new THREE.Group();
  const shaftMat = new THREE.MeshStandardMaterial({ color: 0x8a6a3a, roughness: 0.7 });
  const tipMat = new THREE.MeshStandardMaterial({ color: 0xe6f2ff, roughness: 0.25, metalness: 0.6 });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.5, 8), shaftMat);
  shaft.position.y = 0.1;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.14, 8), tipMat);
  tip.position.y = 0.4;
  grp.add(shaft, tip);
  grp.rotation.x = Math.PI * 0.42;
  return grp;
}

/** 常時武器(2026/12/02 追加): ミニ杖。柄 + 先の玉。 */
function buildMiniStaffMesh(): any {
  const grp = new THREE.Group();
  const shaftMat = new THREE.MeshStandardMaterial({ color: 0x6a4a2a, roughness: 0.7 });
  const orbMat = new THREE.MeshBasicMaterial({ color: 0xffe680 });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.42, 8), shaftMat);
  shaft.position.y = 0.08;
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 10), orbMat);
  orb.position.y = 0.32;
  grp.add(shaft, orb);
  grp.rotation.x = Math.PI * 0.42;
  return grp;
}

/** 常時武器(2026/12/02 追加): ミニハサミ。交差する2枚の刃 + 持ち手の輪。 */
function buildMiniScissorsMesh(): any {
  const grp = new THREE.Group();
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0xe6f2ff, roughness: 0.25, metalness: 0.6 });
  const gripMat = new THREE.MeshStandardMaterial({ color: 0xc03020, roughness: 0.6 });
  const bladeL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 0.015), bladeMat);
  bladeL.position.set(-0.03, 0.22, 0);
  bladeL.rotation.z = 0.28;
  const bladeR = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 0.015), bladeMat);
  bladeR.position.set(0.03, 0.22, 0);
  bladeR.rotation.z = -0.28;
  const ringL = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.012, 8, 12), gripMat);
  ringL.position.set(-0.05, 0.0, 0);
  const ringR = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.012, 8, 12), gripMat);
  ringR.position.set(0.05, 0.0, 0);
  grp.add(bladeL, bladeR, ringL, ringR);
  grp.rotation.x = Math.PI * 0.42;
  return grp;
}

/** 常時武器(2026/12/02 追加): 種類でミニ武器を作る。 */
function buildMiniWeaponMesh(kind: string): any {
  if (kind === 'hammer') return buildMiniHammerMesh();
  if (kind === 'spear') return buildMiniSpearMesh();
  if (kind === 'staff') return buildMiniStaffMesh();
  if (kind === 'scissors') return buildMiniScissorsMesh();
  return buildMiniSwordMesh();
}

/**
 * 常時武器(2026/12/02 追加): 必殺技の武器から、常時持たせる武器の種類を決める。
 * 剣系→剣、槍系→槍、こん棒系→ハンマー、杖→杖、ハサミ→ハサミ。
 * 素手(拳)・トゲ・盾・ブレスは手に持つ武器ではないので持たない(null)。
 */
function weaponKindForUltimateMotion(motion?: string | null): string | null {
  if (!motion) return null;
  if (motion === 'sword' || motion === 'lavasword' || motion === 'dualblade') return 'sword';
  if (motion === 'naginata' || motion === 'dualspear') return 'spear';
  if (motion === 'breadclub' || motion === 'paddle') return 'hammer';
  if (motion === 'scepter') return 'staff';
  if (motion === 'pincer' || motion === 'goldscissors') return 'scissors';
  return null;
}

/**
 * 常時武器(2026/12/02 追加): 名前から武器の種類を決める。
 * 必殺技の武器が分からないとき(対戦のモデルなど)のフォールバック。
 * ENEMY_TYPES に同じ名前があれば、その必殺技の武器を優先する。
 */
function weaponKindForName(name: string): string | null {
  // 2026/12/13 ユーザー指示: ゴーレム/龍は素材の攻撃モーションがあるので武器を持たせない
  if (name === 'ロックゴーレム' || name === 'おこげ龍') return null;
  const types = (window as any).ENEMY_TYPES || [];
  const entry = types.find((t: any) => t && t.name === name);
  if (entry) {
    const byMotion = weaponKindForUltimateMotion(entry.ultimateMotion);
    if (byMotion) return byMotion;
  }
  if (/騎士|剣|ナイト|ヒーロー|侍|ニンジャ|忍者|海賊|ガード|太刀|鎧武者|武者/.test(name || '')) return 'sword';
  return null;
}

// 2026/12/02 追加: 手足の分別ルール(ざっくり3種類。適当でいいので名前で判定)。
//   'both' … 腕と足をつける(人型・食べ物など、体があるもの)
//   'arms' … 腕だけ。足はつけない(浮いているもの: スライム・おばけ・精霊など)
//   'none' … 手足なし(粒の集まり・とげ球・輪っかなど、付けると不自然なもの)
// 名前で判定するので、進化形(金いくらの大群など)も同じ扱いになる。
// いくらの大群はユーザーの指定で絶対に手足なし。
// 2026/12/03 見直し(dg):
//   ・するめんは触手が脚がわりなので 'none'(触手のほかに足を付けると不自然)。
//   ・モデル内蔵の手足があるキャラ(パイナップル鎧武者・カニ衛兵隊長・
//     カニロードの脚)は、ビルダー側で userData.armL/armR/legL/legR に
//     登録してあるので、ensureModelArmNodes は重ねて付けない(トレーナーモデルと同じ決まり)。
// 2026/12/09 変更(ユーザー指示「丸い球状のキャラは手足ないようにしてほしい」):
//   体が丸い球・玉の集まりのキャラは 'none' に寄せた。対象は名前で判定するので
//   進化形(ビターチョコドロップ・毒きのこぐも・黒蜜大福おばけ等)も同じ扱いになる。
//   ビルダー内蔵の手足(チョコドロップ・大福おばけの腕、シュークリームぼうず等の足)も外した。
//   残した判断: ダークモンブラン(ドレス姿)、
//   カビカビ船長(コート姿)、期限切れ卵兵(盾と内蔵の足がある兵士)、
//   あんぱん地蔵(手を合わせた地蔵の内蔵の前脚)、カニ系(カニの脚と爪)は
//   衣装・装備の一部として手足を残した。主人公の大福おばけ姿は釣り竿を持つため腕を残した。
function limbPolicyFor(name: string): 'both' | 'arms' | 'none' {
  const n = String(name || '');
  if (/いくら|うに大王|ドーナツリング|はなみ団子|分身|するめん|板チョコ|おこげ龍|ロックゴーレム|もち兵隊|ココナッツ/.test(n)) return 'none'; // 2026/12/24: ココナッツ大将軍は丸い実なので手足なし
  if (/ドロップ|のぬし|毒きのこ|おばけ|スライム|ソフトクリーム|たこやき|ハンバーグ|メロンパン|あんぱん|小籠包|シュークリーム|マカロン|梅干し|麹|かき氷|くさりたまご|からあげ|ニワトリ|みかん|甲板員|妖精トリオ|菌王/.test(n)) return 'none';
  if (/ゼリー|ぷよ|ゴースト|雲|ほし|星|炎|火の玉|精霊|の精|ゆらり|妖精/.test(n)) return 'arms';
  return 'both';
}

function ensureModelArmNodes(m: BattleObject3DLike, opts: { name?: string; withWeapon?: boolean; weaponKind?: string | null } = {}): void {
  if (!m) return;
  if (!m.userData) m.userData = {};
  // 2026/12/13 ユーザー指示: ゴーレム/龍(素材・手組みとも)は剣などを持たせない。
  // 既に付いていたら外し、以後の武器付与も止める。手足の自動追加は従来どおり。
  const noHeldWeapon = !!(m.userData.noHeldWeapon || m.userData.bossSkillChargeKind
    || opts.name === 'ロックゴーレム' || opts.name === 'おこげ龍');
  if (noHeldWeapon) {
    m.userData.noHeldWeapon = true;
    if (m.userData.weaponMesh) {
      try { m.userData.weaponMesh.parent?.remove(m.userData.weaponMesh); } catch (e) { /* noop */ }
      m.userData.weaponMesh = null;
    }
    m.userData.weaponKind = null;
    opts = { ...opts, withWeapon: false, weaponKind: null };
  }
  try {
    const needsArmL = !m.userData.armL;
    const needsArmR = !m.userData.armR;
    const needsLegL = !m.userData.legL;
    const needsLegR = !m.userData.legR;
    // 2026/12/02 追加: 分別ルールで手足なしのキャラは何も付けない。
    const policy = (m.userData.isDrawnAllyModel || m.userData.heroForm === 'slime' || m.userData.heroForm === 'golem' || m.userData.heroForm === 'ghost')
      ? 'none' : limbPolicyFor(opts.name || ''); // 描いた味方は名前で手足・武器を足さない
    m.userData.limbPolicy = policy;
    if (policy === 'none') return;
    // 2026/12/02 修正: 以前は腕が2本ともあるとここで return して足が付かなかった。
    // 腕・足の4本すべて揃っているときだけ帰る。
    if (!needsArmL && !needsArmR && !needsLegL && !needsLegR) return;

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

    // 2026/12/02: 浮遊系(arms)は腕の棒を出さず、手だけ肩につける(従来の isBlobLike と同じ見た目)。
    const isBlobLike = policy === 'arms';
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
        // 2026/12/02 追加(常時武器): 必殺技の武器を右手に常時持たせる。
        // weaponKind が無ければ武器なし(withWeapon=true のときは剣)。
        // 2026/12/09 修正(夜間監査): モデル内蔵の武器(刀・葉の剣・槍など)がある場合は
        // そちらを武器として使い、後付けの武器を重ねない。
        const weaponKind = m.userData.weaponMesh ? null : (opts.weaponKind || (opts.withWeapon ? 'sword' : null));
        const weapon = weaponKind ? buildMiniWeaponMesh(weaponKind) : null;
        if (weapon) {
          const weaponScale = Math.max(0.65, Math.min(1.4, rawH * 0.85));
          weapon.scale.set(weaponScale, weaponScale, weaponScale);
          weapon.position.set(hand.position.x, hand.position.y, hand.position.z + handR * 0.5);
          weapon.visible = true;
          pivot.add(weapon);
          m.userData.weaponMesh = weapon;
          m.userData.weaponKind = weaponKind;
        }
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

// ============================================================
// 戦闘の先読み (2026/12/03 追加)
// 戦闘開始の瞬間に重いのは、主に (1)キャラモデルの新規生成(実測: 味方4+敵3で
// 約50ms、おにぎりロード単体で約57ms。いずれもPC上のnode実測で、スマホでは
// 数倍になる見込み) と (2)Three.js のシェーダーのコンパイル(戦闘シーンは戦闘中
// しか描画されないため、セッション最初の戦闘でまとめて発生する)。
// どちらも「そのステージで出る敵」と「今のパーティ」が分かれば探索中に済ませ
// られるので、ステージに入った直後から少しずつ(1体ずつ間隔を空けて)生成し、
// battleScene に一瞬だけ載せてコンパイルまで終わらせてから破棄する。
// 生成したモデル自体は使い回さない(戦闘中に色・透明度・子オブジェクトが変わる
// ため、使い回すと前の戦闘の状態を持ち越す危険がある)。目的はあくまで
// 「シェーダープログラムのコンパイル」と「生成コードの初回実行」を先に終わら
// せることで、戦闘開始時の同期処理は従来どおり(ただし背景は上のキャッシュで
// 軽くなっている)。
// 先読みはステージごとに1回だけ。途中で戦闘が始まったら即座に片付けて中断する。
// ============================================================
let battlePrewarmStage: number | null = null;
let battlePrewarmTimer: any = null;
// 2026/12/03 追加(dc): 先読みが最後まで完了したステージ。戦闘開始時のローディングを
// 出すかどうかの判断に使う(完了していれば速いので出さない)。途中で戦闘が始まって
// 中断された場合は立たない。
let battlePrewarmDoneStage: number | null = null;

/** そのステージの戦闘で出る可能性のある敵の ENEMY_TYPES インデックス一覧 */
function battlePrewarmTypeIndices(stageNo: number): number[] {
  const set = new Set<number>();
  const mobs: number[] | undefined = (typeof STAGE_MOB_TYPE_IDX !== 'undefined') ? STAGE_MOB_TYPE_IDX[stageNo] : undefined;
  if (Array.isArray(mobs)) for (const i of mobs) set.add(i);
  const boss: number | undefined = (typeof STAGE_BOSS_TYPE_IDX !== 'undefined') ? STAGE_BOSS_TYPE_IDX[stageNo] : undefined;
  if (typeof boss === 'number') set.add(boss);
  // STAGE_BOSS_TYPE_IDX に載っていない固定配置のボス類(ステージ9の衛兵隊長、
  // ステージ11のおにぎりロード、ステージ16の菌王たち)は出現ステージ逆引きで補う
  if (typeof MONSTER_HOME_STAGE_EXTRA !== 'undefined') {
    for (const key of Object.keys(MONSTER_HOME_STAGE_EXTRA)) {
      if (MONSTER_HOME_STAGE_EXTRA[Number(key)] === stageNo) set.add(Number(key));
    }
  }
  // 試練ステージ(ステージ10)はステージ1〜9のボスの再戦なので、そのボスも対象にする
  if (stageNo === 10 && typeof STAGE_BOSS_TYPE_IDX !== 'undefined') {
    for (let s = 1; s <= 9; s++) {
      const b = STAGE_BOSS_TYPE_IDX[s];
      if (typeof b === 'number') set.add(b);
    }
  }
  return Array.from(set);
}

function cancelBattlePrewarm(): void {
  if (battlePrewarmTimer != null) {
    clearTimeout(battlePrewarmTimer);
    battlePrewarmTimer = null;
  }
}

function prewarmBattleForStage(stageNo: number): void {
  try {
    if (typeof THREE === 'undefined' || !battleScene || !battleRenderer) return;
    if (battleState) return; // 戦闘中は何もしない
    if ((window as any).isRoomBattlePresentationActive) return; // 対戦中もしない
    if (battlePrewarmStage === stageNo) return; // このステージは先読み済み(または実行中)
    battlePrewarmStage = stageNo;
    battlePrewarmDoneStage = null; // 新しいステージの先読みが始まるので完了フラグを落とす
    cancelBattlePrewarm();

    // 背景画像があるステージ(ステージ9)は、画像テクスチャも先に読み込んでおく
    // (読み込み自体は非同期で、戦闘開始時の applyBattleBgImage がキャッシュを使う)
    const bgUrl: string | null = (typeof STAGE_BG_IMAGES !== 'undefined') ? (STAGE_BG_IMAGES[stageNo] ?? null) : null;
    if (bgUrl) loadBattleBgTexture(bgUrl).catch(() => { /* 読めなくても戦闘開始時に再試行される */ });

    // ---- 先読みするモデル生成ジョブを集める ----
    interface PrewarmJob { key: any; invoke: () => any; outline: number; accent: number; }
    const jobs: PrewarmJob[] = [];
    const pushJob = (key: any, invoke: () => any, outline: number, accent: number): void => {
      if (typeof invoke !== 'function') return;
      if (jobs.some((j) => j.key === key)) return; // 同じ生成関数は1回だけ
      jobs.push({ key, invoke, outline, accent });
    };
    // 敵: そのステージの雑魚+ボス
    if (typeof ENEMY_TYPES !== 'undefined') {
      for (const idx of battlePrewarmTypeIndices(stageNo)) {
        const t: any = ENEMY_TYPES[idx];
        if (t && typeof t.build === 'function') {
          pushJob(t.build, () => t.build(), 0x2d2030, 0xffd9a0);
        }
      }
    }
    // 味方: 今のパーティ全員(進化している個体は進化後の姿で)
    const fighters: any[] = (typeof (window as any).getAllFighters === 'function')
      ? ((window as any).getAllFighters() || []) : [];
    let trainerHandled = false;
    for (const f of fighters) {
      if (!f) continue;
      if (f.isTrainer) {
        // 主人公は戦闘配置と同じ生成関数(buildHeroModel=形態の生成入口)で1回だけ
        if (!trainerHandled && typeof (window as any).buildHeroModel === 'function') {
          trainerHandled = true;
          const bhm: any = (window as any).buildHeroModel;
          const trainerArg = (window as any).TRAINER;
          pushJob(bhm, () => bhm(trainerArg), 0x272447, 0xfff2cf);
        }
        continue;
      }
      const tr: any = f.typeRef;
      if (!tr) continue;
      if (f.evolved && typeof tr.evolvedBuild === 'function') {
        pushJob(tr.evolvedBuild, () => tr.evolvedBuild({ ally: true }), 0x272447, 0xfff2cf);
      } else if (typeof tr.build === 'function') {
        pushJob(tr.build, () => tr.build({ ally: true }), 0x272447, 0xfff2cf);
      }
    }
    if (jobs.length === 0) return;

    // ---- 1体ずつ間隔を空けて生成し、最後にまとめてコンパイルする ----
    const warmModels: any[] = [];
    let jobIdx = 0;
    const cleanupWarmModels = (): void => {
      for (const m of warmModels) {
        battleScene.remove(m);
        disposeModel(m);
      }
      warmModels.length = 0;
    };
    const battleStarted = (): boolean =>
      !!battleState || !!(window as any).isRoomBattlePresentationActive;
    const finishPrewarm = (): void => {
      battlePrewarmTimer = null;
      if (warmModels.length === 0) return;
      if (battleStarted()) { cleanupWarmModels(); return; }
      for (const m of warmModels) battleScene.add(m);
      try {
        if (typeof battleRenderer.compile === 'function') battleRenderer.compile(battleScene, battleCamera);
      } catch (e) { /* コンパイルできなくても本番の描画で従来どおり行われる */ }
      try {
        if (battleComposer && typeof battleComposer.render === 'function') battleComposer.render();
      } catch (e) { /* 同上 */ }
      battlePrewarmDoneStage = stageNo; // 2026/12/03 追加(dc): 先読み完了。戦闘開始時のローディングを出さなくてよい。
      cleanupWarmModels();
    };
    const stepPrewarm = (): void => {
      battlePrewarmTimer = null;
      // 戦闘が始まっていたら、作った分を片付けて中断する
      if (battleStarted()) { cleanupWarmModels(); return; }
      if (jobIdx >= jobs.length) { finishPrewarm(); return; }
      const job = jobs[jobIdx++];
      try {
        const model = job.invoke();
        if (model) {
          // 戦闘配置と同じ enhance を通し、マテリアルの種類を本番とそろえる
          if (typeof enhanceCharacterModel === 'function') {
            try { enhanceCharacterModel(model, { outlineColor: job.outline }); } catch (e) { /* noop */ }
          }
          warmModels.push(model);
        }
      } catch (e) { /* 1体失敗しても先読み全体は止めない */ }
      battlePrewarmTimer = setTimeout(stepPrewarm, 40);
    };
    battlePrewarmTimer = setTimeout(stepPrewarm, 350);
  } catch (e) { /* 先読みは失敗してもゲーム本体に影響させない */ }
}
(window as any).prewarmBattleForStage = prewarmBattleForStage;
(window as any).cancelBattlePrewarm = cancelBattlePrewarm;

// 2026/12/03 追加(dc): そのステージの戦闘の先読みが完了しているか(戦闘開始時の
// ローディングを出すかどうかの判断に使う)。
function isBattlePrewarmedForStage(stageNo: number | null): boolean {
  return battlePrewarmDoneStage === stageNo;
}
(window as any).isBattlePrewarmedForStage = isBattlePrewarmedForStage;

/** 2026/12/09 追加: キャラごとのモーション・演出のため、モデルに「誰か」を覚えさせる。
 * battle-effects.ts のプロファイル解決がこの印を見て、敵でも味方でも同じ動きにする。
 * battle-effects はこのファイルより後に読み込まれるが、戦闘開始時には読み込み済み。 */
function tagCharacterMotionIdentity(mesh: any, identityInput: any): void {
  if (!mesh || !mesh.userData) return;
  try {
    if (typeof (window as any).resolveCharacterMotionIdentity === 'function') {
      const id = (window as any).resolveCharacterMotionIdentity(identityInput);
      if (id && id.name) mesh.userData.motionCharacterName = id.name;
      if (id && typeof id.typeIndex === 'number' && id.typeIndex >= 0) mesh.userData.enemyTypeIdx = id.typeIndex;
    }
    if (typeof (window as any).getCharacterMotionProfile === 'function') {
      mesh.userData.characterMotionProfile = (window as any).getCharacterMotionProfile(identityInput);
    }
    if (typeof (window as any).registerMotionParts === 'function') {
      (window as any).registerMotionParts(mesh);
    }
  } catch (e) { /* 印付けに失敗しても戦闘は続ける(演出側が名前から解決する) */ }
}

/**
 * 2026/12/16 追加: 戦闘モデルから足元の輪(モデル生成時のオーラ輪・
 * アクセント光輪・装備★5の黄金輪)を取り除く。接地影は残す。
 * フィールド・図鑑など戦闘外のモデルには触れない。
 */
function stripBattleFootRings(model: any): void {
  if (!model || typeof model.traverse !== 'function') return;
  const targets: any[] = [];
  model.traverse((o: any) => {
    if (!o || o === model) return;
    const ud = o.userData || {};
    if (ud.isFootAuraRing || ud.equipmentAura
      || o.name === 'character-accent-ring' || o.name === 'foot-aura-ring') {
      targets.push(o);
    }
  });
  for (const o of targets) {
    if (o.parent) o.parent.remove(o);
    if (o.geometry && typeof o.geometry.dispose === 'function') o.geometry.dispose();
    const mat = o.material;
    if (Array.isArray(mat)) mat.forEach((m: any) => { if (m && typeof m.dispose === 'function') m.dispose(); });
    else if (mat && typeof mat.dispose === 'function') mat.dispose();
  }
  if (model.userData && model.userData.characterPresentation) {
    delete model.userData.characterPresentation.aura;
  }
}
(window as any).stripBattleFootRings = stripBattleFootRings;

function placeBattleModels(): void {
  // loop9: 再配置(召喚・分身・復活・形態変化・ココナッツ解除等)で全モデルを
  // 作り直すとき、進行中のモーションが持ち主ごとに消えて定位置・待機姿勢へ
  // 瞬間移動していた。coverAnim だけでなく攻撃・被弾・着地・防御・反撃・
  // まねる・ため開始・入場・勝利・連携・ボス技溜めと常駐ブレンド(強調・
  // 対象・コマンド・ため拡大/震え等)を旧モデルから新モデルへ引き継ぐ。
  // 時刻・長さ・着弾はそのまま。定位置(baseX/baseZ)は新しい配置へ寄せ、
  // 入場の大きさは新しい基準倍率へ換算する。形態が変わった本人(プロファイル
  // 名・ボス名が変わった個体)は引き継がない(新しい姿で入場し直す)。
  const CARRY_ANIM_KEYS = ['coverAnim', 'coverGatherAnim', 'atkAnim', 'hitAnim',
    'settleAnim', 'defendAnim', 'counterAnim', 'mimicAnim', 'chargeStartAnim',
    'enterAnim', 'victoryAnim', 'coopAnim', 'bossSkillChargeAnim'];
  const CARRY_RESIDENT_KEYS = ['_highlightFactorValue', '_highlightZValue',
    '_targetBlend', '_commandBlend', '_chargeFactor', '_chargeTrembleBlend',
    '_residentScaleFactor', '_residentZOffset', '_chargePartBlend',
    '_sakuramochiSadGripBlend', '_emberAwakenedBlend',
    'highlighted', 'highlightFactor', 'highlightZOffset', 'isTargeted',
    'isCommandActive', 'chargeScale', 'chargeTremble', '_shieldIdleDeviation'];
  // loop12: 素材クリップの内部状態と常駐表示の開始時刻・濃さ・構えが
  // 再配置で初期化され、攻撃クリップが最初から再生し直したり(着弾の山が
  // 二度来る・待機復帰が遅れる)、龍の溜め/咆哮や主人公クリップが消え、
  // ため光・構え盾・防御盾・頭上アイコン・桜オーラが一瞬消えていた。
  const CLIP_CARRY_DEFS = [
    { mixer: 'foodMixer', actions: 'foodActions', current: 'foodCurrent', currentName: '' },
    { mixer: 'golemMixer', actions: 'golemActions', current: 'golemCurrent', currentName: '' },
    { mixer: 'behemothMixer', actions: 'behemothActions', current: 'behemothCurrent', currentName: '' },
    { mixer: 'blockyMixer', actions: 'blockyActions', current: 'blockyCurrent', currentName: '' },
    { mixer: 'dragonMixer', actions: 'dragonActions', current: '', currentName: 'dragonCurrentClip' },
  ];
  const CARRY_CLIP_STATE_KEYS = ['foodPlayedFor', 'foodSpeedRestoreMs', 'foodLastMs',
    'golemPlayedFor', 'golemSkillReleaseAt', 'golemSkillReleaseMs', 'golemLastMs',
    'behemothPlayedFor', 'behemothLastMs', 'bossChargeGlowAt',
    'dragonQueue', 'dragonCharging', 'dragonRoarUntil', 'dragonRoarStart',
    'dragonRoarKind', 'dragonRoarDurationMs', 'dragonSkillChargeUntil',
    'dragonCharge', 'dragonRoar', 'dragonAtkSeen', 'dragonUltSeen',
    'dragonBreathSeen', 'dragonEnterSeen', 'dragonHitSeen',
    'dragonRoarSeen', 'dragonChargeSeen', 'dragonSupportChargeSeen',
    'blockyMixerPaused'];
  interface CarryEntry {
    anims: Record<string, any>; resident: Record<string, any>;
    profileName: string; bossName: string;
    oldBaseX: number; oldBaseZ: number; oldBaseScale: number;
    supportResume: any;
    reactionResume: any; // loop10: 受け側反応の尾も引き継ぐ
    clipSnaps: any[]; clipState: Record<string, any>; residentSeed: any; // loop12
  }
  const carryByOwner = new Map<any, CarryEntry>();
  [...allyModels, ...enemyBattleModels].forEach((old: any) => {
    const owner = old && old.userData ? (old.userData.fighter || old.userData.enemy) : null;
    if (!owner || !old.userData) return;
    const anims: Record<string, any> = {};
    CARRY_ANIM_KEYS.forEach((k) => { if (old.userData[k]) anims[k] = old.userData[k]; });
    const resident: Record<string, any> = {};
    CARRY_RESIDENT_KEYS.forEach((k) => {
      if (typeof old.userData[k] !== 'undefined') resident[k] = old.userData[k];
    });
    // loop12: 現在再生中の素材クリップ(名前・経過・速度・ループ)を控える
    const clipSnaps: any[] = [];
    CLIP_CARRY_DEFS.forEach((def) => {
      const actions = old.userData[def.actions];
      if (!actions || !old.userData[def.mixer]) return;
      let clipName = def.currentName ? String(old.userData[def.currentName] || '') : '';
      let action = clipName ? actions[clipName] : old.userData[def.current];
      if (!clipName && action) {
        const hit = Object.entries(actions).find(([, v]) => v === action);
        if (hit) clipName = hit[0];
      }
      if (!action || !clipName) return;
      clipSnaps.push({
        mixer: def.mixer, actions: def.actions, current: def.current,
        currentName: def.currentName, clipName,
        time: typeof action.time === 'number' ? action.time : 0,
        timeScale: typeof action.timeScale === 'number' ? action.timeScale : 1,
        loop: action.loop, repetitions: action.repetitions,
        clamp: !!action.clampWhenFinished,
      });
    });
    const clipState: Record<string, any> = {};
    CARRY_CLIP_STATE_KEYS.forEach((k) => {
      if (typeof old.userData[k] !== 'undefined') clipState[k] = old.userData[k];
    });
    // loop12: 常駐表示の濃さ・構え・開始時刻の種(新モデル側で消費する)
    const residentSeed: any = {};
    const cg = old.userData.chargeGlow;
    if (cg) residentSeed.charge = {
      start: cg.start, lastSpawn: cg.lastSpawn, lastPulseSound: cg.lastPulseSound,
      pulseStep: cg.pulseStep, poseBlend: cg.poseBlend,
      lastPoseArmL: cg.lastPoseArmL, lastPoseArmR: cg.lastPoseArmR,
      lastPoseParts: cg.lastPoseParts,
    };
    const sg = old.userData.stanceGlow;
    if (sg) residentSeed.stance = {
      kind: sg.kind, start: sg.start, poseBlend: sg.poseBlend,
      weaponPoseCur: sg.weaponPoseCur, flashStart: sg.flashStart,
    };
    const iconNode = old.userData.statusOverheadIcon;
    if (iconNode && iconNode.userData && iconNode.userData._residentDisplay
      && typeof iconNode.userData._residentDisplay.value === 'number') {
      residentSeed.iconValue = iconNode.userData._residentDisplay.value;
    }
    const shieldNode = old.userData.defendFrontShield;
    if (shieldNode && shieldNode.userData && shieldNode.userData._residentDisplay
      && typeof shieldNode.userData._residentDisplay.value === 'number') {
      residentSeed.shieldValue = shieldNode.userData._residentDisplay.value;
    }
    const aura = old.userData.sakuramochiBuffAura;
    if (aura && aura.userData && typeof aura.userData.start === 'number') {
      residentSeed.auraStart = aura.userData.start;
    }
    if (typeof old.userData.sakuramochiFlowerBlend === 'number') {
      residentSeed.flowerBlend = old.userData.sakuramochiFlowerBlend;
    }
    if (!Object.keys(anims).length && !Object.keys(resident).length
      && !clipSnaps.length && !Object.keys(residentSeed).length
      && !old.userData._supportMotionResume && !old.userData._supportReactionResume) return;
    carryByOwner.set(owner, {
      anims, resident,
      profileName: String((old.userData.characterMotionProfile || {}).name || ''),
      bossName: String(old.userData.bossName || ''),
      oldBaseX: typeof old.userData.baseX === 'number' ? old.userData.baseX : old.position.x,
      oldBaseZ: typeof old.userData.baseZ === 'number' ? old.userData.baseZ : old.position.z,
      oldBaseScale: typeof old.userData.baseScale === 'number' && old.userData.baseScale > 0
        ? old.userData.baseScale : 1,
      supportResume: old.userData._supportMotionResume || null,
      reactionResume: old.userData._supportReactionResume || null,
      clipSnaps, clipState, residentSeed,
    });
  });
  const newModelByOwner = new Map<any, any>();
  const pendingTargetRebind: any[] = [];
  const reattachCarried = (m: any, owner: any) => {
    if (owner && m) newModelByOwner.set(owner, m);
    const carry = owner ? carryByOwner.get(owner) : null;
    if (!carry || !m || !m.userData) return;
    const newProfileName = String((m.userData.characterMotionProfile || {}).name || '');
    const formChanged = (carry.profileName && newProfileName && carry.profileName !== newProfileName)
      || (carry.bossName && m.userData.bossName && carry.bossName !== String(m.userData.bossName));
    if (formChanged) return; // 形態変化した本人は新しい姿の入場に任せる
    // 常駐ブレンドは現在値をそのまま移す(目標への寄せは新モデルで続く)。
    // PrevMs は移さない: 初回フレームの経過0で現在値を保つ。
    Object.entries(carry.resident).forEach(([k, v]) => { m.userData[k] = v; });
    // loop12: クリップ発火済み印・溜め予約・龍の順番待ち等をそのまま移し、
    // 現在クリップを経過時間の位置から再開する(最初から再生し直さない)。
    Object.entries(carry.clipState || {}).forEach(([k, v]) => { m.userData[k] = v; });
    if (carry.residentSeed && Object.keys(carry.residentSeed).length) {
      m.userData._residentSeed = carry.residentSeed;
    }
    (carry.clipSnaps || []).forEach((snap: any) => {
      const actions = m.userData[snap.actions];
      const mixer = m.userData[snap.mixer];
      if (!actions || !mixer) return;
      const action = actions[snap.clipName];
      if (!action) return;
      Object.values(actions).forEach((a: any) => {
        if (a && a !== action && typeof a.stop === 'function') a.stop();
      });
      action.reset();
      action.enabled = true;
      if (typeof action.setLoop === 'function') action.setLoop(snap.loop, snap.repetitions);
      action.clampWhenFinished = snap.clamp;
      action.timeScale = snap.timeScale;
      const dur = action.getClip && action.getClip() ? action.getClip().duration : 0;
      action.time = dur > 0 ? Math.min(snap.time, Math.max(0, dur - 0.001)) : snap.time;
      if (typeof action.setEffectiveWeight === 'function') action.setEffectiveWeight(1);
      action.play();
      if (snap.current) m.userData[snap.current] = action;
      if (snap.currentName) m.userData[snap.currentName] = snap.clipName;
      // 一回再生クリップの終了→待機復帰を付け直す(龍は順番待ちが担う)
      const loopOnce = typeof THREE !== 'undefined' && snap.loop === (THREE as any).LoopOnce;
      if (loopOnce && snap.mixer !== 'dragonMixer'
        && !/death|die|defeat/i.test(snap.clipName)
        && typeof mixer.addEventListener === 'function') {
        const idleEntry = Object.entries(actions).find(([name]) => /idle/i.test(name));
        if (idleEntry) {
          const idleAction: any = idleEntry[1];
          const onFinished = (ev: any) => {
            if (ev && ev.action && ev.action !== action) return;
            if (typeof mixer.removeEventListener === 'function') {
              mixer.removeEventListener('finished', onFinished);
            }
            idleAction.reset();
            idleAction.enabled = true;
            if (typeof idleAction.setLoop === 'function' && typeof THREE !== 'undefined') {
              idleAction.setLoop((THREE as any).LoopRepeat, Infinity);
            }
            idleAction.clampWhenFinished = false;
            idleAction.timeScale = 1;
            idleAction.play();
            if (snap.current) m.userData[snap.current] = idleAction;
            if (snap.currentName) m.userData[snap.currentName] = idleEntry[0];
          };
          mixer.addEventListener('finished', onFinished);
          if (snap.mixer === 'blockyMixer') m.userData.blockyFinishedListener = onFinished;
        }
      }
    });
    const ownerDown = typeof owner.hp === 'number' && owner.hp <= 0;
    if (ownerDown) return; // ひんし・撃破側は最終姿勢を優先し、進行中モーションは移さない
    const dx = carry.oldBaseX - m.userData.baseX;
    const dz = carry.oldBaseZ - m.userData.baseZ;
    Object.entries(carry.anims).forEach(([k, a]) => {
      if (!a || typeof a !== 'object') return;
      if (k === 'coverAnim' || k === 'coverGatherAnim') {
        // 行き先(toX/toZ)と時刻はそのまま、始点は新しい定位置へ寄せる
        a.fromX = m.userData.baseX; a.fromZ = m.userData.baseZ;
        a.armLBaseX = m.userData.armL ? m.userData.armL.rotation.x : 0;
        a.armRBaseX = m.userData.armR ? m.userData.armR.rotation.x : 0;
        a.leader = m; a.group = [m];
      } else if (k === 'atkAnim') {
        a.baseX = m.userData.baseX; a.baseZ = m.userData.baseZ;
        // 踏み込みの到着点は絶対位置を保つ(定位置のずれぶん移動量を補正)
        if (typeof a.travelX === 'number') a.travelX += dx;
        if (typeof a.travelZ === 'number') a.travelZ += dz;
        if (m.userData.characterMotionProfile) a.characterProfile = m.userData.characterMotionProfile;
        if (a.meta && a.meta.targetMesh) pendingTargetRebind.push(a);
        // 上書きブレンドの控えは旧モデルのパーツ参照を含むため移さない
        delete a.overwriteBlend;
      } else if (k === 'enterAnim') {
        // 入場の開始・終了の大きさを新しい基準倍率へ換算する
        const ratio = (typeof a.to === 'number' && a.to > 0) ? a.from / a.to : 0.15;
        a.to = m.userData.baseScale;
        a.from = a.to * ratio;
        if (m.scale && typeof m.scale.setScalar === 'function') {
          const t = Math.min(1, Math.max(0, (battleNow() - a.start) / Math.max(1, a.duration)));
          const ease = 1 - Math.pow(1 - t, 3);
          m.scale.setScalar((a.from + (a.to - a.from) * ease)
            * (typeof m.userData._residentScaleFactor === 'number' ? m.userData._residentScaleFactor : 1));
        }
      } else if (k === 'coopAnim') {
        if (a.ctx) {
          a.ctx.baseX = m.userData.baseX; a.ctx.baseZ = m.userData.baseZ;
          a.ctx.baseScale = m.userData.baseScale;
        }
      } else if (k === 'counterAnim' || k === 'mimicAnim' || k === 'chargeStartAnim') {
        a.armLBaseX = m.userData.armL ? m.userData.armL.rotation.x : 0;
        a.armRBaseX = m.userData.armR ? m.userData.armR.rotation.x : 0;
        if (a.startPartPose && (!Array.isArray(m.userData.motionParts)
            || !Array.isArray(a.startPartPose.parts)
            || a.startPartPose.parts.length !== m.userData.motionParts.length)) {
          delete a.startPartPose;
        }
      } else if (k === 'hitAnim' || k === 'defendAnim') {
        if (a.startPartPose && (!Array.isArray(m.userData.motionParts)
            || !Array.isArray(a.startPartPose.parts)
            || a.startPartPose.parts.length !== m.userData.motionParts.length)) {
          delete a.startPartPose;
        }
      }
      m.userData[k] = a;
    });
    // loop9: 支援技の overlay は経過時間を保って新モデルで再開する。
    // 開始し直すと発動の山が二度来るため、残り時間だけを再生する。
    const resume = carry.supportResume;
    if (resume && typeof resume.start === 'number' && typeof resume.duration === 'number') {
      const elapsed = battleNow() - resume.start;
      if (elapsed >= 0 && elapsed < resume.duration
        && typeof (window as any).triggerSupportSkillMotion === 'function') {
        (window as any).triggerSupportSkillMotion(m, resume.role || 'buff',
          resume.skillName || undefined, { resumeElapsedMs: elapsed });
      }
    }
    // loop10: 受け側反応(回復・バフ等の跳ね)も経過時間を保って再開する。
    // 協力同期・ココナッツ解除等の再配置で反応の尾が切れて定位置へ跳んでいた。
    const reactionResume = carry.reactionResume;
    if (reactionResume && typeof reactionResume.start === 'number'
      && typeof reactionResume.duration === 'number') {
      const reactionElapsed = battleNow() - reactionResume.start;
      if (reactionElapsed >= 0 && reactionElapsed < reactionResume.duration
        && typeof (window as any).triggerSupportTargetReaction === 'function') {
        (window as any).triggerSupportTargetReaction(m, reactionResume.role || 'buff',
          { resumeElapsedMs: reactionElapsed });
      }
    }
    // 待機へ戻る最初のフレームで、待機復帰ブレンドが新モデルの現在姿勢から
    // 始まるよう非待機として印を付ける(引き継いだモーション終了時の跳び防止)
    m.userData._idleReturnWasIdle = false;
  };
  clearBattleModels(true); // loop9: 同じ戦闘の撃破演出中モデルは残す
  // 2026/12/03 追加: この戦闘に巨大ボス(おにぎりロード)がいる場合、その実寸(ワールド高さ)を
  // 覚えておき、最後に window.battleGiantBossHeight へ渡す(カメラの引き具合に使う)。
  let giantBossWorldHeight = 0;
  const getFightersFn = window.getAllFighters;
  const fighters: any[] = typeof getFightersFn === 'function' ? getFightersFn() : [];
  const n        = fighters.length;
  // 2026/12/10 追加(協力16体の画面崩れ修正): 味方7体以上は前後2列に分ける。
  // 16体を1列に並べると間隔0.29まで潰れてモデル同士が重なり、ボスも隠れていた。
  // 数値・行動順・当たり判定は変えず、立ち位置(baseX/baseZ)と少しの縮小だけを変える。
  const twoRows = n >= 7;
  const rowCount = twoRows ? Math.ceil(n / 2) : Math.max(n, 1);
  const spacing  = twoRows
    ? Math.min(1.05, 6.4 / rowCount)
    : Math.min(1.05, 4.6 / Math.max(n, 1));
  const crowdScale = n > 12 ? 0.78 : n > 8 ? 0.88 : 1;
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
    // 2026/12/05 変更: 主人公の生成は buildHeroModel(形態の生成入口)に集約。スライム型もここを通る
    const heroModel = (isTrainer && typeof window.buildHeroModel === 'function') ? window.buildHeroModel(f) : null;
    const blockyHero = (!heroModel && isTrainer && typeof window.buildBlockyHeroModel === 'function') ? window.buildBlockyHeroModel({ fighter: f }) : null;
    const m = heroModel ? heroModel : blockyHero ? blockyHero : isTrainer
      ? (typeof buildTrainerFn === 'function' ? buildTrainerFn({ clothed: !!(f.equips && f.equips['服']), hatless: !!(f.equips && f.equips['頭']), bootless: !!(f.equips && f.equips['足']), appearance: f.appearance, gender: f.gender }) : new THREE.Object3D())
      : (f.evolved && f.typeRef && f.typeRef.evolvedBuild ? f.typeRef.evolvedBuild({ ally: true }) : (f.typeRef ? f.typeRef.build({ ally: true }) : new THREE.Object3D()));
    // 2026/12/16 変更: 戦闘では足元のアクセント光輪を付けない。
    if (typeof window.enhanceCharacterModel === 'function') window.enhanceCharacterModel(m, { outlineColor: 0x272447 });
    if (typeof window.attachEquipmentVisuals === 'function') window.attachEquipmentVisuals(m, f);
    if (typeof window.getFreshnessTintHex === 'function') {
      const tint = window.getFreshnessTintHex(f);
      if (tint && typeof window.applyColorVariantToMesh === 'function') {
        window.applyColorVariantToMesh(m, tint.colorHex, tint.emissiveHex, tint.intensity);
      }
    }

    let calculatedScale = defaultAllyScale;
    // 2026/12/02 追加(F): 頭上アイコン用にモデルの頭のローカルYを覚えておく
    // (Box3はスケール適用前のローカル座標で測る。武器はこの後で付くが、頭より上に来ない)
    let allyTopY = 1;
    if (isTrainer) {
      calculatedScale = trainerBattleScale;
      const trainerBox = new THREE.Box3().setFromObject(m);
      if (Number.isFinite(trainerBox.max.y)) allyTopY = trainerBox.max.y;
    } else {
      // 仲間モンスター: 元モデルの高さを測り、極端な大小差をマイルドに補正。
      const box = new THREE.Box3().setFromObject(m);
      const measuredAlly = m.userData.measuredSize;
      const rawH = measuredAlly ? measuredAlly.height : box.max.y - box.min.y;
      if (measuredAlly) allyTopY = measuredAlly.bottom + measuredAlly.height;
      else if (Number.isFinite(box.max.y)) allyTopY = box.max.y;
      if (Number.isFinite(rawH) && rawH > 0.1) {
        const targetRatio = 0.70 / rawH;
        calculatedScale = defaultAllyScale * 0.65 + targetRatio * 0.35;
        calculatedScale = Math.max(0.52, Math.min(0.80, calculatedScale));
        // 2026/12/20 夜点検: 横広素材ボス味方に横幅上限がなく隣を隠していた。
        // 対戦側の幅1.65上限とそろえる(高さ下限より幅上限を優先)。
        if (measuredAlly && measuredAlly.width > 0) {
          calculatedScale = Math.min(calculatedScale, 1.65 / (measuredAlly.width * crowdScale));
        }
      }
    }

    const currentScale = calculatedScale * crowdScale;
    m.scale.set(currentScale, currentScale, currentScale);
    let px = (i - (n - 1) / 2) * spacing;
    let pz = ALLY_BATTLE_Z;
    if (twoRows) {
      const row = i < rowCount ? 0 : 1;
      const col = row === 0 ? i : i - rowCount;
      const inRow = row === 0 ? rowCount : n - rowCount;
      // 奥の列は半間隔ずらして、手前の列の隙間から見えるようにする
      px = (col - (inRow - 1) / 2) * spacing + (row === 0 ? spacing / 2 : 0);
      pz = ALLY_BATTLE_Z + (row === 0 ? -0.9 : 0.5);
    }
    m.position.set(px, 0, pz);
    m.rotation.y        = Math.PI; // 敵の方向を向く
    m.userData.fighter   = f;
    m.userData.baseScale = currentScale;
    m.userData.modelTopY = allyTopY;
    if (m.userData.characterPresentation) {
      if (!m.userData.characterPresentation.baseScale) {
        m.userData.characterPresentation.baseScale = new THREE.Vector3();
      }
      m.userData.characterPresentation.baseScale.set(currentScale, currentScale, currentScale);
    }
    m.userData.baseX     = px;
    m.userData.baseZ     = pz;
    m.userData.baseRotationY = m.rotation.y;
    tagCharacterMotionIdentity(m, f);
    m.userData.battleIdleLife = 'ally'; // 2026/11/11: 待機の呼吸・上下ゆれを大きめにする目印(models-common.ts)
    // 2026/12/09 追加(戦闘リタイア): 協力で離脱した味方のモデルは再配置でも出さない
    m.visible            = !f.coopRetired && !f.coconutTaken;
    // 2026/12/02 追加(常時武器): 必殺技の武器を常時持たせる。必殺技が無いキャラは
    // 今まで通り名前で判定する(騎士・忍者などは剣)。
    // 2026/12/09 修正(夜間監査): 敵側と判定を統一し、敵でも味方でも同じ武器を持つようにする。
    const allyWeaponKind = weaponKindForUltimateMotion(f.typeRef?.ultimateMotion)
      || weaponKindForName(String(f.name || ''));
    ensureModelArmNodes(m, { name: f.name, weaponKind: allyWeaponKind });
    if (typeof f.hp === 'number' && f.hp <= 0 && typeof (window as any).applyFaintFinalPose === 'function') {
      (window as any).applyFaintFinalPose(m);
    }
    stripBattleFootRings(m);
    reattachCarried(m, f);
    battleScene.add(m);
    allyModels.push(m);
  });

  // 2026/12/20: アリーナでも通常ボスと同じ大きさにする素材ボス8体
  const LIBRARY_BOSS_NAMES_FOR_ARENA = new Set([
    'ジンジャーブレッド将軍', 'ぷかぷかいか', 'クラーケン大王', 'ブリトーファイター',
    'まるパンファイター', 'バーガーファイター', 'パンプキンナイト', 'わたあめおばけ',
    '大将軍ジンジャーブレッド', 'よるのぷかぷかいか', '深海のクラーケン大王', '炎のブリトーファイター',
    '目覚めのまるパンファイター', '黄金バーガーファイター', '黄金パンプキンナイト', '虹色わたあめおばけ',
    'カニロード', '真紅のカニロード', // 2026/12/21 Animated Crab 置き換え
    'おこげ龍', 'おにぎりロード', 'ココナッツ大将軍', // loop7: アリーナでもボス級の大きさ・扱いにする
    '黄金おにぎりロード', '大将軍ココナッツ', // loop8: 進化形も漏らさない(進化形だけ通常敵サイズに落ちていた)
  ]);
  // 敵モデル
  if (battleState && battleState.enemies) {
    const layout = getEnemyLayout(battleState.enemies.length);
    battleState.enemies.forEach((e: any, i: number) => {
      const pos = layout[i] || { x: 0, z: -2.2 };
      const m = e.type && typeof e.type.build === 'function' ? e.type.build() : new THREE.Object3D();
      // 2026/12/16 修正: 無限の島の中ボス・最深部ボス(isInfiniteBoss)もボス扱いにし、
      // 倒れるモーション+黒い霧とボス待機が効くようにする(数値・判定は不変)
      const isBossType = Boolean(e.isBoss || e.isGuardBoss || e.isExBoss || e.isInfiniteBoss || (e.isArenaBattle && e.type && LIBRARY_BOSS_NAMES_FOR_ARENA.has(String(e.type.name || '').replace(/^怒りの/, ''))));
      // 2026/12/10 追加: 悪夢ピエロは通常の敵と一目で違う大きさ・輪郭にする(ボス級の強調)
      const isNightmareClown = !!(e as any).isNightmareClown;
      // 2026/12/13 追加(ユーザー要望): カビカビ船長は船長格として一回り大きく威圧感を出す。
      // 海上戦闘では isBoss が立たず船員と同じ大きさだったため、名前で判定する(数値・判定は不変)。
      const isMoldyCaptain = !!e.type && e.type.name === 'カビカビ船長';
      // 2026/12/13追加: 裏ボス ロックゴーレムは一回り大きく威圧感を出す(数値・判定は不変)
      const isStoneGolem = !!e.type && e.type.name === ((window as any).STONE_GOLEM_TYPE_NAME || 'ロックゴーレム');
      // 2026/12/16 追加: 海の生物ボス 海苔塩ポセイドンは横幅(長い腕)が大きいため、
      // 通常ボスの幅上限で潰れないよう専用の高さ・幅上限で大きく見せる(数値・判定は不変)
      const isBehemoth = !!e.type && e.type.name === ((window as any).BEHEMOTH_TYPE_NAME || '海苔塩ポセイドン');
      // 2026/12/19: クラーケン大王は触手の横幅が大きいため幅上限を広げる
      const isKraken = !!e.type && e.type.name === 'クラーケン大王';
      // 2026/12/19 サイズ感点検: 素材ボスは実測寸法(measuredSize)で正規化する。
      // bind pose 箱基準だとジンジャーブレッド将軍が戦闘高さ0.63まで潰れ、
      // まるパン/ブリトーは腕の広がりで高さ1.0〜1.6に潰れていた。
      // 横に広い格闘家・騎士は幅上限を個別に広げ、高さ2.2前後の圧にそろえる。
      const LIBRARY_BOSS_SPAN_CAP: Record<string, number> = {
        'クラーケン大王': 4.1, 'ブリトーファイター': 2.6,
        'まるパンファイター': 3.7, 'パンプキンナイト': 2.9, 'わたあめおばけ': 2.9,
        // 2026/12/20: ジンジャーブレッドの目標高さ引き上げ(下記)に合わせ、
        // 幅上限の既定2.15で頭打ちにならないよう個別に広げる
        'ジンジャーブレッド将軍': 2.3,
        // 2026/12/21: カニは横に広いため幅上限を広げ、高さが潰れないようにする
        'カニロード': 4.4,
      };
      // 2026/12/20 修正(全体バグ点検): EXボスは spawnExBoss で「怒りの〜」へ
      // 改名されるため、表は素の種族名で引く(外さないとクラーケン高さ2.44→1.28、
      // まるパン2.11→1.23まで潰れていた。pickBossSpeechLine と同じ流儀)。
      const libraryBossBaseName = e.type ? String(e.type.name || '').replace(/^怒りの/, '')
        .replace('大将軍ジンジャーブレッド', 'ジンジャーブレッド将軍')
        .replace('よるのぷかぷかいか', 'ぷかぷかいか')
        .replace('深海のクラーケン大王', 'クラーケン大王')
        .replace('炎のブリトーファイター', 'ブリトーファイター')
        .replace('目覚めのまるパンファイター', 'まるパンファイター')
        .replace('黄金バーガーファイター', 'バーガーファイター')
        .replace('黄金パンプキンナイト', 'パンプキンナイト')
        .replace('虹色わたあめおばけ', 'わたあめおばけ')
        .replace('真紅のカニロード', 'カニロード')
        .replace('大将軍ココナッツ', 'ココナッツ大将軍')
        .replace('黄金おにぎりロード', 'おにぎりロード') : ''; // loop8: 進化形は素名で高さ表を引く
      const librarySpanCap = e.type ? LIBRARY_BOSS_SPAN_CAP[libraryBossBaseName] : undefined;
      const isBurgerBoss = !!e.type && libraryBossBaseName === 'バーガーファイター';
      // 2026/12/16 変更: ボス級でも足元のアクセント光輪を付けない。
      if (typeof window.enhanceCharacterModel === 'function') window.enhanceCharacterModel(m, { outlineColor: 0x2d2030 });
      m.position.set(pos.x, 0, pos.z);
      m.rotation.y = 0;
      const bounds = new THREE.Box3().setFromObject(m);
      const measured = m.userData.measuredSize;
      const rawHeight = measured ? measured.height : bounds.max.y - bounds.min.y;
      // 2026/12/03 追加: ステージ11のおにぎりロードだけ巨大化する(上の定数を参照)。
      // 捕獲して味方になった場合や、フィールドの通常敵としては大きくしない。
      const isGiantBoss = isBossType && !!(e.isBoss || e.isArenaBattle) && !!e.type && (libraryBossBaseName === 'おにぎりロード' || libraryBossBaseName === 'バーガーファイター'); // loop8: 黄金おにぎりロードも巨大化する
      // 2026/12/13追加: 裏ボスおこげ龍も巨大化する(長い胴体が通常ボスの
      // 幅上限で潰れて小さく見えるため)。カメラの引きは isGiantBoss 経由。
      const isDragonBoss = isBossType && !!e.type && e.type.name === (window.DRAGON_TYPE_NAME || 'おこげ龍');
      // 2026/12/19 厳し目評価: 画面圧で個別調整。ジンジャー/クラーケンは大きく、
      // 横に広いパンプキンは近すぎるため控えめに。
      const LIBRARY_BOSS_HEIGHT: Record<string, number> = {
        // 2026/12/20 厳し目再評価: ジンジャーブレッドは戦闘で遠く暗く
        // 背景に埋もれていたため目標高さ2.6→2.95へ微増(明るさ補正は
        // models-food-monsters.ts の複製時。数値・判定等は不変)
        'ジンジャーブレッド将軍': 2.95, 'クラーケン大王': 2.6, 'パンプキンナイト': 2.15,
        'ぷかぷかいか': 2.45, 'ブリトーファイター': 2.45, 'まるパンファイター': 2.45, 'わたあめおばけ': 2.45,
        'カニロード': 1.9, // 横に広いカニは高さ控えめ・幅で圧を出す
        'ココナッツ大将軍': 2.45, // loop7: ヤシの冠まで含めて他の素材ボスとそろえる
      };
      // 2026/12/20 監視係判断: アリーナ(isBoss=falseで生成)でも素材ボスは
      // 通常ボスと同じ高さ表を使う(通常敵の高さ1.4〜1.6に潰れていた)。
      const libraryBossHeight = (e.isBoss || e.isArenaBattle) && e.type ? LIBRARY_BOSS_HEIGHT[libraryBossBaseName] : undefined;
      const targetHeight = libraryBossHeight !== undefined ? libraryBossHeight
        : isDragonBoss
        ? (window.DRAGON_BATTLE_HEIGHT || 3.4)
        : isBurgerBoss && isGiantBoss
        ? 3.1 // 2026/12/19: バーガーは腕の幅が大きいため、おにぎりロード(4.3)より控えめに巨大化
        : isGiantBoss
        ? ONIGIRI_LORD_GIANT_HEIGHT
        : isBehemoth
          ? 2.4
        : isStoneGolem
          ? 2.6
        : isNightmareClown
          ? 2.6
          : e.isMimic
          ? 1.55
          : isMoldyCaptain
            ? (e.isBoss ? MOLDY_CAPTAIN_BOSS_HEIGHT : MOLDY_CAPTAIN_HEIGHT)
            : isBossType
              ? (e.isBoss ? 2.35 : (e.isExBoss ? 2.45 : (e.isGuardBoss ? 1.95 : 2.2)))
              : e.isGuardBoss
                ? 1.95
                : (battleState?.enemies.length ?? 0) > 1 ? 1.4 : 1.6;
      const rawSpan = measured ? Math.max(measured.width, measured.depth)
        : Math.max(bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z);
      // ドーナツ型のボスも含め、横幅が画面を占有しすぎないよう全モデルに幅の上限を適用する。
      // 巨大ボスだけは専用の幅上限(ONIGIRI_LORD_GIANT_SPAN)を使う。
      const maxSpanScale = rawSpan > 0.1 ? (isDragonBoss ? (window.DRAGON_BATTLE_SPAN || 4.6) : isBurgerBoss && isGiantBoss ? 5.0 : isGiantBoss ? ONIGIRI_LORD_GIANT_SPAN : isBehemoth ? 4.6 : librarySpanCap ? librarySpanCap : (isMoldyCaptain || isStoneGolem) ? 2.9 : 2.15) / rawSpan : 999;
      let bScale = Number.isFinite(rawHeight) && rawHeight > 0.1
        ? Math.min(targetHeight / rawHeight, maxSpanScale)
        : (e.isMimic ? 0.9 : isBossType ? 1.4 : 1.0);
      // 2026/12/24: 第2形態(覚醒)の拡大・再着色はモデル再配置で失われていた。
      // 覚醒後に召喚しもべが復活等で placeBattleModels が走ると、菌王が等倍・
      // 元の色へ戻って見えたため、再配置時にも第2形態の見た目を付け直す。
      // 数値・判定は不変(見た目だけ)。発動直後の二重適用は battle-effects 側で防ぐ。
      const phase2Cfg = e.isPhase2 && (window as any).BOSS_PHASE2_CONFIGS
        ? (window as any).BOSS_PHASE2_CONFIGS[e.enemyTypeIdx] : null;
      if (phase2Cfg) {
        bScale *= (phase2Cfg.scaleMult || 1);
        m.userData.phase2 = true;
        if (typeof window.applyColorVariantToMesh === 'function' && phase2Cfg.colorIntensity !== 0) {
          window.applyColorVariantToMesh(m, phase2Cfg.colorHex, phase2Cfg.emissiveHex, phase2Cfg.colorIntensity ?? 0.5);
        }
      }
      m.scale.set(bScale, bScale, bScale);
      m.userData.baseScale = bScale;
      // 2026/12/03 追加: 巨大ボスの実寸(ワールド高さ)をカメラ側(battle-camera.ts)へ渡す。
      // カメラはこの値を見て、待機・行動カメラだけ少し引く(コマンドカメラは実寸で自動調整済み)。
      // ベヒモスも巨大ボス扱いでカメラを少し引く(スマホ横持ちで頭がHPバーに隠れないため)
      m.userData.isGiantBoss = isGiantBoss || isDragonBoss || isBehemoth;
      if (isGiantBoss || isDragonBoss || isBehemoth) giantBossWorldHeight = rawHeight * bScale;
      // 2026/12/03 追加: ダメージ反応の大きさ判定用に最大HPを覚えておく
      // (おにぎりロードが「最大HPの何%か」で ひるみ方を変えるために使う。他の敵では未使用)。
      m.userData.maxHp = e.maxHp || 0;
      // 2026/12/02 追加(F): 頭上アイコン用にモデルの頭のローカルYを覚えておく
      m.userData.modelTopY = measured ? measured.bottom + measured.height
        : (Number.isFinite(bounds.max.y) ? bounds.max.y : 1);
      if (m.userData.characterPresentation) {
        if (!m.userData.characterPresentation.baseScale) {
          m.userData.characterPresentation.baseScale = new THREE.Vector3();
        }
        m.userData.characterPresentation.baseScale.set(bScale, bScale, bScale);
      }
      m.userData.baseX     = pos.x;
      m.userData.baseZ     = pos.z;
      m.userData.baseRotationY = 0;
      m.userData.battleIdleLife = 'enemy'; // 2026/11/11: 待機の呼吸・上下ゆれを大きめにする目印
      // 2026/12/02 追加: ボスだけの待機モーション用。名前で個性を決める(battle-effects.ts)。
      m.userData.enemy = e; // カメラ再解決用(モデル置き直し後に持ち主から引き直す)
      m.userData.isBoss = isBossType;
      m.userData.bossName = e.type?.name || '';
      tagCharacterMotionIdentity(m, e);
      // 2026/12/02 追加(常時武器): 必殺技の武器を常時持たせる。必殺技が無い敵は
      // 今まで通り名前で判定する(海賊・ガードなどは剣)。
      // 2026/12/09 修正(夜間監査): 味方側と判定を統一する(忍者などが敵でも剣を持つ)。
      const enemyWeaponKind = weaponKindForUltimateMotion(e.type?.ultimateMotion)
        || weaponKindForName(String(e.type?.name || ''));
      ensureModelArmNodes(m, { name: e.type?.name, weaponKind: enemyWeaponKind });
      if (e.colorVariant && typeof window.applyColorVariantToMesh === 'function') {
        window.applyColorVariantToMesh(m, e.colorVariant.colorHex, e.colorVariant.emissiveHex, e.colorVariant.intensity, true); // EX色違いはライブラリ素材へ付けない
      }
      stripBattleFootRings(m);
      reattachCarried(m, e);
      battleScene.add(m);
      enemyBattleModels.push(m);
    });
  }
  // 2026/12/03 追加: 巨大ボスの高さをカメラ側へ渡す(いなければ0)。
  (window as any).battleGiantBossHeight = giantBossWorldHeight;
  // 2026/12/15 修正(残り点検): 召喚・分身・復活で敵が増えても待機・行動カメラの
  // 引きが戦闘開始時のままだった。モデルを置き直すたびに構図を再計算する。
  if (battleState && Array.isArray(battleState.enemies) && battleState.enemies.length > 0
    && typeof window.computeSizePullbackFromEnemyBounds === 'function'
    && typeof window.updateIdleCameraForEnemyCount === 'function') {
    const sizePullback = window.computeSizePullbackFromEnemyBounds();
    window.updateIdleCameraForEnemyCount(battleState.enemies.length, fighters.length || 1, sizePullback);
    if (typeof window.updateActionCameraForEnemyScale === 'function') {
      window.updateActionCameraForEnemyScale(sizePullback);
    }
  }
  // 2026/12/15 修正(夜間バグ探し第2周): 置き直しで破棄した旧モデルを
  // カメラが参照し続けないよう、新モデルへ再解決する
  // loop9: 引き継いだ攻撃の対象参照を、破棄した旧モデルから新モデルへ付け替える
  pendingTargetRebind.forEach((a: any) => {
    const targetOwner = a.meta.targetMesh && a.meta.targetMesh.userData
      ? (a.meta.targetMesh.userData.fighter || a.meta.targetMesh.userData.enemy) : null;
    a.meta.targetMesh = (targetOwner && newModelByOwner.get(targetOwner)) || null;
  });
  // loop9: 巨大ボスが撃破演出中だけ残っている間もカメラの引きを保つ
  if (!giantBossWorldHeight) {
    const defeatingGiant = defeatingModels.find((m: any) => m && m.userData && m.userData.isGiantBoss);
    if (defeatingGiant) {
      giantBossWorldHeight = (defeatingGiant.userData.modelTopY || 1)
        * (defeatingGiant.userData.baseScale || 1);
      (window as any).battleGiantBossHeight = giantBossWorldHeight;
    }
  }
  if (typeof (window as any).rebindBattleCameraModels === 'function') (window as any).rebindBattleCameraModels();
  // loop12: 再配置直後に頭上アイコン・状態文法・桜オーラを一度同期し、
  // 次のHPバー更新まで常駐表示が欠ける時間をなくす(種の濃さを引き継ぐ)。
  try {
    fighters.forEach((f: any) => { try { updateStatusOverheadIcon(f); } catch (e) {} });
    if (battleState && Array.isArray(battleState.enemies)) {
      battleState.enemies.forEach((e: any) => { try { updateStatusOverheadIcon(e); } catch (err) {} });
    }
    if (typeof (window as any).syncSakuramochiBuffAura === 'function') {
      fighters.forEach((f: any) => { try { (window as any).syncSakuramochiBuffAura(f); } catch (e) {} });
    }
  } catch (e) { /* 表示同期の失敗で配置を止めない */ }
}

function buildRoomBattleFallbackModel(fighter: PvpFighter): any {
  const group = new THREE.Group();
  const color = Number.isInteger(fighter.model?.color)
    ? fighter.model!.color!
    : (window.getCharacterAccentColor?.(fighter.element, 0x86c9ff) ?? 0x86c9ff);
  const bodyMaterial = new THREE.MeshStandardMaterial({ color, roughness: 0.72 });
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.52, 1), bodyMaterial);
  body.position.y = 0.52; // 2026/12/24 修正(6周目): 半径0.52の球を地面に接地させる(従来は浮いていた)
  group.add(body);

  const eyeMaterial = new THREE.MeshStandardMaterial({ color: 0x29233a, roughness: 0.6 });
  [-0.16, 0.16].forEach((x) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), eyeMaterial);
    eye.position.set(x, 0.62, 0.45);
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
      // 2026/12/05 追加: すがたも相手の見た目として再現する(検証済みの値だけがここに届く)
      form: descriptor?.form,
      formColor: descriptor?.formColor,
    };
    // 2026/12/05 変更: 生成は buildHeroModel(形態の生成入口)に集約。無ければ従来式にフォールバック
    if (typeof window.buildHeroModel === 'function') {
      model = window.buildHeroModel(trainer);
    }
    if (!model && typeof window.buildBlockyHeroModel === 'function') {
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
  let isRoomFallback = false;
  if (!model) { model = buildRoomBattleFallbackModel(fighter); isRoomFallback = true; }

  // 2026/12/16 変更: 対戦でも足元のアクセント光輪を付けない。
  if (typeof window.enhanceCharacterModel === 'function') {
    window.enhanceCharacterModel(model, {
      outlineColor: side === 'ally' ? 0x272447 : 0x2d2030,
    });
  }

  const bounds = new THREE.Box3().setFromObject(model);
  // 2026/12/20 修正(全体バグ点検): 素材モデルは bind pose 箱ではなく実測寸法
  // (measuredSize)を優先する。通常戦闘の敵・味方と同じ決まりにそろえる。
  const measuredRoom = model.userData && model.userData.measuredSize;
  const rawHeight = measuredRoom ? measuredRoom.height : bounds.max.y - bounds.min.y;
  const rawSpan = measuredRoom ? Math.max(measuredRoom.width, measuredRoom.depth)
    : Math.max(bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z);
  const trainerScale = window.PLAYER_BATTLE_SCALE ?? 0.45;
  // 2026/12/24 修正(リリース前チェック3周目): 下限0.48が横幅上限1.65を破り、
  // クラーケン大王等が上限を約14%超えていた。下限適用後に横幅上限を再適用する。
  const scale = isTrainer
    ? trainerScale
    : Math.min(
        Math.max(0.48, Math.min(1.05, rawHeight > 0.1 ? Math.min(1.12 / rawHeight, 1.65 / Math.max(rawSpan, 0.1)) : 0.72)),
        rawSpan > 0.1 ? 1.65 / rawSpan : 1.05);
  model.scale.set(scale, scale, scale);

  model.userData.fighter = fighter;
  // 2026/12/09 追加: 対戦でも通常戦闘と同じキャラの動きになるよう、同一性を付ける。
  // モンスターは種族名(進化後は進化後の名前)、主人公は すがた で決まる。
  tagCharacterMotionIdentity(model, isTrainer
    ? { isTrainer: true, form: descriptor?.form || 'human', name: fighter.name }
    : { typeName: descriptor?.typeName || fighter.name, name: fighter.name, evolved: !!descriptor?.evolved, typeRef: (window.ENEMY_TYPES || []).find((entry: any) => entry.name === (descriptor?.typeName || fighter.name)) || null, element: fighter.element });
  model.userData.baseScale = scale;
  // 2026/12/02 追加(F): 頭上アイコン用にモデルの頭のローカルYを覚えておく
  model.userData.modelTopY = measuredRoom ? measuredRoom.bottom + measuredRoom.height
    : (Number.isFinite(bounds.max.y) ? bounds.max.y : 1);
  if (model.userData.characterPresentation) {
    if (!model.userData.characterPresentation.baseScale) {
      model.userData.characterPresentation.baseScale = new THREE.Vector3();
    }
    model.userData.characterPresentation.baseScale.set(scale, scale, scale);
  }
  model.userData.battleIdleLife = side;
  model.userData.baseX = 0;
  model.userData.baseZ = side === 'ally' ? 0.12 : -2.95;
  // 2026/12/02 追加(常時武器): 対戦のモデルは名前しか持っていないので、名前から武器を決める。
  // 2026/12/24 修正(6周目): 不明種族の丸い代替モデルに手足・武器を足さない
  if (!isRoomFallback) ensureModelArmNodes(model, { name: fighter.name, weaponKind: weaponKindForName(descriptor?.typeName || fighter.name) });
  stripBattleFootRings(model);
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
      // 2026/12/03 変更: 通常戦闘と同じく、相手側との間隔を少し広げた(-2.25 → -2.95)
      const z = side === 'ally' ? 0.12 : -2.95;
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
  // 2026/12/15 修正(夜間バグ探し第2周): 前の戦闘の行動カメラ引きが対戦へ
  // 残っていた。対戦の味方数基準で初期化し、旧モデル参照も付け替える。
  if (typeof window.updateActionCameraForEnemyScale === 'function') {
    window.updateActionCameraForEnemyScale(0, ownTeam.length);
  }
  if (typeof (window as any).rebindBattleCameraModels === 'function') (window as any).rebindBattleCameraModels();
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
// 会心演出の最終発火時刻(全体攻撃の同時会心で音と演出が重ならないよう間引く)
let lastCritEffectAt = 0;

// 2026/12/11 追加(とどめのダメージ数字): 通常の数字は1.2秒で消えるが、とどめ
// (ダメージ適用後にHP≤0)の数字は撃破演出の間も読めるよう長く保持する。
// 連携攻撃のように撃破処理が演出終了後(7秒後)になる経路では、とどめの数字が
// 倒れる瞬間の1〜3秒前に消えてしまい「HPが0になっても表記が出ない」ように見えた。
const DAMAGE_POPUP_HOLD_MS = 1200;
const KILLING_BLOW_POPUP_HOLD_MS = 2400;

function showDamagePopup(
  dmg: number | string,
  big: boolean = false,
  heal: boolean = false,
  side: 'enemy' | 'ally' = 'enemy',
  crit: boolean = false,
  anchor: BattleObject3DLike | null = null,
  areaTarget: boolean = false,
  extraClass: string = '',
  label: string = '',
  killingBlow: boolean = false,
): void {
  if (!damagePopupContainer) return;
  // とどめの数字は1つだけにする(連携攻撃の撃破直前の再表示で二重に出さない)
  if (killingBlow) {
    damagePopupContainer.querySelectorAll('.damage-popup.killing-blow').forEach((old) => old.remove());
  }
  const el = document.createElement('div');
  el.className = 'damage-popup' + (big ? ' big' : '') + (heal ? ' heal' : '')
    + (crit ? ' crit' : '') + (areaTarget ? ' area-target' : '') + (extraClass ? ' ' + extraClass : '')
    + (killingBlow ? ' killing-blow' : '');
  // アンカーが無い場合もランダムに散らさず、陣営ごとの決まった位置に出す。
  // (対象モデルがある経路は呼び出し側でアンカーを渡す)
  let x = side === 'enemy' ? 50 : 75;
  let y = side === 'enemy' ? 30 : 55;
  if (anchor && battleCanvas) {
    const worldPos = anchor.position.clone();
    // 2026/12/16 モーション点検loop12: 頭上位置をモデル実寸から決める。
    // 従来は味方1.35・敵1.55固定で、大きなボスでは数字が顔や体の中に
    // 出て、小さなキャラでは頭から離れて浮いていた。固定値は頭頂からの
    // 余白(0.38)だけにする。
    const metrics = (typeof (window as any).battleModelWorldMetrics === 'function')
      ? (window as any).battleModelWorldMetrics(anchor)
      : null;
    const headHeight = metrics && typeof metrics.height === 'number'
      ? metrics.height
      : Math.max(0.3, ((anchor.userData && typeof anchor.userData.modelTopY === 'number') ? anchor.userData.modelTopY : 1.2)
        * ((anchor.userData && typeof anchor.userData.baseScale === 'number' && anchor.userData.baseScale > 0) ? anchor.userData.baseScale : 1));
    worldPos.y += headHeight + 0.38;
    const projected = projectToCanvasPos(worldPos);
    const width = battleCanvas.clientWidth || battleCanvas.width || 1;
    const height = battleCanvas.clientHeight || battleCanvas.height || 1;
    x = Math.max(8, Math.min(92, (projected.x / width) * 100));
    y = Math.max(10, Math.min(82, (projected.y / height) * 100));
    el.style.transform = 'translate(-50%, -50%)';
  }
  el.style.left = x + '%';
  el.style.top  = y + '%';
  // 2026/12/09 追加(実機動画の指摘対応): 全体攻撃では数字の上に受けたキャラの名前を
  // 小さく付ける。数字が並ぶだけでは誰が何ダメージ受けたか追いにくかったため。
  if (label) {
    const labelEl = document.createElement('span');
    labelEl.className = 'damage-popup-label';
    labelEl.textContent = label;
    const valueEl = document.createElement('span');
    valueEl.className = 'damage-popup-value';
    valueEl.textContent = heal ? '+' + dmg : String(dmg);
    el.appendChild(labelEl);
    el.appendChild(valueEl);
  } else {
    el.textContent = heal ? '+' + dmg : String(dmg);
  }
  // loop23: 数字の表示時間も倍速設定に合わせる(カットインと同じ考え方)。
  // 従来はCSSアニメーション(1.1秒/とどめ2.3秒)と削除(1.2秒/2.4秒)が
  // 実時間固定で、2倍速では次の行動の数字と重なって残っていた。
  // 会心の震え(0.25秒×2)も同じ倍率で縮める。1倍速では従来どおり。
  const popupTimeScale = (typeof window.battleTimeScale === 'number' && window.battleTimeScale > 0)
    ? window.battleTimeScale : 1;
  const popupAnimMs = (killingBlow ? 2300 : 1100) / popupTimeScale;
  el.style.animationDuration = crit ? `${popupAnimMs}ms, ${250 / popupTimeScale}ms` : `${popupAnimMs}ms`;
  damagePopupContainer.appendChild(el);
  // loop34: CSSアニメは縦持ちで停止する(loop30)のに削除タイマーだけ実時間で、
  // ゲート裏で要素ごと消え、横に戻しても数字の続きが見えなかった(勝利粒子と同じ保留)。
  const popupHeld = (window as any).portraitHeldTimeout;
  const popupHoldMs = (killingBlow ? KILLING_BLOW_POPUP_HOLD_MS : DAMAGE_POPUP_HOLD_MS) / popupTimeScale;
  if (typeof popupHeld === 'function') popupHeld(() => el.remove(), popupHoldMs);
  else setTimeout(() => el.remove(), popupHoldMs);

  // 2026/09 追加: 会心の一撃なら、赤文字ポップアップに加えてフラッシュ・カメラズーム・
  // カットインスタンプをまとめて発火する(演出本体はbattle-camera.jsのtriggerCriticalHitEffect)。
  // 2026/12/09 修正(音の重なり): 会心演出と会心音はこの経路だけが鳴らす。全体攻撃で
  // 複数体が同時に会心しても、250ms以内の重なりは1回にまとめる(数字の赤表示は各体に出る)。
  // loop44: スタンプ(550ms)・数字の震え(250ms)は倍速で縮むのに間引きだけ
  // 実時間250ms固定で、2倍速では次の行動の会心演出まで消えていた。
  // 間引きも同じ倍率で縮める(1倍速では従来どおり250ms)。
  if (crit && typeof window.triggerCriticalHitEffect === 'function') {
    const now = Date.now();
    if (now - lastCritEffectAt >= 250 / popupTimeScale) {
      lastCritEffectAt = now;
      window.triggerCriticalHitEffect();
    }
  }
}

/** 全体攻撃の結果を「平均ダメージ」として下部の結果テキストに出す。 */
function showAreaDamageSummary(totalDmg: number, targetCount: number): void {
  // 2026/12/02 変更(戦闘の刷新H): 合計の小さなポップアップはやめ、平均をBの
  // 結果テキストに出す。同じ結果を2か所に出すと二重になるため。
  const avg = targetCount > 0 ? Math.round(totalDmg / targetCount) : 0;
  if (typeof window.showBattleResultCentered === 'function') {
    window.showBattleResultCentered(`全体攻撃！ 平均 ${avg} ダメージ`, 'damage');
  }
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
    // loop30: 勝利粒子だけ倍速・縦持ちに追随せず、削除タイマーだけ先に消えていた
    const particleScale = battleFxTimeScale();
    p.style.animationDuration = `${0.9 / particleScale}s`;
    p.style.animationDelay = (Math.random() * 0.4 / particleScale) + 's';
    container.appendChild(p);
    const particleHeld = (window as any).portraitHeldTimeout;
    if (typeof particleHeld === 'function') particleHeld(() => p.remove(), 1400 / particleScale);
    else setTimeout(() => p.remove(), 1400 / particleScale);
  }
}

/* ---------------------------------------------------------
   演出: 衝撃波 (のしかかり専用)
--------------------------------------------------------- */
const shockwaveEl = document.getElementById('battle-shockwave');

// loop24: CSSアニメーションの長さは実時間固定のため、倍速では次の行動へ
// 技名バナー・光条・衝撃波が残っていた(loop23のダメージ数字・カットインと
// 同じ考え方で、表示時間だけ倍速に合わせる。1倍速では従来どおり)。
function battleFxTimeScale(): number {
  return (typeof window.battleTimeScale === 'number' && window.battleTimeScale > 0)
    ? window.battleTimeScale : 1;
}

function triggerShockwave(): void {
  if (!shockwaveEl) return;
  shockwaveEl.style.animation = 'none';
  void shockwaveEl.offsetWidth;
  shockwaveEl.style.animation = `shockwave-burst ${550 / battleFxTimeScale()}ms ease-out forwards`;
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
  skillBurstEl.style.animationDuration = `${600 / battleFxTimeScale()}ms`; // loop24: 倍速追随
  skillBurstEl.classList.add('show');
}

function showSkillBanner(name: string, element: string): void {
  if (!skillBannerEl || !skillBannerTextEl) return;
  // 2026/12/02 追加(戦闘の刷新B): 次の技名バナーが出たら、前の技の結果テキストは消す
  // 2026/12/03 修正(dw): ただし表示中の kind が 'bossline'(第2形態のセリフ)の場合は消さない。
  // セリフは 2.5秒表示するため、バナーが出ても最後まで読めるようにする。
  const resultDisplayEl = document.getElementById('battle-result-display');
  if (typeof window.hideBattleResultCentered === 'function' && resultDisplayEl?.dataset.kind !== 'bossline') {
    window.hideBattleResultCentered();
  }
  const elemColors = window.ELEMENT_EFFECT_COLORS || {};
  const color = '#' + (elemColors[element] || 0xffe066).toString(16).padStart(6, '0');
  skillBannerEl.style.setProperty('--skill-color', color);
  skillBannerTextEl.textContent = name;
  skillBannerEl.classList.remove('show');
  void skillBannerEl.offsetWidth; // reflow でアニメーションを再スタートさせる
  skillBannerEl.style.animationDuration = `${850 / battleFxTimeScale()}ms`; // loop24: 倍速追随
  skillBannerEl.classList.add('show');
  // loop37: 消去はCSSの forwards(透明化)任せで .show が残っていた。
  // reduced-motionで静止表示にすると居座るため、表示時間(850ms/倍速・
  // 縦持ち保留)でクラスを外す。世代で次のバナーを古い消去が消さない。
  const bannerSeq = String(Number(skillBannerEl.dataset.skillBannerSeq || 0) + 1);
  skillBannerEl.dataset.skillBannerSeq = bannerSeq;
  const bannerHeld = (window as any).portraitHeldTimeout;
  const hideBannerIfCurrent = () => {
    if (skillBannerEl.dataset.skillBannerSeq === bannerSeq) skillBannerEl.classList.remove('show');
  };
  if (typeof bannerHeld === 'function') bannerHeld(hideBannerIfCurrent, 850 / battleFxTimeScale());
  else setTimeout(hideBannerIfCurrent, 850 / battleFxTimeScale());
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
const skillCutinWhoEl  = document.getElementById('skill-cutin-who');
const skillCutinWhoTextEl = document.getElementById('skill-cutin-who-text');

// 2026/12/09 追加(実機動画の指摘対応): カットインの表示終了をJS側でも管理する。
// CSSアニメーションは実時間(2秒/1.05秒)で進むが、戦闘の待ちは倍速設定で短くなるため、
// 倍速ではカットインが次のラウンドのコマンド選択まで残り、とくぎパネルと重なって見えた。
// 表示時間も倍速に合わせて縮め、終わったらクラスを外して確実に消す。
let skillCutinSeq = 0;

function triggerSkillCutIn(fighter: any, name: string, element: string, big: boolean = false): void {
  if (!skillCutinEl || !skillCutinArtEl || !skillCutinNameEl) return;
  // 2026/12/09 追加(実機動画の指摘対応): カットインが出る瞬間にコマンド系パネルが
  // 残っていたら閉じる(ラウンド実行開始時にも閉じているが、重なりを二重に防ぐ)。
  const skillPanelEl = document.getElementById('skill-panel');
  if (skillPanelEl) skillPanelEl.style.display = 'none';
  const itemPanelEl = document.getElementById('item-panel');
  if (itemPanelEl) itemPanelEl.style.display = 'none';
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
  // 2026/12/03 追加(dw): しっかり版。敵ボス(.typeを持ち.equipsを持たない)のときだけ
  // ボス名を出して右から、味方のときはボス名を隠して左から。第2形態はさらに派手に。
  const isBoss = !!(fighter && !fighter.equips && fighter.type);
  const isPhase2 = !!fighter?.isPhase2;
  if (skillCutinWhoEl && skillCutinWhoTextEl) {
    if (isBoss) {
      skillCutinWhoTextEl.textContent = String(fighter.type?.name || '');
      skillCutinWhoEl.style.display = '';
    } else {
      skillCutinWhoTextEl.textContent = '';
      skillCutinWhoEl.style.display = 'none';
    }
  }
  skillCutinEl.classList.remove('show', 'big', 'boss', 'phase2');
  void skillCutinEl.offsetWidth; // reflow でアニメーションを再スタートさせる
  if (big) skillCutinEl.classList.add('big');
  if (isBoss) skillCutinEl.classList.add('boss');
  if (isPhase2) skillCutinEl.classList.add('phase2');
  // 2026/12/09 追加(実機動画の指摘対応): 表示時間を倍速設定に合わせる。
  // CSSの基準(big=1.6秒 / 通常=1.05秒。2026/12/13に大きい版を短くした)を倍速で割り、帯・顔・技名のアニメーションも
  // 同じ長さにして、終わったらクラスを外す。倍速でも次のラウンドへ残らない。
  const cutinDurMs = (big ? 1600 : 1050) / ((typeof window.battleTimeScale === 'number' && window.battleTimeScale > 0) ? window.battleTimeScale : 1);
  const cutinDurCss = `${cutinDurMs}ms`;
  skillCutinEl.style.animationDuration = cutinDurCss;
  const cutinBarEl = document.getElementById('skill-cutin-bar');
  if (cutinBarEl) cutinBarEl.style.animationDuration = cutinDurCss;
  skillCutinArtEl.style.animationDuration = cutinDurCss;
  const cutinNameWrapEl = document.getElementById('skill-cutin-name');
  if (cutinNameWrapEl) cutinNameWrapEl.style.animationDuration = cutinDurCss;
  if (skillCutinWhoEl) skillCutinWhoEl.style.animationDuration = cutinDurCss;
  skillCutinEl.classList.add('show');
  // 2026/12/09 追加(実機動画の指摘対応): 大きいカットインの間は、ボスのHPゲージを
  // 一時的に隠し、ボスのふきだしを上へ寄せる。ふきだし・ゲージ・カットイン帯が
  // 画面上部で重なって読みにくい場面があったため(見た目だけの切り替え)。
  const battleOverlayEl = document.getElementById('battle-overlay');
  if (big && battleOverlayEl) battleOverlayEl.classList.add('cutin-showing');
  const cutinSeq = ++skillCutinSeq;
  const hideCutin = () => {
    if (cutinSeq !== skillCutinSeq) return; // 次のカットインが出ていたら消さない
    skillCutinEl.classList.remove('show', 'big', 'boss', 'phase2');
    if (battleOverlayEl) battleOverlayEl.classList.remove('cutin-showing');
  };
  // loop34: CSSは縦持ちで停止する(loop30)のに消去タイマーだけ実時間で、
  // ゲート裏でクラスが外れ、横に戻してもカットインの続きが見えなかった。
  // 世代(cutinSeq)で古い消去を弾くため、戦闘をまたいでも次の表示を消さない。
  const cutinHeld = (window as any).portraitHeldTimeout;
  if (typeof cutinHeld === 'function') cutinHeld(hideCutin, cutinDurMs + 60);
  else if (typeof window.setBattleTimeout === 'function') window.setBattleTimeout(hideCutin, cutinDurMs + 60);
  else setTimeout(hideCutin, cutinDurMs + 60);
  // 2026/12/03 追加(dw): 画面フラッシュ＋軽い振動＋専用SE(既存の SFX.hitBig() を流用)。
  // 第2形態は少し強くする。どれも typeof ガード付き。
  if (typeof window.triggerBattleFlash === 'function') window.triggerBattleFlash(color, isPhase2 ? 0.6 : 0.45);
  if (typeof window.triggerCameraShake === 'function') window.triggerCameraShake(isPhase2 ? 0.2 : 0.12);
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.hitBig === 'function') window.SFX.hitBig();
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
window.snapshotCommandTarget = snapshotCommandTarget;
window.resolveCommandTarget = resolveCommandTarget;
window.enemyMeshFor = enemyMeshFor;
window.updateStatusOverheadIcon = updateStatusOverheadIcon;
(window as any).getStatusGrammarState = getStatusGrammarState;
(window as any).computeStatusGrammarPose = computeStatusGrammarPose;
(window as any).applyStatusGrammarPose = applyStatusGrammarPose;
(window as any).syncStatusGrammarVisual = syncStatusGrammarVisual;
(window as any).getStatusOverheadTexture = getStatusOverheadTexture;
(window as any).getStatusOverheadEmoji = getStatusOverheadEmoji;
window.getSpeed = getSpeed;
window.getBaseSpeed = getBaseSpeed;
window.getEnemyLayout = getEnemyLayout;
window.buildEncounterGroup = buildEncounterGroup;
window.clearBattleModels = clearBattleModels;
window.placeBattleModels = placeBattleModels;
// 2026/12/03 追加(dg): 手足の方針をフィールド・図鑑でも使うための公開。
// フィールド(maze-generate.ts)と図鑑(island-dex.ts)は実行時に呼ぶので、読み込み順は問わない。
window.limbPolicyFor = limbPolicyFor;
window.ensureModelArmNodes = ensureModelArmNodes;
window.updateLockOnReticle = updateLockOnReticle;
window.showDamagePopup = showDamagePopup;
window.DAMAGE_POPUP_HOLD_MS = DAMAGE_POPUP_HOLD_MS;
window.KILLING_BLOW_POPUP_HOLD_MS = KILLING_BLOW_POPUP_HOLD_MS;
window.showAreaDamageSummary = showAreaDamageSummary;
window.spawnVictoryParticles = spawnVictoryParticles;
window.triggerShockwave = triggerShockwave;
window.triggerSkillBurst = triggerSkillBurst;
window.showSkillBanner = showSkillBanner;

/* ---------------------------------------------------------
   ボスのセリフ (2026/10/23 追加)
   ボスが技を出すとき、ふきだしで台詞をしゃべる(台詞は config.ts の BOSS_SPEECH_LINES)。
   2026/12/13 変更: ふきだしは左端(メニュー・ボーナス表示の下)に出し、中央の攻撃モーションと重ねない。
   ふきだしは画面固定(モデルには追従しない)。
--------------------------------------------------------- */
let bossSpeechTimer: ReturnType<typeof setTimeout> | null = null;
let bossSpeechSeq = 0; // loop30: 縦持ち保留タイマーは戦闘スコープ外のため世代で古い消去を弾く

function pickBossSpeechLine(bossName: string, kind: 'attack' | 'skill' | 'ultimate'): string | null {
  const table = (typeof BOSS_SPEECH_LINES !== 'undefined') ? BOSS_SPEECH_LINES : null;
  if (!table) return null;
  const key = bossName.replace(/^怒りの/, '');
  const own = table[key]?.[kind] ?? table[key]?.attack;
  const pool = (own && own.length) ? own : (table['default']?.[kind] ?? []);
  return pool.length ? pool[Math.floor(Math.random() * pool.length)]! : null;
}

function hideBossSpeech(): void {
  bossSpeechSeq++;
  if (bossSpeechTimer) { clearTimeout(bossSpeechTimer); bossSpeechTimer = null; }
  document.getElementById('boss-speech')?.classList.remove('show');
}

/** ボス(isBoss / isGuardBoss / isExBoss)だけがしゃべる。chance<1 のときはその確率でだけ出す(通常こうげきが毎回うるさくならないように) */
function showBossSpeech(e: BattleEnemy, kind: 'attack' | 'skill' | 'ultimate', chance: number = 1, holdMs: number = 1900): void {
  // 2026/12/24 修正(リリース前チェック6周目): 通常種の守り配置(隠し部屋の番人・
  // もち兵隊等)にも isGuardBoss が付き、汎用ボスセリフをしゃべっていた。
  // 捕獲ロック・戦闘タイトルと同じくボスの種で絞る。
  const guardBossSpeech = !!e?.isGuardBoss
    && typeof (window as any).isBossSpeciesForCapture === 'function'
    && (window as any).isBossSpeciesForCapture(e);
  if (!e || !(e.isBoss || guardBossSpeech || e.isExBoss)) return;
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
  // loop30: 吹き出しだけ倍速・縦持ちに追随せず、次の行動へ残る/ゲート裏で消えていた
  // (連携バナー loop28 と同じ考え方。1倍速では従来どおり)。
  const speechScale = (typeof window.battleTimeScale === 'number' && window.battleTimeScale > 0) ? window.battleTimeScale : 1;
  const speechHeld = (window as any).portraitHeldTimeout;
  const speechSeq = ++bossSpeechSeq;
  const hideIfCurrent = () => { if (speechSeq === bossSpeechSeq) hideBossSpeech(); };
  bossSpeechTimer = (typeof speechHeld === 'function'
    ? speechHeld(hideIfCurrent, holdMs / speechScale)
    : scopedTimeout(hideIfCurrent, holdMs / speechScale)) as unknown as ReturnType<typeof setTimeout>;
}
window.showBossSpeech = showBossSpeech;
window.hideBossSpeech = hideBossSpeech;
window.triggerSkillCutIn = triggerSkillCutIn;
window.updateBattleBackground = updateBattleBackground;
window.resizeBattleCanvas = resizeBattleCanvas;
