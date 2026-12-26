/* =========================================================
   maze-stage2.js — ステージ2: わがしのしま
   (旧 maze.js を分割 / 2026/08/03 リファクタ)
   依存: maze-render.js, maze-generate.js
========================================================= */

/* ---------------------------------------------------------
   ステージ2: わがしのしま (2026/07/25 修正: 森テーマの1階/2階構成に)
--------------------------------------------------------- */
const STAGE2_VILLAGE_SEED: number = 280400;
const STAGE2_F1_SEED: number = 280401;
const STAGE2_F2_SEED: number = 280402;
let   stage2Floor: number     = 1;
// 2026/12/07 追加: 2階のもち兵隊(突進イベントの3体)。2階を作り直すたびに入れ替える。
let   stage2MochiGuards: any[] = [];

/** ステージ2の入り口 (島から選ぶと、まず村マップから始まる) */
function setupStage2(): void {
  captureUsesLeft = typeof window.MAX_CAPTURE_USES === 'number' ? window.MAX_CAPTURE_USES : 3;
  setRaftVisual(false);
  const bgmPaths = window.BGM_PATHS || {};
  setupStageVillage(2, {
    seed: STAGE2_VILLAGE_SEED,
    atmosphereFn: setForestAtmosphere,
    wallColor: 0x3a4a28,
    bgm: bgmPaths.village,
    enterDungeon: setupStage2Floor1,
    decorateFn: decorateStage2Village,
  });
}
window.setupStage2 = setupStage2;

/**
 * ステージ2の村エリアに村人NPCを配置する
 */
function decorateStage2Village(startX: number, startZ: number, half: number): void {
  if (typeof spawnVillagerNPC !== 'function') return;
  if (typeof window.getVillageDialogueLines === 'function') {
    spawnVillagerNPC(-3, -1, () => window.getVillageDialogueLines(2), 'わがし屋の女将'); // 周DG: 話しかけた時点のクリア状態で出す(セーブ置き換え境界)
  }

  const storyFlags = window.storyFlags || {};
  const metSweetPotato = storyFlags.metSweetPotatoStage2;
  if (metSweetPotato) {
    if (typeof window.getStage2SweetPotatoLines === 'function') {
      spawnVillagerNPC(3, 1.5, window.getStage2SweetPotatoLines, '桜餅');
    }
    return;
  }

  if (typeof window.showDialogueWithEntrance === 'function' && typeof window.STORY !== 'undefined') {
    if (typeof window.scopedStoryTimeout === 'function') {
      window.scopedStoryTimeout(() => {
        if (window.storyFlags && window.storyFlags.metSweetPotatoStage2) return;
        window.showDialogueWithEntrance('桜餅', window.STORY.stage2MeetSweetPotato, () => {
          if (window.storyFlags) window.storyFlags.metSweetPotatoStage2 = true;
          if (typeof window.consumables !== 'undefined' && typeof window.consumables.potion === 'number') {
            window.consumables.potion++;
            if (typeof window !== 'undefined' && typeof (window as any).recordStageRunItem === 'function') (window as any).recordStageRunItem('consumable:potion', 'きずぐすり', 1, '🧪');
          }
          if (typeof window.updateInventoryUI === 'function') window.updateInventoryUI();
          if (typeof window.saveGame === 'function') window.saveGame(false);
        });
      }, 900);
    }
  }
}

/* =========================================================
   2026/12/02 追加: ステージ2「わがしのしま」の日本庭園レイアウト。
   メインと同じ generateMaze ではなく、中央に池があり、池の上に橋がかかり、
   池のまわりに茶室が並ぶ日本庭園の形を作る。
   庭園の形: 入口の茶室(左上・3x3)、中の茶室(右上・3x3)、奥の茶室(右下・3x3・ボス)、
   西の庭(左下・3x3)。中央に池(最大3x3)があり、橋(中央の行)が池を渡る。
   茶室と庭は、幅1セルの廊下(上・下・左・右・橋)でつながる。
   池のセルは壁でふさぎ、歩けない。橋のセルだけが池を渡れる。
   グリッドの形式は generateMaze と同じ MazeCell[][] (walls N/S/E/W) なので、
   あとの配置(壁・ボスのセル・敵・宝箱・ワープの渦・ランダムイベント)はそのまま動く。
   茶室は currentMazeRooms にも登録する(ワープの渦の行き先に使うため)。
   レイアウトは決め打ちで、ランダム要素は無い(配置はシードで固定される)。
   狭いグリッド(7未満)では庭園の形が作れないので、今まで通りの迷路にする。
   ========================================================= */

/** わがし庭園の池の四角(行・列・高さ・幅)。中央の帯の真ん中に最大3x3で置く。 */
function wagashiPondRect(cols: number, rows: number): { r0: number; c0: number; h: number; w: number } {
  const midH = Math.max(0, rows - 6);
  const midW = Math.max(0, cols - 6);
  const h = Math.min(3, midH);
  const w = Math.min(3, midW);
  const r0 = 3 + Math.floor((midH - h) / 2);
  const c0 = 3 + Math.floor((midW - w) / 2);
  return { r0, c0, h, w };
}

/** 池を渡る橋の行(池の中央の行)。shift=1 で1行南へずれる (2階改変1「扉のずれ」) */
function wagashiBridgeR(cols: number, rows: number, shift: number = 0): number {
  const pond = wagashiPondRect(cols, rows);
  return Math.min(pond.r0 + pond.h - 1, pond.r0 + Math.floor(pond.h / 2) + shift);
}

/** 池のセルか(歩けない水)。橋の行のセルは橋なので池ではない。 */
function wagashiIsPondCell(r: number, c: number, cols: number, rows: number, shift: number = 0): boolean {
  const pond = wagashiPondRect(cols, rows);
  if (r < pond.r0 || r >= pond.r0 + pond.h) return false;
  if (c < pond.c0 || c >= pond.c0 + pond.w) return false;
  return r !== wagashiBridgeR(cols, rows, shift);
}

/** 池のセルの一覧(飾りの除外リスト用) */
function wagashiPondCells(cols: number, rows: number, shift: number = 0): { r: number; c: number }[] {
  const cells: { r: number; c: number }[] = [];
  const pond = wagashiPondRect(cols, rows);
  for (let r = pond.r0; r < pond.r0 + pond.h; r++) {
    for (let c = pond.c0; c < pond.c0 + pond.w; c++) {
      if (r !== wagashiBridgeR(cols, rows, shift)) cells.push({ r, c });
    }
  }
  return cells;
}

/**
 * 池と橋の下に水面を出す (2026/12/03 追加・見た目だけ)。
 * 池のセルには通常の高さの水面、橋の行のセルには橋の下用の低い水面を敷く。
 * 歩ける・歩けないの判定はグリッドの壁のままで、水面は一切関与しない。
 * 乱数は使わない(シード付き乱数の流れを変えて配置がずれるのを防ぐため)。
 */
function spawnWagashiPondWater(cols: number, rows: number, shift: number = 0): void {
  if (typeof window.spawnMazeWaterSurface !== 'function') return;
  const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
  const pond = wagashiPondRect(cols, rows);
  const bridgeR = wagashiBridgeR(cols, rows, shift);
  const before = (typeof stageDecorations !== 'undefined') ? stageDecorations.length : 0;
  for (let r = pond.r0; r < pond.r0 + pond.h; r++) {
    for (let c = pond.c0; c < pond.c0 + pond.w; c++) {
      window.spawnMazeWaterSurface(
        cellToWorldX(c), cellToWorldZ(r), cellConst,
        r === bridgeR, (r * 7 + c * 13) * 0.7
      );
    }
  }
  // 2026/12/09 追加(迷宮再設計 Phase 2): 水位の切り替えで表示を消せるよう控える
  stage2PondWaterMeshes = (typeof stageDecorations !== 'undefined') ? stageDecorations.slice(before) : [];
  stage2WaterLevelAnim = 1;
  stage2PondGuard = null;
  stage2PondGuardRiseT = 1;
}

/* ---------------------------------------------------------
   ステージ2 水位ギミック (2026/12/09 追加・迷宮再設計 Phase 2)
   水門スイッチで池の水を抜く/戻す。水を抜くと池底を歩けて
   金の宝箱と近道が開き、水を戻すと橋が使える。
   どちらの状態でも水門へ戻れる (詰み防止)。
--------------------------------------------------------- */
let stage2PondWaterMeshes: any[] = [];
let stage2WaterDrained = false;
let stage2PondPerimeterHandles: MazeRemovableWallHandle[] = [];
let stage2BridgeGateHandles: MazeRemovableWallHandle[] = [];
let stage2PondGoldChest: any = null;
let stage2PondGuardSpawned = false;
let stage2WatergatePos: { x: number; z: number } | null = null;
let stage2WatergateLever: any = null;
let stage2WatergateHintUntil = 0;
let stage2WatergateInteractionUntil = 0;
let stage2WaterLevelAnim = 1; // 見た目の水位(1=満ちている/0=抜けた)。判定は stage2WaterDrained で即時
let stage2PondGuard: any = null;
let stage2PondGuardRiseT = 1;

/** 辺の位置に取り外し壁を置く (池の周囲・橋の出入口用) */
function addStage2EdgeSegment(edge: { r: number; c: number; dir: 'E' | 'S' }, riseIn: boolean = false): MazeRemovableWallHandle {
  const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
  const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;
  if (edge.dir === 'E') return addRemovableWallSegment(cellToWorldX(edge.c) + cellConst / 2, cellToWorldZ(edge.r), wallThick, cellConst, { riseIn });
  return addRemovableWallSegment(cellToWorldX(edge.c), cellToWorldZ(edge.r) + cellConst / 2, cellConst, wallThick, { riseIn });
}

/** 池底金箱の大きさ。rise=0.02 の表示閾値では本体は床下でも
 *  マーカー(y=1.8)が scale0.559・高さ0.467で二値出現していたため、
 *  最初の1/4だけ包絡を掛ける(rise>=0.25・終端1・判定は従来どおり) */
function stage2PondChestScale01(rise: number): number {
  const r = Math.max(0, Math.min(1, rise));
  const k = Math.min(1, r / 0.25);
  return (0.55 + 0.45 * r) * (k * k * (3 - 2 * k));
}

/** 池底のもち兵隊のせり上がり大きさ。沈み込み・土煙が無く
 *  scale0.35で二値出現していたため、最初の1/4だけ包絡を掛ける
 *  (t>=0.25・終端1・0.6秒・判定は従来どおり) */
function stage2PondGuardScale01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  const e = 1 - Math.pow(1 - c, 3);
  const k = Math.min(1, c / 0.25);
  return Math.max(0.001, (0.35 + 0.65 * e) * (k * k * (3 - 2 * k)));
}

/** 見た目の水位・レバー・金箱・兵隊を現在の補間値へ反映する(判定には触らない) */
function applyStage2WaterVisual(): void {
  const level = Math.max(0, Math.min(1, stage2WaterLevelAnim));
  const eased = level * level * (3 - 2 * level);
  for (const m of stage2PondWaterMeshes) {
    if (!m) continue;
    if (typeof m.userData._stage2WaterBaseY !== 'number') {
      m.userData._stage2WaterBaseY = typeof m.userData.waterBaseY === 'number' ? m.userData.waterBaseY : m.position.y;
    }
    const baseY = m.userData._stage2WaterBaseY;
    m.visible = eased > 0.02;
    // updateMazeWaterSurfaces が waterBaseY / waterBaseOpacity から上書きするのでそちらも寄せる
    m.userData.waterBaseY = baseY - (1 - eased) * 0.16;
    m.userData.waterBaseOpacity = 0.72 * eased;
    m.position.y = m.userData.waterBaseY;
    if (m.material) m.material.opacity = m.userData.waterBaseOpacity;
  }
  if (stage2WatergateLever) stage2WatergateLever.rotation.z = 0.7 - 1.4 * eased;
  if (stage2PondGoldChest && stage2PondGoldChest.mesh) {
    const mesh = stage2PondGoldChest.mesh;
    if (typeof mesh.userData._stage2ChestBaseY !== 'number') mesh.userData._stage2ChestBaseY = mesh.position.y;
    const rise = 1 - eased; // 水が抜けるほどせり上がる
    mesh.visible = rise > 0.02;
    mesh.position.y = mesh.userData._stage2ChestBaseY - (1 - rise) * 0.55;
    const sc = Math.max(0.001, stage2PondChestScale01(rise)); // loop52: マーカーの二値出現を消す
    mesh.scale.set(sc, sc, sc);
  }
  if (stage2PondGuard && stage2PondGuard.mesh) {
    const t = Math.max(0, Math.min(1, stage2PondGuardRiseT));
    const base = typeof stage2PondGuard.mesh.userData._stage2GuardBaseScale === 'number'
      ? stage2PondGuard.mesh.userData._stage2GuardBaseScale : 1;
    const sc = base * stage2PondGuardScale01(t); // loop53: 出現の二値跳びを消す
    stage2PondGuard.mesh.scale.set(sc, sc, sc);
    // 共通表示が baseScale から毎フレーム戻すため、せり上がり中はそちらも寄せる
    if (t < 1) stage2PondGuard.mesh.userData.baseScale = sc;
    else if (stage2PondGuard.mesh.userData.baseScale !== base) stage2PondGuard.mesh.userData.baseScale = base;
  }
}

/**
 * 水位を切り替える。drained=true で池底が歩けるようになり橋は使えなくなる。
 * false で水が戻り、橋が使えるようになる。判定(壁)は即時、見た目だけ補間する。
 */
function setStage2WaterLevel(drained: boolean, cols: number, rows: number, animate: boolean = false): void {
  stage2WaterDrained = drained;
  // 2026/12/16 変更(モーション点検ループ12): 操作時は開く壁を沈め、
  // 塞ぐ壁をせり上げる(判定は即時)。初期配置は演出なしで即時に置く。
  for (const h of stage2PondPerimeterHandles) removeRemovableWallSegment(h, { instant: !animate });
  stage2PondPerimeterHandles = [];
  for (const h of stage2BridgeGateHandles) removeRemovableWallSegment(h, { instant: !animate });
  stage2BridgeGateHandles = [];
  if (drained) {
    for (const edge of wagashiBridgeGateEdges(cols, rows)) stage2BridgeGateHandles.push(addStage2EdgeSegment(edge, animate));
  } else {
    for (const edge of wagashiPondPerimeterEdges(cols, rows)) stage2PondPerimeterHandles.push(addStage2EdgeSegment(edge, animate));
  }
  // 初期配置は即時、操作時は updateStage2Watergate が補間する
  if (!animate) stage2WaterLevelAnim = drained ? 0 : 1;
  applyStage2WaterVisual();
  if (drained && !stage2PondGuardSpawned) {
    stage2PondGuardSpawned = true;
    const pond = wagashiPondRect(cols, rows);
    const guard = spawnEnemy(cellToWorldX(pond.c0 + 1), cellToWorldZ(pond.r0), [6], {
      standGuard: true,
      displayName: 'もち兵隊',
    });
    stage2PondGuard = guard || null;
    stage2PondGuardRiseT = 0;
    if (guard && guard.mesh) {
      guard.mesh.userData._stage2GuardBaseScale = typeof guard.mesh.userData.baseScale === 'number' ? guard.mesh.userData.baseScale : (guard.mesh.scale && typeof guard.mesh.scale.x === 'number' ? guard.mesh.scale.x : 1);
      applyStage2WaterVisual();
    }
    if (guard && typeof window.showToast === 'function') {
      window.showToast('池底から もち兵隊が起き上がった！');
    }
  }
}

/** 水門スイッチの見た目 (レバー) を置く */
function spawnStage2Watergate(x: number, z: number): void {
  const g = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 0.5, 0.7),
    new THREE.MeshStandardMaterial({ color: 0x5a4a3a, flatShading: true, roughness: 0.85 })
  );
  base.position.y = 0.25;
  base.castShadow = true;
  g.add(base);
  const lever = new THREE.Group();
  const stick = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.05, 0.8, 6),
    new THREE.MeshStandardMaterial({ color: 0x8a5a2e, flatShading: true, roughness: 0.8 })
  );
  stick.position.y = 0.4;
  lever.add(stick);
  const knob = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0x4a9ac9, emissive: 0x1a3a5a, emissiveIntensity: 0.4, flatShading: true })
  );
  knob.position.y = 0.82;
  lever.add(knob);
  lever.position.y = 0.5;
  lever.rotation.z = -0.7;
  g.add(lever);
  g.position.set(x, 0, z);
  if (window.scene) window.scene.add(g);
  if (typeof stageDecorations !== 'undefined') stageDecorations.push(g);
  stage2WatergatePos = { x, z };
  stage2WatergateLever = lever;
}

/** 水門スイッチの判定 (毎フレーム呼び出す。main.ts から呼ばれる) */
function updateStage2Watergate(dt: number = 0.016): void {
  if (typeof currentStageNo === 'undefined' || currentStageNo !== 2 || currentMapMode !== 'stage') return;
  // 村では水門を操作できない(座標が村の位置と重なっても発火しない)
  if (typeof isCurrentVillage !== 'undefined' && isCurrentVillage) return;
  if (typeof stage2Floor === 'undefined' || stage2Floor !== 1) return;
  // 水位・レバー・兵隊のせり上がりは距離や会話に関係なく進める(判定は切替時に確定済み)
  {
    const target = stage2WaterDrained ? 0 : 1;
    const step = Math.max(0, dt) / 1.1;
    if (stage2WaterLevelAnim < target) stage2WaterLevelAnim = Math.min(target, stage2WaterLevelAnim + step);
    else if (stage2WaterLevelAnim > target) stage2WaterLevelAnim = Math.max(target, stage2WaterLevelAnim - step);
    if (stage2PondGuardRiseT < 1) stage2PondGuardRiseT = Math.min(1, stage2PondGuardRiseT + Math.max(0, dt) / 0.6);
    applyStage2WaterVisual();
  }
  if (!stage2WatergatePos) return;
  if (typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen) return;
  if (typeof window.confirmDialogOpen !== 'undefined' && window.confirmDialogOpen) return;
  if (window.battleState) return;
  const player = window.player;
  const keys = window.keys || {};
  if (!player) return;
  const dist = Math.hypot(player.position.x - stage2WatergatePos.x, player.position.z - stage2WatergatePos.z);
  if (dist > 1.9) return;
  const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
  const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
  if ((keys['z'] || keys['enter']) && performance.now() > stage2WatergateInteractionUntil) {
    stage2WatergateInteractionUntil = performance.now() + 900;
    setStage2WaterLevel(!stage2WaterDrained, cols, rows, true);
    if (typeof window.SFX !== 'undefined' && typeof window.SFX.chocoRumble === 'function') window.SFX.chocoRumble();
    if (typeof window.showToast === 'function') {
      window.showToast(stage2WaterDrained ? '水門を開いた！ 池の水が抜けていく……' : '水門を閉めた！ 池に水が戻ってきた');
    }
    return;
  }
  if (performance.now() > stage2WatergateHintUntil) {
    stage2WatergateHintUntil = performance.now() + 2400;
    if (typeof window.showToast === 'function') {
      window.showToast(stage2WaterDrained ? `${interactPressLabel()} 水門を閉める` : `${interactPressLabel()} 水門を開いて水を抜く`);
    }
  }
}
window.updateStage2Watergate = updateStage2Watergate;

/** 歩けないセルのキー一覧(池・庭の壁など、開口が1つも無いセル)。配置の除外用。 */
function wagashiUnwalkableKeys(grid: MazeCell[][], cols: number, rows: number): Set<string> {
  const keys = new Set<string>();
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = grid[r]![c]!;
      if (!cell || !cell.walls) { keys.add(`${r},${c}`); continue; }
      if (cell.walls.N && cell.walls.S && cell.walls.E && cell.walls.W) keys.add(`${r},${c}`);
    }
  }
  return keys;
}

/**
 * 池の周囲の辺の一覧 (2026/12/09 追加・迷宮再設計 Phase 2)。
 * 池のセルと池でないセルの境界の辺。橋の行のセルと池のセルの境界も含む
 * (橋から池へ降りる辺)。水位が高い間はここを取り外し壁で塞ぐ。
 */
function wagashiPondPerimeterEdges(cols: number, rows: number, shift: number = 0): Array<{ r: number; c: number; dir: 'E' | 'S' }> {
  const pond = wagashiPondRect(cols, rows);
  const bridgeR = wagashiBridgeR(cols, rows, shift);
  const isPond = (r: number, c: number): boolean =>
    r >= pond.r0 && r < pond.r0 + pond.h && c >= pond.c0 && c < pond.c0 + pond.w && r !== bridgeR;
  const edges: Array<{ r: number; c: number; dir: 'E' | 'S' }> = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (c + 1 < cols && isPond(r, c) !== isPond(r, c + 1)) edges.push({ r, c, dir: 'E' });
      if (r + 1 < rows && isPond(r, c) !== isPond(r + 1, c)) edges.push({ r, c, dir: 'S' });
    }
  }
  return edges;
}

/** 橋の出入口の辺 (水を抜くと橋が使えなくなる代わりに池底を歩ける) */
function wagashiBridgeGateEdges(cols: number, rows: number, shift: number = 0): Array<{ r: number; c: number; dir: 'E' | 'S' }> {
  const pond = wagashiPondRect(cols, rows);
  const bridgeR = wagashiBridgeR(cols, rows, shift);
  return [
    { r: bridgeR, c: pond.c0 - 1, dir: 'E' as const },
    { r: bridgeR, c: pond.c0 + pond.w - 1, dir: 'E' as const },
  ];
}

function generateWagashiMaze(cols: number, rows: number, opts: { bridgeShift?: number; openPond?: boolean } = {}): MazeCell[][] {
  // 狭いグリッドでは庭園の形が作れないので、今まで通りの迷路にする
  if (cols < 7 || rows < 7) return generateMaze(cols, rows);
  const grid: MazeCell[][] = [];
  for (let r = 0; r < rows; r++) {
    const row: MazeCell[] = [];
    for (let c = 0; c < cols; c++) {
      row.push({ visited: true, walls: { N: true, S: true, E: true, W: true } });
    }
    grid.push(row);
  }

  // 隣り合う2セルのあいだの壁を1枚開ける(範囲外なら何もしない)
  const openBetween = (r1: number, c1: number, r2: number, c2: number): void => {
    if (r1 < 0 || r1 >= rows || c1 < 0 || c1 >= cols) return;
    if (r2 < 0 || r2 >= rows || c2 < 0 || c2 >= cols) return;
    if (r2 === r1 + 1 && c2 === c1) { grid[r1]![c1]!.walls.S = false; grid[r2]![c2]!.walls.N = false; }
    else if (r2 === r1 - 1 && c2 === c1) { grid[r1]![c1]!.walls.N = false; grid[r2]![c2]!.walls.S = false; }
    else if (c2 === c1 + 1 && r2 === r1) { grid[r1]![c1]!.walls.E = false; grid[r2]![c2]!.walls.W = false; }
    else if (c2 === c1 - 1 && r2 === r1) { grid[r1]![c1]!.walls.W = false; grid[r2]![c2]!.walls.E = false; }
  };
  // 部屋(r0,c0から高さh・幅w)の内部の壁を全部開ける
  const openRoom = (r0: number, c0: number, h: number, w: number): void => {
    for (let r = r0; r < r0 + h; r++) {
      for (let c = c0; c < c0 + w; c++) {
        if (r + 1 < r0 + h) openBetween(r, c, r + 1, c);
        if (c + 1 < c0 + w) openBetween(r, c, r, c + 1);
      }
    }
  };

  // 茶室4つ(3x3・内部は全部開いている)
  openRoom(0, 0, 3, 3); // 入口の茶室(左上)
  openRoom(0, cols - 3, 3, 3); // 中の茶室(右上)
  openRoom(rows - 3, cols - 3, 3, 3); // 奥の茶室(右下・ボス)
  openRoom(rows - 3, 0, 3, 3); // 西の庭(左下)
  // 廊下: 上の行・下の行・左の列・右の列・橋の行(池を渡る)
  const topR = 1, botR = rows - 2, leftC = 2, rightC = cols - 3;
  const bridgeR = wagashiBridgeR(cols, rows, opts.bridgeShift || 0);
  for (let c = leftC; c < rightC; c++) openBetween(topR, c, topR, c + 1);
  for (let c = leftC; c < rightC; c++) openBetween(botR, c, botR, c + 1);
  for (let r = 2; r < rows - 2; r++) openBetween(r, leftC, r + 1, leftC);
  for (let r = 2; r < rows - 2; r++) openBetween(r, rightC, r + 1, rightC);
  for (let c = leftC; c < rightC; c++) openBetween(bridgeR, c, bridgeR, c + 1);

  // 2026/12/09 追加(迷宮再設計 Phase 2): 水位ギミック用に池のセルを開ける。
  // 池の内部と周囲の辺を開け、水位が高い間は取り外し壁で塞ぐ
  // (塞ぐ側は setupStage2Floor1 の setStage2WaterLevel)。
  if (opts.openPond) {
    const pond = wagashiPondRect(cols, rows);
    for (let r = pond.r0; r < pond.r0 + pond.h; r++) {
      for (let c = pond.c0; c < pond.c0 + pond.w; c++) {
        openBetween(r, c, r + 1, c);
        openBetween(r, c, r - 1, c);
        openBetween(r, c, r, c + 1);
        openBetween(r, c, r, c - 1);
      }
    }
  }

  // 茶室を currentMazeRooms に登録する(ワープの渦の行き先に使うため)。
  // 池は部屋ではないので登録しない。
  const rooms: MazeRoom[] = [
    { r: 0, c: 0, w: 3, h: 3, centerR: 1, centerC: 1 },
    { r: 0, c: cols - 3, w: 3, h: 3, centerR: 1, centerC: cols - 2 },
    { r: rows - 3, c: cols - 3, w: 3, h: 3, centerR: rows - 2, centerC: cols - 2 },
    { r: rows - 3, c: 0, w: 3, h: 3, centerR: rows - 2, centerC: 1 },
  ];
  currentMazeRooms = rooms;
  if (typeof window !== 'undefined') window.currentMazeRooms = rooms;
  return grid;
}

function setupStage2Floor1(): void {
  currentStageNo = 2;
  currentMapMode = 'stage';
  stage2Floor = 1;

  const bgmPaths = window.BGM_PATHS || {};
  if (typeof window.playBgm === 'function') window.playBgm(bgmPaths.stage2);
  withSeededRandom(STAGE2_F1_SEED, () => {
    clearStageObjects();
    applyStageMazeSize(2);

    const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
    const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
    const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
    const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;

    // 2026/12/02 変更: グリッド生成と resetExploration() を setupMazeFloor() の
    // 前に回した。setupMazeFloor() は末尾でランドマーク→謎の老人・ランダムイベントを
    // 出すが、その置き場所を決める findNearbyFreeCell() は currentMazeGrid(今の階の
    // グリッド)を見るため。以前はグリッド生成より先に呼ばれていて、前の階のグリッドで
    // 判定していたので、池や庭の壁の上に家や老人が置かれることがあった。
    // generateWagashiMaze・findFarthestCell・wagashiUnwalkableKeys・
    // resetExploration は Math.random を使わないので、シード付き乱数の流れは変わらない。
    // 2026/12/09 変更(迷宮再設計 Phase 2): 主役ギミックを「池の水位」に置換。
    // 池のセルはグリッド上は開けておき、水位が高い間は取り外し壁で塞ぐ。
    // 配置台帳では池のセルを配置除外にする (池底の金箱と兵隊だけ固定配置)。
    const grid      = generateWagashiMaze(cols, rows, { openPond: true });
    const stairCell = findFarthestCell(grid, cols, rows);
    const wagashiBlocked = wagashiUnwalkableKeys(grid, cols, rows);
    const pond = wagashiPondRect(cols, rows);
    const bridgeR = wagashiBridgeR(cols, rows);
    // 金の宝箱は池底の南のセル (橋の行ではない。水が満ちている間は届かない)
    const pondCenter = { r: pond.r0 + pond.h - 1, c: pond.c0 + Math.floor(pond.w / 2) };
    const pondStoneCell = { r: pond.r0, c: pond.c0 };
    const watergateCell = { r: bridgeR, c: Math.max(0, pond.c0 - 1) };
    const ledgerBlocked = new Set<string>(wagashiBlocked);
    for (const pc of wagashiPondCells(cols, rows)) ledgerBlocked.add(`${pc.r},${pc.c}`);
    resetExploration(grid, 'ステージ2 （1かい）', 0, 0, [stairCell]);
    const ledger = beginMazePlacement(grid, cols, rows, stairCell, ledgerBlocked);
    // 池のセルは ledgerBlocked で配置除外済み (金箱と石は固定で置く)
    ledger.claimFixed(watergateCell.r, watergateCell.c, 'gimmick');

    setupMazeFloor();
    setForestAtmosphere();

    wallMat.color.setHex(0x3a4a28);
    mazeFloorMat.color.setHex(0x1d2514);


    const stage2WallHandles = buildMazeWallsFromGrid(grid, cols, rows, new Set(['V:0:0']));

    // 2026/12/03 追加(dm): 隠し部屋（ひび割れた壁の後ろの小さな部屋）
    if (typeof spawnHiddenRoomForGridStage === 'function') spawnHiddenRoomForGridStage(2, 0);
    const stage2WestDoorHandle = stage2WallHandles.get('V:0:0') ?? null;

    // 2026/12/03 追加: 池と橋の下に水面を出す
    spawnWagashiPondWater(cols, rows);

    // 水位ギミック: 初期は水が満ちた状態。金箱は池底に置く (ID維持・★4上限)
    stage2PondGuardSpawned = false;
    stage2PondPerimeterHandles = [];
    stage2BridgeGateHandles = [];
    spawnChest(cellToWorldX(pondCenter.c), cellToWorldZ(pondCenter.r), true, 'stage2-f1-switch-treasure');
    stage2PondGoldChest = (typeof chests !== 'undefined') ? (chests.find((ch: any) => ch.id === 'stage2-f1-switch-treasure') || null) : null;
    setStage2WaterLevel(false, cols, rows);
    spawnStage2Watergate(cellToWorldX(watergateCell.c), cellToWorldZ(watergateCell.r));

    // 隠し(浅): 池底のひび割れ石。水を抜いたときだけ見える
    spawnCrackedSecret(cellToWorldX(pondStoneCell.c), cellToWorldZ(pondStoneCell.r), {
      id: 'stage2-f1-pond-stone',
      kind: 'stone',
      visibleWhen: () => stage2WaterDrained,
      soundText: '……池底で コツンと音がした',
      nearText: 'ひび割れた石を調べる',
      onOpen: () => {
        spawnChest(cellToWorldX(pondStoneCell.c), cellToWorldZ(pondStoneCell.r), false, 'stage2-f1-secret-pond', false, true); // 途中出現はせり上がり(ループ22)
        if (typeof window.showToast === 'function') window.showToast('石の下から 宝箱が出てきた！');
      },
    });
    // 2026/12/25修正(周AW): 石を開けて宝箱を開けずに離れると、開封記録だけが
    // 残り宝箱が二度と出なかった(ステージ6・8の同系統修正の横展開)。
    // 再入場時は未開封の宝箱を出し直す(開封済みは spawnChest 側で抑制)。
    if (((window as any).storyFlags || {})['stage2-f1-pond-stone']) {
      spawnChest(cellToWorldX(pondStoneCell.c), cellToWorldZ(pondStoneCell.r), false, 'stage2-f1-secret-pond');
    }


    {
      const roomCx = cellToWorldX(0) - cellConst;
      const roomCz = cellToWorldZ(0);
      addWallSegment(roomCx, roomCz - cellConst / 2, cellConst, wallThick);
      addWallSegment(roomCx, roomCz + cellConst / 2, cellConst, wallThick);
      addWallSegment(roomCx - cellConst / 2, roomCz, wallThick, cellConst);
      // 2026/12/04 修正(全面点検): この部屋は迷路グリッドの外(西に1セル)にあり、
      // 共通の床はグリッド+1しかはみ出していないため、部屋の大部分に床が無く
      // 宝箱が下の共通地面の上に置かれて見えた。隠し部屋の床パッチと同じ方法で敷き足す。
      if (typeof mazeFloorMat !== 'undefined' && mazeFloorMat && window.scene) {
        const patch = new THREE.Mesh(new THREE.PlaneGeometry(cellConst, cellConst), mazeFloorMat);
        patch.rotation.x = -Math.PI / 2;
        patch.position.set(roomCx, 0.02, roomCz);
        patch.receiveShadow = true;
        window.scene.add(patch);
        stageDecorations.push(patch);
      }
      // 2026/12/09 変更(迷宮再設計 Phase 2): 西の部屋の入口は炭水化物の栄養の扉。
      // 中には銀の宝箱と栄養メモ (隠し部屋の入口専用で、必須路ではない)
      spawnChest(roomCx, roomCz, false, 'stage2-f1-secret-nutrition');
      spawnTorch(roomCx, roomCz - 1.6);
      if (stage2WestDoorHandle) {
        spawnNutritionDoor(cellToWorldX(0) - cellConst / 2, cellToWorldZ(0), wallThick, cellConst, 'carb', 'stage2-f1-nutrition-door', {
          handle: stage2WestDoorHandle,
          onOpen: () => {
            if (typeof window.showDialogueOnce === 'function') {
              window.showDialogueOnce('stage2-f1-nutrition-memo', [
                { name: '', text: '栄養メモ： 炭水化物は 体を動かすエネルギーのもと。' },
                { name: '', text: '和菓子の仲間は 炭水化物が多いみたいだ。' },
              ]);
            }
          },
        });
      }
    }

    const startX = cellToWorldX(0), startZ = cellToWorldZ(0);
    const player = window.player;
    if (player) {
      player.position.set(startX, 0, startZ);
      player.rotation.y = 0;
    }
    const fieldPartyModels: any[] = window.fieldPartyModels || [];
    fieldPartyModels.forEach((m, i) => {
      // 2026/12/04 修正(全面点検): 開始セルは北端の行で、北へ並べると2体目以降が壁の外に出ていた。壁の内側で止め、横にずらして重なりも避ける(ステージ12の前例と同じ考え方)。
      m.position.set(startX + (i - 1) * 0.7, 0, Math.max(startZ - 1.3 * (i + 1), startZ - 1.1));
    });

    const usedCells = new Set<string>([...wagashiBlocked, `0,0`, `${stairCell.r},${stairCell.c}`]);
    const chestUsed = new Set<string>([...wagashiBlocked, `0,0`, `${stairCell.r},${stairCell.c}`]);

    // 2026/12/03 追加(df): 迷宮のトレーナーNPC(1階に1人)
    if (typeof spawnStageTrainers === 'function') {
      spawnStageTrainers(2, 1, grid, cols, rows, usedCells);
    }

    spawnBossGate(cellToWorldX(stairCell.c), cellToWorldZ(stairCell.r), {
      kind: 'stairs',
      label: '2かいへ すすみますか？',
      desc:  'わがしのしま 2かいへの かいだんだ',
      nextAction: () => setupStage2Floor2(),
    });

    let chestSpawned = 0, chestGuard = 0;
    while (chestSpawned < 2 && chestGuard < 500) {
      chestGuard++;
      const spot = ledger.pick('chest', { bandMin: 0.25, minOffPath: 1, minSeparation: 2, minDistFromStart: 3 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      chestUsed.add(`${r},${c}`);
      usedCells.add(`${r},${c}`);
      spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage2-f1-chest-${r}-${c}`);
      chestSpawned++;
    }

    {
      let corridorGuard = 0;
      while (corridorGuard < 500) {
        corridorGuard++;
        const spot = ledger.pick('corridor', { bandMin: 0.2, bandMax: 0.85, minSeparation: 2 });
        if (!spot) break;
        const r = spot.r, c = spot.c;
        chestUsed.add(`${r},${c}`);
        usedCells.add(`${r},${c}`);
        spawnCorridorEntrance(cellToWorldX(c), cellToWorldZ(r), 2);
        break;
      }

    // 2026/11/09 追加: 迷宮内モンスター会話イベント
    if (typeof spawnStageMonsterDialogues === 'function') {
      spawnStageMonsterDialogues(2, grid, cols, rows, usedCells);
    }

    let spawned = 0, guard = 0;
    while (spawned < 8 && guard < 500) {
      guard++;
      const spot = ledger.pick('enemy', { minSeparation: 2, minDistFromStart: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      usedCells.add(`${r},${c}`);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [6, 7, 8]);
      spawned++;
    }
    }


    scatterMazeDecorations(grid, cols, rows,
      () => Math.random() < 0.5
        ? ((typeof window.buildPineTreeProp === 'function') ? window.buildPineTreeProp(0x3a6a2e, 0x4a3624) : new THREE.Group())
        : ((typeof window.buildLeafyTreeProp === 'function') ? window.buildLeafyTreeProp(0x4a8a3a, 0x5a4028) : new THREE.Group()),
      // 2026/12/04 修正(全面点検): 歩けない密閉セルにも置かれて無駄になっていたため、
      // ステージ1(cakeBlocked)と同じく歩行不可セルを除外する。
      { density: 0.34, excludeCells: [{ r: 0, c: 0 }, ...wagashiPondCells(cols, rows),
        ...[...wagashiBlocked].map(k => { const [r, c] = k.split(',').map(Number); return { r: r!, c: c! }; })] });

    const scene = window.scene;
    {
      let treePlaced = 0, treeGuard = 0;
      while (treePlaced < 12 && treeGuard < 300) {
        treeGuard++;
        const r = Math.floor(Math.random() * rows);
        const c = Math.floor(Math.random() * cols);
        if (wagashiIsPondCell(r, c, cols, rows)) continue;
        // 2026/12/04 修正(全面点検): 歩けない密閉セルにも置かれて無駄になっていた(ステージ1の松明は cakeBlocked を除外済み)
        if (wagashiBlocked.has(`${r},${c}`)) continue;
        if (!ledger.walkable(r, c) || ledger.isClaimed(r, c)) continue;
        if (typeof window.makeTree === 'function') {
          const tree = window.makeTree(
            cellToWorldX(c) + decorJitterAxis(grid, r, c, 'x', 1.5, 1.05),
            cellToWorldZ(r) + decorJitterAxis(grid, r, c, 'z', 1.5, 1.05)
          );
          if (scene) scene.add(tree);
          stageDecorations.push(tree);
        }
        ledger.claim(r, c, 'decor');
        treePlaced++;
      }
    }

    {
      let torchPlaced = 0, torchGuard = 0;
      while (torchPlaced < 9 && torchGuard < 300) {
        torchGuard++;
        const r = Math.floor(Math.random() * rows);
        const c = Math.floor(Math.random() * cols);
        if (wagashiIsPondCell(r, c, cols, rows)) continue;
        // 2026/12/04 修正(全面点検): 歩けない密閉セルにも置かれて無駄になっていた(ステージ1の松明は cakeBlocked を除外済み)
        if (wagashiBlocked.has(`${r},${c}`)) continue;
        if (!ledger.walkable(r, c) || ledger.isClaimed(r, c)) continue;
        spawnTorch(
          cellToWorldX(c) + decorJitterAxis(grid, r, c, 'x', 1.6, 0.2),
          cellToWorldZ(r) + decorJitterAxis(grid, r, c, 'z', 1.6, 0.2)
        );
        ledger.claim(r, c, 'decor');
        torchPlaced++;
      }
    }




    if (typeof window.showDialogueOnce === 'function') {
      window.showDialogueOnce('stage2-f1-watergate-hint', [
        { name: '', text: '池のほとりに 水門のレバーがある。水を抜くと 池底を歩けるようだ。' },
        { name: '', text: '水を戻せば 橋が使える。どちらでも 水門へは戻れるよ。' },
      ]);
    }
  });

  if (typeof window.showDialogueOnce === 'function' && typeof window.STORY !== 'undefined' && window.STORY.stage2FloorOneMood) {
    if (typeof window.scopedStoryTimeout === 'function') {
      window.scopedStoryTimeout(() => window.showDialogueOnce('seenStage2FloorOneMood', window.STORY.stage2FloorOneMood), 400);
    }
  }
}
window.setupStage2Floor1 = setupStage2Floor1;

/**
 * ステージ2・2階の固定宝箱の置きセルを選ぶ (2026/12/04 判断バッチ)。
 * 固定宝箱はボス部屋の中に置かない。庭園レイアウトではボスは奥の茶室(3x3)に
 * おり、単純な「2番目に遠いセル」は同じ茶室内の隣セルになって、宝箱がボス部屋の
 * 中に入ってしまっていた。ステージ1がドアセルを避けたのと同じ方針で、
 * ボス部屋(ボスセルのある3x3茶室)のセルと歩けないセルを除いた中で一番遠い
 * セルを使う。BFS距離で選ぶので到達可能性は保たれる。庭園が作れない小さい
 * グリッドでは従来の選び方(2番目に遠いセル)に戻す。
 */
function pickStage2FixedChestCell(
  grid: MazeCell[][], cols: number, rows: number,
  bossCell: { r: number; c: number }, wagashiBlocked: Set<string>,
): { r: number; c: number; d: number } {
  const fallback = findSecondFarthestCell(grid, cols, rows, bossCell.r, bossCell.c);
  if (cols < 7 || rows < 7) return fallback;
  const roomOrigins = [
    { r: 0, c: 0 }, { r: 0, c: cols - 3 },
    { r: rows - 3, c: cols - 3 }, { r: rows - 3, c: 0 },
  ];
  const bossRoom = roomOrigins.find(o =>
    bossCell.r >= o.r && bossCell.r < o.r + 3 && bossCell.c >= o.c && bossCell.c < o.c + 3);
  if (!bossRoom) return fallback;
  const distForChest = bfsDistances(grid, cols, rows, 0, 0);
  let best = { r: 0, c: 0, d: -1 };
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (r >= bossRoom.r && r < bossRoom.r + 3 && c >= bossRoom.c && c < bossRoom.c + 3) continue;
      if (wagashiBlocked.has(`${r},${c}`)) continue;
      if (r === 0 && c === 0) continue;
      if (distForChest[r]![c]! > best.d) best = { r, c, d: distForChest[r]![c]! };
    }
  }
  return best.d >= 0 ? best : fallback;
}

/** ステージ2・2階 */
function setupStage2Floor2(): void {
  currentStageNo = 2;
  currentMapMode = 'stage';
  stage2Floor = 2;

  const bgmPaths = window.BGM_PATHS || {};
  if (typeof window.playBgm === 'function') window.playBgm(bgmPaths.stage2);
  withSeededRandom(STAGE2_F2_SEED, () => {
    clearStageObjects();
    applyStageMazeSize(2);

    const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
    const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
    const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
    const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;

    // 2026/12/02 変更: 1かいと同じく、グリッド生成と resetExploration() を
    // setupMazeFloor() の前に回した(理由は1かいと同じ)。
    // 2026/12/09 変更(迷宮再設計 Phase 2・2階改変): 橋の行が2回目以降の
    // 入場で1行ずれる (改変1)。池底の近道はボス側のスイッチで開く (改変2)。
    const stage2Flags = (window as any).storyFlags || ((window as any).storyFlags = {});
    const bridgeShifted = !!stage2Flags.stage2F2DoorShifted;
    const bridgeShift = bridgeShifted ? 1 : 0;
    const grid     = generateWagashiMaze(cols, rows, { bridgeShift, openPond: true });
    const bossCell = findFarthestCell(grid, cols, rows);
    const wagashiBlocked = wagashiUnwalkableKeys(grid, cols, rows);
    const pond = wagashiPondRect(cols, rows);
    const bridgeR = wagashiBridgeR(cols, rows, bridgeShift);
    const healCell = { r: rows - 2, c: 1 };
    // 台帳用グリッドは池の周囲を閉じた状態にする (近道が開く前の距離で配置する)
    const ledgerGrid = cloneMazeGrid(grid);
    for (const edge of wagashiPondPerimeterEdges(cols, rows, bridgeShift)) {
      setMazeEdge(ledgerGrid, edge.r, edge.c, edge.dir, false);
    }
    const deepCell = pickStage2FixedChestCell(ledgerGrid, cols, rows, bossCell, wagashiBlocked);
    const ledgerBlocked = new Set<string>(wagashiBlocked);
    for (const pc of wagashiPondCells(cols, rows, bridgeShift)) ledgerBlocked.add(`${pc.r},${pc.c}`);
    resetExploration(grid, 'ステージ2 （2かい）', 0, 0, [bossCell, deepCell]);
    const ledger = beginMazePlacement(ledgerGrid, cols, rows, bossCell, ledgerBlocked);
    ledger.claimFixed(deepCell.r, deepCell.c, 'chest-fixed');
    ledger.claimFixed(healCell.r, healCell.c, 'heal');
    if (!bridgeShifted) stage2Flags.stage2F2DoorShifted = true;

    setupMazeFloor();
    setForestAtmosphere();

    wallMat.color.setHex(0x24331a);
    mazeFloorMat.color.setHex(0x121a0d);


    buildMazeWallsFromGrid(grid, cols, rows);

    // 改変2: 池底の近道。池の周囲を取り外し壁で塞ぎ、ボス側のスイッチで開く
    for (const edge of wagashiPondPerimeterEdges(cols, rows, bridgeShift)) {
      const handle = addStage2EdgeSegment(edge);
      registerSwitchGate(handle, 'stage2-f2-shortcut', 1);
    }
    {
      const spot = ledger.pick('gimmick', { bandMin: 0.7, minSeparation: 1 });
      if (spot) spawnSwitchButton(cellToWorldX(spot.c), cellToWorldZ(spot.r), 'stage2-f2-shortcut', 'stage2-f2-shortcut-switch', 0x4a9ac9);
    }

    // 改変3: ボス前の静かな間 (西の庭の回復スポット)
    spawnHealSpot(cellToWorldX(healCell.c), cellToWorldZ(healCell.r));

    // 2026/12/03 追加: 池と橋の下に水面を出す
    spawnWagashiPondWater(cols, rows, bridgeShift);

    // 濡れた床: 橋の行は滑る (水位の応用。ダメージなし)
    addJellyRect(
      (cellToWorldX(pond.c0) + cellToWorldX(pond.c0 + pond.w - 1)) / 2,
      cellToWorldZ(bridgeR),
      pond.w * cellConst, cellConst, 'wet',
    );

    // 2026/12/11 削除(ユーザー決定): ずれの気づき会話は伏線系として外した。ずれ自体は残る。

    // 隠し(深): 竹の影が示す場所の落とし穴 → 小部屋 → 炭水化物の栄養の扉 → 竹の行灯
    {
      const bambooSpot = ledger.pick('secret', { hidden: true, preferDeadEnd: true, bandMin: 0.3, minSeparation: 2 });
      if (bambooSpot) {
        const bx = cellToWorldX(bambooSpot.c);
        const bz = cellToWorldZ(bambooSpot.r);
        const landingX = bx;
        const landingZ = cellToWorldZ(rows);
        const innerZ = cellToWorldZ(rows + 1);
        buildMazeOutsideRoom(landingX, landingZ, 'S');
        buildMazeOutsideRoom(landingX, innerZ, 'N');
        spawnReturnLadder(landingX - 1.2, landingZ, bx, bz);
        spawnNutritionDoor(landingX, landingZ + cellConst / 2, cellConst, wallThick, 'carb', 'stage2-f2-nutrition-door', {
          onOpen: () => {
            const flags = (window as any).storyFlags || {};
            if (!flags.stage2F2BambooLantern) {
              flags.stage2F2BambooLantern = true;
              if (typeof window.grantDecorationItem === 'function') window.grantDecorationItem('bamboolantern', 1);
              if (typeof window.showDialogueOnce === 'function') {
                window.showDialogueOnce('stage2-f2-bamboo-memo', [
                  { name: '', text: '竹の行灯を見つけた！ 島に飾れる家具だ。' },
                  { name: '', text: '栄養メモ： 竹は食物繊維が豊富。おなかの調子を整えてくれる。' },
                  {
                    choiceTitle: '竹の影のメモ',
                    choice: [
                      { label: '大切に持ち帰ろう', tone: 'serious', lines: [{ name: '', text: '竹の行灯を 大切にしまった。' }] },
                      { label: '島に飾ろう', tone: 'normal', lines: [{ name: '', text: '島に飾るのが楽しみだ。' }] },
                      { label: '夜に光らせて驚かそう', tone: 'funny', lines: [{ name: '', text: 'タケオを驚かせる計画が ひそかに始まった。' }] },
                    ],
                  },
                ]);
              }
            }
          },
        });
        const lanternProp = buildBambooLanternProp();
        lanternProp.position.set(landingX, 0, innerZ);
        if (window.scene) window.scene.add(lanternProp);
        stageDecorations.push(lanternProp);
        spawnHiddenPitfall(bx, bz, landingX, landingZ, 'stage2-f2-bamboo-pitfall', { armed: false });
        spawnCrackedSecret(bx, bz, {
          id: 'stage2-f2-bamboo-shadow',
          kind: 'bamboo',
          soundText: '……竹が サワサワと鳴っている',
          nearText: '竹の影を調べる',
          onOpen: () => {
            armHiddenPitfall('stage2-f2-bamboo-pitfall');
            if (typeof window.showToast === 'function') window.showToast('弱い地面。乗ると落ちる');
          },
        });
        // 既に調べ済みの再訪では、最初から落ちられる状態にする
        if (stage2Flags['stage2-f2-bamboo-shadow']) armHiddenPitfall('stage2-f2-bamboo-pitfall');
      }
    }


    const startX = cellToWorldX(0), startZ = cellToWorldZ(0);
    const player = window.player;
    if (player) {
      player.position.set(startX, 0, startZ);
      player.rotation.y = 0;
    }
    const fieldPartyModels: any[] = window.fieldPartyModels || [];
    fieldPartyModels.forEach((m, i) => {
      // 2026/12/04 修正(全面点検): 開始セルは北端の行で、北へ並べると2体目以降が壁の外に出ていた。壁の内側で止め、横にずらして重なりも避ける(ステージ12の前例と同じ考え方)。
      m.position.set(startX + (i - 1) * 0.7, 0, Math.max(startZ - 1.3 * (i + 1), startZ - 1.1));
    });

    const usedCells = new Set<string>([...wagashiBlocked, `0,0`, `${bossCell.r},${bossCell.c}`, `${deepCell.r},${deepCell.c}`]);
    const chestUsed = new Set<string>([...wagashiBlocked, `0,0`, `${bossCell.r},${bossCell.c}`, `${deepCell.r},${deepCell.c}`]);

    // 2026/11/25 追加: 2階の「もち兵隊」は説明文だけで終わっていたため、
    // 入口から少し進んだ通路に実際のイベント敵として配置する。
    // 2026/12/07 変更(ユーザー指示): 通路に置いて接触待ちにする形をやめ、
    // 2階に入った直後に3体が突進してくる強制戦闘イベントにした。
    // 入口の茶室(3x3)に3体を並べ、会話のあと突進させる(startStage2MochiChargeEvent)。
    // 勝つまで再発生し(逃走・全滅ではフラグが立たない)、ボスの間も通れない。
    const storyFlags = window.storyFlags || {};
    stage2MochiGuards = [];
    if (!storyFlags.defeatedStage2MochiGuard) {
      const guardCells = [{ r: 1, c: 2 }, { r: 2, c: 2 }, { r: 2, c: 1 }];
      guardCells.forEach((cell) => {
        const key = `${cell.r},${cell.c}`;
        if (usedCells.has(key)) return;
        usedCells.add(key);
        ledger.claimFixed(cell.r, cell.c, 'guard-event');
        const gx = cellToWorldX(cell.c), gz = cellToWorldZ(cell.r);
        const guard = spawnEnemy(gx, gz, [6], {
          standGuard: true,
          displayName: 'もち兵隊',
          eventGroupSize: 3,
          eventStoryKey: 'defeatedStage2MochiGuard',
          fleeableEvent: false, // 2026/12/08 変更: イベント戦も逃走不可
          chargeEvent: true,
        });
        if (guard) {
          // 入口(プレイヤーの開始位置)のほうを向かせる
          guard.mesh.rotation.y = Math.atan2(startX - gx, startZ - gz);
          stage2MochiGuards.push(guard);
        }
      });
      // 突進イベントの最中に通常敵が入口の茶室へ湧いて競合しないよう、茶室全体を配置除外にする
      ['0,1', '0,2', '1,0', '1,1', '2,0'].forEach((key) => { usedCells.add(key); const [rr, cc] = key.split(',').map(Number); ledger.blockCell(rr!, cc!, 'reserved'); });
    }


    // 2026/12/03 追加(df): 迷宮のトレーナーNPC(2階に1人)
    if (typeof spawnStageTrainers === 'function') {
      spawnStageTrainers(2, 2, grid, cols, rows, usedCells);
    }

    spawnBossGate(cellToWorldX(bossCell.c), cellToWorldZ(bossCell.r));
    spawnChest(cellToWorldX(deepCell.c), cellToWorldZ(deepCell.r), false, 'stage2-f2-fixed-chest');


    {
      let chestGuard = 0;
      while (chestGuard < 500) {
        chestGuard++;
        const spot = ledger.pick('chest', { bandMin: 0.25, minOffPath: 1, minSeparation: 2, minDistFromStart: 3 });
        if (!spot) break;
        const r = spot.r, c = spot.c;
        chestUsed.add(`${r},${c}`);
        usedCells.add(`${r},${c}`);
        spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage2-f2-chest-${r}-${c}`);
        break;
      }

    let spawned = 0, guard = 0;
    while (spawned < 10 && guard < 500) {
      guard++;
      const spot = ledger.pick('enemy', { minSeparation: 2, minDistFromStart: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      usedCells.add(`${r},${c}`);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [6, 7, 8]);
      spawned++;
    }
    }


    scatterMazeDecorations(grid, cols, rows,
      () => Math.random() < 0.7
        ? ((typeof window.buildPineTreeProp === 'function') ? window.buildPineTreeProp(0x28481f, 0x3a2a1c) : new THREE.Group())
        : ((typeof window.buildLeafyTreeProp === 'function') ? window.buildLeafyTreeProp(0x38621f, 0x4a3624) : new THREE.Group()),
      { density: 0.4, excludeCells: [{ r: 0, c: 0 }, { r: bossCell.r, c: bossCell.c }, ...wagashiPondCells(cols, rows, bridgeShift)] });

    const scene = window.scene;
    {
      let treePlaced = 0, treeGuard = 0;
      while (treePlaced < 12 && treeGuard < 300) {
        treeGuard++;
        const r = Math.floor(Math.random() * rows);
        const c = Math.floor(Math.random() * cols);
        if (wagashiIsPondCell(r, c, cols, rows, bridgeShift)) continue;
        // 2026/12/04 修正(全面点検): 歩けない密閉セルにも置かれて無駄になっていた(ステージ1の松明は cakeBlocked を除外済み)
        if (wagashiBlocked.has(`${r},${c}`)) continue;
        if (!ledger.walkable(r, c) || ledger.isClaimed(r, c)) continue;
        if (typeof window.makeTree === 'function') {
          const tree = window.makeTree(
            cellToWorldX(c) + decorJitterAxis(grid, r, c, 'x', 1.5, 1.05),
            cellToWorldZ(r) + decorJitterAxis(grid, r, c, 'z', 1.5, 1.05)
          );
          if (scene) scene.add(tree);
          stageDecorations.push(tree);
        }
        ledger.claim(r, c, 'decor');
        treePlaced++;
      }
    }

    {
      let torchPlaced = 0, torchGuard = 0;
      while (torchPlaced < 9 && torchGuard < 300) {
        torchGuard++;
        const r = Math.floor(Math.random() * rows);
        const c = Math.floor(Math.random() * cols);
        if (wagashiIsPondCell(r, c, cols, rows, bridgeShift)) continue;
        // 2026/12/04 修正(全面点検): 歩けない密閉セルにも置かれて無駄になっていた(ステージ1の松明は cakeBlocked を除外済み)
        if (wagashiBlocked.has(`${r},${c}`)) continue;
        if (!ledger.walkable(r, c) || ledger.isClaimed(r, c)) continue;
        spawnTorch(
          cellToWorldX(c) + decorJitterAxis(grid, r, c, 'x', 1.6, 0.2),
          cellToWorldZ(r) + decorJitterAxis(grid, r, c, 'z', 1.6, 0.2)
        );
        ledger.claim(r, c, 'decor');
        torchPlaced++;
      }
    }
  });

  // 2026/12/07 変更(ユーザー指示): 2階に入った直後の会話だけだった一幕を、
  // もち兵隊が突進してくる強制戦闘イベントにした。勝つまでは入るたびに起きる。
  if (typeof window.scopedStoryTimeout === 'function') {
    window.scopedStoryTimeout(() => startStage2MochiChargeEvent(), 400);
  }
}
window.setupStage2Floor2 = setupStage2Floor2;

/**
 * 2026/12/07 追加: ステージ2・2階のもち兵隊突進イベント。
 * 入口の茶室に並んだ3体が、会話のあとプレイヤーへ突進して強制戦闘になる。
 * 突進中はプレイヤーの移動だけを止める(fieldEventLock)。戦闘が始まれば解除される。
 * 逃走したら兵隊はその場に残り(接触で再戦)、2階へ入り直すと再び突進する。
 * 勝利(捕獲で制した場合を含む)で defeatedStage2MochiGuard が立ち、二度と起きない。
 */
function startStage2MochiChargeEvent(): void {
  const flags = window.storyFlags || {};
  if (flags.defeatedStage2MochiGuard) return;
  if (currentStageNo !== 2 || currentMapMode !== 'stage' || stage2Floor !== 2) return;
  const guards = stage2MochiGuards.filter((g) => g && g.alive);
  if (!guards.length) return;
  (window as any).fieldEventLock = true;
  const beginCharge = () => {
    const now = performance.now();
    guards.forEach((g) => {
      g.chargeToPlayer = true;
      g.chargeStartedAt = now;
    });
  };
  if (typeof window.showDialogue === 'function' && typeof window.STORY !== 'undefined' && window.STORY.stage2FloorTwoMood) {
    window.showDialogue(window.STORY.stage2FloorTwoMood, beginCharge);
  } else {
    beginCharge();
  }
}
window.startStage2MochiChargeEvent = startStage2MochiChargeEvent;

/**
 * 2026/12/07 追加: もち兵隊に勝つまで、ボスの間へ通れない(ゲート判定から呼ばれる)。
 * warehouse102GateBlocked と同じ扱いで、理由の会話を出して true を返す。
 * 突進イベントを逃げて通り過ぎても、ボスの間には入れないための進行条件。
 */
function stage2MochiGateBlocked(): boolean {
  if (currentStageNo !== 2 || currentMapMode !== 'stage' || stage2Floor !== 2) return false;
  const flags = window.storyFlags || {};
  if (flags.defeatedStage2MochiGuard) return false;
  if (typeof window.showDialogue === 'function') {
    window.showDialogue([
      'ボスの間への扉の前に、もち兵隊の札が かかっている。',
      { name: 'もち兵隊', text: '将軍のお許しなくば、この先は通行禁止であーる！' },
      { name: 'あなた', text: 'もち兵隊を たおさないと 通れないみたいだ。入口のほうで 待っているはず……！' },
    ]);
  }
  return true;
}
window.stage2MochiGateBlocked = stage2MochiGateBlocked;
