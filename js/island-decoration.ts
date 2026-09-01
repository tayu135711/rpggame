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

/** 飾り付けスポット(固定位置)。フェーズB/Cで新しく開ける帯の中に置き、既存の建物・木・桟橋とは重ならない角度・半径を選んである */
interface DecorationSlot { id: string; x: number; z: number; minPhase: 'B' | 'C'; }
function slotPos(deg: number, radius: number): { x: number; z: number } {
  const rad = deg * Math.PI / 180;
  return { x: Math.sin(rad) * radius, z: Math.cos(rad) * radius };
}
const DECORATION_SLOTS: DecorationSlot[] = [
  { id: 'decoB1', ...slotPos(40, 9.6),  minPhase: 'B' },
  { id: 'decoB2', ...slotPos(100, 9.4), minPhase: 'B' },
  { id: 'decoB3', ...slotPos(160, 9.8), minPhase: 'B' },
  { id: 'decoB4', ...slotPos(230, 9.5), minPhase: 'B' },
  { id: 'decoC1', ...slotPos(60, 12.3),  minPhase: 'C' },
  { id: 'decoC2', ...slotPos(150, 12.5), minPhase: 'C' },
  { id: 'decoC3', ...slotPos(210, 12.2), minPhase: 'C' },
];

// 所持数・設置状況(varなのでconst宣言と違いwindowへ自動で乗る。セーブ/ロード対象)
var decorationInventory: Record<string, number> = { bench: 0, flowerbed: 0, lantern: 0, cottage: 0, lamppost: 0, parasol: 0, cratebuoy: 0 };
var placedDecorations: Record<string, string> = {}; // slotId -> itemKey

// ランタイムのThree.jsオブジェクト参照(セーブしない。ロード後はrebuildIslandDecorationsFromStateで作り直す)
let decorationSlotMarkers: Record<string, any> = {};   // slotId -> 空きスポットのマーカー(まだ何も置いていない時に表示)
let decorationPlacedMeshes: Record<string, any> = {};  // slotId -> 設置済みプロップ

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

function isPhaseReached(minPhase: 'B' | 'C', currentRadius: number): boolean {
  if (minPhase === 'B') return currentRadius >= ISLAND_RADIUS_PHASE_B;
  return currentRadius >= ISLAND_RADIUS_PHASE_C;
}

/**
 * 現在のフェーズで解放済みのスロットについて、シーンにまだ置かれていなければ
 * (設置済みならプロップ、空きならマーカーを)追加する。何度呼んでも安全(冪等)。
 */
function syncDecorationSlotsVisibility(): void {
  const radius = getCurrentIslandRadius();
  DECORATION_SLOTS.forEach(slot => {
    if (!isPhaseReached(slot.minPhase, radius)) return;
    if (decorationSlotMarkers[slot.id] || decorationPlacedMeshes[slot.id]) return; // 既に追加済み

    const placedKey = placedDecorations[slot.id];
    const itemDef = placedKey ? DECORATION_ITEM_DEFS.find(d => d.key === placedKey) : null;
    if (itemDef) {
      const mesh = itemDef.build();
      mesh.position.set(slot.x, 0, slot.z);
      mesh.rotation.y = Math.atan2(-slot.x, -slot.z); // 島の中心を向く
      islandScene.add(mesh);
      decorationPlacedMeshes[slot.id] = mesh;
    } else {
      const marker = buildDecorationSlotMarker();
      marker.position.set(slot.x, 0, slot.z);
      islandScene.add(marker);
      decorationSlotMarkers[slot.id] = marker;
    }
  });
}
syncDecorationSlotsVisibility();
window.syncDecorationSlotsVisibility = syncDecorationSlotsVisibility;

/**
 * セーブデータのロード後に呼ぶ。placedDecorations/decorationInventoryが上書きされた後、
 * 既存のマーカー/プロップをいったん全部撤去してから、新しい状態で作り直す。
 */
function rebuildIslandDecorationsFromState(): void {
  Object.keys(decorationSlotMarkers).forEach(id => islandScene.remove(decorationSlotMarkers[id]));
  Object.keys(decorationPlacedMeshes).forEach(id => islandScene.remove(decorationPlacedMeshes[id]));
  decorationSlotMarkers = {};
  decorationPlacedMeshes = {};
  syncDecorationSlotsVisibility();
}
window.rebuildIslandDecorationsFromState = rebuildIslandDecorationsFromState;

/**
 * 島の可動範囲フェーズが切り替わった直後(refreshIslandBoundary経由)に呼ばれる。
 * フェーズB/Cへ到達した「その瞬間」だけ呼ばれるので、報酬を二重に配る心配はない。
 */
function onIslandPhaseChanged(newRadius: number): void {
  if (newRadius === ISLAND_RADIUS_PHASE_B || newRadius === ISLAND_RADIUS_PHASE_C) {
    DECORATION_ITEM_DEFS.forEach(def => {
      decorationInventory[def.key] = (decorationInventory[def.key] || 0) + 1;
    });
    if (typeof showToast === 'function') {
      showToast('デコレーションアイテムを 1つずつ 手に入れた！ かざってみよう');
    }
  }
  syncDecorationSlotsVisibility();
}
window.onIslandPhaseChanged = onIslandPhaseChanged;

/* ---------------------------------------------------------
   接近判定 + 設置/かたづけUI
   タケオ(updateTakeoProximity)・釣り場(updateFishingProximity)と同じ
   「近づく→ヒント表示→決定キーでアクション」の作法に揃えている。
--------------------------------------------------------- */
const decorationTalkHintEl = document.getElementById('decoration-talk-hint');
const decorationPickerPanel = document.getElementById('decoration-picker-panel');
const decorationPickerList  = document.getElementById('decoration-picker-list');
const decorationRemoveConfirmPanel = document.getElementById('decoration-remove-confirm-panel');
const btnDecorationCancel = document.getElementById('btn-decoration-cancel');
const btnDecorationRemoveYes = document.getElementById('btn-decoration-remove-yes');
const btnDecorationRemoveNo  = document.getElementById('btn-decoration-remove-no');

let decorationInteractKeyWasDown = false;
let nearDecorationSlotId: string | null = null;
let decorationPickerOpen = false;
let decorationRemoveConfirmOpen = false;
let decorationRemoveTargetSlotId: string | null = null;

function isAnyDecorationUiOpen(): boolean {
  return decorationPickerOpen || decorationRemoveConfirmOpen;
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
    btn.addEventListener('click', () => placeDecoration(slotId, def.key));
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

function openDecorationRemoveConfirm(slotId: string): void {
  decorationRemoveConfirmOpen = true;
  decorationRemoveTargetSlotId = slotId;
  if (decorationRemoveConfirmPanel) decorationRemoveConfirmPanel.style.display = 'block';
}
function closeDecorationRemoveConfirm(): void {
  decorationRemoveConfirmOpen = false;
  decorationRemoveTargetSlotId = null;
  if (decorationRemoveConfirmPanel) decorationRemoveConfirmPanel.style.display = 'none';
}
if (btnDecorationRemoveYes) {
  btnDecorationRemoveYes.addEventListener('click', () => {
    const slotId = decorationRemoveTargetSlotId;
    closeDecorationRemoveConfirm();
    if (slotId) removeDecoration(slotId);
  });
}
if (btnDecorationRemoveNo) {
  btnDecorationRemoveNo.addEventListener('click', () => {
    if (typeof SFX !== 'undefined' && typeof SFX.cancel === 'function') SFX.cancel();
    closeDecorationRemoveConfirm();
  });
}

/** 指定スロットに指定アイテムを設置する(所持数を1消費し、マーカーをプロップに差し替える) */
function placeDecoration(slotId: string, itemKey: string): void {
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
  const mesh = itemDef.build();
  mesh.position.set(slot.x, 0, slot.z);
  mesh.rotation.y = Math.atan2(-slot.x, -slot.z);
  islandScene.add(mesh);
  decorationPlacedMeshes[slotId] = mesh;

  closeDecorationPicker();
  if (typeof showToast === 'function') showToast(`${itemDef.label}を かざったよ！`);
  if (typeof SFX !== 'undefined' && typeof SFX.menu === 'function') SFX.menu();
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
  const marker = buildDecorationSlotMarker();
  marker.position.set(slot.x, 0, slot.z);
  islandScene.add(marker);
  decorationSlotMarkers[slotId] = marker;

  if (typeof showToast === 'function') showToast(`${itemDef ? itemDef.label : 'アイテム'}を かたづけたよ`);
  if (typeof saveGame === 'function') saveGame(false);
}

/** 毎フレーム呼ばれる接近判定。island-stage.tsのメインループから呼ばれる */
function updateDecorationProximity(): void {
  if (isAnyDecorationUiOpen()) {
    if (decorationTalkHintEl) decorationTalkHintEl.style.display = 'none';
    decorationInteractKeyWasDown = !!(keys['z'] || keys['enter'] || keys[' ']);
    return;
  }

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

  if (!closestSlot) {
    if (decorationTalkHintEl) decorationTalkHintEl.style.display = 'none';
    return;
  }

  const occupied = !!placedDecorations[(closestSlot as DecorationSlot).id];
  if (decorationTalkHintEl) {
    decorationTalkHintEl.textContent = occupied ? 'Z / Enter / Space で かたづける' : 'Z / Enter / Space で かざる';
    decorationTalkHintEl.style.display = 'block';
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
