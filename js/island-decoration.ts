/* =========================================================
   island-decoration.ts — 島の空きスポットに家具を飾る「デコレーションモード」
   依存: THREE, config.js, models-scenery.js(buildBench/buildFlowerBed/buildStoneLantern),
        island-scene.js(islandScene/islandPlayer/getCurrentIslandRadius)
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
  /** seedKey(スロットID/配置ID)から色などを決定的に選ぶ。省略時は種類名で決まる */
  build: (seedKey?: string) => any;
  /** ピッカー・お店で見せる絵文字アイコン */
  icon: string;
  /** どうぐやでの値段(コイン)。0=どうぐやでは売らない(宝箱・ダイヤショップなどの限定品) */
  price: number;
  /** テーマ(ピッカーでグループ分けして見せる) */
  theme: '自然' | '和風' | '海' | 'お菓子' | 'ふしぎ';
  /** 主な入手ルート。'shop'=どうぐや、'chest'=ステージの宝箱、'diamond'=ダイヤショップ、'dex'=全図鑑達成の記念報酬、'hidden'=迷宮の隠し、'infinite'=無限の島の制覇報酬 */
  source: 'shop' | 'chest' | 'diamond' | 'dex' | 'hidden' | 'infinite';
  /** フェーズB/C到達報酬で1個ずつもらえる、最初の7種だけ true */
  starter: boolean;
  /** 2026/12/09 追加(店の品揃えパワーアップ): このステージに着いたらどうぐやに並ぶ(未指定=最初から) */
  unlockStage?: number;
  /**
   * 2026/12/09 追加(家具の効果): 島に置いている間だけ、なかま全員に効くボーナス。
   * 同じ種類を複数置いても1回だけ数える。黄金の図鑑台は記念品なので付けない。
   */
  effect?: { hp?: number; atk?: number; mp?: number };
}
/**
 * 配置ID/スロットIDから色を決定的に選ぶ(2026/12/16 修正・モーション
 * 点検ループ15)。以前は build のたびに Math.random() で花だん・
 * パラソル・あじさいの色を抽選していたため、Undo や再構築・再読込で
 * 同じ配置の色が変わっていた。セーブ形式は変えず、IDのハッシュで決める。
 */
function decorationColorFor(seedKey: string, colors: number[]): number {
  let hash = 2166136261;
  for (let i = 0; i < seedKey.length; i++) {
    hash ^= seedKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return colors[Math.abs(hash) % colors.length]!;
}
/** 色違い家具のメッシュを、配置の同一性(seedKey)つきで作る */
function buildDecorationMesh(def: DecorationItemDef, seedKey: string): any {
  const mesh = def.build(seedKey);
  if (mesh) {
    mesh.userData = mesh.userData || {};
    mesh.userData.decorationSeedKey = seedKey;
  }
  return mesh;
}
/**
 * 既存メッシュの seed が配置先と違う場合だけ作り直す(ゴーストで作った
 * 色と、確定した配置IDから決まる色を一致させ、再構築で色が跳ばない)。
 */
function ensureDecorationMeshSeed(mesh: any, def: DecorationItemDef, seedKey: string): any {
  if (!mesh) return buildDecorationMesh(def, seedKey);
  if (mesh.userData?.decorationSeedKey === seedKey) return mesh;
  const rebuilt = buildDecorationMesh(def, seedKey);
  rebuilt.position.copy(mesh.position);
  rebuilt.rotation.copy(mesh.rotation);
  rebuilt.scale.copy(mesh.scale);
  rebuilt.visible = mesh.visible;
  if (mesh.parent) {
    mesh.parent.add(rebuilt);
    mesh.parent.remove(mesh);
  }
  disposeDecorationMesh(mesh);
  return rebuilt;
}
const DECORATION_ITEM_DEFS: DecorationItemDef[] = [
  { key: 'bench',     label: 'ベンチ',       build: () => buildBench(),     icon: '🪑', price: 30, theme: '自然', source: 'shop', starter: true , effect: { hp: 5 }},
  { key: 'flowerbed', label: '花だん',       build: (seedKey) => buildFlowerBed(decorationColorFor(`flowerbed:${seedKey ?? 'flowerbed'}`, [0xe85a5a, 0xf2a6c6, 0xffd166])), icon: '🌷', price: 30, theme: '自然', source: 'shop', starter: true , effect: { mp: 2 }},
  { key: 'lantern',   label: 'とうろう',     build: () => buildStoneLantern(), icon: '🏮', price: 30, theme: '和風', source: 'shop', starter: true , effect: { mp: 2 }},
  // 2026/09/01 追加: デコ部屋+既存プロップ流用で3種追加、かざれる種類を7種に拡大
  { key: 'cottage',   label: 'デコ部屋',     build: () => buildDecoCottage(), icon: '🏠', price: 30, theme: 'お菓子', source: 'shop', starter: true , effect: { hp: 6 }},
  { key: 'lamppost',  label: 'がいとう',     build: () => buildLamppost(),  icon: '💡', price: 30, theme: '和風', source: 'shop', starter: true , effect: { mp: 1 }},
  { key: 'parasol',   label: 'パラソル席',   build: (seedKey) => buildParasolTable(decorationColorFor(`parasol:${seedKey ?? 'parasol'}`, [0xe85a5a, 0x4a9ac9, 0xffd166])), icon: '⛱️', price: 30, theme: '海', source: 'shop', starter: true , effect: { hp: 5 }},
  { key: 'cratebuoy', label: 'きばこ',       build: () => buildCrateBuoyStack(), icon: '📦', price: 30, theme: '海', source: 'shop', starter: true , effect: { atk: 1 }},
  // 2026/12/03 追加(cz・デコレ刷新): 既存モデル流用で10種追加、かざれる種類を17種に拡大。
  // どうぐやで買える6種(50〜100コイン)、宝箱だけのレア家具3種、ダイヤショップ限定1種。
  // 2026/12/06 変更(宝箱見直し Phase 1): 宝箱から家具が出る仕組みは廃止。
  // レア家具3種は入手先を移行した(カップケーキ・光るキノコ=おまつり特別屋台の実り交換、
  // キャンディケーン=どうぐやの高額枠100コイン)。既に持っている分はそのまま使える。
  // 2026/12/06 変更(宝箱レア度): 家具は金の宝箱から出るようになった (全18種・未所持優先)。
  // おまつり実り交換・ボスラッシュ・ダイヤショップ限定だった4種は宝箱入手に移行。
  // どうぐやの家具販売はそのまま残す (価格不変)。

  { key: 'palmtree',    label: 'ヤシの木',       build: () => buildPalmTree(0, 0, 1), icon: '🌴', price: 60, theme: '自然', source: 'shop', starter: false , effect: { hp: 5 }},
  { key: 'rock',        label: '岩',           build: () => buildRockClusterProp(), icon: '🪨', price: 50, theme: '自然', source: 'shop', starter: false , effect: { atk: 1 }},
  { key: 'berrybush',   label: 'ベリーの木',   build: () => buildBerryBushProp(),  icon: '🫐', price: 80, theme: '自然', source: 'shop', starter: false , effect: { hp: 5 }},
  { key: 'fallenlog',   label: '倒木',         build: () => buildFallenLogProp(),  icon: '🪵', price: 50, theme: '自然', source: 'shop', starter: false , effect: { hp: 3 }},
  { key: 'signboard',   label: '看板',         build: () => buildSignboard('くうたび'), icon: '🪧', price: 60, theme: '和風', source: 'shop', starter: false , effect: { mp: 1 }},
  { key: 'dryingnet',   label: '干し網',       build: () => buildDryingNet(),      icon: '🎣', price: 70, theme: '海',   source: 'shop', starter: false , effect: { atk: 1 }},
  { key: 'cupcake',     label: 'カップケーキ', build: () => buildCupcakeProp(),    icon: '🧁', price: 0,  theme: 'お菓子', source: 'chest', starter: false , effect: { atk: 2 }},
  { key: 'candycane',   label: 'キャンディケーン', build: () => buildCandyCaneProp(), icon: '🍬', price: 100, theme: 'お菓子', source: 'shop', starter: false , effect: { atk: 2 }},
  { key: 'glowmushroom', label: '光るキノコ',  build: () => buildGlowMushroomClusterProp(), icon: '🍄', price: 0, theme: '自然', source: 'chest', starter: false , effect: { mp: 3 }},
  // ウィルオウィスプは人魂の光だけのモデルなので、地面に置くと半分埋まって見える。
  // 浮かせたラッパーに入れて、ほたるのように空中で光る家具にする。
  { key: 'willowisp',  label: 'ウィルオウィスプ', build: () => { const inner = buildWillOWispProp(); const g = new THREE.Group(); inner.position.y = 0.9; g.add(inner); return g; }, icon: '🔮', price: 0, theme: 'ふしぎ', source: 'chest', starter: false, effect: { mp: 3 } },
  // 2026/12/03 追加(dn・ボスラッシュ): ラッシュ限定の家具。マイルストーン(5連勝・EX制覇)でもらえる。
  // 「全種類集めた」マイルストーンの対象にも入る(宝箱レア・ダイヤ限定と同じ扱い)。
  // 2026/12/06 変更(宝箱レア度): 入手先は金の宝箱に移行 (ボスラッシュ廃止に伴う付け替え)。

  { key: 'trophy',     label: 'トロフィー',     build: () => buildTrophyProp(),    icon: '🏆', price: 0,  theme: 'ふしぎ', source: 'chest', starter: false , effect: { atk: 1 }},
  // 2026/12/08 追加(全図鑑達成報酬): つかまえられる種を全部集めたときだけもらえる記念家具。
  // 飾って調べると達成日とBGMジュークボックスが開く。宝箱抽選・家具コンプリート判定には入れない。
  { key: 'dexstand',   label: '黄金の図鑑台',   build: () => buildDexStand(),      icon: '📖', price: 0,  theme: 'ふしぎ', source: 'dex', starter: false },
  // 2026/12/09 追加(迷宮再設計 Phase 1): ステージ1の深い隠し(ろうそく3本)の家具。
  // 宝箱抽選には入れず、隠しの固定宝箱からだけ出る。家具コンプリート判定には入れる。
  { key: 'creamsofa',  label: 'クリームのソファ', build: () => buildCreamSofa(),  icon: '🛋️', price: 0,  theme: 'お菓子', source: 'hidden', starter: false , effect: { hp: 8 }},
  // 2026/12/09 追加(店の品揃えパワーアップ): ステージの節目でどうぐやに並ぶ家具8種。
  // 既存のプロップ生成関数を流用し、新規ジオメトリは書いていない。価格は既存の店家具(30〜100コイン)の
  // 帯に合わせ、節目が進むほど少し高くした。金の宝箱の抽選にも節目到達後だけ入る(下の chestDefs)。
  { key: 'leafytree',  label: 'ひろばの木',       build: () => buildLeafyTreeProp(),  icon: '🌳', price: 70,  theme: '自然', source: 'shop', starter: false, unlockStage: 5 , effect: { hp: 4 }},
  { key: 'shellpile',  label: 'かいがらの山',     build: () => buildShellProp(),      icon: '🐚', price: 60,  theme: '海',   source: 'shop', starter: false, unlockStage: 5 , effect: { mp: 1 }},
  { key: 'pinetree',   label: 'まつの木',         build: () => buildPineTreeProp(),   icon: '🌲', price: 80,  theme: '自然', source: 'shop', starter: false, unlockStage: 9 , effect: { hp: 4 }},
  { key: 'starfish',   label: 'ひとでのかざり',   build: () => buildStarfishProp(),   icon: '⭐', price: 70,  theme: '海',   source: 'shop', starter: false, unlockStage: 9 , effect: { mp: 2 }},
  { key: 'tidepool',   label: 'しおだまり',       build: () => buildTidePoolProp(),   icon: '🪸', price: 100, theme: '海',   source: 'shop', starter: false, unlockStage: 13 , effect: { hp: 4 }},
  { key: 'hydrangea',  label: 'あじさいの花だん', build: (seedKey) => buildFlowerBed(decorationColorFor(`hydrangea:${seedKey ?? 'hydrangea'}`, [0x8a7fd6, 0x6a9ad6, 0xc9a6e8])), icon: '💐', price: 130, theme: '自然', source: 'shop', starter: false, unlockStage: 16 , effect: { mp: 2 }},
  { key: 'sunsetparasol', label: 'ゆうやけのパラソル席', build: () => buildParasolTable(0xf28c4b), icon: '🌇', price: 140, theme: '海', source: 'shop', starter: false, unlockStage: 16 , effect: { hp: 6 }},
  { key: 'bamboolantern', label: '竹の行灯',   build: () => buildBambooLanternProp(), icon: '🏮', price: 0,  theme: '和風', source: 'hidden', starter: false, effect: { mp: 2 }},
  { key: 'fruitshelf',    label: 'フルーツの棚', build: () => buildFruitShelfProp(),    icon: '🍎', price: 0,  theme: 'お菓子', source: 'hidden', starter: false, effect: { hp: 4 }},
  { key: 'spiritlamp',    label: '精霊のランプ', build: () => buildSpiritLampProp(),    icon: '🔮', price: 0,  theme: 'ふしぎ', source: 'hidden', starter: false, effect: { mp: 3 }},
  { key: 'irontable',     label: '鉄板テーブル', build: () => buildIronTableProp(),     icon: '🍳', price: 0,  theme: 'お菓子', source: 'hidden', starter: false, effect: { hp: 5 }},
  // 2026/12/09 追加(迷宮再設計 Phase 3): ステージ8の深い隠し(窯の裏の壁を食べる)の家具。
  { key: 'kilnornament',  label: '窯の置物',     build: () => buildKilnOrnamentProp(),  icon: '🍞', price: 0,  theme: 'お菓子', source: 'hidden', starter: false, effect: { hp: 3 }},
  // 2026/12/09 追加(迷宮再設計 Phase 3): ステージ6の深い隠し(滝の裏)の家具。
  { key: 'shipwheel',     label: '船の舵輪',   build: () => buildShipWheelProp(),     icon: '🛞', price: 0,  theme: '海',   source: 'hidden', starter: false, effect: { atk: 1 }},
  // 2026/12/10 追加(無限の島): 30階層制覇の記念家具(初回のみ)。宝箱抽選・店には入れない。
  // 効果は全置き合計が上限(HP70/攻撃12/MP25)内に収まる小さな値にした
  // (全置き合計は HP+67→70・攻撃+10→11・MP+22→24 で上限内)。
  { key: 'abyssmonument', label: '深海の記念碑', build: () => buildAbyssMonumentProp(), icon: '🌊', price: 0,  theme: 'ふしぎ', source: 'infinite', starter: false, effect: { hp: 3, atk: 1, mp: 2 }},
  // 2026/12/14 追加(隠し家具): ステージ13〜17の隠し報酬家具5種。宝箱抽選・店には入れず、
  // 各ステージの隠し報酬経路(記憶の扉の金箱/隠し部屋のクイズ・レア敵・金箱)からだけ出る。
  // 全置き合計は HP+76/攻撃+11/MP+28 になり、上限(HP70/攻撃12/MP25)で止まる
  // (computeDecorationBonuses の上限が既存仕様。攻撃は上限内)。
  { key: 'yakiimostall',    label: '焼きいも屋台',     build: () => buildYakiimoStallProp(),    icon: '🍠', price: 0, theme: 'お菓子', source: 'hidden', starter: false, effect: { hp: 3 }},
  { key: 'kakigorimachine', label: 'かき氷機',         build: () => buildKakigoriMachineProp(), icon: '🍧', price: 0, theme: 'お菓子', source: 'hidden', starter: false, effect: { mp: 2 }},
  { key: 'hoshigakinoren',  label: '干し柿のれん',     build: () => buildHoshigakiNorenProp(),  icon: '🍊', price: 0, theme: '和風',   source: 'hidden', starter: false, effect: { hp: 3 }},
  { key: 'ameitotrolley',   label: '飴の糸のトロッコ', build: () => buildAmeitoTrolleyProp(),   icon: '🚃', price: 0, theme: 'ふしぎ', source: 'hidden', starter: false, effect: { atk: 1 }},
  { key: 'hakkoukame',      label: '発酵の甕',         build: () => buildHakkouKameProp(),      icon: '🏺', price: 0, theme: '和風',   source: 'hidden', starter: false, effect: { mp: 2 }},
];

/** ピッカーでテーマ別に並べる順番 */
const DECORATION_THEME_ORDER: Array<DecorationItemDef['theme']> = ['自然', '和風', '海', 'お菓子', 'ふしぎ'];

/** 家具の種類から定義を引く(宝箱・スタンプなど、他ファイルからの付与で使う) */
function getDecorationItemDef(itemKey: string): DecorationItemDef | undefined {
  return DECORATION_ITEM_DEFS.find(d => d.key === itemKey);
}
window.getDecorationItemDef = getDecorationItemDef;
window.DECORATION_ITEM_DEFS = DECORATION_ITEM_DEFS;

/** 家具を在庫に足す(宝箱・スタンプ・ダイヤショップからの付与で使う)。成功したら true */
function grantDecorationItem(itemKey: string, count: number = 1): boolean {
  const def = getDecorationItemDef(itemKey);
  if (!def) return false;
  decorationInventory[itemKey] = (decorationInventory[itemKey] || 0) + count;
  if (typeof checkDecorationCollectionMilestones === 'function') checkDecorationCollectionMilestones();
  return true;
}
window.grantDecorationItem = grantDecorationItem;

/**
 * 2026/12/08 追加(全図鑑達成報酬): 黄金の図鑑台を1個だけ渡す(config.ts の checkDexCompletion から呼ぶ)。
 * 既に持っている・飾ってある場合は二重に渡さない。
 */
function grantDexCompleteFurniture(): void {
  if (hasDecorationKind('dexstand')) return;
  grantDecorationItem('dexstand', 1);
}
window.grantDexCompleteFurniture = grantDexCompleteFurniture;

/** ピッカーで所持数0の種類に付ける、入手方法のヒント */
function getDecorationSourceHint(def: DecorationItemDef): string {
  switch (def.source) {
    case 'shop': return 'どうぐやで買えるよ';
    case 'chest': return '金の宝箱から出るよ';
    case 'diamond': return 'ダイヤショップ限定だよ';
    case 'dex': return 'ずかんを コンプリートすると もらえるよ';
    case 'hidden': return '迷宮の かくし場所で見つかるよ';
    case 'infinite': return '無限の島を 制覇すると もらえるよ';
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
  // 2026/12/14 修正(リリース前点検): 自由配置分が漏れていた。自由配置中の
  // 隠し家具が未所持扱いになり「1回だけ」の隠し報酬が再付与されていた
  // (hasDecorationKind と同じく在庫+固定配置+自由配置で数える)。
  if (typeof freeDecorations !== 'undefined' && Array.isArray(freeDecorations)) {
    freeDecorations.forEach(rec => { if (rec && rec.itemKey === itemKey) count++; });
  }
  return count;
}
window.getDecorationOwnedCount = getDecorationOwnedCount;

/* ---------------------------------------------------------
   家具の効果 (2026/12/09 追加)
   島に置いている家具の種類ごとに、なかま全員へ小さなボーナスが付く。
   ・所持ではなく配置で効く(固定スポット・じゆう配置の両方を数える)
   ・同じ種類を複数置いても1回だけ
   ・合計は配置状態から毎回計算し、差分だけをステータスへ反映する
     (図鑑ボーナスと同じ差分方式。反映済みの合計はセーブに控える)
   全28種を置いた合計は 最大HP+55 / こうげき+9 / 最大MP+17 で、
   図鑑ボーナス合計(HP+130・攻撃+18)より小さく抑えてある。
   将来家具が増えても暴走しないよう、合計にも上限を付けた。
--------------------------------------------------------- */
interface DecorationBonuses { hp: number; atk: number; mp: number; }
// 2026/12/09 変更(迷宮再設計 Phase 3): 隠し家具4種(精霊のランプ・船の舵輪・鉄板テーブル・
// 窯の置物)の追加で全置き合計がHP+67/攻撃+10/MP+22になるため、上限を引き上げた
// (図鑑ボーナスHP+130・攻撃+18より小さい水準は維持)。
const DECORATION_BONUS_CAPS: DecorationBonuses = { hp: 70, atk: 12, mp: 25 };
let decoHpBonusApplied = 0;
let decoAtkBonusApplied = 0;
let decoMpBonusApplied = 0;

/** 今島に置いてある家具の種類(重複なし・実在する種類だけ) */
function getPlacedDecorationKinds(): string[] {
  const kinds = new Set<string>();
  if (typeof placedDecorations !== 'undefined' && placedDecorations) {
    Object.values(placedDecorations).forEach(k => { if (getDecorationItemDef(k)) kinds.add(k); });
  }
  if (typeof freeDecorations !== 'undefined' && Array.isArray(freeDecorations)) {
    freeDecorations.forEach(rec => { if (rec && getDecorationItemDef(rec.itemKey)) kinds.add(rec.itemKey); });
  }
  return [...kinds];
}
window.getPlacedDecorationKinds = getPlacedDecorationKinds;

/** 置いてある種類から効果の合計を計算する(種類ごとに1回・合計上限つき) */
function computeDecorationBonuses(kinds: string[] = getPlacedDecorationKinds()): DecorationBonuses {
  const total: DecorationBonuses = { hp: 0, atk: 0, mp: 0 };
  [...new Set(kinds)].forEach(key => {
    const def = getDecorationItemDef(key);
    if (!def || !def.effect) return;
    total.hp += def.effect.hp || 0;
    total.atk += def.effect.atk || 0;
    total.mp += def.effect.mp || 0;
  });
  total.hp = Math.min(total.hp, DECORATION_BONUS_CAPS.hp);
  total.atk = Math.min(total.atk, DECORATION_BONUS_CAPS.atk);
  total.mp = Math.min(total.mp, DECORATION_BONUS_CAPS.mp);
  return total;
}
window.computeDecorationBonuses = computeDecorationBonuses;

/** 家具1種の効果表示(例: 最大HP+5)。効果が無い家具は記念品として表示する */
function getDecorationEffectText(def: DecorationItemDef): string {
  const e = def.effect;
  if (!e) return def.key === 'dexstand' ? '記念品（強さの効果なし）' : '効果なし';
  const parts: string[] = [];
  if (e.hp) parts.push(`最大HP+${e.hp}`);
  if (e.atk) parts.push(`こうげき+${e.atk}`);
  if (e.mp) parts.push(`最大MP+${e.mp}`);
  return parts.length ? parts.join('・') : '効果なし';
}
window.getDecorationEffectText = getDecorationEffectText;

/** 置いている家具の効果合計の表示(例: 最大HP+18・こうげき+1・最大MP+5) */
function getDecorationBonusSummaryText(bonuses: DecorationBonuses = computeDecorationBonuses()): string {
  const parts: string[] = [];
  if (bonuses.hp) parts.push(`最大HP+${bonuses.hp}`);
  if (bonuses.atk) parts.push(`こうげき+${bonuses.atk}`);
  if (bonuses.mp) parts.push(`最大MP+${bonuses.mp}`);
  return parts.length ? parts.join('・') : 'まだ効果なし';
}
window.getDecorationBonusSummaryText = getDecorationBonusSummaryText;

/** ステータスへ反映済みの家具ボーナス合計(新規なかまの計算・セーブで使う) */
function getDecorationBonusApplied(): DecorationBonuses {
  return { hp: decoHpBonusApplied, atk: decoAtkBonusApplied, mp: decoMpBonusApplied };
}
window.getDecorationBonusApplied = getDecorationBonusApplied;

/** セーブから反映済み合計を戻す(旧セーブは0として扱う) */
function setDecorationBonusApplied(hp: number, atk: number, mp: number): void {
  const safe = (v: number) => (typeof v === 'number' && Number.isFinite(v)) ? Math.max(0, Math.floor(v)) : 0;
  // 2026/12/26修正(周DD): 合計上限を超えた記録は上限で止める。
  // computeDecorationBonuses は上限つきのため正規のセーブでは超えないが、
  // 上限超えの記録をそのまま戻すと、配置との差分反映で最大HP・攻撃・
  // 最大MPが大きく引かれて潰れていた。価格・効果量・上限は変えない。
  decoHpBonusApplied = Math.min(safe(hp), DECORATION_BONUS_CAPS.hp);
  decoAtkBonusApplied = Math.min(safe(atk), DECORATION_BONUS_CAPS.atk);
  decoMpBonusApplied = Math.min(safe(mp), DECORATION_BONUS_CAPS.mp);
}
window.setDecorationBonusApplied = setDecorationBonusApplied;

/** 新規開始用: 反映済み合計だけを0へ戻す(なかまのステータスは新規開始側で作り直される) */
function resetDecorationBonusApplied(): void {
  decoHpBonusApplied = 0;
  decoAtkBonusApplied = 0;
  decoMpBonusApplied = 0;
}
window.resetDecorationBonusApplied = resetDecorationBonusApplied;

/**
 * 家具ボーナスの差分を1体へ反映する。
 * HPは受けたダメージ量を保つ(増えたら現在HPも同量増え、減ったら同量減る。倒れている仲間は0のまま)。
 * MPは増えたら現在MPも同量増え、減ったら最大値に収めるだけにする。
 */
function applyDecorationBonusDeltaToFighter(f: Fighter, dHp: number, dAtk: number, dMp: number): void {
  if (dHp !== 0) {
    f.maxHp = Math.max(1, f.maxHp + dHp);
    if (f.hp > 0) f.hp = Math.min(f.maxHp, Math.max(1, f.hp + dHp));
  }
  if (dAtk !== 0) f.atk = Math.max(1, f.atk + dAtk);
  if (dMp !== 0 && typeof f.maxMp === 'number') {
    f.maxMp = Math.max(1, f.maxMp + dMp);
    if (typeof f.mp === 'number') {
      f.mp = dMp > 0 ? Math.min(f.maxMp, f.mp + dMp) : Math.min(f.mp, f.maxMp);
      f.mp = Math.max(0, f.mp);
    }
  }
}

/**
 * 配置状態から家具ボーナスを計算し、反映済みとの差分だけをなかま全員へ反映する。
 * 置く・しまう・移動・元に戻す・ロードのあとに呼ぶ。差分が無ければ何もしない。
 * @returns 反映したかどうか
 */
function reconcileDecorationBonuses(): boolean {
  const desired = computeDecorationBonuses();
  const dHp = desired.hp - decoHpBonusApplied;
  const dAtk = desired.atk - decoAtkBonusApplied;
  const dMp = desired.mp - decoMpBonusApplied;
  if (dHp === 0 && dAtk === 0 && dMp === 0) return false;
  const fighters: Fighter[] = [];
  const seen = new Set<any>();
  const pushAll = (list: any) => {
    if (!Array.isArray(list)) return;
    list.forEach(f => { if (f && !seen.has(f)) { seen.add(f); fighters.push(f); } });
  };
  // 主人公+パーティ+ボックス。ゲストNPCと協力戦闘の複製には付けない
  if (typeof (window as any).getPlayerFighters === 'function') pushAll((window as any).getPlayerFighters());
  else if (typeof window.getAllFighters === 'function') pushAll(window.getAllFighters());
  pushAll(window.box);
  fighters.forEach(f => applyDecorationBonusDeltaToFighter(f, dHp, dAtk, dMp));
  decoHpBonusApplied = desired.hp;
  decoAtkBonusApplied = desired.atk;
  decoMpBonusApplied = desired.mp;
  if (typeof window.updatePartyPanel === 'function') window.updatePartyPanel();
  if (typeof window.updateAllyHpList === 'function') window.updateAllyHpList();
  return true;
}
window.reconcileDecorationBonuses = reconcileDecorationBonuses;

/**
 * 2026/12/06 追加(宝箱レア度): 金の宝箱から出す家具を1つ抽選する。
 * 全18種が対象。まだ持っていない種類があれば、その中から出す (集め切りやすくするため)。
 * 全種類持っていれば、全種類から出す (家具は複数所持できるので重複も無駄にならない)。
 */
function rollChestFurnitureKey(): string | null {
  if (!Array.isArray(DECORATION_ITEM_DEFS) || DECORATION_ITEM_DEFS.length === 0) return null;
  // 2026/12/08 追加(全図鑑達成報酬): 黄金の図鑑台(source='dex')は宝箱からは出さない
  const chestDefs = DECORATION_ITEM_DEFS.filter(d => d.source !== 'dex');
  // 2026/12/09 追加(迷宮再設計 Phase 1): 隠しの家具(source='hidden')は宝箱抽選に入れず、
  // 迷宮の隠し場所でのみ入手できるようにする
  // 2026/12/09 追加(店の品揃えパワーアップ): 節目の家具(unlockStage付き)は、その節目に
  // 着くまでは宝箱からも出さない(店の新入荷の楽しみを先取りしないため)
  const chestPoolDefs = chestDefs.filter(d => d.source !== 'hidden' && d.source !== 'infinite'
    && (!d.unlockStage || (typeof isStageReachedNo === 'function' && isStageReachedNo(d.unlockStage))));
  const unowned = chestPoolDefs.filter(d => getDecorationOwnedCount(d.key) === 0);
  const pool = unowned.length ? unowned : chestPoolDefs;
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
  bench: 0.8, flowerbed: 0.95, lantern: 0.55, cottage: 1.25, bamboolantern: 0.45, fruitshelf: 0.75, spiritlamp: 0.45, irontable: 0.85, kilnornament: 0.5, shipwheel: 0.6,
  lamppost: 0.48, parasol: 1.05, cratebuoy: 0.72,
  // 2026/12/03 追加(cz): 新家具10種の半径。干し網(幅2.4)・倒木は横に長いので大きめ。
  palmtree: 0.55, rock: 0.6, berrybush: 0.7, fallenlog: 0.9, signboard: 0.5,
  dryingnet: 1.0, cupcake: 0.55, candycane: 0.45, glowmushroom: 0.6, willowisp: 0.5,
  // トロフィー(台座つきで小さいので0.55)。
  trophy: 0.55,
  // 2026/12/09 追加(店の品揃えパワーアップ): 節目の家具8種(みはらし台は2026/12/11撤去)。
  leafytree: 0.7, shellpile: 0.55, pinetree: 0.6, starfish: 0.5, tidepool: 0.75, hydrangea: 0.95, sunsetparasol: 1.05,
  // 黄金の図鑑台(台座+本で幅0.86。近づいて調べられるよう少し小さめ)。
  dexstand: 0.55,
  // クリームのソファ(幅1.56の横長ソファ)。
  creamsofa: 0.95,
  // 2026/12/10 追加(無限の島): 深海の記念碑(石碑+結晶。幅0.9ほど)。
  abyssmonument: 0.6,
  // 2026/12/14 追加(隠し家具): ステージ13〜17の隠し報酬家具5種。
  yakiimostall: 0.8, kakigorimachine: 0.55, hoshigakinoren: 0.75, ameitotrolley: 0.85, hakkoukame: 0.6,
};
function getDecorationObstacleRadius(itemKey: string): number {
  return DECORATION_OBSTACLE_RADII[itemKey] || 0.72;
}
// 家具の歩行判定は円形の当たり判定で登録する(配置・移動・向き変更・撤去の全経路で使う)。
function registerDecorationWalkCollision(key: string, itemKey: string, x: number, z: number, rotation: number): void {
  void rotation;
  if (typeof (window as any).registerIslandDynamicObstacle === 'function') {
    (window as any).registerIslandDynamicObstacle(key, x, z, getDecorationObstacleRadius(itemKey));
  }
}
function unregisterDecorationWalkCollision(key: string): void {
  if (typeof (window as any).unregisterIslandDynamicObstacle === 'function') (window as any).unregisterIslandDynamicObstacle(key);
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
  { id: 'decoB1', ...slotPos(40, 9.6),  minPhase: 'B', label: '浜辺スポット（北東）' },
  { id: 'decoB2', ...slotPos(100, 9.4), minPhase: 'B', label: '浜辺スポット（東）' },
  { id: 'decoB3', ...slotPos(160, 9.8), minPhase: 'B', label: '浜辺スポット（南）' },
  { id: 'decoB4', ...slotPos(230, 9.5), minPhase: 'B', label: '浜辺スポット（南西）' },
  { id: 'decoC1', ...slotPos(60, 12.3),  minPhase: 'C', label: '外周スポット（東）' },
  { id: 'decoC2', ...slotPos(150, 12.5), minPhase: 'C', label: '外周スポット（南）' },
  // 2026/10/08 変更: 210°→222°。港を島の左奥(約203°)へ移したため、210°だと桟橋の通路(幅±0.9)とほぼ重なる
  //   (中心線から約1.5しか離れていない)。222°なら通路から約4離れる。置いてある飾りは、このスロットの位置に追従して動く
  { id: 'decoC3', ...slotPos(222, 12.2), minPhase: 'C', label: '外周スポット（北西）' },
  // 2026/12/03 追加(島の拡張D): 拡張Dの外周(半径13.9)に3か所。既存スポット・建物・
  // 桟橋のあき(港190〜216°・釣り桟橋300〜326°)・フェーズCのランドマーク(
  // 感謝の広場0°)と重ならない角度を選んである。既存スポットとの最小間隔は約4.8
  // (decoD2とdecoC1)。minPhase 'D' はステージ進行ではなく拡張Dの購入
  // (islandExpansionLevel>=1)で解放される。
  { id: 'decoD1', ...slotPos(30, 13.9),  minPhase: 'D', label: '外周スポット（南東）' },
  { id: 'decoD2', ...slotPos(130, 13.9), minPhase: 'D', label: '外周スポット（北東）' },
  { id: 'decoD3', ...slotPos(250, 13.9), minPhase: 'D', label: '外周スポット（北西）' },
  // 2026/12/03 追加(島の拡張E・F): Eは南の浜辺(半径15.0)、Fは夕日の入り江(半径16.2)に3か所ずつ。
  // 港のあき(190〜216°)・釣り桟橋のあき(300〜326°)と、既存スポット・建物・ランドマークと
  // 重ならない角度を選んである。EのスポットはDのスポットから約8以上、FはEから約8以上離れている。
  { id: 'decoE1', ...slotPos(75, 15.0),  minPhase: 'E', label: '浜辺スポット（南東）' },
  { id: 'decoE2', ...slotPos(165, 15.0), minPhase: 'E', label: '浜辺スポット（北東）' },
  { id: 'decoE3', ...slotPos(285, 15.0), minPhase: 'E', label: '浜辺スポット（北西）' },
  { id: 'decoF1', ...slotPos(15, 16.2),  minPhase: 'F', label: '入り江スポット（南東）' },
  { id: 'decoF2', ...slotPos(105, 16.2), minPhase: 'F', label: '入り江スポット（北東）' },
  { id: 'decoF3', ...slotPos(225, 16.2), minPhase: 'F', label: '入り江スポット（北西）' },
];

// 所持数・設置状況(varなのでconst宣言と違いwindowへ自動で乗る。セーブ/ロード対象)
var decorationInventory: Record<string, number> = { bench: 0, flowerbed: 0, lantern: 0, cottage: 0, lamppost: 0, parasol: 0, cratebuoy: 0, palmtree: 0, rock: 0, berrybush: 0, fallenlog: 0, signboard: 0, dryingnet: 0, cupcake: 0, candycane: 0, glowmushroom: 0, willowisp: 0, trophy: 0, dexstand: 0, creamsofa: 0,
  // 2026/12/09 追加(店の品揃えパワーアップ): 節目の家具8種
  leafytree: 0, shellpile: 0, pinetree: 0, starfish: 0, tidepool: 0, hydrangea: 0, sunsetparasol: 0, bamboolantern: 0, fruitshelf: 0, spiritlamp: 0, irontable: 0, kilnornament: 0, shipwheel: 0, abyssmonument: 0,
  // 2026/12/14 追加(隠し家具): ステージ13〜17の隠し報酬家具5種
  yakiimostall: 0, kakigorimachine: 0, hoshigakinoren: 0, ameitotrolley: 0, hakkoukame: 0 };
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
let freeDecorationSeq = 0; // じゆう配置のID採番(再読込時は既存IDの最大値から再開する)
let decorationEditorCameraActive = false;
let decorationEditorPointerBound = false;
let decorationSelectionRing: any = null;
let decorationEditorPulseTime = 0;
// 2026/12/16 追加(モーション点検ループ19): 選択リング・配置フットプリントの
// 出現包絡。以前は選択切替・配置開始の瞬間に最大不透明度でポップし、
// リングは前の選択位置から瞬間移動して見えた。包絡は表示だけに掛け、
// 選択判定・配置判定・基準不透明度・パルスは不変。
const DECORATION_ENV_SECONDS = 0.18;
let decorationSelectionRingEnv = 0;
let decorationSelectionRingKey = '';
// 2026/12/16 追加(モーション点検ループ28): 消える側も同じ包絡で寄せる。
// 以前は選択解除・配置開始の瞬間に最大不透明度(0.95)から二値消失していた。
// 目標値へdtで寄せ、尽きたら消す(選択判定・基準不透明度・パルスは不変)
let decorationSelectionRingEnvTarget = 0;
let decorationSelectionRingBaseScale = 1;
let decorationPlacementEnv = 0;
let decorationPlacementGhostBaseScale = { x: 1, y: 1, z: 1 };
function decorationEnvSmooth(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}
function applyDecorationSelectionRingEnv(): void {
  if (!decorationSelectionRing) return;
  const e = decorationEnvSmooth(decorationSelectionRingEnv);
  decorationSelectionRing.children.forEach((child: any) => {
    if (child.material) child.material.opacity = (child.userData.baseOpacity ?? 1) * e;
  });
}
function applyDecorationPlacementEnv(): void {
  const e = decorationEnvSmooth(decorationPlacementEnv);
  if (decorationPlacementFootprint) {
    decorationPlacementFootprint.children.forEach((child: any) => {
      if (child.material) child.material.opacity = (child.userData.baseOpacity ?? 1) * e;
    });
  }
  // ゴーストは不透明度を下げると移動元の実物が消えたように見えるため、
  // 0.92倍から等倍へ育つ拡大包絡だけを掛ける(基準スケールは不変)
  if (decorationPlacementGhost) {
    const k = 0.92 + 0.08 * e;
    decorationPlacementGhost.scale.set(
      decorationPlacementGhostBaseScale.x * k,
      decorationPlacementGhostBaseScale.y * k,
      decorationPlacementGhostBaseScale.z * k);
  }
}
let decorationSessionChanged = false;
let decorationLastSaveOk = true;

// 2026/12/16 追加(モーション点検ループ13): ウィルオウィスプ家具の漂い。
// 家具モデルは浮かせたラッパーの内側に人魂モデルを持つが、更新が配線
// されておらず完全静止していた。設置済み(固定スポット)・じゆう配置の
// 両方から内側モデルを集め、島更新(main.ts の島分岐・タイトル背景)から
// dt 積算位相で漂わせる。基準位置は内側モデルのローカル原点で絶対配置
// する(updateWillOWisps 側)。家具効果・当たり判定・配置条件は不変。
let islandWillOWispTimeSec = 0;
function updateIslandWillOWispDecorations(dt: number): void {
  islandWillOWispTimeSec += Math.max(0, Math.min(0.1, dt || 0));
  if (typeof updateWillOWisps !== 'function') return;
  const inners: any[] = [];
  const collect = (mesh: any) => {
    if (!mesh || !Array.isArray(mesh.children)) return;
    for (const child of mesh.children) {
      if (child && child.userData && typeof child.userData.wispPhase === 'number') inners.push(child);
    }
  };
  Object.keys(decorationPlacedMeshes).forEach((slotId) => {
    if (placedDecorations[slotId] === 'willowisp') collect(decorationPlacedMeshes[slotId]);
  });
  for (const rec of freeDecorations) {
    if (rec && rec.itemKey === 'willowisp') collect(decorationFreeMeshes[rec.id]);
  }
  // 2026/12/16 修正(モーション点検ループ14): 配置中のゴースト内側モデルも
  // 漂わせる。以前はゴーストだけ静止し、確定した瞬間に漂い位置へ跳んでいた。
  // ゴーストの不透明度0.58は makeDecorationGhost 側のまま上書きしない
  // (updateWillOWisps は位置と光の強さだけを書く)。
  if (typeof decorationPlacementGhost !== 'undefined' && decorationPlacementGhost
    && typeof decorationPlacementItemKey !== 'undefined' && decorationPlacementItemKey === 'willowisp') {
    collect(decorationPlacementGhost);
  }
  if (inners.length) updateWillOWisps(inners, dt, islandWillOWispTimeSec);
}
window.updateIslandWillOWispDecorations = updateIslandWillOWispDecorations;

function setDecorationEditorSelection(slotId: string | null): void {
  decorationSelectedSlotId = slotId;
  decorationSelectedMovableId = null;
  decorationSelectedFreeId = null;
  updateDecorationSelectionRing();
  updateDecorationEditorUI();
}

function getDecorationMovableTargets(): Array<{ id: string; label: string; x: number; z: number; radius: number; rotationY?: number }> {
  const getTargets = window.getIslandMovableDecorationTargets;
  return typeof getTargets === 'function' ? getTargets() : [];
}

// 動かせる飾り・じゆう配置の両方で使う、建物まわりの立ち入り禁止リスト。
// 半径は建物の見た目に合わせた大きめの値(歩行判定の islandObstacles より広い)。
// 位置の定数は island-scene.ts 側で定義される。読み込み順が変わっても
// 初期化前参照で落ちないよう、未定義のときは定義側と同じ座標へ退避する
const DECORATION_FIXED_BUILDINGS: Array<{ x: number; z: number; radius: number }> = [
  { x: -6.5, z: -2.6, radius: 1.65 },
  { x: 6.5, z: -2.6, radius: 1.65 },
  { x: 0, z: -6.6, radius: 1.5 },
  { x: (typeof TAKEO_POS !== 'undefined' ? TAKEO_POS : { x: -3.6, z: 7.2 }).x,
    z: (typeof TAKEO_POS !== 'undefined' ? TAKEO_POS : { x: -3.6, z: 7.2 }).z, radius: 0.9 },
  { x: (typeof MUKIMUKI_POS !== 'undefined' ? MUKIMUKI_POS : { x: -1.7, z: -8.0 }).x,
    z: (typeof MUKIMUKI_POS !== 'undefined' ? MUKIMUKI_POS : { x: -1.7, z: -8.0 }).z, radius: 0.9 },
  { x: (typeof PORT_POS !== 'undefined' ? PORT_POS : { x: -4.8, z: -11.3 }).x,
    z: (typeof PORT_POS !== 'undefined' ? PORT_POS : { x: -4.8, z: -11.3 }).z, radius: 1.8 },
  // 2026/12/26修正(周CB): 島の猫・犬(models-villagers.ts placeKenneyIslandPets)の
  // 位置にも家具・可動飾りを重ね置きできないようにする。タケオ・ムキムキマンと
  // 同じ扱いで、座標はペット配置と一致させる(猫は桟橋レーンでも守られるが、
  // 犬は小さい家具・街灯がちょうど重なって置けていた)。
  { x: -8.6, z: 9.55, radius: 0.35 }, // 猫(釣り桟橋の付け根脇)
  { x: 1.6, z: 5.1, radius: 0.35 },   // 犬(ベンチ脇)
];

/** 港・釣り桟橋の一本道(幅±0.9の歩けるレーン)をふさぐか。じゆう配置と同じ計算 */
function decorationBlocksLane(radius: number, x: number, z: number, islandRadius: number): 'port' | 'fishing' | null {
  const laneInset = Math.max(0, islandRadius - 1.0);
  const portLen = Math.hypot(PORT_POS.x, PORT_POS.z) || 1;
  if (decorationDistanceToSegment(
    x, z,
    PORT_POS.x / portLen * laneInset, PORT_POS.z / portLen * laneInset,
    PORT_POS.x / portLen * (portLen + 3.5), PORT_POS.z / portLen * (portLen + 3.5),
  ) < radius + 0.9 + 0.15) return 'port';
  if (typeof FISHING_DOCK_START !== 'undefined' && typeof FISHING_DOCK_END !== 'undefined') {
    const fishLen = Math.hypot(FISHING_DOCK_START.x, FISHING_DOCK_START.z) || 1;
    if (decorationDistanceToSegment(
      x, z,
      FISHING_DOCK_START.x / fishLen * laneInset, FISHING_DOCK_START.z / fishLen * laneInset,
      FISHING_DOCK_END.x, FISHING_DOCK_END.z,
    ) < radius + 0.9 + 0.15) return 'fishing';
  }
  return null;
}

function canMoveDecorationTo(target: { id: string; radius: number }, x: number, z: number): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(target.radius)) return false;
  const islandRadius = typeof getCurrentIslandRadius === 'function' ? getCurrentIslandRadius() : 12;
  const isBoundaryRock = target.id.startsWith('boundary-rock-');
  if (!isBoundaryRock && Math.hypot(x, z) + target.radius > islandRadius - 0.25) return false;

  if (DECORATION_FIXED_BUILDINGS.some(building => Math.hypot(x - building.x, z - building.z) < target.radius + building.radius + 0.2)) return false;

  // 2026/12/09 追加(詰み防止): じゆう配置と同じく、プレイヤーの出現地点(0, 3.6)の
  // 上と、港・釣り桟橋の一本道には動かせる飾りも置けない。噴水を出現地点へ
  // 動かすと、島に戻るたびにめり込んで動けなくなるため。
  if (Math.hypot(x - 0, z - 3.6) < target.radius + 0.8 + 0.2) return false;
  if (decorationBlocksLane(target.radius, x, z, islandRadius)) return false;

  if (getDecorationMovableTargets().some(other => other.id !== target.id
      && Math.hypot(x - other.x, z - other.z) < target.radius + other.radius + 0.2)) return false;

  // 2026/12/25 修正(周AR): じゆう配置側(canPlaceFreeDecorationAt)は
  // 可動飾りとの重なりを避けるのに、逆向き(可動飾りをじゆう配置の上へ
  // 動かす)は素通りで、噴水等が置いた家具に重なって置けていた。
  if (freeDecorations.some(rec => Math.hypot(x - rec.x, z - rec.z)
      < target.radius + (DECORATION_OBSTACLE_RADII[rec.itemKey] || 0.72) + 0.2)) return false;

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

  // フェーズCのランドマーク(感謝の広場)は2026/12/14に撤去したため避け場所も外した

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
  updateDecorationSelectionRing();
  updateDecorationEditorUI();
}

/** じゆう配置した飾りの選択。スポット・可動物の選択と相互に切り替わる */
function setDecorationFreeSelection(id: string | null): void {
  decorationSelectedSlotId = null;
  decorationSelectedMovableId = null;
  decorationSelectedFreeId = id;
  updateDecorationSelectionRing();
  updateDecorationEditorUI();
}

function clearDecorationSelection(): void {
  decorationSelectedSlotId = null;
  decorationSelectedMovableId = null;
  decorationSelectedFreeId = null;
  updateDecorationSelectionRing();
  updateDecorationEditorUI();
}

type DecorationSelectionInfo =
  | { kind: 'slot'; slotId: string; itemKey?: string; label: string; x: number; z: number; radius: number; canRotate: boolean; canRemove: boolean }
  | { kind: 'free'; freeId: string; itemKey?: string; label: string; x: number; z: number; radius: number; canRotate: boolean; canRemove: boolean }
  | { kind: 'movable'; movableId: string; label: string; x: number; z: number; radius: number; canRotate: boolean; canRemove: boolean };

function getDecorationSelectionInfo(): DecorationSelectionInfo | null {
  if (decorationSelectedSlotId) {
    const slot = DECORATION_SLOTS.find(s => s.id === decorationSelectedSlotId);
    if (!slot) return null;
    const itemKey = placedDecorations[slot.id];
    const itemDef = itemKey ? getDecorationItemDef(itemKey) : null;
    return {
      kind: 'slot',
      slotId: slot.id,
      itemKey: itemKey || undefined,
      label: itemDef ? itemDef.label : slot.label,
      x: slot.x,
      z: slot.z,
      radius: itemKey ? getDecorationObstacleRadius(itemKey) : 0.75,
      canRotate: !!itemDef,
      canRemove: !!itemDef,
    };
  }
  if (decorationSelectedFreeId) {
    const rec = freeDecorations.find(item => item.id === decorationSelectedFreeId);
    if (!rec) return null;
    const itemDef = getDecorationItemDef(rec.itemKey);
    return {
      kind: 'free',
      freeId: rec.id,
      itemKey: rec.itemKey,
      label: itemDef ? itemDef.label : 'かざり',
      x: rec.x,
      z: rec.z,
      radius: getDecorationObstacleRadius(rec.itemKey),
      canRotate: true,
      canRemove: true,
    };
  }
  if (decorationSelectedMovableId) {
    const target = getDecorationMovableTargets().find(item => item.id === decorationSelectedMovableId);
    if (!target) return null;
    return { kind: 'movable', movableId: target.id, label: target.label, x: target.x, z: target.z, radius: target.radius, canRotate: false, canRemove: false };
  }
  return null;
}

function buildDecorationSelectionRing(): any {
  const group = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.86, 1, 48),
    new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.055;
  ring.userData.baseOpacity = 0.95;
  group.add(ring);
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(0.86, 48),
    new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
  );
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.045;
  disc.userData.baseOpacity = 0.16;
  group.add(disc);
  group.visible = false;
  return group;
}

function updateDecorationSelectionRing(): void {
  if (!decorationSelectionRing) {
    decorationSelectionRing = buildDecorationSelectionRing();
    islandScene.add(decorationSelectionRing);
  }
  const info = getDecorationSelectionInfo();
  const placementActive = typeof decorationPlacementActive !== 'undefined' && decorationPlacementActive;
  if (!decorationModeActive || !info || placementActive) {
    // モード終了時はカメラ切替と同時のため従来どおり即時に消す。
    // モード内の選択解除・配置開始は包絡で消し、配置フットプリントの
    // 入りとクロスフェードさせる(キーは残し、同じ対象の再選択で
    // 現在の濃さから戻れるようにする)
    if (!decorationModeActive || decorationSelectionRingEnv <= 0) {
      decorationSelectionRing.visible = false;
      decorationSelectionRingEnv = 0;
      decorationSelectionRingKey = '';
    }
    decorationSelectionRingEnvTarget = 0;
    return;
  }
  // 選択対象が変わったら包絡を頭から再生し、移動先でフェードインする
  const ringKey = `${info.kind}:${(info as any).slotId || (info as any).freeId || (info as any).movableId || ''}:${info.x},${info.z}`;
  if (ringKey !== decorationSelectionRingKey) {
    decorationSelectionRingKey = ringKey;
    decorationSelectionRingEnv = 0;
  }
  decorationSelectionRingEnvTarget = 1;
  decorationSelectionRing.visible = true;
  decorationSelectionRing.position.set(info.x, 0, info.z);
  decorationSelectionRingBaseScale = info.radius + 0.28;
  decorationSelectionRing.scale.setScalar(decorationSelectionRingBaseScale);
  applyDecorationSelectionRingEnv();
}

function getDecorationPlacementStep(): number {
  if (typeof decorationPlacementActive !== 'undefined' && decorationPlacementActive) {
    return (typeof decorationPlacementValid !== 'undefined' && decorationPlacementValid) ? 3 : 2;
  }
  if (typeof decorationPickerOpen !== 'undefined' && decorationPickerOpen) return 1;
  return getDecorationSelectionInfo() ? 2 : 1;
}

function updateDecorationEditorUI(): void {
  const toolbarEl = document.getElementById('decoration-editor-toolbar');
  const selectionEl = document.getElementById('decoration-editor-selection');
  const statusEl = document.getElementById('decoration-editor-status');
  const saveEl = document.getElementById('decoration-save-state');
  const pickBtn = document.getElementById('btn-decoration-editor-pick') as HTMLElement | null;
  const moveBtn = document.getElementById('btn-decoration-editor-move') as HTMLElement | null;
  const rotateBtn = document.getElementById('btn-decoration-editor-rotate') as HTMLElement | null;
  const removeBtn = document.getElementById('btn-decoration-editor-remove') as HTMLElement | null;
  const deselectBtn = document.getElementById('btn-decoration-editor-deselect') as HTMLElement | null;
  const placementActive = typeof decorationPlacementActive !== 'undefined' && decorationPlacementActive;
  const pickerOpen = typeof decorationPickerOpen !== 'undefined' && decorationPickerOpen;
  const info = getDecorationSelectionInfo();
  const placementItemKey = typeof decorationPlacementItemKey !== 'undefined' ? decorationPlacementItemKey : null;
  const placementLabel = typeof getDecorationPlacementLabel === 'function' ? getDecorationPlacementLabel() : '';
  const placementMode = typeof decorationPlacementMode !== 'undefined' ? decorationPlacementMode : 'place';
  const placementValid = typeof decorationPlacementValid !== 'undefined' ? decorationPlacementValid : false;
  const placementReason = typeof decorationPlacementReason !== 'undefined' ? decorationPlacementReason : '';
  if (toolbarEl) {
    toolbarEl.classList.toggle('is-picker-open', pickerOpen);
    toolbarEl.classList.toggle('is-placement', placementActive);
  }

  // loop58島: 選択・状態・保存の文言は、操作ボタン(loop57)が.18秒で入るのに
  // 文だけ二値で替わっていた。実際に文が替わったときだけ同じ.18秒で入れる。
  // 配置中の状態文はドラッグで頻繁に替わる即時フィードバックのため付けない
  // (可否バッジの色遷移loop57が担う。文言・判定は不変)
  const setEditorText = (el: HTMLElement | null, text: string, fade = true): void => {
    if (!el || el.textContent === text) return;
    el.textContent = text;
    if (!fade) return;
    el.classList.remove('decoration-text-just-changed');
    void el.offsetWidth;
    el.classList.add('decoration-text-just-changed');
  };
  if (selectionEl) {
    if (placementActive) setEditorText(selectionEl, placementLabel || '家具を置く場所をえらんでね');
    else if (info) {
      // 2026/12/09 追加(家具の効果): 選んだ家具の効果も一緒に見せる
      const infoDef = (info.kind !== 'movable' && info.itemKey) ? getDecorationItemDef(info.itemKey) : null;
      setEditorText(selectionEl, infoDef
        ? `${info.label}をえらんだよ（${getDecorationEffectText(infoDef)}）`
        : `${info.label}をえらんだよ`);
    }
    else setEditorText(selectionEl, `家具をえらぶか、置いた家具を${decorationTapVerb()}`);
  }
  if (statusEl) {
    if (placementActive) {
      setEditorText(statusEl, placementMode === 'rotate'
        ? '↺↻で向きを変えて「この向きにする」を押してね'
        : placementValid
          ? '緑の輪だよ。向きを決めて確定してね'
          : placementReason || `置ける場所を${decorationTapVerb()}してね`, false);
    } else if (pickerOpen) {
      setEditorText(statusEl, `置きたい家具を${decorationTapVerb()}してね`);
    } else if (info) {
      setEditorText(statusEl, info.kind === 'slot' && !placedDecorations[info.slotId]
        ? 'このスポットに置く家具をえらんでね'
        : info.canRotate ? '動かす・まわす・しまうが使えるよ' : '動かすことができるよ');
    } else {
      // 2026/12/09 追加(家具の効果): 置いている家具の効果合計をいつでも確認できるようにする
      setEditorText(statusEl, `「家具をえらぶ」を押してね（今の効果： ${getDecorationBonusSummaryText()}）`);
    }
  }
  if (saveEl) {
    setEditorText(saveEl, !decorationSessionChanged
      ? '変更は自動で保存されます'
      : decorationLastSaveOk ? '保存ずみ' : '保存に失敗しました');
  }

  const step = getDecorationPlacementStep();
  document.querySelectorAll<HTMLElement>('[data-decoration-step]').forEach(el => {
    const n = Number(el.dataset.decorationStep || 0);
    el.classList.toggle('active', n === step);
    el.classList.toggle('done', n < step);
  });

  const showSelectionActions = !!info && !(info.kind === 'slot' && !placedDecorations[info.slotId]) && !placementActive && !pickerOpen;
  // loop57島: 選択で出る操作ボタン(動かす/まわす/しまう/やめる)と配置後に戻る
  // 「家具をえらぶ」が二値で出現していた。隠れていた状態から出るときだけ
  // .18秒で入れる(出たままの再描画・表示条件・判定は不変)
  const setDecorationActionBtn = (btn: HTMLElement | null, show: boolean): void => {
    if (!btn) return;
    const wasHidden = btn.style.display === 'none';
    btn.classList.remove('decoration-action-just-shown');
    btn.style.display = show ? 'inline-flex' : 'none';
    if (show && wasHidden) { void btn.offsetWidth; btn.classList.add('decoration-action-just-shown'); }
  };
  setDecorationActionBtn(pickBtn, !placementActive);
  setDecorationActionBtn(moveBtn, showSelectionActions);
  setDecorationActionBtn(rotateBtn, showSelectionActions && !!info?.canRotate);
  // 2026/12/17 変更(実機指摘): 常時見せるボタンは「家具をえらぶ」「おわる」の2つ。
  // 「しまう」「動かす」「まわす」「やめる」「元に戻す」は必要な場面だけ小さく出す。
  // 配置判定・セーブ形式・家具の操作自体は変えない。
  setDecorationActionBtn(removeBtn, showSelectionActions && !!info?.canRemove);
  if (removeBtn) (removeBtn as HTMLButtonElement).disabled = false;
  setDecorationActionBtn(deselectBtn, showSelectionActions);
  // 2026/12/17 変更(実機指摘): 「元に戻す」ボタンは外した
  if (typeof updateDecorationPlacementPanel === 'function') updateDecorationPlacementPanel();
}

interface DecorationUndoSnapshot {
  inventory: Record<string, number>;
  placed: Record<string, string>;
  rotations: Record<string, number>;
  free: FreeDecorationPlacement[];
  movable: Array<{ id: string; x: number; z: number; rotationY?: number }>;
}

function captureDecorationUndoSnapshot(): DecorationUndoSnapshot {
  return {
    inventory: { ...decorationInventory },
    placed: { ...placedDecorations },
    rotations: { ...placedDecorationRotations },
    free: freeDecorations.map(rec => ({ ...rec })),
    // 2026/12/25 修正(周T): 向きだけ変えた操作も undo で戻せるよう向きも控える
    movable: getDecorationMovableTargets().map(target => ({ id: target.id, x: target.x, z: target.z, rotationY: target.rotationY })),
  };
}

function pushDecorationUndoSnapshot(): void {
  decorationUndoStack.push(captureDecorationUndoSnapshot());
  if (decorationUndoStack.length > 20) decorationUndoStack.shift();
  updateDecorationEditorUI();
}

function restoreDecorationUndoSnapshot(snapshot: DecorationUndoSnapshot): void {
  Object.keys(decorationInventory).forEach(key => delete decorationInventory[key]);
  Object.assign(decorationInventory, snapshot.inventory);
  Object.keys(placedDecorations).forEach(key => delete placedDecorations[key]);
  Object.assign(placedDecorations, snapshot.placed);
  Object.keys(placedDecorationRotations).forEach(key => delete placedDecorationRotations[key]);
  Object.assign(placedDecorationRotations, snapshot.rotations);
  freeDecorations.splice(0, freeDecorations.length, ...snapshot.free.map(rec => ({ ...rec })));

  const move = window.moveIslandDecoration;
  if (typeof move === 'function') {
    snapshot.movable.forEach(saved => {
      const current = getDecorationMovableTargets().find(target => target.id === saved.id);
      if (current && (Math.abs(current.x - saved.x) > 0.001 || Math.abs(current.z - saved.z) > 0.001
        || Math.abs((current.rotationY ?? 0) - (saved.rotationY ?? 0)) > 0.001)) {
        move(saved.id, saved.x, saved.z, saved.rotationY);
      }
    });
  }
  clearDecorationSelection();
  rebuildIslandDecorationsFromState();
  reconcileDecorationBonuses();
  decorationSessionChanged = true;
  decorationLastSaveOk = typeof saveGame !== 'function' || saveGame(false);
  if (typeof showToast === 'function') showToast(decorationLastSaveOk ? 'ひとつ前に戻したよ' : '戻したけれど、セーブに失敗しました……');
  updateDecorationEditorUI();
}

function undoDecorationChange(): void {
  if (!decorationModeActive || decorationPlacementActive || decorationPickerOpen) return;
  const snapshot = decorationUndoStack.pop();
  if (!snapshot) return;
  restoreDecorationUndoSnapshot(snapshot);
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
function getDecorationGroundPoint(event: PointerEvent): { x: number; z: number } | null {
  const canvas = document.getElementById('island-canvas') as HTMLCanvasElement | null;
  if (!canvas) return null;
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  const ndc = new THREE.Vector2(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1
  );
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(ndc, islandCamera);
  const hit = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit)) return null;
  return { x: hit.x, z: hit.z };
}

function tryStartFreeDecorationPlacement(x: number, z: number): boolean {
  const minRadius = Math.min(...DECORATION_ITEM_DEFS.map(def => getDecorationObstacleRadius(def.key)));
  if (!canPlaceFreeDecorationAt(minRadius, x, z)) {
    if (typeof showToast === 'function') showToast(getFreeDecorationPlacementIssue(minRadius, x, z));
    return false;
  }
  openDecorationPickerForFreePoint(x, z);
  return true;
}

function selectDecorationSlotAtPointer(event: PointerEvent): void {
  if (!decorationModeActive || decorationPickerOpen) return;
  const hit = getDecorationGroundPoint(event);
  if (!hit) return;

  if (decorationPlacementActive) {
    decorationPlacementPointerId = event.pointerId;
    const canvas = document.getElementById('island-canvas') as HTMLCanvasElement | null;
    try { canvas?.setPointerCapture(event.pointerId); } catch { /* 取得できなくてもタップ位置は使える */ }
    if (decorationPlacementMode !== 'rotate') setDecorationPlacementPoint(hit.x, hit.z);
    return;
  }

  const nearestFree = freeDecorations
    .map(rec => ({ rec, distance: Math.hypot(hit.x - rec.x, hit.z - rec.z) }))
    .filter(item => item.distance <= getDecorationObstacleRadius(item.rec.itemKey) + 0.35)
    .sort((a, b) => a.distance - b.distance)[0];
  if (nearestFree) {
    setDecorationFreeSelection(nearestFree.rec.id);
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
    if (tryStartFreeDecorationPlacement(hit.x, hit.z)) return;
    clearDecorationSelection();
    return;
  }
  const slotId = (nearest as DecorationSlot).id;
  setDecorationEditorSelection(slotId);
  if (placedDecorations[slotId]) {
    if (typeof SFX !== 'undefined' && typeof SFX.menu === 'function') SFX.menu();
  } else {
    openDecorationPicker(slotId);
  }
}

function handleDecorationPointerMove(event: PointerEvent): void {
  if (!decorationModeActive || !decorationPlacementActive || decorationPlacementMode === 'rotate') return;
  // 2026/12/07 修正: マウスでも「押している間(ドラッグ中)」だけ場所を追従させる。
  // 以前はマウスだけ押していなくても追従していたため、置ける場所を決めたあと
  // 確定ボタンへマウスを運ぶ途中でプレビューがずれ、置けない判定に変わって
  // 確定できなかった(実機報告)。場所の指定はクリック(pointerdown)でもできる。
  if (decorationPlacementPointerId !== event.pointerId) return;
  const hit = getDecorationGroundPoint(event);
  if (hit) setDecorationPlacementPoint(hit.x, hit.z);
}

function handleDecorationPointerUp(event: PointerEvent): void {
  if (decorationPlacementPointerId === event.pointerId) decorationPlacementPointerId = null;
}

function bindDecorationEditorPointer(): void {
  if (decorationEditorPointerBound) return;
  const canvas = document.getElementById('island-canvas');
  if (!canvas) return;
  canvas.addEventListener('pointerdown', selectDecorationSlotAtPointer);
  canvas.addEventListener('pointermove', handleDecorationPointerMove);
  canvas.addEventListener('pointerup', handleDecorationPointerUp);
  canvas.addEventListener('pointercancel', handleDecorationPointerUp);
  decorationEditorPointerBound = true;
}

/** 空きスポットのマーカー。置ける場所だと分かるよう、輪と中心点を出す。 */
function buildDecorationSlotMarker(): any {
  // 2026/12/08 変更: どこにでも置けるようになったので、ピンクの輪の表示はやめた。
  // 空きスポットのタップ判定はマーカーの有無で見るため、見た目の無い入れ物だけ残す。
  return new THREE.Group();
}

function isPhaseReached(minPhase: 'B' | 'C' | 'D' | 'E' | 'F', clearedStages: number): boolean {
  if (minPhase === 'B') return clearedStages >= (typeof DECORATION_UNLOCK_MILESTONE_B !== 'undefined' ? DECORATION_UNLOCK_MILESTONE_B : 1);
  if (minPhase === 'C') return clearedStages >= (typeof DECORATION_UNLOCK_MILESTONE_C !== 'undefined' ? DECORATION_UNLOCK_MILESTONE_C : 12);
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
  grantDecorationRewardIfDue('decorationRewardBGiven', typeof DECORATION_UNLOCK_MILESTONE_B !== 'undefined' ? DECORATION_UNLOCK_MILESTONE_B : 1);
  grantDecorationRewardIfDue('decorationRewardCGiven', typeof DECORATION_UNLOCK_MILESTONE_C !== 'undefined' ? DECORATION_UNLOCK_MILESTONE_C : 12);
  const cleared = (typeof getIslandGrowthStageCount === 'function') ? getIslandGrowthStageCount() : -1;
  DECORATION_SLOTS.forEach(slot => {
    if (!isPhaseReached(slot.minPhase, cleared)) return;
    if (decorationSlotMarkers[slot.id] || decorationPlacedMeshes[slot.id]) return; // 既に追加済み

    const placedKey = placedDecorations[slot.id];
    const itemDef = placedKey ? DECORATION_ITEM_DEFS.find(d => d.key === placedKey) : null;
    if (itemDef) {
      const mesh = buildDecorationMesh(itemDef, `slot:${slot.id}`);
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
        registerDecorationWalkCollision(`deco:${slot.id}`, placedKey || itemDef.key, slot.x, slot.z, mesh.rotation.y);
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

let decorationGuideHideTimer: { cancel: () => void } | null = null;

function maybeShowDecorationGuide(): void {
  const guide = document.getElementById('decoration-guide');
  if (!guide) return;
  if (decorationGuideHideTimer) { decorationGuideHideTimer.cancel(); decorationGuideHideTimer = null; }
  guide.classList.remove('decoration-guide-out');
  const seen = typeof storyFlags !== 'undefined' && !!(storyFlags as any).seenDecorationRefreshGuide;
  guide.style.display = seen ? 'none' : 'block';
}

function dismissDecorationGuide(): void {
  const guide = document.getElementById('decoration-guide');
  // 2026/12/26修正(周CB): 消えた案内の「わかった」へ焦点が残ると、島の
  // 決定キーで隠れたボタンが再押しされた。案内内の焦点だけ外す。
  const active = document.activeElement as HTMLElement | null;
  if (active && guide && guide.contains(active) && typeof active.blur === 'function') active.blur();
  // loop46島: 入りは.2秒フェードなのに「わかった」で二値消失していた。
  // 入りと同じ.2秒で消してから畳む(既読・保存は従来どおり即時。
  // reduced は即時、縦持ちは保留タイマーとpausedで横復帰に続きから)
  if (guide && guide.style.display !== 'none' && !guide.classList.contains('decoration-guide-out')) {
    const reduced = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      guide.style.display = 'none';
    } else {
      guide.classList.add('decoration-guide-out');
      const hide = () => {
        decorationGuideHideTimer = null;
        guide.style.display = 'none';
        guide.classList.remove('decoration-guide-out');
      };
      const schedule = (window as any).scheduleHeldTimeout as
        ((fn: () => void, waitMs: number) => { cancel: () => void }) | undefined;
      if (typeof schedule === 'function') decorationGuideHideTimer = schedule(hide, 200);
      else { const id = window.setTimeout(hide, 200); decorationGuideHideTimer = { cancel: () => window.clearTimeout(id) }; }
    }
  }
  if (typeof storyFlags !== 'undefined' && !(storyFlags as any).seenDecorationRefreshGuide) {
    (storyFlags as any).seenDecorationRefreshGuide = true;
    if (typeof saveGame === 'function') saveGame(false);
  }
}

function setDecorationMode(active: boolean): void {
  const wasActive = decorationModeActive;
  if (active && !wasActive) {
    decorationUndoStack = [];
    decorationSessionChanged = false;
    decorationLastSaveOk = true;
  }
  if (!active && wasActive) {
    if (decorationPlacementActive) teardownDecorationPlacement();
    closeDecorationPicker();
    // 2026/12/25 修正(周BP): 撤去確認を開いたまま「おわる」やタイトル遷移で
    // 終えると確認だけ残り、デコ終了後に家具をかたづけられて選択も残っていた。
    // 家具撤去の確認だけを閉じる(他の施設の確認は閉じない)。
    if (typeof closeConfirmDialog === 'function') {
      closeConfirmDialog('decoration-remove');
      closeConfirmDialog('decoration-free-remove');
    }
    const guide = document.getElementById('decoration-guide');
    if (guide) guide.style.display = 'none';
  }
  decorationModeActive = active;
  decorationEditorCameraActive = active;
  // 2026/12/05 追加: デコモードを抜けたら影マップの通常更新に戻す (影の更新制御は本ファイル末尾)
  if (!active) setDecorationShadowFrozen(false);
  document.body.classList.toggle('decoration-editing', active);
  // 道しるべは二値で消さず、島側のフェード包絡へ寄せる(開始・終了とも)
  if (typeof (window as any).setIslandGuideDecorationHidden === 'function') (window as any).setIslandGuideDecorationHidden(active);
  else if (typeof islandGuideGroup !== 'undefined' && islandGuideGroup) islandGuideGroup.visible = !active;
  if (active) bindDecorationEditorPointer();
  if (!active) {
    clearDecorationSelection();
    if (typeof followIslandCamera === 'function') followIslandCamera(true);
    if (wasActive && decorationSessionChanged && typeof showToast === 'function') {
      showToast(decorationLastSaveOk ? '島の飾りを保存したよ' : '島の飾りのセーブに失敗しました……');
    }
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
    maybeShowDecorationGuide();
    updateDecorationSelectionRing();
    updateDecorationEditorUI();
  } else {
    const toolbar = document.getElementById('decoration-editor-toolbar');
    if (toolbar) toolbar.style.display = 'none';
    if (decorationSelectionRing) decorationSelectionRing.visible = false;
  }
  if (!decorationModeActive) (window as any).setIslandTalkHintVisible?.(decorationTalkHintEl, false);
  if (!active) {
    // 2026/12/25 修正(周BP): 隠れるツールバー/ピッカー/配置パネルの中の
    // ボタンへ焦点が残ると、島へ戻ったあとのEnter/Spaceで隠れたボタンが
    // 再押しされてしまう。終了時にその焦点だけ外す。
    const activeEl = document.activeElement as HTMLElement | null;
    if (activeEl && typeof activeEl.blur === 'function'
      && ['decoration-editor-toolbar', 'decoration-picker-panel', 'decoration-rotate-panel', 'decoration-guide']
        .some(id => document.getElementById(id)?.contains(activeEl))) {
      activeEl.blur();
    }
  }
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
 * 2026/12/26修正(周CS): セーブ競合控え復元・ファイル読み込みで冒険が
 * 置き換わったら、デコ中の状態を畳む。配置/移動/回転の途中や家具選択・
 * 撤去確認を開いたまま設定から復元すると、置き換え前の家具・場所・向きの
 * まま確定でき、置き換え後の冒険の家具を動かしたり(同じスロット/自由配置IDに
 * 別の家具がある場合)、所持していない家具の配置を試みたりしていた。
 * 終了処理は周BPで整えた setDecorationMode(false) に任せ(配置破棄・
 * ピッカー・撤去確認・選択解除・焦点外し・カメラ復帰)、置き換え前の
 * 「変更あり」扱いだけ先に消して保存完了トーストを誤って出さない。
 * 家具の価格・効果・上限・セーブ形式は変えない。
 */
function resetDecorationStateForSaveRestore(): void {
  decorationSessionChanged = false;
  decorationLastSaveOk = true;
  if (decorationGuideHideTimer) { decorationGuideHideTimer.cancel(); decorationGuideHideTimer = null; }
  const guide = document.getElementById('decoration-guide');
  if (guide) guide.style.display = 'none';
  // 2026/12/26修正(周DS): モードだけ落ちて配置・ピッカー・撤去確認が
  // 残った状態でも畳む。setDecorationMode(false) の片付けは
  // wasActive のときだけ走るため、残留状態では配置確定ボタンが
  // 生きたまま置き換え後の冒険へ家具を置けてしまっていた。
  if (decorationPlacementActive && typeof teardownDecorationPlacement === 'function') {
    teardownDecorationPlacement();
  }
  if (decorationPickerOpen && typeof closeDecorationPicker === 'function') {
    closeDecorationPicker();
  }
  if (typeof closeConfirmDialog === 'function') {
    closeConfirmDialog('decoration-remove');
    closeConfirmDialog('decoration-free-remove');
  }
  if (decorationModeActive) {
    setDecorationMode(false);
  } else if ((decorationSelectedSlotId || decorationSelectedMovableId || decorationSelectedFreeId)
    && typeof clearDecorationSelection === 'function') {
    clearDecorationSelection();
  }
}
window.resetDecorationStateForSaveRestore = resetDecorationStateForSaveRestore;

/**
 * セーブデータのロード後に呼ぶ。placedDecorations/decorationInventoryが上書きされた後、
 * 既存のマーカー/プロップをいったん全部撤去してから、新しい状態で作り直す。
 */
function rebuildIslandDecorationsFromState(): void {
  // マーカーは空グループ(buildDecorationSlotMarker)なので破棄対象外。
  // 設置済みプロップは作り直すため形状・素材・テクスチャまで破棄する
  Object.keys(decorationSlotMarkers).forEach(id => islandScene.remove(decorationSlotMarkers[id]));
  Object.keys(decorationPlacedMeshes).forEach(id => {
    islandScene.remove(decorationPlacedMeshes[id]);
    disposeDecorationMesh(decorationPlacedMeshes[id]);
    if (typeof (window as any).unregisterIslandDynamicObstacle === 'function') unregisterDecorationWalkCollision(`deco:${id}`);
  });
  decorationSlotMarkers = {};
  decorationPlacedMeshes = {};
  syncDecorationSlotsVisibility();
  rebuildFreeDecorationsFromState();
  // 2026/12/05 追加: デコモード中で影マップを使い回している場合は、作り直した飾りに合わせて1回描き直す
  if (decoShadowFrozen && typeof islandRenderer !== 'undefined' && islandRenderer) islandRenderer.shadowMap.needsUpdate = true;
  // 2026/12/09 追加(家具の効果): 作り直した配置状態に合わせてボーナスを合わせ直す
  reconcileDecorationBonuses();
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
    // 2026/12/08 追加(全図鑑達成報酬): 黄金の図鑑台は家具集めの対象に入れない(図鑑側の達成で別に祝う)
    const collectibleDefs = DECORATION_ITEM_DEFS.filter(def => def.source !== 'dex');
    const allCollected = collectibleDefs.every(def => hasDecorationKind(def.key));
    if (allCollected) {
      storyFlags.seenDecorationAllCollected = true;
      if (typeof showToast === 'function') showToast(`かざりもの ${collectibleDefs.length}しゅるい ぜんぶ あつめた！ すきな場所にかざろう`);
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
const btnDecorationEditorPick = document.getElementById('btn-decoration-editor-pick');
if (btnDecorationEditorPick) btnDecorationEditorPick.addEventListener('click', () => {
  // 周BP: 配置中・ピッカー表示中・終了後に隠れたボタンの再押しで開き直さない
  if (!decorationModeActive || decorationPlacementActive || decorationPickerOpen) return;
  openDecorationPicker();
});
if (btnDecorationEditorMove) btnDecorationEditorMove.addEventListener('click', () => {
  if (!decorationModeActive || decorationPlacementActive || decorationPickerOpen) return;
  const selection = getDecorationSelectionInfo();
  if (!selection) return;
  if (selection.kind === 'slot') startDecorationPlacement('move', { kind: 'slot', slotId: selection.slotId });
  else if (selection.kind === 'free') startDecorationPlacement('move', { kind: 'free', freeId: selection.freeId });
  else if (selection.kind === 'movable') startDecorationPlacement('move', { kind: 'movable', movableId: selection.movableId });
});
const btnDecorationEditorRotate = document.getElementById('btn-decoration-editor-rotate');
if (btnDecorationEditorRotate) btnDecorationEditorRotate.addEventListener('click', () => {
  if (!decorationModeActive || decorationPlacementActive || decorationPickerOpen) return;
  const selection = getDecorationSelectionInfo();
  if (!selection) return;
  if (selection.kind === 'slot') startDecorationPlacement('rotate', { kind: 'slot', slotId: selection.slotId });
  else if (selection.kind === 'free') startDecorationPlacement('rotate', { kind: 'free', freeId: selection.freeId });
});
if (btnDecorationEditorRemove) btnDecorationEditorRemove.addEventListener('click', () => {
  if (!decorationModeActive || decorationPlacementActive || decorationPickerOpen) return;
  if (decorationSelectedFreeId) {
    openDecorationFreeRemoveConfirm(decorationSelectedFreeId);
    return;
  }
  if (decorationSelectedSlotId) openDecorationRemoveConfirm(decorationSelectedSlotId);
});
const btnDecorationEditorDeselect = document.getElementById('btn-decoration-editor-deselect');
if (btnDecorationEditorDeselect) btnDecorationEditorDeselect.addEventListener('click', () => {
  // 周CB: 隠れた「やめる」の再押しで選択が消え直さないよう状態で守り、
  // 押したあとは隠れるボタンから焦点を外す(周BPの動かす/まわすと同系統)。
  if (!decorationModeActive || decorationPlacementActive || decorationPickerOpen) return;
  clearDecorationSelection();
  if (typeof (btnDecorationEditorDeselect as HTMLElement).blur === 'function') {
    (btnDecorationEditorDeselect as HTMLElement).blur();
  }
});
const btnDecorationGuideOk = document.getElementById('btn-decoration-guide-ok');
if (btnDecorationGuideOk) btnDecorationGuideOk.addEventListener('click', dismissDecorationGuide);

let decorationInteractKeyWasDown = false;
// (旧 nearDecorationSlotId は近接表示の旧フロー専用だったため、旧フローと一緒に削除した)
let decorationPickerOpen = false;

// 配置プレビュー用の状態。確定するまでは在庫や配置済みデータを変えない。
// decorationPreview* は影更新と島入力の停止条件を保つため、配置中だけ鏡として使う。
const decorationRotatePanel = document.getElementById('decoration-rotate-panel');
const btnDecorationRotateConfirm = document.getElementById('btn-decoration-rotate-confirm');
const btnDecorationRotateCancel  = document.getElementById('btn-decoration-rotate-cancel');
const DECORATION_ROTATE_SPEED = Math.PI * 0.9; // ラジアン/秒。1回転(2π)がだいたい7秒弱
const DECORATION_ROTATE_STEP = Math.PI / 12;
let decorationPreviewActive = false;
let decorationPreviewMesh: any = null;
let decorationPreviewRotation = 0;
let decorationUndoStack: DecorationUndoSnapshot[] = [];

type DecorationPlacementMode = 'place' | 'move' | 'rotate';
type DecorationPlacementSource =
  | { kind: 'inventory' }
  | { kind: 'slot'; slotId: string }
  | { kind: 'free'; freeId: string }
  | { kind: 'movable'; movableId: string };
let decorationPlacementActive = false;
let decorationPlacementMode: DecorationPlacementMode = 'place';
let decorationPlacementSource: DecorationPlacementSource = { kind: 'inventory' };
let decorationPlacementItemKey: string | null = null;
let decorationPlacementLabel = '';
let decorationPlacementRadius = 0.5;
let decorationPlacementPoint = { x: 0, z: 0 };
let decorationPlacementSlotId: string | null = null;
let decorationPlacementValid = false;
let decorationPlacementReason = '';
let decorationPlacementRotation = 0;
let decorationPlacementGhost: any = null;
let decorationPlacementFinalMesh: any = null;
let decorationPlacementOriginalMesh: any = null;
let decorationPlacementFootprint: any = null;
let decorationPlacementPointerId: number | null = null;
let decorationPlacementSuggestedTarget: { kind: 'slot'; slotId: string } | { kind: 'free'; x: number; z: number } | null = null;

// 家具選択の対象。スポット/地点を先に触った場合だけ、初期位置の提案として持つ。
let decorationPickerTarget: { kind: 'slot'; slotId: string } | { kind: 'free'; x: number; z: number } | null = null;
let decorationPickerShowUnowned = false;
// 家具選択のタブ（2026/12/19追加）: 種類ごとに分けて一画面で見える形にする。
// 'owned' は持っている家具、それ以外はテーマ名。もっていない家具も同じタブに出す。
let decorationPickerTab = 'owned';

/**
 * 所持しているアイテムの一覧ボタンを描画する
 * 2026/12/03 変更(cz・デコレ刷新): 所持数0の種類もグレー表示で出す(持っていない種類は
 * 存在自体が見えなかった問題の対応)。テーマ別に見出し付きで並べ、アイコン付きで
 * 見た目でも選べるようにする。0個の種類をタップすると入手方法のヒントが出る。
 * 一番下には「どうぐやで買う」ボタン(お店への導線)を付ける。
 */
function createDecorationPickerCard(def: DecorationItemDef): HTMLButtonElement {
  const owned = decorationInventory[def.key] || 0;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `btn decoration-picker-card ${owned > 0 ? 'owned' : 'unowned'}`;
  btn.dataset.decorationItem = def.key;
  const icon = document.createElement('span');
  icon.className = 'decoration-card-icon';
  icon.textContent = def.icon;
  const label = document.createElement('span');
  label.className = 'decoration-card-label';
  label.textContent = def.label;
  const meta = document.createElement('span');
  meta.className = 'decoration-card-meta';
  // 2026/12/09 追加(家具の効果): 置いたときの効果と、既に効果が出ているかを見せる
  const effectText = getDecorationEffectText(def);
  const effectActive = !!def.effect && getPlacedDecorationKinds().includes(def.key);
  const baseMeta = owned > 0 ? `のこり ${owned}` : getDecorationSourceHint(def);
  meta.textContent = `${baseMeta}・${effectText}${effectActive ? '（効果中）' : ''}`;
  btn.append(icon, label, meta);
  if (owned > 0) {
    btn.addEventListener('click', () => {
      // 周BP: ピッカーを閉じたあと焦点が残ったカードの再押しで配置を始まり直さない
      if (!decorationModeActive || !decorationPickerOpen || decorationPlacementActive) return;
      decorationPlacementSuggestedTarget = decorationPickerTarget;
      startDecorationPlacement('place', { kind: 'inventory' }, def.key);
    });
  } else {
    btn.addEventListener('click', () => {
      if (!decorationModeActive || !decorationPickerOpen || decorationPlacementActive) return;
      if (typeof showToast === 'function') showToast(`${def.label}は ${getDecorationSourceHint(def)}`);
    });
  }
  return btn;
}

function renderDecorationPickerList(justExpandedUnowned = false): void {
  if (!decorationPickerList) return;
  const help = document.getElementById('decoration-picker-help');
  if (help) {
    help.textContent = decorationPickerTarget?.kind === 'slot'
      ? 'このスポットに置く家具をえらんでね'
      : decorationPickerTarget?.kind === 'free'
        ? `${decorationTapVerb()}した場所に置く家具をえらんでね`
        : '置きたい家具をえらんでね';
  }
  // タブ行（持っている／テーマ別）。選んだ種類だけを出すので、一画面で見える
  const tabsEl = document.getElementById('decoration-picker-tabs');
  if (tabsEl) {
    tabsEl.innerHTML = '';
    const tabDefs = [{ key: 'owned', label: '持っている' }]
      .concat(DECORATION_THEME_ORDER.map(theme => ({ key: theme, label: theme })));
    tabDefs.forEach(tab => {
      const btn = document.createElement('button');
      btn.className = `btn decoration-picker-tab${decorationPickerTab === tab.key ? ' active' : ''}`;
      btn.textContent = tab.label;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(decorationPickerTab === tab.key));
      btn.addEventListener('click', () => {
        // 周CB: ピッカーを閉じたあとの隠れたタブで表示が裏で切り替わらない
        if (!decorationModeActive || !decorationPickerOpen || decorationPlacementActive) return;
        decorationPickerTab = tab.key;
        renderDecorationPickerList();
      });
      tabsEl.appendChild(btn);
    });
  }
  decorationPickerList.innerHTML = '';
  // 置いている家具の効果合計を先頭で確認できるようにする
  const summary = document.createElement('div');
  summary.className = 'decoration-picker-section';
  summary.textContent = `置いている家具の効果： ${getDecorationBonusSummaryText()}（同じ種類は1回だけ）`;
  decorationPickerList.appendChild(summary);
  const toggle = document.getElementById('btn-decoration-toggle-unowned') as HTMLButtonElement | null;
  if (toggle) {
    toggle.textContent = decorationPickerShowUnowned ? 'もっていない家具をとじる' : 'もっていない家具を見る';
    toggle.setAttribute('aria-expanded', String(decorationPickerShowUnowned));
  }
  if (decorationPickerTab === 'owned') {
    const ownedDefs = DECORATION_ITEM_DEFS.filter(def => (decorationInventory[def.key] || 0) > 0);
    if (ownedDefs.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'decoration-picker-empty';
      empty.textContent = '置ける家具がまだないよ。どうぐやで買うか、宝箱で見つけてね。';
      decorationPickerList.appendChild(empty);
    } else {
      ownedDefs.forEach(def => decorationPickerList.appendChild(createDecorationPickerCard(def)));
    }
    return;
  }
  // テーマタブ: 持っている家具を先に、もっていない家具は開いたときだけ後ろに出す
  const themeDefs = DECORATION_ITEM_DEFS.filter(def => def.theme === decorationPickerTab);
  const ownedThemeDefs = themeDefs.filter(def => (decorationInventory[def.key] || 0) > 0);
  const unownedThemeDefs = themeDefs.filter(def => (decorationInventory[def.key] || 0) <= 0);
  if (ownedThemeDefs.length === 0 && !decorationPickerShowUnowned) {
    const empty = document.createElement('div');
    empty.className = 'decoration-picker-empty';
    empty.textContent = 'この種類の家具はまだ持っていないよ。下のボタンでもっていない家具を見てね。';
    decorationPickerList.appendChild(empty);
  }
  ownedThemeDefs.forEach(def => decorationPickerList.appendChild(createDecorationPickerCard(def)));
  if (decorationPickerShowUnowned && unownedThemeDefs.length > 0) {
    const header = document.createElement('div');
    header.className = `decoration-picker-section${justExpandedUnowned ? ' just-expanded' : ''}`;
    header.textContent = 'もっていない家具';
    decorationPickerList.appendChild(header);
    unownedThemeDefs.forEach(def => {
      const card = createDecorationPickerCard(def);
      if (justExpandedUnowned) card.classList.add('just-expanded');
      decorationPickerList.appendChild(card);
    });
  }
}

function openDecorationPicker(slotId?: string): void {
  decorationPickerTarget = slotId ? { kind: 'slot', slotId } : null;
  decorationPickerOpen = true;
  renderDecorationPickerList();
  if (decorationPickerPanel) decorationPickerPanel.style.display = 'flex';
  updateDecorationEditorUI();
}

/** じゆう配置用: タップした好きな場所を初期位置の提案として、家具選択を開く */
function openDecorationPickerForFreePoint(x: number, z: number): void {
  decorationPickerTarget = { kind: 'free', x, z };
  decorationPickerOpen = true;
  renderDecorationPickerList();
  if (decorationPickerPanel) decorationPickerPanel.style.display = 'flex';
  updateDecorationEditorUI();
}
function closeDecorationPicker(): void {
  decorationPickerOpen = false;
  decorationPickerTarget = null;
  if (decorationPickerPanel) decorationPickerPanel.style.display = 'none';
  // 2026/12/26修正(周CB): 閉じたピッカー内のボタン(カード・切替・店・×)へ
  // 焦点が残ると、配置確定や島の決定キーで隠れたボタンが再押しされた。
  // ピッカー内の焦点だけ外す(配置パネル等へ移した焦点は触らない)。
  const active = document.activeElement as HTMLElement | null;
  if (active && decorationPickerPanel?.contains(active) && typeof active.blur === 'function') active.blur();
  if (decorationModeActive) updateDecorationEditorUI();
}
if (btnDecorationCancel) {
  btnDecorationCancel.addEventListener('click', () => {
    if (!decorationPickerOpen) return; // 周CB: 隠れた×の再押しで音だけ鳴らさない
    if (typeof SFX !== 'undefined' && typeof SFX.cancel === 'function') SFX.cancel();
    closeDecorationPicker();
  });
}
const btnDecorationToggleUnowned = document.getElementById('btn-decoration-toggle-unowned');
if (btnDecorationToggleUnowned) {
  btnDecorationToggleUnowned.addEventListener('click', () => {
    // 周CB: ピッカーを閉じたあとの隠れた切替で表示状態が裏で反転しない
    if (!decorationModeActive || !decorationPickerOpen || decorationPlacementActive) return;
    decorationPickerShowUnowned = !decorationPickerShowUnowned;
    renderDecorationPickerList(decorationPickerShowUnowned);
  });
}
const btnDecorationShop = document.getElementById('btn-decoration-shop');
if (btnDecorationShop) {
  btnDecorationShop.addEventListener('click', () => {
    // 周CB: ピッカーを閉じたあとの隠れた店ボタンでデコ終了・入店しない
    if (!decorationModeActive || !decorationPickerOpen || decorationPlacementActive) return;
    closeDecorationPicker();
    setDecorationMode(false);
    if (typeof openItemShop === 'function') openItemShop();
  });
}

/**
 * 「かたづけますか？」確認 (2026/09/01 修正: 汎用ConfirmDialogに移行)。
 * 以前はここに専用のopen/close関数・専用パネル・専用の状態変数(decorationRemoveConfirmOpen等)
 * を個別に持っていたが、confirm-dialog.tsの汎用システムに一本化した。
 */
function openDecorationRemoveConfirm(slotId: string): void {
  // 2026/12/10 誤タップ点検: どの家具をしまうのか名前で分かるようにし、安全側を初期選択にする
  const itemDef = DECORATION_ITEM_DEFS.find(d => d.key === placedDecorations[slotId]);
  openConfirmDialog({
    id: 'decoration-remove',
    message: `${itemDef ? itemDef.label : 'この家具'}を かたづけますか？\n（家具は なくならず、持ち物に戻ります）`,
    yesLabel: 'かたづける',
    noLabel: 'やめる',
    initialFocus: 'no',
    keyboardFollowsFocus: true,
    onYes: () => {
      pushDecorationUndoSnapshot();
      removeDecoration(slotId);
      decorationSessionChanged = true;
      decorationLastSaveOk = typeof saveGame !== 'function' || saveGame(false);
      if (!decorationLastSaveOk && typeof showToast === 'function') showToast('かたづけたけれど、セーブに失敗しました……');
      updateDecorationEditorUI();
    },
    onNo: () => { if (typeof SFX !== 'undefined' && typeof SFX.cancel === 'function') SFX.cancel(); },
  });
}

function getFreeDecorationPlacementIssue(radius: number, x: number, z: number, ignoreFreeId?: string | null): string {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(radius)) return `置ける場所を${decorationTapVerb()}してね`;
  const islandRadius = typeof getCurrentIslandRadius === 'function' ? getCurrentIslandRadius() : 12;
  if (Math.hypot(x, z) + radius > islandRadius - 0.25) return '島の外には置けないよ';
  // 周CB: 出現地点は犬の禁止範囲とも重なるため、理由は出現地点を先に出す
  if (Math.hypot(x, z - 3.6) < radius + 0.8 + 0.2) return '通る場所をふさいでしまうよ';
  if (DECORATION_FIXED_BUILDINGS.some(b => Math.hypot(x - b.x, z - b.z) < radius + b.radius + 0.2)) {
    return '施設や人の近くには置けないよ';
  }
  if (getDecorationMovableTargets().some(t => Math.hypot(x - t.x, z - t.z) < radius + t.radius + 0.2)) {
    return 'ほかの飾りと重なってしまうよ';
  }
  if (DECORATION_SLOTS.some(slot => Math.hypot(x - slot.x, z - slot.z) < radius + 0.9)) {
    return 'スポットの近くには置けないよ';
  }
  if (freeDecorations.some(rec => rec.id !== ignoreFreeId
      && Math.hypot(x - rec.x, z - rec.z) < radius + (DECORATION_OBSTACLE_RADII[rec.itemKey] || 0.72) + 0.2)) {
    return 'ほかの飾りと重なってしまうよ';
  }
  const laneInset = Math.max(0, islandRadius - 1.0);
  const portLen = Math.hypot(PORT_POS.x, PORT_POS.z) || 1;
  if (decorationDistanceToSegment(
    x, z,
    PORT_POS.x / portLen * laneInset, PORT_POS.z / portLen * laneInset,
    PORT_POS.x / portLen * (portLen + 3.5), PORT_POS.z / portLen * (portLen + 3.5),
  ) < radius + 0.9 + 0.15) return '港への道をふさいでしまうよ';
  if (typeof FISHING_DOCK_START !== 'undefined' && typeof FISHING_DOCK_END !== 'undefined') {
    const fishLen = Math.hypot(FISHING_DOCK_START.x, FISHING_DOCK_START.z) || 1;
    if (decorationDistanceToSegment(
      x, z,
      FISHING_DOCK_START.x / fishLen * laneInset, FISHING_DOCK_START.z / fishLen * laneInset,
      FISHING_DOCK_END.x, FISHING_DOCK_END.z,
    ) < radius + 0.9 + 0.15) return '釣り場への道をふさいでしまうよ';
  }
  return 'この場所には置けないよ';
}

function getMovablePlacementIssue(target: { id: string; radius: number }, x: number, z: number): string {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(target.radius)) return `置ける場所を${decorationTapVerb()}してね`;
  const islandRadius = typeof getCurrentIslandRadius === 'function' ? getCurrentIslandRadius() : 12;
  if (!target.id.startsWith('boundary-rock-') && Math.hypot(x, z) + target.radius > islandRadius - 0.25) return '島の外には置けないよ';
  // 周CB: 出現地点は犬の禁止範囲とも重なるため、理由は出現地点を先に出す
  if (Math.hypot(x, z - 3.6) < target.radius + 0.8 + 0.2) return '通る場所をふさいでしまうよ';
  if (DECORATION_FIXED_BUILDINGS.some(b => Math.hypot(x - b.x, z - b.z) < target.radius + b.radius + 0.2)) return '施設や人の近くには置けないよ';
  const lane = decorationBlocksLane(target.radius, x, z, islandRadius);
  if (lane === 'port') return '港への道をふさいでしまうよ';
  if (lane === 'fishing') return '釣り場への道をふさいでしまうよ';
  if (getDecorationMovableTargets().some(other => other.id !== target.id
      && Math.hypot(x - other.x, z - other.z) < target.radius + other.radius + 0.2)) return 'ほかの飾りと重なってしまうよ';
  // 2026/12/25 修正(周AR): canMoveDecorationTo と同じく、じゆう配置との
  // 重なりも理由として出す(判定と表示を一致させる)。
  if (freeDecorations.some(rec => Math.hypot(x - rec.x, z - rec.z)
      < target.radius + (DECORATION_OBSTACLE_RADII[rec.itemKey] || 0.72) + 0.2)) return 'ほかの飾りと重なってしまうよ';
  if (DECORATION_SLOTS.some(slot => Math.hypot(x - slot.x, z - slot.z) < target.radius + 0.9)) return 'スポットの近くには置けないよ';
  return 'この場所には置けないよ';
}

function isDecorationSlotUnlocked(slot: DecorationSlot): boolean {
  const cleared = typeof getIslandGrowthStageCount === 'function' ? getIslandGrowthStageCount() : -1;
  return isPhaseReached(slot.minPhase, cleared);
}

function getDecorationPlacementLabel(): string {
  if (!decorationPlacementActive) return '';
  if (decorationPlacementMode === 'rotate') return `${decorationPlacementLabel}の向きを変えるよ`;
  if (decorationPlacementMode === 'move') return `${decorationPlacementLabel}を動かすよ`;
  return `${decorationPlacementLabel}を置くよ`;
}

function buildDecorationFootprint(radius: number): any {
  const group = new THREE.Group();
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(1, 48),
    new THREE.MeshBasicMaterial({ color: 0x35c759, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }),
  );
  disc.userData.baseOpacity = 0.3;
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.06;
  disc.renderOrder = 5;
  disc.name = 'decoration-footprint-disc';
  group.add(disc);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.7, 1, 48),
    new THREE.MeshBasicMaterial({ color: 0x35c759, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }),
  );
  ring.userData.baseOpacity = 0.95;
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.07;
  ring.renderOrder = 6;
  ring.name = 'decoration-footprint-ring';
  group.add(ring);
  const dot = new THREE.Mesh(
    new THREE.CircleGeometry(0.16, 24),
    new THREE.MeshBasicMaterial({ color: 0x35c759, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }),
  );
  dot.userData.baseOpacity = 0.95;
  dot.rotation.x = -Math.PI / 2;
  dot.position.y = 0.07;
  dot.renderOrder = 6;
  dot.name = 'decoration-footprint-dot';
  group.add(dot);
  group.scale.setScalar(Math.max(0.55, radius + 0.28));
  return group;
}

function setDecorationFootprintState(valid: boolean): void {
  if (!decorationPlacementFootprint) return;
  const color = valid ? 0x35c759 : 0xff3b30;
  decorationPlacementFootprint.traverse((child: any) => {
    if (child.material) child.material.color.setHex(color);
  });
}

function makeDecorationGhost(sourceMesh: any): any {
  const ghost = sourceMesh.clone(true);
  ghost.traverse((child: any) => {
    child.castShadow = false;
    child.receiveShadow = false;
    if (child.material) {
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      const cloned = materials.map((material: any) => {
        const next = material.clone();
        next.transparent = true;
        next.opacity = 0.58;
        next.depthWrite = false;
        return next;
      });
      child.material = Array.isArray(child.material) ? cloned : cloned[0];
    }
  });
  return ghost;
}

function disposeDecorationGhost(ghost: any, disposeGeometry = false): void {
  if (!ghost) return;
  // ゴーストの素材は複製(makeDecorationGhost)なので常に破棄してよいが、
  // 形状とテクスチャ(map)は実物と共有している。disposeGeometry=true の
  // ときだけ、元が一時生成物で実物が残らないため形状・テクスチャも破棄する
  const geometries = new Set<any>();
  const materials = new Set<any>();
  const textures = new Set<any>();
  ghost.traverse((child: any) => {
    if (disposeGeometry && child.geometry) geometries.add(child.geometry);
    if (!child.material) return;
    (Array.isArray(child.material) ? child.material : [child.material]).forEach((material: any) => {
      if (!material) return;
      materials.add(material);
      if (disposeGeometry && material.map) textures.add(material.map);
    });
  });
  geometries.forEach((geometry: any) => geometry.dispose?.());
  textures.forEach((texture: any) => texture.dispose?.());
  materials.forEach((material: any) => material.dispose?.());
}

function disposeDecorationMesh(mesh: any): void {
  if (!mesh) return;
  // 設置済みプロップは build() ごとに形状・素材・テクスチャ(看板・人魂の
  // canvasテクスチャ等)を新規生成しており共有キャッシュは無いため、
  // まとめて破棄してよい。同一プロップ内で共有される形状・素材
  // (mergeStaticPropMeshes 等)は二重破棄しないよう集めてから破棄する
  const geometries = new Set<any>();
  const materials = new Set<any>();
  const textures = new Set<any>();
  mesh.traverse((child: any) => {
    if (child.geometry) geometries.add(child.geometry);
    if (!child.material) return;
    (Array.isArray(child.material) ? child.material : [child.material]).forEach((material: any) => {
      if (!material) return;
      materials.add(material);
      Object.values(material).forEach((value: any) => {
        if (value && value.isTexture) textures.add(value);
      });
    });
  });
  geometries.forEach((geometry: any) => geometry.dispose?.());
  textures.forEach((texture: any) => texture.dispose?.());
  materials.forEach((material: any) => material.dispose?.());
}

function buildMovableDecorationGhost(targetId: string): any {
  // 実物そのものを複製してゴーストにする。簡易形状・等倍だと噴水の形や
  // ヤシ・岩の個体スケールとずれ、置いた瞬間に見た目が跳んでいた
  const actual = typeof (window as any).getIslandMovableDecorationMesh === 'function'
    ? (window as any).getIslandMovableDecorationMesh(targetId) : null;
  if (actual) {
    const ghost = makeDecorationGhost(actual);
    ghost.position.set(0, 0, 0);
    return ghost;
  }
  if (targetId === 'fountain') {
    const group = new THREE.Group();
    const basin = new THREE.Mesh(
      new THREE.CylinderGeometry(1.25, 1.4, 0.45, 24),
      new THREE.MeshStandardMaterial({ color: 0x9fd8ef }),
    );
    basin.position.y = 0.23;
    group.add(basin);
    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.3, 1.1, 16),
      new THREE.MeshStandardMaterial({ color: 0xe8f7ff }),
    );
    pillar.position.y = 0.75;
    group.add(pillar);
    const ghost = makeDecorationGhost(group);
    ghost.userData.ownsGeometry = true;
    return ghost;
  }
  const key = targetId.startsWith('lamp-') ? 'lamppost'
    : targetId.startsWith('bench-') ? 'bench'
    : targetId.startsWith('tree-') ? 'palmtree'
    : 'rock';
  const def = DECORATION_ITEM_DEFS.find(item => item.key === key);
  const ghost = makeDecorationGhost(def ? buildDecorationMesh(def, `movable:${targetId}`) : new THREE.Group());
  ghost.userData.ownsGeometry = true;
  return ghost;
}

function evaluateDecorationPlacement(rawX: number, rawZ: number): { x: number; z: number; slotId: string | null; valid: boolean; reason: string } {
  if (decorationPlacementMode === 'rotate') {
    return { x: decorationPlacementPoint.x, z: decorationPlacementPoint.z, slotId: decorationPlacementSlotId, valid: true, reason: '' };
  }
  if (decorationPlacementSource.kind === 'movable') {
    const target = getDecorationMovableTargets().find(item => item.id === (decorationPlacementSource as { movableId: string }).movableId);
    if (!target) return { x: rawX, z: rawZ, slotId: null, valid: false, reason: 'この飾りは動かせないよ' };
    let x = rawX;
    let z = rawZ;
    if (target.id.startsWith('boundary-rock-')) {
      const radius = typeof getCurrentIslandRadius === 'function' ? getCurrentIslandRadius() + 0.15 : 12;
      const angle = Math.atan2(x, z);
      x = Math.sin(angle) * radius;
      z = Math.cos(angle) * radius;
    }
    const valid = canMoveDecorationTo(target, x, z);
    return { x, z, slotId: null, valid, reason: valid ? '' : getMovablePlacementIssue(target, x, z) };
  }

  const sourceSlotId = decorationPlacementSource.kind === 'slot' ? decorationPlacementSource.slotId : null;
  const sourceFreeId = decorationPlacementSource.kind === 'free' ? decorationPlacementSource.freeId : null;
  const nearestSlot = DECORATION_SLOTS
    .filter(slot => isDecorationSlotUnlocked(slot))
    .map(slot => ({ slot, distance: Math.hypot(rawX - slot.x, rawZ - slot.z) }))
    .filter(item => item.distance <= 1.35)
    .sort((a, b) => a.distance - b.distance)[0]?.slot;
  if (nearestSlot) {
    const occupied = !!placedDecorations[nearestSlot.id] && nearestSlot.id !== sourceSlotId;
    return {
      x: nearestSlot.x,
      z: nearestSlot.z,
      slotId: nearestSlot.id,
      valid: !occupied,
      reason: occupied ? 'このスポットにはもう置いてあるよ' : '',
    };
  }

  const needsFreeSlot = decorationPlacementSource.kind === 'inventory' || decorationPlacementSource.kind === 'slot';
  if (needsFreeSlot && freeDecorations.length >= getFreeDecorationMax()) {
    return { x: rawX, z: rawZ, slotId: null, valid: false, reason: `じゆう配置がいっぱいだよ（${getFreeDecorationMax()}こまで）` };
  }
  const valid = canPlaceFreeDecorationAt(decorationPlacementRadius, rawX, rawZ, sourceFreeId);
  return {
    x: rawX,
    z: rawZ,
    slotId: null,
    valid,
    reason: valid ? '' : getFreeDecorationPlacementIssue(decorationPlacementRadius, rawX, rawZ, sourceFreeId),
  };
}

function findInitialDecorationPlacementPoint(itemKey: string): { x: number; z: number } {
  // 編集カメラは南側(z+)から島を見るため、画面で見えるのは z が小さい側。
  // 最初のプレビューが画面外やパネルの下に隠れないよう、見える帯のスポットを優先する。
  const visibleSlot = DECORATION_SLOTS.find(slot => isDecorationSlotUnlocked(slot) && !placedDecorations[slot.id]
    && slot.z <= -0.5 && slot.z >= -3.5 && Math.abs(slot.x) <= 10);
  if (visibleSlot) return { x: visibleSlot.x, z: visibleSlot.z };
  const radius = getDecorationObstacleRadius(itemKey);
  const candidates = [
    { x: 3.0, z: -1.5 }, { x: -3.2, z: -1.8 }, { x: 4.5, z: -0.5 }, { x: -4.5, z: -0.5 },
    { x: 1.5, z: -3.5 }, { x: 3.2, z: -3.5 }, { x: -2.5, z: -3.5 }, { x: 0, z: -3.5 },
    { x: 4.5, z: 0.5 }, { x: -4.5, z: 0.5 }, { x: 2.5, z: 5.5 }, { x: -2.5, z: 5.5 },
  ];
  const found = candidates.find(point => canPlaceFreeDecorationAt(radius, point.x, point.z));
  if (found) return found;
  const emptySlot = DECORATION_SLOTS.find(slot => isDecorationSlotUnlocked(slot) && !placedDecorations[slot.id]);
  if (emptySlot) return { x: emptySlot.x, z: emptySlot.z };
  const islandRadius = typeof getCurrentIslandRadius === 'function' ? getCurrentIslandRadius() : 12;
  for (let ring = 2; ring < islandRadius - 1; ring += 1.25) {
    for (let i = 0; i < 16; i++) {
      const angle = i / 16 * Math.PI * 2;
      const point = { x: Math.sin(angle) * ring, z: Math.cos(angle) * ring };
      if (canPlaceFreeDecorationAt(radius, point.x, point.z)) return point;
    }
  }
  return { x: 0, z: 0 };
}

function setDecorationPlacementPoint(x: number, z: number): void {
  if (!decorationPlacementActive) return;
  const evaluated = evaluateDecorationPlacement(x, z);
  decorationPlacementPoint = { x: evaluated.x, z: evaluated.z };
  decorationPlacementSlotId = evaluated.slotId;
  decorationPlacementValid = evaluated.valid;
  decorationPlacementReason = evaluated.reason;
  if (decorationPlacementGhost) {
    decorationPlacementGhost.position.set(evaluated.x, 0, evaluated.z);
    decorationPlacementGhost.rotation.y = decorationPlacementRotation;
  }
  if (decorationPlacementFootprint) {
    decorationPlacementFootprint.position.set(evaluated.x, 0, evaluated.z);
    setDecorationFootprintState(evaluated.valid);
  }
  Object.keys(decorationSlotMarkers).forEach(id => {
    decorationSlotMarkers[id].visible = id !== evaluated.slotId;
  });
  updateDecorationPlacementPanel();
  updateDecorationEditorUI();
}

function rotateDecorationPlacement(delta: number): void {
  if (!decorationPlacementActive) return;
  decorationPlacementRotation += delta;
  decorationPreviewRotation = decorationPlacementRotation;
  if (decorationPlacementGhost) decorationPlacementGhost.rotation.y = decorationPlacementRotation;
  if (typeof SFX !== 'undefined' && typeof SFX.menu === 'function') SFX.menu();
  updateDecorationPlacementPanel();
}

function updateDecorationPlacementPanel(): void {
  if (!decorationRotatePanel) return;
  decorationRotatePanel.style.display = decorationPlacementActive ? 'flex' : 'none';
  if (!decorationPlacementActive) return;
  const itemNameEl = document.getElementById('decoration-rotate-item-name');
  if (itemNameEl) itemNameEl.textContent = decorationPlacementLabel;
  const modeEl = document.getElementById('decoration-placement-mode-label');
  if (modeEl) {
    modeEl.textContent = decorationPlacementMode === 'rotate'
      ? '向きを変えてね'
      : decorationPlacementMode === 'move'
        ? `動かす場所を${decorationTapVerb()}してね`
        : `置く場所を${decorationTapVerb()}してね`;
  }
  const validityEl = document.getElementById('decoration-placement-validity');
  if (validityEl) {
    validityEl.textContent = decorationPlacementValid
      ? decorationPlacementMode === 'rotate' ? 'この向きで決められるよ' : 'ここに置けるよ'
      : decorationPlacementReason || `置ける場所を${decorationTapVerb()}してね`;
    validityEl.classList.toggle('valid', decorationPlacementValid);
    validityEl.classList.toggle('invalid', !decorationPlacementValid);
  }
  const hintEl = document.getElementById('decoration-placement-hint');
  if (hintEl) {
    hintEl.textContent = decorationPlacementMode === 'rotate'
      ? '↺↻で回してね'
      : `島を${decorationTapVerb()}／ドラッグで場所を動かせるよ`;
  }
  const confirmBtn = btnDecorationRotateConfirm as HTMLButtonElement | null;
  if (confirmBtn) {
    confirmBtn.disabled = !decorationPlacementValid;
    confirmBtn.textContent = decorationPlacementMode === 'rotate'
      ? 'この向きにする'
      : decorationPlacementMode === 'move'
        ? 'ここに動かす'
        : 'ここに置く';
  }
  const backBtn = document.getElementById('btn-decoration-placement-back') as HTMLElement | null;
  if (backBtn) backBtn.style.display = decorationPlacementMode === 'place' ? 'inline-flex' : 'none';
  const cancelBtn = btnDecorationRotateCancel as HTMLElement | null;
  if (cancelBtn) cancelBtn.textContent = decorationPlacementMode === 'place' ? 'やめる' : '元のままにする';
}

function startDecorationPlacement(mode: DecorationPlacementMode, source: DecorationPlacementSource, itemKey?: string): void {
  if (!decorationModeActive) return;
  if (decorationPlacementActive) teardownDecorationPlacement();

  let resolvedItemKey: string | null = null;
  let label = '';
  let radius = 0.5;
  let initialPoint = { x: 0, z: 0 };
  let initialSlotId: string | null = null;
  let rotation = 0;
  let finalMesh: any = null;
  let originalMesh: any = null;

  if (source.kind === 'inventory') {
    if (!itemKey) return;
    const def = DECORATION_ITEM_DEFS.find(item => item.key === itemKey);
    if (!def || (decorationInventory[itemKey] || 0) <= 0) return;
    resolvedItemKey = itemKey;
    label = def.label;
    radius = getDecorationObstacleRadius(itemKey);
    // ゴーストの色を確定先の同一性で決める(スロット提案があればそのID、
    // なければ次に採番される自由配置ID)。確定先が変わった場合は
    // placeDecoration/placeFreeDecoration 側で seed を合わせ直す。
    const predictedSeed = decorationPlacementSuggestedTarget?.kind === 'slot'
      ? `slot:${(decorationPlacementSuggestedTarget as { slotId: string }).slotId}`
      : `free:free-${freeDecorationSeq + 1}`;
    finalMesh = buildDecorationMesh(def, predictedSeed);
    if (decorationPlacementSuggestedTarget?.kind === 'slot') {
      const slot = DECORATION_SLOTS.find(item => item.id === (decorationPlacementSuggestedTarget as { slotId: string }).slotId);
      if (slot) {
        initialPoint = { x: slot.x, z: slot.z };
        initialSlotId = slot.id;
      }
    } else if (decorationPlacementSuggestedTarget?.kind === 'free') {
      initialPoint = { x: decorationPlacementSuggestedTarget.x, z: decorationPlacementSuggestedTarget.z };
    } else {
      initialPoint = findInitialDecorationPlacementPoint(itemKey);
    }
    rotation = Math.atan2(-initialPoint.x, -initialPoint.z);
  } else if (source.kind === 'slot') {
    const slot = DECORATION_SLOTS.find(item => item.id === source.slotId);
    const placedKey = placedDecorations[source.slotId];
    const def = placedKey ? DECORATION_ITEM_DEFS.find(item => item.key === placedKey) : null;
    if (!slot || !placedKey || !def) return;
    resolvedItemKey = placedKey;
    label = def.label;
    radius = getDecorationObstacleRadius(placedKey);
    initialPoint = { x: slot.x, z: slot.z };
    initialSlotId = slot.id;
    rotation = typeof placedDecorationRotations[slot.id] === 'number'
      ? placedDecorationRotations[slot.id]!
      : Math.atan2(-slot.x, -slot.z);
    originalMesh = decorationPlacedMeshes[slot.id] || null;
    if (!originalMesh) {
      rebuildIslandDecorationsFromState();
      originalMesh = decorationPlacedMeshes[slot.id] || null;
    }
    if (!originalMesh) return;
    finalMesh = originalMesh;
  } else if (source.kind === 'free') {
    const rec = freeDecorations.find(item => item.id === source.freeId);
    const def = rec ? DECORATION_ITEM_DEFS.find(item => item.key === rec.itemKey) : null;
    if (!rec || !def) return;
    resolvedItemKey = rec.itemKey;
    label = def.label;
    radius = getDecorationObstacleRadius(rec.itemKey);
    initialPoint = { x: rec.x, z: rec.z };
    rotation = rec.rotation;
    originalMesh = decorationFreeMeshes[rec.id] || null;
    if (!originalMesh) {
      rebuildFreeDecorationsFromState();
      originalMesh = decorationFreeMeshes[rec.id] || null;
    }
    if (!originalMesh) return;
    finalMesh = originalMesh;
  } else {
    const target = getDecorationMovableTargets().find(item => item.id === source.movableId);
    if (!target || mode === 'rotate') return;
    label = target.label;
    radius = target.radius;
    initialPoint = { x: target.x, z: target.z };
    const actualMesh = typeof (window as any).getIslandMovableDecorationMesh === 'function'
      ? (window as any).getIslandMovableDecorationMesh(source.movableId) : null;
    rotation = actualMesh ? actualMesh.rotation.y : 0; // 回転操作の結果を確定へ反映する
  }

  closeDecorationPicker();
  // 2026/12/25 修正(周BP): 家具カード・動かす・まわすをEnterで選んだ押下が
  // そのまま配置確定のエッジに化け、初期位置が置ける場所だと開いた瞬間に
  // 確定してしまっていた。開始時点で決定キーが押されていれば押下済みとして
  // 引き継ぎ、離して押し直したときだけ確定する(マウス/タップは不変)。
  decorationInteractKeyWasDown = !!(typeof keys !== 'undefined' && keys && (keys['z'] || keys['enter'] || keys[' ']));
  decorationPlacementActive = true;
  decorationPlacementMode = mode;
  decorationPlacementSource = source;
  decorationPlacementItemKey = resolvedItemKey;
  decorationPlacementLabel = label;
  decorationPlacementRadius = radius;
  decorationPlacementPoint = initialPoint;
  decorationPlacementSlotId = initialSlotId;
  decorationPlacementRotation = rotation;
  decorationPlacementFinalMesh = finalMesh;
  decorationPlacementOriginalMesh = originalMesh;
  decorationPlacementGhost = source.kind === 'movable'
    ? buildMovableDecorationGhost(source.movableId)
    : makeDecorationGhost(finalMesh);
  decorationPlacementFootprint = buildDecorationFootprint(radius);
  decorationPlacementEnv = 0;
  decorationPlacementGhostBaseScale = {
    x: decorationPlacementGhost.scale.x || 1,
    y: decorationPlacementGhost.scale.y || 1,
    z: decorationPlacementGhost.scale.z || 1,
  };
  applyDecorationPlacementEnv();
  if (originalMesh) originalMesh.visible = false;
  islandScene.add(decorationPlacementGhost);
  islandScene.add(decorationPlacementFootprint);
  decorationPreviewActive = true;
  decorationPreviewMesh = decorationPlacementGhost;
  decorationPreviewRotation = rotation;
  setDecorationPlacementPoint(initialPoint.x, initialPoint.z);
  updateDecorationSelectionRing();
  updateDecorationEditorUI();
  if (typeof SFX !== 'undefined' && typeof SFX.menu === 'function') SFX.menu();
}

function teardownDecorationPlacement(preserveFinalMesh = false): void {
  if (decorationPlacementGhost) {
    islandScene.remove(decorationPlacementGhost);
    disposeDecorationGhost(decorationPlacementGhost, !!decorationPlacementGhost.userData?.ownsGeometry); // 実物複製はジオメトリ共有のため破棄しない
    decorationPlacementGhost = null;
  }
  if (!preserveFinalMesh && decorationPlacementSource.kind === 'inventory' && decorationPlacementFinalMesh) {
    disposeDecorationMesh(decorationPlacementFinalMesh);
  }
  if (decorationPlacementFootprint) {
    islandScene.remove(decorationPlacementFootprint);
    decorationPlacementFootprint.traverse((child: any) => {
      child.geometry?.dispose?.();
      child.material?.dispose?.();
    });
    decorationPlacementFootprint = null;
  }
  if (decorationPlacementOriginalMesh) decorationPlacementOriginalMesh.visible = true;
  Object.keys(decorationSlotMarkers).forEach(id => { decorationSlotMarkers[id].visible = true; });
  decorationPlacementActive = false;
  decorationPlacementItemKey = null;
  decorationPlacementFinalMesh = null;
  decorationPlacementOriginalMesh = null;
  decorationPlacementPointerId = null;
  decorationPlacementSuggestedTarget = null;
  decorationPreviewActive = false;
  decorationPreviewMesh = null;
  if (decorationRotatePanel) decorationRotatePanel.style.display = 'none';
  if (decorationModeActive) {
    updateDecorationSelectionRing();
    updateDecorationEditorUI();
  }
}

function cancelDecorationPlacement(backToPicker = false): void {
  if (!decorationPlacementActive) return;
  const suggested = decorationPlacementSuggestedTarget;
  const mode = decorationPlacementMode;
  teardownDecorationPlacement();
  if (typeof SFX !== 'undefined' && typeof SFX.cancel === 'function') SFX.cancel();
  if (backToPicker && mode === 'place') {
    if (suggested?.kind === 'slot') openDecorationPicker(suggested.slotId);
    else if (suggested?.kind === 'free') openDecorationPickerForFreePoint(suggested.x, suggested.z);
    else openDecorationPicker();
  }
}

function applySlotDecorationRotation(slotId: string, rotation: number): boolean {
  if (!placedDecorations[slotId]) return false;
  placedDecorationRotations[slotId] = rotation;
  const mesh = decorationPlacedMeshes[slotId];
  if (mesh) mesh.rotation.y = rotation;
  const slot = DECORATION_SLOTS.find(item => item.id === slotId);
  if (slot) registerDecorationWalkCollision(`deco:${slotId}`, placedDecorations[slotId]!, slot.x, slot.z, rotation);
  setDecorationEditorSelection(slotId);
  if (typeof showToast === 'function') showToast('向きを変えたよ');
  if (typeof saveGame === 'function') saveGame(false);
  return true;
}

function applyFreeDecorationRotation(id: string, rotation: number): boolean {
  const rec = freeDecorations.find(item => item.id === id);
  if (!rec) return false;
  rec.rotation = rotation;
  const mesh = decorationFreeMeshes[id];
  if (mesh) mesh.rotation.y = rotation;
  registerDecorationWalkCollision(`deco-free:${id}`, rec.itemKey, rec.x, rec.z, rotation);
  setDecorationFreeSelection(id);
  if (typeof showToast === 'function') showToast('向きを変えたよ');
  if (typeof saveGame === 'function') saveGame(false);
  return true;
}

function convertSlotDecorationToFree(slotId: string, x: number, z: number, rotation: number): boolean {
  const itemKey = placedDecorations[slotId];
  const slot = DECORATION_SLOTS.find(item => item.id === slotId);
  const mesh = decorationPlacedMeshes[slotId];
  const itemDef = itemKey ? DECORATION_ITEM_DEFS.find(item => item.key === itemKey) : null;
  if (!itemKey || !slot || !mesh || !itemDef) return false;
  if (freeDecorations.length >= getFreeDecorationMax()) return false;
  if (!canPlaceFreeDecoration(itemKey, x, z)) return false;

  delete placedDecorations[slotId];
  delete placedDecorationRotations[slotId];
  delete decorationPlacedMeshes[slotId];
  if (typeof (window as any).unregisterIslandDynamicObstacle === 'function') {
    unregisterDecorationWalkCollision(`deco:${slotId}`);
  }
  const marker = buildDecorationSlotMarker();
  marker.position.set(slot.x, 0, slot.z);
  islandScene.add(marker);
  decorationSlotMarkers[slotId] = marker;

  const id = nextFreeDecorationId();
  freeDecorations.push({ id, itemKey, x, z, rotation });
  const seededMesh = ensureDecorationMeshSeed(mesh, itemDef, `free:${id}`);
  seededMesh.position.set(x, 0, z);
  seededMesh.rotation.y = rotation;
  seededMesh.visible = true;
  decorationFreeMeshes[id] = seededMesh;
  if (typeof (window as any).registerIslandDynamicObstacle === 'function') {
    registerDecorationWalkCollision(`deco-free:${id}`, itemKey, x, z, rotation);
  }
  setDecorationFreeSelection(id);
  if (typeof showToast === 'function') showToast(`${itemDef.label}を 移動したよ！`);
  if (typeof SFX !== 'undefined' && typeof SFX.menu === 'function') SFX.menu();
  checkDecorationCollectionMilestones();
  reconcileDecorationBonuses();
  if (typeof saveGame === 'function') saveGame(false);
  return true;
}

function convertFreeDecorationToSlot(freeId: string, slotId: string, rotation: number): boolean {
  const index = freeDecorations.findIndex(item => item.id === freeId);
  const slot = DECORATION_SLOTS.find(item => item.id === slotId);
  if (index < 0 || !slot || placedDecorations[slotId] || !isDecorationSlotUnlocked(slot)) return false;
  const rec = freeDecorations[index]!;
  const mesh = decorationFreeMeshes[freeId];
  const itemDef = DECORATION_ITEM_DEFS.find(item => item.key === rec.itemKey);
  if (!mesh || !itemDef) return false;

  freeDecorations.splice(index, 1);
  delete decorationFreeMeshes[freeId];
  if (typeof (window as any).unregisterIslandDynamicObstacle === 'function') {
    unregisterDecorationWalkCollision(`deco-free:${freeId}`);
  }
  if (decorationSlotMarkers[slotId]) {
    islandScene.remove(decorationSlotMarkers[slotId]);
    delete decorationSlotMarkers[slotId];
  }
  placedDecorations[slotId] = rec.itemKey;
  placedDecorationRotations[slotId] = rotation;
  const seededMesh = ensureDecorationMeshSeed(mesh, itemDef, `slot:${slotId}`);
  seededMesh.position.set(slot.x, 0, slot.z);
  seededMesh.rotation.y = rotation;
  seededMesh.visible = true;
  decorationPlacedMeshes[slotId] = seededMesh;
  if (typeof (window as any).registerIslandDynamicObstacle === 'function') {
    registerDecorationWalkCollision(`deco:${slotId}`, rec.itemKey, slot.x, slot.z, rotation);
  }
  setDecorationEditorSelection(slotId);
  if (typeof showToast === 'function') showToast(`${itemDef.label}を 移動したよ！`);
  if (typeof SFX !== 'undefined' && typeof SFX.menu === 'function') SFX.menu();
  checkDecorationCollectionMilestones();
  reconcileDecorationBonuses();
  if (typeof saveGame === 'function') saveGame(false);
  return true;
}

function confirmDecorationPlacement(): void {
  if (!decorationPlacementActive || !decorationPlacementValid) return;
  const mode = decorationPlacementMode;
  const source = decorationPlacementSource;
  const itemKey = decorationPlacementItemKey;
  const point = { ...decorationPlacementPoint };
  const slotId = decorationPlacementSlotId;
  const rotation = decorationPlacementRotation;
  const finalMesh = decorationPlacementFinalMesh;
  const freeCountBefore = freeDecorations.length;
  pushDecorationUndoSnapshot();
  const undoLength = decorationUndoStack.length;
  teardownDecorationPlacement(true);

  let success = false;
  if (mode === 'rotate') {
    if (source.kind === 'slot') success = applySlotDecorationRotation(source.slotId, rotation);
    else if (source.kind === 'free') success = applyFreeDecorationRotation(source.freeId, rotation);
  } else if (source.kind === 'inventory' && itemKey) {
    if (slotId) {
      placeDecoration(slotId, itemKey, finalMesh, rotation);
      success = placedDecorations[slotId] === itemKey;
    } else {
      placeFreeDecoration(itemKey, point.x, point.z, rotation, finalMesh);
      success = freeDecorations.length === freeCountBefore + 1;
    }
  } else if (source.kind === 'slot') {
    if (slotId === source.slotId) {
      success = applySlotDecorationRotation(source.slotId, rotation);
    } else if (slotId) {
      moveDecorationToSlot(source.slotId, slotId);
      success = placedDecorations[slotId] === itemKey;
      const movedMesh = decorationPlacedMeshes[slotId];
      if (success && movedMesh && Math.abs(movedMesh.rotation.y - rotation) > 0.0001) {
        applySlotDecorationRotation(slotId, rotation);
      }
    } else {
      success = convertSlotDecorationToFree(source.slotId, point.x, point.z, rotation);
    }
  } else if (source.kind === 'free') {
    if (slotId) {
      success = convertFreeDecorationToSlot(source.freeId, slotId, rotation);
    } else {
      success = moveFreeDecoration(source.freeId, point.x, point.z);
      if (success) {
        applyFreeDecorationRotation(source.freeId, rotation);
        if (typeof showToast === 'function') showToast('飾りを 移動したよ');
      }
    }
  } else if (source.kind === 'movable') {
    const move = window.moveIslandDecoration;
    success = typeof move === 'function' && !!move(source.movableId, point.x, point.z, rotation);
    if (success) {
      setDecorationMovableSelection(source.movableId);
      if (typeof showToast === 'function') showToast(`${decorationPlacementLabel || '飾り'}を 移動したよ`);
      if (typeof saveGame === 'function') saveGame(false);
    }
  }

  if (!success) {
    if (decorationUndoStack.length === undoLength) decorationUndoStack.pop();
    if (source.kind === 'slot') setDecorationEditorSelection(source.slotId);
    else if (source.kind === 'free') setDecorationFreeSelection(source.freeId);
    else if (source.kind === 'movable') setDecorationMovableSelection(source.movableId);
    if (typeof showToast === 'function') showToast('ここには置けないよ。べつの場所をえらんでね');
    updateDecorationEditorUI();
    return;
  }
  decorationSessionChanged = true;
  decorationLastSaveOk = typeof saveGame !== 'function' || saveGame(false);
  if (!decorationLastSaveOk && typeof showToast === 'function') showToast('配置はできたけれど、セーブに失敗しました……');
  updateDecorationEditorUI();
}

if (btnDecorationRotateConfirm) {
  btnDecorationRotateConfirm.addEventListener('click', confirmDecorationPlacement);
}
if (btnDecorationRotateCancel) {
  btnDecorationRotateCancel.addEventListener('click', () => cancelDecorationPlacement(false));
}
const btnDecorationRotateLeft = document.getElementById('btn-decoration-rotate-left');
if (btnDecorationRotateLeft) btnDecorationRotateLeft.addEventListener('click', () => rotateDecorationPlacement(-DECORATION_ROTATE_STEP));
const btnDecorationRotateRight = document.getElementById('btn-decoration-rotate-right');
if (btnDecorationRotateRight) btnDecorationRotateRight.addEventListener('click', () => rotateDecorationPlacement(DECORATION_ROTATE_STEP));
const btnDecorationPlacementBack = document.getElementById('btn-decoration-placement-back');
if (btnDecorationPlacementBack) btnDecorationPlacementBack.addEventListener('click', () => cancelDecorationPlacement(true));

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
  // 2026/12/25 修正(周AR): 置いてあるスポットへの上書きを止める。
  // UIの判定(evaluateDecorationPlacement)は占有を弾くが、ここを通ると
  // 前の家具が在庫へ戻らず消え、古いメッシュも残っていた
  // (moveDecorationToSlot / convertFreeDecorationToSlot と同じ占有判定)。
  if (placedDecorations[slotId]) {
    if (typeof showToast === 'function') showToast('このスポットにはもう置いてあるよ');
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
  const mesh = prebuiltMesh
    ? ensureDecorationMeshSeed(prebuiltMesh, itemDef, `slot:${slotId}`)
    : buildDecorationMesh(itemDef, `slot:${slotId}`);
  mesh.position.set(slot.x, 0, slot.z);
  mesh.visible = true; // プレビュー中に隠していた場合に備えて明示的に戻す
  // 2026/12/25 修正(周AR): 向きの保存側と同じく有限値だけ受ける
  // (NaN を渡すと保存は消えるのに見た目だけ NaN 回転で消えていた)。
  mesh.rotation.y = (typeof rotationOverride === 'number' && Number.isFinite(rotationOverride))
    ? rotationOverride : Math.atan2(-slot.x, -slot.z);
  islandScene.add(mesh);
  decorationPlacedMeshes[slotId] = mesh;
  if (typeof (window as any).registerIslandDynamicObstacle === 'function') {
    registerDecorationWalkCollision(`deco:${slotId}`, itemKey, slot.x, slot.z, mesh.rotation.y);
  }

  closeDecorationPicker();
  setDecorationEditorSelection(slotId);
  if (typeof showToast === 'function') showToast(`${itemDef.label}を かざったよ！${itemDef.effect ? `（${getDecorationEffectText(itemDef)}）` : ''}`);
  if (typeof SFX !== 'undefined' && typeof SFX.menu === 'function') SFX.menu();
  checkDecorationCollectionMilestones();
  reconcileDecorationBonuses();
  if (typeof saveGame === 'function') saveGame(false);
  // 2026/12/10 変更(ユーザーの実機指摘): 家具初置きの返事3択は外し、初回の一言だけ残す
  const decoFlags: any = (typeof window.storyFlags !== 'undefined') ? window.storyFlags
    : ((typeof storyFlags !== 'undefined') ? storyFlags : {});
  if (!decoFlags.decoFirstPlacedChoice && typeof showDialogue === 'function') {
    decoFlags.decoFirstPlacedChoice = true;
    if (typeof saveGame === 'function') saveGame(false);
    showDialogue([
      { name: '桜餅', text: `わあ、${itemDef.label}を飾ったのね！ 島が素てきになったわ。` },
      
    ]);
  }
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
  const sourceMesh = decorationPlacedMeshes[sourceSlotId];
  if (!sourceMesh) return;
  const destDef = DECORATION_ITEM_DEFS.find(d => d.key === itemKey);
  const mesh = destDef
    ? ensureDecorationMeshSeed(sourceMesh, destDef, `slot:${destinationSlotId}`)
    : sourceMesh;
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
    unregisterDecorationWalkCollision(`deco:${sourceSlotId}`);
  }
  if (typeof (window as any).registerIslandDynamicObstacle === 'function') {
    registerDecorationWalkCollision(`deco:${destinationSlotId}`, itemKey, destination.x, destination.z, mesh.rotation.y);
  }
  setDecorationEditorSelection(destinationSlotId);
  if (typeof showToast === 'function') showToast('家具を 移動したよ！');
  if (typeof SFX !== 'undefined' && typeof SFX.menu === 'function') SFX.menu();
  checkDecorationCollectionMilestones();
  reconcileDecorationBonuses();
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
    disposeDecorationMesh(decorationPlacedMeshes[slotId]); // 撤去したプロップの形状・素材を解放する
    delete decorationPlacedMeshes[slotId];
  }
  if (typeof (window as any).unregisterIslandDynamicObstacle === 'function') {
    unregisterDecorationWalkCollision(`deco:${slotId}`);
  }
  const marker = buildDecorationSlotMarker();
  marker.position.set(slot.x, 0, slot.z);
  islandScene.add(marker);
  decorationSlotMarkers[slotId] = marker;
  setDecorationEditorSelection(slotId);

  if (typeof showToast === 'function') showToast(`${itemDef ? itemDef.label : 'アイテム'}を かたづけたよ`);
  reconcileDecorationBonuses();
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

  const mesh = prebuiltMesh
    ? ensureDecorationMeshSeed(prebuiltMesh, itemDef, `free:${id}`)
    : buildDecorationMesh(itemDef, `free:${id}`);
  mesh.position.set(x, 0, z);
  mesh.visible = true;
  mesh.rotation.y = rotation;
  islandScene.add(mesh);
  decorationFreeMeshes[id] = mesh;
  if (typeof (window as any).registerIslandDynamicObstacle === 'function') {
    registerDecorationWalkCollision(`deco-free:${id}`, itemKey, x, z, rotation);
  }

  closeDecorationPicker();
  setDecorationFreeSelection(id);
  if (typeof showToast === 'function') showToast(`${itemDef.label}を かざったよ！${itemDef.effect ? `（${getDecorationEffectText(itemDef)}）` : ''}`);
  if (typeof SFX !== 'undefined' && typeof SFX.menu === 'function') SFX.menu();
  checkDecorationCollectionMilestones();
  reconcileDecorationBonuses();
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
    registerDecorationWalkCollision(`deco-free:${id}`, rec.itemKey, x, z, rec.rotation);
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
    disposeDecorationMesh(decorationFreeMeshes[id]); // 撤去したプロップの形状・素材を解放する
    delete decorationFreeMeshes[id];
  }
  if (typeof (window as any).unregisterIslandDynamicObstacle === 'function') {
    unregisterDecorationWalkCollision(`deco-free:${id}`);
  }
  setDecorationEditorSelection(null);

  if (typeof showToast === 'function') showToast(`${itemDef ? itemDef.label : 'アイテム'}を かたづけたよ`);
  reconcileDecorationBonuses();
  if (typeof saveGame === 'function') saveGame(false);
}

/** じゆう配置の「かたづけますか？」確認(スポット側と同じ汎用ConfirmDialog) */
function openDecorationFreeRemoveConfirm(id: string): void {
  // 2026/12/10 誤タップ点検: どの家具をしまうのか名前で分かるようにし、安全側を初期選択にする
  const rec = freeDecorations.find(r => r.id === id);
  const itemDef = rec ? DECORATION_ITEM_DEFS.find(d => d.key === rec.itemKey) : undefined;
  openConfirmDialog({
    id: 'decoration-free-remove',
    message: `${itemDef ? itemDef.label : 'この家具'}を かたづけますか？\n（家具は なくならず、持ち物に戻ります）`,
    yesLabel: 'かたづける',
    noLabel: 'やめる',
    initialFocus: 'no',
    keyboardFollowsFocus: true,
    onYes: () => {
      pushDecorationUndoSnapshot();
      removeFreeDecoration(id);
      decorationSessionChanged = true;
      decorationLastSaveOk = typeof saveGame !== 'function' || saveGame(false);
      if (!decorationLastSaveOk && typeof showToast === 'function') showToast('かたづけたけれど、セーブに失敗しました……');
      updateDecorationEditorUI();
    },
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
    disposeDecorationMesh(decorationFreeMeshes[id]); // 作り直すため旧プロップを解放する
    if (typeof (window as any).unregisterIslandDynamicObstacle === 'function') unregisterDecorationWalkCollision(`deco-free:${id}`);
  });
  decorationFreeMeshes = {};
  freeDecorationSeq = 0;
  freeDecorations.forEach(rec => {
    const seqMatch = /^free-(\d+)$/.exec(rec.id);
    if (seqMatch) freeDecorationSeq = Math.max(freeDecorationSeq, Number(seqMatch[1]));
    const itemDef = DECORATION_ITEM_DEFS.find(d => d.key === rec.itemKey);
    if (!itemDef || !Number.isFinite(rec.x) || !Number.isFinite(rec.z)) return;
    const mesh = buildDecorationMesh(itemDef, `free:${rec.id}`);
    mesh.position.set(rec.x, 0, rec.z);
    mesh.rotation.y = (typeof rec.rotation === 'number' && Number.isFinite(rec.rotation))
      ? rec.rotation
      : Math.atan2(-rec.x, -rec.z);
    islandScene.add(mesh);
    decorationFreeMeshes[rec.id] = mesh;
    if (typeof (window as any).registerIslandDynamicObstacle === 'function') {
      registerDecorationWalkCollision(`deco-free:${rec.id}`, rec.itemKey, rec.x, rec.z, mesh.rotation.y);
    }
  });
}

/* ---------------------------------------------------------
   デコモード中の影マップ更新制御 (2026/12/05 追加)
   デコモード中はプレイヤーは止まっているが、住民・船・発見物などの待機は
   進むため、影を落とす物は飾りの変更以外でも少しずつ動く。
   それ以外の時間は島の影マップを使い回し、毎フレームの再描画
   (島全体で約140ドローコール) を省く。変化は次の方法で拾う:
     ・回転プレビュー中は通常更新に戻す (影も一緒に回るように)
     ・飾りの作り直し (rebuildIslandDecorationsFromState) で1回描き直す
     ・デコモード中に入力 (タップ/クリック/キー) があったフレームで
       1回描き直す。飾りの変更はすべて入力から始まるため取りこぼさない
     ・保険として250msに1回描き直す (住民の待機・成長アニメなど入力を伴わない変化用。
       フレーム数管理だと120フレーム=約2秒影だけ遅れて跳んで見えていた)
   デコモードを抜けたら通常更新に戻す。影の形・濃さ・範囲は変えない。
--------------------------------------------------------- */
let decoShadowFrozen = false;
let decoShadowLastUpdateAt = 0;
const DECO_SHADOW_SAFETY_INTERVAL_MS = 250;
let decoShadowInputDirty = false;
let decoShadowInputListenerBound = false;
function markDecorationShadowDirty(): void { decoShadowInputDirty = true; }
function setDecorationShadowFrozen(frozen: boolean): void {
  if (frozen === decoShadowFrozen) return;
  if (typeof islandRenderer === 'undefined' || !islandRenderer) return;
  if (frozen) {
    islandRenderer.shadowMap.autoUpdate = false;
    islandRenderer.shadowMap.needsUpdate = true;
    decoShadowLastUpdateAt = performance.now();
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
  const now = performance.now();
  if (decoShadowInputDirty) {
    decoShadowInputDirty = false;
    if (typeof islandRenderer !== 'undefined' && islandRenderer) islandRenderer.shadowMap.needsUpdate = true;
    decoShadowLastUpdateAt = now;
    return;
  }
  // 経過時間で管理する(フレームレートで間隔が変わらない)。住民等が動く間も
  // 影の遅れは最大250msに収まり、毎フレーム再描画よりは十分軽い。
  if (now - decoShadowLastUpdateAt >= DECO_SHADOW_SAFETY_INTERVAL_MS) {
    if (typeof islandRenderer !== 'undefined' && islandRenderer) islandRenderer.shadowMap.needsUpdate = true;
    decoShadowLastUpdateAt = now;
  }
}

/** 毎フレーム呼ばれる接近判定。island-stage.tsのメインループから呼ばれる */
function updateDecorationProximity(dt?: number): void {
  updateDecorationShadowState();
  if (decorationModeActive) {
    const delta = typeof dt === 'number' ? dt : 0.016;
    updateDecorationEditorCamera(delta);
    (window as any).setIslandTalkHintVisible?.(decorationTalkHintEl, false);
    decorationEditorPulseTime += delta;
    const pulse = 1 + Math.sin(decorationEditorPulseTime * 4) * 0.06;
    // 出現・消滅包絡をdtで進める(縦持ち・メニューで更新が止まる間は進まない)
    if (decorationSelectionRing?.visible && decorationSelectionRingEnv !== decorationSelectionRingEnvTarget) {
      const envStep = Math.max(0, delta) / DECORATION_ENV_SECONDS;
      decorationSelectionRingEnv += Math.max(-envStep,
        Math.min(envStep, decorationSelectionRingEnvTarget - decorationSelectionRingEnv));
      applyDecorationSelectionRingEnv();
      if (decorationSelectionRingEnv <= 0 && decorationSelectionRingEnvTarget === 0) {
        decorationSelectionRing.visible = false;
        decorationSelectionRingKey = '';
      }
    }
    if (decorationPlacementActive && decorationPlacementEnv < 1) {
      decorationPlacementEnv = Math.min(1, decorationPlacementEnv + Math.max(0, delta) / DECORATION_ENV_SECONDS);
      applyDecorationPlacementEnv();
    }
    Object.values(decorationSlotMarkers).forEach(marker => marker.scale.setScalar(pulse));
    if (decorationSelectionRing?.visible) {
      const info = getDecorationSelectionInfo();
      if (info && decorationSelectionRingEnvTarget === 1) decorationSelectionRingBaseScale = info.radius + 0.28;
      // 消える途中(info無し)も最後の大きさでパルスを続け、縮み跳びを防ぐ
      decorationSelectionRing.scale.setScalar(decorationSelectionRingBaseScale * pulse);
    }
    if (decorationPlacementFootprint) {
      decorationPlacementFootprint.scale.setScalar(Math.max(0.55, decorationPlacementRadius + 0.28) * pulse);
    }
    if (decorationPlacementActive) {
      const step = DECORATION_ROTATE_SPEED * delta;
      let rotated = false;
      if (keys['a'] || keys['arrowleft']) { decorationPlacementRotation -= step; rotated = true; }
      if (keys['d'] || keys['arrowright']) { decorationPlacementRotation += step; rotated = true; }
      if (rotated) {
        decorationPreviewRotation = decorationPlacementRotation;
        if (decorationPlacementGhost) decorationPlacementGhost.rotation.y = decorationPlacementRotation;
      }
      const interactDown = !!(keys['z'] || keys['enter'] || keys[' ']);
      if (interactDown && !decorationInteractKeyWasDown && decorationPlacementValid) confirmDecorationPlacement();
      else if (keys['escape']) cancelDecorationPlacement(false);
      decorationInteractKeyWasDown = interactDown;
      return;
    }
    decorationInteractKeyWasDown = false;
    return;
  }
  // デコレモードでないときは、近づいて操作する旧フローは使わない(デコレモード側に一本化)。
  // 旧フローはこの return の下に残っていて永遠に実行されない死にコードだったため、
  // 2026/12/04 判断バッチで削除した。設置・撤去はデコレモードの操作で行う。
  (window as any).setIslandTalkHintVisible?.(decorationTalkHintEl, false);
  decorationInteractKeyWasDown = false;
  return;
}
window.updateDecorationProximity = updateDecorationProximity;

/* ---------------------------------------------------------
   黄金の図鑑台 (2026/12/08 追加・全図鑑達成報酬)
   飾った図鑑台に近づいて調べると、達成日の表示とBGMジュークボックスが開く。
   判定はタケオ(updateTakeoProximity)と同じ「距離+決定キーのエッジ検出」。
--------------------------------------------------------- */
const dexstandTalkHintEl = document.getElementById('dexstand-talk-hint');
if (dexstandTalkHintEl && typeof interactKeyLabel === 'function') dexstandTalkHintEl.textContent = `${interactKeyLabel()} で しらべる`;
let dexstandInteractKeyWasDown = false;
let dexstandModalOpen = false;
let dexstandBgmBeforeOpen: string | null = null;
let dexstandPlayingPath: string | null = null;
// 2026/12/26追加(周DJ): セーブ置き換えの世代。初調べ会話の終了処理が
// 置き換え後の冒険で図鑑台を開かないための印(畳み入口で進める)。
let dexstandSaveEpoch = 0;

/** 飾ってある黄金の図鑑台の位置一覧(固定スポット+じゆう配置) */
function getPlacedDexStandPositions(): { x: number; z: number }[] {
  const positions: { x: number; z: number }[] = [];
  DECORATION_SLOTS.forEach(slot => {
    if (placedDecorations[slot.id] === 'dexstand') positions.push({ x: slot.x, z: slot.z });
  });
  freeDecorations.forEach(rec => {
    if (rec.itemKey === 'dexstand') positions.push({ x: rec.x, z: rec.z });
  });
  return positions;
}

function updateDexStandProximity(): void {
  const keyDown = !!(typeof keys !== 'undefined' && (keys['z'] || keys['enter'] || keys[' ']));
  const justPressed = keyDown && !dexstandInteractKeyWasDown;
  dexstandInteractKeyWasDown = keyDown;
  if (dexstandModalOpen || decorationModeActive) {
    (window as any).setIslandTalkHintVisible?.(dexstandTalkHintEl, false);
    return;
  }
  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) {
    (window as any).setIslandTalkHintVisible?.(dexstandTalkHintEl, false);
    return;
  }
  const positions = getPlacedDexStandPositions();
  if (!positions.length || typeof islandPlayer === 'undefined' || !islandPlayer) {
    (window as any).setIslandTalkHintVisible?.(dexstandTalkHintEl, false);
    return;
  }
  const near = positions.some(p => Math.hypot(islandPlayer.position.x - p.x, islandPlayer.position.z - p.z) <= 1.9);
  (window as any).setIslandTalkHintVisible?.(dexstandTalkHintEl, near && !shouldHideIslandTalkHints());
  if (!near || !justPressed) return;
  if (typeof isAnyIslandConfirmOpen === 'function' && isAnyIslandConfirmOpen()) return;
  // 2026/12/10 変更(ユーザーの実機指摘): 図鑑台初調べの返事3択は外し、一言のあとすぐ開く
  const flags: any = (typeof window.storyFlags !== 'undefined') ? window.storyFlags
    : ((typeof storyFlags !== 'undefined') ? storyFlags : {});
  if (!flags.dexstandFirstExamineChoice && typeof showDialogue === 'function') {
    flags.dexstandFirstExamineChoice = true;
    if (typeof saveGame === 'function') saveGame(false);
    // 2026/12/26修正(周DJ): 会話の途中でセーブが置き換わったら、
    // 終了処理で置き換え後の冒険(図鑑台を持っていない場合を含む)に
    // ジュークボックスを開かない。
    const epochAtExamine = dexstandSaveEpoch;
    showDialogue([
      { name: '黄金の図鑑台', text: '黄金の図鑑台が、静かに光っている。' },

    ], () => { if (dexstandSaveEpoch === epochAtExamine) openDexStandModal(); });
    return;
  }
  openDexStandModal();
}
window.updateDexStandProximity = updateDexStandProximity;

/** ジュークボックスの曲一覧。同じ音源はラベルをまとめる */
function buildDexStandTrackList(): { label: string; path: string; loop: boolean }[] {
  if (typeof BGM_PATHS === 'undefined') return [];
  const byPath = new Map<string, { labels: string[]; path: string; loop: boolean }>();
  const add = (label: string, path: string | undefined, loop: boolean = true) => {
    if (!path) return;
    const existing = byPath.get(path);
    if (existing) { existing.labels.push(label); return; }
    byPath.set(path, { labels: [label], path, loop });
  };
  add('タイトル', BGM_PATHS.title);
  add('エンディング', BGM_PATHS.ending);
  add('村', BGM_PATHS.village);
  add('島', BGM_PATHS.island);
  add('船の旅・ひだまり海', typeof getSailBgm === 'function' ? getSailBgm(1) : BGM_PATHS.sailArea1);
  add('船の旅・うみかぜ海', typeof getSailBgm === 'function' ? getSailBgm(2) : BGM_PATHS.sailArea2);
  add('船の旅・あらなみ海', typeof getSailBgm === 'function' ? getSailBgm(3) : BGM_PATHS.sailArea3);
  add('船の旅・しんかい海', typeof getSailBgm === 'function' ? getSailBgm(4) : BGM_PATHS.sailArea4);
  add('どうぐや', BGM_PATHS.shop);
  add('ずかん・パーティ', BGM_PATHS.box);
  // 2026/12/09 夜間点検で修正: 探索曲はメイン17ステージだけ、ボス曲は3キー固定で
  // 集めていたため、現行34曲中9曲(boss6・dragon_stage・boss14・boss15・
  // stage_generic1・boss103・boss104・stage105・boss105)が載っていなかった。
  // ステージ1〜17とイベント101〜105について、探索曲とボス曲の両方を
  // getStageBgm / getBossBgm で集める(重複はパス単位のマージが吸収する)。
  if (typeof getStageBgm === 'function' && typeof getBossBgm === 'function') {
    const mainNos = (typeof STAGES !== 'undefined' && Array.isArray(STAGES))
      ? STAGES.filter((s: any) => s.no >= 1 && s.no <= 17).map((s: any) => s.no)
      : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
    mainNos.forEach((no: number) => {
      add(`ステージ${no}`, getStageBgm(no));
      add(`ステージ${no}ボス`, getBossBgm(no));
    });
    const eventNos = (typeof EVENT_STAGE_NUMBERS !== 'undefined' && Array.isArray(EVENT_STAGE_NUMBERS))
      ? EVENT_STAGE_NUMBERS.filter((no: number) => no !== 106) : [101, 102, 103, 104, 105]; // 106は戦闘なしの調査イベントで専用曲を持たない
    eventNos.forEach((no: number) => {
      add(`イベント${no}`, getStageBgm(no));
      add(`イベント${no}ボス`, getBossBgm(no));
    });
  }
  add('通常戦闘', BGM_PATHS.battle);
  // 2026/12/16 追加(BGM8曲): ステージ別道中戦闘と場面専用曲もジュークボックスへ
  add('ステージ1道中戦闘', BGM_PATHS.battleStage1);
  add('ステージ13〜15道中戦闘', BGM_PATHS.battleLate);
  add('ピエロ戦闘', BGM_PATHS.clown);
  add('対戦・アリーナ・トレーナー戦', BGM_PATHS.fight);
  add('強敵戦', BGM_PATHS.strongEnemy);
  add('最終決戦', BGM_PATHS.finalBattle);
  add('おこげ龍', BGM_PATHS.dragonDark); // 2026/12/17: 赤いゲートの先〜戦闘のどす黒い曲
  add('クリアのファンファーレ', BGM_PATHS.stageClear, false);
  return Array.from(byPath.values()).map(t => ({ label: t.labels.join('・'), path: t.path, loop: t.loop }));
}

function renderDexStandTracks(justChangedPath?: string | null): void { // loop53島: 選んだ/止めた曲だけ印を付ける
  const listEl = document.getElementById('dexstand-track-list');
  if (!listEl) return;
  // loop53島: 曲を選ぶたび一覧を作り直すため、下の方の曲を選ぶと
  // スクロールが先頭へ戻っていた。描き直す前に控えて戻す(店一覧と同じ作法)
  const prevScrollTop = listEl.scrollTop;
  listEl.innerHTML = buildDexStandTrackList().map((track, idx) =>
    `<button class="dexstand-track-btn${dexstandPlayingPath === track.path ? ' is-playing' : ''}${justChangedPath === track.path ? ' just-changed' : ''}" type="button" data-dexstand-track="${idx}">${dexstandPlayingPath === track.path ? '♪ ' : ''}${track.label}</button>`
  ).join('');
  listEl.scrollTop = prevScrollTop;
  listEl.querySelectorAll<HTMLElement>('[data-dexstand-track]').forEach(btn => {
    btn.addEventListener('click', () => {
      const track = buildDexStandTrackList()[Number(btn.dataset.dexstandTrack)];
      if (!track) return;
      dexstandPlayingPath = track.path;
      if (typeof playBgm === 'function') playBgm(track.path, track.loop);
      renderDexStandTracks(track.path);
    });
  });
}

function openDexStandModal(): void {
  const modal = document.getElementById('dexstand-modal');
  if (!modal) return;
  dexstandModalOpen = true;
  dexstandBgmBeforeOpen = (typeof getCurrentBgmSrc === 'function') ? getCurrentBgmSrc() : null;
  const infoEl = document.getElementById('dexstand-complete-info');
  if (infoEl) {
    // 2026/12/09 修正: 新種追加後は現在の総数を「ぜんぶ集めた」と言えなくなるため、
    // 種数の数字を出さず達成の記念として表示する(達成日は初回達成日のまま)。
    const dateText = (typeof dexCompletedAt === 'string' && dexCompletedAt) ? `達成日 ${dexCompletedAt}` : '';
    infoEl.textContent = `★ ずかんコンプリート！ 図鑑マスター ★ つかまえられる種を ぜんぶ集めた！ ${dateText}`;
  }
  renderDexStandTracks();
  modal.style.display = 'flex';
}
window.openDexStandModal = openDexStandModal;

function closeDexStandModal(): void {
  const modal = document.getElementById('dexstand-modal');
  if (modal) modal.style.display = 'none';
  dexstandModalOpen = false;
  dexstandPlayingPath = null;
  // 開く前の曲(ふつうは島の曲)へ戻す
  if (typeof playBgm === 'function') {
    playBgm(dexstandBgmBeforeOpen || (typeof BGM_PATHS !== 'undefined' ? BGM_PATHS.island : undefined));
  }
}
document.getElementById('btn-dexstand-close')?.addEventListener('click', closeDexStandModal);
document.getElementById('btn-dexstand-stop')?.addEventListener('click', () => {
  const stoppedPath = dexstandPlayingPath; // loop53島: 止めた曲の行だけ入りを付ける
  dexstandPlayingPath = null;
  if (typeof playBgm === 'function' && typeof BGM_PATHS !== 'undefined') playBgm(BGM_PATHS.island);
  renderDexStandTracks(stoppedPath);
});

/**
 * 2026/12/26修正(周DJ): セーブ置き換えで冒険が置き換わったら、
 * 黄金の図鑑台(ジュークボックス)も畳む。開いたまま置き換えると
 * 置き換え前の達成日表示と選んだ曲が置き換え後の冒険へ残り、
 * 図鑑台を持っていない冒険でも曲を聴き続けられ、閉じたときに
 * 開く前の曲(置き換え前の場面の曲)へ戻していた。
 * 閉じ経路(closeDexStandModal)は開く前の曲へ戻す作りのためここでは
 * 使わず、島の曲へ戻す(図鑑台は島でしか開けない)。
 * 達成条件・報酬・セーブ形式は変えない。
 */
// 周DJ: 図鑑台の畳み入口
function resetDexStandStateForSaveRestore(): void {
  dexstandSaveEpoch++;
  const wasOpen = dexstandModalOpen || !!dexstandPlayingPath;
  const modal = document.getElementById('dexstand-modal');
  if (modal) modal.style.display = 'none';
  dexstandModalOpen = false;
  dexstandPlayingPath = null;
  dexstandBgmBeforeOpen = null;
  dexstandInteractKeyWasDown = false;
  const infoEl = document.getElementById('dexstand-complete-info');
  if (infoEl) infoEl.textContent = '';
  if (wasOpen && typeof playBgm === 'function' && typeof BGM_PATHS !== 'undefined') {
    playBgm(BGM_PATHS.island);
  }
}
window.resetDexStandStateForSaveRestore = resetDexStandStateForSaveRestore;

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
