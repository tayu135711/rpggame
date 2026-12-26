/* =========================================================
   ship-parts.ts — 船パーツのカスタマイズ (2026/12/06 追加・船移動 Phase 4)

   設計: ~/workspace/ship-sailing-proposal.md 第6章。
   - 窓口は拠点の港の整備士ムキムキマン (island-scene.ts の会話の締めに案内が出る)。
   - スロットは 船体 / 大砲 / 帆 / 船首像 の4つ。
   - 入手: ムキムキマンの店売り (基本パーツ4種) / 金の宝箱の目玉プール
     (maze-generate.ts の CHEST_SPECIAL_POOL。基本4種も 2026/12/08 から
     宝箱でも出る。店は「買えば確実」、宝箱は「運」。未所持のみ出るため
     重複はない) / 試練の報酬箱 (海の精霊)。
   - 効果は航行まわりだけ: 帆=航行速度、船首像=魚影・船体の傷み・夜の視界。
     船体と大砲は見た目専用 (船バトルは 2026/12/06 のユーザー決定で撤廃済みのため、
     戦闘系の効果は付けない)。
   - 見た目は models-scenery.ts の成長 (growthGroup) とは別レイヤーの
     partsGroup にまとめ、付け直しの順序は「成長 → パーツ」で固定する
     (refreshBoatGrowth が成長のあとに refreshShipParts を呼ぶ)。
   - セーブは sailing の任意項目 shipParts に所持・装着を保存する
     (sailing.ts の getSailingSaveState / restoreSailingSaveState 経由)。
     旧セーブは項目なし = 素の船として読む。
   - 旗 (2026/12/06 追加): 図鑑に登録した (捕獲した) キャラを旗に出せる。
     旗の布にキャラの絵柄 (図鑑と同じ撮影画像) を出し、見た目だけの変更。
     選択は shipParts.flagChar に保存し、旧セーブは素の旗に落ちる。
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
  bossRushReward?: boolean; // 20連戦制覇報酬 (入手先表示用)
  speedMult?: number;      // 帆: 航行速度の倍率
  fishRadiusMult?: number; // 船首像: 魚影スポットの判定半径の倍率
  hullDamageMult?: number; // 船首像: 岩にぶつかったときの船体の傷みの倍率 (小さいほど傷みにくい)
  nightVision?: boolean;   // 船首像: 夜の航行フォグを広げる
  hullColor?: number;      // 船体: 船体の色
}

const SHIP_PART_DEFS: ShipPartDef[] = [
  // --- 船体 (見た目) ---
  { key: 'hull_sturdy', slot: 'hull', name: 'かっちり船体', icon: '🛡️', price: 800,
    desc: '鉄の帯で固めた、たのもしい船体。', effectLabel: '見た目が たくましくなる', hullColor: 0x9c4526 },
  { key: 'hull_candy', slot: 'hull', name: 'キャンディ船体', icon: '🍬', price: 1000,
    desc: 'ピンク色の、甘い見た目の船体。', effectLabel: '見た目が かわいくなる', hullColor: 0xf28bb4 },
  { key: 'hull_gold', slot: 'hull', name: '黄金づくりの船体', icon: '👑', price: 2000,
    desc: '金の縁取りが輝く、いちばん豪華な船体。', effectLabel: '見た目が いちばん豪華になる', hullColor: 0xa03d2a },
  // --- 大砲 (見た目) ---
  { key: 'cannon_bronze', slot: 'cannon', name: 'ブロンズの大砲', icon: '💣', price: 700,
    desc: '両舷に据えた青銅の大砲。', effectLabel: '見た目が 勇ましくなる' },
  { key: 'cannon_silver', slot: 'cannon', name: '銀の大砲', icon: '💣', price: 1200,
    desc: '銀色に光る大砲。', effectLabel: '見た目が 勇ましくなる' },
  { key: 'cannon_gold', slot: 'cannon', name: '黄金の大砲', icon: '💣', price: 2000,
    desc: '両舷に2門ずつ並ぶ黄金の大砲。', effectLabel: '見た目が とても勇ましくなる' },
  // --- 帆 (航行速度) ---
  { key: 'sail_big', slot: 'sail', name: 'おおきな帆', icon: '⛵', price: 600,
    desc: '風をいっぱいに受ける大きな帆。', effectLabel: '航行速度 +10%', speedMult: 1.10 },
  { key: 'sail_stripe', slot: 'sail', name: 'しましま帆', icon: '⛵', price: 1000,
    desc: '赤い縞模様の帆。遠くからでも目立つ。', effectLabel: '航行速度 +15%', speedMult: 1.15 },
  { key: 'sail_spirit', slot: 'sail', name: '精霊の帆', icon: '🌀', exBaseStage: 5,
    desc: '海の精霊の加護を受けた、水色に透ける帆。', effectLabel: '航行速度 +20%', speedMult: 1.20 },
  // --- 船首像 (航行の助け) ---
  { key: 'figurehead_star', slot: 'figurehead', name: 'ほしの船首像', icon: '⭐', price: 500,
    desc: '星の形の船首像。魚たちが興味を示すらしい。', effectLabel: '魚影に 近づきやすい', fishRadiusMult: 1.6 },
  { key: 'figurehead_whale', slot: 'figurehead', name: 'くじらの船首像', icon: '🐳', price: 1000,
    desc: 'くじらの形の船首像。丈夫な作りで、岩にぶつかっても船体が傷みにくい。', effectLabel: '岩の傷みが 半分になる', hullDamageMult: 0.5 },
  { key: 'figurehead_moon', slot: 'figurehead', name: 'つきの船首像', icon: '🌙', price: 1500,
    desc: '三日月の形の船首像。月の光で夜の海が見渡せる。', effectLabel: '夜の視界が 広くなる', nightVision: true },
  // 2026/12/09 追加(ボスラッシュ20連戦): 制覇限定。price/chestMinStage/exBaseStage を
  // 付けないことで店・金の宝箱・試練の入手経路に入らない。効果は船首像3種の全部入り。
  // --- 食べ物カスタマイズ (2026/12/13 追加) ---
  { key: 'hull_bread', slot: 'hull', name: 'パンの船体', icon: '🍞', price: 900,
    desc: 'こんがり焼けたパンの船体。いい匂いがする。', effectLabel: '見た目が おいしそうになる', hullColor: 0xd9a05b },
  { key: 'sail_nori', slot: 'sail', name: 'のりの帆', icon: '🍙', price: 800,
    desc: '大きなのりを張った帆。風をしっかり受ける。', effectLabel: '航行速度 +15%', speedMult: 1.15 },
  { key: 'figurehead_onigiri', slot: 'figurehead', name: 'おにぎりの船首像', icon: '🍙', price: 700,
    desc: '大きなおにぎりの船首像。魚たちが寄ってくるらしい。', effectLabel: '魚影に 近づきやすい', fishRadiusMult: 1.6 },
  { key: 'figurehead_gate', slot: 'figurehead', name: 'しんかいの門の船首像', icon: '⛩️', bossRushReward: true,
    desc: '20連戦を制覇した証。金色の門が船の進む先を照らす。',
    effectLabel: '魚影・岩の傷み軽減・夜の視界 ぜんぶ入り',
    fishRadiusMult: 1.6, hullDamageMult: 0.5, nightVision: true },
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
let shipFlagCharName: string | null = null; // 旗に出すキャラ (図鑑登録済みの種族名)。null = 素の旗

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
  flagChar?: string | null; // 旗に出すキャラの種族名 (任意項目。旧セーブは素の旗)
}

function getShipPartsSaveState(): ShipPartsSaveState {
  return {
    owned: Array.from(shipPartsOwned),
    equipped: { ...shipPartsEquipped },
    seenIntro: shipPartsSeenIntro,
    flagChar: shipFlagCharName,
  };
}

function restoreShipPartsSaveState(state: any): void {
  shipPartsOwned = new Set<string>();
  shipPartsEquipped = { hull: null, cannon: null, sail: null, figurehead: null };
  shipPartsSeenIntro = false;
  shipFlagCharName = null;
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
    // 旗のキャラは種族名の実在だけをここで確かめる (図鑑登録の判定は
    // 選ぶときに setShipFlagChar が行う。セーブ読み込み時は図鑑側の
    // 復元がまだ済んでいない順序のため、ここでは登録済みかを見ない)。
    if (typeof state.flagChar === 'string' && findShipFlagSpecies(state.flagChar)) {
      shipFlagCharName = state.flagChar;
    }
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

function getShipHullDamageMult(): number {
  if (!shipPartsFeatureOn()) return 1;
  const def = equippedShipPartDef('figurehead');
  return def && def.hullDamageMult ? def.hullDamageMult : 1;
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
   旗のキャラ (図鑑に登録したキャラを旗に出す。見た目だけ)
--------------------------------------------------------- */
function shipFlagSpeciesList(): any[] {
  const list = (window as any).ENEMY_TYPES;
  return Array.isArray(list) ? list : [];
}

function findShipFlagSpecies(name: string): any | null {
  return shipFlagSpeciesList().find((t: any) => t && t.name === name) || null;
}

function shipFlagCaughtNames(): Set<string> {
  try {
    if (typeof caughtMonsters !== 'undefined' && caughtMonsters) return caughtMonsters;
  } catch (e) { /* 図鑑側が未初期化の環境では空に倒す */ }
  return new Set<string>();
}

/** 旗に出せるキャラの一覧 (図鑑に登録済みの種族だけ。図鑑の並び順) */
function getShipFlagCandidates(): Array<{ name: string; color: number }> {
  const caught = shipFlagCaughtNames();
  return shipFlagSpeciesList()
    .filter((t: any) => t && typeof t.name === 'string' && caught.has(t.name))
    .map((t: any) => ({ name: t.name, color: typeof t.color === 'number' ? t.color : 0xc8362a }));
}

function getShipFlagChar(): string | null {
  return shipFlagCharName;
}

/** 旗のキャラを選ぶ。null は素の旗。図鑑未登録のキャラは選べない */
function setShipFlagChar(name: string | null): boolean {
  if (name !== null) {
    if (!findShipFlagSpecies(name)) return false;
    if (!shipFlagCaughtNames().has(name)) return false;
  }
  shipFlagCharName = name;
  refreshShipParts();
  if (typeof (window as any).saveGame === 'function') (window as any).saveGame(false);
  return true;
}

const SHIP_FLAG_BASE_COLOR = 0xc8362a; // 素の旗の色 (models-scenery.ts の flagMat と同じ)
const SHIP_FLAG_CHAR_SCALE = 2.85;     // キャラ旗は絵柄が読めるよう大きくする (2026/12/07: 1.9→2.85、従来の1.5倍)
const SHIP_FLAG_CHAR_SCALE_OLD = 1.9;  // 拡大前のキャラ倍率 (旗の下端の高さを従来とそろえる基準)
const SHIP_FLAG_HALF_HEIGHT = 0.09;    // 旗メッシュ (PlaneGeometry 高さ0.18) の半分
const shipFlagMaterialCache = new Map<string, any>();

function shipFlagColorCss(hex: number): string {
  return '#' + (hex >>> 0).toString(16).padStart(6, '0');
}

/**
 * キャラ旗の布のマテリアルを作る。種族の色の布に、図鑑と同じ撮影画像
 * (getMonsterTypeIconUrl) を丸い紋章の中へ描く。撮影が使えない環境では
 * 名前の頭文字の紋章に倒す。種族ごとに1回だけ作って使い回す。
 */
function buildShipFlagMaterial(species: any): any {
  // loop12: 仮姿アイコンで作った旗を固定しない。確定アイコンで作った
  // ものだけ使い回し、仮の間はアイコンが変わったら作り直す(同じ仮姿・
  // 空アイコンの間は使い回して増殖させない)。
  let iconUrl = '';
  try {
    if (typeof (window as any).getMonsterTypeIconUrl === 'function') {
      iconUrl = (window as any).getMonsterTypeIconUrl(species, false) || '';
    }
  } catch (e) { iconUrl = ''; }
  const confirmedIcon = !!(iconUrl && species._dexIconUrl === iconUrl);
  const cached = shipFlagMaterialCache.get(species.name);
  if (cached && (cached.confirmed || cached.iconUrl === iconUrl)) return cached.material;
  const colorHex = typeof species.color === 'number' ? species.color : SHIP_FLAG_BASE_COLOR;
  let material: any = null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 336;
    const c2 = canvas.getContext('2d');
    if (!c2) throw new Error('no 2d context');
    const drawBase = () => {
      c2.fillStyle = shipFlagColorCss(colorHex);
      c2.fillRect(0, 0, 512, 336);
      c2.strokeStyle = '#d9a441';
      c2.lineWidth = 20;
      c2.strokeRect(10, 10, 492, 316);
      c2.beginPath();
      c2.arc(256, 168, 124, 0, Math.PI * 2);
      c2.fillStyle = '#fffaf0';
      c2.fill();
      c2.strokeStyle = '#d9a441';
      c2.lineWidth = 10;
      c2.stroke();
    };
    drawBase();
    // 撮影画像が届くまでの仮の紋章 (名前の頭文字)
    c2.fillStyle = '#5a3a1a';
    c2.font = 'bold 128px sans-serif';
    c2.textAlign = 'center';
    c2.textBaseline = 'middle';
    c2.fillText(String(species.name).charAt(0), 256, 176);
    const tex = new THREE.CanvasTexture(canvas);
    material = new THREE.MeshStandardMaterial({
      map: tex, flatShading: true, roughness: 0.9, side: THREE.DoubleSide,
    });
    // 図鑑の撮影画像を紋章の中へ描く (dataURL なので読み込みはすぐ終わる)
    if (iconUrl && typeof Image !== 'undefined') {
      const img = new Image();
      img.onload = () => {
        try {
          drawBase();
          c2.save();
          c2.beginPath();
          c2.arc(256, 168, 120, 0, Math.PI * 2);
          c2.clip();
          // 2026/12/09 変更: 撮影画像はキャラがほぼ全面に写るため、円の直径
          // (240) より大きく描くと顔の端が切れる。画像全体が円に収まる
          // 大きさ (238) で描き、イラスト全体が見えるようにする。
          c2.drawImage(img, 256 - 119, 168 - 119, 238, 238);
          c2.restore();
          c2.beginPath();
          c2.arc(256, 168, 124, 0, Math.PI * 2);
          c2.strokeStyle = '#d9a441';
          c2.lineWidth = 10;
          c2.stroke();
          tex.needsUpdate = true;
        } catch (e) { /* 描けなければ頭文字の紋章のまま */ }
      };
      img.src = iconUrl;
    }
  } catch (e) {
    material = null;
  }
  if (!material) {
    material = new THREE.MeshStandardMaterial({
      color: colorHex, flatShading: true, roughness: 0.9, side: THREE.DoubleSide,
    });
  }
  shipFlagMaterialCache.set(species.name, { material, iconUrl, confirmed: confirmedIcon });
  return material;
}

/** 旗の中心Yの基準 (applyBoatGrowthTier が付ける位置と合わせる) */
function shipFlagBaseY(lv: number): number {
  if (lv < 1) return 2.15;
  const mastTop = 0.35 + 1.7 * (lv >= 3 ? 1.35 : 1.18);
  return mastTop + 0.14;
}

/** 成長部品の旗の縁取り・紋章グループ (applyBoatGrowthTier の flagTrim) */
function shipFlagTrimGroup(boat: any): any {
  const g = boat && boat.userData ? boat.userData.growthGroup : null;
  if (!g || !g.children) return null;
  return g.children.find((c: any) => c.userData && c.userData.growthPart === 'flagTrim') || null;
}

/** 旗の中心Yを動かし、縁取り・紋章も同じ高さへ追従させる */
function setShipFlagCenterY(boat: any, y: number): void {
  const bp = boat.userData.boatParts;
  bp.flag.position.y = y;
  const trim = shipFlagTrimGroup(boat);
  if (trim) trim.children.forEach((c: any) => { c.position.y = y; });
}

/** 旗を素の状態 (成長段階ぶんの大きさ・素のマテリアル) へ戻す */
function resetShipFlagVisual(boat: any): void {
  const bp = boat && boat.userData ? boat.userData.boatParts : null;
  if (!bp || !bp.flag) return;
  const flag = bp.flag;
  if (!flag.userData.baseMaterial) flag.userData.baseMaterial = flag.material;
  flag.material = flag.userData.baseMaterial;
  const lv = typeof boat.userData.growthLevel === 'number' ? boat.userData.growthLevel : 0;
  const baseScale = lv >= 1 ? 1.5 : 1; // applyBoatGrowthTier の旗の倍率と合わせる
  flag.scale.set(baseScale, baseScale, 1);
  setShipFlagCenterY(boat, shipFlagBaseY(lv));
}

/** 選んだキャラを旗へ出す (applyShipParts の最後に呼ぶ) */
function applyShipFlagVisual(boat: any): void {
  const bp = boat && boat.userData ? boat.userData.boatParts : null;
  if (!bp || !bp.flag || !shipFlagCharName) return;
  const species = findShipFlagSpecies(shipFlagCharName);
  if (!species) return;
  const flag = bp.flag;
  if (!flag.userData.baseMaterial) flag.userData.baseMaterial = flag.material;
  flag.material = buildShipFlagMaterial(species);
  const lv = typeof boat.userData.growthLevel === 'number' ? boat.userData.growthLevel : 0;
  const growthScale = lv >= 1 ? 1.5 : 1;
  const scale = growthScale * SHIP_FLAG_CHAR_SCALE;
  flag.scale.set(scale, scale, 1);
  // 大きくしたぶん中心を持ち上げ、旗の下端を従来のキャラ旗とそろえる
  // (下端が帆へかぶらないようにする)
  const lift = SHIP_FLAG_HALF_HEIGHT * growthScale * (SHIP_FLAG_CHAR_SCALE - SHIP_FLAG_CHAR_SCALE_OLD);
  setShipFlagCenterY(boat, shipFlagBaseY(lv) + lift);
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
  } else if (def.key === 'figurehead_gate') {
    // 2026/12/09 追加(ボスラッシュ20連戦): 金色の門(輪+柱+光の玉)
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xd9a441, emissive: 0xff9a2a, emissiveIntensity: 0.55, flatShading: true, roughness: 0.45 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.03, 6, 18), goldMat);
    ring.position.set(0, 0.62, -1.06);
    ring.castShadow = true;
    g.add(ring);
    [-0.18, 0.18].forEach(px => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.3, 0.045), goldMat);
      post.position.set(px, 0.55, -1.06);
      post.castShadow = true;
      g.add(post);
    });
    const orb = new THREE.Mesh(
      new THREE.SphereGeometry(0.045, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.95 })
    );
    orb.position.set(0, 0.62, -1.06);
    g.add(orb);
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
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.07, 1.3), railMat);
      rail.position.set(rx, 0.50, 0.05);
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
  resetShipFlagVisual(boat);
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
  applyShipFlagVisual(boat);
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
  // 2026/12/09 追加(ボスラッシュ20連戦): 制覇報酬の入手先
  if (def.bossRushReward) return '20連戦制覇';
  // 2026/12/08 変更: 基本パーツは店と金の宝箱の両方で手に入る
  if (def.price && def.chestMinStage) return 'ムキムキマンの店 / 金の宝箱';
  if (def.price) return 'ムキムキマンの店';
  if (def.exBaseStage) return '試練のごほうび';
  return '金の宝箱の目玉';
}


/* 改良演出 (2026/12/17 承認仕様): 大きな部位を買って付け替えたときだけ
   整備士の改良モーションを自動で出す。専用ボタンは増やさない。
   購入確定とセーブが済んでから再生し、セーブ失敗時は出さない。
   タップで飛ばせ、スキップ・終了・画面離脱で同じ後片付けをする。 */
const SHIP_UPGRADE_FX_SLOTS: ShipPartSlot[] = ['hull', 'sail', 'figurehead', 'cannon'];
let shipUpgradeFxTimer: number | null = null;
// 2026/12/26追加(周DL): セーブ置き換えの世代。購入確認・案内会話の
// 終了処理が置き換え前の冒険の購入・画面表示を置き換え後の冒険へ
// 成立させないための印。
let shipPartsSaveEpoch = 0;
function shipUpgradeFxCleanup(): void {
  if (shipUpgradeFxTimer !== null) { clearTimeout(shipUpgradeFxTimer); shipUpgradeFxTimer = null; }
  const el = document.getElementById('ship-upgrade-fx');
  if (el) el.remove();
}
function playShipUpgradeFx(partName: string): void {
  shipUpgradeFxCleanup();
  const stage = document.getElementById('ship-parts-stage');
  if (!stage) return;
  const el = document.createElement('div');
  el.id = 'ship-upgrade-fx';
  el.setAttribute('role', 'button');
  el.setAttribute('aria-label', '改良演出を飛ばす');
  el.innerHTML = `<div class="ship-fx-mechanic">🔧</div><div class="ship-fx-sparks">✦ ✧ ✦</div><div class="ship-fx-text">整備士が ${partName} を取り付け中…（タップで飛ばす）</div>`;
  el.addEventListener('click', shipUpgradeFxCleanup);
  stage.appendChild(el);
  shipUpgradeFxTimer = window.setTimeout(shipUpgradeFxCleanup, 1800);
}
function maybePlayShipUpgradeFx(slot: ShipPartSlot, key: string | null): void {
  if (!key || !SHIP_UPGRADE_FX_SLOTS.includes(slot)) return;
  const def = getShipPartDef(key);
  if (def) playShipUpgradeFx(def.name);
}

function buyShipPart(key: string): boolean {
  const def = getShipPartDef(key);
  if (!def || !def.price || shipPartsOwned.has(key)) return false;
  const coinsNow = typeof (window as any).coins === 'number' ? (window as any).coins : 0;
  if (coinsNow < def.price) {
    if (typeof showToast === 'function') showToast('コインが足りない……');
    return false;
  }
  // 2026/12/26修正(周DL): 確認を開いた後にセーブが置き換わったら、
  // 置き換え前の確認で置き換え後の冒険の購入を成立させない。
  const epochAtBuy = shipPartsSaveEpoch;
  const doBuyShipPart = (): boolean => {
    if (shipPartsSaveEpoch !== epochAtBuy) return false;
    // 確認中に条件が変わっていたら買わない(再チェック)
    const now = typeof (window as any).coins === 'number' ? (window as any).coins : 0;
    if (shipPartsOwned.has(key) || now < def.price!) return false;
    (window as any).coins = now - def.price!;
    grantShipPart(key);
    if (typeof (window as any).updateCurrencyUI === 'function') (window as any).updateCurrencyUI();
    if (typeof showToast === 'function') showToast(`${def.name} を買った！`);
    equipShipPart(def.slot, key);
    const saved = typeof (window as any).saveGame !== 'function' || (window as any).saveGame(false) !== false;
    if (saved) maybePlayShipUpgradeFx(def.slot, key);
    return true;
  };
  // 2026/12/10 誤タップ点検: 500〜800コインの船パーツ購入は確認を挟む。
  // 確認UIが無い環境では従来どおり即購入する。
  if (typeof (window as any).openConfirmDialog !== 'function') return doBuyShipPart();
  const opened = (window as any).openConfirmDialog({
    id: 'ship-part-buy-confirm',
    message: `${def.name}を ${def.price}コインで買いますか？\n（所持金 ${coinsNow}コイン → ${coinsNow - def.price}コイン）`,
    yesLabel: '買う',
    noLabel: 'やめる',
    initialFocus: 'no',
    keyboardFollowsFocus: true,
    onYes: () => { if (doBuyShipPart()) { renderShipPartsUI(); refreshShipPreviewBoat(); } },
  });
  if (!opened && typeof showToast === 'function') showToast('いま 確認中だよ');
  return opened;
}

/* ---------------------------------------------------------
   カスタマイズ画面の刷新 (2026/12/07)
   船のプレビューを中心に置き、部位スロットを船の周りに配置する
   (スライムもりもり3の船カスタマイズ画面の形を参考。素材は自前)。
   スロットを選ぶとその部位のパーツ一覧が下に開き、付け替えると
   プレビュー・性能表示・ムキムキマンのひとことがその場で変わる。
   購入・付け替えの流れとセーブ形式 (shipParts / flagChar) は従来のまま。
--------------------------------------------------------- */
type ShipCustomizeSlot = ShipPartSlot | 'flag';

const SHIP_CUSTOMIZE_SLOTS: Array<{ slot: ShipCustomizeSlot; label: string; icon: string; posClass: string }> = [
  { slot: 'flag', label: '旗', icon: '🚩', posClass: 'slot-flag' },
  { slot: 'sail', label: '帆', icon: '⛵', posClass: 'slot-sail' },
  { slot: 'figurehead', label: '船首像', icon: '🗿', posClass: 'slot-figurehead' },
  { slot: 'cannon', label: '大砲', icon: '💣', posClass: 'slot-cannon' },
  { slot: 'hull', label: '船体', icon: '🚢', posClass: 'slot-hull' },
];

let shipPartsSelectedSlot: ShipCustomizeSlot = 'hull';

function shipCustomizeSlotLabel(slot: ShipCustomizeSlot): string {
  const found = SHIP_CUSTOMIZE_SLOTS.find(s => s.slot === slot);
  return found ? found.label : slot;
}

function shipCustomizeEquippedName(slot: ShipCustomizeSlot): string {
  if (slot === 'flag') return shipFlagCharName || '素の旗';
  const def = equippedShipPartDef(slot);
  return def ? def.name : '素のまま';
}

/** 性能表示の行 (表示のみ。数値の変更はしない) */
interface ShipPerfRow { label: string; value: string; active: boolean }
function getShipPartsPerfRows(): ShipPerfRow[] {
  const speed = getShipSailSpeedMult();
  const fish = getShipFishRadiusMult();
  const hullDmg = getShipHullDamageMult();
  const night = hasShipNightVision();
  return [
    { label: '航行速度', value: speed > 1 ? `+${Math.round((speed - 1) * 100)}%` : 'ふつう', active: speed > 1 },
    { label: '魚影', value: fish > 1 ? '近づきやすい' : 'ふつう', active: fish > 1 },
    { label: '船体', value: hullDmg < 1 ? '傷みにくい' : 'ふつう', active: hullDmg < 1 },
    { label: '夜の視界', value: night ? '広い' : 'ふつう', active: night },
  ];
}

/** ムキムキマンのひとこと (選んでいる部位の構成への短いコメント) */
function shipPartsCommentFor(slot: ShipCustomizeSlot): string {
  if (slot === 'flag') {
    return shipFlagCharName
      ? `「${shipFlagCharName}」の旗はいい顔してるぜ。港でも目立つぞ`
      : '集めたキャラを旗に出せるぜ。ずかんに登録したキャラから選んでくれ';
  }
  const def = equippedShipPartDef(slot);
  if (!def) {
    const bare: Record<ShipPartSlot, string> = {
      hull: '素の船体も悪くないが、色を変えると港で目立つぜ',
      cannon: '大砲は見た目だけだが、付けると勇ましくなるぜ',
      sail: '帆を替えると船が速くなる。遠出が楽になるぜ',
      figurehead: '船首像は航行の助けになる。海に合わせて選んでくれ',
    };
    return bare[slot];
  }
  const lines: Record<string, string> = {
    hull_sturdy: 'かっちり船体はたのもしい見た目だ。鉄の帯が効いてるぜ',
    hull_candy: 'キャンディ船体は甘い色だな。かわいさは正義だぜ',
    hull_gold: '黄金づくりの船体は目立つな。港で自慢できるぜ',
    cannon_bronze: 'ブロンズの大砲で勇ましくなった。両舷が締まるぜ',
    cannon_silver: '銀の大砲は光り方が上品だ。いい腕前だぜ',
    cannon_gold: '黄金の大砲が2門ずつ並ぶと迫力が違うぜ',
    sail_big: 'おおきな帆は風をいっぱいに受ける。頼もしいぜ',
    sail_stripe: 'しましま帆は目立つし速い。いい組み合わせだ',
    sail_spirit: '精霊の帆は風の乗りが違うぜ。海を駆けるのが楽しみだな',
    figurehead_star: 'ほしの船首像は魚を寄せる。釣りがはかどるぞ',
    figurehead_whale: 'くじらの船首像は岩に強い。ぶつけても傷みが半分だぜ',
    figurehead_moon: 'つきの船首像があれば、夜の海も怖くないぜ',
  };
  return lines[def.key] || 'いい組み合わせだ。その調子で組んでくれ';
}

/* ---------------------------------------------------------
   船プレビュー (専用の小さなレンダラ。モーダルを閉じたら破棄する)
   船本体は models-scenery.ts の港の船と同じ構成で組み立て、
   applyShipParts がそのまま使える形 (boatParts 等) にする。
--------------------------------------------------------- */
function buildShipPreviewBoat(): any {
  const hullMat = new THREE.MeshStandardMaterial({ color: 0xc85a3a, flatShading: true, roughness: 0.8 });
  const deckMat = new THREE.MeshStandardMaterial({ color: 0xe8c99a, flatShading: true, roughness: 0.85 });
  const mastMat = new THREE.MeshStandardMaterial({ color: 0x7a5230, flatShading: true, roughness: 0.9 });
  const sailMat = new THREE.MeshStandardMaterial({ color: 0xfffaf0, flatShading: true, roughness: 0.95, side: THREE.DoubleSide });
  const flagMat = new THREE.MeshStandardMaterial({ color: 0xc8362a, flatShading: true, side: THREE.DoubleSide });
  const keelMat = new THREE.MeshStandardMaterial({ color: 0x6a4a28, flatShading: true, roughness: 0.9 });

  const boat = new THREE.Group();
  const { hull, keel } = buildBoatHullMeshes(hullMat, keelMat);
  boat.add(hull);
  boat.add(keel);
  const deck = buildBoatDeckMesh(deckMat);
  boat.add(deck);
  [-0.46, 0.46].forEach((rx: number) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1.3), keelMat);
    rail.position.set(rx, 0.47, 0.05);
    boat.add(rail);
  });
  const sternDeck = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.18, 0.32), deckMat);
  sternDeck.position.set(0, 0.48, 0.72);
  boat.add(sternDeck);
  const sternRoof = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.05, 0.38), hullMat);
  sternRoof.position.set(0, 0.60, 0.72);
  boat.add(sternRoof);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.7, 6), mastMat);
  mast.position.set(0, 1.2, 0.1);
  boat.add(mast);
  const sailShape = new THREE.Shape();
  sailShape.moveTo(0, 0.7);
  sailShape.lineTo(0, -0.7);
  sailShape.lineTo(0.62, -0.5);
  sailShape.closePath();
  const sail = new THREE.Mesh(new THREE.ShapeGeometry(sailShape), sailMat);
  sail.position.set(0.03, 1.55, 0.1);
  sail.rotation.y = Math.PI / 2;
  boat.add(sail);
  const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.68, 6), mastMat);
  boom.position.set(0.03, 0.95, -0.21);
  boom.rotation.x = -1.25;
  boat.add(boom);
  const bowsprit = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 0.85, 6), mastMat);
  bowsprit.position.set(0, 0.52, -1.12);
  bowsprit.rotation.x = -0.62;
  boat.add(bowsprit);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.18), flagMat);
  flag.position.set(0, 2.15, 0.1);
  boat.add(flag);

  boat.userData.boatParts = { mast, sail, flag, hull, deck };
  boat.userData.boatBaseColors = { hull: 0xc85a3a };
  sail.userData.baseMaterial = sailMat;
  boat.userData.growthGroup = null;
  boat.userData.growthLevel = 0;
  boat.userData.partsGroup = null;
  return boat;
}

interface ShipPreviewState {
  renderer: any; scene: any; camera: any; boat: any; sea: any;
  canvas: HTMLCanvasElement; raf: number; startedAt: number; reduced: boolean;
  angle: number; dragging: boolean; lastX: number; userAngle: number | null;
}
let shipPreview: ShipPreviewState | null = null;
let shipPreviewResizeHandler: (() => void) | null = null;

function shipPreviewDisposeObject(obj: any): void {
  if (!obj) return;
  obj.traverse((o: any) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: any) => {
      if (m && m.map && typeof m.map.dispose === 'function') m.map.dispose();
      if (m) m.dispose();
    });
  });
}

function shipPreviewFrameCamera(st: ShipPreviewState): void {
  const box = new THREE.Box3().setFromObject(st.boat);
  const size = new THREE.Vector3(); box.getSize(size);
  const center = new THREE.Vector3(); box.getCenter(center);
  const fov = st.camera.fov * Math.PI / 180;
  const aspect = Math.max(0.3, st.camera.aspect);
  const distV = (size.y / 2) / Math.tan(fov / 2);
  const distH = (size.x / 2) / (Math.tan(fov / 2) * aspect);
  const dist = Math.max(distV, distH, size.z * 0.9) * 1.05; // loop11: 0.92は収まる距離より寄り旗の上部が切れていた
  const ang = st.angle;
  st.camera.position.set(
    center.x + Math.sin(ang) * dist,
    center.y + size.y * 0.35,
    center.z + Math.cos(ang) * dist
  );
  st.camera.lookAt(center.x, center.y, center.z);
  st.camera.updateProjectionMatrix();
}

function shipPreviewResize(): void {
  const st = shipPreview;
  if (!st) return;
  const host = st.canvas.parentElement;
  const w = Math.max(60, host ? host.clientWidth : 320);
  const h = Math.max(60, host ? host.clientHeight : 240);
  st.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  st.renderer.setSize(w, h, false);
  st.camera.aspect = w / h;
  shipPreviewFrameCamera(st);
}

function shipPreviewTick(now: number): void {
  const st = shipPreview;
  if (!st) return;
  // closeShipPartsUI 以外の経路 (場面遷移の強制クローズ等) でモーダルが
  // 閉じられた場合も、プレビューだけ回り続けないようここで止める
  const modal = document.getElementById('ship-parts-modal');
  if (!modal || modal.style.display === 'none') { stopShipPreview(); return; }
  const t = (now - st.startedAt) / 1000;
  if (st.userAngle !== null) {
    st.angle = st.userAngle;
  } else if (st.reduced) {
    st.angle = Math.PI - 1.0;
  } else {
    st.angle = Math.PI - 1.0 + Math.sin(t * 0.45) * 0.3;
  }
  if (!st.reduced) {
    st.boat.position.y = Math.sin(t * 1.6) * 0.03;
    st.boat.rotation.z = Math.sin(t * 1.1) * 0.02;
  }
  shipPreviewFrameCamera(st);
  st.renderer.render(st.scene, st.camera);
  st.raf = requestAnimationFrame(shipPreviewTick);
}

/** プレビューの船へ現在の装着を反映する (成長 → パーツの順序は本編と同じ) */
function refreshShipPreviewBoat(): void {
  const st = shipPreview;
  if (!st) return;
  if (typeof (window as any).applyBoatGrowthTier === 'function') {
    const level = typeof (window as any).getIslandExpansionLevel === 'function'
      ? (window as any).getIslandExpansionLevel() : 0;
    (window as any).applyBoatGrowthTier(st.boat, level);
  }
  applyShipParts(st.boat, shipPartsEquipped);
  shipPreviewFrameCamera(st);
}

function startShipPreview(): boolean {
  stopShipPreview();
  const canvas = document.getElementById('ship-parts-preview-canvas') as HTMLCanvasElement | null;
  const fallback = document.getElementById('ship-parts-preview-fallback');
  if (!canvas) return false;
  try {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setClearColor(0x000000, 0);
    if (typeof (window as any).gameRuntime?.registerWebglContext === 'function') (window as any).gameRuntime.registerWebglContext('船プレビュー', canvas);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0xbfe3ff, 0.85));
    const sun = new THREE.DirectionalLight(0xffffff, 0.4);
    sun.position.set(2, 4, 3);
    scene.add(sun);
    const sea = new THREE.Mesh(
      new THREE.CircleGeometry(2.6, 28),
      new THREE.MeshStandardMaterial({ color: 0x3f9fd8, flatShading: true, roughness: 0.7 })
    );
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = -0.18;
    scene.add(sea);
    const boat = buildShipPreviewBoat();
    scene.add(boat);
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40);
    const reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const now = performance.now();
    shipPreview = { renderer, scene, camera, boat, sea, canvas, raf: 0, startedAt: now, reduced, angle: Math.PI - 1.0, dragging: false, lastX: 0, userAngle: null };
    refreshShipPreviewBoat();
    shipPreviewResize();
    shipPreview.raf = requestAnimationFrame(shipPreviewTick);
    shipPreviewResizeHandler = () => shipPreviewResize();
    window.addEventListener('resize', shipPreviewResizeHandler);
    canvas.addEventListener('pointerdown', shipPreviewPointerDown);
    canvas.addEventListener('pointermove', shipPreviewPointerMove);
    canvas.addEventListener('pointerup', shipPreviewPointerUp);
    canvas.addEventListener('pointercancel', shipPreviewPointerUp);
    canvas.addEventListener('pointerleave', shipPreviewPointerUp);
    if (fallback) fallback.hidden = true;
    canvas.style.display = '';
    return true;
  } catch (e) {
    stopShipPreview();
    if (fallback) fallback.hidden = false;
    canvas.style.display = 'none';
    return false;
  }
}

function shipPreviewPointerDown(ev: PointerEvent): void {
  const st = shipPreview;
  if (!st) return;
  st.dragging = true;
  st.lastX = ev.clientX;
  if (st.userAngle === null) st.userAngle = st.angle;
}
function shipPreviewPointerMove(ev: PointerEvent): void {
  const st = shipPreview;
  if (!st || !st.dragging) return;
  const dx = ev.clientX - st.lastX;
  st.lastX = ev.clientX;
  st.userAngle = (st.userAngle ?? st.angle) + dx * 0.01;
}
function shipPreviewPointerUp(): void {
  const st = shipPreview;
  if (!st) return;
  st.dragging = false;
}

function stopShipPreview(): void {
  if (shipPreviewResizeHandler) { window.removeEventListener('resize', shipPreviewResizeHandler); shipPreviewResizeHandler = null; }
  const st = shipPreview;
  shipPreview = null;
  if (!st) return;
  if (st.raf) cancelAnimationFrame(st.raf);
  st.canvas.removeEventListener('pointerdown', shipPreviewPointerDown);
  st.canvas.removeEventListener('pointermove', shipPreviewPointerMove);
  st.canvas.removeEventListener('pointerup', shipPreviewPointerUp);
  st.canvas.removeEventListener('pointercancel', shipPreviewPointerUp);
  st.canvas.removeEventListener('pointerleave', shipPreviewPointerUp);
  shipPreviewDisposeObject(st.boat);
  shipPreviewDisposeObject(st.sea);
  try {
    if (typeof (window as any).gameRuntime?.unregisterWebglContext === 'function') (window as any).gameRuntime.unregisterWebglContext(st.canvas);
    st.renderer.dispose(); if (st.renderer.forceContextLoss) st.renderer.forceContextLoss();
  } catch (e) { /* noop */ }
  // 外見プレビューと同じ落とし穴対策: forceContextLoss した canvas は
  // 次回オープンで描画が復旧しないため、新しい canvas に取り替えておく
  try {
    if (st.canvas && st.canvas.parentElement) {
      const fresh = document.createElement('canvas');
      fresh.id = st.canvas.id;
      fresh.className = st.canvas.className;
      fresh.style.cssText = st.canvas.style.cssText;
      const ariaHidden = st.canvas.getAttribute('aria-hidden');
      if (ariaHidden !== null) fresh.setAttribute('aria-hidden', ariaHidden);
      st.canvas.parentElement.replaceChild(fresh, st.canvas);
    }
  } catch (e) { /* noop */ }
}

function renderShipPartsSlots(): void {
  const slotsEl = document.getElementById('ship-parts-slots');
  if (!slotsEl) return;
  slotsEl.innerHTML = SHIP_CUSTOMIZE_SLOTS.map(({ slot, label, icon, posClass }) => {
    const selected = shipPartsSelectedSlot === slot;
    return `<button class="ship-slot-btn ${posClass}${selected ? ' is-selected' : ''}" data-action="slot" data-slot="${slot}" aria-pressed="${selected}">
      <span class="ship-slot-label">${icon} ${label}</span>
      <span class="ship-slot-current">${shipCustomizeEquippedName(slot)}</span>
    </button>`;
  }).join('');
}

function renderShipPartsPerf(): void {
  const perfEl = document.getElementById('ship-parts-perf');
  if (!perfEl) return;
  perfEl.innerHTML = '<div class="ship-perf-title">船の性能</div>' + getShipPartsPerfRows().map(row =>
    `<div class="ship-perf-row${row.active ? ' is-active' : ''}"><span class="ship-perf-label">${row.label}</span><span class="ship-perf-value">${row.value}</span></div>`
  ).join('');
}

function renderShipPartsComment(): void {
  const commentEl = document.getElementById('ship-parts-comment');
  if (!commentEl) return;
  commentEl.innerHTML = `<span class="ship-comment-name">ムキムキマン</span><span class="ship-comment-text">「${shipPartsCommentFor(shipPartsSelectedSlot)}」</span>`;
}

function renderShipPartsList(coinsNow: number): void {
  const list = document.getElementById('ship-parts-list');
  if (!list) return;
  const slot = shipPartsSelectedSlot;
  let html = `<div class="ship-part-slot-title">② ${shipCustomizeSlotLabel(slot)}を選ぶ（いま：${shipCustomizeEquippedName(slot)}）</div>`;
  if (slot === 'flag') {
    // 旗: 図鑑に登録したキャラを選んで旗に出す (見た目だけ)
    const flagCandidates = getShipFlagCandidates();
    html += `<div class="ship-part-row${shipFlagCharName === null ? ' is-equipped' : ''}">
      <div class="ship-part-info"><div class="ship-part-name">素の旗</div>
      <div class="ship-part-desc">いつもの赤い旗</div></div>
      <div class="ship-part-action">${shipFlagCharName === null
        ? '<button class="btn ship-part-btn" disabled>使用中</button>'
        : '<button class="btn ship-part-btn" data-action="flag" data-key="">これにする</button>'}</div></div>`;
    if (flagCandidates.length === 0) {
      html += '<div class="ship-flag-empty">ずかんに登録したキャラがまだいない。キャラを集めると、旗に出せるようになるよ。</div>';
    } else {
      html += '<div class="ship-flag-grid">';
      flagCandidates.forEach(cand => {
        const active = shipFlagCharName === cand.name;
        let iconHtml = '';
        try {
          const species = findShipFlagSpecies(cand.name);
          if (species && typeof (window as any).getMonsterTypeIconUrl === 'function') {
            const url = (window as any).getMonsterTypeIconUrl(species, false);
            if (url) iconHtml = `<img class="ship-flag-icon" src="${url}" alt="${cand.name}">`;
          }
        } catch (e) { iconHtml = ''; }
        html += `<div class="ship-flag-cell${active ? ' is-equipped' : ''}">
          ${iconHtml}
          <div class="ship-flag-name">${cand.name}</div>
          ${active
            ? '<button class="btn ship-part-btn ship-flag-btn" disabled>使用中</button>'
            : `<button class="btn ship-part-btn ship-flag-btn" data-action="flag" data-key="${cand.name}">これにする</button>`}
        </div>`;
      });
      html += '</div>';
    }
  } else {
    const equippedKey = shipPartsEquipped[slot];
    html += '<div class="ship-part-cards">';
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
      else if (def.price) action = `<button class="btn ship-part-btn" data-action="buy" data-key="${def.key}" ${coinsNow < def.price ? 'disabled' : ''}>買う ${def.price}コイン${coinsNow < def.price ? '（コイン不足）' : ''}</button>`;
      else action = `<span class="ship-part-source">${shipPartSourceLabel(def)}</span>`;
      html += `<div class="ship-part-row${equipped ? ' is-equipped' : ''}${owned ? '' : ' is-unowned'}">
        <div class="ship-part-info"><div class="ship-part-name">${def.icon} ${def.name}</div>
        <div class="ship-part-desc">${def.desc}</div>
        <div class="ship-part-effect">${def.effectLabel}</div></div>
        <div class="ship-part-action">${action}</div></div>`;
    });
    html += '</div>';
  }
  list.innerHTML = html;
}

function renderShipPartsUI(): void {
  const coinsEl = document.getElementById('ship-parts-coins');
  const coinsNow = typeof (window as any).coins === 'number' ? (window as any).coins : 0;
  if (coinsEl) coinsEl.textContent = `所持コイン：${coinsNow}`;
  renderShipPartsSlots();
  renderShipPartsPerf();
  renderShipPartsComment();
  renderShipPartsList(coinsNow);
  const box = document.getElementById('ship-parts-box');
  if (box) {
    box.querySelectorAll('button[data-action]').forEach(btn => {
      btn.addEventListener('click', () => {
        const action = btn.getAttribute('data-action');
        const key = btn.getAttribute('data-key') || '';
        const slot = btn.getAttribute('data-slot') as ShipCustomizeSlot | null;
        if (action === 'slot' && slot) {
          shipPartsSelectedSlot = slot;
          renderShipPartsUI();
          return;
        }
        if (action === 'buy') buyShipPart(key);
        // 2026/12/25 修正(周AR): 改良演出は大きな部品の購入確定とセーブの
        // 後にだけ出す仕様。所持済み部品の付け替え(購入なし)でも出ていた
        // ため、付け替え側では出さない(buyShipPart 側だけが再生する)。
        else if (action === 'equip' && slot && slot !== 'flag') equipShipPart(slot, key === '' ? null : key);
        else if (action === 'flag') setShipFlagChar(key === '' ? null : key);
        renderShipPartsUI();
        refreshShipPreviewBoat();
      });
    });
  }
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
  // モーダルが表示されてからプレビューを始める (canvas の大きさが確定してから)
  requestAnimationFrame(() => { startShipPreview(); });
}

function closeShipPartsUI(): void {
  shipUpgradeFxCleanup();
  stopShipPreview();
  if (typeof closeModal === 'function') closeModal('ship-parts-modal');
  else {
    const m = document.getElementById('ship-parts-modal');
    if (m) m.style.display = 'none';
  }
  if (typeof (window as any).saveGame === 'function') (window as any).saveGame(false);
}

/**
 * 2026/12/26修正(周DL): セーブ置き換えで冒険が替わったら船パーツ
 * 画面も畳む。開いたまま島メニューから設定を開いて復元すると、
 * 置き換え前の所持・装着・性能・所持コイン表示と購入確認が残り、
 * 確認を押すと置き換え後の冒険の購入が成立し得た。閉じるときの
 * 保存はしない(置き換え直後の保存は復元側が済ませており、
 * 「はじめから」では保存自体が新しい冒険の記録を作ってしまうため)。
 * 所持・装着・旗のセーブ対象は restoreShipPartsSaveState が
 * 置き換え済みのためここでは触らない。価格・効果は不変。
 */
// 周DL: 船パーツの畳み入口
function resetShipPartsStateForSaveRestore(): void {
  shipPartsSaveEpoch++;
  if (typeof (window as any).closeConfirmDialog === 'function') {
    (window as any).closeConfirmDialog('ship-part-buy-confirm');
  }
  shipUpgradeFxCleanup();
  stopShipPreview();
  if (typeof closeModal === 'function') closeModal('ship-parts-modal');
  const modal = document.getElementById('ship-parts-modal');
  if (modal) modal.style.display = 'none';
  shipPartsSelectedSlot = 'hull';
  for (const id of ['ship-parts-list', 'ship-parts-slots', 'ship-parts-perf', 'ship-parts-comment']) {
    const el = document.getElementById(id);
    if (el) el.innerHTML = '';
  }
  const coinsEl = document.getElementById('ship-parts-coins');
  if (coinsEl) coinsEl.textContent = '';
}
(window as any).resetShipPartsStateForSaveRestore = resetShipPartsStateForSaveRestore;

/* ---------------------------------------------------------
   ムキムキマンの会話からの案内 (island-scene.ts が締めに呼ぶ)。
   船移動が未解放・機能OFFなら fallback をそのまま実行する。
--------------------------------------------------------- */
/**
 * 2026/12/09 追加(実機指摘): ムキムキマンの用件メニューから使う判定と入口。
 * メニューで「船をカスタマイズする」を選んだらすぐ開く (初回だけ紹介を挟む)。
 */
function canOpenShipParts(): boolean {
  return shipPartsFeatureOn()
    && typeof (window as any).isSailingUnlocked === 'function'
    && (window as any).isSailingUnlocked()
    && typeof openShipPartsUI === 'function';
}
(window as any).canOpenShipParts = canOpenShipParts;

function openShipPartsFromMenu(): void {
  if (!canOpenShipParts()) return;
  if (!shipPartsSeenIntro) { offerShipPartsAfterTalk(() => {}); return; }
  openShipPartsUI();
}
(window as any).openShipPartsFromMenu = openShipPartsFromMenu;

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
      ? '船の整備なら任せろ！ パーツの付け替えも始めたぜ。船体・大砲・帆・船首像に、旗のキャラまで好きに組めるんだ。'
      : 'おう、船の整備士ムキムキマンだ。パーツの付け替えもやってるぜ。旗に集めたキャラを出すこともできるぜ。')
    : '船の調子はどうだ？ パーツの付け替えをするか？';
  if (first) shipPartsSeenIntro = true;
  // 2026/12/26修正(周DL): 会話の間にセーブが置き換わったら、置き換え前の
  // 案内で置き換え後の冒険へ保存・確認・画面表示を成立させない。
  const epochAtOffer = shipPartsSaveEpoch;
  showDialogue([{ name: 'ムキムキマン', text: line }], () => {
    if (shipPartsSaveEpoch !== epochAtOffer) return;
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
(window as any).getShipPartDef = getShipPartDef;
(window as any).ownsShipPart = ownsShipPart;
(window as any).getOwnedShipParts = () => Array.from(shipPartsOwned);
(window as any).grantShipPart = grantShipPart;
(window as any).equipShipPart = equipShipPart;
(window as any).getEquippedShipParts = getEquippedShipParts;
(window as any).getShipPartsSaveState = getShipPartsSaveState;
(window as any).restoreShipPartsSaveState = restoreShipPartsSaveState;
(window as any).getShipSailSpeedMult = getShipSailSpeedMult;
(window as any).getShipHullDamageMult = getShipHullDamageMult;
(window as any).getShipFishRadiusMult = getShipFishRadiusMult;
(window as any).hasShipNightVision = hasShipNightVision;
(window as any).getShipFlagCandidates = getShipFlagCandidates;
(window as any).getShipFlagChar = getShipFlagChar;
(window as any).setShipFlagChar = setShipFlagChar;
(window as any).applyShipParts = applyShipParts;
(window as any).refreshShipParts = refreshShipParts;
(window as any).openShipPartsUI = openShipPartsUI;
(window as any).closeShipPartsUI = closeShipPartsUI;
(window as any).SHIP_CUSTOMIZE_SLOTS = SHIP_CUSTOMIZE_SLOTS;
(window as any).getShipPartsPerfRows = getShipPartsPerfRows;
(window as any).shipPartsCommentFor = shipPartsCommentFor;
(window as any).buildShipPreviewBoat = buildShipPreviewBoat;
(window as any).getShipPartsSelectedSlot = () => shipPartsSelectedSlot;
(window as any).offerShipPartsAfterTalk = offerShipPartsAfterTalk;

refreshShipParts();
