/**
 * ship-battle.ts (2026/12/06 追加・船バトル Phase A1 / A2)
 * 船バトルの共有モジュール。A1 は「大砲フェーズ単体」:
 * イベント版 (海賊デー101) から呼び出し、与ダメージ割合で既存101の
 * ランク (computeShip101Rank の S/A/B) に一本化して結果を出す。
 * A2 は「船長戦への接続」: 接舷できる決着 (敵船を沈める/時間切れで
 * 与ダメージ25%以上) では結果表示にせず、接舷演出を経て甲板戦 =
 * カビカビ船長戦 (既存の通常戦闘) へ進む。甲板戦の間だけステージ文脈を
 * 101 のボスアリーナへ切り替え、勝利時は既存の runEventWreckFinale に
 * 合流させる (報酬・仲間・ランクは正規経路に一本化)。海版の接続は
 * Phase B (ship-battle-proposal.md)。
 *
 * 設計の取り決め (ship-battle-proposal.md):
 *  - 描画は battleRenderer だけを借り、専用の scene/camera/composer を持つ。
 *    battle-canvas は開始時に自前オーバーレイへ移し、終了時に元の場所へ戻す。
 *  - 狙いは左右1軸 (自動往復＋ドラッグ微調整)、距離はタイミングリング
 *    (1発ごとに生成し直し、結果は成否2値だけを使う)。
 *  - 弾はパーティの仲間が編成順に回る。型は種族ごとの手書き表＋element
 *    フォールバック。仲間の戦闘ステータスは大砲の計算に一切使わない。
 *  - 船HPはバトル内だけの独立した数値。尽きても沈没ではなく港へ流される。
 *  - タイマーは専用スコープ (beginGameRuntimeScope('ship-battle')) に所属させ、
 *    会話・確認・メニュー表示中とタブ非表示の間は進めない。
 */

/* =========================================================
   純粋ロジック (テスト対象。DOM・THREE に触れない)
========================================================= */

/** 弾の型。Phase A は3種のみ (ひろがる/とくしゅは Phase C) */
type ShipAmmoKind = 'normal' | 'hard' | 'light';

/** 型ごとのパラメータ: ダメージ倍率とゾーン幅倍率 */
const SHIP_AMMO_PARAMS: Record<ShipAmmoKind, { damageMult: number; zoneMult: number; flightSec: number }> = {
  normal: { damageMult: 1.0, zoneMult: 1.0, flightSec: 0.9 },
  hard:   { damageMult: 1.4, zoneMult: 0.78, flightSec: 0.7 },
  light:  { damageMult: 0.65, zoneMult: 1.35, flightSec: 1.15 },
};

/**
 * 種族 (ENEMY_TYPES の name) ごとの弾の型の手書き割り当て表。
 * 「岩・殻・缶・凍っている」系は かたい、「軽い・ふわふわ・精」系は かるい。
 * 表に無い種族は element からの既定型に落ちる (getShipAmmoKind)。
 * evolved の判定は呼び出し側で進化後の名前を渡すこと。
 */
const SHIP_AMMO_KIND_BY_SPECIES: Record<string, ShipAmmoKind> = {
  // かたい弾: 殻・岩・缶・凍結・地蔵など、硬い見た目の種族
  '干し柿ゴーレム': 'hard',
  'カニマン': 'hard',
  'ケガ二マン': 'hard',
  'カニ衛兵隊長・壱': 'hard',
  'カニ衛兵隊長・弐': 'hard',
  'カニ衛兵隊長・参': 'hard',
  'カニロード': 'hard',
  'えびフライ兵士': 'hard',
  '期限切れ缶づめ兵': 'hard',
  '冷凍庫の番人': 'hard',
  'プレッツェルの騎士': 'hard',
  '高野豆腐将軍': 'hard',
  'あんぱん地蔵': 'hard',
  'パイナップル鎧武者': 'hard',
  '板チョコ': 'hard',
  // かるい弾: 軽い・ふわふわ・精など、軽い見た目の種族
  'いちごスライム': 'light',
  'ソフトクリームスライム': 'light',
  '大福おばけ': 'light',
  'ぶどう妖精トリオ': 'light',
  '海の精霊': 'light',
  '龍のひげ飴の精': 'light',
  '杏仁豆腐の精': 'light',
  '麹の精': 'light',
  'ブルーチーズの精': 'light',
  '梅干しの精': 'light',
  'マカロンの精': 'light',
  'シャーベットの精': 'light',
  'いちごかき氷の精': 'light',
  '水しぶきの分身': 'light',
  'しゃぶしゃぶゆらり': 'light',
  'キャンディツイスト': 'light',
};

/** element からの既定型 (手書き表に無い種族用) */
const SHIP_AMMO_KIND_BY_ELEMENT: Record<string, ShipAmmoKind> = {
  dark: 'hard',
  water: 'light',
  light: 'light',
  fire: 'normal',
  nature: 'normal',
};

/**
 * 仲間1体の弾の型を決める。種族名 (進化形は進化後の名前) の手書き表を最優先し、
 * 無ければ element の既定型、それも無ければ ふつう。
 */
function getShipAmmoKind(speciesName: string | undefined, element: string | undefined): ShipAmmoKind {
  if (speciesName && SHIP_AMMO_KIND_BY_SPECIES[speciesName]) return SHIP_AMMO_KIND_BY_SPECIES[speciesName];
  if (element && SHIP_AMMO_KIND_BY_ELEMENT[element]) return SHIP_AMMO_KIND_BY_ELEMENT[element];
  return 'normal';
}

/** 弾の型表示名 */
function getShipAmmoKindLabel(kind: ShipAmmoKind): string {
  if (kind === 'hard') return 'かたい弾';
  if (kind === 'light') return 'かるい弾';
  return 'ふつう弾';
}

/** 1発のダメージ (基本値×型倍率。仲間のステータスは使わない) */
function computeShipShotDamage(kind: ShipAmmoKind, baseDamage: number): number {
  return Math.max(1, Math.round(baseDamage * SHIP_AMMO_PARAMS[kind].damageMult));
}

/**
 * 接近の段階 (0=通常距離 / 1=中距離 / 2=近距離)。経過時間だけで決まる
 * (ship-battle-proposal.md 第4.4: [40秒, 90秒] が既定の境界)。
 */
function getShipApproachStage(elapsedMs: number, boundsMs: readonly number[]): number {
  if (elapsedMs >= (boundsMs[1] ?? 90000)) return 2;
  if (elapsedMs >= (boundsMs[0] ?? 40000)) return 1;
  return 0;
}

/**
 * タイミングリングのゾーン幅 (度)。基本幅×型倍率×接近倍率に、下限と上限を
 * 適用する。下限が「編成が偏っても当てやすさ」の保証になる (設計 第4.3)。
 */
function computeShipZoneDeg(kind: ShipAmmoKind, approachStage: number, base: {
  baseZoneDeg: number; minZoneDeg: number; maxZoneDeg: number; approachZoneMults: readonly number[];
}): number {
  const approachMult = base.approachZoneMults[approachStage] ?? 1.0;
  const raw = base.baseZoneDeg * SHIP_AMMO_PARAMS[kind].zoneMult * approachMult;
  return Math.min(base.maxZoneDeg, Math.max(base.minZoneDeg, raw));
}

/**
 * 船バトルの成績を、既存101のランク式 computeShip101Rank(defeats, damageTaken)
 * に渡せる形へ換算する (ランク制度の一本化。設計 第4.6)。
 *  - 撃破数相当: 与ダメージ割合×10 (100%で10。80%以上で S 圏、50%以上で A 圏)
 *  - 被ダメージ相当: 自船の被ダメージ割合×900 (現行101の味方HPスケールに合わせる。
 *    全損傷で900 = A 条件の境界。S は被ダメージ割合 約44% 以下)
 */
function convertShipBattleToRankParams(damageDealtRatio: number, playerDamageTaken: number, playerMaxHp: number): { defeats: number; damageTaken: number } {
  const dealt = Math.min(1, Math.max(0, damageDealtRatio));
  const takenRatio = playerMaxHp > 0 ? Math.min(1, Math.max(0, playerDamageTaken / playerMaxHp)) : 0;
  return {
    defeats: Math.floor(dealt * 10),
    damageTaken: Math.round(takenRatio * 900),
  };
}

/**
 * 船バトルの決着種別からランクを決める。既存の computeShip101Rank が
 * 読み込まれていない環境では null (ランクなし) を返す。
 *  - sunk: 敵船HPを削り切った
 *  - timeoutBoarding: 時間切れだが与ダメージ25%以上で接舷できる (設計 第4.6)
 *  - escaped / sunkPlayer / abandoned: ランクなし
 */
function computeShipBattleRank(outcome: string, damageDealtRatio: number, playerDamageTaken: number, playerMaxHp: number): 'S' | 'A' | 'B' | null {
  if (outcome !== 'sunk' && outcome !== 'timeoutBoarding') return null;
  const rankFn = (window as any).computeShip101Rank;
  if (typeof rankFn !== 'function') return null;
  const params = convertShipBattleToRankParams(damageDealtRatio, playerDamageTaken, playerMaxHp);
  return rankFn(params.defeats, params.damageTaken) as 'S' | 'A' | 'B';
}

(window as any).getShipAmmoKind = getShipAmmoKind;
(window as any).computeShipShotDamage = computeShipShotDamage;
(window as any).getShipApproachStage = getShipApproachStage;
(window as any).computeShipZoneDeg = computeShipZoneDeg;
(window as any).convertShipBattleToRankParams = convertShipBattleToRankParams;
(window as any).computeShipBattleRank = computeShipBattleRank;

/* =========================================================
   3D 構築 (船バトル専用シーン。battleRenderer だけを借りる)
========================================================= */

interface ShipBattleParticle {
  mesh: any;
  vx: number; vy: number; vz: number;
  life: number; maxLife: number;
  grow: number;
}

interface ShipBattleFlight {
  model: any;
  fromX: number; fromY: number; fromZ: number;
  toX: number; toY: number; toZ: number;
  peakY: number;
  durationSec: number;
  elapsedSec: number;
  isEnemyShell: boolean;
  willHit: boolean;
  ammoKind: ShipAmmoKind | null;
  onDone: () => void;
}

interface ShipBattleState {
  active: boolean;
  scene: any;
  camera: any;
  composer: any;
  playerShip: any;
  enemyShip: any;
  aimMarker: any;
  ammoModels: Map<any, any>;
  currentAmmoModel: any;
  particles: ShipBattleParticle[];
  flight: ShipBattleFlight | null;
  enemyFlight: ShipBattleFlight | null;
  // 進行
  phase: 'aim' | 'ring' | 'flight' | 'boarding' | 'over';
  boardingLeftMs: number;
  deckBattleOnBoarding: boolean;
  playerHp: number;
  enemyHp: number;
  elapsedMs: number;
  reloadLeftMs: number;
  counterLeftMs: number;
  ring: any;
  ringTimeoutLeftMs: number;
  ringHintShown: boolean;
  // 照準・敵船
  aimOffset: number;
  aimDir: number;
  aimDragX: number | null;
  enemyBaseX: number;
  enemyX: number;
  enemyMovePhase: number;
  enemySpeedFactor: number;
  enemySpeedChangeLeftMs: number;
  // 弾の順番
  ammoQueue: Array<{ fighter: any; kind: ShipAmmoKind; name: string }>;
  ammoIndex: number;
  // 成績
  shotsFired: number;
  shotsHit: number;
  outcome: string | null;
  timeLimitMs: number | null;
  // 入力
  prevConfirmDown: boolean;
  keysBound: boolean;
  // キャンバスの借用
  canvasOriginalParent: Node | null;
  canvasOriginalNext: Node | null;
  cameraShakeMs: number;
  messageTimerMs: number;
  startedAt: number;
}

let shipBattle: ShipBattleState | null = null;

function shipBattleBase(): typeof SHIP_BATTLE_BASE {
  return (window as any).SHIP_BATTLE_BASE ?? SHIP_BATTLE_BASE;
}

/** 船バトル用の船を新規に作る (流用できる船モデルが無いため。設計 第2.4)。
 *  船首は +x 方向。敵船は呼び出し側で rotation.y = π にして向かい合わせる。
 *  userData.muzzle に大砲の発射口 (船のローカル座標) を入れる。 */
function buildShipBattleVessel(enemy: boolean): any {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: enemy ? 0x5a4630 : 0x7a5230, flatShading: true, roughness: 0.85 });
  const darkWood = new THREE.MeshStandardMaterial({ color: enemy ? 0x42321f : 0x54382a, flatShading: true, roughness: 0.9 });
  const hullMat = new THREE.MeshStandardMaterial({ color: enemy ? 0x4f6248 : 0x8a5a30, flatShading: true, roughness: 0.85 });
  // 船体
  const hull = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.15, 1.9), hullMat);
  hull.position.y = 0.75;
  g.add(hull);
  const bow = new THREE.Mesh(new THREE.ConeGeometry(1.05, 1.5, 4), hullMat);
  bow.rotation.z = -Math.PI / 2;
  bow.rotation.y = Math.PI / 4;
  bow.position.set(2.9, 0.72, 0);
  g.add(bow);
  const stern = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.5, 1.9), darkWood);
  stern.position.set(-2.35, 0.95, 0);
  g.add(stern);
  // 甲板
  const deck = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.14, 1.95), darkWood);
  deck.position.y = 1.38;
  g.add(deck);
  // マストと帆
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 3.6, 7), darkWood);
  mast.position.set(-0.2, 3.1, 0);
  g.add(mast);
  const sailMat = new THREE.MeshStandardMaterial({ color: enemy ? 0x9db98a : 0xf3ead2, side: THREE.DoubleSide, flatShading: true, roughness: 1 });
  const sail = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 2.1), sailMat);
  sail.position.set(-0.2, 3.35, 0.06);
  g.add(sail);
  const flag = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.5, 0.05),
    new THREE.MeshStandardMaterial({ color: enemy ? 0x3f7a4d : 0xd84a35, flatShading: true, roughness: 0.8 }));
  flag.position.set(0.3, 4.75, 0);
  g.add(flag);
  if (enemy) {
    // カビの斑点 (敵船の目印)
    const moldMat = new THREE.MeshStandardMaterial({ color: 0x4fae93, flatShading: true, roughness: 1 });
    [[-1.6, 1.05, 0.97], [0.4, 0.55, 0.97], [1.5, 1.2, 0.9], [-0.7, 0.8, -0.97], [2.0, 0.6, -0.9]].forEach(([x, y, z], i) => {
      const spot = new THREE.Mesh(new THREE.SphereGeometry(0.24 + (i % 3) * 0.07, 7, 6), moldMat);
      spot.scale.set(1.3, 0.6, 1);
      spot.position.set(x!, y!, z!);
      g.add(spot);
    });
  }
  // 大砲 (101甲板の大砲と同じ形を、シーンへ勝手に追加しない形で自前に作る)
  const cannon = buildShipBattleCannon();
  cannon.position.set(1.5, 1.45, 0.55);
  cannon.rotation.y = Math.PI / 2; // 砲身が +x (相手側) を向く
  g.add(cannon);
  const cannon2 = buildShipBattleCannon();
  cannon2.position.set(1.5, 1.45, -0.55);
  cannon2.rotation.y = Math.PI / 2;
  g.add(cannon2);
  // 樽
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0x9a7443, flatShading: true, roughness: 0.85 });
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.7, 9), barrelMat);
  barrel.position.set(-1.5, 1.8, 0.6);
  g.add(barrel);
  // 船の真下の簡易の影 (影マップは使わない。設計 第8.1)
  const blob = new THREE.Mesh(new THREE.CircleGeometry(2.9, 20),
    new THREE.MeshBasicMaterial({ color: 0x0a2e45, transparent: true, opacity: 0.28, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = -0.55;
  blob.scale.set(1, 0.45, 1);
  blob.name = 'ship-blob-shadow';
  g.add(blob);
  g.userData.muzzle = new THREE.Vector3(2.15, 1.85, 0.55);
  return g;
}

/** 大砲の小物 (砲身は -z 方向が正面。呼び出し側で回して使う) */
function buildShipBattleCannon(): any {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x54382a, flatShading: true, roughness: 0.85 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x3a3a44, flatShading: true, metalness: 0.55, roughness: 0.45 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.3, 0.7), wood);
  base.position.y = 0.15;
  g.add(base);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.17, 1.0, 10), iron);
  barrel.rotation.x = Math.PI / 2 - 0.1;
  barrel.position.set(0, 0.5, -0.1);
  g.add(barrel);
  [-1, 1].forEach((side) => {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.07, 10), wood);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(side * 0.5, 0.21, 0.18);
    g.add(wheel);
  });
  return g;
}

/** 仲間モデルを弾用に正規化した複製を作る (表示専用。本体データには触れない) */
function buildShipAmmoModel(fighter: any): any {
  const wrap = new THREE.Group();
  let model: any = null;
  try {
    if (fighter?.typeRef && typeof fighter.typeRef.build === 'function') {
      model = (fighter.evolved && typeof fighter.typeRef.evolvedBuild === 'function')
        ? fighter.typeRef.evolvedBuild({ ally: true })
        : fighter.typeRef.build({ ally: true, hatless: true });
    }
  } catch { model = null; }
  if (!model) {
    // お絵かき仲間など typeRef が無い場合は、色つきの丸で代用する
    const color = typeof fighter?.color === 'number' ? fighter.color : 0xffb52e;
    model = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10),
      new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.7 }));
  }
  // 弾らしい大きさ (最大寸法 0.85) にそろえ、中心を原点へ寄せる
  try {
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const s = 0.85 / maxDim;
    model.scale.multiplyScalar(s);
    model.position.set(-center.x * s, -center.y * s, -center.z * s);
  } catch { /* 測れないモデルはそのまま使う */ }
  wrap.add(model);
  return wrap;
}

/** 水しぶき・煙の簡易パーティクルを出す */
function spawnShipParticles(st: ShipBattleState, x: number, y: number, z: number, kind: 'splash' | 'smoke', count: number): void {
  for (let i = 0; i < count; i++) {
    const isSmoke = kind === 'smoke';
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(isSmoke ? 0.22 : 0.09, 7, 6),
      new THREE.MeshBasicMaterial({
        color: isSmoke ? 0x5a5a5a : 0xdff4ff,
        transparent: true, opacity: isSmoke ? 0.55 : 0.9, depthWrite: false,
      }),
    );
    mesh.position.set(x + (Math.random() - 0.5) * 0.5, y, z + (Math.random() - 0.5) * 0.5);
    st.scene.add(mesh);
    st.particles.push({
      mesh,
      vx: (Math.random() - 0.5) * (isSmoke ? 0.7 : 2.4),
      vy: isSmoke ? 1.0 + Math.random() * 0.8 : 2.2 + Math.random() * 1.8,
      vz: (Math.random() - 0.5) * (isSmoke ? 0.7 : 2.4),
      life: 1, maxLife: isSmoke ? 0.85 : 0.7,
      grow: isSmoke ? 1.6 : 0,
    });
  }
}

function updateShipParticles(st: ShipBattleState, dt: number): void {
  for (let i = st.particles.length - 1; i >= 0; i--) {
    const p = st.particles[i]!;
    p.life -= dt / p.maxLife;
    if (p.life <= 0) {
      st.scene.remove(p.mesh);
      p.mesh.geometry?.dispose?.();
      p.mesh.material?.dispose?.();
      st.particles.splice(i, 1);
      continue;
    }
    if (p.grow === 0) p.vy -= 6.5 * dt; // 水しぶきは重力で落ちる。煙は浮く
    p.mesh.position.x += p.vx * dt;
    p.mesh.position.y += p.vy * dt;
    p.mesh.position.z += p.vz * dt;
    if (p.grow > 0) p.mesh.scale.setScalar(1 + (1 - p.life) * p.grow);
    p.mesh.material.opacity = (p.grow > 0 ? 0.55 : 0.9) * Math.max(0, p.life);
  }
}

/* =========================================================
   進行管理
========================================================= */

function shipBattleEl(id: string): HTMLElement | null {
  return document.getElementById(id);
}

function isShipBattleActive(): boolean {
  return !!shipBattle && shipBattle.active;
}

/** ポーズ条件: タブ非表示、または会話・確認・メニュー等のモーダルが出ている間は
 *  タイマーを進めない (設計 第8.3)。船バトルの結果モーダルは 'over' 後にしか
 *  出ないので、ここでは自前オーバーレイ自体はモーダル判定の対象外にしておく
 *  (結果モーダルは modal-overlay クラスを持つため、'over' 後は自然に止まる)。 */
function isShipBattlePaused(st: ShipBattleState): boolean {
  if (st.phase === 'over') return true;
  if (typeof document !== 'undefined' && document.hidden) return true;
  if (typeof (window as any).isAnyOverlayVisible === 'function' && (window as any).isAnyOverlayVisible()) return true;
  if ((window as any).dialogueOpen || (window as any).confirmDialogOpen) return true;
  return false;
}

/** 現在のパーティ編成から弾の順番を作る (主人公は撃たない。設計 第4.3) */
function buildShipAmmoQueue(): Array<{ fighter: any; kind: ShipAmmoKind; name: string }> {
  const members: any[] = (typeof party !== 'undefined' && Array.isArray(party)) ? party : [];
  return members.map((fighter: any) => {
    const speciesName = fighter?.evolved && fighter?.typeRef?.evolvedName
      ? fighter.typeRef.evolvedName
      : (fighter?.typeRef?.name ?? fighter?.name);
    return {
      fighter,
      kind: getShipAmmoKind(speciesName, fighter?.element ?? fighter?.typeRef?.element),
      name: fighter?.name ?? 'なかま',
    };
  });
}

interface ShipBattleOptions {
  /** 制限時間 (ms)。null は無制限 (海版) */
  timeLimitMs: number | null;
  /** 接舷できる決着のとき、結果表示にせず甲板戦 (船長戦) へ接続する (A2・イベント版) */
  deckBattleOnBoarding?: boolean;
  onFinish?: (result: { outcome: string; rank: 'S' | 'A' | 'B' | null }) => void;
}

function startShipBattle(opts: ShipBattleOptions): boolean {
  if (isShipBattleActive()) return false;
  const renderer = (window as any).battleRenderer;
  const canvas = document.getElementById('battle-canvas') as HTMLCanvasElement | null;
  const overlay = shipBattleEl('ship-battle-overlay');
  if (!renderer || !canvas || !overlay) {
    if (typeof (window as any).showToast === 'function') (window as any).showToast('まだ準備ができていないみたい…');
    return false;
  }
  const ammoQueue = buildShipAmmoQueue();
  if (ammoQueue.length === 0) {
    if (typeof (window as any).showToast === 'function') (window as any).showToast('弾になる仲間がいないよ。仲間を連れてきてね');
    return false;
  }
  const base = shipBattleBase();

  // 専用シーンの構築
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x8ec9e8);
  scene.fog = new THREE.Fog(0x8ec9e8, 18, 46);
  const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 120);
  camera.position.set(0, 5.4, 12.2);
  camera.lookAt(0, 0.2, 0);
  scene.add(new THREE.HemisphereLight(0xd8efff, 0x2e5f7a, 0.95));
  const sun = new THREE.DirectionalLight(0xfff2d8, 0.75);
  sun.position.set(6, 10, 7);
  scene.add(sun);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(90, 44),
    new THREE.MeshStandardMaterial({ color: 0x2e7fb8, roughness: 0.55, metalness: 0.05 }));
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -0.35;
  scene.add(sea);
  // 遠くの雲 (見た目のみ)
  const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });
  [[-14, 7.5, -14], [10, 8.6, -16], [2, 9.4, -20], [-6, 6.8, -12]].forEach(([x, y, z]) => {
    const cloud = new THREE.Mesh(new THREE.SphereGeometry(1.6, 8, 6), cloudMat);
    cloud.scale.set(1.8, 0.45, 1);
    cloud.position.set(x!, y!, z!);
    scene.add(cloud);
  });

  const playerShip = buildShipBattleVessel(false);
  playerShip.position.set(-4.7, 0, 0);
  scene.add(playerShip);
  const enemyShip = buildShipBattleVessel(true);
  enemyShip.rotation.y = Math.PI;
  enemyShip.position.set(4.7, 0, 0.4);
  scene.add(enemyShip);

  // 照準マーカー (敵船の上を左右に往復する)
  const aimMarker = new THREE.Group();
  const ringMesh = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.56, 24),
    new THREE.MeshBasicMaterial({ color: 0xff4b33, side: THREE.DoubleSide, depthWrite: false }));
  aimMarker.add(ringMesh);
  const dotMesh = new THREE.Mesh(new THREE.CircleGeometry(0.09, 12),
    new THREE.MeshBasicMaterial({ color: 0xff4b33, depthWrite: false }));
  aimMarker.add(dotMesh);
  aimMarker.position.set(4.7, 2.45, 0.4);
  scene.add(aimMarker);

  let composer: any = null;
  try {
    composer = new THREE.EffectComposer(renderer);
    composer.addPass(new THREE.RenderPass(scene, camera));
  } catch { composer = null; }

  const st: ShipBattleState = {
    active: true,
    scene, camera, composer,
    playerShip, enemyShip, aimMarker,
    ammoModels: new Map(),
    currentAmmoModel: null,
    particles: [],
    flight: null,
    enemyFlight: null,
    phase: 'aim',
    boardingLeftMs: 0,
    deckBattleOnBoarding: !!opts.deckBattleOnBoarding,
    playerHp: base.playerShipMaxHp,
    enemyHp: base.enemyShipMaxHp,
    elapsedMs: 0,
    reloadLeftMs: 600,
    counterLeftMs: base.counterIntervalMs,
    ring: null,
    ringTimeoutLeftMs: 0,
    ringHintShown: false,
    aimOffset: 0,
    aimDir: 1,
    aimDragX: null,
    enemyBaseX: 4.7,
    enemyX: 4.7,
    enemyMovePhase: Math.random() * Math.PI * 2,
    enemySpeedFactor: 0.7,
    enemySpeedChangeLeftMs: 4000,
    ammoQueue,
    ammoIndex: 0,
    shotsFired: 0,
    shotsHit: 0,
    outcome: null,
    timeLimitMs: opts.timeLimitMs,
    prevConfirmDown: false,
    keysBound: false,
    canvasOriginalParent: canvas.parentNode,
    canvasOriginalNext: canvas.nextSibling,
    cameraShakeMs: 0,
    messageTimerMs: 0,
    startedAt: performance.now(),
  };
  (st as any).onFinish = opts.onFinish;
  shipBattle = st;
  // 開始直前に押されていた決定キー (確認ダイアログの「はい」等) を持ち越して
  // 誤発射しないよう、現在のキー状態を「前フレーム」として取り込む
  const keysNow = (window as any).keys || {};
  st.prevConfirmDown = !!(keysNow['z'] || keysNow['enter'] || keysNow[' ']);

  // タイマーの所属スコープ (設計 第8.3)。実タイマーは update 側の蓄積で管理し、
  // スコープは開始/終了の境界として使う (終了時に cancel して残存を断つ)。
  if (typeof (window as any).beginGameRuntimeScope === 'function') {
    (window as any).beginGameRuntimeScope('ship-battle');
  }

  // キャンバスを借りる: 自前オーバーレイへ移し、終了時に元の場所へ戻す
  const stageEl = shipBattleEl('ship-battle-stage');
  if (stageEl) stageEl.appendChild(canvas);
  overlay.style.display = 'flex';
  resizeShipBattle();

  showCurrentAmmo(st);
  updateShipBattleHud(st);
  showShipBattleMessage(st, '大砲で てきの船を ねらえ！', 1400);
  return true;
}

/** イベント版 (海賊デー101) の入口。曜日ゲートは入口側 (event-stage) が担う。
 *  A2 からは接舷できる決着で甲板戦 (カビカビ船長戦) へ接続する。 */
function startShipBattleEvent101(): boolean {
  if (!(window as any).FEATURE_FLAGS?.shipBattle) return false;
  return startShipBattle({ timeLimitMs: shipBattleBase().eventTimeLimitMs, deckBattleOnBoarding: true });
}

function resizeShipBattle(): void {
  const st = shipBattle;
  if (!st) return;
  const renderer = (window as any).battleRenderer;
  const canvas = document.getElementById('battle-canvas') as HTMLCanvasElement | null;
  if (!renderer || !canvas) return;
  const w = canvas.clientWidth || window.innerWidth || 460;
  const h = canvas.clientHeight || window.innerHeight || 210;
  renderer.setSize(w, h, false);
  if (st.composer) st.composer.setSize(w, h);
  st.camera.aspect = w / h;
  // 縦持ちでは横の視野が狭く両船 (±4.7) が画面外に出るため、両船と
  // その外側の海までが収まるよう、アスペクトから距離を逆算して引く。
  const vHalf = THREE.MathUtils.degToRad(st.camera.fov / 2);
  const hHalf = Math.atan(Math.tan(vHalf) * st.camera.aspect);
  const dist = Math.min(30, Math.max(12.2, 6.6 / Math.tan(hHalf)));
  st.camera.position.z = dist;
  st.camera.lookAt(0, 0.2, 0);
  st.camera.updateProjectionMatrix();
  const fog = (st.scene as any)?.fog;
  if (fog) { fog.near = dist + 8; fog.far = dist + 36; }
}

/** 現在の弾を大砲の上に表示する */
function showCurrentAmmo(st: ShipBattleState): void {
  if (st.currentAmmoModel) {
    st.scene.remove(st.currentAmmoModel);
    st.currentAmmoModel = null;
  }
  const entry = st.ammoQueue[st.ammoIndex % st.ammoQueue.length];
  if (!entry) return;
  let model = st.ammoModels.get(entry.fighter);
  if (!model) {
    model = buildShipAmmoModel(entry.fighter);
    st.ammoModels.set(entry.fighter, model);
  }
  st.currentAmmoModel = model;
  st.scene.add(model);
  updateShipBattleAmmoButton(st);
}

function currentAmmoMuzzleWorld(st: ShipBattleState): { x: number; y: number; z: number } {
  const m = st.playerShip.userData.muzzle as any;
  const v = new THREE.Vector3(m.x, m.y, m.z);
  st.playerShip.localToWorld(v);
  return { x: v.x, y: v.y, z: v.z };
}

function updateShipBattleAmmoButton(st: ShipBattleState): void {
  const btn = shipBattleEl('ship-battle-ammo-btn');
  if (!btn) return;
  const entry = st.ammoQueue[st.ammoIndex % st.ammoQueue.length];
  if (!entry) { btn.textContent = ''; return; }
  btn.innerHTML = `つぎの弾<br><b>${entry.name}</b>（${getShipAmmoKindLabel(entry.kind)}）`;
}

function updateShipBattleHud(st: ShipBattleState): void {
  const base = shipBattleBase();
  const pFill = shipBattleEl('ship-battle-player-hp-fill');
  const eFill = shipBattleEl('ship-battle-enemy-hp-fill');
  const pText = shipBattleEl('ship-battle-player-hp-text');
  const eText = shipBattleEl('ship-battle-enemy-hp-text');
  if (pFill) pFill.style.width = `${Math.max(0, (st.playerHp / base.playerShipMaxHp) * 100)}%`;
  if (eFill) eFill.style.width = `${Math.max(0, (st.enemyHp / base.enemyShipMaxHp) * 100)}%`;
  if (pText) pText.textContent = `HP ${Math.max(0, Math.ceil(st.playerHp))} / ${base.playerShipMaxHp}`;
  if (eText) eText.textContent = `HP ${Math.max(0, Math.ceil(st.enemyHp))} / ${base.enemyShipMaxHp}`;
  const timer = shipBattleEl('ship-battle-timer');
  if (timer) {
    if (st.timeLimitMs === null) {
      timer.textContent = '⚓';
      timer.classList.remove('ship-timer-low');
    } else {
      const left = Math.max(0, st.timeLimitMs - st.elapsedMs);
      const sec = Math.ceil(left / 1000);
      timer.textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
      timer.classList.toggle('ship-timer-low', left <= 30000);
    }
  }
}

function showShipBattleMessage(st: ShipBattleState, text: string, durationMs: number): void {
  const el = shipBattleEl('ship-battle-message');
  if (!el) return;
  el.textContent = text;
  el.classList.add('show');
  st.messageTimerMs = durationMs;
}

/* ---------- 発射とタイミングリング ---------- */

function tryShipBattleFireOrPress(st: ShipBattleState): void {
  if (st.phase === 'boarding') { startDeckBattle(st); return; } // 接舷演出のスキップ
  if (st.phase === 'ring') {
    if (st.ring) st.ring.press();
    return;
  }
  if (st.phase !== 'aim' || st.reloadLeftMs > 0) return;
  const base = shipBattleBase();
  const entry = st.ammoQueue[st.ammoIndex % st.ammoQueue.length];
  if (!entry) return;
  const ringEl = shipBattleEl('ship-battle-ring');
  if (!ringEl || typeof (window as any).createTimingRing !== 'function') return;
  const stage = getShipApproachStage(st.elapsedMs, base.approachStageBoundsMs);
  const zoneDeg = computeShipZoneDeg(entry.kind, stage, base);
  st.phase = 'ring';
  st.ringTimeoutLeftMs = base.ringDurationMs * 1.35;
  // 初回だけリングの読み方を小さく案内する (釣り未経験者への担保。設計 第8.2)
  const record = typeof (window as any).getShipBattleRecord === 'function' ? (window as any).getShipBattleRecord() : { plays: 0 };
  if (!st.ringHintShown && (record?.plays ?? 0) === 0) {
    st.ringHintShown = true;
    const hint = shipBattleEl('ship-battle-ring-hint');
    if (hint) hint.style.display = 'block';
  }
  st.ring = (window as any).createTimingRing(ringEl, {
    durationMs: base.ringDurationMs,
    zoneSizeDeg: zoneDeg,
    ringColor: '#d84a35',
    onResult: (success: boolean) => onShipRingResult(st, success),
  });
  const fireBtn = shipBattleEl('ship-battle-fire-btn');
  if (fireBtn) fireBtn.textContent = 'とめろ！';
}

function onShipRingResult(st: ShipBattleState, success: boolean): void {
  if (!shipBattle || shipBattle !== st || st.phase !== 'ring') return;
  const hint = shipBattleEl('ship-battle-ring-hint');
  if (hint) hint.style.display = 'none';
  const fireBtn = shipBattleEl('ship-battle-fire-btn');
  if (fireBtn) fireBtn.textContent = 'うつ';
  st.ring = null;
  const entry = st.ammoQueue[st.ammoIndex % st.ammoQueue.length];
  if (!entry) { st.phase = 'aim'; return; }
  const base = shipBattleBase();
  const aimWorldX = st.enemyX + st.aimOffset;
  const hitAim = Math.abs(aimWorldX - st.enemyX) <= 1.7;
  const willHit = success && hitAim;
  const muzzle = currentAmmoMuzzleWorld(st);
  let toX: number; let toY: number;
  if (willHit) {
    toX = st.enemyX; toY = 1.0;
  } else if (success) {
    toX = aimWorldX; toY = -0.3; // 狙いは合ったが船体には当たらず海へ
  } else {
    toX = muzzle.x + (st.enemyX - muzzle.x) * (0.35 + Math.random() * 0.2); toY = -0.3; // 届かず中間の海へ
  }
  const model = st.currentAmmoModel;
  st.currentAmmoModel = null;
  st.shotsFired++;
  if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.hitBig === 'function') (window as any).SFX.hitBig();
  st.phase = 'flight';
  st.flight = {
    model,
    fromX: muzzle.x, fromY: muzzle.y, fromZ: muzzle.z,
    toX, toY, toZ: 0.4,
    peakY: Math.max(muzzle.y, toY) + (entry.kind === 'light' ? 3.4 : entry.kind === 'hard' ? 1.4 : 2.4),
    durationSec: SHIP_AMMO_PARAMS[entry.kind].flightSec,
    elapsedSec: 0,
    isEnemyShell: false,
    willHit,
    ammoKind: entry.kind,
    onDone: () => {
      if (willHit) {
        const dmg = computeShipShotDamage(entry.kind, base.baseDamage);
        st.enemyHp = Math.max(0, st.enemyHp - dmg);
        st.shotsHit++;
        spawnShipParticles(st, st.enemyX, 1.6, 0.4, 'smoke', 7);
        showShipBattleMessage(st, `命中！ ${entry.name} -${dmg}`, 1100);
        if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.hit === 'function') (window as any).SFX.hit();
      } else {
        spawnShipParticles(st, toX, 0.1, 0.4, 'splash', 9);
        showShipBattleMessage(st, success ? 'ねらいが それた…' : 'とどかなかった…', 1000);
      }
      if (model) st.scene.remove(model);
      st.phase = 'aim';
      st.reloadLeftMs = base.reloadMs;
      st.ammoIndex = (st.ammoIndex + 1) % st.ammoQueue.length;
      showCurrentAmmo(st);
      updateShipBattleHud(st);
      checkShipBattleEnd(st);
    },
  };
  if (model) {
    model.position.set(muzzle.x, muzzle.y, muzzle.z);
    if (!model.parent) st.scene.add(model);
  }
}

/** 敵船の反撃 (回避操作なし。当たる/外れるは確率で決まる。設計 第4.4) */
function enemyShipShoot(st: ShipBattleState): void {
  const base = shipBattleBase();
  const m = st.enemyShip.userData.muzzle as any;
  const v = new THREE.Vector3(m.x, m.y, m.z);
  st.enemyShip.localToWorld(v);
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.27, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0x2b2b33, flatShading: true, roughness: 0.6 }));
  shell.position.set(v.x, v.y, v.z);
  st.scene.add(shell);
  const willHit = Math.random() < base.counterHitRate;
  const targetX = willHit ? -4.15 : -4.7 + 1.8 + Math.random() * 1.2;
  // 敵の弾が飛んでいる間も自分の発射は続けられるよう、flight とは別に保持する
  st.enemyFlight = {
    model: shell,
    fromX: v.x, fromY: v.y, fromZ: v.z,
    toX: targetX, toY: willHit ? 1.0 : -0.3, toZ: 0,
    peakY: Math.max(v.y, 1.0) + 2.2,
    durationSec: 1.05,
    elapsedSec: 0,
    isEnemyShell: true,
    willHit,
    ammoKind: null,
    onDone: () => {
      st.scene.remove(shell);
      shell.geometry?.dispose?.();
      shell.material?.dispose?.();
      if (willHit) {
        st.playerHp = Math.max(0, st.playerHp - base.counterDamage);
        spawnShipParticles(st, -4.15, 1.7, 0, 'smoke', 7);
        st.cameraShakeMs = 320;
        showShipBattleMessage(st, `てきの攻撃！ 船に -${base.counterDamage}`, 1100);
        updateShipBattleHud(st);
        checkShipBattleEnd(st);
      } else {
        spawnShipParticles(st, targetX, 0.1, 0, 'splash', 8);
      }
    },
  };
}

function advanceShipFlight(f: ShipBattleFlight, dt: number): boolean {
  f.elapsedSec += dt;
  const t = Math.min(1, f.elapsedSec / f.durationSec);
  if (f.model) {
    const x = f.fromX + (f.toX - f.fromX) * t;
    const y = f.fromY + (f.toY - f.fromY) * t + Math.sin(t * Math.PI) * Math.max(0, f.peakY - Math.max(f.fromY, f.toY));
    const z = f.fromZ + (f.toZ - f.fromZ) * t;
    f.model.position.set(x, y, z);
    f.model.rotation.x += dt * 6;
    f.model.rotation.z += dt * 4;
  }
  if (t >= 1) { f.onDone(); return true; }
  return false;
}

/* ---------- 決着 ---------- */

function shipBattleDamageRatio(st: ShipBattleState): number {
  const base = shipBattleBase();
  return 1 - (st.enemyHp / base.enemyShipMaxHp);
}

function checkShipBattleEnd(st: ShipBattleState): void {
  if (st.phase === 'over' || st.phase === 'boarding') return;
  if (st.enemyHp <= 0) { finishShipBattle(st, 'sunk'); return; }
  if (st.playerHp <= 0) { finishShipBattle(st, 'sunkPlayer'); return; }
  if (st.timeLimitMs !== null && st.elapsedMs >= st.timeLimitMs) {
    finishShipBattle(st, shipBattleDamageRatio(st) >= shipBattleBase().boardingDamageRatio ? 'timeoutBoarding' : 'escaped');
  }
}

/** 接舷演出の長さ (ms)。決定キー/「うつ」ボタンでスキップできる */
const SHIP_BOARDING_DURATION_MS = 2800;

function finishShipBattle(st: ShipBattleState, outcome: string): void {
  if (st.phase === 'over') return;
  if (st.phase === 'boarding' && outcome !== 'abandoned') return; // 接舷中は決着を変えない
  st.outcome = outcome;
  if (st.ring) { st.ring.destroy(); st.ring = null; }
  // A2: 接舷できる決着は結果表示にせず、接舷演出 → 甲板戦 (船長戦) へ進む。
  // 記録 (挑戦回数・ベストランク) は甲板戦の決着時にまとめて付ける
  // (大砲フェーズの時点で付けると、甲板戦の結果と二重になるため)。
  if (st.phase !== 'boarding' && st.deckBattleOnBoarding && (outcome === 'sunk' || outcome === 'timeoutBoarding')) {
    st.phase = 'boarding';
    st.boardingLeftMs = SHIP_BOARDING_DURATION_MS;
    showShipBattleMessage(st, '接舷！ 甲板へ 乗りこむ！', 2600);
    if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.warp === 'function') (window as any).SFX.warp();
    return;
  }
  st.phase = 'over';
  showShipBattleResult(st, outcome);
}

/** A1 の結果表示 (ランク記録つき)。甲板戦へ進まない決着はすべてここに来る */
function showShipBattleResult(st: ShipBattleState, outcome: string): void {
  const base = shipBattleBase();
  const ratio = shipBattleDamageRatio(st);
  const playerTaken = base.playerShipMaxHp - st.playerHp;
  const rank = computeShipBattleRank(outcome, ratio, playerTaken, base.playerShipMaxHp);
  if (typeof (window as any).recordShipBattleResult === 'function') {
    (window as any).recordShipBattleResult(rank);
  }
  const titles: Record<string, string> = {
    sunk: 'てきの船を しずめた！',
    timeoutBoarding: '船長の船を 追いつめた！',
    escaped: 'てきの船に 逃げられた…',
    sunkPlayer: '波に流されて 港にもどった…',
    abandoned: '港に もどった',
  };
  const lines: string[] = [];
  lines.push(`与ダメージ ${Math.round(ratio * 100)}%（命中 ${st.shotsHit} / ${st.shotsFired} 発）`);
  lines.push(`船のダメージ ${playerTaken}`);
  if (rank) lines.push(`ランク【${rank}】！`);
  else if (outcome === 'escaped') lines.push('与ダメージ25%以上で 接舷できるよ');
  else if (outcome === 'sunkPlayer') lines.push('ペナルティはないよ。港で船は直してもらえるよ');
  const titleEl = shipBattleEl('ship-battle-result-title');
  const bodyEl = shipBattleEl('ship-battle-result-body');
  const resultEl = shipBattleEl('ship-battle-result');
  if (titleEl) titleEl.textContent = titles[outcome] ?? 'おわり';
  if (bodyEl) bodyEl.textContent = lines.join('\n');
  if (resultEl) resultEl.style.display = 'flex';
  if (typeof (st as any).onFinish === 'function') (st as any).onFinish({ outcome, rank });
}

/* =========================================================
   A2: 甲板戦 (カビカビ船長戦) への接続
   接舷できたら、大砲フェーズの成績を既存101の周回追跡 (ship101Run) に
   換算して渡し、ステージ文脈を 101 のボスアリーナへ一時的に切り替えて
   既存の startBattle で船長戦を始める。勝利時は battle-commands 側の
   101 勝利分岐が runEventWreckFinale に shipBattleDeckFinaleNext を渡し、
   報酬・仲間・ランクはすべて既存の正規経路に一本化される。
   敗北・中断時は endBattle から shipBattleDeckBattleCleanup が呼ばれ、
   文脈と追跡を元に戻す (敗北そのものは既存のゲームオーバー処理)。
========================================================= */

interface ShipDeckBattleContext {
  savedStageNo: any;
  savedMapMode: any;
  resolved: boolean;
}

let shipDeckBattle: ShipDeckBattleContext | null = null;

function isShipBattleDeckBattle(): boolean {
  return !!shipDeckBattle;
}

/** ステージ文脈の切り替え (素の変数と window の両方。他ファイルの流儀に合わせる) */
function applyShipStageContext(stageNo: any, mapMode: any): void {
  currentStageNo = stageNo;
  currentMapMode = mapMode;
  (window as any).currentStageNo = stageNo;
  (window as any).currentMapMode = mapMode;
}

function restoreShipDeckStageContext(): void {
  const ctx = shipDeckBattle;
  shipDeckBattle = null;
  if (!ctx) return;
  applyShipStageContext(ctx.savedStageNo, ctx.savedMapMode);
}

/**
 * 甲板戦の船長 (BattleEnemy) を作る。倍率はフィールドの spawnBoss と同じ
 * 分岐・同じ既定値を使う (ステージ101なので通常は汎用倍率)。数値は既存の
 * カビカビ船長 (ENEMY_TYPES) そのまま。
 */
function buildShipBattleCaptainEnemy(): any | null {
  const types = (window as any).ENEMY_TYPES || [];
  const idx = types.findIndex((e: any) => e && e.name === 'カビカビ船長');
  if (idx < 0) return null;
  const baseType = types[idx];
  const stageNo = (window as any).currentStageNo;
  const hpMult = stageNo === 1 ? ((window as any).BOSS_HP_MULT_STAGE1 ?? 3)
    : stageNo === 2 ? ((window as any).BOSS_HP_MULT_STAGE2 ?? 4.5)
    : stageNo === 3 ? ((window as any).BOSS_HP_MULT_STAGE3 ?? 5)
    : ((window as any).BOSS_HP_MULT ?? 8.5);
  const atkMult = stageNo === 1 ? ((window as any).BOSS_ATK_MULT_STAGE1 ?? 1.0) : 1.6;
  const bossType = Object.assign({}, baseType, {
    baseHp: Math.round(baseType.baseHp * hpMult),
    atk: Math.round(baseType.atk * atkMult),
    battleScale: typeof (window as any).BOSS_SCALE_MULT === 'number' ? (window as any).BOSS_SCALE_MULT : 1.6,
  });
  return {
    mesh: null, type: bossType,
    hp: bossType.baseHp, maxHp: bossType.baseHp,
    alive: true, isBoss: true, isGuardBoss: true,
    enemyTypeIdx: idx,
    wasChasing: false,
    atkDebuffMult: 1, atkDebuffTurns: 0, bound: false,
  };
}

/** 接舷演出が終わったら呼ばれる。甲板戦を開始する */
function startDeckBattle(st: ShipBattleState): void {
  if (st.phase === 'over') return;
  const base = shipBattleBase();
  const ratio = shipBattleDamageRatio(st);
  const playerTaken = base.playerShipMaxHp - st.playerHp;
  const params = convertShipBattleToRankParams(ratio, playerTaken, base.playerShipMaxHp);
  shipDeckBattle = {
    savedStageNo: (window as any).currentStageNo,
    savedMapMode: (window as any).currentMapMode,
    resolved: false,
  };
  applyShipStageContext(101, 'bossArena');
  const enemy = buildShipBattleCaptainEnemy();
  if (!enemy || typeof (window as any).startBattle !== 'function') {
    // 甲板戦を始められない環境では文脈を戻し、A1 の結果表示に落として詰まらせない
    restoreShipDeckStageContext();
    st.phase = 'over';
    showShipBattleResult(st, st.outcome ?? 'sunk');
    return;
  }
  // 大砲フェーズの成績を101の周回追跡に渡す (ランク報酬はフィナーレ側の
  // grantShip101RankRewards が ship101Run を読んで出す。一本化のため、
  // ここでは記録も報酬も付けない)
  if (typeof (window as any).beginShip101RunFromShipBattle === 'function') {
    (window as any).beginShip101RunFromShipBattle(params.defeats, params.damageTaken);
  }
  st.phase = 'over';
  closeShipBattle();
  try {
    (window as any).startBattle(enemy);
  } catch (err) {
    console.error('船バトル: 甲板戦の開始に失敗', err);
    shipBattleDeckBattleCleanup();
    if (typeof (window as any).showToast === 'function') (window as any).showToast('甲板戦が 始まらなかった… もう一度 挑戦してね');
  }
}

/**
 * 甲板戦に勝ったとき、runEventWreckFinale の next として呼ばれる
 * (battle-commands の101勝利分岐から)。フィナーレ (会話・報酬・仲間) は
 * 既存経路が済ませた後なので、ここでは船バトルの記録を確定し、文脈を
 * 戻してから通常の戦闘終了 (リザルト表示 → endBattle) へつなぐ。
 * ランクは、フィナーレが報酬計算に使った ship101Run の成績から同じ式で
 * 出す (報酬のランクと記録のランクを一致させる)。
 */
function shipBattleDeckFinaleNext(): void {
  const ctx = shipDeckBattle;
  if (ctx) ctx.resolved = true;
  const summary = typeof (window as any).getShip101RunSummary === 'function'
    ? (window as any).getShip101RunSummary() : null;
  let rank: 'S' | 'A' | 'B' | null = null;
  if (summary && typeof (window as any).computeShip101Rank === 'function') {
    rank = (window as any).computeShip101Rank(summary.defeats, summary.damageTaken);
  }
  if (typeof (window as any).recordShipBattleResult === 'function') {
    (window as any).recordShipBattleResult(rank);
  }
  restoreShipDeckStageContext();
  const afterPopups = () => {
    if (typeof (window as any).endBattle === 'function') (window as any).endBattle();
  };
  if (typeof (window as any).showPostBattlePopups === 'function') {
    if (typeof battleScopedTimeout === 'function') battleScopedTimeout(() => (window as any).showPostBattlePopups(afterPopups), 900);
    else setTimeout(() => (window as any).showPostBattlePopups(afterPopups), 900);
  } else {
    afterPopups();
  }
}

/**
 * 甲板戦がフィナーレに進まず終わったとき (敗北・中断) の後片付け。
 * endBattle (battle-ui.ts) から毎回呼ばれるが、甲板戦の文脈が無いときは
 * 何もしない。敗北そのものの処理 (ゲームオーバー → 島へ戻る) は既存側。
 */
function shipBattleDeckBattleCleanup(): void {
  const ctx = shipDeckBattle;
  if (!ctx) return;
  if (!ctx.resolved) {
    if (typeof (window as any).recordShipBattleResult === 'function') {
      (window as any).recordShipBattleResult(null);
    }
    if (typeof (window as any).endShip101RunFromShipBattle === 'function') {
      (window as any).endShip101RunFromShipBattle();
    }
  }
  restoreShipDeckStageContext();
}

function closeShipBattle(): void {
  const st = shipBattle;
  if (!st) return;
  if (st.ring) { st.ring.destroy(); st.ring = null; }
  // タイマーの所属スコープを破棄して残存を断つ
  const runtime = (window as any).gameRuntime;
  if (runtime && typeof runtime.cancel === 'function') runtime.cancel('ship-battle');
  // キャンバスを元の場所へ戻し、戦闘側のサイズ設定を復帰させる
  const canvas = document.getElementById('battle-canvas');
  if (canvas && st.canvasOriginalParent) {
    if (st.canvasOriginalNext && st.canvasOriginalNext.parentNode === st.canvasOriginalParent) {
      st.canvasOriginalParent.insertBefore(canvas, st.canvasOriginalNext);
    } else {
      st.canvasOriginalParent.appendChild(canvas);
    }
  }
  const overlay = shipBattleEl('ship-battle-overlay');
  if (overlay) overlay.style.display = 'none';
  const resultEl = shipBattleEl('ship-battle-result');
  if (resultEl) resultEl.style.display = 'none';
  // シーンの片付け
  if (typeof runtime?.disposeObject === 'function') {
    runtime.disposeObject(st.scene);
  }
  if (st.composer && typeof st.composer.dispose === 'function') st.composer.dispose();
  if (typeof (window as any).resizeBattleCanvas === 'function') (window as any).resizeBattleCanvas();
  shipBattle = null;
}

/* ---------- 更新と描画 (main.ts の animate から呼ばれる) ---------- */

function updateShipBattle(dt: number): void {
  const st = shipBattle;
  if (!st || !st.active) return;
  const base = shipBattleBase();
  const now = performance.now();

  // 波の揺れ (見た目のみ。命中判定には影響させない。設計 第4.2)
  st.playerShip.position.y = Math.sin(now * 0.0016) * 0.09;
  st.playerShip.rotation.z = Math.sin(now * 0.0013) * 0.018;
  st.enemyShip.position.y = Math.sin(now * 0.0015 + 1.7) * 0.09;
  st.enemyShip.rotation.z = Math.sin(now * 0.0011 + 0.6) * 0.018;

  if (isShipBattlePaused(st)) return;

  const dtMs = dt * 1000;
  st.elapsedMs += dtMs;

  // 接舷演出: 両船を寄せ、時間切れか決定キーで甲板戦へ (設計: 数秒・スキップ可)
  if (st.phase === 'boarding') {
    st.enemyBaseX += (2.95 - st.enemyBaseX) * Math.min(1, dt * 1.4);
    st.enemyX = st.enemyBaseX;
    st.enemyShip.position.x = st.enemyX;
    st.playerShip.position.x += (-st.enemyBaseX - st.playerShip.position.x) * Math.min(1, dt * 1.4);
    st.aimMarker.visible = false;
    st.boardingLeftMs -= dtMs;
    const keysB = (window as any).keys || {};
    const confirmDownB = !!(keysB['z'] || keysB['enter'] || keysB[' ']);
    const skip = confirmDownB && !st.prevConfirmDown;
    st.prevConfirmDown = confirmDownB;
    if (st.flight) { if (advanceShipFlight(st.flight, dt)) st.flight = null; }
    if (st.enemyFlight) { if (advanceShipFlight(st.enemyFlight, dt)) st.enemyFlight = null; }
    updateShipParticles(st, dt);
    if (skip || st.boardingLeftMs <= 0) startDeckBattle(st);
    return;
  }

  // 接近: 段階に応じて両船の基準位置を寄せる
  const stage = getShipApproachStage(st.elapsedMs, base.approachStageBoundsMs);
  const approachBaseX = [4.7, 4.15, 3.6][stage] ?? 4.7;
  st.enemyBaseX += (approachBaseX - st.enemyBaseX) * Math.min(1, dt * 0.5);
  const playerBaseX = -st.enemyBaseX;
  st.playerShip.position.x += (playerBaseX - st.playerShip.position.x) * Math.min(1, dt * 0.5);

  // 敵船の横移動 (ゆっくり往復＋ランダムな速度変化)
  st.enemySpeedChangeLeftMs -= dtMs;
  if (st.enemySpeedChangeLeftMs <= 0) {
    st.enemySpeedChangeLeftMs = 2600 + Math.random() * 2600;
    st.enemySpeedFactor = 0.45 + Math.random() * 0.5;
  }
  st.enemyMovePhase += dt * st.enemySpeedFactor;
  st.enemyX = st.enemyBaseX + Math.sin(st.enemyMovePhase) * 1.05;
  st.enemyShip.position.x = st.enemyX;

  // 照準: 自動往復 / ドラッグ優先 / キー微調整
  const keys = (window as any).keys || {};
  if (st.aimDragX !== null) {
    st.aimOffset = st.aimDragX - st.enemyX;
  } else {
    if (keys['a'] || keys['arrowleft']) st.aimOffset -= 2.8 * dt;
    if (keys['d'] || keys['arrowright']) st.aimOffset += 2.8 * dt;
    if (!keys['a'] && !keys['arrowleft'] && !keys['d'] && !keys['arrowright']) {
      st.aimOffset += st.aimDir * 2.1 * dt;
      if (st.aimOffset > 2.4) { st.aimOffset = 2.4; st.aimDir = -1; }
      if (st.aimOffset < -2.4) { st.aimOffset = -2.4; st.aimDir = 1; }
    }
    st.aimOffset = Math.max(-2.6, Math.min(2.6, st.aimOffset));
  }
  st.aimMarker.position.x = st.enemyX + st.aimOffset;
  st.aimMarker.position.y = 2.45 + Math.sin(now * 0.003) * 0.08;

  // 決定キーのエッジ (発射/press は単一経路。設計 第8.2)
  const confirmDown = !!(keys['z'] || keys['enter'] || keys[' ']);
  if (confirmDown && !st.prevConfirmDown && st.phase !== 'over') {
    tryShipBattleFireOrPress(st);
  }
  st.prevConfirmDown = confirmDown;
  // 弾の切り替えキー
  const switchDown = !!(keys['x']);
  if (switchDown && !(st as any).prevSwitchDown && st.phase === 'aim') {
    cycleShipAmmo(st);
  }
  (st as any).prevSwitchDown = switchDown;

  // 装填
  if (st.phase === 'aim' && st.reloadLeftMs > 0) {
    st.reloadLeftMs -= dtMs;
    const fireBtn = shipBattleEl('ship-battle-fire-btn');
    if (fireBtn) {
      if (st.reloadLeftMs > 0) { fireBtn.setAttribute('disabled', ''); fireBtn.textContent = 'そうてん中…'; }
      else { fireBtn.removeAttribute('disabled'); fireBtn.textContent = 'うつ'; }
    }
  }

  // リングの押し損ね (タイムアウトは失敗扱い)
  if (st.phase === 'ring' && st.ring) {
    st.ringTimeoutLeftMs -= dtMs;
    if (st.ringTimeoutLeftMs <= 0) st.ring.timeout();
  }

  // 敵の反撃 (接舷演出中・決着後は撃ってこない)
  if (st.phase === 'aim' || st.phase === 'ring' || st.phase === 'flight') {
    st.counterLeftMs -= dtMs;
    if (st.counterLeftMs <= 0) {
      st.counterLeftMs = base.counterIntervalMs + (Math.random() * 2 - 1) * base.counterIntervalJitterMs;
      if (!st.enemyFlight) enemyShipShoot(st);
    }
  }

  // 弾道
  if (st.flight) {
    if (advanceShipFlight(st.flight, dt)) st.flight = null;
  }
  if (st.enemyFlight) {
    if (advanceShipFlight(st.enemyFlight, dt)) st.enemyFlight = null;
  }

  // 待機中の弾は大砲の上に乗せておく (「弾は仲間」が常に見えるように)
  if (st.currentAmmoModel && st.phase !== 'flight') {
    const m = currentAmmoMuzzleWorld(st);
    st.currentAmmoModel.position.set(m.x, m.y + 0.35, m.z);
    st.currentAmmoModel.rotation.y += dt * 0.8;
  }

  updateShipParticles(st, dt);

  // カメラの揺れ (被弾時)
  if (st.cameraShakeMs > 0) {
    st.cameraShakeMs -= dtMs;
    const k = Math.max(0, st.cameraShakeMs / 320) * 0.12;
    st.camera.position.x = (Math.random() - 0.5) * k;
    st.camera.position.y = 5.4 + (Math.random() - 0.5) * k;
  } else {
    st.camera.position.x = 0;
    st.camera.position.y = 5.4;
  }

  // メッセージの消去
  if (st.messageTimerMs > 0) {
    st.messageTimerMs -= dtMs;
    if (st.messageTimerMs <= 0) shipBattleEl('ship-battle-message')?.classList.remove('show');
  }

  updateShipBattleHud(st);
  checkShipBattleEnd(st);
}

function renderShipBattle(): void {
  const st = shipBattle;
  if (!st || !st.active) return;
  const renderer = (window as any).battleRenderer;
  if (!renderer) return;
  if (st.composer) st.composer.render();
  else renderer.render(st.scene, st.camera);
}

function cycleShipAmmo(st: ShipBattleState): void {
  if (st.phase !== 'aim' || st.ammoQueue.length <= 1) return;
  st.ammoIndex = (st.ammoIndex + 1) % st.ammoQueue.length;
  showCurrentAmmo(st);
  if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.cursor === 'function') (window as any).SFX.cursor();
}

/* ---------- 入力配線 (DOM は index.html に静的にある) ---------- */

function initShipBattleUi(): void {
  const overlay = shipBattleEl('ship-battle-overlay');
  if (!overlay || (overlay as any).dataset.shipBattleWired) return;
  (overlay as any).dataset.shipBattleWired = '1';

  const fireBtn = shipBattleEl('ship-battle-fire-btn');
  fireBtn?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const st = shipBattle;
    if (st && st.active && st.phase !== 'over') tryShipBattleFireOrPress(st);
  });
  shipBattleEl('ship-battle-ammo-btn')?.addEventListener('click', () => {
    const st = shipBattle;
    if (st && st.active) cycleShipAmmo(st);
  });
  shipBattleEl('ship-battle-abandon-btn')?.addEventListener('click', () => {
    const st = shipBattle;
    if (!st || !st.active || st.phase === 'over') return;
    if (typeof (window as any).openConfirmDialog === 'function') {
      (window as any).openConfirmDialog({
        message: '船バトルを やめて 港にもどりますか？',
        yesLabel: 'もどる',
        noLabel: 'つづける',
        onYes: () => { if (shipBattle) finishShipBattle(shipBattle, 'abandoned'); },
      });
    } else {
      finishShipBattle(st, 'abandoned');
    }
  });
  shipBattleEl('ship-battle-result-close')?.addEventListener('click', () => closeShipBattle());

  // ドラッグで照準を微調整 (ボタン上の操作は照準に使わない)
  const raycaster = new THREE.Raycaster();
  const dragToWorldX = (clientX: number, clientY: number): number | null => {
    const st = shipBattle;
    if (!st) return null;
    const ndc = new THREE.Vector2((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, st.camera);
    const ray = raycaster.ray;
    if (Math.abs(ray.direction.y) < 0.0001) return null;
    const t = (2.45 - ray.origin.y) / ray.direction.y;
    if (t < 0) return null;
    return ray.origin.x + ray.direction.x * t;
  };
  let dragging = false;
  overlay.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const x = dragToWorldX(e.clientX, e.clientY);
    if (x === null || !shipBattle) return;
    dragging = true;
    shipBattle.aimDragX = x;
  });
  overlay.addEventListener('pointermove', (e) => {
    if (!dragging || !shipBattle) return;
    const x = dragToWorldX(e.clientX, e.clientY);
    if (x !== null) shipBattle.aimDragX = x;
  });
  const endDrag = () => {
    if (!shipBattle) { dragging = false; return; }
    if (dragging && shipBattle.aimDragX !== null) {
      // 離した位置から往復を再開する (設計 第8.2)
      shipBattle.aimOffset = Math.max(-2.4, Math.min(2.4, shipBattle.aimDragX - shipBattle.enemyX));
      shipBattle.aimDragX = null;
    }
    dragging = false;
  };
  overlay.addEventListener('pointerup', endDrag);
  overlay.addEventListener('pointercancel', endDrag);

  window.addEventListener('resize', () => { if (isShipBattleActive()) resizeShipBattle(); });
}
initShipBattleUi();

(window as any).isShipBattleActive = isShipBattleActive;
(window as any).updateShipBattle = updateShipBattle;
(window as any).renderShipBattle = renderShipBattle;
(window as any).startShipBattle = startShipBattle;
(window as any).startShipBattleEvent101 = startShipBattleEvent101;
(window as any).closeShipBattle = closeShipBattle;
(window as any).isShipBattleDeckBattle = isShipBattleDeckBattle;
(window as any).shipBattleDeckFinaleNext = shipBattleDeckFinaleNext;
(window as any).shipBattleDeckBattleCleanup = shipBattleDeckBattleCleanup;
