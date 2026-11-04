/* =========================================================
   island-decoration.ts — 島の空きスポットに家具を飾る「デコレーションモード」
   依存: THREE, config.js, models-scenery.js(buildBench/buildFlowerBed/buildStoneLantern),
        island-scene.js(islandScene/islandPlayer/isFacingTarget/getCurrentIslandRadius)
   2026/09/01 追加: 島の可動範囲フェーズ解放(getCurrentIslandRadius)と連動し、
   フェーズB/Cで新しく歩けるようになった帯にだけ、飾り付け用の空きスポットを出現させる。
========================================================= */

/**
 * 飾れるアイテムの種類。すべて既存のプロップ生成関数(models-scenery.ts)を流用し、
 * 新規ジオメトリは書いていない(見た目の統一・実装コストの両面でこちらが安全)。
 */
interface DecorationItemDef {
  key: string;
  label: string;
  build: () => any;
}
const DECORATION_ITEM_DEFS: DecorationItemDef[] = [
  { key: 'bench',     label: 'ベンチ',       build: () => buildBench() },
  { key: 'flowerbed', label: '花だん',       build: () => buildFlowerBed([0xe85a5a, 0xf2a6c6, 0xffd166][Math.floor(Math.random() * 3)]) },
  { key: 'lantern',   label: 'とうろう',     build: () => buildStoneLantern() },
  // 2026/09/01 追加: デコ部屋+既存プロップ流用で3種追加、かざれる種類を7種に拡大
  { key: 'cottage',   label: 'デコ部屋',     build: () => buildDecoCottage() },
  { key: 'lamppost',  label: 'がいとう',     build: () => buildLamppost() },
  { key: 'parasol',   label: 'パラソル席',   build: () => buildParasolTable([0xe85a5a, 0x4a9ac9, 0xffd166][Math.floor(Math.random() * 3)]) },
  { key: 'cratebuoy', label: 'きばこ',       build: () => buildCrateBuoyStack() },
];

// 見た目の大きさに合わせた歩行障害物半径。全家具を同じ半径にすると、
// デコ部屋やパラソルのような大きい家具で通り抜けたり、小物の周りで
// 必要以上に道を塞いだりする。
const DECORATION_OBSTACLE_RADII: Record<string, number> = {
  bench: 0.8, flowerbed: 0.95, lantern: 0.55, cottage: 1.25,
  lamppost: 0.48, parasol: 1.05, cratebuoy: 0.72,
};
function getDecorationObstacleRadius(itemKey: string): number {
  return DECORATION_OBSTACLE_RADII[itemKey] || 0.72;
}

/** 飾り付けスポット(固定位置)。フェーズB/Cで新しく開ける帯の中に置き、既存の建物・木・桟橋とは重ならない角度・半径を選んである */
interface DecorationSlot { id: string; x: number; z: number; minPhase: 'B' | 'C'; label: string; }
function slotPos(deg: number, radius: number): { x: number; z: number } {
  const rad = deg * Math.PI / 180;
  return { x: Math.sin(rad) * radius, z: Math.cos(rad) * radius };
}
// 2026/09/01 追加: もちものメニューの「かざってある場所」欄で使う表示名。
// 正確な地名ではなく、島を回るときの目印になる程度のざっくりした方角ラベル。
const DECORATION_SLOTS: DecorationSlot[] = [
  { id: 'decoB1', ...slotPos(40, 9.6),  minPhase: 'B', label: '浜辺スポット(北東)' },
  { id: 'decoB2', ...slotPos(100, 9.4), minPhase: 'B', label: '浜辺スポット(東)' },
  { id: 'decoB3', ...slotPos(160, 9.8), minPhase: 'B', label: '浜辺スポット(南)' },
  { id: 'decoB4', ...slotPos(230, 9.5), minPhase: 'B', label: '浜辺スポット(南西)' },
  { id: 'decoC1', ...slotPos(60, 12.3),  minPhase: 'C', label: '外周スポット(東)' },
  { id: 'decoC2', ...slotPos(150, 12.5), minPhase: 'C', label: '外周スポット(南)' },
  // 2026/10/08 変更: 210°→222°。港を島の左奥(約203°)へ移したため、210°だと桟橋の通路(幅±0.9)とほぼ重なる
  //   (中心線から約1.5しか離れていない)。222°なら通路から約4離れる。置いてある飾りは、このスロットの位置に追従して動く
  { id: 'decoC3', ...slotPos(222, 12.2), minPhase: 'C', label: '外周スポット(北西)' },
];

// 所持数・設置状況(varなのでconst宣言と違いwindowへ自動で乗る。セーブ/ロード対象)
var decorationInventory: Record<string, number> = { bench: 0, flowerbed: 0, lantern: 0, cottage: 0, lamppost: 0, parasol: 0, cratebuoy: 0 };
var placedDecorations: Record<string, string> = {}; // slotId -> itemKey
let decorationModeActive = false;

// ランタイムのThree.jsオブジェクト参照(セーブしない。ロード後はrebuildIslandDecorationsFromStateで作り直す)
let decorationSlotMarkers: Record<string, any> = {};   // slotId -> 空きスポットのマーカー(まだ何も置いていない時に表示)
let decorationPlacedMeshes: Record<string, any> = {};  // slotId -> 設置済みプロップ
let decorationSelectedSlotId: string | null = null;
let decorationSelectedMovableId: string | null = null;
let decorationMoveSourceSlotId: string | null = null;
let decorationMoveSourceMovableId: string | null = null;
let decorationEditorCameraActive = false;
let decorationEditorPointerBound = false;

function setDecorationEditorSelection(slotId: string | null): void {
  decorationSelectedSlotId = slotId;
  decorationSelectedMovableId = null;
  Object.keys(decorationSlotMarkers).forEach(id => {
    decorationSlotMarkers[id].scale.setScalar(id === slotId ? 1.28 : 1);
  });
  const selectionEl = document.getElementById('decoration-editor-selection');
  const moveBtn = document.getElementById('btn-decoration-editor-move') as HTMLElement | null;
  const removeBtn = document.getElementById('btn-decoration-editor-remove') as HTMLElement | null;
  if (!slotId) {
    if (selectionEl) selectionEl.textContent = 'スポットをえらんでね';
    if (moveBtn) moveBtn.style.display = 'none';
    if (removeBtn) removeBtn.style.display = 'none';
    return;
  }
  const slot = DECORATION_SLOTS.find(s => s.id === slotId);
  const placedKey = slot ? placedDecorations[slot.id] : null;
  const itemDef = placedKey ? DECORATION_ITEM_DEFS.find(def => def.key === placedKey) : null;
  if (selectionEl) selectionEl.textContent = itemDef ? `${slot?.label}：${itemDef.label}` : `${slot?.label}：なにもない`;
  if (moveBtn) moveBtn.style.display = itemDef ? 'inline-flex' : 'none';
  if (removeBtn) removeBtn.style.display = itemDef ? 'inline-flex' : 'none';
}

function getDecorationMovableTargets(): Array<{ id: string; label: string; x: number; z: number; radius: number }> {
  const getTargets = window.getIslandMovableDecorationTargets;
  return typeof getTargets === 'function' ? getTargets() : [];
}

function canMoveDecorationTo(target: { id: string; radius: number }, x: number, z: number): boolean {
  const islandRadius = typeof getCurrentIslandRadius === 'function' ? getCurrentIslandRadius() : 12;
  const isBoundaryRock = target.id.startsWith('boundary-rock-');
  if (!isBoundaryRock && Math.hypot(x, z) + target.radius > islandRadius - 0.25) return false;

  const fixedBuildings = [
    { x: -6.5, z: -2.6, radius: 1.65 },
    { x: 6.5, z: -2.6, radius: 1.65 },
    { x: 0, z: -6.6, radius: 1.5 },
    { x: TAKEO_POS.x, z: TAKEO_POS.z, radius: 0.9 },
    { x: PORT_POS.x, z: PORT_POS.z, radius: 1.8 },
  ];
  if (fixedBuildings.some(building => Math.hypot(x - building.x, z - building.z) < target.radius + building.radius + 0.2)) return false;

  if (getDecorationMovableTargets().some(other => other.id !== target.id
      && Math.hypot(x - other.x, z - other.z) < target.radius + other.radius + 0.2)) return false;

  if (DECORATION_SLOTS.some(slot => Math.hypot(x - slot.x, z - slot.z) < target.radius + 0.9)) return false;

  return true;
}

function setDecorationMovableSelection(id: string | null): void {
  decorationSelectedSlotId = null;
  decorationSelectedMovableId = id;
  Object.keys(decorationSlotMarkers).forEach(slotId => {
    decorationSlotMarkers[slotId].scale.setScalar(1);
  });
  const selectionEl = document.getElementById('decoration-editor-selection');
  const moveBtn = document.getElementById('btn-decoration-editor-move') as HTMLElement | null;
  const removeBtn = document.getElementById('btn-decoration-editor-remove') as HTMLElement | null;
  const target = id ? getDecorationMovableTargets().find(item => item.id === id) : null;
  if (selectionEl) selectionEl.textContent = target ? `${target.label}（移動できます）` : 'スポットをえらんでね';
  if (moveBtn) moveBtn.style.display = target ? 'inline-flex' : 'none';
  if (removeBtn) removeBtn.style.display = 'none';
}

function updateDecorationEditorCamera(dt: number = 0.016): void {
  if (!decorationEditorCameraActive) return;
  const radius = typeof getCurrentIslandRadius === 'function' ? getCurrentIslandRadius() : 12;
  const height = Math.max(14, radius * 1.45);
  const depth = Math.max(4.5, height * 0.34);
  const targetPosition = new THREE.Vector3(0, height, depth);
  const blend = 1 - Math.exp(-7 * Math.max(0.001, dt));
  islandCamera.position.lerp(targetPosition, blend);
  islandCamera.lookAt(new THREE.Vector3(0, 0, 0));
}
window.updateDecorationEditorCamera = updateDecorationEditorCamera;

function selectDecorationSlotAtPointer(event: PointerEvent): void {
  if (!decorationModeActive || decorationPickerOpen || decorationPreviewActive) return;
  const canvas = document.getElementById('island-canvas') as HTMLCanvasElement | null;
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const ndc = new THREE.Vector2(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1
  );
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(ndc, islandCamera);
  const hit = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit)) return;

  if (decorationMoveSourceMovableId) {
    const source = getDecorationMovableTargets().find(item => item.id === decorationMoveSourceMovableId);
    if (!source) {
      decorationMoveSourceMovableId = null;
      return;
    }
    if (Math.hypot(hit.x - source.x, hit.z - source.z) < 0.75) {
      decorationMoveSourceMovableId = null;
      setDecorationMovableSelection(source.id);
      if (typeof showToast === 'function') showToast('移動を やめたよ');
      return;
    }
    if (source.id.startsWith('boundary-rock-')) {
      const radius = typeof getCurrentIslandRadius === 'function' ? getCurrentIslandRadius() + 0.15 : 12;
      const angle = Math.atan2(hit.x, hit.z);
      hit.set(Math.sin(angle) * radius, 0, Math.cos(angle) * radius);
    }
    if (!canMoveDecorationTo(source, hit.x, hit.z)) {
      if (typeof showToast === 'function') showToast('施設や ほかの飾りと ぶつからない場所をえらんでね');
      return;
    }
    const move = window.moveIslandDecoration;
    if (typeof move !== 'function' || !move(source.id, hit.x, hit.z)) {
      if (typeof showToast === 'function') showToast('この飾りは 移動できないよ');
      return;
    }
    decorationMoveSourceMovableId = null;
    setDecorationMovableSelection(source.id);
    if (typeof saveGame === 'function' && !saveGame(false)) {
      if (typeof showToast === 'function') showToast('移動はできたけれど、セーブに しっぱいしました…');
      return;
    }
    if (typeof showToast === 'function') showToast(`${source.label}を 移動したよ`);
    return;
  }

  const movableTargets = getDecorationMovableTargets();
  const nearestMovable = movableTargets
    .map(target => ({ target, distance: Math.hypot(hit.x - target.x, hit.z - target.z) }))
    .filter(item => item.distance <= item.target.radius + 0.35)
    .sort((a, b) => a.distance - b.distance)[0];
  if (nearestMovable) {
    setDecorationMovableSelection(nearestMovable.target.id);
    return;
  }

  let nearest: DecorationSlot | null = null;
  let nearestDistance = Infinity;
  DECORATION_SLOTS.forEach(slot => {
    if (!(decorationSlotMarkers[slot.id] || decorationPlacedMeshes[slot.id])) return;
    const distance = Math.hypot(hit.x - slot.x, hit.z - slot.z);
    const otherDistances = DECORATION_SLOTS
      .filter(other => other.id !== slot.id)
      .map(other => Math.hypot(slot.x - other.x, slot.z - other.z));
    const selectionRadius = Math.max(0.75, Math.min(1.45, Math.min(...otherDistances, 3) * 0.45));
    if (distance <= selectionRadius && distance < nearestDistance) {
      nearest = slot;
      nearestDistance = distance;
    }
  });
  if (!nearest) {
    setDecorationEditorSelection(null);
    return;
  }
  const slotId = (nearest as DecorationSlot).id;
  if (decorationMoveSourceSlotId) {
    if (slotId === decorationMoveSourceSlotId) {
      decorationMoveSourceSlotId = null;
      setDecorationEditorSelection(slotId);
      if (typeof showToast === 'function') showToast('移動を やめたよ');
      return;
    }
    if (placedDecorations[slotId]) {
      if (typeof showToast === 'function') showToast('空いているスポットを えらんでね');
      return;
    }
    moveDecorationToSlot(decorationMoveSourceSlotId, slotId);
    return;
  }
  setDecorationEditorSelection(slotId);
  if (placedDecorations[slotId]) {
    if (typeof SFX !== 'undefined' && typeof SFX.menu === 'function') SFX.menu();
  } else {
    openDecorationPicker(slotId);
  }
}

function bindDecorationEditorPointer(): void {
  if (decorationEditorPointerBound) return;
  const canvas = document.getElementById('island-canvas');
  if (!canvas) return;
  canvas.addEventListener('pointerdown', selectDecorationSlotAtPointer);
  decorationEditorPointerBound = true;
}

/** 空きスポットのマーカー(淡いピンクの光る輪) */
function buildDecorationSlotMarker(): any {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.32, 0.48, 20),
    new THREE.MeshBasicMaterial({ color: 0xffc9e8, transparent: true, opacity: 0.75, side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  g.add(ring);
  return g;
}

function isPhaseReached(minPhase: 'B' | 'C', clearedStages: number): boolean {
  if (minPhase === 'B') return clearedStages >= DECORATION_UNLOCK_MILESTONE_B;
  return clearedStages >= DECORATION_UNLOCK_MILESTONE_C;
}

/**
 * 2026/09/19 追加: デコレーション解放マイルストーン到達時の報酬付与。
 * 以前はrefreshIslandBoundary()経由の「フェーズが切り替わった、まさにその瞬間」
 * (cleared === マイルストーン、の厳密一致)でしか付与されなかったため、マイルストーンの
 * 値自体を後から変更すると、既にそれより先へ進んでいたプレイヤーには二度と当たらず
 * 報酬を受け取れないままになってしまう問題があった。ここでは代わりに「未受領かどうか」を
 * storyFlagsの専用フラグで管理し、条件(クリア数到達)を満たすたびに冪等にチェックする
 * 方式に変更する。これにより、マイルストーンを引き下げた場合でも、まだ受け取っていない
 * プレイヤーは次に島に戻った時点で正しく追いつける。
 * (既にどうぐや等で先の恩恵を受け取っている旧プレイヤーへの二重付与は、
 * 「所持数が全種0のときだけ渡す」チェックで防ぐ)
 */
function grantDecorationRewardIfDue(flagName: string, milestone: number): void {
  if (typeof storyFlags === 'undefined') return;
  if ((storyFlags as any)[flagName]) return;
  const cleared = (typeof getIslandGrowthStageCount === 'function') ? getIslandGrowthStageCount() : -1;
  if (cleared < milestone) return;
  (storyFlags as any)[flagName] = true;
  const alreadyHasAll = DECORATION_ITEM_DEFS.every(def => (decorationInventory[def.key] || 0) > 0);
  if (!alreadyHasAll) {
    DECORATION_ITEM_DEFS.forEach(def => {
      decorationInventory[def.key] = (decorationInventory[def.key] || 0) + 1;
    });
    if (typeof showToast === 'function') {
      showToast('デコレーションアイテムを 1つずつ 手に入れた！ かざってみよう');
    }
    checkDecorationCollectionMilestones();
  }
  if (typeof saveGame === 'function') saveGame(false);
}

/**
 * 現在のフェーズで解放済みのスロットについて、シーンにまだ置かれていなければ
 * (設置済みならプロップ、空きならマーカーを)追加する。何度呼んでも安全(冪等)。
 */
function syncDecorationSlotsVisibility(): void {
  grantDecorationRewardIfDue('decorationRewardBGiven', DECORATION_UNLOCK_MILESTONE_B);
  grantDecorationRewardIfDue('decorationRewardCGiven', DECORATION_UNLOCK_MILESTONE_C);
  const cleared = (typeof getIslandGrowthStageCount === 'function') ? getIslandGrowthStageCount() : -1;
  DECORATION_SLOTS.forEach(slot => {
    if (!isPhaseReached(slot.minPhase, cleared)) return;
    if (decorationSlotMarkers[slot.id] || decorationPlacedMeshes[slot.id]) return; // 既に追加済み

    const placedKey = placedDecorations[slot.id];
    const itemDef = placedKey ? DECORATION_ITEM_DEFS.find(d => d.key === placedKey) : null;
    if (itemDef) {
      const mesh = itemDef.build();
      mesh.position.set(slot.x, 0, slot.z);
      mesh.rotation.y = Math.atan2(-slot.x, -slot.z); // 島の中心を向く
      islandScene.add(mesh);
      decorationPlacedMeshes[slot.id] = mesh;
      if (typeof (window as any).registerIslandDynamicObstacle === 'function') {
        (window as any).registerIslandDynamicObstacle(`deco:${slot.id}`, slot.x, slot.z, getDecorationObstacleRadius(placedKey || itemDef.key));
      }
    } else {
      if (!decorationModeActive) return;
      const marker = buildDecorationSlotMarker();
      marker.position.set(slot.x, 0, slot.z);
      islandScene.add(marker);
      decorationSlotMarkers[slot.id] = marker;
    }
  });
}
syncDecorationSlotsVisibility();
window.syncDecorationSlotsVisibility = syncDecorationSlotsVisibility;

function setDecorationMode(active: boolean): void {
  if (!active && decorationModeActive && decorationPreviewActive) {
    openConfirmDialog({
      message: '回転内容を すてて もどりますか？',
      yesLabel: 'すてる',
      noLabel: 'つづける',
      onYes: () => {
        teardownDecorationPreview();
        setDecorationMode(false);
      },
      onNo: () => { if (typeof SFX !== 'undefined' && typeof SFX.cancel === 'function') SFX.cancel(); },
    });
    return;
  }
  decorationModeActive = active;
  decorationEditorCameraActive = active;
  document.body.classList.toggle('decoration-editing', active);
  if (typeof islandGuideGroup !== 'undefined' && islandGuideGroup) islandGuideGroup.visible = !active;
  if (active) bindDecorationEditorPointer();
  if (!active) {
    decorationMoveSourceSlotId = null;
    decorationMoveSourceMovableId = null;
    setDecorationEditorSelection(null);
    if (decorationPreviewActive) teardownDecorationPreview();
    closeDecorationPicker();
    if (typeof followIslandCamera === 'function') followIslandCamera(true);
  }
  Object.keys(decorationSlotMarkers).forEach(id => {
    if (!decorationModeActive) {
      islandScene.remove(decorationSlotMarkers[id]);
      delete decorationSlotMarkers[id];
    }
  });
  if (decorationModeActive) {
    syncDecorationSlotsVisibility();
    const toolbar = document.getElementById('decoration-editor-toolbar');
    if (toolbar) toolbar.style.display = 'flex';
    if (typeof window.showToast === 'function') window.showToast('家具・噴水・外周の岩をえらんで、場所をかえられるよ');
  } else {
    const toolbar = document.getElementById('decoration-editor-toolbar');
    if (toolbar) toolbar.style.display = 'none';
  }
  if (decorationTalkHintEl && !decorationModeActive) decorationTalkHintEl.style.display = 'none';
  const btn = document.getElementById('btn-decoration-mode');
  if (btn) {
    btn.textContent = decorationModeActive ? 'デコモード：編集中' : '島をデコる';
    btn.classList.toggle('active', decorationModeActive);
  }
}
window.setDecorationMode = setDecorationMode;

/**
 * セーブデータのロード後に呼ぶ。placedDecorations/decorationInventoryが上書きされた後、
 * 既存のマーカー/プロップをいったん全部撤去してから、新しい状態で作り直す。
 */
function rebuildIslandDecorationsFromState(): void {
  Object.keys(decorationSlotMarkers).forEach(id => islandScene.remove(decorationSlotMarkers[id]));
  Object.keys(decorationPlacedMeshes).forEach(id => {
    islandScene.remove(decorationPlacedMeshes[id]);
    if (typeof (window as any).unregisterIslandDynamicObstacle === 'function') (window as any).unregisterIslandDynamicObstacle(`deco:${id}`);
  });
  decorationSlotMarkers = {};
  decorationPlacedMeshes = {};
  syncDecorationSlotsVisibility();
}
window.rebuildIslandDecorationsFromState = rebuildIslandDecorationsFromState;

/**
 * 島の可動範囲フェーズが切り替わった直後(refreshIslandBoundary経由)に呼ばれる。
 * 2026/09/19 修正: デコレーション報酬の付与自体はマイルストーン変更に強い
 * grantDecorationRewardIfDue()(syncDecorationSlotsVisibility内)に一本化したため、
 * ここでは見た目の同期だけを行う(呼び出すだけでOK)。
 */
function onIslandPhaseChanged(newRadius: number): void {
  syncDecorationSlotsVisibility();
}
window.onIslandPhaseChanged = onIslandPhaseChanged;

/**
 * 「7種類ぜんぶ集めた」「7ヶ所ぜんぶ飾った」を一度きりの達成トーストにする (2026/09/01 追加)。
 * 図鑑のコンプリートや回廊クイズの完全クリアなど、このゲーム随所にある「集める達成感」の
 * 文法にデコレーションも合わせるための対応。既存のstoryFlags(一度きり演出フラグ)に相乗りする。
 */
function checkDecorationCollectionMilestones(): void {
  if (typeof storyFlags === 'undefined') return;

  if (!storyFlags.seenDecorationAllCollected) {
    const allCollected = DECORATION_ITEM_DEFS.every(def => (decorationInventory[def.key] || 0) > 0);
    if (allCollected) {
      storyFlags.seenDecorationAllCollected = true;
      if (typeof showToast === 'function') showToast('かざりもの 7しゅるい ぜんぶ あつめた！ すきな場所にかざろう');
      if (typeof saveGame === 'function') saveGame(false);
    }
  }

  if (!storyFlags.seenDecorationAllPlaced) {
    const allPlaced = DECORATION_SLOTS.every(slot => !!placedDecorations[slot.id]);
    if (allPlaced) {
      storyFlags.seenDecorationAllPlaced = true;
      if (typeof showToast === 'function') showToast('島のスポットに ぜんぶ かざりつけた！ 自分だけの島の かんせい！');
      if (typeof saveGame === 'function') saveGame(false);
    }
  }
}
window.checkDecorationCollectionMilestones = checkDecorationCollectionMilestones;

/* ---------------------------------------------------------
   接近判定 + 設置/かたづけUI
   タケオ(updateTakeoProximity)・釣り場(updateFishingProximity)と同じ
   「近づく→ヒント表示→決定キーでアクション」の作法に揃えている。
--------------------------------------------------------- */
const decorationTalkHintEl = document.getElementById('decoration-talk-hint');
const decorationPickerPanel = document.getElementById('decoration-picker-panel');
const decorationPickerList  = document.getElementById('decoration-picker-list');
const btnDecorationCancel = document.getElementById('btn-decoration-cancel');
const btnDecorationMode = document.getElementById('btn-decoration-mode');
if (btnDecorationMode) {
  btnDecorationMode.addEventListener('click', () => setDecorationMode(!decorationModeActive));
}

const btnDecorationEditorClose = document.getElementById('btn-decoration-editor-close');
const btnDecorationEditorMove = document.getElementById('btn-decoration-editor-move');
const btnDecorationEditorRemove = document.getElementById('btn-decoration-editor-remove');
if (btnDecorationEditorClose) btnDecorationEditorClose.addEventListener('click', () => setDecorationMode(false));
if (btnDecorationEditorMove) btnDecorationEditorMove.addEventListener('click', () => {
  if (decorationSelectedMovableId) {
    decorationMoveSourceMovableId = decorationSelectedMovableId;
    if (typeof showToast === 'function') {
      showToast(decorationSelectedMovableId === 'fountain'
        ? '噴水の移動先をクリックしてね（お店の近くには置けないよ）'
        : decorationSelectedMovableId.startsWith('boundary-rock-')
          ? '岩を置きたい外周の場所をクリックしてね'
          : '移動先をクリックしてね（施設やほかの飾りの近くには置けないよ）');
    }
    return;
  }
  if (!decorationSelectedSlotId || !placedDecorations[decorationSelectedSlotId]) return;
  decorationMoveSourceSlotId = decorationSelectedSlotId;
  if (typeof showToast === 'function') showToast('移動先の 空きスポットを クリックしてね');
});
if (btnDecorationEditorRemove) btnDecorationEditorRemove.addEventListener('click', () => {
  if (decorationSelectedSlotId) openDecorationRemoveConfirm(decorationSelectedSlotId);
});

let decorationInteractKeyWasDown = false;
let nearDecorationSlotId: string | null = null;
let decorationPickerOpen = false;

// 2026/09/01 追加: 設置前に向きを自由に回せる「むき調整プレビュー」用の状態。
// 確定するまでは decorationInventory を消費せず、キャンセルすればアイテム選択に戻れる。
const decorationRotatePanel = document.getElementById('decoration-rotate-panel');
const btnDecorationRotateConfirm = document.getElementById('btn-decoration-rotate-confirm');
const btnDecorationRotateCancel  = document.getElementById('btn-decoration-rotate-cancel');
const DECORATION_ROTATE_SPEED = Math.PI * 0.9; // ラジアン/秒。1回転(2π)がだいたい7秒弱
let decorationPreviewActive = false;
let decorationPreviewSlotId: string | null = null;
let decorationPreviewItemKey: string | null = null;
let decorationPreviewMesh: any = null;
let decorationPreviewRotation = 0;

function isAnyDecorationUiOpen(): boolean {
  // 2026/09/01 修正: 「かたづけますか？」確認は汎用ConfirmDialog(confirm-dialog.ts)に
  // 移行したので、そちらの開閉状態(confirmDialogOpen)を見る。
  return decorationPickerOpen || (typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen) || decorationPreviewActive;
}

/** 所持しているアイテムの一覧ボタンを描画する */
function renderDecorationPickerList(slotId: string): void {
  if (!decorationPickerList) return;
  decorationPickerList.innerHTML = '';
  const ownedDefs = DECORATION_ITEM_DEFS.filter(def => (decorationInventory[def.key] || 0) > 0);
  if (ownedDefs.length === 0) {
    const empty = document.createElement('div');
    empty.style.fontSize = '12px';
    empty.style.opacity = '0.8';
    empty.textContent = 'かざれるアイテムを 持っていないよ';
    decorationPickerList.appendChild(empty);
    return;
  }
  ownedDefs.forEach(def => {
    const btn = document.createElement('button');
    btn.className = 'btn';
    btn.style.background = 'var(--green)';
    btn.style.boxShadow = '2px 2px 0 var(--ink)';
    btn.textContent = `${def.label}（のこり${decorationInventory[def.key]}）`;
    btn.addEventListener('click', () => openDecorationRotatePreview(slotId, def.key));
    decorationPickerList.appendChild(btn);
  });
}

function openDecorationPicker(slotId: string): void {
  decorationPickerOpen = true;
  renderDecorationPickerList(slotId);
  if (decorationPickerPanel) decorationPickerPanel.style.display = 'block';
}
function closeDecorationPicker(): void {
  decorationPickerOpen = false;
  if (decorationPickerPanel) decorationPickerPanel.style.display = 'none';
}
if (btnDecorationCancel) {
  btnDecorationCancel.addEventListener('click', () => {
    if (typeof SFX !== 'undefined' && typeof SFX.cancel === 'function') SFX.cancel();
    closeDecorationPicker();
  });
}

/**
 * 「かたづけますか？」確認 (2026/09/01 修正: 汎用ConfirmDialogに移行)。
 * 以前はここに専用のopen/close関数・専用パネル・専用の状態変数(decorationRemoveConfirmOpen等)
 * を個別に持っていたが、confirm-dialog.tsの汎用システムに一本化した。
 */
function openDecorationRemoveConfirm(slotId: string): void {
  openConfirmDialog({
    message: 'かたづけますか？',
    yesLabel: 'かたづける',
    noLabel: 'やめる',
    onYes: () => removeDecoration(slotId),
    onNo: () => { if (typeof SFX !== 'undefined' && typeof SFX.cancel === 'function') SFX.cancel(); },
  });
}

/**
 * アイテム選択後、設置を確定する前に「むき調整プレビュー」を開く。
 * まだdecorationInventoryは消費しない(キャンセルすれば何も減らない)。
 * この時点でメッシュを1回だけ生成して使い回す(花だん/パラソルは色がランダム抽選のため、
 * 確定時に再生成するとプレビューと見た目が変わってしまう)。
 */
function openDecorationRotatePreview(slotId: string, itemKey: string): void {
  const slot = DECORATION_SLOTS.find(s => s.id === slotId);
  const itemDef = DECORATION_ITEM_DEFS.find(d => d.key === itemKey);
  if (!slot || !itemDef) return;

  closeDecorationPicker();
  decorationPreviewActive = true;
  decorationPreviewSlotId = slotId;
  decorationPreviewItemKey = itemKey;
  decorationPreviewRotation = Math.atan2(-slot.x, -slot.z); // 初期値は従来どおり中心向き

  decorationPreviewMesh = itemDef.build();
  decorationPreviewMesh.position.set(slot.x, 0, slot.z);
  decorationPreviewMesh.rotation.y = decorationPreviewRotation;
  islandScene.add(decorationPreviewMesh);

  // 2026/09/01 追加: 一覧からタップした直後にパネルが切り替わると「何を選んだんだっけ」と
  // なりやすいので、プレビュー中も選んだアイテム名を表示しておく
  const itemNameEl = document.getElementById('decoration-rotate-item-name');
  if (itemNameEl) itemNameEl.textContent = itemDef.label;

  // プレビュー中は空きスロットの光る輪マーカーを一旦隠す(実物が重なって見えるため)
  if (decorationSlotMarkers[slotId]) {
    decorationSlotMarkers[slotId].visible = false;
  }

  if (decorationRotatePanel) decorationRotatePanel.style.display = 'block';
  if (typeof SFX !== 'undefined' && typeof SFX.menu === 'function') SFX.menu();
}

/** プレビュー用メッシュを片付け、光る輪マーカーを元に戻す(確定・キャンセル共通の後始末) */
function teardownDecorationPreview(): void {
  if (decorationPreviewMesh) {
    islandScene.remove(decorationPreviewMesh);
    decorationPreviewMesh = null;
  }
  if (decorationPreviewSlotId && decorationSlotMarkers[decorationPreviewSlotId]) {
    decorationSlotMarkers[decorationPreviewSlotId].visible = true;
  }
  decorationPreviewActive = false;
  decorationPreviewSlotId = null;
  decorationPreviewItemKey = null;
  if (decorationRotatePanel) decorationRotatePanel.style.display = 'none';
}

/** 「これにする」。プレビュー中のメッシュ・向きをそのまま確定設置する */
function confirmDecorationRotatePreview(): void {
  const slotId = decorationPreviewSlotId;
  const itemKey = decorationPreviewItemKey;
  const mesh = decorationPreviewMesh;
  const rotation = decorationPreviewRotation;
  decorationPreviewMesh = null; // teardownで消されないよう先に切り離す(このメッシュはそのまま設置に使う)
  teardownDecorationPreview();
  if (slotId && itemKey && mesh) placeDecoration(slotId, itemKey, mesh, rotation);
}
if (btnDecorationRotateConfirm) {
  btnDecorationRotateConfirm.addEventListener('click', confirmDecorationRotatePreview);
}

/** 「やめる」。プレビューを破棄してアイテム選択パネルへ戻る */
function cancelDecorationRotatePreview(): void {
  const slotId = decorationPreviewSlotId;
  teardownDecorationPreview();
  if (typeof SFX !== 'undefined' && typeof SFX.cancel === 'function') SFX.cancel();
  if (slotId) openDecorationPicker(slotId);
}
if (btnDecorationRotateCancel) {
  btnDecorationRotateCancel.addEventListener('click', cancelDecorationRotatePreview);
}

/** 指定スロットに指定アイテムを設置する(所持数を1消費し、マーカーをプロップに差し替える)
 *  prebuiltMesh/rotationOverride を渡した場合はそれをそのまま使う(むき調整プレビュー確定用)。
 *  省略した場合は従来どおり新規生成+中心向き固定(このパス自体はもう使っていないが、
 *  他のコードから直接呼ばれても壊れないよう互換性を残す)。 */
function placeDecoration(slotId: string, itemKey: string, prebuiltMesh?: any, rotationOverride?: number): void {
  if ((decorationInventory[itemKey] || 0) <= 0) return;
  const slot = DECORATION_SLOTS.find(s => s.id === slotId);
  const itemDef = DECORATION_ITEM_DEFS.find(d => d.key === itemKey);
  if (!slot || !itemDef) return;

  decorationInventory[itemKey] = (decorationInventory[itemKey] || 0) - 1;
  placedDecorations[slotId] = itemKey;

  if (decorationSlotMarkers[slotId]) {
    islandScene.remove(decorationSlotMarkers[slotId]);
    delete decorationSlotMarkers[slotId];
  }
  const mesh = prebuiltMesh || itemDef.build();
  mesh.position.set(slot.x, 0, slot.z);
  mesh.visible = true; // プレビュー中に隠していた場合に備えて明示的に戻す
  mesh.rotation.y = (typeof rotationOverride === 'number') ? rotationOverride : Math.atan2(-slot.x, -slot.z);
  islandScene.add(mesh);
  decorationPlacedMeshes[slotId] = mesh;
  if (typeof (window as any).registerIslandDynamicObstacle === 'function') {
    (window as any).registerIslandDynamicObstacle(`deco:${slotId}`, slot.x, slot.z, getDecorationObstacleRadius(itemKey));
  }

  closeDecorationPicker();
  setDecorationEditorSelection(slotId);
  if (typeof showToast === 'function') showToast(`${itemDef.label}を かざったよ！`);
  if (typeof SFX !== 'undefined' && typeof SFX.menu === 'function') SFX.menu();
  checkDecorationCollectionMilestones();
  if (typeof saveGame === 'function') saveGame(false);
}

/** 設置済み家具を、解放済みの空きスポットへ移動する(所持数は変えない)。 */
function moveDecorationToSlot(sourceSlotId: string, destinationSlotId: string): void {
  const itemKey = placedDecorations[sourceSlotId];
  const source = DECORATION_SLOTS.find(slot => slot.id === sourceSlotId);
  const destination = DECORATION_SLOTS.find(slot => slot.id === destinationSlotId);
  if (!itemKey || !source || !destination || placedDecorations[destinationSlotId]) return;
  const cleared = typeof getIslandGrowthStageCount === 'function' ? getIslandGrowthStageCount() : -1;
  if (!isPhaseReached(destination.minPhase, cleared)) {
    if (typeof showToast === 'function') showToast('まだ 解放されていないスポットだよ');
    return;
  }
  const mesh = decorationPlacedMeshes[sourceSlotId];
  if (!mesh) return;
  if (decorationSlotMarkers[destinationSlotId]) {
    islandScene.remove(decorationSlotMarkers[destinationSlotId]);
    delete decorationSlotMarkers[destinationSlotId];
  }
  delete placedDecorations[sourceSlotId];
  placedDecorations[destinationSlotId] = itemKey;
  delete decorationPlacedMeshes[sourceSlotId];
  decorationPlacedMeshes[destinationSlotId] = mesh;
  mesh.position.set(destination.x, 0, destination.z);
  const sourceMarker = buildDecorationSlotMarker();
  sourceMarker.position.set(source.x, 0, source.z);
  islandScene.add(sourceMarker);
  decorationSlotMarkers[sourceSlotId] = sourceMarker;
  if (typeof (window as any).unregisterIslandDynamicObstacle === 'function') {
    (window as any).unregisterIslandDynamicObstacle(`deco:${sourceSlotId}`);
  }
  if (typeof (window as any).registerIslandDynamicObstacle === 'function') {
    (window as any).registerIslandDynamicObstacle(`deco:${destinationSlotId}`, destination.x, destination.z, getDecorationObstacleRadius(itemKey));
  }
  decorationMoveSourceSlotId = null;
  setDecorationEditorSelection(destinationSlotId);
  if (typeof showToast === 'function') showToast('家具を 移動したよ！');
  if (typeof SFX !== 'undefined' && typeof SFX.menu === 'function') SFX.menu();
  checkDecorationCollectionMilestones();
  if (typeof saveGame === 'function') saveGame(false);
}

/** 設置済みのアイテムを撤去し、所持数へ戻してマーカー表示に戻す */
function removeDecoration(slotId: string): void {
  const itemKey = placedDecorations[slotId];
  const slot = DECORATION_SLOTS.find(s => s.id === slotId);
  if (!itemKey || !slot) return;
  const itemDef = DECORATION_ITEM_DEFS.find(d => d.key === itemKey);

  delete placedDecorations[slotId];
  decorationInventory[itemKey] = (decorationInventory[itemKey] || 0) + 1;

  if (decorationPlacedMeshes[slotId]) {
    islandScene.remove(decorationPlacedMeshes[slotId]);
    delete decorationPlacedMeshes[slotId];
  }
  if (typeof (window as any).unregisterIslandDynamicObstacle === 'function') {
    (window as any).unregisterIslandDynamicObstacle(`deco:${slotId}`);
  }
  const marker = buildDecorationSlotMarker();
  marker.position.set(slot.x, 0, slot.z);
  islandScene.add(marker);
  decorationSlotMarkers[slotId] = marker;
  setDecorationEditorSelection(slotId);

  if (typeof showToast === 'function') showToast(`${itemDef ? itemDef.label : 'アイテム'}を かたづけたよ`);
  if (typeof saveGame === 'function') saveGame(false);
}

/** 毎フレーム呼ばれる接近判定。island-stage.tsのメインループから呼ばれる */
function updateDecorationProximity(dt?: number): void {
  if (decorationModeActive) {
    updateDecorationEditorCamera(typeof dt === 'number' ? dt : 0.016);
    if (decorationTalkHintEl) decorationTalkHintEl.style.display = 'none';
    if (decorationPreviewActive) {
      const step = DECORATION_ROTATE_SPEED * (typeof dt === 'number' ? dt : 0.016);
      if (keys['a'] || keys['arrowleft']) decorationPreviewRotation -= step;
      if (keys['d'] || keys['arrowright']) decorationPreviewRotation += step;
      if (decorationPreviewMesh) decorationPreviewMesh.rotation.y = decorationPreviewRotation;
      decorationInteractKeyWasDown = !!(keys['z'] || keys['enter'] || keys[' ']);
      return;
    }
    decorationInteractKeyWasDown = false;
    return;
  }
  if (decorationTalkHintEl) decorationTalkHintEl.style.display = 'none';
  decorationInteractKeyWasDown = false;
  return;

  let closestSlot: DecorationSlot | null = null;
  let closestDist = Infinity;
  DECORATION_SLOTS.forEach(slot => {
    if (!(decorationSlotMarkers[slot.id] || decorationPlacedMeshes[slot.id])) return; // まだフェーズ未解放
    const dist = Math.hypot(islandPlayer.position.x - slot.x, islandPlayer.position.z - slot.z);
    if (dist <= 1.4 && dist < closestDist) {
      closestDist = dist;
      closestSlot = slot;
    }
  });

  nearDecorationSlotId = closestSlot ? (closestSlot as DecorationSlot).id : null;
  const keyDown = !!(keys['z'] || keys['enter'] || keys[' ']);
  const justPressed = keyDown && !decorationInteractKeyWasDown;
  decorationInteractKeyWasDown = keyDown;

  // 2026/10/08 追加: むき調整中は画面下に操作バーが出るので、「Zで かざる」の案内は隠す
  const hintEl = decorationTalkHintEl;
  if (!closestSlot || decorationPreviewActive) {
    if (hintEl !== null) hintEl!.style.display = 'none';
    return;
  }

  const occupied = !!placedDecorations[(closestSlot as DecorationSlot).id];
  if (hintEl !== null) {
    hintEl!.textContent = occupied ? 'Z / Enter / Space で かたづける' : 'Z / Enter / Space で かざる';
    hintEl!.style.display = 'block';
  }

  if (!justPressed) return;
  if (typeof isAnyIslandConfirmOpen === 'function' && isAnyIslandConfirmOpen()) return;

  if (occupied) {
    openDecorationRemoveConfirm((closestSlot as DecorationSlot).id);
  } else {
    openDecorationPicker((closestSlot as DecorationSlot).id);
  }
}
window.updateDecorationProximity = updateDecorationProximity;

/* ---------------------------------------------------------
   もちものメニュー(inventory-modal)向けの一覧データ (2026/09/01 追加)
   「スロットまで歩かないと所持数も設置場所も見えない」という不便さを解消するため、
   もちものメニュー側から呼び出せる形で公開する。ここではDOM操作はせず、
   データを組み立てて返すだけ(描画はisland-dex.ts側のupdateInventoryUIが行う)。
--------------------------------------------------------- */

/** 種類ごとの未設置(手持ち)数一覧。もちものメニューの「かざりもの」欄に使う */
function getDecorationInventorySummary(): { key: string; label: string; count: number }[] {
  return DECORATION_ITEM_DEFS.map(def => ({
    key: def.key,
    label: def.label,
    count: decorationInventory[def.key] || 0,
  }));
}
window.getDecorationInventorySummary = getDecorationInventorySummary;

/** 現在のフェーズで解放済み、かつ何か設置されているスロットの一覧。「かざってある場所」欄に使う */
function getPlacedDecorationSummary(): { slotId: string; slotLabel: string; itemLabel: string }[] {
  const cleared = (typeof getIslandGrowthStageCount === 'function') ? getIslandGrowthStageCount() : -1;
  return DECORATION_SLOTS
    .filter(slot => isPhaseReached(slot.minPhase, cleared) && !!placedDecorations[slot.id])
    .map(slot => {
      const itemDef = DECORATION_ITEM_DEFS.find(d => d.key === placedDecorations[slot.id]);
      return { slotId: slot.id, slotLabel: slot.label, itemLabel: itemDef ? itemDef.label : '?' };
    });
}
window.getPlacedDecorationSummary = getPlacedDecorationSummary;

/**
 * もちものメニューの「行く」ボタンから呼ばれる。プレイヤーを対象スロットの真上へ直接移動させ、
 * メニューを閉じる。歩いて捜す手間そのものをなくすのが目的なので、ガイド線などは出さず即ワープでよい。
 */
function teleportToDecorationSlot(slotId: string): void {
  const slot = DECORATION_SLOTS.find(s => s.id === slotId);
  if (!slot) return;
  const modal = document.getElementById('inventory-modal');
  if (modal) modal.style.display = 'none';
  islandPlayer.position.x = slot.x;
  islandPlayer.position.z = slot.z;
  if (typeof showToast === 'function') showToast(`${slot.label}まで ワープしたよ`);
  if (typeof SFX !== 'undefined' && typeof SFX.menu === 'function') SFX.menu();
}
window.teleportToDecorationSlot = teleportToDecorationSlot;
