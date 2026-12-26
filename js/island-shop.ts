/* ---------------------------------------------------------
   装備インベントリ
--------------------------------------------------------- */
// 桜餅の待機・リアクション状態。ファイル先頭で初期化する。店シーン構築で例外が出ても、会話側から表情入口を呼ばれたときに初期化前参照(TDZ)にならないようにするため
let sweetPotatoIdleTime = 0;
let sweetPotatoBlinkTimer = 3.0;
let sweetPotatoBlinkRemaining = 0;
type SweetPotatoReactionType = 'none' | 'happy' | 'sad' | 'talk'
  | 'shy' | 'troubled' | 'surprised' | 'angry';
let sweetPotatoReactionType: SweetPotatoReactionType = 'none';
let sweetPotatoReactionTimer = 0;
let sweetPotatoReactionDuration = 0.5;
// リアクションの入り・抜け・途中切替・取消しで姿勢が跳ばないよう、
// 切替時点の表示姿勢を控えてこの時間で新しい姿勢/待機へ寄せる
const SWEET_POTATO_POSE_BLEND_SECONDS = 0.18;
let sweetPotatoPoseBlend: { from: any; elapsed: number } | null = null;

// 表情ごとの保持時間(秒)。終わったら通常へ戻る
const SWEET_POTATO_REACTION_SECONDS: Record<string, number> = {
  happy: 0.8, sad: 1.6, talk: 0.5,
  shy: 1.8, troubled: 1.8, surprised: 0.9, angry: 1.4,
};


/** プレイヤーの所持装備リスト */
const playerEquipInventory: EquipItemLike[] = [];

// 装備の形容詞マッピング
const EQUIP_PREFIXES: Record<Rarity, string[]> = {
  1: ['ボロい', 'ふつうの', 'みならいの'],
  2: ['がんじょうな', 'てつの', 'ブロンズ'],
  3: ['かがやく', 'ぎんの', 'シルバー'],
  4: ['まほうの', 'きんの', 'ゴールド'],
  5: ['でんせつの', 'しんぴの', 'プラチナ'],
};

/**
 * 指定レア度の装備アイテムをランダムに1つ生成して返す(所持リストへの追加は呼び出し側で行う)
 * @param {number} rarity - 1〜5
 * @returns {object} 装備アイテム
 */
function createEquipItem(rarity: Rarity, specialEffect?: string, partOverride?: EquipPartKey) {
  // 2026/12/17 追加(学びの回廊): 部位を指定して生成できるようにした
  // (星5は頭・服・足のどれか1品。指定が無ければ従来どおりランダム)。
  const part = (partOverride && EQUIP_PARTS.includes(partOverride))
    ? partOverride
    : EQUIP_PARTS[Math.floor(Math.random() * EQUIP_PARTS.length)]!;
  const prefixes = EQUIP_PREFIXES[rarity];
  const prefix = prefixes[Math.floor(Math.random() * prefixes.length)]!;
  const partName = getEquipPartDisplayName(part, rarity) || EQUIP_PART_NAMES[part];
  const equipName = `${prefix}${partName}`;
  const bonus = getEquipStat(part, rarity); // 部位ごとの得意な能力(config.ts)

  return {
    id: performance.now() + Math.random(),
    name: equipName,
    part: part,
    rarity: rarity,
    hpBonus: bonus.hp,
    atkBonus: bonus.atk,
    specialEffect,
    equippedTo: null, // 誰にも装備されていない
  };
}

/**
 * 2026/12/06 追加(宝箱見直し Phase 3): ボス報酬箱の固定ドロップ表 (maze-generate.ts の
 * BOSS_FIXED_DROP_TABLE) から、名前・部位・レア度を指定して装備を1つ生成する。
 * 補正値は getEquipStat の部位スケールにそろえる (固定表の数値がスケールを外れないように)。
 * 所持リストへの追加は呼び出し側で行う。
 * 2026/12/06 拡張(Phase 4): 試練のボス報酬箱から特技変更装備を出すため、
 * spec.skillChangeKey をそのままアイテムに載せられるようにした。
 */
function createFixedEquipItem(spec: { name: string; part: EquipPartKey; rarity: Rarity; specialEffect?: string; skillChangeKey?: string; effectEquipKey?: string }) {
  // 2026/12/06 追加(装備拡充): ボス再戦の星5表 (BOSS_STAR5_DROP_TABLE) の
  // 効果つき装備は、定義表から生成する (ステータス補正は statRarity で引く)。
  if (spec.effectEquipKey) {
    const effectItem = createEffectEquipItem(spec.effectEquipKey);
    if (effectItem) return effectItem;
  }
  const bonus = getEquipStat(spec.part, spec.rarity);
  return {
    id: performance.now() + Math.random(),
    name: spec.name,
    part: spec.part,
    rarity: spec.rarity,
    hpBonus: bonus.hp,
    atkBonus: bonus.atk,
    specialEffect: spec.specialEffect,
    skillChangeKey: spec.skillChangeKey,
    equippedTo: null,
  };
}
window.createFixedEquipItem = createFixedEquipItem;

/**
 * 2026/12/06 追加(装備拡充): 効果つき装備を1つ生成する。
 * 定義 (config.ts の EFFECT_EQUIP_DEFS) から名前・部位・レア度を引き、
 * ステータス補正は効果の価値ぶんを差し引いた statRarity の部位スケールから出す。
 * アイテムは effectEquipKey と specialEffect (効果ID・表示用) を持つ。
 * 所持リストへの追加は呼び出し側で行う。定義が無ければ null。
 */
function createEffectEquipItem(key: string) {
  const def = (typeof getEffectEquipDef === 'function') ? getEffectEquipDef(key) : null;
  if (!def) return null;
  const bonus = getEquipStat(def.part, def.statRarity);
  return {
    id: performance.now() + Math.random(),
    name: def.name,
    part: def.part,
    rarity: def.rarity,
    hpBonus: bonus.hp,
    atkBonus: bonus.atk,
    specialEffect: def.effectId,
    effectEquipKey: def.key,
    equippedTo: null,
  };
}
window.createEffectEquipItem = createEffectEquipItem;

/**
 * 2026/12/06 追加(宝箱見直し Phase 4): 特技変更装備を1つ生成する。
 * 定義 (config.ts の SKILL_CHANGE_EQUIP_DEFS) から名前・部位・レア度を引き、
 * 補正値は固定ドロップと同じく getEquipStat の部位スケールから出す。
 * アイテムは skillChangeKey だけを持ち、技の実体は定義表を参照する。
 * 所持リストへの追加は呼び出し側で行う。定義が無ければ null。
 */
function createSkillChangeEquipItem(key: string) {
  const def = (typeof getSkillChangeEquipDef === 'function') ? getSkillChangeEquipDef(key) : null;
  if (!def) return null;
  const bonus = getEquipStat(def.part, def.rarity);
  return {
    id: performance.now() + Math.random(),
    name: def.name,
    part: def.part,
    rarity: def.rarity,
    hpBonus: bonus.hp,
    atkBonus: bonus.atk,
    specialEffect: undefined,
    skillChangeKey: def.key,
    equippedTo: null,
  };
}
window.createSkillChangeEquipItem = createSkillChangeEquipItem;

/* 2026/07/31 追加: 「ガチャ」「パーティ」をまとめたプルダウンメニューの開閉 */
(() => {
  const toggleBtn = document.getElementById('btn-island-menu-toggle')!;
  const panel     = document.getElementById('island-menu-dropdown-panel')!;
  if (!toggleBtn || !panel) return;

  function closeMenu() {
    panel.classList.remove('open');
    toggleBtn.classList.remove('open');
    // 2026/12/26修正(周CB): 閉じたパネル内の入口ボタンへ焦点が残ると、
    // 島で決定キー(Enter/Space)を押したときに隠れた入口が再押しされた。
    // 特に「島をデコる」はモーダルを開かないため、デコ中に配置確定の
    // Enterでデコ自体が終わっていた。パネル内の焦点だけ外す
    // (開いた画面の中へ移した焦点や、トグルの焦点は触らない)。
    const active = document.activeElement as HTMLElement | null;
    if (active && panel.contains(active) && typeof active.blur === 'function') active.blur();
  }
  function toggleMenu() {
    const willOpen = !panel.classList.contains('open');
    // 2026/12/08 追加(重なり不具合): 会話中は島メニューを開けない。
    // 会話ボックスはモーダルより手前(--z-confirm)にあるため、開いた先の
    // 入口ボタンが会話に隠れて押せなくなる。閉じる操作は常に許可する。
    if (willOpen && typeof (window as any).isDialogueOpenNow === 'function' && (window as any).isDialogueOpenNow()) return;
    panel.classList.toggle('open', willOpen);
    toggleBtn.classList.toggle('open', willOpen);
  }

  toggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleMenu();
  });
  // メニュー内のボタンを押したら(ガチャ/パーティが開くので)閉じておく
  panel.addEventListener('click', () => closeMenu());
  // メニュー外をタップ/クリックしたら閉じる
  document.addEventListener('click', (e) => {
    if (!panel.classList.contains('open')) return;
    if (e.target === toggleBtn || panel.contains(e.target as Node)) return;
    closeMenu();
  });
  // 2026/12/25修正(周AA): キーボードで開いたメニューをEscapeで閉じられず、
  // フォーカスがパネル内に残ったままだった。確認・会話が手前にある間は
  // そちらのEscapeに任せ、メニューだけが開いているとき閉じてトグルへ戻す。
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !panel.classList.contains('open')) return;
    if ((window as any).confirmDialogOpen || (window as any).dialogueOpen) return;
    if (typeof (window as any).isAnyOverlayVisible === 'function'
      && (window as any).isAnyOverlayVisible()) return;
    const islandOverlay = document.getElementById('island-overlay');
    if (!islandOverlay || islandOverlay.style.display === 'none') return;
    e.preventDefault();
    e.stopPropagation();
    closeMenu();
    toggleBtn.focus();
  }, true);
})();

/* 2026/12/06 変更(ガチャ削除): ガチャはすべて廃止した(kani決定)。
 * 栄養の余韻つき星4装備はダイヤショップの直接購入(部位を選んで買う)に置き換え、
 * レアなモンスターは弁当につめる・食材合成で手に入れる形に戻した。 */

/* ---------------------------------------------------------
   アイテムショップ (どうぐや) — 2026/07/25 追加
   ステージ2クリアで解放。歩いて近づくと自動で入店する。
   (2026/07/27 変更: モーダルポップアップから専用の画面遷移に変更。
    新キャラ「桜餅」が売り子として立つ)
--------------------------------------------------------- */
const ITEM_SHOP_POS  = { x: 6.5, z: -2.6 };
const POTION_PRICE   = 15;
// 2026/12/20 追加(採点対応・借金悪循環の解消): 非常食300/出発と全滅没収で所持金が
// マイナスになると、15コインのきずぐすりすら買えず「薬なしでボス→全滅→非常食で
// 借金増」が繰り返された(通しプレイで最大-908)。きずぐすりだけ上限つきツケで
// 買えるようにする。上限は2つ: 所持6こまで(simの「対処あり」が薬6この水準)と、
// 購入後の所持金が-1200(非常食4回分。観測最大-908から6こ買っても-998で収まる)を
// 下回らないこと。対象は最安のきずぐすり単品だけで、上位薬・蘇生・他商品・
// 村の5こセットは対象外。消耗品は売却できない(売るのは装備だけ)ため転売益はない。
const POTION_CREDIT_HOLD_CAP = 6;
const POTION_CREDIT_DEBT_FLOOR = -1200;
/** ツケで買えるきずぐすりの残り個数(所持上限と借金下限の両方で制限する) */
function potionCreditRoom(current: number, price: number = POTION_PRICE): number {
  const byHold = Math.max(0, POTION_CREDIT_HOLD_CAP - current);
  // 市場の屋台の値引き時など実売価が違う店では、その価格で借金下限を判定する
  const byDebt = Math.max(0, Math.floor((coins - POTION_CREDIT_DEBT_FLOOR) / Math.max(1, price)));
  return Math.min(byHold, byDebt);
}
(window as any).potionCreditRoom = potionCreditRoom;
(window as any).POTION_CREDIT_HOLD_CAP = POTION_CREDIT_HOLD_CAP;
(window as any).POTION_CREDIT_DEBT_FLOOR = POTION_CREDIT_DEBT_FLOOR;
const REVIVE_PRICE   = 40; // ふっかつのくすり(2026/07/28 追加: 戦闘中に仲間が倒れても復活できる手段が無いという要望から)
const MP_POTION_PRICE = 20; // MPのくすり(2026/08/14 追加: 「みんなMP回復もほしい」との要望から)
const DECORATION_ITEM_PRICE = 30; // 2026/09/01 追加: かざりもの単品売り(同じ種類を複数箇所に置けるようにする再入手手段)
/** 料理の素材の品ぞろえ (2026/12/06 追加・畑削除): 畑で育てていた素材はどうぐやで買えるようにした。
 * 購入で素材ストック(island-compost.ts)が増える。やさいは初入手でやさいスープのレシピが解放される。 */
interface MaterialShopItem { kind: 'berries' | 'nuts' | 'vegetable' | 'herb' | 'melon'; name: string; price: number; desc: string; }
const MATERIAL_SHOP_ITEMS: MaterialShopItem[] = [
  { kind: 'berries', name: '野いちご', price: 20, desc: '仲間にあげると最大HPがのびて、期限も延びるよ' },
  { kind: 'nuts', name: '木の実', price: 20, desc: '仲間にあげるとこうげきがのびて、期限も延びるよ。料理の材料にも' },
  { kind: 'vegetable', name: 'やさい', price: 30, desc: '組み合わせ料理の材料になるよ' },
  { kind: 'herb', name: 'ハーブ', price: 30, desc: '組み合わせ料理の材料になるよ' },
  { kind: 'melon', name: '星くずメロン', price: 150, desc: '組み合わせ料理の材料。こうげきりょくが大きく上がるよ' },
];
(window as any).MATERIAL_SHOP_ITEMS = MATERIAL_SHOP_ITEMS;
let itemShopCooldownUntil = 0;
let shopPromptAnswered  = false; // 一度「いいえ」を選んだら、離れるまで再度たずねない
const itemShopListEl = document.getElementById('item-shop-list')!;

function renderPurchaseButton(id: string, price: number, label: string, currency: 'coins' | 'diamonds' = 'coins', extraClass = '', capNote = ''): string {
  // 2026/12/24修正(周Q): 所持上限で買えないときは残高が足りていても押せなくし、
  // 理由(上限まであと何こか)をボタンに出す。価格・残高判定は従来どおり。
  if (capNote) {
    return `<button class="btn shop-buy-btn ${extraClass} shop-buy-btn-unaffordable" id="${id}" disabled>${capNote}</button>`;
  }
  const balance = currency === 'diamonds' ? diamonds : coins;
  const affordable = balance >= price;
  const unit = currency === 'diamonds' ? 'ダイヤ' : 'コイン';
  // 2026/12/09 変更(実機指摘): ダイヤは「あと何こ足りないか」まで出す。買えるかどうかが
  // 所持ダイヤの大きな表示と合わせて一目で分かるようにする。
  const shortfallNote = affordable ? '' : (currency === 'diamonds' ? `（あと${price - balance}こ不足）` : `（あと${price - balance}${unit}不足）`);
  return `<button class="btn shop-buy-btn ${extraClass}${affordable ? ' shop-buy-btn-affordable' : ' shop-buy-btn-unaffordable'}" id="${id}"${affordable ? '' : ' disabled'}>${label}${shortfallNote}</button>`;
}

/* --- 3つの店で共用する3Dシーン (2026/12/03 共用化 cu) ---
   どうぐや・ダイヤショップ・合成屋は同じ構造(円筒の床・後壁・半球光+指向性光+NPC1体)で、
   animate() (main.ts) の if/else で同時に開くことはない。レンダラー・canvas・
   シーン・カメラを1つにまとめ、開く店ごとに canvas の付け替え先・色・NPC・カメラを
   切り替える(方法a: 共用 canvas の付け替え + 方法b: 1つの店シーンで NPC と色を差し替え)。
   店を開くたびにレンダラーを作り直す方法も考えたが、開くたびにシェーダーの再コンパイルが
   走って重くなるうえ、コンテキストの作り直しも増えるため、常駐1個の共用レンダラー+
   テーマ切り替えを選んだ。3つあった WebGL コンテキストが1つになる。
   色・光・カメラの値は、共用化前の3つの店の値をそのままテーマ表に移した(見た目は変えない)。
   2026/12/04 変更: 「作るのは1回だけ・使い回す」はそのままに、作るタイミングを
   読み込み直後から「どれかの店を初めて開くとき」へ遅らせた(遅延生成)。
   読み込み直後に生きているコンテキストを減らして、白い画面(コンテキスト
   ロスト)を予防するため。閉じても破棄はしないので、再入店でシェーダーの
   再コンパイルが走ることもない。
--------------------------------------------------------- */
const sharedShopCanvas = document.createElement('canvas');
sharedShopCanvas.className = 'shop-canvas';
const shopScene    = new THREE.Scene();
const shopCamera   = new THREE.PerspectiveCamera(42, 1, 0.1, 30);
let shopRenderer: any = null;
function ensureShopRenderer(): any {
  if (shopRenderer) return shopRenderer;
  shopRenderer = new THREE.WebGLRenderer({ canvas: sharedShopCanvas, antialias: true, alpha: true });
  // 2026/12/03 追加(cu): 生きているコンテキストの台帳へ登録(ロスト時の数表示用)。
  if (typeof (window as any).gameRuntime?.registerWebglContext === 'function') (window as any).gameRuntime.registerWebglContext('店', sharedShopCanvas);
  // main.ts の animate() は window 経由で描くため、作った時点で3つの別名すべてへ公開する
  (window as any).shopRenderer = shopRenderer;
  (window as any).diamondShopRenderer = shopRenderer;
  (window as any).fusionShopRenderer = shopRenderer;
  diamondShopRenderer = shopRenderer;
  return shopRenderer;
}
(window as any).ensureShopRenderer = ensureShopRenderer;

const shopHemi = new THREE.HemisphereLight(0xfff3d8, 0x8a5a3a, 0.9);
shopScene.add(shopHemi);
const shopSun = new THREE.DirectionalLight(0xfff0c8, 0.55);
shopSun.position.set(3, 6, 4);
shopScene.add(shopSun);

// 床・奥の壁・カウンター(色はテーマ切り替えで変えるのでマテリアルを保持する)
const shopFloorMat = new THREE.MeshStandardMaterial({ color: 0xd8b478, roughness: 1 });
const shopFloor = new THREE.Mesh(
  new THREE.CylinderGeometry(4.2, 4.2, 0.2, 24),
  shopFloorMat
);
shopFloor.position.y = -0.1;
shopScene.add(shopFloor);

const shopBackWallMat = new THREE.MeshStandardMaterial({ color: 0xf0dcae, roughness: 1 });
const shopBackWall = new THREE.Mesh(
  new THREE.BoxGeometry(9, 4, 0.3),
  shopBackWallMat
);
shopBackWall.position.set(0, 1.9, -2.6);
shopScene.add(shopBackWall);

const shopCounterMat = new THREE.MeshStandardMaterial({ color: 0xb98452, roughness: 0.9 });
const shopCounter = new THREE.Mesh(
  new THREE.BoxGeometry(3.4, 0.55, 0.7),
  shopCounterMat
);
shopCounter.position.set(0, 0.275, -1.1);
shopScene.add(shopCounter);

// 棚の飾りは店ごとに形と色が違う(どうぐや=箱、ダイヤ=宝石の八面体、合成屋=食材の球)ので、
// 3組とも作っておき、開いている店の組だけ表示する。
const SHOP_CRATE_SPECS: Record<string, Array<{ x: number; z: number; color: number }>> = {
  item: [{ x: -3.0, z: -2.35, color: 0xe89858 }, { x: 3.0, z: -2.35, color: 0x8ac06a }, { x: -3.4, z: -2.4, color: 0xd85a5a }],
  diamond: [{ x: -3.0, z: -2.35, color: 0x7fe3ff }, { x: 3.0, z: -2.35, color: 0xffb3e6 }, { x: -3.4, z: -2.4, color: 0xb3ffcf }],
  fusion: [{ x: -3.0, z: -2.35, color: 0xff6f6f }, { x: 3.0, z: -2.35, color: 0xffd35a }, { x: -3.4, z: -2.4, color: 0x7fd0ff }],
};
function buildShopCrateGroup(kind: 'item' | 'diamond' | 'fusion'): any {
  const group = new THREE.Group();
  for (const spec of SHOP_CRATE_SPECS[kind]) {
    let mesh: any;
    if (kind === 'item') {
      mesh = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), new THREE.MeshStandardMaterial({ color: spec.color, roughness: 0.9 }));
      mesh.position.set(spec.x, 0.25, spec.z);
    } else if (kind === 'diamond') {
      mesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.28), new THREE.MeshStandardMaterial({ color: spec.color, flatShading: true, emissive: spec.color, emissiveIntensity: 0.25 }));
      // 中心y=半径(0.28)で下端が床(y=0)に接する。0.3だと0.02浮いていた
      mesh.position.set(spec.x, 0.28, spec.z);
    } else {
      mesh = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), new THREE.MeshStandardMaterial({ color: spec.color, flatShading: true }));
      // 中心y=半径(0.24)で下端が床(y=0)に接する。0.3だと0.06浮いていた
      mesh.position.set(spec.x, 0.24, spec.z);
    }
    group.add(mesh);
  }
  return group;
}
const shopCrateGroups: Record<'item' | 'diamond' | 'fusion', any> = {
  item: buildShopCrateGroup('item'),
  diamond: buildShopCrateGroup('diamond'),
  fusion: buildShopCrateGroup('fusion'),
};
Object.values(shopCrateGroups).forEach((group) => shopScene.add(group));

// 売り子NPC3体(カウンターの奥に立つ)。作るのは1回だけにして、開く店の1体だけシーンに置く。
// 2026/12/08 変更(実機指摘): 売り子がメニューパネルに隠れて見えないため、
// カウンター奥の踏み台に乗せて上半身が見える高さにする。
// 待機モーションが position.y を上書きするので、基準の高さはこの定数で足す
const SHOP_NPC_BASE_Y = 0.55;
const sweetPotatoNPC = buildSweetPotatoNPC();
sweetPotatoNPC.scale.set(0.85, 0.85, 0.85);
sweetPotatoNPC.position.set(0, SHOP_NPC_BASE_Y, -1.75);
// 2026/12/20 変更: ダイヤショップ・食材合成屋の店主はどちらもムキムキマン。
// ムキムキマンは背が高いので、踏み台込みで従来の店主と同じくらいの高さに収まる倍率にする。
const diamondShopMukimukiNPC = buildMukimukiManNPC();
diamondShopMukimukiNPC.scale.set(0.7, 0.7, 0.7);
diamondShopMukimukiNPC.position.set(0, SHOP_NPC_BASE_Y, -1.75);
const fusionShopMukimukiNPC = buildMukimukiManNPC();
fusionShopMukimukiNPC.scale.set(0.7, 0.7, 0.7);
fusionShopMukimukiNPC.position.set(0, SHOP_NPC_BASE_Y, -1.75);
const shopStep = new THREE.Mesh(
  new THREE.BoxGeometry(1.5, SHOP_NPC_BASE_Y, 0.9),
  new THREE.MeshStandardMaterial({ color: 0x9a6a3a, roughness: 0.9 })
);
shopStep.position.set(0, SHOP_NPC_BASE_Y / 2, -1.75);
shopScene.add(shopStep);

type ShopThemeKind = 'item' | 'diamond' | 'fusion';
interface ShopTheme {
  wrapId: string;
  hemiSky: number; hemiGround: number; hemiIntensity: number;
  sunColor: number; sunIntensity: number;
  floor: number; wall: number; counter: number;
  cameraPos: [number, number, number]; cameraLookAt: [number, number, number];
}
const SHOP_THEMES: Record<ShopThemeKind, ShopTheme> = {
  // カメラは2026/08/16の修正値(「lookAtは頭球の中心ではなく実際の顔パーツの中心を狙う」+
  // 「カメラを少し引いてモデル自体を一回り小さく映す」)を店ごとにそのまま移した。
  item: { wrapId: 'shop-canvas-wrap', hemiSky: 0xfff3d8, hemiGround: 0x8a5a3a, hemiIntensity: 0.9, sunColor: 0xfff0c8, sunIntensity: 0.55, floor: 0xd8b478, wall: 0xf0dcae, counter: 0xb98452, cameraPos: [0, 1.55, 3.6], cameraLookAt: [0, 1.05, -1.55] },
  // カメラはメニューパネルに店主が覆いかぶさらないよう引いて高くした値をそのまま使う。
  diamond: { wrapId: 'diamond-shop-canvas-wrap', hemiSky: 0xd8e8ff, hemiGround: 0x3a2a6a, hemiIntensity: 0.9, sunColor: 0xd8c8ff, sunIntensity: 0.55, floor: 0x6b53b8, wall: 0xa99be0, counter: 0x4a3a8a, cameraPos: [0, 1.8, 3.8], cameraLookAt: [0, 1.15, -1.55] },
  fusion: { wrapId: 'fusion-shop-canvas-wrap', hemiSky: 0xffe8c8, hemiGround: 0x5a2a18, hemiIntensity: 0.9, sunColor: 0xffd8a8, sunIntensity: 0.6, floor: 0xb87a48, wall: 0xd9a56c, counter: 0x8a5a34, cameraPos: [0, 1.5, 2.9], cameraLookAt: [0, 1.2, -1.55] },
};
const SHOP_THEME_NPCS: Record<ShopThemeKind, any> = {
  item: sweetPotatoNPC,
  diamond: diamondShopMukimukiNPC,
  fusion: fusionShopMukimukiNPC,
};
let currentShopNpc: any = null;

/** 共用 canvas を開いている店の画面へ付け替える。古い canvas が残っていれば取り除く。 */
function placeSharedShopCanvas(wrapId: string): void {
  const wrap = document.getElementById(wrapId);
  if (!wrap) return;
  if (sharedShopCanvas.parentElement !== wrap) {
    wrap.innerHTML = '';
    wrap.appendChild(sharedShopCanvas);
  }
}

/** 店を開くときに呼ぶ。色・光・棚の飾り・NPC・カメラを開く店のものに切り替える。 */
function applyShopTheme(kind: ShopThemeKind): void {
  const theme = SHOP_THEMES[kind];
  if (!theme) return;
  placeSharedShopCanvas(theme.wrapId);
  shopHemi.color.setHex(theme.hemiSky);
  shopHemi.groundColor.setHex(theme.hemiGround);
  shopHemi.intensity = theme.hemiIntensity;
  shopSun.color.setHex(theme.sunColor);
  shopSun.intensity = theme.sunIntensity;
  shopFloorMat.color.setHex(theme.floor);
  shopBackWallMat.color.setHex(theme.wall);
  shopCounterMat.color.setHex(theme.counter);
  (Object.keys(shopCrateGroups) as ShopThemeKind[]).forEach((key) => { shopCrateGroups[key].visible = (key === kind); });
  const npc = SHOP_THEME_NPCS[kind];
  if (currentShopNpc && currentShopNpc !== npc) shopScene.remove(currentShopNpc);
  if (npc && !npc.parent) shopScene.add(npc);
  currentShopNpc = npc;
  shopCamera.position.set(theme.cameraPos[0], theme.cameraPos[1], theme.cameraPos[2]);
  shopCamera.lookAt(theme.cameraLookAt[0], theme.cameraLookAt[1], theme.cameraLookAt[2]);
  resizeSharedShopCanvas();
}
window.applyShopTheme = applyShopTheme;

function resizeSharedShopCanvas(): void {
  const w = sharedShopCanvas.clientWidth || 400;
  const h = sharedShopCanvas.clientHeight || 400;
  // 2026/12/04: 遅延生成のため、最初の入店まではレンダラーが無い。読み込み直後の
  // 初期テーマ適用や画面リサイズでは大きさ合わせだけ飛ばし、カメラの縦横比だけ合わせる。
  if (shopRenderer) shopRenderer.setSize(w, h, false);
  shopCamera.aspect = w / h;
  shopCamera.updateProjectionMatrix();
}
window.resizeSharedShopCanvas = resizeSharedShopCanvas;

// 初期状態はどうぐや。画面は隠れているので大きさは仮(400x400)で、開くときに直す。
applyShopTheme('item');


/** 現在表示されている桜餅の姿勢(位置・スケール・回転・腕・頭・花・巾着)を控える */
function captureSweetPotatoPose(): any {
  try {
    const ud = sweetPotatoNPC.userData;
    const headGroup = ud.sakuramochiParts ? ud.sakuramochiParts.headGroup : null;
    const rot = (node: any) => node ? { x: node.rotation.x, z: node.rotation.z } : null;
    return {
      y: sweetPotatoNPC.position.y,
      scaleX: sweetPotatoNPC.scale.x,
      scaleY: sweetPotatoNPC.scale.y,
      scaleZ: sweetPotatoNPC.scale.z,
      rotZ: sweetPotatoNPC.rotation.z,
      armL: rot(ud.armL), armR: rot(ud.armR),
      head: rot(headGroup),
      flower: rot(ud.flowerGroup),
      pouch: rot(ud.pochette),
    };
  } catch (e) {
    return null; // NPC未生成ならブレンドなしで従来どおり切り替える
  }
}

/** 切替・取消し時点の姿勢から新しい姿勢/待機へ寄せるブレンドを開始する */
function startSweetPotatoPoseBlendFromCurrent(): void {
  const from = captureSweetPotatoPose();
  sweetPotatoPoseBlend = from ? { from, elapsed: 0 } : null;
}

/**
 * 控えた姿勢から、今フレーム書かれた目標姿勢へ180msで寄せる。
 * リアクションの入り・抜けで待機姿勢と混ぜる既存ブレンドとは排他に使う
 * (途中切替時は待機を経由せず、切替前の姿勢から直接新しい姿勢へ移る)。
 */
function applySweetPotatoPoseBlend(dt: number, setHeadTilt: (rx: number, rz: number) => void): void {
  const blendState = sweetPotatoPoseBlend;
  if (!blendState) return;
  // フレーム落ちでdtが跳ねても1フレームでブレンドを完了させない
  // (画面が止まっていた分まで進めると、再開瞬間に姿勢が跳んで見える)
  blendState.elapsed += Math.min(Math.max(0, dt), 0.05);
  const raw = Math.min(1, blendState.elapsed / SWEET_POTATO_POSE_BLEND_SECONDS);
  if (raw >= 1) {
    sweetPotatoPoseBlend = null; // 目標姿勢そのままが最終姿勢
    return;
  }
  const k = raw * raw * (3 - 2 * raw);
  const from = blendState.from;
  const lerp = (a: number, b: number) => a + (b - a) * k;
  const ud = sweetPotatoNPC.userData;
  sweetPotatoNPC.position.y = lerp(from.y, sweetPotatoNPC.position.y);
  sweetPotatoNPC.scale.set(
    lerp(from.scaleX, sweetPotatoNPC.scale.x),
    lerp(from.scaleY, sweetPotatoNPC.scale.y),
    lerp(from.scaleZ, sweetPotatoNPC.scale.z));
  sweetPotatoNPC.rotation.z = lerp(from.rotZ, sweetPotatoNPC.rotation.z);
  const lerpRot = (node: any, fromRot: any, targetX?: number) => {
    if (!node || !fromRot) return;
    node.rotation.x = lerp(fromRot.x, targetX !== undefined ? targetX : node.rotation.x);
    node.rotation.z = lerp(fromRot.z, node.rotation.z);
  };
  lerpRot(ud.armL, from.armL);
  lerpRot(ud.armR, from.armR);
  lerpRot(ud.flowerGroup, from.flower);
  // 巾着のx回転は待機側で書かれないため、基準回転を目標にする
  const pouchBase = sweetPotatoPartBase(ud.pochette);
  lerpRot(ud.pochette, from.pouch, pouchBase ? pouchBase.x : undefined);
  const headGroup = ud.sakuramochiParts ? ud.sakuramochiParts.headGroup : null;
  if (headGroup && from.head) {
    // 奥行き補正つきの入口を通し、目・口・頬・眉が体へ食い込まないようにする
    setHeadTilt(lerp(from.head.x, headGroup.rotation.x), lerp(from.head.z, headGroup.rotation.z));
  }
  if (typeof ud.setGroundShadowLift === 'function') {
    ud.setGroundShadowLift(
      Math.max(0, sweetPotatoNPC.position.y - SHOP_NPC_BASE_Y) / 0.85,
      sweetPotatoNPC.scale.x / 0.85);
  }
}

function isSweetPotatoShopVisible(): boolean {
  return typeof document !== 'undefined'
    && document.getElementById('shop-screen')?.style.display === 'block';
}

/** リアクションを止める。店が見えているときは現在姿勢から待機へブレンドする */
function cancelSweetPotatoReaction(blendToIdle: boolean): void {
  if (blendToIdle && (sweetPotatoReactionTimer > 0 || sweetPotatoPoseBlend)) {
    startSweetPotatoPoseBlendFromCurrent();
  } else if (!blendToIdle) {
    sweetPotatoPoseBlend = null;
  }
  sweetPotatoReactionType = 'none';
  sweetPotatoReactionTimer = 0;
}

/** 桜餅のインタラクティブ・リアクションを発動する */
function triggerSweetPotatoReaction(type: Exclude<SweetPotatoReactionType, 'none'>) {
  // 途中切替・再発動・取消しブレンド中の再発動では、表示中の姿勢を控えて
  // 新しいリアクションへ直接寄せる。待機からの通常開始は既存の入り
  // ブレンド(待機姿勢との混合)に任せ、二重ブレンドにしない
  if (sweetPotatoReactionTimer > 0 || sweetPotatoPoseBlend) {
    startSweetPotatoPoseBlendFromCurrent();
  }
  sweetPotatoReactionType = type;
  sweetPotatoReactionDuration = SWEET_POTATO_REACTION_SECONDS[type] || 0.5;
  sweetPotatoReactionTimer = sweetPotatoReactionDuration;
  if (type === 'happy') {
    if (typeof SFX !== 'undefined' && typeof (SFX as any).sweetPotatoHappy === 'function') {
      (SFX as any).sweetPotatoHappy();
    }
  } else if (type === 'sad') {
    if (typeof SFX !== 'undefined' && typeof (SFX as any).sweetPotatoSad === 'function') {
      (SFX as any).sweetPotatoSad();
    }
  } else if (type === 'talk') {
    if (typeof SFX !== 'undefined' && typeof (SFX as any).sweetPotatoChirp === 'function') {
      (SFX as any).sweetPotatoChirp();
    }
  }
}

/**
 * 台詞・イベント側から表情名で呼べる入口。
 * normal/joy/angry/sad/surprised/shy/troubled を受け取り、
 * 店の桜餅へ一定時間だけ表情と小さな動きを付け、終わったら通常へ戻す。
 */
function setSakuramochiShopExpression(name: string): string {
  const map: Record<string, Exclude<SweetPotatoReactionType, 'none'>> = {
    joy: 'happy', sad: 'sad', shy: 'shy', troubled: 'troubled',
    surprised: 'surprised', angry: 'angry', normal: 'talk',
  };
  const type = map[name];
  if (!type) {
    // 無効な名前でも前の表情を残さない。姿勢は待機へブレンドして戻す
    cancelSweetPotatoReaction(isSweetPotatoShopVisible());
    try {
      const ud = sweetPotatoNPC.userData;
      if (typeof ud.setExpression === 'function') ud.setExpression('normal');
    } catch (e) { /* NPC未生成なら何もしない */ }
    return 'normal';
  }
  if (name === 'normal') {
    // 取消しでも姿勢が跳ばないよう、現在姿勢から待機へブレンドする
    cancelSweetPotatoReaction(isSweetPotatoShopVisible());
    // 店シーン構築前(初期化前)に会話側から呼ばれても落とさない
    try {
      const ud = sweetPotatoNPC.userData;
      if (typeof ud.setExpression === 'function') ud.setExpression('normal');
    } catch (e) { /* NPC未生成なら表情だけ通常扱いにする */ }
    return 'normal';
  }
  // 店画面の外(島・物語の会話)では効果音とリアクションを持ち越さず、表情だけ付ける
  const shopVisible = isSweetPotatoShopVisible();
  if (!shopVisible) {
    // 見えていない間の取消しはブレンドを持ち越さない(次回入店時に古い姿勢から寄せない)
    cancelSweetPotatoReaction(false);
    try {
      const ud = sweetPotatoNPC.userData;
      // 店外でも一定時間後に通常へ戻す(会話が終わっても表情が残らない)
      if (typeof ud.setExpressionFor === 'function') ud.setExpressionFor(name);
      else if (typeof ud.setExpression === 'function') ud.setExpression(name);
    } catch (e) { /* NPC未生成なら何もしない */ }
    return name;
  }
  triggerSweetPotatoReaction(type);
  return name;
}
if (typeof window !== 'undefined') {
  (window as any).setSakuramochiShopExpression = setSakuramochiShopExpression;
  (window as any).triggerSweetPotatoReaction = triggerSweetPotatoReaction;
}

/** 店の桜餅パーツ(巾着・リボン)の基準回転を初回だけ控える */
function sweetPotatoPartBase(node: any): any {
  if (!node) return null;
  if (!node.userData.shopBaseRotation) {
    node.userData.shopBaseRotation = {
      x: node.rotation.x, y: node.rotation.y, z: node.rotation.z,
    };
  }
  return node.userData.shopBaseRotation;
}

/** 桜餅の待機アニメ (もちっと弾む + 双葉が少し遅れて揺れる + 数秒おきのまばたき +
 *  ときどき首をかしげるような傾き + リアクション) */
function updateSweetPotatoIdle(dt: number) {
  sweetPotatoIdleTime += dt;
  const ud = sweetPotatoNPC.userData;
  // 顔だけのグループは汎用モーション対策で公開していないため専用参照から取る
  const headGroup = ud.sakuramochiParts ? ud.sakuramochiParts.headGroup : null;
  // 顔の傾けは奥行き補正つきの入口を通す。直接回すと後ろへ傾けたときに
  // 目・口・頬・眉が体の中へ食い込んで見えなくなる
  const setHeadTilt = (rx: number, rz: number) => {
    if (!headGroup) return;
    if (typeof ud.setSakuramochiHeadTilt === 'function') ud.setSakuramochiHeadTilt(rx, rz);
    else { headGroup.rotation.x = rx; headGroup.rotation.z = rz; }
  };
  // 塩漬けの花の基準回転を保ち、揺れは差分で足す(絶対値で書くと傾きが消える)
  const flowerBase = sweetPotatoPartBase(ud.flowerGroup);

  // 1. まばたきタイマー制御
  if (sweetPotatoBlinkRemaining > 0) {
    sweetPotatoBlinkRemaining -= dt;
    if (sweetPotatoBlinkRemaining <= 0) {
      if (typeof ud.setBlink === 'function') ud.setBlink(false);
    }
  } else {
    sweetPotatoBlinkTimer -= dt;
    if (sweetPotatoBlinkTimer <= 0) {
      if (typeof ud.setBlink === 'function') ud.setBlink(true);
      sweetPotatoBlinkRemaining = 0.13;
      sweetPotatoBlinkTimer = 2.5 + Math.random() * 2.5; // 次のまばたきまで2.5〜5.0秒
    }
  }

  // 大きなフレーム落ちで抜けブレンド(残り180ms)を飛び越えて終了する場合は、
  // 表示中の姿勢を控えて待機へ寄せる(通常の終了は既存の抜けブレンドで連続する)
  if (sweetPotatoReactionTimer > SWEET_POTATO_POSE_BLEND_SECONDS
    && sweetPotatoReactionTimer - dt <= 0) {
    startSweetPotatoPoseBlendFromCurrent();
  }

  // 2. リアクション中の専用モーション
  let reactionPoseDone = false;
  if (sweetPotatoReactionTimer > 0) {
    // 待機の弾み・傾きはリアクションへ持ち込まない
    sweetPotatoNPC.scale.set(0.85, 0.85, 0.85);
    sweetPotatoNPC.rotation.z = 0;
    if (ud.flowerGroup && flowerBase) { ud.flowerGroup.rotation.z = flowerBase.z; ud.flowerGroup.rotation.x = flowerBase.x; }
    // 前のリアクション・待機の首の傾きを持ち越さない
    // (喜び・困り笑いは横の傾きだけ、驚きは首を動かさないため)
    setHeadTilt(0, 0);
    const pouchResetBase = sweetPotatoPartBase(ud.pochette);
    if (ud.pochette && pouchResetBase) {
      ud.pochette.rotation.x = pouchResetBase.x;
      ud.pochette.rotation.z = pouchResetBase.z;
    }
    [ud.armL, ud.armR].forEach((arm: any) => {
      if (arm) {
        arm.rotation.x = 0;
        arm.rotation.z = arm.userData.baseRotationZ ?? arm.rotation.z;
      }
    });
    // 表情差分を使う。まばたきで上書きされないよう、リアクション中は閉じ目を止める
    if (typeof ud.setBlink === 'function') ud.setBlink(false);
    if (typeof ud.setExpression === 'function') {
      ud.setExpression(sweetPotatoReactionType === 'happy' ? 'joy'
        : sweetPotatoReactionType === 'talk' ? 'normal'
        : sweetPotatoReactionType);
    }
    sweetPotatoReactionTimer -= dt;
    if (sweetPotatoReactionType === 'happy') {
      // 喜んでピョンと跳ねる (2回バウンス + にっこり笑顔)
      const phase = (sweetPotatoReactionDuration - sweetPotatoReactionTimer) / sweetPotatoReactionDuration;
      const hop = Math.abs(Math.sin(phase * Math.PI * 4)) * 0.12;
      sweetPotatoNPC.position.y = SHOP_NPC_BASE_Y + hop;
      if (typeof ud.setGroundShadowLift === 'function') ud.setGroundShadowLift(hop / 0.85);
      // 喜びの表情(にっこりアーチ目+開口)で、両腕を上げて跳ねる。
      // 塩漬けの花・巾着は少し遅れて揺れる
      const raise = Math.sin(phase * Math.PI);
      [ud.armL, ud.armR].forEach((arm: any) => {
        if (!arm) return;
        const side = arm.userData.armSide ?? (arm === ud.armL ? -1 : 1);
        arm.rotation.x = -2.2 * raise;
        arm.rotation.z = (arm.userData.baseRotationZ ?? 0) + side * 0.35 * raise;
      });
      if (ud.flowerGroup && flowerBase) ud.flowerGroup.rotation.z = flowerBase.z + Math.sin(phase * Math.PI * 4 - 0.9) * 0.16;
      const pouchBase = sweetPotatoPartBase(ud.pochette);
      if (ud.pochette && pouchBase) {
        ud.pochette.rotation.z = pouchBase.z + Math.sin(phase * Math.PI * 4 - 0.6) * 0.18;
      }
      setHeadTilt(0, Math.sin(phase * Math.PI * 4) * 0.1);
      reactionPoseDone = true;
    } else if (sweetPotatoReactionType === 'sad') {
      // しょんぼりうつむく (首を下げて少し傾げる)
      const phase = (sweetPotatoReactionDuration - sweetPotatoReactionTimer) / sweetPotatoReactionDuration;
      sweetPotatoNPC.position.y = SHOP_NPC_BASE_Y;
      if (typeof ud.setGroundShadowLift === 'function') ud.setGroundShadowLift(0);
      setHeadTilt(0.18 * Math.sin(phase * Math.PI), 0.15 * Math.sin(phase * Math.PI));
      // 悲しみの表情で、腕は力なく垂れ、塩漬けの花も少し沈む
      const droop = Math.sin(phase * Math.PI);
      [ud.armL, ud.armR].forEach((arm: any) => {
        if (!arm) return;
        const side = arm.userData.armSide ?? (arm === ud.armL ? -1 : 1);
        arm.rotation.x = 0.22 * droop;
        arm.rotation.z = (arm.userData.baseRotationZ ?? 0) - side * 0.12 * droop;
      });
      if (ud.flowerGroup && flowerBase) ud.flowerGroup.rotation.x = flowerBase.x + 0.14 * droop;
      // 悲しいときは静かになって巾着を握る (右腕を巾着へ寄せる)
      if (ud.armR) {
        ud.armR.rotation.x = -0.55 * droop;
        ud.armR.rotation.z = (ud.armR.userData.baseRotationZ ?? 0) - 0.3 * droop;
      }
      reactionPoseDone = true;
    } else if (sweetPotatoReactionType === 'talk') {
      // ぴょこっと小さくお辞儀
      const phase = (sweetPotatoReactionDuration - sweetPotatoReactionTimer) / sweetPotatoReactionDuration;
      sweetPotatoNPC.position.y = SHOP_NPC_BASE_Y + Math.sin(phase * Math.PI) * 0.05;
      if (typeof ud.setGroundShadowLift === 'function') ud.setGroundShadowLift(Math.sin(phase * Math.PI) * 0.05 / 0.85);
      setHeadTilt(Math.sin(phase * Math.PI) * 0.12, 0);
      // 会話は片腕を小さく振って迎える(巾着側の右腕は控えめに)
      const wave = Math.sin(phase * Math.PI);
      if (ud.armL) {
        ud.armL.rotation.x = -0.3 * wave;
        ud.armL.rotation.z = (ud.armL.userData.baseRotationZ ?? 0)
          - 0.95 * wave + Math.sin(phase * Math.PI * 4) * 0.18 * wave;
      }
      if (ud.armR) ud.armR.rotation.x = -0.25 * wave;
      if (ud.flowerGroup && flowerBase) ud.flowerGroup.rotation.z = flowerBase.z + Math.sin(phase * Math.PI * 2 - 0.9) * 0.08;
      reactionPoseDone = true;
    } else if (sweetPotatoReactionType === 'shy') {
      // 照れ: 少しうつむいて首を傾げ、両腕を体へ寄せる
      const phase = (sweetPotatoReactionDuration - sweetPotatoReactionTimer) / sweetPotatoReactionDuration;
      const env = Math.sin(phase * Math.PI);
      sweetPotatoNPC.position.y = SHOP_NPC_BASE_Y;
      if (typeof ud.setGroundShadowLift === 'function') ud.setGroundShadowLift(0);
      setHeadTilt(0.14 * env, -0.12 * env);
      [ud.armL, ud.armR].forEach((arm: any) => {
        if (!arm) return;
        const side = arm.userData.armSide ?? (arm === ud.armL ? -1 : 1);
        arm.rotation.x = -0.35 * env;
        arm.rotation.z = (arm.userData.baseRotationZ ?? 0) - side * 0.22 * env;
      });
      if (ud.flowerGroup && flowerBase) ud.flowerGroup.rotation.z = flowerBase.z + Math.sin(phase * Math.PI * 2 - 0.9) * 0.06 * env;
      reactionPoseDone = true;
    } else if (sweetPotatoReactionType === 'troubled') {
      // 困り笑い: 首を傾げ、片腕を小さく振ってごまかす
      const phase = (sweetPotatoReactionDuration - sweetPotatoReactionTimer) / sweetPotatoReactionDuration;
      const env = Math.sin(phase * Math.PI);
      sweetPotatoNPC.position.y = SHOP_NPC_BASE_Y;
      if (typeof ud.setGroundShadowLift === 'function') ud.setGroundShadowLift(0);
      setHeadTilt(0, 0.16 * env);
      if (ud.armL) {
        ud.armL.rotation.x = -0.5 * env;
        ud.armL.rotation.z = (ud.armL.userData.baseRotationZ ?? 0)
          + Math.sin(phase * Math.PI * 6) * 0.22 * env;
      }
      if (ud.armR) ud.armR.rotation.x = -0.3 * env;
      reactionPoseDone = true;
    } else if (sweetPotatoReactionType === 'surprised') {
      // 驚き: 小さく跳ねて両腕が上がる
      const phase = (sweetPotatoReactionDuration - sweetPotatoReactionTimer) / sweetPotatoReactionDuration;
      const env = Math.sin(phase * Math.PI);
      const hop = env * 0.09;
      sweetPotatoNPC.position.y = SHOP_NPC_BASE_Y + hop;
      if (typeof ud.setGroundShadowLift === 'function') ud.setGroundShadowLift(hop / 0.85);
      [ud.armL, ud.armR].forEach((arm: any) => {
        if (!arm) return;
        const side = arm.userData.armSide ?? (arm === ud.armL ? -1 : 1);
        arm.rotation.x = -1.1 * env;
        arm.rotation.z = (arm.userData.baseRotationZ ?? 0) + side * 0.3 * env;
      });
      if (ud.flowerGroup && flowerBase) ud.flowerGroup.rotation.x = flowerBase.x - 0.12 * env;
      reactionPoseDone = true;
    } else if (sweetPotatoReactionType === 'angry') {
      // 怒り: 声は荒らげず、姿勢を正して両腕をきっぱり下ろす
      const phase = (sweetPotatoReactionDuration - sweetPotatoReactionTimer) / sweetPotatoReactionDuration;
      const env = Math.sin(phase * Math.PI);
      sweetPotatoNPC.position.y = SHOP_NPC_BASE_Y;
      if (typeof ud.setGroundShadowLift === 'function') ud.setGroundShadowLift(0);
      setHeadTilt(-0.05 * env, 0);
      [ud.armL, ud.armR].forEach((arm: any) => {
        if (!arm) return;
        const side = arm.userData.armSide ?? (arm === ud.armL ? -1 : 1);
        arm.rotation.x = 0.12 * env;
        arm.rotation.z = (arm.userData.baseRotationZ ?? 0) + side * 0.14 * env;
      });
      reactionPoseDone = true;
    }
  }
  if (reactionPoseDone) {
    // リアクションの入り・抜けで待機姿勢へ跳ばないよう、開始/終了180msは
    // その時点の待機姿勢と混ぜる(待機位相は進み続けるため終了側も連続する)。
    // 途中切替ブレンド中はそちらが切替前姿勢から直接寄せるため、待機との
    // 混合は行わない(二重ブレンドで待機を経由して跳ぶのを防ぐ)
    const elapsedR = sweetPotatoReactionDuration - Math.max(0, sweetPotatoReactionTimer);
    const blendRaw = Math.min(1, elapsedR / SWEET_POTATO_POSE_BLEND_SECONDS, Math.max(0, sweetPotatoReactionTimer) / SWEET_POTATO_POSE_BLEND_SECONDS);
    const blend = blendRaw * blendRaw * (3 - 2 * blendRaw);
    // 終了フレーム(timer<=0)だけは目標を待機姿勢にし、控えた姿勢から寄せる
    if (blend < 1 && (!sweetPotatoPoseBlend || sweetPotatoReactionTimer <= 0)) {
      const bp = sweetPotatoIdleTime * 2.2;
      const b = Math.sin(bp);
      const idleY = SHOP_NPC_BASE_Y + (0.5 + 0.5 * b) * 0.028;
      sweetPotatoNPC.position.y += (idleY - sweetPotatoNPC.position.y) * (1 - blend);
      const sqY = 1 + b * 0.024, sqXZ = 1 - b * 0.013;
      sweetPotatoNPC.scale.set(
        sweetPotatoNPC.scale.x + (0.85 * sqXZ - sweetPotatoNPC.scale.x) * (1 - blend),
        sweetPotatoNPC.scale.y + (0.85 * sqY - sweetPotatoNPC.scale.y) * (1 - blend),
        sweetPotatoNPC.scale.z + (0.85 * sqXZ - sweetPotatoNPC.scale.z) * (1 - blend));
      const tiltCycle = sweetPotatoIdleTime % 8;
      const tiltDir = Math.floor(sweetPotatoIdleTime / 8) % 2 === 0 ? 1 : -1;
      const tiltEnv = (tiltCycle > 5.4 && tiltCycle < 7.4)
        ? Math.sin(((tiltCycle - 5.4) / 2) * Math.PI) : 0;
      sweetPotatoNPC.rotation.z += (tiltDir * 0.028 * tiltEnv - sweetPotatoNPC.rotation.z) * (1 - blend);
      [ud.armL, ud.armR].forEach((arm: any) => {
        if (!arm) return;
        const side = arm.userData.armSide ?? (arm === ud.armL ? -1 : 1);
        const idleAx = Math.sin(bp - 0.45) * 0.06;
        const idleAz = (arm.userData.baseRotationZ ?? 0) + side * Math.sin(bp - 0.45) * 0.07;
        arm.rotation.x += (idleAx - arm.rotation.x) * (1 - blend);
        arm.rotation.z += (idleAz - arm.rotation.z) * (1 - blend);
      });
      if (ud.flowerGroup && flowerBase) {
        ud.flowerGroup.rotation.z += (flowerBase.z + Math.sin(bp - 0.9) * 0.075 - ud.flowerGroup.rotation.z) * (1 - blend);
        ud.flowerGroup.rotation.x += (flowerBase.x + Math.sin(bp - 0.7) * 0.03 - ud.flowerGroup.rotation.x) * (1 - blend);
      }
      const pb = sweetPotatoPartBase(ud.pochette);
      if (ud.pochette && pb) {
        ud.pochette.rotation.z += (pb.z + Math.sin(bp - 0.55) * 0.04 - ud.pochette.rotation.z) * (1 - blend);
      }
      if (headGroup) {
        const idleHx = Math.sin(sweetPotatoIdleTime * 1.8) * 0.018;
        const idleHz = tiltDir * 0.085 * tiltEnv + Math.sin(sweetPotatoIdleTime * 0.9) * 0.012;
        setHeadTilt(
          headGroup.rotation.x + (idleHx - headGroup.rotation.x) * (1 - blend),
          headGroup.rotation.z + (idleHz - headGroup.rotation.z) * (1 - blend));
      }
    }
    // 途中切替時は切替前姿勢からこのリアクション姿勢へ寄せる
    applySweetPotatoPoseBlend(dt, setHeadTilt);
    return;
  }

  // 3. 通常待機モーション
  // 体がもちっと上下にゆっくり弾む (約2.9秒周期。沈むときは横へ少し広がり、
  // 伸びるときは細くなる。足元が原点なので接地は崩れない)
  const bouncePhase = sweetPotatoIdleTime * 2.2;
  const bounce = Math.sin(bouncePhase);
  sweetPotatoNPC.position.y = SHOP_NPC_BASE_Y + (0.5 + 0.5 * bounce) * 0.028;
  const squashY = 1 + bounce * 0.024;
  const squashXZ = 1 - bounce * 0.013;
  sweetPotatoNPC.scale.set(0.85 * squashXZ, 0.85 * squashY, 0.85 * squashXZ);
  // 接地影も上下動に連動 (浮くほど小さく薄く、沈むほど少し広がる)
  if (typeof ud.setGroundShadowLift === 'function') {
    ud.setGroundShadowLift(((0.5 + 0.5 * bounce) * 0.028) / 0.85, squashXZ);
  }

  // リアクションが終わったら通常の表情へ戻す
  if (typeof ud.setExpression === 'function' && ud.expression !== 'normal') {
    ud.setExpression('normal');
  }
  // 腕は小さく上下に揺れる (体の弾みから位相をずらし、塩漬けの花ともそろえない: 第3弾5)
  [ud.armL, ud.armR].forEach((arm: any) => {
    if (!arm) return;
    const side = arm.userData.armSide ?? (arm === ud.armL ? -1 : 1);
    arm.rotation.x = Math.sin(bouncePhase - 0.45) * 0.06;
    arm.rotation.z = (arm.userData.baseRotationZ ?? 0)
      + side * Math.sin(bouncePhase - 0.45) * 0.07;
  });
  // 巾着も少し遅れて揺れる
  const idlePouchBase = sweetPotatoPartBase(ud.pochette);
  if (ud.pochette && idlePouchBase) {
    ud.pochette.rotation.z = idlePouchBase.z + Math.sin(bouncePhase - 0.55) * 0.04;
  }

  // 塩漬けの花は体の弾みに少し遅れて揺れる (位相をずらす)
  if (ud.flowerGroup && flowerBase) {
    ud.flowerGroup.rotation.z = flowerBase.z + Math.sin(bouncePhase - 0.9) * 0.075;
    ud.flowerGroup.rotation.x = flowerBase.x + Math.sin(bouncePhase - 0.7) * 0.03;
  }

  // ときどき首をかしげるように体を少し傾ける (8秒周期のうち約2秒だけ、
  // 向きは周期ごとに交互。常時傾け続けない)
  const tiltCycle = sweetPotatoIdleTime % 8;
  const tiltDir = Math.floor(sweetPotatoIdleTime / 8) % 2 === 0 ? 1 : -1;
  const tiltEnv = (tiltCycle > 5.4 && tiltCycle < 7.4)
    ? Math.sin(((tiltCycle - 5.4) / 2) * Math.PI) : 0;
  sweetPotatoNPC.rotation.z = tiltDir * 0.028 * tiltEnv;
  setHeadTilt(
    Math.sin(sweetPotatoIdleTime * 1.8) * 0.018,
    tiltDir * 0.085 * tiltEnv + Math.sin(sweetPotatoIdleTime * 0.9) * 0.012);

  // 取消し・フレーム落ち終了時は、控えた姿勢からこの待機姿勢へ寄せる
  applySweetPotatoPoseBlend(dt, setHeadTilt);
}

function resizeShopCanvas() {
  // 2026/12/03 共用化(cu): 3つの店のリサイズはすべて共用レンダラーのものに集約した。
  resizeSharedShopCanvas();
}
window.addEventListener('resize', resizeShopCanvas);

const shopScreenEl   = document.getElementById('shop-screen')!;
const shopDialogueEl = document.getElementById('shop-dialogue')!;
const SWEET_POTATO_LINES = [
  'いらっしゃい！ ここは なんでも屋の 桜餅の お店だよ！',
  'きずぐすり、いる？ たびの おともに どうぞ！',
  'また きてね〜！',
];

function showShopConfirm() {
  // 2026/12/26修正(周DR): 未解放では入店確認を開かない。近接判定は解放済み
  // のときだけ呼ぶが、セーブ置き換えで未解放の冒険へ替わった直後の残留した
  // 確認経路から開けないよう守る(ダイヤショップ周DMと統一。解放条件は不変)。
  if (typeof isItemShopUnlocked === 'function' && !isItemShopUnlocked()) return;
  openConfirmDialog({
    id: 'item-shop',
    message: 'どうぐやに 行きますか？',
    onYes: () => { openItemShop(); },
    onNo:  () => { shopPromptAnswered = true; }, // 離れるまでは再度たずねない
  });
}

function hideShopConfirm() {
  if (typeof closeConfirmDialog === 'function') closeConfirmDialog('item-shop');
}

// 2026/09/15 追記: 上記デバッグ調査時点(09/14)ではロジック単体を読んでも原因不明だったが、
// 正体は isIslandMenuOpen() に confirmDialogOpen が入っておらず、ダイアログ表示中もプレイヤーが
// 移動を続けられてしまい、次のフレームで dist>2.2 と判定されて即座に閉じていた、というものだった
// (island-stage.ts の isIslandMenuOpen() を参照)。デバッグ用の一時コードは既に撤去済み。
function updateItemShopProximity() {
  if (shopScreenEl.style.display === 'block') return;
  // 2026/09/16 修正: 「未解放のショップは建物自体が表示されていないのに、近づくと
  // 『ステージ2をクリアすると開放されるよ』という説明トーストだけ出るのは、
  // 何もない場所でポップアップが出て不自然」との指摘を受け、未解放時は判定自体を
  // 完全にスキップするようにした(建物が無い=そこには何も無い、という扱いに統一)。
  if (!isItemShopUnlocked()) return;
  if (performance.now() < itemShopCooldownUntil) return;
  const dist = Math.hypot(
    islandPlayer.position.x - ITEM_SHOP_POS.x,
    islandPlayer.position.z - ITEM_SHOP_POS.z
  );
  if (dist > 2.2) {
    shopPromptAnswered = false; // 離れたら次にまた近づいた時にたずね直す
    if (typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen) hideShopConfirm();
    return;
  }

  // スマホの「はなす」ボタンや決定キー(Z/Enter/Space)が押されたら、いつでもダイアログを開く
  const keyDown = !!(typeof keys !== 'undefined' && (keys['z'] || keys['enter'] || keys[' ']));
  if (keyDown) {
    shopPromptAnswered = false;
  }

  const isConfirmOpen = typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen;
  if (!isConfirmOpen && !shopPromptAnswered) {
    showShopConfirm();
  }
}

/** どうぐや画面の現在のタブ('buy'=購入する / 'sell'=売却する。2026/08/13 追加) */
let itemShopTab = 'buy';
let itemShopCategory = 'recovery';
// 2026/12/19 採点対応: どうぐやを一画面一機能に分ける(入口/買う/個数確認/売る)。
// 一覧はページ送りで、スクロールなしで収める。
let itemShopScreen: 'entry' | 'buy' | 'sell' | 'confirm' = 'entry';
let itemShopPage = 0;
let pendingShopBuy: { id: string; name: string; unitPrice: number; current: number; bulk: boolean } | null = null;
const ITEM_SHOP_PAGE_SIZE = 6;
// 2026/12/13 追加(ユーザー要望): アイテムは一気に30個まで買えて、所持上限は99個。
let shopBuyQty = 1;
const SHOP_ITEM_CAP = 99;
/**
 * 2026/12/24修正(周Q): 購入で増える消耗品の所持上限99こを全商品でそろえる。
 * まとめ買い(くすり・素材)は上限までの個数だけ買う形だったが、えさ・
 * とくせいえさ・家具・ダイヤ消耗品は上限なく買い続けられた。買うと上限を
 * 超えるときだけ理由を返し、ボタン表示と購入側の両方で同じ判定を使う。
 * 報酬・クイズ・付属などの付与は従来どおり上限を超えても消さない。
 */
function shopPurchaseCapNote(current: number, gain: number): string {
  const cur = (typeof current === 'number' && Number.isFinite(current)) ? Math.floor(current) : 0;
  if (cur + gain <= SHOP_ITEM_CAP) return '';
  return `上限${SHOP_ITEM_CAP}こまで（あと${Math.max(0, SHOP_ITEM_CAP - cur)}こ）`;
}
(window as any).shopPurchaseCapNote = shopPurchaseCapNote;
/** まとめ買いの個数。選んだ個数・上限99までの残り・払える個数のうち一番小さいもの。
 * credit=true(きずぐすりだけ)は、1こも払えないとき(所持金<価格)に限り
 * ツケ上限(potionCreditRoom)の範囲で買える個数を返す。払えるときは従来どおり。 */
function shopBulkCount(price: number, current: number, credit = false): number {
  const qty = typeof shopBuyQty === 'number' && shopBuyQty > 0 ? shopBuyQty : 1;
  if (credit && coins < price) return Math.max(0, Math.min(qty, potionCreditRoom(current)));
  const room = Math.max(0, SHOP_ITEM_CAP - current);
  const affordable = price > 0 ? Math.floor(coins / price) : qty;
  return Math.max(0, Math.min(qty, room, affordable));
}
/**
 * まとめ買いボタンの表示 (2026/12/18 バグ点検)。
 * 選んだ個数そのままを表示すると、所持上限99こに近いときやコインが
 * 一部しか足りないときに、表示個数・表示金額と実際に買える個数がずれる。
 * 買う側と同じ shopBulkCount で個数を決め、表示と実購入を一致させる。
 */
function renderBulkPurchaseButton(id: string, unitPrice: number, current: number, extraClass = '', credit = false): string {
  const count = shopBulkCount(unitPrice, current, credit);
  const onCredit = credit && coins < unitPrice;
  if (count <= 0) {
    const label = current >= SHOP_ITEM_CAP
      ? '99こ持っているよ'
      : onCredit && current >= POTION_CREDIT_HOLD_CAP
        ? `ツケは${POTION_CREDIT_HOLD_CAP}こまで持てるよ`
        : onCredit
          ? 'ツケの上限だよ'
          : `${unitPrice}コインで1こ買う（あと${unitPrice - coins}コイン不足）`;
    return `<button class="btn shop-buy-btn ${extraClass} shop-buy-btn-unaffordable" id="${id}" disabled>${label}</button>`;
  }
  if (onCredit) {
    // ツケ購入は所持金不足でも押せる。renderPurchaseButtonは不足で無効化するため直接描く
    return `<button class="btn shop-buy-btn ${extraClass} shop-buy-btn-affordable" id="${id}">${unitPrice * count}コインで${count}こ買う（ツケ）</button>`;
  }
  return renderPurchaseButton(id, unitPrice * count, `${unitPrice * count}コインで${count}こ買う`, 'coins', extraClass);
}
function shopBulkFail(price: number, current: number, credit = false): void {
  if (current >= SHOP_ITEM_CAP) {
    showToast('もう99こ持っているよ！');
    if (shopDialogueEl) shopDialogueEl.textContent = 'それ以上は持てないみたいだね。';
  } else if (credit && coins < price && current >= POTION_CREDIT_HOLD_CAP) {
    showToast(`きずぐすりは ツケで${POTION_CREDIT_HOLD_CAP}こまでだよ！`);
    if (shopDialogueEl) shopDialogueEl.textContent = 'ツケは6こまでだよ。使ったら、また買えるよ！';
  } else if (credit && coins < price) {
    showToast('ツケの上限に 達しているよ！');
    if (shopDialogueEl) shopDialogueEl.textContent = 'これ以上はツケできないよ。島のクイズや学びの回廊でコインを稼ごう！';
  } else {
    showToast('コインが たりないよ！');
    if (shopDialogueEl) shopDialogueEl.textContent = 'あちゃー、コインが たりないみたいだね……';
  }
  triggerSweetPotatoReaction('sad');
}

function dispatchShopBuy(id: string): void {
  if (id === 'btn-buy-potion') buyPotion();
  else if (id === 'btn-buy-revive') buyRevive();
  else if (id === 'btn-buy-mp-potion') buyMpPotion();
  else if (id === 'btn-buy-rod') buyFishingRod();
  else if (id === 'btn-buy-bait') buyBait();
  else if (id === 'btn-buy-premium-bait') buyPremiumBait();
  else if (id.startsWith('btn-buy-material-')) buyMaterialItem(id.replace('btn-buy-material-', ''));
  else if (id.startsWith('btn-buy-decoration-')) buyDecorationItem(id.replace('btn-buy-decoration-', ''));
  else if (id.startsWith('btn-buy-')) buyTierItem(id.replace('btn-buy-', ''));
}

function renderItemShopList(justBoughtBtnId?: string, justSwitched = false) {
  const coinCount = typeof coins === 'number' ? coins : 0;
  const head = (title: string) => `<div class="shop-split-head"><span class="shop-split-title">${title}</span><span class="shop-wallet-note">所持コイン：<strong>${coinCount}</strong></span></div>`;
  if (itemShopScreen === 'entry') {
    itemShopListEl.innerHTML = `${head('どうぐや')}
      <div class="shop-entry-actions">
        <button class="btn shop-entry-btn" id="btn-item-shop-entry-buy">買う</button>
        <button class="btn shop-entry-btn" id="btn-item-shop-entry-sell">売る</button>
        <button class="btn shop-entry-btn" id="btn-item-shop-entry-close">とじる</button>
      </div>`;
    document.getElementById('btn-item-shop-entry-buy')?.addEventListener('click', () => { itemShopScreen = 'buy'; itemShopTab = 'buy'; itemShopPage = 0; renderItemShopList(undefined, true); });
    document.getElementById('btn-item-shop-entry-sell')?.addEventListener('click', () => { itemShopScreen = 'sell'; itemShopTab = 'sell'; itemShopPage = 0; renderItemShopList(undefined, true); });
    document.getElementById('btn-item-shop-entry-close')?.addEventListener('click', () => closeItemShop());
    return;
  }
  if (itemShopScreen === 'confirm' && pendingShopBuy) {
    const pend = pendingShopBuy;
    const pendCredit = pend.id === 'btn-buy-potion';
    const count = pend.bulk ? shopBulkCount(pend.unitPrice, pend.current, pendCredit) : 1;
    const total = pend.unitPrice * Math.max(count, 0);
    // 2026/12/20修正: 購入前の残り上限を出すと「買ったあと○こ」と食い違って読めるため、
    // 購入後に上限まであと何こかを出す。実判定・金額は不変。
    const onCredit = pendCredit && coins < pend.unitPrice;
    const creditRoom = onCredit ? potionCreditRoom(pend.current) : 0;
    const creditNote = (creditRoom > 0 && count > 0)
      ? `（ツケ・買ったあと上限まであと${Math.max(0, creditRoom - count)}こ）` : '';
    itemShopListEl.innerHTML = `${head('かくにん')}
      <div class="shop-confirm-box">
        <div class="shop-item-name">${pend.name}</div>
        ${pend.bulk ? `<div class="shop-category-bar" aria-label="買う個数">
          <span style="align-self:center;font-size:12px;">買う個数</span>
          ${[1, 5, 10, 30].map(q => `<button class="shop-category-btn shop-qty-btn ${shopBuyQty === q ? 'active' : ''}" data-qty="${q}">${q}こ</button>`).join('')}
          <span style="align-self:center;font-size:12px;">${onCredit ? `（ツケであと${creditRoom}こまで）` : '（上限99こ）'}</span></div>` : ''}
        <div class="shop-item-desc">${count > 0 ? (pend.id === 'btn-buy-rod' ? `${total}コインで買う（所持金 ${coinCount}コイン → ${coinCount - total}コイン）` : `${total}コインで ${count}こ買う（買ったあと ${pend.current + count}こ）${creditNote}`) : 'いまは買えないよ（コイン不足か上限）'}</div>
        <div class="shop-confirm-actions">
          <button class="btn shop-entry-btn" id="btn-item-shop-confirm-buy" ${count <= 0 ? 'disabled' : ''}>買う</button>
          <button class="btn shop-entry-btn" id="btn-item-shop-confirm-back">やめる</button>
        </div>
      </div>`;
    itemShopListEl.querySelectorAll('.shop-qty-btn').forEach(btn => {
      btn.addEventListener('click', () => { shopBuyQty = Number((btn as HTMLElement).dataset.qty) || 1; renderItemShopList(undefined, true); });
    });
    document.getElementById('btn-item-shop-confirm-buy')?.addEventListener('click', () => {
      const id = pend.id; pendingShopBuy = null; itemShopScreen = 'buy'; dispatchShopBuy(id);
    });
    document.getElementById('btn-item-shop-confirm-back')?.addEventListener('click', () => { pendingShopBuy = null; itemShopScreen = 'buy'; renderItemShopList(undefined, true); });
    return;
  }
  const isSell = itemShopScreen === 'sell';
  itemShopTab = isSell ? 'sell' : 'buy';
  const categoryBar = isSell ? '' : `<div class="shop-category-bar shop-category-col" aria-label="商品カテゴリ">
      ${[['recovery','回復'],['material','素材'],['fishing','釣り'],['decoration','デコ']].map(([key,label]) => `<button class="shop-category-btn ${itemShopCategory === key ? 'active' : ''}" data-category="${key}">${label}</button>`).join('')}
    </div>`;
  itemShopListEl.innerHTML = `${head(isSell ? '売る' : '買う')}
    <div class="shop-split-layout">${categoryBar}<div class="shop-rows">${isSell ? renderItemShopSellRows() : renderItemShopBuyRows()}</div></div>
    <div class="shop-pager">
      <button class="btn shop-pager-btn" id="btn-item-shop-back">もどる</button>
      <button class="btn shop-pager-btn" id="btn-item-shop-prev">前へ</button>
      <span class="shop-pager-label" id="item-shop-page-label"></span>
      <button class="btn shop-pager-btn" id="btn-item-shop-next">次へ</button>
    </div>`;
  if (justSwitched) markShopListSwitched(itemShopListEl);
  document.getElementById('btn-item-shop-back')?.addEventListener('click', () => { itemShopScreen = 'entry'; renderItemShopList(undefined, true); });
  itemShopListEl.querySelectorAll('.shop-category-btn[data-category]').forEach(btn => {
    btn.addEventListener('click', () => { itemShopCategory = (btn as HTMLElement).dataset.category || 'recovery'; itemShopPage = 0; renderItemShopList(undefined, true); });
  });
  // カテゴリ絞り込み + ページ送り(スクロールなし)
  const rows = Array.from(itemShopListEl.querySelectorAll('.shop-rows .shop-item-row')) as HTMLElement[];
  rows.forEach(row => {
    if (isSell) return;
    const category = row.classList.contains('shop-recovery-row') ? 'recovery'
      : row.classList.contains('shop-material-row') ? 'material'
        : row.classList.contains('shop-fishing-row') ? 'fishing'
          : row.classList.contains('shop-decoration-row') ? 'decoration' : 'recovery';
    row.classList.toggle('shop-category-hidden', category !== itemShopCategory);
  });
  const visible = rows.filter(r => !r.classList.contains('shop-category-hidden') && !r.classList.contains('shop-section-title'));
  const pageSize = (typeof window !== 'undefined' && window.innerHeight <= 500) ? 4 : ITEM_SHOP_PAGE_SIZE;
  const pageCount = Math.max(1, Math.ceil(visible.length / pageSize));
  itemShopPage = Math.min(Math.max(0, itemShopPage), pageCount - 1);
  visible.forEach((row, i) => { row.style.display = Math.floor(i / pageSize) === itemShopPage ? '' : 'none'; });
  rows.filter(r => r.classList.contains('shop-section-title')).forEach(r => { r.style.display = 'none'; });
  const label = document.getElementById('item-shop-page-label');
  if (label) label.textContent = `${itemShopPage + 1} / ${pageCount}`;
  const prev = document.getElementById('btn-item-shop-prev') as HTMLButtonElement | null;
  const next = document.getElementById('btn-item-shop-next') as HTMLButtonElement | null;
  if (prev) { prev.disabled = itemShopPage <= 0; prev.addEventListener('click', () => { itemShopPage -= 1; renderItemShopList(undefined, true); }); }
  if (next) { next.disabled = itemShopPage >= pageCount - 1; next.addEventListener('click', () => { itemShopPage += 1; renderItemShopList(undefined, true); }); }
  if (isSell) {
    itemShopListEl.querySelectorAll('.btn-sell-equip').forEach(btn => {
      btn.addEventListener('click', () => sellEquipItem(Number((btn as HTMLElement).dataset.equipId)));
    });
    return;
  }
  // 2026/12/20 購入確認の統一(監視係判断): 確認は取り返しのつかないものだけ1回。
  // 竿(高額・段階アップ)は確認画面1回だけ(旧・確認画面+ダイアログの二重確認を解消)。
  // まとめ買い(くすり・素材)は個数選択画面が確認を兼ねる。
  // 安い単品(えさ・とくせいえさ・家具)は村の店・屋台の消耗品と同じ即購入にそろえる。
  // ダイヤ購入・装備売却・船パーツ・島拡張・村の一度だけの高い品・非常食(ツケ)は
  // 取り返しがつかない/希少通貨のため従来どおり確認1回を残す。
  itemShopListEl.querySelectorAll('.shop-rows .shop-buy-btn[id^="btn-buy-"]').forEach(btn => {
    btn.addEventListener('click', (ev) => {
      ev.preventDefault(); ev.stopPropagation();
      const el = btn as HTMLButtonElement;
      if (el.disabled) return;
      if (['btn-buy-bait', 'btn-buy-premium-bait'].includes(el.id) || el.classList.contains('btn-buy-decoration')) {
        dispatchShopBuy(el.id);
        return;
      }
      const row = el.closest('.shop-item-row');
      const name = row?.querySelector('.shop-item-name')?.textContent?.trim() || 'しょうひん';
      const desc = row?.querySelector('.shop-item-desc')?.textContent || '';
      const curMatch = desc.match(/のこり\s*(\d+)こ/);
      const current = curMatch ? Number(curMatch[1]) : 0;
      const bulk = el.classList.contains('btn-buy-material') || ['btn-buy-potion','btn-buy-revive','btn-buy-mp-potion'].includes(el.id)
        || (!el.classList.contains('btn-buy-decoration') && !['btn-buy-rod','btn-buy-bait','btn-buy-premium-bait'].includes(el.id));
      const text = el.textContent || '';
      const totalMatch = text.match(/(\d+)コインで(?:(\d+)こ)?買う/);
      const total = totalMatch ? Number(totalMatch[1]) : 0;
      const cnt = totalMatch && totalMatch[2] ? Number(totalMatch[2]) : 1;
      pendingShopBuy = { id: el.id, name, unitPrice: cnt > 0 ? Math.round(total / cnt) : total, current, bulk };
      itemShopScreen = 'confirm';
      renderItemShopList(undefined, true);
    });
  });
  markJustBoughtShopRow(justBoughtBtnId);
}

// loop52島: 購入直後の行だけ.25秒で入れる(タブ/カテゴリ/個数切替・入店では付けない)
function markJustBoughtShopRow(btnId?: string): void {
  if (!btnId) return;
  const btn = document.getElementById(btnId);
  btn?.closest('.shop-item-row')?.classList.add('just-bought');
  // loop58島: 買った行は.25秒で入るのに、所持コイン/ダイヤの表示だけ
  // 再描画で二値で替わっていた。同じ一覧のウォレットも同じ入りで寄せる
  // (価格・残高・セーブは不変。入店・タブ切替では付けない)
  const listEl = btn?.closest('#item-shop-list, #diamond-shop-list');
  if (listEl) markShopWalletChanged(listEl as HTMLElement);
}

// loop58島: ウォレット表示(所持コイン・所持ダイヤ・クイズ残り回数)が
// 替わった直後だけ.25秒で入れる(買った行loop52と同じ長さ)
function markShopWalletChanged(listEl: HTMLElement): void {
  listEl.querySelectorAll('.shop-wallet-note, .diamond-wallet-bar').forEach(el => {
    el.classList.add('wallet-just-changed');
  });
}

// loop53島: タブ・カテゴリ・個数の切替で一覧全体が二値で替わっていた。
// 切替時だけ.18秒で入れる(入店・購入・売却・クイズ回答の更新では付けない)
function markShopListSwitched(el: HTMLElement): void {
  el.classList.remove('just-switched');
  void el.offsetWidth;
  el.classList.add('just-switched');
}

// 2026/12/09 追加(店の品揃えパワーアップ): ステージの節目(5・9・13・16)で品揃えが増える。
// seenShopAssortmentTier は「新入荷を見た節目」でセーブに残す(save.ts)。
// shopNewArrivalFloor は入店時に控えた既読の節目で、その入店中だけ新入荷の印を出すために使う。
let seenShopAssortmentTier = 0;
let shopNewArrivalFloor = 0;

/** 今着いている節目(0/5/9/13/16)。到達判定は上位の薬と同じ isStageReachedNo を使う */
function currentShopAssortmentTier(): number {
  const tiers = (typeof SHOP_ASSORTMENT_TIERS !== 'undefined' && Array.isArray(SHOP_ASSORTMENT_TIERS)) ? SHOP_ASSORTMENT_TIERS : [5, 9, 13, 16];
  let current = 0;
  tiers.forEach((t: number) => { if (typeof isStageReachedNo === 'function' && isStageReachedNo(t)) current = Math.max(current, t); });
  return current;
}

/** 新しく並んだ商品への「新入荷」の印(入店時に控えた既読より後の節目の商品だけ) */
function shopNewBadge(unlockStage?: number): string {
  if (!unlockStage || unlockStage <= shopNewArrivalFloor) return '';
  return ' <span class="shop-new-badge">新入荷</span>';
}

/** 入店時に新入荷を判定する。新しい節目に着いていれば true を返し、既読を進めて保存する */
function markShopAssortmentSeen(): boolean {
  shopNewArrivalFloor = seenShopAssortmentTier;
  const current = currentShopAssortmentTier();
  if (current <= seenShopAssortmentTier) return false;
  seenShopAssortmentTier = current;
  if (typeof saveGame === 'function') saveGame(false);
  return true;
}

/**
 * 上位の薬の行(2026/10/02 追加)。きずぐすり・ふっかつのくすりの強い版を、そのステージに着いたら並べる。
 * 並べる条件・回復量・値段は battle-commands.ts の POTION_TIERS / REVIVE_TIERS が持つ(村のどうぐやと共通)。
 */
function renderTierShopRows(family: 'potion' | 'revive'): string {
  if (typeof POTION_TIERS === 'undefined' || typeof REVIVE_TIERS === 'undefined') return '';
  const tiers: any[] = family === 'potion' ? POTION_TIERS : REVIVE_TIERS;
  return tiers.filter(t => t.price > 0 && isStageReachedNo(t.unlockStage)).map(t => {
    const desc = family === 'potion'
      ? (t.full ? 'HPを ぜんぶ かいふく' : `HP+${t.heal} かいふく`)
      : `たおれた なかまが HP${Math.round(t.pct * 100)}%で ふっかつ`;
    return `
    <div class="shop-item-row shop-recovery-row">
      <div>
        <div class="shop-item-name">${t.name}</div>
        <div class="shop-item-desc">${desc} (のこり ${consumableCount(t.key)}こ)</div>
      </div>
      ${renderBulkPurchaseButton(`btn-buy-${t.key}`, t.price, consumableCount(t.key))}
    </div>`;
  }).join('');
}

/** 上位の薬を1個買う(きずぐすり系・ふっかつのくすり系 共通) */
function buyTierItem(key: string): void {
  const tier: any = [...POTION_TIERS, ...REVIVE_TIERS].find((t: any) => t.key === key);
  if (!tier || !tier.price || !isStageReachedNo(tier.unlockStage)) return;
  const count = shopBulkCount(tier.price, consumableCount(tier.key));
  if (count <= 0) { shopBulkFail(tier.price, consumableCount(tier.key)); return; }
  coins -= tier.price * count;
  if (typeof SFX !== 'undefined' && typeof SFX.coin === 'function') SFX.coin(); // 2026/12/04 SE監査: 売買の成立音(他のコイン場面と同じ)
  consumables[tier.key as keyof typeof consumables] += count;
  updateCurrencyUI();
  showToast(`${tier.name}を ${count}こ 買った！`);
  if (shopDialogueEl) shopDialogueEl.textContent = 'とっておきの品だよ。ここぞという時に つかってね！';
  triggerSweetPotatoReaction('happy');
  if (typeof saveGame === 'function') saveGame(false);
  renderItemShopList(`btn-buy-${key}`);
}

function renderItemShopBuyRows() {
  const potionCount = (typeof consumables !== 'undefined') ? consumables.potion : 0;
  const reviveCount = (typeof consumables !== 'undefined') ? consumables.revive : 0;
  const mpPotionCount = (typeof consumables !== 'undefined') ? consumables.mpPotion : 0;
  const coinCount = typeof coins === 'number' ? coins : 0;
  // 2026/12/19 厳し目評価: 個数選択は くすり・素材だけに効くのに、釣り・デコの
  // カテゴリでも出ていて紛らわしかった。効くカテゴリでだけ出し、対象も明記する
  void coinCount;
  return `
    <div class="shop-item-row shop-recovery-row">
      <div>
        <div class="shop-item-name">きずぐすり</div>
        <div class="shop-item-desc">HP+${typeof POTION_HEAL !== 'undefined' ? POTION_HEAL : 50} かいふく (のこり ${potionCount}こ)${potionCount >= SHOP_ITEM_CAP ? ' 上限99こ' : coins < POTION_PRICE ? (potionCreditRoom(potionCount) > 0 ? ` ツケあと${potionCreditRoom(potionCount)}こ` : ' ツケ上限') : ''}</div>
      </div>
      ${renderBulkPurchaseButton('btn-buy-potion', POTION_PRICE, potionCount, '', true)}
    </div>
    ${renderTierShopRows('potion')}
    <div class="shop-item-row shop-recovery-row">
      <div>
        <div class="shop-item-name">MPのくすり</div>
        <div class="shop-item-desc">なかま1体の MPを 全回復 (のこり ${mpPotionCount}こ)</div>
      </div>
      ${renderBulkPurchaseButton('btn-buy-mp-potion', MP_POTION_PRICE, mpPotionCount)}
    </div>
    <div class="shop-item-row shop-recovery-row">
      <div>
        <div class="shop-item-name">ふっかつのくすり</div>
        <div class="shop-item-desc">たおれた なかまが HP${Math.round((typeof REVIVE_HEAL_PCT !== 'undefined' ? REVIVE_HEAL_PCT : 0.5) * 100)}%で ふっかつ (のこり ${reviveCount}こ)</div>
      </div>
      ${renderBulkPurchaseButton('btn-buy-revive', REVIVE_PRICE, reviveCount)}
    </div>
    ${renderTierShopRows('revive')}
    ${renderMaterialShopRows()}
    ${renderFishingGearShopRows()}
    ${renderDecorationShopRows()}`;
}

/** 料理の素材の購入欄 (2026/12/06 追加・畑削除)。在庫は素材ストックから出す */
function renderMaterialShopRows(): string {
  const counts = (typeof (window as any).getFieldHarvestCounts === 'function')
    ? (window as any).getFieldHarvestCounts()
    : { vegetable: 0, herb: 0, berries: 0, nuts: 0, melon: 0 };
  const stock: Record<string, number> = {
    berries: counts.berries || 0, nuts: counts.nuts || 0,
    vegetable: counts.vegetable || 0, herb: counts.herb || 0, melon: counts.melon || 0,
  };
  const rows = MATERIAL_SHOP_ITEMS.map((item) => `
    <div class="shop-item-row shop-material-row">
      <div>
        <div class="shop-item-name">${item.name}</div>
        <div class="shop-item-desc">${item.desc} (のこり ${stock[item.kind]}こ)</div>
      </div>
      ${renderBulkPurchaseButton(`btn-buy-material-${item.kind}`, item.price, stock[item.kind] || 0, 'btn-buy-material')}
    </div>`).join('');
  return `<div class="shop-item-row shop-section-title shop-material-row">料理の素材</div>${rows}`;
}

/** 素材を1個買う (2026/12/06 追加・畑削除)。素材ストックが増える */
function buyMaterialItem(kind: string): void {
  const item = MATERIAL_SHOP_ITEMS.find((m) => m.kind === kind);
  if (!item) return;
  const qty = typeof shopBuyQty === 'number' && shopBuyQty > 0 ? shopBuyQty : 1;
  const counts = (typeof (window as any).getFieldHarvestCounts === 'function')
    ? (window as any).getFieldHarvestCounts() : {};
  const current = counts[item.kind] || 0;
  const count = Math.max(0, Math.min(qty, 99 - current, Math.floor(coins / item.price)));
  if (count <= 0) {
    showToast(current >= 99 ? 'もう99こ持っているよ！' : 'コインが たりないよ！');
    if (shopDialogueEl) shopDialogueEl.textContent = current >= 99 ? 'それ以上は持てないみたいだね。' : 'あちゃー、コインが たりないみたいだね……';
    triggerSweetPotatoReaction('sad');
    return;
  }
  coins -= item.price * count;
  if (typeof SFX !== 'undefined' && typeof SFX.coin === 'function') SFX.coin();
  if (item.kind === 'berries') {
    if (typeof (window as any).addCompostBerries === 'function') (window as any).addCompostBerries(count);
  } else if (typeof (window as any).grantFieldHarvest === 'function') {
    (window as any).grantFieldHarvest(item.kind, count);
  }
  updateCurrencyUI();
  showToast(`${item.name}を ${count}こ 買った！`);
  if (shopDialogueEl) shopDialogueEl.textContent = '料理の材料だね。おいしく作ってね！';
  triggerSweetPotatoReaction('happy');
  if (typeof saveGame === 'function') saveGame(false);
  renderItemShopList(`btn-buy-material-${item.kind}`);
}
(window as any).buyMaterialItem = buyMaterialItem;

/**
 * かざりもの単品売り (2026/09/01 追加)
 * デコレーションはフェーズB/C到達報酬で各1個ずつしか手に入らず、「同じアイテムを
 * 複数箇所に飾る」ができない設計だったため、コインで1個ずつ買い足せる小さな枠を追加。
 * まだデコレーションモード自体に触れていない(フェーズAの)うちは出さない。
 */
function renderDecorationShopRows(): string {
  if (typeof getCurrentIslandRadius !== 'function' || typeof DECORATION_ITEM_DEFS === 'undefined') return '';
  const radius = getCurrentIslandRadius();
  if (radius < ISLAND_RADIUS_PHASE_B) return '';
  // 2026/12/03 変更(cz): どうぐやで売るのは source='shop' の種類だけ。
  // 宝箱・ダイヤショップ限定の家具はここには出さない。値段は種類ごとに違う。
  // 2026/12/09 追加(店の品揃えパワーアップ): 節目の家具(unlockStage付き)はその節目に着いてから並べる
  const rows = DECORATION_ITEM_DEFS.filter((def: any) => (def.source === 'shop' || typeof def.source === 'undefined')
    && (!def.unlockStage || (typeof isStageReachedNo === 'function' && isStageReachedNo(def.unlockStage)))).map((def: any) => {
    const owned = (typeof decorationInventory !== 'undefined') ? (decorationInventory[def.key] || 0) : 0;
    const price = (typeof def.price === 'number' && def.price > 0) ? def.price : DECORATION_ITEM_PRICE;
    // 2026/12/26修正(周CB): 家具の効果はピッカーでしか見えず、買う時点では
    // 分からなかった。ピッカーと同じ表示で効果と効果中かどうかを出す
    // (同じ種類を複数置いても効果は1回だけ、という実判定と一致させる)。
    const effectText = (typeof getDecorationEffectText === 'function') ? getDecorationEffectText(def) : '';
    const effectActive = !!def.effect && typeof getPlacedDecorationKinds === 'function'
      && getPlacedDecorationKinds().includes(def.key);
    return `
    <div class="shop-item-row shop-decoration-row">
      <div>
        <div class="shop-item-name">${def.icon ? def.icon + ' ' : ''}${def.label}${shopNewBadge(def.unlockStage)}</div>
        <div class="shop-item-desc">島に かざれる家具${effectText ? `・置くと${effectText}${effectActive ? '（効果中）' : ''}` : ''} (のこり ${owned}こ)</div>
      </div>
      ${renderPurchaseButton(`btn-buy-decoration-${def.key}`, price, `${price}コインで買う`, 'coins', 'btn-buy-decoration', shopPurchaseCapNote(owned, 1))}
    </div>`;
  }).join('');
  return `<div class="shop-item-row shop-section-title shop-decoration-row">かざりもの</div>${rows}`;
}

/** かざりものアイテムを1個購入する */
function buyDecorationItem(itemKey: string): void {
  if (typeof decorationInventory === 'undefined') return;
  const itemDef = DECORATION_ITEM_DEFS.find((d: any) => d.key === itemKey);
  if (!itemDef) return;
  // 2026/12/08 追加(全図鑑達成報酬): どうぐやで売るのは source='shop' だけ(黄金の図鑑台などを買えなくする)
  if (itemDef.source && itemDef.source !== 'shop') return;
  // 2026/12/25 修正(周AR): 節目の家具(unlockStage付き)は店の表示
  // (renderDecorationShopRows)と同じく、その節目に着くまでは買えない。
  // 表示だけ隠して購入側が素通りだと、古い画面のボタン等から先取りできた。
  if (itemDef.unlockStage && !(typeof isStageReachedNo === 'function' && isStageReachedNo(itemDef.unlockStage))) {
    showToast('まだ入荷していないよ');
    if (shopDialogueEl) shopDialogueEl.textContent = 'その家具は もう少し先に並ぶみたいだね。';
    triggerSweetPotatoReaction('sad');
    return;
  }
  // 2026/12/03 変更(cz): 値段は種類ごと(既存7種は30コインのまま、新家具は50〜100コイン)
  const price = (typeof itemDef.price === 'number' && itemDef.price > 0) ? itemDef.price : DECORATION_ITEM_PRICE;
  if (shopPurchaseCapNote(decorationInventory[itemKey] || 0, 1)) {
    showToast('もう上限まで持っているよ！');
    if (shopDialogueEl) shopDialogueEl.textContent = 'それ以上は持てないみたいだね。';
    triggerSweetPotatoReaction('sad');
    return;
  }
  if (coins < price) {
    showToast('コインが たりないよ！');
    if (shopDialogueEl) shopDialogueEl.textContent = 'あちゃー、コインが たりないみたいだね……';
    triggerSweetPotatoReaction('sad');
    return;
  }
  coins -= price;
  if (typeof SFX !== 'undefined' && typeof SFX.coin === 'function') SFX.coin(); // 2026/12/04 SE監査: 売買の成立音(他のコイン場面と同じ)
  decorationInventory[itemKey] = (decorationInventory[itemKey] || 0) + 1;
  updateCurrencyUI();
  showToast(`${itemDef.label}を 買った！`);
  if (shopDialogueEl) shopDialogueEl.textContent = '島の かざりつけ、たのしんでね！';
  triggerSweetPotatoReaction('happy');
  if (typeof checkDecorationCollectionMilestones === 'function') checkDecorationCollectionMilestones();
  if (typeof saveGame === 'function') saveGame(false);
  renderItemShopList(`btn-buy-decoration-${itemKey}`);
}

/**
 * 売却するタブの中身 (2026/08/13 追加)
 * 手持ち装備(playerEquipInventory)のうち、誰にも装備されていないものだけを売却対象にする。
 * 装備中のものは先にパーティ編成画面で外してから来てね、という案内を出す。
 */
/**
 * 2026/12/11 追加(入手経路監査): 売ると二度と手に入らない一回限り装備かどうか。
 * しんかいのくつ (無限の島30階層の初回制覇のみ)・おうごんのゲートマント
 * (ボスラッシュ初回制覇のみ)・旅人の守り (難破船3回クリアで1回だけ) が対象。
 * 他の名前つき装備は未所持判定の抽選・固定表で再入手できるため対象にしない。
 */
function isUnsellableEquip(eq: { name?: string; effectEquipKey?: string } | null | undefined): boolean {
  if (!eq) return false;
  if (eq.effectEquipKey === 'abyssShoes' || eq.effectEquipKey === 'gateMantle') return true;
  return eq.name === 'しんかいのくつ' || eq.name === 'おうごんのゲートマント' || eq.name === '旅人の守り';
}
window.isUnsellableEquip = isUnsellableEquip;

function renderItemShopSellRows() {
  const sellable = playerEquipInventory.filter(eq => !eq.equippedTo && !isUnsellableEquip(eq));
  const unsellable = playerEquipInventory.filter(eq => !eq.equippedTo && isUnsellableEquip(eq));
  const equippedCount = playerEquipInventory.length - sellable.length - unsellable.length;

  if (sellable.length === 0 && unsellable.length === 0) {
    return `
      <div class="shop-item-row">
        <div>
          <div class="shop-item-name">売れる そうびが 無いよ</div>
          <div class="shop-item-desc">${equippedCount > 0 ? 'いま持っているそうびは 全部だれかに装備されてるみたい。パーティ編成画面ではずしてから来てね' : '宝箱やお店でそうびを手に入れると、ここで売れるようになるよ'}</div>
        </div>
      </div>`;
  }

  const sellableRows = sellable.map(eq => {
    const price = EQUIP_SELL_PRICE_BY_RARITY[eq.rarity as Rarity] || 5;
    const stars = '★'.repeat(eq.rarity);
    return `
      <div class="shop-item-row">
        <div>
          <div class="shop-item-name">${eq.name}</div>
          <div class="shop-item-desc">${stars} HP+${eq.hpBonus} 攻撃力+${eq.atkBonus}</div>
        </div>
        <button class="btn shop-buy-btn btn-sell-equip" data-equip-id="${eq.id}">${price}コインで売る</button>
      </div>`;
  }).join('');
  // 一回限り装備は売れないことを見せて、理由も添える (ボタンは無効表示)
  const unsellableRows = unsellable.map(eq => {
    const stars = '★'.repeat(eq.rarity);
    return `
      <div class="shop-item-row">
        <div>
          <div class="shop-item-name">${eq.name}</div>
          <div class="shop-item-desc">${stars} HP+${eq.hpBonus} 攻撃力+${eq.atkBonus}（限定品のため売れないよ）</div>
        </div>
        <button class="btn shop-buy-btn" disabled>売れない</button>
      </div>`;
  }).join('');
  return sellableRows + unsellableRows;
}

/** 装備1個を売却してコインに変える */
function sellEquipItem(equipId: number) {
  const idx = playerEquipInventory.findIndex(eq => String(eq.id) === String(equipId));
  if (idx === -1) return;
  const eq = playerEquipInventory[idx]!;
  if (eq.equippedTo) return; // 装備中は売れない(念のための二重チェック)
  // 2026/12/11 追加(入手経路監査): 一回限り装備は売ると再入手できないため売らない
  const unsellable = (typeof isUnsellableEquip === 'function')
    ? isUnsellableEquip(eq)
    : (eq.name === '旅人の守り' || eq.effectEquipKey === 'abyssShoes' || eq.effectEquipKey === 'gateMantle');
  if (unsellable) {
    if (typeof showToast === 'function') showToast(`${eq.name} は限定品のため売れないよ`);
    return;
  }

  const price = EQUIP_SELL_PRICE_BY_RARITY[eq.rarity as Rarity] || 5;
  const doSell = () => {
    // 確認中に装備状態が変わっていたら売らない(再チェック)
    const at = playerEquipInventory.findIndex(e => String(e.id) === String(equipId));
    if (at === -1 || playerEquipInventory[at]!.equippedTo) return;
    if (typeof isUnsellableEquip === 'function' && isUnsellableEquip(playerEquipInventory[at]!)) return;
    playerEquipInventory.splice(at, 1);
    coins += price;
    if (typeof SFX !== 'undefined' && typeof SFX.coin === 'function') SFX.coin(); // 2026/12/04 SE監査: 売買の成立音(他のコイン場面と同じ)
    if (typeof updateCurrencyUI === 'function') updateCurrencyUI();
    showToast(`${eq.name} を 売って ${price}コイン手に入れた！`);
    if (shopDialogueEl) shopDialogueEl.textContent = 'まいど！ また 何か持ってきてね';
    if (typeof saveGame === 'function') saveGame(false);
    renderItemShopList();
  };
  // 2026/12/10 誤タップ点検: 売却は取り返しがつかない(★5でも数コインで消える)ため確認を挟む。
  // 確認UIが無い環境では従来どおり即売却する(テスト環境の互換)。
  if (typeof openConfirmDialog !== 'function') { doSell(); return; }
  const stars = '★'.repeat(eq.rarity);
  const opened = openConfirmDialog({
    id: 'equip-sell-confirm',
    message: `${eq.name}（${stars}）を ${price}コインで売りますか？\n売った装備は もどってきません。${eq.rarity >= 4 ? '\nレアな装備だよ。本当に いい？' : ''}`,
    yesLabel: '売る',
    noLabel: 'やめる',
    initialFocus: 'no',
    keyboardFollowsFocus: true,
    onYes: doSell,
  });
  if (!opened && typeof showToast === 'function') showToast('いま 確認中だよ');
}

/**
 * 豆知識クイズ (2026/08/05 追加 / 2026/08/13 移設)。
 * 元は「豆知識の門」というそうびガチャの必須ゲートだったが、学びの回廊(各ステージ入口)が
 * 同じ役割を果たすようになったため、任意のミニゲームとして再利用している。
 * 正解するとコイン少量 or えさ1個をランダムでもらえる(ペナルティ無し)。
 * 1日(ゲーム内時間。鮮度システムと同じHOUR_MS=1ゲーム内日の換算)に数回までの制限あり。
 * 2026/08/13: どうぐや(桜餅)に置いていたが、「情報屋」っぽいクイズ出題が
 * 桜餅のキャラクター性に合っていなかったため、ダイヤショップへ移設。
 * 2026/12/20: ダイヤショップの店主はムキムキマン。
 */
const QUIZ_DAILY_LIMIT = 3;
let dailyQuizCount    = 0;
// 2026/12/03 追加(小バグS9): 豆知識クイズのリセット日(JSTの日付)。経過時間(1時間=1日)から
// 日付キーへ統一し、表示の「きょうの のこり」と同じ意味にする。
let dailyQuizDayKey = '';

/** 挑戦できる残り回数を返す。Asia/Tokyo の日付が変わっていたら自動でリセットする */
function getRemainingQuizAttempts() {
  const todayKey = (typeof getGameDayKey === 'function') ? getGameDayKey() : new Date().toDateString();
  // 2026/12/09 変更(監視監査): 時計を戻して日付を往復させても回数が戻らないよう、
  // 前進したときだけリセットする(日付キーは辞書順=日付順)。
  if (dailyQuizDayKey === '' || todayKey > dailyQuizDayKey) {
    dailyQuizCount   = 0;
    dailyQuizDayKey  = todayKey;
  }
  return Math.max(0, QUIZ_DAILY_LIMIT - dailyQuizCount);
}

/* ---------------------------------------------------------
   ムキムキマンのジャンケン (2026/12/19 追加)
   ダイヤショップの店主ムキムキマンとの小さな勝負。
   ダイヤを賭けて増やす形にはしない。勝てば小さな景品(コイン30)、
   負けても損はなし、あいこは回数を数えない。決着は1日3回まで。
   セリフは録音台本の mukimuki_janken_* に対応(録音が届くまで無音)。
--------------------------------------------------------- */
const JANKEN_DAILY_LIMIT = 3;
const JANKEN_WIN_COINS = 30;
let dailyJankenCount = 0;
let dailyJankenDayKey = '';
let mukimukiJankenResultHtml = '';

function getRemainingJankenAttempts() {
  const todayKey = (typeof getGameDayKey === 'function') ? getGameDayKey() : new Date().toDateString();
  if (dailyJankenDayKey === '' || todayKey > dailyJankenDayKey) {
    dailyJankenCount = 0;
    dailyJankenDayKey = todayKey;
  }
  return Math.max(0, JANKEN_DAILY_LIMIT - dailyJankenCount);
}

const JANKEN_HANDS = [
  { id: 'rock', label: 'グー', beats: 'scissors' },
  { id: 'scissors', label: 'チョキ', beats: 'paper' },
  { id: 'paper', label: 'パー', beats: 'rock' },
] as const;

// 2026/12/25修正(周AZ): ダイヤショップが開いている間だけ購入・ジャンケンを
// 成立させる。閉店後に残ったボタン(確認・モーダル裏の焦点など)から
// 景品や購入だけが成立しないようにする(周AIの閉店時確認取消と同系統)。
function isDiamondShopOpen(): boolean {
  return diamondShopUiReady && diamondShopScreenEl.style.display === 'block';
}

function playMukimukiJanken(handId: string) {
  if (typeof isDiamondShopOpen === 'function' && !isDiamondShopOpen()) return;
  // 2026/12/26修正(周DM): ムキムキマン会話(紹介・会話内クイズ)中は勝負を
  // 成立させない。会話ボックスは画面下部だけを覆うため会話中でも手が押せ、
  // 豆知識クイズの周CKブロックと食い違っていた(回数・景品は不変)。
  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) {
    showToast('会話が終わってから勝負してね！');
    return;
  }
  if (getRemainingJankenAttempts() <= 0) {
    mukimukiJankenResultHtml = 'ムキムキマン「きょうは ここまでだ！ また明日 勝負しよう！」';
    renderDiamondShopList();
    return;
  }
  const mine = JANKEN_HANDS.find((h) => h.id === handId) || JANKEN_HANDS[0];
  const his = JANKEN_HANDS[Math.floor(Math.random() * JANKEN_HANDS.length)]!;
  const voice = (id: string) => { if (typeof window.playTakeoVoice === 'function') window.playTakeoVoice(id); };
  if (mine.id === his.id) {
    mukimukiJankenResultHtml = `ムキムキマンは ${his.label}！ あいこだ！「あいこだ！ もう一回いこう！」`;
    voice('mukimuki_janken_draw');
  } else if (mine.beats === his.id) {
    dailyJankenCount++;
    coins += JANKEN_WIN_COINS;
    if (typeof updateCurrencyUI === 'function') updateCurrencyUI();
    mukimukiJankenResultHtml = `ムキムキマンは ${his.label}！ あなたの勝ち！「やるな！ 負けた！ 次はリベンジだ！」 コイン +${JANKEN_WIN_COINS}`;
    voice('mukimuki_janken_win');
    if (typeof SFX !== 'undefined' && typeof SFX.quizCorrect === 'function') SFX.quizCorrect();
  } else {
    dailyJankenCount++;
    mukimukiJankenResultHtml = `ムキムキマンは ${his.label}！ ムキムキマンの勝ち！「俺の勝ちだ！ 筋肉の読みが当たった！」`;
    voice('mukimuki_janken_lose');
  }
  if (typeof saveGame === 'function') saveGame(false);
  renderDiamondShopList(undefined, false, true);
}

function renderShopQuizRow() {
  const remaining = getRemainingQuizAttempts();
  return `
    <div class="shop-item-row">
      <div>
        <div class="shop-item-name">豆知識クイズ</div>
        <div class="shop-item-desc">正解すると コインか えさを もらえるよ (きょうの のこり ${remaining}かい)</div>
      </div>
      <button class="btn shop-buy-btn" id="btn-shop-quiz-start" ${remaining > 0 ? '' : 'disabled aria-label="いどむ（きょうは おわり）"'}>${remaining > 0 ? 'いどむ' : 'きょうは おわり'}</button>
    </div>`;
}

/** 答え合わせに添える豆知識の本文(まなびの鳥居と同じ見せ方。2026/10/14 追加) */
function shopQuizContentHtml(content?: string): string {
  return (typeof quizContentHtml === 'function') ? quizContentHtml(content) : '';
}

/** クイズを開始する。問題は既存の豆知識バンクから自動生成(getRandomQuizQuestion)をそのまま使う */
function openShopQuiz() {
  if (typeof isDiamondShopOpen === 'function' && !isDiamondShopOpen()) return; // 周AZ: 閉店後の残留ボタンでは出題しない
  // 2026/12/26修正(周CK): ムキムキマン会話(会話内クイズ含む)中は重ねて開かない。
  // 会話ボックスは画面下部だけを覆うため会話中でもクイズタブが押せ、残り1回の日に
  // 両方へ答えると1日3回を超えて4回目の報酬が出ていた(回数・報酬は不変)。
  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) {
    showToast('会話が終わってから挑戦してね！');
    return;
  }
  if (getRemainingQuizAttempts() <= 0) {
    showToast('きょうは もう挑戦したよ。また 明日ためそう！');
    return;
  }
  const quiz = (typeof getRandomQuizQuestion === 'function') ? getRandomQuizQuestion() : null;
  if (!quiz) return;

  const modal    = document.getElementById('shop-quiz-modal')!;
  const titleEl  = document.getElementById('shop-quiz-title')!;
  const qEl      = document.getElementById('shop-quiz-question')!;
  const optsEl   = document.getElementById('shop-quiz-options')!;
  const resultEl = document.getElementById('shop-quiz-result')!;
  const closeBtn = document.getElementById('btn-shop-quiz-close')!;
  // 2026/12/25修正(周AP): 出題画面を出せるときだけ挑戦回数を消費する。
  // 以前は要素が無い環境でも回数だけ減って保存されていた。
  if (!modal || !qEl || !optsEl) return;
  // 2026/12/25修正(周AZ): 出題中に重ねて開かない(モーダル裏の焦点から
  // 「いどむ」を再実行すると問題が差し替わっていた)。回数の消費は
  // 会話内クイズと同じく答えた時点へ移す。出題直後に再読み込み・閉店で
  // 中断しても、答えていない挑戦回数が消えない(1日3回・報酬は不変)。
  if (modal.style.display === 'flex') return;

  titleEl.textContent  = '豆知識クイズ';
  // 2026/12/03 追加(co): 問題文の前に問いかけ行を出す(回廊と同じ。問題文自体は説明文のまま)。
  qEl.innerHTML      = (typeof quizQuestionHtml === 'function') ? quizQuestionHtml(quiz.question) : escapeHtml(quiz.question);
  resultEl.style.display  = 'none';
  closeBtn.style.display  = 'none';
  optsEl.style.display    = 'grid';
  optsEl.innerHTML = quiz.options.map((opt: any, i: number) =>
    `<button class="btn quiz-option-btn" data-idx="${i}">${escapeHtml(opt)}</button>`
  ).join('');
  modal.style.display = 'flex';

  // 2026/12/25修正(周AP): 選択肢は once + 非表示で守っていたが、報酬付与
  // そのものにも1回だけのガードを置く(隠し部屋クイズと同じ考え方)。
  let shopQuizAnswered = false;
  optsEl.querySelectorAll('button[data-idx]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (shopQuizAnswered) return;
      // 2026/12/26修正(周CP): 閉店・場面遷移で閉じた後の残留選択肢では
      // 回数を消費せず報酬も出さない
      if (modal.style.display !== 'flex') return;
      shopQuizAnswered = true;
      // 2026/12/25修正(周BQ・日付境界): 出題画面を開いたまま日付をまたいで
      // 答えると前日分に数えられ、その直後に当日分が丸ごと戻って1回多く
      // 挑戦できた(会話内クイズの周BD修正の横展開)。数える前に日付の
      // 繰り越しを反映し、答えた日の分として数える(1日3回・報酬は不変)。
      // 2026/12/26修正(周DM): 答えた時点で残り0なら数えず報酬も出さない
      // (会話内クイズの周CK防御と同系統。出題後に別の入口で使い切った場合に
      // 1日3回を超えないための防御。回数・報酬は不変)。
      if (getRemainingQuizAttempts() <= 0) {
        optsEl.style.display = 'none';
        resultEl.style.display = 'block';
        closeBtn.style.display = 'inline-block';
        resultEl.innerHTML = 'きょうは もう挑戦したよ。また 明日ためそう！';
        return;
      }
      dailyQuizCount++; // 周AZ: 答えた時点で1回消費し、報酬と一緒に保存する
      const chosen = quiz.options[Number((btn as HTMLElement).dataset.idx)];
      optsEl.style.display = 'none';
      resultEl.style.display = 'block';
      closeBtn.style.display = 'inline-block';

      if (chosen === quiz.correctAnswer) {
        // ランダムでコイン少量 or えさ1個 (2026/08/05: 本人の希望で「ランダムでどちらか」に決定)
        if (Math.random() < 0.5) {
          const coinReward = 15;
          coins += coinReward;
          if (typeof updateCurrencyUI === 'function') updateCurrencyUI();
          resultEl.innerHTML = `せいかい！「${escapeHtml(quiz.correctTitle)}」<br><span style="color:var(--green); font-weight:800;">コイン +${coinReward}</span>${shopQuizContentHtml(quiz.correctContent)}`;
        } else {
          baitCount += 1;
          window.baitCount = baitCount;
          resultEl.innerHTML = `せいかい！「${escapeHtml(quiz.correctTitle)}」<br><span style="color:var(--green); font-weight:800;">えさ +1</span>${shopQuizContentHtml(quiz.correctContent)}`;
        }
        if (typeof SFX !== 'undefined' && typeof SFX.quizCorrect === 'function') SFX.quizCorrect();
      } else {
        resultEl.innerHTML =
          `ざんねん……正解は「${escapeHtml(quiz.correctAnswer)}」だったよ<br>` +
          `<span style="font-size:var(--fs-xs); opacity:0.8;">${escapeHtml(quiz.correctTitle)}</span>${shopQuizContentHtml(quiz.correctContent)}`;
        if (typeof SFX !== 'undefined' && typeof SFX.quizWrong === 'function') SFX.quizWrong();
      }
      if (typeof saveGame === 'function') saveGame(false);
    }, { once: true });
  });

  closeBtn.onclick = () => {
    modal.style.display = 'none';
    renderDiamondShopList(undefined, false, true); // 残り回数の表示を更新(loop58島: ウォレットの入りも付ける)
  };
}

// 2026/12/25修正(周AZ): 豆知識クイズ表示中はキーボード焦点をモーダル内に
// 閉じる(共有クイズモーダルの周S・会話選択肢の周Dと同系統)。以前はTabで
// モーダル裏の店ボタンへ焦点が抜け、購入・ジャンケン・閉店・再出題を
// キーボードで実行できた。矢印/Tabで選択肢を回し、決定キーで選ぶ。
// 出題直後は自動で焦点を当てない(決定キー連打の誤選択防止)。
window.addEventListener('keydown', (e: KeyboardEvent) => {
  const modal = document.getElementById('shop-quiz-modal');
  if (!modal || modal.style.display !== 'flex') return;
  const btns = Array.from(modal.querySelectorAll<HTMLButtonElement>('button'))
    .filter((btn) => {
      if (btn.disabled) return false;
      let el: HTMLElement | null = btn;
      while (el && el !== modal) {
        if (el.style && el.style.display === 'none') return false;
        el = el.parentElement;
      }
      return true;
    });
  if (!btns.length) return;
  const key = e.key.toLowerCase();
  if (key === 'arrowup' || key === 'arrowdown' || key === 'arrowleft' || key === 'arrowright' || key === 'tab') {
    e.preventDefault();
    e.stopPropagation();
    const idx = btns.indexOf(document.activeElement as HTMLButtonElement);
    const back = key === 'arrowup' || key === 'arrowleft' || (key === 'tab' && e.shiftKey);
    const next = idx < 0 ? (back ? btns[btns.length - 1] : btns[0])
      : btns[(idx + (back ? btns.length - 1 : 1)) % btns.length];
    next?.focus();
    if (typeof SFX !== 'undefined' && typeof SFX.cursor === 'function') SFX.cursor();
    return;
  }
  if (['z', 'enter', ' '].includes(key)) {
    e.preventDefault();
    e.stopPropagation();
    const focused = document.activeElement as HTMLButtonElement | null;
    if (focused && btns.includes(focused)) focused.click();
  }
});

/* ---------------------------------------------------------
   ムキムキマンの会話内クイズ (2026/12/05 追加: 会話選択肢パイロット⑤)
   ショップを開いたとき、初回紹介を見終わっていて、その日まだ声をかけて
   いなければ、会話の中で栄養の「比べるクイズ」を1問出す。
   挑戦回数(1日3回)は既存の豆知識クイズと共用し、正解のご褒美は えさ+1
   (設計のホワイトリスト範囲内)。「また今度」は回数を消費しない。
   出題した日は storyFlags に残す(任意項目。旧セーブは未設定=未実施として動く)。
   栄養の割り当ては stomach.ts の判定(魚介の主な栄養=タンパク質、ごはん=炭水化物、
   果物=ビタミン、肉はビタミンが不足しがち)に合わせている。
--------------------------------------------------------- */
interface DiamondChatQuizQuestion {
  prompt: string;
  correct: string;
  wrong: string;
  explain: string;
}
const DIAMOND_CHAT_QUIZ_QUESTIONS: DiamondChatQuizQuestion[] = [
  { prompt: '魚に多くて、ごはんに少ない栄養はどっち？', correct: 'たんぱく質', wrong: '炭水化物', explain: '魚はたんぱく質が豊富。ごはんは炭水化物が中心なんだ。' },
  { prompt: '野菜や果物に多くて、お肉に少ない栄養はどっち？', correct: 'ビタミン', wrong: 'たんぱく質', explain: '野菜や果物はビタミンたっぷり。お肉はビタミンCが少なめなんだ。' },
  { prompt: 'お豆腐に多くて、ごはんに少ない栄養はどっち？', correct: 'たんぱく質', wrong: 'ビタミン', explain: 'お豆腐は大豆からできていて、たんぱく質が豊富だよ。' },
];
(window as any).DIAMOND_CHAT_QUIZ_QUESTIONS = DIAMOND_CHAT_QUIZ_QUESTIONS;

/** ムキムキマンの会話内クイズの会話行を組み立てる(選ぶまで会話が止まる選択肢行を含む) */
function getDiamondShopChatQuizLines(): any[] {
  // 2026/12/26修正(周CP): 声かけ時点の冒険を覚える。会話中に設定から
  // セーブを復元して冒険が置き換わっていたら、置き換え後の冒険の
  // 回数を消費せず報酬も付けない(1日3回・報酬は不変)。
  // loadGame は storyFlags の実体を差し替えるため同一性で照合できる。
  const offeredStoryFlags = (typeof storyFlags !== 'undefined') ? storyFlags : null;
  const q = DIAMOND_CHAT_QUIZ_QUESTIONS[Math.floor(Math.random() * DIAMOND_CHAT_QUIZ_QUESTIONS.length)]!;
  const answers = Math.random() < 0.5 ? [q.correct, q.wrong] : [q.wrong, q.correct];
  const answerOptions = answers.map(ans => {
    const isCorrect = ans === q.correct;
    return {
      label: ans,
      correct: isCorrect,
      onChoose: () => {
        // 挑戦回数は豆知識クイズと共用(答えた時点で1回消費)。「また今度」は消費しない
        // 2026/12/25 修正(周BD・日付境界): 会話を開いたまま日付をまたいで答えると
        // 前日分に数えられ、その直後に当日分が丸ごと戻って1回多く挑戦できた。
        // 数える前に日付の繰り越しを反映し、答えた日の分として数える。
        // 2026/12/26修正(周CK): 声かけ後に別の入口で回数を使い切っていたら
        // 数えず報酬も出さない(1日3回の上限を並行入口で超えないための防御。
        // 声かけ日の記録だけは残す)。
        if (offeredStoryFlags && (typeof storyFlags === 'undefined' || storyFlags !== offeredStoryFlags)) return;
        if (getRemainingQuizAttempts() <= 0) {
          if (typeof saveGame === 'function') saveGame(false);
          return;
        }
        dailyQuizCount++;
        // 2026/12/25 修正(周T): 報酬を足してから保存する。先に保存すると、
        // 正解直後に閉じたとき回数だけ消費して えさが消えていた。
        if (isCorrect) {
          baitCount += 1;
          (window as any).baitCount = baitCount;
        }
        if (typeof saveGame === 'function') saveGame(false);
      },
      lines: isCorrect
        ? [
            { name: 'ムキムキマン', text: `せいかい！ ${q.explain}` },
            { name: 'ムキムキマン', text: 'よく知ってるな！ ご褒美に えさを1つ あげよう。筋肉も喜んでるぞ！' },
          ]
        : [
            { name: 'ムキムキマン', text: `ざんねん、正解は「${q.correct}」。${q.explain}` },
            { name: 'ムキムキマン', text: '覚えておくと、戦いの弱点さがしにも役立つよ。' },
          ],
    };
  });
  return [
    { name: 'ムキムキマン', text: 'おう、来てくれた記念に クイズを1問 出そう！ 栄養の比べっこだ！' },
    {
      choiceTitle: 'ムキムキマンの クイズ',
      choicePrompt: q.prompt,
      choice: [
        ...answerOptions,
        { label: 'また今度',
          // 2026/12/25修正(周AZ): 断った日を保存する。以前は声かけ日の記録が
          // 保存されず、再読み込みすると同じ日にまた声をかけていた。
          // 答えずに中断した場合は記録が残らず、再び声がかかる(従来どおり)。
          onChoose: () => { if (typeof saveGame === 'function') saveGame(false); },
          lines: [
          { name: 'ムキムキマン', text: 'おう、また今度だな！ クイズはいつでも ここで待ってるぞ！' },
        ]},
      ],
    },
  ];
}
(window as any).getDiamondShopChatQuizLines = getDiamondShopChatQuizLines;

/** ショップを開いたときの声かけ判定: 初回紹介済み・その日未実施・挑戦回数が残っているときだけ出す */
function maybeOfferDiamondShopChatQuiz(): void {
  if (typeof showDialogue !== 'function' || typeof STORY === 'undefined') return;
  if (typeof storyFlags === 'undefined' || !storyFlags || !storyFlags.seenDiamondShopMerchantIntro) return;
  const todayKey = (typeof getGameDayKey === 'function') ? getGameDayKey() : new Date().toDateString();
  // 出題日の記録キーは旧セーブ互換のため従来の名前のまま使う(画面には出ない)
  if (((storyFlags as any).squidChatQuizOfferedDay || '') >= todayKey && (storyFlags as any).squidChatQuizOfferedDay) return; // 2026/12/09: 時計を戻しても再提示しない
  if (getRemainingQuizAttempts() <= 0) return;
  (storyFlags as any).squidChatQuizOfferedDay = todayKey;
  showDialogue(getDiamondShopChatQuizLines());
}

/**
 * つりざお(3段階)・えさの購入欄を組み立てる (2026/08/04 追加)。
 * つりざおは持っている最高段階の1つ上だけを「つぎの段階」として表示し、
 * 買うと今の段階を置き換える(下位互換のえさ・釣果はそのまま)。
 * 2026/12/09 変更(ユーザー決定): 1段階目はタケオのプレゼントで入手するため店では売らない。
 * 2・3段階目は料金(600/2500コイン)とステージクリア条件(9/14)つきで、未解放の間は
 * 条件だけを表示して買えなくする。
 */
function renderFishingGearShopRows() {
  let rows = '';
  const nextTier = fishingRodTier + 1;
  // 2026/12/09 追加: 効果は数値で明記する(ユーザー承認「釣りの効果もしっかり書いておいてほしい」)
  const effectTextOf = (t: number) => (typeof window.getFishingRodEffectText === 'function') ? window.getFishingRodEffectText(t) : '';
  if (fishingRodTier <= 0) {
    rows += `
      <div class="shop-item-row shop-fishing-row">
        <div>
          <div class="shop-item-name">つりざお 1段階目（はじめて）</div>
          <div class="shop-item-desc">最初のつりざおはタケオにもらえるよ。島でタケオに相談してみてね<br>効果：${effectTextOf(1)}</div>
        </div>
      </div>`;
  } else if (nextTier < FISHING_ROD_TIERS.length) {
    const rod = FISHING_ROD_TIERS[nextTier]!;
    const unlocked = (typeof isFishingRodTierUnlocked === 'function') ? isFishingRodTierUnlocked(nextTier) : true;
    if (unlocked) {
      rows += `
      <div class="shop-item-row shop-fishing-row">
        <div>
          <div class="shop-item-name">${rod.name}</div>
          <div class="shop-item-desc">効果：${effectTextOf(nextTier)}（えさ${rod.bundledBait}こ 付属）</div>
        </div>
        ${renderPurchaseButton('btn-buy-rod', rod.price, `${rod.price}コインで買う`)}
      </div>`;
    } else {
      rows += `
      <div class="shop-item-row shop-fishing-row">
        <div>
          <div class="shop-item-name">${rod.name}</div>
          <div class="shop-item-desc">ステージ${rod.unlockStage}クリア後に買えるよ（${rod.price}コイン・えさ${rod.bundledBait}こ 付属）<br>効果：${effectTextOf(nextTier)}</div>
        </div>
        <button class="btn shop-buy-btn shop-buy-btn-unaffordable" id="btn-buy-rod" disabled>ステージ${rod.unlockStage}クリア後</button>
      </div>`;
    }
  } else {
    rows += `
      <div class="shop-item-row shop-fishing-row">
        <div>
          <div class="shop-item-name">つりざお 3段階目（伝説）</div>
          <div class="shop-item-desc">もう さいこう段階の つりざおを 持っているよ！<br>効果：${effectTextOf(fishingRodTier)}</div>
        </div>
      </div>`;
  }
  if (fishingRodTier > 0) {
    rows += `
      <div class="shop-item-row shop-fishing-row">
        <div>
          <div class="shop-item-name">えさ (${BAIT_REFILL_AMOUNT}こ入り)</div>
          <div class="shop-item-desc">釣りに使うえさ (のこり ${baitCount}こ)</div>
        </div>
        ${renderPurchaseButton('btn-buy-bait', BAIT_REFILL_PRICE, `${BAIT_REFILL_PRICE}コインで買う`, 'coins', '', shopPurchaseCapNote(baitCount, BAIT_REFILL_AMOUNT))}
      </div>`;
    // 2026/12/09 追加(店の品揃えパワーアップ): ステージ9に着いたら「とくせいえさ」も並べる。
    // つりざおの段階表示(戦闘UI担当)には触れない。
    if (typeof isStageReachedNo === 'function' && isStageReachedNo(9)) {
      const premiumCount = (typeof consumables !== 'undefined') ? (consumables.premiumBait || 0) : 0;
      rows += `
      <div class="shop-item-row shop-fishing-row">
        <div>
          <div class="shop-item-name">とくせいえさ (${PREMIUM_BAIT_REFILL_AMOUNT}こ入り)${shopNewBadge(9)}</div>
          <div class="shop-item-desc">レアな魚(ブリ・マグロ)が出やすくなる えさ。持っていると先に使うよ (のこり ${premiumCount}こ)</div>
        </div>
        ${renderPurchaseButton('btn-buy-premium-bait', PREMIUM_BAIT_REFILL_PRICE, `${PREMIUM_BAIT_REFILL_PRICE}コインで買う`, 'coins', '', shopPurchaseCapNote(premiumCount, PREMIUM_BAIT_REFILL_AMOUNT))}
      </div>`;
    }
  }
  return rows;
}

function bindFishingGearShopButtons() {
  const rodBtn = document.getElementById('btn-buy-rod')!;
  if (rodBtn) rodBtn.addEventListener('click', buyFishingRod);
  const baitBtn = document.getElementById('btn-buy-bait')!;
  if (baitBtn) baitBtn.addEventListener('click', buyBait);
  const premiumBaitBtn = document.getElementById('btn-buy-premium-bait')!;
  if (premiumBaitBtn) premiumBaitBtn.addEventListener('click', buyPremiumBait);
}

function buyFishingRod() {
  const nextTier = fishingRodTier + 1;
  const rod = FISHING_ROD_TIERS[nextTier];
  if (!rod) return;
  // 2026/12/09 変更: 1段階目はタケオのプレゼント専用。2・3段階目はステージクリア条件つき。
  if (nextTier <= 1) {
    showToast('最初のつりざおはタケオにもらえるよ！');
    return;
  }
  if (typeof isFishingRodTierUnlocked === 'function' && !isFishingRodTierUnlocked(nextTier)) {
    showToast(`ステージ${rod.unlockStage}クリア後に買えるようになるよ！`);
    if (shopDialogueEl) shopDialogueEl.textContent = `その竿は、ステージ${rod.unlockStage}をクリアしたら売れるようになるよ。`;
    triggerSweetPotatoReaction('sad');
    return;
  }
  if (coins < rod.price) {
    showToast('コインが たりないよ！');
    if (shopDialogueEl) shopDialogueEl.textContent = 'あちゃー、コインが たりないみたいだね……';
    triggerSweetPotatoReaction('sad');
    return;
  }
  // 2026/12/20: 確認はどうぐやの確認画面1回だけ。ここでは二度目の
  // ダイアログを出さず、そのまま買う(条件は上で再チェック済み)。
  {
    coins -= rod.price;
    if (typeof SFX !== 'undefined' && typeof SFX.coin === 'function') SFX.coin(); // 2026/12/04 SE監査: 売買の成立音(他のコイン場面と同じ)
    fishingRodTier = nextTier;
    baitCount += rod.bundledBait;
    window.fishingRodTier = fishingRodTier;
    window.baitCount = baitCount;
    updateCurrencyUI();
    // 2026/12/09 追加(ユーザー承認): ランクアップの瞬間。購入が成立した時だけ、
    // ファンファーレと桜餅の反応で「ランクアップ！」を伝える。
    // 失敗・条件未達では出さない(上の分岐で return 済み)。既に上位竿を持つセーブでも出ない。
    if (typeof SFX !== 'undefined' && typeof SFX.fanfare === 'function') SFX.fanfare();
    if (typeof window.applyFishingRodTierVisual === 'function') window.applyFishingRodTierVisual(fishingRodTier);
    if (typeof updateFishUI === 'function') updateFishUI();
    showToast(`🎣 ランクアップ！ ${rod.name} を 手に入れた！`, { duration: 3600 });
    if (shopDialogueEl) shopDialogueEl.textContent = nextTier >= 3
      ? 'ランクアップだね！ でんせつの竿だよ……！ 虹色に光る糸で、すごい魚が つれそうだね！'
      : 'ランクアップだね！ 青い竿に銀のリール、その竿なら いい魚が つれそうだね！';
    triggerSweetPotatoReaction('happy');
    if (typeof saveGame === 'function') saveGame(false);
    renderItemShopList('btn-buy-rod');
  }
}

function buyBait() {
  if (shopPurchaseCapNote(baitCount, BAIT_REFILL_AMOUNT)) {
    showToast('えさは上限まで持っているよ！');
    if (shopDialogueEl) shopDialogueEl.textContent = 'それ以上は持てないみたいだね。使ったら、また買えるよ！';
    triggerSweetPotatoReaction('sad');
    return;
  }
  if (coins < BAIT_REFILL_PRICE) {
    showToast('コインが たりないよ！');
    if (shopDialogueEl) shopDialogueEl.textContent = 'あちゃー、コインが たりないみたいだね……';
    triggerSweetPotatoReaction('sad');
    return;
  }
  coins -= BAIT_REFILL_PRICE;
  if (typeof SFX !== 'undefined' && typeof SFX.coin === 'function') SFX.coin(); // 2026/12/04 SE監査: 売買の成立音(他のコイン場面と同じ)
  baitCount += BAIT_REFILL_AMOUNT;
  window.baitCount = baitCount;
  updateCurrencyUI();
  showToast(`えさを ${BAIT_REFILL_AMOUNT}こ 手に入れた！`);
  if (shopDialogueEl) shopDialogueEl.textContent = '新鮮なえさだよ、釣れるといいね！';
  triggerSweetPotatoReaction('happy');
  if (typeof saveGame === 'function') saveGame(false);
  renderItemShopList('btn-buy-bait');
}

// 2026/12/09 追加(店の品揃えパワーアップ): とくせいえさを買う(ステージ9〜)
function buyPremiumBait() {
  if (typeof isStageReachedNo === 'function' && !isStageReachedNo(9)) return;
  if (shopPurchaseCapNote((typeof consumables !== 'undefined') ? (consumables.premiumBait || 0) : 0, PREMIUM_BAIT_REFILL_AMOUNT)) {
    showToast('とくせいえさは上限まで持っているよ！');
    if (shopDialogueEl) shopDialogueEl.textContent = 'それ以上は持てないみたいだね。使ったら、また買えるよ！';
    triggerSweetPotatoReaction('sad');
    return;
  }
  if (coins < PREMIUM_BAIT_REFILL_PRICE) {
    showToast('コインが たりないよ！');
    if (shopDialogueEl) shopDialogueEl.textContent = 'あちゃー、コインが たりないみたいだね……';
    triggerSweetPotatoReaction('sad');
    return;
  }
  coins -= PREMIUM_BAIT_REFILL_PRICE;
  if (typeof SFX !== 'undefined' && typeof SFX.coin === 'function') SFX.coin();
  if (typeof consumables !== 'undefined') consumables.premiumBait = (consumables.premiumBait || 0) + PREMIUM_BAIT_REFILL_AMOUNT;
  updateCurrencyUI();
  showToast(`とくせいえさを ${PREMIUM_BAIT_REFILL_AMOUNT}こ 手に入れた！`);
  if (shopDialogueEl) shopDialogueEl.textContent = 'レアな魚が よってくる えさだよ。いい釣果を期待してるね！';
  triggerSweetPotatoReaction('happy');
  if (typeof saveGame === 'function') saveGame(false);
  renderItemShopList('btn-buy-premium-bait');
}

function buyPotion() {
  const current = (typeof consumables !== 'undefined') ? consumables.potion : 0;
  const onCredit = coins < POTION_PRICE;
  const count = shopBulkCount(POTION_PRICE, current, true);
  if (count <= 0) { shopBulkFail(POTION_PRICE, current, true); return; }
  coins -= POTION_PRICE * count;
  if (typeof SFX !== 'undefined' && typeof SFX.coin === 'function') SFX.coin(); // 2026/12/04 SE監査: 売買の成立音(他のコイン場面と同じ)
  if (typeof consumables !== 'undefined') consumables.potion += count;
  updateCurrencyUI();
  showToast('きずぐすりを ' + count + 'こ 買った！' + (onCredit ? '（ツケ）' : ''));
  if (shopDialogueEl) shopDialogueEl.textContent = onCredit
    ? 'ツケにしておくね。無理せず、また稼いだら返してね！'
    : 'まいど！ だいじに つかってね！';
  triggerSweetPotatoReaction('happy');
  if (typeof saveGame === 'function') saveGame(false);
  renderItemShopList('btn-buy-potion');
}

function buyRevive() {
  const current = (typeof consumables !== 'undefined') ? consumables.revive : 0;
  const count = shopBulkCount(REVIVE_PRICE, current);
  if (count <= 0) { shopBulkFail(REVIVE_PRICE, current); return; }
  coins -= REVIVE_PRICE * count;
  if (typeof SFX !== 'undefined' && typeof SFX.coin === 'function') SFX.coin(); // 2026/12/04 SE監査: 売買の成立音(他のコイン場面と同じ)
  if (typeof consumables !== 'undefined') consumables.revive += count;
  updateCurrencyUI();
  showToast('ふっかつのくすりを ' + count + 'こ 買った！');
  if (shopDialogueEl) shopDialogueEl.textContent = 'いざという時のお守りだよ。持っておいて損はないさ！';
  triggerSweetPotatoReaction('happy');
  if (typeof saveGame === 'function') saveGame(false);
  renderItemShopList('btn-buy-revive');
}

/** MPのくすりを購入する (2026/08/14 追加: 「みんなMP回復もほしい」との要望から) */
function buyMpPotion() {
  const current = (typeof consumables !== 'undefined') ? consumables.mpPotion : 0;
  const count = shopBulkCount(MP_POTION_PRICE, current);
  if (count <= 0) { shopBulkFail(MP_POTION_PRICE, current); return; }
  coins -= MP_POTION_PRICE * count;
  if (typeof SFX !== 'undefined' && typeof SFX.coin === 'function') SFX.coin(); // 2026/12/04 SE監査: 売買の成立音(他のコイン場面と同じ)
  if (typeof consumables !== 'undefined') consumables.mpPotion += count;
  updateCurrencyUI();
  showToast('MPのくすりを ' + count + 'こ 買った！');
  if (shopDialogueEl) shopDialogueEl.textContent = 'とくぎを たくさん つかいたい時に どうぞ！';
  triggerSweetPotatoReaction('happy');
  if (typeof saveGame === 'function') saveGame(false);
  renderItemShopList('btn-buy-mp-potion');
}

function openItemShop() {
  // 2026/12/26修正(周DR): 未解放では入店しない(入店確認側のガードと二重。
  // セーブ置き換えで未解放の冒険へ替わった直後の残留経路・デコ画面の
  // 店ボタン経路対策。ダイヤショップ周DMと統一。解放条件は不変)。
  if (typeof isItemShopUnlocked === 'function' && !isItemShopUnlocked()) return;
  ensureShopRenderer(); // 2026/12/04: 初めての入店でだけ共用レンダラーを作る(遅延生成)
  document.getElementById('island-overlay')!.style.display = 'none';
  shopScreenEl.style.display = 'block';
  applyShopTheme('item');
  resizeShopCanvas();
  itemShopTab = 'buy'; itemShopScreen = 'entry'; itemShopPage = 0; pendingShopBuy = null; // 入店するたびに入口画面から
  // 2026/12/09 追加(店の品揃えパワーアップ): 節目に着いた直後の入店では新入荷を一言添える
  const hasNewArrivals = markShopAssortmentSeen();
  renderItemShopList();
  shopDialogueEl.textContent = hasNewArrivals
    ? '新しい品が入ったよ！「新入荷」の印がついてるから見てみて！'
    : ((() => { const entry = SWEET_POTATO_LINES.filter((l) => !l.startsWith('また きてね')); return entry[Math.floor(Math.random() * entry.length)] ?? ''; })());
  triggerSweetPotatoReaction('talk');
  if (typeof playBgm === 'function') playBgm(BGM_PATHS.shop);
  // 2026/08/11 追加: dpad/はなすボタンがショップ画面の上にも浮いて出てしまうため隠す
  const mc = document.getElementById('mobile-controls')!; if (mc) mc.style.display = 'none';
  const ma = document.getElementById('mobile-action')!;   if (ma) ma.style.display = 'none';
  // 2026/08/17 追加: 3Dシーンのカメラ任せだと環境差で顔が隠れることがあるため、
  // 確実に見える顔アイコンを別途セットする(「顔が隠れる」問題の根本対応)
  setShopNpcPortrait('shop-npc-portrait-img', 'sweetpotato', (typeof buildSweetPotatoNPC === 'function') ? buildSweetPotatoNPC : null);

  // 2026/08/14 追加: どうぐやに初めて入ったときだけ、桜餅が自己紹介+お店の説明をしてくれる
  if (typeof storyFlags !== 'undefined' && !storyFlags.seenItemShopMerchantIntro
      && typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined') {
    showDialogueOnce('seenItemShopMerchantIntro', STORY.itemShopMerchantIntro);
  }
  if (typeof storyFlags !== 'undefined' && storyFlags.sweetPotatoJoined
      && !storyFlags.seenSweetPotatoIslandAfterJoin
      && typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined' && STORY.sweetPotatoIslandAfterJoin) {
    showDialogueOnce('seenSweetPotatoIslandAfterJoin', STORY.sweetPotatoIslandAfterJoin);
  }
}

/**
 * ショップNPCの顔アイコンを固定表示の<img>にセットする共通ヘルパー (2026/08/17 追加)。
 * 既存のgetPortraitIconUrl()(会話ウィンドウの顔アイコンと同じ仕組み)をそのまま流用し、
 * 3Dシーンのカメラ位置に関係なく確実に顔が見えるようにする。
 * @param {string} imgId - 対象<img>のid
 * @param {string} cacheKey - getPortraitIconUrlのキャッシュキー
 * @param {function|null} buildModelFn - NPCモデルを作る関数
 */
function setShopNpcPortrait(imgId: string, cacheKey: string, buildModelFn: (() => any) | null) {
  const imgEl = document.getElementById(imgId)! as HTMLImageElement | null;
  if (!imgEl || typeof getPortraitIconUrl !== 'function' || !buildModelFn) return;
  try {
    const url = getPortraitIconUrl(cacheKey, buildModelFn);
    if (url) {
      imgEl.src = url;
      imgEl.style.display = 'block';
    }
  } catch (e) { /* 取得に失敗しても顔アイコンが出ないだけで、ショップ自体は続行する */ }
}

function closeItemShop() {
  // 2026/12/25修正(周AI): 確認は暗幕なしで店のボタンも押せるため、売却確認を
  // 開いたまま店を閉じると確認だけ残り、閉店後に売却が成立していた(村の店と統一)。
  // あわせて、閉店直後はその場に立ったままでも入店確認を出し直さない
  // (離れるか、はなす/Zを押すと従来どおり聞き直す)。
  if (typeof closeConfirmDialog === 'function') closeConfirmDialog('equip-sell-confirm');
  pendingShopBuy = null;
  shopPromptAnswered = true;
  shopScreenEl.style.display = 'none';
  // 2026/12/10 修正: 島を出たあとに閉じ処理が走っても島オーバーレイを再表示しない
  if (typeof islandOverlayOpen === 'undefined' || islandOverlayOpen) {
    document.getElementById('island-overlay')!.style.display = 'block';
  }
  itemShopCooldownUntil = performance.now() + 1500; // 閉じた直後に再入店しないように
  if (typeof playBgm === 'function') playBgm(BGM_PATHS.island);
  const mc = document.getElementById('mobile-controls')!; if (mc) mc.style.removeProperty('display');
  const ma = document.getElementById('mobile-action')!;   if (ma) ma.style.removeProperty('display');
}
document.getElementById('btn-shop-exit')!.addEventListener('click', closeItemShop);

/**
 * 2026/12/26修正(周CR・村の店/屋台と共通のセーブ置き換え境界):
 * セーブ競合控え復元・ファイル読み込みで冒険が置き換わったら、置き換え前の
 * どうぐや(個数確認・売却確認)を畳む。開いたまま復元すると、置き換え前の
 * 所持数・装備で組んだ確認が置き換え後の冒険で成立し得た。閉店経路は
 * 売却確認の取消つき(closeItemShop)。価格・売却価格・上限は変えない。
 */
function resetItemShopForSaveRestore(): void {
  // 2026/12/26修正(周DR): 入店確認(item-shop)も畳む。近づいて確認を出した
  // まま置き換わると、置き換え後の冒険で未解放でも「はい」で入店できた
  // (ダイヤショップ周CTの入店確認の畳みと統一)。
  if (typeof closeConfirmDialog === 'function') closeConfirmDialog('item-shop');
  pendingShopBuy = null;
  if (shopScreenEl && shopScreenEl.style.display === 'block') closeItemShop();
  else if (typeof closeConfirmDialog === 'function') closeConfirmDialog('equip-sell-confirm');
}
window.resetItemShopForSaveRestore = resetItemShopForSaveRestore;

window.shopRenderer = shopRenderer;
window.shopScene    = shopScene;
window.shopCamera   = shopCamera;
window.updateSweetPotatoIdle = updateSweetPotatoIdle;

/* ---------------------------------------------------------
   ダイヤショップ (2026/08/02 追加。ステージ4クリアで解放。
   店主ムキムキマンが、ダイヤ限定の特別なアイテムを売っている。
   2026/12/02 刷新: ダイヤを高額な特別な通貨にするため値上げし、商品を5つにした
   2026/12/03 追加(cz): 限定かざりもの「ウィルオウィスプ」を1つ追加し、商品は6つになった)
--------------------------------------------------------- */
const DIAMOND_SHOP_POS = { x: 0, z: -6.6 }; // 2026/08/05修正: (-4.3,-4.2)→(0,-6.6)。ガチャの真下から噴水の裏(やや遠め)へ移動し、三角形の配置にした
let diamondShopCooldownUntil   = 0;
let diamondShopPromptAnswered  = false;
const diamondShopListEl = document.getElementById('diamond-shop-list')!;
const diamondShopScreenEl   = document.getElementById('diamond-shop-screen')!;
const diamondShopDialogueEl = document.getElementById('diamond-shop-dialogue')!;
const btnDiamondShopExit = document.getElementById('btn-diamond-shop-exit')!;
const diamondShopCanvas   = document.getElementById('diamond-shop-canvas')!;
const diamondShopUiReady = !!(diamondShopCanvas && diamondShopListEl && diamondShopScreenEl && diamondShopDialogueEl && btnDiamondShopExit);

// 2026/12/03 共用化(cu): ダイヤショップ専用のレンダラー・シーンは作らない。
// どうぐやと共用のレンダラー・シーン・カメラを使い、開くときに applyShopTheme('diamond') で
// 色・NPC・カメラを切り替える(テーマ表はファイル上部の SHOP_THEMES)。
// window への公開は main.ts の animate() が使うため残す。
let diamondShopScene: any = shopScene;
let diamondShopCamera: any = shopCamera;
// 2026/12/04: レンダラーの遅延生成に合わせ、読み込み直後は null。ensureShopRenderer() が作った時点で入る。
let diamondShopRenderer: any = null;

let mukimukiShopIdleTime = 0;
let mukimukiShopBlinkTimer = 3.5;
let mukimukiShopBlinkRemaining = 0;
/** 店主ムキムキマンの待機アニメ (ダイヤショップ・食材合成屋共通。滑らかな上下動+腕のゆらめき+まばたき) */
function updateMukimukiShopIdle(dt: number) {
  if (!diamondShopScene || !diamondShopUiReady) return;
  mukimukiShopIdleTime += dt;
  const npc = currentShopNpc;
  if (!npc || !npc.userData || !npc.userData.isMukimukiMan) return;
  // 踏み台の上に立つ基準の高さを足す。上下動は半周期接地して速度が跳ぶ形をやめ、
  // 滑らかな包絡にする(最大の高さ0.06と上下1往復の周期は従来の店主と同じ)
  npc.position.y = SHOP_NPC_BASE_Y
    + (0.5 - 0.5 * Math.cos(mukimukiShopIdleTime * 2.4)) * 0.06;
  if (npc.userData.armR) npc.userData.armR.rotation.x = Math.sin(mukimukiShopIdleTime * 1.8) * 0.12 - 0.1;
  if (npc.userData.armL) npc.userData.armL.rotation.x = Math.cos(mukimukiShopIdleTime * 1.5) * 0.08;
  const mukimukiHead = npc.userData.headGroup;
  if (mukimukiHead) mukimukiHead.rotation.x = Math.sin(mukimukiShopIdleTime * 1.5) * 0.03;
  if (typeof npc.userData.setBlink === 'function') {
    if (mukimukiShopBlinkRemaining > 0) {
      mukimukiShopBlinkRemaining -= dt;
      if (mukimukiShopBlinkRemaining <= 0) npc.userData.setBlink(false);
    } else {
      mukimukiShopBlinkTimer -= dt;
      if (mukimukiShopBlinkTimer <= 0) {
        npc.userData.setBlink(true);
        mukimukiShopBlinkRemaining = 0.15;
        mukimukiShopBlinkTimer = 3.0 + Math.random() * 3.0;
      }
    }
  }
}

function resizeDiamondShopCanvas() {
  // 2026/12/03 共用化(cu): 3つの店のリサイズはすべて共用レンダラーのものに集約した。
  resizeSharedShopCanvas();
}
window.addEventListener('resize', resizeDiamondShopCanvas);

// 店主ムキムキマンのセリフ
const DIAMOND_SHOP_LINES = [
  'おう！ いらっしゃい！ ここはダイヤ専門の特別なお店だぞ！',
  'いい買い物だ！ 筋肉みたいに輝いてる！',
  'ダイヤはなかなか手に入らないから、ここぞという時に使ってくれ！',
  '暇な時はジャンケン勝負でもどうだ？ 本気でいくぞ！',
  'また来いよ！ ムキムキマンでした！',
];

function showDiamondShopConfirm() {
  if (!diamondShopUiReady) return;
  // 2026/12/26修正(周DM): 未解放では入店確認を開かない。近接判定は解放済み
  // のときだけ呼ぶが、残留した確認経路から未解放の冒険で開けないよう守る
  // (解放条件は不変)。
  if (typeof isDiamondShopUnlocked === 'function' && !isDiamondShopUnlocked()) return;
  openConfirmDialog({
    id: 'diamond-shop',
    message: 'ムキムキマン「おう！ ダイヤのお店に来るか？」',
    onYes: () => { openDiamondShop(); },
    onNo:  () => { diamondShopPromptAnswered = true; },
  });
}

function hideDiamondShopConfirm() {
  if (typeof closeConfirmDialog === 'function') closeConfirmDialog('diamond-shop');
}

function updateDiamondShopProximity() {
  if (!diamondShopUiReady) return;
  if (diamondShopScreenEl.style.display === 'block') return;
  // 2026/09/16 修正: どうぐやと同様、未解放時は判定自体をスキップする。
  if (!isDiamondShopUnlocked()) return;
  if (performance.now() < diamondShopCooldownUntil) return;
  const dist = Math.hypot(
    islandPlayer.position.x - DIAMOND_SHOP_POS.x,
    islandPlayer.position.z - DIAMOND_SHOP_POS.z
  );
  if (dist > 2.2) {
    diamondShopPromptAnswered = false;
    if (typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen) hideDiamondShopConfirm();
    return;
  }

  // スマホの「はなす」ボタンや決定キー(Z/Enter/Space)が押されたら、いつでもダイアログを開く
  const keyDown = !!(typeof keys !== 'undefined' && (keys['z'] || keys['enter'] || keys[' ']));
  if (keyDown) {
    diamondShopPromptAnswered = false;
  }

  const isConfirmOpen = typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen;
  if (!isConfirmOpen && !diamondShopPromptAnswered) {
    showDiamondShopConfirm();
  }
}

/**
 * ダイヤショップの画面 (2026/10/23 変更)
 * どうぐやと同じ「タブ → 所持金 → 見出し → 商品の行」の並びにそろえた。以前は見出しの形(青い線)がどうぐやと違い、
 * 買い物とおまけのクイズが1枚に混ざっていた。いまは「買う」と「豆知識クイズ」をタブで分ける。
 */
let diamondShopTab: 'buy' | 'quiz' | 'janken' = 'buy';

/**
 * ダイヤで買う前の確認 (2026/12/03 追加)。
 * ダイヤは貴重な通貨なのに、これまで1タップで即購入だったため、誤タップで
 * 取り返しがつかなかった。共通の確認ダイアログで「買う/やめる」を挟む。
 * コインの買い物は従来どおり確認なし(安価で、連打で買い足す使い方を妨げない)。
 * (2026/12/06 ガチャ削除により、ダイヤの買い物はすべてここで確認する)
 */
function confirmDiamondPurchase(message: string, yesLabel: string, onYes: () => void) {
  // 2026/12/26修正(周DM): ムキムキマン会話中は購入確認を開かない。会話
  // ボックスは画面下部だけを覆うため会話中でも商品が押せ、確認の決定キーと
  // 会話送りが同じキーで二重に走り得た(豆知識クイズの周CKと同系統。
  // 価格・商品は不変)。確認表示中に会話が割り込んだ場合も購入しない。
  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) {
    showToast('会話が終わってから買ってね！');
    return;
  }
  const guardedOnYes = () => {
    if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return;
    onYes();
  };
  if (typeof openConfirmDialog === 'function') {
    // 2026/12/03 修正(QA第1周・C): openConfirmDialog は既に開いているとき false を返す
    // (M3)。汎用ダイアログには全面の暗幕が無く、店のボタンが裏から押せてしまうため、
    // ダイアログ表示中に別のダイヤ商品をタップしても購入だけが黙って消えていた。
    // 購入が二重になることはないが、何も起きないのは分かりにくいので一言出す。
    const opened = openConfirmDialog({ id: 'diamond-shop-buy', message, yesLabel, noLabel: 'やめる', initialFocus: 'no', keyboardFollowsFocus: true, onYes: guardedOnYes }); // 2026/12/10 誤タップ点検: ダイヤ購入は決定キーも「やめる」側を初期実行にする
    if (!opened && typeof showToast === 'function') showToast('いま 確認中だよ');
  } else {
    guardedOnYes();
  }
}

function renderDiamondShopList(justBoughtBtnId?: string, justSwitched = false, justWalletChanged = false) { // loop52島: 買った行だけ印を付ける / loop53島: タブ切替 / loop58島: クイズ後の残り回数・残高だけ印を付ける
  if (!diamondShopUiReady) return;
  // どうぐやと同じく、買い直すたびにスクロールが先頭へ戻らないよう位置を保つ
  const diamondPanel = document.getElementById('diamond-shop-list-panel');
  const prevScrollTop = diamondPanel ? diamondPanel.scrollTop : 0;
  const insuranceCount = (typeof consumables !== 'undefined') ? consumables.catchInsurance : 0;
  // 2026/12/02 追加(ダイヤショップ刷新): けいけんブーストの残り戦数・あまい香りの残り回数
  const expBoostCount = (typeof consumables !== 'undefined') ? (consumables.expBoostBattles || 0) : 0;
  const sweetScentCount = (typeof consumables !== 'undefined') ? (consumables.sweetScent || 0) : 0;
  const remaining = getRemainingQuizAttempts();
  const tabsHtml = `
    <div class="shop-tab-bar">
      <button class="shop-tab-btn ${diamondShopTab === 'buy'  ? 'active' : ''}" id="btn-diamond-shop-tab-buy">ダイヤで買う</button>
      <button class="shop-tab-btn ${diamondShopTab === 'quiz' ? 'active' : ''}" id="btn-diamond-shop-tab-quiz">豆知識クイズ</button>
      <button class="shop-tab-btn ${diamondShopTab === 'janken' ? 'active' : ''}" id="btn-diamond-shop-tab-janken">ジャンケン</button>
    </div>`;
  // 2026/12/09 変更(実機指摘): 所持ダイヤはタブの上に大きく常時表示する (walletHtml)。
  // 2026/12/09 変更(装備レア度の段階分け): 星4装備はステージ10に進んでから買える
  const nutritionEquipUnlocked = typeof isStageCleared === 'function' && isStageCleared(9);
  const nutritionEquipButton = (id: string) => nutritionEquipUnlocked
    ? renderPurchaseButton(id, DIAMOND_NUTRITION_EQUIP_PRICE, `ダイヤ${DIAMOND_NUTRITION_EQUIP_PRICE}こで買う`, 'diamonds')
    : `<button class="shop-buy-btn" disabled>ステージ10で買えるよ</button>`;
  const buyHtml = `
    <div class="shop-item-row shop-section-title">特別装備</div>
    <div class="shop-item-row">
      <div>
        <div class="shop-item-name">栄養の余韻の帽子（星4・頭）</div>
        <div class="shop-item-desc">固有効果「栄養の余韻」と弱点ダメージアップがつく装備。部位を選んで買えるよ（栄養の余韻は協力・対戦では効かない）</div>
      </div>
      ${nutritionEquipButton('btn-buy-nutrition-equip-head')}
    </div>
    <div class="shop-item-row">
      <div>
        <div class="shop-item-name">栄養の余韻の服（星4・服）</div>
        <div class="shop-item-desc">固有効果「栄養の余韻」とHP自動回復がつく装備。部位を選んで買えるよ（栄養の余韻は協力・対戦では効かない）</div>
      </div>
      ${nutritionEquipButton('btn-buy-nutrition-equip-body')}
    </div>
    <div class="shop-item-row">
      <div>
        <div class="shop-item-name">栄養の余韻のくつ（星4・足）</div>
        <div class="shop-item-desc">固有効果「栄養の余韻」とMP自動回復がつく装備。部位を選んで買えるよ（栄養の余韻は協力・対戦では効かない）</div>
      </div>
      ${nutritionEquipButton('btn-buy-nutrition-equip-feet')}
    </div>
    <div class="shop-item-row shop-section-title">けいけんアップ</div>
    <div class="shop-item-row">
      <div>
        <div class="shop-item-name">けいけんブースト</div>
        <div class="shop-item-desc">次の3戦だけ、けいけんちが2倍になる (のこり ${expBoostCount}戦ぶん。協力・アリーナ・対戦では減らない。ゴールドが残っている間はゴールドが先)</div>
      </div>
      ${renderPurchaseButton('btn-buy-exp-boost', DIAMOND_EXP_BOOST_PRICE, `ダイヤ${DIAMOND_EXP_BOOST_PRICE}こで買う`, 'diamonds', '', shopPurchaseCapNote(expBoostCount, (typeof EXP_BOOST_BATTLES === 'number') ? EXP_BOOST_BATTLES : 3))}
    </div>${(typeof isStageReachedNo === 'function' && isStageReachedNo(13)) ? `
    <div class="shop-item-row">
      <div>
        <div class="shop-item-name">けいけんブースト・ゴールド${shopNewBadge(13)}</div>
        <div class="shop-item-desc">次の5戦だけ、けいけんちが3倍になる (のこり ${(typeof consumables !== 'undefined') ? (consumables.expBoostGoldBattles || 0) : 0}戦ぶん。協力・アリーナ・対戦では減らない。ゴールドが先に減る)</div>
      </div>
      ${renderPurchaseButton('btn-buy-exp-boost-gold', DIAMOND_EXP_BOOST_GOLD_PRICE, `ダイヤ${DIAMOND_EXP_BOOST_GOLD_PRICE}こで買う`, 'diamonds', '', shopPurchaseCapNote((typeof consumables !== 'undefined') ? (consumables.expBoostGoldBattles || 0) : 0, (typeof EXP_BOOST_GOLD_BATTLES === 'number') ? EXP_BOOST_GOLD_BATTLES : 5))}
    </div>` : ''}
    <div class="shop-item-row shop-section-title">弁当につめるサポート</div>
    <div class="shop-item-row">
      <div>
        <div class="shop-item-name">もういっかい！</div>
        <div class="shop-item-desc">弁当につめるのに しっぱいしたとき、その場でもう一度 なげなおせる (のこり ${insuranceCount}こ。弁当につめられる戦闘だけ。ゴールドがあるときは先にゴールドを聞く)</div>
      </div>
      ${renderPurchaseButton('btn-buy-catch-insurance', DIAMOND_CATCH_INSURANCE_PRICE, `ダイヤ${DIAMOND_CATCH_INSURANCE_PRICE}こで買う`, 'diamonds', '', shopPurchaseCapNote(insuranceCount, 1))}
    </div>${(typeof isStageReachedNo === 'function' && isStageReachedNo(13)) ? `
    <div class="shop-item-row">
      <div>
        <div class="shop-item-name">もういっかい！ゴールド${shopNewBadge(13)}</div>
        <div class="shop-item-desc">弁当につめるのに しっぱいしたとき、成功率が15ポイント上がって なげなおせる (のこり ${(typeof consumables !== 'undefined') ? (consumables.catchInsuranceGold || 0) : 0}こ。弁当につめられる戦闘だけ。ゴールドがあるときは先にゴールドを聞く)</div>
      </div>
      ${renderPurchaseButton('btn-buy-catch-insurance-gold', DIAMOND_CATCH_INSURANCE_GOLD_PRICE, `ダイヤ${DIAMOND_CATCH_INSURANCE_GOLD_PRICE}こで買う`, 'diamonds', '', shopPurchaseCapNote((typeof consumables !== 'undefined') ? (consumables.catchInsuranceGold || 0) : 0, 1))}
    </div>` : ''}
    <div class="shop-item-row">
      <div>
        <div class="shop-item-name">あまい香り</div>
        <div class="shop-item-desc">次の1回だけ、つめる成功率が上がる (のこり ${sweetScentCount}回ぶん。弁当につめられる戦闘だけ。もういっかい！の投げなおしでは減らない)</div>
      </div>
      ${renderPurchaseButton('btn-buy-sweet-scent', DIAMOND_SWEET_SCENT_PRICE, `ダイヤ${DIAMOND_SWEET_SCENT_PRICE}こで買う`, 'diamonds', '', shopPurchaseCapNote(sweetScentCount, 1))}
    </div>
    <!-- 2026/12/06 変更(宝箱レア度): 家具「ウィルオウィスプ」は金の宝箱入手に移行したため、ダイヤショップの掲載を外した -->`;
  const quizHtml = `
    <div class="shop-wallet-note">きょうの のこり：<strong>${remaining}</strong> かい</div>
    <div class="shop-item-row shop-section-title">おまけの豆知識</div>
    ${renderShopQuizRow()}`;
  const jankenRemaining = getRemainingJankenAttempts();
  const jankenHtml = `
    <div class="shop-wallet-note">きょうの のこり：<strong>${jankenRemaining}</strong> かい</div>
    <div class="shop-item-row shop-section-title">ムキムキマンとジャンケン</div>
    <div class="shop-item-row">
      <div>
        <div class="shop-item-name">ジャンケン勝負だ！ 本気でいくぞ！</div>
        <div class="shop-item-desc">勝てばコイン${JANKEN_WIN_COINS}こ。負けても損はなし。あいこは数えないよ</div>
        ${mukimukiJankenResultHtml ? `<div class="shop-item-desc">${mukimukiJankenResultHtml}</div>` : ''}
      </div>
    </div>
    <div class="shop-item-row">
      ${JANKEN_HANDS.map((h) => `<button class="btn shop-buy-btn" id="btn-janken-${h.id}" ${jankenRemaining > 0 ? '' : `disabled aria-label="${h.label}（きょうは おわり）"`}>${jankenRemaining > 0 ? h.label : h.label + '・おわり'}</button>`).join('')}
    </div>`;
  const walletHtml = `
    <div class="diamond-wallet-bar">
      <span class="diamond-wallet-icon" aria-hidden="true">💎</span>
      <span class="diamond-wallet-label">所持ダイヤ</span>
      <strong class="diamond-wallet-count">${typeof diamonds === 'number' ? diamonds : 0}</strong>
      <span class="diamond-wallet-unit">こ</span>
    </div>`;
  diamondShopListEl.innerHTML = walletHtml + tabsHtml + (diamondShopTab === 'quiz' ? quizHtml : diamondShopTab === 'janken' ? jankenHtml : buyHtml);
  if (justSwitched) markShopListSwitched(diamondShopListEl); // loop53島

  const tabBuyBtn  = document.getElementById('btn-diamond-shop-tab-buy')!;
  const tabQuizBtn = document.getElementById('btn-diamond-shop-tab-quiz')!;
  const tabJankenBtn = document.getElementById('btn-diamond-shop-tab-janken')!;
  if (tabBuyBtn)  tabBuyBtn.addEventListener('click', () => { const changed = diamondShopTab !== 'buy'; diamondShopTab = 'buy';  renderDiamondShopList(undefined, changed); });
  if (tabQuizBtn) tabQuizBtn.addEventListener('click', () => { const changed = diamondShopTab !== 'quiz'; diamondShopTab = 'quiz'; renderDiamondShopList(undefined, changed); });
  if (tabJankenBtn) tabJankenBtn.addEventListener('click', () => {
    const changed = diamondShopTab !== 'janken'; diamondShopTab = 'janken';
    if (changed && typeof window.playTakeoVoice === 'function') window.playTakeoVoice('mukimuki_janken_01');
    renderDiamondShopList(undefined, changed);
  });
  JANKEN_HANDS.forEach((h) => {
    const btn = document.getElementById(`btn-janken-${h.id}`)!;
    if (btn) btn.addEventListener('click', () => playMukimukiJanken(h.id));
  });
  const insuranceBtn = document.getElementById('btn-buy-catch-insurance')!;
  if (insuranceBtn) insuranceBtn.addEventListener('click', () =>
    confirmDiamondPurchase(`「もういっかい！」を ダイヤ${DIAMOND_CATCH_INSURANCE_PRICE}こで 買いますか？`, '買う', buyCatchInsurance));
  // 2026/12/02 追加(ダイヤショップ刷新): 新商品3つのボタン
  const expBoostBtn = document.getElementById('btn-buy-exp-boost')!;
  if (expBoostBtn) expBoostBtn.addEventListener('click', () =>
    confirmDiamondPurchase(`「けいけんブースト」を ダイヤ${DIAMOND_EXP_BOOST_PRICE}こで 買いますか？`, '買う', buyExpBoost));
  // 2026/12/06 変更(ガチャ削除): 栄養の余韻つき星4装備は部位を選んで直接買う形にした
  const nutritionEquipBtns: Array<[string, EquipPartKey, string]> = [
    ['btn-buy-nutrition-equip-head', '頭', '栄養の余韻の帽子'],
    ['btn-buy-nutrition-equip-body', '服', '栄養の余韻の服'],
    ['btn-buy-nutrition-equip-feet', '足', '栄養の余韻のくつ'],
  ];
  nutritionEquipBtns.forEach(([id, part, name]) => {
    const btn = document.getElementById(id)!;
    if (btn) btn.addEventListener('click', () =>
      confirmDiamondPurchase(`「${name}」を ダイヤ${DIAMOND_NUTRITION_EQUIP_PRICE}こで 買いますか？`, '買う', () => buyNutritionEquip(part, name)));
  });
  // 2026/12/09 追加(店の品揃えパワーアップ): ゴールド系のボタン(ステージ13〜でだけ出る)
  const expBoostGoldBtn = document.getElementById('btn-buy-exp-boost-gold')!;
  if (expBoostGoldBtn) expBoostGoldBtn.addEventListener('click', () =>
    confirmDiamondPurchase(`「けいけんブースト・ゴールド」を ダイヤ${DIAMOND_EXP_BOOST_GOLD_PRICE}こで 買いますか？`, '買う', buyExpBoostGold));
  const insuranceGoldBtn = document.getElementById('btn-buy-catch-insurance-gold')!;
  if (insuranceGoldBtn) insuranceGoldBtn.addEventListener('click', () =>
    confirmDiamondPurchase(`「もういっかい！ゴールド」を ダイヤ${DIAMOND_CATCH_INSURANCE_GOLD_PRICE}こで 買いますか？`, '買う', buyCatchInsuranceGold));
  const sweetScentBtn = document.getElementById('btn-buy-sweet-scent')!;
  if (sweetScentBtn) sweetScentBtn.addEventListener('click', () =>
    confirmDiamondPurchase(`「あまい香り」を ダイヤ${DIAMOND_SWEET_SCENT_PRICE}こで 買いますか？`, '買う', buySweetScent));
  // 2026/12/06 変更(宝箱レア度・ガチャ削除): ウィルオウィスプは金の宝箱入手に移行し、
  // 特技装備ガチャも廃止したため、どちらの購入ボタンも置かない。
  const quizBtn = document.getElementById('btn-shop-quiz-start')!;
  if (quizBtn) quizBtn.addEventListener('click', openShopQuiz);
  if (diamondPanel) diamondPanel.scrollTop = prevScrollTop;
  markJustBoughtShopRow(justBoughtBtnId);
  if (justWalletChanged) markShopWalletChanged(diamondShopListEl); // loop58島
}

// 2026/12/09 追加(店の品揃えパワーアップ): けいけんブースト・ゴールド(ステージ13〜)
function buyExpBoostGold() {
  if (typeof isDiamondShopOpen === 'function' && !isDiamondShopOpen()) return; // 周AZ: 閉店後の残留ボタンでは買えない
  if (typeof isStageReachedNo === 'function' && !isStageReachedNo(13)) return;
  const price = (typeof DIAMOND_EXP_BOOST_GOLD_PRICE === 'number') ? DIAMOND_EXP_BOOST_GOLD_PRICE : 8;
  const battles = (typeof EXP_BOOST_GOLD_BATTLES === 'number') ? EXP_BOOST_GOLD_BATTLES : 5;
  if (shopPurchaseCapNote((typeof consumables !== 'undefined') ? (consumables.expBoostGoldBattles || 0) : 0, battles)) {
    showToast('もう上限まで持っているよ！');
    if (diamondShopDialogueEl) diamondShopDialogueEl.textContent = 'それ以上は持てないみたいだね。使ったら、また買えるよ！';
    return;
  }
  if (diamonds < price) {
    showToast('ダイヤが たりないよ！');
    if (diamondShopDialogueEl) diamondShopDialogueEl.textContent = 'おっと、ダイヤが たりないみたいだね……';
    return;
  }
  diamonds -= price;
  if (typeof SFX !== 'undefined' && typeof SFX.coin === 'function') SFX.coin();
  if (typeof consumables !== 'undefined') consumables.expBoostGoldBattles = (consumables.expBoostGoldBattles || 0) + battles;
  updateCurrencyUI();
  showToast(`けいけんブースト・ゴールドを 買った！ 次の${battles}戦だけ けいけんち3倍！`);
  if (diamondShopDialogueEl) diamondShopDialogueEl.textContent = 'つぎの戦いから、けいけんちが3倍だよ！';
  if (typeof saveGame === 'function') saveGame(false);
  renderDiamondShopList('btn-buy-exp-boost-gold');
}

// 2026/12/09 追加(店の品揃えパワーアップ): もういっかい！ゴールド(ステージ13〜)
function buyCatchInsuranceGold() {
  if (typeof isDiamondShopOpen === 'function' && !isDiamondShopOpen()) return; // 周AZ: 閉店後の残留ボタンでは買えない
  if (typeof isStageReachedNo === 'function' && !isStageReachedNo(13)) return;
  const price = (typeof DIAMOND_CATCH_INSURANCE_GOLD_PRICE === 'number') ? DIAMOND_CATCH_INSURANCE_GOLD_PRICE : 5;
  if (shopPurchaseCapNote((typeof consumables !== 'undefined') ? (consumables.catchInsuranceGold || 0) : 0, 1)) {
    showToast('もう上限まで持っているよ！');
    if (diamondShopDialogueEl) diamondShopDialogueEl.textContent = 'それ以上は持てないみたいだね。使ったら、また買えるよ！';
    return;
  }
  if (diamonds < price) {
    showToast('ダイヤが たりないよ！');
    if (diamondShopDialogueEl) diamondShopDialogueEl.textContent = 'おっと、ダイヤが たりないみたいだね……';
    return;
  }
  diamonds -= price;
  if (typeof SFX !== 'undefined' && typeof SFX.coin === 'function') SFX.coin();
  if (typeof consumables !== 'undefined') consumables.catchInsuranceGold = (consumables.catchInsuranceGold || 0) + 1;
  updateCurrencyUI();
  showToast('「もういっかい！ゴールド」を 買った！');
  if (diamondShopDialogueEl) diamondShopDialogueEl.textContent = '成功率が上がって投げなおせる、上位の保険だよ！';
  if (typeof saveGame === 'function') saveGame(false);
  renderDiamondShopList('btn-buy-catch-insurance-gold');
}

function buyCatchInsurance() {
  if (typeof isDiamondShopOpen === 'function' && !isDiamondShopOpen()) return; // 周AZ: 閉店後の残留ボタンでは買えない
  if (shopPurchaseCapNote((typeof consumables !== 'undefined') ? consumables.catchInsurance : 0, 1)) {
    showToast('もう上限まで持っているよ！');
    if (diamondShopDialogueEl) diamondShopDialogueEl.textContent = 'それ以上は持てないみたいだね。使ったら、また買えるよ！';
    return;
  }
  if (diamonds < DIAMOND_CATCH_INSURANCE_PRICE) {
    showToast('ダイヤが たりないよ！');
    if (diamondShopDialogueEl) diamondShopDialogueEl.textContent = 'おっと、ダイヤが たりないみたいだね……';
    return;
  }
  diamonds -= DIAMOND_CATCH_INSURANCE_PRICE;
  if (typeof SFX !== 'undefined' && typeof SFX.coin === 'function') SFX.coin(); // 2026/12/04 SE監査: 売買の成立音(他のコイン場面と同じ)
  if (typeof consumables !== 'undefined') consumables.catchInsurance++;
  updateCurrencyUI();
  showToast('「もういっかい！」を 買った！');
  if (diamondShopDialogueEl) diamondShopDialogueEl.textContent = 'レアな子を逃したくない時にどうぞ！';
  if (typeof saveGame === 'function') saveGame(false);
  renderDiamondShopList('btn-buy-catch-insurance');
}

// 2026/12/02 追加(ダイヤショップ刷新): けいけんブースト。買うと次の3戦ぶん、けいけんち2倍になる。
function buyExpBoost() {
  if (typeof isDiamondShopOpen === 'function' && !isDiamondShopOpen()) return; // 周AZ: 閉店後の残留ボタンでは買えない
  const price = (typeof DIAMOND_EXP_BOOST_PRICE === 'number') ? DIAMOND_EXP_BOOST_PRICE : 5;
  const battles = (typeof EXP_BOOST_BATTLES === 'number') ? EXP_BOOST_BATTLES : 3;
  if (shopPurchaseCapNote((typeof consumables !== 'undefined') ? (consumables.expBoostBattles || 0) : 0, battles)) {
    showToast('もう上限まで持っているよ！');
    if (diamondShopDialogueEl) diamondShopDialogueEl.textContent = 'それ以上は持てないみたいだね。使ったら、また買えるよ！';
    return;
  }
  if (diamonds < price) {
    showToast('ダイヤが たりないよ！');
    if (diamondShopDialogueEl) diamondShopDialogueEl.textContent = 'おっと、ダイヤが たりないみたいだね……';
    return;
  }
  diamonds -= price;
  if (typeof SFX !== 'undefined' && typeof SFX.coin === 'function') SFX.coin(); // 2026/12/04 SE監査: 売買の成立音(他のコイン場面と同じ)
  if (typeof consumables !== 'undefined') consumables.expBoostBattles = (consumables.expBoostBattles || 0) + battles;
  updateCurrencyUI();
  showToast(`けいけんブーストを 買った！ 次の${battles}戦だけ けいけんち2倍！`);
  if (diamondShopDialogueEl) diamondShopDialogueEl.textContent = 'つぎの戦いから、けいけんちが2倍だよ！';
  if (typeof saveGame === 'function') saveGame(false);
  renderDiamondShopList('btn-buy-exp-boost');
}

// 2026/12/02 追加(ダイヤショップ刷新): あまい香り。買うと次の1回の捕獲だけ成功率が上がる。
function buySweetScent() {
  if (typeof isDiamondShopOpen === 'function' && !isDiamondShopOpen()) return; // 周AZ: 閉店後の残留ボタンでは買えない
  const price = (typeof DIAMOND_SWEET_SCENT_PRICE === 'number') ? DIAMOND_SWEET_SCENT_PRICE : 5;
  if (shopPurchaseCapNote((typeof consumables !== 'undefined') ? (consumables.sweetScent || 0) : 0, 1)) {
    showToast('もう上限まで持っているよ！');
    if (diamondShopDialogueEl) diamondShopDialogueEl.textContent = 'それ以上は持てないみたいだね。使ったら、また買えるよ！';
    return;
  }
  if (diamonds < price) {
    showToast('ダイヤが たりないよ！');
    if (diamondShopDialogueEl) diamondShopDialogueEl.textContent = 'おっと、ダイヤが たりないみたいだね……';
    return;
  }
  diamonds -= price;
  if (typeof SFX !== 'undefined' && typeof SFX.coin === 'function') SFX.coin(); // 2026/12/04 SE監査: 売買の成立音(他のコイン場面と同じ)
  if (typeof consumables !== 'undefined') consumables.sweetScent = (consumables.sweetScent || 0) + 1;
  updateCurrencyUI();
  showToast('あまい香りを 買った！ つぎの1回だけ つめる成功率アップ！');
  if (diamondShopDialogueEl) diamondShopDialogueEl.textContent = 'つぎにおべんとう箱を投げるとき、成功しやすくなるよ！';
  if (typeof saveGame === 'function') saveGame(false);
  renderDiamondShopList('btn-buy-sweet-scent');
}

// 2026/12/06 廃止(宝箱レア度): 家具「ウィルオウィスプ」は金の宝箱入手に移行したため、
// ダイヤショップでの販売 (buyWillOWispDecoration) は外した。

// 2026/12/06 変更(ガチャ削除): 栄養の余韻つき星4装備の直接購入。
// 旧プレミアムそうびガチャ(ダイヤ20で星4・栄養の余韻を抽選)の置き換えで、
// 部位を選んで確定で買える。価格は旧ガチャと同じ20ダイヤで、ダイヤの使い道を保つ。
function buyNutritionEquip(part: EquipPartKey, name: string) {
  if (typeof isDiamondShopOpen === 'function' && !isDiamondShopOpen()) return; // 周AZ: 閉店後の残留ボタンでは買えない
  // 2026/12/09 変更(装備レア度の段階分け): 星4装備はステージ10に進んでから
  if (!(typeof isStageCleared === 'function' && isStageCleared(9))) {
    showToast('この装備は ステージ10に進むと 買えるようになるよ！');
    return;
  }
  const price = (typeof DIAMOND_NUTRITION_EQUIP_PRICE === 'number') ? DIAMOND_NUTRITION_EQUIP_PRICE : 20;
  if (diamonds < price) {
    showToast('ダイヤが たりないよ！');
    if (diamondShopDialogueEl) diamondShopDialogueEl.textContent = 'おっと、ダイヤが たりないみたいだね……';
    return;
  }
  diamonds -= price;
  if (typeof SFX !== 'undefined' && typeof SFX.coin === 'function') SFX.coin(); // 2026/12/04 SE監査: 売買の成立音(他のコイン場面と同じ)
  const newEquip = createFixedEquipItem({ name, part, rarity: 4, specialEffect: 'nutritionEcho' });
  playerEquipInventory.push(newEquip);
  updateCurrencyUI();
  showToast(`「${name}」を 買った！`);
  // 旧ガチャ結果表示と同じく、購入直後に効果ラベルを見せる
  const effectLabels = typeof getEquipEffectLabels === 'function' ? getEquipEffectLabels(newEquip) : [];
  const skillChangeLabel = typeof getEquipSkillChangeLabel === 'function' ? getEquipSkillChangeLabel(newEquip) : '';
  const labelText = [...effectLabels, skillChangeLabel].filter(Boolean).join(' / ');
  if (diamondShopDialogueEl) diamondShopDialogueEl.textContent = labelText
    ? `「${labelText}」つきの特別な装備だよ！パーティ編成で付けてみてね！`
    : '栄養の余韻つきの特別な装備だよ！パーティ編成で付けてみてね！';
  if (typeof saveGame === 'function') saveGame(false);
  renderDiamondShopList(part === '頭' ? 'btn-buy-nutrition-equip-head' : part === '服' ? 'btn-buy-nutrition-equip-body' : 'btn-buy-nutrition-equip-feet');
}

function openDiamondShop() {
  if (!diamondShopUiReady) return;
  ensureShopRenderer(); // 2026/12/04: 初めての入店でだけ共用レンダラーを作る(遅延生成)
  // 2026/12/26修正(周DM): 未解放では入店しない(入店確認側のガードと二重。
  // セーブ置き換えで未解放の冒険へ替わった直後の残留経路対策。解放条件は不変)。
  if (typeof isDiamondShopUnlocked === 'function' && !isDiamondShopUnlocked()) return;
  document.getElementById('island-overlay')!.style.display = 'none';
  diamondShopScreenEl.style.display = 'block';
  applyShopTheme('diamond');
  resizeDiamondShopCanvas();
  diamondShopTab = 'buy'; // 入るたびに「買う」タブから(どうぐやと同じ)
  mukimukiJankenResultHtml = ''; // 2026/12/19: 前回のジャンケン結果を持ち越さない
  // 2026/12/09 追加(店の品揃えパワーアップ): 新入荷の印はどうぐやと共通の既読で出す
  const hasNewArrivalsDiamond = markShopAssortmentSeen();
  renderDiamondShopList();
  diamondShopDialogueEl.textContent = hasNewArrivalsDiamond
    ? 'おっ、新しい品が入ったよ！「新入荷」の印を見てみな！'
    : ((() => { const entry = DIAMOND_SHOP_LINES.filter((l) => !l.startsWith('また')); return entry[Math.floor(Math.random() * entry.length)] ?? ''; })());
  if (typeof playBgm === 'function') playBgm(BGM_PATHS.shop);
  // 2026/08/11 追加: dpad/はなすボタンがダイヤショップ画面の上にも浮いて出てしまうため隠す
  const mc = document.getElementById('mobile-controls')!; if (mc) mc.style.display = 'none';
  const ma = document.getElementById('mobile-action')!;   if (ma) ma.style.display = 'none';
  // 2026/08/17 追加: 顔が隠れる問題の根本対応(どうぐやと同じ仕組み)
  setShopNpcPortrait('diamond-shop-npc-portrait-img', 'mukimukiman', (typeof buildMukimukiManNPC === 'function') ? buildMukimukiManNPC : null);

  // 2026/08/14 追加: ダイヤショップに初めて入ったときだけ、店主ムキムキマンがお店の説明をしてくれる
  if (typeof storyFlags !== 'undefined' && !storyFlags.seenDiamondShopMerchantIntro
      && typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined') {
    showDialogueOnce('seenDiamondShopMerchantIntro', STORY.diamondShopMerchantIntro);
  } else {
    // 2026/12/05 追加(会話選択肢パイロット⑤): 紹介済みの日は、1日1回だけ会話内クイズで声をかける
    maybeOfferDiamondShopChatQuiz();
  }
}

function closeDiamondShop() {
  if (!diamondShopUiReady) return;
  // 2026/12/25修正(周AI): ダイヤ購入確認を開いたまま閉じたら確認も取り消す。
  // 閉店直後はその場に立ったままでも入店確認を出し直さない(どうぐやと統一)。
  if (typeof closeConfirmDialog === 'function') closeConfirmDialog('diamond-shop-buy');
  // 2026/12/25修正(周AZ): 豆知識クイズを開いたまま閉店したらクイズも閉じる。
  // 答えていない回数は消費していないので、次に入店して挑戦し直せる。
  const shopQuizModal = document.getElementById('shop-quiz-modal');
  if (shopQuizModal) shopQuizModal.style.display = 'none';
  diamondShopPromptAnswered = true;
  diamondShopScreenEl.style.display = 'none';
  // 2026/12/10 修正: 島を出たあとに閉じ処理が走っても島オーバーレイを再表示しない
  if (typeof islandOverlayOpen === 'undefined' || islandOverlayOpen) {
    document.getElementById('island-overlay')!.style.display = 'block';
  }
  diamondShopCooldownUntil = performance.now() + 1500;
  if (typeof playBgm === 'function') playBgm(BGM_PATHS.island);
  const mc = document.getElementById('mobile-controls')!; if (mc) mc.style.removeProperty('display');
  const ma = document.getElementById('mobile-action')!;   if (ma) ma.style.removeProperty('display');
}
if (btnDiamondShopExit) {
  btnDiamondShopExit.addEventListener('click', closeDiamondShop);
}

/**
 * 2026/12/26修正(周CT・日付記録のセーブ置き換え境界): セーブ競合控え
 * 復元・ファイル読み込みで冒険が置き換わったら、置き換え前の
 * ダイヤショップ(豆知識クイズ出題中・ジャンケン・購入確認・入店確認)を
 * 畳む。開いたまま復元すると、置き換え後の冒険でダイヤショップ未解放
 * (ステージ4未クリア)でもクイズ/ジャンケンの当日回数を消費して報酬が
 * 出たり、置き換え前の購入確認が成立したりしていた。クイズ/ジャンケンの
 * 回数・日付記録そのものは読み込み済みの置き換え後の値をそのまま残す。
 * 1日3回・報酬・解放条件・セーブ形式は不変。閉店経路はクイズモーダルと
 * 購入確認の取消つき(closeDiamondShop)。
 */
function resetDiamondShopForSaveRestore(): void {
  mukimukiJankenResultHtml = '';
  if (typeof closeConfirmDialog === 'function') closeConfirmDialog('diamond-shop');
  if (diamondShopUiReady && diamondShopScreenEl.style.display === 'block') {
    closeDiamondShop();
  } else {
    if (typeof closeConfirmDialog === 'function') closeConfirmDialog('diamond-shop-buy');
    const shopQuizModal = document.getElementById('shop-quiz-modal');
    if (shopQuizModal) shopQuizModal.style.display = 'none';
  }
}
window.resetDiamondShopForSaveRestore = resetDiamondShopForSaveRestore;

window.renderPurchaseButton = renderPurchaseButton; // 2026/10/23 追加: 食材合成屋の「ごうせいする」ボタンもどうぐやと同じ形にする
window.diamondShopRenderer = diamondShopRenderer;
window.diamondShopScene    = diamondShopScene;
window.diamondShopCamera   = diamondShopCamera;
window.fusionShopRenderer  = shopRenderer;
window.fusionShopScene     = shopScene;
window.fusionShopCamera    = shopCamera;
window.updateMukimukiShopIdle = updateMukimukiShopIdle;

// 2026/08/28 追加: const宣言がwindowに自動で乗らないバグの一括修正(詳細はconfig.ts参照)
window.playerEquipInventory = playerEquipInventory;
