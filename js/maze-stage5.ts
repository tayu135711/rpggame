/* =========================================================
   maze-stage5.js — ステージ5: 海の精霊の修行の場
   (旧 maze.js を分割 / 2026/08/03 リファクタ)
   依存: maze-render.js, maze-generate.js
========================================================= */

/* ---------------------------------------------------------
   ステージ5: 海の精霊の修行の場 (2026/07/28 追加)
--------------------------------------------------------- */
const STAGE5_VILLAGE_SEED: number = 570400;
const STAGE5_F1_SEED: number = 570401;
const STAGE5_F2_SEED: number = 570402;
let   stage5Floor: number     = 1;

// 2026/12/07 変更(ステージ5の敵刷新): 旧出現は水しぶきの分身(16)1種だけだったため、
// 海と精霊の修行の場に合う既存種族を加えた。水しぶきの分身は目玉として重み3倍
// (出現率37.5%)、ほかは各12.5%。平均は HP79.4/攻撃14.75 で旧(80/15)とほぼ同じ帯。
// 種族の中身は STAGE_MOB_TYPE_IDX[5] とそろえる(増援・トレーナー・隠し部屋の守りも同じ顔ぶれ)。
const STAGE5_ENEMY_POOL: number[] = [16, 16, 16, 12, 14, 18, 22, 10];

/* ---------------------------------------------------------
   光を運ぶギミック (2026/12/09 追加・迷宮再設計 Phase 3)
   台座の光を持つと光の橋と光の壁が現れ、敵の感知範囲が少し広がる。
   光は台座に戻すか、階を出ると台座へ戻る(詰み防止)。
   旧「光2つ→金箱」のスイッチは廃止した(旧セーブの押下記録は無害に残る)。
--------------------------------------------------------- */

/* 2026/12/10 修正(実機指摘「2階がほぼ真っ暗で迷宮が見えない」):
   旧2階は霧 near4/far14 で、迷宮カメラ距離(約11.4)でも主人公が74%霧に沈み、
   夜(時間帯で far×0.8・near×0.7)では far11.2 となり主人公が霧の先に消えていた。
   足元と壁の形が読める水準まで緩め、暗さは霧色・背景・壁床色と光の目印で残す。
   1階(near7/far24・hemi0.78・sun0.46)より色は暗く、夜でも主人公の霧率は約26%。 */
const STAGE5_F2_FOG_NEAR: number = 10;
const STAGE5_F2_FOG_FAR: number = 30;
const STAGE5_F2_HEMI: number = 0.82;
const STAGE5_F2_SUN: number = 0.48;
/** ボス前の暗転中だけ使う霧の遠端 (真っ暗にはせず、形がかすかに読める水準) */
const STAGE5_F2_BLACKOUT_FOG_FAR: number = 16;

/** 霧の割合 (0=霧なし、1=霧色そのもの) (純粋関数) */
function stage5FogFactorAt(distance: number, near: number, far: number): number {
  if (far <= near) return distance >= far ? 1 : 0;
  const t = (distance - near) / (far - near);
  return t < 0 ? 0 : t > 1 ? 1 : t;
}
if (typeof window !== 'undefined') (window as any).stage5FogFactorAt = stage5FogFactorAt;

/** 光を持つと敵の感知範囲が広がる倍率 (純粋関数) */
function spiritLightVisionMult(carried: boolean): number {
  return carried ? 1.25 : 1;
}
if (typeof window !== 'undefined') (window as any).spiritLightVisionMult = spiritLightVisionMult;

/** 光の橋の門が開くか (光を持っている間だけ開く) (純粋関数) */
function spiritGateOpenFor(carried: boolean): boolean {
  return carried;
}
if (typeof window !== 'undefined') (window as any).spiritGateOpenFor = spiritGateOpenFor;

/** グリッドを左右反転する (2階改変。東と西の壁を入れ替える) (純粋関数) */
function mirrorMazeGridHorizontally(grid: MazeCell[][], cols: number, rows: number): MazeCell[][] {
  const mirrored: MazeCell[][] = [];
  for (let r = 0; r < rows; r++) {
    const row: MazeCell[] = [];
    for (let c = 0; c < cols; c++) {
      const src = grid[r]![cols - 1 - c]!;
      row.push({
        ...src,
        walls: { N: src.walls.N, S: src.walls.S, E: src.walls.W, W: src.walls.E },
      });
    }
    mirrored.push(row);
  }
  return mirrored;
}
if (typeof window !== 'undefined') (window as any).mirrorMazeGridHorizontally = mirrorMazeGridHorizontally;

interface SpiritLightGate {
  handle: any;
  open: boolean;
  bridgeMesh: any;
  bridgeX: number;
  bridgeZ: number;
  bridgeAlongX: boolean;
}
interface SpiritLightWall {
  mesh: any;
  collider: { minX: number; maxX: number; minZ: number; maxZ: number };
  solid: boolean;
}
let spiritLightCarried = false;
let spiritPedestal: { x: number; z: number; mesh: any; orb: any; light: any } | null = null;
let spiritCarriedMesh: any = null;
let spiritLightGates: SpiritLightGate[] = [];
let spiritLightWalls: SpiritLightWall[] = [];
let spiritInscription: { x: number; z: number; lines: any; gateHandle: any; opened: boolean } | null = null;
let spiritStatue: { x: number; z: number; mesh: any; orb: any } | null = null;
let spiritHealLight: any = null;
let spiritBossBlackout: { bossX: number; bossZ: number; done: boolean; active: boolean; t: number } | null = null;
let spiritInteractUntil = 0;
// 2026/12/16 修正(モーション点検ループ14): 暗転の霧・回復泉ライトと石像の
// 発光が二値で跳んでいた。判定・暗転の長さは即時確定のまま、表示だけ
// 目標値へ短く寄せる。目標が null の間は触らない(天気の霧上書きと競合しない)。
let spiritFogFarTarget: number | null = null;
let spiritHealLightTarget: number | null = null;
let spiritStatueGlowTarget: number | null = null;
let spiritLightPhaseSec = 0; // 光の位相(dt積算。会話・メニュー復帰時に跳ばない)
let spiritHintUntil = 0;

/** 光の状態を片付ける (階の開始とステージ離脱で呼ぶ。光は台座へ戻る) */
function resetStage5SpiritLight(): void {
  spiritLightCarried = false;
  spiritPedestal = null;
  spiritCarriedMesh = null;
  spiritLightGates = [];
  spiritLightWalls = [];
  spiritInscription = null;
  spiritStatue = null;
  spiritHealLight = null;
  spiritBossBlackout = null;
  spiritFogFarTarget = null;
  spiritHealLightTarget = null;
  spiritStatueGlowTarget = null;
  spiritInteractUntil = 0;
  spiritHintUntil = 0;
}

/**
 * 見た目フェードを目標へ寄せる (2026/12/16 モーション点検ループ11)。
 * 判定(当たり判定・橋の高さ)は呼び出し側で即時確定し、表示だけを
 * 約0.45秒で寄せる。userData.fade01 / fadeTarget01 を使う。
 */
function spiritFadeStep(obj: any, dt: number): number {
  if (!obj) return 0;
  obj.userData = obj.userData || {};
  if (typeof obj.userData.fade01 !== 'number') {
    obj.userData.fade01 = obj.visible ? 1 : 0;
  }
  const target = typeof obj.userData.fadeTarget01 === 'number'
    ? obj.userData.fadeTarget01 : obj.userData.fade01;
  const step = Math.max(0, dt) / 0.45;
  const cur = obj.userData.fade01;
  obj.userData.fade01 = target > cur ? Math.min(target, cur + step) : Math.max(target, cur - step);
  obj.visible = obj.userData.fade01 > 0;
  // loop40: 戻り値(大きさ・濃さ・光量に使う)へ包絡を掛け、線形の
  // 両端速度跳びを消す(0.45秒・終端・判定は不変。保持値は線形のまま)
  const f = obj.userData.fade01;
  return f * f * (3 - 2 * f);
}
function spiritSetFadeTarget(obj: any, target: number): void {
  if (!obj) return;
  obj.userData = obj.userData || {};
  if (typeof obj.userData.fade01 !== 'number') obj.userData.fade01 = obj.visible ? 1 : 0;
  obj.userData.fadeTarget01 = target;
  if (target > 0) obj.visible = true;
}

/** 光の橋の門を開閉する (開くと橋が見え、当たり判定が消える) */
function setSpiritGateOpen(gate: SpiritLightGate, open: boolean): void {
  if (gate.open === open) return;
  gate.open = open;
  if (open) {
    mazeWallColliders = mazeWallColliders.filter(c => c !== gate.handle.collider);
    spiritSetFadeTarget(gate.handle.mesh, 0);
    spiritSetFadeTarget(gate.bridgeMesh, 1);
  } else {
    if (!mazeWallColliders.includes(gate.handle.collider)) mazeWallColliders.push(gate.handle.collider);
    spiritSetFadeTarget(gate.handle.mesh, 1);
    spiritSetFadeTarget(gate.bridgeMesh, 0);
  }
}

/** 光の橋の床面高さ(板の天面0.41)。開いている橋の上だけ。共通地面高さ判定用。 */
function stage5BridgeHeightAt(x: number, z: number): number {
  if (typeof currentStageNo !== 'undefined' && currentStageNo !== 5) return 0;
  if (typeof isCurrentVillage !== 'undefined' && isCurrentVillage) return 0;
  for (const gate of spiritLightGates) {
    if (!gate.open) continue;
    // 板3枚: 並び方向へ±1.8、直角方向へ±1.7(buildSpiritBridgeMesh の寸法)
    const along = gate.bridgeAlongX ? Math.abs(x - gate.bridgeX) : Math.abs(z - gate.bridgeZ);
    const across = gate.bridgeAlongX ? Math.abs(z - gate.bridgeZ) : Math.abs(x - gate.bridgeX);
    if (along <= 1.8 && across <= 1.7) return 0.41;
  }
  return 0;
}
if (typeof window !== 'undefined') (window as any).stage5BridgeHeightAt = stage5BridgeHeightAt;

/** 光の壁の表示と当たり判定を切り替える (光を持つと現れる) */
function setSpiritLightWallSolid(wall: SpiritLightWall, solid: boolean): void {
  if (wall.solid === solid) return;
  wall.solid = solid;
  spiritSetFadeTarget(wall.mesh, solid ? 1 : 0);
  if (solid) {
    if (!mazeWallColliders.includes(wall.collider)) mazeWallColliders.push(wall.collider);
  } else {
    mazeWallColliders = mazeWallColliders.filter(c => c !== wall.collider);
  }
}

/** 持っている光の状態を見た目と判定へ反映する */
function applySpiritLightState(): void {
  const open = spiritGateOpenFor(spiritLightCarried);
  for (const gate of spiritLightGates) setSpiritGateOpen(gate, open);
  for (const wall of spiritLightWalls) setSpiritLightWallSolid(wall, spiritLightCarried);
  if (spiritPedestal) {
    spiritSetFadeTarget(spiritPedestal.orb, spiritLightCarried ? 0 : 1);
    if (spiritPedestal.light) {
      // 光量は目標へ補間する(updateStage5SpiritLight)。夜間ブーストの
      // 基準は目標値へ合わせる(再適用で明るさが戻らない/消えない)。
      const targetIntensity = spiritLightCarried ? 0.15 : 1.1;
      spiritPedestal.light.userData._spiritTargetIntensity = targetIntensity;
      spiritPedestal.light.userData._weatherBaseIntensity = targetIntensity;
    }
  }
  spiritSetFadeTarget(spiritCarriedMesh, spiritLightCarried ? 1 : 0);
}

/** 光の橋の板 (光っている間だけ見える橋) を作る */
function buildSpiritBridgeMesh(cx: number, cz: number, alongX: boolean): any {
  const group = new THREE.Group();
  const plankMat = new THREE.MeshStandardMaterial({
    color: 0x9fe8ff, emissive: 0x4ac8e8, emissiveIntensity: 0.7,
    transparent: true, opacity: 0.85, flatShading: true, roughness: 0.4,
  });
  for (let i = -1; i <= 1; i++) {
    const plank = new THREE.Mesh(
      alongX ? new THREE.BoxGeometry(1.1, 0.12, 3.4) : new THREE.BoxGeometry(3.4, 0.12, 1.1),
      plankMat,
    );
    plank.position.set(alongX ? i * 1.25 : 0, 0.35, alongX ? 0 : i * 1.25);
    group.add(plank);
  }
  const light = new THREE.PointLight(0x8de8ff, 0.9, 8);
  light.position.y = 1.0;
  group.add(light);
  group.position.set(cx, 0, cz);
  group.visible = false;
  group.userData.fade01 = 0;
  group.userData.fadeTarget01 = 0;
  if (window.scene) window.scene.add(group);
  stageDecorations.push(group);
  return group;
}

/** 取り外し壁を光の橋の門として登録する */
function registerSpiritLightGate(handle: any, bridgeX: number, bridgeZ: number, alongX: boolean): void {
  if (!handle) return;
  const bridgeMesh = buildSpiritBridgeMesh(bridgeX, bridgeZ, alongX);
  spiritLightGates.push({ handle, open: false, bridgeMesh, bridgeX, bridgeZ, bridgeAlongX: alongX });
}

/** 光を持つと現れる壁を置く (門の両脇の飾り壁。本線は塞がない) */
function spawnSpiritLightWall(cx: number, cz: number, width: number, depth: number): void {
  const wallH = typeof window.WALL_HEIGHT === 'number' ? window.WALL_HEIGHT : 2.5;
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(width, wallH, depth),
    new THREE.MeshStandardMaterial({
      color: 0xbfeeff, emissive: 0x5ac8e8, emissiveIntensity: 0.45,
      transparent: true, opacity: 0.8, flatShading: true, roughness: 0.5,
    }),
  );
  mesh.position.set(cx, wallH / 2, cz); // 中心原点の箱なので半分沈まないよう持ち上げる
  mesh.castShadow = true;
  mesh.visible = false;
  mesh.userData.fade01 = 0;
  mesh.userData.fadeTarget01 = 0;
  mesh.userData.baseY = wallH / 2;
  if (window.scene) window.scene.add(mesh);
  stageDecorations.push(mesh);
  spiritLightWalls.push({
    mesh,
    collider: { minX: cx - width / 2, maxX: cx + width / 2, minZ: cz - depth / 2, maxZ: cz + depth / 2 },
    solid: false,
  });
}

/** 光の台座を置く */
function spawnSpiritPedestal(x: number, z: number): void {
  const group = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8fb8c8, flatShading: true, roughness: 0.8 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, 0.25, 8), stoneMat);
  base.position.y = 0.12;
  base.castShadow = true;
  group.add(base);
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 0.8, 8), stoneMat);
  pillar.position.y = 0.6;
  pillar.castShadow = true;
  group.add(pillar);
  const orb = new THREE.Mesh(
    new THREE.SphereGeometry(0.26, 12, 12),
    new THREE.MeshStandardMaterial({ color: 0xd8f6ff, emissive: 0x7ad8f0, emissiveIntensity: 1.2, flatShading: true, roughness: 0.3 }),
  );
  orb.position.y = 1.25;
  group.add(orb);
  const light = new THREE.PointLight(0x8de8ff, 1.25, 10);
  light.position.y = 1.3;
  group.add(light);
  group.position.set(x, 0, z);
  if (window.scene) window.scene.add(group);
  stageDecorations.push(group);
  obstacles.push({ x, z, r: 0.55 });
  spiritPedestal = { x, z, mesh: group, orb, light };

  const carried = new THREE.Group();
  const carriedOrb = new THREE.Mesh(
    new THREE.SphereGeometry(0.2, 12, 12),
    new THREE.MeshStandardMaterial({ color: 0xd8f6ff, emissive: 0x7ad8f0, emissiveIntensity: 1.4, flatShading: true, roughness: 0.3 }),
  );
  carried.add(carriedOrb);
  const carriedLight = new THREE.PointLight(0x8de8ff, 1.3, 11);
  carried.add(carriedLight);
  carried.visible = false;
  if (window.scene) window.scene.add(carried);
  stageDecorations.push(carried);
  spiritCarriedMesh = carried;
}

/** 精霊の石像を置く (光を運ぶと家具「精霊のランプ」が手に入る) */
function spawnSpiritStatue(x: number, z: number): void {
  const group = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x7fa8bc, flatShading: true, roughness: 0.85 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.3, 1.1), stoneMat);
  base.position.y = 0.15;
  base.castShadow = true;
  group.add(base);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.45, 1.1, 8), stoneMat);
  body.position.y = 0.85;
  body.castShadow = true;
  group.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 10), stoneMat);
  head.position.y = 1.65;
  head.castShadow = true;
  group.add(head);
  const orb = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 10, 10),
    new THREE.MeshStandardMaterial({ color: 0xd8f6ff, emissive: 0x7ad8f0, emissiveIntensity: 0.15, flatShading: true, roughness: 0.3 }),
  );
  orb.position.set(0, 1.05, 0.42);
  group.add(orb);
  group.position.set(x, 0, z);
  if (window.scene) window.scene.add(group);
  stageDecorations.push(group);
  obstacles.push({ x, z, r: 0.6 });
  spiritStatue = { x, z, mesh: group, orb };
  const flags = (window as any).storyFlags || {};
  if (flags.stage5F2SpiritLamp && orb.material) {
    orb.material.emissiveIntensity = 1.0; // 再訪復元は即時のまま
    spiritStatueGlowTarget = 1.0;
  }
}

/** 光で浮かぶ文字の石碑を置く (隠しの泉の入口) */
function spawnSpiritInscription(x: number, z: number, gateHandle: any): void {
  const group = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8fb8c8, flatShading: true, roughness: 0.85 });
  const tablet = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.4, 0.25), stoneMat);
  tablet.position.y = 0.7;
  tablet.castShadow = true;
  group.add(tablet);
  const lines = new THREE.Group();
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xbdf2ff });
  for (let i = 0; i < 3; i++) {
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.7 - i * 0.15, 0.07, 0.03), lineMat);
    line.position.set(0, 1.05 - i * 0.3, 0.15);
    lines.add(line);
  }
  lines.visible = false;
  group.add(lines);
  group.position.set(x, 0, z);
  if (window.scene) window.scene.add(group);
  stageDecorations.push(group);
  obstacles.push({ x, z, r: 0.5 });
  const flags = (window as any).storyFlags || {};
  const opened = !!flags.stage5F1SpringOpened;
  spiritInscription = { x, z, lines, gateHandle, opened };
  if (opened && gateHandle) removeRemovableWallSegment(gateHandle, { instant: true });
}

/** 隠しの泉を開く (文字に光を当てたとき) */
function openSpiritSpring(): void {
  if (!spiritInscription || spiritInscription.opened) return;
  spiritInscription.opened = true;
  const flags = (window as any).storyFlags || ((window as any).storyFlags = {});
  flags.stage5F1SpringOpened = true;
  if (spiritInscription.gateHandle) removeRemovableWallSegment(spiritInscription.gateHandle);
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.chocoRumble === 'function') window.SFX.chocoRumble();
  if (typeof window.showDialogueOnce === 'function') {
    window.showDialogueOnce('stage5-f1-spirit-spring', [
      { name: '', text: '光を当てると、壁に文字が浮かんだ。「いずみは ここに」' },
      { name: '', text: '壁が静かに開いて、隠しの泉が現れた！' },
      {
        choiceTitle: '隠しの泉',
        choice: [
          { label: '泉で休んでいこう', tone: 'serious', lines: [{ name: '', text: '泉の水が、疲れを洗い流してくれた。' }] },
          { label: 'きれいな泉だね', tone: 'normal', lines: [{ name: '', text: '水面に、精霊の光がゆらゆら映っている。' }] },
          { label: '泉に飛び込んじゃおう', tone: 'funny', lines: [{ name: '', text: '……冷たすぎて、やめておいた。' }] },
        ],
      },
    ]);
  }
}

/** 石像に光を届ける (家具「精霊のランプ」) */
function offerSpiritLightToStatue(): void {
  const flags = (window as any).storyFlags || ((window as any).storyFlags = {});
  if (flags.stage5F2SpiritLamp) return;
  flags.stage5F2SpiritLamp = true;
  if (spiritStatue && spiritStatue.orb && spiritStatue.orb.material) {
    spiritStatueGlowTarget = 1.2; // 発光だけ短く寄せる(判定・報酬は即時)
  }
  if (typeof window.grantDecorationItem === 'function') window.grantDecorationItem('spiritlamp', 1);
  if (typeof window.showDialogueOnce === 'function') {
    window.showDialogueOnce('stage5-f2-spirit-statue', [
      { name: '', text: '石像のくぼみに光が収まり、精霊のランプが現れた！' },
      { name: '', text: '島に飾れる家具だ。暗い場所でも、ほのかに光る。' },
      {
        choiceTitle: '精霊のランプ',
        choice: [
          { label: '大切に持ち帰ろう', tone: 'serious', lines: [{ name: '', text: '精霊のランプを、大切にしまった。' }] },
          { label: '島に飾ろう', tone: 'normal', lines: [{ name: '', text: '島の夜が、少し明るくなりそうだ。' }] },
          { label: '夜の見回りに使おう', tone: 'funny', lines: [{ name: '', text: 'タケオの寝顔チェックに使えそうだ。' }] },
        ],
      },
    ]);
  }
}

/** ボス門の手前で光が消える演出を始める */
function startSpiritBossBlackout(): void {
  if (!spiritBossBlackout || spiritBossBlackout.done) return;
  spiritBossBlackout.done = true;
  spiritBossBlackout.active = true;
  // 2026/12/11 修正(ストーリー発火監査): 暗転3.2秒は門の確認を急いで押すと
  // 会話が始まる前にアリーナへ入ってしまい、その回の会話が飛んでいた。
  // 暗転を1.6秒に短くし、発火距離も広げて、門に着く前に会話が始まるようにする。
  spiritBossBlackout.t = 1.6;
  spiritLightCarried = false;
  applySpiritLightState();
  spiritFogFarTarget = STAGE5_F2_BLACKOUT_FOG_FAR;
  spiritHealLightTarget = 0;
  if (typeof window.showToast === 'function') window.showToast('光が消えた');
}

/** 2階の泉をもう使って消えたか(泉の追加ライト・暗転会話の出し分け用) */
function stage5HealSpringGone(): boolean {
  return typeof (window as any).isHealSpringUsedThisRun === 'function'
    && (window as any).isHealSpringUsedThisRun();
}

/** 暗転・石像の表示だけを目標へ寄せる(会話中も main.ts から呼べる) */
function updateStage5SpiritLightVisuals(dt: number): void {
  // 2026/12/24 修正(周O): 暗転の霧目標が残ったまま別ステージへ移ると、
  // 次の場面の霧までステージ5の値へ引かれていた。目標を捨てて終わる。
  if ((typeof currentStageNo !== 'undefined' && currentStageNo !== 5)
    || (typeof isCurrentVillage !== 'undefined' && isCurrentVillage)) {
    spiritFogFarTarget = null;
    spiritHealLightTarget = null;
    spiritStatueGlowTarget = null;
    return;
  }
  const step = 1 - Math.exp(-8 * Math.max(0, dt)); // 約0.4秒でほぼ到達
  const scene = window.scene;
  // 2026/12/16 修正(ステージ1〜6点検): 泉を使ったら泉そのものが消えるのに、
  // 2階だけ追加の光が残り続けていた。消えたら光も一緒に落とす。
  if (spiritHealLight && stage5HealSpringGone() && spiritHealLightTarget === null
    && spiritHealLight.intensity > 0.01) {
    spiritHealLightTarget = 0;
  }
  if (spiritFogFarTarget !== null && scene && scene.fog) {
    scene.fog.far += (spiritFogFarTarget - scene.fog.far) * step;
    if (Math.abs(spiritFogFarTarget - scene.fog.far) < 0.05) {
      scene.fog.far = spiritFogFarTarget;
      spiritFogFarTarget = null;
    }
  }
  if (spiritHealLightTarget !== null && spiritHealLight) {
    spiritHealLight.intensity += (spiritHealLightTarget - spiritHealLight.intensity) * step;
    if (Math.abs(spiritHealLightTarget - spiritHealLight.intensity) < 0.01) {
      spiritHealLight.intensity = spiritHealLightTarget;
      spiritHealLightTarget = null;
    }
  }
  if (spiritStatueGlowTarget !== null && spiritStatue && spiritStatue.orb && spiritStatue.orb.material) {
    const mat = spiritStatue.orb.material;
    mat.emissiveIntensity += (spiritStatueGlowTarget - mat.emissiveIntensity) * step;
    if (Math.abs(spiritStatueGlowTarget - mat.emissiveIntensity) < 0.01) {
      mat.emissiveIntensity = spiritStatueGlowTarget;
      spiritStatueGlowTarget = null;
    }
  }
}
if (typeof window !== 'undefined') (window as any).updateStage5SpiritLightVisuals = updateStage5SpiritLightVisuals;

/** 光の毎フレーム更新 (main.ts のフィールド探索分岐から呼ぶ) */
function updateStage5SpiritLight(dt: number): void {
  // 2026/12/25 修正(周U・ギミック持ち越し): 村も currentMapMode='stage' のため、
  // 迷宮を出て村へ入り直すと前回の台座・碑文・暗転が村の座標でも判定され、
  // 村で光を持ち運べたり案内が出たりしていた。光運びは迷宮内だけに効かせる
  // (ステージ14温度帯の村除外と同系統)。
  if (currentStageNo !== 5 || currentMapMode !== 'stage'
    || (typeof isCurrentVillage !== 'undefined' && isCurrentVillage)) {
    if (spiritLightCarried) spiritLightCarried = false;
    return;
  }
  updateStage5SpiritLightVisuals(dt);
  if (!spiritPedestal) return;
  const player = window.player;
  if (!player) return;
  const now = performance.now();
  spiritLightPhaseSec += Math.max(0, dt);
  const phase = spiritLightPhaseSec;
  if (spiritPedestal.orb) {
    spiritPedestal.orb.position.y = 1.25 + Math.sin(phase * 3) * 0.08;
    const orbFade = spiritFadeStep(spiritPedestal.orb, dt);
    spiritPedestal.orb.scale.setScalar(Math.max(0.01, orbFade));
  }
  if (spiritPedestal.light
    && typeof spiritPedestal.light.userData._spiritTargetIntensity === 'number') {
    const target = spiritPedestal.light.userData._spiritTargetIntensity;
    spiritPedestal.light.intensity += (target - spiritPedestal.light.intensity)
      * (1 - Math.exp(-6 * Math.max(0, dt)));
  }
  for (const gate of spiritLightGates) {
    const bridgeFade = spiritFadeStep(gate.bridgeMesh, dt);
    if (gate.bridgeMesh) {
      // loop57: 下限0.05の二値出現を外す(包絡明け以降は従来どおり)
      gate.bridgeMesh.scale.set(1, Math.max(0.001, bridgeFade), 1);
      gate.bridgeMesh.traverse((child: any) => {
        if (child && child.material && typeof child.material.opacity === 'number') {
          child.material.opacity = 0.85 * bridgeFade;
        }
        if (child && child.isPointLight) child.intensity = 0.9 * bridgeFade;
      });
    }
    const wallFade = spiritFadeStep(gate.handle.mesh, dt);
    if (gate.handle.mesh) gate.handle.mesh.scale.y = Math.max(0.001, wallFade); // loop57: 同上
  }
  for (const wall of spiritLightWalls) {
    const wallFade = spiritFadeStep(wall.mesh, dt);
    if (wall.mesh) {
      wall.mesh.scale.y = Math.max(0.001, wallFade); // loop57: 同上
      // 中心原点の箱なので、縮む分だけ下げて地面から生える形にする
      if (typeof wall.mesh.userData.baseY === 'number') {
        wall.mesh.position.y = wall.mesh.userData.baseY * Math.max(0.001, wallFade); // loop57: scaleと同下限
      }
      if (wall.mesh.material) wall.mesh.material.opacity = 0.8 * wallFade;
    }
  }
  if (spiritCarriedMesh) {
    const carriedFade = spiritFadeStep(spiritCarriedMesh, dt);
    spiritCarriedMesh.scale.setScalar(Math.max(0.01, carriedFade));
  }
  if (spiritCarriedMesh && (spiritLightCarried
    || (spiritCarriedMesh.userData && spiritCarriedMesh.userData.fade01 > 0))) {
    spiritCarriedMesh.position.set(
      player.position.x + Math.cos(phase * 2) * 0.7,
      1.5 + Math.sin(phase * 4) * 0.12,
      player.position.z + Math.sin(phase * 2) * 0.7,
    );
  }
  if (spiritInscription) {
    const d = Math.hypot(player.position.x - spiritInscription.x, player.position.z - spiritInscription.z);
    if (spiritInscription.lines) {
      spiritSetFadeTarget(spiritInscription.lines, spiritLightCarried && d < 4.5 ? 1 : 0);
      const linesFade = spiritFadeStep(spiritInscription.lines, dt);
      spiritInscription.lines.scale.setScalar(Math.max(0.01, linesFade));
    }
  }

  // ボス門の手前の暗転演出
  if (spiritBossBlackout) {
    if (!spiritBossBlackout.done) {
      const d = Math.hypot(player.position.x - spiritBossBlackout.bossX, player.position.z - spiritBossBlackout.bossZ);
      if (d < 7) startSpiritBossBlackout();
    } else if (spiritBossBlackout.active) {
      spiritBossBlackout.t -= dt;
      if (spiritBossBlackout.t <= 0) {
        spiritBossBlackout.active = false;
        spiritFogFarTarget = STAGE5_F2_FOG_FAR;
        // 泉を先に使って消えている場合は、光も会話も泉がある前提にしない
        const springGone = stage5HealSpringGone();
        spiritHealLightTarget = springGone ? 0 : 1.2;
        if (typeof window.showDialogueOnce === 'function') {
          window.showDialogueOnce('stage5-f2-blackout', [
            { name: '', text: springGone
              ? '……暗闇が晴れて、門の姿が静かに戻ってきた。'
              : '……回復の泉の光だけが、静かに戻ってきた。' },
            {
              choiceTitle: '暗闇のあとで',
              choice: [
                {
                  label: springGone ? '少し休んでから進もう' : '泉で休んでから進もう',
                  tone: 'serious',
                  lines: [{ name: '', text: springGone
                    ? '深呼吸をして、門へ向き直った。'
                    : '泉の光が、進む勇気をくれた。' }],
                },
                { label: 'びっくりしたね', tone: 'normal', lines: [{ name: '', text: '心臓がまだどきどきしている。' }] },
                { label: '暗闇の女王みたいだった', tone: 'funny', lines: [{ name: '', text: '……その例えは、少し違う気がする。' }] },
              ],
            },
          ]);
        }
      }
    }
  }

  if (typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen) return;
  if (typeof window.confirmDialogOpen !== 'undefined' && window.confirmDialogOpen) return;
  if (window.battleState) return;
  const keys = window.keys || {};
  const pressed = (keys['z'] || keys['enter']) && now > spiritInteractUntil;

  const showHint = (text: string): void => {
    if (now > spiritHintUntil && typeof window.showToast === 'function') {
      spiritHintUntil = now + 2400;
      window.showToast(text);
    }
  };

  // 台座: 光を持つ / 戻す
  {
    const d = Math.hypot(player.position.x - spiritPedestal.x, player.position.z - spiritPedestal.z);
    if (d < 1.9) {
      if (pressed) {
        spiritInteractUntil = now + 900;
        spiritLightCarried = !spiritLightCarried;
        applySpiritLightState();
        if (typeof window.SFX !== 'undefined' && typeof window.SFX.pickup === 'function') window.SFX.pickup();
        if (typeof window.showToast === 'function') {
          window.showToast(spiritLightCarried
            ? '精霊の光。光の橋が見える。敵に見つかりやすい'
            : '光を台座に戻した');
        }
        return;
      }
      showHint(`${interactPressLabel()} ${spiritLightCarried ? '光を台座に戻す' : '精霊の光を持つ'}`);
      return;
    }
  }

  // 石碑: 光を当てて隠しの泉を開く
  if (spiritInscription && !spiritInscription.opened) {
    const d = Math.hypot(player.position.x - spiritInscription.x, player.position.z - spiritInscription.z);
    if (d < 2.0) {
      if (pressed) {
        spiritInteractUntil = now + 900;
        if (spiritLightCarried) openSpiritSpring();
        else if (typeof window.showToast === 'function') window.showToast('壁に何か書いてある気がする……光がほしい');
        return;
      }
      showHint(spiritLightCarried ? `${interactPressLabel()} 文字に光を当てる` : '壁に何か書いてある気がする……');
      return;
    }
  }

  // 石像: 光を届ける
  if (spiritStatue) {
    const flags = (window as any).storyFlags || {};
    const d = Math.hypot(player.position.x - spiritStatue.x, player.position.z - spiritStatue.z);
    if (d < 2.1) {
      if (pressed) {
        spiritInteractUntil = now + 900;
        if (flags.stage5F2SpiritLamp) {
          if (typeof window.showToast === 'function') window.showToast('石像は静かに光っている');
        } else if (spiritLightCarried) {
          spiritLightCarried = false;
          applySpiritLightState();
          offerSpiritLightToStatue();
        } else if (typeof window.showToast === 'function') {
          window.showToast('石像のくぼみが、光を待っている……');
        }
        return;
      }
      showHint(flags.stage5F2SpiritLamp ? '石像は静かに光っている' : `${interactPressLabel()} 石像を調べる`);
      return;
    }
  }
}
if (typeof window !== 'undefined') {
  (window as any).updateStage5SpiritLight = updateStage5SpiritLight;
  (window as any).getStage5SpiritVisionMult = (): number =>
    spiritLightVisionMult(spiritLightCarried && currentStageNo === 5 && currentMapMode === 'stage');
}

function setupStage5(): void {
  captureUsesLeft = typeof window.MAX_CAPTURE_USES === 'number' ? window.MAX_CAPTURE_USES : 3;
  setRaftVisual(false);
  const bgmPaths = window.BGM_PATHS || {};
  setupStageVillage(5, {
    seed: STAGE5_VILLAGE_SEED,
    atmosphereFn: setSpiritAtmosphere,
    // 2026/09/28 修正: 「ステージがまぶしい」報告を受けて、ほぼ白に近かった壁色を少し濃くした
    wallColor: 0xa3c9d8,
    bgm: bgmPaths.village,
    withHouse: false,
    enterDungeon: setupStage5Floor1,
    decorateFn: decorateStage5Village,
  });
  if (typeof window.showDialogueOnce === 'function' && typeof window.STORY !== 'undefined' && window.STORY.stage5Intro) {
    if (typeof window.scopedStoryTimeout === 'function') {
      window.scopedStoryTimeout(() => window.showDialogueOnce('stage5-intro', window.STORY.stage5Intro), 350);
    }
  }
}
window.setupStage5 = setupStage5;

/**
 * ステージ5の村エリア専用の小物配置
 */
function decorateStage5Village(startX: number, startZ: number, half: number): void {
  if (typeof spawnVillagerNPC === 'function' && typeof window.getVillageDialogueLines === 'function') {
    spawnVillagerNPC(-3, -1, () => window.getVillageDialogueLines(5), '先代の修行者'); // 周DG: 話しかけた時点のクリア状態で出す(セーブ置き換え境界)
  }

  const scene = window.scene;
  const benchSpots = [
    { x: -3.6, z: 2.4 },
    { x: 3.6,  z: -2.0 },
  ];
  benchSpots.forEach(spot => {
    const bench = (typeof window.buildBench === 'function') ? window.buildBench() : new THREE.Group();
    bench.position.set(spot.x, 0, spot.z);
    bench.rotation.y = Math.random() * Math.PI * 2;
    if (scene) scene.add(bench);
    stageDecorations.push(bench);
    obstacles.push({ x: spot.x, z: spot.z, r: 0.6 });
  });

  const lampSpots = [
    { x: -4.4, z: -2.6 },
    { x: 4.4,  z: 2.8 },
  ];
  lampSpots.forEach(spot => {
    const lamp = (typeof window.buildLamppost === 'function') ? window.buildLamppost() : new THREE.Group();
    lamp.position.set(spot.x, 0, spot.z);
    if (scene) scene.add(lamp);
    stageDecorations.push(lamp);
    obstacles.push({ x: spot.x, z: spot.z, r: 0.3 });
  });
}

function setupStage5Floor1(): void {
  currentStageNo = 5;
  currentMapMode = 'stage';
  stage5Floor = 1;

  if (typeof window.playBgm === 'function' && typeof window.getStageBgm === 'function') {
    window.playBgm(window.getStageBgm(5));
  }
  withSeededRandom(STAGE5_F1_SEED, () => {
    clearStageObjects();
    resetStage5SpiritLight(); // 階を出ると光は台座へ戻る(詰み防止)
    setupMazeFloor();
    setSpiritAtmosphere();

    // 2026/09/28 修正: 「ステージがまぶしい」報告を受けて、ほぼ白に近かった壁色を少し濃くした
    wallMat.color.setHex(0xa3c9d8);
    mazeFloorMat.color.setHex(0x687478);

    const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
    const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
    const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
    const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;

    const grid      = generateMaze(cols, rows);
    const stairCell = findFarthestCell(grid, cols, rows);
    braidMaze(grid, cols, rows);
    resetExploration(grid, 'ステージ5 （1かい）', 0, 0, [stairCell]);

    // 2026/12/09 変更(迷宮再設計 Phase 3): 「光を運ぶ」ギミック。
    // 台座の光を持つと光の橋が現れて金箱の部屋へ入れる。本線(階段)は塞がない。
    // 旧「光2つ→金箱」のスイッチは廃止した(旧セーブの押下記録は無害に残る)。
    const spiritGateCol = Math.max(1, Math.floor(cols * 0.65));
    const springGateCol = Math.max(1, Math.floor(cols * 0.35));
    const ledger = beginMazePlacement(grid, cols, rows, stairCell);
    ledger.blockCell(0, spiritGateCol, 'gimmick');
    ledger.blockCell(rows - 1, springGateCol, 'gimmick');
    const gateWallHandles = buildMazeWallsFromGrid(grid, cols, rows, new Set([`H:0:${spiritGateCol}`, `H:${rows}:${springGateCol}`]));

    // 2026/12/03 追加(dm): 隠し部屋（ひび割れた壁の後ろの小さな部屋）
    if (typeof spawnHiddenRoomForGridStage === 'function') spawnHiddenRoomForGridStage(5, 0);
    const spiritGateHandle = gateWallHandles.get(`H:0:${spiritGateCol}`) ?? null;

    const spiritRoomX = cellToWorldX(spiritGateCol);
    const spiritRoomZ = cellToWorldZ(-1);
    // 2026/12/14 修正(最終全点検): 壁だけ手で置いていたため聖域の床が無く、
    // 迷宮の床の外の下地色が見えていた。隠しの泉と同じ外側小部屋の作り
    // (南を開けた壁3面+床)へそろえる。壁の位置は従来と同一。
    buildMazeOutsideRoom(spiritRoomX, spiritRoomZ, 'S');
    spawnChest(spiritRoomX, spiritRoomZ, true, 'stage5-f1-spirit-sanctuary');
    // 光の橋: 光を持っている間だけ門が開き、橋と光の壁が現れる
    registerSpiritLightGate(spiritGateHandle, spiritRoomX, cellToWorldZ(0) - cellConst / 2, false);
    spawnSpiritLightWall(spiritRoomX - cellConst / 2 + 0.3, cellToWorldZ(0) - cellConst / 2, 0.6, wallThick);
    spawnSpiritLightWall(spiritRoomX + cellConst / 2 - 0.3, cellToWorldZ(0) - cellConst / 2, 0.6, wallThick);

    // 隠し(浅): 光を当てると文字が浮かび、隠しの泉が開く
    const springRoomX = cellToWorldX(springGateCol);
    const springRoomZ = cellToWorldZ(rows);
    buildMazeOutsideRoom(springRoomX, springRoomZ, 'N');
    spawnHealSpot(springRoomX, springRoomZ);
    spawnSpiritInscription(springRoomX + 1.2, cellToWorldZ(rows - 1), gateWallHandles.get(`H:${rows}:${springGateCol}`) ?? null);

    // 光の台座 (本線の途中で拾える場所)
    {
      const spot = ledger.pick('gimmick', { bandMin: 0.1, bandMax: 0.45, minSeparation: 2, minDistFromStart: 2 });
      if (spot) spawnSpiritPedestal(cellToWorldX(spot.c), cellToWorldZ(spot.r));
    }
    if (typeof window.showDialogueOnce === 'function') {
      window.showDialogueOnce('stage5-f1-spirit-light-intro', [
        { name: '', text: '台座の光を持つと、光の橋が見えるらしい。' },
      ]);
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

    const usedCells = new Set([`0,0`, `${stairCell.r},${stairCell.c}`]);
    const chestUsed = new Set([`0,0`, `${stairCell.r},${stairCell.c}`, `-1,${spiritGateCol}`]);

    // 2026/12/03 追加(df): 迷宮のトレーナーNPC(1階に1人)
    if (typeof spawnStageTrainers === 'function') {
      spawnStageTrainers(5, 1, grid, cols, rows, usedCells);
    }

    spawnBossGate(cellToWorldX(stairCell.c), cellToWorldZ(stairCell.r), {
      kind: 'stairs',
      label: '2かいへ すすみますか？',
      desc:  '海の精霊の修行の場 2かいへの かいだんだ',
      nextAction: () => setupStage5Floor2(),
    });

    let chestSpawned = 0, chestGuard = 0;
    while (chestSpawned < 2 && chestGuard < 500) {
      chestGuard++;
      const spot = ledger.pick('chest', { bandMin: 0.25, minOffPath: 1, minSeparation: 2, minDistFromStart: 3 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      chestUsed.add(`${r},${c}`);
      usedCells.add(`${r},${c}`);
      spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage5-f1-chest-${r}-${c}`);
      chestSpawned++;
    }

    {
      let secretGuard = 0;
      while (secretGuard < 500) {
        secretGuard++;
        const spot = ledger.pick('secret', { hidden: true, preferDeadEnd: true, bandMin: 0.2, minSeparation: 2 });
        if (!spot) break;
        const r = spot.r, c = spot.c;
        chestUsed.add(`${r},${c}`);
        usedCells.add(`${r},${c}`);
        placeHiddenStageSecret(cellToWorldX(c), cellToWorldZ(r), { kind: 'chest', id: `stage5-f1-secret-${r}-${c}` });
        break;
      }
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
        spawnCorridorEntrance(cellToWorldX(c), cellToWorldZ(r), 5);
        break;
      }

    // 2026/11/09 追加: 迷宮内モンスター会話イベント
    if (typeof spawnStageMonsterDialogues === 'function') {
      spawnStageMonsterDialogues(5, grid, cols, rows, usedCells);
    }

    let spawned = 0, guard = 0;
    while (spawned < 8 && guard < 500) {
      guard++;
      const spot = ledger.pick('enemy', { minSeparation: 2, minDistFromStart: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      usedCells.add(`${r},${c}`);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), STAGE5_ENEMY_POOL);
      spawned++;
    }
    }


    scatterMazeDecorations(grid, cols, rows,
      () => Math.random() < 0.5
        ? ((typeof window.buildLeafyTreeProp === 'function') ? window.buildLeafyTreeProp(0xbfe0e8, 0xd8e8ec) : new THREE.Group())
        : ((typeof window.buildRockClusterProp === 'function') ? window.buildRockClusterProp(0x9fc4d4) : new THREE.Group()),
      { density: 0.3, excludeCells: [{ r: 0, c: 0 }] });

    const scene = window.scene;
    let decorPlaced1 = 0, decorGuard1 = 0;
    while (decorPlaced1 < 12 && decorGuard1 < 300) {
      decorGuard1++;
      const spot = ledger.pick('decor', { minSeparation: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      if (typeof window.makeReefRock === 'function') {
        const tree = window.makeReefRock(
          cellToWorldX(c) + decorJitterAxis(grid, r, c, 'x', 1.5, 1.05),
          cellToWorldZ(r) + decorJitterAxis(grid, r, c, 'z', 1.5, 1.05)
        );
        if (scene) scene.add(tree);
        stageDecorations.push(tree);
      }
          decorPlaced1++;
    }

    let decorPlaced2 = 0, decorGuard2 = 0;
    while (decorPlaced2 < 9 && decorGuard2 < 300) {
      decorGuard2++;
      const spot = ledger.pick('decor', { minSeparation: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      spawnTorch(
        cellToWorldX(c) + decorJitterAxis(grid, r, c, 'x', 1.6, 0.2),
        cellToWorldZ(r) + decorJitterAxis(grid, r, c, 'z', 1.6, 0.2)
      );
          decorPlaced2++;
    }



  });
}
window.setupStage5Floor1 = setupStage5Floor1;

/** ステージ5・2階 */
function setupStage5Floor2(): void {
  currentStageNo = 5;
  currentMapMode = 'stage';
  stage5Floor = 2;

  if (typeof window.playBgm === 'function' && typeof window.getStageBgm === 'function') {
    window.playBgm(window.getStageBgm(5));
  }
  withSeededRandom(STAGE5_F2_SEED, () => {
    clearStageObjects();
    resetStage5SpiritLight(); // 階を出ると光は台座へ戻る(詰み防止)
    setupMazeFloor();
    setSpiritAtmosphere();

    // 2026/09/28 修正: 「ステージがまぶしい」報告を受けて、ほぼ白に近かった壁色を少し濃くした
    wallMat.color.setHex(0x82b8cc);
    mazeFloorMat.color.setHex(0x5a7078);

    const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
    const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
    const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
    const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;

    // 2026/12/09 変更(迷宮再設計 Phase 3・2階改変): 現行レイアウトを左右反転し、
    // 扉ずらし(2回目以降)と光で開く近道、ボス前の静かな間(回復)を加えた。
    // 暗闇の神殿として霧を濃くするが、光なしでも本線は通れる。
    const generated = generateMaze(cols, rows);
    braidMaze(generated, cols, rows);
    const grid = mirrorMazeGridHorizontally(generated, cols, rows);
    const bossCell = findFarthestCell(grid, cols, rows);
    const deepCell = findSecondFarthestCell(grid, cols, rows, bossCell.r, bossCell.c);
    const doorShifted = applyMazeDoorShift(grid, cols, rows, bossCell, 5);
    const shortcutEdge = findMazeShortcutEdge(grid, cols, rows, bossCell);
    if (shortcutEdge) setMazeEdge(grid, shortcutEdge.r, shortcutEdge.c, shortcutEdge.dir, true);
    const ledgerGrid = cloneMazeGrid(grid);
    if (shortcutEdge) setMazeEdge(ledgerGrid, shortcutEdge.r, shortcutEdge.c, shortcutEdge.dir, false);
    resetExploration(grid, 'ステージ5 （2かい）', 0, 0, [bossCell, deepCell]);
    const ledger = beginMazePlacement(ledgerGrid, cols, rows, bossCell);
    ledger.claimFixed(deepCell.r, deepCell.c, 'chest-fixed');

    buildMazeWallsFromGrid(grid, cols, rows);

    // 暗闇の神殿: 1階より暗い色味で、光の目印(台座・たいまつ・泉)を頼りに進める。
    // 霧の範囲は足元と壁の形が読める水準に保つ(旧 near4/far14 は夜に主人公が霧の先へ消えた)。
    {
      const scene = window.scene;
      if (scene && scene.fog) {
        scene.fog.color.setHex(0x46707f);
        scene.fog.near = STAGE5_F2_FOG_NEAR;
        scene.fog.far = STAGE5_F2_FOG_FAR;
        scene.background.setHex(0x335d6d);
      }
      if (window.hemi) window.hemi.intensity = STAGE5_F2_HEMI;
      if (window.sun) window.sun.intensity = STAGE5_F2_SUN;
    }

    // 光で開く近道 (光を持っている間だけ橋がかかる)
    if (shortcutEdge) {
      const cx = shortcutEdge.dir === 'E' ? cellToWorldX(shortcutEdge.c) + cellConst / 2 : cellToWorldX(shortcutEdge.c);
      const cz = shortcutEdge.dir === 'S' ? cellToWorldZ(shortcutEdge.r) + cellConst / 2 : cellToWorldZ(shortcutEdge.r);
      const handle = shortcutEdge.dir === 'E'
        ? addRemovableWallSegment(cx, cz, wallThick, cellConst)
        : addRemovableWallSegment(cx, cz, cellConst, wallThick);
      registerSpiritLightGate(handle, cx, cz, shortcutEdge.dir === 'S');
    }

    // 光の台座 (入口の近く。光は近道と石像用で、本線の必須ではない)
    {
      const spot = ledger.pick('gimmick', { bandMin: 0.05, bandMax: 0.3, minSeparation: 2, minDistFromStart: 2 });
      if (spot) spawnSpiritPedestal(cellToWorldX(spot.c), cellToWorldZ(spot.r));
    }

    // 改変3: ボス前の静かな間 (回復スポット)
    {
      const spot = ledger.pick('heal', { bandMin: 0.8, bandMax: 0.95, minSeparation: 1 });
      if (spot) {
        const hx = cellToWorldX(spot.c), hz = cellToWorldZ(spot.r);
        spawnHealSpot(hx, hz);
        const healLight = new THREE.PointLight(0xaef0c8, 1.0, 9);
        healLight.position.set(hx, 1.2, hz);
        if (window.scene) window.scene.add(healLight);
        stageDecorations.push(healLight);
        spiritHealLight = healLight;
      }
    }

    // 隠し(深): 光を運ぶ石像 (家具「精霊のランプ」)
    {
      const spot = ledger.pick('secret', { hidden: true, preferDeadEnd: true, bandMin: 0.55, minSeparation: 2 });
      if (spot) spawnSpiritStatue(cellToWorldX(spot.c), cellToWorldZ(spot.r));
    }

    // ボス門の手前で光が消える演出の準備
    spiritBossBlackout = {
      bossX: cellToWorldX(bossCell.c), bossZ: cellToWorldZ(bossCell.r),
      done: false, active: false, t: 0,
    };

    // 2026/12/11 削除(ユーザー決定): ずれの気づき会話は伏線系として外した。ずれ自体は残る。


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

    const usedCells = new Set([`0,0`, `${bossCell.r},${bossCell.c}`, `${deepCell.r},${deepCell.c}`]);
    const chestUsed = new Set([`0,0`, `${bossCell.r},${bossCell.c}`, `${deepCell.r},${deepCell.c}`]);

    // 2026/12/03 追加(df): 迷宮のトレーナーNPC(2階に1人)
    if (typeof spawnStageTrainers === 'function') {
      spawnStageTrainers(5, 2, grid, cols, rows, usedCells);
    }

    // 2026/12/25修正(周AE): ステージ4・6・7・8・9と同じく門前でボス名を出す
    // (従来は汎用の「ボスの間へ」だけで、誰が待つか門前で分からなかった)。
    spawnBossGate(cellToWorldX(bossCell.c), cellToWorldZ(bossCell.r), {
      label: 'ぷかぷかいかが 待ちうけている……！ すすみますか？',
      desc:  'この先に入ると、たおすまで もどれません',
    });
    spawnChest(cellToWorldX(deepCell.c), cellToWorldZ(deepCell.r), false, 'stage5-f2-fixed-chest');

    {
      let chestGuard = 0;
      while (chestGuard < 500) {
        chestGuard++;
        const spot = ledger.pick('chest', { bandMin: 0.25, minOffPath: 1, minSeparation: 2, minDistFromStart: 3 });
        if (!spot) break;
        const r = spot.r, c = spot.c;
        chestUsed.add(`${r},${c}`);
        usedCells.add(`${r},${c}`);
        spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage5-f2-chest-${r}-${c}`);
        break;
      }

    // 2026/11/09 追加: 迷宮内モンスター会話イベント
    if (typeof spawnStageMonsterDialogues === 'function') {
      spawnStageMonsterDialogues(5, grid, cols, rows, usedCells);
    }

    let spawned = 0, guard = 0;
    while (spawned < 10 && guard < 500) {
      guard++;
      const spot = ledger.pick('enemy', { minSeparation: 2, minDistFromStart: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      usedCells.add(`${r},${c}`);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), STAGE5_ENEMY_POOL);
      spawned++;
    }
    }


    scatterMazeDecorations(grid, cols, rows,
      () => Math.random() < 0.5
        ? ((typeof window.buildLeafyTreeProp === 'function') ? window.buildLeafyTreeProp(0xbfe0e8, 0xd8e8ec) : new THREE.Group())
        : ((typeof window.buildRockClusterProp === 'function') ? window.buildRockClusterProp(0x9fc4d4) : new THREE.Group()),
      { density: 0.3, excludeCells: [{ r: 0, c: 0 }] });

    const scene = window.scene;
    let decorPlaced1 = 0, decorGuard1 = 0;
    while (decorPlaced1 < 12 && decorGuard1 < 300) {
      decorGuard1++;
      const spot = ledger.pick('decor', { minSeparation: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      if (typeof window.makeReefRock === 'function') {
        const tree = window.makeReefRock(
          cellToWorldX(c) + decorJitterAxis(grid, r, c, 'x', 1.5, 1.05),
          cellToWorldZ(r) + decorJitterAxis(grid, r, c, 'z', 1.5, 1.05)
        );
        if (scene) scene.add(tree);
        stageDecorations.push(tree);
      }
          decorPlaced1++;
    }

    let decorPlaced2 = 0, decorGuard2 = 0;
    while (decorPlaced2 < 9 && decorGuard2 < 300) {
      decorGuard2++;
      const spot = ledger.pick('decor', { minSeparation: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      spawnTorch(
        cellToWorldX(c) + decorJitterAxis(grid, r, c, 'x', 1.6, 0.2),
        cellToWorldZ(r) + decorJitterAxis(grid, r, c, 'z', 1.6, 0.2)
      );
          decorPlaced2++;
    }


  });
}
window.setupStage5Floor2 = setupStage5Floor2;

/**
 * プレイヤーと敵の直線上に壁が存在しないか判定する (視界判定)
 */
function isLineOfSightClear(x1: number, z1: number, x2: number, z2: number): boolean {
  for (const w of mazeWallColliders) {
    if (lineIntersectsAABB(x1, z1, x2, z2, w.minX, w.maxX, w.minZ, w.maxZ)) {
      return false;
    }
  }
  return true;
}

/** 簡易的な線分と矩形(AABB)の交差判定 */
function lineIntersectsAABB(x1: number, z1: number, x2: number, z2: number, minX: number, maxX: number, minZ: number, maxZ: number): boolean {
  let tMin = 0.0;
  let tMax = 1.0;
  
  const dx = x2 - x1;
  const dz = z2 - z1;
  
  if (Math.abs(dx) < 0.000001) {
    if (x1 < minX || x1 > maxX) return false;
  } else {
    const invDX = 1.0 / dx;
    let t1 = (minX - x1) * invDX;
    let t2 = (maxX - x1) * invDX;
    if (t1 > t2) { const temp = t1; t1 = t2; t2 = temp; }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }
  
  if (Math.abs(dz) < 0.000001) {
    if (z1 < minZ || z1 > maxZ) return false;
  } else {
    const invDZ = 1.0 / dz;
    let t1 = (minZ - z1) * invDZ;
    let t2 = (maxZ - z1) * invDZ;
    if (t1 > t2) { const temp = t1; t1 = t2; t2 = temp; }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }
  
  return true;
}
