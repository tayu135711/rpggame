/* =========================================================
   save.js — セーブ / ロード (localStorage)
   依存: config.js, models-*.js(旧models.js。2026/08/11分割: common→trainer→scenery→stage1→stage2-3→stage4-5→stage6〜9→enemy-types)(ENEMY_TYPES), maze-*.js(STAGES DOMは island.js で構築済み),
        party.js(TRAINER/party/box/fieldPartyModels), island.js(coins/diamonds/playerEquipInventory)
   読み込み順: config.js → models-*.js(旧models.js。2026/08/11分割: common→trainer→scenery→stage1→stage2-3→stage4-5→stage6〜9→enemy-types) → maze-*.js → party.js → island.js → save.js → battle-*.js → main.js
========================================================= */

/**
 * 型定義 (2026/08/24 フェーズ2で追加、同日中に party.ts 型付け完了に伴い更新)
 *
 * fighter (トレーナー・仲間共通) の型は、party.ts で定義された本格的な Fighter に
 * 統合済み。以前ここにあった最小サブセット版の FighterForSave は削除した。
 */

/** 装備スロットのキー */
type EquipPartKey = '頭' | '服' | '足';

/** 装備アイテムの「スロット → id または null」のマッピング(シリアライズ用) */
type SerializedEquipSlots = { [K in EquipPartKey]: number | null };

/** save.ts が直接アクセスする装備アイテムの最小フィールド */
interface EquipItemLike {
  id: number;
  name: string;
  part: EquipPartKey;
  rarity: number;
  hpBonus: number;
  atkBonus: number;
  specialEffect?: string;
  equippedTo: Fighter | null;
}

/** トレーナー・仲間共通のシリアライズ形式 */
interface SerializedFighterCommon {
  appearance?: 'short' | 'cap' | 'ribbon';
  gender?: 'boy' | 'girl';
  skin?: string; // 2026/11/12 追加: 主人公の3Dモデルの見た目(a〜r)。旧セーブには無いので e
  hp: number;
  maxHp: number;
  atk: number;
  level: number;
  exp: number;
  rarity: number;
  mp: number;
  maxMp: number;
  equips: SerializedEquipSlots;
}

/** 仲間(捕獲モンスター)のシリアライズ形式 */
interface SerializedMonster extends SerializedFighterCommon {
  typeName: string;
  evolved: boolean;
  freshnessElapsedMs: number;
  // 2026/09/25 追加: お絵かきで生まれた「はじめての仲間」(character-draw.ts)の復元用。
  // ENEMY_TYPESに登録されていない一点物(名前も見た目もプレイヤーごとに違う)なので、
  // 通常のtypeName検索では復元できない。isDrawnAllyがtrueの時だけ、見た目の再構成に
  // 必要な情報(DrawnAllyVisual相当)をここに保存しておく。
  isDrawnAlly?: boolean;
  drawnSkillProfile?: SkillDef;
  drawnPrimaryElement?: ElementKey;
  drawnSecondaryElement?: ElementKey | null;
  drawnPrimaryColor?: number;
  drawnSecondaryColor?: number;
  drawnAspect?: number;
  drawnCoverage?: number;
  drawnSpikeCount?: number;
  drawnSkillName?: string;
  // 2026/09/28 追加: 描いた絵そのものを3Dの仲間として復元するための素材(DrawnAllyVisual.imageDataUrl/iconUrl参照)
  drawnImageDataUrl?: string;
  drawnIconUrl?: string;
}

/** 食中毒キューのシリアライズ形式 */
interface SerializedPendingPoison {
  severityKey: 'EXPIRED' | 'SPOILED';
  delayRemaining: number;
  name: string | null;
}

function sanitizePendingFoodPoisons(value: unknown): SerializedPendingPoison[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry): SerializedPendingPoison[] => {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return [];
    const candidate = entry as Record<string, unknown>;
    if (candidate.severityKey !== 'EXPIRED' && candidate.severityKey !== 'SPOILED') return [];
    if (typeof candidate.delayRemaining !== 'number'
        || !Number.isInteger(candidate.delayRemaining)
        || candidate.delayRemaining < 0
        || candidate.delayRemaining > 1) return [];
    return [{
      severityKey: candidate.severityKey,
      delayRemaining: candidate.delayRemaining,
      name: typeof candidate.name === 'string' ? candidate.name : null,
    }];
  });
}

/** EXステージ状態のシリアライズ形式 */
interface SerializedExStageEntry {
  unlocked: boolean;
  cleared: boolean;
}

/** セーブデータ全体の型 */
interface SaveData {
  version: number;
  savedAt: number;
  updatedAt?: number;
  coins: number;
  diamonds: number;
  stageProofs: number;
  trainer: SerializedFighterCommon;
  party: SerializedMonster[];
  box: SerializedMonster[];
  equipInventory: Omit<EquipItemLike, 'equippedTo'>[];
  stages: { no: number; unlocked: boolean }[];
  openedChests: string[];
  pressedSwitches: string[];
  storyItems: string[];
  storyFlags: Record<string, boolean>;
  stamina: number;
  lastStaminaTick: number;
  pendingFoodPoisons: SerializedPendingPoison[];
  fishCount: number;
  fishFoodCount: number;
  // 2026/12/02 追加(ログインボーナス): 最後に受け取った日(JSTの日付)と累計の受け取り日数。
  // 旧セーブには無いので任意項目(無ければ未受け取り扱い)。
  loginBonusLastDate?: string;
  loginBonusClaimedDays?: number;
  // 2026/10/13 追加: 魚の種別在庫。旧セーブには無いので任意項目(フォールバックはfishFoodCount→アジ換算)
  fishInventory?: Record<string, number>;
  // 2026/10/13 追加: 魚1匹ずつの傷みの進み(ageMs)と冷蔵庫に入れたか(cold)。
  // 旧セーブには無いので任意項目(無ければ fishInventory の数だけ「いま釣れた魚」として読み込む)
  fishStock?: { name: string; ageMs: number; cold: boolean }[];
  // 2026/10/14 追加: 胃袋の中身(食べた栄養。最大3つ)。旧セーブには無いので任意項目(無ければ空)
  nutrientBuffer?: string[];
  eatenBonus?: Record<string, number>;
  takeoAffinity: number;
  takeoRecruited: boolean;
  fishingRodTier: number;
  baitCount: number;
  dailyQuizCount: number;
  dailyQuizResetAt: number;
  discoveredMonsters: string[];
  caughtMonsters: string[];
  seenEvolvedMonsters: string[];
  discoveredWeaknesses?: string[];
  eatenMonsters?: string[];
  caughtCounts: Record<string, number>;
  clearedCorridors: number[];
  exStageState: SerializedExStageEntry[];
  // 2026/10/02 追加: potionM/potionL/potionMax(上位のきずぐすり)。旧セーブには無いので任意項目
  consumables: { potion: number; revive: number; catchInsurance: number; mpPotion: number; potionM?: number; potionL?: number; potionMax?: number; reviveM?: number; reviveMax?: number; expBoostBattles?: number; sweetScent?: number };
  // 2026/09/01 追加: 島のデコレーションモード(所持アイテム数・スロットへの設置状況)
  decorationInventory: Record<string, number>;
  placedDecorations: Record<string, string>;
  // 2026/12/03 追加: じゆう配置(好きな場所に置いた飾り)と、スロット設置時の向き。
  // 旧セーブには無いので任意項目(無い場合は空で始まる)
  freeDecorations?: Array<{ id: string; itemKey: string; x: number; z: number; rotation: number }>;
  placedDecorationRotations?: Record<string, number>;
  // 2026/09/24 追加: 図鑑コンプリート報酬(達成済みマイルストーン・累積ボーナス)
  dexClaimedMilestones: number[];
  dexHpBonus: number;
  dexAtkBonus: number;
  dexSpeedBonusMult: number;
  dexExpBonusMult: number;
  dexCoinBonusMult?: number;
  cooking?: { cookedMeals: any[]; activeMealName: string | null };
  compost?: CompostSaveState;
  // 2026/11/17 追加: 実りのオアシスイベントの周回・ボス進行状況。旧セーブでは未設定。
  eventGarden?: { piratesDefeated: number; bossCleared: boolean; bossWins: number; claimedMilestones: number[]; claimedBossMilestones?: number[]; wreckClears?: number; claimedWreckMilestones?: number[]; warehouseClears?: number; claimedWarehouseMilestones?: number[]; stationClears?: number; claimedStationMilestones?: number[] };
  // 2026/11/18 追加: おまつり屋台通りの進行(きょう渡した屋台・スタンプ)。旧セーブでは未設定。
  festival?: { day: string; servedToday: string[]; totalServed: number; claimedStamps: number[]; migratedHarvest?: boolean };
  islandMovableDecorations?: IslandMovableDecorationSaveState;
}

/**
 * 装備アイテムの id を持たせて保存用の簡易オブジェクトに変換する
 */
function equipIdOf(equipItem: EquipItemLike | null | undefined): number | null {
  return equipItem ? equipItem.id : null;
}

/** トレーナー・仲間 共通のステータス部分をシリアライズする */
function serializeFighterCommon(f: Fighter): SerializedFighterCommon {
  return {
    ...(f.isTrainer ? { appearance: f.appearance || 'short', gender: f.gender === 'girl' ? 'girl' as const : 'boy' as const, skin: /^[a-r]$/.test(f.skin || '') ? f.skin : 'e' } : {}),
    hp: f.hp, maxHp: f.maxHp, atk: f.atk,
    level: f.level || 1, exp: f.exp || 0, rarity: f.rarity || 1,
    // MP (2026/07/27 追加: とくぎ使用に必要)
    mp: (typeof f.mp === 'number') ? f.mp : ((typeof SKILL_MP_MAX !== 'undefined') ? SKILL_MP_MAX : 30),
    maxMp: (typeof f.maxMp === 'number') ? f.maxMp : ((typeof SKILL_MP_MAX !== 'undefined') ? SKILL_MP_MAX : 30),
    equips: {
      頭: equipIdOf(f.equips && f.equips.頭),
      服: equipIdOf(f.equips && f.equips.服),
      足: equipIdOf(f.equips && f.equips.足),
    },
  };
}

/** 捕獲した仲間(party/box)をシリアライズする。ENEMY_TYPESのnameで種族を特定する */
function serializeMonster(f: Fighter): SerializedMonster {
  // 2026/09/25 追加: お絵かきの「はじめての仲間」は typeRef.drawnVisual に見た目情報が
  // 乗っているので、それを保存用フィールドに展開する(無ければ何も足さない)。
  const visual = (f.isDrawnAlly && f.typeRef) ? (f.typeRef.drawnVisual as DrawnAllyVisual | undefined) : undefined;
  return Object.assign(
    {
      typeName: f.isSweetPotatoAlly ? 'スイートポテト' : (f.typeRef ? f.typeRef.name : f.name) ?? f.name ?? '',
      evolved: !!f.evolved,
      // 鮮度システム (2026/08/01 追加): 未捕獲時代のセーブには無いのでフォールバックは読み込み側で行う
      freshnessElapsedMs: (typeof f.freshnessElapsedMs === 'number') ? f.freshnessElapsedMs : 0,
      ...(f.isDrawnAlly && visual ? {
        isDrawnAlly: true,
        drawnPrimaryElement: visual.primaryElement,
        drawnSecondaryElement: visual.secondaryElement,
        drawnPrimaryColor: visual.primaryColor,
        drawnSecondaryColor: visual.secondaryColor,
        drawnAspect: visual.aspect,
        drawnCoverage: visual.coverage,
        drawnSpikeCount: visual.spikeCount,
        drawnSkillName: f.typeRef?.skillProfile?.name,
        drawnSkillProfile: f.typeRef?.skillProfile,
        drawnImageDataUrl: visual.imageDataUrl,
        drawnIconUrl: visual.iconUrl,
      } : {}),
    },
    serializeFighterCommon(f)
  );
}

/**
 * セーブされた仲間データから、実際に使えるfighterオブジェクトを復元する
 * @param data - serializeMonster() で作られたデータ
 * @param findEquip - id → 装備アイテム を引くヘルパー
 * @returns 復元したfighter。未知の種族の場合はnull
 */
function deserializeMonster(
  data: SerializedMonster,
  findEquip: (id: number | null | undefined) => EquipItemLike | null
): Fighter | null {
  // 2026/08/02 追加、2026/08/03 復元: タケオ(恒久仲間化した場合)はENEMY_TYPESに登録されていない
  // 特別枠なので、通常の種族検索とは別に専用のtypeを組み立てる。これが無いと、タケオを仲間にした
  // 状態でセーブ→リロードすると型が見つからず消えてしまう。
  // 2026/09/25 修正: 名前(typeName)だけでタケオ/スイートポテト判定していたため、もし
  // お絵かきの「はじめての仲間」に「タケオ」「スイートポテト」とそのまま名付けた場合、
  // リロード時に本物のタケオ/スイートポテト(専用モデル・専用ステータス)として誤って
  // 復元されてしまうバグがあった。isDrawnAlly(保存時に明示的に立てるフラグ)を先に見ることで、
  // 名前が偶然一致していてもお絵かきの仲間として正しく復元されるようにする。
  // 2026/10/08 追加: 最大MPがレベルで伸びる設計になったので、旧セーブ(最大MP30固定)も現在のレベルぶんまで
  // 引き上げて復元する(増えたぶんは現在MPにも足す)。party.tsが無い環境(単体テスト)では従来どおり保存値を使う。
  const mpFallback = (typeof SKILL_MP_MAX !== 'undefined') ? SKILL_MP_MAX : 30;
  const mpRestored: { mp: number; maxMp: number } = (typeof resolveMpForLevel === 'function')
    ? resolveMpForLevel(data.mp, data.maxMp, data.level)
    : { mp: (typeof data.mp === 'number') ? data.mp : mpFallback, maxMp: (typeof data.maxMp === 'number') ? data.maxMp : mpFallback };
  const isDrawnAlly = !!data.isDrawnAlly;
  const isTakeo = !isDrawnAlly && data.typeName === 'タケオ';
  const isSweetPotato = !isDrawnAlly && data.typeName === 'スイートポテト';
  // 2026/09/25 追加: お絵かきの「はじめての仲間」。名前はプレイヤーごとに違うので
  // typeNameでは判別できず、専用フラグ(isDrawnAlly)で見分ける。
  const drawnVisual: DrawnAllyVisual | null = isDrawnAlly ? {
    primaryElement: data.drawnPrimaryElement || 'fire',
    secondaryElement: data.drawnSecondaryElement ?? null,
    primaryColor: (typeof data.drawnPrimaryColor === 'number') ? data.drawnPrimaryColor : 0xcccccc,
    secondaryColor: (typeof data.drawnSecondaryColor === 'number') ? data.drawnSecondaryColor : 0x888888,
    aspect: (typeof data.drawnAspect === 'number') ? data.drawnAspect : 1,
    coverage: (typeof data.drawnCoverage === 'number') ? data.drawnCoverage : 0.5,
    spikeCount: (typeof data.drawnSpikeCount === 'number') ? data.drawnSpikeCount : 2,
    imageDataUrl: (typeof data.drawnImageDataUrl === 'string') ? data.drawnImageDataUrl : undefined,
    iconUrl: (typeof data.drawnIconUrl === 'string') ? data.drawnIconUrl : undefined,
  } : null;
  // 2026/09/28 追加: ロード直後(=実際にモデルが必要になるより前)に絵のデコードを始めておく。
  // これが無いと、ロード後いちばん最初にこの仲間のモデルが必要になった瞬間だけ、
  // 一瞬ブロブ→絵にすり替わる形になってしまう。
  if (isDrawnAlly && drawnVisual && typeof preloadDrawnAllyArt === 'function') preloadDrawnAllyArt(drawnVisual);
  const type = isTakeo
    ? { name: 'タケオ', evolvedName: 'タケオ', color: 0xffffff, element: 'light',
        skillProfile: {
          role: 'attack', name: '一本釣りスラッシュ', dmgMult: 1.35, mpCost: 9,
          effectElement: 'light', motion: 'slash', desc: '釣り竿で敵1体を ひきよせて 斬りつける',
        },
        build: (typeof buildTakeoNPC === 'function') ? buildTakeoNPC : buildTrainerModel } satisfies FighterTypeRef
    : isSweetPotato
      ? { name: 'スイートポテト', evolvedName: 'スイートポテト', color: 0xd9875a, element: 'water',
          skillProfile: {
            role: 'buff', name: 'みんな応援！', effectElement: 'light',
            atkBuffMult: 1.25, critBuffPct: 0.25, buffTurns: 3, mpCost: 10,
            desc: 'みかた全員の こうげき力と 会心率を 3ターン上げる',
          },
          build: (typeof buildSweetPotatoNPC === 'function') ? buildSweetPotatoNPC : buildTrainerModel } satisfies FighterTypeRef
    : (isDrawnAlly && drawnVisual)
      ? { name: data.typeName, evolvedName: data.typeName, color: drawnVisual.primaryColor, element: drawnVisual.primaryElement,
          drawnVisual,
          skillProfile: data.drawnSkillProfile || {
            role: 'attack', name: data.drawnSkillName || 'らくがきアタック', dmgMult: 1.25, mpCost: 8,
            effectElement: drawnVisual.primaryElement, motion: 'smash',
            desc: '自分で描いた、じぶんだけの必殺技',
          },
          build: (typeof buildDrawnAllyModel === 'function')
            ? () => buildDrawnAllyModel(drawnVisual)
            : buildTrainerModel } satisfies FighterTypeRef
    : ENEMY_TYPES.find(t => t.name === data.typeName);
  if (!type) return null; // 未知の種族データは読み飛ばす(将来のバージョン差異対策)

  const f: Fighter = {
    name:    (data.evolved ? (type.evolvedName ?? type.name) : type.name) ?? '(不明)',
    color:   type.color,
    typeRef: type,
    element: type.element,
    hp:      data.hp,
    maxHp:   data.maxHp,
    atk:     data.atk,
    level:   data.level,
    exp:     data.exp,
    // 2026/09/03 仕様変更: 「島の仲間たち」(タケオ/スイートポテト)はレア度★4固定。
    // それ以前に加入していた旧セーブでは★1/★2のまま保存されているため、ロード時に強制する。
    rarity:  (isTakeo || isSweetPotato) ? 4 : data.rarity,
    evolved: !!data.evolved,
    isTakeoAlly: isTakeo, // 識別用フラグ
    isSweetPotatoAlly: isSweetPotato,
    isDrawnAlly, // 2026/09/25 追加: 識別用フラグ
    // MP (2026/07/27 追加。旧セーブデータには無いのでフォールバックする)
    mp:      mpRestored.mp,
    maxMp:   mpRestored.maxMp,
    equips:  { 頭: null, 服: null, 足: null },
    // 鮮度システム (2026/08/01 追加): 旧セーブには無いので 0(=新鮮) にフォールバック
    // タケオはFRESHNESS_TABLE未登録なのでどのみち鮮度の対象外になる(腐らない)
    freshnessElapsedMs: (typeof data.freshnessElapsedMs === 'number') ? data.freshnessElapsedMs : 0,
    lastFreshnessTick: Date.now(),
  };

  (['頭', '服', '足'] as EquipPartKey[]).forEach(part => {
    const item = findEquip(data.equips && data.equips[part]);
    if (item) { f.equips[part] = item; item.equippedTo = f; }
  });

  return f;
}

/** 現在のゲーム状態をまるごとシリアライズする */
function buildSaveData(): SaveData {
  return {
    version: (typeof SAVE_VERSION !== 'undefined') ? SAVE_VERSION : 1,
    savedAt: Date.now(),
    updatedAt: Date.now(),
    coins, diamonds, stageProofs,
    trainer: serializeFighterCommon(TRAINER),
    party:   party.map(serializeMonster),
    box:     box.map(serializeMonster),
    equipInventory: playerEquipInventory.map(it => ({
      id: it.id, name: it.name, part: it.part, rarity: it.rarity,
      hpBonus: it.hpBonus, atkBonus: it.atkBonus, specialEffect: it.specialEffect,
    })),
    stages: STAGES.map(st => ({ no: st.no, unlocked: st.unlocked })),
    // 2026/07/25 追加: 開封済みの宝箱は再訪しても二度と出現しないようにする
    openedChests: Array.from(openedChestIds),
    // 2026/09/11 追加: 押したスイッチも開封済み宝箱と同じ考え方で保存し、
    // 学びの回廊往復やページ再読み込みをまたいでも押した状態を保つ
    pressedSwitches: (typeof pressedSwitchIds !== 'undefined') ? Array.from(pressedSwitchIds) : [],
    // 2026/07/27 追加: 集めたものがたりアイテム
    storyItems: (typeof storyItems !== 'undefined') ? Array.from(storyItems) : [],
    // 2026/07/26 追加: 見た会話(ストーリー)の記録
    storyFlags: (typeof storyFlags !== 'undefined') ? storyFlags : {},
    // 2026/07/26 追加: スタミナ
    stamina: (typeof stamina !== 'undefined') ? stamina : MAX_STAMINA,
    lastStaminaTick: (typeof lastStaminaTick !== 'undefined') ? lastStaminaTick : Date.now(),
    // 2026/08/02 追加: 食中毒の発動待ちキュー。
    // ここを保存しないと「食べた直後にリロードすれば食中毒を確実に回避できる」という
    // 抜け穴になってしまい、理不尽版のコンセプト(食べたら運任せ)が骨抜きになるため保存する。
    // なお activeFoodPoison(進行中の効果)はステージ限定の一時状態なので、
    // clearActiveFoodPoison() と同じ仕様に揃えてあえて保存しない(リロード=ステージ離脱扱い)。
    pendingFoodPoisons: (typeof pendingFoodPoisons !== 'undefined')
      ? pendingFoodPoisons.map(p => ({ severityKey: p.severityKey, delayRemaining: p.delayRemaining, name: p.name || null }))
      : [],

    // 2026/08/02 追加、2026/08/03 復元: 釣り→タケオ好感度システム
    fishCount:      (typeof fishCount === 'number') ? fishCount : 0,
    fishFoodCount:  (typeof fishFoodCount === 'number') ? fishFoodCount : 0,
    // 2026/12/02 追加(ログインボーナス)
    loginBonusLastDate: (typeof loginBonusLastDate === 'string') ? loginBonusLastDate : '',
    loginBonusClaimedDays: (typeof loginBonusClaimedDays === 'number') ? loginBonusClaimedDays : 0,
    // 2026/10/13 追加: 魚の種別在庫
    fishInventory:  (typeof fishInventory !== 'undefined') ? { ...fishInventory } : {},
    nutrientBuffer: (typeof nutrientBuffer !== 'undefined') ? [...nutrientBuffer] : [],
    // 2026/10/15 追加: 食べた仲間による主人公の永続強化(上限管理・表示用。数値そのものはtrainerに入っている)
    eatenBonus:     (typeof eatenBonus !== 'undefined') ? { ...eatenBonus } : { atk: 0, hp: 0, spd: 0, mp: 0 },
    // 2026/10/13 追加: 魚の傷み。保存の直前までの経過を確定させてから書く(savedAtとの差がオフライン劣化になる)
    fishStock:      (typeof fishStock !== 'undefined')
      ? (typeof tickFish === 'function' && tickFish(), fishStock.map(f => ({ name: f.name, ageMs: f.ageMs, cold: !!f.cold })))
      : [],
    takeoAffinity:  (typeof takeoAffinity === 'number') ? takeoAffinity : 0,
    takeoRecruited: (typeof takeoRecruited === 'boolean') ? takeoRecruited : false,
    // 2026/08/04 追加: つりざお(3段階)・えさ
    fishingRodTier: (typeof fishingRodTier === 'number') ? fishingRodTier : 0,
    baitCount:      (typeof baitCount === 'number') ? baitCount : 0,
    // 2026/08/05 追加: どうぐやの豆知識クイズ(1日の挑戦回数制限)
    dailyQuizCount:   (typeof dailyQuizCount === 'number') ? dailyQuizCount : 0,
    dailyQuizResetAt: (typeof dailyQuizResetAt === 'number') ? dailyQuizResetAt : Date.now(),

    // 2026/08/04 追加: モンスター図鑑(17シート参照)
    // SetはそのままJSONにできないので配列化する
    discoveredMonsters: (typeof discoveredMonsters !== 'undefined') ? Array.from(discoveredMonsters) : [],
    caughtMonsters:     (typeof caughtMonsters !== 'undefined') ? Array.from(caughtMonsters) : [],
    seenEvolvedMonsters: (typeof seenEvolvedMonsters !== 'undefined') ? Array.from(seenEvolvedMonsters) : [],
    discoveredWeaknesses: (typeof discoveredWeaknesses !== 'undefined') ? Array.from(discoveredWeaknesses) : [],
    eatenMonsters: (typeof eatenMonsters !== 'undefined') ? Array.from(eatenMonsters) : [],
    caughtCounts:       (typeof caughtCounts !== 'undefined') ? caughtCounts : {},
    // 2026/08/04 追加: 学びの回廊(16シート)。知識の門パートをクリア済みのステージ番号
    clearedCorridors:  (typeof clearedCorridors !== 'undefined') ? Array.from(clearedCorridors) : [],
    // 2026/08/10 追加: EXステージ(証の祭壇)の解放/クリア状況
    exStageState: (typeof exStageState !== 'undefined') ? exStageState.map(s => ({ unlocked: !!s.unlocked, cleared: !!s.cleared })) : [],

    // 2026/08/10 追加: どうぐ屋で買う消費アイテム(きずぐすり/ふっかつのくすり/捕獲保険)の所持数
    // 2026/08/14 追加: MPのくすりもここに含める
    consumables: (typeof consumables !== 'undefined')
      ? { potion: consumables.potion, revive: consumables.revive, catchInsurance: consumables.catchInsurance, mpPotion: consumables.mpPotion, potionM: consumables.potionM, potionL: consumables.potionL, potionMax: consumables.potionMax, reviveM: consumables.reviveM, reviveMax: consumables.reviveMax, expBoostBattles: consumables.expBoostBattles, sweetScent: consumables.sweetScent }
      : { potion: 3, revive: 1, catchInsurance: 0, mpPotion: 2, potionM: 0, potionL: 0, potionMax: 0, reviveM: 0, reviveMax: 0, expBoostBattles: 0, sweetScent: 0 },

    // 2026/09/01 追加: 島のデコレーションモード(かざりアイテムの所持数・どのスロットに何を置いたか)
    decorationInventory: (typeof decorationInventory !== 'undefined') ? decorationInventory : {},
    placedDecorations: (typeof placedDecorations !== 'undefined') ? placedDecorations : {},
    // 2026/12/03 追加: じゆう配置と、スロット設置時の向き
    freeDecorations: (typeof freeDecorations !== 'undefined' && Array.isArray(freeDecorations))
      ? freeDecorations.map(rec => ({ id: rec.id, itemKey: rec.itemKey, x: rec.x, z: rec.z, rotation: rec.rotation }))
      : [],
    placedDecorationRotations: (typeof placedDecorationRotations !== 'undefined') ? placedDecorationRotations : {},
    // 2026/09/24 追加: 図鑑コンプリート報酬
    dexClaimedMilestones: (typeof dexClaimedMilestones !== 'undefined') ? Array.from(dexClaimedMilestones) : [],
    dexHpBonus:        (typeof dexHpBonus === 'number') ? dexHpBonus : 0,
    dexAtkBonus:       (typeof dexAtkBonus === 'number') ? dexAtkBonus : 0,
    dexSpeedBonusMult: (typeof dexSpeedBonusMult === 'number') ? dexSpeedBonusMult : 1,
    dexExpBonusMult:   (typeof dexExpBonusMult === 'number') ? dexExpBonusMult : 1,
    dexCoinBonusMult:  (typeof dexCoinBonusMult === 'number') ? dexCoinBonusMult : 1,
    cooking: (typeof window.getCookingSaveState === 'function') ? window.getCookingSaveState() : { cookedMeals: [], activeMealName: null },
    compost: (typeof window.getCompostSaveState === 'function') ? window.getCompostSaveState() : { growth: 0, berries: 0, nuts: 0 },
    eventGarden: (typeof window.getEventGardenSaveState === 'function') ? window.getEventGardenSaveState() : undefined,
    festival: (typeof window.getFestivalSaveState === 'function') ? window.getFestivalSaveState() : undefined,
    islandMovableDecorations: (typeof window.getIslandMovableDecorationSaveState === 'function')
      ? window.getIslandMovableDecorationSaveState()
      : undefined,
  };
}

/**
 * セーブする (localStorageへ保存)
 * @param showMsg - トースト通知を出すか(自動セーブ時はfalseにして静かに保存する)
 * @returns 成功したらtrue
 */
function saveGame(showMsg: boolean = true): boolean {
  try {
    const nextData = JSON.stringify(buildSaveData());
    const previous = localStorage.getItem(SAVE_KEY);
    if (previous) localStorage.setItem(`${SAVE_KEY}_backup`, previous);
    localStorage.setItem(SAVE_KEY, nextData);
    localStorage.setItem(`${SAVE_KEY}_savedAt`, String(Date.now()));
    updateSaveMeta();
    if (showMsg) { showToast('セーブしました！'); if (typeof SFX !== 'undefined') SFX.save?.(); }
    return true;
  } catch (err) {
    console.error('セーブに失敗しました', err);
    if (showMsg) showToast('セーブに しっぱいしました…');
    return false;
  }
}

/** セーブデータが存在するか */
function hasSaveData(): boolean {
  try { return !!localStorage.getItem(SAVE_KEY); }
  catch (err) { return false; }
}

/**
 * セーブデータのバージョンマイグレーション (2026/08/17 追加)
 * ロード直後に呼び出し、古いバージョンのデータを現在の仕様に合わせて変換する。
 *
 * 使い方:
 *   v1→v2 のような「破壊的でない追加変更」はフォールバックで対応できるが、
 *   フィールド削除・型変更など「破壊的変更」が発生した場合はここに追記する。
 *
 * 例(将来の変更時):
 *   if (v < 3) {
 *     data.newField = data.oldField ?? defaultValue;
 *     delete data.oldField;
 *     data.version = 3;
 *   }
 */
function migrateSaveData(data: SaveData): SaveData {
  let v = typeof data.version === 'number' ? data.version : 1;

  if (v < 2) {
    // v1→v2: フィールドの追加のみ。構造変化なし。
    // 旧セーブに存在しない各フィールドはロード側ですでに個別フォールバック済みなので、
    // ここではバージョン番号だけ更新して「マイグレーション済み」とマークする。
    data.version = 2;
    v = 2;
  }

  if (v < 3) {
    // v2→v3: たい肥の実り(野いちご・木の実)をおまつりスタンプ・コインへ統合。
    // docs/backend-spec.md に準拠し、updatedAt を付与。
    if (data.compost && !data.festival?.migratedHarvest) {
      const berries = Math.max(0, Math.floor(Number(data.compost.berries) || 0));
      const nuts = Math.max(0, Math.floor(Number(data.compost.nuts) || 0));
      const growth = Math.max(0, Math.floor(Number(data.compost.growth) || 0));
      if (berries > 0 || nuts > 0 || growth > 0) {
        if (!data.festival) {
          data.festival = { day: '', servedToday: [], totalServed: 0, claimedStamps: [] };
        }
        const nutStamps = nuts;
        const berryStamps = Math.floor(berries / 2);
        const berryCoins = (berries % 2) * 100;
        const growthStamps = Math.floor(growth / 3);
        const totalStamps = nutStamps + berryStamps + growthStamps;
        data.festival.totalServed = (data.festival.totalServed || 0) + totalStamps;
        if (berryCoins > 0) data.coins = (data.coins || 0) + berryCoins;
        data.festival.migratedHarvest = true;
        data.compost.berries = 0;
        data.compost.nuts = 0;
      }
    }
    if (typeof (data as any).updatedAt !== 'number') {
      (data as any).updatedAt = Date.now();
    }
    data.version = 3;
    v = 3;
  }

  return data;
}

/**
 * セーブデータを読み込んで、現在のゲーム状態に反映する
 * @param showMsg - トースト通知を出すか
 * @returns 成功したらtrue
 */
function loadGame(showMsg: boolean = true): boolean {
  let raw;
  try { raw = localStorage.getItem(SAVE_KEY); }
  catch (err) { return false; }
  if (!raw) return false;

  let data;
  try { data = JSON.parse(raw); }
  catch (err) { console.error('セーブデータの読み込みに失敗しました', err); return false; }

  // バージョンマイグレーション (2026/08/17 追加)
  // 旧バージョンのフィールド変換をここで一括処理してからロードを続ける
  try { data = migrateSaveData(data); }
  catch (err) { console.warn('マイグレーション失敗(続行):', err); }

  // --- 通貨 ---
  if (typeof data.coins === 'number')    coins    = data.coins;
  if (typeof data.diamonds === 'number') diamonds = data.diamonds;
  if (typeof data.stageProofs === 'number') stageProofs = data.stageProofs;

  // --- 装備インベントリを先に復元 (パーティ/トレーナーの装備リンクに必要) ---
  playerEquipInventory.length = 0;
  (data.equipInventory || []).forEach((it: Omit<EquipItemLike, 'equippedTo'>) => {
    const loaded = Object.assign({}, it, { equippedTo: null });
    // 2026/10/22 修正: 装備名がセーブ/ロードを繰り返すたびに
    // 「〜バックルショートバックルショート...」と増殖していた重大バグを修正。
    // すでに破損した既存セーブデータも正規名称へ安全に自動修復する。
    if (loaded.part && typeof loaded.name === 'string') {
      const part = loaded.part as EquipPartKey;
      const rarity = Math.max(1, Math.min(5, Number(loaded.rarity) || 1)) as Rarity;
      const currentPartName = getEquipPartDisplayName(part, rarity);

      // 壊れた増殖パターンの自動修復 (2026/10/23 汎用化: 星2だけでなく星4「ゴールドトリムロング」・
      // 星5「ウイング」も同じ仕組みで増殖していたため、足の名前の繰り返しをまとめて1回に戻す)
      loaded.name = repairEquipNameRepeat(loaded.name, part, rarity);

      if (loaded.name.endsWith(currentPartName)) {
        // すでに現在の新名称で終わっている場合は絶対に置換しない
      } else if (loaded.part === '服' && loaded.name.endsWith(LEGACY_BODY_EQUIP_SUFFIX)) {
        loaded.name = loaded.name.slice(0, -LEGACY_BODY_EQUIP_SUFFIX.length) + currentPartName;
      } else {
        const legacyFallback = EQUIP_PART_NAMES[part];
        if (legacyFallback && loaded.name.endsWith(legacyFallback) && !loaded.name.endsWith(currentPartName)) {
          loaded.name = loaded.name.slice(0, -legacyFallback.length) + currentPartName;
        }
      }
    }
    playerEquipInventory.push(loaded);
  });
  const findEquip = (id: number | null | undefined) => (id == null) ? null : (playerEquipInventory.find(it => it.id === id) || null);

  // --- トレーナー ---
  if (data.trainer) {
    TRAINER.appearance = data.trainer.appearance === 'cap' || data.trainer.appearance === 'ribbon' ? data.trainer.appearance : 'short';
    TRAINER.gender = data.trainer.gender === 'girl' ? 'girl' : 'boy'; // 2026/10/19 追加: 旧セーブには無いので男の子
    TRAINER.skin = /^[a-r]$/.test(data.trainer.skin || '') ? data.trainer.skin : 'e'; // 2026/11/12 追加: 旧セーブには無いので e
    TRAINER._iconUrl = null; // 読み込んだ見た目でアイコンを作り直す
    if (typeof window.applyBlockyHeroToPlayers === 'function') window.applyBlockyHeroToPlayers(); // 3Dモデルの見た目(絵)を読み込んで、主人公を作り直す
    TRAINER.hp     = data.trainer.hp;
    TRAINER.maxHp  = data.trainer.maxHp;
    TRAINER.atk    = data.trainer.atk;
    TRAINER.level  = data.trainer.level;
    TRAINER.exp    = data.trainer.exp;
    TRAINER.rarity = data.trainer.rarity;
    // MP (2026/07/27 追加。旧セーブデータには無いのでフォールバックする)
    // 2026/10/08 変更: 最大MPがレベルで伸びる設計になったので、旧セーブも現在のレベルぶんまで引き上げる
    const trainerMpFallback = (typeof SKILL_MP_MAX !== 'undefined') ? SKILL_MP_MAX : 30;
    const trainerMp: { mp: number; maxMp: number } = (typeof resolveMpForLevel === 'function')
      ? resolveMpForLevel(data.trainer.mp, data.trainer.maxMp, data.trainer.level)
      : { mp: (typeof data.trainer.mp === 'number') ? data.trainer.mp : trainerMpFallback, maxMp: (typeof data.trainer.maxMp === 'number') ? data.trainer.maxMp : trainerMpFallback };
    TRAINER.mp     = trainerMp.mp;
    TRAINER.maxMp  = trainerMp.maxMp;
    TRAINER.equips = { 頭: null, 服: null, 足: null };
    (['頭', '服', '足'] as const).forEach(part => {
      const item = findEquip(data.trainer.equips && data.trainer.equips[part]);
      if (item) { TRAINER.equips[part] = item; item.equippedTo = TRAINER; }
    });
  }

  // --- パーティ / ボックス (フィールド追従モデルも作り直す) ---
  party.length = 0;
  box.length   = 0;
  fieldPartyModels.forEach(m => {
    if (typeof scene !== 'undefined') scene.remove(m);
  });
  fieldPartyModels.length = 0;

  // 2026/08/09 追加: 「アプリを閉じていた間」の現実時間も鮮度に反映する。
  // ただし長時間放置による事故(起動したら全滅していた等)を避けるため OFFLINE_DECAY_CAP_MS で頭打ちにする。
  // savedAt が無い旧セーブは 0 扱い(=オフライン劣化なし)にフォールバックする。
  const loadNow = Date.now();
  const savedAt = (typeof data.savedAt === 'number') ? data.savedAt : loadNow;
  const offlineRawMs = Math.max(0, loadNow - savedAt);
  const offlineCappedMs = Math.min(offlineRawMs, (typeof OFFLINE_DECAY_CAP_MS === 'number') ? OFFLINE_DECAY_CAP_MS : offlineRawMs);

  // オフライン中は「パーティにいたなら通常速度」「ボックスにいたならFRIDGE_DECAY_MULT倍」で
  // 劣化させたかった、という体で反映する(パーティ/ボックスどちら行きかが確定してから加算する)
  const applyOfflineDecay = (f: Fighter | null | undefined, wasInParty: boolean) => {
    if (!f || (typeof isFreshnessTarget === 'function' && !isFreshnessTarget(f))) return;
    const mult = wasInParty ? 1 : ((typeof FRIDGE_DECAY_MULT === 'number') ? FRIDGE_DECAY_MULT : 0);
    f.freshnessElapsedMs = (typeof f.freshnessElapsedMs === 'number' ? f.freshnessElapsedMs : 0) + offlineCappedMs * mult;
    f.lastFreshnessTick = loadNow;
  };

  (data.party || []).forEach((d: SerializedMonster) => {
    const f = deserializeMonster(d, findEquip);
    if (f) {
      if (party.length < MAX_PARTY) {
        applyOfflineDecay(f, true);
        party.push(f);
        if (typeof addFieldFollower === 'function' && f.typeRef) addFieldFollower(f.typeRef);
      } else {
        // 上限変更前のセーブデータも、余剰分はボックスへ保管する。
        applyOfflineDecay(f, false);
        box.push(f);
      }
    }
  });

  (data.box || []).forEach((d: SerializedMonster) => {
    const f = deserializeMonster(d, findEquip);
    if (f) {
      applyOfflineDecay(f, false);
      box.push(f);
    }
  });

  // 2026/08/17: 装備できるのは主人公とタケオだけ。旧セーブに残った
  // モンスター装備はインベントリへ戻し、ステータス補正も取り消す。
  if (typeof normalizeEquipmentOwners === 'function') normalizeEquipmentOwners();

  // --- ステージ解放状況 ---
  (data.stages || []).forEach((sd: { no: number; unlocked: boolean }) => {
    const st = STAGES.find(s => s.no === sd.no);
    if (st) st.unlocked = !!sd.unlocked;
  });

  // --- 開封済み宝箱 (2026/07/25 追加) ---
  if (typeof openedChestIds !== 'undefined') {
    openedChestIds = new Set(data.openedChests || []);
  }

  // --- 押したスイッチ (2026/09/11 追加) ---
  if (typeof pressedSwitchIds !== 'undefined') {
    pressedSwitchIds = new Set((data as any).pressedSwitches || []);
  }

  // --- ものがたりアイテム (2026/07/27 追加) ---
  if (typeof storyItems !== 'undefined') {
    storyItems = new Set(data.storyItems || []);
  }

  // --- 見た会話の記録 (2026/07/26 追加) ---
  if (typeof storyFlags !== 'undefined') {
    storyFlags = data.storyFlags || {};
    // battle-ui.ts / maze-stage2.ts は classic script 間の共有窓口として
    // window.storyFlags を参照する。ロードで実体を差し替えた後も同じオブジェクトを
    // 見せないと、ロード直後だけチュートリアル既読・初回会話判定が古いままになる。
    window.storyFlags = storyFlags;
  }

  // --- スタミナ (2026/07/26 追加) ---
  if (typeof stamina !== 'undefined') {
    stamina = (typeof data.stamina === 'number') ? data.stamina : MAX_STAMINA;
    lastStaminaTick = data.lastStaminaTick || Date.now();
    if (typeof regenStamina === 'function') regenStamina();
    if (typeof updateStaminaUI === 'function') updateStaminaUI();
  }

  // --- 食中毒の発動待ちキュー (2026/08/02 追加) ---
  if (typeof pendingFoodPoisons !== 'undefined') {
    pendingFoodPoisons = sanitizePendingFoodPoisons(data.pendingFoodPoisons).map(p => ({
      severityKey: p.severityKey,
      delayRemaining: p.delayRemaining,
      name: p.name || undefined,
    }));
  }

  if (typeof window.restoreCookingSaveState === 'function') window.restoreCookingSaveState(data.cooking || {});
  if (typeof window.restoreCompostSaveState === 'function') window.restoreCompostSaveState(data.compost || {});
  // 2026/11/17 追加: 実りのオアシスの討伐数・ボス撃破・マイルストーンを復元。
  if (typeof window.restoreEventGardenSaveState === 'function') window.restoreEventGardenSaveState(data.eventGarden || {});
  if (typeof window.restoreFestivalSaveState === 'function') window.restoreFestivalSaveState(data.festival || {});
  // 2026/11/18 追加: 旧たい肥の実り(野いちご・木の実)をおまつりスタンプ・コインへ移行
  if (typeof window.migrateHarvestToFestival === 'function' && data.compost) {
    const mig = window.migrateHarvestToFestival(data.compost);
    if (mig && mig.stamps > 0 && typeof window.showToast === 'function') {
      window.showToast(`たい肥の実りをおまつりスタンプ+${mig.stamps}に引き継ぎました！`);
    }
  }

  // --- 釣り→タケオ好感度システム (2026/08/02 追加、2026/08/03 復元) ---
  if (typeof fishCount !== 'undefined') fishCount = (typeof data.fishCount === 'number') ? data.fishCount : 0;
  if (typeof fishFoodCount !== 'undefined') fishFoodCount = (typeof data.fishFoodCount === 'number')
    ? Math.max(0, data.fishFoodCount)
    : Math.max(0, fishCount); // 旧セーブは魚在庫=fishCountとして移行
  // 2026/12/02 追加(ログインボーナス): 旧セーブには無いので無ければ未受け取り扱い。
  if (typeof loginBonusLastDate !== 'undefined') loginBonusLastDate = (typeof data.loginBonusLastDate === 'string') ? data.loginBonusLastDate : '';
  if (typeof loginBonusClaimedDays !== 'undefined') loginBonusClaimedDays = (typeof data.loginBonusClaimedDays === 'number') ? Math.max(0, data.loginBonusClaimedDays) : 0;
  // 2026/10/13 追加: 魚の種別在庫を復元。旧セーブには fishInventory が無いので、
  // その場合は fishFoodCount 分をすべてアジとして扱い移行する。
  // 2026/10/14 追加: 胃袋の中身(栄養)。知らない名前や壊れた値は捨てて、最大数に収める
  if (typeof nutrientBuffer !== 'undefined') {
    const restoredNutrients: Nutrient[] = [];
    if (Array.isArray(data.nutrientBuffer)) {
      (data.nutrientBuffer as string[]).forEach(n => {
        if ((NUTRIENT_IDS as string[]).includes(n)) restoredNutrients.push(n as Nutrient);
      });
    }
    nutrientBuffer = restoredNutrients.slice(-NUTRIENT_BUFFER_MAX);
    if (typeof updateAllOutNutrientUI === 'function') updateAllOutNutrientUI();
  }
  // 2026/10/15 追加: 食べた仲間による永続強化。旧セーブには無いので、その場合は0から始まる
  if (typeof restoreEatenBonus === 'function') restoreEatenBonus(data.eatenBonus);

  // 2026/10/13 変更: 本当の持ち物は fishStock(1匹ずつの傷みつき)。
  //   新しいセーブ … fishStock をそのまま復元し、アプリを閉じていた間の時間ぶんも傷ませる
  //                  (冷蔵庫の魚は FRIDGE_DECAY_MULT 倍。長時間放置の事故を避けるため仲間と同じ頭打ち)
  //   旧セーブ(fishStock無し) … fishInventory(種別の数)の数だけ「いま釣れた魚」として読み込む
  //                  (傷みは0から。古いセーブの魚が、読み込んだ途端に傷んでいる事故を避ける)
  //   さらに古いセーブ(fishInventoryも無し) … fishFoodCount 分をすべてアジとして扱う
  if (typeof fishStock !== 'undefined') {
    const restored: FishItem[] = [];
    if (Array.isArray(data.fishStock)) {
      const coldMult = (typeof FRIDGE_DECAY_MULT === 'number') ? FRIDGE_DECAY_MULT : 0;
      (data.fishStock as { name: string; ageMs: number; cold: boolean }[]).forEach(d => {
        if (!d || typeof d.name !== 'string') return;
        const cold = !!d.cold;
        const base = (typeof d.ageMs === 'number' && d.ageMs > 0) ? d.ageMs : 0;
        restored.push({ name: d.name, ageMs: base + offlineCappedMs * (cold ? coldMult : 1), cold });
      });
    } else {
      const legacyCounts: Record<string, number> = (data.fishInventory && typeof data.fishInventory === 'object')
        ? data.fishInventory
        : (fishFoodCount > 0 ? { 'アジ': fishFoodCount } : {});
      for (const name of Object.keys(legacyCounts)) {
        const n = Math.max(0, Math.floor(Number(legacyCounts[name]) || 0));
        for (let k = 0; k < n; k++) restored.push({ name, ageMs: 0, cold: false });
      }
    }
    fishStock = restored;
    fishLastTickAt = loadNow;
    // 在庫から種別の数と合計を作り直して fishFoodCount と同期する
    if (typeof syncFishCounts === 'function') syncFishCounts();
  }
  if (typeof takeoAffinity !== 'undefined') takeoAffinity = (typeof data.takeoAffinity === 'number') ? data.takeoAffinity : 0;
  if (typeof takeoRecruited !== 'undefined') takeoRecruited = !!data.takeoRecruited;
  window.fishCount = (typeof fishCount !== 'undefined') ? fishCount : 0;
  window.fishFoodCount = (typeof fishFoodCount !== 'undefined') ? fishFoodCount : 0;
  if (typeof updateFishUI === 'function') updateFishUI();

  // --- つりざお(3段階)・えさ (2026/08/04 追加) ---
  if (typeof fishingRodTier !== 'undefined') fishingRodTier = (typeof data.fishingRodTier === 'number') ? data.fishingRodTier : 0;
  if (typeof baitCount !== 'undefined') baitCount = (typeof data.baitCount === 'number') ? data.baitCount : 0;
  window.fishingRodTier = (typeof fishingRodTier !== 'undefined') ? fishingRodTier : 0;
  window.baitCount      = (typeof baitCount !== 'undefined') ? baitCount : 0;
  // --- どうぐやの豆知識クイズ (2026/08/05 追加) ---
  if (typeof dailyQuizCount !== 'undefined') dailyQuizCount = (typeof data.dailyQuizCount === 'number') ? data.dailyQuizCount : 0;
  if (typeof dailyQuizResetAt !== 'undefined') dailyQuizResetAt = (typeof data.dailyQuizResetAt === 'number') ? data.dailyQuizResetAt : Date.now();

  // 2026/08/04 追加: モンスター図鑑(17シート参照)
  if (typeof discoveredMonsters !== 'undefined') discoveredMonsters = new Set(Array.isArray(data.discoveredMonsters) ? data.discoveredMonsters : []);
  if (typeof caughtMonsters !== 'undefined') caughtMonsters = new Set(Array.isArray(data.caughtMonsters) ? data.caughtMonsters : []);
  if (typeof seenEvolvedMonsters !== 'undefined') seenEvolvedMonsters = new Set(Array.isArray(data.seenEvolvedMonsters) ? data.seenEvolvedMonsters : []);
  if (typeof discoveredWeaknesses !== 'undefined') discoveredWeaknesses = new Set(Array.isArray(data.discoveredWeaknesses) ? data.discoveredWeaknesses : []);
  if (typeof eatenMonsters !== 'undefined') eatenMonsters = new Set(Array.isArray(data.eatenMonsters) ? data.eatenMonsters : []);
  if (typeof caughtCounts !== 'undefined') caughtCounts = (data.caughtCounts && typeof data.caughtCounts === 'object') ? data.caughtCounts : {};
  // 2026/08/04 追加: 学びの回廊クリア済みステージ
  if (typeof clearedCorridors !== 'undefined') clearedCorridors = new Set(Array.isArray(data.clearedCorridors) ? data.clearedCorridors : []);

  // 2026/09/24 追加: 図鑑コンプリート報酬(達成済みマイルストーン・累積ボーナス)
  if (typeof dexClaimedMilestones !== 'undefined') dexClaimedMilestones = new Set(Array.isArray(data.dexClaimedMilestones) ? data.dexClaimedMilestones : []);
  if (typeof dexHpBonus !== 'undefined') dexHpBonus = (typeof data.dexHpBonus === 'number') ? data.dexHpBonus : 0;
  if (typeof dexAtkBonus !== 'undefined') dexAtkBonus = (typeof data.dexAtkBonus === 'number') ? data.dexAtkBonus : 0;
  if (typeof dexSpeedBonusMult !== 'undefined') dexSpeedBonusMult = (typeof data.dexSpeedBonusMult === 'number') ? data.dexSpeedBonusMult : 1;
  if (typeof dexExpBonusMult !== 'undefined') dexExpBonusMult = (typeof data.dexExpBonusMult === 'number') ? data.dexExpBonusMult : 1;
  if (typeof dexCoinBonusMult !== 'undefined') dexCoinBonusMult = (typeof data.dexCoinBonusMult === 'number') ? data.dexCoinBonusMult : 1;

  // --- EXステージ(証の祭壇)の解放/クリア状況 (2026/08/10 追加) ---
  // 旧セーブデータ(このデータが無い)や、EX_STAGESの数が増減した場合にも安全なように、
  // 常にEX_STAGESの長さぶんだけ生成し、保存データがあればその分だけ上書きする形にする。
  if (typeof EX_STAGES !== 'undefined') {
    exStageState = EX_STAGES.map((_, i) => {
      const saved = Array.isArray(data.exStageState) ? data.exStageState[i] : null;
      return { unlocked: !!(saved && saved.unlocked), cleared: !!(saved && saved.cleared) };
    });
  }

  // 2026/09/01 追加: STAGESの解放状況が上のdata.stages.forEach()で丸ごと入れ替わったため、
  // 島の可動範囲フェーズ(境界岩・見晴らし台/感謝の広場・桟橋の食い込み位置)も
  // 現在のステージ進行に合わせて同期する。報酬付与はしない(syncIslandBoundaryVisualsのみ呼ぶ、
  // refreshIslandBoundaryではないことに注意 — さもないと再ログインのたびにデコアイテムが増え続けてしまう)。
  if (typeof window.syncIslandBoundaryVisuals === 'function' && typeof getCurrentIslandRadius === 'function') {
    window.syncIslandBoundaryVisuals(getCurrentIslandRadius());
  }

  // --- どうぐ屋の消費アイテム所持数 (2026/08/10 追加) ---
  if (typeof consumables !== 'undefined') {
    consumables.potion = (data.consumables && typeof data.consumables.potion === 'number') ? data.consumables.potion : consumables.potion;
    consumables.revive = (data.consumables && typeof data.consumables.revive === 'number') ? data.consumables.revive : consumables.revive;
    consumables.catchInsurance = (data.consumables && typeof data.consumables.catchInsurance === 'number') ? data.consumables.catchInsurance : consumables.catchInsurance;
    // 2026/08/14 追加: MPのくすり。旧セーブデータには存在しないため、その場合は初期値(2個)のまま
    consumables.mpPotion = (data.consumables && typeof data.consumables.mpPotion === 'number') ? data.consumables.mpPotion : consumables.mpPotion;
    // 2026/10/02 追加: 上位のきずぐすり。旧セーブデータには存在しないため、その場合は0個のまま
    consumables.potionM = (data.consumables && typeof data.consumables.potionM === 'number') ? data.consumables.potionM : 0;
    consumables.potionL = (data.consumables && typeof data.consumables.potionL === 'number') ? data.consumables.potionL : 0;
    consumables.potionMax = (data.consumables && typeof data.consumables.potionMax === 'number') ? data.consumables.potionMax : 0;
    consumables.reviveM = (data.consumables && typeof data.consumables.reviveM === 'number') ? data.consumables.reviveM : 0;
    consumables.reviveMax = (data.consumables && typeof data.consumables.reviveMax === 'number') ? data.consumables.reviveMax : 0;
    // 2026/12/02 追加(ダイヤショップ刷新): けいけんブースト・あまい香り。旧セーブには無いので0のまま
    consumables.expBoostBattles = (data.consumables && typeof data.consumables.expBoostBattles === 'number') ? data.consumables.expBoostBattles : 0;
    consumables.sweetScent = (data.consumables && typeof data.consumables.sweetScent === 'number') ? data.consumables.sweetScent : 0;
  }

  // --- 島のデコレーションモード (2026/09/01 追加) ---
  // 旧セーブデータにはこれらのキーが無いため、その場合は初期値(全部0個・未設置)のまま。
  if (typeof decorationInventory !== 'undefined') {
    decorationInventory = (data.decorationInventory && typeof data.decorationInventory === 'object') ? data.decorationInventory : decorationInventory;
  }
  if (typeof placedDecorations !== 'undefined') {
    placedDecorations = (data.placedDecorations && typeof data.placedDecorations === 'object') ? data.placedDecorations : placedDecorations;
  }
  // 2026/12/03 追加: じゆう配置と、スロット設置時の向き。旧セーブには無いので、
  // その場合は空のまま(スポットの向きは従来どおり中心向きで表示される)。
  // 壊れた記録(数値でない座標など)は読み込みの時点で取り除く。
  if (typeof freeDecorations !== 'undefined') {
    freeDecorations = Array.isArray(data.freeDecorations)
      ? data.freeDecorations
          .filter((rec: any) => rec && typeof rec.id === 'string' && typeof rec.itemKey === 'string'
            && Number.isFinite(rec.x) && Number.isFinite(rec.z))
          .map((rec: any) => ({
            id: rec.id, itemKey: rec.itemKey, x: rec.x, z: rec.z,
            rotation: Number.isFinite(rec.rotation) ? rec.rotation : 0,
          }))
      : [];
  }
  if (typeof placedDecorationRotations !== 'undefined') {
    placedDecorationRotations = (data.placedDecorationRotations && typeof data.placedDecorationRotations === 'object')
      ? data.placedDecorationRotations : {};
  }
  // ロードでスロットの設置状況が丸ごと入れ替わったので、島シーン上のマーカー/プロップも作り直す
  if (typeof window.rebuildIslandDecorationsFromState === 'function') window.rebuildIslandDecorationsFromState();
  if (typeof window.restoreIslandMovableDecorationSaveState === 'function') {
    window.restoreIslandMovableDecorationSaveState(data.islandMovableDecorations);
  }

  updateCurrencyUI();
  updatePartyPanel();
  // 2026/09/25 追加: 「おえかき小屋」ボタンの表示(使える/ロック中/使い切り)を、
  // ロードしたストーリー進行(storyFlags/STAGES)に合わせて更新する。
  if (typeof window.updateAllyDrawHutButtonLabel === 'function') window.updateAllyDrawHutButtonLabel();
  // 2026/08/06 追加: 「服」の装備状態(裸⇔着用)をフィールド上のプレイヤーモデルにも反映する
  if (typeof window.refreshPlayerFieldModel === 'function') window.refreshPlayerFieldModel();

  // 2026/12/02 変更(ログインボーナス): 24時間あけたらダイヤ+1の簡易版は廃止し、
  // 7日分の画面(ログインボーナス・js/login-bonus.ts)に置き換えた。島に着いたときに
  // checkLoginBonus() が画面を出すので、ここでは何も配らない(二重にもらえないようにする)。

  if (showMsg) showToast('セーブデータを よみこみました！');
  return true;
}

/** セーブデータを削除する */
function deleteSave(): void {
  try { localStorage.removeItem(SAVE_KEY); } catch (err) { /* noop */ }
}

/* ---------------------------------------------------------
   セーブボタン
--------------------------------------------------------- */
const btnSaveGame = document.getElementById('btn-save-game');
const btnRestoreSave = document.getElementById('btn-restore-save');
updateSaveMeta();
if (btnSaveGame) {
  btnSaveGame.addEventListener('click', () => {
    const button = btnSaveGame as HTMLButtonElement;
    // ボタンは「ラベル+説明」の2段構造なので、完了表示はラベルだけを差し替える
    const labelEl = button.querySelector<HTMLElement>('.menu-btn-label');
    const original = (labelEl ? labelEl.textContent : button.textContent) || 'セーブ';
    const setLabel = (text: string) => {
      if (labelEl) labelEl.textContent = text; else button.textContent = text;
    };
    const saved = saveGame(true);
    if (saved) {
      setLabel('セーブ完了 ✓');
      button.classList.add('save-complete');
      window.setTimeout(() => {
        setLabel(original);
        button.classList.remove('save-complete');
      }, 1400);
    }
  });
}

function restoreSaveContent(content: string, successMessage: string): void {
  try {
    const current = localStorage.getItem(SAVE_KEY);
    if (current) localStorage.setItem(`${SAVE_KEY}_backup`, current);
    localStorage.setItem(SAVE_KEY, content);
    localStorage.setItem(`${SAVE_KEY}_savedAt`, String(Date.now()));
    if (loadGame(true)) {
      updateSaveMeta();
      showToast(successMessage);
      if (typeof renderPartyRoster === 'function') renderPartyRoster();
      if (typeof renderBoxRoster === 'function') renderBoxRoster();
      if (typeof updateCurrencyUI === 'function') updateCurrencyUI();
    } else {
      showToast('復元に しっぱいしました…');
    }
  } catch (err) {
    console.error('セーブ復元に失敗しました', err);
    showToast('復元に しっぱいしました…');
  }
}

btnRestoreSave?.addEventListener('click', () => {
  let backup: string | null = null;
  try { backup = localStorage.getItem(`${SAVE_KEY}_backup`); } catch (err) { backup = null; }
  if (!backup) { showToast('復元できる 直前のセーブがないよ'); return; }
  openConfirmDialog({
    id: 'restore-backup',
    message: '直前のセーブに戻しますか？\nいまの進行は、復元前のバックアップとして入れ替わります。',
    yesLabel: '復元する',
    noLabel: 'やめる',
    onYes: () => restoreSaveContent(backup!, '直前のセーブに復元しました！'),
  });
});

function updateSaveMeta(): void {
  const el = document.getElementById('save-meta');
  if (!el) return;
  const savedAt = Number(localStorage.getItem(`${SAVE_KEY}_savedAt`) || 0);
  if (!savedAt) { el.textContent = ''; return; }
  el.textContent = `最終セーブ ${new Date(savedAt).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })}`;
}

/* ---------------------------------------------------------
   セーブデータのエクスポート / インポート (ファイル入出力)
--------------------------------------------------------- */
function exportSaveToFile(): void {
  try {
    saveGame(false); // 最新の状態をセーブ
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) {
      showToast('書き出せるセーブデータがありません');
      return;
    }
    const blob = new Blob([raw], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const now = new Date();
    const timestamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
    a.href = url;
    a.download = `rpggame-save-${timestamp}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('セーブファイルを書き出しました！');
  } catch (err) {
    console.error('エクスポートに失敗しました', err);
    showToast('ファイルの書き出しに しっぱいしました');
  }
}

function importSaveFromFile(file: File): void {
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const content = e.target?.result;
      if (typeof content !== 'string') {
        showToast('ファイルの読み込みに しっぱいしました');
        return;
      }
      const data = JSON.parse(content);
      // 基本的な構造チェック
      if (!data || typeof data !== 'object' || (!data.trainer && !data.party && !data.coins && data.version === undefined)) {
        showToast('セーブデータの形式が正しくありません');
        return;
      }

      openConfirmDialog({
        id: 'restore-import',
        message: '選択したセーブデータを復元しますか？\n現在の進行状況は置き換えられます。',
        yesLabel: '復元する',
        noLabel: 'やめる',
        onYes: () => restoreSaveContent(content, 'ファイルからセーブデータを復元しました！'),
      });
    } catch (err) {
      console.error('インポートエラー', err);
      showToast('有効なJSONセーブデータではありません');
    }
  };
  reader.readAsText(file);
}

const btnExportSave = document.getElementById('btn-export-save');
const btnImportSaveTrigger = document.getElementById('btn-import-save-trigger');
const inputImportSave = document.getElementById('input-import-save') as HTMLInputElement | null;

btnExportSave?.addEventListener('click', () => {
  exportSaveToFile();
});

btnImportSaveTrigger?.addEventListener('click', () => {
  inputImportSave?.click();
});

inputImportSave?.addEventListener('change', () => {
  const file = inputImportSave.files?.[0];
  if (file) {
    importSaveFromFile(file);
    inputImportSave.value = ''; // 次回同じファイルを選べるようにリセット
  }
});

/* ---------------------------------------------------------
   離脱時オートセーブ
   (起動時の自動ロードは 2026/07/26 追加のタイトル画面が
    「つづきから」ボタンで明示的に行うようになったため、ここでは行わない)
--------------------------------------------------------- */
window.addEventListener('beforeunload', () => {
  saveGame(false);
});
