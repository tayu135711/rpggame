/* =========================================================
   infinite-island.ts — 無限の島 (30階層探索) (2026/12/10 新規追加)
   依存: config.ts(STAGE_MOB_TYPE_IDX[18]/EFFECT_EQUIP_DEFS abyssShoes),
         maze-generate.ts(generateMaze/braidMaze/findFarthestCell/
           beginMazePlacement/buildMazeWallsFromGrid/spawnChest/spawnEnemy/
           spawnBoss/spawnBossGate/spawnHealSpot/clearStageObjects),
         maze-render.ts(setupMazeFloor/resetExploration/cellToWorldX/Z/
           withSeededRandom), battle-ui.ts(startBattle/endBattle),
         sailing.ts(霧の島への近接・遷移), island-decoration.ts
           (grantDecorationItem), island-shop.ts(createEffectEquipItem),
         story.ts(showDialogue)

   ステージ17(菌王)クリア後、しんかい・封印海域(第4海域)に現れる霧の島から
   30階層の地下迷宮へ潜る。ボスラッシュ(戦闘の消耗戦)とは住み分ける探索型で、
   階層はシードで毎回違う迷路になる。10・20階に中ボスと回復泉・帰還の門、
   30階に最深部のボス「海苔塩ポセイドン」(旧・しんかいの主)。制覇報酬は家具「深海の記念碑」と
   星5装備「しんかいのくつ」(初回のみ)。

   島へ戻れば全回復する現行仕様のため、チェックポイント(10・20階)の価値は
   「その階から再開できる再開地点」。帰還の門は各階の入口にも置くが、
   回復泉はチェックポイント階だけに置き、「帰還せずに10階分進むか」の
   駆け引きを残す。記録はセーブ任意項目 infiniteIsland。
========================================================= */

// ---------------------------------------------------------
// 定数と記録
// ---------------------------------------------------------
const INFINITE_STAGE_NO = 18;
const INFINITE_TOTAL_FLOORS = 30;
const INFINITE_ISLAND_POS = { areaId: 4, x: 3000, z: -290 };
const INFINITE_ISLAND_NEAR_RADIUS = 34;
const INFINITE_ISLAND_TOUCH_RADIUS = 19;
const INFINITE_CHECKPOINT_FLOORS = [10, 20];

/** 中ボスと最深部ボス。typeIdx は ENEMY_TYPES の添字(図鑑の分母は増やさない) */
const INFINITE_BOSSES: Record<number, { typeIdx: number; targetHp: number; targetAtk: number; displayName?: string }> = {
  // 10階: あおカニ大王(イベント105の魚ボス)。ボスラッシュの対戦表に無い顔ぶれで、
  // 深海の島の門番として合う。必殺「うらみの大波」(強化洗い流し)+魚のしもべ召喚。
  10: { typeIdx: 80, targetHp: 4800, targetAtk: 74 },
  // 20階: カビカビ船長(イベント101の難破船の主)。菌王の余波のカビを束ねる存在として、
  // 深層の門番に置く。ボスラッシュの対戦表に無い。
  20: { typeIdx: 59, targetHp: 8200, targetAtk: 98 },
  // 30階: 海苔塩ポセイドン(海の生物ボス)。図鑑対象外として扱うため新種は
  // 2026/12/17 改名(ユーザー提案)。海苔・塩・海の幸の食べ物テーマへ寄せた。
  // 登録せず、あおカニ大王の土台に Polyfork「The Drowned Behemoth」GLBの
  // 姿・名前・技を差し替える(捕獲不可)。2026/12/16 ユーザー依頼で組み込み。
  // 数値・報酬・解放条件は旧「しんかいの主」の現行値のまま。
  // 強さはボスラッシュ最終戦(HP約12100・攻撃134・4回×50%)と同格を目安に、
  // 単独戦(全回復で挑める)として HP12400・攻撃126・3回×60% にした
  30: { typeIdx: 80, targetHp: 12400, targetAtk: 126, displayName: '海苔塩ポセイドン' },
};

/** 10階ごとの節目報酬(生涯一度だけ。制覇報酬とは別) */
const INFINITE_MILESTONES: Record<number, { coins: number; potionMax: number; revive: number }> = {
  10: { coins: 5000, potionMax: 2, revive: 1 },
  20: { coins: 8000, potionMax: 3, revive: 2 },
};

interface InfiniteRecord {
  bestFloor: number;
  checkpoint: number;
  cleared: boolean;
  claimedMilestones: number[];
  runSeedCounter: number;
  noticeSeen: boolean;
  thanksSeen: boolean;
}
let infiniteRecord: InfiniteRecord = {
  bestFloor: 0, checkpoint: 0, cleared: false, claimedMilestones: [],
  runSeedCounter: 0, noticeSeen: false, thanksSeen: false,
};

function infiniteDefaultRecord(): InfiniteRecord {
  return {
    bestFloor: 0, checkpoint: 0, cleared: false, claimedMilestones: [],
    runSeedCounter: 0, noticeSeen: false, thanksSeen: false,
  };
}

function getInfiniteSaveState(): InfiniteRecord {
  return {
    bestFloor: infiniteRecord.bestFloor,
    checkpoint: infiniteRecord.checkpoint,
    cleared: infiniteRecord.cleared,
    claimedMilestones: infiniteRecord.claimedMilestones.slice(),
    runSeedCounter: infiniteRecord.runSeedCounter,
    noticeSeen: infiniteRecord.noticeSeen,
    thanksSeen: infiniteRecord.thanksSeen,
  };
}

function restoreInfiniteSaveState(raw: any): void {
  const rec = infiniteDefaultRecord();
  if (raw && typeof raw === 'object') {
    if (typeof raw.bestFloor === 'number' && Number.isFinite(raw.bestFloor)) {
      rec.bestFloor = Math.max(0, Math.min(INFINITE_TOTAL_FLOORS, Math.floor(raw.bestFloor)));
    }
    if (typeof raw.checkpoint === 'number' && INFINITE_CHECKPOINT_FLOORS.includes(Math.floor(raw.checkpoint))) {
      rec.checkpoint = Math.floor(raw.checkpoint);
    }
    rec.cleared = raw.cleared === true;
    if (Array.isArray(raw.claimedMilestones)) {
      // 2026/12/25修正(周BB): 重複した節目記録を除き、昇順にそろえる
      // (ボスラッシュ周AFの横展開漏れ)
      rec.claimedMilestones = Array.from(new Set(raw.claimedMilestones
        .filter((f: any) => typeof f === 'number' && INFINITE_CHECKPOINT_FLOORS.includes(f))))
        .sort((a: number, b: number) => a - b);
    }
    if (typeof raw.runSeedCounter === 'number' && Number.isFinite(raw.runSeedCounter)) {
      rec.runSeedCounter = Math.max(0, Math.floor(raw.runSeedCounter));
    }
    rec.noticeSeen = raw.noticeSeen === true;
    rec.thanksSeen = raw.thanksSeen === true;
  }
  infiniteRecord = rec;
  // 2026/12/25修正(周BB): 記録の復元はセーブ置き換え(ファイル読込・
  // はじめから・つづきから)の合図。置き換え前の挑戦を残すと、旧挑戦の
  // ボス勝利で新セーブへ節目・制覇報酬が入り、開始ガードも塞がれていた。
  // 挑戦・帰還の門・階段位置・島シーンの待ちをここで落とす(記録は不変)。
  infiniteRun = { active: false, floor: 1, runSeed: 0, startFloor: 1, bossDefeated: false };
  infiniteRunGen++;
  infiniteReturnGates = [];
  infiniteBossStairsPos = null;
  infiniteGateGuideNear = false;
  infiniteScenePending = false;
  updateInfiniteIndicator();
}

function saveInfiniteRecord(): void {
  if (typeof (window as any).saveGame === 'function') (window as any).saveGame(false);
}

/** ステージ17(菌王)クリア後に霧の島が現れる */
function isInfiniteIslandUnlocked(): boolean {
  return typeof isStageCleared === 'function' && isStageCleared(17);
}

function isInfiniteBossFloor(floor: number): boolean {
  return floor === 10 || floor === 20 || floor === 30;
}

function isInfiniteCheckpointFloor(floor: number): boolean {
  return INFINITE_CHECKPOINT_FLOORS.includes(floor) || floor === INFINITE_TOTAL_FLOORS;
}

// ---------------------------------------------------------
// 階層の強さ (シミュレーションで確定。test/test_infinite_island.js 参照)
// ---------------------------------------------------------
/** 階層の敵レベル表示 (85 + 階層) */
function infiniteFloorLevel(floor: number): number {
  return 84 + floor;
}
/** 通常敵の目標HP (階層で段階化。±10%の個体差は出現側で付ける) */
function infiniteEnemyTargetHp(floor: number): number {
  return Math.round(480 + floor * 36);
}
/** 通常敵の目標攻撃 */
function infiniteEnemyTargetAtk(floor: number): number {
  return Math.round(38 + floor * 1.7);
}
/** 階層の迷路サイズ */
function infiniteFloorSize(floor: number): { cols: number; rows: number } {
  return {
    cols: floor <= 9 ? 9 : floor <= 19 ? 11 : 13,
    rows: floor <= 10 ? 9 : floor <= 29 ? 11 : 13,
  };
}
/** 階層テーマ(歴代ステージ巡回)。BGMと色の目安に使う */
function infiniteThemeStage(floor: number): number {
  return ((floor - 1) % 16) + 1;
}
/** 階層の宝箱数と金の宝箱数 (深いほど金の割合が増える) */
function infiniteChestPlan(floor: number): { total: number; gold: number } {
  const total = floor >= 21 ? 4 : 3;
  const gold = floor >= 21 ? 2 : floor >= 11 ? 1 : (floor % 3 === 0 ? 1 : 0);
  return { total, gold };
}
/** 階層の敵数 */
function infiniteEnemyCount(floor: number): number {
  return 5 + Math.floor(floor / 5);
}
/** 隠し(銀の宝箱)を置く階か */
function infiniteHasHidden(floor: number): boolean {
  return floor % 3 === 0 && !isInfiniteBossFloor(floor);
}

/** spawnBoss と同じ出現倍率の決め方(ステージ18は一般倍率) */
function infiniteBossBoostFor(typeIdx: number, targetHp: number, targetAtk: number): { hpMult: number; atkMult: number } {
  const types = (typeof window !== 'undefined' && Array.isArray(window.ENEMY_TYPES)) ? window.ENEMY_TYPES : [];
  const baseType = types[typeIdx];
  if (!baseType) return { hpMult: 1, atkMult: 1 };
  const hpMult = (typeof window !== 'undefined' && typeof window.BOSS_HP_MULT === 'number') ? window.BOSS_HP_MULT : 7.7;
  return {
    hpMult: targetHp / ((baseType.baseHp || 100) * hpMult),
    atkMult: targetAtk / ((baseType.atk || 10) * 1.6),
  };
}

// ---------------------------------------------------------
// 階層プラン (配置台帳で決める。テストでも同じ関数を使う)
// ---------------------------------------------------------
interface InfiniteFloorPlan {
  floor: number;
  cols: number;
  rows: number;
  goal: { r: number; c: number };
  returnCell: { r: number; c: number } | null;
  healCell: { r: number; c: number } | null;
  chests: Array<{ r: number; c: number; golden: boolean }>;
  hiddenCell: { r: number; c: number } | null;
  enemies: Array<{ r: number; c: number }>;
  bossCell: { r: number; c: number } | null;
}

/**
 * 台帳へ階層の配置を確保する。台帳は呼び出し側が用意する
 * (実機は beginMazePlacement、テストは createPlacementLedger)。
 * 入口(0,0)とゴールは確保済みの前提。
 */
function pickInfiniteFloorPlacements(ledger: any, floor: number): InfiniteFloorPlan {
  const cols = ledger.cols, rows = ledger.rows;
  const goal = { r: ledger.goalR, c: ledger.goalC };
  const plan: InfiniteFloorPlan = {
    floor, cols, rows, goal,
    returnCell: null, healCell: null, chests: [], hiddenCell: null,
    enemies: [], bossCell: isInfiniteBossFloor(floor) ? { r: goal.r, c: goal.c } : null,
  };
  // 帰還の門は入口の隣(入口から見える場所)。pickNear で入口のそばに寄せる
  plan.returnCell = ledger.pickNear('gimmick', 0, 1) || ledger.pickNear('gimmick', 1, 0);
  // 回復泉はチェックポイント階(10・20・30)の入口そば
  if (isInfiniteCheckpointFloor(floor)) {
    plan.healCell = ledger.pick('heal', { bandMax: 0.25, minDistFromStart: 1, maxDistFromStart: 4, minSeparation: 2 });
  }
  // 宝箱 (深いほど金の割合が増える)
  const chestPlan = infiniteChestPlan(floor);
  for (let i = 0; i < chestPlan.total; i++) {
    const spot = ledger.pick('chest', { bandMin: 0.3, minOffPath: 1, minSeparation: 2, minDistFromStart: 3 });
    if (!spot) break;
    plan.chests.push({ r: spot.r, c: spot.c, golden: i < chestPlan.gold });
  }
  // 隠し: 本線から見えない行き止まりの銀の宝箱 (星5は入れない)。
  // ledger.pick は最終段で hidden 条件を緩めるため、本線から見えるセルを
  // 掴むことがある。条件を満たすセルを直接探して確保し、無ければその階は置かない。
  if (infiniteHasHidden(floor)) {
    const candidates: Array<{ r: number; c: number; dead: boolean; off: number }> = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (!ledger.walkable(r, c) || ledger.isClaimed(r, c)) continue;
        if (ledger.dist[r][c] < 3) continue;
        const off = ledger.offPath[r][c];
        if (off < 2) continue;
        if (ledger.visibleFromMainPath(r, c)) continue;
        candidates.push({ r, c, dead: ledger.isDeadEnd(r, c), off });
      }
    }
    if (candidates.length) {
      candidates.sort((a, b) => (Number(b.dead) - Number(a.dead)) || (b.off - a.off));
      const top = candidates.filter(cand => cand.dead === candidates[0]!.dead && cand.off === candidates[0]!.off);
      const chosen = top[Math.floor(Math.random() * top.length)]!;
      if (ledger.claim(chosen.r, chosen.c, 'secret')) plan.hiddenCell = { r: chosen.r, c: chosen.c };
    }
  }
  // 敵
  const enemyCount = infiniteEnemyCount(floor);
  for (let i = 0; i < enemyCount; i++) {
    const spot = ledger.pick('enemy', { minSeparation: 2, minDistFromStart: 2 });
    if (!spot) break;
    plan.enemies.push({ r: spot.r, c: spot.c });
  }
  return plan;
}

/**
 * 階層プランを生成する(テスト用。実機の setupInfiniteFloor は
 * beginMazePlacement 経由で同じ pickInfiniteFloorPlacements を使う)。
 */
function planInfiniteFloor(floor: number, seed: number): InfiniteFloorPlan & { grid: any; ledger: any } {
  const { cols, rows } = infiniteFloorSize(floor);
  let s = (seed >>> 0) || 1;
  const rng = () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
  const mathBackup = Math.random;
  Math.random = rng;
  try {
    const grid = generateMaze(cols, rows, isInfiniteBossFloor(floor) ? { roomCount: 2 } : {});
    if (typeof braidMaze === 'function') braidMaze(grid, cols, rows);
    const goal = findFarthestCell(grid, cols, rows, 0, 0);
    const ledger = createPlacementLedger(grid, cols, rows, goal.r, goal.c, { rng });
    ledger.claimFixed(0, 0, 'start');
    ledger.claimFixed(goal.r, goal.c, 'goal');
    const plan = pickInfiniteFloorPlacements(ledger, floor);
    return { ...plan, grid, ledger };
  } finally {
    Math.random = mathBackup;
  }
}

// ---------------------------------------------------------
// 挑戦の進行
// ---------------------------------------------------------
interface InfiniteRunState {
  active: boolean;
  floor: number;
  runSeed: number;
  startFloor: number;
  bossDefeated: boolean;
}
let infiniteRun: InfiniteRunState = { active: false, floor: 1, runSeed: 0, startFloor: 1, bossDefeated: false };
// 2026/12/26修正(周CC): 挑戦の世代。ボスラッシュと同系統で、勝利後の
// 結果表示待ち中に中断・セーブ置き換え・新しい挑戦が始まると、旧挑戦の
// 制覇会話・島帰還・獲得一覧が新しい場面へ漏れていた(周BBは非制覇の
// 階段だけ守っていた)。待ち処理は開始時の世代と一致するときだけ進める。
let infiniteRunGen = 0;
let infiniteReturnGates: Array<{ x: number; z: number; mesh: any }> = [];
// ボス階で撃破後に下りの階段を出す場所(ゴールセルの中心)。
// 2026/12/16 修正(ステージ13〜17点検): 以前はボスが倒れた場所に出していたため、
// 壁際で倒すと階段の上段(北側)が壁の中になり、確認が出ず進めなかった。
let infiniteBossStairsPos: { x: number; z: number } | null = null;
let infiniteInteractKeyWasDown = false;
let infiniteInteractLastCallMs = 0;
let infiniteGateGuideNear = false;
let infiniteGateConfirmCooldownUntil = 0;
// 島での連絡・感謝シーンの表示中(既読化は会話完了後。二重開始防止用)
let infiniteScenePending = false;

function infiniteFloorSeed(floor: number): number {
  return 1800000 + infiniteRun.runSeed * 1000 + floor * 37;
}

/** 宝箱ID (階層+シードで管理し、再挑戦では新しいIDになる) */
function infiniteChestId(floor: number, r: number, c: number, golden: boolean): string {
  return `infinite-${infiniteRun.runSeed}-f${floor}-${golden ? 'gold' : 'chest'}-${r}-${c}`;
}
function infiniteHiddenChestId(floor: number): string {
  return `infinite-${infiniteRun.runSeed}-f${floor}-secret-chest`;
}

function setInfiniteGuide(text: string): void {
  const el = document.getElementById('stage-guide-hint');
  if (!el) return;
  el.textContent = text;
  el.style.display = 'block';
}

/** 階層の進行表示。探索中だけ出す */
function updateInfiniteIndicator(): void {
  const el = document.getElementById('infinite-island-indicator');
  if (!el) return;
  if (infiniteRun.active && currentMapMode === 'stage' && currentStageNo === INFINITE_STAGE_NO) {
    const cp = infiniteRecord.checkpoint > 0 ? ` チェックポイント ${infiniteRecord.checkpoint}F` : '';
    el.textContent = `🌊 無限の島 ${infiniteRun.floor}F / ${INFINITE_TOTAL_FLOORS}${cp}`;
    el.style.display = 'block';
    el.style.opacity = '1';
    el.style.visibility = 'visible';
  } else if (el.style.display !== 'none') {
    // 消える側も二値にしない(ループ25)。displayは残し、遷移後にvisibilityで畳む
    el.style.opacity = '0';
    el.style.visibility = 'hidden';
  }
}

/** テーマ色 (歴代ステージ巡回の色味。深さで暗くする) */
const INFINITE_THEME_COLORS: Array<{ wall: number; floor: number }> = [
  { wall: 0xf7d9c4, floor: 0xc9955a }, // ケーキ
  { wall: 0x9db87a, floor: 0x6d8a4f }, // わがし
  { wall: 0xf2a6c6, floor: 0xd97a9e }, // フルーツ
  { wall: 0x7fb3c8, floor: 0x4f7f96 }, // カニ
  { wall: 0x8fd8e8, floor: 0x4a9ab5 }, // 海の精霊
  { wall: 0x5eb7c7, floor: 0x3a7a8a }, // 魚介
  { wall: 0xc44e29, floor: 0x8a3a20 }, // 焼肉
  { wall: 0xd69a47, floor: 0xa87434 }, // パン
  { wall: 0x76536c, floor: 0x4f3648 }, // カニ城
  { wall: 0x7968b5, floor: 0x4f4280 }, // 祭壇
  { wall: 0x4a3667, floor: 0x2e2145 }, // ？？？
  { wall: 0x4c795c, floor: 0x2f4f3a }, // 森
  { wall: 0x96576b, floor: 0x63394a }, // 記憶
  { wall: 0xbfe3f2, floor: 0x7fb3c8 }, // 雪国
  { wall: 0xe6c884, floor: 0xb59a5a }, // 砂漠
  { wall: 0xd9a84e, floor: 0x9a7a34 }, // 龍
];

function infiniteDarken(hex: number, floor: number): number {
  const depth = Math.min(0.45, floor * 0.012);
  const r = Math.round(((hex >> 16) & 0xff) * (1 - depth));
  const g = Math.round(((hex >> 8) & 0xff) * (1 - depth));
  const b = Math.round((hex & 0xff) * (1 - depth));
  return (r << 16) | (g << 8) | b;
}

/** 帰還の門を置く (bossGate は階段用に空けておくため、専用の近接判定で扱う) */
function spawnInfiniteReturnGate(x: number, z: number): void {
  const mesh = (typeof buildBossGate === 'function') ? buildBossGate('stairs') : new THREE.Group();
  mesh.position.set(x, 0, z);
  mesh.rotation.y = Math.PI;
  if (window.scene) window.scene.add(mesh);
  stageDecorations.push(mesh);
  infiniteReturnGates.push({ x, z, mesh });
}

/**
 * 帰還の門の階段・踊り場の地面高さ (2026/12/16 追加・モーション点検ループ12)。
 * 門は階段モデルを180度回して置くため、通常の階段ゲート(stairsHeightAt)
 * とは前後が逆になる。共通接地へ統合し、段に沈んだまま通り抜ける
 * 見た目を直す。当たり判定は足さず、近接距離・帰還条件は不変。
 */
function infiniteReturnGateHeightAt(x: number, z: number): number {
  let h = 0;
  for (const gate of infiniteReturnGates) {
    const lx = x - gate.x;
    const lz = z - gate.z;
    if (Math.abs(lx) >= 1.15 || lz <= -1.05 || lz >= 1.45) continue;
    const gh = lz >= 1.0 ? 2.5
      : 0.5 * (Math.min(4, Math.max(0, Math.floor((1.0 + lz) / 0.4 + 1e-9))) + 1);
    if (gh > h) h = gh;
  }
  return h;
}
if (typeof window !== 'undefined') (window as any).infiniteReturnGateHeightAt = infiniteReturnGateHeightAt;

/** 階層の敵を階層の強さへ寄せる */
function scaleInfiniteEnemy(e: any, floor: number): void {
  if (!e || !e.type) return;
  const hp = Math.max(1, Math.round(infiniteEnemyTargetHp(floor) * (0.9 + Math.random() * 0.2)));
  const atk = Math.max(1, Math.round(infiniteEnemyTargetAtk(floor) * (0.92 + Math.random() * 0.16)));
  e.type = Object.assign({}, e.type, {
    baseHp: hp,
    atk,
    rewardBaseHp: Math.round(hp * 0.55),
    // 捕獲したときの仲間の強さは種の素の数値で決める (階層の強さを持ち帰らせない)
    captureBaseHp: (typeof e.type.captureBaseHp === 'number') ? e.type.captureBaseHp : e.type.baseHp,
  });
  e.hp = hp;
  e.maxHp = hp;
  e.displayLevel = infiniteFloorLevel(floor);
  e.isInfiniteEnemy = true;
  e.infiniteFloor = floor;
}

/** 戦闘中の増援を階層の強さへ寄せる (battle-scene.ts の buildEncounterGroup から呼ばれる) */
function infiniteScaleReinforcement(e: any): void {
  if (!e || !e.type || !infiniteRun.active) return;
  scaleInfiniteEnemy(e, infiniteRun.floor);
}

/** 階層の出現プール (捕獲できる種だけ。深層では全種が混ざる) */
function infiniteEnemyPool(floor: number): number[] {
  const types = (typeof window !== 'undefined' && Array.isArray(window.ENEMY_TYPES)) ? window.ENEMY_TYPES : [];
  const maxBaseHp = floor < 10 ? 220 : floor < 20 ? 320 : Number.MAX_SAFE_INTEGER;
  const pool: number[] = [];
  types.forEach((t: any, idx: number) => {
    if (!t || t.uncatchable) return;
    if (t.captureRarityTier) return; // ボス級は雑魚プールに入れない
    if ((t.baseHp || 0) > maxBaseHp) return;
    pool.push(idx);
  });
  return pool.length ? pool : [0, 2, 3, 4, 5];
}

/** 中ボス・最深部ボスを配置する */
function spawnInfiniteBoss(floor: number, x: number, z: number): void {
  const def = INFINITE_BOSSES[floor];
  if (!def) return;
  const boost = infiniteBossBoostFor(def.typeIdx, def.targetHp, def.targetAtk);
  spawnBoss(x, z, def.typeIdx, boost);
  const e = enemies[enemies.length - 1];
  if (!e || e.enemyTypeIdx !== def.typeIdx) return;
  e.isInfiniteBoss = true;
  e.infiniteFloor = floor;
  e.visionRange = 3.4; // 迷宮の奥で待ち構える (遠くから追ってこない)
  e.displayLevel = infiniteFloorLevel(floor);
  const overrides: any = {
    uncatchable: true,
    rewardBaseHp: Math.round(def.targetHp * 0.5),
  };
  if (def.displayName) {
    // 海苔塩ポセイドン: 新種は登録せず、姿・名前・技を差し替える。
    // 戦闘モデルは type.build 差し替え、フィールドの姿は下で作り直す。
    // 先読みが間に合わない場合は手組み代替モデルのまま戦う(戦闘中差し替えなし)。
    if (typeof (window as any).preloadBehemothGlb === 'function') (window as any).preloadBehemothGlb();
    overrides.name = def.displayName;
    if (typeof (window as any).buildBehemothModel === 'function') {
      overrides.build = (window as any).buildBehemothModel;
    }
    overrides.element = 'water';
    overrides.moveName = '海苔塩うずしお';
    overrides.ultimateMotion = 'breath';
    overrides.ultimateEffect = 'dispel';
    overrides.ultimateDesc = '海苔と塩の大うずしおを まきおこす。てき 全員の 強化効果を すべて 洗い流してしまう';
    overrides.summonAllyIndices = [18, 21, 22];
    overrides.summonMoveName = '海苔塩の海の幸を よびだす';
    overrides.bodySlam = true;
    overrides.fleeResistance = 0.97;
  }
  e.type = Object.assign({}, e.type, overrides);
  if (def.displayName && typeof (window as any).buildBehemothModel === 'function' && e.mesh) {
    // フィールドの姿もベヒモスへ作り直す(位置・向き・「！」マーカーは引き継ぐ)。
    // 横幅(長い腕)が大きいため、通常ボスより広い幅上限で大きく立たせる。
    const old = e.mesh;
    const mesh = (window as any).buildBehemothModel();
    if (typeof (window as any).enhanceCharacterModel === 'function') {
      (window as any).enhanceCharacterModel(mesh, e.assetEnhanceOpts || { outlineColor: 0x2d2030 });
    }
    e.assetNormalize = { height: 3.4, span: 5.6, markerScale: 2.3 };
    let markerPlace: { topY: number; scale: number } | null = null;
    if (typeof normalizeFieldBossMesh === 'function') {
      const normalized = normalizeFieldBossMesh(mesh, e.assetNormalize.height, e.assetNormalize.span);
      e.labelHeight = normalized.height + 0.5;
      markerPlace = { topY: normalized.topY, scale: normalized.scale };
    }
    mesh.position.copy(old.position);
    mesh.rotation.copy(old.rotation);
    // 「！」マーカー(Sprite)だけ旧モデルから移す
    const sprites = (old.children || []).filter((c: any) => c && c.isSprite);
    sprites.forEach((marker: any) => {
      old.remove(marker);
      mesh.add(marker);
      mesh.userData.chaseMarker = marker;
      if (markerPlace && typeof placeFieldBossMarker === 'function') {
        placeFieldBossMarker(marker, markerPlace.topY, markerPlace.scale, e.assetNormalize.markerScale);
      }
    });
    if ((window as any).scene) {
      (window as any).scene.remove(old);
      (window as any).scene.add(mesh);
    }
    if (typeof disposeStageGeometry === 'function') disposeStageGeometry(old);
    e.mesh = mesh;
  }
}

/** 階層を作る */
function setupInfiniteFloor(floor: number): void {
  if (!infiniteRun.active) return;
  infiniteRun.floor = floor;
  infiniteRun.bossDefeated = false;
  infiniteReturnGates = [];
  infiniteBossStairsPos = null;
  currentStageNo = INFINITE_STAGE_NO;
  currentMapMode = 'stage';
  const themeStage = infiniteThemeStage(floor);
  if (typeof playBgm === 'function') playBgm(getStageBgm(themeStage));
  setInfiniteGuide(isInfiniteBossFloor(floor)
    ? `無限の島 ${floor}F：奥で強敵が待ち構えている`
    : `無限の島 ${floor}F：下りの階段を探そう`);

  // 記録: 到達階とチェックポイント
  if (floor > infiniteRecord.bestFloor) infiniteRecord.bestFloor = floor;
  if (INFINITE_CHECKPOINT_FLOORS.includes(floor) && floor > infiniteRecord.checkpoint) {
    infiniteRecord.checkpoint = floor;
    if (typeof showToast === 'function') showToast(`🌊 ${floor}F到達！ チェックポイントに記録したよ`);
  }
  saveInfiniteRecord();

  withSeededRandom(infiniteFloorSeed(floor), () => {
    clearStageObjects();
    const { cols, rows } = infiniteFloorSize(floor);
    window.MAZE_COLS = cols;
    window.MAZE_ROWS = rows;

    const grid = generateMaze(cols, rows, isInfiniteBossFloor(floor) ? { roomCount: 2 } : {});
    if (typeof braidMaze === 'function') braidMaze(grid, cols, rows);
    const goal = findFarthestCell(grid, cols, rows, 0, 0);
    resetExploration(grid, `無限の島 ${floor}F`, 0, 0, [{ r: goal.r, c: goal.c }]);
    const ledger = beginMazePlacement(grid, cols, rows, { r: goal.r, c: goal.c });
    const plan = pickInfiniteFloorPlacements(ledger, floor);

    setupMazeFloor();
    setDungeonAtmosphere();
    const theme = INFINITE_THEME_COLORS[themeStage - 1] || INFINITE_THEME_COLORS[0]!;
    wallMat.color.setHex(infiniteDarken(theme.wall, floor));
    mazeFloorMat.color.setHex(infiniteDarken(theme.floor, floor));
    // 深いほど霧を濃くする (2026/12/10 修正: 下限16では夜に主人公が霧の先へ消えるため22へ)
    if (window.scene && window.scene.fog) {
      window.scene.fog.far = Math.max(22, 26 - floor * 0.3);
    }

    buildMazeWallsFromGrid(grid, cols, rows);

    const startX = cellToWorldX(0), startZ = cellToWorldZ(0);
    const player = window.player;
    if (player) {
      player.position.set(startX, 0, startZ);
      player.rotation.y = 0;
    }
    const fieldPartyModels: any[] = window.fieldPartyModels || [];
    fieldPartyModels.forEach((m, i) => {
      m.position.set(startX + (i - 1) * 0.7, 0, Math.max(startZ - 1.3 * (i + 1), startZ - 1.1));
      // 2026/12/25修正(周BB): 前場面の傾き・背向きを階層入場へ持ち込まない。
      // 主人公と同じ南向きの待機姿勢へそろえる(回廊入場と同じ作法)。
      m.rotation.x = 0;
      m.rotation.y = 0;
    });

    // 帰還の門 (入口のそば)
    if (plan.returnCell) {
      spawnInfiniteReturnGate(cellToWorldX(plan.returnCell.c), cellToWorldZ(plan.returnCell.r));
    }
    // 回復泉 (チェックポイント階)
    if (plan.healCell) {
      spawnHealSpot(cellToWorldX(plan.healCell.c), cellToWorldZ(plan.healCell.r));
    }

    // 宝箱
    for (const ch of plan.chests) {
      spawnChest(cellToWorldX(ch.c), cellToWorldZ(ch.r), ch.golden, infiniteChestId(floor, ch.r, ch.c, ch.golden));
    }
    // 隠し: 銀の宝箱と深海のメモ (3トーンの会話)
    if (plan.hiddenCell) {
      const hx = cellToWorldX(plan.hiddenCell.c), hz = cellToWorldZ(plan.hiddenCell.r);
      spawnChest(hx, hz, false, infiniteHiddenChestId(floor));
      if (typeof placeHiddenStageSecret === 'function') {
        placeHiddenStageSecret(hx + 1.2, hz + 1.0, {
          kind: 'dialogue',
          id: `infinite-${infiniteRun.runSeed}-f${floor}-memo`,
          lines: [
            { name: '', text: '岩のすきまに、潮でぬれたメモが はさまっていた。' },
            { name: '深海のメモ', text: `「${floor}F。深く潜るほど、海の音が 遠くなる。……でも、宝の気配は 濃くなる」` },
            {
              choiceTitle: '深海のメモ',
              choicePrompt: 'メモの続きを読む？',
              choice: [
                { label: '最後まで読む', tone: 'serious', lines: [
                  { name: '深海のメモ', text: '「帰り道を忘れるな。泉と門は、潜る者の味方だ」' },
                ]},
                { label: 'そっと戻す', tone: 'normal', lines: [
                  { name: '', text: 'メモを元の場所に戻した。次の旅人への道しるべになるだろう。' },
                ]},
                { label: '宝の場所を聞く', tone: 'funny', lines: [
                  { name: '深海のメモ', text: '「宝は、だいたい行き止まりにある。……このメモの横みたいにね」' },
                ]},
              ],
            },
          ],
        } as any);
      }
    }

    // 敵
    const pool = infiniteEnemyPool(floor);
    for (const cell of plan.enemies) {
      const e = spawnEnemy(cellToWorldX(cell.c), cellToWorldZ(cell.r), pool);
      if (e) scaleInfiniteEnemy(e, floor);
    }

    // ゴール: ボス階はボス、それ以外は下りの階段
    if (plan.bossCell) {
      infiniteBossStairsPos = { x: cellToWorldX(plan.bossCell.c), z: cellToWorldZ(plan.bossCell.r) };
      spawnInfiniteBoss(floor, infiniteBossStairsPos.x, infiniteBossStairsPos.z);
    } else {
      spawnBossGate(cellToWorldX(goal.c), cellToWorldZ(goal.r), {
        kind: 'stairs',
        label: `${floor + 1}Fへ すすみますか？`,
        desc: `無限の島 ${floor + 1}Fへの 下りの階段だ`,
        nextAction: () => setupInfiniteFloor(floor + 1),
      });
    }

    // 松明と岩の飾り (台帳の空きセルだけ)
    let torchPlaced = 0, torchGuard = 0;
    while (torchPlaced < 8 && torchGuard++ < 300) {
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      if (!ledger.walkable(r, c) || ledger.isClaimed(r, c)) continue;
      spawnTorch(cellToWorldX(c) + (Math.random() - 0.5) * 1.6, cellToWorldZ(r) + (Math.random() - 0.5) * 1.6);
      ledger.claim(r, c, 'decor');
      torchPlaced++;
    }
  });
  updateInfiniteIndicator();
}

/** 挑戦開始 (航行側の遷移が終わったあとに呼ばれる) */
function beginInfiniteIslandRun(startFloor: number): void {
  if (!isInfiniteIslandUnlocked()) return;
  // 2026/12/25修正(周Y): 挑戦中に重なって呼ばれると、シード更新と
  // 宝箱ID掃除で進行中の挑戦が作り直されてしまうため受け付けない。
  if (infiniteRun.active) return;
  // 周DE: 開始階層は現記録の到達チェックポイントまで。旧記録の階層を
  // 掴んだ確認ダイアログ等から、未到達階層へ入れてしまわないようにする
  const floor = (INFINITE_CHECKPOINT_FLOORS.includes(startFloor)
    && startFloor <= infiniteRecord.checkpoint) ? startFloor : 1;
  infiniteRecord.runSeedCounter += 1;
  // 前回の挑戦の宝箱IDは掃除する (セーブを際限なく増やさない)
  if (typeof openedChestIds !== 'undefined') {
    for (const id of [...openedChestIds]) {
      if (id.startsWith('infinite-')) openedChestIds.delete(id);
    }
  }
  infiniteRunGen++;
  infiniteRun = { active: true, floor, runSeed: infiniteRecord.runSeedCounter, startFloor: floor, bossDefeated: false };
  // 2026/12/11 追加(獲得台帳): 潜行中の獲得も制覇時に一覧で出す
  if (typeof window !== 'undefined' && typeof (window as any).beginStageRunLedger === 'function') (window as any).beginStageRunLedger({ kind: 'infinite', stageNo: null, label: '無限の島' });
  captureUsesLeft = typeof window.MAX_CAPTURE_USES === 'number' ? window.MAX_CAPTURE_USES : 3;
  if (typeof setRaftVisual === 'function') setRaftVisual(false);
  saveInfiniteRecord();
  if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
  if (typeof showToast === 'function') {
    showToast(floor > 1 ? `🌊 無限の島 ${floor}Fから再開！` : '🌊 無限の島へ潜ろう！ 30Fの最深部を目指そう');
  }
  // 30FボスのGLBを潜行開始時点で先読みしておく(間に合わなければ代替モデルのまま)
  if (typeof (window as any).preloadBehemothGlb === 'function') (window as any).preloadBehemothGlb();
  setupInfiniteFloor(floor);
}

/** 節目報酬の付与 (生涯一度だけ) */
function infiniteGrantMilestone(floor: number): { coins: number } {
  const m = INFINITE_MILESTONES[floor];
  if (!m) return { coins: 0 };
  if (infiniteRecord.claimedMilestones.includes(floor)) return { coins: 0 };
  infiniteRecord.claimedMilestones.push(floor);
  if (typeof window.coins === 'number') window.coins += m.coins;
  if (typeof window !== 'undefined' && typeof (window as any).recordStageRunCoins === 'function') (window as any).recordStageRunCoins(m.coins);
  if (typeof consumables !== 'undefined') {
    consumables.potionMax = (consumables.potionMax || 0) + m.potionMax;
    consumables.revive = (consumables.revive || 0) + m.revive;
    if (typeof window !== 'undefined' && typeof (window as any).recordStageRunItem === 'function') {
      (window as any).recordStageRunItem('consumable:potionMax', 'まんたんぐすり', m.potionMax, '🧪');
      (window as any).recordStageRunItem('consumable:revive', 'ふっかつのくすり', m.revive, '🧪');
    }
  }
  if (typeof updateCurrencyUI === 'function') updateCurrencyUI();
  if (typeof updateInventoryUI === 'function') updateInventoryUI();
  return { coins: m.coins };
}

/** 制覇報酬の付与 (二重付与防止つき)。初めて制覇したときだけ true */
function infiniteGrantClearRewards(): boolean {
  const firstClear = !infiniteRecord.cleared;
  infiniteRecord.cleared = true;
  if (firstClear) {
    if (typeof grantDecorationItem === 'function') grantDecorationItem('abyssmonument', 1);
    if (typeof createEffectEquipItem === 'function' && Array.isArray((window as any).playerEquipInventory)) {
      const shoes = createEffectEquipItem('abyssShoes');
      if (shoes) (window as any).playerEquipInventory.push(shoes);
    }
  }
  return firstClear;
}

// 2026/12/11 追加(獲得台帳): 制覇時は潜行中の獲得をステージクリアと同じ一覧で出す
function showInfiniteClearLoot(): void {
  if (typeof window !== 'undefined' && typeof (window as any).finishStageRunLedger !== 'function' || typeof (window as any).showStageClearResultModal !== 'function') return;
  const loot = (window as any).finishStageRunLedger();
  // 2026/12/16 修正(モーション点検ループ26): 700msの待ちが実時間だったため、
  // 制覇直後に縦持ち・タブ非表示にすると獲得一覧がゲート裏で開いていた。
  // 共通の保留タイマーで残り時間を保持する(待ち時間・一覧の中身は不変)。
  const show = () => {
    // 周CC: 待ち中に新しい挑戦が始まっていたら獲得一覧を重ねない
    if (infiniteRun.active) return;
    // loop22: 感謝会話中は獲得一覧を保留する
    if ((window as any).dialogueOpen) {
      const retry = (window as any).scheduleHeldTimeout;
      if (typeof retry === 'function') { retry(show, 500); return; }
    }
    (window as any).showStageClearResultModal(loot, '無限の島', undefined, 'とじる');
  };
  const schedule = (window as any).scheduleHeldTimeout as
    ((fn: () => void, waitMs: number) => { cancel: () => void }) | undefined;
  if (typeof schedule === 'function') schedule(show, 700);
  else setTimeout(show, 700);
}

/** 挑戦を終える (制覇・全滅・中断・帰還の共通の締め) */
function finishInfiniteRun(reason: 'clear' | 'wipe' | 'interrupt' | 'return'): void {
  if (!infiniteRun.active) return;
  const reached = infiniteRun.floor;
  infiniteRun = { active: false, floor: 1, runSeed: 0, startFloor: 1, bossDefeated: false };
  infiniteRunGen++;
  // 制覇以外では獲得一覧を出さない
  if (reason !== 'clear' && typeof window !== 'undefined' && typeof (window as any).discardStageRunLedger === 'function') (window as any).discardStageRunLedger();
  infiniteReturnGates = [];
  // 2026/12/25修正(周BB): 次の挑戦へ階段位置と帰還門案内の近接状態を残さない
  infiniteBossStairsPos = null;
  infiniteGateGuideNear = false;
  updateInfiniteIndicator();
  saveInfiniteRecord();
  if (typeof showToast !== 'function') return;
  if (reason === 'clear') {
    showToast('🏆 無限の島 制覇！ 島へ戻ろう');
  } else if (reason === 'wipe') {
    showToast(`無限の島は ${reached}Fで終わった。最高記録は ${infiniteRecord.bestFloor}F`);
  } else if (reason === 'return') {
    showToast(`無限の島 ${reached}Fから帰還した。最高記録は ${infiniteRecord.bestFloor}F`);
  } else {
    showToast(`無限の島の挑戦を終えた （${reached}F）。最高記録は ${infiniteRecord.bestFloor}F`);
  }
}

/**
 * 中ボス・最深部ボスの勝利処理 (battle-commands.ts の勝利分岐から呼ばれる)。
 * 経験値・コインは通常のボス戦と同じに付与済みの状態で来る。
 * ステージクリア・証・ボス宝箱は出さず、節目報酬と下りの階段を出す。
 */
function onInfiniteBossVictory(e: any): void {
  if (!infiniteRun.active) return;
  // 2026/12/24修正(周P): 同じ階の勝利が重なって届いても、節目・制覇報酬と
  // 下りの階段を二重に作らない。次の階へ進むと bossDefeated は戻る。
  if (infiniteRun.bossDefeated) return;
  const floor = infiniteRun.floor;
  infiniteRun.bossDefeated = true;
  const milestone = infiniteGrantMilestone(floor);
  const clearedNow = floor >= INFINITE_TOTAL_FLOORS;
  const firstClear = clearedNow ? infiniteGrantClearRewards() : false;
  saveInfiniteRecord();
  const runGen = infiniteRunGen;

  showPostBattlePopups(() => {
    endBattle();
    // 2026/12/26修正(周CC): 結果表示中に挑戦が終わっていたら(島帰還・
    // セーブ置き換え・新しい挑戦)、旧挑戦の節目案内・制覇会話・島帰還・
    // 獲得一覧・下りの階段を新しい場面へ出さない(周BBの階段ガードを
    // 制覇側へ横展開)。節目・制覇報酬は勝利時点で付与済みのため消失しない。
    if (runGen !== infiniteRunGen) return;
    if (milestone.coins > 0 && typeof showToast === 'function') {
      const m = INFINITE_MILESTONES[floor]!;
      showToast(`🎉 ${floor}F突破！ 節目ボーナス ${milestone.coins}コインと道具をもらった`);
      void m;
    }
    if (clearedNow) {
      if (typeof showDialogue === 'function') {
        showDialogue([
          { name: '', text: '海苔塩ポセイドンは、冷蔵庫の奥へしまうように、深い水の底へ 静かに沈んでいった。' },
          // 2026/12/16 修正(ステージ13〜17点検): 繰り返し制覇では記念碑と
          // 靴は出ない(初回のみ)ため、現れたとは言わない文にする。
          { name: '', text: firstClear
            ? '最深部の岩が開き、青く光る記念碑と、潮の流れのような靴が 現れた。'
            : '最深部の岩が開き、青い光が 静かに差し込んだ。' },
          {
            choiceTitle: '制覇のあとで',
            choicePrompt: '30階層を制覇した。いまの気持ちは？',
            choice: [
              { label: '静かに手を合わせる', tone: 'serious', lines: [
                { name: '', text: '深海の静けさに、そっと手を合わせた。……よく潜った。' },
              ]},
              { label: 'ほっと息をつく', tone: 'normal', lines: [
                { name: '', text: '長い潜行だった。島の空気が恋しい。帰ろう。' },
              ]},
              { label: '31Fを探す', tone: 'funny', lines: [
                { name: '', text: '下を探してみたが、ここが底だった。……いや、十分深い。' },
              ]},
            ],
          },
        ], () => {
          // 周CC: 会話中にセーブ置き換え等で世代が変わっていたら締め直さない
          if (runGen !== infiniteRunGen) return;
          finishInfiniteRun('clear');
          // loop22: 制覇と初回報酬を1本に統合(上書きで消えない)
          if (firstClear && typeof showToast === 'function') {
            showToast('🏆 無限の島 制覇！ 家具「深海の記念碑」と星5装備「しんかいのくつ」を手に入れた！');
          }
          if (typeof openIslandOverlay === 'function') openIslandOverlay();
          showInfiniteClearLoot();
        });
      } else {
        finishInfiniteRun('clear');
        if (typeof openIslandOverlay === 'function') openIslandOverlay();
        showInfiniteClearLoot();
      }
      return;
    }
    // 下りの階段を出す (ゴールセルの中心。倒れた場所が壁際でも登れる)
    const goalX = infiniteBossStairsPos ? infiniteBossStairsPos.x
      : (e && e.mesh ? e.mesh.position.x : 0);
    const goalZ = infiniteBossStairsPos ? infiniteBossStairsPos.z
      : (e && e.mesh ? e.mesh.position.z : 0);
    spawnBossGate(goalX, goalZ, {
      kind: 'stairs',
      label: `${floor + 1}Fへ すすみますか？`,
      desc: `無限の島 ${floor + 1}Fへの 下りの階段だ`,
      nextAction: () => setupInfiniteFloor(floor + 1),
    });
    setInfiniteGuide(`無限の島 ${floor}F：下りの階段が現れた`);
    if (typeof showToast === 'function') showToast('下りの階段が現れた！');
  });
}

/** 全滅時の締め (battle-ui.ts のゲームオーバー処理から呼ばれる) */
function onInfiniteWipe(): void {
  if (!infiniteRun.active) return;
  finishInfiniteRun('wipe');
}

/** 島へ戻る経路で挑戦が中断されたときの締め (openIslandOverlay から呼ばれる) */
function onInfiniteRunInterrupted(): void {
  if (!infiniteRun.active) return;
  finishInfiniteRun('interrupt');
}

/** 帰還の門の近接判定 (main.ts の毎フレーム更新から呼ばれる) */
function infiniteIslandUpdate(): void {
  updateInfiniteIndicator();
  if (!infiniteRun.active || currentMapMode !== 'stage' || currentStageNo !== INFINITE_STAGE_NO) return;
  // 会話・確認・戦闘中もキー状態だけは同期する(閉じた瞬間の長押しで再発火させない)
  const keyDown = !!(keys['z'] || keys['enter'] || keys[' ']);
  const nowMs = performance.now();
  const justPressed = fieldInteractJustPressed(
    keyDown, infiniteInteractKeyWasDown, infiniteInteractLastCallMs, nowMs);
  infiniteInteractKeyWasDown = keyDown;
  infiniteInteractLastCallMs = nowMs;
  if (!infiniteReturnGates.length) return;
  if (typeof battleState !== 'undefined' && battleState) return;
  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return;
  if (typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen) return;
  const player = window.player;
  if (!player) return;
  let near = false;
  for (const gate of infiniteReturnGates) {
    if (Math.hypot(player.position.x - gate.x, player.position.z - gate.z) < 2.4) { near = true; break; }
  }
  if (near) {
    setInfiniteGuide(`無限の島 ${infiniteRun.floor}F：帰還の門 （${interactKeyDeLabel()}島へ戻る）`);
  } else if (infiniteGateGuideNear) {
    setInfiniteGuide(isInfiniteBossFloor(infiniteRun.floor) && !infiniteRun.bossDefeated
      ? `無限の島 ${infiniteRun.floor}F：奥で強敵が待ち構えている`
      : `無限の島 ${infiniteRun.floor}F：下りの階段を探そう`);
  }
  infiniteGateGuideNear = near;
  if (near && justPressed) {
    if (performance.now() < infiniteGateConfirmCooldownUntil) return;
    infiniteGateConfirmCooldownUntil = performance.now() + 1500;
    openConfirmDialog({
      id: 'infinite-return',
      message: `帰還の門だ。島へ戻りますか？\n・島へ戻ると全回復する\n・次回は ${infiniteRecord.checkpoint > 0 ? `${infiniteRecord.checkpoint}Fのチェックポイント` : '1F'}から再開できる\n・この階の宝箱は、次回は新しく生成される`,
      yesLabel: '島へ戻る',
      noLabel: 'まだ潜る',
      initialFocus: 'no',
      keyboardFollowsFocus: true, // 2026/12/10 誤タップ点検: 帰還も決定キーが安全側を実行する
      onYes: () => {
        finishInfiniteRun('return');
        if (typeof openIslandOverlay === 'function') openIslandOverlay();
      },
      onNo: () => { infiniteGateConfirmCooldownUntil = performance.now() + 2500; },
    });
  }
}

// ---------------------------------------------------------
// 霧の島への近接 (航行側から呼ばれる)
// ---------------------------------------------------------
let infiniteIslandNearToastAt = 0;
let infiniteIslandConfirmCooldownUntil = 0;
let infiniteIslandInside = false;

/**
 * 航行更新から毎フレーム呼ばれる。近づくと案内、触れると確認ダイアログ。
 * blocked は航行側の遷移中・海図表示中などの抑止状態。
 */
function infiniteIslandGateUpdate(boatX: number, boatZ: number, areaId: number, blocked: boolean): void {
  if (areaId !== INFINITE_ISLAND_POS.areaId || blocked) return;
  if (!isInfiniteIslandUnlocked()) return;
  if (infiniteRun.active) return;
  const dist = Math.hypot(boatX - INFINITE_ISLAND_POS.x, boatZ - INFINITE_ISLAND_POS.z);
  const now = performance.now();
  if (dist > INFINITE_ISLAND_TOUCH_RADIUS + 4) infiniteIslandInside = false;
  if (dist <= INFINITE_ISLAND_TOUCH_RADIUS) {
    if (infiniteIslandInside) return;
    infiniteIslandInside = true;
    if (now < infiniteIslandConfirmCooldownUntil) return;
    if (typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen) return;
    if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return;
    infiniteIslandConfirmCooldownUntil = now + 1500;
    const recordLine = infiniteRecord.cleared
      ? '制覇済み。もう一度潜れるよ。'
      : (infiniteRecord.bestFloor > 0 ? `最高記録は ${infiniteRecord.bestFloor}F到達。` : '');
    const cp = infiniteRecord.checkpoint;
    const enter = (startFloor: number) => {
      if (typeof (window as any).sailEnterInfiniteIsland === 'function') {
        (window as any).sailEnterInfiniteIsland(startFloor);
      }
    };
    openConfirmDialog({
      id: 'infinite-island-gate',
      message: `霧の島だ。中央に深い縦穴が開いている……！\n無限の島 （30階層） に潜りますか？\n・階層は潜るたびに違う迷路になる\n・10・20Fに中ボスと回復泉、30Fに最深部の主\n・島へ戻れば全回復。10・20F到達で再開地点が記録される${recordLine ? `\n${recordLine}` : ''}`,
      yesLabel: '潜る',
      noLabel: 'やめる',
      initialFocus: 'no',
      keyboardFollowsFocus: true, // 2026/12/10 誤タップ点検: 近づくと出る確認のため決定キーの誤爆を防ぐ
      onYes: () => {
        if (cp > 0) {
          // 2026/12/25修正(周Y): 「1Fから」を no 側に置くと、Esc/X の
          // キャンセル操作(confirm-dialog.ts が onNo を呼ぶ)でも
          // 1Fから潜り始めてしまっていた。1F開始は3つ目の選択肢へ移し、
          // no は「やめる」(航行へ戻る)にする。
          openConfirmDialog({
            id: 'infinite-island-checkpoint',
            message: `チェックポイント （${cp}F） から再開しますか？\n「1Fから」を選ぶと、宝箱も新しく生成される`,
            yesLabel: `${cp}Fから`,
            altLabel: '1Fから',
            noLabel: 'やめる',
            initialFocus: 'yes',
            onYes: () => enter(cp),
            onAlt: () => enter(1),
            onNo: () => { infiniteIslandConfirmCooldownUntil = performance.now() + 2500; },
          });
        } else {
          enter(1);
        }
      },
      onNo: () => { infiniteIslandConfirmCooldownUntil = performance.now() + 2500; },
    });
    return;
  }
  if (dist <= INFINITE_ISLAND_NEAR_RADIUS && now - infiniteIslandNearToastAt > 8000) {
    infiniteIslandNearToastAt = now;
    if (typeof showToast === 'function') showToast('🌊 霧の島だ……近づくと無限の島に潜れる');
  }
}

// ---------------------------------------------------------
// 島での一幕 (タケオの連絡と制覇の感謝)
// ---------------------------------------------------------
/**
 * 島を開くときに呼ばれる。連絡か感謝シーンを流す場合は true を返し、
 * 会話のあと reopen() で島を開き直す (ボスラッシュと同じ作法)。
 * タケオの新規行は無音配線 (voice なし)。
 */
function maybeInfiniteIslandScene(reopen: () => void): boolean {
  if (!isInfiniteIslandUnlocked()) return false;
  if (infiniteScenePending) return false;
  // 2026/12/25修正(周BB): 既読化は会話完了後にする。開始時点で既読に
  // すると、会話中の再読み込みで連絡・感謝シーンが消えてしまう
  // (出迎え・showDialogueOnce と同じ作法)。表示中は pending で二重開始を防ぐ。
  if (infiniteRecord.cleared && !infiniteRecord.thanksSeen) {
    infiniteScenePending = true;
    const sceneGen = infiniteRunGen;
    showDialogue([
      { name: 'タケオ', text: '……無限の島、制覇したのか。30階層、よく潜ったな' },
      { name: '桜餅', text: '深海の記念碑、島に飾りましょう！ しんかいのくつも、すごい速さですよ！' },
      { name: 'タケオ', text: '海の底まで行って帰ってくるなんて、たいしたもんだ' },
    ], () => {
      infiniteScenePending = false;
      // 周DE: 会話中にセーブが置き換わっていたら置き換え後の記録へ書かない
      if (sceneGen !== infiniteRunGen) return;
      infiniteRecord.thanksSeen = true;
      saveInfiniteRecord();
      reopen();
    });
    return true;
  }
  if (!infiniteRecord.noticeSeen) {
    infiniteScenePending = true;
    const sceneGen = infiniteRunGen;
    showDialogue([
      { name: 'タケオ', text: '……おい。しんかいの海の南で、霧の島を見た' },
      { name: 'タケオ', text: '島の真ん中に、底の見えない縦穴が開いてる。30階層あるらしい' },
      { name: 'タケオ', text: '10かいごとに強い奴と回復の泉があるそうだ。覚悟ができたら、海図を頼りに行ってみな' },
    ], () => {
      infiniteScenePending = false;
      if (sceneGen !== infiniteRunGen) return;
      infiniteRecord.noticeSeen = true;
      saveInfiniteRecord();
      reopen();
    });
    return true;
  }
  return false;
}

/** 図鑑に出す無限の島の記録行 (記録がなければ空文字) */
function infiniteDexRecordLine(): string {
  if (infiniteRecord.cleared) return '🌊 無限の島 制覇！';
  if (infiniteRecord.bestFloor > 0) return `🌊 無限の島 最高 ${infiniteRecord.bestFloor}F到達`;
  return '';
}

// ---------------------------------------------------------
// window 公開 (他ファイル・テスト用)
// ---------------------------------------------------------
(window as any).INFINITE_STAGE_NO = INFINITE_STAGE_NO;
(window as any).INFINITE_TOTAL_FLOORS = INFINITE_TOTAL_FLOORS;
(window as any).INFINITE_ISLAND_POS = INFINITE_ISLAND_POS;
(window as any).INFINITE_BOSSES = INFINITE_BOSSES;
(window as any).INFINITE_MILESTONES = INFINITE_MILESTONES;
(window as any).INFINITE_CHECKPOINT_FLOORS = INFINITE_CHECKPOINT_FLOORS;
(window as any).infiniteFloorLevel = infiniteFloorLevel;
(window as any).infiniteEnemyTargetHp = infiniteEnemyTargetHp;
(window as any).infiniteEnemyTargetAtk = infiniteEnemyTargetAtk;
(window as any).infiniteFloorSize = infiniteFloorSize;
(window as any).infiniteThemeStage = infiniteThemeStage;
// 2026/12/24 追加: 戦闘後の探索BGM復帰用。無限の島は currentStageNo=18 のため
// getStageBgm(18) では階層テーマ曲へ戻れなかった。現在階の探索曲を返す。
function getInfiniteExplorationBgm(): string | null {
  if (!infiniteRun.active || typeof getStageBgm !== 'function') return null;
  return getStageBgm(infiniteThemeStage(infiniteRun.floor));
}
(window as any).getInfiniteExplorationBgm = getInfiniteExplorationBgm;
(window as any).infiniteChestPlan = infiniteChestPlan;
(window as any).infiniteEnemyCount = infiniteEnemyCount;
(window as any).infiniteHasHidden = infiniteHasHidden;
(window as any).infiniteBossBoostFor = infiniteBossBoostFor;
(window as any).pickInfiniteFloorPlacements = pickInfiniteFloorPlacements;
(window as any).planInfiniteFloor = planInfiniteFloor;
(window as any).isInfiniteIslandUnlocked = isInfiniteIslandUnlocked;
(window as any).getInfiniteSaveState = getInfiniteSaveState;
(window as any).restoreInfiniteSaveState = restoreInfiniteSaveState;
(window as any).infiniteGrantMilestone = infiniteGrantMilestone;
(window as any).infiniteGrantClearRewards = infiniteGrantClearRewards;
(window as any).beginInfiniteIslandRun = beginInfiniteIslandRun;
(window as any).setupInfiniteFloor = setupInfiniteFloor;
(window as any).onInfiniteBossVictory = onInfiniteBossVictory;
(window as any).onInfiniteWipe = onInfiniteWipe;
(window as any).onInfiniteRunInterrupted = onInfiniteRunInterrupted;
(window as any).infiniteIslandUpdate = infiniteIslandUpdate;
(window as any).infiniteIslandGateUpdate = infiniteIslandGateUpdate;
(window as any).infiniteScaleReinforcement = infiniteScaleReinforcement;
(window as any).maybeInfiniteIslandScene = maybeInfiniteIslandScene;
(window as any).infiniteDexRecordLine = infiniteDexRecordLine;
(window as any).updateInfiniteIndicator = updateInfiniteIndicator;
// reloadCurrentStage (maze-generate.ts) が setupStage18Floor1 を引くため公開する
(window as any).setupStage18Floor1 = () => { if (infiniteRun.active) setupInfiniteFloor(infiniteRun.floor); };
(window as any).setupStage18 = () => { if (infiniteRun.active) setupInfiniteFloor(infiniteRun.floor); };
