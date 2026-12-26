
/* ---------------------------------------------------------
   釣り場 (2026/08/02 追加、2026/08/03 復元。15シート/6シート ステージ6関連の先行実装)
   釣った魚はタケオに渡すと好感度が貯まり、しきい値でタケオが恒久的な仲間になる。
   魚は捕獲した仲間モンスターとは別物として扱う(FRESHNESS_TABLE対象外)ため、
   「焼けば安全」のような食中毒システムの回避ルートにはならない。
   2026/10/13 変更: 魚も傷むようにした。釣った瞬間から1匹ずつ時間がたち(fishStock)、
   「もうすぐ期限」(安全。早めに食べてね、の警告)・消費期限切れ(傷んでいる。安全でない)になる。
   魚は傷みやすい食べ物なので、期限の種類は「消費期限型」。冷蔵庫に入れると傷みは
   FRIDGE_DECAY_MULT倍のゆっくりになる(止まりはしない)。傷んだ魚を食べると、仲間を食べた時と
   同じ遅延型の食中毒になる(stomach.tsのrollFoodPoisonByStatus)。魚は現実でも食中毒の定番。
--------------------------------------------------------- */
let fishCount     = 0;
let fishFoodCount = 0;
let takeoAffinity = 0;
let takeoRecruited = false;
// 2026/10/13 追加: 魚の種別在庫。{ アジ: 2, マグロ: 1, ... } 形式で保持する。
// fishFoodCount は後方互換のために残し、常にこの合計値に揃える。
// 2026/10/13 変更: 本当の持ち物は fishStock(1匹ずつの経過時間つき)になった。
// fishInventory / fishFoodCount は fishStock から作る「数だけの写し」なので、直接いじらず、
// fishStock を変えたあとに syncFishCounts() を呼んで揃えること。
let fishInventory: Record<string, number> = {};

/** 釣った魚1匹。ageMs=釣ってからの傷みの進み(常温の1ミリ秒=1、冷蔵庫の中は0.1)、cold=冷蔵庫に入れたか。
 *  pinnedFresh(任意項目, 2026/12/04 追加・段階1案1)= 村のチュートリアル用に「食べるまで新鮮に固定」した魚。
 *  付いている間は傷みが進まず鮮度は常に新鮮で、食べると在庫ごと消えるので固定も外れる。旧セーブには無い。 */
interface FishItem { name: string; ageMs: number; cold: boolean; pinnedFresh?: boolean; }
let fishStock: FishItem[] = [];
// 傷みを最後に進めた時刻。tickFish()が呼ばれるたびに現在時刻へ更新する
let fishLastTickAt: number = Date.now();
window.fishCount = fishCount; // (デバッグ確認用。実体はlet変数を直接参照する)
window.fishFoodCount = fishFoodCount;
window.fishInventory = fishInventory;

function updateFishUI(): void {
  const food = Math.max(0, Number(typeof fishFoodCount !== 'undefined' ? fishFoodCount : 0));
  const total = Math.max(0, Number(typeof fishCount !== 'undefined' ? fishCount : 0));
  ['fish-food-count', 'fish-food-count-inventory'].forEach(id => {
    const el = document.getElementById(id)!;
    if (el) el.textContent = String(food);
  });
  // 2026/12/17 変更: 釣りゲージには必要な「えさの残り」だけを短く出す。
  const ringStatusEl = document.getElementById('fishing-ring-status')!;
  if (ringStatusEl) ringStatusEl.textContent = `えさ ${Math.max(0, Number(baitCount || 0))}こ${(typeof consumables !== 'undefined' && consumables.premiumBait > 0) ? `・とくせい ${consumables.premiumBait}こ` : ''}`;
  const totalEl = document.getElementById('fish-catch-total')!;
  if (totalEl) totalEl.textContent = String(total);
}
window.updateFishUI = updateFishUI;

/**
 * 2026/10/13 追加: fishStock から fishInventory(種別の数)と fishFoodCount(合計)を作り直し、
 * window にも反映する。在庫(fishStock)を変えた後は必ずこれを呼ぶ。
 */
function syncFishCounts(): void {
  const counts: Record<string, number> = {};
  for (const f of fishStock) counts[f.name] = (counts[f.name] ?? 0) + 1;
  fishInventory = counts;
  fishFoodCount = fishStock.length;
  window.fishFoodCount = fishFoodCount;
  window.fishInventory = fishInventory;
}
window.syncFishCounts = syncFishCounts;

/* ---------------------------------------------------------
   魚の鮮度 (2026/10/13 追加)
   「新鮮 → もうすぐ期限(EXPIRED。まだ安全) → 消費期限切れ(SPOILED。傷んでいる)」の3段階。
   (仲間モンスターの内部名と揃えてあるだけで、魚の途中の段階は「賞味期限切れ」ではなく「もうすぐ期限」)
   時間は現実の壁時計どおりに進む。冷蔵庫に入れた魚だけ FRIDGE_DECAY_MULT 倍でゆっくりになる。
   ※ 呼ばれるたびに「前回からの経過」を足すだけなので、表示や食べる直前に tickFish() を
     呼べば常に最新になる(定期実行は要らない)。
--------------------------------------------------------- */

/** 前回からの経過ぶん、全部の魚を傷ませる。冷蔵庫の魚は FRIDGE_DECAY_MULT 倍 */
function tickFish(): void {
  const now = Date.now();
  const elapsed = Math.max(0, now - fishLastTickAt);
  fishLastTickAt = now;
  if (elapsed <= 0 || fishStock.length === 0) return;
  const coldMult = (typeof FRIDGE_DECAY_MULT === 'number') ? FRIDGE_DECAY_MULT : 0;
  for (const f of fishStock) {
    if (f.pinnedFresh) continue; // 新鮮固定の魚は傷みを進めない
    f.ageMs += elapsed * (f.cold ? coldMult : 1);
  }
}
window.tickFish = tickFish;

/** この魚の鮮度。種が不明(想定外の名前)なら傷まない扱いで FRESH を返す */
function getFishFreshnessStatus(item: FishItem): FreshnessStatus {
  if (item.pinnedFresh) return FRESHNESS_STATUS.FRESH; // 新鮮固定の魚は常に新鮮
  const sp = FISH_SPECIES.find(s => s.name === item.name);
  if (!sp) return FRESHNESS_STATUS.FRESH;
  if (item.ageMs >= sp.useByMs)      return FRESHNESS_STATUS.SPOILED;
  if (item.ageMs >= sp.bestBeforeMs) return FRESHNESS_STATUS.EXPIRED;
  return FRESHNESS_STATUS.FRESH;
}
window.getFishFreshnessStatus = getFishFreshnessStatus;

/** 鮮度ごとの匹数と、冷蔵庫の外にいる魚の数 */
function getFishFreshnessSummary(): { fresh: number; expired: number; spoiled: number; warm: number; cold: number } {
  tickFish();
  const r = { fresh: 0, expired: 0, spoiled: 0, warm: 0, cold: 0 };
  for (const f of fishStock) {
    const st = getFishFreshnessStatus(f);
    if (st === FRESHNESS_STATUS.SPOILED) r.spoiled++;
    else if (st === FRESHNESS_STATUS.EXPIRED) r.expired++;
    else r.fresh++;
    if (f.cold) r.cold++; else r.warm++;
  }
  return r;
}
window.getFishFreshnessSummary = getFishFreshnessSummary;

/** 魚種カード用。指定した魚だけの鮮度内訳を返す。 */
function getFishFreshnessSummaryForSpecies(name: string): { fresh: number; expired: number; spoiled: number; warm: number; cold: number } {
  tickFish();
  const r = { fresh: 0, expired: 0, spoiled: 0, warm: 0, cold: 0 };
  for (const f of fishStock) {
    if (f.name !== name) continue;
    const st = getFishFreshnessStatus(f);
    if (st === FRESHNESS_STATUS.SPOILED) r.spoiled++;
    else if (st === FRESHNESS_STATUS.EXPIRED) r.expired++;
    else r.fresh++;
    if (f.cold) r.cold++; else r.warm++;
  }
  return r;
}
window.getFishFreshnessSummaryForSpecies = getFishFreshnessSummaryForSpecies;

/**
 * 傷んでいない魚のうち、消費期限がいちばん近い魚と、その期限までの「現実の時間」(ミリ秒)を返す。
 * 冷蔵庫に入れた魚は進みが FRIDGE_DECAY_MULT 倍(遅い)なので、そのぶん長く出る(=冷蔵庫の効果が数字で見える)。
 * 魚は傷みやすい消費期限型なので、見せる期限は「消費期限(useByMs)」。傷んでいる魚しかいなければ null。
 */
function getNearestFishDeadline(): { name: string; remainingMs: number; cold: boolean } | null {
  tickFish();
  const coldMult = (typeof FRIDGE_DECAY_MULT === 'number') ? FRIDGE_DECAY_MULT : 0;
  let best: { name: string; remainingMs: number; cold: boolean } | null = null;
  for (const f of fishStock) {
    if (getFishFreshnessStatus(f) === FRESHNESS_STATUS.SPOILED) continue;
    const sp = FISH_SPECIES.find(s => s.name === f.name);
    if (!sp) continue;
    const rate = f.cold ? coldMult : 1;
    const remain = Math.max(0, sp.useByMs - f.ageMs);
    const real = rate > 0 ? remain / rate : remain;
    if (!best || real < best.remainingMs) best = { name: f.name, remainingMs: real, cold: !!f.cold };
  }
  return best;
}
window.getNearestFishDeadline = getNearestFishDeadline;

/** 食べても安全な魚(傷んでいない魚)の数。HP回復・栄養補給として食べられる魚の判定に使う */
function getEdibleFishCount(): number {
  const s = getFishFreshnessSummary();
  return s.fresh + s.expired;
}
window.getEdibleFishCount = getEdibleFishCount;

/** 魚を1匹ずつ冷蔵庫に入れる。入れた瞬間までのぶんを確定させてから切り替える。戻り値=入れた匹数 */
function putFishInFridge(): number {
  tickFish();
  let n = 0;
  for (const f of fishStock) { if (!f.cold) { f.cold = true; n++; } }
  return n;
}
window.putFishInFridge = putFishInFridge;

/** 傷んでいる魚(消費期限切れ)をぜんぶ捨てる。戻り値=捨てた匹数 */
function discardSpoiledFish(): number {
  tickFish();
  const before = fishStock.length;
  fishStock = fishStock.filter(f => getFishFreshnessStatus(f) !== FRESHNESS_STATUS.SPOILED);
  syncFishCounts();
  return before - fishStock.length;
}
window.discardSpoiledFish = discardSpoiledFish;

/**
 * 2026/10/13 追加: 在庫から魚を1匹取り出す。取り出した魚の種エントリ(+鮮度)を返す(在庫なしの場合は null)。
 * mode:
 *   'eat'  … kind(FRESH/EXPIRED/SPOILED)の魚から選ぶ。kind省略時は「いちばん新しい鮮度の魚」。
 *   'gift' … タケオ用。傷んでいない魚だけが対象で、古いほう(賞味期限切れ)から先に渡す。
 * 同じ鮮度の中では、普通の魚(weightが大きい)から先に使い、レア魚(ブリ・マグロ)は後回し。
 * 同じ種なら、傷みが進んでいる(古い)ほうから先に使う。
 */
function consumeOneFish(mode: 'eat' | 'gift' = 'eat', kind?: FreshnessStatus, speciesName?: string): (typeof FISH_SPECIES[number] & { status: FreshnessStatus }) | null {
  tickFish();
  if (fishStock.length === 0) return null;
  const order: FreshnessStatus[] =
    mode === 'gift' ? [FRESHNESS_STATUS.EXPIRED, FRESHNESS_STATUS.FRESH]
    : kind          ? [kind]
    :                 [FRESHNESS_STATUS.FRESH, FRESHNESS_STATUS.EXPIRED, FRESHNESS_STATUS.SPOILED];
  // 2026/12/04 追加(段階1・案1): 新鮮固定の魚は「食べる」とき最優先で取り出す。
  // チュートリアルの実習で確実にその魚を食べさせるため(食べれば固定も一緒に外れる)。
  if (mode === 'eat' && order.includes(FRESHNESS_STATUS.FRESH)) {
    const pinnedIdx = fishStock.findIndex(f => f.pinnedFresh && (!speciesName || f.name === speciesName));
    if (pinnedIdx >= 0) {
      const [pinned] = fishStock.splice(pinnedIdx, 1);
      syncFishCounts();
      const sp = FISH_SPECIES.find(s => s.name === pinned!.name);
      if (sp) return { ...sp, status: FRESHNESS_STATUS.FRESH };
    }
  }
  for (const status of order) {
    for (const sp of FISH_SPECIES) { // FISH_SPECIES の順(weight降順)
      let pick = -1;
      fishStock.forEach((f, i) => {
        if (speciesName && f.name !== speciesName) return;
        if (f.name !== sp.name || getFishFreshnessStatus(f) !== status) return;
        if (pick < 0 || f.ageMs > fishStock[pick]!.ageMs) pick = i;
      });
      if (pick >= 0) {
        fishStock.splice(pick, 1);
        syncFishCounts();
        return { ...sp, status };
      }
    }
  }
  return null;
}
window.consumeOneFish = consumeOneFish;

/**
 * 2026/12/04 追加(段階1・案1): 「食べるまで新鮮に固定」した魚を1匹渡す。
 * 村のおばあさんの家の宝箱チュートリアル専用。固定は FishItem の任意項目
 * pinnedFresh で表し、セーブにも任意項目として残る。食べると在庫から消えるので、
 * 固定も自然に外れる(consumeOneFish が最優先で取り出す)。
 */
function grantPinnedFreshFish(name: string): void {
  fishStock.push({ name, ageMs: 0, cold: false, pinnedFresh: true });
  // 2026/12/11 追加(獲得台帳): 入場中の獲得として記録する
  if (typeof window !== 'undefined' && typeof (window as any).recordStageRunItem === 'function') (window as any).recordStageRunItem(`fish:${name}`, name, 1, '🐟');
  syncFishCounts();
  if (typeof updateFishUI === 'function') updateFishUI();
}
window.grantPinnedFreshFish = grantPinnedFreshFish;

/** 新鮮固定の魚が在庫にあるか(魚種を指定すればその魚だけを見る) */
function hasPinnedFreshFish(name?: string): boolean {
  return fishStock.some(f => f.pinnedFresh && (!name || f.name === name));
}
window.hasPinnedFreshFish = hasPinnedFreshFish;


/**
 * つりざお(3段階)とえさ (2026/08/04 追加)。
 * 2026/12/09 変更(ユーザー決定): 1段階目のつりざおは店で売らず、タケオが
 * チュートリアルのつり場案内でプレゼントする(釣り関門で必須のため)。
 * 2・3段階目は桜餅のお店で、料金とステージクリア条件つきで買える。
 * えさは1回のキャストにつき1個消費する消費アイテム。
 */
let fishingRodTier = 0; // 0=未所持, 1〜3=所持している最高段階のつりざお
let baitCount       = 0;
window.fishingRodTier = fishingRodTier;
window.baitCount      = baitCount;

/**
 * つりざおの段階ごとの性能 (2026/08/05 修正: 円形タイミングゲージ方式に合わせて変更)。
 * 上位ロッドほど、ゲージの針がゆっくり回り(ringSpinMs↑)、成功ゾーンが広くなる(zoneSizeDeg↑)ため、
 * 「あわせ」が簡単になる。hitDurationMsはringSpinMsの約1.3倍(針が1周と少し回るぶんの猶予)。
 */
const FISHING_ROD_TIERS = [
  null, // index0は「未所持」用のダミー
  // 2026/12/09 変更(ユーザー決定): 段階アップに料金とステージ制限を付けた。
  // 旧価格20/60/150コインは序盤の収入でも即買い切れて、竿の性能が進行と無関係に
  // 最大化していた。600はステージ9時点の「1ステージ分の稼ぎで買える大きな買い物」、
  // 2500は終盤の貯蓄目標として、非常食300コインや節目報酬(3000〜12000)の経済感と釣り合う水準。
  // 1段階目はタケオのプレゼント専用(price 0・店では売らない)。
  { name: 'つりざお 1段階目（はじめて）',    price: 0,    unlockStage: 0,  bundledBait: 5, waitMin: 1200, waitMax: 3000, ringSpinMs: 1300, hitDurationMs: 1700, zoneSizeDeg: 70,
    rareWeightMult: 1,   sizeBonusCm: 0, doubleCatchRate: 0,    splashPower: 1.6, rodColor: 0xc49a4a, reelColor: 0xaaaaaa, lineColor: 0xffffff },
  { name: 'つりざお 2段階目（上級）', price: 600,  unlockStage: 9,  bundledBait: 5, waitMin: 900,  waitMax: 2000, ringSpinMs: 1600, hitDurationMs: 2100, zoneSizeDeg: 85,
    rareWeightMult: 1.5, sizeBonusCm: 4, doubleCatchRate: 0,    splashPower: 2.2, rodColor: 0x3a7bd5, reelColor: 0xdfe6ee, lineColor: 0xffffff },
  { name: 'つりざお 3段階目（伝説）',    price: 2500, unlockStage: 14, bundledBait: 8, waitMin: 600,  waitMax: 1400, ringSpinMs: 1900, hitDurationMs: 2500, zoneSizeDeg: 100,
    rareWeightMult: 2.5, sizeBonusCm: 6, doubleCatchRate: 0.10, splashPower: 2.6, rodColor: 0xf2c230, reelColor: 0xf7d774, lineColor: 0xffe98a },
];

/**
 * つりざおの効果を短く説明する文 (2026/12/17 変更: 数値の羅列は出さない)。
 * 店の購入欄だけで使う。釣り画面・開始前には段階や倍率などのテキストを出さない。
 */
function getFishingRodEffectText(tier: number): string {
  if (tier === 1) return '魚を釣れるようになる';
  if (tier === 2) return '釣りやすくなり、レアな魚や大きな魚に出会いやすくなる';
  if (tier === 3) return 'とても釣りやすく、ときどき2匹釣れる';
  return '';
}
window.getFishingRodEffectText = getFishingRodEffectText;

/** 竿の段階に応じた水しぶきの大きさ (2026/12/09 追加)。船上釣りからも使う */
function getFishingRodSplashPower(tier: number): number {
  const rod = FISHING_ROD_TIERS[tier];
  return rod ? rod.splashPower : 1.6;
}
window.getFishingRodSplashPower = getFishingRodSplashPower;

/**
 * レア魚の倍率の上限 (2026/12/09 追加)。
 * 竿(最大2.5倍)×とくせいえさ(1.8倍)×天気(雨・夜で最大4倍)を全部掛けると18倍になり、
 * 桟橋で約58%・海上で約73%がレア魚になって「レア」が崩れるため、合計6倍で頭打ちにする。
 * 6倍なら桟橋約32%・海上約47%で、レアは少数派のまま。竿+えさだけ(4.5倍)には影響しない。
 */
const FISHING_RARE_MULT_CAP = 6;

/**
 * レア魚(ブリ・マグロ)の合成倍率 (2026/12/09 追加)。
 * 天気(雨・夜) × 竿の段階 × えさ(とくせいえさ) を掛け算し、上限で頭打ちにする。
 * えさ側は consumePremiumBaitRareMult()(店の品揃えパワーアップ側、読んで消す)を呼ぶ。
 * 抽選は1投につき1回だけ走るため、とくせいえさの倍率は最初の1匹に効く
 * (連釣の2匹目は通常抽選で、えさ倍率は付かない。えさ消費1回分と対応)。
 */
function getCombinedFishingRareMult(rodTier: number): number {
  const weatherMult = (typeof window !== 'undefined' && typeof window.getFishingRareWeightMult === 'function') ? window.getFishingRareWeightMult() : 1;
  const rod = FISHING_ROD_TIERS[rodTier];
  const rodMult = rod ? rod.rareWeightMult : 1;
  const baitMult = (typeof consumePremiumBaitRareMult === 'function') ? consumePremiumBaitRareMult() : 1;
  return Math.min(weatherMult * rodMult * baitMult, FISHING_RARE_MULT_CAP);
}
window.getCombinedFishingRareMult = getCombinedFishingRareMult;

/**
 * レア魚の実効確率 (2026/12/09 追加)。ブリ+マグロの出現割合を段階ごとに返す。
 * baitMult / weatherMult を渡すと併用時の値になる(上限6倍を適用)。報告・検証用。
 */
function getFishingRareChance(tier: number, sea = false, baitMult = 1, weatherMult = 1): number {
  const rod = FISHING_ROD_TIERS[tier];
  const rodMult = rod ? rod.rareWeightMult : 1;
  const mult = Math.min(weatherMult * rodMult * baitMult, FISHING_RARE_MULT_CAP);
  let rare = 0, total = 0;
  for (const f of FISH_SPECIES) {
    const base = sea ? (SEA_FISH_WEIGHTS[f.name] ?? f.weight) : f.weight;
    const w = (f.name === 'ブリ' || f.name === 'マグロ') ? base * mult : base;
    total += w;
    if (f.name === 'ブリ' || f.name === 'マグロ') rare += w;
  }
  return total > 0 ? rare / total : 0;
}
window.getFishingRareChance = getFishingRareChance;

/** その段階のつりざおが店で買える状態か (2026/12/09 追加)。unlockStage はクリア必須のステージ番号 */
function isFishingRodTierUnlocked(tier: number): boolean {
  const rod = FISHING_ROD_TIERS[tier];
  if (!rod) return false;
  if (!rod.unlockStage) return true;
  return typeof isStageCleared === 'function' && isStageCleared(rod.unlockStage);
}
window.isFishingRodTierUnlocked = isFishingRodTierUnlocked;

/* ---------------------------------------------------------
   タケオのつりざおプレゼント (2026/12/09 追加、ユーザー決定)
   釣り関門(ステージ4・6・7)は竿がないと進めないため、最初のつりざおは
   チュートリアルのつり場案内でタケオがくれる。チュートリアルを通らなかった
   既存セーブ向けに、ステージ4解放後の島帰還で受け取れる追いつき導線も付ける
   (ステージ6基準だとステージ4の関門で詰むため、基準はステージ4解放)。
--------------------------------------------------------- */
const TAKEO_ROD_GIFT_BAIT = 5;

/** チュートリアルのつり場でタケオが竿をくれる会話 (story.ts の takeoRodGift) */
function getTakeoRodGiftLines() {
  return (typeof STORY !== 'undefined' && STORY.takeoRodGift) ? STORY.takeoRodGift : [];
}
window.getTakeoRodGiftLines = getTakeoRodGiftLines;

/**
 * つりざお(1段階目)とえさ5こを渡す。1回だけ。
 * すでに竿を持っているセーブ(旧仕様で購入済み)では、会話なしで受け取り済みにする。
 * 実際に渡したら true。
 */
function grantTakeoRodGift(): boolean {
  if (typeof storyFlags === 'undefined') return false;
  if (storyFlags.takeoRodGifted) return false;
  storyFlags.takeoRodGifted = true;
  if (fishingRodTier > 0) {
    if (typeof saveGame === 'function') saveGame(false);
    return false;
  }
  fishingRodTier = 1;
  window.fishingRodTier = fishingRodTier;
  baitCount += TAKEO_ROD_GIFT_BAIT;
  window.baitCount = baitCount;
  if (typeof updateFishUI === 'function') updateFishUI();
  if (typeof showToast === 'function') {
    showToast(`🎣 ${FISHING_ROD_TIERS[1]!.name}と えさ${TAKEO_ROD_GIFT_BAIT}こを 手に入れた！`);
  }
  if (typeof saveGame === 'function') saveGame(false);
  return true;
}
window.grantTakeoRodGift = grantTakeoRodGift;

/** 追いつき導線を出してよい状態か(竿なし・未受取・ステージ4解放済み) */
function isTakeoRodGiftCatchUpReady(): boolean {
  if (typeof storyFlags === 'undefined' || storyFlags.takeoRodGifted) return false;
  if (fishingRodTier > 0) return false;
  const stage4 = (typeof STAGES !== 'undefined') ? STAGES.find(s => s.no === 4) : null;
  return !!stage4?.unlocked;
}
window.isTakeoRodGiftCatchUpReady = isTakeoRodGiftCatchUpReady;

let takeoRodGiftWatchId: ReturnType<typeof setTimeout> | null = null;

/**
 * 追いつき導線: 島に戻ったときに、島が静かになるまで待って1回だけプレゼント会話を出す。
 * 店紹介(checkShopRevealEvents)と同じ監視パターン。タケオ不在(ステージ4後日談後)は
 * 桜餅が預かりを渡す会話に分岐する。
 */
function checkTakeoRodGiftCatchUp(): void {
  if (typeof storyFlags === 'undefined' || storyFlags.takeoRodGifted) return;
  if (fishingRodTier > 0) { // 旧仕様で購入済みのセーブは、会話なしで受け取り済みにする
    storyFlags.takeoRodGifted = true;
    if (typeof saveGame === 'function') saveGame(false);
    return;
  }
  if (!isTakeoRodGiftCatchUpReady()) return;
  if (takeoRodGiftWatchId !== null) clearTimeout(takeoRodGiftWatchId);
  const tick = () => {
    takeoRodGiftWatchId = null;
    if (typeof islandOverlayOpen === 'undefined' || !islandOverlayOpen) return; // 島を出た。次に島を開いたとき再判定される
    if (!isTakeoRodGiftCatchUpReady()) return;
    const loginBonus = typeof document !== 'undefined' ? document.getElementById('login-bonus-modal') : null;
    if ((typeof openingCutscenePlaying !== 'undefined' && openingCutscenePlaying) ||
        (window as any).isPortraitOrientationBlocked?.() ||
        (typeof dialogueOpen !== 'undefined' && dialogueOpen) ||
        (typeof isIslandMenuOpen === 'function' && isIslandMenuOpen()) ||
        (typeof isStageClearPresentationOpen === 'function' && isStageClearPresentationOpen()) ||
        (!!loginBonus && loginBonus.style.display === 'flex')) {
      takeoRodGiftWatchId = setTimeout(tick, 500);
      return;
    } // 会話・メニュー・クリア結果・ログインボーナスの表示中は待つ
    const lines = (typeof STORY !== 'undefined')
      ? (storyFlags.seenTakeoCurseAftermath ? STORY.sweetPotatoRodGiftCatchUp : STORY.takeoRodGiftCatchUp)
      : null;
    if (typeof showDialogue === 'function' && lines) {
      showDialogue(lines, () => { grantTakeoRodGift(); });
    } else {
      grantTakeoRodGift();
    }
  };
  takeoRodGiftWatchId = setTimeout(tick, 900);
}
window.checkTakeoRodGiftCatchUp = checkTakeoRodGiftCatchUp;

/** 島を出るときに追いつき導線の待ちタイマーを止める(closeIslandOverlay から呼ぶ) */
function cancelTakeoRodGiftWatch(): void {
  if (takeoRodGiftWatchId !== null) { clearTimeout(takeoRodGiftWatchId); takeoRodGiftWatchId = null; }
}
window.cancelTakeoRodGiftWatch = cancelTakeoRodGiftWatch;
const BAIT_REFILL_PRICE  = 10;
const BAIT_REFILL_AMOUNT = 5;

/** えさを増やす (2026/12/03 追加 ct・海賊C)。
 * えさが増えると魚が釣れて、期限切れの魚は肥料に、魚は料理の材料になる */
function addFishingBait(n: number): void {
  const count = Math.max(0, Math.floor(n));
  if (count <= 0) return;
  baitCount += count;
  // 2026/12/11 追加(獲得台帳): 入場中の獲得として記録する
  if (typeof window !== 'undefined' && typeof (window as any).recordStageRunItem === 'function') (window as any).recordStageRunItem('bait', '魚のえさ', count, '🎣');
  window.baitCount = baitCount;
  if (typeof updateFishUI === 'function') updateFishUI();
}
window.addFishingBait = addFishingBait;

/**
 * えさを1個使う (2026/12/03 追加・釣り大会)。島の桟橋と迷路の釣りゲートの共通入口。
 * 迷路側は以前 window.baitCount だけを減らしており、let の baitCount が古いままに
 * なって次に島で釣ったときにセーブ・表示へ反映されず消えていた(えさ無料バグ)。
 * 足りなければ false を返して何もしない。
 */
function spendFishingBait(n = 1): boolean {
  const count = Math.max(0, Math.floor(n));
  if (count <= 0) return true;
  // 2026/12/09 追加(店の品揃えパワーアップ): とくせいえさを持っていれば先にそちらを使う。
  // 使った回はレア魚の重みが PREMIUM_BAIT_RARE_MULT 倍になる(pickFishCatch 側で消費する印)。
  const premium = (typeof consumables !== 'undefined') ? Math.max(0, Math.floor(consumables.premiumBait || 0)) : 0;
  if (baitCount + premium < count) return false;
  let rest = count;
  const usePremium = Math.min(premium, rest);
  // 2026/12/25修正(周AP): 倍率フラグは投げるたびに上書きする。以前は
  // とくせいえさを使ったときだけ true にしていたため、迷路・海上で中断した
  // 投げの倍率が残り、次に通常えさで投げてもレア倍率が無料で付いていた。
  lastCastPremiumBait = usePremium > 0;
  if (usePremium > 0) {
    consumables.premiumBait = premium - usePremium;
    rest -= usePremium;
  }
  if (rest > 0) {
    baitCount -= rest;
    window.baitCount = baitCount;
  }
  if (typeof updateFishUI === 'function') updateFishUI();
  if (typeof saveGame === 'function') saveGame(false);
  return true;
}
window.spendFishingBait = spendFishingBait;

// 2026/12/09 追加(店の品揃えパワーアップ): 直前の投げでとくせいえさを使ったか。
// 魚種の抽選(pickFishCatch / pickSeaFishCatch)で読んで、読んだら消す。
let lastCastPremiumBait = false;
function consumePremiumBaitRareMult(): number {
  if (!lastCastPremiumBait) return 1;
  lastCastPremiumBait = false;
  return (typeof PREMIUM_BAIT_RARE_MULT === 'number') ? PREMIUM_BAIT_RARE_MULT : 1.8;
}
/** 中断した投げのとくせいえさ倍率を持ち越さない(迷路・海上の片付けから呼ぶ) */
function clearLastCastPremiumBait(): void {
  lastCastPremiumBait = false;
}
window.clearLastCastPremiumBait = clearLastCastPremiumBait;
/** えさ(通常+とくせい)が1こ以上あるか。投げられるかの判定はこれで見る */
function hasAnyFishingBait(): boolean {
  const premium = (typeof consumables !== 'undefined') ? Math.max(0, Math.floor(consumables.premiumBait || 0)) : 0;
  return baitCount + premium > 0;
}
window.hasAnyFishingBait = hasAnyFishingBait;

/**
 * 魚種ごとの「あわせ」リングのパラメータ (2026/12/03 追加・釣り大会)。
 * レア魚ほど成功ゾーンが狭く・針が速く・猶予が短い。ロッド1基準の倍率を
 * ロッド2・3の基本値に同じ割合で掛ける。
 *   ブリ: ゾーン 55/70、針 1100/1300、猶予 1400/1700
 *   マグロ: ゾーン 45/70、針 950/1300、猶予 1200/1700
 * 猶予はゾーンの最大到達時間((240-ゾーン)/360×針)より十分長く保つ。
 * (例: マグロ・ロッド1は (240-45)/360×950=約515ms < 1200ms)
 */
const FISHING_RARE_RING_RATIOS: Record<string, { zone: number; spin: number; hit: number }> = {
  'ブリ':   { zone: 55 / 70, spin: 1100 / 1300, hit: 1400 / 1700 },
  'マグロ': { zone: 45 / 70, spin: 950 / 1300,  hit: 1200 / 1700 },
};
function getFishingRingParams(rod: { ringSpinMs: number; hitDurationMs: number; zoneSizeDeg: number }, speciesName: string | null | undefined): { ringSpinMs: number; hitDurationMs: number; zoneSizeDeg: number } {
  const base = { ringSpinMs: rod.ringSpinMs, hitDurationMs: rod.hitDurationMs, zoneSizeDeg: rod.zoneSizeDeg };
  const ratio = speciesName ? FISHING_RARE_RING_RATIOS[speciesName] : undefined;
  let params = base;
  if (ratio) {
    params = {
      ringSpinMs: Math.round(base.ringSpinMs * ratio.spin),
      hitDurationMs: Math.round(base.hitDurationMs * ratio.hit),
      zoneSizeDeg: Math.round(base.zoneSizeDeg * ratio.zone),
    };
  }
  // 2026/12/03 追加(dk): 雨の日は釣りがしやすくなる(ヒットの猶予が1.25倍)。
  if (typeof window !== 'undefined' && typeof window.getTodayWeather === 'function' && window.getTodayWeather() === 'rainy') {
    params = { ...params, hitDurationMs: Math.round(params.hitDurationMs * 1.25) };
  }
  return params;
}
window.getFishingRingParams = getFishingRingParams;

/**
 * あわせの回数と速さ (2026/12/17 追加)。
 * 通常の魚は今までどおり1回。レア魚(ブリ・マグロ)は3回成功が必要で、
 * 成功するたびに針が少しずつ速くなる。成功ゾーンと1回ごとの猶予は変えない。
 */
function getFishingRingHitPlan(speciesName: string | null | undefined): { requiredHits: number; speedMultipliers: number[] } {
  const rare = speciesName === 'ブリ' || speciesName === 'マグロ';
  return rare
    ? { requiredHits: 3, speedMultipliers: [1, 1.18, 1.38] }
    : { requiredHits: 1, speedMultipliers: [1] };
}
window.getFishingRingHitPlan = getFishingRingHitPlan;

/**
 * 釣り上げる魚の魚種テーブル (2026/09 追加: 釣り成果カットイン用)。
 * weightが大きいほど出やすい。sizeCmは種ごとの体長レンジで、つりざおの段階が
 * 上がるほど大きめのサイズが出やすくなるよう startFishing() 側で軽くゲタを履かせる。
 * 2026/10/13 追加: eatRestore=魚の大きさ(料理の「2食分」判定に使う。2026/12/09に魚の胃袋回復を
 *   廃止したため、胃袋回復量としての意味はなくなった)、affinityBonus=タケオへ渡した時の好感度増加量。
 * レア魚(weight<=6)ほど値が大きく、「レアを釣った価値」が実感できるバランスにしている。
 * 2026/10/13 追加: bestBeforeMs=「もうすぐ期限」の警告が出るまでの時間(まだ安全)、useByMs=傷む(消費期限切れ)までの時間。
 * 仲間モンスターの鮮度表(config.ts FRESHNESS_TABLE)と同じ「現実の1日=ゲーム内1時間」の圧縮で、
 * 生ものの さけにぎり坊や/まぐろ一太刀(20分/50分)を基準にしている。
 *   アジ・イワシ・サバ(青魚) … 足がいちばん早い(15分/40分)。現実でもヒスタミン食中毒の原因になる
 *   タイ・ヒラメ(白身)       … 比較的もつ(30分/70分)
 *   ブリ(25分/60分)・マグロ(20分/50分)
 */
const FISH_SPECIES = [
  { name: 'アジ',   minCm: 15, maxCm: 28,  weight: 30, eatRestore: 1, affinityBonus: 1, bestBeforeMs: 15 * MINUTE_MS, useByMs: 40 * MINUTE_MS },
  { name: 'イワシ', minCm: 10, maxCm: 20,  weight: 30, eatRestore: 1, affinityBonus: 1, bestBeforeMs: 15 * MINUTE_MS, useByMs: 40 * MINUTE_MS },
  { name: 'サバ',   minCm: 20, maxCm: 35,  weight: 20, eatRestore: 2, affinityBonus: 1, bestBeforeMs: 15 * MINUTE_MS, useByMs: 40 * MINUTE_MS },
  { name: 'タイ',   minCm: 25, maxCm: 45,  weight: 12, eatRestore: 2, affinityBonus: 2, bestBeforeMs: 30 * MINUTE_MS, useByMs: 70 * MINUTE_MS },
  { name: 'ヒラメ', minCm: 20, maxCm: 40,  weight: 12, eatRestore: 2, affinityBonus: 2, bestBeforeMs: 30 * MINUTE_MS, useByMs: 70 * MINUTE_MS },
  { name: 'ブリ',   minCm: 40, maxCm: 70,  weight: 6,  eatRestore: 3, affinityBonus: 2, bestBeforeMs: 25 * MINUTE_MS, useByMs: 60 * MINUTE_MS },
  { name: 'マグロ', minCm: 60, maxCm: 120, weight: 2,  eatRestore: 4, affinityBonus: 3, bestBeforeMs: 20 * MINUTE_MS, useByMs: 50 * MINUTE_MS },
];

/** 魚種と竿の段階からサイズ(cm)を抽選する。竿のサイズ上乗せは 1段階目+0 / 2段階目+4 / 3段階目+6 */
function rollFishSizeCm(speciesName: string, rodTier: number): number {
  const species = FISH_SPECIES.find(f => f.name === speciesName) || FISH_SPECIES[0]!;
  const rod = FISHING_ROD_TIERS[rodTier];
  const rodSizeBonus = rod ? rod.sizeBonusCm : 0;
  const sizeCm = Math.round(species.minCm + Math.random() * (species.maxCm - species.minCm) + rodSizeBonus);
  return Math.min(sizeCm, species.maxCm + rodSizeBonus);
}
window.rollFishSizeCm = rollFishSizeCm;

/** つりざおの段階に応じて魚種・サイズを抽選する */
function pickFishCatch(rodTier: number): { name: string; sizeCm: number } {
  // 2026/12/03 追加(dk): 雨の日と夜は、レアな魚(ブリ・マグロ)が出やすくなる
  // (雨×2・夜×2。夜の釣り場=島の桟橋の先の月明かりの魚影)。
  // 2026/12/09 追加(ユーザー承認): 竿の段階(2段階目×1.5・3段階目×2.5)と
  // とくせいえさ(×1.8、consumePremiumBaitRareMultで読んで消す)も掛け算で効く。
  // 天気×竿×えさの合計は上限6倍(getCombinedFishingRareMult)。
  // 合成関数が無い文脈(テストの切り出し実行等)では天気倍率だけに落とす。
  const rareMult = (typeof getCombinedFishingRareMult === 'function')
    ? getCombinedFishingRareMult(rodTier)
    : ((typeof window !== 'undefined' && typeof window.getFishingRareWeightMult === 'function') ? window.getFishingRareWeightMult() : 1);
  const weights = FISH_SPECIES.map(f => (f.name === 'ブリ' || f.name === 'マグロ') ? f.weight * rareMult : f.weight);
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  let r = Math.random() * totalWeight;
  let species = FISH_SPECIES[FISH_SPECIES.length - 1]!;
  for (let i = 0; i < FISH_SPECIES.length; i++) {
    if (r < weights[i]!) { species = FISH_SPECIES[i]!; break; }
    r -= weights[i]!;
  }
  const sizeCm = (typeof rollFishSizeCm === 'function')
    ? rollFishSizeCm(species.name, rodTier)
    : Math.round(species.minCm + Math.random() * (species.maxCm - species.minCm));
  return { name: species.name, sizeCm };
}
window.pickFishCatch = pickFishCatch;

/**
 * 海上釣り (船の魚影スポット) 用の魚種テーブル (2026/12/06 追加・船移動 Phase 2)。
 * 設計 (ship-sailing-proposal 4.4): 釣りの抽選は単一テーブルしか無かったため、
 * 場所分岐として沖の重みを別に持つ。沖は小魚 (イワシ・アジ) が減り、
 * タイ・ブリ・マグロなど大きめの魚が出やすい。魚種そのものは FISH_SPECIES と
 * 共通 (サイズ・鮮度・カットイン等の既存の仕組みをそのまま使う)。
 * 雨・夜のレア倍率 (getFishingRareWeightMult) は桟橋と同じくブリ・マグロに効く
 * ので、「雨の日は船で釣りに行く理由」がそのまま成立する。
 */
const SEA_FISH_WEIGHTS: Record<string, number> = {
  'アジ': 14, 'イワシ': 6, 'サバ': 22, 'タイ': 16, 'ヒラメ': 10, 'ブリ': 7, 'マグロ': 3,
};

/** 海上釣りの魚種・サイズを抽選する (pickFishCatch と同じ作法・重みだけ場所別) */
function pickSeaFishCatch(rodTier: number): { name: string; sizeCm: number } {
  // 2026/12/09: 竿・えさのレア倍率も桟橋と同じく効く(上限6倍)。合成関数が無い文脈では天気倍率だけに落とす
  const rareMult = (typeof getCombinedFishingRareMult === 'function')
    ? getCombinedFishingRareMult(rodTier)
    : ((typeof window !== 'undefined' && typeof window.getFishingRareWeightMult === 'function') ? window.getFishingRareWeightMult() : 1);
  const weights = FISH_SPECIES.map(f => {
    const base = SEA_FISH_WEIGHTS[f.name] ?? f.weight;
    return (f.name === 'ブリ' || f.name === 'マグロ') ? base * rareMult : base;
  });
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  let r = Math.random() * totalWeight;
  let species = FISH_SPECIES[FISH_SPECIES.length - 1]!;
  for (let i = 0; i < FISH_SPECIES.length; i++) {
    if (r < weights[i]!) { species = FISH_SPECIES[i]!; break; }
    r -= weights[i]!;
  }
  const sizeCm = (typeof rollFishSizeCm === 'function')
    ? rollFishSizeCm(species.name, rodTier)
    : Math.round(species.minCm + Math.random() * (species.maxCm - species.minCm));
  return { name: species.name, sizeCm };
}
window.pickSeaFishCatch = pickSeaFishCatch;

/**
 * 2匹連釣の抽選 (2026/12/09 追加、ユーザー承認)。でんせつのつりざお(3段階目)だけ、
 * 成功時に10%でもう1匹かかる。えさは投げた時点で1回分だけ消費済みなので、
 * 連釣でえさは増えない。rand はテストで乱数を固定するための差し替え口。
 */
function rollFishingDoubleCatch(rodTier: number, rand: () => number = Math.random): boolean {
  const rod = FISHING_ROD_TIERS[rodTier];
  if (!rod || rod.doubleCatchRate <= 0) return false;
  return rand() < rod.doubleCatchRate;
}
window.rollFishingDoubleCatch = rollFishingDoubleCatch;

// 直近の連釣結果。カットイン(showFishCatchCutin)が読んで表示し、読んだら消す。
let lastFishingDoubleCatch: { name: string; sizeCm: number } | null = null;

/**
 * レシピ習得通知の待ち行列 (2026/12/09 追加、実機動画の順序バグ修正)。
 * 以前は釣れた瞬間にレシピトーストが出て、魚の飛翔演出→結果ダイアログより先に
 * 通知と待機プロンプトが表示されていた。通知は結果ダイアログを閉じた後にまとめて出す。
 */
let pendingFishRecipeNotices: Array<{ name: string; sizeCm: number }> = [];
/**
 * 2026/12/26追加(周CZ): セーブ置き換えで釣りを畳んだ世代。釣果カットインの
 * 閉じ処理・あわせリングの結果・鮮度案内の遅延トーストが、置き換え後の
 * 冒険へレシピ習得・決着・完了処理を持ち込まないよう照合する。
 */
let fishingStateGeneration = 0;
function queueFishRecipeNotice(name: string, sizeCm: number): void {
  pendingFishRecipeNotices.push({ name, sizeCm });
}
window.queueFishRecipeNotice = queueFishRecipeNotice;
function flushFishRecipeNotices(): void {
  const notices = pendingFishRecipeNotices;
  pendingFishRecipeNotices = [];
  if (typeof window.onFishCaughtForRecipes !== 'function') return;
  notices.forEach(n => window.onFishCaughtForRecipes(n.name, n.sizeCm));
}
window.flushFishRecipeNotices = flushFishRecipeNotices;

// 釣果の演出(飛翔→結果ダイアログ)が終わるまで true。待機プロンプトを出さないために使う。
let fishCatchPresentationOpen = false;

/**
 * 釣った魚を在庫に入れる (2026/12/03 追加・釣り大会)。島の桟橋と迷路の釣りゲートの共通入口。
 * 迷路側は以前 window.fishCount++ だけで、fishStock に入らずカットインも出ず、
 * セーブもローカル fishCount のため次に島で釣ると迷路分が消えていた。
 * 2026/12/09 追加: でんせつの竿の2匹連釣もここで処理する(島・迷路・船の全経路に効く)。
 * 2匹目は通常の抽選で決める(迷宮担当の確定仕様)。鮮度・所持・セーブは通常の釣果と同じ扱い。
 * レシピ通知はここでは出さず待ち行列に入れ、結果ダイアログを閉じた後に出す。
 */
function addCaughtFishToStock(catchInfo: { name: string; sizeCm: number }, sea = false): void {
  // 釣り上げた瞬間から傷みが始まる(冷蔵庫には自分で入れる)。足す前に今までの魚の傷みを確定させておく
  tickFish();
  fishStock.push({ name: catchInfo.name, ageMs: 0, cold: false });
  fishCount += 1;
  // 2026/12/11 追加(獲得台帳): 迷路の釣りゲートで釣った魚も入場中の獲得に入れる
  if (typeof window !== 'undefined' && typeof (window as any).recordStageRunItem === 'function') (window as any).recordStageRunItem(`fish:${catchInfo.name}`, catchInfo.name, 1, '🐟');
  queueFishRecipeNotice(catchInfo.name, catchInfo.sizeCm);
  lastFishingDoubleCatch = null;
  if (rollFishingDoubleCatch(fishingRodTier)) {
    const second = sea ? pickSeaFishCatch(fishingRodTier) : pickFishCatch(fishingRodTier);
    fishStock.push({ name: second.name, ageMs: 0, cold: false });
    fishCount += 1;
    if (typeof window !== 'undefined' && typeof (window as any).recordStageRunItem === 'function') (window as any).recordStageRunItem(`fish:${second.name}`, second.name, 1, '🐟');
    lastFishingDoubleCatch = second;
    queueFishRecipeNotice(second.name, second.sizeCm);
  }
  syncFishCounts();
  window.fishCount = fishCount;
  // 2026/12/10 追加(お宝地図): ブリ/マグロを釣ると海のお宝 t2a の地図
  if ((catchInfo.name === 'ブリ' || catchInfo.name === 'マグロ'
    || (lastFishingDoubleCatch && (lastFishingDoubleCatch.name === 'ブリ' || lastFishingDoubleCatch.name === 'マグロ')))
    && typeof (window as any).grantTreasureMap === 'function') {
    (window as any).grantTreasureMap('t2a');
  }
  updateFishUI();
  if (typeof saveGame === 'function') saveGame(false);
}
window.addCaughtFishToStock = addCaughtFishToStock;

/**
 * 魚の見た目 (2026/10 追加)。
 * 魚1匹ぶんの絵(SVG)を「数値のレシピ」から描く関数 buildFishSvg() 1つで、7種すべてを描き分ける。
 * 絵を7枚用意する代わりに、色・体の高さ・もよう・ヒレの大きさだけを種ごとに変える方式。
 * UIの太い黒フチ(tag-panel)に合わせたスタイルなので、カットイン以外(持ち物・図鑑・イベント)にも
 * そのまま使い回せる。魚は左向きで描く。
 *   h        : 体の厚み(大きいほど太い・背が高い)
 *   tailH    : 尾びれの開き / tailNotch: 尾びれの切れ込み(大きいほど三日月形)
 *   dorsalH  : 背びれの高さ
 *   accent   : 'line'=側線 / 'stripe'=太い帯 / 'spots'=点 / 'bands'=背中のしま / 'none'
 *   flat     : true=ヒラメ型(ふちが全部ヒレ・目が片側に2つ)
 *   finlets  : true=尾の手前の小さな黄色いヒレ(マグロ・サバ系)
 */
interface FishLook {
  h: number; tailH: number; tailNotch: number; dorsalH: number;
  back: string; belly: string; fin: string;
  accent: 'line' | 'stripe' | 'spots' | 'bands' | 'none'; accentColor: string;
  flat?: boolean; finlets?: boolean;
}
const FISH_LOOKS: Record<string, FishLook> = {
  'アジ':   { h: 15, tailH: 15, tailNotch: 8,  dorsalH: 9,  back: '#5d93b5', belly: '#e6edf0', fin: '#8fb3c8', accent: 'line',   accentColor: '#e9c46a' },
  'イワシ': { h: 11, tailH: 13, tailNotch: 7,  dorsalH: 7,  back: '#3b6f9e', belly: '#eef2f5', fin: '#7ea5c4', accent: 'spots',  accentColor: '#1f3a57' },
  'サバ':   { h: 14, tailH: 15, tailNotch: 8,  dorsalH: 9,  back: '#3f7d8c', belly: '#f1efe6', fin: '#5f98a5', accent: 'bands',  accentColor: '#17323d', finlets: true },
  'タイ':   { h: 23, tailH: 19, tailNotch: 7,  dorsalH: 14, back: '#e56a64', belly: '#f7cfc6', fin: '#f08a82', accent: 'spots',  accentColor: '#4aa8e0' },
  'ヒラメ': { h: 21, tailH: 13, tailNotch: 3,  dorsalH: 0,  back: '#b69462', belly: '#e2cfa3', fin: '#8c6d3f', accent: 'spots',  accentColor: '#6d5230', flat: true },
  'ブリ':   { h: 17, tailH: 20, tailNotch: 10, dorsalH: 10, back: '#3d6b8f', belly: '#f2f2ee', fin: '#e0b83a', accent: 'stripe', accentColor: '#f2c230' },
  'マグロ': { h: 22, tailH: 29, tailNotch: 15, dorsalH: 12, back: '#1f3f6e', belly: '#c9d3dd', fin: '#2a4f86', accent: 'none',   accentColor: '#f2c230', finlets: true },
};

let fishSvgSerial = 0; // 同じ画面に複数の魚を出してもグラデーションIDがぶつからないようにする

/** 魚1匹のSVG文字列を返す。魚種が未知なら食べられる魚(アジ)の見た目にする */
function buildFishSvg(speciesName: string): string {
  const L: FishLook = FISH_LOOKS[speciesName] || FISH_LOOKS['アジ']!;
  const id = `fishg${++fishSvgSerial}`;
  const INK = '#2b1810';
  const cy = 40;
  const h = L.h;

  // 体(左端が口、右端が尾の付け根)。ふくらんだ紡錘形
  const body =
    `M22,${cy} C34,${cy - h * 1.05} 88,${cy - h * 1.05} 126,${cy - h * 0.28} ` +
    `L126,${cy + h * 0.28} C88,${cy + h * 1.0} 34,${cy + h * 1.0} 22,${cy} Z`;

  // 尾びれ(切れ込みが深いほど三日月形)
  const tailTip = 152;
  const tail =
    `M122,${cy - 4} L${tailTip},${cy - L.tailH} L${tailTip - L.tailNotch},${cy} ` +
    `L${tailTip},${cy + L.tailH} L122,${cy + 4} Z`;

  // 背びれ・胸びれ
  const dorsal = L.dorsalH > 0
    ? `<path d="M58,${cy - h * 0.92} L72,${cy - h * 0.92 - L.dorsalH} L96,${cy - h * 0.8} Z" fill="${L.fin}" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>`
    : '';
  const pectoral =
    `<path d="M46,${cy + h * 0.25} L58,${cy + h * 0.25 + 9} L64,${cy + h * 0.3} Z" fill="${L.fin}" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>`;

  // ヒラメ: 体のまわりを一周する「ふちヒレ」(体を縦に少し大きくして後ろに敷く)
  const frill = L.flat
    ? `<g transform="translate(0 ${cy}) scale(1 1.2) translate(0 ${-cy})"><path d="${body}" fill="${L.fin}" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/></g>`
    : '';

  // 尾の手前の小さな黄色いヒレ(上下に4つずつ)
  let finlets = '';
  if (L.finlets) {
    for (let i = 0; i < 4; i++) {
      const x = 100 + i * 6;
      const yTop = cy - h * (0.62 - i * 0.12);
      const yBot = cy + h * (0.6 - i * 0.12);
      finlets += `<path d="M${x},${yTop} l5,-5 l1,5 Z" fill="#f2c230" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/>`;
      finlets += `<path d="M${x},${yBot} l5,5 l1,-5 Z" fill="#f2c230" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/>`;
    }
  }

  // もよう(体の形にはみ出さないよう clipPath で切り抜く)
  let accent = '';
  const ac = L.accentColor;
  if (L.accent === 'line') {
    accent = `<path d="M50,${cy - h * 0.12} Q88,${cy - h * 0.3} 124,${cy - h * 0.08}" fill="none" stroke="${ac}" stroke-width="2.4" stroke-linecap="round"/>`;
  } else if (L.accent === 'stripe') {
    accent = `<path d="M30,${cy + h * 0.02} Q80,${cy - h * 0.18} 126,${cy - h * 0.02}" fill="none" stroke="${ac}" stroke-width="${Math.max(4, h * 0.3)}" stroke-linecap="butt"/>`;
  } else if (L.accent === 'spots') {
    const pts: Array<[number, number, number]> = L.flat
      ? [[60, -0.45, 3.2], [78, 0.2, 3.8], [92, -0.5, 3], [104, 0.1, 3.4], [70, 0.55, 2.8], [88, 0.62, 2.6]]
      : (speciesName === 'イワシ'
        ? [[52, -0.1, 2], [62, -0.12, 2], [72, -0.12, 2], [82, -0.1, 2]]
        : [[58, -0.55, 2.4], [70, -0.35, 2.4], [82, -0.6, 2.4], [94, -0.35, 2.2], [66, -0.7, 2], [104, -0.5, 2]]);
    pts.forEach(([x, k, r]) => {
      accent += `<circle cx="${x}" cy="${cy + h * k}" r="${r}" fill="${ac}"/>`;
    });
  } else if (L.accent === 'bands') {
    for (let i = 0; i < 6; i++) {
      const x = 48 + i * 12;
      accent += `<path d="M${x},${cy - h * 1.0} q5,${h * 0.45} 0,${h * 0.9} t2,${h * 0.5}" fill="none" stroke="${ac}" stroke-width="2.2" stroke-linecap="round"/>`;
    }
  }

  // 目・えらぶた・口
  const eyes = L.flat
    ? `<circle cx="38" cy="${cy - h * 0.35}" r="3.4" fill="#fff" stroke="${INK}" stroke-width="1.6"/><circle cx="37" cy="${cy - h * 0.35}" r="1.5" fill="${INK}"/>` +
      `<circle cx="48" cy="${cy - h * 0.5}" r="3.4" fill="#fff" stroke="${INK}" stroke-width="1.6"/><circle cx="47" cy="${cy - h * 0.5}" r="1.5" fill="${INK}"/>`
    : `<circle cx="37" cy="${cy - h * 0.2}" r="4" fill="#fff" stroke="${INK}" stroke-width="1.8"/><circle cx="36" cy="${cy - h * 0.2}" r="1.8" fill="${INK}"/>`;
  const gill = `<path d="M52,${cy - h * 0.6} Q45,${cy} 52,${cy + h * 0.6}" fill="none" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/>`;
  const mouth = `<path d="M23,${cy + 1} L30,${cy + 2}" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/>`;

  return (
    `<svg class="fish-art-svg" viewBox="14 4 146 72" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${speciesName}">` +
    `<defs>` +
    `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0" stop-color="${L.back}"/><stop offset="0.56" stop-color="${L.back}"/>` +
    `<stop offset="0.56" stop-color="${L.belly}"/><stop offset="1" stop-color="${L.belly}"/>` +
    `</linearGradient>` +
    `<clipPath id="${id}c"><path d="${body}"/></clipPath>` +
    `</defs>` +
    frill +
    `<path d="${tail}" fill="${L.fin}" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>` +
    dorsal +
    finlets +
    `<path d="${body}" fill="url(#${id})" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>` +
    `<g clip-path="url(#${id}c)">${accent}</g>` +
    pectoral + gill + mouth + eyes +
    `</svg>`
  );
}
window.buildFishSvg = buildFishSvg;

/** 出にくい魚(weightが小さい種)をレア扱いにする。ブリ・マグロが該当。将来の魚イベント用にも使える */
function isRareFish(name: string): boolean {
  const sp = FISH_SPECIES.find(f => f.name === name);
  return !!sp && sp.weight <= 6;
}
window.isRareFish = isRareFish;

/**
 * 釣り成果の「お披露目カットイン」(2026/09 追加)。竿を掲げて魚種・サイズ・
 * 食べられる魚+1をクラシックなRPGウィンドウで見せる。
 * 「つづける」ボタンを押すまで残る (2026/12/13 実機指摘で自動で消すのをやめた)。
 */
function showFishCatchCutin(catchInfo: { name: string; sizeCm: number }, onClose?: () => void): void {
  const cutinGeneration = fishingStateGeneration;
  const modal = document.getElementById('fish-catch-modal');
  if (!modal) {
    showToast(`<span style="color:var(--green);">魚を つった！ 食べられる魚 ${fishFoodCount}匹</span>`);
    // 2026/12/09 修正: ダイアログが出せない環境では、順序を保ったまま通知を出す
    fishCatchPresentationOpen = false;
    flushFishRecipeNotices();
    showFishSpoilHintOnce();
    if (onClose) onClose();
    return;
  }
  const nameEl  = document.getElementById('fish-catch-name');
  const nutrientEl = document.getElementById('fish-catch-nutrient');
  const sizeEl  = document.getElementById('fish-catch-size');
  const countEl = document.getElementById('fish-catch-food-count');
  // 魚の絵: 種類ごとに描き分け、サイズ(cm)が大きいほど大きく見せる(マグロ120cmで最大)
  const artEl = document.getElementById('fish-catch-art');
  if (artEl) {
    artEl.innerHTML = buildFishSvg(catchInfo.name);
    const scale = 0.5 + 0.5 * Math.sqrt(Math.min(1, catchInfo.sizeCm / 120));
    (artEl.firstElementChild as HTMLElement | null)?.style.setProperty('width', `${Math.round(168 * scale)}px`);
  }
  const rare = isRareFish(catchInfo.name);
  const boxEl = document.getElementById('fish-catch-box');
  if (boxEl) boxEl.classList.toggle('fish-rare', rare);
  // 2026/12/09 追加: でんせつの竿はカットインに虹色の光を付ける
  if (boxEl) boxEl.classList.toggle('fish-legendary-rod', fishingRodTier >= 3);
  const rareEl = document.getElementById('fish-catch-rare');
  if (rareEl) rareEl.style.display = rare ? 'inline-block' : 'none';
  if (nameEl)  nameEl.textContent  = catchInfo.name;
  // 2026/12/03 修正: 魚の栄養は「炎/水/闇」(連携攻撃の属性名)ではなく、ほんとうの栄養名で出す。
  // (アジ・イワシ・サバ=たんぱく質、タイ・ヒラメ=ミネラル、ブリ・マグロ=脂質。FISH_NUTRIENT と同じ対応)
  if (nutrientEl) {
    const fishNutrient = (typeof getNutrientOfFish === 'function') ? getNutrientOfFish(catchInfo.name) : 'protein';
    const nutrientLabel = (typeof NUTRIENT_NAMES !== 'undefined' && NUTRIENT_NAMES[fishNutrient]) || 'たんぱく質';
    nutrientEl.textContent = `食べると ${nutrientLabel}`;
    nutrientEl.className = `fish-catch-nutrient nutrient-${fishNutrient}`;
  }
  if (sizeEl)  sizeEl.textContent  = `${catchInfo.sizeCm}cm`;
  // 2026/12/09 追加: 2匹連釣が起きたら、カットインで分かるように出す(2匹目は通常抽選なので魚種は問わない)
  const dbl = lastFishingDoubleCatch;
  if (countEl) {
    countEl.textContent = dbl
      ? `🎣 2匹連釣！ ${dbl.name} ${dbl.sizeCm}cmも！ 食べられる魚 +2`
      : '食べられる魚 +1';
  }
  lastFishingDoubleCatch = null;

  modal.style.display = 'flex';
  modal.classList.remove('fish-catch-pop');
  void (modal as HTMLElement).offsetWidth; // リフロー強制でアニメーションを再生させる
  modal.classList.add('fish-catch-pop');

  const closeBtn = document.getElementById('btn-fish-catch-close');
  let closed = false;
  const doClose = () => {
    if (closed) return;
    closed = true;
    // 2026/12/26修正(周CZ): 表示中にセーブが置き換わっていたら、共有の
    // カットイン要素には触らず(新しい冒険で釣り直している最中かもしれない)、
    // 自分のリスナーだけ片付けて通知・完了処理を持ち込まない
    if (cutinGeneration !== fishingStateGeneration) {
      if (closeBtn) closeBtn.removeEventListener('click', doClose);
      return;
    }
    modal.style.display = 'none';
    if (closeBtn) closeBtn.removeEventListener('click', doClose);
    // 2026/12/09 修正(実機動画の順序バグ): 結果ダイアログを閉じてから
    // レシピ通知→鮮度の案内→待機プロンプト の順に出す
    fishCatchPresentationOpen = false;
    flushFishRecipeNotices();
    showFishSpoilHintOnce();
    if (onClose) onClose();
  };
  // 2026/12/13 変更(実機指摘): 結果表示は勝手に消さない。
  // 「つづける」ボタンを押すまで残す
  if (closeBtn) closeBtn.addEventListener('click', doClose);
}

/** 釣り場の目印(常時表示のビルボード。値引きシールと同じCanvasテクスチャ方式) */
function buildFishingSpotMarker() {
  const group = new THREE.Group();

  // ウキ(赤と白の球体)
  const redMat = new THREE.MeshStandardMaterial({ color: 0xee3333, roughness: 0.4 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 });
  
  const topHalf = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 16, 0, Math.PI * 2, 0, Math.PI / 2), redMat);
  topHalf.position.y = 0;
  
  const bottomHalf = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), whiteMat);
  bottomHalf.position.y = 0;

  // 上の棒
  const stickMat = new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.8 });
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.25, 8), stickMat);
  stick.position.y = 0.25;

  group.add(topHalf);
  group.add(bottomHalf);
  group.add(stick);

  // 波紋 (水面近くのリング)
  const rippleGeom = new THREE.RingGeometry(0.3, 0.35, 32);
  const rippleMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, side: THREE.DoubleSide });
  const ripple = new THREE.Mesh(rippleGeom, rippleMat);
  ripple.rotation.x = -Math.PI / 2;
  ripple.position.y = -0.1;
  group.add(ripple);

  return group;
}

// 釣り桟橋 (2026/08/05 追加): これまで砂浜にマーカーが1つ浮いているだけだったのを、
// 水面へ張り出す木製の桟橋+柵+木箱+ランタンのある「ちゃんとした釣り場」に作り替えた。
const FISHING_DOCK_START = { x: -9.5, z: 8.5 }; // 砂浜側の付け根
const FISHING_DOCK_END   = { x: -13.5, z: 12.0 }; // 水面に張り出す先端
{
  const dx = FISHING_DOCK_END.x - FISHING_DOCK_START.x;
  const dz = FISHING_DOCK_END.z - FISHING_DOCK_START.z;
  const dock = buildFishingDock(Math.hypot(dx, dz));
  dock.position.set(FISHING_DOCK_START.x, 0, FISHING_DOCK_START.z);
  dock.rotation.y = Math.atan2(dx, dz);
  islandScene.add(dock);
}

/**
 * 釣り場まわりの追加装飾 (2026/08/16 追加)。
 * 「釣り堀のところをもっと工夫してほしい」との要望を受け、桟橋1本だけだった
 * 釣り場の付け根に、働く漁港らしい木箱+浮き球や干し網、釣り待ちのあいだ
 * ひと休みできるパラソル席、彩りの花壇を足して雰囲気を厚くした。
 * ステージ6(漁村)用に作ったプロップ(models-scenery.js)を再利用している。
 */
// 2026/08/16 修正(たくあんたく報告): 「島にものが多い」との要望を受け、上記の
// 木箱・浮き球・干し網・パラソル席・花壇の追加装飾は一旦すべて削除。将来
// デコレーションシステムを導入する予定のため、それまでは保留とする。
// (釣り場のマーカー自体は機能に必要なため残す)

const FISHING_POS = {
  x: FISHING_DOCK_START.x + (FISHING_DOCK_END.x - FISHING_DOCK_START.x) * 0.78,
  z: FISHING_DOCK_START.z + (FISHING_DOCK_END.z - FISHING_DOCK_START.z) * 0.78,
}; // 桟橋の先寄りに立って釣る(ダイヤショップ(-4.3,-4.2)・タケオ(-2.2,4.8)から十分離れている)
// (島の釣り場マーカーは廃止。下の「釣りの見た目」ブロックのウキ/竿/さざ波に置き換えた)

// 2026/08/17 追加: 線分(a→b)上でpに最も近い点を返す。distanceToSegment()の
// 距離計算と、桟橋レールへのスナップ処理(closestPointOnSegmentを直接使う側)の
// 両方から共通で使う。
function closestPointOnSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const abx = bx - ax, abz = bz - az;
  const abLenSq = abx * abx + abz * abz;
  let t = abLenSq > 0 ? ((px - ax) * abx + (pz - az) * abz) / abLenSq : 0;
  t = Math.max(0, Math.min(1, t));
  return { x: ax + abx * t, z: az + abz * t };
}
function distanceToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const c = closestPointOnSegment(px, pz, ax, az, bx, bz);
  return Math.hypot(px - c.x, pz - c.z);
}

/**
 * 2026/08/11 修正(重要バグ): 桟橋の先端(FISHING_DOCK_END, FISHING_POS)が
 * ISLAND_RADIUSの外側にあり、通常の境界判定(原点からの距離で強制的に
 * 押し戻す処理)にひっかかって、プレイヤーが桟橋の途中までしか歩けず釣り場に
 * 一生たどり着けない「見えない壁」状態になっていた。
 * 桟橋の上にいる時だけはISLAND_RADIUSの外に出ることを許可し、桟橋という
 * 一本道の上だけ島の外(海上)へ張り出せるようにする。
 * 判定用の線分の起点は、桟橋の付け根(FISHING_DOCK_START)そのものだと
 * ISLAND_RADIUSの外側になってしまい、島の内側から桟橋への切り替わり地点に
 * 隙間ができて結局そこで止まってしまうため、確実にISLAND_RADIUSの内側まで
 * 食い込む地点を起点にする。
 * 2026/08/16 修正(重要バグ・再発): この「島の内側へ少し伸ばした地点」が
 * 固定で3ユニット分しか内側に伸びておらず、当時(ISLAND_RADIUS=11.0)は
 * 十分だったが、08/15に「島が広すぎる」との理由でISLAND_RADIUSを8.5へ
 * 縮小した際にこの値を見直していなかったため、島の可動域(半径8.5)と
 * 桟橋の可動域(起点が半径9.75)の間に再び隙間ができ、釣り場だけでなく
 * 同じしくみで作った港の桟橋(船)にも同種の「見えない壁」が生じていた。
 * ISLAND_RADIUSを基準に動的に計算し、常に可動域へ確実に食い込むようにする。
 * 2026/09/01 修正: ISLAND_RADIUSが固定値からgetCurrentIslandRadius()(フェーズ制)に
 * 変わったため、ここもそれに合わせて呼び出すよう変更。
 */
function computeDockApproachStart(dockRootPos: { x: number; z: number }) {
  const len = Math.hypot(dockRootPos.x, dockRootPos.z) || 1;
  const targetDist = Math.max(0, getCurrentIslandRadius() - 1.0); // 通常可動域へ1ユニット食い込ませて隙間をなくす
  return {
    x: dockRootPos.x / len * targetDist,
    z: dockRootPos.z / len * targetDist,
  };
}

const FISHING_DOCK_APPROACH_START = computeDockApproachStart(FISHING_DOCK_START);
function isOnFishingDock(x: number, z: number) {
  return distanceToSegment(
    x, z,
    FISHING_DOCK_APPROACH_START.x, FISHING_DOCK_APPROACH_START.z,
    FISHING_DOCK_END.x, FISHING_DOCK_END.z
  ) <= 0.9;
}

/**
 * 港の桟橋(船・ステージ選択への入口)も、船の位置(PORT_POS)がISLAND_RADIUSの
 * 外側にあり釣り場とまったく同じ原因で「船まで歩いて行けない」状態になっていた
 * (2026/08/16 修正・重要バグ)。釣り桟橋と同じ考え方で専用の許可レーンを作る。
 */
const PORT_DOCK_END = (() => {
  const len = Math.hypot(PORT_POS.x, PORT_POS.z) || 1;
  return {
    x: PORT_POS.x / len * (len + 3.5), // 船本体まで確実にカバーするよう沖側へ少し伸ばす
    z: PORT_POS.z / len * (len + 3.5),
  };
})();
const PORT_DOCK_APPROACH_START = computeDockApproachStart(PORT_POS);
function isOnPortDock(x: number, z: number) {
  return distanceToSegment(
    x, z,
    PORT_DOCK_APPROACH_START.x, PORT_DOCK_APPROACH_START.z,
    PORT_DOCK_END.x, PORT_DOCK_END.z
  ) <= 0.9;
}

/**
 * 2026/09/01 追加: FISHING_DOCK_APPROACH_START/PORT_DOCK_APPROACH_STARTは
 * 読み込み時に一度だけgetCurrentIslandRadius()の値で計算されるconstなので、
 * ステージクリアで島の可動範囲フェーズが切り替わっても自動では追従しない。
 * refreshIslandBoundary()(island-scene.ts)からフェーズ切り替え時に呼んでもらい、
 * 既存のオブジェクトのx/zをその場で書き換える(再代入すると他ファイルが握っている
 * 参照が古いままになるため、プロパティ上書きにしている)。
 */
function updateDockApproachPoints(): void {
  const fishing = computeDockApproachStart(FISHING_DOCK_START);
  FISHING_DOCK_APPROACH_START.x = fishing.x;
  FISHING_DOCK_APPROACH_START.z = fishing.z;
  const port = computeDockApproachStart(PORT_POS);
  PORT_DOCK_APPROACH_START.x = port.x;
  PORT_DOCK_APPROACH_START.z = port.z;
}
window.updateDockApproachPoints = updateDockApproachPoints;

// =====================================================================
// 釣りの見た目 (2026/10 追加)
// 旧: 桟橋の上に大きな赤白のウキ(マーカー)が直置きされ、竿も糸も無く「ウキだけ浮いている」見た目だった。
// 新: ①ウキは小さくして、桟橋の先の「海」へ投げ入れる ②投げている間は手に竿を持つ
//     ③竿先からウキまで糸を張る ④釣れたら魚が水面から跳ねて桟橋に飛び込み、そのあとカットインを出す
//     ⑤何もしていない時は、釣り場の水面にさざ波だけを出して「ここで釣れるよ」の目印にする
// ウキ・竿・糸・さざ波・魚のモデルはすべてこのブロックの中だけで完結している(迷路の釣りゲートは
// 従来どおり buildFishingSpotMarker/animateFishingCastArc を使うので影響なし)。
// =====================================================================
const FISHING_WATER_Y = -0.08; // 島の海面の高さ(island-scene.tsのwaterと同じ)
const FISHING_CAST_TARGET = (() => {
  // 桟橋の先端のさらに沖(海の上)を、ウキの落ちる場所にする
  const dx = FISHING_DOCK_END.x - FISHING_DOCK_START.x;
  const dz = FISHING_DOCK_END.z - FISHING_DOCK_START.z;
  const len = Math.hypot(dx, dz) || 1;
  return { x: FISHING_DOCK_END.x + dx / len * 2.6, z: FISHING_DOCK_END.z + dz / len * 2.6 };
})();
const FISHING_BOBBER_REST_Y = FISHING_WATER_Y + 0.045; // ウキは半分だけ水に浸かる高さ

/** 小さな赤白のウキ(アンテナ付き) */
function buildFishingBobber(): any {
  const g = new THREE.Group();
  const red   = new THREE.MeshStandardMaterial({ color: 0xee3333, roughness: 0.4 });
  const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 });
  const dark  = new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.8 });
  g.add(new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10, 0, Math.PI * 2, 0, Math.PI / 2), red));
  g.add(new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), white));
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.16, 6), dark);
  stick.position.y = 0.11;
  g.add(stick);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 6), red);
  tip.position.y = 0.2;
  g.add(tip);
  return g;
}
const fishingBobber = buildFishingBobber();
fishingBobber.visible = false;
islandScene.add(fishingBobber);

/** 釣り場の水面のさざ波(2本の輪が交互に広がる) */
function makeFishingRipple(): any {
  const m = new THREE.Mesh(
    new THREE.RingGeometry(0.22, 0.27, 32),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.set(FISHING_CAST_TARGET.x, FISHING_WATER_Y + 0.015, FISHING_CAST_TARGET.z);
  islandScene.add(m);
  return m;
}
const fishingSpotRipples = [makeFishingRipple(), makeFishingRipple()];

/**
 * つりざお。プレイヤー(0.42倍で表示)の右手にぶら下げる子オブジェクトなので、長さはプレイヤーの
 * ローカル単位。tip(先端)までの長さ=FISHING_ROD_TIP_Y。回転は x軸(上下の傾き)だけを動かす。
 */
const FISHING_ROD_TIP_Y = 1.8;
function buildFishingRodModel(): any {
  const g = new THREE.Group();
  const bamboo = new THREE.MeshStandardMaterial({ color: 0xc49a4a, flatShading: true, roughness: 0.7 });
  const gripM  = new THREE.MeshStandardMaterial({ color: 0x5a3a20, flatShading: true, roughness: 0.9 });
  const steel  = new THREE.MeshStandardMaterial({ color: 0xaaaaaa, flatShading: true, metalness: 0.4, roughness: 0.5 });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.032, 2.1, 6), bamboo);
  shaft.position.y = 2.1 / 2 - 0.3;
  g.add(shaft);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.5, 8), gripM);
  grip.position.y = -0.02;
  g.add(grip);
  const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.06, 10), steel);
  reel.rotation.z = Math.PI / 2;
  reel.position.set(0.08, 0.14, 0);
  g.add(reel);
  // 2026/12/09 追加: 段階で色を変えられるよう材質を保持する(2段階目=青い竿+銀リール、3段階目=金色の竿)
  g.userData.shaftMat = bamboo;
  g.userData.reelMat = steel;
  return g;
}

/**
 * 竿の見た目を段階に合わせる (2026/12/09 追加、ユーザー承認)。
 * 1段階目=竹色、2段階目=青い竿+銀のリール、3段階目=金色の竿+光る糸。
 */
function applyFishingRodTierVisual(tier: number): void {
  const rod = FISHING_ROD_TIERS[tier];
  if (!rod || typeof fishingRod === 'undefined') return;
  const shaftMat = fishingRod.userData?.shaftMat;
  const reelMat = fishingRod.userData?.reelMat;
  if (shaftMat) {
    shaftMat.color.setHex(rod.rodColor);
    shaftMat.metalness = tier >= 3 ? 0.65 : 0.0;
    shaftMat.roughness = tier >= 3 ? 0.35 : 0.7;
    shaftMat.emissive?.setHex(tier >= 3 ? 0x664d00 : 0x000000);
  }
  if (reelMat) {
    reelMat.color.setHex(rod.reelColor);
    reelMat.metalness = tier >= 2 ? 0.8 : 0.4;
    reelMat.roughness = tier >= 2 ? 0.25 : 0.5;
  }
  if (typeof fishingLine !== 'undefined' && fishingLine.material) {
    fishingLine.material.color.setHex(rod.lineColor);
    fishingLine.material.opacity = tier >= 3 ? 1 : 0.9; // 3段階目は光る糸として明るくする
  }
}
window.applyFishingRodTierVisual = applyFishingRodTierVisual;
const fishingRod = buildFishingRodModel();
fishingRod.userData.isFishingRod = true;
fishingRod.position.set(0.48, 0.42, 0.1); // 右手のあたり
fishingRod.rotation.x = 1.0;
fishingRod.visible = false;
islandPlayer.add(fishingRod);

/** 竿先 → ウキ(または跳ねる魚)へ張る糸。少したるませた折れ線 */
const FISHING_LINE_SEG = 12;
const fishingLineGeo = new THREE.BufferGeometry();
fishingLineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((FISHING_LINE_SEG + 1) * 3), 3));
const fishingLine = new THREE.Line(fishingLineGeo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 }));
fishingLine.frustumCulled = false;
fishingLine.visible = false;
islandScene.add(fishingLine);

const _fishingTip = new THREE.Vector3();
function ensureFishingRodAttached(): void {
  if (fishingRod.parent === islandPlayer) return;
  // 装備変更やセーブロード後に親が差し替わっても、竿のローカル座標を保ったまま
  // 主人公へ戻す。通常は rebuildTrainerVisual の保護分岐で発生しない安全弁。
  if (fishingRod.parent) fishingRod.parent.remove(fishingRod);
  islandPlayer.add(fishingRod);
}
function getFishingRodTipWorld(): any {
  ensureFishingRodAttached();
  islandPlayer.updateMatrixWorld(true);
  _fishingTip.set(0, FISHING_ROD_TIP_Y, 0);
  fishingRod.localToWorld(_fishingTip);
  return _fishingTip;
}

/** 魚1匹の3Dモデル(鼻先が+x向き、全長およそ1.06)。色・太さ・もようは FISH_LOOKS のレシピから作る */
function buildFish3D(speciesName: string): any {
  const L: FishLook = FISH_LOOKS[speciesName] || FISH_LOOKS['アジ']!;
  const g = new THREE.Group();
  const mat = (c: string) => new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.55 });
  const halfL = 0.42;
  // ヒラメは平たい体(横に広く縦に薄い)、それ以外は縦長のしずく形
  const halfH = L.flat ? L.h * 0.0069 * 0.3 : L.h * 0.0069;
  const halfW = L.flat ? L.h * 0.0069 : L.h * 0.0069 * 0.75;

  if (L.flat) { // ふちヒレ
    const frill = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8), mat(L.fin));
    frill.scale.set(halfL * 1.04, halfH * 0.7, halfW * 1.22);
    g.add(frill);
  }
  const top = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(L.back));
  top.scale.set(halfL, halfH, halfW);
  g.add(top);
  const bottom = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat(L.belly));
  bottom.scale.set(halfL, halfH, halfW);
  g.add(bottom);

  // 尾びれ(体の後ろ側の縦長ひし形)
  const tailH = L.tailH * 0.0075;
  const tail = new THREE.Mesh(new THREE.ConeGeometry(tailH, 0.24, 4), mat(L.fin));
  tail.rotation.z = -Math.PI / 2; // とがった先を体側(+x)へ向ける
  tail.scale.z = L.flat ? 0.5 : 0.22;
  tail.position.set(-halfL - 0.1, 0, 0);
  g.add(tail);

  // 背びれ・胸びれ
  if (L.dorsalH > 0 && !L.flat) {
    const dorsal = new THREE.Mesh(new THREE.ConeGeometry(0.05, L.dorsalH * 0.0075 * 2.2, 4), mat(L.fin));
    dorsal.scale.z = 0.25;
    dorsal.rotation.z = 0.5; // 少し後ろへ倒す
    dorsal.position.set(0.0, halfH * 0.95 + L.dorsalH * 0.0075, 0);
    g.add(dorsal);
  }
  [-1, 1].forEach(s => {
    const pec = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.14, 4), mat(L.fin));
    pec.scale.z = 0.25;
    pec.rotation.z = 2.2;
    pec.rotation.x = s * 0.5;
    pec.position.set(0.1, -halfH * 0.35, s * halfW * 0.85);
    g.add(pec);
  });

  // もよう
  const accentM = mat(L.accentColor);
  if (L.accent === 'stripe' || L.accent === 'line') {
    const band = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 6), accentM);
    const thick = L.accent === 'stripe' ? 0.14 : 0.06;
    band.scale.set(halfL * 1.002, halfH * thick, halfW * 1.02);
    band.position.y = L.accent === 'stripe' ? 0 : halfH * 0.12;
    g.add(band);
  } else if (L.accent === 'spots' || L.accent === 'bands') {
    const xs = [0.2, 0.08, -0.06, -0.2, -0.3];
    xs.forEach((x, i) => {
      const dot = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), accentM);
      const r = halfH * (L.flat ? 0.9 : 0.16);
      const bandy = L.accent === 'bands';
      dot.scale.set(bandy ? r * 0.5 : r, r * 0.45, bandy ? r * 2.2 : r);
      const k = Math.sqrt(Math.max(0, 1 - (x / halfL) * (x / halfL)));
      const side = (i % 2 === 0 ? 1 : -1) * halfW * 0.4;
      dot.position.set(x, halfH * k * 0.97, side);
      g.add(dot);
    });
  }

  // 目
  const white = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true });
  const pupil = new THREE.MeshStandardMaterial({ color: 0x1a1210, flatShading: true });
  const eyeR = Math.max(0.028, halfH * 0.22);
  const eyeSpots: Array<[number, number, number]> = L.flat
    ? [[0.3, halfH * 0.9, halfW * 0.28], [0.3, halfH * 0.9, -halfW * 0.28]]
    : [[0.3, halfH * 0.35, halfW * 0.62], [0.3, halfH * 0.35, -halfW * 0.62]];
  eyeSpots.forEach(([x, y, z]) => {
    const e = new THREE.Mesh(new THREE.SphereGeometry(eyeR, 8, 8), white);
    e.position.set(x, y, z);
    g.add(e);
    const p = new THREE.Mesh(new THREE.SphereGeometry(eyeR * 0.55, 6, 6), pupil);
    p.position.set(x + eyeR * 0.35, y, z + Math.sign(z) * eyeR * 0.45);
    g.add(p);
  });
  g.userData.flat = !!L.flat;
  return g;
}
window.buildFish3D = buildFish3D;

function disposeFishObject(obj: any): void {
  if (!obj) return;
  if (obj.parent) obj.parent.remove(obj);
  // 2026/12/16 修正(モーション点検ループ41): material.dispose() は
  // テクスチャを解放しない。現行の魚モデルは色だけの素材だが、同系統の
  // 破棄漏れを再発させないよう形状・素材・テクスチャを集めてから破棄
  // する(共有は二重破棄しない)
  const geometries = new Set<any>();
  const materials = new Set<any>();
  const textures = new Set<any>();
  obj.traverse((o: any) => {
    if (o.geometry) geometries.add(o.geometry);
    if (!o.material) return;
    (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: any) => {
      if (!m) return;
      materials.add(m);
      Object.values(m).forEach((value: any) => {
        if (value && value.isTexture) textures.add(value);
      });
    });
  });
  geometries.forEach((geometry: any) => geometry.dispose?.());
  textures.forEach((texture: any) => texture.dispose?.());
  materials.forEach((material: any) => material.dispose?.());
}

/** 魚の実寸(世界の長さ)。マグロ120cmで約0.8、イワシ10cmで約0.35 */
function fishWorldLength(sizeCm: number): number {
  return 0.3 + 0.5 * Math.pow(Math.min(1, Math.max(0, sizeCm) / 120), 0.6);
}

/** 釣りの効果音を鳴らす(SFXが無い/該当音が無い環境でも落ちないようにする) */
function playFishSfx(name: string, ...args: any[]): void {
  if (typeof SFX !== 'undefined' && typeof SFX[name] === 'function') SFX[name](...args);
}

/** 水しぶき(輪+しぶき粒)+水音。見た目だけの一時オブジェクトで、終わったら自分で片付ける */
function spawnFishingSplash(x: number, z: number, power = 1): void {
  playFishSfx('fishSplash', power);
  const objs: any[] = [];
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.12, 0.17, 28),
    // 出現瞬間に不透明度0.8でポップしないよう0で作り、更新側で上げる
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(x, FISHING_WATER_Y + 0.02, z);
  islandScene.add(ring);
  objs.push(ring);
  const drops: Array<{ m: any; vx: number; vy: number; vz: number }> = [];
  const n = Math.round(7 * power);
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.03 * (0.7 + 0.5 * power / 2), 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xdff6ff, transparent: true, opacity: 0 }));
    m.position.set(x, FISHING_WATER_Y + 0.03, z);
    islandScene.add(m);
    objs.push(m);
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.6;
    const sp = 0.35 + Math.random() * 0.45 * power;
    drops.push({ m, vx: Math.cos(a) * sp, vy: 1.4 + Math.random() * 1.0 * power, vz: Math.sin(a) * sp });
  }
  const cleanup = () => {
    fishingAnimCleanups.delete(cleanup);
    objs.forEach(o => {
      if (o.parent) o.parent.remove(o);
      if (o.geometry) o.geometry.dispose();
      const materials = Array.isArray(o.material) ? o.material : [o.material];
      materials.forEach((material: any) => material && material.dispose());
    });
  };
  fishingAnimCleanups.add(cleanup);
  const DUR = 700;
  let elapsedMs = 0;
  let lastAt = (typeof performance !== 'undefined' ? performance.now() : Date.now());
  (function step() {
    const nowAt = performance.now();
    // 縦持ち・メニュー凍結中は進めない(タブ復帰でも跳ばない)
    elapsedMs += isFishingPresentationHeld() ? 0 : Math.min(100, Math.max(0, nowAt - lastAt));
    lastAt = nowAt;
    const t = elapsedMs / DUR;
    if (t >= 1) {
      cleanup();
      return;
    }
    const s = 1 + t * 5 * power;
    ring.scale.set(s, s, s);
    // 出現側も短い包絡を掛ける(最大0.8/1・700ms・軌跡は不変)
    const splashFadeInRaw = Math.min(1, t / 0.15);
    const splashFadeIn = splashFadeInRaw * splashFadeInRaw * (3 - 2 * splashFadeInRaw);
    // 消える側も両端速度0の包絡(ループ27。700ms・最大0.8・中点0.4は不変)
    const splashFadeOutRaw = Math.max(0, Math.min(1, 1 - t));
    const splashFadeOut = splashFadeOutRaw * splashFadeOutRaw * (3 - 2 * splashFadeOutRaw);
    ring.material.opacity = 0.8 * splashFadeOut * splashFadeIn;
    const sec = t * DUR / 1000;
    // (1-t^2) は終端で明るさの速度が-2と跳ぶため、最後の20%だけ
    // 両端速度0の尾を掛ける(ループ27。中点0.75・t=0.8の0.36は不変)
    const dropTailRaw = Math.max(0, Math.min(1, (t - 0.8) / 0.2));
    const dropTail = 1 - dropTailRaw * dropTailRaw * (3 - 2 * dropTailRaw);
    drops.forEach(d => {
      d.m.position.set(x + d.vx * sec, FISHING_WATER_Y + 0.03 + d.vy * sec - 4.9 * sec * sec, z + d.vz * sec);
      d.m.material.opacity = (1 - t * t) * dropTail * splashFadeIn;
    });
    scheduleFishingAnimation(step);
  })();
}

/**
 * でんせつのつりざおの虹色の光 (2026/12/09 追加)。釣り上げの瞬間に、
 * 虹色の粒が水面から舞い上がる短い演出。新規素材は使わず既存の粒表現で作る。
 */
function spawnFishingRainbowSparkle(x: number, z: number): void {
  const RAINBOW = [0xff5c5c, 0xffa53a, 0xffe14d, 0x6fe07a, 0x4dc3ff, 0x8a7dff, 0xff7ad9];
  const objs: any[] = [];
  const parts: Array<{ m: any; vx: number; vy: number; vz: number; spin: number }> = [];
  for (let i = 0; i < 21; i++) {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(0.035, 6, 6),
      new THREE.MeshBasicMaterial({ color: RAINBOW[i % RAINBOW.length], transparent: true, opacity: 0 })
    );
    m.position.set(x, FISHING_WATER_Y + 0.05, z);
    islandScene.add(m);
    objs.push(m);
    const a = (i / 21) * Math.PI * 2;
    const sp = 0.25 + Math.random() * 0.35;
    parts.push({ m, vx: Math.cos(a) * sp, vy: 1.8 + Math.random() * 1.2, vz: Math.sin(a) * sp, spin: 2 + Math.random() * 3 });
  }
  const cleanup = () => {
    fishingAnimCleanups.delete(cleanup);
    objs.forEach(o => {
      if (o.parent) o.parent.remove(o);
      if (o.geometry) o.geometry.dispose();
      const materials = Array.isArray(o.material) ? o.material : [o.material];
      materials.forEach((material: any) => material && material.dispose());
    });
  };
  fishingAnimCleanups.add(cleanup);
  const DUR = 900;
  let elapsedMs = 0;
  let lastAt = (typeof performance !== 'undefined' ? performance.now() : Date.now());
  (function step() {
    const nowAt = performance.now();
    elapsedMs += isFishingPresentationHeld() ? 0 : Math.min(100, Math.max(0, nowAt - lastAt));
    lastAt = nowAt;
    const t = elapsedMs / DUR;
    if (t >= 1) { cleanup(); return; }
    const sec = t * DUR / 1000;
    parts.forEach(p => {
      p.m.position.set(x + p.vx * sec, FISHING_WATER_Y + 0.05 + p.vy * sec - 3.2 * sec * sec, z + p.vz * sec);
      // 出現側も短い包絡を掛ける(最大1・900ms・軌跡は不変)
      const rainbowFadeInRaw = Math.min(1, t / 0.15);
      const rainbowFadeIn = rainbowFadeInRaw * rainbowFadeInRaw * (3 - 2 * rainbowFadeInRaw);
      // 水しぶきの粒と同じく最後の20%に両端速度0の尾を掛ける(ループ27)
      const rainbowTailRaw = Math.max(0, Math.min(1, (t - 0.8) / 0.2));
      const rainbowTail = 1 - rainbowTailRaw * rainbowTailRaw * (3 - 2 * rainbowTailRaw);
      p.m.material.opacity = (1 - t * t) * rainbowTail * rainbowFadeIn;
      const s = 1 + Math.sin(sec * p.spin * Math.PI) * 0.3;
      p.m.scale.set(s, s, s);
    });
    scheduleFishingAnimation(step);
  })();
}
window.spawnFishingRainbowSparkle = spawnFishingRainbowSparkle;

// ---- 釣りの演出の状態 ----
interface FishingReel {
  kind: 'success' | 'fail';
  start: number;
  from: { x: number; y: number; z: number }; // 遷移直前のウキ位置(開始位置の跳び防止)
  fish: any;                                     // 'success' のときの魚モデル
  land: { x: number; z: number; y: number };     // 魚が飛び込む桟橋上の位置
  yaw: number;
  scale: number;
  landPitch: number;                             // ジャンプ終端のピッチ(rotation.z)。着地ブレンドの開始値
}
let fishingCast: { start: number; dur: number; from: { x: number; y: number; z: number } } | null = null;
/**
 * 釣り演出の仮想時計(2026/12/16 追加・モーション点検ループ15)。
 * updateFishingIdle(dt) の dt 積算でだけ進む。メニュー中は通常分岐が
 * 呼ばれず(アタリ中だけ例外で進む)、縦持ち中は main が止まるため、
 * 投げ・リールがメニュー凍結・縦持ちと食い違わない。初期値は実時刻に
 * 合わせ、クールダウン等の比較が従来とずれないようにする。
 * 投げ時間・着水点・待ち・判定は不変。
 */
let fishingVirtualMs = (typeof performance !== 'undefined' ? performance.now() : Date.now());
/** 縦持ち・タブ非表示中は待ちを消費しないタイマー。menuHold=true なら
 *  メニュー表示中(アタリのリング表示中を除く)も繰り延べる。 */
function scheduleFishingHeldTimeout(fn: () => void, waitMs: number, menuHold = false): { cancel: () => void } {
  const extraHold = menuHold
    ? () => typeof isIslandMenuOpen === 'function' && isIslandMenuOpen()
        && (typeof fishingState === 'undefined' || fishingState !== 'bite')
    : undefined;
  const schedule = (window as any).scheduleHeldTimeout;
  if (typeof schedule === 'function') return schedule(fn, waitMs, extraHold);
  const id = setTimeout(fn, waitMs);
  return { cancel: () => clearTimeout(id) };
}
/** 水しぶき等の独立rAF演出を止める条件(縦持ち・メニュー凍結) */
function isFishingPresentationHeld(): boolean {
  if ((window as any).isPortraitOrientationBlocked?.()) return true;
  return typeof isIslandMenuOpen === 'function' && isIslandMenuOpen()
    && (typeof fishingState === 'undefined' || fishingState !== 'bite');
}
let fishingReel: FishingReel | null = null;
const FISH_CAST_MS = 600;
const FISH_JUMP_MS = 850;  // 水面から桟橋に飛び込むまで
const FISH_FLOP_MS = 700;  // 桟橋でピチピチする時間(この途中でカットインに切り替わる)
const FISH_FAIL_MS = 380;  // 逃げられた時にウキが竿先へ戻る時間

/* ---------------------------------------------------------
   釣りカメラ (2026/12/17 追加・ユーザー要望)
   竿を投げたら、投げた先のウキが見えるようカメラ位置と注視点を
   ウキ側へ寄せ、魚が上がってきたら元の構図へ戻す。島の桟橋・
   海上・迷路の釣りゲートで同じ寄り量の計算を使う。
   「画面のゆれ」を弱く／なしにした人と reduced-motion の人には
   寄り量そのものを小さくし、移動も少し長くかける。急に跳ばない
   よう、開始と終了の速度が0になる曲線で寄せる。
   待ち時間・当たり判定・魚の抽選・報酬・セーブ形式は変えない。
--------------------------------------------------------- */
interface FishingCameraTransition {
  amount: number;
  from: number;
  to: number;
  elapsedMs: number;
  durationMs: number;
}
interface FishingCameraShift {
  posX: number; posY: number; posZ: number;
  lookX: number; lookY: number; lookZ: number;
}
function createFishingCameraTransition(): FishingCameraTransition {
  return { amount: 0, from: 0, to: 0, elapsedMs: 0, durationMs: 1 };
}
function fishingCameraShakeScale(): number {
  const scale = (typeof window !== 'undefined' && typeof (window as any).getScreenShakeScale === 'function')
    ? (window as any).getScreenShakeScale() : 1;
  return Number.isFinite(scale) ? Math.max(0, Math.min(1, scale)) : 1;
}
function fishingCameraReducedMotion(): boolean {
  return typeof matchMedia !== 'undefined'
    && matchMedia('(prefers-reduced-motion: reduce)').matches;
}
/** 寄り量の目標。ゆれなし・reduced-motion では小さく寄せるだけにする */
function fishingCameraTargetAmount(active: boolean, shakeScale: number, reducedMotion: boolean): number {
  if (!active) return 0;
  if (reducedMotion) return shakeScale <= 0 ? 0.12 : 0.18;
  if (shakeScale <= 0) return 0.35;
  if (shakeScale < 1) return 0.65;
  return 1;
}
function fishingCameraDurationMs(baseMs: number, shakeScale: number, reducedMotion: boolean): number {
  if (reducedMotion) return Math.max(baseMs, 1150);
  if (shakeScale <= 0) return Math.max(baseMs, 1050);
  if (shakeScale < 1) return Math.max(baseMs, 1000);
  return baseMs;
}
/**
 * 寄り量を1フレーム進める。dt=0 の間は進めない(メニュー・場面停止と
 * そろえるため)。目標が変わった瞬間も現在値から寄せ直すので跳ばない。
 */
function stepFishingCameraTransition(
  state: FishingCameraTransition, active: boolean, dt: number, baseDurationMs: number,
): number {
  const shakeScale = fishingCameraShakeScale();
  const reducedMotion = fishingCameraReducedMotion();
  const target = fishingCameraTargetAmount(active, shakeScale, reducedMotion);
  const durationMs = fishingCameraDurationMs(baseDurationMs, shakeScale, reducedMotion);
  if (Math.abs(target - state.to) > 0.0001
    || (state.elapsedMs < state.durationMs && Math.abs(durationMs - state.durationMs) > 1)) {
    state.from = state.amount;
    state.to = target;
    state.elapsedMs = 0;
    state.durationMs = Math.max(1, durationMs);
  }
  if (dt > 0 && state.elapsedMs < state.durationMs) {
    state.elapsedMs = Math.min(state.durationMs, state.elapsedMs + Math.min(0.05, dt) * 1000);
    const u = state.elapsedMs / state.durationMs;
    const e = u * u * (3 - 2 * u);
    state.amount = state.from + (state.to - state.from) * e;
  }
  if (state.elapsedMs >= state.durationMs) state.amount = state.to;
  return state.amount;
}
function resetFishingCameraTransition(state: FishingCameraTransition): void {
  state.amount = 0;
  state.from = 0;
  state.to = 0;
  state.elapsedMs = 0;
  state.durationMs = 1;
}
/** 通常構図から、ウキ側へ寄せた構図までの移動量を作る */
function fishingCameraShiftFor(
  normalPos: { x: number; y: number; z: number },
  normalLook: { x: number; y: number; z: number },
  focus: { x: number; y: number; z: number },
  posShare: number,
  lookShare: number,
): FishingCameraShift {
  return {
    posX: (focus.x - normalPos.x) * posShare,
    posY: (focus.y - normalPos.y) * posShare,
    posZ: (focus.z - normalPos.z) * posShare,
    lookX: (focus.x - normalLook.x) * lookShare,
    lookY: (focus.y - normalLook.y) * lookShare,
    lookZ: (focus.z - normalLook.z) * lookShare,
  };
}
function fishingCameraApplyShift(
  normalPos: { x: number; y: number; z: number },
  normalLook: { x: number; y: number; z: number },
  shift: FishingCameraShift,
  amount: number,
): { pos: { x: number; y: number; z: number }; look: { x: number; y: number; z: number } } {
  return {
    pos: {
      x: normalPos.x + shift.posX * amount,
      y: normalPos.y + shift.posY * amount,
      z: normalPos.z + shift.posZ * amount,
    },
    look: {
      x: normalLook.x + shift.lookX * amount,
      y: normalLook.y + shift.lookY * amount,
      z: normalLook.z + shift.lookZ * amount,
    },
  };
}
if (typeof window !== 'undefined') {
  (window as any).createFishingCameraTransition = createFishingCameraTransition;
  (window as any).stepFishingCameraTransition = stepFishingCameraTransition;
  (window as any).resetFishingCameraTransition = resetFishingCameraTransition;
  (window as any).fishingCameraShiftFor = fishingCameraShiftFor;
  (window as any).fishingCameraApplyShift = fishingCameraApplyShift;
}

// 島の桟橋用。投げた瞬間の通常構図を基準に移動量を固定する。
// 中断して歩き出した後に、固定したウキ位置へカメラが引っ張られないため。
const islandFishingCameraTransition = createFishingCameraTransition();
let islandFishingCameraShift: FishingCameraShift = {
  posX: 0, posY: 0, posZ: 0, lookX: 0, lookY: 0, lookZ: 0,
};
function beginIslandFishingCameraFocus(): void {
  const camDistanceScale = (typeof window !== 'undefined'
    && typeof (window as any).getCameraDistanceScale === 'function')
    ? (window as any).getCameraDistanceScale() : 1;
  const normalPos = {
    x: islandPlayer.position.x,
    y: islandPlayer.position.y + 3.2 * camDistanceScale,
    z: islandPlayer.position.z + 7.2 * camDistanceScale,
  };
  const normalLook = {
    x: islandPlayer.position.x,
    y: islandPlayer.position.y + 0.28,
    z: islandPlayer.position.z,
  };
  islandFishingCameraShift = fishingCameraShiftFor(
    normalPos,
    normalLook,
    { x: FISHING_CAST_TARGET.x, y: FISHING_BOBBER_REST_Y + 0.12, z: FISHING_CAST_TARGET.z },
    0.22,
    0.62,
  );
}
/**
 * 島カメラの通常構図へ釣りの寄りを重ねる。
 * 待機・アタリ中だけ寄せ、魚が上がる決着(landFishでidle)から戻す。
 * 結果カットインは従来どおり「つづける」まで残り、表示時間は変えない。
 */
function getIslandFishingCameraFrame(
  normalPos: { x: number; y: number; z: number },
  normalLook: { x: number; y: number; z: number },
  dt: number,
  held: boolean,
): { pos: { x: number; y: number; z: number }; look: { x: number; y: number; z: number }; amount: number } {
  const active = typeof fishingState !== 'undefined'
    && (fishingState === 'waiting' || fishingState === 'bite');
  const amount = stepFishingCameraTransition(
    islandFishingCameraTransition, active, held ? 0 : dt, 950);
  const frame = fishingCameraApplyShift(normalPos, normalLook, islandFishingCameraShift, amount);
  return { pos: frame.pos, look: frame.look, amount };
}
function resetIslandFishingCameraFocus(): void {
  // 島デコ終了などのsnapで呼ばれても、釣り待機中なら寄りを消さず
  // 現在の通常構図から寄り先を作り直して寄り切った状態へ合わせる。
  if (typeof fishingState !== 'undefined'
    && (fishingState === 'waiting' || fishingState === 'bite')) {
    beginIslandFishingCameraFocus();
    const target = fishingCameraTargetAmount(
      true, fishingCameraShakeScale(), fishingCameraReducedMotion());
    islandFishingCameraTransition.amount = target;
    islandFishingCameraTransition.from = target;
    islandFishingCameraTransition.to = target;
    islandFishingCameraTransition.elapsedMs = islandFishingCameraTransition.durationMs;
    return;
  }
  resetFishingCameraTransition(islandFishingCameraTransition);
  islandFishingCameraShift = { posX: 0, posY: 0, posZ: 0, lookX: 0, lookY: 0, lookZ: 0 };
}
if (typeof window !== 'undefined') {
  (window as any).getIslandFishingCameraFrame = getIslandFishingCameraFrame;
  (window as any).resetIslandFishingCameraFocus = resetIslandFishingCameraFocus;
}

/** 遷移直前のウキ位置。表示されていないときは着水点の静止位置を返す */
function currentFishingBobberPos(): { x: number; y: number; z: number } {
  if (fishingBobber.visible) {
    return { x: fishingBobber.position.x, y: fishingBobber.position.y, z: fishingBobber.position.z };
  }
  return { x: FISHING_CAST_TARGET.x, y: FISHING_BOBBER_REST_Y, z: FISHING_CAST_TARGET.z };
}

// 2026/12/15 修正(モーション点検): 投げ開始で主人公の向きが一瞬で跳んでいたため、
// 短時間で回す。竿先の初期位置は回り切った向きで計算する(beginFishingCast)。
let fishingFaceTurn: { from: number; to: number; start: number } | null = null;
const FISHING_FACE_TURN_MS = 220;

/** プレイヤーを釣り場の海の方へ向ける(ウキを投げる向きに竿が出るように) */
function faceFishingTarget(): void {
  const target = Math.atan2(
    FISHING_CAST_TARGET.x - islandPlayer.position.x,
    FISHING_CAST_TARGET.z - islandPlayer.position.z
  );
  let diff = target - islandPlayer.rotation.y;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  if (Math.abs(diff) < 0.02) {
    islandPlayer.rotation.y = target;
    fishingFaceTurn = null;
    return;
  }
  fishingFaceTurn = { from: islandPlayer.rotation.y, to: islandPlayer.rotation.y + diff, start: fishingVirtualMs };
}

/** 竿を振りかぶってウキを海へ投げる */
function beginFishingCast(): void {
  beginIslandFishingCameraFocus();
  faceFishingTarget();
  applyFishingRodTierVisual(fishingRodTier); // 2026/12/09: 段階に応じた竿の色・糸にする
  playFishSfx('fishCast');
  // ウキの出発点は従来どおり振りかぶり角度(1.9)の竿先で計算する
  // (投げの軌跡・待ち時間・判定は不変)。見た目の竿は下げた角度から
  // 包絡で育ちながら振りかぶりへ寄る(2026/12/16 修正・ループ14:
  // 以前は振りかぶり姿勢で二値出現していた)。
  fishingRod.rotation.x = 1.9;
  fishingRod.scale.setScalar(1);
  const facingBeforeTurn = islandPlayer.rotation.y;
  if (fishingFaceTurn) islandPlayer.rotation.y = fishingFaceTurn.to;
  const tip = getFishingRodTipWorld();
  islandPlayer.rotation.y = facingBeforeTurn;
  if (fishingRodEnv <= 0.001) {
    fishingRodTheta = FISHING_ROD_STOWED_THETA;
    fishingRod.rotation.x = FISHING_ROD_STOWED_THETA;
  }
  fishingRod.visible = true;
  applyFishingRodEnv();
  fishingCast = { start: fishingVirtualMs, dur: FISH_CAST_MS, from: { x: tip.x, y: tip.y, z: tip.z } };
  // ウキも竿の出し入れ包絡に追随させる(大きさ・出発位置)。包絡が尽きれば
  // 従来の軌跡そのものになる(投げ時間・着水点・判定は不変)。
  const envE = fishingRodEnv * fishingRodEnv * (3 - 2 * fishingRodEnv);
  const actualTip = getFishingRodTipWorld();
  fishingBobber.position.set(actualTip.x, actualTip.y, actualTip.z);
  fishingBobber.scale.setScalar(Math.max(0.001, envE));
  fishingBobber.visible = true;
}

/** 魚が水面から跳ねて桟橋へ飛び込む演出を始める。終わったらカットインを出す(onDone) */
function beginFishJump(catchInfo: { name: string; sizeCm: number }, onDone: () => void): void {
  const animationGeneration = fishingAnimGeneration;
  const fish = buildFish3D(catchInfo.name);
  const scale = fishWorldLength(catchInfo.sizeCm) / 1.06;
  fish.scale.set(scale, scale, scale);
  fish.rotation.order = 'YZX'; // 向き(y)→ピッチ(z)→ひねり(x) の順で効かせる
  // 2026/12/15 修正(モーション点検): 魚は遷移直前のウキ位置から跳ねる
  // (アタリで沈んだウキ位置から着水点へ跳ばない)。
  const reelFrom = currentFishingBobberPos();
  fish.position.set(reelFrom.x, reelFrom.y, reelFrom.z);
  islandScene.add(fish);

  // 着地点: プレイヤーの少し前。ただし必ず桟橋の板の上になるように線分へ寄せる
  const fx = Math.sin(islandPlayer.rotation.y), fz = Math.cos(islandPlayer.rotation.y);
  const wantX = islandPlayer.position.x + fx * 0.6, wantZ = islandPlayer.position.z + fz * 0.6;
  const onDock = closestPointOnSegment(wantX, wantZ,
    FISHING_DOCK_APPROACH_START.x, FISHING_DOCK_APPROACH_START.z, FISHING_DOCK_END.x, FISHING_DOCK_END.z);
  const land = { x: onDock.x, z: onDock.z, y: 0.12 };
  const yaw = Math.atan2(-(land.z - FISHING_CAST_TARGET.z), land.x - FISHING_CAST_TARGET.x);
  // ジャンプ終端(u=1)の進行方向ピッチ。放物線 y の微分は (land.y-from.y)-5.2、
  // 水平成分は始点→着地点の距離。着地側はこれを起点にピチピチ姿勢へ寄せる
  // (控えないと着地瞬間に rotation.z が約1rad跳んでいた)。
  const landPitch = Math.atan2((land.y - reelFrom.y) - 5.2,
    Math.hypot(land.x - reelFrom.x, land.z - reelFrom.z));

  fishingBobber.visible = false;
  fishingReel = { kind: 'success', start: fishingVirtualMs, from: reelFrom, fish, land, yaw, scale, landPitch };
  const cleanupFish = () => {
    fishingAnimCleanups.delete(cleanupFish);
    if (fishingReel && fishingReel.fish === fish) fishingReel = null;
    disposeFishObject(fish);
  };
  fishingAnimCleanups.add(cleanupFish);
  // 2026/12/09 追加: 上位の竿ほど水しぶきが大きく、でんせつの竿は虹色の光を添える
  const rodDef = FISHING_ROD_TIERS[fishingRodTier];
  spawnFishingSplash(reelFrom.x, reelFrom.z, rodDef ? rodDef.splashPower : 1.6);
  if (fishingRodTier >= 3) spawnFishingRainbowSparkle(reelFrom.x, reelFrom.z);
  playFishSfx('fishJump');
  scheduleFishingHeldTimeout(() => {
    if (animationGeneration === fishingAnimGeneration && islandOverlayOpen && fishingReel?.fish === fish) {
      playFishSfx('fishFlop');
    }
  }, FISH_JUMP_MS, true); // 桟橋に着地した瞬間からピチピチ(メニュー・縦持ち中は繰り延べ)

  scheduleFishingHeldTimeout(() => {
    // 2026/12/26修正(周CZ): 世代が変わっていたら中断・セーブ置き換え側で
    // 通知の扱いが済んでいる。ここで出すと、置き換え後の冒険で釣り直した
    // 新しい通知行列まで結果表示より先に出してしまうため触らない
    if (animationGeneration !== fishingAnimGeneration) return;
    if (!islandOverlayOpen || fishingReel?.fish !== fish) {
      // 2026/12/09 修正: 演出が中断されたら、結果表示の代わりに通知だけ出して状態を戻す
      fishCatchPresentationOpen = false;
      flushFishRecipeNotices();
      return;
    }
    cleanupFish();
    onDone();
  }, FISH_JUMP_MS + FISH_FLOP_MS * 0.6, true); // 結果タイマーも仮想時計とそろえる
}

/** 逃げられた時: ウキがしゅっと竿先へ戻ってくる */
function beginFishingFailReel(): void {
  playFishSfx('fishFail');
  // 2026/12/15 修正(モーション点検): 戻り始めは遷移直前のウキ位置から
  const reelFrom = currentFishingBobberPos();
  fishingReel = { kind: 'fail', start: fishingVirtualMs, from: reelFrom, fish: null, land: { x: 0, z: 0, y: 0 }, yaw: 0, scale: 1, landPitch: 0 };
  spawnFishingSplash(reelFrom.x, reelFrom.z, 0.7);
  const mine = fishingReel;
  scheduleFishingHeldTimeout(() => { if (fishingReel === mine) fishingReel = null; }, FISH_FAIL_MS, true);
}

/**
 * 釣り竿を投げるアニメーション (2026/08/15 追加)。
 * 「投げるところが見た目でわからない」との要望を受け、ウキ(マーカー)が
 * プレイヤー側から釣りポイントへ放物線を描いて飛んでいくようすを表現する。
 * 見た目だけの演出で、待ち時間やあたり判定などのゲームロジックには影響しない。
 * 島の桟橋・迷路内の釣りゲート(ステージ4・6・7)の両方から共通で呼び出せる。
 */
function animateFishingCastArc(marker: any, fromX: number, fromZ: number, toX: number, toZ: number, durationMs = 550) {
  if (!marker) return;
  const baseY = marker.position.y;
  let elapsedMs = 0;
  let lastAt = (typeof performance !== 'undefined' ? performance.now() : Date.now());
  (function step() {
    const nowAt = performance.now();
    // 縦持ち中は進めない(タブ復帰でも跳ばない)。単体抽出テストでも
    // 落ちないよう window の有無をガードする。
    const portraitHeld = typeof window !== 'undefined'
      && ((window as any).portraitOrientationBlocked === true
        || (typeof (window as any).isPortraitOrientationBlocked === 'function'
          && (window as any).isPortraitOrientationBlocked()));
    elapsedMs += portraitHeld ? 0 : Math.min(100, Math.max(0, nowAt - lastAt));
    lastAt = nowAt;
    const t = Math.min(1, elapsedMs / durationMs);
    const ease = 1 - (1 - t) * (1 - t); // ease-out
    marker.position.x = fromX + (toX - fromX) * ease;
    marker.position.z = fromZ + (toZ - fromZ) * ease;
    marker.position.y = baseY + Math.sin(Math.PI * t) * 0.9; // 山なりに飛んで着水
    if (t < 1) {
      scheduleFishingAnimation(step);
    } else {
      marker.position.set(toX, baseY, toZ);
    }
  })();
}

let fishingIdleTime = 0;
let fishingRodTheta = 1.0; // 状態遷移で竿角度が跳ばないよう目標へ寄せる
// 2026/12/16 追加(モーション点検ループ14): 竿の出し入れ包絡。
// env 0=収納済み 1=出し切り。開始は下げた角度から育ち、終了後は
// 下げながら縮んでから消える(二値出現・消失の解消)。待ち時間・
// あたり判定・クールダウンは不変。
const FISHING_ROD_STOWED_THETA = 0.35;
const FISHING_ROD_ENV_SEC = 0.22;
let fishingRodEnv = 0;
function applyFishingRodEnv(): void {
  const e = fishingRodEnv * fishingRodEnv * (3 - 2 * fishingRodEnv);
  fishingRod.scale.setScalar(Math.max(0.001, e));
}
let fishingLineSag = 0.14; // 糸のたるみも状態遷移で即時切替せず目標へ寄せる
// アタリの揺れ位相は累積で持つ。performance.now() の絶対位相だと、
// アタリが止まって再開した瞬間に竿・ウキの位相が跳んでいた。
let fishingBitePhase = 0;
// 2026/12/15 修正(モーション点検): さざ波の位相は累積で持つ。
// now/period 方式だと周期が変わる瞬間(待機→アタリ等)に位相が跳んでいた。
let fishingRipplePhase = 0;
// 波紋の不透明度振幅の現在値。アタリ開始/終了で0.45⇔0.75が跳ばないようdt補間する
let fishingRippleAmp = 0.45;
// ウキの状態遷移ブレンド: 遷移した瞬間の表示位置から新しい目標位置へ寄せる
let fishingBobberStateKey = 'idle';
let fishingBobberWasShown = false;
let fishingBobberBlendFrom: { x: number; y: number; z: number } | null = null;
let fishingBobberBlendStart = 0;
const FISHING_BOBBER_BLEND_MS = 200;

// スマホ操作対応 (2026/08/05 追加): 円形ゲージのポップアップ自体をタップしても
// Zキーと同じ「あわせ」操作になるようにする(押せるボタンが画面上にないと詰む対策)
{
  const ringBoxEl = document.getElementById('fishing-ring-box')!;
  if (ringBoxEl) {
    ringBoxEl.addEventListener('click', () => {
      if (fishingState === 'bite' && fishingRingCtrl) fishingRingCtrl.press();
    });
  }
}
/**
 * 釣りの見た目を毎フレーム更新する(旧: 釣り場マーカーのぷかぷかアニメ)。
 * さざ波 → 竿の傾き → ウキの位置 → 糸 → 跳ねる魚、の順に、いまの状態(投げる/待つ/アタリ/釣れた/逃げた)で動かす。
 */
function updateFishingIdle(dt: number) {
  fishingIdleTime += dt;
  // 仮想時計はここでだけ進む(メニュー凍結・縦持ちでは呼ばれない/止まる)
  fishingVirtualMs += Math.min(0.1, Math.max(0, dt)) * 1000;
  const now = fishingVirtualMs;
  const waiting = fishingState === 'waiting';
  const bite    = fishingState === 'bite';
  const cast    = fishingCast;
  const reel    = fishingReel;
  const active  = waiting || bite || !!cast || !!reel;

  // --- 水面のさざ波: 待機中はゆっくり、アタリ中は速く ---
  const period = bite ? 500 : (active ? 1800 : 2600); // 周期500/1800/2600msは不変
  fishingRipplePhase = (fishingRipplePhase + Math.max(0, dt) * 1000 / period) % 1;
  const rippleAmpTarget = bite ? 0.75 : 0.45;
  fishingRippleAmp += (rippleAmpTarget - fishingRippleAmp) * (1 - Math.exp(-10 * Math.max(0, dt)));
  if (Math.abs(rippleAmpTarget - fishingRippleAmp) < 0.001) fishingRippleAmp = rippleAmpTarget;
  fishingSpotRipples.forEach((r: any, i: number) => {
    const ph = (fishingRipplePhase + i * 0.5) % 1;
    const sc = 0.6 + ph * 1.3;
    r.scale.set(sc, sc, sc);
    // 周期の頭で不透明度が0→振幅へ跳んでいた(ループ27)。入り15%と
    // 消える側の両方に両端速度0の包絡を掛ける(周期・振幅・中点0.5倍は不変)
    const rippleFadeInRaw = Math.min(1, ph / 0.15);
    const rippleFadeIn = rippleFadeInRaw * rippleFadeInRaw * (3 - 2 * rippleFadeInRaw);
    const rippleFadeOutRaw = Math.max(0, Math.min(1, 1 - ph));
    const rippleFadeOut = rippleFadeOutRaw * rippleFadeOutRaw * (3 - 2 * rippleFadeOutRaw);
    r.material.opacity = rippleFadeIn * rippleFadeOut * fishingRippleAmp;
  });

  // 竿の出し入れ包絡を進める(タブ復帰で跳ばないようdtをクランプ)
  const rodEnvStep = Math.min(0.1, Math.max(0, dt)) / FISHING_ROD_ENV_SEC;
  fishingRodEnv += Math.max(-rodEnvStep, Math.min(rodEnvStep, (active ? 1 : 0) - fishingRodEnv));
  if (!active) {
    fishingBobber.visible = false;
    fishingLine.visible = false;
    fishingBobberStateKey = 'idle';
    fishingBobberWasShown = false;
    fishingBobberBlendFrom = null;
    if (fishingRodEnv > 0) {
      // 収納中: 下げた角度へ寄せながら縮み、包絡が尽きてから消える
      fishingRod.visible = true;
      fishingRodTheta += (FISHING_ROD_STOWED_THETA - fishingRodTheta) * (1 - Math.exp(-14 * Math.max(0, dt)));
      fishingRod.rotation.x = fishingRodTheta;
      applyFishingRodEnv();
    } else {
      fishingRod.visible = false;
    }
    return;
  }
  fishingRod.visible = true;
  applyFishingRodEnv();

  // 投げ開始の向き回転(短時間で海の方へ回す)
  if (fishingFaceTurn) {
    const turnU = Math.min(1, (now - fishingFaceTurn.start) / FISHING_FACE_TURN_MS);
    const turnE = turnU * turnU * (3 - 2 * turnU);
    islandPlayer.rotation.y = fishingFaceTurn.from + (fishingFaceTurn.to - fishingFaceTurn.from) * turnE;
    if (turnU >= 1) fishingFaceTurn = null;
  }

  // --- 竿の傾き(x軸): 振りかぶり→前へ / 待ち / アタリで引かれる / 釣り上げ ---
  let theta = 1.0;
  if (cast) {
    const t = Math.min(1, (now - cast.start) / cast.dur);
    theta = 1.9 - 1.1 * (1 - (1 - t) * (1 - t));
  } else if (reel && reel.kind === 'success') {
    const u = Math.min(1, (now - reel.start) / 700);
    theta = 1.0 + 0.6 * (1 - u); // ぐいっと竿を立てて、ゆっくり戻す
  } else if (bite) {
    fishingBitePhase += Math.max(0, dt) * 30; // 旧 sin(now*0.03) と同じ速さ
    theta = 0.75 + Math.sin(fishingBitePhase) * 0.08;
  } else if (waiting) {
    theta = 0.9 + Math.sin(fishingIdleTime * 1.5) * 0.02;
  }
  // 状態ごとの式の境界値が一致していないため、そのまま代入すると竿が跳ねる
  fishingRodTheta += (theta - fishingRodTheta) * (1 - Math.exp(-14 * Math.max(0, dt)));
  fishingRod.rotation.x = fishingRodTheta;
  const tip = getFishingRodTipWorld();
  const tx = tip.x, ty = tip.y, tz = tip.z;

  // --- ウキの位置 ---
  let bx = FISHING_CAST_TARGET.x, by = FISHING_BOBBER_REST_Y, bz = FISHING_CAST_TARGET.z;
  let bobberShown = true;
  let bobberScaleFactor = 1; // 失敗リールの終端で等倍のまま二値消失させないための縮小包絡
  let sag = 0.14; // 糸のたるみ
  if (cast) {
    const t = Math.min(1, (now - cast.start) / cast.dur);
    const e = 1 - (1 - t) * (1 - t);
    bx = cast.from.x + (FISHING_CAST_TARGET.x - cast.from.x) * e;
    bz = cast.from.z + (FISHING_CAST_TARGET.z - cast.from.z) * e;
    by = cast.from.y + (FISHING_BOBBER_REST_Y - cast.from.y) * e + Math.sin(Math.PI * t) * 0.9;
    sag = 0.08;
    if (t >= 1) {
      fishingCast = null;
      spawnFishingSplash(FISHING_CAST_TARGET.x, FISHING_CAST_TARGET.z, 0.8); // 着水
    }
  } else if (reel && reel.kind === 'fail') {
    const t = Math.min(1, (now - reel.start) / FISH_FAIL_MS);
    const e = t * t;
    bx = reel.from.x + (tx - reel.from.x) * e;
    bz = reel.from.z + (tz - reel.from.z) * e;
    by = reel.from.y + (ty - reel.from.y) * e;
    sag = 0.03;
    bobberShown = t < 1;
    // 竿先へ戻り切る最後の20%(76ms)で縮めてから消す。以前は等倍のウキが
    // 竿先で突然消え、竿の収納包絡だけが後に残っていた(軌跡・380msは不変)
    const failShrinkRaw = Math.max(0, Math.min(1, (t - 0.8) / 0.2));
    bobberScaleFactor = 1 - failShrinkRaw * failShrinkRaw * (3 - 2 * failShrinkRaw);
  } else if (reel && reel.kind === 'success') {
    bobberShown = false; // 魚が主役になる
  } else if (bite) {
    by = FISHING_BOBBER_REST_Y - (0.5 + 0.5 * Math.sin(fishingBitePhase)) * 0.07; // ちょんちょん沈む
    bx += Math.sin(fishingBitePhase * (5 / 3)) * 0.02; // 旧 sin(now*0.05) と同じ速さ比
    sag = 0.02;
  } else {
    by = FISHING_BOBBER_REST_Y + Math.sin(fishingIdleTime * 2.0) * 0.012; // ぷかぷか
  }
  // 状態が切り替わった瞬間は、直前の表示位置から新しい目標へ寄せる
  // (待機のぷかぷか→アタリの沈み込み等でウキが跳ばないように)
  const bobberStateKey = cast ? 'cast' : reel ? `reel-${reel.kind}` : bite ? 'bite' : waiting ? 'waiting' : 'idle';
  if (bobberStateKey !== fishingBobberStateKey) {
    if (fishingBobberWasShown && bobberShown) {
      fishingBobberBlendFrom = { x: fishingBobber.position.x, y: fishingBobber.position.y, z: fishingBobber.position.z };
      fishingBobberBlendStart = now;
    } else {
      fishingBobberBlendFrom = null;
    }
    fishingBobberStateKey = bobberStateKey;
  }
  if (fishingBobberBlendFrom && bobberShown) {
    const blendU = Math.min(1, (now - fishingBobberBlendStart) / FISHING_BOBBER_BLEND_MS);
    const blendE = blendU * blendU * (3 - 2 * blendU);
    bx = fishingBobberBlendFrom.x + (bx - fishingBobberBlendFrom.x) * blendE;
    by = fishingBobberBlendFrom.y + (by - fishingBobberBlendFrom.y) * blendE;
    bz = fishingBobberBlendFrom.z + (bz - fishingBobberBlendFrom.z) * blendE;
    if (blendU >= 1) fishingBobberBlendFrom = null;
  }
  // ウキの大きさと投げ始めの位置を竿包絡へ追随させる。包絡1では従来どおり。
  const rodEnvE = fishingRodEnv * fishingRodEnv * (3 - 2 * fishingRodEnv);
  if (cast && rodEnvE < 1) {
    bx = tx + (bx - tx) * rodEnvE;
    by = ty + (by - ty) * rodEnvE;
    bz = tz + (bz - tz) * rodEnvE;
  }
  fishingBobber.scale.setScalar(Math.max(0.001, rodEnvE * bobberScaleFactor));
  fishingBobberWasShown = bobberShown;
  fishingBobber.visible = bobberShown;
  fishingBobber.position.set(bx, by, bz);

  // --- 跳ねる魚 ---
  let ex = bx, ey = by + 0.18, ez = bz; // 糸の先: 通常はウキのアンテナの先
  let lineShown = true;
  if (reel && reel.kind === 'success' && reel.fish) {
    const e = now - reel.start;
    const fish = reel.fish;
    const from = reel.from;
    if (e < FISH_JUMP_MS) {
      const poseAt = (u: number) => ({
        x: from.x + (reel.land.x - from.x) * u,
        z: from.z + (reel.land.z - from.z) * u,
        y: from.y + (reel.land.y - from.y) * u + 1.3 * 4 * u * (1 - u),
      });
      const t = e / FISH_JUMP_MS;
      const p = poseAt(t), q = poseAt(Math.min(1, t + 0.03));
      fish.position.set(p.x, p.y, p.z);
      const vx = q.x - p.x, vz = q.z - p.z, vy = q.y - p.y;
      fish.rotation.y = reel.yaw;
      fish.rotation.z = Math.atan2(vy, Math.hypot(vx, vz)); // 鼻先を進行方向へ
      fish.rotation.x = t * Math.PI * 4;                    // 空中でくるくる回転
      ex = p.x; ey = p.y; ez = p.z;
      // 糸の先端はウキのアンテナ位置から魚へ寄せる(先端だけ跳ばないように)
      if (e < FISHING_BOBBER_BLEND_MS) {
        const lineU = e / FISHING_BOBBER_BLEND_MS;
        const lineE = lineU * lineU * (3 - 2 * lineU);
        ex = from.x + (p.x - from.x) * lineE;
        ey = (from.y + 0.18) + (p.y - (from.y + 0.18)) * lineE;
        ez = from.z + (p.z - from.z) * lineE;
      }
      sag = 0.04;
    } else {
      const u = Math.min(1, (e - FISH_JUMP_MS) / FISH_FLOP_MS);
      const flat = !!fish.userData.flat;
      fish.position.set(reel.land.x, reel.land.y + Math.abs(Math.sin(u * Math.PI * 4)) * 0.1 * (1 - u), reel.land.z);
      fish.rotation.y = reel.yaw + Math.sin(u * 22) * 0.25;
      // 着地の瞬間に向きが90°切り替わらないよう、倒れる姿勢へ短時間で寄せる
      const landBlend = Math.min(1, (e - FISH_JUMP_MS) / 140);
      const landEased = landBlend * landBlend * (3 - 2 * landBlend);
      // ジャンプ終端ピッチからピチピチ姿勢へ、既存の140msブレンドで寄せる
      fish.rotation.z = (reel.landPitch || 0) * (1 - landEased) + Math.sin(u * 17) * 0.18 * landEased;
      fish.rotation.x = ((flat ? 0 : Math.PI / 2) + Math.sin(u * 30) * 0.2) * landEased; // 横向きに寝て、びちびち
      lineShown = false; // 着地したら糸は切れる
    }
  }

  // --- 糸: 竿先 → ウキ(または魚)。まん中をたるませる ---
  // たるみ量は状態ごとの目標へ短時間で寄せる(遷移瞬間に糸の形が跳ばない)
  fishingLineSag += (sag - fishingLineSag) * (1 - Math.exp(-12 * Math.max(0, dt)));
  // 糸の濃さも包絡へ追随(竿が出るまでは糸も薄い。始点は包絡済みの竿先)
  if (fishingLine.material) {
    fishingLine.material.opacity = (fishingRodTier >= 3 ? 1 : 0.9) * Math.max(0.001, rodEnvE);
  }
  fishingLine.visible = lineShown;
  if (lineShown) {
    const arr = fishingLineGeo.attributes.position.array as Float32Array;
    for (let i = 0; i <= FISHING_LINE_SEG; i++) {
      const k = i / FISHING_LINE_SEG;
      arr[i * 3]     = tx + (ex - tx) * k;
      arr[i * 3 + 1] = ty + (ey - ty) * k - Math.sin(Math.PI * k) * fishingLineSag;
      arr[i * 3 + 2] = tz + (ez - tz) * k;
    }
    fishingLineGeo.attributes.position.needsUpdate = true;
  }
}

const fishingAnimFrames = new Set<number>();
const fishingAnimCleanups = new Set<() => void>();
let fishingAnimGeneration = 0;

function scheduleFishingAnimation(callback: () => void): void {
  const generation = fishingAnimGeneration;
  let frameId = 0;
  frameId = requestAnimationFrame(() => {
    fishingAnimFrames.delete(frameId);
    if (generation !== fishingAnimGeneration) return;
    callback();
  });
  fishingAnimFrames.add(frameId);
}

/** 釣りの演出用requestAnimationFrameを一括キャンセルする (2026/10/15 追加) */
function cancelFishingAnims(): void {
  fishingAnimGeneration++;
  fishingAnimFrames.forEach(id => cancelAnimationFrame(id));
  fishingAnimFrames.clear();
  Array.from(fishingAnimCleanups).forEach(cleanup => cleanup());
  // 2026/12/09 修正: 釣果演出の中断時は通知を出して待機プロンプトを戻す
  if (fishCatchPresentationOpen) {
    fishCatchPresentationOpen = false;
    flushFishRecipeNotices();
  }
}

/**
 * 釣りを中断する (2026/10/15 追加)。
 * waiting/bite 状態でプレイヤーが桎橋から離れたときに呼ぶ。
 * タイマーと演出を片付け、竿とウキを非表示にしてidleに戻す。
 * えさは消費済みなので戻さない。
 */
function cancelFishing(): void {
  lastCastPremiumBait = false; // 中断したらレア倍率を持ち越さない
  if (fishingState === 'idle' && !fishingCast && !fishingReel && fishingAnimFrames.size === 0 && fishingAnimCleanups.size === 0) return;
  // bite中のリングUIを閉じる
  if (fishingState === 'bite') {
    const modal = document.getElementById('fishing-ring-modal');
    if (modal) modal.style.display = 'none';
    disposeFishingRing(); // 2026/11/26 修正: null にするだけだと、針のアニメと制限時間タイマーが残っていた
  }
  fishingState = 'idle';
  window.fishingState = fishingState;
  // 2026/11/27 修正: 「アタリ待ち」のタイマーが消されずに残っていた。桟橋を離れて中断したあと、すぐ投げ直すと、
  // 前回の古いタイマーが新しい投げ直しの待ち時間の途中で発動して、すぐアタリが来てしまっていた。
  clearFishingBiteTimer();
  fishingBobber.visible = false;
  fishingLine.visible = false;
  // 竿は二値で消さず、updateFishingIdle の収納包絡で下げてから消す
  // (桟橋を離れて中断したときも同じ。島を閉じた場合は次回表示時に
  // 短い収納が続くだけで、状態・判定には影響しない)
  fishingCast = null;
  fishingReel = null;
  fishingFaceTurn = null;
  fishingBobberBlendFrom = null;
  fishingBobberWasShown = false;
  fishingBobberStateKey = 'idle';
  cancelFishingAnims();
}

/**
 * 2026/12/26修正(周CZ): セーブ競合控え復元・ファイル読み込みで冒険が
 * 置き換わったら、置き換え前の釣りを畳む。待ち・釣果演出中に島メニュー
 * から設定を開いて復元すると、アタリや結果表示が置き換え後の冒険で
 * 成立し、その冒険でえさ・竿を持っていなくても釣果・レシピ習得が
 * 付いていた。レシピ通知は出さずに捨て(魚自体は置き換え前のセーブに
 * 入庫・保存済み)、世代を進めてカットインの閉じ処理・リングの結果・
 * 鮮度案内の遅延トーストも無効化する。竿の収納包絡・カメラの戻り・
 * 主人公の向きは通常の中断と同じく idle 側の更新が待機へ戻す。
 * 竿ゲート・重み・倍率・上限・セーブ形式は変えない。
 */
function resetFishingStateForSaveRestore(): void {
  fishingStateGeneration += 1;
  pendingFishRecipeNotices = [];
  lastFishingDoubleCatch = null;
  fishCatchPresentationOpen = false;
  lastCastPremiumBait = false;
  fishingCooldownUntil = 0;
  const cutin = document.getElementById('fish-catch-modal');
  if (cutin) cutin.style.display = 'none';
  const ringModal = document.getElementById('fishing-ring-modal');
  if (ringModal) ringModal.style.display = 'none';
  disposeFishingRing();
  // 通知行列と演出フラグを先に落としてあるため、中断側の
  // cancelFishingAnims が置き換え前の通知を出すことはない
  cancelFishing();
  // cancelFishing が idle で早期終了した場合も含め、残りを確実に落とす
  clearFishingBiteTimer();
  fishingState = 'idle';
  window.fishingState = fishingState;
  fishingCast = null;
  fishingReel = null;
  fishingFaceTurn = null;
  fishingBobber.visible = false;
  fishingLine.visible = false;
}
window.resetFishingStateForSaveRestore = resetFishingStateForSaveRestore;

// アタリを待つタイマー(2026/11/27 追加)。中断・投げ直しのときに必ず消せるように、番号を持っておく
let fishingBiteTimer: { cancel: () => void } | null = null;
function clearFishingBiteTimer(): void {
  if (fishingBiteTimer !== null) { fishingBiteTimer.cancel(); fishingBiteTimer = null; }
}
function scheduleFishingBite(rod: any, ms: number): void {
  clearFishingBiteTimer(); // 古い予約が残っていたら先に消す(2重に予約しない)
  // 縦持ち・タブ非表示・メニュー中はアタリ待ちを消費しない
  // (投げの仮想時計とそろえ、リングがゲート/メニュー裏で開かない)
  fishingBiteTimer = scheduleFishingHeldTimeout(() => { fishingBiteTimer = null; triggerFishingBite(rod); }, ms, true);
}

// 'idle' (何もしていない) → 'waiting' (竿を投げて待機中) → 'bite' (食いついた、あわせ中)
let fishingState        = 'idle';
let fishingCooldownUntil = 0;
let fishingInteractKeyWasDown = false;
let fishingRingCtrl: any = null; // 円形タイミングゲージの制御オブジェクト (2026/08/05 追加)
let fishingRingHitTimer: { cancel: () => void } | null = null; // あわせの制限時間タイマー (2026/11/26 追加: 以前は関数内のローカル変数で、中断しても消えなかった)

/**
 * 2026/11/26 追加: タイミングゲージを、制限時間タイマーごと片付ける。
 * 以前は制限時間タイマーが消えず、中断→すぐ投げ直しをすると、古いタイマーが新しいゲージを
 * 勝手に時間切れ(失敗)にしていた。また destroy() されず、針のアニメが回り続けていた。
 */
function disposeFishingRing(): void {
  if (fishingRingHitTimer !== null) { fishingRingHitTimer.cancel(); fishingRingHitTimer = null; }
  if (fishingRingCtrl) {
    try { fishingRingCtrl.destroy(); } catch (err) { /* noop */ }
    fishingRingCtrl = null;
  }
}
const fishingTalkHintEl = document.getElementById('fishing-talk-hint')!;

/**
 * 釣り開始の確認ダイアログは廃止 (2026/12/17)。
 * 釣り場でZキー／画面ボタンを押したら、そのまま投げる。
 * fishingStartConfirmOpen は他画面のガード互換のため false のまま残す。
 */
let fishingStartConfirmOpen = false;
window.fishingStartConfirmOpen = false;

/** 島の桟橋でそのまま釣りを始める(つりざお/えさが無ければトースト案内のみ) */
function requestStartFishing() {
  if (fishingState !== 'idle') return;
  if (fishingRodTier <= 0) {
    showToast('つりざおを 持っていないよ。島の タケオに 相談してみよう！');
    return;
  }
  if (!hasAnyFishingBait()) {
    // 2026/08/17 強化: どうぐやが未解放の場合は「ステージを進めれば開く」と案内する
    // 2026/09/11 修正(バグ): ここだけ「stage2.unlocked(=ステージ1クリアで即true)」という
    // 古い基準を使っていたため、実際の解放判定(isItemShopUnlocked、ステージ2クリアが必要)より
    // 早いタイミングで「どうぐやで えさを買おう」と案内してしまい、行ってみるとまだ閉まっている
    // という食い違いが起きていた。実際の判定関数に統一する。
    const shopUnlocked = (typeof window !== 'undefined' && typeof window.isItemShopUnlocked === 'function') ? window.isItemShopUnlocked() : true;
    if (shopUnlocked) {
      showToast('えさが ない！ どうぐやで えさを 買ってこよう！');
    } else {
      showToast('えさが ない！ステージを 進めると どうぐやが開くよ。まずは船で ステージに挑戦してみよう！');
    }
    return;
  }
  updateFishUI();
  startFishing();
}

function startFishing() {
  if (fishingState !== 'idle') return;
  // 2026/08/04 追加: つりざお・えさが無いと釣りができないようにする
  if (fishingRodTier <= 0) {
    showToast('つりざおを 持っていないよ。島の タケオに 相談してみよう！');
    return;
  }
  if (!hasAnyFishingBait()) {
    showToast('えさが ない！ どうぐやで えさを 買ってこよう！');
    return;
  }
  // 2026/12/03 変更: えさの消費は spendFishingBait にまとめた(迷路側と同じ入口)。
  if (!spendFishingBait(1)) {
    showToast('えさが ない！ どうぐやで えさを 買ってこよう！');
    return;
  }

  const rod = FISHING_ROD_TIERS[fishingRodTier]!;
  fishingState = 'waiting';
  window.fishingState = fishingState;
  showToast('つりざおを なげた……');
  // 2026/08/15 追加、2026/10 作り直し: 竿を振りかぶって、ウキを桟橋の先の海へ投げ入れる演出
  beginFishingCast();
  const waitMs = rod.waitMin + Math.random() * (rod.waitMax - rod.waitMin); // アタリが来るまでの時間(ランダム、つりざおの段階で短縮)
  scheduleFishingBite(rod, waitMs);
}

/**
 * 2026/08/19 修正(重大バグ): あたりの発生自体はゲームループとは独立したsetTimeoutで
 * 予約されるため、竿を投げた直後にボックス(#party-modal)やずかん・ガチャなど他の
 * 島メニューを開いてしまうと、その裏で時間が来た瞬間に#fishing-ring-modal(z-index:48)が
 * 問答無用でせり出してきて、開いていたメニュー(z-index:40前後)を覆い隠して割り込んで
 * いた(プレイヤーには何が起きたか分からない、脈絡のないポップアップに見える)。
 * さらに、この間に港から出発してステージ側へ移り、島(#island-overlay)自体が
 * 非表示になっていた場合は、迷路やバトル画面の上に唐突にタイミングリングが
 * 出現するというもっと深刻な事故になっていた。
 * 島から完全に離れていたら魚を静かに諦めさせ、他のメニューが開いている間は
 * 少し待って再チェックすることで、必ず「島にいて、他に何も開いていない」
 * 安全なタイミングでだけリングを表示するようにする。
 */
function triggerFishingBite(rod: any) {
  if (fishingState !== 'waiting') return; // 途中でリセットされていたら何もしない
  if (!islandOverlayOpen) {
    // 島を離れてしまっていた場合は、リングを他画面に割り込ませず静かに逃がす。
    // 2026/12/25修正(周AP): idle に戻すだけだと竿・ウキ・倍率フラグが残るため、
    // 中断と同じ片付けを通す(えさは消費済みのまま戻さない)。
    cancelFishing();
    return;
  }
  // 2026/12/26修正(周DC): 島メニューからタイトルへ戻っても
  // islandOverlayOpen は立ったままのため、アタリがタイトル画面の上で
  // 発火しリングが割り込んでいた(周BXの日替わり案内と同じ系統)。
  // タイトルでは発火せず待ち直し、つづきから/はじめからで畳まれる。
  if (typeof titleScreenOpen !== 'undefined' && titleScreenOpen) {
    scheduleFishingBite(rod, 300);
    return;
  }
  if (isIslandMenuOpen()) {
    scheduleFishingBite(rod, 300); // メニューが閉じるまで少し待って再チェック
    return;
  }
  fishingState = 'bite';
  window.fishingState = fishingState;
  playFishSfx('fishBite');
  // 2026/12/03 変更: 魚種の抽選を「あわせの前」に移した。レア魚ほどリングが難しい(種をリングに渡す)。
  const pendingCatch = pickFishCatch(fishingRodTier);
  // タイミングリングUI側に案内が出るため重複する全幅トーストは抑止して視界をクリアに保つ
  openFishingRingUI(rod, (success: boolean) => landFish(success, pendingCatch), pendingCatch);
}

/**
 * 円形タイミングゲージのポップアップを開く (2026/08/05 追加)。
 * 針が成功ゾーンに重なった瞬間にZであわせる。判定確定後にonResult(success)を呼ぶ。
 * 島の釣り場・迷路内の釣りゲート(ステージ4・6・7)で共通利用する。
 * 2026/12/03 変更: catchInfo(あわせの前に抽選した魚種)を渡すと、その魚に合った
 * リングのパラメータ(レア魚ほど狭く・速く・短い)になる。渡さなければロッドの基本値。
 */
function openFishingRingUI(rod: any, onResult: (success: boolean) => void, catchInfo?: { name: string; sizeCm: number } | null) {
  const ringGeneration = fishingStateGeneration;
  const modal   = document.getElementById('fishing-ring-modal')!;
  const promptEl = document.getElementById('fishing-ring-prompt')!;
  const wrapEl   = document.getElementById('fishing-ring-wrap')!;
  const ringEl   = document.getElementById('fishing-ring-el')!;
  const actionEl = document.getElementById('fishing-ring-action')!;
  updateFishUI();
  // 2026/12/09 修正(実機動画): あたりのゲージ表示中は「つりざおを なげた……」の
  // 古いトーストが残らないよう消す(状態表示はリング側の案内が担う)
  const toastEl = document.getElementById('toast');
  if (toastEl) toastEl.style.opacity = '0';
  if (!modal || !ringEl || typeof createTimingRing !== 'function') { onResult(true); return; } // 保険: UI/部品が無ければ即成功にして遊びを止めない

  const hitPlan = getFishingRingHitPlan(catchInfo?.name);
  const rare = hitPlan.requiredHits > 1;
  // レア魚がかかったときは、種名は出さずに「おおきなもの」とだけ匂わせる(釣り上げる楽しみは残す)
  if (promptEl) promptEl.textContent = rare ? 'おおきな ものが かかった……！ 3かい あわせよう！' : '……きた！ 今だ！';
  if (wrapEl) wrapEl.style.display = 'flex';
  const renderAction = (hits: number) => {
    if (!actionEl) return;
    actionEl.style.opacity = '1';
    actionEl.textContent = rare
      ? `Zで あわせる　${'●'.repeat(hits)}${'○'.repeat(Math.max(0, hitPlan.requiredHits - hits))}`
      : 'Zで そっと あわせる';
  };
  renderAction(0);
  modal.style.display = 'block';

  disposeFishingRing(); // 前のゲージが残っていたら、タイマーごと先に片付ける
  // 2026/12/03 変更: 魚種に合ったリングのパラメータを使う(レア魚ほど狭く・速く・短い)。
  const ringParams = getFishingRingParams(rod, catchInfo?.name);
  let ring: any = null;
  const armHitTimer = () => {
    if (fishingRingHitTimer !== null) { fishingRingHitTimer.cancel(); fishingRingHitTimer = null; }
    // 制限時間は縦持ち・タブ非表示中は消費しない。レア魚は成功のたびに同じ猶予を付け直す。
    fishingRingHitTimer = scheduleFishingHeldTimeout(() => {
      fishingRingHitTimer = null;
      if (fishingRingCtrl === ring) ring.timeout();
    }, ringParams.hitDurationMs);
  };
  ring = createTimingRing(ringEl, {
    durationMs: ringParams.ringSpinMs,
    zoneSizeDeg: ringParams.zoneSizeDeg,
    ringColor: '#c98a2b',
    requiredHits: hitPlan.requiredHits,
    speedMultipliers: hitPlan.speedMultipliers,
    onProgress: (hits: number) => {
      renderAction(hits);
      if (typeof playFishSfx === 'function') playFishSfx('fishBite');
      armHitTimer();
    },
    onResult: (success: boolean) => {
      if (fishingRingHitTimer !== null) { fishingRingHitTimer.cancel(); fishingRingHitTimer = null; }
      if (fishingRingCtrl === ring) fishingRingCtrl = null;
      // 2026/12/26修正(周CZ): あわせ中にセーブが置き換わっていたら、
      // 置き換え前の決着で置き換え後の冒険へ釣果を持ち込まない。
      // 共有のリング要素にも触らない(新しい冒険で釣り直している最中かもしれない)
      if (ringGeneration !== fishingStateGeneration) return;
      modal.style.display = 'none';
      onResult(success);
    },
  });
  fishingRingCtrl = ring;
  armHitTimer();
}

/**
 * 釣り成功/失敗時: 成功なら魚を1匹獲得する (2026/08/05 修正: 円形ゲージの判定結果を受け取る形に変更)。
 * 2026/10 変更: 成功時は、魚が水面から跳ねて桟橋に飛び込む演出を見せてからカットインを出す。
 * 在庫の加算とセーブは演出より先に済ませる(演出中にリロードされても魚が消えない)。
 * 2026/12/03 変更: 魚種は triggerFishingBite で「あわせの前」に抽選したものを使う
 * (渡されなければその場で抽選する保険)。
 */
function landFish(success: boolean, catchInfo?: { name: string; sizeCm: number }) {
  fishingState = 'idle';
  window.fishingState = fishingState;
  const now = fishingVirtualMs; // クールダウンも仮想時計(メニュー・縦持ちで消費しない)
  if (!success) {
    fishingCooldownUntil = now + 900;
    beginFishingFailReel();
    showToast('……にげられた');
    return;
  }
  const caught = catchInfo || pickFishCatch(fishingRodTier);
  // 2026/12/09 修正(実機動画の順序バグ): 演出が終わるまで待機プロンプトを出さない。
  // レシピ通知は addCaughtFishToStock が待ち行列に入れ、結果ダイアログを閉じた後に出る。
  fishCatchPresentationOpen = true;
  addCaughtFishToStock(caught);

  const showResult = () => {
    if (typeof SFX !== 'undefined' && typeof SFX.fanfare === 'function') SFX.fanfare();
    showFishCatchCutin(caught);
  };
  if (!islandOverlayOpen) { // 島を離れていたら演出は見せられないので、すぐ結果だけ出す
    showResult();
    return;
  }
  // 演出が終わるまで次の釣りを始められないようにする
  fishingCooldownUntil = now + FISH_JUMP_MS + FISH_FLOP_MS * 0.6 + 400;
  beginFishJump(caught, showResult);
}

/** 「もちもの」の魚の冷蔵庫の行の「ぜんぶ入れる」ボタン。冷蔵庫は傷みを止めるのではなく遅らせるだけだと、その場で伝える */
function putFishInFridgeAndRefresh(): void {
  const n = putFishInFridge();
  if (n <= 0) {
    showToast('れいぞうこに入れる魚は いないよ');
    return;
  }
  showToast(`魚を ${n}匹 冷蔵庫に入れた。傷みが ゆっくりになるよ（止まるわけじゃないよ）`, { duration: 3200 });
  updateFishUI();
  if (typeof updateInventoryUI === 'function') updateInventoryUI();
  if (typeof saveGame === 'function') saveGame(false);
}
window.putFishInFridgeAndRefresh = putFishInFridgeAndRefresh;

/** 「もちもの」の「すてる」ボタン。傷んでいる魚(消費期限切れ)だけをぜんぶ捨てる */
function discardSpoiledFishAndRefresh(): void {
  const n = discardSpoiledFish();
  if (n <= 0) {
    showToast('すてる魚は いないよ');
    return;
  }
  showToast(`傷んだ魚を ${n}匹 すてた`);
  updateFishUI();
  if (typeof updateInventoryUI === 'function') updateInventoryUI();
  if (typeof saveGame === 'function') saveGame(false);
}
window.discardSpoiledFishAndRefresh = discardSpoiledFishAndRefresh;

/**
 * 初めて魚を釣った時だけ、「魚は傷む・冷蔵庫に入れると長持ち」を一言で伝える (2026/10/13 追加)。
 * カットイン(2.2秒で閉じる)と重ならないよう少し遅らせて出す。見たかどうかはセーブされる。
 */
function showFishSpoilHintOnce(): void {
  if (typeof storyFlags === 'undefined' || storyFlags.seenFishSpoilHint) return;
  storyFlags.seenFishSpoilHint = true;
  const hintGeneration = fishingStateGeneration;
  scheduleFishingHeldTimeout(() => {
    // 2026/12/26修正(周CZ): 遅延の間にセーブが置き換わっていたら、
    // 置き換え前の案内を置き換え後の冒険へ出さない
    if (hintGeneration !== fishingStateGeneration) return;
    // 釣り直後に出航・戦闘・別画面へ移った場合、古い島専用案内を
    // その画面へ持ち込まない。フラグは保存済みなので、表示を見逃しても再発しない。
    if (!islandOverlayOpen) return;
    showToast('魚は 時間が たつと 傷むよ。「もちもの」の れいぞうこに 入れておくと、傷みが ゆっくりになる！', { duration: 5200 });
  }, 2500);
  if (typeof saveGame === 'function') saveGame(false);
}

/**
 * 釣り場の近接判定+入力処理。updateTakeoProximity()と同じ設計(距離+エッジ検出)。
 * 「あわせ」の瞬間は逃げられたタイミングとシビアに競合するため、必ず釣り場の近くにいる時だけ反応する。
 */
function updateFishingProximity() {
  const dist = Math.hypot(
    islandPlayer.position.x - FISHING_POS.x,
    islandPlayer.position.z - FISHING_POS.z
  );
  // 2026/12/05 変更(FTUEフォローアップ): 向き判定を撤廃し、距離だけで反応する。
  // 島NPC(タケオ/ムキムキマン/きなこ)ではFTUE監査で撤廃済みで、釣り場だけ
  // 残っていたものを揃えた。釣りを始めるには決定キーの明示入力が要るため、
  // 通りすがりの誤発火は起きない。
  const near = dist <= 1.9;

  // 2026/10/15 追加: 釣り待機中に桎橋から離れたら中断する
  if ((fishingState === 'waiting' || fishingState === 'bite') && dist > 2.5) {
    cancelFishing();
    showToast('桎橋から 離れたので 釣りを やめた……');
    return;
  }

  const keyDown = !!(keys['z'] || keys['enter'] || keys[' ']);

  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) {
    (window as any).setIslandTalkHintVisible?.(fishingTalkHintEl, false);
    fishingInteractKeyWasDown = keyDown;
    return;
  }

  const justPressed = keyDown && !fishingInteractKeyWasDown;
  fishingInteractKeyWasDown = keyDown;

  // ヒント表示: 「あわせ」待ち中(bite)は円形ゲージのポップアップ自体が案内を出すので、
  // 吹き出しヒントは重ならないよう隠す。それ以外は通常のヒントを出す。
  // 2026/08/04 追加: つりざお未所持・えさ切れの時もひと目で分かるようにする
  if (fishingTalkHintEl) {
    // 2026/12/09 修正: 釣果演出(飛翔→結果ダイアログ)の最中は待機プロンプトを出さない
    (window as any).setIslandTalkHintVisible?.(fishingTalkHintEl, near && fishingState === 'idle' && !fishCatchPresentationOpen && !shouldHideIslandTalkHints());
    if (fishingRodTier <= 0) {
      fishingTalkHintEl.textContent = 'つりざおが ない（タケオにもらえるよ）';
    } else if (!hasAnyFishingBait()) {
      fishingTalkHintEl.textContent = 'えさが ない（どうぐやで 買えるよ）';
    } else {
      // 2026/12/25修正(周AP): とくせいえさだけ持っているとき「えさ0こ」と
      // 出ながら釣れる食い違いをなくす(リング側の表示とそろえる)。
      const premiumBaitCount = (typeof consumables !== 'undefined') ? Math.max(0, Math.floor(consumables.premiumBait || 0)) : 0;
      fishingTalkHintEl.textContent = `${interactKeyLabel()} で つりを する（えさ ${baitCount}こ${premiumBaitCount > 0 ? `・とくせい${premiumBaitCount}こ` : ''}）`;
    }
  }

  // 2026/08/15 修正(重要バグ): 「あわせ」待ち中(bite)は円形ゲージのモーダルが
  // 画面に出ている間、プレイヤーが釣り場から少し離れたり向きが変わったりしただけで
  // 上のnear判定にひっかかり、Zキーを押しても「あわせ」が反応しなくなっていた。
  // あわせの間はモーダルが唯一の入力先なので、near判定より先にここで処理してしまう。
  if (fishingState === 'bite') {
    if (justPressed && fishingRingCtrl) fishingRingCtrl.press();
    return;
  }

  if (!near || !justPressed) return;

  if (fishingState === 'idle') {
    if (isAnyIslandConfirmOpen()) return; // 2026/08/11 追加: 他の確認ダイアログと重ねて出さない
    // 2026/12/03 追加: クールダウン中にZを押しても何も起きず、壊れたように見えていたので一言出す
    if (fishingVirtualMs < fishingCooldownUntil) {
      showToast('つりの じゅんびちゅう…… もうすこし まってね');
      return;
    }
    requestStartFishing();
  }
}

// 2026/08/28 追加: const/letがwindowに自動で乗らないバグの一括修正(詳細はconfig.ts参照)
window.FISHING_ROD_TIERS = FISHING_ROD_TIERS;
window.fishingStartConfirmOpen = fishingStartConfirmOpen;
window.fishingState = fishingState;

