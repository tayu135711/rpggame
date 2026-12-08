/**
 * event-stage.ts — イベントステージ(101〜104)の進行・曜日ゲート・案内・報酬
 *
 * 2026/12/07: 実りのオアシス(ステージ99)はユーザーの決定で完全削除した。
 * イベント101〜104への入口はステージ選択の「イベント」タブからの直接出発に一本化し、
 * 実りの物々交換はタケオが受け付ける (2026/12/08 旅のひろい屋を削除)。オアシスの海賊(カビ系)は
 * 海の敵船の編成へ移し、カビ系は弁当につめられないままにする。
 * セーブの eventGarden 項目はイベント進行の保存先として名前を保つ(旧セーブ互換)。
 */

interface HarvestTradeItem {
  id: string;
  name: string;
  desc: string;
  costBerries: number;
  costNuts: number;
  onTrade: () => void;
}


/** イベントステージ(101〜104)の長期進行。旧セーブデータでは初期値を使う。
 * セーブ項目名 eventGarden は旧セーブ互換のため保つ。
 * bossCleared は旧・船長の影の撃破記録で、101の解放保護のためだけに読み続ける
 * (新規に true になる経路はオアシス削除で無くなった)。 */
interface EventGardenSaveState {
  bossCleared: boolean;
  /** 難破船のボス(本物のカビカビ船長)を倒した回数 */
  wreckClears: number;
  /** 難破船クリア回数の追加報酬(3・5・10回)のうち、受け取り済みのもの */
  claimedWreckMilestones: number[];
  /** 倉庫(第2章)のボス(たな卸し大佐)を倒した回数 */
  warehouseClears: number;
  /** 倉庫クリア回数の追加報酬(3・5・10回)のうち、受け取り済みのもの */
  claimedWarehouseMilestones: number[];
  /** 星くず宇宙ステーション(第4章)のクリア回数 */
  stationClears: number;
  claimedStationMilestones: number[];
  /** おかし工房の市場(第3章)のクリア回数(2026/12/03 追加 cp) */
  marketClears: number;
  /** 市場クリア回数の追加報酬(3・5・10回)のうち、受け取り済みのもの */
  claimedMarketMilestones: number[];
  /** 曜日イベントの「きょうは◯◯の日」お知らせを出した日(2026/12/05 追加・曜日イベント Phase 1)。1日1回まで。旧セーブでは '' が既定 */
  weekdayNoticeDay: string;
  /** 「今日の案内」カードを自動表示した日(2026/12/06 追加・オアシス案内刷新)。1日1回まで。旧セーブでは '' が既定 */
  guideShownDay: string;
  /** 倉庫デー「棚卸しラッシュ」のベストスコア(2026/12/06 追加・曜日イベント Phase 2)。旧セーブでは 0 が既定 */
  warehouseBestScore: number;
  /** 市場デー「屋台ラッシュ」のベスト売上(2026/12/06 追加・曜日イベント Phase 4)。旧セーブでは 0 が既定 */
  marketBestScore: number;
  /** 星くずステーションのカプセル集めベストタイム(秒。小さいほど良い。2026/12/06 追加・曜日イベント Phase 4)。0 は未記録。旧セーブでは 0 が既定 */
  stationBestCapsuleTime: number;
  /** 船バトルのベストランク (旧・船バトル Phase A1 の記録)。2026/12/06 に船バトルは撤廃。
   *  セーブ互換のため項目だけ残し、読み込んでも使わない (値は保持される)。 */
  shipBattleBestRank: string;
  /** 船バトルの挑戦回数 (旧・船バトル Phase A1 の記録)。同上、互換のためだけに残す */
  shipBattlePlays: number;
  /** タケオにあげた魚の累計 (2026/12/08 追加)。10ぴきでイベント「魚のうらみ」が解放 */
  fishGivenToTakeo: number;
  /** 「魚のうらみ」のクリア回数 (2026/12/08 追加) */
  fishGrudgeClears: number;
  claimedFishGrudgeMilestones: number[];
}
let eventGardenProgress: EventGardenSaveState = {
  bossCleared: false,
  wreckClears: 0,
  claimedWreckMilestones: [],
  warehouseClears: 0,
  claimedWarehouseMilestones: [],
  stationClears: 0,
  claimedStationMilestones: [],
  marketClears: 0,
  claimedMarketMilestones: [],
  weekdayNoticeDay: '',
  guideShownDay: '',
  warehouseBestScore: 0,
  marketBestScore: 0,
  stationBestCapsuleTime: 0,
  shipBattleBestRank: '',
  shipBattlePlays: 0,
  fishGivenToTakeo: 0,
  fishGrudgeClears: 0,
  claimedFishGrudgeMilestones: [],
};
/** 2026/12/02 追加: イベントのコイン報酬にも、全体倍率(config.ts COIN_REWARD_MULT)をかける */
function scaleCoinForEvent(amount: number): number {
  return typeof (window as any).scaleCoinReward === 'function' ? (window as any).scaleCoinReward(amount) : amount;
}

function getEventGardenSaveState(): EventGardenSaveState {
  return {
    bossCleared: !!eventGardenProgress.bossCleared,
    wreckClears: Math.max(0, Math.floor(eventGardenProgress.wreckClears || 0)),
    claimedWreckMilestones: [...new Set(eventGardenProgress.claimedWreckMilestones || [])],
    warehouseClears: Math.max(0, Math.floor(eventGardenProgress.warehouseClears || 0)),
    claimedWarehouseMilestones: [...new Set(eventGardenProgress.claimedWarehouseMilestones || [])],
    stationClears: Math.max(0, Math.floor(eventGardenProgress.stationClears || 0)),
    claimedStationMilestones: [...new Set(eventGardenProgress.claimedStationMilestones || [])],
    marketClears: Math.max(0, Math.floor(eventGardenProgress.marketClears || 0)),
    claimedMarketMilestones: [...new Set(eventGardenProgress.claimedMarketMilestones || [])],
    weekdayNoticeDay: typeof eventGardenProgress.weekdayNoticeDay === 'string' ? eventGardenProgress.weekdayNoticeDay : '',
    guideShownDay: typeof eventGardenProgress.guideShownDay === 'string' ? eventGardenProgress.guideShownDay : '',
    warehouseBestScore: Math.max(0, Math.floor(eventGardenProgress.warehouseBestScore || 0)),
    marketBestScore: Math.max(0, Math.floor(eventGardenProgress.marketBestScore || 0)),
    stationBestCapsuleTime: Math.max(0, Math.floor(eventGardenProgress.stationBestCapsuleTime || 0)),
    shipBattleBestRank: ['S', 'A', 'B'].includes(eventGardenProgress.shipBattleBestRank) ? eventGardenProgress.shipBattleBestRank : '',
    shipBattlePlays: Math.max(0, Math.floor(eventGardenProgress.shipBattlePlays || 0)),
    fishGivenToTakeo: Math.max(0, Math.floor(eventGardenProgress.fishGivenToTakeo || 0)),
    fishGrudgeClears: Math.max(0, Math.floor(eventGardenProgress.fishGrudgeClears || 0)),
    claimedFishGrudgeMilestones: [...new Set(eventGardenProgress.claimedFishGrudgeMilestones || [])],
  };
}

function restoreEventGardenSaveState(raw: Partial<EventGardenSaveState> = {}): void {
  eventGardenProgress = {
    bossCleared: !!raw.bossCleared,
    wreckClears: Math.max(0, Math.floor(Number(raw.wreckClears) || 0)),
    claimedWreckMilestones: Array.isArray(raw.claimedWreckMilestones)
      ? [...new Set(raw.claimedWreckMilestones.map(Number).filter(n => [3, 5, 10].includes(n)))]
      : [],
    warehouseClears: Math.max(0, Math.floor(Number(raw.warehouseClears) || 0)),
    claimedWarehouseMilestones: Array.isArray(raw.claimedWarehouseMilestones)
      ? [...new Set(raw.claimedWarehouseMilestones.map(Number).filter(n => [3, 5, 10].includes(n)))]
      : [],
    stationClears: Math.max(0, Math.floor(Number(raw.stationClears) || 0)),
    claimedStationMilestones: Array.isArray(raw.claimedStationMilestones)
      ? [...new Set(raw.claimedStationMilestones.map(Number).filter(n => [3, 5, 10].includes(n)))]
      : [],
    marketClears: Math.max(0, Math.floor(Number(raw.marketClears) || 0)),
    claimedMarketMilestones: Array.isArray(raw.claimedMarketMilestones)
      ? [...new Set(raw.claimedMarketMilestones.map(Number).filter(n => [3, 5, 10].includes(n)))]
      : [],
    weekdayNoticeDay: typeof raw.weekdayNoticeDay === 'string' ? raw.weekdayNoticeDay : '',
    guideShownDay: typeof raw.guideShownDay === 'string' ? raw.guideShownDay : '',
    warehouseBestScore: Math.max(0, Math.floor(Number(raw.warehouseBestScore) || 0)),
    marketBestScore: Math.max(0, Math.floor(Number(raw.marketBestScore) || 0)),
    stationBestCapsuleTime: Math.max(0, Math.floor(Number(raw.stationBestCapsuleTime) || 0)),
    shipBattleBestRank: ['S', 'A', 'B'].includes(String(raw.shipBattleBestRank)) ? String(raw.shipBattleBestRank) : '',
    shipBattlePlays: Math.max(0, Math.floor(Number(raw.shipBattlePlays) || 0)),
    fishGivenToTakeo: Math.max(0, Math.floor(Number(raw.fishGivenToTakeo) || 0)),
    fishGrudgeClears: Math.max(0, Math.floor(Number(raw.fishGrudgeClears) || 0)),
    claimedFishGrudgeMilestones: Array.isArray(raw.claimedFishGrudgeMilestones)
      ? [...new Set(raw.claimedFishGrudgeMilestones.map(Number).filter(n => [3, 5, 10].includes(n)))]
      : [],
  };
}

(window as any).getEventGardenSaveState = getEventGardenSaveState;
(window as any).restoreEventGardenSaveState = restoreEventGardenSaveState;


/**
 * 倉庫デー「棚卸しラッシュ」の結果を記録する(2026/12/06 追加・曜日イベント Phase 2)。
 * ベストスコアだけを残す(端末内だけの記録で、対人要素はない)。maze-stage14-16.ts の
 * ラッシュ終了処理から呼ばれる。戻り値は表示用(ベストと更新したかどうか)。
 */
function recordWarehouseRushResult(score: number): { best: number; isNewBest: boolean } {
  const s = Math.max(0, Math.floor(Number(score) || 0));
  const isNewBest = s > (eventGardenProgress.warehouseBestScore || 0);
  if (isNewBest) eventGardenProgress.warehouseBestScore = s;
  if (typeof window.saveGame === 'function') window.saveGame(false);
  return { best: eventGardenProgress.warehouseBestScore, isNewBest };
}
(window as any).recordWarehouseRushResult = recordWarehouseRushResult;

/**
 * 市場デー「屋台ラッシュ」の結果を記録する(2026/12/06 追加・曜日イベント Phase 4)。
 * 倉庫デーと同じく、ベスト売上だけを端末内に残す。maze-stage14-16.ts の
 * ラッシュ終了処理から呼ばれる。戻り値は表示用(ベストと更新したかどうか)。
 */
function recordMarketRushResult(score: number): { best: number; isNewBest: boolean } {
  const s = Math.max(0, Math.floor(Number(score) || 0));
  const isNewBest = s > (eventGardenProgress.marketBestScore || 0);
  if (isNewBest) eventGardenProgress.marketBestScore = s;
  if (typeof window.saveGame === 'function') window.saveGame(false);
  return { best: eventGardenProgress.marketBestScore, isNewBest };
}
(window as any).recordMarketRushResult = recordMarketRushResult;

/**
 * 星くずステーション(日曜枠)のカプセル集めの結果を記録する(2026/12/06 追加・
 * 曜日イベント Phase 4)。ベストタイム(秒)だけを残し、小さいほど良い。
 * 0 は未記録。maze-stage14-16.ts のカプセル集め完了処理から呼ばれる。
 */
function recordStationCapsuleResult(seconds: number): { best: number; isNewBest: boolean } {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const current = eventGardenProgress.stationBestCapsuleTime || 0;
  const isNewBest = s > 0 && (current === 0 || s < current);
  if (isNewBest) eventGardenProgress.stationBestCapsuleTime = s;
  if (typeof window.saveGame === 'function') window.saveGame(false);
  return { best: eventGardenProgress.stationBestCapsuleTime, isNewBest };
}
(window as any).recordStationCapsuleResult = recordStationCapsuleResult;

/** 2026/12/03 追加(cw): 日替わりの討伐目標。日付は Asia/Tokyo で判定(ログインボーナスと同じ)。 */
function getEventGardenToday(): string {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
}

/* =========================================================
   曜日イベント (2026/12/05 追加・イベント再設計 v2 Phase 1)
   ・イベント101〜104は、Asia/Tokyo の曜日で入口が開閉する。
     月・木=101(海賊デー) / 火・金=102(倉庫デー) / 水・土=103(市場デー) /
     日曜=全部開く(104 星くずステーションは日曜だけ)。
   ・曜日ゲートは解放条件(相当ステージのクリア＋クリア済み保護)の上に
     重ねる追加条件。
     判定は「入口を開く瞬間」だけに行い、入場済みのステージは日付をまたいでも
     追い出さない(このブロックの関数をステージ内部の更新から呼ばないこと)。
   ・端末の時計をずらす対策はしない(ソロゲーム。本人の遊び方の自由)。
   ・FEATURE_FLAGS.allEventStages(全解放モード)のときは曜日ゲートも素通しにする
     (isEventStageUnlocked の全解放扱いとそろえる)。
========================================================= */
/** 曜日名(添字が曜日番号: 0=日曜〜6=土曜) */
const EVENT_WEEKDAY_NAMES = ['日', '月', '火', '水', '木', '金', '土'];
/** 各イベントが開く曜日(日曜は全部開くので含めない)。104 は日曜だけなので空 */
const EVENT_WEEKDAY_OPEN_DAYS: Record<number, number[]> = {
  101: [1, 4], // 月・木
  102: [2, 5], // 火・金
  103: [3, 6], // 水・土
  104: [],     // 日曜だけ
  105: [1, 2, 3, 4, 5, 6], // 魚のうらみ: 解放条件が「タケオに魚10ぴき」のため毎日開く(日曜は共通で開く)
};
/** 曜日の催しの名前とアイコン(お知らせ・入口表示用) */
const EVENT_WEEKDAY_DAY_INFO: Record<number, { dayName: string; icon: string }> = {
  101: { dayName: '海賊デー', icon: '⚓' },
  102: { dayName: '倉庫デー', icon: '📦' },
  103: { dayName: '市場デー', icon: '🍰' },
  104: { dayName: '星くずステーション', icon: '🌌' },
  105: { dayName: '魚のうらみ', icon: '🐟' },
};

/** JST の日付文字列(YYYY-MM-DD)から曜日番号(0=日曜〜6=土曜)を導出する */
function getEventWeekdayFromDate(dateStr: string): number {
  // JST の日付の曜日は、その日付を UTC の日付として読んだ曜日と等しい。
  // (+09:00 付きでパースして 86400000 で割ると UTC の前日に倒れて1日ずれるため、
  //  あえて Z 付きでパースして「日付そのものの日数」にする。1970-01-01 は木曜日)
  const ms = Date.parse(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(ms)) return 0;
  const dayNumber = Math.floor(ms / 86400000);
  return (((dayNumber + 4) % 7) + 7) % 7;
}

/** その日(省略時はきょう)、そのイベントの入口が曜日ゲート的に開いているか */
function isEventStageOpenOnWeekday(stageNo: number, dateStr?: string): boolean {
  if (!!(window as any).FEATURE_FLAGS?.allEventStages) return true;
  const weekday = getEventWeekdayFromDate(dateStr || getEventGardenToday());
  if (weekday === 0) return true; // 日曜は全部開く
  const days = EVENT_WEEKDAY_OPEN_DAYS[stageNo];
  if (!days) return true;
  return days.includes(weekday);
}

/** きょう閉まっているイベントが、つぎに開く曜日の名前(「木曜日」の形)。日曜は全部開くので7日以内に必ず見つかる */
function getEventStageNextOpenWeekdayName(stageNo: number, dateStr?: string): string {
  const base = dateStr || getEventGardenToday();
  const baseMs = Date.parse(`${base}T00:00:00+09:00`);
  if (Number.isNaN(baseMs)) return '日曜日';
  const fmt = (ms: number) => new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date(ms));
  for (let i = 1; i <= 7; i++) {
    const candidate = fmt(baseMs + i * 86400000);
    if (isEventStageOpenOnWeekday(stageNo, candidate)) {
      return `${EVENT_WEEKDAY_NAMES[getEventWeekdayFromDate(candidate)]}曜日`;
    }
  }
  return '日曜日';
}

/**
 * 「きょうは◯◯の日」お知らせの文面。出すべきものが無ければ null。
 * 解放済みのイベントが1つも無い(イベント未体験の)プレイヤーには出さない。
 * unlockedNos を渡せばその一覧で判定する(テスト・将来の表示用)。省略時は
 * isEventStageUnlocked(island-stage.ts)で判定する。
 */
function getEventWeekdayNoticeText(dateStr?: string, unlockedNos?: number[]): string | null {
  const today = dateStr || getEventGardenToday();
  const unlocked = unlockedNos
    ?? [101, 102, 103, 104, 105].filter(no => typeof isEventStageUnlocked === 'function' && isEventStageUnlocked(no));
  if (unlocked.length === 0) return null;
  const weekday = getEventWeekdayFromDate(today);
  if (weekday === 0) {
    return '🎉 きょうは日曜！ イベントが全部開いてるよ（星くずステーションも！）';
  }
  const openToday = [101, 102, 103].find(no => unlocked.includes(no) && isEventStageOpenOnWeekday(no, today));
  if (openToday === undefined) return null;
  const info = EVENT_WEEKDAY_DAY_INFO[openToday];
  const stageName = (typeof EVENT_STAGE_NAMES !== 'undefined' && EVENT_STAGE_NAMES[openToday]) || `イベント${openToday}`;
  return `${info.icon} きょうは${info.dayName}！ イベント「${stageName}」が開いてるよ`;
}

/** お知らせを出したことを記録する */
function markEventWeekdayNoticeShown(dateStr?: string): void {
  eventGardenProgress.weekdayNoticeDay = dateStr || getEventGardenToday();
  if (typeof saveGame === 'function') saveGame(false);
}

/**
 * 曜日イベントの日次お知らせ (2026/12/05 追加・Phase 1)。
 * 島に着いたときに1日1回だけ知らせる。
 * 2026/12/06 変更(タイトル作り込み): トースト表示から「今日のお知らせカード」
 * (お知らせキュー)へ移した。表示タイミングの待ち(会話・メニュー・モーダル中は
 * 待つ)はキュー側が担い、1日1回の記録はカードが実際に表示された瞬間に付ける。

 */
function checkEventWeekdayNotice(): void {
  const today = getEventGardenToday();
  if (eventGardenProgress.weekdayNoticeDay === today) return;
  const text = getEventWeekdayNoticeText(today);
  if (!text) return;
  if (typeof (window as any).queueDailyNoticeCardLine !== 'function') return;
  (window as any).queueDailyNoticeCardLine(text, () => {

    markEventWeekdayNoticeShown(today);
  });
}

/* =========================================================
   きょうのイベント案内 (2026/12/06 追加、2026/12/07 オアシス削除に伴い移設)
   実機フィードバック「どこに行けばいいか／今日何が開いているか／
   何をすればクリアかが全部分からない」を受けた導線。
   ・ステージ選択のイベントタブを開いたときに1日1回だけ自動で開く
     (閉じれば再表示しない。タブの案内ボタンから開き直せる)。
   ・カードには4イベント分の「状態／目的1行／行き先1行」を並べる。
     長文の説明は足さない(説明は1行＋遊びながら分かる、が方針)。
   ・曜日ゲート・解放条件そのものは変えない(表示だけ)。
========================================================= */
/** 案内カードに出す4イベントの「目的1行」と「行き先1行」。
 * 目的はステージ選択やパネルの要約と矛盾しない文面にそろえる。 */
const EVENT_GUIDE_INFO: Record<number, { objective: string; place: string }> = {
  101: {
    objective: '難破船の奥でカビカビ船長を倒そう',
    place: 'ステージ選択のイベントタブから出発',
  },
  102: {
    objective: '棚卸しラッシュで荷物を仕分けして、奥のたな卸し大佐を倒そう',
    place: 'ステージ選択のイベントタブから出発',
  },
  103: {
    objective: '屋台ラッシュで客の注文に応えて、奥の元帥を倒そう',
    place: 'ステージ選択のイベントタブから出発',
  },
  104: {
    objective: 'カプセルを集めて管制室を開け、奥の冷凍庫の番人を倒そう',
    place: 'ステージ選択のイベントタブから出発（日曜だけ）',
  },
  105: {
    objective: 'うらみを持った魚たちを鎮めて、うに大王を倒そう',
    place: 'ステージ選択のイベントタブから出発',
  },
};

/** 案内カードの1イベント分の表示データ */
interface EventGuideEntry {
  stageNo: number;
  icon: string;
  name: string;
  state: 'open' | 'closed' | 'locked';
  stateLabel: string;
  objective: string;
  place: string;
}

/**
 * 案内カードに出す4イベント分の表示データを組み立てる。
 * 状態はステージ選択と同じ3つ(未解放／きょうは閉まっている／開いている)。
 * unlockedNos を渡せばその一覧で判定する(テスト用)。省略時は
 * isEventStageUnlocked で判定する。
 */
function getEventGuideEntries(dateStr?: string, unlockedNos?: number[]): EventGuideEntry[] {
  const today = dateStr || getEventGardenToday();
  const weekday = getEventWeekdayFromDate(today);
  return [101, 102, 103, 104, 105].map((stageNo) => {
    const info = EVENT_WEEKDAY_DAY_INFO[stageNo];
    const base = EVENT_GUIDE_INFO[stageNo]!;
    const name = (typeof EVENT_STAGE_NAMES !== 'undefined' && EVENT_STAGE_NAMES[stageNo]) || `イベント${stageNo}`;
    const unlocked = unlockedNos
      ? unlockedNos.includes(stageNo)
      : (typeof isEventStageUnlocked === 'function' ? isEventStageUnlocked(stageNo) : false);
    let state: EventGuideEntry['state'];
    let stateLabel: string;
    if (!unlocked) {
      state = 'locked';
      stateLabel = `🔒 ${(typeof getEventStageUnlockHint === 'function') ? getEventStageUnlockHint(stageNo) : 'まだ開いていない'}`;
    } else if (isEventStageOpenOnWeekday(stageNo, today)) {
      state = 'open';
      stateLabel = weekday === 0 ? '今日！（日曜は全部開く）' : '今日！';
    } else {
      state = 'closed';
      stateLabel = `🌙 つぎは${getEventStageNextOpenWeekdayName(stageNo, today)}`;
    }
    return { stageNo, icon: info?.icon || '★', name, state, stateLabel, objective: base.objective, place: base.place };
  });
}

/** 案内カードの見出しに出す日付(「12月6日（日曜日）」の形) */
function getEventGuideDateLabel(dateStr?: string): string {
  const today = dateStr || getEventGardenToday();
  const month = Number(today.slice(5, 7)) || 0;
  const day = Number(today.slice(8, 10)) || 0;
  return `${month}月${day}日（${EVENT_WEEKDAY_NAMES[getEventWeekdayFromDate(today)]}曜日）`;
}

/** 案内カードを出したことを記録する(自動表示は1日1回まで) */
function markEventGuideShown(dateStr?: string): void {
  eventGardenProgress.guideShownDay = dateStr || getEventGardenToday();
  if (typeof saveGame === 'function') saveGame(false);
}

/** 案内カードのモーダル(index.html の静的要素)を取得し、初回だけ閉じる操作を配線する */
function ensureEventGuideModal(): HTMLElement | null {
  const modal = document.getElementById('event-guide-modal');
  if (!modal) return null;
  if (!modal.dataset.wired) {
    modal.dataset.wired = '1';
    modal.addEventListener('click', (e) => { if (e.target === modal) closeEventGuideCard(); });
    document.getElementById('btn-event-guide-close')?.addEventListener('click', () => closeEventGuideCard());
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isEventGuideCardOpen()) closeEventGuideCard();
    });
  }
  return modal;
}

function renderEventGuideCard(): void {
  const dateEl = document.getElementById('event-guide-date');
  const listEl = document.getElementById('event-guide-list');
  if (!listEl) return;
  const today = getEventGardenToday();
  if (dateEl) dateEl.textContent = getEventGuideDateLabel(today);
  listEl.innerHTML = getEventGuideEntries(today).map((e) => `
    <div class="event-guide-item ${e.state}">
      <div class="event-guide-head">
        <span class="event-guide-name">${e.icon} ${e.name}</span>
        <span class="event-guide-state ${e.state}">${e.stateLabel}</span>
      </div>
      <div class="event-guide-objective">${e.objective}</div>
      <div class="event-guide-place">📍 ${e.place}</div>
    </div>`).join('');
}

/** 「きょうのイベント案内」カードを開く。イベントタブの自動表示と案内ボタンの両方から使う */
function openEventGuideCard(): void {
  const modal = ensureEventGuideModal();
  if (!modal) return;
  renderEventGuideCard();
  modal.style.display = 'flex';
  markEventGuideShown();
  if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.cursor === 'function') (window as any).SFX.cursor();
}

function closeEventGuideCard(): void {
  const modal = document.getElementById('event-guide-modal');
  if (modal) modal.style.display = 'none';
}

function isEventGuideCardOpen(): boolean {
  const modal = document.getElementById('event-guide-modal');
  return !!modal && modal.style.display === 'flex';
}

let eventGuideWatchId: ReturnType<typeof setTimeout> | null = null;

/**
 * イベントタブを開いたときの自動表示 (2026/12/07 オアシス削除に伴い移設)。
 * island-stage.ts のイベントタブ描画から呼ばれる。1日1回だけ開く。
 * ステージ選択の画面そのものは .modal-overlay ではないため、開いている
 * モーダルの有無では待たない(案内カードはステージ選択の上に重ねて出す)。
 * 会話中だけは会話が閉じるまで待つ。
 */
function checkEventGuideCard(): void {
  const today = getEventGardenToday();
  if (eventGardenProgress.guideShownDay === today) return;
  if (eventGuideWatchId !== null) return;
  const tick = () => {
    eventGuideWatchId = null;
    if (eventGardenProgress.guideShownDay === today) return;
    if (typeof dialogueOpen !== 'undefined' && dialogueOpen) { eventGuideWatchId = setTimeout(tick, 500); return; }
    openEventGuideCard();
  };
  eventGuideWatchId = setTimeout(tick, 300);
}

/** タケオの実り物々交換メニュー (2026/12/03 変更 ct: 一覧モーダルにした。
 * 従来は「おすすめ1品だけ」の確認ダイアログだったが、循環の品目が増えて選べなくなったため、
 * 全部並べて選べるようにした。既存の5品はそのまま残す) */
const HARVEST_TRADES: HarvestTradeItem[] = [
  {
    id: 'potion',
    name: 'HPポーション',
    desc: '味方1人のHPを50回復する',
    costBerries: 1,
    costNuts: 0,
    // 2026/12/03 修正(バグ修正の弾・大2): 薬は consumables に入れる。playerInventory はどこにも定義されていない。
    onTrade: () => { if (typeof consumables !== 'undefined' && consumables) consumables.potion = (consumables.potion || 0) + 1; }
  },
  {
    id: 'mpPotion',
    name: 'MPポーション',
    desc: '味方1人のMPを全回復する',
    costBerries: 2,
    costNuts: 0,
    onTrade: () => { if (typeof consumables !== 'undefined' && consumables) consumables.mpPotion = (consumables.mpPotion || 0) + 1; }
  },
  {
    id: 'revive',
    name: 'げんきのかけら',
    desc: 'たおれた仲間1人をHP半分で復活させる',
    costBerries: 0,
    costNuts: 1,
    onTrade: () => { if (typeof consumables !== 'undefined' && consumables) consumables.revive = (consumables.revive || 0) + 1; }
  },
  {
    id: 'coins',
    name: 'ゴールド袋 (150 G)',
    desc: '海賊たちから取り返したコイン袋',
    costBerries: 0,
    costNuts: 2,
    onTrade: () => {
      if (typeof window.coins === 'number') {
        // 2026/12/03 修正(小バグ): コイン報酬は scaleCoinForEvent を通す(全体倍率が掛かる)。
        window.coins += scaleCoinForEvent(150);
        if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
      }
    }
  },
  {
    id: 'charm',
    name: '旅人の守り (限定装備)',
    desc: 'タケオお手製の特別な装飾品 (HP+30, 攻撃力+8) ※1回きり',
    costBerries: 2,
    costNuts: 2,
    onTrade: () => {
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
    }
  },
  // 循環を回すための品目。実り→料理の素材・釣りのえさ。
  // 交換で組み合わせ料理の材料が手に入り、えさが増えると魚が釣れて料理の材料になる。
  {
    id: 'vegetable',
    name: 'やさい ×1',
    desc: '組み合わせ料理の材料になるよ',
    costBerries: 3,
    costNuts: 0,
    onTrade: () => {
      if (typeof (window as any).grantFieldHarvest === 'function') (window as any).grantFieldHarvest('vegetable', 1);
    }
  },
  {
    id: 'herb',
    name: 'ハーブ ×1',
    desc: '組み合わせ料理の材料になるよ',
    costBerries: 0,
    costNuts: 3,
    onTrade: () => {
      if (typeof (window as any).grantFieldHarvest === 'function') (window as any).grantFieldHarvest('herb', 1);
    }
  },
  {
    id: 'bait',
    name: '魚のえさ ×5',
    desc: '釣りのえさ。魚を釣ると料理の材料になるよ',
    costBerries: 2,
    costNuts: 0,
    onTrade: () => {
      if (typeof (window as any).addFishingBait === 'function') (window as any).addFishingBait(5);
    }
  },
  // 2026/12/03 追加(cz・デコレ刷新): 実り交換に家具を追加。どうぐやでも買える2種を、
  // 実りでも手に入れられるようにする(宝箱・ダイヤ限定の3+1種はここでは出さない)。
  {
    id: 'deco-dryingnet',
    name: 'かざりもの「干し網」',
    desc: '島に かざれる家具。海の雰囲気になるよ',
    costBerries: 2,
    costNuts: 2,
    onTrade: () => {
      if (typeof (window as any).grantDecorationItem === 'function') (window as any).grantDecorationItem('dryingnet', 1);
    }
  },
  {
    id: 'deco-signboard',
    name: 'かざりもの「看板」',
    desc: '島に かざれる家具。「くうたび」の看板だよ',
    costBerries: 3,
    costNuts: 1,
    onTrade: () => {
      if (typeof (window as any).grantDecorationItem === 'function') (window as any).grantDecorationItem('signboard', 1);
    }
  },
];

/** 実り交換を1件実行する (2026/12/03 追加 ct)。実りが足りなければ false。モーダルとテストの両方から呼ぶ */
/** 「旅人の守り」をすでに持っているか(装備中も含む)。限定装備は1回きりなので、
 * 実り交換での重複を防ぐ (2026/12/03 追加・小バグ)。 */
function ownsTravelerCharm(): boolean {
  if (Array.isArray((window as any).playerEquipInventory)
    && (window as any).playerEquipInventory.some((it: any) => it && it.name === '旅人の守り')) return true;
  if (typeof (window as any).getAllFighters === 'function') {
    return (window as any).getAllFighters().some((f: any) => f && f.equips
      && Object.values(f.equips).some((it: any) => it && it.name === '旅人の守り'));
  }
  return false;
}
(window as any).ownsTravelerCharm = ownsTravelerCharm;

function tradeHarvestItem(id: string): boolean {
  const trade = HARVEST_TRADES.find(t => t.id === id);
  if (!trade) return false;
  // 2026/12/03 修正(小バグ): 「旅人の守り」は限定装備で1回きり。すでに持っている
  // (装備中も含む)ときは、実りを消費せず断る。スタンプ10の報酬と同じ品。
  if (id === 'charm' && typeof ownsTravelerCharm === 'function' && ownsTravelerCharm()) {
    if (typeof window.showToast === 'function') window.showToast('「旅人の守り」は もう持っているよ');
    return false;
  }
  const compostState = (typeof window.getCompostSaveState === 'function')
    ? window.getCompostSaveState()
    : { berries: 0, nuts: 0, growth: 0 };
  if (compostState.berries < trade.costBerries || compostState.nuts < trade.costNuts) {
    if (typeof window.showToast === 'function') window.showToast('実りが たりないよ');
    return false;
  }
  compostState.berries -= trade.costBerries;
  compostState.nuts -= trade.costNuts;
  if (typeof window.restoreCompostSaveState === 'function') {
    window.restoreCompostSaveState(compostState);
  }
  trade.onTrade();
  if (typeof window.saveGame === 'function') window.saveGame(false);
  if (typeof window.showToast === 'function') {
    window.showToast(`「${trade.name}」を手に入れた！`);
  }
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.coin === 'function') {
    window.SFX.coin();
  }
  renderHarvestTradeModal();
  return true;
}
window.tradeHarvestItem = tradeHarvestItem;

function ensureHarvestTradeModal(): HTMLElement {
  let modal = document.getElementById('harvest-trade-modal');
  if (modal) return modal;
  modal = document.createElement('div');
  modal.id = 'harvest-trade-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-label', '実りの物々交換');
  modal.innerHTML = '<div id="harvest-trade-box"></div>';
  modal.addEventListener('click', (e) => { if (e.target === modal) closeHarvestTradeModal(); });
  document.body.appendChild(modal);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal && modal.style.display === 'flex') closeHarvestTradeModal();
  });
  return modal;
}

function renderHarvestTradeModal(): void {
  const boxEl = document.getElementById('harvest-trade-box');
  if (!boxEl) return;
  const compostState = (typeof window.getCompostSaveState === 'function')
    ? window.getCompostSaveState()
    : { berries: 0, nuts: 0, growth: 0 };
  const field = (typeof (window as any).getFieldHarvestCounts === 'function')
    ? (window as any).getFieldHarvestCounts()
    : { vegetable: 0, herb: 0, berries: 0, nuts: 0 };
  const baitCount = (typeof (window as any).baitCount === 'number') ? (window as any).baitCount : 0;
  const costText = (t: HarvestTradeItem): string => {
    const parts: string[] = [];
    if (t.costBerries > 0) parts.push(`野いちご ${t.costBerries}こ`);
    if (t.costNuts > 0) parts.push(`木の実 ${t.costNuts}こ`);
    return parts.join('・');
  };
  boxEl.innerHTML =
    '<h2 class="harvest-trade-title">実りの物々交換</h2>' +
    `<p class="harvest-trade-stock">いまの実り: 野いちご ${compostState.berries}こ / 木の実 ${compostState.nuts}こ</p>` +
    `<p class="harvest-trade-stock">料理の素材: やさい ${field.vegetable}こ・ハーブ ${field.herb}こ　えさ ${baitCount}こ</p>` +
    '<p class="harvest-trade-lead">交換したやさい・ハーブは、島の料理で組み合わせ料理の材料になるよ。</p>' +
    '<div class="harvest-trade-list">' +
    HARVEST_TRADES.map(t => {
      const ok = compostState.berries >= t.costBerries && compostState.nuts >= t.costNuts;
      // 2026/12/03 修正(小バグ): 「旅人の守り」を持っているときは、交換ボタンを出さない。
      const ownedCharm = t.id === 'charm' && typeof ownsTravelerCharm === 'function' && ownsTravelerCharm();
      return `<div class="harvest-trade-item">` +
        `<div class="harvest-trade-name">${t.name}</div>` +
        `<div class="harvest-trade-desc">${t.desc}</div>` +
        `<div class="harvest-trade-cost">${costText(t)}</div>` +
        `<button type="button" class="harvest-trade-btn" ${(ok && !ownedCharm) ? '' : 'disabled'} onclick="tradeHarvestItem('${t.id}')">${ownedCharm ? 'もう持っているよ' : ok ? '交換する' : '実りが たりないよ'}</button>` +
        `</div>`;
    }).join('') +
    '</div>' +
    '<button type="button" class="harvest-trade-close" onclick="closeHarvestTradeModal()">とじる</button>';
}

function closeHarvestTradeModal(): void {
  const modal = document.getElementById('harvest-trade-modal');
  if (modal) modal.style.display = 'none';
}
window.closeHarvestTradeModal = closeHarvestTradeModal;

/** タケオの実り物々交換メニュー (2026/12/03 変更 ct: 一覧モーダルにした。何も買えないときは従来と同じ案内の会話を出す) */
function openHarvestTradeModal(): void {
  const compostState = (typeof window.getCompostSaveState === 'function')
    ? window.getCompostSaveState()
    : { berries: 0, nuts: 0, growth: 0 };

  const affordable = HARVEST_TRADES.some(t => compostState.berries >= t.costBerries && compostState.nuts >= t.costNuts);
  if (!affordable) {
    if (typeof window.showDialogue === 'function') {
      window.showDialogue([
        { name: 'タケオ', text: '実りを交換するには、「野いちご」や「木の実」を集めてきてくれ！' },
        { name: 'タケオ', text: 'イベントステージのクリア報酬や、ステージの収穫ポイントで手に入るぞ。' },
      ]);
    } else if (typeof window.showToast === 'function') {
      window.showToast('野いちごや木の実が足りないよ。イベントや収穫で集めよう！');
    }
    return;
  }

  const modal = ensureHarvestTradeModal();
  renderHarvestTradeModal();
  modal.style.display = 'flex';
}

/** イベントステージの詳しいあそびかた説明ダイアログ (2026/12/07 オアシス削除に伴い書き替え) */
function showEventHelpDialogue(onComplete?: () => void): void {
  if (typeof window.showDialogue !== 'function') return;
  const p = eventGardenProgress;
  window.showDialogue([
    { name: 'タケオ', text: '【イベントステージ】\nステージ選択の「イベント」タブから出発できる、特別なステージだよ。曜日ごとに開くものが変わるから、カードの「お休み」表示を見てみてね。' },
    { name: 'タケオ', text: '①【カビた難破船】\n食べ残されて忘れられた食べ物の海賊船。奥にはカビカビ船長が待っているよ。倒すとブルーチーズの精が仲間になる！ クリア3・5・10回で追加報酬だよ。' },
    { name: 'タケオ', text: '②【忘れられた倉庫】\n期限切れの食べ物でいっぱいの倉庫。棚卸しラッシュで仕分けして、倉庫の主を倒そう。保存食の達人の仲間もできる！ クリア3・5・10回で追加報酬だよ。' },
    { name: 'タケオ', text: '③【おかし工房の市場】\n甘い香りの迷路。屋台ラッシュで注文に応えて、奥のねむたげフランスパン元帥を倒そう。クリア3・5・10回で追加報酬だよ。' },
    { name: 'タケオ', text: '④【星くず宇宙ステーション】\n日曜だけ開く宇宙ステーション。カプセルを集めて管制室を開け、冷凍庫の番人を倒そう。クリア3・5・10回で追加報酬だよ。' },
    { name: 'タケオ', text: `⑤【クリア状況】\n難破船 ${p.wreckClears}回 / 倉庫 ${p.warehouseClears}回 / 市場 ${p.marketClears}回 / ステーション ${p.stationClears}回。クリア報酬の野いちご・木の実は、俺と交換できるぞ。` },
    { name: 'タケオ', text: '⑥【海のカビ海賊】\n船で移動していると、カビ海賊の敵船に会うことがあるよ。カビ系は弁当につめられないから、倒して報酬をもらおう。' }
  ], onComplete);
}

/** タケオへの実り交換・イベント案内の受け付け (2026/12/08: 旅のひろい屋の削除に伴い移管) */
/**
 * タケオに持っている魚を全部あげる (2026/12/08 追加)。
 * 累計10ぴきでイベント「魚のうらみ」が解放される。
 */
function giveFishToTakeo(): void {
  const consume = (window as any).consumeOneFish;
  let given = 0;
  if (typeof consume === 'function') {
    while (consume('gift')) given++;
  }
  if (typeof window.showDialogue !== 'function') return;
  if (given <= 0) {
    window.showDialogue([{ name: 'タケオ', text: 'さかなは 持ってないみたいだな。釣れたら また来てくれ' }]);
    return;
  }
  const before = eventGardenProgress.fishGivenToTakeo || 0;
  eventGardenProgress.fishGivenToTakeo = before + given;
  const total = eventGardenProgress.fishGivenToTakeo;
  if (typeof window.saveGame === 'function') window.saveGame(false);
  const lines: any[] = [
    { name: 'タケオ', text: `ありがとう！ ${given}ぴき もらったぞ（合計 ${total}ぴき）` },
  ];
  if (before < FISH_GRUDGE_UNLOCK_FISH && total >= FISH_GRUDGE_UNLOCK_FISH) {
    lines.push({ name: 'タケオ', text: '……おい、聞いてくれ。あんまり魚をもらいすぎたせいか、海の魚たちが うらみを 持って 集まってるらしい' });
    lines.push({ name: 'タケオ', text: 'イベント「魚のうらみ」が解放されたぞ。ステージ選択のイベントから行ける。……すまんが、鎮めてきてくれ' });
  } else if (total < FISH_GRUDGE_UNLOCK_FISH) {
    lines.push({ name: 'タケオ', text: `あと ${FISH_GRUDGE_UNLOCK_FISH - total}ぴき くれたら、なにか 起こるかもな` });
  }
  window.showDialogue(lines);
}
(window as any).giveFishToTakeo = giveFishToTakeo;

function talkToTakeoHarvest(): void {
  if (typeof window.showDialogue !== 'function') return;
  // 初めて話した時に丘の木の実ポイント(questOnly)を開く採集依頼も受けられるようにする。
  const firstTalk = !(typeof storyFlags !== 'undefined' && storyFlags.islandForageQuestAccepted);
  if (firstTalk && typeof storyFlags !== 'undefined') {
    storyFlags.islandForageQuestAccepted = true;
    if (typeof window.saveGame === 'function') window.saveGame(false);
  }

  // 2026/12/08 変更: 別窓の確認ダイアログをやめ、会話ボックス内の選択肢にする
  // (タケオに話しかけるたびに窓が出るのが煩わしいという実機の指摘)
  let pendingAction: (() => void) | null = null;
  // 2026/12/08 変更: 長い説明はやめて、短い一言だけにする (実機の指摘)
  window.showDialogue([
    {
      name: 'タケオ',
      text: 'おう、どうした？',
    },
    {
      choiceTitle: 'タケオへの ようじ',
      choicePrompt: 'どうする？',
      choice: [
        {
          label: '実りを交換する',
          lines: [{ name: 'タケオ', text: 'よし、見せてみろ。実りと素材を交換するぞ' }],
          onChoose: () => {
            pendingAction = () => {
              if (typeof (window as any).openHarvestTradeModal === 'function') {
                (window as any).openHarvestTradeModal();
              }
            };
          },
        },
        {
          label: 'さかなを あげる',
          lines: [{ name: 'タケオ', text: 'おっ、さかなか。ありがたく もらうぞ' }],
          onChoose: () => {
            pendingAction = () => giveFishToTakeo();
          },
        },
        {
          label: 'イベントの話を聞く',
          lines: [{ name: 'タケオ', text: 'イベントステージの話だな。よく聞けよ' }],
          onChoose: () => { pendingAction = () => showEventHelpDialogue(); },
        },
        {
          label: 'やめる',
          lines: [{ name: 'タケオ', text: 'おう、また声をかけてくれ' }],
        },
      ],
    },
  ], () => { if (pendingAction) pendingAction(); });
}

/**
 * イベント各章のボスを倒した時の報酬。初回は大きく、2回目以降は小さく、3・5・10回で追加報酬。
 *   難破船(第1章 / カビカビ船長) と 倉庫(第2章 / たな卸し大佐) で、金額の表と、数える項目が別。
 * 戦闘後の流れ(maze-stage14-16.ts の runEventWreckFinale / runEventWarehouseFinale)から呼ばれる。表示用のメッセージを返す。
 */
function grantEventChapterRewards(kind: 'wreck' | 'warehouse' | 'station' | 'market' | 'fishGrudge'): { firstClear: boolean; messages: string[] } {
  // 報酬はコイン・野いちご・木の実 (2026/12/06: まつりの実りはおまつり削除に伴い外した。
  // コイン・野いちご・木の実の数値は変えていない)。
  const tables = {
    wreck: {
      label: '難破船', clearsKey: 'wreckClears', claimedKey: 'claimedWreckMilestones',
      first: { coins: 1200, berries: 6, nuts: 5 }, repeat: { coins: 400, berries: 2, nuts: 1 },
      milestones: [
        { count: 3, coins: 600, berries: 4, nuts: 3 },
        { count: 5, coins: 1200, berries: 6, nuts: 5 },
        { count: 10, coins: 3000, berries: 12, nuts: 10 },
      ],
    },
    warehouse: {
      label: '倉庫', clearsKey: 'warehouseClears', claimedKey: 'claimedWarehouseMilestones',
      first: { coins: 1800, berries: 8, nuts: 6 }, repeat: { coins: 600, berries: 3, nuts: 2 },
      milestones: [
        { count: 3, coins: 900, berries: 5, nuts: 4 },
        { count: 5, coins: 1800, berries: 8, nuts: 6 },
        { count: 10, coins: 4500, berries: 15, nuts: 12 },
      ],
    },
    // 2026/12/03 追加(cp): 第3章「おかし工房の市場」。倉庫と宇宙ステーションの間の規模。
    market: {
      label: '市場', clearsKey: 'marketClears', claimedKey: 'claimedMarketMilestones',
      first: { coins: 2100, berries: 9, nuts: 7 }, repeat: { coins: 700, berries: 3, nuts: 2 },
      milestones: [
        { count: 3, coins: 1050, berries: 5, nuts: 4 },
        { count: 5, coins: 2100, berries: 9, nuts: 7 },
        { count: 10, coins: 5250, berries: 18, nuts: 14 },
      ],
    },
    // 2026/12/08 追加: 「魚のうらみ」(105)。タケオに魚を10ぴきあげると解放
    fishGrudge: {
      label: '魚のうらみ', clearsKey: 'fishGrudgeClears', claimedKey: 'claimedFishGrudgeMilestones',
      first: { coins: 1500, berries: 7, nuts: 6 }, repeat: { coins: 500, berries: 2, nuts: 2 },
      milestones: [
        { count: 3, coins: 750, berries: 4, nuts: 3 },
        { count: 5, coins: 1500, berries: 7, nuts: 6 },
        { count: 10, coins: 3750, berries: 14, nuts: 12 },
      ],
    },
    station: {
      label: '宇宙ステーション', clearsKey: 'stationClears', claimedKey: 'claimedStationMilestones',
      first: { coins: 2400, berries: 10, nuts: 8 }, repeat: { coins: 800, berries: 4, nuts: 3 },
      milestones: [
        { count: 3, coins: 1200, berries: 6, nuts: 5 },
        { count: 5, coins: 2400, berries: 10, nuts: 8 },
        { count: 10, coins: 6000, berries: 20, nuts: 16 },
      ],
    },
  };
  const t = tables[kind];
  const progress: any = eventGardenProgress;
  const firstClear = !(progress[t.clearsKey] > 0);
  progress[t.clearsKey] = (progress[t.clearsKey] || 0) + 1;
  if (!Array.isArray(progress[t.claimedKey])) progress[t.claimedKey] = [];
  const compostState = typeof window.getCompostSaveState === 'function'
    ? window.getCompostSaveState()
    : { berries: 0, nuts: 0, growth: 0 };
  const base = firstClear ? t.first : t.repeat;
  let coins = scaleCoinForEvent(base.coins);
  compostState.berries += base.berries;
  compostState.nuts += base.nuts;
  const messages: string[] = [`${t.label}クリア！ +${coins}G / 野いちご+${base.berries} / 木の実+${base.nuts}`];
  for (const m of t.milestones) {
    if (progress[t.clearsKey] >= m.count && !progress[t.claimedKey].includes(m.count)) {
      progress[t.claimedKey].push(m.count);
      const milestoneCoins = scaleCoinForEvent(m.coins);
      coins += milestoneCoins;
      compostState.berries += m.berries;
      compostState.nuts += m.nuts;
      messages.push(`★ ${t.label}${m.count}回クリア！ +${milestoneCoins}G / 野いちご+${m.berries} / 木の実+${m.nuts}`);
    }
  }
  if (typeof window.restoreCompostSaveState === 'function') window.restoreCompostSaveState(compostState);
  if (typeof window.coins === 'number') window.coins += coins;
  if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
  if (typeof window.saveGame === 'function') window.saveGame(false);
  return { firstClear, messages };
}

/** 難破船(第1章)のクリア報酬 */
function grantEventWreckClearRewards(): { firstClear: boolean; messages: string[] } {
  return grantEventChapterRewards('wreck');
}

/** 「魚のうらみ」(105) のクリア報酬 */
function grantEventFishGrudgeClearRewards(): { firstClear: boolean; messages: string[] } {
  return grantEventChapterRewards('fishGrudge');
}
(window as any).grantEventFishGrudgeClearRewards = grantEventFishGrudgeClearRewards;

/** 魚のうらみの解放に必要な、タケオへあげる魚の数 */
const FISH_GRUDGE_UNLOCK_FISH = 10;
(window as any).FISH_GRUDGE_UNLOCK_FISH = FISH_GRUDGE_UNLOCK_FISH;

/** 倉庫(第2章)のクリア報酬 */
function grantEventWarehouseClearRewards(): { firstClear: boolean; messages: string[] } {
  return grantEventChapterRewards('warehouse');
}

/** 星くず宇宙ステーション(第4章)のクリア報酬 */
function grantEventStationClearRewards(): { firstClear: boolean; messages: string[] } {
  return grantEventChapterRewards('station');
}

/** おかし工房の市場(第3章)のクリア報酬(2026/12/03 追加 cp) */
function grantEventMarketClearRewards(): { firstClear: boolean; messages: string[] } {
  return grantEventChapterRewards('market');
}
window.grantEventMarketClearRewards = grantEventMarketClearRewards;

function runEventSpaceStationFinale(next: () => void): void {
  const reward = grantEventStationClearRewards();
  // 2026/12/04 追加(専用化): 第1・2章と同じく、クリアで「精」が仲間になる(目玉報酬)
  if (typeof (window as any).grantRecruitByName === 'function') {
    (window as any).grantRecruitByName('シャーベットの精', 'event-station-sherbet-joined');
  }
  const done = () => { next(); };
  if (typeof window.showDialogueOnce === 'function' && typeof window.STORY !== 'undefined' && (window.STORY as any).stage104FinalVictory) {
    window.showDialogueOnce('stage104FinalVictory', (window.STORY as any).stage104FinalVictory, done);
  } else {
    done();
  }
  reward.messages.forEach((message) => { if (typeof window.showToast === 'function') window.showToast(message); });
}
window.runEventSpaceStationFinale = runEventSpaceStationFinale;

/** おかし工房の市場(第3章)の最後: 会話 → 報酬(コイン・実り) → (続けて)通常のクリア処理(2026/12/03 追加 cp。宇宙ステーションと同じ形) */
function runEventMarketFinale(next: () => void): void {
  const reward = grantEventMarketClearRewards();
  // 2026/12/04 追加(専用化): 第1・2章と同じく、クリアで「精」が仲間になる(目玉報酬)
  if (typeof (window as any).grantRecruitByName === 'function') {
    (window as any).grantRecruitByName('マカロンの精', 'event-market-macaron-joined');
  }
  const done = () => { next(); };
  if (typeof window.showDialogueOnce === 'function' && typeof window.STORY !== 'undefined' && (window.STORY as any).stage103FinalVictory) {
    window.showDialogueOnce('stage103FinalVictory', (window.STORY as any).stage103FinalVictory, done);
  } else {
    done();
  }
  reward.messages.forEach((message) => { if (typeof window.showToast === 'function') window.showToast(message); });
}
window.runEventMarketFinale = runEventMarketFinale;

// グローバル公開
(window as any).openHarvestTradeModal = openHarvestTradeModal;
(window as any).talkToTakeoHarvest = talkToTakeoHarvest;
(window as any).grantEventWreckClearRewards = grantEventWreckClearRewards;
(window as any).grantEventWarehouseClearRewards = grantEventWarehouseClearRewards;
// 曜日イベント Phase 1: 曜日ゲート・日次お知らせ (island-stage.ts から使う)
(window as any).isEventStageOpenOnWeekday = isEventStageOpenOnWeekday;
(window as any).getEventStageNextOpenWeekdayName = getEventStageNextOpenWeekdayName;
(window as any).getEventWeekdayFromDate = getEventWeekdayFromDate;
(window as any).getEventWeekdayNoticeText = getEventWeekdayNoticeText;
(window as any).markEventWeekdayNoticeShown = markEventWeekdayNoticeShown;
(window as any).checkEventWeekdayNotice = checkEventWeekdayNotice;
// イベント案内: 「きょうのイベント案内」カード (ステージ選択のイベントタブから開く)
(window as any).openEventGuideCard = openEventGuideCard;
(window as any).closeEventGuideCard = closeEventGuideCard;
(window as any).checkEventGuideCard = checkEventGuideCard;
(window as any).getEventGuideEntries = getEventGuideEntries;
