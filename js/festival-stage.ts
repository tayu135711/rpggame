/**
 * festival-stage.ts — イベント「おまつり屋台通り」(2026/11/18 追加、たい肥統合)
 *
 * 食べて強くなる「くうたび」らしく、戦わずに「栄養」を使って遊ぶイベント。
 * - 屋台は全部で5けん。毎日(端末の日付で)3けんが入れかわって営業する。
 * - 屋台ごとに「お題の栄養」があり、胃袋にたまった栄養をわたす(消費する)と、ごほうびがもらえる。
 *   → 島のたべもの・おべんとう・仲間を食べて栄養をためる遊びと、戦闘の総攻撃で栄養を使う遊びがつながる。
 * - 1つの屋台は1日1回まで。おまつりスタンプが5/10/15/30こたまると、特別ごほうびをもらえる。
 * - 旧たい肥の「消費期限切れの仲間を手放す」役割を「おすそわけ」として屋台通りに統合。
 *   おすそわけすると、おまつりスタンプ+1と仲間の栄養が胃袋に入る。
 * - 進行は save.ts の festival に保存する。
 */

interface FestivalStall {
  id: string;
  name: string;
  owner: string;
  /** 'balanced' は「3種類ぜんぶ ちがう栄養」(バランス)がお題 */
  need: Nutrient[] | 'balanced';
  /** ごほうびの中身(構造化)。表示と付与は共通の関数で計算する(日替わり倍率・クイズおまけ用) */
  reward: { kind: 'coins'; amount: number; label: string } | { kind: 'item'; key: string; amount: number; label: string };
  /** 店主のひとこと(屋台カードに表示) */
  say: string;
  /** わたした成功時に店主が言うひとこと */
  thanks: string;
}

interface FestivalSaveState {
  day: string;
  servedToday: string[];
  totalServed: number;
  claimedStamps: number[];
  migratedHarvest?: boolean;
}

const FESTIVAL_STAMP_GOALS: { goal: number; text: string; give: () => void }[] = [
  // 2026/12/03 追加(cp): 目標の間隔を詰める。5/10/15/30はそのまま残し、間に小さな報酬を足す。
  { goal: 3, text: 'HPポーション ×1', give: () => festivalGiveItem('potion', 1) },
  { goal: 5, text: 'HPポーション ×3', give: () => festivalGiveItem('potion', 3) },
  { goal: 7, text: 'MPポーション ×2', give: () => festivalGiveItem('mpPotion', 2) },
  {
    goal: 10,
    text: '限定装備「旅人の守り」',
    give: () => {
      // 2026/12/03 修正(小バグ): 「旅人の守り」は1回きりの限定装備。実り交換で先に
      // 手に入れていたら、ここでは重ねて渡さない(交換側のガードと対になっている)。
      if (typeof (window as any).ownsTravelerCharm === 'function' && (window as any).ownsTravelerCharm()) return;
      if (Array.isArray(window.playerEquipInventory)) {
        window.playerEquipInventory.push({
          id: 'equip-traveler-charm-' + Date.now(),
          name: '旅人の守り',
          part: '服',
          rarity: 4,
          hpBonus: 30,
          atkBonus: 8,
        });
      }
    },
  },
  { goal: 15, text: 'ゴールド袋 (300 G)', give: () => festivalGiveCoins(300) },
  // 2026/12/03 追加(cp): 目標の間隔を詰める(20・25も小さな報酬)。
  { goal: 20, text: 'ゴールド袋 (500 G)', give: () => festivalGiveCoins(500) },
  { goal: 25, text: 'げんきのかけら ×2', give: () => festivalGiveItem('revive', 2) },
  {
    goal: 30,
    text: '限定装備「まつりのはっぴ」',
    give: () => {
      if (Array.isArray(window.playerEquipInventory)) {
        window.playerEquipInventory.push({
          id: 'equip-festival-happi-' + Date.now(),
          name: 'まつりのはっぴ',
          part: '服',
          rarity: 4,
          hpBonus: 40,
          atkBonus: 10,
        });
      }
    },
  },
  // 2026/12/03 追加(cz・デコレ刷新): おまつりのスタンプ報酬に家具を追加。
  // 宝箱だけだった「カップケーキ」を、おまつりでも手に入れられるようにする。
  // 2026/12/03 修正(小バグ): 目標の並びを 30 → 35 の順に直す(以前は 35 が 30 より前にあった)。
  {
    goal: 35,
    text: '限定かざりもの「カップケーキ」',
    give: () => {
      if (typeof window.grantDecorationItem === 'function') window.grantDecorationItem('cupcake', 1);
    },
  },
  // 2026/12/04 追加(イベント連動): スタンプ報酬にもイベント連動枠を足す。
  // イベントステージの素材「まつりの実り」を少しだけ渡し、特別屋台への入口にする
  // (素材の主な入手先はイベントステージのクリア報酬。ここは紹介の意味合い)。
  {
    goal: 40,
    text: 'まつりの実り ×5（イベントの素材）',
    give: () => festivalGiveFruits(5),
  },
];

/** まつりの実りを渡す (2026/12/04 追加・イベント連動)。保管場所は たい肥側のセーブ
 * (compost.festivalFruits)。addFestivalFruits があればそちら、無ければ compost の
 * 保存/復元経由で足す(実りの屋台と同じ流儀)。 */
function festivalGiveFruits(n: number): void {
  const count = Math.max(0, Math.floor(n));
  if (count <= 0) return;
  if (typeof (window as any).addFestivalFruits === 'function') {
    (window as any).addFestivalFruits(count);
    return;
  }
  if (typeof window.getCompostSaveState === 'function' && typeof window.restoreCompostSaveState === 'function') {
    const cs: any = window.getCompostSaveState();
    cs.festivalFruits = Math.max(0, Math.floor(Number(cs.festivalFruits) || 0)) + count;
    window.restoreCompostSaveState(cs);
  }
}

/** まつりの実りの所持数 (2026/12/04 追加・イベント連動)。仕組みが無い環境では null */
function festivalFruitCount(): number | null {
  if (typeof (window as any).getFestivalFruitCount === 'function') return (window as any).getFestivalFruitCount();
  if (typeof window.getCompostSaveState === 'function') {
    const cs: any = window.getCompostSaveState();
    return Math.max(0, Math.floor(Number(cs.festivalFruits) || 0));
  }
  return null;
}

let festivalState: FestivalSaveState = { day: '', servedToday: [], totalServed: 0, claimedStamps: [], migratedHarvest: false };

function festivalGiveItem(key: string, n: number): void {
  // 2026/12/03 修正(バグ修正の弾・大2): 以前は window.playerInventory に書いていたが、
  // playerInventory はどこにも定義されていないため、薬はどこにも届いていなかった。
  // 実際の保存場所は consumables(バトル・どうぐやと同じ)。
  if (typeof consumables === 'undefined' || !consumables) return;
  const c = consumables as any;
  if (typeof c[key] === 'number') c[key] += n;
}
/** 2026/12/03 追加(バグ修正の弾・大2の救済): すでに claimed 済みのスタンプ報酬のうち、
 * 薬のぶんを一度だけまとめて付与する。バグで playerInventory に書かれていたため、
 * 受け取ったはずの薬がどこにも届いていなかった。FESTIVAL_STAMP_GOALS と同じ内容。
 * 呼び出しは save.ts のロード時(一度だけ・フラグ付き)。戻り値: 何か付与したら true。 */
const FESTIVAL_STAMP_POTION_COMPENSATION: { goal: number; key: string; n: number }[] = [
  { goal: 3, key: 'potion', n: 1 },
  { goal: 5, key: 'potion', n: 3 },
  { goal: 7, key: 'mpPotion', n: 2 },
  { goal: 25, key: 'revive', n: 2 },
];
function grantFestivalStampPotionCompensation(): boolean {
  let granted = false;
  if (typeof festivalState === 'undefined' || !Array.isArray(festivalState.claimedStamps)) return false;
  for (const c of FESTIVAL_STAMP_POTION_COMPENSATION) {
    if (!festivalState.claimedStamps.includes(c.goal)) continue;
    festivalGiveItem(c.key, c.n);
    granted = true;
  }
  return granted;
}
window.grantFestivalStampPotionCompensation = grantFestivalStampPotionCompensation;
function festivalGiveCoins(n: number): void {
  if (typeof window.coins === 'number') {
    window.coins += n;
    if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
  }
}

const FESTIVAL_STALLS: FestivalStall[] = [
  { id: 'yakitori', name: 'やきとり屋台', owner: 'あかねさん', need: ['protein', 'fat'], reward: { kind: 'coins', amount: 150, label: 'ゴールド袋' }, say: 'いらっしゃい！焼きたてだよ！', thanks: 'ありがとう！やきとりの香り、最高だったよ！' },
  { id: 'kakigori', name: 'かき氷屋台', owner: 'こおりやさん', need: ['mineral', 'vitamin'], reward: { kind: 'item', key: 'potion', amount: 2, label: 'HPポーション' }, say: '冷たくて甘いよ〜！', thanks: 'ひんやりしたね！また来てね！' },
  { id: 'oden', name: 'おでん屋台', owner: 'だいこんじいさん', need: ['carb', 'protein'], reward: { kind: 'item', key: 'mpPotion', amount: 2, label: 'MPポーション' }, say: 'あったかいおでん、どうだい？', thanks: 'ふぅ、温まったよ。ありがとう！' },
  { id: 'fruit', name: 'くだもの屋台', owner: 'みかんちゃん', need: ['vitamin', 'carb'], reward: { kind: 'item', key: 'revive', amount: 1, label: 'げんきのかけら' }, say: '甘いくだもの、いかが？', thanks: '甘くて元気が出たよ！ありがとう！' },
  { id: 'balance', name: 'ばらんす大盛り屋台', owner: 'まんぷく店長', need: 'balanced', reward: { kind: 'coins', amount: 400, label: 'ゴールド袋' }, say: 'バランスが大事だよ！', thanks: '見事なバランスだ！まんぷくだよ！' },
];

/* ---------------------------------------------------------
   2026/12/03 追加(ct): おまつりC — 実りの屋台(実りと料理・材料の交換)
   おまつりを、栄養(胃袋)と実りと料理が集まる場所にする。実りで畑の収穫物と
   おまつり限定のおべんとうが手に入る。限定メニューは既存の料理の仕組み
   (cookedMeals)を使い、出発時に食べると栄養が胃袋に入る。
--------------------------------------------------------- */
interface FestivalHarvestTrade {
  id: string;
  name: string;
  desc: string;
  costBerries: number;
  costNuts: number;
  /** 'vegetable' | 'herb' は畑の収穫物、'meal' は限定おべんとう */
  kind: 'vegetable' | 'herb' | 'meal';
  meal?: { name: string; description: string; atkMult: number; poisonResist: number; critBonus: number; nutrient: Nutrient };
}
const FESTIVAL_HARVEST_TRADES: FestivalHarvestTrade[] = [
  { id: 'fest-vegetable', name: 'やさい ×1', desc: '畑の収穫物。組み合わせ料理の材料になるよ', costBerries: 3, costNuts: 0, kind: 'vegetable' },
  { id: 'fest-herb', name: 'ハーブ ×1', desc: '畑の収穫物。組み合わせ料理の材料になるよ', costBerries: 0, costNuts: 3, kind: 'herb' },
  {
    id: 'fest-yakitori', name: 'おまつりやきとり', desc: 'おまつり限定のおべんとう。攻撃力が15%アップ', costBerries: 2, costNuts: 1, kind: 'meal',
    meal: { name: 'おまつりやきとり', description: '攻撃力が15%アップ', atkMult: 1.15, poisonResist: 0, critBonus: 0, nutrient: 'protein' },
  },
  {
    id: 'fest-kakigori', name: 'まつりのかき氷', desc: 'おまつり限定のおべんとう。食中毒に強くなる', costBerries: 3, costNuts: 0, kind: 'meal',
    meal: { name: 'まつりのかき氷', description: '食中毒に強くなる', atkMult: 1, poisonResist: 0.4, critBonus: 0, nutrient: 'vitamin' },
  },
];

/** 実りの屋台で交換する (2026/12/03 追加 ct)。実りが足りなければ false */
function tradeFestivalHarvest(id: string): boolean {
  const trade = FESTIVAL_HARVEST_TRADES.find(t => t.id === id);
  if (!trade) return false;
  if (typeof window.getCompostSaveState !== 'function') return false;
  const compostState = window.getCompostSaveState();
  if (compostState.berries < trade.costBerries || compostState.nuts < trade.costNuts) {
    if (typeof window.showToast === 'function') window.showToast('実りが たりないよ');
    return false;
  }
  compostState.berries -= trade.costBerries;
  compostState.nuts -= trade.costNuts;
  if (typeof window.restoreCompostSaveState === 'function') window.restoreCompostSaveState(compostState);
  if (trade.kind === 'meal' && trade.meal) {
    if (typeof (window as any).addCookedMeal === 'function') {
      (window as any).addCookedMeal({ ...trade.meal, uses: 1 });
    }
  } else if (typeof (window as any).grantFieldHarvest === 'function') {
    (window as any).grantFieldHarvest(trade.kind, 1);
  }
  if (typeof window.saveGame === 'function') window.saveGame(false);
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.coin === 'function') window.SFX.coin();
  if (typeof window.showToast === 'function') window.showToast(`「${trade.name}」を手に入れた！`);
  renderFestivalModal();
  return true;
}
window.tradeFestivalHarvest = tradeFestivalHarvest;

/* ---------------------------------------------------------
   2026/12/04 追加(イベント連動): 特別屋台(まつりの実りと交換)
   イベントステージ(101〜104)のクリア報酬でもらえる共通素材「まつりの実り」で
   交換する屋台。日替わりローテーションには入らず、いつでも開いている。
   ここでしか手に入らない目玉(限定おべんとう・限定かざりもの)と、
   村や島の店では後半まで買えない上位の薬を早めに回せる枠を用意する。
   素材の保管は たい肥側のセーブ(compost.festivalFruits)。交換は
   spendFestivalFruits(無ければ compost の保存/復元経由)で行う。
--------------------------------------------------------- */
interface FestivalSpecialTrade {
  id: string;
  name: string;
  desc: string;
  costFruits: number;
  /** 'item' は consumables へ、'meal' は限定おべんとう、'decoration' はかざりもの */
  kind: 'item' | 'meal' | 'decoration';
  itemKey?: string;
  amount?: number;
  meal?: { name: string; description: string; atkMult: number; poisonResist: number; critBonus: number; uses: number; nutrient: Nutrient };
  decorationKey?: string;
}
const FESTIVAL_SPECIAL_TRADES: FestivalSpecialTrade[] = [
  { id: 'special-potion-max', name: 'まんたんぐすり ×1', desc: 'HPを全回復する一番強い薬。店ではステージ13まで買えない', costFruits: 3, kind: 'item', itemKey: 'potionMax', amount: 1 },
  { id: 'special-revive-max', name: 'せいなるふっかつのくすり ×1', desc: '倒れた仲間をHP全回復で復活。店ではステージ12まで買えない', costFruits: 3, kind: 'item', itemKey: 'reviveMax', amount: 1 },
  { id: 'special-scent', name: 'あまい香り ×2', desc: '弁当につめやすくなる香り。ダイヤショップでしか買えない品', costFruits: 2, kind: 'item', itemKey: 'sweetScent', amount: 2 },
  {
    id: 'special-full-course', name: 'まつりフルコース', desc: '特別屋台だけのおべんとう。攻撃力20%アップ＋会心率+5%、2食分', costFruits: 4, kind: 'meal',
    meal: { name: 'まつりフルコース', description: '攻撃力20%アップ＋会心率+5%', atkMult: 1.2, poisonResist: 0, critBonus: 0.05, uses: 2, nutrient: 'protein' },
  },
  { id: 'special-glowmushroom', name: '限定かざりもの「光るキノコ」', desc: 'まつりの実りで交換できる光るキノコ。島に飾れるよ', costFruits: 5, kind: 'decoration', decorationKey: 'glowmushroom' },
  // 2026/12/06 追加(宝箱見直し Phase 1): 宝箱限定だったカップケーキの移行先として、光るキノコと同じ棚に追加。
  { id: 'special-cupcake', name: '限定かざりもの「カップケーキ」', desc: 'まつりの実りで交換できるカップケーキ。島に飾れるよ', costFruits: 5, kind: 'decoration', decorationKey: 'cupcake' },
];

/** 特別屋台で交換する (2026/12/04 追加)。まつりの実りが足りなければ false */
function tradeFestivalSpecial(id: string): boolean {
  const trade = FESTIVAL_SPECIAL_TRADES.find(t => t.id === id);
  if (!trade) return false;
  // 素材を消費する。spendFestivalFruits があればそれを使い、無ければ compost 経由。
  let spent = false;
  if (typeof (window as any).spendFestivalFruits === 'function') {
    spent = (window as any).spendFestivalFruits(trade.costFruits);
  } else if (typeof window.getCompostSaveState === 'function' && typeof window.restoreCompostSaveState === 'function') {
    const cs: any = window.getCompostSaveState();
    const have = Math.max(0, Math.floor(Number(cs.festivalFruits) || 0));
    if (have >= trade.costFruits) {
      cs.festivalFruits = have - trade.costFruits;
      window.restoreCompostSaveState(cs);
      spent = true;
    }
  }
  if (!spent) {
    if (typeof window.showToast === 'function') window.showToast('まつりの実りが たりないよ（イベントステージのクリア報酬だよ）');
    return false;
  }
  if (trade.kind === 'item' && trade.itemKey) {
    festivalGiveItem(trade.itemKey, trade.amount || 1);
  } else if (trade.kind === 'meal' && trade.meal) {
    if (typeof (window as any).addCookedMeal === 'function') {
      (window as any).addCookedMeal({ ...trade.meal });
    }
  } else if (trade.kind === 'decoration' && trade.decorationKey) {
    if (typeof window.grantDecorationItem === 'function') window.grantDecorationItem(trade.decorationKey, 1);
  }
  if (typeof window.saveGame === 'function') window.saveGame(false);
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.coin === 'function') window.SFX.coin();
  if (typeof window.showToast === 'function') window.showToast(`「${trade.name}」を手に入れた！`);
  renderFestivalModal();
  return true;
}
window.tradeFestivalSpecial = tradeFestivalSpecial;

/* ---------------------------------------------------------
   2026/12/03 追加(cp): 日替わりのごほうび変化
   - 「大あたりの日」: 日付のハッシュで決まる、たまに来る日。その日は全屋台のごほうび2倍。
   - 「きょうの特別な屋台」: 毎日1けんだけ選ばれる屋台。その屋台のごほうび2倍。
   どちらも重なっても倍率は2倍のまま(掛け算しない)。既存のごほうびの種類の範囲で増やすだけ。
--------------------------------------------------------- */
function festivalDayHash(dayKey: string): number {
  let seed = 0;
  for (let i = 0; i < dayKey.length; i++) seed = (seed * 31 + dayKey.charCodeAt(i)) >>> 0;
  return seed;
}

/** たまに来る「大あたりの日」かどうか(約7日に1日)。同じ日は何度開いても同じ結果。 */
function isFestivalLuckyDay(dayKey: string = getFestivalDayKey()): boolean {
  return festivalDayHash(dayKey) % 7 === 0;
}

/** きょうの特別な屋台のid(毎日1けん)。日付のハッシュで、きょう営業する3けんの中から決まる。 */
function getFestivalSpecialStallId(dayKey: string = getFestivalDayKey()): string | null {
  const today = getFestivalTodayStalls(dayKey);
  if (today.length === 0) return null;
  return today[festivalDayHash(dayKey + ':special') % today.length]!.id;
}

/** その屋台のごほうび倍率(大あたりの日か特別な屋台なら2倍、重なっても2倍のまま)。 */
function festivalRewardMult(stallId: string, dayKey: string = getFestivalDayKey()): number {
  return (isFestivalLuckyDay(dayKey) || getFestivalSpecialStallId(dayKey) === stallId) ? 2 : 1;
}

/** 倍率をかけたごほうびの表示文。 */
function festivalRewardText(stall: FestivalStall, dayKey: string = getFestivalDayKey()): string {
  const mult = festivalRewardMult(stall.id, dayKey);
  return stall.reward.kind === 'coins'
    ? `${stall.reward.label} (${stall.reward.amount * mult} G)`
    : `${stall.reward.label} ×${stall.reward.amount * mult}`;
}

/**
 * ごほうびを実際に付与する。quizCorrect が true(屋台クイズに正解)ならおまけつき:
 * コインは基本額の半分を追加、アイテムは1こ追加。まちがえてもごほうびは減らない。
 * 付与した内容の表示文を返す。
 */
function festivalApplyReward(stall: FestivalStall, quizCorrect: boolean, dayKey: string = getFestivalDayKey()): string {
  const mult = festivalRewardMult(stall.id, dayKey);
  if (stall.reward.kind === 'coins') {
    const amount = stall.reward.amount * mult + (quizCorrect ? Math.round(stall.reward.amount / 2) : 0);
    festivalGiveCoins(amount);
    return `${stall.reward.label} (${amount} G)`;
  }
  const amount = stall.reward.amount * mult + (quizCorrect ? 1 : 0);
  festivalGiveItem(stall.reward.key, amount);
  return `${stall.reward.label} ×${amount}`;
}

/** Asia/Tokyo の日付キー。例: 2026-11-18
 * 2026/12/03 修正(小バグS9): 端末時刻ではなく Asia/Tokyo の日付キーに統一
 * (ログイン報酬・海賊・天気と同じ)。getGameDayKey が無ければ端末時刻にフォールバック。 */
function getFestivalDayKey(date: Date = new Date()): string {
  if (typeof getGameDayKey === 'function') return getGameDayKey(date);
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${m}-${d}`;
}

/** 日付から決まる「きょう営業する屋台3けん」。同じ日は何度開いても同じ並びになる。 */
function getFestivalTodayStalls(dayKey: string = getFestivalDayKey()): FestivalStall[] {
  let seed = 0;
  for (let i = 0; i < dayKey.length; i++) seed = (seed * 31 + dayKey.charCodeAt(i)) >>> 0;
  const pool = FESTIVAL_STALLS.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    const tmp = pool[i]!;
    pool[i] = pool[j]!;
    pool[j] = tmp;
  }
  return pool.slice(0, 3);
}

function ensureFestivalToday(): void {
  const today = getFestivalDayKey();
  if (festivalState.day !== today) {
    festivalState.day = today;
    festivalState.servedToday = [];
  }
}

function getFestivalSaveState(): FestivalSaveState {
  ensureFestivalToday();
  return {
    day: festivalState.day,
    servedToday: [...new Set(festivalState.servedToday)],
    totalServed: Math.max(0, Math.floor(festivalState.totalServed || 0)),
    claimedStamps: [...new Set(festivalState.claimedStamps)],
    migratedHarvest: !!festivalState.migratedHarvest,
  };
}

function restoreFestivalSaveState(raw: Partial<FestivalSaveState> = {}): void {
  const validIds = FESTIVAL_STALLS.map(s => s.id);
  const goals = FESTIVAL_STAMP_GOALS.map(g => g.goal);
  festivalState = {
    day: typeof raw.day === 'string' ? raw.day : '',
    servedToday: Array.isArray(raw.servedToday) ? [...new Set(raw.servedToday.filter(id => validIds.includes(id)))] : [],
    totalServed: Math.max(0, Math.floor(Number(raw.totalServed) || 0)),
    claimedStamps: Array.isArray(raw.claimedStamps) ? [...new Set(raw.claimedStamps.map(Number).filter(n => goals.includes(n)))] : [],
    migratedHarvest: !!raw.migratedHarvest,
  };
  ensureFestivalToday();
}

window.getFestivalSaveState = getFestivalSaveState;
window.restoreFestivalSaveState = restoreFestivalSaveState;
window.getFestivalTodayStalls = getFestivalTodayStalls;

function getFestivalStomach(): Nutrient[] {
  return (typeof nutrientBuffer !== 'undefined') ? nutrientBuffer.slice() : [];
}

function festivalNutrientName(n: Nutrient): string {
  return (typeof NUTRIENT_NAMES !== 'undefined' && NUTRIENT_NAMES[n]) || n;
}

function festivalNeedText(stall: FestivalStall): string {
  return stall.need === 'balanced'
    ? '3つとも ちがう栄養'
    : stall.need.map(festivalNutrientName).join(' + ');
}

/** その屋台に、いまの胃袋でわたせるか。わたせない理由も返す。 */
function checkFestivalStall(stall: FestivalStall): { ok: boolean; reason: string } {
  ensureFestivalToday();
  if (festivalState.servedToday.includes(stall.id)) return { ok: false, reason: 'きょうは もうおなかいっぱい' };
  const stomach = getFestivalStomach();
  if (stall.need === 'balanced') {
    const distinct = new Set(stomach);
    return distinct.size >= 3 && stomach.length >= 3 ? { ok: true, reason: '' } : { ok: false, reason: '胃袋に ちがう栄養が3つ ほしいな' };
  }
  const left = stomach.slice();
  for (const n of stall.need) {
    const idx = left.indexOf(n);
    if (idx < 0) return { ok: false, reason: `${festivalNutrientName(n)}が たりないよ` };
    left.splice(idx, 1);
  }
  return { ok: true, reason: '' };
}

/** スタンプ目標達成チェック＆報酬付与 */
function checkFestivalStampRewards(): string[] {
  const stampMsgs: string[] = [];
  FESTIVAL_STAMP_GOALS.forEach(g => {
    if (festivalState.totalServed >= g.goal && !festivalState.claimedStamps.includes(g.goal)) {
      festivalState.claimedStamps.push(g.goal);
      g.give();
      stampMsgs.push(`スタンプ${g.goal}こ達成！「${g.text}」`);
    }
  });
  return stampMsgs;
}

/**
 * 屋台に栄養をわたして、ごほうびを受け取る。成功したら true。
 * quizCorrect: 屋台クイズに正解したとき true(ごほうびにおまけがつく)。まちがえてもごほうびは減らない。
 * クイズ自体は tryServeFestivalStall() が開く。直接呼ぶとクイズなしでそのまま渡す(テスト用)。
 */
function serveFestivalStall(stallId: string, quizCorrect: boolean = false): boolean {
  const stall = FESTIVAL_STALLS.find(s => s.id === stallId);
  if (!stall) return false;
  if (!getFestivalTodayStalls().some(s => s.id === stallId)) return false; // きょうは休み
  const check = checkFestivalStall(stall);
  if (!check.ok) {
    if (typeof window.showToast === 'function') window.showToast(check.reason);
    return false;
  }
  const toSpend: Nutrient[] = stall.need === 'balanced' ? Array.from(new Set(getFestivalStomach())).slice(0, 3) : stall.need.slice();
  if (typeof consumeNutrient === 'function') toSpend.forEach(n => consumeNutrient(n));
  const rewardMsg = festivalApplyReward(stall, quizCorrect);
  // 2026/12/03 追加(ct・おまつりC): わたした栄養が畑の作物の栄養と合うと、畑が育つ(たい肥+1)。
  // 胃袋の栄養→屋台→畑→料理→胃袋の循環が、ここでつながる。
  let cycleBonusText = '';
  const cropInfo = (typeof (window as any).getFieldCropInfo === 'function') ? (window as any).getFieldCropInfo() : null;
  if (cropInfo && toSpend.includes(cropInfo.nutrient) && typeof (window as any).addCompostGrowth === 'function') {
    (window as any).addCompostGrowth(1);
    cycleBonusText = '（畑の作物と相性ぴったり！ たい肥+1）';
  }
  festivalState.servedToday.push(stall.id);
  festivalState.totalServed += 1;
  const stampMsgs = checkFestivalStampRewards();
  if (typeof window.saveGame === 'function') window.saveGame(false);
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.coin === 'function') window.SFX.coin();
  if (typeof window.showToast === 'function') {
    // 2026/12/03 追加(cp): 店主のひとこと(セリフ)を成功時の表示に入れる。
    window.showToast(`${stall.owner}「${stall.thanks}」 「${rewardMsg}」をもらった！${cycleBonusText}${quizCorrect ? '（クイズせいかいで おまけつき！）' : ''}`);
    stampMsgs.forEach(m => window.showToast(m));
  }
  renderFestivalModal();
  return true;
}
window.serveFestivalStall = serveFestivalStall;

/* ---------------------------------------------------------
   2026/12/03 追加(cp): 屋台のクイズ(おまつりB)
   「わたす」を押したら、豆知識クイズに1問答えてから渡す。既存の豆知識クイズの仕組み
   (getRandomQuizQuestion)と回廊のクイズモーダル(shrine-quiz-modal)を流用する。
   正解ならごほうびにおまけ、まちがえてもごほうびはそのまま。クイズが作れないときは
   クイズなしでそのまま渡す。おまつりモーダルはいったん閉じ、終わったら開き直す。
--------------------------------------------------------- */
let festivalQuizStallId: string | null = null;
let festivalQuizCorrect: boolean = false;

function tryServeFestivalStall(stallId: string): void {
  const stall = FESTIVAL_STALLS.find(s => s.id === stallId);
  if (!stall) return;
  if (!getFestivalTodayStalls().some(s => s.id === stallId)) {
    if (typeof window.showToast === 'function') window.showToast('きょうは お休みだよ');
    return;
  }
  const check = checkFestivalStall(stall);
  if (!check.ok) {
    if (typeof window.showToast === 'function') window.showToast(check.reason);
    return;
  }
  const quiz = (typeof getRandomQuizQuestion === 'function') ? getRandomQuizQuestion() : null;
  if (!quiz) {
    serveFestivalStall(stallId, false);
    return;
  }
  festivalQuizStallId = stallId;
  festivalQuizCorrect = false;
  openFestivalStallQuiz(quiz);
}
window.tryServeFestivalStall = tryServeFestivalStall;

function openFestivalStallQuiz(quiz: any): void {
  const modal = document.getElementById('shrine-quiz-modal');
  const titleEl = document.getElementById('shrine-quiz-title');
  const qEl = document.getElementById('shrine-quiz-question');
  const optsEl = document.getElementById('shrine-quiz-options');
  const resultEl = document.getElementById('shrine-quiz-result');
  const nextBtn = document.getElementById('btn-shrine-quiz-next') as HTMLButtonElement | null;
  const gateNoEl = document.getElementById('shrine-quiz-gate-no');
  if (!modal || !titleEl || !qEl || !optsEl || !resultEl || !nextBtn) {
    // クイズの画面が無いときは、クイズなしでそのまま渡す
    if (festivalQuizStallId) serveFestivalStall(festivalQuizStallId, false);
    return;
  }
  closeFestivalModal();
  if (typeof dialogueOpen !== 'undefined') dialogueOpen = true;
  window.dialogueOpen = true;
  if (gateNoEl) gateNoEl.innerHTML = ''; // 回廊の鳥居ドットは屋台クイズでは出さない
  titleEl.textContent = '屋台のクイズ';
  qEl.innerHTML = (typeof (window as any).quizQuestionHtml === 'function')
    ? (window as any).quizQuestionHtml(quiz.question)
    : festivalEscape('この説明は、何についての話でしょう？') + '<span class="quiz-question-text">' + festivalEscape(quiz.question) + '</span>';
  resultEl.style.display = 'none';
  nextBtn.style.display = 'none';
  nextBtn.textContent = 'ごほうびを受け取る';
  optsEl.style.display = 'grid';
  optsEl.innerHTML = quiz.options.map((opt: any, i: number) =>
    `<button class="btn quiz-option-btn" data-idx="${i}">${festivalEscape(String(opt))}</button>`
  ).join('');
  modal.style.display = 'flex';
  optsEl.querySelectorAll('button[data-idx]').forEach(btn => {
    btn.addEventListener('click', () => {
      const chosen = quiz.options[Number((btn as HTMLElement).dataset.idx)];
      optsEl.style.display = 'none';
      resultEl.style.display = 'block';
      nextBtn.style.display = 'inline-block';
      festivalQuizCorrect = (chosen === quiz.correctAnswer);
      const tipHtml = (typeof (window as any).quizContentHtml === 'function') ? (window as any).quizContentHtml(quiz.correctContent) : '';
      if (festivalQuizCorrect) {
        resultEl.innerHTML = `せいかい！<br><span style="color:var(--green); font-size:12px;">${festivalEscape(quiz.correctTitle)}</span>${tipHtml}`;
        if (typeof SFX !== 'undefined' && typeof SFX.levelUp === 'function') SFX.levelUp();
      } else {
        resultEl.innerHTML = `ざんねん…正解は「${festivalEscape(quiz.correctAnswer)}」<br><span style="color:#aaa; font-size:var(--fs-xs);">${festivalEscape(quiz.correctTitle)}</span>${tipHtml}`;
        if (typeof SFX !== 'undefined' && typeof SFX.captureFail === 'function') SFX.captureFail();
      }
    }, { once: true });
  });
  nextBtn.onclick = () => {
    modal.style.display = 'none';
    if (typeof dialogueOpen !== 'undefined') dialogueOpen = false;
    document.body.classList.remove('dialogue-active');
    window.dialogueOpen = false;
    const stallId = festivalQuizStallId;
    festivalQuizStallId = null;
    if (stallId) serveFestivalStall(stallId, festivalQuizCorrect);
    openFestivalModal();
  };
}

/* ---------------------------------------------------------
   たい肥の統合: 期限切れ仲間の「屋台におすそわけ」機能
--------------------------------------------------------- */
function isFestivalShareEligible(fighter: Fighter | null | undefined): fighter is Fighter {
  return !!fighter
    && typeof box !== 'undefined' && Array.isArray(box) && box.includes(fighter)
    && (typeof party === 'undefined' || !party.includes(fighter))
    && !fighter.isTrainer
    && !fighter.isGuestNPC
    && !fighter.isDrawnAlly
    && typeof isFreshnessTarget === 'function'
    && isFreshnessTarget(fighter)
    && typeof getDeadlineType === 'function'
    && getDeadlineType(fighter) === 'use'
    && typeof getFreshnessStatus === 'function'
    && typeof FRESHNESS_STATUS !== 'undefined'
    && getFreshnessStatus(fighter) === FRESHNESS_STATUS.SPOILED;
}

function getFighterNutrientForShare(fighter: Fighter): Nutrient {
  if (typeof (window as any).getNutrientOfFighter === 'function') {
    return (window as any).getNutrientOfFighter(fighter);
  }
  const f = fighter as any;
  if (Array.isArray(f.nutrients) && f.nutrients.length) return f.nutrients[0];
  const cat = (typeof (window as any).getFoodCategory === 'function') ? (window as any).getFoodCategory(fighter) : null;
  if (typeof FOOD_CATEGORY !== 'undefined') {
    if (cat === FOOD_CATEGORY.MEAT || cat === FOOD_CATEGORY.SEAFOOD) return 'protein';
    if (cat === FOOD_CATEGORY.FRUIT) return 'vitamin';
  }
  return 'carb';
}

function shareBoxMemberToFestival(index: number): void {
  if (typeof box === 'undefined' || !Array.isArray(box)) return;
  const fighter = box[index];
  if (!isFestivalShareEligible(fighter)) {
    if (typeof window.showToast === 'function') {
      window.showToast('屋台におすそわけできるのは 消費期限が切れた仲間だけだよ');
    }
    if (typeof (window as any).renderBoxRoster === 'function') (window as any).renderBoxRoster();
    return;
  }

  const name = fighter.name;
  const nutrient = getFighterNutrientForShare(fighter);
  const nutrientName = festivalNutrientName(nutrient);
  const confirmMsg = `${name}を 屋台におすそわけする？\n屋台のみんなに喜ばれ、おまつりスタンプ+1 と ${nutrientName}の栄養が胃袋に入ります。（ボックスからはいなくなります）`;

  const doShare = () => {
    const currentIndex = box.indexOf(fighter);
    if (currentIndex < 0 || !isFestivalShareEligible(fighter)) {
      if (typeof window.showToast === 'function') {
        window.showToast('この仲間は もう おすそわけできないよ');
      }
      return;
    }

    // 2026/12/06 追加(宝箱見直し Phase 3): 専用装備を付けていたら所持に戻す (アイテムは消えない)
    if (typeof detachSignatureEquip === 'function') detachSignatureEquip(fighter);
    box.splice(currentIndex, 1);
    festivalState.totalServed += 1;

    // 胃袋に栄養を追加
    if (typeof (window as any).addNutrient === 'function') {
      (window as any).addNutrient(nutrient);
    } else if (typeof (window as any).nutrientBuffer !== 'undefined') {
      (window as any).nutrientBuffer.push(nutrient);
      while ((window as any).nutrientBuffer.length > 3) (window as any).nutrientBuffer.shift();
      if (typeof (window as any).updateNutritionStatusUI === 'function') (window as any).updateNutritionStatusUI();
    }

    const stampMsgs = checkFestivalStampRewards();

    if (typeof (window as any).SFX !== 'undefined') {
      if (typeof (window as any).SFX.coin === 'function') (window as any).SFX.coin();
      else if (typeof (window as any).SFX.save === 'function') (window as any).SFX.save();
    }

    if (typeof window.showToast === 'function') {
      window.showToast(`${name}をおすそわけした！スタンプ+1 と ${nutrientName}をもらったよ`);
      stampMsgs.forEach(m => window.showToast(m));
    }

    if (typeof (window as any).saveGame === 'function') (window as any).saveGame(false);
    if (typeof (window as any).renderBoxRoster === 'function') (window as any).renderBoxRoster();
    const modal = document.getElementById('festival-modal');
    if (modal && modal.style.display === 'flex') {
      renderFestivalModal();
    }
  };

  if (typeof (window as any).openConfirmDialog === 'function') {
    (window as any).openConfirmDialog({
      message: confirmMsg,
      yesLabel: 'おすそわけする',
      noLabel: 'やめる',
      onYes: doShare,
    });
  } else {
    if (typeof window.confirm === 'function' ? window.confirm(confirmMsg) : true) {
      doShare();
    }
  }
}

/** 旧セーブの野いちご・木の実をおまつりスタンプ・コインへ移行 */
function migrateHarvestToFestival(compost: Partial<CompostSaveState> | null | undefined): { stamps: number; coins: number } {
  if (!compost || festivalState.migratedHarvest) return { stamps: 0, coins: 0 };
  const berries = Math.max(0, Math.floor(Number(compost.berries) || 0));
  const nuts = Math.max(0, Math.floor(Number(compost.nuts) || 0));
  const growth = Math.max(0, Math.floor(Number(compost.growth) || 0));

  if (berries === 0 && nuts === 0 && growth === 0) {
    festivalState.migratedHarvest = true;
    return { stamps: 0, coins: 0 };
  }

  // 木の実: 1個につきスタンプ1
  // 野いちご: 2個につきスタンプ1、余り1個はコイン100G
  // たい肥成長: 3ごとにスタンプ1
  const nutStamps = nuts;
  const berryStamps = Math.floor(berries / 2);
  const berryRemainderCoins = (berries % 2) * 100;
  const growthStamps = Math.floor(growth / 3);

  const totalStamps = nutStamps + berryStamps + growthStamps;
  const totalCoins = berryRemainderCoins;

  festivalState.totalServed += totalStamps;
  festivalState.migratedHarvest = true;

  if (totalCoins > 0) {
    festivalGiveCoins(totalCoins);
  }

  checkFestivalStampRewards();

  // 旧実りを消費済みにする
  compost.berries = 0;
  compost.nuts = 0;

  return { stamps: totalStamps, coins: totalCoins };
}

window.isFestivalShareEligible = isFestivalShareEligible;
window.shareBoxMemberToFestival = shareBoxMemberToFestival;
window.migrateHarvestToFestival = migrateHarvestToFestival;
// 互換性のためのエイリアス (2026/12/03 整理 E-06/Q-04):
// isFestivalShareEligible は isCompostEligible と条件が同一 (box 含む・party 除外・
// isTrainer/isGuestNPC/isDrawnAlly 除外・isFreshnessTarget・期限 'use'・SPOILED) で、
// box/party/getDeadlineType 等が未定義でも落ちない typeof ガード付きの防御版。
// こちらを window.isCompostEligible の正とする。island-dex.ts:1049 は
// window.isFestivalShareEligible?.(...) ?? window.isCompostEligible?.(...) と
// 両方を見ており、festival 版が無い古い読み込み順でも compost 版に落ちる。
window.isCompostEligible = isFestivalShareEligible;
window.compostBoxMember = shareBoxMemberToFestival;

function festivalEscape(v: string): string {
  return v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));
}

/** 屋台通りを「一覧のタブ」ではなく、入場する会場として見せる共通ビジュアル。 */
function festivalSceneMarkup(): string {
  return `<div class="festival-stage-scene" role="img" aria-label="提灯と屋台が並ぶおまつり会場">
    <div class="festival-scene-sky"></div>
    <div class="festival-scene-lanterns"><i>🏮</i><i>🏮</i><i>🏮</i><i>🏮</i><i>🏮</i></div>
    <div class="festival-scene-stalls"><b>おでん</b><b>かき氷</b><b>やきとり</b><b>くだもの</b></div>
    <div class="festival-scene-path"><span>✦</span><span>✦</span><span>✦</span></div>
    <div class="festival-scene-sign">きょうの屋台 3けん</div>
  </div>`;
}

function ensureFestivalModal(): HTMLElement {
  let modal = document.getElementById('festival-modal');
  if (modal) return modal;
  modal = document.createElement('div');
  modal.id = 'festival-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-label', 'おまつり屋台通り');
  modal.innerHTML = '<div id="festival-box"></div>';
  modal.addEventListener('click', (e) => { if (e.target === modal) closeFestivalModal(); });
  document.body.appendChild(modal);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal && modal.style.display === 'flex') closeFestivalModal();
  });
  return modal;
}

function renderFestivalModal(): void {
  const boxEl = document.getElementById('festival-box');
  if (!boxEl) return;
  ensureFestivalToday();
  const stomach = getFestivalStomach();
  const stomachHtml = stomach.length
    ? stomach.map(n => `<span class="festival-chip nutrition-${n}">${festivalEscape(festivalNutrientName(n))}</span>`).join('')
    : '<span class="festival-chip empty">からっぽ</span>';
  const stalls = getFestivalTodayStalls();
  const specialId = getFestivalSpecialStallId();
  const lucky = isFestivalLuckyDay();
  const stallHtml = stalls.map(s => {
    const c = checkFestivalStall(s);
    const done = festivalState.servedToday.includes(s.id);
    const isSpecial = s.id === specialId;
    return `<div class="festival-stall${done ? ' done' : ''}${isSpecial ? ' special' : ''}">` +
      `<div class="festival-stall-head"><strong>${festivalEscape(s.name)}</strong><span>${festivalEscape(s.owner)}</span></div>` +
      // 2026/12/03 追加(cp): 店主のひとことと、特別な屋台の目印。
      `<div class="festival-stall-say">${festivalEscape(s.owner)}「${festivalEscape(s.say)}」</div>` +
      (isSpecial ? `<div class="festival-stall-special">★ きょうの特別な屋台（ごほうび2倍！）</div>` : '') +
      `<div class="festival-stall-need">お題：${festivalEscape(festivalNeedText(s))}</div>` +
      `<div class="festival-stall-reward">ごほうび：${festivalEscape(festivalRewardText(s))}</div>` +
      `<button type="button" class="festival-serve" data-stall="${s.id}"${c.ok ? '' : ' disabled'} onclick="tryServeFestivalStall('${s.id}')">${done ? 'ごちそうさま！' : c.ok ? 'わたす（クイズに挑戦）' : festivalEscape(c.reason)}</button>` +
      `</div>`;
  }).join('');
  const next = FESTIVAL_STAMP_GOALS.find(g => !festivalState.claimedStamps.includes(g.goal));
  const stampHtml = FESTIVAL_STAMP_GOALS.map(g => {
    const got = festivalState.claimedStamps.includes(g.goal);
    return `<li class="${got ? 'got' : ''}"><b>${g.goal}こ</b> ${festivalEscape(g.text)}${got ? ' ✓' : ''}</li>`;
  }).join('');

  // おすそわけ可能な仲間の確認
  const eligibleShareMembers: { fighter: Fighter; index: number }[] = [];
  if (typeof box !== 'undefined' && Array.isArray(box)) {
    box.forEach((f, idx) => {
      if (isFestivalShareEligible(f)) eligibleShareMembers.push({ fighter: f, index: idx });
    });
  }
  let shareHtml = '';
  if (eligibleShareMembers.length > 0) {
    shareHtml = `<div class="festival-share-box">` +
      `<div class="festival-share-head">` +
        `<strong>📦 期限切れ仲間のおすそわけ</strong>` +
        `<span>（スタンプ+1 ＆ 栄養）</span>` +
      `</div>` +
      `<p class="festival-share-desc">消費期限が切れた仲間が <b>${eligibleShareMembers.length}人</b> います。屋台におすそわけして、スタンプと栄養をもらおう！</p>` +
      `<div class="festival-share-list">` +
        eligibleShareMembers.map(item => {
          const n = getFighterNutrientForShare(item.fighter);
          const nName = festivalNutrientName(n);
          return `<div class="festival-share-item">` +
            `<span class="festival-share-name">${festivalEscape(item.fighter.name)}</span>` +
            `<span class="festival-chip nutrition-${n}">${festivalEscape(nName)}</span>` +
            `<button type="button" class="festival-share-btn" onclick="shareBoxMemberToFestival(${item.index})">おすそわけ</button>` +
          `</div>`;
        }).join('') +
      `</div>` +
    `</div>`;
  } else {
    shareHtml = `<div class="festival-share-box empty">` +
      `<div class="festival-share-head"><strong>📦 屋台へのおすそわけ</strong></div>` +
      `<p class="festival-share-hint">ボックスで消費期限が切れた仲間は、ここやボックス詳細から屋台へ「おすそわけ」できます。スタンプ+1 と仲間の栄養が手に入ります。</p>` +
    `</div>`;
  }

  // 2026/12/03 追加(ct・おまつりC): 実りの屋台。実りで畑の収穫物と限定おべんとうを交換する。
  // 実りの在庫を持つ仕組みが無い環境(古いテスト用など)では、この欄は出さない。
  let harvestTradeHtml = '';
  if (typeof window.getCompostSaveState === 'function') {
    const compostState = window.getCompostSaveState();
    const field = (typeof (window as any).getFieldHarvestCounts === 'function')
      ? (window as any).getFieldHarvestCounts()
      : { vegetable: 0, herb: 0, berries: 0, nuts: 0 };
    const cropInfoForModal = (typeof (window as any).getFieldCropInfo === 'function') ? (window as any).getFieldCropInfo() : null;
    const cropText = cropInfoForModal
      ? `畑では「${cropInfoForModal.name}」を育てているよ（${festivalNutrientName(cropInfoForModal.nutrient)}と相性ぴったり！ 屋台でその栄養をわたすと たい肥+1）`
      : '畑ではまだ何も育てていないよ。島の「畑」で作物を植えよう！';
    harvestTradeHtml = `<div class="festival-harvest">` +
      `<div class="festival-label">実りの屋台（実りと交換）</div>` +
      `<div class="festival-harvest-stock">いまの実り: 野いちご ${compostState.berries}こ / 木の実 ${compostState.nuts}こ　畑の収穫物: やさい ${field.vegetable}こ・ハーブ ${field.herb}こ</div>` +
      `<div class="festival-harvest-crop">${festivalEscape(cropText)}</div>` +
      FESTIVAL_HARVEST_TRADES.map(t => {
        const ok = compostState.berries >= t.costBerries && compostState.nuts >= t.costNuts;
        const costParts: string[] = [];
        if (t.costBerries > 0) costParts.push(`野いちご ${t.costBerries}こ`);
        if (t.costNuts > 0) costParts.push(`木の実 ${t.costNuts}こ`);
        // 2026/12/04 追加: 限定おべんとうには料理の画像を出す (画像ヘルパーが無い環境では従来表示)
        const dishImg = (t.kind === 'meal' && t.meal && typeof (window as any).dishImageHtml === 'function')
          ? (window as any).dishImageHtml(t.meal.name, 'festival-dish-img') : '';
        return `<div class="festival-harvest-item">` +
          `<span class="festival-harvest-name">${dishImg}${festivalEscape(t.name)}</span>` +
          `<span class="festival-harvest-desc">${festivalEscape(t.desc)}</span>` +
          `<span class="festival-harvest-cost">${costParts.join('・')}</span>` +
          `<button type="button" class="festival-harvest-btn" ${ok ? '' : 'disabled'} onclick="tradeFestivalHarvest('${t.id}')">${ok ? '交換する' : '実りが たりないよ'}</button>` +
          `</div>`;
      }).join('') +
      `</div>`;
  }

  // 2026/12/04 追加(イベント連動): 特別屋台。まつりの実りの仕組みが無い環境では出さない。
  let specialTradeHtml = '';
  const fruitCount = festivalFruitCount();
  if (fruitCount !== null) {
    specialTradeHtml = `<div class="festival-harvest">` +
      `<div class="festival-label">特別屋台（まつりの実りと交換）</div>` +
      `<div class="festival-harvest-stock">まつりの実り: ${fruitCount}こ（イベントステージ101〜104のクリア報酬でもらえるよ。畑の「星くずメロン」の肥料にもなるよ）</div>` +
      FESTIVAL_SPECIAL_TRADES.map(t => {
        const ok = fruitCount >= t.costFruits;
        // 2026/12/04 追加: 限定おべんとうには料理の画像を出す (画像ヘルパーが無い環境では従来表示)
        const dishImg = (t.kind === 'meal' && t.meal && typeof (window as any).dishImageHtml === 'function')
          ? (window as any).dishImageHtml(t.meal.name, 'festival-dish-img') : '';
        return `<div class="festival-harvest-item">` +
          `<span class="festival-harvest-name">${dishImg}${festivalEscape(t.name)}</span>` +
          `<span class="festival-harvest-desc">${festivalEscape(t.desc)}</span>` +
          `<span class="festival-harvest-cost">まつりの実り ${t.costFruits}こ</span>` +
          `<button type="button" class="festival-harvest-btn" ${ok ? '' : 'disabled'} onclick="tradeFestivalSpecial('${t.id}')">${ok ? '交換する' : '実りが たりないよ'}</button>` +
          `</div>`;
      }).join('') +
      `</div>`;
  }

  boxEl.innerHTML =
    festivalSceneMarkup() +
    '<h2 class="festival-title">おまつり屋台通り</h2>' +
    // 2026/12/03 追加(cp): 大あたりの日のお知らせ。
    (lucky ? '<div class="festival-lucky">★ きょうは大あたりの日！全屋台のごほうび2倍！ ★</div>' : '') +
    `<p class="festival-lead">屋台はまいにち 3けんが入れかわるよ。胃袋の栄養をわたして、ごほうびをもらおう！（1けん1日1回）</p>` +
    `<div class="festival-stomach"><span class="festival-label">いまの胃袋</span>${stomachHtml}</div>` +
    // 2026/12/03 追加(cp): 胃袋が空のとき、祭りの中から「食べる」へ行ける導線。もちものを開いて魚を食べると栄養がたまる。
    (stomach.length === 0 ? `<div class="festival-eat-guide">胃袋が からっぽだよ。もちものから 魚を食べると、栄養がたまるよ。<button type="button" class="festival-eat-link" onclick="openFestivalEatGuide()">もちものを開く</button></div>` : '') +
    `<div class="festival-stalls">${stallHtml}</div>` +
    harvestTradeHtml +
    specialTradeHtml +
    shareHtml +
    `<div class="festival-stamps"><div class="festival-label">おまつりスタンプ ${festivalState.totalServed}こ${next ? `（つぎは ${next.goal}こ）` : '（ぜんぶ達成！）'}</div><ul>${stampHtml}</ul></div>` +
    '<p class="festival-hint">栄養は、島のたべもの・おべんとう・仲間を食べるとたまるよ。戦闘の総攻撃でも使うので、使いみちは よく考えてね。</p>' +
    '<button type="button" class="festival-close" onclick="closeFestivalModal()">とじる</button>';
}

function openFestivalModal(): void {
  const modal = ensureFestivalModal();
  renderFestivalModal();
  modal.style.display = 'flex';
}
function closeFestivalModal(): void {
  const modal = document.getElementById('festival-modal');
  if (modal) modal.style.display = 'none';
  if (typeof updateNutritionStatusUI === 'function') updateNutritionStatusUI();
}
window.openFestivalModal = openFestivalModal;
window.closeFestivalModal = closeFestivalModal;

/**
 * 2026/12/03 追加(cp): 胃袋が空のときの「食べる」への導線。おまつりを閉じて、もちものを開く。
 * もちものでは魚を食べられて、胃袋に栄養がたまる。戻ってきたら島メニューの「おまつり」からまた開ける。
 */
function openFestivalEatGuide(): void {
  closeFestivalModal();
  if (typeof (window as any).openInventoryModal === 'function') {
    (window as any).openInventoryModal();
    return;
  }
  const invBtn = document.getElementById('btn-open-inventory');
  if (invBtn) {
    (invBtn as HTMLElement).click();
    return;
  }
  if (typeof (window as any).openCookingModal === 'function') (window as any).openCookingModal();
}
window.openFestivalEatGuide = openFestivalEatGuide;

// 2026/12/03 追加(cp): 島メニューから直接おまつりを開ける(「あそぶ・つくる」の「おまつり」ボタン)。
document.getElementById('btn-open-festival')?.addEventListener('click', openFestivalModal);
