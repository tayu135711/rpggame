/* =========================================================
   island-decoration.ts — 島の空きスポットに家具を飾る「デコレーションモード」
   依存: THREE, config.js, models-scenery.js(buildBench/buildFlowerBed/buildStoneLantern),
        island-scene.js(islandScene/islandPlayer/isFacingTarget/getCurrentIslandRadius)
   2026/09/01 追加: 島の可動範囲フェーズ解放(getCurrentIslandRadius)と連動し、
   フェーズB/Cで新しく歩けるようになった帯にだけ、飾り付け用の空きスポットを出現させる。
   2026/12/03 追加: 「もうちょい島を自由にしてほしい」という意見を受けて、
   固定スポット以外の好きな場所にも置ける「じゆう配置」を追加した。
   あわせて、スポット設置時に決めた向きがセーブに残らず再読込で中心向きに
   戻っていた問題も直した(placedDecorationRotations)。
========================================================= */

/**
 * 飾れるアイテムの種類。すべて既存のプロップ生成関数(models-scenery.ts)を流用し、
 * 新規ジオメトリは書いていない(見た目の統一・実装コストの両面でこちらが安全)。
 */
interface DecorationItemDef {
  key: string;
  label: string;
  build: () => any;
  /** ピッカー・お店で見せる絵文字アイコン */
  icon: string;
  /** どうぐやでの値段(コイン)。0=どうぐやでは売らない(宝箱・ダイヤショップなどの限定品) */
  price: number;
  /** テーマ(ピッカーでグループ分けして見せる) */
  theme: '自然' | '和風' | '海' | 'お菓子' | 'ふしぎ';
  /** 主な入手ルート。'shop'=どうぐや、'chest'=ステージの宝箱、'diamond'=ダイヤショップ、'festival'=おまつりスタンプ、'harvest'=実り交換 */
  source: 'shop' | 'chest' | 'diamond' | 'festival' | 'harvest' | 'rush';
  /** フェーズB/C到達報酬で1個ずつもらえる、最初の7種だけ true */
  starter: boolean;
}
const DECORATION_ITEM_DEFS: DecorationItemDef[] = [
  { key: 'bench',     label: 'ベンチ',       build: () => buildBench(),     icon: '🪑', price: 30, theme: '自然', source: 'shop', starter: true },
  { key: 'flowerbed', label: '花だん',       build: () => buildFlowerBed([0xe85a5a, 0xf2a6c6, 0xffd166][Math.floor(Math.random() * 3)]), icon: '🌷', price: 30, theme: '自然', source: 'shop', starter: true },
  { key: 'lantern',   label: 'とうろう',     build: () => buildStoneLantern(), icon: '🏮', price: 30, theme: '和風', source: 'shop', starter: true },
  // 2026/09/01 追加: デコ部屋+既存プロップ流用で3種追加、かざれる種類を7種に拡大
  { key: 'cottage',   label: 'デコ部屋',     build: () => buildDecoCottage(), icon: '🏠', price: 30, theme: 'お菓子', source: 'shop', starter: true },
  { key: 'lamppost',  label: 'がいとう',     build: () => buildLamppost(),  icon: '💡', price: 30, theme: '和風', source: 'shop', starter: true },
  { key: 'parasol',   label: 'パラソル席',   build: () => buildParasolTable([0xe85a5a, 0x4a9ac9, 0xffd166][Math.floor(Math.random() * 3)]), icon: '⛱️', price: 30, theme: '海', source: 'shop', starter: true },
  { key: 'cratebuoy', label: 'きばこ',       build: () => buildCrateBuoyStack(), icon: '📦', price: 30, theme: '海', source: 'shop', starter: true },
  // 2026/12/03 追加(cz・デコレ刷新): 既存モデル流用で10種追加、かざれる種類を17種に拡大。
  // どうぐやで買える6種(50〜100コイン)、宝箱だけのレア家具3種、ダイヤショップ限定1種。
  // 2026/12/06 変更(宝箱見直し Phase 1): 宝箱から家具が出る仕組みは廃止。
  // レア家具3種は入手先を移行した(カップケーキ・光るキノコ=おまつり特別屋台の実り交換、
  // キャンディケーン=どうぐやの高額枠100コイン)。既に持っている分はそのまま使える。
  // 2026/12/06 変更(宝箱レア度): 家具は金の宝箱から出るようになった (全18種・未所持優先)。
  // おまつり実り交換・ボスラッシュ・ダイヤショップ限定だった4種は宝箱入手に移行。
  // どうぐやの家具販売はそのまま残す (価格不変)。
  { key: 'palmtree',    label: 'ヤシの木',       build: () => buildPalmTree(0, 0, 1), icon: '🌴', price: 60, theme: '自然', source: 'shop', starter: false },
  { key: 'rock',        label: '岩',           build: () => buildRockClusterProp(), icon: '🪨', price: 50, theme: '自然', source: 'shop', starter: false },
  { key: 'berrybush',   label: 'ベリーの木',   build: () => buildBerryBushProp(),  icon: '🫐', price: 80, theme: '自然', source: 'shop', starter: false },
  { key: 'fallenlog',   label: '倒木',         build: () => buildFallenLogProp(),  icon: '🪵', price: 50, theme: '自然', source: 'shop', starter: false },
  { key: 'signboard',   label: '看板',         build: () => buildSignboard('くうたび'), icon: '🪧', price: 60, theme: '和風', source: 'shop', starter: false },
  { key: 'dryingnet',   label: '干し網',       build: () => buildDryingNet(),      icon: '🎣', price: 70, theme: '海',   source: 'shop', starter: false },
  { key: 'cupcake',     label: 'カップケーキ', build: () => buildCupcakeProp(),    icon: '🧁', price: 0,  theme: 'お菓子', source: 'chest', starter: false },
  { key: 'candycane',   label: 'キャンディケーン', build: () => buildCandyCaneProp(), icon: '🍬', price: 100, theme: 'お菓子', source: 'shop', starter: false },
  { key: 'glowmushroom', label: '光るキノコ',  build: () => buildGlowMushroomClusterProp(), icon: '🍄', price: 0, theme: '自然', source: 'chest', starter: false },
  // ウィルオウィスプは人魂の光だけのモデルなので、地面に置くと半分埋まって見える。
  // 浮かせたラッパーに入れて、ほたるのように空中で光る家具にする。
  { key: 'willowisp',  label: 'ウィルオウィスプ', build: () => { const inner = buildWillOWispProp(); const g = new THREE.Group(); inner.position.y = 0.9; g.add(inner); return g; }, icon: '🔮', price: 0, theme: 'ふしぎ', source: 'chest', starter: false },
  // 2026/12/03 追加(dn・ボスラッシュ): ラッシュ限定の家具。マイルストーン(5連勝・EX制覇)でもらえる。
  // 「全種類集めた」マイルストーンの対象にも入る(宝箱レア・ダイヤ限定と同じ扱い)。
  // 2026/12/06 変更(宝箱レア度): 入手先は金の宝箱に移行 (ボスラッシュ廃止に伴う付け替え)。
  { key: 'trophy',     label: 'トロフィー',     build: () => buildTrophyProp(),    icon: '🏆', price: 0,  theme: 'ふしぎ', source: 'chest', starter: false },
];

/** ピッカーでテーマ別に並べる順番 */
const DECORATION_THEME_ORDER: Array<DecorationItemDef['theme']> = ['自然', '和風', '海', 'お菓子', 'ふしぎ'];

/** 家具の種類から定義を引く(宝箱・スタンプ・実り交換など、他ファイルからの付与で使う) */
function getDecorationItemDef(itemKey: string): DecorationItemDef | undefined {
  return DECORATION_ITEM_DEFS.find(d => d.key === itemKey);
}
window.getDecorationItemDef = getDecorationItemDef;

/** 家具を在庫に足す(宝箱・スタンプ・実り交換・ダイヤショップからの付与で使う)。成功したら true */
function grantDecorationItem(itemKey: string, count: number = 1): boolean {
  const def = getDecorationItemDef(itemKey);
  if (!def) return false;
  decorationInventory[itemKey] = (decorationInventory[itemKey] || 0) + count;
  if (typeof checkDecorationCollectionMilestones === 'function') checkDecorationCollectionMilestones();
  return true;
}
window.grantDecorationItem = grantDecorationItem;

/** ピッカーで所持数0の種類に付ける、入手方法のヒント */
function getDecorationSourceHint(def: DecorationItemDef): string {
  switch (def.source) {
    case 'shop': return 'どうぐやで買えるよ';
    case 'chest': return '金の宝箱から出るよ';
    case 'diamond': return 'ダイヤショップ限定だよ';
    case 'festival': return 'おまつりのスタンプでもらえるよ';
    case 'harvest': return '実り交換でもらえるよ';
    case 'rush': return 'ボスラッシュのマイルストーンでもらえるよ';
    default: return '';
  }
}

/**
 * 2026/12/06 追加(宝箱レア度): その家具を今いくつ持っているか (在庫＋配置済み)。
 * 金の宝箱の家具抽選で「未所持かどうか」の判定に使う。
 */
function getDecorationOwnedCount(itemKey: string): number {
  let count = (typeof decorationInventory !== 'undefined') ? (decorationInventory[itemKey] || 0) : 0;
  if (typeof placedDecorations !== 'undefined' && placedDecorations) {
    Object.values(placedDecorations).forEach(k => { if (k === itemKey) count++; });
  }
  return count;
}
window.getDecorationOwnedCount = getDecorationOwnedCount;

/**
 * 2026/12/06 追加(宝箱レア度): 金の宝箱から出す家具を1つ抽選する。
 * 全18種が対象。まだ持っていない種類があれば、その中から出す (集め切りやすくするため)。
 * 全種類持っていれば、全種類から出す (家具は複数所持できるので重複も無駄にならない)。
 */
function rollChestFurnitureKey(): string | null {
  if (!Array.isArray(DECORATION_ITEM_DEFS) || DECORATION_ITEM_DEFS.length === 0) return null;
  const unowned = DECORATION_ITEM_DEFS.filter(d => getDecorationOwnedCount(d.key) === 0);
  const pool = unowned.length ? unowned : DECORATION_ITEM_DEFS;
  // 宝箱でしか手に入らない4種 (おまつり・ボスラッシュ・ダイヤ限定だった家具) は
  // 金の宝箱28個×55%の範囲で集め切れるよう、未所持プールで3倍出やすくする
  // (均等だと4種そろう確率が約55%、3倍で約91%。2026/12/06 宝箱レア度)
  let totalWeight = 0;
  const weights = pool.map(d => {
    const w = (unowned.length && d.source === 'chest') ? 3 : 1;
    totalWeight += w;
    return w;
  });
  let roll = Math.random() * totalWeight;
  for (let i = 0; i < pool.length; i++) {
    roll -= weights[i]!;
    if (roll <= 0) return pool[i]!.key;
  }
  const picked = pool[pool.length - 1];
  return picked ? picked.key : null;
}
window.rollChestFurnitureKey = rollChestFurnitureKey;

// 見た目の大きさに合わせた歩行障害物半径。全家具を同じ半径にすると、
// デコ部屋やパラソルのような大きい家具で通り抜けたり、小物の周りで
// 必要以上に道を塞いだりする。
const DECORATION_OBSTACLE_RADII: Record<string, number> = {
  bench: 0.8, flowerbed: 0.95, lantern: 0.55, cottage: 1.25,
  lamppost: 0.48, parasol: 1.05, cratebuoy: 0.72,
  // 2026/12/03 追加(cz): 新家具10種の半径。干し網(幅2.4)・倒木は横に長いので大きめ。
  palmtree: 0.55, rock: 0.6, berrybush: 0.7, fallenlog: 0.9, signboard: 0.5,
  dryingnet: 1.0, cupcake: 0.55, candycane: 0.45, glowmushroom: 0.6, willowisp: 0.5,
  // 2026/12/03 追加(dn・ボスラッシュ): トロフィー(台座つきで小さいので0.55)。
  trophy: 0.55,
};
function getDecorationObstacleRadius(itemKey: string): number {
  return DECORATION_OBSTACLE_RADII[itemKey] || 0.72;
}

/** 飾り付けスポット(固定位置)。フェーズB/Cで新しく開ける帯の中に置き、既存の建物・木・桟橋とは重ならない角度・半径を選んである */
interface DecorationSlot { id: string; x: number; z: number; minPhase: 'B' | 'C' | 'D' | 'E' | 'F'; label: string; }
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
  // 2026/12/03 追加(島の拡張D): 拡張Dの外周(半径13.9)に3か所。既存スポット・建物・
  // 桟橋のあき(港190〜216°・釣り桟橋300〜326°)・フェーズCのランドマーク(見晴らし台270°・
  // 感謝の広場0°)と重ならない角度を選んである。既存スポットとの最小間隔は約4.8
  // (decoD2とdecoC1)。minPhase 'D' はステージ進行ではなく拡張Dの購入
  // (islandExpansionLevel>=1)で解放される。
  { id: 'decoD1', ...slotPos(30, 13.9),  minPhase: 'D', label: '外周スポット(南東)' },
  { id: 'decoD2', ...slotPos(130, 13.9), minPhase: 'D', label: '外周スポット(北東)' },
  { id: 'decoD3', ...slotPos(250, 13.9), minPhase: 'D', label: '外周スポット(北西)' },
  // 2026/12/03 追加(島の拡張E・F): Eは南の浜辺(半径15.0)、Fは夕日の入り江(半径16.2)に3か所ずつ。
  // 港のあき(190〜216°)・釣り桟橋のあき(300〜326°)と、既存スポット・建物・ランドマークと
  // 重ならない角度を選んである。EのスポットはDのスポットから約8以上、FはEから約8以上離れている。
  { id: 'decoE1', ...slotPos(75, 15.0),  minPhase: 'E', label: '浜辺スポット(南東)' },
  { id: 'decoE2', ...slotPos(165, 15.0), minPhase: 'E', label: '浜辺スポット(北東)' },
  { id: 'decoE3', ...slotPos(285, 15.0), minPhase: 'E', label: '浜辺スポット(北西)' },
  { id: 'decoF1', ...slotPos(15, 16.2),  minPhase: 'F', label: '入り江スポット(南東)' },
  { id: 'decoF2', ...slotPos(105, 16.2), minPhase: 'F', label: '入り江スポット(北東)' },
  { id: 'decoF3', ...slotPos(225, 16.2), minPhase: 'F', label: '入り江スポット(北西)' },
];

// 所持数・設置状況(varなのでconst宣言と違いwindowへ自動で乗る。セーブ/ロード対象)
var decorationInventory: Record<string, number> = { bench: 0, flowerbed: 0, lantern: 0, cottage: 0, lamppost: 0, parasol: 0, cratebuoy: 0, palmtree: 0, rock: 0, berrybush: 0, fallenlog: 0, signboard: 0, dryingnet: 0, cupcake: 0, candycane: 0, glowmushroom: 0, willowisp: 0, trophy: 0 };
var placedDecorations: Record<string, string> = {}; // slotId -> itemKey

// 2026/12/03 追加: じゆう配置(固定スポット以外に置いた飾り)と、スポット設置時の向き。
// どちらもvarでwindowに乗り、セーブ/ロード対象。旧セーブには無いので、その場合は
// 空のまま始まり、スポットの向きは従来どおり「島の中心向き」で表示される(互換)。
interface FreeDecorationPlacement { id: string; itemKey: string; x: number; z: number; rotation: number; }
var freeDecorations: FreeDecorationPlacement[] = [];        // じゆう配置の記録
var placedDecorationRotations: Record<string, number> = {}; // slotId -> 設置時に決めた向き
// じゆう配置の上限。固定スポット10か所とは別枠で、描画負荷が増えすぎない範囲に留める
// 2026/12/03 変更(cz・デコレ刷新): 基本20→25に増やす。拡張Dのボーナス+5と合わせて、拡張済みなら30になる。
const FREE_DECORATION_MAX = 25;
// 2026/12/03 追加(島の拡張D): 拡張Dを買うと、じゆう配置の上限が+5される。
// 上限の判定はすべてこの関数経由で行い、基本値20そのものは変えない。
function getFreeDecorationMax(): number {
  const level = (typeof getIslandExpansionLevel === 'function') ? getIslandExpansionLevel() : 0;
  const bonusD = (typeof FREE_DECORATION_MAX_EXPANSION_D_BONUS !== 'undefined') ? FREE_DECORATION_MAX_EXPANSION_D_BONUS : 5;
  const bonusE = (typeof FREE_DECORATION_MAX_EXPANSION_E_BONUS !== 'undefined') ? FREE_DECORATION_MAX_EXPANSION_E_BONUS : 5;
  const bonusF = (typeof FREE_DECORATION_MAX_EXPANSION_F_BONUS !== 'undefined') ? FREE_DECORATION_MAX_EXPANSION_F_BONUS : 5;
  let bonus = 0;
  if (level >= 1) bonus += bonusD;
  if (level >= 2) bonus += bonusE;
  if (level >= 3) bonus += bonusF;
  return FREE_DECORATION_MAX + bonus;
}
window.getFreeDecorationMax = getFreeDecorationMax;
let decorationModeActive = false;

// ランタイムのThree.jsオブジェクト参照(セーブしない。ロード後はrebuildIslandDecorationsFromStateで作り直す)
let decorationSlotMarkers: Record<string, any> = {};   // slotId -> 空きスポットのマーカー(まだ何も置いていない時に表示)
let decorationPlacedMeshes: Record<string, any> = {};  // slotId -> 設置済みプロップ
let decorationFreeMeshes: Record<string, any> = {};    // freeId -> じゆう配置の設置済みプロップ
let decorationSelectedSlotId: string | null = null;
let decorationSelectedMovableId: string | null = null;
let decorationSelectedFreeId: string | null = null;
let decorationMoveSourceSlotId: string | null = null;
let decorationMoveSourceMovableId: string | null = null;
let decorationMoveSourceFreeId: string | null = null;
let freeDecorationSeq = 0; // じゆう配置のID採番(再読込時は既存IDの最大値から再開する)
let decorationEditorCameraActive = false;
let decorationEditorPointerBound = false;

function setDecorationEditorSelection(slotId: string | null): void {
  decorationSelectedSlotId = slotId;
  decorationSelectedMovableId = null;
  decorationSelectedFreeId = null;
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

// 動かせる飾り・じゆう配置の両方で使う、建物まわりの立ち入り禁止リスト。
// 半径は建物の見た目に合わせた大きめの値(歩行判定の islandObstacles より広い)。
const DECORATION_FIXED_BUILDINGS: Array<{ x: number; z: number; radius: number }> = [
  { x: -6.5, z: -2.6, radius: 1.65 },
  { x: 6.5, z: -2.6, radius: 1.65 },
  { x: 0, z: -6.6, radius: 1.5 },
  { x: 7.0, z: 1.2, radius: 1.5 }, // たい肥の丘(畑)。island-compost.ts の COMPOST_HILL_POS と同じ座標(変更時は両方直すこと)
  { x: TAKEO_POS.x, z: TAKEO_POS.z, radius: 0.9 },
  { x: MUKIMUKI_POS.x, z: MUKIMUKI_POS.z, radius: 0.9 }, // ムキムキマン (2026/12/03 追加)
  { x: KINAKO_POS.x, z: KINAKO_POS.z, radius: 0.9 }, // きなこ (2026/12/04 追加・ed)。island-scene.ts の KINAKO_POS と同じ座標
  { x: PORT_POS.x, z: PORT_POS.z, radius: 1.8 },
];

function canMoveDecorationTo(target: { id: string; radius: number }, x: number, z: number): boolean {
  const islandRadius = typeof getCurrentIslandRadius === 'function' ? getCurrentIslandRadius() : 12;
  const isBoundaryRock = target.id.startsWith('boundary-rock-');
  if (!isBoundaryRock && Math.hypot(x, z) + target.radius > islandRadius - 0.25) return false;

  if (DECORATION_FIXED_BUILDINGS.some(building => Math.hypot(x - building.x, z - building.z) < target.radius + building.radius + 0.2)) return false;

  if (getDecorationMovableTargets().some(other => other.id !== target.id
      && Math.hypot(x - other.x, z - other.z) < target.radius + other.radius + 0.2)) return false;

  if (DECORATION_SLOTS.some(slot => Math.hypot(x - slot.x, z - slot.z) < target.radius + 0.9)) return false;

  return true;
}

/** 点(px,pz)と線分(a→b)の最短距離。桟橋の通路をふさがない判定に使う */
function decorationDistanceToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az;
  const l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

/**
 * じゆう配置で、その半径の飾りを (x,z) に置けるか。
 * 固定スポットの飾りと違い「島の中ならどこでも」が原則だが、プレイヤーが
 * 通れなくなる場所(港・釣り桟橋の一本道、建物の出入口まわり、出現地点)と、
 * 他の飾り・施設と重なる場所だけは置けないようにする。
 * ignoreFreeId は移動中の自分自身を衝突相手から外すために使う。
 */
function canPlaceFreeDecorationAt(radius: number, x: number, z: number, ignoreFreeId?: string | null): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(radius)) return false;
  const islandRadius = typeof getCurrentIslandRadius === 'function' ? getCurrentIslandRadius() : 12;
  if (Math.hypot(x, z) + radius > islandRadius - 0.25) return false;

  // 建物・タケオ・港の本体
  if (DECORATION_FIXED_BUILDINGS.some(b => Math.hypot(x - b.x, z - b.z) < radius + b.radius + 0.2)) return false;

  // フェーズCのランドマーク(見晴らし台=270°・感謝の広場=0°。island-scene.ts の配置と合わせる)
  const landmarkSpots = [
    { x: Math.sin(270 * Math.PI / 180) * 12.8, z: Math.cos(270 * Math.PI / 180) * 12.8 },
    { x: 0, z: 12.6 },
  ];
  if (landmarkSpots.some(p => Math.hypot(x - p.x, z - p.z) < radius + 1.7 + 0.2)) return false;

  // プレイヤーの出現地点(island-scene.ts で (0, 0, 3.6))の真上には置けない
  if (Math.hypot(x - 0, z - 3.6) < radius + 0.8 + 0.2) return false;

  // 噴水・街灯・ベンチ・ヤシの木・外周の岩など、動かせる側の飾りと重ならない
  if (getDecorationMovableTargets().some(t => Math.hypot(x - t.x, z - t.z) < radius + t.radius + 0.2)) return false;

  // 固定スポット(置いてある物・マーカー)とは、スポット側の判定(canMoveDecorationTo)と
  // 同じ余裕(半径+0.9)を取る
  if (DECORATION_SLOTS.some(slot => Math.hypot(x - slot.x, z - slot.z) < radius + 0.9)) return false;

  // 既にある じゆう配置同士は重ならない
  if (freeDecorations.some(rec => rec.id !== ignoreFreeId
      && Math.hypot(x - rec.x, z - rec.z) < radius + (DECORATION_OBSTACLE_RADII[rec.itemKey] || 0.72) + 0.2)) return false;

  // 港と釣り桟橋の一本道(幅±0.9の歩けるレーン)はふさがない。
  // レーンの始点は island-fishing.ts の computeDockApproachStart と同じ計算
  // (桟橋の付け根の方向へ、可動範囲の半径-1 の地点まで食い込ませる)。
  const laneInset = Math.max(0, islandRadius - 1.0);
  const portLen = Math.hypot(PORT_POS.x, PORT_POS.z) || 1;
  const portLane = {
    ax: PORT_POS.x / portLen * laneInset, az: PORT_POS.z / portLen * laneInset,
    bx: PORT_POS.x / portLen * (portLen + 3.5), bz: PORT_POS.z / portLen * (portLen + 3.5),
  };
  if (decorationDistanceToSegment(x, z, portLane.ax, portLane.az, portLane.bx, portLane.bz) < radius + 0.9 + 0.15) return false;
  if (typeof FISHING_DOCK_START !== 'undefined' && typeof FISHING_DOCK_END !== 'undefined') {
    const fishLen = Math.hypot(FISHING_DOCK_START.x, FISHING_DOCK_START.z) || 1;
    const fishLane = {
      ax: FISHING_DOCK_START.x / fishLen * laneInset, az: FISHING_DOCK_START.z / fishLen * laneInset,
      bx: FISHING_DOCK_END.x, bz: FISHING_DOCK_END.z,
    };
    if (decorationDistanceToSegment(x, z, fishLane.ax, fishLane.az, fishLane.bx, fishLane.bz) < radius + 0.9 + 0.15) return false;
  }

  return true;
}

/** アイテム種類から引く形の、じゆう配置の可否判定 */
function canPlaceFreeDecoration(itemKey: string, x: number, z: number, ignoreFreeId?: string | null): boolean {
  return canPlaceFreeDecorationAt(getDecorationObstacleRadius(itemKey), x, z, ignoreFreeId);
}
window.canPlaceFreeDecoration = canPlaceFreeDecoration;

function setDecorationMovableSelection(id: string | null): void {
  decorationSelectedSlotId = null;
  decorationSelectedMovableId = id;
  decorationSelectedFreeId = null;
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

/** じゆう配置した飾りの選択。スポット・可動物の選択と相互に切り替わる */
function setDecorationFreeSelection(id: string | null): void {
  decorationSelectedSlotId = null;
  decorationSelectedMovableId = null;
  decorationSelectedFreeId = id;
  Object.keys(decorationSlotMarkers).forEach(slotId => {
    decorationSlotMarkers[slotId].scale.setScalar(1);
  });
  const selectionEl = document.getElementById('decoration-editor-selection');
  const moveBtn = document.getElementById('btn-decoration-editor-move') as HTMLElement | null;
  const removeBtn = document.getElementById('btn-decoration-editor-remove') as HTMLElement | null;
  const rec = id ? freeDecorations.find(item => item.id === id) : null;
  const itemDef = rec ? DECORATION_ITEM_DEFS.find(def => def.key === rec.itemKey) : null;
  if (selectionEl) selectionEl.textContent = rec ? `${itemDef ? itemDef.label : 'かざり'}（じゆう配置・移動できます）` : 'スポットをえらんでね';
  if (moveBtn) moveBtn.style.display = rec ? 'inline-flex' : 'none';
  if (removeBtn) removeBtn.style.display = rec ? 'inline-flex' : 'none';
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

/**
 * 地面のタップから じゆう配置を始める。いちばん小さい飾り(とうろう)でも
 * 置けない場所なら false を返し、呼び出し側は従来どおりの選択解除にする。
 * 上限に達している場合は理由を伝えて true(タップを消費した扱い)を返す。
 */
function tryStartFreeDecorationPlacement(x: number, z: number): boolean {
  if (freeDecorations.length >= getFreeDecorationMax()) {
    if (typeof showToast === 'function') showToast(`じゆうに置けるのは ${getFreeDecorationMax()}こまでだよ`);
    return true;
  }
  const minRadius = Math.min(...DECORATION_ITEM_DEFS.map(def => getDecorationObstacleRadius(def.key)));
  if (!canPlaceFreeDecorationAt(minRadius, x, z)) return false;
  openDecorationPickerForFreePoint(x, z);
  return true;
}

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

  // 2026/12/03 追加: じゆう配置した飾りの移動中は、タップした地点がそのまま移動先になる
  if (decorationMoveSourceFreeId) {
    const source = freeDecorations.find(item => item.id === decorationMoveSourceFreeId);
    if (!source) {
      decorationMoveSourceFreeId = null;
      return;
    }
    if (Math.hypot(hit.x - source.x, hit.z - source.z) < 0.75) {
      decorationMoveSourceFreeId = null;
      setDecorationFreeSelection(source.id);
      if (typeof showToast === 'function') showToast('移動を やめたよ');
      return;
    }
    if (!canPlaceFreeDecoration(source.itemKey, hit.x, hit.z, source.id)) {
      if (typeof showToast === 'function') showToast('施設や ほかの飾りと ぶつからない場所をえらんでね');
      return;
    }
    if (!moveFreeDecoration(source.id, hit.x, hit.z)) {
      if (typeof showToast === 'function') showToast('この飾りは 移動できないよ');
      return;
    }
    decorationMoveSourceFreeId = null;
    setDecorationFreeSelection(source.id);
    if (typeof saveGame === 'function' && !saveGame(false)) {
      if (typeof showToast === 'function') showToast('移動はできたけれど、セーブに しっぱいしました…');
      return;
    }
    if (typeof showToast === 'function') showToast('飾りを 移動したよ');
    return;
  }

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

  // 2026/12/03 追加: じゆう配置した飾りをタップしたら、それを選ぶ
  // (スポットへの移動操作中は、スポット側の判定を優先する)
  if (!decorationMoveSourceSlotId) {
    const nearestFree = freeDecorations
      .map(rec => ({ rec, distance: Math.hypot(hit.x - rec.x, hit.z - rec.z) }))
      .filter(item => item.distance <= getDecorationObstacleRadius(item.rec.itemKey) + 0.35)
      .sort((a, b) => a.distance - b.distance)[0];
    if (nearestFree) {
      setDecorationFreeSelection(nearestFree.rec.id);
      return;
    }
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
    // 2026/12/03 追加: スポットでも可動物でもない場所をタップしたら、
    // 置ける場所であれば じゆう配置の起点にする。置けない場所なら従来どおり選択解除。
    if (!decorationMoveSourceSlotId && !decorationMoveSourceMovableId && !decorationMoveSourceFreeId
        && tryStartFreeDecorationPlacement(hit.x, hit.z)) {
      return;
    }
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

function isPhaseReached(minPhase: 'B' | 'C' | 'D' | 'E' | 'F', clearedStages: number): boolean {
  if (minPhase === 'B') return clearedStages >= DECORATION_UNLOCK_MILESTONE_B;
  if (minPhase === 'C') return clearedStages >= DECORATION_UNLOCK_MILESTONE_C;
  // 2026/12/03 追加(島の拡張D): 'D' はステージ進行ではなく拡張Dの購入で解放
  // 2026/12/03 追加(島の拡張E・F): 'E' は拡張E、'F' は拡張Fの購入で解放
  const level = (typeof getIslandExpansionLevel === 'function') ? getIslandExpansionLevel() : 0;
  if (minPhase === 'D') return level >= 1;
  if (minPhase === 'E') return level >= 2;
  return level >= 3;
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
  // 2026/12/03 変更(cz): 報酬は最初の7種(starter)だけ。新家具(宝箱・ダイヤショップ限定など)まで
  // ここで配ってしまうと、入手ルートの意味がなくなる。
  const starterDefs = DECORATION_ITEM_DEFS.filter(def => def.starter);
  const alreadyHasAll = starterDefs.every(def => hasDecorationKind(def.key));
  if (!alreadyHasAll) {
    starterDefs.forEach(def => {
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
      // 2026/12/03 変更: 設置時に決めた向きが保存されていればそれを使う。
      // 無い(旧セーブ)場合は従来どおり島の中心を向く。
      const savedRotation = placedDecorationRotations[slot.id];
      mesh.rotation.y = (typeof savedRotation === 'number' && Number.isFinite(savedRotation))
        ? savedRotation
        : Math.atan2(-slot.x, -slot.z);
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
  // 2026/12/05 追加: デコモードを抜けたら影マップの通常更新に戻す (影の更新制御は本ファイル末尾)
  if (!active) setDecorationShadowFrozen(false);
  document.body.classList.toggle('decoration-editing', active);
  if (typeof islandGuideGroup !== 'undefined' && islandGuideGroup) islandGuideGroup.visible = !active;
  if (active) bindDecorationEditorPointer();
  if (!active) {
    decorationMoveSourceSlotId = null;
    decorationMoveSourceMovableId = null;
    decorationMoveSourceFreeId = null;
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
    if (typeof window.showToast === 'function') window.showToast('あいている場所をタップすると、すきな場所に かざれるよ');
  } else {
    const toolbar = document.getElementById('decoration-editor-toolbar');
    if (toolbar) toolbar.style.display = 'none';
  }
  if (decorationTalkHintEl && !decorationModeActive) decorationTalkHintEl.style.display = 'none';
  const btn = document.getElementById('btn-decoration-mode');
  if (btn) {
    // ボタンは「ラベル+説明」の2段構造なので、ON/OFF表示はラベルだけを差し替える
    const labelEl = btn.querySelector<HTMLElement>('.menu-btn-label');
    const labelText = decorationModeActive ? 'デコモード：編集中' : '島をデコる';
    if (labelEl) labelEl.textContent = labelText; else btn.textContent = labelText;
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
  rebuildFreeDecorationsFromState();
  // 2026/12/05 追加: デコモード中で影マップを使い回している場合は、作り直した飾りに合わせて1回描き直す
  if (decoShadowFrozen && typeof islandRenderer !== 'undefined' && islandRenderer) islandRenderer.shadowMap.needsUpdate = true;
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
 * 「全種類集めた」「全ヶ所飾った」を一度きりの達成トーストにする (2026/09/01 追加)。
 * 図鑑のコンプリートや回廊クイズの完全クリアなど、このゲーム随所にある「集める達成感」の
 * 文法にデコレーションも合わせるための対応。既存のstoryFlags(一度きり演出フラグ)に相乗りする。
 * 2026/12/03 変更(cz): 種類数が7→17に増えたので、トーストの種類数は動的に出す。
 */
/** 種類を「持っている」と数える判定 (2026/12/03 修正・小バグ)。
 * 在庫だけでなく、固定スポット・じゆう配置に置いたものも数える。
 * 置いたあと在庫が0になっても「全種類集めた」の判定から漏れないようにする。 */
function hasDecorationKind(itemKey: string): boolean {
  if ((decorationInventory[itemKey] || 0) > 0) return true;
  if (Object.values(placedDecorations).includes(itemKey)) return true;
  if (freeDecorations.some(rec => rec.itemKey === itemKey)) return true;
  return false;
}
window.hasDecorationKind = hasDecorationKind;

function checkDecorationCollectionMilestones(): void {
  if (typeof storyFlags === 'undefined') return;

  if (!storyFlags.seenDecorationAllCollected) {
    const allCollected = DECORATION_ITEM_DEFS.every(def => hasDecorationKind(def.key));
    if (allCollected) {
      storyFlags.seenDecorationAllCollected = true;
      if (typeof showToast === 'function') showToast(`かざりもの ${DECORATION_ITEM_DEFS.length}しゅるい ぜんぶ あつめた！ すきな場所にかざろう`);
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
// 2026/12/05 追加(FTUE監査): 静的文面のキー表記を端末に合わせる(島NPCのヒントと同対応)
if (decorationTalkHintEl && typeof interactKeyLabel === 'function') decorationTalkHintEl.textContent = `${interactKeyLabel()} で かざる`;

/** 案内文の操作動詞。タッチ端末は「タップ」、PCは「クリック」(story.ts の tutorialTapVerb と同じ判定)。
 *  2026/12/05 追加(FTUEフォローアップ): デコモード内の移動先案内トースト用。 */
function decorationTapVerb(): string {
  return (typeof isCoarsePointerDevice === 'function' && isCoarsePointerDevice()) ? 'タップ' : 'クリック';
}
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
  if (decorationSelectedFreeId) {
    decorationMoveSourceFreeId = decorationSelectedFreeId;
    if (typeof showToast === 'function') showToast(`移動先を${decorationTapVerb()}してね（施設やほかの飾りの近くには置けないよ）`);
    return;
  }
  if (decorationSelectedMovableId) {
    decorationMoveSourceMovableId = decorationSelectedMovableId;
    if (typeof showToast === 'function') {
      showToast(decorationSelectedMovableId === 'fountain'
        ? `噴水の移動先を${decorationTapVerb()}してね（お店の近くには置けないよ）`
        : decorationSelectedMovableId.startsWith('boundary-rock-')
          ? `岩を置きたい外周の場所を${decorationTapVerb()}してね`
          : `移動先を${decorationTapVerb()}してね（施設やほかの飾りの近くには置けないよ）`);
    }
    return;
  }
  if (!decorationSelectedSlotId || !placedDecorations[decorationSelectedSlotId]) return;
  decorationMoveSourceSlotId = decorationSelectedSlotId;
  if (typeof showToast === 'function') showToast(`移動先の 空きスポットを ${decorationTapVerb()}してね`);
});
if (btnDecorationEditorRemove) btnDecorationEditorRemove.addEventListener('click', () => {
  if (decorationSelectedFreeId) {
    openDecorationFreeRemoveConfirm(decorationSelectedFreeId);
    return;
  }
  if (decorationSelectedSlotId) openDecorationRemoveConfirm(decorationSelectedSlotId);
});

let decorationInteractKeyWasDown = false;
// (旧 nearDecorationSlotId は近接表示の旧フロー専用だったため、旧フローと一緒に削除した)
let decorationPickerOpen = false;

// 2026/09/01 追加: 設置前に向きを自由に回せる「むき調整プレビュー」用の状態。
// 確定するまでは decorationInventory を消費せず、キャンセルすればアイテム選択に戻れる。
const decorationRotatePanel = document.getElementById('decoration-rotate-panel');
const btnDecorationRotateConfirm = document.getElementById('btn-decoration-rotate-confirm');
const btnDecorationRotateCancel  = document.getElementById('btn-decoration-rotate-cancel');
const DECORATION_ROTATE_SPEED = Math.PI * 0.9; // ラジアン/秒。1回転(2π)がだいたい7秒弱
let decorationPreviewActive = false;
let decorationPreviewSlotId: string | null = null;
let decorationPreviewFreePoint: { x: number; z: number } | null = null; // じゆう配置プレビュー中は対象地点を持つ
let decorationPreviewItemKey: string | null = null;
let decorationPreviewMesh: any = null;
let decorationPreviewRotation = 0;

// 2026/12/03 追加: アイテム選択パネルの対象。スポット設置か、じゆう配置かを持つ。
let decorationPickerTarget: { kind: 'slot'; slotId: string } | { kind: 'free'; x: number; z: number } | null = null;

/**
 * 所持しているアイテムの一覧ボタンを描画する
 * 2026/12/03 変更(cz・デコレ刷新): 所持数0の種類もグレー表示で出す(持っていない種類は
 * 存在自体が見えなかった問題の対応)。テーマ別に見出し付きで並べ、アイコン付きで
 * 見た目でも選べるようにする。0個の種類をタップすると入手方法のヒントが出る。
 * 一番下には「どうぐやで買う」ボタン(お店への導線)を付ける。
 */
function renderDecorationPickerList(slotId: string): void {
  if (!decorationPickerList) return;
  decorationPickerList.innerHTML = '';
  DECORATION_THEME_ORDER.forEach(theme => {
    const defs = DECORATION_ITEM_DEFS.filter(def => def.theme === theme);
    if (defs.length === 0) return;
    const header = document.createElement('div');
    header.style.fontSize = '12px';
    header.style.fontWeight = '700';
    header.style.opacity = '0.75';
    header.style.marginTop = '4px';
    header.textContent = theme;
    decorationPickerList.appendChild(header);
    defs.forEach(def => {
      const owned = decorationInventory[def.key] || 0;
      const btn = document.createElement('button');
      btn.className = 'btn';
      btn.style.boxShadow = '2px 2px 0 var(--ink)';
      if (owned > 0) {
        btn.style.background = 'var(--green)';
        btn.textContent = `${def.icon} ${def.label}（のこり${owned}）`;
        btn.addEventListener('click', () => {
          if (decorationPickerTarget && decorationPickerTarget.kind === 'free') {
            openDecorationFreeRotatePreview(decorationPickerTarget.x, decorationPickerTarget.z, def.key);
          } else {
            openDecorationRotatePreview(slotId, def.key);
          }
        });
      } else {
        // 持っていない種類はグレー表示。タップすると入手方法のヒントが出る。
        btn.style.background = 'var(--cream)';
        btn.style.opacity = '0.6';
        btn.textContent = `${def.icon} ${def.label}（もっていない・${getDecorationSourceHint(def)}）`;
        btn.addEventListener('click', () => {
          if (typeof showToast === 'function') showToast(`${def.label}は ${getDecorationSourceHint(def)}`);
        });
      }
      decorationPickerList.appendChild(btn);
    });
  });
  // お店への導線: どうぐやで買える種類もあるので、ピッカーから直接お店へ行けるようにする
  const shopBtn = document.createElement('button');
  shopBtn.className = 'btn';
  shopBtn.style.background = 'var(--gold)';
  shopBtn.style.boxShadow = '2px 2px 0 var(--ink)';
  shopBtn.style.marginTop = '4px';
  shopBtn.textContent = '🛍️ どうぐやで買う';
  shopBtn.addEventListener('click', () => {
    closeDecorationPicker();
    setDecorationMode(false);
    if (typeof openItemShop === 'function') openItemShop();
  });
  decorationPickerList.appendChild(shopBtn);
}

function openDecorationPicker(slotId: string): void {
  decorationPickerTarget = { kind: 'slot', slotId };
  decorationPickerOpen = true;
  renderDecorationPickerList(slotId);
  if (decorationPickerPanel) decorationPickerPanel.style.display = 'block';
}

/** じゆう配置用: タップした好きな場所を対象に、アイテム選択パネルを開く */
function openDecorationPickerForFreePoint(x: number, z: number): void {
  decorationPickerTarget = { kind: 'free', x, z };
  decorationPickerOpen = true;
  renderDecorationPickerList('');
  if (decorationPickerPanel) decorationPickerPanel.style.display = 'block';
}
function closeDecorationPicker(): void {
  decorationPickerOpen = false;
  decorationPickerTarget = null;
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
  if (!slot) return;
  decorationPreviewFreePoint = null;
  beginDecorationPreview(itemKey, slot.x, slot.z, slotId);
}

/** じゆう配置用: タップした地点で「むき調整プレビュー」を開く */
function openDecorationFreeRotatePreview(x: number, z: number, itemKey: string): void {
  decorationPreviewFreePoint = { x, z };
  beginDecorationPreview(itemKey, x, z, null);
}

/** むき調整プレビューの共通開始処理。slotId が null のときは じゆう配置用 */
function beginDecorationPreview(itemKey: string, x: number, z: number, slotId: string | null): void {
  const itemDef = DECORATION_ITEM_DEFS.find(d => d.key === itemKey);
  if (!itemDef) { decorationPreviewFreePoint = null; return; }

  closeDecorationPicker();
  decorationPreviewActive = true;
  decorationPreviewSlotId = slotId;
  decorationPreviewItemKey = itemKey;
  decorationPreviewRotation = Math.atan2(-x, -z); // 初期値は従来どおり中心向き

  decorationPreviewMesh = itemDef.build();
  decorationPreviewMesh.position.set(x, 0, z);
  decorationPreviewMesh.rotation.y = decorationPreviewRotation;
  islandScene.add(decorationPreviewMesh);

  // 2026/09/01 追加: 一覧からタップした直後にパネルが切り替わると「何を選んだんだっけ」と
  // なりやすいので、プレビュー中も選んだアイテム名を表示しておく
  const itemNameEl = document.getElementById('decoration-rotate-item-name');
  if (itemNameEl) itemNameEl.textContent = itemDef.label;

  // プレビュー中は空きスロットの光る輪マーカーを一旦隠す(実物が重なって見えるため)
  if (slotId && decorationSlotMarkers[slotId]) {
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
  decorationPreviewFreePoint = null;
  decorationPreviewItemKey = null;
  if (decorationRotatePanel) decorationRotatePanel.style.display = 'none';
}

/** 「これにする」。プレビュー中のメッシュ・向きをそのまま確定設置する */
function confirmDecorationRotatePreview(): void {
  const slotId = decorationPreviewSlotId;
  const freePoint = decorationPreviewFreePoint;
  const itemKey = decorationPreviewItemKey;
  const mesh = decorationPreviewMesh;
  const rotation = decorationPreviewRotation;
  decorationPreviewMesh = null; // teardownで消されないよう先に切り離す(このメッシュはそのまま設置に使う)
  teardownDecorationPreview();
  if (!itemKey || !mesh) return;
  if (slotId) {
    placeDecoration(slotId, itemKey, mesh, rotation);
    return;
  }
  if (freePoint) {
    // 選んだアイテムの大きさでは置けない場所だった場合は、メッシュを片付けて
    // アイテム選択に戻る(小さい飾りなら置けるかもしれないため)
    if (freeDecorations.length >= getFreeDecorationMax()) {
      islandScene.remove(mesh);
      if (typeof showToast === 'function') showToast(`じゆうに置けるのは ${getFreeDecorationMax()}こまでだよ`);
      return;
    }
    if (!canPlaceFreeDecoration(itemKey, freePoint.x, freePoint.z)) {
      islandScene.remove(mesh);
      if (typeof showToast === 'function') showToast('この大きさでは ここに置けないよ。ちいさい飾りか、べつの場所をえらんでね');
      openDecorationPickerForFreePoint(freePoint.x, freePoint.z);
      return;
    }
    placeFreeDecoration(itemKey, freePoint.x, freePoint.z, rotation, mesh);
  }
}
if (btnDecorationRotateConfirm) {
  btnDecorationRotateConfirm.addEventListener('click', confirmDecorationRotatePreview);
}

/** 「やめる」。プレビューを破棄してアイテム選択パネルへ戻る */
function cancelDecorationRotatePreview(): void {
  const slotId = decorationPreviewSlotId;
  const freePoint = decorationPreviewFreePoint;
  teardownDecorationPreview();
  if (typeof SFX !== 'undefined' && typeof SFX.cancel === 'function') SFX.cancel();
  if (slotId) openDecorationPicker(slotId);
  else if (freePoint) openDecorationPickerForFreePoint(freePoint.x, freePoint.z);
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
  // 2026/12/03 修正(小バグ): フェーズのチェックを付ける。UIからは未解放スポットに
  // 置けないが、直接呼ばれたときに置けてしまっていた。移動(moveDecorationToSlot)と同じ判定。
  const cleared = typeof getIslandGrowthStageCount === 'function' ? getIslandGrowthStageCount() : -1;
  if (!isPhaseReached(slot.minPhase, cleared)) {
    if (typeof showToast === 'function') showToast('まだ 解放されていないスポットだよ');
    return;
  }

  decorationInventory[itemKey] = (decorationInventory[itemKey] || 0) - 1;
  placedDecorations[slotId] = itemKey;
  // 2026/12/03 追加: 決めた向きを保存し、再読込でも同じ向きで表示されるようにする
  if (typeof rotationOverride === 'number' && Number.isFinite(rotationOverride)) {
    placedDecorationRotations[slotId] = rotationOverride;
  } else {
    delete placedDecorationRotations[slotId];
  }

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
  if (typeof placedDecorationRotations[sourceSlotId] === 'number') {
    placedDecorationRotations[destinationSlotId] = placedDecorationRotations[sourceSlotId]!;
    delete placedDecorationRotations[sourceSlotId];
  }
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
  delete placedDecorationRotations[slotId];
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

function nextFreeDecorationId(): string {
  freeDecorationSeq += 1;
  return `free-${freeDecorationSeq}`;
}

/**
 * じゆう配置で飾りを設置する(所持数を1消費する)。
 * prebuiltMesh を渡した場合はそれをそのまま使う(むき調整プレビュー確定用)。
 */
function placeFreeDecoration(itemKey: string, x: number, z: number, rotation: number, prebuiltMesh?: any): void {
  if ((decorationInventory[itemKey] || 0) <= 0) return;
  if (freeDecorations.length >= getFreeDecorationMax()) return;
  if (!canPlaceFreeDecoration(itemKey, x, z)) return;
  const itemDef = DECORATION_ITEM_DEFS.find(d => d.key === itemKey);
  if (!itemDef) return;

  decorationInventory[itemKey] = (decorationInventory[itemKey] || 0) - 1;
  const id = nextFreeDecorationId();
  freeDecorations.push({ id, itemKey, x, z, rotation });

  const mesh = prebuiltMesh || itemDef.build();
  mesh.position.set(x, 0, z);
  mesh.visible = true;
  mesh.rotation.y = rotation;
  islandScene.add(mesh);
  decorationFreeMeshes[id] = mesh;
  if (typeof (window as any).registerIslandDynamicObstacle === 'function') {
    (window as any).registerIslandDynamicObstacle(`deco-free:${id}`, x, z, getDecorationObstacleRadius(itemKey));
  }

  closeDecorationPicker();
  setDecorationFreeSelection(id);
  if (typeof showToast === 'function') showToast(`${itemDef.label}を かざったよ！`);
  if (typeof SFX !== 'undefined' && typeof SFX.menu === 'function') SFX.menu();
  checkDecorationCollectionMilestones();
  if (typeof saveGame === 'function') saveGame(false);
}

/** じゆう配置した飾りを、別の好きな場所へ移動する(所持数は変えない) */
function moveFreeDecoration(id: string, x: number, z: number): boolean {
  const rec = freeDecorations.find(item => item.id === id);
  const mesh = decorationFreeMeshes[id];
  if (!rec || !mesh) return false;
  if (!canPlaceFreeDecoration(rec.itemKey, x, z, id)) return false;
  rec.x = x;
  rec.z = z;
  mesh.position.set(x, 0, z);
  if (typeof (window as any).registerIslandDynamicObstacle === 'function') {
    (window as any).registerIslandDynamicObstacle(`deco-free:${id}`, x, z, getDecorationObstacleRadius(rec.itemKey));
  }
  return true;
}

/** じゆう配置した飾りを撤去し、所持数へ戻す */
function removeFreeDecoration(id: string): void {
  const index = freeDecorations.findIndex(item => item.id === id);
  if (index < 0) return;
  const rec = freeDecorations[index]!;
  const itemDef = DECORATION_ITEM_DEFS.find(d => d.key === rec.itemKey);

  freeDecorations.splice(index, 1);
  decorationInventory[rec.itemKey] = (decorationInventory[rec.itemKey] || 0) + 1;

  if (decorationFreeMeshes[id]) {
    islandScene.remove(decorationFreeMeshes[id]);
    delete decorationFreeMeshes[id];
  }
  if (typeof (window as any).unregisterIslandDynamicObstacle === 'function') {
    (window as any).unregisterIslandDynamicObstacle(`deco-free:${id}`);
  }
  setDecorationEditorSelection(null);

  if (typeof showToast === 'function') showToast(`${itemDef ? itemDef.label : 'アイテム'}を かたづけたよ`);
  if (typeof saveGame === 'function') saveGame(false);
}

/** じゆう配置の「かたづけますか？」確認(スポット側と同じ汎用ConfirmDialog) */
function openDecorationFreeRemoveConfirm(id: string): void {
  openConfirmDialog({
    message: 'かたづけますか？',
    yesLabel: 'かたづける',
    noLabel: 'やめる',
    onYes: () => removeFreeDecoration(id),
    onNo: () => { if (typeof SFX !== 'undefined' && typeof SFX.cancel === 'function') SFX.cancel(); },
  });
}

/**
 * セーブデータのロード後に、じゆう配置の記録からメッシュを作り直す。
 * 壊れた記録(存在しないアイテム種類・数値でない座標)は、その1件だけ飛ばす。
 */
function rebuildFreeDecorationsFromState(): void {
  Object.keys(decorationFreeMeshes).forEach(id => {
    islandScene.remove(decorationFreeMeshes[id]);
    if (typeof (window as any).unregisterIslandDynamicObstacle === 'function') (window as any).unregisterIslandDynamicObstacle(`deco-free:${id}`);
  });
  decorationFreeMeshes = {};
  freeDecorationSeq = 0;
  freeDecorations.forEach(rec => {
    const seqMatch = /^free-(\d+)$/.exec(rec.id);
    if (seqMatch) freeDecorationSeq = Math.max(freeDecorationSeq, Number(seqMatch[1]));
    const itemDef = DECORATION_ITEM_DEFS.find(d => d.key === rec.itemKey);
    if (!itemDef || !Number.isFinite(rec.x) || !Number.isFinite(rec.z)) return;
    const mesh = itemDef.build();
    mesh.position.set(rec.x, 0, rec.z);
    mesh.rotation.y = (typeof rec.rotation === 'number' && Number.isFinite(rec.rotation))
      ? rec.rotation
      : Math.atan2(-rec.x, -rec.z);
    islandScene.add(mesh);
    decorationFreeMeshes[rec.id] = mesh;
    if (typeof (window as any).registerIslandDynamicObstacle === 'function') {
      (window as any).registerIslandDynamicObstacle(`deco-free:${rec.id}`, rec.x, rec.z, getDecorationObstacleRadius(rec.itemKey));
    }
  });
}

/* ---------------------------------------------------------
   デコモード中の影マップ更新制御 (2026/12/05 追加)
   デコモード中はプレイヤーも島の住人も止まっていて、影を落とす物は
   「飾りの設置・移動・撤去」と「回転プレビューの回転」でしか動かない。
   それ以外の時間は島の影マップを使い回し、毎フレームの再描画
   (島全体で約140ドローコール) を省く。変化は次の方法で拾う:
     ・回転プレビュー中は通常更新に戻す (影も一緒に回るように)
     ・飾りの作り直し (rebuildIslandDecorationsFromState) で1回描き直す
     ・デコモード中に入力 (タップ/クリック/キー) があったフレームで
       1回描き直す。飾りの変更はすべて入力から始まるため取りこぼさない
     ・保険として約2秒に1回描き直す (成長アニメなど入力を伴わない変化用)
   デコモードを抜けたら通常更新に戻す。影の形・濃さ・範囲は変えない。
--------------------------------------------------------- */
let decoShadowFrozen = false;
let decoShadowSafetyFrames = 0;
let decoShadowInputDirty = false;
let decoShadowInputListenerBound = false;
function markDecorationShadowDirty(): void { decoShadowInputDirty = true; }
function setDecorationShadowFrozen(frozen: boolean): void {
  if (frozen === decoShadowFrozen) return;
  if (typeof islandRenderer === 'undefined' || !islandRenderer) return;
  if (frozen) {
    islandRenderer.shadowMap.autoUpdate = false;
    islandRenderer.shadowMap.needsUpdate = true;
    decoShadowSafetyFrames = 0;
  } else {
    islandRenderer.shadowMap.autoUpdate = true;
  }
  decoShadowFrozen = frozen;
}
function updateDecorationShadowState(): void {
  if (!decorationModeActive) {
    if (decoShadowFrozen) setDecorationShadowFrozen(false);
    return;
  }
  if (!decoShadowInputListenerBound) {
    document.addEventListener('pointerdown', markDecorationShadowDirty, true);
    document.addEventListener('keydown', markDecorationShadowDirty, true);
    decoShadowInputListenerBound = true;
  }
  if (decorationPreviewActive) {
    if (decoShadowFrozen) setDecorationShadowFrozen(false);
    return;
  }
  if (!decoShadowFrozen) { setDecorationShadowFrozen(true); return; }
  if (decoShadowInputDirty) {
    decoShadowInputDirty = false;
    if (typeof islandRenderer !== 'undefined' && islandRenderer) islandRenderer.shadowMap.needsUpdate = true;
    decoShadowSafetyFrames = 0;
    return;
  }
  if (++decoShadowSafetyFrames >= 120) {
    if (typeof islandRenderer !== 'undefined' && islandRenderer) islandRenderer.shadowMap.needsUpdate = true;
    decoShadowSafetyFrames = 0;
  }
}

/** 毎フレーム呼ばれる接近判定。island-stage.tsのメインループから呼ばれる */
function updateDecorationProximity(dt?: number): void {
  updateDecorationShadowState();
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
  // デコレモードでないときは、近づいて操作する旧フローは使わない(デコレモード側に一本化)。
  // 旧フローはこの return の下に残っていて永遠に実行されない死にコードだったため、
  // 2026/12/04 判断バッチで削除した。設置・撤去はデコレモードの操作で行う。
  if (decorationTalkHintEl) decorationTalkHintEl.style.display = 'none';
  decorationInteractKeyWasDown = false;
  return;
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
  const slotEntries = DECORATION_SLOTS
    .filter(slot => isPhaseReached(slot.minPhase, cleared) && !!placedDecorations[slot.id])
    .map(slot => {
      const itemDef = DECORATION_ITEM_DEFS.find(d => d.key === placedDecorations[slot.id]);
      return { slotId: slot.id, slotLabel: slot.label, itemLabel: itemDef ? itemDef.label : '?' };
    });
  // 2026/12/03 追加: じゆう配置した分も同じ一覧に混ぜる(slotIdにはfree側のIDを入れる)
  const freeEntries = freeDecorations.map(rec => {
    const itemDef = DECORATION_ITEM_DEFS.find(d => d.key === rec.itemKey);
    return { slotId: rec.id, slotLabel: 'じゆう配置', itemLabel: itemDef ? itemDef.label : '?' };
  });
  return [...slotEntries, ...freeEntries];
}
window.getPlacedDecorationSummary = getPlacedDecorationSummary;

/**
 * もちものメニューの「行く」ボタンから呼ばれる。プレイヤーを対象スロットの真上へ直接移動させ、
 * メニューを閉じる。歩いて捜す手間そのものをなくすのが目的なので、ガイド線などは出さず即ワープでよい。
 */
function teleportToDecorationSlot(slotId: string): void {
  const slot = DECORATION_SLOTS.find(s => s.id === slotId);
  if (!slot) {
    // 2026/12/03 追加: じゆう配置の「行く」も同じボタンから呼ばれるため、そちらも探す
    const rec = freeDecorations.find(item => item.id === slotId);
    if (!rec) return;
    const modal = document.getElementById('inventory-modal');
    if (modal) modal.style.display = 'none';
    islandPlayer.position.x = rec.x;
    islandPlayer.position.z = rec.z;
    if (typeof showToast === 'function') showToast('じゆう配置の場所まで ワープしたよ');
    if (typeof SFX !== 'undefined' && typeof SFX.menu === 'function') SFX.menu();
    return;
  }
  const modal = document.getElementById('inventory-modal');
  if (modal) modal.style.display = 'none';
  islandPlayer.position.x = slot.x;
  islandPlayer.position.z = slot.z;
  if (typeof showToast === 'function') showToast(`${slot.label}まで ワープしたよ`);
  if (typeof SFX !== 'undefined' && typeof SFX.menu === 'function') SFX.menu();
}
window.teleportToDecorationSlot = teleportToDecorationSlot;
