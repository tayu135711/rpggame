/* =========================================================
   ship-parts.ts — 船パーツのカスタマイズ (2026/12/06 追加・船移動 Phase 4)

   設計: ~/workspace/ship-sailing-proposal.md 第6章。
   - 窓口は拠点の港の整備士ムキムキマン (island-scene.ts の会話の締めに案内が出る)。
   - スロットは 船体 / 大砲 / 帆 / 船首像 の4つ。
   - 入手: ムキムキマンの店売り (基本パーツ) / 金の宝箱の目玉プール
     (maze-generate.ts の CHEST_SPECIAL_POOL) / 試練の報酬箱 (海の精霊)。
   - 効果は航行まわりだけ: 帆=航行速度、船首像=魚影・海流・夜の視界。
     船体と大砲は見た目専用 (船バトルは 2026/12/06 のユーザー決定で撤廃済みのため、
     戦闘系の効果は付けない)。
   - 見た目は models-scenery.ts の成長 (growthGroup) とは別レイヤーの
     partsGroup にまとめ、付け直しの順序は「成長 → パーツ」で固定する
     (refreshBoatGrowth が成長のあとに refreshShipParts を呼ぶ)。
   - セーブは sailing の任意項目 shipParts に所持・装着を保存する
     (sailing.ts の getSailingSaveState / restoreSailingSaveState 経由)。
     旧セーブは項目なし = 素の船として読む。
========================================================= */

type ShipPartSlot = 'hull' | 'cannon' | 'sail' | 'figurehead';

interface ShipPartDef {
  key: string;
  slot: ShipPartSlot;
  name: string;
  icon: string;
  desc: string;
  effectLabel: string;
  price?: number;          // 店売り価格 (ムキムキマン)
  chestMinStage?: number;  // 金の宝箱の目玉プールの解禁ステージ
  exBaseStage?: number;    // 試練の報酬箱ドロップ (土台ステージ)
  speedMult?: number;      // 帆: 航行速度の倍率
  fishRadiusMult?: number; // 船首像: 魚影スポットの判定半径の倍率
  currentResistMult?: number; // 船首像: 海流の押しの倍率 (小さいほど流されにくい)
  nightVision?: boolean;   // 船首像: 夜の航行フォグを広げる
  hullColor?: number;      // 船体: 船体の色
}

const SHIP_PART_SLOTS: Array<{ slot: ShipPartSlot; label: string; icon: string }> = [
  { slot: 'hull', label: '船体', icon: '🚢' },
  { slot: 'cannon', label: '大砲', icon: '💣' },
  { slot: 'sail', label: '帆', icon: '⛵' },
  { slot: 'figurehead', label: '船首像', icon: '🗿' },
];

const SHIP_PART_DEFS: ShipPartDef[] = [
  // --- 船体 (見た目) ---
  { key: 'hull_sturdy', slot: 'hull', name: 'かっちり船体', icon: '🛡️', price: 800,
    desc: '鉄の帯で固めた、たのもしい船体。', effectLabel: '見た目が たくましくなる', hullColor: 0x9c4526 },
  { key: 'hull_candy', slot: 'hull', name: 'キャンディ船体', icon: '🍬', chestMinStage: 5,
    desc: 'ピンク色の、甘い見た目の船体。', effectLabel: '見た目が かわいくなる', hullColor: 0xf28bb4 },
  { key: 'hull_gold', slot: 'hull', name: '黄金づくりの船体', icon: '👑', chestMinStage: 11,
    desc: '金の縁取りが輝く、いちばん豪華な船体。', effectLabel: '見た目が いちばん豪華になる', hullColor: 0xa03d2a },
  // --- 大砲 (見た目) ---
  { key: 'cannon_bronze', slot: 'cannon', name: 'ブロンズの大砲', icon: '💣', price: 700,
    desc: '両舷に据えた青銅の大砲。', effectLabel: '見た目が 勇ましくなる' },
  { key: 'cannon_silver', slot: 'cannon', name: '銀の大砲', icon: '💣', chestMinStage: 7,
    desc: '銀色に光る大砲。', effectLabel: '見た目が 勇ましくなる' },
  { key: 'cannon_gold', slot: 'cannon', name: '黄金の大砲', icon: '💣', chestMinStage: 12,
    desc: '両舷に2門ずつ並ぶ黄金の大砲。', effectLabel: '見た目が とても勇ましくなる' },
  // --- 帆 (航行速度) ---
  { key: 'sail_big', slot: 'sail', name: 'おおきな帆', icon: '⛵', price: 600,
    desc: '風をいっぱいに受ける大きな帆。', effectLabel: '航行速度 +10%', speedMult: 1.10 },
  { key: 'sail_stripe', slot: 'sail', name: 'しましま帆', icon: '⛵', chestMinStage: 3,
    desc: '赤い縞模様の帆。遠くからでも目立つ。', effectLabel: '航行速度 +15%', speedMult: 1.15 },
  { key: 'sail_spirit', slot: 'sail', name: '精霊の帆', icon: '🌀', exBaseStage: 5,
    desc: '海の精霊の加護を受けた、水色に透ける帆。', effectLabel: '航行速度 +20%', speedMult: 1.20 },
  // --- 船首像 (航行の助け) ---
  { key: 'figurehead_star', slot: 'figurehead', name: 'ほしの船首像', icon: '⭐', price: 500,
    desc: '星の形の船首像。魚たちが興味を示すらしい。', effectLabel: '魚影に 近づきやすい', fishRadiusMult: 1.6 },
  { key: 'figurehead_whale', slot: 'figurehead', name: 'くじらの船首像', icon: '🐳', chestMinStage: 6,
    desc: 'くじらの形の船首像。海の流れに逆らう力がある。', effectLabel: '海流に 流されにくい', currentResistMult: 0.45 },
  { key: 'figurehead_moon', slot: 'figurehead', name: 'つきの船首像', icon: '🌙', chestMinStage: 10,
    desc: '三日月の形の船首像。月の光で夜の海が見渡せる。', effectLabel: '夜の視界が 広くなる', nightVision: true },
];

function getShipPartDef(key: string): ShipPartDef | null {
  return SHIP_PART_DEFS.find(d => d.key === key) || null;
}

/* ---------------------------------------------------------
   所持・装着の状態 (セーブ対象は sailing.shipParts)
--------------------------------------------------------- */
let shipPartsOwned = new Set<string>();
let shipPartsEquipped: Record<ShipPartSlot, string | null> = { hull: null, cannon: null, sail: null, figurehead: null };
let shipPartsSeenIntro = false;

function shipPartsFeatureOn(): boolean {
  const flags = (window as any).FEATURE_FLAGS;
  return !flags || flags.sailing !== false;
}

function ownsShipPart(key: string): boolean {
  return shipPartsOwned.has(key);
}

/** パーツを手に入れる。すでに持っていたら false。空いているスロットには自動で付ける */
function grantShipPart(key: string): boolean {
  const def = getShipPartDef(key);
  if (!def || shipPartsOwned.has(key)) return false;
  shipPartsOwned.add(key);
  if (!shipPartsEquipped[def.slot]) shipPartsEquipped[def.slot] = key;
  refreshShipParts();
  return true;
}

function equipShipPart(slot: ShipPartSlot, key: string | null): boolean {
  if (key !== null) {
    const def = getShipPartDef(key);
    if (!def || def.slot !== slot || !shipPartsOwned.has(key)) return false;
  }
  shipPartsEquipped[slot] = key;
  refreshShipParts();
  if (typeof (window as any).saveGame === 'function') (window as any).saveGame(false);
  return true;
}

function getEquippedShipParts(): Record<ShipPartSlot, string | null> {
  return { ...shipPartsEquipped };
}

function equippedShipPartDef(slot: ShipPartSlot): ShipPartDef | null {
  const key = shipPartsEquipped[slot];
  return key ? getShipPartDef(key) : null;
}

/* ---------------------------------------------------------
   セーブ (任意項目)。旧セーブ・壊れた項目は「素の船」に倒す
--------------------------------------------------------- */
interface ShipPartsSaveState {
  owned: string[];
  equipped: Record<ShipPartSlot, string | null>;
  seenIntro: boolean;
}

function getShipPartsSaveState(): ShipPartsSaveState {
  return {
    owned: Array.from(shipPartsOwned),
    equipped: { ...shipPartsEquipped },
    seenIntro: shipPartsSeenIntro,
  };
}

function restoreShipPartsSaveState(state: any): void {
  shipPartsOwned = new Set<string>();
  shipPartsEquipped = { hull: null, cannon: null, sail: null, figurehead: null };
  shipPartsSeenIntro = false;
  if (state && typeof state === 'object') {
    if (Array.isArray(state.owned)) {
      state.owned.forEach((k: any) => {
        if (typeof k === 'string' && getShipPartDef(k)) shipPartsOwned.add(k);
      });
    }
    if (state.equipped && typeof state.equipped === 'object') {
      (Object.keys(shipPartsEquipped) as ShipPartSlot[]).forEach(slot => {
        const k = state.equipped[slot];
        if (typeof k === 'string' && shipPartsOwned.has(k)) {
          const def = getShipPartDef(k);
          if (def && def.slot === slot) shipPartsEquipped[slot] = k;
        }
      });
    }
    shipPartsSeenIntro = state.seenIntro === true;
  }
  refreshShipParts();
}

/* ---------------------------------------------------------
   航行への効果 (sailing.ts が window 経由で引く)
--------------------------------------------------------- */
function getShipSailSpeedMult(): number {
  if (!shipPartsFeatureOn()) return 1;
  const def = equippedShipPartDef('sail');
  return def && def.speedMult ? def.speedMult : 1;
}

function getShipCurrentResistMult(): number {
  if (!shipPartsFeatureOn()) return 1;
  const def = equippedShipPartDef('figurehead');
  return def && def.currentResistMult ? def.currentResistMult : 1;
}

function getShipFishRadiusMult(): number {
  if (!shipPartsFeatureOn()) return 1;
  const def = equippedShipPartDef('figurehead');
  return def && def.fishRadiusMult ? def.fishRadiusMult : 1;
}

function hasShipNightVision(): boolean {
  if (!shipPartsFeatureOn()) return false;
  const def = equippedShipPartDef('figurehead');
  return !!(def && def.nightVision);
}

/* ---------------------------------------------------------
   見た目の適用 (成長のあとに呼ぶ。partsGroup にまとめる)
--------------------------------------------------------- */
function shipPartMat(color: number, opts?: Record<string, any>): any {
  return new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85, ...(opts || {}) });
}

function buildCannonVisual(colorHex: number, doubled: boolean): any {
  const g = new THREE.Group();
  const metal = shipPartMat(colorHex, { roughness: 0.45 });
  const wood = shipPartMat(0x6a4a28, { roughness: 0.9 });
  const zs = doubled ? [-0.38, 0.34] : [-0.3];
  zs.forEach(z => {
    [-1, 1].forEach(side => {
      const carriage = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.22), wood);
      carriage.position.set(side * 0.42, 0.43, z);
      g.add(carriage);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.058, 0.36, 8), metal);
      barrel.rotation.z = Math.PI / 2;
      barrel.position.set(side * 0.52, 0.52, z);
      barrel.castShadow = true;
      g.add(barrel);
    });
  });
  return g;
}

function buildFigureheadVisual(def: ShipPartDef): any {
  const g = new THREE.Group();
  const wood = shipPartMat(0x6a4a28, { roughness: 0.9 });
  const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.16), wood);
  bracket.position.set(0, 0.47, -0.98);
  g.add(bracket);
  if (def.key === 'figurehead_star') {
    const shape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 0.17 : 0.075;
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      const px = Math.cos(a) * r, py = Math.sin(a) * r;
      if (i === 0) shape.moveTo(px, py); else shape.lineTo(px, py);
    }
    shape.closePath();
    const star = new THREE.Mesh(
      new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: false }),
      shipPartMat(0xd9a441, { roughness: 0.5 })
    );
    star.position.set(0, 0.58, -1.08);
    star.rotation.y = Math.PI;
    star.castShadow = true;
    g.add(star);
  } else if (def.key === 'figurehead_whale') {
    const blue = shipPartMat(0x5a86c8, { roughness: 0.8 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), blue);
    body.scale.set(0.8, 0.7, 1.5);
    body.position.set(0, 0.44, -1.1);
    body.castShadow = true;
    g.add(body);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.18, 4), blue);
    tail.position.set(0, 0.52, -0.88);
    tail.rotation.x = -1.1;
    g.add(tail);
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), shipPartMat(0xeaf4ff, { roughness: 0.9 }));
    belly.scale.set(0.7, 0.5, 1.3);
    belly.position.set(0, 0.38, -1.1);
    g.add(belly);
  } else if (def.key === 'figurehead_moon') {
    const moon = new THREE.Mesh(
      new THREE.TorusGeometry(0.13, 0.032, 6, 14, 4.1),
      new THREE.MeshStandardMaterial({ color: 0xd9a441, emissive: 0xff9a2a, emissiveIntensity: 0.55, flatShading: true, roughness: 0.5 })
    );
    moon.position.set(0, 0.6, -1.06);
    moon.rotation.z = -0.7;
    moon.castShadow = true;
    g.add(moon);
  }
  return g;
}

function buildShipPartVisual(def: ShipPartDef): any {
  const g = new THREE.Group();
  g.userData.shipPart = def.key;
  if (def.slot === 'cannon') {
    const color = def.key === 'cannon_gold' ? 0xd9a441 : (def.key === 'cannon_silver' ? 0xc9ccd4 : 0x8c6a3f);
    g.add(buildCannonVisual(color, def.key === 'cannon_gold'));
    return g;
  }
  if (def.slot === 'figurehead') {
    g.add(buildFigureheadVisual(def));
    return g;
  }
  if (def.slot === 'hull') {
    const railColor = def.key === 'hull_gold' ? 0xd9a441 : (def.key === 'hull_candy' ? 0xfff3e0 : 0x3f3a44);
    const railMat = shipPartMat(railColor, { roughness: def.key === 'hull_sturdy' ? 0.6 : 0.5 });
    [-0.47, 0.47].forEach(rx => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.07, 1.84), railMat);
      rail.position.set(rx, 0.45, 0);
      g.add(rail);
    });
    if (def.key === 'hull_candy') {
      const candyColors = [0xff8fb8, 0xfffaf0, 0x9fe8c0];
      candyColors.forEach((c, i) => {
        const ball = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), shipPartMat(c, { roughness: 0.6 }));
        ball.position.set(-0.2 + i * 0.2, 0.76, 0.74);
        g.add(ball);
      });
    } else {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.34, 0.05), railMat);
      band.position.set(0, 0.22, -0.98);
      g.add(band);
      if (def.key === 'hull_gold') {
        [-0.28, 0.28].forEach(rx => {
          const glow = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd98a }));
          glow.position.set(rx, 0.62, 0.9);
          g.add(glow);
        });
      }
    }
    return g;
  }
  return null; // 帆は applySailPartVisual で扱う
}

function makeStripedSailMaterial(): any {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 64; canvas.height = 64;
    const c2 = canvas.getContext('2d');
    if (c2) {
      c2.fillStyle = '#fffaf0';
      c2.fillRect(0, 0, 64, 64);
      c2.fillStyle = '#e2543e';
      for (let y = 6; y < 64; y += 16) c2.fillRect(0, y, 64, 7);
      const tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      return new THREE.MeshStandardMaterial({ map: tex, flatShading: true, roughness: 0.95, side: THREE.DoubleSide });
    }
  } catch (e) { /* canvas が使えない環境では単色に倒す */ }
  return shipPartMat(0xffd9d0, { roughness: 0.95, side: THREE.DoubleSide });
}

function applySailPartVisual(boat: any, def: ShipPartDef, partsGroup: any): void {
  const bp = boat.userData.boatParts;
  if (!bp || !bp.sail) return;
  if (def.key === 'sail_big') {
    const overlay = new THREE.Mesh(
      bp.sail.geometry,
      shipPartMat(0xfff3da, { roughness: 0.95, side: THREE.DoubleSide })
    );
    overlay.position.copy(bp.sail.position);
    overlay.position.x += 0.02;
    overlay.rotation.copy(bp.sail.rotation);
    overlay.scale.set(1.32, 1.32, 1);
    const holder = new THREE.Group();
    holder.userData.shipPart = def.key;
    holder.add(overlay);
    partsGroup.add(holder);
    bp.sail.visible = false;
  } else if (def.key === 'sail_stripe') {
    bp.sail.material = makeStripedSailMaterial();
  } else if (def.key === 'sail_spirit') {
    bp.sail.material = new THREE.MeshStandardMaterial({
      color: 0x9fe8e0, emissive: 0x2a7a72, emissiveIntensity: 0.4,
      transparent: true, opacity: 0.88, flatShading: true, roughness: 0.6, side: THREE.DoubleSide,
    });
  }
}

/**
 * 装着中のパーツを船の見た目へ反映する。成長 (applyBoatGrowthTier) のあとに
 * 呼ぶ前提で、帆・船体はまず素の状態へ戻してから付け直す (付け直しで二重にならない)。
 * FEATURE_FLAGS.sailing が OFF のときは素の船に戻す。
 */
function applyShipParts(boat: any, equipped: Record<ShipPartSlot, string | null>): void {
  if (!boat || !boat.userData || !boat.userData.boatParts) return;
  const bp = boat.userData.boatParts;
  if (boat.userData.partsGroup) {
    boat.remove(boat.userData.partsGroup);
    boat.userData.partsGroup = null;
  }
  const baseColors = boat.userData.boatBaseColors || { hull: 0xc85a3a };
  if (bp.hull) bp.hull.material.color.setHex(baseColors.hull);
  if (bp.sail) {
    bp.sail.visible = true;
    if (bp.sail.userData && bp.sail.userData.baseMaterial) bp.sail.material = bp.sail.userData.baseMaterial;
  }
  if (!shipPartsFeatureOn()) return;
  const g = new THREE.Group();
  g.name = 'shipParts';
  let any = false;
  (['hull', 'cannon', 'sail', 'figurehead'] as ShipPartSlot[]).forEach(slot => {
    const key = equipped ? equipped[slot] : null;
    if (!key) return;
    const def = getShipPartDef(key);
    if (!def || def.slot !== slot) return;
    any = true;
    if (slot === 'hull' && def.hullColor && bp.hull) bp.hull.material.color.setHex(def.hullColor);
    if (slot === 'sail') applySailPartVisual(boat, def, g);
    const visual = buildShipPartVisual(def);
    if (visual) g.add(visual);
  });
  if (any) {
    boat.add(g);
    boat.userData.partsGroup = g;
  }
}

/** 港の船 (島シーンの船) へ現在の装着を反映する */
function refreshShipParts(): void {
  const boat = (typeof islandPort !== 'undefined' && islandPort && islandPort.userData)
    ? islandPort.userData.boat : null;
  if (boat) applyShipParts(boat, shipPartsEquipped);
}

/* ---------------------------------------------------------
   カスタマイズ画面 (ムキムキマンの窓口)
--------------------------------------------------------- */
function shipPartSourceLabel(def: ShipPartDef): string {
  if (def.price) return 'ムキムキマンの店';
  if (def.exBaseStage) return '試練のごほうび';
  return '金の宝箱の目玉';
}

function buyShipPart(key: string): boolean {
  const def = getShipPartDef(key);
  if (!def || !def.price || shipPartsOwned.has(key)) return false;
  const coinsNow = typeof (window as any).coins === 'number' ? (window as any).coins : 0;
  if (coinsNow < def.price) {
    if (typeof showToast === 'function') showToast('コインが足りない……');
    return false;
  }
  (window as any).coins = coinsNow - def.price;
  grantShipPart(key);
  if (typeof (window as any).updateCurrencyUI === 'function') (window as any).updateCurrencyUI();
  if (typeof showToast === 'function') showToast(`${def.name} を買った！`);
  if (typeof (window as any).saveGame === 'function') (window as any).saveGame(false);
  return true;
}

function renderShipPartsUI(): void {
  const list = document.getElementById('ship-parts-list');
  const coinsEl = document.getElementById('ship-parts-coins');
  if (!list) return;
  const coinsNow = typeof (window as any).coins === 'number' ? (window as any).coins : 0;
  if (coinsEl) coinsEl.textContent = `所持コイン: ${coinsNow} G`;
  let html = '';
  SHIP_PART_SLOTS.forEach(({ slot, label, icon }) => {
    const equippedKey = shipPartsEquipped[slot];
    html += `<div class="ship-part-slot"><div class="ship-part-slot-title">${icon} ${label}</div>`;
    html += `<div class="ship-part-row${equippedKey === null ? ' is-equipped' : ''}">
      <div class="ship-part-info"><div class="ship-part-name">素のまま</div>
      <div class="ship-part-desc">何も付けない</div></div>
      <div class="ship-part-action">${equippedKey === null
        ? '<button class="btn ship-part-btn" disabled>装備中</button>'
        : `<button class="btn ship-part-btn" data-action="equip" data-slot="${slot}" data-key="">はずす</button>`}</div></div>`;
    SHIP_PART_DEFS.filter(d => d.slot === slot).forEach(def => {
      const owned = shipPartsOwned.has(def.key);
      const equipped = equippedKey === def.key;
      let action = '';
      if (equipped) action = '<button class="btn ship-part-btn" disabled>装備中</button>';
      else if (owned) action = `<button class="btn ship-part-btn" data-action="equip" data-slot="${slot}" data-key="${def.key}">つける</button>`;
      else if (def.price) action = `<button class="btn ship-part-btn" data-action="buy" data-key="${def.key}" ${coinsNow < def.price ? 'disabled' : ''}>買う ${def.price}G</button>`;
      else action = `<span class="ship-part-source">${shipPartSourceLabel(def)}</span>`;
      html += `<div class="ship-part-row${equipped ? ' is-equipped' : ''}">
        <div class="ship-part-info"><div class="ship-part-name">${def.icon} ${def.name}</div>
        <div class="ship-part-desc">${def.desc}</div>
        <div class="ship-part-effect">${def.effectLabel}</div></div>
        <div class="ship-part-action">${action}</div></div>`;
    });
    html += '</div>';
  });
  list.innerHTML = html;
  list.querySelectorAll('button[data-action]').forEach(btn => {
    btn.addEventListener('click', () => {
      const action = btn.getAttribute('data-action');
      const key = btn.getAttribute('data-key') || '';
      const slot = btn.getAttribute('data-slot') as ShipPartSlot | null;
      if (action === 'buy') buyShipPart(key);
      else if (action === 'equip' && slot) equipShipPart(slot, key === '' ? null : key);
      renderShipPartsUI();
    });
  });
}

function openShipPartsUI(): void {
  renderShipPartsUI();
  const closeBtn = document.getElementById('btn-ship-parts-close');
  if (closeBtn && !(closeBtn as any).__shipPartsWired) {
    (closeBtn as any).__shipPartsWired = true;
    closeBtn.addEventListener('click', () => closeShipPartsUI());
  }
  if (typeof openModal === 'function') openModal('ship-parts-modal');
  else {
    const m = document.getElementById('ship-parts-modal');
    if (m) m.style.display = 'flex';
  }
}

function closeShipPartsUI(): void {
  if (typeof closeModal === 'function') closeModal('ship-parts-modal');
  else {
    const m = document.getElementById('ship-parts-modal');
    if (m) m.style.display = 'none';
  }
  if (typeof (window as any).saveGame === 'function') (window as any).saveGame(false);
}

/* ---------------------------------------------------------
   ムキムキマンの会話からの案内 (island-scene.ts が締めに呼ぶ)。
   船移動が未解放・機能OFFなら fallback をそのまま実行する。
--------------------------------------------------------- */
function offerShipPartsAfterTalk(fallback: () => void): void {
  const unlocked = typeof (window as any).isSailingUnlocked === 'function'
    && (window as any).isSailingUnlocked();
  if (!shipPartsFeatureOn() || !unlocked
    || typeof showDialogue !== 'function' || typeof openConfirmDialog !== 'function') {
    fallback();
    return;
  }
  let joined = false;
  try {
    if (typeof (window as any).hasMukimukimanCompanion === 'function') {
      joined = !!(window as any).hasMukimukimanCompanion();
    }
  } catch (e) { /* 判定できなければ未加入の文面にする */ }
  const first = !shipPartsSeenIntro;
  const line = first
    ? (joined
      ? '船の整備なら任せろ！ パーツの付け替えも始めたぜ。船体・大砲・帆・船首像、好きに組めるんだ。'
      : 'おう、船の整備士ムキムキマンだ。パーツの付け替えもやってるぜ。')
    : '船の調子はどうだ？ パーツの付け替えをするか？';
  if (first) shipPartsSeenIntro = true;
  showDialogue([{ name: 'ムキムキマン', text: line }], () => {
    if (typeof (window as any).saveGame === 'function') (window as any).saveGame(false);
    openConfirmDialog({
      message: '船をカスタマイズする？',
      yesLabel: 'カスタマイズする',
      noLabel: 'やめておく',
      onYes: () => { openShipPartsUI(); },
      onNo: () => { fallback(); },
    });
  });
}

(window as any).SHIP_PART_DEFS = SHIP_PART_DEFS;
(window as any).SHIP_PART_SLOTS = SHIP_PART_SLOTS;
(window as any).getShipPartDef = getShipPartDef;
(window as any).ownsShipPart = ownsShipPart;
(window as any).grantShipPart = grantShipPart;
(window as any).equipShipPart = equipShipPart;
(window as any).getEquippedShipParts = getEquippedShipParts;
(window as any).getShipPartsSaveState = getShipPartsSaveState;
(window as any).restoreShipPartsSaveState = restoreShipPartsSaveState;
(window as any).getShipSailSpeedMult = getShipSailSpeedMult;
(window as any).getShipCurrentResistMult = getShipCurrentResistMult;
(window as any).getShipFishRadiusMult = getShipFishRadiusMult;
(window as any).hasShipNightVision = hasShipNightVision;
(window as any).applyShipParts = applyShipParts;
(window as any).refreshShipParts = refreshShipParts;
(window as any).openShipPartsUI = openShipPartsUI;
(window as any).closeShipPartsUI = closeShipPartsUI;
(window as any).offerShipPartsAfterTalk = offerShipPartsAfterTalk;

refreshShipParts();
