/* ==================================================   save.js — セーブ / ロード (localStorage)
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

const TYPE_NAME_ALIASES: Record<string, string> = {
  '黒蜜の記憶喰らい': 'ダークモンブラン',
  'チョコおばけ': 'チョコドロップ',
  'ビターチョコおばけ': 'ビターチョコドロップ',
  'ホールケーキ王': 'バースデーケーキ王',
  'ホールケーキ大王': 'バースデーケーキ大王',
  // 2026/12/12 追加: もりのぬし→毒きのこ (ユーザー決定、表示名のみ)
  'もりのぬし': '毒きのこ',
  '大樹のぬし': '毒きのこぐも',
  // 2026/12/13 改名: スイートポテト→桜餅 (表示名のみ。保存キーは旧名のまま)
  'スイートポテト': '桜餅',
  // 2026/12/14 改名: からあげ番長→ニワトリ番長 (ユーザー決定、表示名のみ)
  'からあげ番長': 'ニワトリ番長',
  '骨付きからあげ番長': '骨付きニワトリ番長',
  // 2026/12/16 改名: ストーンゴーレム→ロックチョコゴーレム→2026/12/19 ロックゴーレム
  'ストーンゴーレム': 'ロックゴーレム',
  // 2026/12/16 改名: 飴の大龍→おこげ龍
  '飴の大龍': 'おこげ龍',
  // 2026/12/17 改名: ギョロリ大王→あら煮大王→2026/12/19 あおカニ大王
  'ギョロリ大王': 'あおカニ大王',
  '深海のギョロリ大王': '深海のあおカニ大王',
  // 2026/12/19 改名: 名前と見た目の不一致修正 (旧名セーブの仲間を新名へ寄せる)
  'みたらし団子三兄弟': 'はなみ団子三兄弟',
  'ごまみたらし団子三兄弟': '三色はなみ団子三兄弟',
  'タコスファイター': 'ブリトーファイター',
  '炎のタコスファイター': '炎のブリトーファイター',
  'ゆでたまごぼうや': 'ゆでたまご兄弟',
  'たこやきボンバー': 'たこやき一舟ボンバー',
  '特製たこやきボンバー': '特製たこやき一舟ボンバー',
  '大とろにぎり坊や': 'ねぎとろ巻き坊や',
  'アレパファイター': 'まるパンファイター',
  '目覚めのアレパファイター': '目覚めのまるパンファイター',
  '毒きのこ大王': '毒きのこぐも',
  'あら煮大王': 'あおカニ大王',
  '深海のあら煮大王': '深海のあおカニ大王',
  'ロックチョコゴーレム': 'ロックゴーレム',
  'ソフトクリームスライム': 'ソフトクリームの精',
  // 2026/12/19 改名: いか大将→ぷかぷかいか (姿に合わせた表示名のみ)
  'いか大将': 'ぷかぷかいか',
  '深海のいか大将': 'よるのぷかぷかいか',
  // 2026/12/19 改名: 名前の偏り解消(ユーザー決定、表示名のみ)
  'スイカバーの精': 'しゃりしゃりスイカバー',
  '抹茶アイスの精': '抹茶アイス侍',
  'どら焼きぼうや': 'どら焼き職人',
  'カステラぼうや': 'ふわふわカステラ',
  // 2026/12/24 改名: マスクメロン将軍→ココナッツ大将軍 (ユーザー決定。旧名セーブの仲間を新名へ寄せる)
  'マスクメロン将軍': 'ココナッツ大将軍',
  '大将軍マスクメロン': '大将軍ココナッツ',
};
// loop13: 旧名→新名の対応表を共通化し、
// アリーナ・協力・PvPのスナップショット取り込みでも使う。
function resolveMonsterTypeNameAlias(name: string): string {
  const direct = TYPE_NAME_ALIASES[name] ?? name;
  if (direct.startsWith('怒りの')) {
    const base = direct.slice('怒りの'.length);
    const resolvedBase = TYPE_NAME_ALIASES[base];
    if (resolvedBase) return '怒りの' + resolvedBase;
  }
  return direct;
}
window.resolveMonsterTypeNameAlias = resolveMonsterTypeNameAlias;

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
  /** 2026/12/06 追加(宝箱見直し Phase 4): 特技変更装備の定義キー (config.ts の
   * SKILL_CHANGE_EQUIP_DEFS への参照)。旧セーブ・通常装備には無いので任意項目。
   * 無い場合は「特技変更なし」として読む (安全側)。 */
  skillChangeKey?: string;
  /** 2026/12/06 追加(装備拡充): 効果つき装備の定義キー (config.ts の
   * EFFECT_EQUIP_DEFS への参照)。旧セーブ・通常装備には無いので任意項目。
   * 無い場合は「戦闘効果なし」として読む (安全側)。 */
  effectEquipKey?: string;
  equippedTo: Fighter | null;
}

/** トレーナー・仲間共通のシリアライズ形式 */
interface SerializedFighterCommon {
  appearance?: 'short' | 'cap' | 'ribbon';
  gender?: 'boy' | 'girl';
  skin?: string; // 2026/11/12 追加: 主人公の3Dモデルの見た目(a〜r)。旧セーブには無いので e
  form?: string; // 2026/12/05 追加: 主人公のすがた('human'|'slime'|'golem'|'ghost')。旧セーブには無いので 'human'
  formColor?: number; // 2026/12/05 追加: 体の色のインデックス。2026/12/06 の作り直しでモンスター形態は本人の色(0)に固定され、この値はモンスター形態では使われない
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
  // 2026/12/03 追加(小バグA-6): 割引シールの劣化倍率(捕獲時に2.5)。旧セーブには無いので任意項目(無ければ1倍)
  freshnessDecayMult?: number;
  // 2026/12/09 追加: プレゼント育成の合計(上限は HP30・こうげき10・MP20。freshness.ts の PRESENT_DEFS)。
  // ステータス本体にも加算済みのため、こちらは上限判定と表示のための記録。旧セーブには無いので任意項目
  presentBonusHp?: number;
  presentBonusAtk?: number;
  presentBonusMp?: number;
  // 2026/12/03 追加(釣り大会): かびた仲間(期限切れでかびた)。旧セーブには無いので任意項目
  molded?: boolean;
  moldedFrom?: string;
  // 2026/12/18 追加(冷蔵庫仕様 v8): 配置(段・マス・ページ)・期限印字・ラップ判定。
  // 旧セーブには無いので任意項目(無ければ未配置・未確認・未判定として読む)
  fridgeShelf?: number | null;
  fridgeSlot?: number | null;
  fridgePage?: number | null;
  expiryPrintPos?: 'back' | 'bottom' | 'side' | null;
  expiryChecked?: boolean;
  wrapResult?: 'none' | 'fail' | 'success' | 'great' | null;
  wrapped?: boolean;
  wrapBonusHp?: number;
  wrapBonusAtk?: number;
  // 2026/12/03 追加(第1周B): ムキムキマン加入フラグ。旧セーブには無いので任意項目
  isMukimukiAlly?: boolean;
  // 2026/12/06 追加(宝箱見直し Phase 3): 付けている雑魚専用装備の id。旧セーブには無いので任意項目
  signatureEquipId?: number;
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
  // 2026/12/09 追加: AI評価で付いた性格とすばやさ寄せ。旧セーブには無いので任意項目
  drawnPersonality?: string;
  drawnSpd?: number;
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
  // 2026/12/14 追加(リリース前点検): 戦闘中に捕獲して保留中(戦闘終了で加入)の個体。
  // 図鑑登録・マイルストーンは捕獲時点で確定するため、保留のまま閉じると個体だけ
  // 消えていた。控えておき、読み込み時にパーティ/ボックスへ迎える。旧セーブには無い。
  pendingRecruits?: SerializedMonster[];
  equipInventory: Omit<EquipItemLike, 'equippedTo'>[];
  stages: { no: number; unlocked: boolean }[];
  openedChests: string[];
  pressedSwitches: string[];
  // 2026/12/03 追加(第1周B): 型の宣言漏れを補う。buildSaveData() では既に書き出していたが、
  // SaveData には無かったため (data as any) で逃げていた。
  brokenCrackedWalls?: string[];
  stage12SolvedRooms?: string[];
  storyItems: string[];
  storyFlags: Record<string, boolean>;
  // 2026/12/08 追加(H-5): プレゼントの付与済みID。クラウド同期で端末またぎの
  // 二重付与を防ぐ。旧セーブには無いので任意項目(無ければ空として読む)。
  claimedPresentIds?: string[];
  // 2026/12/10 追加(みんなと対戦の勝利節目報酬): 受け取り済みの節目(勝利数)。
  // サーバー側の記録が正だが、付与と記録を同じセーブ書き込みで確定させるため持つ。
  claimedArenaRewardMilestones?: number[];
  // 2026/12/09 追加(ボスラッシュ20連戦): 最高連勝・制覇・節目受取・手紙・感謝シーン実施済み。
  // 旧セーブには無いので任意項目(無ければ初期値)。旧ボスラッシュ bossRush とは別項目。
  bossRushGate?: {
    bestStreak?: number;
    cleared?: boolean;
    claimedMilestones?: number[];
    letterOwned?: boolean;
    thanksSeen?: boolean;
    gateNoticeSeen?: boolean;
  };
  // 2026/12/10 追加(無限の島): 最高到達階・チェックポイント・制覇・節目受取・
  // 挑戦シードの通し番号・連絡/感謝シーン実施済み。旧セーブには無いので任意項目。
  // 2026/12/13 追加(フィールド戦闘の試作): でかクジラ戦の記録。旧セーブには無いので任意項目。
  fieldBattle?: {
    whaleCleared?: boolean;
    whaleWins?: number;
    whaleProof?: boolean;
  };
  infiniteIsland?: {
    bestFloor?: number;
    checkpoint?: number;
    cleared?: boolean;
    claimedMilestones?: number[];
    runSeedCounter?: number;
    noticeSeen?: boolean;
    thanksSeen?: boolean;
  };
  stamina: number;
  lastStaminaTick: number;
  pendingFoodPoisons: SerializedPendingPoison[];
  fishCount: number;
  fishFoodCount: number;
  // 2026/12/02 追加(ログインボーナス): 最後に受け取った日(JSTの日付)と累計の受け取り日数。
  // 旧セーブには無いので任意項目(無ければ未受け取り扱い)。
  loginBonusLastDate?: string;
  loginBonusClaimedDays?: number;
  // 2026/12/04 追加(周期制): 完了した周期の数。旧セーブには無いので任意項目。
  loginBonusCyclesCompleted?: number;
  // 2026/12/03 追加(小バグ29): 「あとで」で閉じた日(JSTの日付)。同じ日の再表示を抑える。
  loginBonusDismissedDate?: string;
  // 2026/12/03 追加(小バグS10): 緊急食のクールダウン(最後に渡した時刻)。今まで localStorage の別キーにあった。
  // 2026/10/13 追加: 魚の種別在庫。旧セーブには無いので任意項目(フォールバックはfishFoodCount→アジ換算)
  fishInventory?: Record<string, number>;
  // 2026/10/13 追加: 魚1匹ずつの傷みの進み(ageMs)と冷蔵庫に入れたか(cold)。
  // 旧セーブには無いので任意項目(無ければ fishInventory の数だけ「いま釣れた魚」として読み込む)
  fishStock?: { name: string; ageMs: number; cold: boolean; pinnedFresh?: boolean }[];
  // 2026/10/14 追加: 胃袋の中身(食べた栄養。最大3つ)。旧セーブには無いので任意項目(無ければ空)
  nutrientBuffer?: string[];
  eatenBonus?: Record<string, number>;
  takeoAffinity: number;
  takeoRecruited: boolean;
  fishingRodTier: number;
  baitCount: number;
  dailyQuizCount: number;
  // 2026/12/03 追加(小バグS9): 豆知識クイズのリセット日(JSTの日付)。経過時間(1時間=1日)から日付キーへ統一。
  dailyQuizDayKey?: string;
  // 2026/12/19 追加: ムキムキマンのジャンケン(1日の決着回数とリセット日)。旧セーブには無いので任意項目
  dailyJankenCount?: number;
  dailyJankenDayKey?: string;
  discoveredMonsters: string[];
  caughtMonsters: string[];
  seenEvolvedMonsters: string[];
  discoveredWeaknesses?: string[];
  eatenMonsters?: string[];
  caughtCounts: Record<string, number>;
  // 2026/12/06 追加: 図鑑「設定」の解放導出用(種族別の最高到達レベル/ボス撃破回数)。
  // 旧セーブには無いので任意項目
  loreMaxLevels?: Record<string, number>;
  loreBossDefeatCounts?: Record<string, number>;
  // 旧形式(ボスラッシュ時代): 読み込み時に loreBossDefeatCounts へ折り込む専用。書き込みはしない
  bossRushDefeatedCounts?: Record<string, number>;
  // 2026/12/06 追加(宝箱見直し Phase 3): 雑魚専用装備の所持 (id と定義 key のみ。種族名は定義から復元する)。
  // 旧セーブには無いので任意項目 (無ければ所持なし)
  signatureEquipInventory?: { id: number; key: string }[];
  // 2026/12/06 追加(同上): 専用装備を一度でも入手した種族名 (図鑑の記録欄用)。任意項目
  signatureEquipObtained?: string[];
  clearedCorridors: number[];
  exStageState: SerializedExStageEntry[];
  // 2026/10/02 追加: potionM/potionL/potionMax(上位のきずぐすり)。旧セーブには無いので任意項目
  /** 2026/12/09 追加(店の品揃えパワーアップ): 新入荷を見た節目(0/5/9/13/16) */
  seenShopAssortmentTier?: number;
  consumables: { potion: number; revive: number; catchInsurance: number; mpPotion: number; potionM?: number; potionL?: number; potionMax?: number; reviveM?: number; reviveMax?: number; expBoostBattles?: number; sweetScent?: number; premiumBait?: number; expBoostGoldBattles?: number; catchInsuranceGold?: number; fullRevivePotion?: number };
  // 2026/09/01 追加: 島のデコレーションモード(所持アイテム数・スロットへの設置状況)
  decorationInventory: Record<string, number>;
  placedDecorations: Record<string, string>;
  // 2026/12/03 追加: じゆう配置(好きな場所に置いた飾り)と、スロット設置時の向き。
  // 旧セーブには無いので任意項目(無い場合は空で始まる)
  freeDecorations?: Array<{ id: string; itemKey: string; x: number; z: number; rotation: number }>;
  placedDecorationRotations?: Record<string, number>;
  // 2026/12/09 追加(家具の効果): なかまのステータスへ反映済みの家具ボーナス合計。
  // 旧セーブには無いので任意項目(無い場合は0として、配置状態から一度だけ反映する)
  decoHpBonusApplied?: number;
  decoAtkBonusApplied?: number;
  decoMpBonusApplied?: number;
  // 2026/12/03 追加(島の拡張D): 有料の島拡張レベル(0〜3)。旧セーブには無いので任意項目
  islandExpansionLevel?: number;
  // 2026/09/24 追加: 図鑑コンプリート報酬(達成済みマイルストーン・累積ボーナス)
  dexClaimedMilestones: number[];
  dexHpBonus: number;
  dexAtkBonus: number;
  dexSpeedBonusMult: number;
  dexExpBonusMult: number;
  dexCoinBonusMult?: number;
  // 2026/12/08 追加(全図鑑達成報酬): つかまえられる種を全部集めた日。旧セーブには無いので任意項目
  dexCompletedAt?: string | null;
  cooking?: { cookedMeals: any[]; activeMealName: string | null; activeMealFishName?: string | null; unlockedRecipes?: string[]; noMeal?: boolean };
  compost?: CompostSaveState;
  // 旧形式(釣り大会時代)の fishingTournament は読み込み時に無視する。おぼえたレシピは unlockedRecipes 側に残る
  // 2026/12/06 追加(船移動): 発見した島(港)の記録だけ。航行中の状態は保存しない。旧セーブでは未設定。
  // 2026/12/06 追加(Phase 4): shipParts は船パーツの所持・装着 (ship-parts.ts)。旧セーブでは未設定=素の船。
  sailing?: { visitedPorts: number[]; announcedAreas?: number[]; revealedAreas?: number[]; shipParts?: { owned: string[]; equipped: Record<string, string | null>; seenIntro: boolean; flagChar?: string | null } };
  // 旧形式(ボスラッシュ時代): 読み込み時の折り込み(totalWins)専用。書き込みはしない
  bossRush?: { bestStreak: number; bestScore: number; totalRuns: number; totalWins: number; titles: string[]; claimedMilestones: string[] };
  // 素材の在庫(やさい/ハーブ/星くずメロン)。旧セーブの crop は読み捨てる。
  field?: FieldSaveState;
  // 2026/11/17 追加: イベントステージの周回・ボス進行状況。旧セーブでは未設定。
  // 2026/12/07: オアシス削除に伴い海賊討伐・日替わり等の項目を外した。
  // bossCleared は旧オアシスの船長の影の記録で、101解放保護のためだけに残す。
  // 旧セーブに残った削除済み項目は読み込み時に無視される。
  eventGarden?: { bossCleared: boolean; wreckClears?: number; claimedWreckMilestones?: number[]; warehouseClears?: number; claimedWarehouseMilestones?: number[]; stationClears?: number; claimedStationMilestones?: number[]; marketClears?: number; claimedMarketMilestones?: number[]; fishGivenToTakeo?: number; fishGrudgeUnlocked?: boolean; fishGrudgeClears?: number; claimedFishGrudgeMilestones?: number[] };
  // 旧セーブ読み込み専用 (2026/12/06 おまつり削除): おまつり屋台通りの進行。
  // v2→v3 マイグレーションが参照するため型だけ残す。書き込みはしない。
  festival?: { day: string; servedToday: string[]; totalServed: number; claimedStamps: number[]; migratedHarvest?: boolean };
  // 2026/12/06 追加(おまつり削除): 所持まつりの実りを 1個=30コインへ換金済みかどうか。
  // 二重換金を防ぐフラグ。旧セーブでは未設定。
  festivalFruitsConverted?: boolean;
  // 2026/12/03 追加(バグ修正の弾・大2の救済): バグで届かなかった薬の報酬を一度だけ補償したかどうか。旧セーブでは未設定。
  potionCompensationGranted?: boolean;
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
  // 2026/12/06 作り直し: モンスター形態は本人の色に固定なので、formColor は 0 で書き出す
  // (色ちがい時代の値が残っていても、保存のたびに本人の色へ寄る)。
  const trainerForm = ['human', 'slime', 'golem', 'ghost'].includes(f.form || '') ? (f.form as string) : 'human';
  const trainerFormColor = trainerForm === 'human'
    ? ((typeof f.formColor === 'number' && Number.isFinite(f.formColor)) ? Math.max(0, Math.min(15, Math.floor(f.formColor))) : 0)
    : 0;
  return {
    ...(f.isTrainer ? { appearance: f.appearance || 'short', gender: f.gender === 'girl' ? 'girl' as const : 'boy' as const, skin: /^[a-r]$/.test(f.skin || '') ? f.skin : 'e', form: trainerForm, formColor: trainerFormColor } : {}),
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
      // 2026/12/13 改名(スイートポテト→桜餅): 表示名は桜餅だが、保存キーは
      // 旧名のままにして旧セーブ・旧クライアントと互換を保つ。読み込みは両対応。
      typeName: f.isSweetPotatoAlly ? 'スイートポテト' : (f.typeRef ? f.typeRef.name : f.name) ?? f.name ?? '',
      evolved: !!f.evolved,
      // 鮮度システム (2026/08/01 追加): 未捕獲時代のセーブには無いのでフォールバックは読み込み側で行う
      freshnessElapsedMs: (typeof f.freshnessElapsedMs === 'number') ? f.freshnessElapsedMs : 0,
      // 2026/12/03 追加(小バグA-6): 割引シールの劣化倍率(捕獲時に2.5)。今まで保存されず、
      // リロードすると通常速度(1倍)に戻っていた。1倍のときも保存する(復元が単純になるため)。
      freshnessDecayMult: (typeof f.freshnessDecayMult === 'number' && Number.isFinite(f.freshnessDecayMult)) ? f.freshnessDecayMult : 1,
      // 2026/12/09 追加: プレゼント育成の合計(育てていなければ何も付けない)
      ...(((f.presentBonusHp || 0) > 0 || (f.presentBonusAtk || 0) > 0 || (f.presentBonusMp || 0) > 0) ? {
        presentBonusHp: f.presentBonusHp || 0,
        presentBonusAtk: f.presentBonusAtk || 0,
        presentBonusMp: f.presentBonusMp || 0,
      } : {}),
      // 2026/12/03 追加(釣り大会): かびた仲間(かびていなければ何も付けない)
      ...(f.molded ? { molded: true, moldedFrom: f.moldedFrom || '' } : {}),
      // 2026/12/18 追加(冷蔵庫仕様 v8): 配置・期限印字・ラップ。印字場所は保存前に
      // 確定させて、読み直すたびに場所が変わらないようにする(fridge.ts が無い環境ではそのまま)
      ...(() => {
        if (typeof window !== 'undefined' && typeof (window as any).ensureFridgeFields === 'function') {
          (window as any).ensureFridgeFields(f);
        }
        const out: Partial<SerializedMonster> = {};
        if (f.fridgeShelf != null && f.fridgeSlot != null && f.fridgePage != null) {
          out.fridgeShelf = f.fridgeShelf; out.fridgeSlot = f.fridgeSlot; out.fridgePage = f.fridgePage;
        }
        if (f.expiryPrintPos) out.expiryPrintPos = f.expiryPrintPos;
        if (f.expiryChecked) out.expiryChecked = true;
        if (f.wrapResult) out.wrapResult = f.wrapResult;
        if (f.wrapped) out.wrapped = true;
        if ((f.wrapBonusHp || 0) > 0) out.wrapBonusHp = f.wrapBonusHp;
        if ((f.wrapBonusAtk || 0) > 0) out.wrapBonusAtk = f.wrapBonusAtk;
        return out;
      })(),
      // 2026/12/03 追加(第1周B): ムキムキマン加入フラグ(無いとリロードで消えていた)。
      ...(f.isMukimukiAlly ? { isMukimukiAlly: true } : {}),
      // 2026/12/06 追加(宝箱見直し Phase 3): 専用装備は id だけ保存する(定義は key から復元)。
      ...(f.signatureEquip ? { signatureEquipId: f.signatureEquip.id } : {}),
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
        // 2026/12/09 追加: AI評価の性格とすばやさ寄せ(無ければ何も付けない)
        ...(f.drawnPersonality ? { drawnPersonality: f.drawnPersonality.slice(0, 60) } : {}),
        ...((typeof f.spd === 'number' && Number.isFinite(f.spd)) ? { drawnSpd: f.spd } : {}),
      } : {}),
    },
    serializeFighterCommon(f)
  );
}

/** 有限な数値でなければフォールバックを返す(セーブ読み込みの数値チェック用。2026/12/03 追加・小バグS4)。
 * NaN・Infinity・文字列・undefined を弾く。壊れたセーブ・改ざんされたセーブ対策。 */
function numOr(value: unknown, fallback: number): number {
  return (typeof value === 'number' && Number.isFinite(value)) ? value : fallback;
}

// 2026/12/15 追加(セーブ夜間点検): 読み込みで固まる・全体が読めなくなる経路を塞ぐ上限。
// 通常のプレイで届く数より十分大きく取り、超過分は切り捨てる(上限の置き方自体は
// 判断待ちとして残すが、巨大な旧形式在庫などで画面が固まる経路はここで止める)。
const SAVE_MAX_BOX_MONSTERS = 5000;
const SAVE_MAX_EQUIP_ITEMS = 5000;
const SAVE_MAX_FISH_STOCK = 20000;
const SAVE_MAX_FREE_DECORATIONS = 2000;
const SAVE_MAX_DECORATION_ROTATIONS = 2000;

/** 実在する YYYY-MM-DD だけを受け入れる(不正形式で日替わりが長期間止まるのを防ぐ)。 */
function isValidSaveDateString(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const year = Number(m[1]); const month = Number(m[2]); const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}
function saveDateOrEmpty(value: unknown): string {
  return isValidSaveDateString(value) ? value : '';
}

/**
 * お絵かき仲間の画像は、生成側が作るPNG data URLだけを保持する。
 * 引用符を含む文字列が img の src 属性を抜けてHTML注入になる経路と、
 * 巨大な文字列でセーブ・描画が重くなる経路を塞ぐ。合わないものは捨てて
 * ブロブ表示へフォールバックする(仲間自体は消さない)。
 */
function safeDrawnPngDataUrl(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== 'string' || value.length > maxLength) return undefined;
  return /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value) ? value : undefined;
}
function clampSaveNumber(value: unknown, fallback: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, numOr(value, fallback)));
}

/** お絵かき仲間の技を生成側の範囲へ丸める(壊れた値で戦闘計算がNaN・巨大化しないように)。 */
function sanitizeDrawnSkillProfile(value: unknown, fallbackName: string, fallbackElement: ElementKey): SkillDef {
  const fallback: SkillDef = {
    role: 'attack', name: fallbackName || 'らくがきアタック', dmgMult: 1.25, mpCost: 8,
    effectElement: fallbackElement, motion: 'smash', desc: '自分で描いた、じぶんだけの必殺技',
  };
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fallback;
  const src = value as Record<string, unknown>;
  const roles = ['attack', 'heal', 'buff', 'debuff', 'revive', 'taunt'];
  const motions = ['spin', 'heal', 'buff', 'jump', 'slash', 'debuff', 'smash', 'revive', 'guard', 'fishing'];
  const elements = ['fire', 'water', 'nature', 'dark', 'light'];
  const out: Record<string, unknown> = { ...fallback };
  if (typeof src.role === 'string' && roles.includes(src.role)) out.role = src.role;
  if (typeof src.name === 'string' && src.name.trim()) out.name = src.name.slice(0, 40);
  if (typeof src.desc === 'string') out.desc = src.desc.slice(0, 200);
  if (typeof src.motion === 'string' && motions.includes(src.motion)) out.motion = src.motion;
  if (typeof src.effectElement === 'string' && elements.includes(src.effectElement)) out.effectElement = src.effectElement;
  // 倍率・割合・確率・ターン数などの数値は、有限なものだけを現実的な範囲へ丸める
  const numericRanges: Record<string, [number, number]> = {
    mpCost: [0, 99], dmgMult: [0, 5], hits: [1, 10], healPct: [0, 1], atkDebuffMult: [0, 3],
    debuffTurns: [0, 10], hitRate: [0, 1], revivePct: [0, 1], atkBuffMult: [0, 3],
    defBuffMult: [0, 3], spdBuffMult: [0, 3], critBuffPct: [0, 1], critChance: [0, 1],
    confuseChance: [0, 1], confuseTurns: [0, 10], angerChance: [0, 1], angerTurns: [0, 10],
    glareChance: [0, 1], glareTurns: [0, 10], poisonChance: [0, 1], poisonTurns: [0, 10],
    poisonPct: [0, 1], buffTurns: [0, 10], selfDamagePct: [0, 1], tauntTurns: [0, 10],
    selfDefBuffMult: [0, 3], bindTurns: [0, 10], defDebuffMult: [0, 3], spdDebuffMult: [0, 3],
    burnChance: [0, 1], burnTurns: [0, 10], burnPct: [0, 1], lifestealPct: [0, 1],
    mpRestore: [0, 999], counterTurns: [0, 10], counterMult: [0, 5], coverTurns: [0, 10],
    coverMult: [0, 3], chargeMult: [0, 5],
  };
  for (const [key, range] of Object.entries(numericRanges)) {
    if (src[key] !== undefined) out[key] = clampSaveNumber(src[key], Number(fallback[key as keyof SkillDef]) || 0, range[0], range[1]);
  }
  for (const key of ['aoe', 'bindTarget', 'cleanseSelf', 'reviveAll', 'explosion']) {
    if (typeof src[key] === 'boolean') out[key] = src[key];
  }
  if (src.target === 'single' || src.target === 'all') out.target = src.target;
  if (src.targetKind === 'alive' || src.targetKind === 'fainted') out.targetKind = src.targetKind;
  if (src.cleanse === 'target' || src.cleanse === 'all') out.cleanse = src.cleanse;
  return out as unknown as SkillDef;
}

/**
 * セーブされた仲間データから、実際に使えるfighterオブジェクトを復元する
 * @param data - serializeMonster() で作られたデータ
 * @param findEquip - id → 装備アイテム を引くヘルパー
 * @returns 復元したfighter。未知の種族の場合はnull
 */
function deserializeMonster(
  data: SerializedMonster,
  findEquip: (id: number | null | undefined) => EquipItemLike | null,
  // 2026/12/06 追加(宝箱見直し Phase 3): 専用装備の id → アイテム を引くヘルパー (任意)
  findSignatureEquip?: (id: number | null | undefined) => SignatureEquipItem | null
): Fighter | null {
  // 2026/12/15 修正(セーブ夜間点検): typeName が文字列でない要素({}・数値など)が
  // 1つあるだけで例外になり、セーブ全体が読めなくなっていた。壊れた要素だけ読み飛ばす。
  if (!data || typeof data !== 'object' || typeof (data as any).typeName !== 'string' || !(data as any).typeName) return null;
  // 2026/08/02 追加、2026/08/03 復元: タケオ(恒久仲間化した場合)はENEMY_TYPESに登録されていない
  // 特別枠なので、通常の種族検索とは別に専用のtypeを組み立てる。これが無いと、タケオを仲間にした
  // 状態でセーブ→リロードすると型が見つからず消えてしまう。
  // 2026/09/25 修正: 名前(typeName)だけでタケオ/桜餅判定していたため、もし
  // お絵かきの「はじめての仲間」に「タケオ」「桜餅」とそのまま名付けた場合、
  // リロード時に本物のタケオ/桜餅(専用モデル・専用ステータス)として誤って
  // 復元されてしまうバグがあった。isDrawnAlly(保存時に明示的に立てるフラグ)を先に見ることで、
  // 名前が偶然一致していてもお絵かきの仲間として正しく復元されるようにする。
  // 2026/10/08 追加: 最大MPがレベルで伸びる設計になったので、旧セーブ(最大MP30固定)も現在のレベルぶんまで
  // 引き上げて復元する(増えたぶんは現在MPにも足す)。party.tsが無い環境(単体テスト)では従来どおり保存値を使う。
  const mpFallback = (typeof SKILL_MP_MAX !== 'undefined') ? SKILL_MP_MAX : 30;
  const mpRestored: { mp: number; maxMp: number } = (typeof resolveMpForLevel === 'function')
    ? resolveMpForLevel(data.mp, data.maxMp, data.level)
    // 2026/12/03 修正(第1周B): resolveMpForLevel が無い環境(単体テスト)のフォールバックも
    // NaN を通さない。typeof だけだと NaN が通り、MP が NaN になってしまう。
    : (() => { const mm = Math.max(1, Math.floor(numOr(data.maxMp, mpFallback))); return { mp: Math.max(0, Math.min(mm, numOr(data.mp, mm))), maxMp: mm }; })();
  const isDrawnAlly = !!data.isDrawnAlly;
  const isTakeo = !isDrawnAlly && data.typeName === 'タケオ';
  const isSweetPotato = !isDrawnAlly && (data.typeName === 'スイートポテト' || data.typeName === '桜餅'); // 2026/12/13 改名: 保存キーは旧名、表示名の新名でも読める
  // 2026/12/03 追加: 旧名の仲間のセーブ移行。旧「黒蜜の記憶喰らい」は
  // 「ダークモンブラン」に置き換わったので、旧名で保存された仲間も新名で引く。
  // 2026/12/04 追加: ステージ1の改名(チョコおばけ→チョコドロップ、
  // ホールケーキ王→バースデーケーキ王)分も同じ仕組みで寄せる。
  // 2026/12/04 追加(セーブ互換性総点検): EXボス(祭壇)として捕獲した個体は
  // typeName が「怒りの〜」で保存されるが、ENEMY_TYPES には素の種族名しか無いため、
  // そのままだと種族が引けずに読み飛ばされ、捕獲した仲間がリロードで消えていた。
  // 戦闘モーションの参照(battle-scene.ts)が「怒りの」を外して引く流儀に合わせ、
  // 接頭辞を外して引き直す。旧名のEX個体(怒りのホールケーキ王)にも効くよう、
  // 外した名前にも対応表を適用する。引けない名前はそのまま返す(呼び出し側で未知扱い)。
  const TYPE_NAME_ALIASES: Record<string, string> = {
    '黒蜜の記憶喰らい': 'ダークモンブラン',
    'チョコおばけ': 'チョコドロップ',
    'ビターチョコおばけ': 'ビターチョコドロップ',
    'ホールケーキ王': 'バースデーケーキ王',
    'ホールケーキ大王': 'バースデーケーキ大王',
    // 2026/12/12 追加: もりのぬし→毒きのこ (ユーザー決定、表示名のみ)
    'もりのぬし': '毒きのこ',
    '大樹のぬし': '毒きのこぐも',
    // 2026/12/13 改名: スイートポテト→桜餅 (表示名のみ。保存キーは旧名のまま)
    'スイートポテト': '桜餅',
    // 2026/12/14 改名: からあげ番長→ニワトリ番長 (ユーザー決定、表示名のみ)
    'からあげ番長': 'ニワトリ番長',
    '骨付きからあげ番長': '骨付きニワトリ番長',
    // 2026/12/16 改名: ストーンゴーレム→ロックチョコゴーレム→2026/12/19 ロックゴーレム
    'ストーンゴーレム': 'ロックゴーレム',
    // 2026/12/16 改名: 飴の大龍→おこげ龍
    '飴の大龍': 'おこげ龍',
    // 2026/12/17 改名: ギョロリ大王→あら煮大王→2026/12/19 あおカニ大王
    'ギョロリ大王': 'あおカニ大王',
    '深海のギョロリ大王': '深海のあおカニ大王',
    // 2026/12/19 改名: 名前と見た目の不一致修正 (旧名セーブの仲間を新名へ寄せる)
    'みたらし団子三兄弟': 'はなみ団子三兄弟',
    'ごまみたらし団子三兄弟': '三色はなみ団子三兄弟',
    'タコスファイター': 'ブリトーファイター',
    '炎のタコスファイター': '炎のブリトーファイター',
    'ゆでたまごぼうや': 'ゆでたまご兄弟',
    'たこやきボンバー': 'たこやき一舟ボンバー',
    '特製たこやきボンバー': '特製たこやき一舟ボンバー',
    '大とろにぎり坊や': 'ねぎとろ巻き坊や',
    'アレパファイター': 'まるパンファイター',
    '目覚めのアレパファイター': '目覚めのまるパンファイター',
    '毒きのこ大王': '毒きのこぐも',
    'あら煮大王': 'あおカニ大王',
    '深海のあら煮大王': '深海のあおカニ大王',
    'ロックチョコゴーレム': 'ロックゴーレム',
    'ソフトクリームスライム': 'ソフトクリームの精',
    // 2026/12/19 改名: いか大将→ぷかぷかいか (姿に合わせた表示名のみ)
    'いか大将': 'ぷかぷかいか',
    '深海のいか大将': 'よるのぷかぷかいか',
    // 2026/12/19 改名: 名前の偏り解消(ユーザー決定、表示名のみ)
    'スイカバーの精': 'しゃりしゃりスイカバー',
    '抹茶アイスの精': '抹茶アイス侍',
    'どら焼きぼうや': 'どら焼き職人',
    'カステラぼうや': 'ふわふわカステラ',
    // 2026/12/24 改名: マスクメロン将軍→ココナッツ大将軍 (ユーザー決定。旧名セーブの仲間を新名へ寄せる)
    'マスクメロン将軍': 'ココナッツ大将軍',
    '大将軍マスクメロン': '大将軍ココナッツ',
  };
  // 2026/12/26 修正(周CA): 進化形の名前(旧名・現行名とも)で保存された仲間も引けるようにする。
  // 別名表には進化形の旧名(大将軍マスクメロン等)があるのに、寄せ先が進化形名だと
  // 種族名検索に当たらず、仲間が「知らない種族」として姿を消していた。
  const isKnownTypeOrEvolvedName = (n: string): boolean =>
    ENEMY_TYPES.some(t => t.name === n || t.evolvedName === n);
  const resolveSavedTypeName = (name: string): string => {
    const direct = TYPE_NAME_ALIASES[name] ?? name;
    if (isKnownTypeOrEvolvedName(direct)) return direct;
    if (direct.startsWith('怒りの')) {
      const base = direct.slice('怒りの'.length);
      const resolvedBase = TYPE_NAME_ALIASES[base] ?? base;
      if (isKnownTypeOrEvolvedName(resolvedBase)) return resolvedBase;
    }
    return direct;
  };
  const resolvedTypeName = resolveSavedTypeName(data.typeName);
  // 2026/09/25 追加: お絵かきの「はじめての仲間」。名前はプレイヤーごとに違うので
  // typeNameでは判別できず、専用フラグ(isDrawnAlly)で見分ける。
  // 2026/12/15 修正(セーブ夜間点検): 見た目パラメータを生成側の範囲
  // (character-draw.ts: aspect 0.55〜1.8 / coverage 0.15〜1 / spikeCount 0〜6)へ丸め、
  // 画像は安全なPNG data URLだけを保持する。巨大値でモデル生成が長時間回る・
  // 引用符で img 属性を抜ける経路を塞ぐ。
  const drawnElements: ElementKey[] = ['fire', 'water', 'nature', 'dark', 'light'];
  const drawnVisual: DrawnAllyVisual | null = isDrawnAlly ? {
    primaryElement: drawnElements.includes(data.drawnPrimaryElement as ElementKey) ? data.drawnPrimaryElement as ElementKey : 'fire',
    secondaryElement: drawnElements.includes(data.drawnSecondaryElement as ElementKey) ? data.drawnSecondaryElement as ElementKey : null,
    primaryColor: Math.floor(clampSaveNumber(data.drawnPrimaryColor, 0xcccccc, 0, 0xffffff)),
    secondaryColor: Math.floor(clampSaveNumber(data.drawnSecondaryColor, 0x888888, 0, 0xffffff)),
    aspect: clampSaveNumber(data.drawnAspect, 1, 0.55, 1.8),
    coverage: clampSaveNumber(data.drawnCoverage, 0.5, 0.15, 1),
    spikeCount: Math.floor(clampSaveNumber(data.drawnSpikeCount, 2, 0, 6)),
    imageDataUrl: safeDrawnPngDataUrl(data.drawnImageDataUrl, 2000000),
    iconUrl: safeDrawnPngDataUrl(data.drawnIconUrl, 200000),
  } : null;
  // 2026/09/28 追加: ロード直後(=実際にモデルが必要になるより前)に絵のデコードを始めておく。
  // これが無いと、ロード後いちばん最初にこの仲間のモデルが必要になった瞬間だけ、
  // 一瞬ブロブ→絵にすり替わる形になってしまう。
  if (isDrawnAlly && drawnVisual && typeof preloadDrawnAllyArt === 'function') preloadDrawnAllyArt(drawnVisual);
  const type = isTakeo
    ? { name: 'タケオ', evolvedName: 'タケオ', color: 0xffffff, element: 'light',
        skillProfile: {
          role: 'attack', name: '一本釣りスラッシュ', dmgMult: 1.35, mpCost: 9,
          effectElement: 'light', motion: 'fishing', desc: '釣り竿でてき1体を ひきよせて 斬りつける',
        },
        build: (typeof buildTakeoNPC === 'function') ? buildTakeoNPC : buildTrainerModel } satisfies FighterTypeRef
    : isSweetPotato
      ? { name: '桜餅', evolvedName: '桜餅', color: 0xd9875a, element: 'water',
          skillProfile: {
            role: 'buff', name: 'みんな応援！', effectElement: 'light', // 2026/12/16 委任判断: 持続は依頼どおり2ターン(倍率・会心・MPは不変)
            atkBuffMult: 1.25, critBuffPct: 0.15, buffTurns: 2, mpCost: 10,
            desc: 'みかた全員の こうげきりょくと 会心率を 2ターン上げる',
          },
          build: (typeof buildSweetPotatoNPC === 'function') ? buildSweetPotatoNPC : buildTrainerModel } satisfies FighterTypeRef
    : (isDrawnAlly && drawnVisual)
      ? { name: data.typeName, evolvedName: data.typeName, color: drawnVisual.primaryColor, element: drawnVisual.primaryElement,
          drawnVisual,
          skillProfile: sanitizeDrawnSkillProfile(
            data.drawnSkillProfile,
            (typeof data.drawnSkillName === 'string' && data.drawnSkillName) ? data.drawnSkillName.slice(0, 40) : 'らくがきアタック',
            drawnVisual.primaryElement,
          ),
          build: (typeof buildDrawnAllyModel === 'function')
            ? () => buildDrawnAllyModel(drawnVisual)
            : buildTrainerModel } satisfies FighterTypeRef
    : ((typeof window !== 'undefined' && typeof (window as any).getCoopMiniType === 'function' && (window as any).getCoopMiniType(data.typeName))
      ? (window as any).getCoopMiniType(data.typeName)
      // 2026/12/26 修正(周CA): 進化形名で保存されていたら素の種族を引き、進化済みとして戻す
      : ENEMY_TYPES.find(t => t.name === resolvedTypeName)
        ?? ENEMY_TYPES.find(t => t.evolvedName === resolvedTypeName));
  if (!type) return null; // 未知の種族データは読み飛ばす(将来のバージョン差異対策)
  const restoredEvolved = !!data.evolved
    || (type.name !== resolvedTypeName && type.evolvedName === resolvedTypeName);

  // 2026/12/03 修正(小バグS4): 数値項目が型チェックなしで復元されていた。
  // 壊れたセーブ・改ざんされたセーブで undefined / NaN が入ると、HP表示や戦闘計算が壊れる。
  // 有限な数値でなければ種族の既定値にフォールバックし、HPは最大HPの範囲に収める。
  // 2026/12/03 修正(第1周B): S4 では NaN・undefined しか弾いていなかった。
  // 負の最大HP(HPは0に丸められるのに最大HPだけ負のまま残る)・負の攻撃・レア度999
  // (★を999個描く)・レベル99999 も通っていたので、範囲も収める。
  const maxLevel = (typeof MAX_LEVEL === 'number' && Number.isFinite(MAX_LEVEL)) ? MAX_LEVEL : 100;
  const restoredMaxHp = Math.max(1, Math.floor(numOr(data.maxHp, numOr(data.hp, (type as any).baseHp || 10))));
  const restoredHp = Math.max(0, Math.min(restoredMaxHp, numOr(data.hp, restoredMaxHp)));
  const f: Fighter = {
    name:    (restoredEvolved ? (type.evolvedName ?? type.name) : type.name) ?? '（不明）',
    color:   type.color,
    typeRef: type,
    element: type.element,
    hp:      restoredHp,
    maxHp:   restoredMaxHp,
    atk:     Math.max(0, Math.floor(numOr(data.atk, (type as any).atk || 5))),
    level:   Math.max(1, Math.min(maxLevel, Math.floor(numOr(data.level, 1)))),
    exp:     Math.max(0, numOr(data.exp, 0)),
    // 2026/09/03 仕様変更: 「島の仲間たち」(タケオ/桜餅)はレア度★4固定。
    // それ以前に加入していた旧セーブでは★1/★2のまま保存されているため、ロード時に強制する。
    rarity:  (isTakeo || isSweetPotato) ? 4 : Math.max(1, Math.min(5, Math.floor(numOr(data.rarity, 1)))),
    evolved: restoredEvolved,
    isTakeoAlly: isTakeo, // 識別用フラグ
    isSweetPotatoAlly: isSweetPotato,
    isDrawnAlly, // 2026/09/25 追加: 識別用フラグ
    // MP (2026/07/27 追加。旧セーブデータには無いのでフォールバックする)
    mp:      mpRestored.mp,
    maxMp:   mpRestored.maxMp,
    equips:  { 頭: null, 服: null, 足: null },
    // 鮮度システム (2026/08/01 追加): 旧セーブには無いので 0(=新鮮) にフォールバック
    // タケオはFRESHNESS_TABLE未登録なのでどのみち鮮度の対象外になる(腐らない)
    freshnessElapsedMs: (typeof data.freshnessElapsedMs === 'number' && Number.isFinite(data.freshnessElapsedMs)) ? Math.max(0, data.freshnessElapsedMs) : 0,
    // 2026/12/03 追加(小バグA-6): 割引シールの劣化倍率を復元する(無ければ1倍)。
    freshnessDecayMult: (typeof data.freshnessDecayMult === 'number' && Number.isFinite(data.freshnessDecayMult)) ? data.freshnessDecayMult : 1,
    lastFreshnessTick: Date.now(),
    // 2026/12/09 追加: プレゼント育成の合計を復元する(無ければ 0。上限 HP30・こうげき10・MP20 に丸める)
    presentBonusHp: (typeof data.presentBonusHp === 'number' && Number.isFinite(data.presentBonusHp)) ? Math.max(0, Math.min(30, Math.floor(data.presentBonusHp))) : 0,
    presentBonusAtk: (typeof data.presentBonusAtk === 'number' && Number.isFinite(data.presentBonusAtk)) ? Math.max(0, Math.min(10, Math.floor(data.presentBonusAtk))) : 0,
    presentBonusMp: (typeof data.presentBonusMp === 'number' && Number.isFinite(data.presentBonusMp)) ? Math.max(0, Math.min(20, Math.floor(data.presentBonusMp))) : 0,
    // 2026/12/03 追加(釣り大会): かびた仲間(旧セーブには無いので無ければ「かびていない」)
    molded: !!data.molded,
    moldedFrom: (typeof data.moldedFrom === 'string') ? resolveSavedTypeName(data.moldedFrom) : '',
    // 2026/12/03 追加(第1周B): ムキムキマン加入フラグ(旧セーブには無いので無ければ false)
    isMukimukiAlly: !!data.isMukimukiAlly,
    // 2026/12/18 追加(冷蔵庫仕様 v8): 配置・期限印字・ラップを検証して復元する。
    // 壊れた値は未配置・未確認・未判定へ倒す(仲間自体は消さない)。
    // slot 4/5 は旧配置(各段6体時代)として受け入れ、autoPlaceFridge が同じ段へ読み替える。
    ...(() => {
      const shelf = data.fridgeShelf, slot = data.fridgeSlot, page = data.fridgePage;
      const placed = Number.isInteger(shelf) && (shelf as number) >= 0 && (shelf as number) <= 2
        && Number.isInteger(slot) && (slot as number) >= 0 && (slot as number) <= 5
        && Number.isInteger(page) && (page as number) >= 0 && (page as number) <= 10000;
      const wrapResult = (data.wrapResult === 'fail' || data.wrapResult === 'success' || data.wrapResult === 'great')
        ? data.wrapResult : null;
      return {
        fridgeShelf: placed ? shelf : null,
        fridgeSlot: placed ? slot : null,
        fridgePage: placed ? page : null,
        expiryPrintPos: (data.expiryPrintPos === 'back' || data.expiryPrintPos === 'bottom' || data.expiryPrintPos === 'side')
          ? data.expiryPrintPos : null,
        expiryChecked: !!data.expiryChecked,
        wrapResult,
        wrapped: !!data.wrapped && (wrapResult === 'success' || wrapResult === 'great'),
        wrapBonusHp: Math.max(0, Math.min(9999, Math.floor(numOr(data.wrapBonusHp, 0)))),
        wrapBonusAtk: Math.max(0, Math.min(9999, Math.floor(numOr(data.wrapBonusAtk, 0)))),
      };
    })(),
  };
  // 期限印字場所の確定とラップ上乗せの整合(fridge.ts がある環境だけ)
  if (typeof window !== 'undefined' && typeof (window as any).ensureFridgeFields === 'function') {
    (window as any).ensureFridgeFields(f);
  }

  // 2026/12/03 修正(第1周B): 劣化倍率の範囲を 0〜10 に収める。負数だと鮮度が若返り、
  // 巨大値だと即期限切れになる(壊れたセーブ対策。ふつうは 1 か 2.5)。
  if (typeof f.freshnessDecayMult === 'number') f.freshnessDecayMult = Math.max(0, Math.min(10, f.freshnessDecayMult));

  // 2026/12/09 追加: お絵かき味方の性格とすばやさ寄せを復元する(型と範囲を検証する)
  if (isDrawnAlly) {
    if (typeof data.drawnPersonality === 'string' && data.drawnPersonality.trim()) {
      f.drawnPersonality = data.drawnPersonality.trim().slice(0, 60);
    }
    if (typeof data.drawnSpd === 'number' && Number.isFinite(data.drawnSpd)) {
      f.spd = Math.max(1, Math.min(40, Math.floor(data.drawnSpd)));
    }
  }

  (['頭', '服', '足'] as EquipPartKey[]).forEach(part => {
    const item = findEquip(data.equips && data.equips[part]);
    // 2026/12/16 修正: 部位不一致・同一装備の多重参照をリンクしない
    if (item && item.part === part && !item.equippedTo) { f.equips[part] = item; item.equippedTo = f; }
  });

  // 2026/12/06 追加(宝箱見直し Phase 3): 専用装備のリンク復元。
  // 種族が合うときだけ付ける (合わない・見つからない場合は外れたまま。normalize でも再確認する)。
  if (findSignatureEquip && typeof data.signatureEquipId === 'number') {
    const sig = findSignatureEquip(data.signatureEquipId);
    // 周CA: 進化形名で保存されていた仲間でも、専用装備の種族(素の名前)と合えば付ける
    if (sig && (sig.speciesName === resolvedTypeName || sig.speciesName === type.name) && !sig.equippedTo) {
      f.signatureEquip = sig;
      sig.equippedTo = f;
    }
  }

  return f;
}

/** 現在のゲーム状態をまるごとシリアライズする */
/** 2026/12/03 追加(バグ修正の弾・大2の救済): バグで届かなかった薬の報酬の補償を済ませたかどうか。 */
let potionCompensationGranted = false;
/** 2026/12/06 追加(おまつり削除): まつりの実りの換金を済ませたかどうか(セーブに残す)。 */
let festivalFruitsConverted = false;
/** 換金で増えたコイン数(ロード成功時のトースト用。セーブには残さない)。 */
let festivalFruitConversionCoins = 0;
let lookoutRemovalRefundCoins = 0;

// 2026/12/10 追加(旧クライアントのバージョンずれ対策): 読み込んだセーブの
// 未知項目(このクライアントが知らないトップレベル項目)の持ち越し。
// 将来このクライアントが「古い側」になったとき、知らない項目を次のセーブで
// 落として消してしまわないための防御。既知項目は buildSaveData の現行値で
// 上書きし、未知項目だけを持ち越す。SAVE_KNOWN_FIELDS は buildSaveData が
// 書き出す全キーの一覧で、項目を足したらここにも足すこと
// (test_save_version_guard.js がずれを固定する)。
const SAVE_KNOWN_FIELDS = new Set<string>([
  'version', 'savedAt', 'updatedAt', 'coins', 'diamonds', 'stageProofs',
  'trainer', 'party', 'box', 'pendingRecruits', 'equipInventory',
  'signatureEquipInventory', 'signatureEquipObtained',
  'stages', 'openedChests', 'pressedSwitches', 'brokenCrackedWalls',
  'stage12SolvedRooms', 'storyItems', 'storyFlags', 'claimedPresentIds', 'claimedArenaRewardMilestones',
  'stamina', 'lastStaminaTick', 'pendingFoodPoisons',
  'fishCount', 'fishFoodCount',
  'loginBonusLastDate', 'loginBonusClaimedDays', 'loginBonusCyclesCompleted',
  'loginBonusDismissedDate',
  'fishInventory', 'nutrientBuffer', 'eatenBonus', 'fishStock',
  'takeoAffinity', 'takeoRecruited', 'fishingRodTier', 'baitCount',
  'dailyQuizCount', 'dailyQuizDayKey', 'dailyJankenCount', 'dailyJankenDayKey',
  'discoveredMonsters', 'caughtMonsters', 'seenEvolvedMonsters',
  'discoveredWeaknesses', 'eatenMonsters', 'caughtCounts',
  'loreMaxLevels', 'loreBossDefeatCounts', 'clearedCorridors',
  'exStageState', 'seenShopAssortmentTier', 'consumables',
  'decorationInventory', 'placedDecorations', 'freeDecorations',
  'placedDecorationRotations',
  'decoHpBonusApplied', 'decoAtkBonusApplied', 'decoMpBonusApplied',
  'islandExpansionLevel', 'potionCompensationGranted',
  'dexClaimedMilestones', 'dexHpBonus', 'dexAtkBonus',
  'dexSpeedBonusMult', 'dexExpBonusMult', 'dexCoinBonusMult', 'dexCompletedAt',
  'cooking', 'compost', 'field', 'festivalFruitsConverted',
  'sailing', 'bossRushGate', 'infiniteIsland', 'eventGarden', 'fieldBattle',
  'islandMovableDecorations',
]);
let preservedUnknownSaveFields: Record<string, unknown> = {};

// 2026/12/14 追加(夜間点検): このクライアントが知らない種族の仲間の持ち越し。
// 種族が足された新しいセーブを古いクライアントで開くと、deserializeMonster が
// null を返して静かに落ち、次のセーブで永久に消えていた(未知項目の持ち越しと
// 同じ問題)。読み込めなかった個体は元の記録のまま控え、ボックスへ書き戻す。
// 更新したクライアントで開き直せば通常の仲間として戻る。
let preservedUnknownMonsters: Record<string, unknown>[] = [];
function preserveUnknownMonster(data: unknown): void {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return;
  const typeName = (data as Record<string, unknown>).typeName;
  if (typeof typeName !== 'string' || !typeName) return;
  try {
    const text = JSON.stringify(data);
    // 巨大な記録を持ち越すと保存が容量不足で詰むため上限を設ける
    if (typeof text !== 'string' || text.length > 700 * 1024) return;
    preservedUnknownMonsters.push(JSON.parse(text));
  } catch (err) { /* JSON化できない記録は持ち越さない */ }
}

// 2026/12/17 追加(夜間点検): 読み込み専用の旧項目は、折り込み後に書き戻さない。
// 未知項目として控えると保存のたびに永久に残り続けるため、持ち越しから外す。
const SAVE_LEGACY_FIELDS = new Set<string>(['bossRush', 'bossRushDefeatedCounts', 'festival']);

/** 読み込んだセーブから未知項目だけを控える(loadGame 成功時に呼ぶ)。 */
function captureUnknownSaveFields(data: any): void {
  preservedUnknownSaveFields = {};
  if (!data || typeof data !== 'object') return;
  // 2026/12/17 追加(夜間点検): 巨大な未知項目を持ち越すと、以後の保存が
  // 容量不足で恒常的に失敗する詰みになる。1項目256KB・合計512KB・64件を
  // 超える分は持ち越さない(通常の将来項目はこの範囲に収まる想定)。
  let preservedBytes = 0;
  let preservedCount = 0;
  for (const key of Object.keys(data)) {
    if (SAVE_KNOWN_FIELDS.has(key)) continue;
    if (SAVE_LEGACY_FIELDS.has(key)) continue;
    // プロトタイプ汚染につながるキーは持ち越さない
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    if (preservedCount >= 64) break;
    try {
      const text = JSON.stringify(data[key]);
      if (typeof text !== 'string') continue;
      if (text.length > 256 * 1024) continue;
      if (preservedBytes + text.length > 512 * 1024) continue;
      preservedUnknownSaveFields[key] = JSON.parse(text);
      preservedBytes += text.length;
      preservedCount += 1;
    } catch (err) { /* JSON化できない値は持ち越さない */ }
  }
}

function buildSaveData(): SaveData {
  // 2026/12/24修正(周J): ムキムキマン挑戦中は party が空のため、
  // 保存には退避パーティを合成する(勝利確定後の保存で仲間を消さない。
  // メモリ上の party は戦闘終了まで空のまま=リザルト表示に混ざらない)。
  const savedChallengeParty = (typeof getMukimukiChallengeSavedParty === 'function')
    ? getMukimukiChallengeSavedParty() : null;
  const partyForSave = savedChallengeParty || party;
  return {
    // 未知項目を先に置き、既知項目は現行値で上書きする
    ...(typeof preservedUnknownSaveFields !== 'undefined' ? preservedUnknownSaveFields : {}),
    version: (typeof SAVE_VERSION !== 'undefined') ? SAVE_VERSION : 1,
    savedAt: Date.now(),
    updatedAt: Date.now(),
    coins, diamonds, stageProofs,
    trainer: serializeFighterCommon(TRAINER),
    party:   partyForSave.map(serializeMonster),
    // 知らない種族の仲間は元の記録のままボックスへ書き戻す(消さない)
    box:     [...box.map(serializeMonster),
      ...(typeof preservedUnknownMonsters !== 'undefined'
        ? preservedUnknownMonsters.map(m => JSON.parse(JSON.stringify(m))) : [])],
    // 2026/12/14 追加(リリース前点検): 保留中の捕獲個体も控える(読み込みで迎える)
    pendingRecruits: (typeof window.getPendingRecruitFighters === 'function'
      ? window.getPendingRecruitFighters() : []).map(serializeMonster),
    equipInventory: playerEquipInventory.map(it => ({
      id: it.id, name: it.name, part: it.part, rarity: it.rarity,
      hpBonus: it.hpBonus, atkBonus: it.atkBonus, specialEffect: it.specialEffect,
      // 2026/12/06 追加(宝箱見直し Phase 4): 特技変更装備の定義キー。旧セーブには無い (undefined は保存時に落ちる)
      skillChangeKey: it.skillChangeKey,
      // 2026/12/06 追加(装備拡充): 効果つき装備の定義キー。同上
      effectEquipKey: it.effectEquipKey,
    })),
    // 2026/12/06 追加(宝箱見直し Phase 3): 専用装備の所持 (id と定義 key のみ) と図鑑の入手記録
    signatureEquipInventory: (typeof signatureEquipInventory !== 'undefined' ? signatureEquipInventory : []).map(it => ({ id: it.id, key: it.key })),
    signatureEquipObtained: (typeof signatureEquipObtained !== 'undefined') ? Array.from(signatureEquipObtained) : [],
    stages: STAGES.map(st => ({ no: st.no, unlocked: st.unlocked })),
    // 2026/07/25 追加: 開封済みの宝箱は再訪しても二度と出現しないようにする
    openedChests: Array.from(openedChestIds),
    // 2026/09/11 追加: 押したスイッチも開封済み宝箱と同じ考え方で保存し、
    // 学びの回廊往復やページ再読み込みをまたいでも押した状態を保つ
    pressedSwitches: (typeof pressedSwitchIds !== 'undefined') ? Array.from(pressedSwitchIds) : [],
    // 2026/12/03 追加: 壊したひび割れた壁（隠し部屋）。開封済み宝箱・押したスイッチと同じ考え方
    brokenCrackedWalls: (typeof brokenCrackedWalls !== 'undefined') ? Array.from(brokenCrackedWalls) : [],
    // 2026/12/03 追加(dp): 解いたステージ12の部屋。開封済み宝箱・押したスイッチと同じ考え方
    stage12SolvedRooms: (typeof stage12SolvedRooms !== 'undefined') ? Array.from(stage12SolvedRooms) : [],
    // 2026/07/27 追加: 集めたものがたりアイテム
    storyItems: (typeof storyItems !== 'undefined') ? Array.from(storyItems) : [],
    // 2026/07/26 追加: 見た会話(ストーリー)の記録
    storyFlags: (typeof storyFlags !== 'undefined') ? storyFlags : {},
    // 2026/12/08 追加(H-5): プレゼント付与済みID(任意項目。旧クライアントは無視する)
    claimedPresentIds: (typeof claimedPresentIds !== 'undefined') ? Array.from(claimedPresentIds) : [],
    claimedArenaRewardMilestones: (typeof claimedArenaRewardMilestones !== 'undefined') ? Array.from(claimedArenaRewardMilestones) : [],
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
    // 2026/12/04 追加(周期制): 完了した周期の数
    loginBonusCyclesCompleted: (typeof loginBonusCyclesCompleted === 'number') ? loginBonusCyclesCompleted : 0,
    // 2026/12/03 追加(小バグ29): 「あとで」で閉じた日
    loginBonusDismissedDate: (typeof loginBonusDismissedDate === 'string') ? loginBonusDismissedDate : '',
    // 2026/12/03 追加(小バグS10): 緊急食のクールダウン(最後に渡した時刻)
    // 2026/10/13 追加: 魚の種別在庫
    fishInventory:  (typeof fishInventory !== 'undefined') ? { ...fishInventory } : {},
    nutrientBuffer: (typeof nutrientBuffer !== 'undefined') ? [...nutrientBuffer] : [],
    // 2026/10/15 追加: 食べた仲間による主人公の永続強化(上限管理・表示用。数値そのものはtrainerに入っている)
    eatenBonus:     (typeof eatenBonus !== 'undefined') ? { ...eatenBonus } : { atk: 0, hp: 0, spd: 0, mp: 0 },
    // 2026/10/13 追加: 魚の傷み。保存の直前までの経過を確定させてから書く(savedAtとの差がオフライン劣化になる)
    fishStock:      (typeof fishStock !== 'undefined')
      ? (typeof tickFish === 'function' && tickFish(), fishStock.map(f => ({ name: f.name, ageMs: f.ageMs, cold: !!f.cold, ...(f.pinnedFresh ? { pinnedFresh: true } : {}) })))
      : [],
    takeoAffinity:  (typeof takeoAffinity === 'number') ? takeoAffinity : 0,
    takeoRecruited: (typeof takeoRecruited === 'boolean') ? takeoRecruited : false,
    // 2026/08/04 追加: つりざお(3段階)・えさ
    fishingRodTier: (typeof fishingRodTier === 'number') ? fishingRodTier : 0,
    baitCount:      (typeof baitCount === 'number') ? baitCount : 0,
    // 2026/08/05 追加: どうぐやの豆知識クイズ(1日の挑戦回数制限)
    dailyQuizCount:   (typeof dailyQuizCount === 'number') ? dailyQuizCount : 0,
    // 2026/12/03 追加(小バグS9): 豆知識クイズのリセット日(JSTの日付)
    dailyQuizDayKey: (typeof dailyQuizDayKey === 'string') ? dailyQuizDayKey : '',
    dailyJankenCount: (typeof dailyJankenCount === 'number') ? dailyJankenCount : 0,
    dailyJankenDayKey: (typeof dailyJankenDayKey === 'string') ? dailyJankenDayKey : '',

    // 2026/08/04 追加: モンスター図鑑(17シート参照)
    // SetはそのままJSONにできないので配列化する
    discoveredMonsters: (typeof discoveredMonsters !== 'undefined') ? Array.from(discoveredMonsters) : [],
    caughtMonsters:     (typeof caughtMonsters !== 'undefined') ? Array.from(caughtMonsters) : [],
    seenEvolvedMonsters: (typeof seenEvolvedMonsters !== 'undefined') ? Array.from(seenEvolvedMonsters) : [],
    discoveredWeaknesses: (typeof discoveredWeaknesses !== 'undefined') ? Array.from(discoveredWeaknesses) : [],
    eatenMonsters: (typeof eatenMonsters !== 'undefined') ? Array.from(eatenMonsters) : [],
    caughtCounts:       (typeof caughtCounts !== 'undefined') ? caughtCounts : {},
    // 2026/12/06 追加: 図鑑「設定」の解放導出用(種族別の最高到達レベル/ボス撃破回数)
    loreMaxLevels:       (typeof loreMaxLevels !== 'undefined') ? loreMaxLevels : {},
    loreBossDefeatCounts: (typeof loreBossDefeatCounts !== 'undefined') ? loreBossDefeatCounts : {},
    // 2026/08/04 追加: 学びの回廊(16シート)。知識の門パートをクリア済みのステージ番号
    clearedCorridors:  (typeof clearedCorridors !== 'undefined') ? Array.from(clearedCorridors) : [],
    // 2026/08/10 追加: EXステージ(証の祭壇)の解放/クリア状況
    exStageState: (typeof exStageState !== 'undefined') ? exStageState.map(s => ({ unlocked: !!s.unlocked, cleared: !!s.cleared })) : [],

    // 2026/08/10 追加: どうぐ屋で買う消費アイテム(きずぐすり/ふっかつのくすり/捕獲保険)の所持数
    // 2026/08/14 追加: MPのくすりもここに含める
    // 2026/12/04 修正(全面点検): フォールバックの potion/revive が実初期値(4/2)と食い違っていた
    // (3/1になっていた)ため、battle-commands.ts の宣言・loadGame の初期化に合わせて統一した。
    seenShopAssortmentTier: (typeof seenShopAssortmentTier === 'number') ? seenShopAssortmentTier : 0,
    consumables: (typeof consumables !== 'undefined')
      ? { potion: consumables.potion, revive: consumables.revive, catchInsurance: consumables.catchInsurance, mpPotion: consumables.mpPotion, potionM: consumables.potionM, potionL: consumables.potionL, potionMax: consumables.potionMax, reviveM: consumables.reviveM, reviveMax: consumables.reviveMax, expBoostBattles: consumables.expBoostBattles, sweetScent: consumables.sweetScent, premiumBait: consumables.premiumBait, expBoostGoldBattles: consumables.expBoostGoldBattles, catchInsuranceGold: consumables.catchInsuranceGold, fullRevivePotion: consumables.fullRevivePotion }
      : { potion: 4, revive: 2, catchInsurance: 0, mpPotion: 2, potionM: 0, potionL: 0, potionMax: 0, reviveM: 0, reviveMax: 0, expBoostBattles: 0, sweetScent: 0, premiumBait: 0, expBoostGoldBattles: 0, catchInsuranceGold: 0, fullRevivePotion: 0 },

    // 2026/09/01 追加: 島のデコレーションモード(かざりアイテムの所持数・どのスロットに何を置いたか)
    decorationInventory: (typeof decorationInventory !== 'undefined') ? decorationInventory : {},
    placedDecorations: (typeof placedDecorations !== 'undefined') ? placedDecorations : {},
    // 2026/12/03 追加: じゆう配置と、スロット設置時の向き
    freeDecorations: (typeof freeDecorations !== 'undefined' && Array.isArray(freeDecorations))
      ? freeDecorations.map(rec => ({ id: rec.id, itemKey: rec.itemKey, x: rec.x, z: rec.z, rotation: rec.rotation }))
      : [],
    placedDecorationRotations: (typeof placedDecorationRotations !== 'undefined') ? placedDecorationRotations : {},
    // 2026/12/09 追加(家具の効果): 反映済みの家具ボーナス合計(読み込み時の二重反映防止)
    decoHpBonusApplied: (typeof (window as any).getDecorationBonusApplied === 'function') ? (window as any).getDecorationBonusApplied().hp : 0,
    decoAtkBonusApplied: (typeof (window as any).getDecorationBonusApplied === 'function') ? (window as any).getDecorationBonusApplied().atk : 0,
    decoMpBonusApplied: (typeof (window as any).getDecorationBonusApplied === 'function') ? (window as any).getDecorationBonusApplied().mp : 0,
    islandExpansionLevel: (typeof islandExpansionLevel === 'number') ? islandExpansionLevel : 0,
    // 2026/12/03 追加(バグ修正の弾・大2の救済): バグで届かなかった薬の報酬の補償を済ませたかどうか
    potionCompensationGranted: potionCompensationGranted,
    // 2026/09/24 追加: 図鑑コンプリート報酬
    dexClaimedMilestones: (typeof dexClaimedMilestones !== 'undefined') ? Array.from(dexClaimedMilestones) : [],
    dexHpBonus:        (typeof dexHpBonus === 'number') ? dexHpBonus : 0,
    dexAtkBonus:       (typeof dexAtkBonus === 'number') ? dexAtkBonus : 0,
    dexSpeedBonusMult: (typeof dexSpeedBonusMult === 'number') ? dexSpeedBonusMult : 1,
    dexExpBonusMult:   (typeof dexExpBonusMult === 'number') ? dexExpBonusMult : 1,
    dexCoinBonusMult:  (typeof dexCoinBonusMult === 'number') ? dexCoinBonusMult : 1,
    dexCompletedAt:    (typeof dexCompletedAt === 'string') ? dexCompletedAt : null,
    cooking: (typeof window.getCookingSaveState === 'function') ? window.getCookingSaveState() : { cookedMeals: [], activeMealName: null },
    compost: (typeof window.getCompostSaveState === 'function') ? window.getCompostSaveState() : { berries: 0, nuts: 0 },
    field: (typeof window.getFieldSaveState === 'function') ? window.getFieldSaveState() : { vegetable: 0, herb: 0, melon: 0 },
    festivalFruitsConverted: festivalFruitsConverted,
    // 2026/12/06 追加(船移動): 発見した島の記録 (任意項目。航行中の状態は保存しない)
    sailing: (typeof window.getSailingSaveState === 'function') ? window.getSailingSaveState() : undefined,
    // 2026/12/09 追加(ボスラッシュ20連戦): 最高連勝・制覇・節目・手紙の記録 (任意項目。旧ボスラッシュ bossRush とは別)
    bossRushGate: (typeof (window as any).getBossRushSaveState === 'function') ? (window as any).getBossRushSaveState() : undefined,
    // 2026/12/10 追加(無限の島): 到達記録・チェックポイント・制覇の記録 (任意項目)
    infiniteIsland: (typeof (window as any).getInfiniteSaveState === 'function') ? (window as any).getInfiniteSaveState() : undefined,
    // 2026/12/13 追加(フィールド戦闘の試作): でかクジラ戦の記録 (任意項目)
    fieldBattle: (typeof (window as any).getFieldBattleSaveState === 'function') ? (window as any).getFieldBattleSaveState() : undefined,
    eventGarden: (typeof window.getEventGardenSaveState === 'function') ? window.getEventGardenSaveState() : undefined,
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
// 2026/12/03 追加(バグ修正の弾・S1/S2): セーブ読み込みの失敗を記録するフラグ。
// loadGame() が失敗したあとにセーブ(「セーブ」ボタン・beforeunload のオートセーブ)を
// 実行すると、壊れたセーブを上書きしてしまう。さらに saveGame() は古い SAVE_KEY を
// _backup にコピーするので、良いバックアップまで壊れた内容で上書きされてしまう。
// そのため、読み込み失敗中は saveGame() を何も書かずに false で返す。
// 解除は読み込み成功・セーブ削除(はじめから)のとき。
let saveLoadFailed = false;

// 2026/12/10 追加(セーブ上書き経路の横展開点検): メモリ上の状態が
// localStorage のセーブを読み込んだもの(または新規開始で作ったもの)かどうかは
// window.__kuutabiSaveStateLoaded で持つ。タイトル画面では loadGame 前のため
// メモリは初期状態のままで、この状態で saveGame(離脱時オートセーブ等)が走ると
// 初期状態のセーブで本物のセーブを上書きし、次回同期でサーバーまで上書きして
// しまう。読み込み済みでない間は、既存セーブがある場合に限り saveGame を
// 何も書かずに返す。立つのは loadGame 成功時と deleteSave(はじめから)のとき。

// 2026/12/10 追加(旧クライアントのバージョンずれ対策): 未来版セーブの判定と案内。
// このクライアントより新しいバージョンのセーブは受け付けない(受け付けると
// 次回セーブで現行バージョンへ黙って書き直され、新しい項目が消えてしまう)。
// 壊れたセーブとは案内を分け、バックアップ復元の案内経路へ回さない。
const FUTURE_SAVE_MESSAGE = '新しいバージョンのセーブです。ゲームを更新してください';

function isFutureSaveVersion(data: any): boolean {
  return !!data && typeof data === 'object' && !Array.isArray(data)
    && typeof data.version === 'number' && Number.isFinite(data.version)
    && typeof SAVE_VERSION !== 'undefined' && data.version > SAVE_VERSION;
}

/** 直近の loadGame 失敗が未来版セーブによるものかどうか。 */
let saveLoadFailedFutureVersion = false;
function isFutureSaveLoadFailed(): boolean {
  return saveLoadFailedFutureVersion;
}
window.isFutureSaveLoadFailed = isFutureSaveLoadFailed;

function showFutureSaveMessage(): void {
  // 2026/12/15 追加(セーブ夜間点検): 具体的な更新方法を添える
  if (typeof showToast === 'function') {
    showToast(`${FUTURE_SAVE_MESSAGE}（ページを再読み込みすると最新版になります。再読み込みしても変わらない場合は、ブラウザのキャッシュを消してから開き直してください）`);
  }
}
window.showFutureSaveMessage = showFutureSaveMessage;

/**
 * 2026/12/03 追加(バグ修正の弾・S2): セーブデータの形をざっくり検証する。
 * loadGame() の JSON.parse 直後と、インポート(importSaveFromFile)で使う。
 * 「型が違う・必須の塊がない」データを弾く。細かいフィールドの欠けは
 * loadGame() 側の typeof ガードが吸収するので、ここでは大枠だけ見る。
 */
function isValidSaveData(data: any): boolean {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  if (typeof data.version !== 'undefined' && (typeof data.version !== 'number' || !Number.isFinite(data.version) || data.version < 1)) return false;
  // 2026/12/08 追加(監視監査): このクライアントより新しいバージョンのセーブは受け付けない。
  // 関数抜き出し評価のテストでも壊れないよう、isFutureSaveVersion と同じ条件を
  // ここに直接書く(判定の意味は isFutureSaveVersion と同一に保つこと)。
  if (typeof data.version === 'number' && Number.isFinite(data.version) && typeof SAVE_VERSION !== 'undefined' && data.version > SAVE_VERSION) return false;
  if (typeof data.coins !== 'undefined' && typeof data.coins !== 'number') return false;
  if (typeof data.diamonds !== 'undefined' && typeof data.diamonds !== 'number') return false;
  if (typeof data.party !== 'undefined' && !Array.isArray(data.party)) return false;
  if (typeof data.box !== 'undefined' && !Array.isArray(data.box)) return false;
  if (typeof data.equipInventory !== 'undefined' && !Array.isArray(data.equipInventory)) return false;
  if (typeof data.trainer !== 'undefined' && (typeof data.trainer !== 'object' || data.trainer === null)) return false;
  // 旧来の存在チェック(最低でも trainer・party・coins・version のどれか1つはある)を残す
  return !!(data.trainer || data.party || data.coins || data.version !== undefined);
}

/**
 * 2026/12/20 追加(セーブ点検): 読み込み・取り込み・付与など「今の進行を
 * 置き換える/書き足す」経路で使う断片判定。isValidSaveData は旧セーブ互換の
 * ため緩く、{version:8} や {coins:1} だけの断片でも通ってしまう。実セーブは
 * どの版でも party(配列)と coins(数値)を必ず持つので、その2つを必須にする。
 * coins が Infinity(1e999)等の壊れた数値でも、読み込み側が0へ丸める既存の
 * 救済を壊さないよう有限までは求めない。
 * 主人公(trainer)欠落の旧セーブ互換は維持する(trainer は必須にしない)。
 * stages の型違いも従来どおり読み込み側の補完に任せる。
 */
function isLoadableSaveData(data: any): boolean {
  if (!isValidSaveData(data)) return false;
  return Array.isArray(data.party) && typeof data.coins === 'number';
}

/**
 * 2026/12/20 追加(セーブ点検): 後読みスクリプト(種族表 ENEMY_TYPES 等)が
 * そろう前にタイトル設定からファイル復元・控え復元すると、仲間復元で
 * 例外になっていた。「つづきから」と同じく全スクリプト完了を待ってから
 * 復元を実行する。入口(src/main.ts)が無い環境では従来どおり即実行する。
 */
function runAfterFullGameScripts(run: () => void): void {
  const w = window as any;
  if (typeof w.isGameFullyLoaded !== 'function' || w.isGameFullyLoaded()) { run(); return; }
  if (w.__kuutabiRestoreWaitPending) return;
  if (!w.gameFullyLoaded || typeof w.gameFullyLoaded.then !== 'function') { run(); return; }
  w.__kuutabiRestoreWaitPending = true;
  if (typeof w.showLoadingOverlay === 'function') w.showLoadingOverlay('読み込み中……');
  const finishWait = () => {
    w.__kuutabiRestoreWaitPending = false;
    if (typeof w.hideLoadingOverlay === 'function') w.hideLoadingOverlay();
  };
  w.gameFullyLoaded.then(
    () => { finishWait(); run(); },
    () => {
      finishWait();
      if (typeof showToast === 'function') showToast('読み込みに失敗した部分があります。ページを再読み込みしてから試してね');
    },
  );
}

/**
 * 2026/12/14 追加(リリース前点検): ファイル読み込み専用の厳しめ判定。
 * isValidSaveData は旧セーブ互換のため緩く、{"coins":1} のような断片や
 * 別ゲームのJSONでも通って進行を消し、サーバーへ同期してしまう。
 * 実セーブには必ずある trainer(オブジェクト)と party(配列)を必須にする。
 */
function isPlausibleSaveFileData(data: any): boolean {
  if (!isValidSaveData(data)) return false;
  // 2026/12/14 追加(ファイル保存・読み込みの最終点検): コインも必須にし、
  // stages が型違いのものも弾く(実セーブはどの版でもコインを必ず持つ)。
  return !!data.trainer && typeof data.trainer === 'object' && !Array.isArray(data.trainer)
    && Array.isArray(data.party)
    && typeof data.coins === 'number' && Number.isFinite(data.coins)
    && (typeof data.stages === 'undefined' || Array.isArray(data.stages));
}

/**
 * 2026/12/03 追加(バグ修正の弾・S1): 壊れたセーブのバックアップからの復元を案内する。
 * タイトル画面の「つづきから」が失敗したときに呼ぶ。バックアップがあれば
 * 確認ダイアログで復元を聞き、無ければ「よめなかった」とだけ伝える。
 * 復元に成功したら、もう一度「つづきから」を押してもらう(島は開かない)。
 */
function tryRestoreSaveBackup(): boolean {
  // 2026/12/10 追加: 未来版セーブは壊れているわけではないので、バックアップ
  // 復元の案内へ回さず、更新案内だけを出す(セーブ自体はそのまま残る)。
  // 関数抜き出し評価のテストでも壊れないよう typeof で守る
  if (typeof saveLoadFailedFutureVersion !== 'undefined' && saveLoadFailedFutureVersion) {
    showFutureSaveMessage();
    return true;
  }
  // 2026/12/19 修正(セーブ点検): 通常の控えが無い・読めない場合でも、競合で
  // 残したもうひとつの続き(_conflictBackup)が読めるならそちらを案内する。
  // 読める控えがあるのに「よめませんでした」で終わらせない。
  const usableBackup = (raw: string | null): string | null => {
    if (!raw) return null;
    // 関数抜き出し評価のテストでも壊れないよう、判定関数が無い場合は従来どおり
    // 控えがあるものとして扱う(実機では必ず定義されている)
    if (typeof isPlausibleSaveFileData !== 'function') return raw;
    try {
      const parsed = JSON.parse(raw.replace(/^\uFEFF/, ''));
      return isPlausibleSaveFileData(parsed) ? raw : null;
    } catch (err) { return null; }
  };
  let backup: string | null = null;
  let conflictBackup: string | null = null;
  try { backup = usableBackup(localStorage.getItem(`${SAVE_KEY}_backup`)); } catch (err) { backup = null; }
  if (!backup) {
    try { conflictBackup = usableBackup(localStorage.getItem(`${SAVE_KEY}_conflictBackup`)); } catch (err) { conflictBackup = null; }
  }
  const source = backup || conflictBackup;
  if (!source) {
    showToast('セーブデータを よめませんでした……');
    return true;
  }
  const fromConflict = !backup;
  const gate = typeof runAfterFullGameScripts === 'function' ? runAfterFullGameScripts : (fn: () => void) => fn();
  const run = () => gate(() => {
    if (fromConflict && typeof captureConflictSwapPrevious === 'function') captureConflictSwapPrevious();
    const ok = restoreSaveContent(source, fromConflict ? 'もうひとつの続きに戻しました！' : 'バックアップから戻しました！');
    // もうひとつの続きから戻した場合は控えの入れ替えも行う(戻す前の続きを控えに残す)
    if (ok && fromConflict && typeof swapConflictBackupAfterRestore === 'function') swapConflictBackupAfterRestore();
  });
  if (typeof openConfirmDialog === 'function') {
    const opened = openConfirmDialog({
      id: 'restore-save-backup',
      message: fromConflict
        ? 'セーブデータを よめませんでした。\nもうひとつの続きから 戻しますか？'
        : 'セーブデータを よめませんでした。\nバックアップから 戻しますか？',
      yesLabel: '戻す',
      noLabel: 'やめる',
      initialFocus: 'no',
      keyboardFollowsFocus: true,
      onYes: () => {
        if (typeof (window as any).withLoadingOverlay === 'function') void (window as any).withLoadingOverlay('読み込み中……', run);
        else run();
      },
    });
    // 2026/12/16 修正: 別の確認表示中で開けなかったら無言で消さない
    if (!opened) showToast('少し待ってから、もう一度「つづきから」を押してね');
  } else {
    run();
  }
  return true;
}
window.tryRestoreSaveBackup = tryRestoreSaveBackup;

// 2026/12/03 追加(小バグS15): 容量不足の失敗を知らせたかどうか(セッションに1回だけ)。
// オートセーブは頻繁に走るため、毎回トーストを出すと連打になる。成功したらリセットする。
let saveQuotaWarned = false;

/**
 * 2026/12/14 追加(セーブ最終点検・複数タブ対策): 2つのセーブ文字列が
 * 「保存時刻と時間経過だけの差」かどうか。別タブが同じ内容を保存し直した
 * だけ(離脱時オートセーブ等)でこのタブの保存まで止めないための判定で、
 * cloud-save.ts の cloudSavesSubstantivelyEqual と同じ考え方。
 * そろえるもの: savedAt/updatedAt/lastStaminaTick/stamina(時間で回復する)、
 * 魚の傷み(fishStock.ageMs)、仲間の鮮度(freshnessElapsedMs)。
 * 読めないもの同士は「同じ」とはみなさない(安全側で上書きを止める)。
 */
function saveDataSubstantivelyEqual(a: string | null, b: string | null): boolean {
  if (!a || !b) return false;
  const canonical = (raw: string): string | null => {
    try {
      // BOM正規化は切り出し実行でも効くようここで直接行う(stripSaveBomは後方定義)
      const parsed = JSON.parse(raw.replace(/^\uFEFF/, ''));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
      const d: Record<string, any> = { ...parsed };
      delete d.savedAt;
      delete d.updatedAt;
      delete d.lastStaminaTick;
      delete d.stamina;
      if (Array.isArray(d.fishStock)) {
        d.fishStock = d.fishStock.map((f: any) => (f && typeof f === 'object' ? { ...f, ageMs: 0 } : f));
      }
      for (const key of ['party', 'box', 'pendingRecruits']) {
        if (Array.isArray(d[key])) {
          d[key] = d[key].map((f: any) => (f && typeof f === 'object' ? { ...f, freshnessElapsedMs: 0 } : f));
        }
      }
      const stable = (v: any): any => {
        if (Array.isArray(v)) return v.map(stable);
        if (v && typeof v === 'object') {
          const out: Record<string, any> = {};
          for (const k of Object.keys(v).sort()) out[k] = stable(v[k]);
          return out;
        }
        return v;
      };
      return JSON.stringify(stable(d));
    } catch (err) {
      return null;
    }
  };
  const ca = canonical(a);
  const cb = canonical(b);
  return ca !== null && cb !== null && ca === cb;
}

function saveGame(showMsg: boolean = true): boolean {
  // 2026/12/14 追加(リリース前点検): ガードで止まる場合、手動セーブ(showMsg)では
  // 無言にせず理由を出す。オートセーブ(showMsg=false)は従来どおり静かに止まる。
  const blocked = (reason: string): boolean => {
    if (showMsg && typeof showToast === 'function') showToast(reason);
    return false;
  };
  // 2026/12/09 追加(実機事故対策): サーバーのセーブを取り込んで再読み込みする
  // 直前は、メモリ上の古い状態を書き戻さない。取り込みで localStorage は
  // サーバーのセーブに置き換わっており、ここで書くと古い状態が復活して
  // サーバーへ同期され、上書き事故になる(cloud-save.ts がフラグを立てる)。
  if ((window as any).__kuutabiSuppressSaveForAdoptReload) return blocked('セーブを取り込み中だよ。少し待ってから試してね');
  // 2026/12/14 追加(セーブ最終点検): 「はじめから」の見た目選択が終わるまでは
  // 保存しない(deleteSave が立てる)。選択中に閉じたらセーブ無しのままになる。
  if ((window as any).__kuutabiSuppressSaveUntilNewGameStarts) return blocked('見た目を決めてから保存するよ');
  // 2026/12/03 追加(バグ修正の弾・S1): 読み込みに失敗したセーブは、セーブで上書きしない。
  // (壊れた内容をバックアップにまで広げてしまうため。解除は読み込み成功・削除のとき)
  if (saveLoadFailed) return blocked('セーブを読み込めていないため、いまは保存できないよ。ページを再読み込みしてね');
  // 2026/12/10 追加(セーブ上書き経路の横展開点検): セーブをまだ読み込んでいない
  // 状態(タイトル画面で「つづきから」前)では、メモリは初期状態のため、既存
  // セーブがある間は書かない。離脱時オートセーブが初期状態を書き戻し、
  // 次回同期でサーバーのセーブまで上書きする事故への歯止め。
  // 2026/12/16 修正(セーブ・引き継ぎ点検): セーブが無い初回でも、タイトルで
  // 離脱時オートセーブが初期セーブを作っていた。未読み込みなら既存セーブの
  // 有無によらず書かない(loadGame成功・deleteSaveで読み込み済みになる)。
  if ((window as any).__kuutabiSaveStateLoaded !== true) {
    return blocked('まだセーブを読み込んでいないよ。「つづきから」で始めてね');
  }
  // 2026/12/14 追加(セーブ最終点検・複数タブ対策): このタブが最後に読み込んだ/
  // 書いたセーブ(__kuutabiLastKnownSaveData。起動時・loadGame成功・saveGame成功・
  // deleteSave で更新する)と、いま localStorage にあるセーブが実質的に違う場合は、
  // 別タブ(または取り込み・プレゼント付与)がセーブを更新/削除した後なので、
  // このタブの古いメモリで上書きしない。古いタブを閉じるだけで新しい進行が
  // 消える事故と、「はじめから」で消したセーブの復活をここで止める。
  // 保存時刻・時間経過だけの差(別タブが同じ内容を保存し直しただけ)は止めず、
  // 基準をいまの内容へ寄せて通常どおり保存する。
  // 基準が未設定(undefined)のときは判定材料が無いため従来どおり保存する
  // (関数抜き出し評価のテスト等。実機ではファイル末尾で必ず初期化される)。
  const lastKnownSaveData = (window as any).__kuutabiLastKnownSaveData;
  if (lastKnownSaveData !== undefined) {
    let currentSaveData: string | null = null;
    let currentReadable = true;
    try { currentSaveData = localStorage.getItem(SAVE_KEY); } catch (err) { currentReadable = false; }
    if (currentReadable && currentSaveData !== lastKnownSaveData) {
      const onlyTimeDiff = typeof saveDataSubstantivelyEqual === 'function'
        && saveDataSubstantivelyEqual(currentSaveData, lastKnownSaveData);
      if (!onlyTimeDiff) {
        const reason = '別のタブでセーブが更新されたため、このタブでは保存を止めたよ。ページを再読み込みしてね';
        // オートセーブでも1回だけ知らせる(無言で止まると進行が消えたように見えるため)
        if (!showMsg && !(window as any).__kuutabiMultiTabSaveWarned && typeof showToast === 'function') {
          (window as any).__kuutabiMultiTabSaveWarned = true;
          showToast(reason);
        }
        return blocked(reason);
      }
      (window as any).__kuutabiLastKnownSaveData = currentSaveData;
    }
  }
  // 2026/12/03 追加(第1周B): ムキムキマン挑戦中はセーブしない。挑戦中はパーティを
  // いったん空にしているため、離脱時オートセーブ(beforeunload)が走ると空のパーティが
  // 保存され、退避していた仲間が消えてしまう。挑戦が終われば endMukimukiChallengeParty()
  // でパーティが戻るので、その後のセーブはふつうに書ける。
  // 2026/12/24修正(周J): 勝利確定後は例外として保存を許可する。buildSaveData が
  // 退避パーティを合成し、加入保留(pendingRecruits)+加入フラグも一緒に書くため、
  // 勝利会話・リザルト中に閉じても加入と退避した仲間が消えない。
  if (typeof isMukimukimanChallengeActive === 'function' && isMukimukimanChallengeActive()
    && !(typeof isMukimukiChallengeVictoryConfirmed === 'function' && isMukimukiChallengeVictoryConfirmed())) {
    return blocked('ムキムキマン挑戦中はセーブできないよ。挑戦が終わってからね');
  }
  try {
    const nextData = JSON.stringify(buildSaveData());
    const previous = localStorage.getItem(SAVE_KEY);
    // 2026/12/14 修正(セーブ候補3): 控え(_backup)と保存時刻は本体より優先しない。
    // 容量不足で控えの書き込みが失敗しても本体保存まで止めず、本体自体が
    // 容量不足のときは控えを消して空きを作り、本体だけ再試行する
    // (前の本体は書き込み失敗でも残るため、控えを消しても進行は失われない)。
    // 2026/12/20 修正(セーブ点検): 本体が壊れている・断片のときは控えへ
    // 退避しない(良い控えを壊れた内容で上書きし、復元元を失うため)。
    // 未来版は新しい版で読める可能性があるため控えに残す。
    let previousUsable = false;
    if (previous) {
      try {
        const parsedPrevious = JSON.parse(String(previous).replace(/^\uFEFF/, ''));
        previousUsable = (typeof isLoadableSaveData === 'function'
            ? isLoadableSaveData(parsedPrevious)
            : (typeof isValidSaveData === 'function' && isValidSaveData(parsedPrevious)))
          || (typeof isFutureSaveVersion === 'function' && isFutureSaveVersion(parsedPrevious));
      } catch (err) { previousUsable = false; }
    }
    if (previous && previousUsable) {
      try { localStorage.setItem(`${SAVE_KEY}_backup`, previous); } catch (err) { /* 控えは書けなくても本体を優先する */ }
    }
    try {
      localStorage.setItem(SAVE_KEY, nextData);
    } catch (err) {
      const isQuotaErr = !!err && ((err as any).name === 'QuotaExceededError' || (err as any).code === 22);
      if (!isQuotaErr) throw err;
      try { localStorage.removeItem(`${SAVE_KEY}_backup`); } catch (removeErr) { /* noop */ }
      try {
        localStorage.setItem(SAVE_KEY, nextData);
      } catch (retryErr) {
        // 再試行も失敗したら控えを戻しておく(書ける範囲で。壊れた本体は戻さない)
        if (previous && previousUsable) {
          try { localStorage.setItem(`${SAVE_KEY}_backup`, previous); } catch (restoreErr) { /* noop */ }
        }
        throw retryErr;
      }
    }
    try { localStorage.setItem(`${SAVE_KEY}_savedAt`, String(Date.now())); } catch (err) { /* 保存時刻は書けなくても本体保存は成功 */ }
    // 2026/12/10 追加: このセッションで書いたセーブはメモリと一致するため、
    // 以後の書き込みを許可する(未読み込みガードは「読み込んでいない既存
    // セーブの上書き」だけを止める)
    (window as any).__kuutabiSaveStateLoaded = true;
    // 2026/12/14 追加(複数タブ対策): 自分が書いた内容を基準にし、続けて保存できるようにする
    (window as any).__kuutabiLastKnownSaveData = nextData;
    (window as any).__kuutabiMultiTabSaveWarned = false;
    saveQuotaWarned = false;
    updateSaveMeta();
    // 2026/12/08 追加(フェーズ3): クラウドセーブへ同期を依頼する(失敗してもローカル保存は成功扱い)
    try { if ((window as any).CloudSave) (window as any).CloudSave.onLocalSave(nextData); } catch (err) { /* noop */ }
    if (showMsg) { showToast('セーブしました！'); if (typeof SFX !== 'undefined') SFX.save?.(); }
    return true;
  } catch (err) {
    console.error('セーブに失敗しました', err);
    // 2026/12/03 修正(小バグS15): オートセーブ(saveGame(false))の失敗が無音だった。
    // 容量不足(QuotaExceededError)のときは、セッションに1回だけトーストで知らせる。
    const isQuota = !!err && ((err as any).name === 'QuotaExceededError' || (err as any).code === 22);
    if (showMsg) {
      showToast(isQuota ? 'セーブに しっぱいしました……（容量がいっぱいかも。設定のバックアップからファイルに書き出しておくと安心だよ）' : 'セーブに しっぱいしました……');
    } else if (isQuota && !saveQuotaWarned && typeof showToast === 'function') {
      saveQuotaWarned = true;
      showToast('セーブに しっぱいしました……（容量がいっぱいかも。設定のバックアップからファイルに書き出しておくと安心だよ）');
    }
    return false;
  }
}

/** セーブデータが存在するか */
function hasSaveData(): boolean {
  // 2026/12/16 修正(セーブ・引き継ぎ点検): 本体が無く控えだけ残った状態でも
  // 「つづきから」を出して控え復元の案内へ到達できるようにする。
  // 2026/12/19 修正: 競合で残したもうひとつの続きだけが残った場合も同じ。
  try {
    return !!localStorage.getItem(SAVE_KEY)
      || !!localStorage.getItem(`${SAVE_KEY}_backup`)
      || !!localStorage.getItem(`${SAVE_KEY}_conflictBackup`);
  }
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
      // growth は削除済みの丘の項目。v2以前の旧セーブにだけ残るため any 経由で読む
      const growth = Math.max(0, Math.floor(Number((data.compost as any).growth) || 0));
      if (berries > 0 || nuts > 0 || growth > 0) {
        // 型が壊れた festival(文字列等)へ代入すると例外で移行が飛ぶため、
        // オブジェクトでなければ初期値に置き換える
        if (!data.festival || typeof data.festival !== 'object' || Array.isArray(data.festival)) {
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

  if (v < 4) {
    // v3→v4 (2026/12/06 おまつり・畑の削除): 所持まつりの実りを 1個=30コインへ
    // 一回だけ換金する。festivalFruitsConverted フラグで二重換金を防ぎ、
    // compost から festivalFruits を外す。畑の crop は復元側が読み捨てる。
    const fruits = Math.max(0, Math.floor(Number(data.compost?.festivalFruits) || 0));
    if (!data.festivalFruitsConverted && fruits > 0) {
      const coins = fruits * 30;
      data.coins = (data.coins || 0) + coins;
      festivalFruitConversionCoins = coins;
    }
    data.festivalFruitsConverted = true;
    if (data.compost) delete data.compost.festivalFruits;
    data.version = 4;
    v = 4;
  }

  if (v < 5) {
    // v4→v5 (2026/12/10 旧クライアントのバージョンずれ対策): v4 のまま追加
    // されていた項目を明示的に補う。読み込み側にも個別フォールバックはあるが、
    // 移行で形をそろえておくことで、次回セーブで項目が欠けたままにならない。
    // 既にある値は上書きしない。
    const fillIfMissing = (key: string, value: unknown) => {
      if ((data as any)[key] === undefined) (data as any)[key] = value;
    };
    fillIfMissing('claimedPresentIds', []);
    fillIfMissing('claimedArenaRewardMilestones', []);
    fillIfMissing('signatureEquipInventory', []);
    fillIfMissing('signatureEquipObtained', []);
    fillIfMissing('brokenCrackedWalls', []);
    fillIfMissing('stage12SolvedRooms', []);
    fillIfMissing('loginBonusCyclesCompleted', 0);
    fillIfMissing('seenShopAssortmentTier', 0);
    fillIfMissing('decoHpBonusApplied', 0);
    fillIfMissing('decoAtkBonusApplied', 0);
    fillIfMissing('decoMpBonusApplied', 0);
    fillIfMissing('dexCompletedAt', null);
    data.version = 5;
    v = 5;
  }

  if (v < 6) {
    // v5→v6 (2026/12/11 みはらし台と朝の拾い物の撤去):
    // 家具のみはらし台を所持・設置から取り除き、持っていた分は1個120コインで
    // 返金する。セーブには入手経路(店か宝箱か)が残っていないため、宝箱で
    // 入手した分も含めて全て返金する(取りこぼしで損をさせない側に倒す)。
    // 朝限定の採集ポイント(朝露ハーブ)の取得フラグも取り除く。
    const LOOKOUT_REFUND_COINS = 120;
    let lookoutCount = 0;
    if (data.decorationInventory && typeof data.decorationInventory === 'object') {
      lookoutCount += Math.max(0, Math.floor(Number((data.decorationInventory as any).lookout) || 0));
      delete (data.decorationInventory as any).lookout;
    }
    if (data.placedDecorations && typeof data.placedDecorations === 'object') {
      for (const slotId of Object.keys(data.placedDecorations)) {
        if ((data.placedDecorations as any)[slotId] === 'lookout') {
          lookoutCount += 1;
          delete (data.placedDecorations as any)[slotId];
        }
      }
    }
    if (Array.isArray(data.freeDecorations)) {
      const before = data.freeDecorations.length;
      data.freeDecorations = data.freeDecorations.filter((rec: any) => rec && rec.itemKey !== 'lookout');
      lookoutCount += before - data.freeDecorations.length;
    }
    if (lookoutCount > 0) {
      data.coins = (data.coins || 0) + lookoutCount * LOOKOUT_REFUND_COINS;
      lookoutRemovalRefundCoins = lookoutCount * LOOKOUT_REFUND_COINS;
    }
    if (data.storyFlags && typeof data.storyFlags === 'object') {
      delete (data.storyFlags as any).foundIslandDiscovery_morningHerb;
    }
    data.version = 6;
    v = 6;
  }

  if (v < 7) {
    // v6→v7 (2026/12/13 フィールド戦闘の試作): 記録 fieldBattle の追加のみ。
    // 無ければ初期値で補完する(旧クライアントが上書きで消さないよう版を上げる)。
    if (!data.fieldBattle || typeof data.fieldBattle !== 'object') {
      data.fieldBattle = { whaleCleared: false, whaleWins: 0, whaleProof: false };
    }
    data.version = 7;
    v = 7;
  }

  if (v < 8) {
    // v7→v8 (2026/12/18 冷蔵庫仕様):
    // 個体へ冷蔵庫の項目を明示的に補う: 配置は未配置(読み込み後に中段から自動配置)、
    // 期限印字場所はランダム・未確認、ラッピングは未判定から始める。
    const fillFridgeFields = (list: unknown) => {
      if (!Array.isArray(list)) return;
      for (const m of list) {
        if (!m || typeof m !== 'object') continue;
        const rec = m as Record<string, unknown>;
        if (rec.fridgeShelf === undefined) rec.fridgeShelf = null;
        if (rec.fridgeSlot === undefined) rec.fridgeSlot = null;
        if (rec.fridgePage === undefined) rec.fridgePage = null;
        if (rec.expiryPrintPos !== 'back' && rec.expiryPrintPos !== 'bottom' && rec.expiryPrintPos !== 'side') {
          rec.expiryPrintPos = ['back', 'bottom', 'side'][Math.floor(Math.random() * 3)];
        }
        if (rec.expiryChecked === undefined) rec.expiryChecked = false;
        if (rec.wrapResult === undefined) rec.wrapResult = null;
        if (rec.wrapped === undefined) rec.wrapped = false;
      }
    };
    fillFridgeFields(data.party);
    fillFridgeFields(data.box);
    fillFridgeFields(data.pendingRecruits);
    data.version = 8;
    v = 8;
  }

  return data;
}

/**
 * セーブデータを読み込んで、現在のゲーム状態に反映する
 * @param showMsg - トースト通知を出すか
 * @returns 成功したらtrue
 */
function loadGame(showMsg: boolean = true): boolean {
  // 2026/12/20 修正(セーブ点検): 前回の未来版判定が古いまま残ると、次に
  // 壊れたセーブを読んだときも更新案内だけが出て控え復元へ進めなかった。
  // 今回読む内容で判定し直すため入口でリセットする。
  saveLoadFailedFutureVersion = false;
  let raw;
  try { raw = localStorage.getItem(SAVE_KEY); }
  catch (err) { return false; }
  if (!raw) return false;

  let data;
  try { data = JSON.parse(stripSaveBom(raw)); }
  catch (err) {
    console.error('セーブデータの読み込みに失敗しました', err);
    // 2026/12/03 追加(バグ修正の弾・S2): セーブはあるのにJSONが壊れている。次のセーブで
    // 上書きしないようフラグを立てる(解除は読み込み成功・削除のとき)。
    saveLoadFailed = true;
    return false;
  }
  // 2026/12/10 追加(旧クライアントのバージョンずれ対策): 未来版セーブは
  // 壊れたセーブと分けて記録する。案内は更新案内にし、バックアップ復元の
  // 案内へ回さない(tryRestoreSaveBackup がこのフラグを見る)。セーブ自体は
  // 上書きしない(saveLoadFailed で保存も止まる)。
  if (typeof isFutureSaveVersion === 'function' && isFutureSaveVersion(data)) {
    saveLoadFailed = true;
    saveLoadFailedFutureVersion = true;
    return false;
  }
  // 2026/12/03 追加(バグ修正の弾・S2): 形の違うデータを弾く(半分だけ適用されるのを防ぐ)。
  if (!isValidSaveData(data)) {
    saveLoadFailed = true;
    saveLoadFailedFutureVersion = false;
    return false;
  }
  // 2026/12/20 追加(セーブ点検): {coins:1} のような断片を本体として読むと
  // 初期状態に置き換わり、次の保存で控えまで上書きしてしまう。断片は
  // 壊れたセーブとして扱い、控え復元の案内へ回す(主人公欠落の旧セーブは
  // party+coins があるため従来どおり読める)。
  if (typeof isLoadableSaveData === 'function' && !isLoadableSaveData(data)) {
    saveLoadFailed = true;
    saveLoadFailedFutureVersion = false;
    return false;
  }

  // バージョンマイグレーション (2026/08/17 追加)
  // 旧バージョンのフィールド変換をここで一括処理してからロードを続ける
  festivalFruitConversionCoins = 0;
  lookoutRemovalRefundCoins = 0;
  try { data = migrateSaveData(data); }
  catch (err) {
    // 2026/12/17 修正(夜間点検): 移行が途中で失敗したまま続行すると、変換を
    // 飛ばした内容が現行版として保存され、換金・返金などが二度と走らなくなる。
    // 読み込みを止めてセーブ自体は上書きしない(控え復元の案内へ回る)。
    console.error('マイグレーション失敗:', err);
    saveLoadFailed = true;
    saveLoadFailedFutureVersion = false;
    return false;
  }
  // 2026/12/10 追加: 未知項目を控えて、次のセーブで落とさないようにする
  captureUnknownSaveFields(data);

  // 2026/12/03 追加(バグ修正の弾・S2/S3): 適用全体を try/catch で囲む。適用中に投げられても、
  // 半分だけ適用された状態で島に入らないよう、フラグを立てて false を返す。
  // 適用の前に進捗を初期値に戻す(S3)。別のセーブを読み込んだとき、前のセーブの
  // ステージ解放・通貨・消費アイテム・デコ・トレーナーが残らないようにする。
  // (再インデントはしない。try の中身はそのままの字下げで書く)
  try {
  // --- S3: 進捗の初期化 ---
  if (typeof STAGES !== 'undefined') STAGES.forEach(s => { s.unlocked = (s.no === 1); });
  coins = 0; diamonds = 0; stageProofs = 0;
  if (typeof consumables !== 'undefined') {
    consumables = { potion: 4, revive: 2, catchInsurance: 0, mpPotion: 2, potionM: 0, potionL: 0, potionMax: 0, reviveM: 0, reviveMax: 0, expBoostBattles: 0, sweetScent: 0, premiumBait: 0, expBoostGoldBattles: 0, catchInsuranceGold: 0, fullRevivePotion: 0 };
    // 2026/12/08 修正(H-5で発見): 実体を差し替えたら window 側の参照も合わせる。
    // 合わせないと window.consumables を読む付与処理(プレゼント等)が古い実体へ書き込む。
    window.consumables = consumables;
    // 2026/12/09 追加(店の品揃えパワーアップ): 新入荷の既読も初期化する
    if (typeof seenShopAssortmentTier !== 'undefined') seenShopAssortmentTier = 0;
  }
  if (typeof decorationInventory !== 'undefined') {
    Object.keys(decorationInventory).forEach(k => { decorationInventory[k] = 0; });
  }
  if (typeof placedDecorations !== 'undefined') placedDecorations = {};
  if (typeof placedDecorationRotations !== 'undefined') placedDecorationRotations = {};
  if (!data.trainer && typeof TRAINER !== 'undefined') {
    // セーブにトレーナーが無ければ初期値に戻す(前のセーブの主人公が残らないようにする)
    Object.assign(TRAINER, {
      name: 'あなた', appearance: 'short', gender: 'boy', skin: 'd', form: 'human', formColor: 0, color: 0x2f6fd0,
      hp: 50, maxHp: 50, atk: 9, isTrainer: true, element: 'light',
      skillProfile: { role: 'attack', name: 'ゆうきの一撃', dmgMult: 1.3, mpCost: 8, effectElement: 'light', motion: 'slash', desc: 'てき1体に 光のこうげき' },
      level: 1, exp: 0, rarity: 1,
      equips: { 頭: null, 服: null, 足: null },
      mp: (typeof SKILL_MP_MAX !== 'undefined') ? SKILL_MP_MAX : 30,
      maxMp: (typeof SKILL_MP_MAX !== 'undefined') ? SKILL_MP_MAX : 30,
    });
  }

  // --- 通貨 ---
  // 2026/12/03 修正(第1周B): typeof だけだと NaN・負数・小数が通っていた。
  // NaN のコインは店の計算や表示を壊すので、整数に収める。
  // 2026/12/09 変更: 非常食の借金制により coins はマイナスがあり得る正規の値になった。
  // 読み込みで 0 へ戻すと借金が消えてしまうため、coins だけ 0 クランプを外す
  // (NaN 対策の numOr と整数化は維持。ダイヤ・証は従来どおり 0 以上に収める)。
  coins = Math.floor(numOr(data.coins, 0));
  diamonds = Math.max(0, Math.floor(numOr(data.diamonds, 0)));
  stageProofs = Math.max(0, Math.floor(numOr(data.stageProofs, 0)));

  // --- 装備インベントリを先に復元 (パーティ/トレーナーの装備リンクに必要) ---
  playerEquipInventory.length = 0;
  const seenEquipIds = new Set<number>();
  (Array.isArray(data.equipInventory) ? data.equipInventory.slice(0, SAVE_MAX_EQUIP_ITEMS) : []).forEach((it: Omit<EquipItemLike, 'equippedTo'>) => {
    // 2026/12/03 修正(第1周B): 壊れた装備要素(null・id無し)が入ると、名前無しの空装備が
    // インベントリに残って装備画面を壊す。id が数値のものだけ復元する。
    // 2026/12/15 修正(セーブ夜間点検): 部位が引けない装備は読み飛ばし、レア度は
    // 1〜5の整数、ボーナスは有限数へ丸める。範囲外レア度で全体が読めなくなったり、
    // ボーナスNaNで能力値がNaN化したりする経路を塞ぐ。id重複も読み飛ばす。
    // 2026/12/24修正(周F境界値): 旧版で文字列IDで付与された「旅人の守り」だけは
    // 数値IDへ変換して救済する(それ以外の文字列IDは従来どおり読み飛ばす)。
    if (it && typeof it === 'object' && typeof (it as any).id === 'string'
      && (it as any).id.startsWith('equip-traveler-charm-') && (it as any).name === '旅人の守り') {
      const rescued = Number((it as any).id.slice('equip-traveler-charm-'.length));
      (it as any).id = Number.isFinite(rescued) && rescued > 0 ? rescued : Date.now() + Math.random();
    }
    if (!it || typeof it !== 'object' || typeof (it as any).id !== 'number' || !Number.isFinite((it as any).id)) return;
    if (!(['頭', '服', '足'] as string[]).includes((it as any).part)) return;
    const equipId = Math.floor((it as any).id);
    if (seenEquipIds.has(equipId)) return;
    seenEquipIds.add(equipId);
    const loaded = Object.assign({}, it, { equippedTo: null });
    loaded.id = equipId;
    loaded.rarity = Math.max(1, Math.min(5, Math.floor(numOr((it as any).rarity, 1))));
    loaded.hpBonus = Math.floor(clampSaveNumber((it as any).hpBonus, 0, 0, 999));
    loaded.atkBonus = Math.floor(clampSaveNumber((it as any).atkBonus, 0, 0, 999));
    if (typeof loaded.name !== 'string' || !loaded.name) {
      loaded.name = (typeof getEquipPartDisplayName === 'function')
        ? getEquipPartDisplayName(loaded.part as EquipPartKey, loaded.rarity as Rarity) : 'そうび';
    } else {
      loaded.name = loaded.name.slice(0, 80);
    }
    if (typeof (loaded as any).specialEffect !== 'string') delete (loaded as any).specialEffect;
    if (typeof (loaded as any).skillChangeKey !== 'string') delete (loaded as any).skillChangeKey;
    if (typeof (loaded as any).effectEquipKey !== 'string') delete (loaded as any).effectEquipKey;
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
  // 2026/12/19 修正(迷宮厳し目点検): 装備idは生成時に小数(performance.now()+Math.random())
  // だが、インベントリ復元で id を整数化するため、装着側の参照(小数のまま)と一致せず
  // リロードのたび装備が静かに外れていた(能力値は保存値に含まれ、付け直すと二重加算)。
  // 参照側も整数化して引くことで、既存セーブのリンクも復旧する。
  const findEquip = (id: number | null | undefined) => (id == null || !Number.isFinite(id))
    ? null : (playerEquipInventory.find(it => it.id === Math.floor(id)) || null);

  // --- 専用装備インベントリを先に復元 (2026/12/06 追加・宝箱見直し Phase 3。仲間のリンク復元に必要) ---
  // 旧セーブには項目が無い (空で始める)。定義に無い key・id が数値でない要素は読み飛ばす。
  if (typeof signatureEquipInventory !== 'undefined') {
    signatureEquipInventory.length = 0;
    (Array.isArray((data as any).signatureEquipInventory) ? (data as any).signatureEquipInventory.slice(0, SAVE_MAX_EQUIP_ITEMS) : []).forEach((it: any) => {
      // 2026/12/16 修正: 通常装備と同じく有限性・id重複・件数上限を守る
      if (!it || typeof it !== 'object' || typeof it.id !== 'number' || !Number.isFinite(it.id) || typeof it.key !== 'string') return;
      const sigId = Math.floor(it.id);
      if (signatureEquipInventory.some((x: any) => x.id === sigId)) return;
      const def = (typeof getSignatureEquipDef === 'function') ? getSignatureEquipDef(it.key) : null;
      if (!def) return;
      signatureEquipInventory.push({ id: sigId, key: def.key, speciesName: def.speciesName, equippedTo: null });
    });
  }
  const findSignatureEquip = (id: number | null | undefined) => (id == null || !Number.isFinite(id) || typeof signatureEquipInventory === 'undefined')
    ? null : (signatureEquipInventory.find(it => it.id === Math.floor(id)) || null);

  // --- トレーナー ---
  if (data.trainer) {
    TRAINER.appearance = data.trainer.appearance === 'cap' || data.trainer.appearance === 'ribbon' ? data.trainer.appearance : 'short';
    TRAINER.gender = data.trainer.gender === 'girl' ? 'girl' : 'boy'; // 2026/10/19 追加: 旧セーブには無いので男の子
    TRAINER.skin = /^[a-r]$/.test(data.trainer.skin || '') ? data.trainer.skin : 'e'; // 2026/11/12 追加: 旧セーブには無いので e
    // 2026/12/05 追加: 主人公のすがた。旧セーブ・不正値は主人公(人間)/色0に落とす(skin と同じ作法)。
    // 旧バージョンで保存された形態でも、生成側(buildHeroModel)が常に有効な見た目に解決するので壊れない。
    // 2026/12/06 作り直し: モンスター形態は色ちがいを廃止したので、色ちがい時代の
    // formColor(例: まっちゃスライムの 2)は読み込みで 0 に寄せ、本人の色に戻す。
    TRAINER.form = ['human', 'slime', 'golem', 'ghost'].includes(data.trainer.form || '') ? data.trainer.form : 'human';
    TRAINER.formColor = TRAINER.form === 'human'
      ? ((typeof data.trainer.formColor === 'number' && Number.isFinite(data.trainer.formColor)) ? Math.max(0, Math.min(15, Math.floor(data.trainer.formColor))) : 0)
      : 0;
    TRAINER._iconUrl = null; TRAINER._portraitUrl = null; TRAINER._statusPreviewUrl = null; // loop8: 読み込んだ見た目でアイコン・編成・ステータス画像を作り直す
    if (typeof window.applyBlockyHeroToPlayers === 'function') window.applyBlockyHeroToPlayers(); // 3Dモデルの見た目(絵)を読み込んで、主人公を作り直す
    // 2026/12/03 修正(小バグS4): トレーナーの数値も型チェックする。壊れたセーブで
    // undefined / NaN が入ると主人公のHP・攻撃力が壊れる。無効な値は現在の値・既定値にフォールバックする。
    // 2026/12/03 修正(第1周B): S4 では NaN・undefined しか弾いていなかった。
    // 負の最大HP・負の攻撃・レア度999・レベル99999 も通っていたので、範囲も収める。
    const trainerMaxLevel = (typeof MAX_LEVEL === 'number' && Number.isFinite(MAX_LEVEL)) ? MAX_LEVEL : 100;
    const trainerMaxHp = Math.max(1, Math.floor(numOr(data.trainer.maxHp, numOr(data.trainer.hp, TRAINER.maxHp || 30))));
    TRAINER.maxHp = trainerMaxHp;
    TRAINER.hp = Math.max(0, Math.min(trainerMaxHp, numOr(data.trainer.hp, trainerMaxHp)));
    TRAINER.atk = Math.max(0, Math.floor(numOr(data.trainer.atk, TRAINER.atk || 5)));
    TRAINER.level = Math.max(1, Math.min(trainerMaxLevel, Math.floor(numOr(data.trainer.level, TRAINER.level || 1))));
    TRAINER.exp = Math.max(0, numOr(data.trainer.exp, TRAINER.exp || 0));
    TRAINER.rarity = Math.max(1, Math.min(5, Math.floor(numOr(data.trainer.rarity, TRAINER.rarity || 1))));
    // MP (2026/07/27 追加。旧セーブデータには無いのでフォールバックする)
    // 2026/10/08 変更: 最大MPがレベルで伸びる設計になったので、旧セーブも現在のレベルぶんまで引き上げる
    const trainerMpFallback = (typeof SKILL_MP_MAX !== 'undefined') ? SKILL_MP_MAX : 30;
    const trainerMp: { mp: number; maxMp: number } = (typeof resolveMpForLevel === 'function')
      ? resolveMpForLevel(data.trainer.mp, data.trainer.maxMp, data.trainer.level)
      // 2026/12/03 修正(第1周B): フォールバックも NaN を通さない(仲間の復元と同じ理由)。
      : (() => { const mm = Math.max(1, Math.floor(numOr(data.trainer.maxMp, trainerMpFallback))); return { mp: Math.max(0, Math.min(mm, numOr(data.trainer.mp, mm))), maxMp: mm }; })();
    TRAINER.mp     = trainerMp.mp;
    TRAINER.maxMp  = trainerMp.maxMp;
    TRAINER.equips = { 頭: null, 服: null, 足: null };
    (['頭', '服', '足'] as const).forEach(part => {
      const item = findEquip(data.trainer.equips && data.trainer.equips[part]);
      if (item && item.part === part && !item.equippedTo) { TRAINER.equips[part] = item; item.equippedTo = TRAINER; }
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
  // 2026/12/03 修正(第1周B): savedAt も numOr で検証する。NaN が通ると
  // offlineCappedMs が NaN になり、仲間の freshnessElapsedMs と魚の ageMs が
  // NaN のまま固まってしまう(比較が全部 false になるので新鮮扱いのまま、期限表示は「NaN分」になる)。
  const savedAt = numOr(data.savedAt, loadNow);
  const offlineRawMs = Math.max(0, loadNow - savedAt);
  const offlineCappedMs = Math.min(offlineRawMs, (typeof OFFLINE_DECAY_CAP_MS === 'number') ? OFFLINE_DECAY_CAP_MS : offlineRawMs);

  // オフライン中は「パーティにいたなら通常速度」「ボックスにいたならFRIDGE_DECAY_MULT倍」で
  // 劣化させたかった、という体で反映する(パーティ/ボックスどちら行きかが確定してから加算する)
  const applyOfflineDecay = (f: Fighter | null | undefined, wasInParty: boolean) => {
    if (!f || (typeof isFreshnessTarget === 'function' && !isFreshnessTarget(f))) return;
    // 2026/12/18 追加(冷蔵庫仕様): ボックス分は棚倍率とラップ倍率も掛ける(freshness.ts と同じ計算)
    const fridgeMult = (!wasInParty && typeof window !== 'undefined'
      && typeof (window as any).fridgeShelfDecayMult === 'function'
      && typeof (window as any).wrapDecayMult === 'function')
      ? (window as any).fridgeShelfDecayMult(f) * (window as any).wrapDecayMult(f) : 1;
    const baseMult = wasInParty ? 1 : ((typeof FRIDGE_DECAY_MULT === 'number') ? FRIDGE_DECAY_MULT : 0) * fridgeMult;
    // 2026/12/03 修正(第1周B): 割引シールの劣化倍率(2.5倍)をオフライン劣化にも掛ける。
    // 今までは通常速度・冷蔵庫速度だけで、割引シールの仲間だけオフライン中は劣化が遅くなっていた。
    const decayMult = (typeof f.freshnessDecayMult === 'number' && Number.isFinite(f.freshnessDecayMult)) ? Math.max(0, Math.min(10, f.freshnessDecayMult)) : 1;
    const mult = baseMult * decayMult;
    f.freshnessElapsedMs = (typeof f.freshnessElapsedMs === 'number' ? f.freshnessElapsedMs : 0) + offlineCappedMs * mult;
    f.lastFreshnessTick = loadNow;
  };

  // 知らない種族の控えは読み込みのたびに作り直す(前のセーブの控えを残さない)
  preservedUnknownMonsters = [];
  // 2026/12/15 修正(セーブ夜間点検): 巨大な配列で読み込みが固まらないよう上限で切り捨てる
  (Array.isArray(data.party) ? data.party.slice(0, SAVE_MAX_BOX_MONSTERS) : []).forEach((d: SerializedMonster) => {
    // 2026/12/03 修正(第1周B): 壊れた要素(null・文字列など)が1つあるだけで
    // deserializeMonster が投げてロード全体が失敗していた。壊れた要素は読み飛ばす。
    if (!d || typeof d !== 'object') return;
    const f = deserializeMonster(d, findEquip, findSignatureEquip);
    if (f) {
      if (party.length < MAX_PARTY) {
        applyOfflineDecay(f, true);
        party.push(f);
        if (typeof addFieldFollower === 'function' && f.typeRef) addFieldFollower(f.typeRef, f);
      } else if (box.length < SAVE_MAX_BOX_MONSTERS) {
        // 上限変更前のセーブデータも、余剰分はボックスへ保管する。
        applyOfflineDecay(f, false);
        box.push(f);
      }
    } else {
      preserveUnknownMonster(d);
    }
  });

  (Array.isArray(data.box) ? data.box.slice(0, SAVE_MAX_BOX_MONSTERS) : []).forEach((d: SerializedMonster) => {
    // 2026/12/03 修正(第1周B): パーティと同じく、壊れた要素は読み飛ばす。
    if (!d || typeof d !== 'object') return;
    const f = deserializeMonster(d, findEquip, findSignatureEquip);
    if (f) {
      if (box.length < SAVE_MAX_BOX_MONSTERS) {
        applyOfflineDecay(f, false);
        box.push(f);
      }
    } else {
      preserveUnknownMonster(d);
    }
  });

  // 2026/12/14 追加(リリース前点検): 前のセッションで保留中だった捕獲個体を迎える。
  // メモリ側の古い保留は先に捨てる(同じページで読み直したときに二重に迎えないため。
  // 保存はしない: 読み込み中のセーブを上書きしない)。
  if (typeof (window as any).discardPendingRecruits === 'function') {
    (window as any).discardPendingRecruits(true);
  }
  (Array.isArray(data.pendingRecruits) ? data.pendingRecruits.slice(0, SAVE_MAX_BOX_MONSTERS) : []).forEach((d: SerializedMonster) => {
    if (!d || typeof d !== 'object') return;
    const f = deserializeMonster(d, findEquip, findSignatureEquip);
    if (!f) { preserveUnknownMonster(d); return; }
    if (party.length < MAX_PARTY) {
      applyOfflineDecay(f, true);
      party.push(f);
      if (typeof addFieldFollower === 'function' && f.typeRef) addFieldFollower(f.typeRef, f);
    } else if (box.length < SAVE_MAX_BOX_MONSTERS) {
      applyOfflineDecay(f, false);
      box.push(f);
    }
  });

  // 2026/12/18 追加(冷蔵庫仕様): 未配置のボックス仲間を中段から順に自動配置する
  // (旧セーブ移行・保留捕獲の迎え入れ分も含め、未配置を残さない)。
  if (typeof window !== 'undefined' && typeof (window as any).autoPlaceFridge === 'function') {
    (window as any).autoPlaceFridge(box);
  }

  // 2026/08/17: 装備できるのは主人公とタケオだけ。旧セーブに残った
  // モンスター装備はインベントリへ戻し、ステータス補正も取り消す。
  if (typeof normalizeEquipmentOwners === 'function') normalizeEquipmentOwners();
  // 2026/12/06 追加(宝箱見直し Phase 3): 専用装備のリンクも整合性を確認する
  if (typeof normalizeSignatureEquips === 'function') normalizeSignatureEquips();
  // 2026/12/09 追加(星5は破格の性能): 所持済みの星4・星5装備のステータス補正を
  // 現行テーブルへ合わせ直す (星5の強化・効果装備の割引廃止を所持済みにも反映)
  if (typeof window.refreshHighRarityEquipStats === 'function') window.refreshHighRarityEquipStats();

  // --- ステージ解放状況 ---
  // 2026/12/04 修正(セーブ互換性総点検): 他のコレクションと同じく Array.isArray で守る。
  // 型違い(数値など)が入ると forEach が投げて、セーブ全体が読めなくなっていた。
  (Array.isArray(data.stages) ? data.stages : []).forEach((sd: { no: number; unlocked: boolean }) => {
    // 2026/12/03 修正(第1周B): 壊れた要素(null・番号無し)が1つあるだけで
    // sd.no の参照が投げてロード全体が失敗していた。壊れた要素は読み飛ばす。
    if (!sd || typeof sd !== 'object' || typeof sd.no !== 'number') return;
    // 2026/12/26 修正(周CA): 型違いの unlocked(文字列 "false"・数値1)で
    // 未解放ステージが開かないよう、真偽値 true のときだけ解放する
    const st = STAGES.find(s => s.no === sd.no);
    if (st) st.unlocked = sd.unlocked === true;
  });
  // 2026/12/15 修正(セーブ夜間点検): 全ステージ未解放のセーブでは出発先が無くなるため、
  // ステージ1は常に解放済みへ寄せる。
  if (typeof STAGES !== 'undefined' && Array.isArray(STAGES)) {
    const firstStage = STAGES.find(s => s.no === 1);
    if (firstStage) firstStage.unlocked = true;
  }

  // --- 開封済み宝箱 (2026/07/25 追加) ---
  // 2026/12/03 修正(第1周B): 配列でない・文字列以外の要素が入ると Set にゴミが残る。
  // 文字列だけを拾う(配列でなければ空にする)。
  if (typeof openedChestIds !== 'undefined') {
    openedChestIds = new Set(Array.isArray(data.openedChests) ? data.openedChests.filter((x: unknown) => typeof x === 'string') : []);
  }

  // --- 押したスイッチ (2026/09/11 追加) ---
  if (typeof pressedSwitchIds !== 'undefined') {
    pressedSwitchIds = new Set(Array.isArray((data as any).pressedSwitches) ? (data as any).pressedSwitches.filter((x: unknown) => typeof x === 'string') : []);
  }

  // --- 壊したひび割れた壁（隠し部屋） (2026/12/03 追加) ---
  if (typeof brokenCrackedWalls !== 'undefined') {
    brokenCrackedWalls = new Set(Array.isArray((data as any).brokenCrackedWalls) ? (data as any).brokenCrackedWalls.filter((x: unknown) => typeof x === 'string') : []);
  }

  // --- 解いたステージ12の部屋 (2026/12/03 追加(dp)) ---
  if (typeof stage12SolvedRooms !== 'undefined') {
    stage12SolvedRooms = new Set(Array.isArray((data as any).stage12SolvedRooms) ? (data as any).stage12SolvedRooms.filter((x: unknown) => typeof x === 'string') : []);
  }

  // --- ものがたりアイテム (2026/07/27 追加) ---
  if (typeof storyItems !== 'undefined') {
    storyItems = new Set(Array.isArray(data.storyItems) ? data.storyItems.filter((x: unknown) => typeof x === 'string') : []);
  }

  // --- プレゼント付与済みID (2026/12/08 追加 H-5) ---
  // 旧セーブは項目なし=空。旧 localStorage の記録があれば取り込んで移行する
  // (次のセーブでセーブ側へ永続化され、クラウド同期の対象になる)。
  if (typeof claimedPresentIds !== 'undefined') {
    const hasRecordField = Array.isArray((data as any).claimedPresentIds);
    claimedPresentIds = new Set(
      hasRecordField
        ? (data as any).claimedPresentIds.filter((x: unknown) => typeof x === 'string')
        : [],
    );
    // 旧 localStorage 記録の移行は、セーブに記録項目が無い旧セーブだけに限る。
    // 項目のあるセーブ(初期化・復旧後のセーブを含む)へ無条件に取り込むと、
    // 中身が入っていないセーブでも付与済み扱いになり受け取り直せなくなる。
    if (!hasRecordField) {
      try {
        const legacyRaw = localStorage.getItem('kuutabi_present_granted_v1');
        if (legacyRaw) {
          const legacy = JSON.parse(stripSaveBom(legacyRaw));
          if (Array.isArray(legacy)) {
            for (const id of legacy) if (typeof id === 'string') claimedPresentIds.add(id);
          }
          localStorage.removeItem('kuutabi_present_granted_v1');
        }
      } catch (err) { /* 移行できなくても読み込み自体は続ける */ }
    }
    window.claimedPresentIds = claimedPresentIds;
  }

  // --- みんなと対戦の勝利節目報酬の受け取り済み節目 (2026/12/10 追加) ---
  if (typeof claimedArenaRewardMilestones !== 'undefined') {
    claimedArenaRewardMilestones = new Set(
      Array.isArray((data as any).claimedArenaRewardMilestones)
        ? (data as any).claimedArenaRewardMilestones.filter((x: unknown) => typeof x === 'number' && Number.isFinite(x))
        : [],
    );
    (window as any).claimedArenaRewardMilestones = claimedArenaRewardMilestones;
  }

  // --- 見た会話の記録 (2026/07/26 追加) ---
  if (typeof storyFlags !== 'undefined') {
    // 2026/12/03 修正(第1周B): 文字列や配列が入ると storyFlags.xxx の判定が壊れる。ふつうのオブジェクトだけ受け入れる。
    storyFlags = (data.storyFlags && typeof data.storyFlags === 'object' && !Array.isArray(data.storyFlags)) ? data.storyFlags : {};
    // battle-ui.ts / maze-stage2.ts は classic script 間の共有窓口として
    // window.storyFlags を参照する。ロードで実体を差し替えた後も同じオブジェクトを
    // 見せないと、ロード直後だけチュートリアル既読・初回会話判定が古いままになる。
    window.storyFlags = storyFlags;
    // 2026/12/05 追加(セーブ互換・封印の救済): ログインボーナスの表示と島メニューの
    // 入口は seenTakeoIslandTutorial(タケオの島チュートリアル完了)が解放条件だが、
    // このフラグは島のタケオに話しかけたときしか立たない。ステージ4クリア後の
    // 「呪いの後日談」(checkStage4AftermathEvent・島を開いた瞬間に再生)でタケオは
    // 島を離れるため、フラグが無いままステージ4を越えたセーブでは二度と立てる
    // 手段がなく、ログインボーナスが永久に封印されてしまう。
    // そこで、進行度が既にその地点を越えているセーブに限り、ロード時にフラグを
    // 追いつかせる。判定の目印は後日談側とそろえる(ステージ5解放=ステージ4クリア
    // 済み。checkStage4AftermathEvent が使う目印と同じ)。後日談を見終わった記録
    // (seenTakeoCurseAftermath)がある場合も、タケオは既に島にいないので対象。
    // ステージ4クリア前(タケオがまだ島にいてチュートリアルを受けられる進行度)
    // では絶対に立てないので、新規プレイヤーやチュートリアル途中のセーブに
    // 誤って立つことはない。
    if (!storyFlags.seenTakeoIslandTutorial) {
      const stage5 = (typeof STAGES !== 'undefined' && Array.isArray(STAGES)) ? STAGES.find(s => s.no === 5) : undefined;
      if (storyFlags.seenTakeoCurseAftermath || !!(stage5 && stage5.unlocked)) {
        storyFlags.seenTakeoIslandTutorial = true;
      }
    }
  }

  // 2026/12/11 追加(キャラ強さ調整): captureBaseHp を引き上げた種族の既存の仲間へ、
  // 基礎値の差分を一度だけ加算する。新規捕獲は新しい基礎値で計算されるため、
  // フラグで二重加算を防ぐ。差分は捕獲時の式 (calcRecruitStats) と同じ換算で、
  // 進化済みの個体は進化時の+30%ぶんも含めて加算する。倒れている仲間の現在HPは
  // 増やさない (最大HPだけ上げる)。セーブ形式は変えない (storyFlags の追加のみ)。
  if (typeof storyFlags !== 'undefined' && storyFlags && !storyFlags.bossBalance20261211) {
    const OLD_CAPTURE_BASE_20261211: Record<string, { old: number; oldBoss: boolean; newBoss: boolean }> = {
      'チョコドロップ': { old: 32, oldBoss: false, newBoss: false },
      'バースデーケーキ王': { old: 70, oldBoss: true, newBoss: true },
      'ドーナツリング': { old: 36, oldBoss: false, newBoss: false },
      '抹茶ロール': { old: 40, oldBoss: false, newBoss: false },
      '毒きのこ': { old: 58, oldBoss: true, newBoss: true },
      '羊羹将軍': { old: 86, oldBoss: true, newBoss: true },
      'ココナッツ大将軍': { old: 104, oldBoss: true, newBoss: true },
      'ケガ二マン': { old: 117, oldBoss: true, newBoss: true },
      '海の精霊': { old: 140, oldBoss: true, newBoss: true },
      'うに大王': { old: 189, oldBoss: true, newBoss: true },
      '溶岩ステーキ王': { old: 225, oldBoss: true, newBoss: true },
      '大あくびフランスパン将軍': { old: 239, oldBoss: true, newBoss: true },
      'カニ衛兵隊長・壱': { old: 220, oldBoss: false, newBoss: true },
      'カニ衛兵隊長・弐': { old: 215, oldBoss: false, newBoss: true },
      'カニ衛兵隊長・参': { old: 225, oldBoss: false, newBoss: true },
      'カニロード': { old: 306, oldBoss: true, newBoss: true },
      'おにぎりロード': { old: 50, oldBoss: true, newBoss: true },
      'カビカビ船長': { old: 324, oldBoss: true, newBoss: true },
      '板チョコ': { old: 54, oldBoss: false, newBoss: false },
      'シュークリームぼうず': { old: 115, oldBoss: false, newBoss: false },
      'ねむたげフランスパン元帥': { old: 252, oldBoss: true, newBoss: true },
      'あおカニ大王': { old: 270, oldBoss: true, newBoss: true },
      'ムキムキマン': { old: 90, oldBoss: true, newBoss: true },
    };
    const applyBalanceDelta = (f: Fighter) => {
      const t = f && f.typeRef;
      if (!t || !t.name) return;
      const entry = OLD_CAPTURE_BASE_20261211[t.name];
      if (!entry) return;
      const newBase = (typeof (t as any).captureBaseHp === 'number') ? (t as any).captureBaseHp : t.baseHp;
      if (typeof newBase !== 'number' || newBase <= entry.old) return;
      const evoMult = f.evolved ? 1.3 : 1;
      const hpDelta = Math.round((newBase * 1.15 * (entry.newBoss ? 1.3 : 1) - entry.old * 1.15 * (entry.oldBoss ? 1.3 : 1)) * evoMult);
      const atkDelta = Math.round((((5 + newBase / 9) * (entry.newBoss ? 1.3 : 1)) - ((5 + entry.old / 9) * (entry.oldBoss ? 1.3 : 1))) * evoMult);
      if (hpDelta > 0) {
        f.maxHp += hpDelta;
        if (f.hp > 0) f.hp += hpDelta;
      }
      if (atkDelta > 0) f.atk += atkDelta;
    };
    if (typeof party !== 'undefined' && Array.isArray(party)) party.forEach(applyBalanceDelta);
    if (typeof box !== 'undefined' && Array.isArray(box)) box.forEach(applyBalanceDelta);
    storyFlags.bossBalance20261211 = true;
  }

  // --- スタミナ (2026/07/26 追加) ---
  if (typeof stamina !== 'undefined') {
    // 2026/12/03 修正(小バグS5): スタミナも検証する。NaN・マイナス・上限超えがそのまま通っていた。
    stamina = (typeof data.stamina === 'number' && Number.isFinite(data.stamina))
      ? Math.max(0, Math.min(MAX_STAMINA, Math.floor(data.stamina)))
      : MAX_STAMINA;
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
  if (typeof window.restoreFieldSaveState === 'function') window.restoreFieldSaveState(data.field || {});
  // 2026/12/06 追加(船移動): 発見した島の記録を復元 (旧セーブには無いので無ければ初期状態+進行からの補完)
  if (typeof window.restoreSailingSaveState === 'function') window.restoreSailingSaveState(data.sailing || {});
  // 2026/12/09 追加(ボスラッシュ20連戦): 記録を復元 (旧セーブには無いので無ければ初期値)
  if (typeof (window as any).restoreBossRushSaveState === 'function') (window as any).restoreBossRushSaveState((data as any).bossRushGate || {});
  // 2026/12/10 追加(無限の島): 記録を復元 (旧セーブには無いので無ければ初期値)
  if (typeof (window as any).restoreInfiniteSaveState === 'function') (window as any).restoreInfiniteSaveState((data as any).infiniteIsland || {});
  // 2026/12/13 追加(フィールド戦闘の試作): 記録を復元 (旧セーブには無いので無ければ初期値)
  if (typeof (window as any).restoreFieldBattleSaveState === 'function') (window as any).restoreFieldBattleSaveState((data as any).fieldBattle || {});
  // 2026/11/17 追加: イベント進行(クリア回数・マイルストーン等)を復元。
  if (typeof window.restoreEventGardenSaveState === 'function') window.restoreEventGardenSaveState(data.eventGarden || {});
  // 2026/12/06 削除(おまつり削除): おまつりの進行は復元しない(旧セーブの festival は読み捨て)。
  festivalFruitsConverted = !!data.festivalFruitsConverted;

  // --- 釣り→タケオ好感度システム (2026/08/02 追加、2026/08/03 復元) ---
  // 2026/12/03 修正(第1周B): typeof だけだと NaN が通る。Math.max(0, NaN) は NaN のまま
  // (fishFoodCount はその罠に落ちていた)ので、numOr で弾いてから 0以上の整数に収める。
  if (typeof fishCount !== 'undefined') fishCount = Math.max(0, Math.floor(numOr(data.fishCount, 0)));
  if (typeof fishFoodCount !== 'undefined') fishFoodCount = (typeof data.fishFoodCount === 'number' && Number.isFinite(data.fishFoodCount))
    ? Math.max(0, Math.floor(data.fishFoodCount))
    : Math.max(0, fishCount); // 旧セーブは魚在庫=fishCountとして移行
  // 2026/12/02 追加(ログインボーナス): 旧セーブには無いので無ければ未受け取り扱い。
  if (typeof loginBonusLastDate !== 'undefined') loginBonusLastDate = saveDateOrEmpty(data.loginBonusLastDate); // 2026/12/15: 実在する日付だけ受け入れる
  // 2026/12/03 修正(第1周B): 受け取り日数は 0〜7日(報酬は7日分)に収める。999 のままだと
  // 次の日の計算がおかしくなることは無いが、セーブの中身が壊れたまま残るのを防ぐ。
  if (typeof loginBonusClaimedDays !== 'undefined') loginBonusClaimedDays = Math.max(0, Math.min((typeof LOGIN_BONUS_REWARDS !== 'undefined' && Array.isArray(LOGIN_BONUS_REWARDS)) ? LOGIN_BONUS_REWARDS.length : 7, Math.floor(numOr(data.loginBonusClaimedDays, 0))));
  if (typeof loginBonusDismissedDate !== 'undefined') loginBonusDismissedDate = saveDateOrEmpty(data.loginBonusDismissedDate);
  // 2026/12/04 追加(周期制): 完了した周期の数。旧セーブには無いので無ければ0。
  // 移行: 周期制より前のセーブで7日分受け取り済み(claimedDays=7・周期記録なし)は
  // 「1周期完了」として数える。新方式では7日目の受け取り時に必ず+1してから
  // セーブされるため、claimedDays=7 かつ周期数0 は旧セーブでしか起こらない。
  if (typeof loginBonusCyclesCompleted !== 'undefined') {
    loginBonusCyclesCompleted = Math.max(0, Math.floor(numOr(data.loginBonusCyclesCompleted, 0)));
    if (loginBonusClaimedDays >= ((typeof LOGIN_BONUS_REWARDS !== 'undefined' && Array.isArray(LOGIN_BONUS_REWARDS)) ? LOGIN_BONUS_REWARDS.length : 7) && loginBonusCyclesCompleted === 0) {
      loginBonusCyclesCompleted = 1;
    }
  }
  // 2026/12/03 追加(島の拡張D): 旧セーブには無いので無ければ0(未購入)扱い。
  if (typeof islandExpansionLevel !== 'undefined') islandExpansionLevel = (typeof data.islandExpansionLevel === 'number' && Number.isFinite(data.islandExpansionLevel)) ? Math.max(0, Math.min(3, Math.floor(data.islandExpansionLevel))) : 0;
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
      (data.fishStock as { name: string; ageMs: number; cold: boolean; pinnedFresh?: boolean }[]).slice(0, SAVE_MAX_FISH_STOCK).forEach(d => {
        if (!d || typeof d.name !== 'string') return;
        const cold = !!d.cold;
        const pinnedFresh = !!d.pinnedFresh;
        const base = (typeof d.ageMs === 'number' && Number.isFinite(d.ageMs) && d.ageMs > 0) ? Math.min(d.ageMs, 365 * 24 * 60 * 60 * 1000) : 0;
        // 2026/12/04 追加(段階1・案1): 新鮮固定の魚は、閉じていた間の時間でも傷ませない
        restored.push({ name: d.name, ageMs: pinnedFresh ? base : base + offlineCappedMs * (cold ? coldMult : 1), cold, ...(pinnedFresh ? { pinnedFresh: true } : {}) });
      });
    } else {
      const legacyCounts: Record<string, number> = (data.fishInventory && typeof data.fishInventory === 'object')
        ? data.fishInventory
        : (fishFoodCount > 0 ? { 'アジ': fishFoodCount } : {});
      // 2026/12/15 修正(セーブ夜間点検): 旧形式の魚在庫が巨大だと、数だけ魚を作る
      // ループで読み込みが固まっていた。合計に上限を設けて超過分は切り捨てる。
      for (const name of Object.keys(legacyCounts)) {
        if (restored.length >= SAVE_MAX_FISH_STOCK) break;
        const n = Math.min(
          SAVE_MAX_FISH_STOCK - restored.length,
          Math.max(0, Math.floor(numOr(legacyCounts[name], 0))),
        );
        for (let k = 0; k < n; k++) restored.push({ name, ageMs: 0, cold: false });
      }
    }
    fishStock = restored;
    fishLastTickAt = loadNow;
    // 在庫から種別の数と合計を作り直して fishFoodCount と同期する
    if (typeof syncFishCounts === 'function') syncFishCounts();
  }
  if (typeof takeoAffinity !== 'undefined') takeoAffinity = Math.max(0, numOr(data.takeoAffinity, 0));
  if (typeof takeoRecruited !== 'undefined') takeoRecruited = !!data.takeoRecruited;
  window.fishCount = (typeof fishCount !== 'undefined') ? fishCount : 0;
  window.fishFoodCount = (typeof fishFoodCount !== 'undefined') ? fishFoodCount : 0;
  if (typeof updateFishUI === 'function') updateFishUI();

  // --- つりざお(3段階)・えさ (2026/08/04 追加) ---
  // 2026/12/03 修正(第1周B): つりざおは 0〜3段(FISHING_ROD_TIERS の長さ-1)。
  // 99 のままだと釣りのときに FISHING_ROD_TIERS[99] が undefined になって投げる。
  if (typeof fishingRodTier !== 'undefined') fishingRodTier = Math.max(0, Math.min(3, Math.floor(numOr(data.fishingRodTier, 0))));
  if (typeof baitCount !== 'undefined') baitCount = Math.max(0, Math.floor(numOr(data.baitCount, 0)));
  window.fishingRodTier = (typeof fishingRodTier !== 'undefined') ? fishingRodTier : 0;
  window.baitCount      = (typeof baitCount !== 'undefined') ? baitCount : 0;
  // --- どうぐやの豆知識クイズ (2026/08/05 追加) ---
  if (typeof dailyQuizCount !== 'undefined') dailyQuizCount = Math.max(0, Math.floor(numOr(data.dailyQuizCount, 0)));
  if (typeof dailyQuizDayKey !== 'undefined') dailyQuizDayKey = saveDateOrEmpty(data.dailyQuizDayKey);
  if (typeof dailyJankenCount !== 'undefined') dailyJankenCount = Math.max(0, Math.floor(numOr(data.dailyJankenCount, 0)));
  if (typeof dailyJankenDayKey !== 'undefined') dailyJankenDayKey = saveDateOrEmpty(data.dailyJankenDayKey);

  // 2026/08/04 追加: モンスター図鑑(17シート参照)
  // 2026/12/03 修正(第1周B): Set<string> には文字列だけを入れる。数値やオブジェクトが
  // 入ると、図鑑の判定(.has(名前))では無害だが、セーブし直すたびにゴミが残り続ける。
  // 数字の Set(マイルストーン・回廊)も同じく数値だけを拾う。文字列の "10" が入ると
  // .has(10) が false になって、マイルストーン報酬がもう一度配られてしまうため。
  const stringSet = (v: unknown): Set<string> => new Set(Array.isArray(v) ? (v as unknown[]).filter((x): x is string => typeof x === 'string') : []);
  const numberSet = (v: unknown): Set<number> => new Set(Array.isArray(v) ? (v as unknown[]).filter((x): x is number => typeof x === 'number' && Number.isFinite(x)) : []);
  // 2026/12/04 追加: ステージ1の改名(チョコおばけ→チョコドロップ、
  // ホールケーキ王→バースデーケーキ王)に伴い、モンスター名で持つ記録
  // (図鑑・捕獲・食事)も旧名→新名に寄せてから読む。仲間の復元用
  // (deserializeMonster内の TYPE_NAME_ALIASES)とは別に、こちらは
  // 名前セット専用の対応表を持つ。
  const RENAMED_MONSTER_NAMES: Record<string, string> = {
    'チョコおばけ': 'チョコドロップ',
    'ビターチョコおばけ': 'ビターチョコドロップ',
    'ホールケーキ王': 'バースデーケーキ王',
    'ホールケーキ大王': 'バースデーケーキ大王',
    // 2026/12/04 追加(セーブ互換性総点検): 仲間の復元(deserializeMonster の
    // TYPE_NAME_ALIASES)には対応があったのに、名前セット側には無かった2件。
    // 黒蜜の記憶喰らいが残ると図鑑でダークモンブランが未発見・未捕獲扱いになり、
    // 怒りのホールケーキ王は現行の戦闘が記録する現行名と揃わなかった。
    '黒蜜の記憶喰らい': 'ダークモンブラン',
    '怒りのホールケーキ王': '怒りのバースデーケーキ王',
    // 2026/12/12 追加: もりのぬし→毒きのこ (ユーザー決定、表示名のみ)
    'もりのぬし': '毒きのこ',
    '怒りのもりのぬし': '怒りの毒きのこ',
    '大樹のぬし': '毒きのこぐも',
    '怒りの大樹のぬし': '怒りの毒きのこぐも',
    // 2026/12/13 改名: スイートポテト→桜餅 (図鑑などの名前記録を新名へ寄せる)
    'スイートポテト': '桜餅',
    // 2026/12/14 改名: からあげ番長→ニワトリ番長 (図鑑などの名前記録を新名へ寄せる)
    'からあげ番長': 'ニワトリ番長',
    '怒りのからあげ番長': '怒りのニワトリ番長',
    '骨付きからあげ番長': '骨付きニワトリ番長',
    '怒りの骨付きからあげ番長': '怒りの骨付きニワトリ番長',
    'ストーンゴーレム': 'ロックゴーレム',
    '怒りのストーンゴーレム': '怒りのロックゴーレム',
    '飴の大龍': 'おこげ龍',
    '怒りの飴の大龍': '怒りのおこげ龍',
    // 2026/12/17 改名: 沈んだ海神ベヒモス→海苔塩ポセイドン (ボス撃破回数などの名前記録を新名へ寄せる)
    '沈んだ海神ベヒモス': '海苔塩ポセイドン',
    // 2026/12/17 改名: ギョロリ大王→あら煮大王→2026/12/19 あおカニ大王
    'ギョロリ大王': 'あおカニ大王',
    '怒りのギョロリ大王': '怒りのあおカニ大王',
    '深海のギョロリ大王': '深海のあおカニ大王',
    '怒りの深海のギョロリ大王': '怒りの深海のあおカニ大王',
    // 2026/12/19 改名: 名前と見た目の不一致修正 (図鑑・捕獲・撃破回数などの名前記録を新名へ寄せる)
    'みたらし団子三兄弟': 'はなみ団子三兄弟',
    '怒りのみたらし団子三兄弟': '怒りのはなみ団子三兄弟',
    'ごまみたらし団子三兄弟': '三色はなみ団子三兄弟',
    '怒りのごまみたらし団子三兄弟': '怒りの三色はなみ団子三兄弟',
    'タコスファイター': 'ブリトーファイター',
    '怒りのタコスファイター': '怒りのブリトーファイター',
    '炎のタコスファイター': '炎のブリトーファイター',
    '怒りの炎のタコスファイター': '怒りの炎のブリトーファイター',
    'ゆでたまごぼうや': 'ゆでたまご兄弟',
    '怒りのゆでたまごぼうや': '怒りのゆでたまご兄弟',
    'たこやきボンバー': 'たこやき一舟ボンバー',
    '怒りのたこやきボンバー': '怒りのたこやき一舟ボンバー',
    '特製たこやきボンバー': '特製たこやき一舟ボンバー',
    '怒りの特製たこやきボンバー': '怒りの特製たこやき一舟ボンバー',
    '大とろにぎり坊や': 'ねぎとろ巻き坊や',
    '怒りの大とろにぎり坊や': '怒りのねぎとろ巻き坊や',
    'アレパファイター': 'まるパンファイター',
    '怒りのアレパファイター': '怒りのまるパンファイター',
    '目覚めのアレパファイター': '目覚めのまるパンファイター',
    '怒りの目覚めのアレパファイター': '怒りの目覚めのまるパンファイター',
    '毒きのこ大王': '毒きのこぐも',
    '怒りの毒きのこ大王': '怒りの毒きのこぐも',
    'あら煮大王': 'あおカニ大王',
    '怒りのあら煮大王': '怒りのあおカニ大王',
    '深海のあら煮大王': '深海のあおカニ大王',
    '怒りの深海のあら煮大王': '怒りの深海のあおカニ大王',
    'ロックチョコゴーレム': 'ロックゴーレム',
    '怒りのロックチョコゴーレム': '怒りのロックゴーレム',
    'ソフトクリームスライム': 'ソフトクリームの精',
    '怒りのソフトクリームスライム': '怒りのソフトクリームの精',
    // 2026/12/19 改名: いか大将→ぷかぷかいか (図鑑・捕獲・ボス撃破などの名前記録を新名へ寄せる)
    'いか大将': 'ぷかぷかいか',
    '怒りのいか大将': '怒りのぷかぷかいか',
    '深海のいか大将': 'よるのぷかぷかいか',
    '怒りの深海のいか大将': '怒りのよるのぷかぷかいか',
    // 2026/12/19 改名: 名前の偏り解消(図鑑・捕獲回数などの名前記録を新名へ寄せる)
    'スイカバーの精': 'しゃりしゃりスイカバー',
    '怒りのスイカバーの精': '怒りのしゃりしゃりスイカバー',
    '抹茶アイスの精': '抹茶アイス侍',
    '怒りの抹茶アイスの精': '怒りの抹茶アイス侍',
    'どら焼きぼうや': 'どら焼き職人',
    '怒りのどら焼きぼうや': '怒りのどら焼き職人',
    'カステラぼうや': 'ふわふわカステラ',
    '怒りのカステラぼうや': '怒りのふわふわカステラ',
    // 2026/12/24 改名: マスクメロン将軍→ココナッツ大将軍 (図鑑・捕獲・撃破回数などの名前記録を新名へ寄せる)
    'マスクメロン将軍': 'ココナッツ大将軍',
    '怒りのマスクメロン将軍': '怒りのココナッツ大将軍',
    '大将軍マスクメロン': '大将軍ココナッツ',
    '怒りの大将軍マスクメロン': '怒りの大将軍ココナッツ',
  };
  // 2026/12/26 修正(周CA): 「怒りの旧名」は明示表に無い組み合わせ
  // (怒りの黒蜜の記憶喰らい・怒りのチョコおばけ等)でも、素の旧名の対応から寄せる。
  // 明示表への書き漏れで図鑑・捕獲記録に旧名が残り続ける経路を塞ぐ。
  const resolveRenamedMonsterName = (n: string): string => {
    const direct = RENAMED_MONSTER_NAMES[n];
    if (direct) return direct;
    if (n.startsWith('怒りの')) {
      const resolvedBase = RENAMED_MONSTER_NAMES[n.slice('怒りの'.length)];
      if (resolvedBase) return '怒りの' + resolvedBase;
    }
    return n;
  };
  const monsterNameSet = (v: unknown): Set<string> => new Set(Array.from(stringSet(v), resolveRenamedMonsterName));
  if (typeof discoveredMonsters !== 'undefined') discoveredMonsters = monsterNameSet(data.discoveredMonsters);
  if (typeof caughtMonsters !== 'undefined') caughtMonsters = monsterNameSet(data.caughtMonsters);
  if (typeof seenEvolvedMonsters !== 'undefined') seenEvolvedMonsters = monsterNameSet(data.seenEvolvedMonsters);
  if (typeof discoveredWeaknesses !== 'undefined') discoveredWeaknesses = monsterNameSet(data.discoveredWeaknesses);
  if (typeof eatenMonsters !== 'undefined') eatenMonsters = monsterNameSet(data.eatenMonsters);
  // 2026/12/06 追加(宝箱見直し Phase 3): 専用装備の図鑑記録 (旧セーブには無いので空で始める)
  if (typeof signatureEquipObtained !== 'undefined') signatureEquipObtained = monsterNameSet((data as any).signatureEquipObtained);
  if (typeof caughtCounts !== 'undefined') {
    // 2026/12/03 修正(第1周B): 捕獲回数を 0以上の整数に作り直す。文字列の "3" が入ると
    // markMonsterCaught() で "3" + 1 = "31" になって回数が壊れる(文字列結合になるため)。
    const sanitizedCounts: Record<string, number> = {};
    if (data.caughtCounts && typeof data.caughtCounts === 'object' && !Array.isArray(data.caughtCounts)) {
      for (const [k, v] of Object.entries(data.caughtCounts as Record<string, unknown>)) {
        const n = numOr(v, 0);
        // 改名されたモンスターは新名のキーに寄せる(旧名と新名が両方ある場合は合算)。
        const key = resolveRenamedMonsterName(k);
        if (n > 0) sanitizedCounts[key] = (sanitizedCounts[key] ?? 0) + Math.floor(n);
      }
    }
    caughtCounts = sanitizedCounts;
  }
  // 2026/12/06 追加: 図鑑「設定」の解放導出用(種族別の最高到達レベル/ボス撃破回数)。
  // 旧セーブには項目が無いので、その場合は空(=現在の所持個体からの導出にフォールバック)。
  if (typeof loreMaxLevels !== 'undefined') {
    // 周CA: 最高到達レベルは合算せず大きい方を残す(mergeMax)
    loreMaxLevels = (typeof sanitizeLoreCountRecord === 'function')
      ? sanitizeLoreCountRecord(data.loreMaxLevels, RENAMED_MONSTER_NAMES, true) : {};
  }
  if (typeof loreBossDefeatCounts !== 'undefined') {
    const sanitizeCounts = (typeof sanitizeLoreCountRecord === 'function')
      ? sanitizeLoreCountRecord : null;
    loreBossDefeatCounts = sanitizeCounts
      ? sanitizeCounts(data.loreBossDefeatCounts, RENAMED_MONSTER_NAMES) : {};
    // 2026/12/06 追加(ボスラッシュ撤廃): 旧セーブの記録を折り込む。
    // ラッシュで開いていた設定2を閉じ直さないための保護(monster-lore.ts 参照)。
    // 旧項目は折り込み後に書き戻さないので、二度目の読み込みでは何も起きない。
    if (typeof foldLegacyLoreBossDefeats === 'function') {
      const legacyRushCounts = sanitizeCounts
        ? sanitizeCounts(data.bossRushDefeatedCounts, RENAMED_MONSTER_NAMES) : {};
      const legacyTotalWins = (data.bossRush && typeof data.bossRush.totalWins === 'number')
        ? data.bossRush.totalWins : 0;
      const clearedStageNos = (Array.isArray(data.openedChests) ? data.openedChests : [])
        .filter((x: unknown) => typeof x === 'string' && x.startsWith('stage-cleared:'))
        .map((x: string) => Number(x.slice('stage-cleared:'.length)))
        .filter((n: number) => Number.isFinite(n));
      foldLegacyLoreBossDefeats(
        loreBossDefeatCounts,
        legacyRushCounts,
        legacyTotalWins,
        clearedStageNos,
        data.loreBossDefeatCounts == null,
      );
    }
  }
  // 2026/08/04 追加: 学びの回廊クリア済みステージ
  if (typeof clearedCorridors !== 'undefined') clearedCorridors = numberSet(data.clearedCorridors);

  // 2026/09/24 追加: 図鑑コンプリート報酬(達成済みマイルストーン・累積ボーナス)
  if (typeof dexClaimedMilestones !== 'undefined') dexClaimedMilestones = numberSet(data.dexClaimedMilestones);
  // 2026/12/03 修正(第1周B): ボーナスも NaN・負数を通さない。NaN の dexHpBonus は
  // 新しい仲間の最大HPに足されて NaN を広げ、0以下の倍率は経験値・コインを消してしまう。
  if (typeof dexHpBonus !== 'undefined') dexHpBonus = Math.max(0, numOr(data.dexHpBonus, 0));
  if (typeof dexAtkBonus !== 'undefined') dexAtkBonus = Math.max(0, numOr(data.dexAtkBonus, 0));
  if (typeof dexSpeedBonusMult !== 'undefined') dexSpeedBonusMult = (typeof data.dexSpeedBonusMult === 'number' && Number.isFinite(data.dexSpeedBonusMult) && data.dexSpeedBonusMult > 0) ? data.dexSpeedBonusMult : 1;
  if (typeof dexExpBonusMult !== 'undefined') dexExpBonusMult = (typeof data.dexExpBonusMult === 'number' && Number.isFinite(data.dexExpBonusMult) && data.dexExpBonusMult > 0) ? data.dexExpBonusMult : 1;
  if (typeof dexCoinBonusMult !== 'undefined') dexCoinBonusMult = (typeof data.dexCoinBonusMult === 'number' && Number.isFinite(data.dexCoinBonusMult) && data.dexCoinBonusMult > 0) ? data.dexCoinBonusMult : 1;
  // 2026/12/08 追加(全図鑑達成報酬): 達成日は YYYY-MM-DD 形式の文字列だけ受け入れる
  if (typeof dexCompletedAt !== 'undefined') dexCompletedAt = isValidSaveDateString(data.dexCompletedAt) ? data.dexCompletedAt : null;
  // 2026/12/09 追加(家具の効果): 反映済みの家具ボーナス合計を先に戻す。
  // このあとの飾りの作り直し(rebuildIslandDecorationsFromState)で配置状態と合わせ直すため、
  // ここで戻しておかないと、セーブ済みステータスへ二重に足してしまう。旧セーブは0。
  if (typeof (window as any).setDecorationBonusApplied === 'function') {
    (window as any).setDecorationBonusApplied(
      Math.max(0, numOr(data.decoHpBonusApplied, 0)),
      Math.max(0, numOr(data.decoAtkBonusApplied, 0)),
      Math.max(0, numOr(data.decoMpBonusApplied, 0)),
    );
  }

  // --- EXステージ(証の祭壇)の解放/クリア状況 (2026/08/10 追加) ---
  // 旧セーブデータ(このデータが無い)や、EX_STAGESの数が増減した場合にも安全なように、
  // 常にEX_STAGESの長さぶんだけ生成し、保存データがあればその分だけ上書きする形にする。
  if (typeof EX_STAGES !== 'undefined') {
    exStageState = EX_STAGES.map((_, i) => {
      const saved = Array.isArray(data.exStageState) ? data.exStageState[i] : null;
      // 周CA: stages と同じく真偽値 true のときだけ解放/クリア扱いにする
      return { unlocked: !!(saved && saved.unlocked === true), cleared: !!(saved && saved.cleared === true) };
    });
  }

  // 2026/09/01 追加: STAGESの解放状況が上のdata.stages.forEach()で丸ごと入れ替わったため、
  // 島の可動範囲フェーズ(境界岩・感謝の広場・桟橋の食い込み位置)も
  // 現在のステージ進行に合わせて同期する。報酬付与はしない(syncIslandBoundaryVisualsのみ呼ぶ、
  // refreshIslandBoundaryではないことに注意 — さもないと再ログインのたびにデコアイテムが増え続けてしまう)。
  if (typeof window.syncIslandBoundaryVisuals === 'function' && typeof getCurrentIslandRadius === 'function') {
    window.syncIslandBoundaryVisuals(getCurrentIslandRadius());
  }

  // 2026/12/04 追加(段階5): 船の見た目も、読み込んだ拡張レベルに合わせて同期する
  // (syncIslandBoundaryVisuals と同じ考え方。船の段階は拡張レベルから導くので、
  // セーブデータに新しい項目は足していない)。
  if (typeof window.refreshBoatGrowth === 'function') {
    window.refreshBoatGrowth();
  }

  // --- どうぐ屋の消費アイテム所持数 (2026/08/10 追加) ---
  // 2026/12/03 修正(第1周B): typeof だけだと NaN・負数が通る。NaN の薬は表示と
  // 使用判定を壊すので、0以上の整数に収める(無ければ今の値・0のまま)。
  if (typeof consumables !== 'undefined') {
    const c: Record<string, unknown> = (data.consumables && typeof data.consumables === 'object' && !Array.isArray(data.consumables)) ? data.consumables as Record<string, unknown> : {};
    const countOr = (v: unknown, fallback: number): number => Math.max(0, Math.floor(numOr(v, fallback)));
    consumables.potion = countOr(c.potion, consumables.potion);
    consumables.revive = countOr(c.revive, consumables.revive);
    consumables.catchInsurance = countOr(c.catchInsurance, consumables.catchInsurance);
    // 2026/08/14 追加: MPのくすり。旧セーブデータには存在しないため、その場合は初期値(2個)のまま
    consumables.mpPotion = countOr(c.mpPotion, consumables.mpPotion);
    // 2026/10/02 追加: 上位のきずぐすり。旧セーブデータには存在しないため、その場合は0個のまま
    consumables.potionM = countOr(c.potionM, 0);
    consumables.potionL = countOr(c.potionL, 0);
    consumables.potionMax = countOr(c.potionMax, 0);
    consumables.reviveM = countOr(c.reviveM, 0);
    consumables.reviveMax = countOr(c.reviveMax, 0);
    // 2026/12/02 追加(ダイヤショップ刷新): けいけんブースト・あまい香り。旧セーブには無いので0のまま
    consumables.expBoostBattles = countOr(c.expBoostBattles, 0);
    consumables.sweetScent = countOr(c.sweetScent, 0);
    // 2026/12/09 追加(店の品揃えパワーアップ): とくせいえさ・ゴールド系。旧セーブには無いので0のまま
    consumables.premiumBait = countOr(c.premiumBait, 0);
    consumables.expBoostGoldBattles = countOr(c.expBoostGoldBattles, 0);
    consumables.catchInsuranceGold = countOr(c.catchInsuranceGold, 0);
    // 2026/12/17 追加(学びの回廊): 完全な復活の薬。旧セーブには無いので0のまま
    consumables.fullRevivePotion = countOr(c.fullRevivePotion, 0);
  }
  // 2026/12/09 追加(店の品揃えパワーアップ): 新入荷を見た節目。旧セーブには無いので0のまま
  if (typeof seenShopAssortmentTier !== 'undefined') {
    seenShopAssortmentTier = Math.max(0, Math.floor(numOr(data.seenShopAssortmentTier, 0)));
  }

  // --- 島のデコレーションモード (2026/09/01 追加) ---
  // 旧セーブデータにはこれらのキーが無いため、その場合は初期値(全部0個・未設置)のまま。
  // 2026/12/03 修正(第1周B): 中身も検証する。負数・NaN の所持数や、文字列でない設置先が
  // 入ると、デコ画面の数え方が壊れる(配列が入ると Object.entries が番号キーになるため弾く)。
  if (typeof decorationInventory !== 'undefined') {
    if (data.decorationInventory && typeof data.decorationInventory === 'object' && !Array.isArray(data.decorationInventory)) {
      const clean: Record<string, number> = {};
      for (const [k, v] of Object.entries(data.decorationInventory as Record<string, unknown>)) {
        if (k === 'lookout') continue; // 2026/12/11 撤去済みの家具は読み込まない(返金は移行側)
        clean[k] = Math.max(0, Math.floor(numOr(v, 0)));
      }
      decorationInventory = clean;
    } else {
      // 2026/12/26修正(周CS): 家具項目が無い旧セーブ・壊れた値では空へ戻す。
      // 以前は前の冒険の所持が残り、復元直後の保存し直しで置き換え後の
      // 冒険へ書き出されていた(じゆう配置・向き・可動家具と同じ扱い)。
      decorationInventory = {};
    }
  }
  if (typeof placedDecorations !== 'undefined') {
    if (data.placedDecorations && typeof data.placedDecorations === 'object' && !Array.isArray(data.placedDecorations)) {
      const clean: Record<string, string> = {};
      for (const [k, v] of Object.entries(data.placedDecorations as Record<string, unknown>)) {
        if (typeof v === 'string' && v !== 'lookout') clean[k] = v; // 2026/12/11 撤去済みの家具は置かない
      }
      placedDecorations = clean;
    } else {
      // 2026/12/26修正(周CS): 配置も同じく、項目が無い旧セーブでは空へ戻す
      placedDecorations = {};
    }
  }
  // 2026/12/03 追加: じゆう配置と、スロット設置時の向き。旧セーブには無いので、
  // その場合は空のまま(スポットの向きは従来どおり中心向きで表示される)。
  // 壊れた記録(数値でない座標など)は読み込みの時点で取り除く。
  if (typeof freeDecorations !== 'undefined') {
    freeDecorations = Array.isArray(data.freeDecorations)
      ? data.freeDecorations.slice(0, SAVE_MAX_FREE_DECORATIONS)
          .filter((rec: any) => rec && typeof rec.id === 'string' && typeof rec.itemKey === 'string' && rec.itemKey !== 'lookout'
            && Number.isFinite(rec.x) && Number.isFinite(rec.z))
          .map((rec: any) => ({
            id: rec.id, itemKey: rec.itemKey, x: rec.x, z: rec.z,
            rotation: Number.isFinite(rec.rotation) ? rec.rotation : 0,
          }))
      : [];
  }
  if (typeof placedDecorationRotations !== 'undefined') {
    // 2026/12/03 修正(第1周B): 向きは有限な数値だけを拾う(NaN の向きは描画を壊す)。
    if (data.placedDecorationRotations && typeof data.placedDecorationRotations === 'object' && !Array.isArray(data.placedDecorationRotations)) {
      const clean: Record<string, number> = {};
      for (const [k, v] of Object.entries(data.placedDecorationRotations as Record<string, unknown>)) {
        if (Object.keys(clean).length >= SAVE_MAX_DECORATION_ROTATIONS) break;
        if (typeof v === 'number' && Number.isFinite(v)) clean[k] = v;
      }
      placedDecorationRotations = clean;
    } else {
      placedDecorationRotations = {};
    }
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

  } catch (err) {
    // 2026/12/03 追加(バグ修正の弾・S2): 適用中に投げられた。半分だけ適用された状態のまま
    // 島に入らせないよう、フラグを立てて false を返す。次回の読み込みは初期化からやり直す。
    console.error('セーブデータの適用に失敗しました', err);
    saveLoadFailed = true;
    return false;
  }

  // 2026/12/03 追加(バグ修正の弾・S1): 読み込みに成功したので、セーブのブロックを解除する。
  // (補償の saveGame() より先に解除する。解除が後だと、補償の保存がブロックされて
  //  フラグだけメモリに残り、次回ロードで補償がもう一度走ってしまうため)
  saveLoadFailed = false;
  saveLoadFailedFutureVersion = false;
  // 2026/12/10 追加: メモリがセーブの内容になったので、以後のセーブ書き込みを許可する
  (window as any).__kuutabiSaveStateLoaded = true;
  // 2026/12/14 追加(複数タブ対策): 読み込んだ内容を基準にする(補償の saveGame より先に。
  // 後だと複数タブ判定で自分の読み込んだセーブと食い違って保存が止まるため)
  // 2026/12/15 修正: 読み込みの途中(島の見た目同期など)で自分の saveGame が
  // 走って新しい内容を書いていた場合は、その基準を古い raw へ戻さない。
  // 戻すと複数タブ判定が自分の保存を「別タブの更新」とみなして以後の
  // 保存をすべて止めてしまう。基準と現在の保存内容が一致するときだけ保つ。
  {
    const lk = (window as any).__kuutabiLastKnownSaveData;
    let current: string | null = null;
    try { current = localStorage.getItem(SAVE_KEY); } catch (err) { current = null; }
    if (!(typeof lk === 'string' && lk !== raw && current === lk)) {
      (window as any).__kuutabiLastKnownSaveData = raw;
    }
  }
  (window as any).__kuutabiMultiTabSaveWarned = false;
  (window as any).__kuutabiSuppressSaveUntilNewGameStarts = false;

  // 2026/12/03 追加(バグ修正の弾・大2の救済): バグで届かなかった薬の報酬(claimed済みの
  // スタンプ・マイルストーンの薬)を一度だけまとめて付与する。フラグを立ててすぐ保存し、
  // 二度と配らないようにする。consumables・eventGarden はこの時点で復元済み。
  // 2026/12/03 修正(第1周B): 補償の呼び出しを try/catch で囲む。補償側が投げても
  // ロード自体は成功しているので、例外で死んでタイトルに戻れなくなるのを防ぐ。
  potionCompensationGranted = !!data.potionCompensationGranted;
  if (!potionCompensationGranted) {
    try {
      // 2026/12/07: オアシス削除に伴い、海賊マイルストーン薬の補償呼び出しは外した
      // (対象の報酬自体が無くなったため)。フラグの読み書きだけ互換のため残す。
      let compensated = false;
      potionCompensationGranted = true;
      if (compensated && typeof window.showToast === 'function') showToast('不具合で届かなかった薬を お届けしました！');
      if (typeof saveGame === 'function') saveGame(false);
    } catch (err) {
      console.warn('薬の補償に失敗しました（ロード自体は成功）:', err);
      potionCompensationGranted = true;
    }
  }

  // 2026/12/09 追加(マイルストーン並び替え): 達成済み分を現行の並びへ換算してから
  // 新規達成の判定を走らせる(換算は差分だけ反映するので通常は何も起きない)。
  if (typeof window.reconcileDexBonuses === 'function') window.reconcileDexBonuses();

  // 2026/12/08 追加(全図鑑達成報酬): 旧セーブで既に集め切っていた場合に追いつくため、
  // ロード後に図鑑マイルストーン・コンプリート判定を一度走らせる(未達成なら何も起きない)。
  if (typeof window.checkDexMilestones === 'function') window.checkDexMilestones();

  // 2026/12/06 追加(おまつり削除): まつりの実りの換金があったら伝える(換金自体は migrateSaveData)。
  if (festivalFruitConversionCoins > 0 && typeof window.showToast === 'function') {
    showToast(`まつりの実りは ${festivalFruitConversionCoins}コインに換金したよ`);
  }
  if (lookoutRemovalRefundCoins > 0 && typeof window.showToast === 'function') {
    showToast(`みはらし台は かたづけたよ。${lookoutRemovalRefundCoins}コインを もどしたよ`);
  }

  if (showMsg) showToast('セーブデータを よみこみました！');
  return true;
}

/** セーブデータを削除する */
function deleteSave(): void {
  // 2026/12/03 追加(バグ修正の弾・S1): はじめから遊ぶときは、読み込み失敗のブロックも解除する。
  saveLoadFailed = false;
  saveLoadFailedFutureVersion = false;
  // 2026/12/10 追加: 前のセーブの未知項目を新しい冒険へ持ち越さない
  preservedUnknownSaveFields = {};
  preservedUnknownMonsters = [];
  // 2026/12/10 追加: 新しい冒険のメモリ状態が正になるため、以後のセーブ書き込みを許可する
  (window as any).__kuutabiSaveStateLoaded = true;
  // 2026/12/14 追加(セーブ最終点検): 見た目選択が終わるまでは保存しない。
  // 以前は選択中にタブを閉じると離脱時オートセーブが走り、前回の進行が
  // 新しい冒険のセーブとして復活していた。選択完了時(main.ts の
  // startNewGameConfirmed のコールバック)で解除する。解除前に閉じれば
  // セーブが無い状態のまま次回「はじめから」になる(従来の仕様どおり)。
  (window as any).__kuutabiSuppressSaveUntilNewGameStarts = true;
  festivalFruitsConverted = false;
  festivalFruitConversionCoins = 0;
  lookoutRemovalRefundCoins = 0;
  potionCompensationGranted = true;
  // 2026/12/14 修正(セーブ最終点検): 同じページで「タイトルに戻る」→「はじめから」
  // した場合に、前回の進行がメモリに残って新しい冒険へ持ち越されていた。
  // 以前はコイン・ダイヤ・図鑑達成・船だけを戻していたため、パーティ/ボックス/
  // 主人公レベル/ステージ解放/宝箱/装備などがそのまま最初のオートセーブで
  // 保存・同期されていた。buildSaveData が書き出す進行をすべて初期値へ戻す。
  // 配列・Set・オブジェクトは実体を差し替えず中身を空にする(window 側の参照と
  // ずらさないため)。ただし次は意図的に残す: claimedPresentIds /
  // claimedArenaRewardMilestones / ログインボーナス / 日替わりクイズ回数。
  // これらは進行ではなく取得記録で、消すと「はじめから」の繰り返しで
  // プレゼントやダイヤを再取得できてしまうため。
  // 2026/12/06 追加(ユーザーの指示): 新規開始時のコイン・ダイヤは0から。
  coins = 0;
  diamonds = 0;
  if (typeof stageProofs !== 'undefined') stageProofs = 0;
  // 主人公(loadGame でトレーナーが無いセーブの初期値とそろえる)
  if (typeof TRAINER !== 'undefined') {
    Object.assign(TRAINER, {
      name: 'あなた', appearance: 'short', gender: 'boy', skin: 'd', form: 'human', formColor: 0, color: 0x2f6fd0,
      hp: 50, maxHp: 50, atk: 9, isTrainer: true, element: 'light',
      skillProfile: { role: 'attack', name: 'ゆうきの一撃', dmgMult: 1.3, mpCost: 8, effectElement: 'light', motion: 'slash', desc: 'てき1体に 光のこうげき' },
      level: 1, exp: 0, rarity: 1,
      equips: { 頭: null, 服: null, 足: null },
      mp: (typeof SKILL_MP_MAX !== 'undefined') ? SKILL_MP_MAX : 30,
      maxMp: (typeof SKILL_MP_MAX !== 'undefined') ? SKILL_MP_MAX : 30,
      _iconUrl: null, _portraitUrl: null,
    });
    if (typeof window.refreshPlayerFieldModel === 'function') window.refreshPlayerFieldModel();
  }
  // 仲間・装備
  if (typeof party !== 'undefined') party.length = 0;
  if (typeof box !== 'undefined') box.length = 0;
  if (typeof fieldPartyModels !== 'undefined') {
    fieldPartyModels.forEach((m: any) => {
      if (typeof scene !== 'undefined') scene.remove(m);
    });
    fieldPartyModels.length = 0;
  }
  if (typeof playerEquipInventory !== 'undefined') playerEquipInventory.length = 0;
  if (typeof signatureEquipInventory !== 'undefined') signatureEquipInventory.length = 0;
  if (typeof signatureEquipObtained !== 'undefined') signatureEquipObtained.clear();
  // ステージ・宝箱・スイッチ等の進行
  if (typeof STAGES !== 'undefined') STAGES.forEach((s: any) => { s.unlocked = (s.no === 1); });
  if (typeof exStageState !== 'undefined') {
    exStageState.forEach((s: any) => { s.unlocked = false; s.cleared = false; });
  }
  if (typeof openedChestIds !== 'undefined') openedChestIds.clear();
  if (typeof pressedSwitchIds !== 'undefined') pressedSwitchIds.clear();
  if (typeof brokenCrackedWalls !== 'undefined') brokenCrackedWalls.clear();
  if (typeof stage12SolvedRooms !== 'undefined') stage12SolvedRooms.clear();
  if (typeof storyItems !== 'undefined') storyItems.clear();
  if (typeof clearedCorridors !== 'undefined') clearedCorridors.clear();
  if (typeof storyFlags !== 'undefined') {
    // 実体は保ったまま空にし、移行済み印だけ残す(main.ts 側でも同じ値を入れ直す)
    Object.keys(storyFlags).forEach((k) => { delete storyFlags[k]; });
    storyFlags.bossBalance20261211 = true;
    window.storyFlags = storyFlags;
  }
  // スタミナ・食中毒・魚・栄養・釣り
  if (typeof stamina !== 'undefined') stamina = (typeof MAX_STAMINA !== 'undefined') ? MAX_STAMINA : stamina;
  if (typeof lastStaminaTick !== 'undefined') lastStaminaTick = Date.now();
  if (typeof updateStaminaUI === 'function') updateStaminaUI();
  if (typeof pendingFoodPoisons !== 'undefined') pendingFoodPoisons.length = 0;
  if (typeof fishCount !== 'undefined') fishCount = 0;
  if (typeof fishFoodCount !== 'undefined') fishFoodCount = 0;
  window.fishCount = 0;
  window.fishFoodCount = 0;
  if (typeof fishInventory !== 'undefined') {
    Object.keys(fishInventory).forEach((k) => { delete fishInventory[k]; });
  }
  if (typeof fishStock !== 'undefined') fishStock.length = 0;
  if (typeof syncFishCounts === 'function') syncFishCounts();
  if (typeof updateFishUI === 'function') updateFishUI();
  if (typeof nutrientBuffer !== 'undefined') nutrientBuffer.length = 0;
  if (typeof updateAllOutNutrientUI === 'function') updateAllOutNutrientUI();
  if (typeof restoreEatenBonus === 'function') restoreEatenBonus({});
  else if (typeof eatenBonus !== 'undefined') {
    eatenBonus.atk = 0; eatenBonus.hp = 0; eatenBonus.spd = 0; eatenBonus.mp = 0;
  }
  if (typeof takeoAffinity !== 'undefined') takeoAffinity = 0;
  if (typeof takeoRecruited !== 'undefined') takeoRecruited = false;
  if (typeof fishingRodTier !== 'undefined') fishingRodTier = 0;
  if (typeof baitCount !== 'undefined') baitCount = 0;
  window.fishingRodTier = 0;
  window.baitCount = 0;
  // 図鑑・捕獲記録
  if (typeof discoveredMonsters !== 'undefined') discoveredMonsters.clear();
  if (typeof caughtMonsters !== 'undefined') caughtMonsters.clear();
  if (typeof seenEvolvedMonsters !== 'undefined') seenEvolvedMonsters.clear();
  if (typeof discoveredWeaknesses !== 'undefined') discoveredWeaknesses.clear();
  if (typeof eatenMonsters !== 'undefined') eatenMonsters.clear();
  if (typeof caughtCounts !== 'undefined') {
    Object.keys(caughtCounts).forEach((k) => { delete caughtCounts[k]; });
  }
  if (typeof loreMaxLevels !== 'undefined') {
    Object.keys(loreMaxLevels).forEach((k) => { delete loreMaxLevels[k]; });
  }
  if (typeof loreBossDefeatCounts !== 'undefined') {
    Object.keys(loreBossDefeatCounts).forEach((k) => { delete loreBossDefeatCounts[k]; });
  }
  // 消費アイテム・店の既読(loadGame の初期値とそろえる)
  if (typeof consumables !== 'undefined') {
    Object.assign(consumables, { potion: 4, revive: 2, catchInsurance: 0, mpPotion: 2, potionM: 0, potionL: 0, potionMax: 0, reviveM: 0, reviveMax: 0, expBoostBattles: 0, sweetScent: 0, premiumBait: 0, expBoostGoldBattles: 0, catchInsuranceGold: 0, fullRevivePotion: 0 });
    window.consumables = consumables;
  }
  if (typeof seenShopAssortmentTier !== 'undefined') seenShopAssortmentTier = 0;
  // 家具・島
  if (typeof decorationInventory !== 'undefined') {
    Object.keys(decorationInventory).forEach((k) => { decorationInventory[k] = 0; });
  }
  if (typeof placedDecorations !== 'undefined') {
    Object.keys(placedDecorations).forEach((k) => { delete placedDecorations[k]; });
  }
  if (typeof freeDecorations !== 'undefined') freeDecorations.length = 0;
  if (typeof placedDecorationRotations !== 'undefined') {
    Object.keys(placedDecorationRotations).forEach((k) => { delete placedDecorationRotations[k]; });
  }
  if (typeof islandExpansionLevel !== 'undefined') islandExpansionLevel = 0;
  // 2026/12/08 追加(全図鑑達成報酬): 同じページではじめからを選んでも図鑑の達成状態を持ち越さない
  if (typeof dexClaimedMilestones !== 'undefined') dexClaimedMilestones = new Set();
  if (typeof dexHpBonus !== 'undefined') dexHpBonus = 0;
  if (typeof dexAtkBonus !== 'undefined') dexAtkBonus = 0;
  if (typeof dexSpeedBonusMult !== 'undefined') dexSpeedBonusMult = 1;
  if (typeof dexExpBonusMult !== 'undefined') dexExpBonusMult = 1;
  if (typeof dexCoinBonusMult !== 'undefined') dexCoinBonusMult = 1;
  if (typeof dexCompletedAt !== 'undefined') dexCompletedAt = null;
  // 2026/12/09 追加(家具の効果): 新規開始で家具ボーナスの反映済み合計も持ち越さない
  if (typeof (window as any).resetDecorationBonusApplied === 'function') (window as any).resetDecorationBonusApplied();
  if (typeof window.rebuildIslandDecorationsFromState === 'function') window.rebuildIslandDecorationsFromState();
  if (typeof window.syncIslandBoundaryVisuals === 'function' && typeof getCurrentIslandRadius === 'function') {
    window.syncIslandBoundaryVisuals(getCurrentIslandRadius());
  }
  if (typeof window.refreshBoatGrowth === 'function') window.refreshBoatGrowth();
  // 2026/12/14 追加(リリース前点検): 保留中の捕獲個体も新しい冒険へ持ち越さない
  if (typeof (window as any).discardPendingRecruits === 'function') (window as any).discardPendingRecruits(true);
  if (typeof updateCurrencyUI === 'function') updateCurrencyUI();
  if (typeof updatePartyPanel === 'function') updatePartyPanel();
  if (typeof renderPartyRoster === 'function') renderPartyRoster();
  if (typeof renderBoxRoster === 'function') renderBoxRoster();
  // サブ状態も初期へ戻す(loadGame で項目が無いセーブと同じ初期化)
  if (typeof window.restoreCookingSaveState === 'function') window.restoreCookingSaveState({});
  if (typeof window.restoreCompostSaveState === 'function') window.restoreCompostSaveState({});
  if (typeof window.restoreFieldSaveState === 'function') window.restoreFieldSaveState({});
  // 2026/12/07 追加: 船移動の発見済み港・海域解放のお知らせ済み海域も持ち越さない
  if (typeof (window as any).restoreSailingSaveState === 'function') {
    (window as any).restoreSailingSaveState({});
  }
  if (typeof (window as any).restoreBossRushSaveState === 'function') (window as any).restoreBossRushSaveState({});
  if (typeof (window as any).restoreInfiniteSaveState === 'function') (window as any).restoreInfiniteSaveState({});
  if (typeof (window as any).restoreFieldBattleSaveState === 'function') (window as any).restoreFieldBattleSaveState({});
  if (typeof window.restoreEventGardenSaveState === 'function') window.restoreEventGardenSaveState({});
  // 2026/12/14 追加(夜間点検): 島の可動家具の位置も新しい冒険へ持ち越さない
  if (typeof window.restoreIslandMovableDecorationSaveState === 'function') {
    window.restoreIslandMovableDecorationSaveState({});
  }
  // 2026/12/26修正(周DC): 「はじめから」も同じページ内での冒険の置き換え。
  // 島メニューからタイトルへ戻っても釣りの待ち・お絵かき生成待ち・回廊/店の
  // 保留などは残るため、新しい冒険へ釣果・味方加入・報酬が漏れないよう
  // 復元時と同じ畳み処理を通す(保存は見た目選択完了まで抑制済みのため、
  // 畳み処理側の保存で古い冒険が書き戻されることはない)。
  if (typeof (window as any).resetTransientStateForSaveReplacement === 'function') {
    (window as any).resetTransientStateForSaveReplacement();
  }
  // 2026/12/03 修正(小バグS11): バックアップと保存時刻も一緒に消す。
  // 以前は本体だけ消していたため、削除後にバックアップが残り続けた。
  try { localStorage.removeItem(SAVE_KEY); } catch (err) { /* noop */ }
  try { localStorage.removeItem(`${SAVE_KEY}_backup`); } catch (err) { /* noop */ }
  try { localStorage.removeItem(`${SAVE_KEY}_conflictBackup`); } catch (err) { /* noop */ }
  try { localStorage.removeItem(`${SAVE_KEY}_savedAt`); } catch (err) { /* noop */ }
  // 2026/12/14 追加(複数タブ対策): このタブが意図的に消したので基準は「セーブ無し」。
  // 別タブがこの後に保存したら、このタブの保存は複数タブ判定で止まる。
  (window as any).__kuutabiLastKnownSaveData = null;
  (window as any).__kuutabiMultiTabSaveWarned = false;
  if (typeof updateSaveMeta === 'function') updateSaveMeta();
  // 2026/12/08 追加: クラウド側に旧セーブの控えが残ると、起動時の自動取り込みで
  // 新しい冒険に旧記録が復活しかねないため、削除をクラウドセーブへ伝える
  try {
    const cs = (window as any).CloudSave;
    if (cs && typeof cs.onLocalSaveDeleted === 'function') cs.onLocalSaveDeleted();
  } catch (err) { /* noop */ }
}

/* ---------------------------------------------------------
   セーブボタン
--------------------------------------------------------- */
const btnSaveGame = document.getElementById('btn-save-game');
updateSaveMeta();
if (btnSaveGame) {
  // 2026/12/15 修正(セーブ夜間点検): 連打すると完了表示を元のラベルとして覚えてしまい、
  // 表示が戻らなくなっていた。元のラベルは最初に1回だけ覚え、タイマーも張り直す。
  const button = btnSaveGame as HTMLButtonElement;
  const labelEl = button.querySelector<HTMLElement>('.menu-btn-label');
  const originalLabel = (labelEl ? labelEl.textContent : button.textContent) || 'セーブ';
  let saveCompleteTimer: number | null = null;
  btnSaveGame.addEventListener('click', () => {
    const setLabel = (text: string) => {
      if (labelEl) labelEl.textContent = text; else button.textContent = text;
    };
    const saved = saveGame(true);
    if (saved) {
      setLabel('セーブ完了 ✓');
      button.classList.add('save-complete');
      if (saveCompleteTimer !== null) window.clearTimeout(saveCompleteTimer);
      saveCompleteTimer = window.setTimeout(() => {
        saveCompleteTimer = null;
        setLabel(originalLabel);
        button.classList.remove('save-complete');
      }, 1400);
    }
  });
}

// 2026/12/16 修正(点検候補7): BOM付きJSONは JSON.parse で弾かれていた
// (引き継ぎコード側は正規化済みで不統一)。読み込み・復元の両方で落とす。
function stripSaveBom(content: unknown): string {
  return typeof content === 'string' ? content.replace(/^\uFEFF/, '') : '';
}

// 保存日時の異常値(桁違い・未来すぎ)で確認文や表示に NaN が出ないようにする。
// 2020年〜現在+1日の範囲だけをまともな保存日時として扱う。
function isSaneSaveTimestamp(ts: unknown): boolean {
  return typeof ts === 'number' && Number.isFinite(ts)
    && ts >= Date.UTC(2020, 0, 1) && ts <= Date.now() + 24 * 60 * 60 * 1000;
}

/**
 * 2026/12/26追加(周DC): 冒険の置き換え境界で、置き換え前の保留状態
 * (回廊・デコ・着せ替え・店・劇場・日替わり案内・ダイヤ・発見物・音・
 * お絵かき・合成・戦闘・釣り・装備/編成/道具)をまとめて畳む共通入口。
 * 周CP〜CZで restoreSaveContent(競合控え復元・ファイル読み込み・
 * バックアップ復元)へ1つずつ足された畳み処理をここへ集約し、
 * 同じページ内での置き換えである「はじめから」(deleteSave)と
 * 「タイトル→つづきから」(main.ts startContinueGame)からも呼ぶ。
 * 引き継ぎ取り込み(cloud-save.ts)は再読み込みで置き換えるため不要。
 * 順序は周CZの必須順序(島釣り→海釣り→迷路釣り)を含め従来どおり。
 */
function resetTransientStateForSaveReplacement(): void {
  // 2026/12/26修正(周DO): 置き換え前のイベント106(証言・証拠探索・
  // 突きつけ・解決画面)も畳む。開いたまま置き換えると、置き換え前の
  // 証拠所持・幕・判定で置き換え後の冒険へ報酬・クリア記録が付いた。
  // 全画面表示のため最初に閉じ、後続の畳み・案内を背後に残さない。
  if (typeof (window as any).resetNutritionTrialForSaveRestore === 'function') {
    (window as any).resetNutritionTrialForSaveRestore();
  }
  // 2026/12/26修正(周CP): 置き換え前の学びの回廊(クイズ・ごほうび箱・
  // 結果・星5演出)も畳む。扉が開いた状態で復元すると、置き換え後の
  // 冒険に未受け取り印が無くても箱報酬が付いていた。
  if (typeof (window as any).resetCorridorStateForSaveRestore === 'function') {
    (window as any).resetCorridorStateForSaveRestore();
  }
  // 2026/12/26修正(周CS): 置き換え前のデコ(配置・家具選択・撤去確認)と
  // 着せ替えも畳む。開いたまま復元すると、置き換え前の家具・場所・向きや
  // 見た目・名前・完了処理が置き換え後の冒険へ漏れていた。
  if (typeof (window as any).resetDecorationStateForSaveRestore === 'function') {
    (window as any).resetDecorationStateForSaveRestore();
  }
  if (typeof (window as any).resetAppearanceStateForSaveRestore === 'function') {
    (window as any).resetAppearanceStateForSaveRestore();
  }
  // 2026/12/26修正(周CR): 置き換え前の店(村の店・103屋台・島のどうぐや)も
  // 畳む。開いたまま復元すると、置き換え前の品揃え・値引き・購入/売却確認で
  // 置き換え後の冒険の購入/ツケ/売却が成立していた。
  if (typeof (window as any).resetVillageShopForSaveRestore === 'function') {
    (window as any).resetVillageShopForSaveRestore();
  }
  if (typeof (window as any).resetMarketStallForSaveRestore === 'function') {
    (window as any).resetMarketStallForSaveRestore();
  }
  if (typeof (window as any).resetItemShopForSaveRestore === 'function') {
    (window as any).resetItemShopForSaveRestore();
  }
  // 2026/12/26修正(周CU): 置き換え前のピエロ劇場・おにごっこ追跡も
  // 畳む。劇場を開いたまま/追跡中に復元すると、置き換え前の報酬・
  // 追跡・戦闘開始が置き換え後の冒険で成立していた。
  if (typeof (window as any).resetClownTheaterForSaveRestore === 'function') {
    (window as any).resetClownTheaterForSaveRestore();
  }
  // 2026/12/26修正(周CT): 置き換え前の日替わり案内(ログインボーナス・
  // 曜日カード)とダイヤショップ(クイズ・ジャンケン)も畳む。開いたまま
  // 復元すると、置き換え前の表示で置き換え後の冒険の当日分を受け取れたり
  // 「あとで」記録が付いたり、未解放のダイヤショップで当日回数を消費
  // できたりしていた。島の発見物の取得済み集合も置き換え前の冒険の
  // まま残り、置き換え後の冒険で拾えなくなっていた。
  if (typeof (window as any).resetDailyNoticeStateForSaveRestore === 'function') {
    (window as any).resetDailyNoticeStateForSaveRestore();
  }
  if (typeof (window as any).resetDiamondShopForSaveRestore === 'function') {
    (window as any).resetDiamondShopForSaveRestore();
  }
  if (typeof (window as any).resetIslandDiscoveryForSaveRestore === 'function') {
    (window as any).resetIslandDiscoveryForSaveRestore();
  }
  // 2026/12/26修正(周CW): 置き換え前のペア返事(紹介・反応会話・
  // 選択肢・勝負開始待ち)と会話選択肢も畳む。開いたまま復元すると、
  // 置き換え後の冒険に選択肢が出たり、未受け取り印を勝手に受け取って
  // 報酬が付いたり、選択肢の onChoose が成立したりしていた。
  if (typeof (window as any).resetPairReplyStateForSaveRestore === 'function') {
    (window as any).resetPairReplyStateForSaveRestore();
  }
  if (typeof (window as any).resetDialogueChoiceForSaveRestore === 'function') {
    (window as any).resetDialogueChoiceForSaveRestore();
  }
  // 2026/12/26修正(周CY): 置き換え前の音(効果音・合成音・ボスの声・
  // タケオの声・主人公TTS・ダッキング)も畳む。場面は変わらないため
  // BGMの曲はそのまま鳴らし続け、音量だけ実効値へ戻す。
  if (typeof (window as any).resetAudioForSaveRestore === 'function') {
    (window as any).resetAudioForSaveRestore();
  }
  // 2026/12/26修正(周CV): 置き換え前のお絵かき(AI生成待ち・誕生
  // リビール含む)と食材合成屋(選択・確認・演出)も畳む。開いたまま
  // 復元すると、置き換え前の絵・候補・確認で置き換え後の冒険へ
  // 味方加入・使用済みフラグ消費・素材消費・結果発表が成立していた。
  if (typeof (window as any).resetDrawAllyStateForSaveRestore === 'function') {
    (window as any).resetDrawAllyStateForSaveRestore();
  }
  if (typeof (window as any).resetFusionShopForSaveRestore === 'function') {
    (window as any).resetFusionShopForSaveRestore();
  }
  // 2026/12/26修正(周DL): 置き換え前の船・航行・海図・港と船パーツ
  // 画面も畳む。海図・海域お知らせ・解放演出・船パーツは島で開いた
  // まま復元でき、行き先・引き上げ失敗回数・敵船/漂流物の状態は
  // 航行を終えても残るため、置き換え前の海域名・島名・行き先・
  // 購入確認・補助が置き換え後の冒険へ漏れていた。海戦の結果控えを
  // 戦闘畳みより前に捨てること(戦闘終了処理で大きな強敵船の
  // ボーナス等が付くのを防ぐため)。
  if (typeof (window as any).resetSailingStateForSaveRestore === 'function') {
    (window as any).resetSailingStateForSaveRestore();
  }
  if (typeof (window as any).resetShipPartsStateForSaveRestore === 'function') {
    (window as any).resetShipPartsStateForSaveRestore();
  }
  // 2026/12/26修正(周DU): 置き換え前のボス会話(フィールド導入・
  // 戦闘導入・勝利/フィナーレ)と門前警告・門前確認も畳む。会話を
  // 残すと置き換え後に送った時点で終了処理(戦闘開始・宝箱出現・
  // クリア記録の再確定・加入・ゲート遷移)が置き換え後の冒険で
  // 成立していた。戦闘畳み(endBattle の加入確定等)より前に閉じる。
  if (typeof (window as any).resetBossDialogueStateForSaveRestore === 'function') {
    (window as any).resetBossDialogueStateForSaveRestore();
  }
  // 2026/12/26修正(周CX): 置き換え前の戦闘も畳む。適用が戦闘中へ
  // 割り込むと、置き換え前の敵・行動・捕獲保留で置き換え後の冒険へ
  // 報酬・経験値・捕獲が付いていた。
  if (typeof (window as any).resetBattleStateForSaveRestore === 'function') {
    (window as any).resetBattleStateForSaveRestore();
  }
  // 2026/12/26修正(周DF): 置き換え前の協力ロビー/結果・部屋コード対戦の
  // 待機/結果・みんなと対戦の相手発見/VS/結果待ちも畳む。戦闘中は上の
  // 戦闘畳みが片付けるが、戦闘前/結果待ちは battleState が無く素通りし、
  // 置き換え前の準備・相手編成・部屋接続で置き換え後の冒険の戦闘開始・
  // 協力報酬・結果表示が成立していた。戦闘畳みの後に行うこと
  // (対戦のリタイア決着・協力/みんなの戦闘片付けを先に通すため)。
  if (typeof (window as any).resetCoopStateForSaveRestore === 'function') {
    (window as any).resetCoopStateForSaveRestore();
  }
  if (typeof (window as any).resetPvpRoomStateForSaveRestore === 'function') {
    (window as any).resetPvpRoomStateForSaveRestore();
  }
  if (typeof (window as any).resetOnlineArenaStateForSaveRestore === 'function') {
    (window as any).resetOnlineArenaStateForSaveRestore();
  }
  // 2026/12/26修正(周DE): 置き換え前のアリーナ(試合・相手・結果待ち)と
  // 試練EX(祭壇帰還タイマー・帰還保留)も畳む。勝敗確定後の結果画面や
  // 祭壇自動帰還が置き換え後の冒険へ漏れていた。結果控え・節目控えの
  // 行列は既知の判断待ちのため触らない。
  if (typeof (window as any).resetArenaStateForSaveRestore === 'function') {
    (window as any).resetArenaStateForSaveRestore();
  }
  if (typeof (window as any).resetExTrialStateForSaveRestore === 'function') {
    (window as any).resetExTrialStateForSaveRestore();
  }
  // 2026/12/26修正(周CZ): 置き換え前の釣り(島の待ち・アタリ・釣果
  // 演出・レシピ通知、海・迷路の釣り)も畳む。待ちや演出中に島
  // メニューから設定を開いて復元すると、置き換え後の冒険でアタリや
  // 結果表示が成立し、えさ・竿を持っていなくても釣果・レシピ習得が
  // 付いていた。島側を先に畳んで通知行列を捨ててから海・迷路を畳む
  // (海側の中断は通知を出す作りのため、順序を入れ替えないこと)。
  if (typeof (window as any).resetFishingStateForSaveRestore === 'function') {
    (window as any).resetFishingStateForSaveRestore();
  }
  if (typeof (window as any).resetSeaFishingForSaveRestore === 'function') {
    (window as any).resetSeaFishingForSaveRestore();
  }
  if (typeof (window as any).resetMazeFishingForSaveRestore === 'function') {
    (window as any).resetMazeFishingForSaveRestore();
  }
  // 2026/12/26修正(周DA): 置き換え前の宝箱(付与待ち・金箱発表・
  // ショーケース・ポップアップ・喜びモーション)と隠し部屋クイズも
  // 畳む。開封直後に島へ戻って設定を開くと付与タイマーが保留された
  // まま復元に到達でき、置き換え後の冒険へ報酬・開封記録・保存が
  // 成立していた(ミミック出現・逃走コインも同系統)。
  if (typeof (window as any).resetChestStateForSaveRestore === 'function') {
    (window as any).resetChestStateForSaveRestore();
  }
  if (typeof (window as any).resetHiddenRoomStateForSaveRestore === 'function') {
    (window as any).resetHiddenRoomStateForSaveRestore();
  }
  // 2026/12/26修正(周DB): 置き換え前のチュートリアル・実習・案内も
  // 畳む。実習(捕獲/ラッピング/期限探し)・ボックス案内・メニュー解放
  // 案内の待ち・戦闘実習・栄養実習・あそびかた・やること帳(バッジ
  // 含む)・村の魚実習・船の初回案内カーソルが残ると、置き換え後の
  // 冒険へ済みフラグ・本番処理・古い目標/島名表示・案内状態が
  // 漏れていた。実習はあそびかたの手前にあるため先に畳む。
  if (typeof (window as any).resetTutorialGuideStateForSaveRestore === 'function') {
    (window as any).resetTutorialGuideStateForSaveRestore();
  }
  if (typeof (window as any).resetBattleTutorialForSaveRestore === 'function') {
    (window as any).resetBattleTutorialForSaveRestore();
  }
  if (typeof (window as any).resetNutritionTutorialForSaveRestore === 'function') {
    (window as any).resetNutritionTutorialForSaveRestore();
  }
  if (typeof (window as any).resetHelpBookForSaveRestore === 'function') {
    (window as any).resetHelpBookForSaveRestore();
  }
  if (typeof (window as any).resetTodoBookForSaveRestore === 'function') {
    (window as any).resetTodoBookForSaveRestore();
  }
  if (typeof (window as any).resetVillageFishPracticeForSaveRestore === 'function') {
    (window as any).resetVillageFishPracticeForSaveRestore();
  }
  if (typeof (window as any).sailHideFirstDepartGuide === 'function') {
    (window as any).sailHideFirstDepartGuide();
  }
  // 2026/12/26修正(周DH): 置き換え前の迷宮探索(場面オブジェクト・
  // グリッド・探索マス・ミニマップ拡大・現在ステージ・捕獲回数・
  // エンカウント猶予・敵Lvラベル)も畳む。島へ戻ってもメモリに残る
  // ため、畳まないと置き換え後の冒険へ前のステージ番号や捕獲回数0、
  // 凍結したラベルが残り得た。宝箱・隠し部屋・迷路釣りの畳みが
  // 迷宮オブジェクトを参照するため、それらの後で行う。
  if (typeof (window as any).resetMazeExplorationForSaveRestore === 'function') {
    (window as any).resetMazeExplorationForSaveRestore();
  }
  // 2026/12/26修正(周DJ): 置き換え前の図鑑・3Dビューア・新規登録発表・
  // 黄金の図鑑台・記念撮影/エンディング・石像会話も畳む。開いたまま
  // 復元すると置き換え前の実名・姿・達成日・曲・写真が置き換え後の
  // 冒険へ残り、新規登録や撮影の後処理・石像の既読書き込み・
  // endingSeen の書き込みが置き換え後の冒険で成立していた。
  // 戦闘・迷宮の畳みが後処理で発表やエンディングを開き得るため、
  // それらの後で行う。アリーナ展示(表彰台・ランキング)は周DE/DFの
  // 畳みで閉じるためここでは扱わない。
  if (typeof (window as any).resetDexStateForSaveRestore === 'function') {
    (window as any).resetDexStateForSaveRestore();
  }
  if (typeof (window as any).resetDexStandStateForSaveRestore === 'function') {
    (window as any).resetDexStandStateForSaveRestore();
  }
  if (typeof (window as any).resetEndingPhotoStateForSaveRestore === 'function') {
    (window as any).resetEndingPhotoStateForSaveRestore();
  }
  if (typeof (window as any).resetStage17StatueStateForSaveRestore === 'function') {
    (window as any).resetStage17StatueStateForSaveRestore();
  }
  // 2026/12/26修正(周DK): 置き換え前の装備・編成画面、もちもの
  // (道具の対象選択)、ステータス画面(専用装備・プレゼント・
  // レベルアップ連続表示)も畳む。開いたまま復元すると、番号指定の
  // 道具使用や材料消費・勝利リザルト進行が置き換え後の冒険へ
  // 漏れていた。復元時の再描画で外れた探索ロックもここで整える。
  if (typeof (window as any).resetPartyEquipStateForSaveRestore === 'function') {
    (window as any).resetPartyEquipStateForSaveRestore();
  }
  // 2026/12/26修正(周DQ): 置き換え前のステージ選択・試練選択・
  // イベント選択と探索プレビュー(ボスの姿・名前札・敵名)も畳む。
  // 開き直しで描き直される分は隠れていたが、選択・タブ・プレビューの
  // DOM・出発確定印・再撮影タイマーは置き換え後の冒険へ残っていた。
  if (typeof (window as any).resetStageSelectStateForSaveRestore === 'function') {
    (window as any).resetStageSelectStateForSaveRestore();
  }
}
(window as any).resetTransientStateForSaveReplacement = resetTransientStateForSaveReplacement;

// 戻り値: 適用できたら true(呼び出し側が控えの入れ替え等を判断するため。2026/12/19)
function restoreSaveContent(content: string, successMessage: string): boolean {
  content = stripSaveBom(content);
  // 2026/12/17 追加(夜間点検): 例外経路でも置き換え前の状態へ戻せるよう、
  // 退避前の状態を外側に控える(適用成功後は戻さない)。
  let restoreSnapshot: { current: string | null; currentValid: boolean; priorBackup: string | null; priorSavedAt: string | null } | null = null;
  let restoreApplied = false;
  try {
    // 2026/12/04 修正(全面点検): 書き込む前に内容を検証する。以前は無検証で
    // 「現在の本体をバックアップ欄へ退避→渡された内容を本体へ」の順だったため、
    // 渡された内容が壊れていた場合に、良いバックアップまで壊れた本体で
    // 上書きされて復元元が失われていた。壊れている場合は何も書き換えない。
    let parsed: any = null;
    try { parsed = JSON.parse(content); } catch (err) { parsed = null; }
    // 2026/12/10 追加: 未来版セーブは壊れているわけではないので、更新案内を出す
    if (parsed && typeof isFutureSaveVersion === 'function' && isFutureSaveVersion(parsed)) {
      showFutureSaveMessage();
      return false;
    }
    if (!parsed || !isPlausibleSaveFileData(parsed)) {
      showToast('セーブを 戻せませんでした……（データの形が合わないみたい。別のバックアップファイルで試してね）');
      return false;
    }
    const current = localStorage.getItem(SAVE_KEY);
    const priorBackup = localStorage.getItem(`${SAVE_KEY}_backup`);
    const priorSavedAt = localStorage.getItem(`${SAVE_KEY}_savedAt`);
    // 2026/12/14 修正(リリース前点検): 現在の本体が壊れている場合は
    // バックアップ欄へ退避しない(良い控えを壊れた本体で上書きし、
    // 復元直後に冗長性が無くなるため)。本体が正常なときだけ退避する。
    let currentValid = false;
    if (current) {
      try {
        const parsedCurrent = JSON.parse(stripSaveBom(current));
        currentValid = typeof isLoadableSaveData === 'function'
          ? isLoadableSaveData(parsedCurrent) : isValidSaveData(parsedCurrent);
      } catch (err) { currentValid = false; }
    }
    restoreSnapshot = { current, currentValid, priorBackup, priorSavedAt };
    // 2026/12/14 修正(セーブ候補3): 控えと保存時刻の書き込み失敗(容量不足)で
    // 読み込み自体まで止めない。本体の書き込み失敗は従来どおり失敗として扱う
    // (置き換え前の本体が残るため、ここでは控えを消してまで通さない)。
    if (current && currentValid) {
      try { localStorage.setItem(`${SAVE_KEY}_backup`, current); } catch (err) { /* 控えは書けなくても読み込みを優先する */ }
    }
    localStorage.setItem(SAVE_KEY, content);
    try { localStorage.setItem(`${SAVE_KEY}_savedAt`, String(Date.now())); } catch (err) { /* noop */ }
    if (loadGame(true)) {
      // 2026/12/14 追加(ファイル保存・読み込みの最終点検): 読み込んだ内容を
      // そのまま同期へ渡すと、旧版ファイル(v4等)では移行前の内容が送られ、
      // サーバーに版数ダウンとして弾かれて同期が止まり「ゲームを更新して
      // ください」と誤案内になっていた。移行済みの状態で保存し直してから、
      // 保存後の内容を同期へ渡す。控え(_backup)は置き換え前のセーブに戻し、
      // 読み込み直後の安全網として残す。
      const resaved = saveGame(false);
      if (current && currentValid) {
        try { localStorage.setItem(`${SAVE_KEY}_backup`, current); } catch (err) { /* noop */ }
      } else if (priorBackup) {
        // 2026/12/15 修正: 本体が壊れていた場合、保存し直しで良い控えまで
        // 読み込んだ内容に置き換わっていた。置き換え前の控えを残す。
        try { localStorage.setItem(`${SAVE_KEY}_backup`, priorBackup); } catch (err) { /* noop */ }
      }
      // 2026/12/14 修正(セーブ候補7): 保存し直しに失敗した場合、保存済みの
      // 内容は移行前の旧版のままで、それを同期へ渡すと版数ダウンとして弾かれ
      // 「ゲームを更新してください」と誤案内になる。失敗時はメモリ上の
      // 移行済み内容を組み立て直して渡す(次回の保存で本体にも書かれる)。
      let replaced = localStorage.getItem(SAVE_KEY) || content;
      if (!resaved) {
        try { replaced = JSON.stringify(buildSaveData()); } catch (err) { /* 組み立てられなければ保存済み内容のまま */ }
      }
      // 2026/12/10 追加(セーブ上書き経路の横展開点検): 意図的な置き換えで
      // メモリも置き換え済みになったため、取り込みガードの前提(古い状態の
      // 保持)が消える。クラウド側へ伝えてガードを解き、通常の同期(競合時は
      // 409で選択画面)に回す。伝えないとガード検証が「進行が後退した書き戻し」
      // とみなしてサーバーのセーブへ戻し、読み込んだ内容が黙って取り消される。
      try {
        const cs = (window as any).CloudSave;
        if (cs && typeof cs.onLocalSaveReplaced === 'function') cs.onLocalSaveReplaced(replaced);
      } catch (err) { /* noop */ }
      restoreApplied = true;
      // 2026/12/19 追加(セーブ点検): ファイル読み込み等で置き換えた今の続きも
      // 「もうひとつの続き」として残し、設定のセーブから戻せるようにする。通常控え
      // (_backup)は次の保存で上書きされ、戻る入口も無いため。
      if (current && currentValid && !saveDataSubstantivelyEqual(current, content)) {
        try { localStorage.setItem(`${SAVE_KEY}_conflictBackup`, current); } catch (err) { /* noop */ }
      }
      updateSaveMeta();
      // 2026/12/26修正(周DN点検): 設定を開いたまま読み込むと、新しく残した
      // 「もうひとつの続き」の入口が出ない/古い要約のままだった。控えを
      // 書き終えたここで入口も描き直す(競合控え復元では入れ替え側でも
      // 描き直すため二重でも害はない)。
      refreshConflictBackupEntry();
      showToast(successMessage);
      if (typeof renderPartyRoster === 'function') renderPartyRoster();
      if (typeof renderBoxRoster === 'function') renderBoxRoster();
      if (typeof updateCurrencyUI === 'function') updateCurrencyUI();
      // 2026/12/09 追加(全図鑑達成報酬): 復元は島の再入場を伴わないため、
      // 達成済みセーブを復元してもお祝いシーンが次の島入場まで出なかった。
      // ここで一度だけ判定を走らせる(静かなタイミングまで待つ仕組みは向こう側にある)。
      if (typeof window.checkDexCompleteCelebration === 'function') window.checkDexCompleteCelebration();
      // 2026/12/09 追加: 読み込み直後に画面側の出し分けも合わせる。
      // タイトル表示中は「つづきから」の有無、島表示中はステージ一覧の解放状態などを再描画する。
      if (typeof (window as any).refreshTitleSaveButtons === 'function') (window as any).refreshTitleSaveButtons();
      if (typeof (window as any).refreshIslandAfterSaveRestore === 'function') (window as any).refreshIslandAfterSaveRestore();
      // 2026/12/25修正(周AT): 置き換え前の冒険の実習ツアーを残さない。
      // 島にいる場合は新しい続きの状態で張り直し、タイトルでは
      // 「つづきから」で島を開くときに張り直す。
      if (typeof (window as any).resetIslandTutorialTour === 'function') (window as any).resetIslandTutorialTour();
      // 2026/12/26修正(周DC): 畳み処理は共通入口へ集約した
      // (はじめから・つづきからでも同じ畳みを通すため)。
      if (typeof (window as any).resetTransientStateForSaveReplacement === 'function') {
        (window as any).resetTransientStateForSaveReplacement();
      }
      const islandEl = document.getElementById('island-overlay');
      if (islandEl && islandEl.style.display !== 'none'
        && typeof (window as any).maybeResumeIslandTutorialTour === 'function') {
        (window as any).maybeResumeIslandTutorialTour();
      }
      return true;
    } else {
      // 2026/12/14 追加(リリース前点検): 適用に失敗したら、置き換える前の
      // 本体へ戻す(正常だった場合のみ。壊れていた本体は戻さない)。
      // 置き換え前が無かった場合は、読み込めない内容を残さない。
      if (current && currentValid) {
        try {
          localStorage.setItem(SAVE_KEY, current);
          loadGame(true);
        } catch (err) { /* noop */ }
      } else {
        // 2026/12/14 修正(セーブ候補7): 置き換え前の本体が壊れていた場合も、
        // 適用に失敗した内容を本体に残さない。壊れた本体は戻さず空にし、
        // 控え(_backup)からの案内に回せる状態にする(控え自体は触らない)。
        try { localStorage.removeItem(SAVE_KEY); } catch (err) { /* noop */ }
      }
      // 2026/12/16 修正(セーブ・引き継ぎ点検): 失敗時は元の控えと保存時刻も
      // 読み込み前の状態へ戻す(成功前に控えへ現在本体を退避していたため、
      // 戻さないと古い控えが失われ、保存時刻だけ失敗時刻に進んでいた)。
      try {
        if (priorBackup) localStorage.setItem(`${SAVE_KEY}_backup`, priorBackup);
        else localStorage.removeItem(`${SAVE_KEY}_backup`);
      } catch (err) { /* noop */ }
      try {
        if (priorSavedAt) localStorage.setItem(`${SAVE_KEY}_savedAt`, priorSavedAt);
        else localStorage.removeItem(`${SAVE_KEY}_savedAt`);
      } catch (err) { /* noop */ }
      updateSaveMeta();
      if (typeof (window as any).refreshTitleSaveButtons === 'function') (window as any).refreshTitleSaveButtons();
      showToast('セーブを 戻せませんでした……（読み込みで止まったよ。ページを再読み込みしてから試してね）');
      return false;
    }
  } catch (err) {
    console.error('セーブ復元に失敗しました', err);
    // 2026/12/17 修正(夜間点検): 容量不足などの例外経路でも、適用前なら
    // 本体・控え・保存時刻を置き換え前の状態へ戻す(適用失敗時と同じ扱い)。
    if (restoreSnapshot && !restoreApplied) {
      const snap = restoreSnapshot;
      try {
        if (snap.current && snap.currentValid) {
          localStorage.setItem(SAVE_KEY, snap.current);
          loadGame(true);
        } else {
          localStorage.removeItem(SAVE_KEY);
        }
      } catch (rollbackErr) { /* noop */ }
      try {
        if (snap.priorBackup) localStorage.setItem(`${SAVE_KEY}_backup`, snap.priorBackup);
        else localStorage.removeItem(`${SAVE_KEY}_backup`);
      } catch (rollbackErr) { /* noop */ }
      try {
        if (snap.priorSavedAt) localStorage.setItem(`${SAVE_KEY}_savedAt`, snap.priorSavedAt);
        else localStorage.removeItem(`${SAVE_KEY}_savedAt`);
      } catch (rollbackErr) { /* noop */ }
      try { updateSaveMeta(); } catch (rollbackErr) { /* noop */ }
    }
    showToast('セーブを 戻せませんでした……（ページを再読み込みしてから試してね）');
    return false;
  }
}

/**
 * 確認文に出すセーブの要約(保存日時・到達ステージ・証・Lv・コイン・パーティ)。
 * ファイル読み込みと「もうひとつの続きに戻す」で共用する。値は有限・範囲内へ丸める。
 */
function summarizeSaveDataForConfirm(data: any): string {
  const num = (v: unknown, max: number): number | null =>
    (typeof v === 'number' && Number.isFinite(v)) ? Math.max(0, Math.min(max, Math.floor(v))) : null;
  const level = num(data && data.trainer && data.trainer.level, 9999);
  const coins = num(data && data.coins, 999999999);
  const savedAt = isSaneSaveTimestamp(data && data.savedAt) ? new Date(data.savedAt) : null;
  const savedAtText = savedAt
    ? `保存日時 ${savedAt.getFullYear()}/${savedAt.getMonth() + 1}/${savedAt.getDate()} ${String(savedAt.getHours()).padStart(2, '0')}:${String(savedAt.getMinutes()).padStart(2, '0')}`
    : null;
  const maxStage = Array.isArray(data && data.stages)
    ? data.stages.reduce((m: number, st: any) => (st && st.unlocked && typeof st.no === 'number' && Number.isFinite(st.no) ? Math.max(m, Math.min(999, Math.floor(st.no))) : m), 0)
    : 0;
  const proofs = num(data && data.stageProofs, 9999);
  return [
    savedAtText,
    maxStage > 0 ? `ステージ${maxStage}まで` : 'はじめの島',
    proofs !== null ? `証 ${proofs}個` : null,
    level !== null ? `主人公Lv ${level}` : null,
    coins !== null ? `コイン ${coins}` : null,
    Array.isArray(data && data.party) ? `パーティ ${data.party.length}体` : null,
  ].filter(Boolean).join('／');
}

/* ---------------------------------------------------------
   もうひとつの続き(競合で選ばなかった控え)へ戻る入口 (2026/12/19 追加)
   競合の自動解決で選ばなかった続きは _conflictBackup に残るが、戻る入口が
   無かった。設定のセーブタブに、控えがあるときだけ小さく出す。
   戻すときの扱い:
   - 置き換え自体は restoreSaveContent に任せる。保存し直しで保存日時は
     「今」になり、自動保存へも置き換えた内容が渡るため、次回同期で
     前の続きに再び置き換わることはない(日時が新しい側が選ばれる)。
   - 戻す前の続きは控え(_conflictBackup)へ入れ替えて残すので、また戻せる。
     通常の控え(_backup)にも restoreSaveContent が戻す前の続きを残す。
   - 失敗したら控えはそのまま残す(入れ替えは成功したときだけ)。
--------------------------------------------------------- */
// 2026/12/25 修正(周BL点検): 引き継ぎ・前の続き復元・コード発行・保存データ
// 削除の通信中にファイル読み込み/もうひとつの続き復元を実行すると、
// 取り込み待ちガードを解いて復元・引き継ぎの結果を上書きし得た。
// cloud-save.ts の排他判定を見て、処理中は理由を出して止める。
function isSaveOperationBusyInCloud(): boolean {
  try {
    const cs = (window as any).CloudSave;
    return !!(cs && typeof cs.isSaveOperationBusy === 'function' && cs.isSaveOperationBusy());
  } catch (err) { return false; }
}
function guardSaveOperationBusyInCloud(): boolean {
  if (!isSaveOperationBusyInCloud()) return false;
  showToast('セーブの処理中です。終わってから、もう一度試してください');
  return true;
}

let conflictSwapPrevious: string | null = null;

function captureConflictSwapPrevious(): void {
  conflictSwapPrevious = null;
  try {
    const current = localStorage.getItem(SAVE_KEY);
    if (current && isPlausibleSaveFileData(JSON.parse(stripSaveBom(current)))) {
      conflictSwapPrevious = current;
    }
  } catch (err) { conflictSwapPrevious = null; }
}

function swapConflictBackupAfterRestore(): void {
  try {
    if (conflictSwapPrevious) localStorage.setItem(`${SAVE_KEY}_conflictBackup`, conflictSwapPrevious);
    else localStorage.removeItem(`${SAVE_KEY}_conflictBackup`);
  } catch (err) { /* 控えの入れ替えに失敗しても、戻した続き自体は使える */ }
  conflictSwapPrevious = null;
  refreshConflictBackupEntry();
}

/** 控えの状態: 戻せる / 未来版で今は戻せない / 無い(今の続きと同じ・読めない含む) */
function readConflictBackupState(): { kind: 'ready' | 'future' | 'none'; raw?: string; data?: any } {
  let raw: string | null = null;
  try { raw = localStorage.getItem(`${SAVE_KEY}_conflictBackup`); } catch (err) { return { kind: 'none' }; }
  if (!raw) return { kind: 'none' };
  let data: any = null;
  try { data = JSON.parse(stripSaveBom(raw)); } catch (err) { return { kind: 'none' }; }
  if (data && typeof isFutureSaveVersion === 'function' && isFutureSaveVersion(data)) return { kind: 'future' };
  if (!isPlausibleSaveFileData(data)) return { kind: 'none' };
  // 今の続きと実質同じなら戻す意味が無いので出さない(保存時刻だけの差も含む)
  let current: string | null = null;
  try { current = localStorage.getItem(SAVE_KEY); } catch (err) { current = null; }
  if (current && (current === raw
    || (typeof saveDataSubstantivelyEqual === 'function' && saveDataSubstantivelyEqual(current, raw)))) {
    return { kind: 'none' };
  }
  return { kind: 'ready', raw, data };
}

function refreshConflictBackupEntry(): void {
  try {
    const entry = document.getElementById('conflict-backup-entry');
    if (!entry) return;
    const summaryEl = document.getElementById('conflict-backup-summary');
    const btn = document.getElementById('btn-restore-conflict-backup') as HTMLButtonElement | null;
    const state = readConflictBackupState();
    if (state.kind === 'none') {
      entry.style.display = 'none';
      return;
    }
    entry.style.display = '';
    if (state.kind === 'future') {
      if (summaryEl) summaryEl.textContent = 'もうひとつの続きが残っています。新しいバージョンのセーブのため、ゲームを更新すると戻せます。';
      if (btn) btn.style.display = 'none';
      return;
    }
    if (summaryEl) {
      // 2026/12/20: 要約を短くし、低い横画面でもスクロールなしに収める
      // (詳しい説明と両方の続きは確認ダイアログで出す)
      summaryEl.textContent = `もうひとつの続き: ${summarizeSaveDataForConfirm(state.data)}`;
    }
    if (btn) btn.style.display = '';
  } catch (err) { /* 表示だけなので無視する */ }
}
(window as any).refreshConflictBackupEntry = refreshConflictBackupEntry;

function restoreConflictBackupWithConfirm(): void {
  if (guardSaveOperationBusyInCloud()) return;
  const state = readConflictBackupState();
  if (state.kind !== 'ready' || !state.raw) {
    refreshConflictBackupEntry();
    showToast(state.kind === 'future'
      ? '新しいバージョンのセーブです。ゲームを更新してください'
      : '戻せる控えの続きがありません');
    return;
  }
  let currentSummary = '（今の続きは読めません）';
  try {
    const current = localStorage.getItem(SAVE_KEY);
    if (current) {
      const parsed = JSON.parse(stripSaveBom(current));
      if (isPlausibleSaveFileData(parsed)) currentSummary = summarizeSaveDataForConfirm(parsed);
    }
  } catch (err) { /* 要約が出せなくても確認自体は出す */ }
  const run = () => {
    if (guardSaveOperationBusyInCloud()) return;
    // 押した時点の控えをもう一度確かめる(確認中に別のタブ等で変わっていたら止める)
    const latest = readConflictBackupState();
    if (latest.kind !== 'ready' || latest.raw !== state.raw) {
      refreshConflictBackupEntry();
      showToast('控えの続きが変わったため、戻すのをやめました。もう一度確認してね');
      return;
    }
    captureConflictSwapPrevious();
    const ok = restoreSaveContent(state.raw as string, 'もうひとつの続きに戻しました！');
    if (ok) {
      swapConflictBackupAfterRestore();
      // 2026/12/19 追加(セーブ点検): 時計ずれ・オフラインでも次の競合判定で
      // 再び置き換えられないよう、保存の確定を自動保存側へ伝える。
      try {
        const cs = (window as any).CloudSave;
        if (cs && typeof cs.onConflictBackupRestored === 'function') cs.onConflictBackupRestored();
      } catch (err) { /* noop */ }
    }
    else refreshConflictBackupEntry();
  };
  if (typeof openConfirmDialog === 'function') {
    const opened = openConfirmDialog({
      id: 'restore-conflict-backup',
      message: `もうひとつの続きに戻しますか？\n戻す続き: ${summarizeSaveDataForConfirm(state.data)}\n今の続き: ${currentSummary}\n今の続きは控えに残るので、あとからまた戻せます。`,
      yesLabel: '戻す',
      noLabel: 'やめる',
      initialFocus: 'no',
      keyboardFollowsFocus: true, // 取り返しのつかない確認は「やめる」側を初期選択にする
      onYes: () => {
        // 2026/12/20 修正(セーブ点検): 後読みスクリプト完了前だと仲間復元で
        // 例外になるため、「つづきから」と同じ関所を通す
        runAfterFullGameScripts(() => {
          if (typeof (window as any).withLoadingOverlay === 'function') void (window as any).withLoadingOverlay('読み込み中……', run);
          else run();
        });
      },
    });
    if (!opened) showToast('少し待ってから、もう一度押してね');
  } else {
    runAfterFullGameScripts(run);
  }
}

document.getElementById('btn-restore-conflict-backup')?.addEventListener('click', () => {
  restoreConflictBackupWithConfirm();
});
refreshConflictBackupEntry();

// 2026/12/09 変更: 島メニューの「直前に戻す」入口は廃止した(ユーザー決定)。
// 直前セーブの控え(_backup スロット)自体は内部の安全策として残し、
// セーブが読めないときのバックアップ復旧案内(tryRestoreSaveBackup)で使う。

function updateSaveMeta(): void {
  // 2026/12/16 修正: 表示だけの関数がストレージ例外で投げると、配線や
  // 保存・削除の後段まで止まるため、ここで受け止める。
  try {
  const el = document.getElementById('save-meta');
  if (!el) return;
  const savedAt = Number(localStorage.getItem(`${SAVE_KEY}_savedAt`) || 0);
  if (!isSaneSaveTimestamp(savedAt)) { el.textContent = ''; return; }
  const d = new Date(savedAt);
  const now = new Date();
  const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  const time = d.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
  el.textContent = sameDay ? `最終セーブ ${time}` : `最終セーブ ${d.getMonth() + 1}/${d.getDate()} ${time}`;
  } catch (err) { /* 表示だけなので無視する */ }
}

/* ---------------------------------------------------------
   セーブデータのエクスポート / インポート (ファイル入出力)
--------------------------------------------------------- */
function exportSaveToFile(): void {
  try {
    // 2026/12/14 修正(ファイル保存・読み込みの最終点検): セーブを読み込んで
    // いない状態(タイトル画面)で保存し直すと、セーブが無いときに初期状態の
    // セーブが作られて「つづきから」が出てしまっていた。読み込み済みのとき
    // だけ最新状態を保存し、未読み込みなら既存セーブをそのまま書き出す。
    // 最新状態の保存に失敗した場合は、保存済みの内容を書き出すことを
    // 正直に伝える(古い内容を最新と誤認させない)。
    const stateLoaded = (window as any).__kuutabiSaveStateLoaded === true;
    const savedLatest = stateLoaded ? saveGame(false) : true; // 最新の状態をセーブ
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
    // 即時revokeだと一部ブラウザでダウンロードが取り消されるため少し遅らせる
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast(savedLatest
      ? 'セーブファイルを書き出しました！'
      : '最新の状態を保存できなかったため、保存済みの内容を書き出しました');
  } catch (err) {
    console.error('エクスポートに失敗しました', err);
    showToast('ファイルの書き出しに しっぱいしました');
  }
}

function importSaveFromFile(file: File): void {
  if (guardSaveOperationBusyInCloud()) return;
  // 2026/12/14 追加(ファイル保存・読み込みの最終点検): セーブファイルは
  // 大きくても数MB程度。桁違いに大きいファイルは読み込む前に弾き、
  // 画面が固まったりメモリを使い切ったりしないようにする。
  const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024;
  if (file && typeof file.size === 'number' && file.size > MAX_IMPORT_FILE_BYTES) {
    showToast('ファイルが大きすぎます。セーブファイルか確認してください');
    return;
  }
  // 2026/12/09 追加: ファイル選択直後から読み込み中を表示する(確認ダイアログの前で一旦消す)
  if (typeof (window as any).showLoadingOverlay === 'function') (window as any).showLoadingOverlay('読み込み中……');
  const reader = new FileReader();
  // 2026/12/14 追加: 読めないファイルでは onload が来ないため、失敗時も
  // 読み込み中表示を必ず消す(残ると操作を受け付けなくなる)。
  reader.onerror = () => {
    if (typeof (window as any).hideLoadingOverlay === 'function') (window as any).hideLoadingOverlay();
    showToast('ファイルの読み込みに しっぱいしました');
  };
  reader.onabort = reader.onerror;
  reader.onload = (e) => {
    try {
      const content = stripSaveBom(e.target?.result);
      if (!content) {
        showToast('ファイルの読み込みに しっぱいしました');
        return;
      }
      const data = JSON.parse(content);
      // 2026/12/10 追加: 未来版セーブは形式エラーではなく更新案内を出す
      if (typeof isFutureSaveVersion === 'function' && isFutureSaveVersion(data)) {
        showFutureSaveMessage();
        return;
      }
      // 基本的な構造チェック (2026/12/03 修正(バグ修正の弾・S2): isValidSaveData で強くする。
      // 旧チェックは「trainer・party・coins・version のどれか1つ」だけで、型の違うデータも通っていた)
      // 2026/12/14 修正: セーブでないJSON({version:7}等)でも確認画面まで進んで
      // 今のセーブが初期状態に置き換わっていたため、主人公・パーティ・コインが
      // そろっているものだけを受け付ける(isPlausibleSaveFileData)。
      if (!isPlausibleSaveFileData(data)) {
        showToast('セーブデータの形式が正しくありません');
        return;
      }
      if (typeof (window as any).hideLoadingOverlay === 'function') (window as any).hideLoadingOverlay();
      if (guardSaveOperationBusyInCloud()) return;

      // 2026/12/14 追加(リリース前点検): 読み込む内容の進行度を確認文に出し、
      // 古いファイルや別人のファイルを誤って読み込む事故を減らす。
      // 2026/12/19: 要約は summarizeSaveDataForConfirm へ共通化(控え入口と共用)
      const importSummary = summarizeSaveDataForConfirm(data);
      // 2026/12/20 追加(セーブ点検): 今の続きを控えに残すとき、前に残した
      // 「もうひとつの続き」は置き換わる。無警告で消えないよう確認文で知らせる
      // (今の続きが読めない場合は控えを置き換えないため知らせない)。
      let conflictBackupNote = '';
      try {
        const currentRaw = localStorage.getItem(SAVE_KEY);
        const currentLoadable = !!currentRaw && typeof isLoadableSaveData === 'function'
          && isLoadableSaveData(JSON.parse(stripSaveBom(currentRaw)));
        if (currentLoadable && readConflictBackupState().kind === 'ready') {
          conflictBackupNote = '\n今残っている「もうひとつの続き」は、今の続きに置き換わります。';
        }
      } catch (err) { conflictBackupNote = ''; }
      const opened = openConfirmDialog({
        id: 'restore-import',
        message: `選択したセーブデータを読み込みますか？\n読み込む内容: ${importSummary}\n現在の進行状況は置き換えられます。今の続きは「もうひとつの続き」として残り、設定の「セーブ」から戻せます。${conflictBackupNote}`,
        yesLabel: '読み込む',
        noLabel: 'やめる',
        initialFocus: 'no',
        keyboardFollowsFocus: true, // 2026/12/10 誤タップ点検: 取り返しのつかない確認は「やめる」側を初期選択にし、決定キーもフォーカス側を実行する
        onYes: () => {
          if (guardSaveOperationBusyInCloud()) return;
          const run = () => restoreSaveContent(content, 'ファイルから読み込みました！');
          // 2026/12/20 修正(セーブ点検): 後読みスクリプト完了前だと仲間復元で
          // 例外になるため、「つづきから」と同じ関所を通す
          runAfterFullGameScripts(() => {
            if (typeof (window as any).withLoadingOverlay === 'function') void (window as any).withLoadingOverlay('読み込み中……', run);
            else run();
          });
        },
      });
      if (!opened) showToast('少し待ってから、もう一度ファイルを選んでね');
    } catch (err) {
      console.error('インポートエラー', err);
      showToast('有効なJSONセーブデータではありません');
    } finally {
      if (typeof (window as any).hideLoadingOverlay === 'function') (window as any).hideLoadingOverlay();
    }
  };
  try {
    reader.readAsText(file);
  } catch (err) {
    // 読めないものが渡された場合はここで例外になる。表示を消して知らせる。
    console.error('インポートエラー', err);
    if (typeof (window as any).hideLoadingOverlay === 'function') (window as any).hideLoadingOverlay();
    showToast('ファイルの読み込みに しっぱいしました');
  }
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

/* ---------------------------------------------------------
   複数タブ対策の基準初期化と通知 (2026/12/14 追加)
   起動時点のセーブを「このタブが知っているセーブ」の基準にする。
   以後、別タブがセーブを更新/削除したら saveGame の判定で上書きを止める。
   storage イベントは「遊んでいる最中のタブ」へ早めに知らせるためだけに使い、
   止める判定自体は saveGame 側(イベントを取りこぼしても効く)。
   タイトルで未読み込みのタブには知らせない(「つづきから」で新しい方を読むため)。
--------------------------------------------------------- */
if ((window as any).__kuutabiLastKnownSaveData === undefined) {
  try { (window as any).__kuutabiLastKnownSaveData = localStorage.getItem(SAVE_KEY); }
  catch (err) { (window as any).__kuutabiLastKnownSaveData = null; }
}
window.addEventListener('storage', (event: StorageEvent) => {
  if (!event || event.key !== SAVE_KEY) return;
  if ((window as any).__kuutabiSaveStateLoaded !== true) return;
  if ((window as any).__kuutabiSuppressSaveUntilNewGameStarts) return;
  const lastKnown = (window as any).__kuutabiLastKnownSaveData;
  if (lastKnown === undefined || event.newValue === lastKnown) return;
  if (typeof saveDataSubstantivelyEqual === 'function'
    && saveDataSubstantivelyEqual(event.newValue, lastKnown)) return;
  if (!(window as any).__kuutabiMultiTabSaveWarned && typeof showToast === 'function') {
    (window as any).__kuutabiMultiTabSaveWarned = true;
    showToast('別のタブでセーブが更新されたため、このタブでは保存を止めたよ。ページを再読み込みしてね');
  }
});
// 2026/12/14 追加(セーブ候補4): スマホではタブ破棄時に beforeunload が
// 来ないことがあるため、pagehide と「画面が隠れたとき」でも同じ保存を走らせる。
// 保存の可否判定は saveGame 側の既存ガード(未読み込み・取り込み中など)に
// 一本化してあるので、ここでは呼ぶだけにする(複数タブ対策も saveGame 側で効く)。
window.addEventListener('pagehide', () => {
  saveGame(false);
});
if (typeof document.addEventListener === 'function') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveGame(false);
  });
}
