/**
 * event-stage.ts — イベントステージ「実りのオアシス島」
 * 
 * 島の右側にあった「旅のひろい屋」が移住した、
 * 豊かな海と青空に浮かぶ円形の秘密のオアシス島。
 * 
 * 【特徴・遊びの要素】
 * 1. 浮島マップ: 緑の芝生、下部の岩コーン、広大な青い海、外周のヤシの木、色とりどりの花、流れる雲。
 * 2. 海賊ゾンビの襲来:
 *    お宝と実りを狙って海賊ゾンビが徘徊！
 *    プレイヤーを見つけると赤くブルブル激しく震えてタメてから、急ダッシュで猛追してくる！
 *    ぶつかって倒すと、コイン・野いちご・木の実をドロップ！
 * 3. 旅のひろい屋（実りの物々交換所）:
 *    収穫した野いちご・木の実を、回復薬・復活薬・限定装備「旅人の守り」と物々交換！
 * 4. あそびかたの手引き:
 *    桟橋の「あそびかたの手引き」看板(Z / Enter)と、ひろい屋の「あそびかたを聞く」で
 *    いつでも説明を読み返せる。初めて来た時は案内役が一度だけ説明する。
 *
 * 2026/11/16: 先制アタック・物々交換成立時の「ペルソナ風カットイン」は不要との要望で廃止した。
 */

interface HarvestTradeItem {
  id: string;
  name: string;
  desc: string;
  costBerries: number;
  costNuts: number;
  onTrade: () => void;
}

interface EventGardenFoe {
  g: any;
  x: number;
  z: number;
  t: number;
  seed: number;
  spawnCount: number; // 個体ごとの再出現回数。配置パターンを循環させる
  m: number;   // 0: 通常徘徊, 1: 予告タメ(赤ブルブル), 2: 急ダッシュ
  tm: number;  // モードタイマー
  dashX: number; // 予告中に固定する突進方向X
  dashZ: number; // 予告中に固定する突進方向Z
  dashTravelled: number; // 今回の突進で進んだ距離
  dashPattern: number; // 0:直線, 1:蛇行, 2:短距離高速
  dashSide: number; // 蛇行方向
  archetype: number; // 0:猛追型, 1:狡猾型, 2:短気型, 3:重装型
  attackRange: number;
  windupDuration: number;
  recoveryDuration: number;
  chaseSpeed: number;
  coordinationCooldown: number; // 次の連携指示までの待ち時間
  flankX: number; // 連携時に回り込む目標地点X
  flankZ: number; // 連携時に回り込む目標地点Z
  arms: any[];
  alive: boolean;
  /** 2026/12/03 追加(cp): 海賊の種類。0:ふつう(紫)、1:レア(金・報酬多め)、2:実り(緑・実り多め)。再出現のたびに決め直す */
  kind: number;
  /** 2026/12/03 追加(cw): 逃げる海賊かどうか。近づくと逃げ、追いかけて倒すと報酬多め。種類とは別枠で、再出現のたびに決め直す */
  flees: boolean;
  /** 種類ごとの体の基本色(予告・突進で色が変わるときの戻り先) */
  baseColor: number;
  /** 種類の目印(頭上の小さな宝石。レアは金、実りは緑)。ふつうは非表示 */
  marker: any | null;
  /** 2026/12/04 追加(海賊ステージ作り替え): 本編の雑魚と同じ種族名(看板・撃破表示に使う)。未設定なら「海賊ゾンビ」 */
  typeName?: string;
  /** 2026/12/04 追加(海賊ステージ作り替え): 色替え対象のマテリアル。raw=元の色、base=種類色に寄せた戻り先の色 */
  tintMats?: { mat: any; raw: number; base: number }[];
  /** 2026/12/04 追加(海賊ステージ作り替え): 直近に適用した点滅色(同じ色の再適用を避ける) */
  lastTint?: number | null;
}

/** 2色を t(0〜1) で混ぜる(海賊の種類色づけ・船長の影の色づくりに使う) */
function mixEventGardenHex(a: number, b: number, t: number): number {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  return (Math.round(ar + (br - ar) * t) << 16)
    | (Math.round(ag + (bg - ag) * t) << 8)
    | Math.round(ab + (bb - ab) * t);
}

/**
 * 2026/12/04 追加(海賊ステージ作り替え): 海賊のモデル全体の色を変える。
 * hex=null なら種類色に寄せた基本色へ戻す。予告・突進の点滅はこの関数で出す
 * (旧仕様は箱ボディ1個だけ色が変わっていた)。
 */
function applyEventGardenFoeTint(f: EventGardenFoe, hex: number | null, force = false): void {
  if (!f.tintMats || !f.tintMats.length) return;
  if (!force && f.lastTint === hex) return;
  f.lastTint = hex;
  f.tintMats.forEach((entry) => {
    if (entry.mat && entry.mat.color) entry.mat.color.setHex(hex === null ? entry.base : hex);
  });
}

let eventGardenSceneActive = false;
let eventGardenTime = 0;
let eventGardenPromptTarget: 'forage' | 'boat' | 'helpSign' | 'guideSign' | 'wreck' | 'warehouse' | 'market' | 'station' | 'chest' | 'shipBattle' | null = null;
let eventGardenKeyWasDown = false;

// イベントステージ用の装飾・島オブジェクト保持
const eventGardenDecorations: any[] = [];
const eventGardenClouds: any[] = [];
const eventGardenFoes: EventGardenFoe[] = [];
const eventGardenParticles: any[] = [];
// 宇宙ステーションの点滅ライト用マテリアル(見た目のみ。updateEventStageGarden で明滅させる)
const eventGardenBlinkMats: any[] = [];


/** 実りのオアシスイベントの長期進行。旧セーブデータでは初期値を使う。 */
interface EventGardenSaveState {
  piratesDefeated: number;
  bossCleared: boolean;
  bossWins: number;
  claimedMilestones: number[];
  claimedBossMilestones: number[];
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
  /** 船長を倒してから撃退した海賊ゾンビの数(2026/12/03 追加 cp: セーブに残し、島を出ても0に戻らない)。
   * 2026/12/06 変更(海賊刷新): 影の再戦条件からは外し、記録としてだけ残す(データは消さない) */
  killsSinceBoss: number;
  /** 日替わりの討伐目標(2026/12/03 追加 cw)。日付は Asia/Tokyo で判定(ログインボーナスと同じ) */
  dailyDate: string;
  /** 今日の討伐数(日付が変わったら0に戻る) */
  dailyDefeats: number;
  /** 今日の目標報酬を受け取り済みかどうか */
  dailyGoalClaimed: boolean;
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
  /** 船バトルのベストランク (2026/12/06 追加・船バトル Phase A1)。'S'|'A'|'B'|'' (未記録)。旧セーブでは '' が既定 */
  shipBattleBestRank: string;
  /** 船バトルの挑戦回数 (2026/12/06 追加・船バトル Phase A1)。旧セーブでは 0 が既定 */
  shipBattlePlays: number;
}
let eventGardenProgress: EventGardenSaveState = {
  piratesDefeated: 0,
  bossCleared: false,
  bossWins: 0,
  claimedMilestones: [],
  claimedBossMilestones: [],
  wreckClears: 0,
  claimedWreckMilestones: [],
  warehouseClears: 0,
  claimedWarehouseMilestones: [],
  stationClears: 0,
  claimedStationMilestones: [],
  marketClears: 0,
  claimedMarketMilestones: [],
  killsSinceBoss: 0,
  dailyDate: '',
  dailyDefeats: 0,
  dailyGoalClaimed: false,
  weekdayNoticeDay: '',
  guideShownDay: '',
  warehouseBestScore: 0,
  marketBestScore: 0,
  stationBestCapsuleTime: 0,
  shipBattleBestRank: '',
  shipBattlePlays: 0,
};
let eventGardenBoss: any = null;
let eventGardenBossHp = 3;
let eventGardenBossCooldown = 0;
let eventGardenBossPromptCooldown = 0;
// 2026/12/03 追加(cw): 逃げる海賊の初回案内を一度だけ出すための旗(オアシスに入るたびにリセット)。
let eventGardenFleeIntroShown = false;
// 2026/12/03 追加(cw): オアシスの宝箱。使うときだけ現れ、開けるか海賊に取られると消える。
let eventGardenChest: any = null;
let eventGardenChestTimer = 20;
// 2026/12/06 削除(海賊刷新): 再戦に必要な撃退数の定数は廃止。
// 船長の影は来訪時から源泉にいて、倒した訪問の間だけ姿を消す(再戦は次の来訪から)。
// 海賊ゾンビ狩りは船長・クリアの条件ではなく、実り集めと討伐報酬のための寄り道になった。
let eventGardenQuestHud: HTMLElement | null = null;

/** 2026/12/03 追加(バグ修正の弾・I5): 作物を植えているときだけ、肥料(growth)を増やす。
 * 植えていないのに増やすと、あとで植えたときに即収穫になってしまう。
 * ベリー・木の実は肥料の在庫(植えてから使う)なので、ガードは growth だけ。
 * 判定関数が無いとき(テスト用の抜き出しなど)は、旧どおり増やす。 */
function addEventGardenGrowth(compostState: { berries: number; nuts: number; growth: number }, n: number): void {
  const planted = (typeof (window as any).isFieldCropPlanted === 'function')
    ? (window as any).isFieldCropPlanted()
    : true;
  if (!planted) return;
  compostState.growth += n;
}

// 難破船(船長の影を倒すと島の奥に現れる。本物のカビカビ船長がいる迷路への入口)。迷路はステージ番号101(maze-stage14-16.ts)
const EVENT_WRECK_X = 8.5;
const EVENT_WRECK_Z = -8.5;
let eventGardenWreckBuilt = false;

// 船バトルの大砲台 (2026/12/06 追加・船バトル Phase A1)。南東の岸に置く。
// 表示条件は FEATURE_FLAGS.shipBattle が有効で、101 が解放済みのときだけ。
const EVENT_SHIP_BATTLE_X = 5.5;
const EVENT_SHIP_BATTLE_Z = 5.2;
let eventGardenShipBattleBuilt = false;

// 第2章「忘れられた倉庫」(難破船を1回クリアすると島の左奥に開く。迷路はステージ番号102)
const EVENT_WAREHOUSE_X = -8.5;
const EVENT_WAREHOUSE_Z = -8.5;
let eventGardenWarehouseBuilt = false;

// 第3章「おかし工房の市場」(イベント103)の入口
const EVENT_MARKET_X = 8.5;
const EVENT_MARKET_Z = -0.5;
let eventGardenMarketBuilt = false;

// 第4章「星くず宇宙ステーション」(倉庫を1回クリアすると開く)
const EVENT_STATION_X = -8.5;
const EVENT_STATION_Z = 8.5;
let eventGardenStationBuilt = false;

// 「きょうの案内」看板 (2026/12/06 追加・オアシス案内刷新)。桟橋の看板群の並びに置き、
// 近づいて調べると「今日の案内」カードが開く(到着時の自動表示と同じカード)。
const EVENT_GUIDE_SIGN_X = -4.3;
const EVENT_GUIDE_SIGN_Z = 9.5;

/** 2026/12/02 追加: イベント島のコイン報酬にも、全体倍率(config.ts COIN_REWARD_MULT)をかける */
function scaleCoinForEvent(amount: number): number {
  return typeof (window as any).scaleCoinReward === 'function' ? (window as any).scaleCoinReward(amount) : amount;
}

function getEventGardenSaveState(): EventGardenSaveState {
  return {
    piratesDefeated: Math.max(0, Math.floor(eventGardenProgress.piratesDefeated || 0)),
    bossCleared: !!eventGardenProgress.bossCleared,
    bossWins: Math.max(0, Math.floor(eventGardenProgress.bossWins || 0)),
    claimedMilestones: [...new Set(eventGardenProgress.claimedMilestones || [])],
    claimedBossMilestones: [...new Set(eventGardenProgress.claimedBossMilestones || [])],
    wreckClears: Math.max(0, Math.floor(eventGardenProgress.wreckClears || 0)),
    claimedWreckMilestones: [...new Set(eventGardenProgress.claimedWreckMilestones || [])],
    warehouseClears: Math.max(0, Math.floor(eventGardenProgress.warehouseClears || 0)),
    claimedWarehouseMilestones: [...new Set(eventGardenProgress.claimedWarehouseMilestones || [])],
    stationClears: Math.max(0, Math.floor(eventGardenProgress.stationClears || 0)),
    claimedStationMilestones: [...new Set(eventGardenProgress.claimedStationMilestones || [])],
    marketClears: Math.max(0, Math.floor(eventGardenProgress.marketClears || 0)),
    claimedMarketMilestones: [...new Set(eventGardenProgress.claimedMarketMilestones || [])],
    killsSinceBoss: Math.max(0, Math.floor(eventGardenProgress.killsSinceBoss || 0)),
    dailyDate: typeof eventGardenProgress.dailyDate === 'string' ? eventGardenProgress.dailyDate : '',
    dailyDefeats: Math.max(0, Math.floor(eventGardenProgress.dailyDefeats || 0)),
    dailyGoalClaimed: !!eventGardenProgress.dailyGoalClaimed,
    weekdayNoticeDay: typeof eventGardenProgress.weekdayNoticeDay === 'string' ? eventGardenProgress.weekdayNoticeDay : '',
    guideShownDay: typeof eventGardenProgress.guideShownDay === 'string' ? eventGardenProgress.guideShownDay : '',
    warehouseBestScore: Math.max(0, Math.floor(eventGardenProgress.warehouseBestScore || 0)),
    marketBestScore: Math.max(0, Math.floor(eventGardenProgress.marketBestScore || 0)),
    stationBestCapsuleTime: Math.max(0, Math.floor(eventGardenProgress.stationBestCapsuleTime || 0)),
    shipBattleBestRank: ['S', 'A', 'B'].includes(eventGardenProgress.shipBattleBestRank) ? eventGardenProgress.shipBattleBestRank : '',
    shipBattlePlays: Math.max(0, Math.floor(eventGardenProgress.shipBattlePlays || 0)),
  };
}

function restoreEventGardenSaveState(raw: Partial<EventGardenSaveState> = {}): void {
  eventGardenProgress = {
    piratesDefeated: Math.max(0, Math.floor(Number(raw.piratesDefeated) || 0)),
    bossCleared: !!raw.bossCleared,
    bossWins: Math.max(0, Math.floor(Number(raw.bossWins) || 0)),
    claimedMilestones: Array.isArray(raw.claimedMilestones)
      ? [...new Set(raw.claimedMilestones.map(Number).filter(n => [5, 15, 30, 50].includes(n)))]
      : [],
    claimedBossMilestones: Array.isArray(raw.claimedBossMilestones)
      ? [...new Set(raw.claimedBossMilestones.map(Number).filter(n => [3, 5, 10].includes(n)))]
      : [],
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
    killsSinceBoss: Math.max(0, Math.floor(Number(raw.killsSinceBoss) || 0)),
    dailyDate: typeof raw.dailyDate === 'string' ? raw.dailyDate : '',
    dailyDefeats: Math.max(0, Math.floor(Number(raw.dailyDefeats) || 0)),
    dailyGoalClaimed: !!raw.dailyGoalClaimed,
    weekdayNoticeDay: typeof raw.weekdayNoticeDay === 'string' ? raw.weekdayNoticeDay : '',
    guideShownDay: typeof raw.guideShownDay === 'string' ? raw.guideShownDay : '',
    warehouseBestScore: Math.max(0, Math.floor(Number(raw.warehouseBestScore) || 0)),
    marketBestScore: Math.max(0, Math.floor(Number(raw.marketBestScore) || 0)),
    stationBestCapsuleTime: Math.max(0, Math.floor(Number(raw.stationBestCapsuleTime) || 0)),
    shipBattleBestRank: ['S', 'A', 'B'].includes(String(raw.shipBattleBestRank)) ? String(raw.shipBattleBestRank) : '',
    shipBattlePlays: Math.max(0, Math.floor(Number(raw.shipBattlePlays) || 0)),
  };
  updateEventGardenQuestHud();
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

/**
 * 船バトルの結果を記録する (2026/12/06 追加・船バトル Phase A1)。
 * 残すのは記録だけ (ベストランクと挑戦回数)。ランク報酬は A2 で 101 本編の
 * フィナーレ経由に接続するまでは付けない (二重付けを防ぐ。設計 第4.6/第9章)。
 * ship-battle.ts の決着処理から呼ばれる。
 */
function recordShipBattleResult(rank: 'S' | 'A' | 'B' | null): { best: string; isNewBest: boolean; plays: number } {
  eventGardenProgress.shipBattlePlays = Math.max(0, Math.floor(eventGardenProgress.shipBattlePlays || 0)) + 1;
  const order: Record<string, number> = { S: 3, A: 2, B: 1, '': 0 };
  const current = eventGardenProgress.shipBattleBestRank || '';
  const isNewBest = !!rank && (order[rank] ?? 0) > (order[current] ?? 0);
  if (isNewBest) eventGardenProgress.shipBattleBestRank = rank as string;
  if (typeof window.saveGame === 'function') window.saveGame(false);
  return { best: eventGardenProgress.shipBattleBestRank, isNewBest, plays: eventGardenProgress.shipBattlePlays };
}
(window as any).recordShipBattleResult = recordShipBattleResult;

/** 船バトルの記録を読む (初回リング案内の判定などに使う) */
function getShipBattleRecord(): { bestRank: string; plays: number } {
  return {
    bestRank: eventGardenProgress.shipBattleBestRank || '',
    plays: Math.max(0, Math.floor(eventGardenProgress.shipBattlePlays || 0)),
  };
}
(window as any).getShipBattleRecord = getShipBattleRecord;

/** 船バトルの入口が今使えるか(フラグ有効＋101解放済み)。目的表示の主役判定に使う */
function isEventShipBattleAvailable(): boolean {
  if (!(window as any).FEATURE_FLAGS?.shipBattle) return false;
  if (!!(window as any).FEATURE_FLAGS?.allEventStages) return true;
  return typeof isEventStageUnlocked === 'function' && isEventStageUnlocked(101);
}

/**
 * パネルの要約(常時表示はこの1行だけ。2026/12/06 変更・視界改善と海賊刷新):
 * 第1章の主役は源泉の船長の影。難破船クリア後は後続の章を案内する。
 * (船バトルは 2026/12/06 のユーザー決定で撤廃。案内文にも出さない)
 */
function getEventGardenQuestSummary(): string {
  const p = eventGardenProgress;
  // 第1章の決着前で影と交戦中(1回以上当てた)なら、その場の目的を優先する
  if (p.wreckClears < 1 && eventGardenBoss && eventGardenBoss.visible && eventGardenBossHp < 3) {
    return `⚔ 船長の影に体当たり！ あと ${eventGardenBossHp} 回`;
  }
  if (p.wreckClears < 1) {
    return '⚔ 源泉の船長の影を倒して、難破船へ進もう';
  }
  if (p.warehouseClears < 1) return '★ 難破船クリア！ 左奥の「忘れられた倉庫」へ進もう';
  if (p.stationClears < 1) return '★ 倉庫クリア！ 市場と星くず宇宙ステーションへ進もう';
  return '★ 全章制覇！ 影との再戦と各章の周回で報酬を集めよう';
}

function updateEventGardenQuestHud(): void {
  const summary = eventGardenQuestHud?.querySelector('#event-garden-quest-summary');
  const status = eventGardenQuestHud?.querySelector('#event-garden-quest-status');
  if (!summary && !status) return;
  const p = eventGardenProgress;
  const defeated = p.piratesDefeated;
  const nextMilestone = [5, 15, 30, 50].find(n => n > defeated && !p.claimedMilestones.includes(n));
  const nextBossMilestone = [3, 5, 10].find(n => n > p.bossWins && !p.claimedBossMilestones.includes(n));
  if (summary) summary.textContent = getEventGardenQuestSummary();
  if (!status) return;
  // 詳細側(「くわしく見る」の中): 進み方・進み具合・次の報酬・今日の目標。
  // 2026/12/06 変更(海賊刷新): 狩りは条件ではなく寄り道として案内する。
  const routeLines: string[] = [];
  routeLines.push('船長の影: 中央北の源泉（体当たり×3）で倒すと、島の右奥に難破船が出現');
  routeLines.push('難破船: 出現後に乗りこんで、奥のカビカビ船長を倒すとクリア');
  routeLines.push(`クリア状況: 難破船 ${p.wreckClears}回 / 倉庫 ${p.warehouseClears}回 / 市場 ${p.marketClears}回 / ステーション ${p.stationClears}回`);
  const pirateGoal = nextMilestone ? `次の討伐報酬：${nextMilestone}体（現在 ${defeated}体）` : '海賊討伐報酬コンプリート';
  const bossGoal = nextBossMilestone ? `船長討伐報酬：${p.bossWins}/${nextBossMilestone}勝` : '船長討伐報酬コンプリート';
  // 2026/12/03 追加(cw): 日替わりの討伐目標。日付が変わっていれば今日はまだ0体。
  const today = getEventGardenToday();
  const dailyTarget = getEventGardenDailyGoalTarget(today);
  const dailyDone = p.dailyDate === today ? p.dailyDefeats : 0;
  const dailyClaimed = p.dailyDate === today && p.dailyGoalClaimed;
  const dailyLine = dailyClaimed
    ? `今日の目標: 海賊×${dailyTarget}体 達成済み★`
    // 2026/12/03 修正(小バグ): 表示は目標で止める。以前は 12/5体 のように目標を超えて数えていた。
    : `今日の目標: 海賊×${dailyTarget}体 (${Math.min(dailyDone, dailyTarget)}/${dailyTarget})`;
  status.textContent = `${routeLines.join('\n')}\n${pirateGoal} / ${bossGoal}\n${dailyLine}`;
}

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
};
/** 曜日の催しの名前とアイコン(お知らせ・入口表示用) */
const EVENT_WEEKDAY_DAY_INFO: Record<number, { dayName: string; icon: string }> = {
  101: { dayName: '海賊デー', icon: '⚓' },
  102: { dayName: '倉庫デー', icon: '📦' },
  103: { dayName: '市場デー', icon: '🍰' },
  104: { dayName: '星くずステーション', icon: '🌌' },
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
    ?? [101, 102, 103, 104].filter(no => typeof isEventStageUnlocked === 'function' && isEventStageUnlocked(no));
  if (unlocked.length === 0) return null;
  const weekday = getEventWeekdayFromDate(today);
  if (weekday === 0) {
    return '🎉 きょうは日曜！ イベントが全部開いてるよ（星くずステーションも！）';
  }
  const openToday = [101, 102, 103].find(no => unlocked.includes(no) && isEventStageOpenOnWeekday(no, today));
  if (openToday === undefined) return null;
  const info = EVENT_WEEKDAY_DAY_INFO[openToday];
  const stageName = (typeof EVENT_STAGE_NAMES !== 'undefined' && EVENT_STAGE_NAMES[openToday]) || `イベント${openToday}`;
  return `${info.icon} きょうは${info.dayName}！ 実りのオアシスで「${stageName}」が開いてるよ`;
}

/** お知らせを出したことを記録する(釣り大会側の合成表示からも呼ばれる) */
function markEventWeekdayNoticeShown(dateStr?: string): void {
  eventGardenProgress.weekdayNoticeDay = dateStr || getEventGardenToday();
  if (typeof saveGame === 'function') saveGame(false);
}

let eventWeekdayNoticeWatchId: ReturnType<typeof setTimeout> | null = null;

/**
 * 曜日イベントの日次お知らせ (2026/12/05 追加・Phase 1)。
 * 島に着いたときに1日1回だけトーストで知らせる。釣り大会の日は、釣り大会側の
 * お知らせが文面を合成して1本で出すので、こちらは出し終わるまで待つ
 * (トーストは上書き式で、2本出すと後が前を消してしまう)。
 * ログインボーナス等のモーダル・会話・メニューが開いている間は待つ
 * (釣り大会のお知らせと同じ待ち方)。
 */
function checkEventWeekdayNotice(): void {
  const today = getEventGardenToday();
  if (eventGardenProgress.weekdayNoticeDay === today) return;
  const text = getEventWeekdayNoticeText(today);
  if (!text) return;
  // 釣り大会の日で、大会のお知らせがまだ出ていないなら、合成表示はあちらに任せる
  if (typeof (window as any).isFishingTournamentDay === 'function' && (window as any).isFishingTournamentDay(today)) {
    const tState = typeof (window as any).getFishingTournamentSaveState === 'function'
      ? (window as any).getFishingTournamentSaveState()
      : null;
    if (tState && tState.noticeDay !== today) return;
  }
  if (eventWeekdayNoticeWatchId !== null) return;
  const tick = () => {
    eventWeekdayNoticeWatchId = null;
    if (typeof islandOverlayOpen !== 'undefined' && !islandOverlayOpen) return; // 島を離れていたら出さない
    if (typeof dialogueOpen !== 'undefined' && dialogueOpen) { eventWeekdayNoticeWatchId = setTimeout(tick, 500); return; }
    if (typeof isIslandMenuOpen === 'function' && isIslandMenuOpen()) { eventWeekdayNoticeWatchId = setTimeout(tick, 500); return; }
    if (typeof (window as any).isAnyOverlayVisible === 'function' && (window as any).isAnyOverlayVisible()) { eventWeekdayNoticeWatchId = setTimeout(tick, 500); return; }
    if (eventGardenProgress.weekdayNoticeDay === today) return;
    markEventWeekdayNoticeShown(today);
    if (typeof showToast === 'function') showToast(text, { duration: 4200 });
  };
  eventWeekdayNoticeWatchId = setTimeout(tick, 900);
}

/* =========================================================
   今日の案内 (2026/12/06 追加・オアシス案内刷新)
   実機フィードバック「どこに行けばいいか／今日何が開いているか／
   何をすればクリアかが全部分からない」を受けた導線の追加。
   ・オアシス到着時に1日1回だけ「今日の案内」カードを自動で開く
     (閉じれば再表示しない。桟橋の「きょうの案内」看板から開き直せる)。
   ・カードには4イベント分の「状態／目的1行／場所の目印1行」を並べる。
     長文の説明は足さない(説明は1行＋遊びながら分かる、が方針)。
   ・101の主役は源泉の船長の影。船バトルは撤廃されたので案内にも出さない。
   ・曜日ゲート・解放条件そのものは変えない(表示だけ)。
========================================================= */
/** 案内カードに出す4イベントの「目的1行」と「場所の目印1行」。
 * 目的はステージ選択やパネルの要約と矛盾しない文面にそろえる。 */
const OASIS_GUIDE_INFO: Record<number, { objective: string; place: string }> = {
  101: {
    objective: '源泉の船長の影（体当たり×3）を倒すと難破船が出現。奥のカビカビ船長を倒せばクリア',
    place: '船長の影は中央北の源泉、難破船は右奥',
  },
  102: {
    objective: '棚卸しラッシュで荷物を仕分けして、奥のたな卸し大佐を倒そう',
    place: '島の左奥（倉庫の建物）',
  },
  103: {
    objective: '屋台ラッシュで客の注文に応えて、奥の元帥を倒そう',
    place: '島の右側（お菓子の建物）',
  },
  104: {
    objective: 'カプセルを集めて管制室を開け、奥の冷凍庫の番人を倒そう',
    place: '島の左手前（青いステーション）',
  },
};

/** 案内カードの1イベント分の表示データ */
interface OasisGuideEntry {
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
 * ただし第1章(101)はオアシスそのものの章で、源泉の影とは曜日に関係なく
 * 戦える(曜日ゲートは難破船に乗りこむ瞬間だけ)ため、解放済みで初回
 * クリア前なら「いま挑戦できる」として出す。2026/12/06 の解放条件の
 * 付け直しで、未解放のうちは他の章と同じく「🔒＋解放ヒント」を出す
 * (以前は未解放でも特例で挑戦できる表示になり、案内と実物が食い違った)。
 * unlockedNos を渡せばその一覧で判定する(テスト用)。省略時は
 * isEventStageUnlocked で判定する。
 */
function getOasisGuideEntries(dateStr?: string, unlockedNos?: number[]): OasisGuideEntry[] {
  const today = dateStr || getEventGardenToday();
  const weekday = getEventWeekdayFromDate(today);
  return [101, 102, 103, 104].map((stageNo) => {
    const info = EVENT_WEEKDAY_DAY_INFO[stageNo];
    const base = OASIS_GUIDE_INFO[stageNo]!;
    const name = (typeof EVENT_STAGE_NAMES !== 'undefined' && EVENT_STAGE_NAMES[stageNo]) || `イベント${stageNo}`;
    const unlocked = unlockedNos
      ? unlockedNos.includes(stageNo)
      : (typeof isEventStageUnlocked === 'function' ? isEventStageUnlocked(stageNo) : false);
    let state: OasisGuideEntry['state'];
    let stateLabel: string;
    if (!unlocked) {
      state = 'locked';
      stateLabel = `🔒 ${(typeof getEventStageUnlockHint === 'function') ? getEventStageUnlockHint(stageNo) : 'まだ開いていない'}`;
    } else if (stageNo === 101 && eventGardenProgress.wreckClears < 1) {
      // 第1章の途中(解放済み): 影との戦闘はいつでもできる。ここが今の目的。
      state = 'open';
      stateLabel = 'いま挑戦できる！';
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
function getOasisGuideDateLabel(dateStr?: string): string {
  const today = dateStr || getEventGardenToday();
  const month = Number(today.slice(5, 7)) || 0;
  const day = Number(today.slice(8, 10)) || 0;
  return `${month}月${day}日（${EVENT_WEEKDAY_NAMES[getEventWeekdayFromDate(today)]}曜日）`;
}

/** 案内カードを出したことを記録する(自動表示は1日1回まで) */
function markOasisGuideShown(dateStr?: string): void {
  eventGardenProgress.guideShownDay = dateStr || getEventGardenToday();
  if (typeof saveGame === 'function') saveGame(false);
}

/** 入口の看板に出す、その日の状態1行(曜日ゲートの入口判定とそろえた表示) */
function getEventEntranceSignStateLine(stageNo: number): string {
  const unlocked = typeof isEventStageUnlocked === 'function' ? isEventStageUnlocked(stageNo) : true;
  if (!unlocked) return '🔒 まだ開いていない';
  if (isEventStageOpenOnWeekday(stageNo)) return '★ きょう開いているよ';
  return `🌙 つぎは${getEventStageNextOpenWeekdayName(stageNo)}`;
}

/** 案内カードのモーダル(index.html の静的要素)を取得し、初回だけ閉じる操作を配線する */
function ensureOasisGuideModal(): HTMLElement | null {
  const modal = document.getElementById('oasis-guide-modal');
  if (!modal) return null;
  if (!modal.dataset.wired) {
    modal.dataset.wired = '1';
    modal.addEventListener('click', (e) => { if (e.target === modal) closeOasisGuideCard(); });
    document.getElementById('btn-oasis-guide-close')?.addEventListener('click', () => closeOasisGuideCard());
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isOasisGuideCardOpen()) closeOasisGuideCard();
    });
  }
  return modal;
}

function renderOasisGuideCard(): void {
  const dateEl = document.getElementById('oasis-guide-date');
  const listEl = document.getElementById('oasis-guide-list');
  if (!listEl) return;
  const today = getEventGardenToday();
  if (dateEl) dateEl.textContent = getOasisGuideDateLabel(today);
  listEl.innerHTML = getOasisGuideEntries(today).map((e) => `
    <div class="oasis-guide-item ${e.state}">
      <div class="oasis-guide-head">
        <span class="oasis-guide-name">${e.icon} ${e.name}</span>
        <span class="oasis-guide-state ${e.state}">${e.stateLabel}</span>
      </div>
      <div class="oasis-guide-objective">${e.objective}</div>
      <div class="oasis-guide-place">📍 ${e.place}</div>
    </div>`).join('');
}

/** 「今日の案内」カードを開く。到着時の自動表示と、桟橋の看板の両方から使う */
function openOasisGuideCard(): void {
  const modal = ensureOasisGuideModal();
  if (!modal) return;
  renderOasisGuideCard();
  modal.style.display = 'flex';
  markOasisGuideShown();
  if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.cursor === 'function') (window as any).SFX.cursor();
}

function closeOasisGuideCard(): void {
  const modal = document.getElementById('oasis-guide-modal');
  if (modal) modal.style.display = 'none';
}

function isOasisGuideCardOpen(): boolean {
  const modal = document.getElementById('oasis-guide-modal');
  return !!modal && modal.style.display === 'flex';
}

let oasisGuideWatchId: ReturnType<typeof setTimeout> | null = null;

/**
 * 到着時の自動表示 (2026/12/06 追加・オアシス案内刷新)。
 * setupEventStageGarden から呼ばれる。1日1回だけ、初回訪問の会話や
 * 他のモーダルが閉じたあとに開く(曜日お知らせと同じ待ち方)。
 * カードが .modal-overlay なので、開いている間は isAnyOverlayVisible が
 * 拾って曜日お知らせ等の後続表示も自然に待つ。
 */
function checkOasisGuideCard(): void {
  const today = getEventGardenToday();
  if (eventGardenProgress.guideShownDay === today) return;
  if (oasisGuideWatchId !== null) return;
  const tick = () => {
    oasisGuideWatchId = null;
    if (!eventGardenSceneActive || (window as any).currentMapMode !== 'eventGarden') return; // オアシスを離れていたら出さない
    if (eventGardenProgress.guideShownDay === today) return;
    if (typeof dialogueOpen !== 'undefined' && dialogueOpen) { oasisGuideWatchId = setTimeout(tick, 500); return; }
    if (typeof isIslandMenuOpen === 'function' && isIslandMenuOpen()) { oasisGuideWatchId = setTimeout(tick, 500); return; }
    if (typeof (window as any).isAnyOverlayVisible === 'function' && (window as any).isAnyOverlayVisible()) { oasisGuideWatchId = setTimeout(tick, 500); return; }
    openOasisGuideCard();
  };
  oasisGuideWatchId = setTimeout(tick, 900);
}

/** 2026/12/03 追加(cw): その日の討伐目標の数。日によって 5・10・15体と変わる。 */
function getEventGardenDailyGoalTarget(dateStr: string): number {
  const day = Number(dateStr.slice(8, 10)) || 1;
  return 5 + (day % 3) * 5;
}

/**
 * 2026/12/03 追加(cw): 日替わりの討伐目標の進みを数える。海賊を倒したときに呼ぶ。
 * compostState は defeatEventGardenFoe が持っているものをそのまま渡す(あとで
 * restoreCompostSaveState するので、ここで別に get/restore すると上書きされて消える)。
 * 目標を達成したときだけ報酬を足して、トースト用の文面を返す。未達成なら ''。
 */
function updateEventGardenDailyGoal(compostState: { berries: number; nuts: number; growth: number }): string {
  const today = getEventGardenToday();
  if (eventGardenProgress.dailyDate !== today) {
    eventGardenProgress.dailyDate = today;
    eventGardenProgress.dailyDefeats = 0;
    eventGardenProgress.dailyGoalClaimed = false;
  }
  eventGardenProgress.dailyDefeats += 1;
  const target = getEventGardenDailyGoalTarget(today);
  if (eventGardenProgress.dailyDefeats < target || eventGardenProgress.dailyGoalClaimed) return '';
  eventGardenProgress.dailyGoalClaimed = true;
  const coins = scaleCoinForEvent(200);
  if (typeof window.coins === 'number') window.coins += coins;
  compostState.berries += 2;
  compostState.nuts += 1;
  addEventGardenGrowth(compostState, 1);
  return `\n★ 今日の目標達成！ +${coins}G / 野いちご+2 / 木の実+1`;
}

function mountEventGardenQuestHud(): void {
  if (!eventGardenQuestHud) {
    const hud = document.createElement('aside');
    hud.id = 'event-garden-quest-hud';
    // 2026/12/05 変更(文章整理): 以前は進捗・報酬条件・素材説明が1枚に並ぶ「長文の壁」
    // だったため、要約と詳細(<details>)に分けた。
    // 2026/12/06 変更(視界改善): 実機で「パネルが画面の右半分を塞ぐ」との指摘を受け、
    // 常時表示は「タイトル＋目的1行 (#event-garden-quest-summary)」だけにし、
    // 進み具合・次の報酬・今日の目標 (#event-garden-quest-status) も詳細側へ移した。
    // 情報そのもの(数値・条件・説明文)は変えていない。
    hud.innerHTML = `
      <span class="event-garden-quest-kicker">EVENT EPISODE 01</span>
      <strong class="event-garden-quest-title">実りのオアシス ― 難破船・倉庫・星くず宇宙ステーション</strong>
      <div id="event-garden-quest-summary" aria-live="polite"></div>
      <details class="event-garden-quest-details">
        <summary class="event-garden-quest-more">くわしく見る（進み具合・報酬の条件・素材について）</summary>
        <div id="event-garden-quest-status" aria-live="polite"></div>
        <div class="event-garden-quest-rewards"><span class="event-garden-quest-heading">追加報酬の条件</span>海賊討伐 5 / 15 / 30 / 50体 ＋ 影 3 / 5 / 10勝 ＋ 難破船・倉庫・市場・宇宙ステーション 各3 / 5 / 10回で追加報酬</div>
        <div class="event-garden-quest-rewards"><span class="event-garden-quest-heading">素材「まつりの実り」について</span>各章をクリアすると「まつりの実り」がもらえるよ。島のおまつりの特別屋台での交換や、畑の限定作物「星くずメロン」の肥料に使えるよ</div>
      </details>
    `;
    document.body.appendChild(hud);
    eventGardenQuestHud = hud;
  }
  eventGardenQuestHud.style.display = 'block';
  updateEventGardenQuestHud();
}

function unmountEventGardenQuestHud(): void {
  eventGardenQuestHud?.remove();
  eventGardenQuestHud = null;
}

/** パーティクル放出演出 */
function spawnGardenBurst(x: number, y: number, z: number, colorHex: number = 0xffd23d): void {
  const scene = (window as any).scene;
  if (!scene) return;
  const geom = new THREE.BoxGeometry(0.25, 0.25, 0.25);
  const mat = new THREE.MeshBasicMaterial({ color: colorHex });
  for (let i = 0; i < 20; i++) {
    const p = new THREE.Mesh(geom, mat);
    p.position.set(x, y, z);
    scene.add(p);
    eventGardenParticles.push({
      mesh: p,
      vx: (Math.random() - 0.5) * 8,
      vy: Math.random() * 8 + 3,
      vz: (Math.random() - 0.5) * 8,
      life: 1.0,
    });
  }
}

/** 旅のひろい屋の実り物々交換メニュー (2026/12/03 変更 ct: 一覧モーダルにした。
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
    desc: 'ひろい屋お手製の特別な装飾品 (HP+30, 攻撃力+8) ※1回きり',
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
  // 2026/12/03 追加(ct・海賊C): 循環を回すための品目。実り→畑の収穫物・釣りのえさ。
  // 畑で育てなくても組み合わせ料理の材料が手に入り、えさが増えると魚が釣れて肥料・料理の材料になる。
  {
    id: 'vegetable',
    name: 'やさい ×1',
    desc: '畑の収穫物。組み合わせ料理の材料になるよ',
    costBerries: 3,
    costNuts: 0,
    onTrade: () => {
      if (typeof (window as any).grantFieldHarvest === 'function') (window as any).grantFieldHarvest('vegetable', 1);
    }
  },
  {
    id: 'herb',
    name: 'ハーブ ×1',
    desc: '畑の収穫物。組み合わせ料理の材料になるよ',
    costBerries: 0,
    costNuts: 3,
    onTrade: () => {
      if (typeof (window as any).grantFieldHarvest === 'function') (window as any).grantFieldHarvest('herb', 1);
    }
  },
  {
    id: 'bait',
    name: '魚のえさ ×5',
    desc: '釣りのえさ。魚を釣ると肥料や料理の材料になるよ',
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
 * 実り交換とおまつりスタンプ10の両方で重複を防ぐ (2026/12/03 追加・小バグ)。 */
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
    `<p class="harvest-trade-stock">畑の収穫物: やさい ${field.vegetable}こ・ハーブ ${field.herb}こ　えさ ${baitCount}こ</p>` +
    '<p class="harvest-trade-lead">実りは畑の肥料や料理の材料にもなるよ。交換したやさい・ハーブは、島の料理で組み合わせ料理の材料になるよ。</p>' +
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

/** 旅のひろい屋の実り物々交換メニュー (2026/12/03 変更 ct: 一覧モーダルにした。何も買えないときは従来と同じ案内の会話を出す) */
function openHarvestTradeModal(): void {
  const compostState = (typeof window.getCompostSaveState === 'function')
    ? window.getCompostSaveState()
    : { berries: 0, nuts: 0, growth: 0 };

  const affordable = HARVEST_TRADES.some(t => compostState.berries >= t.costBerries && compostState.nuts >= t.costNuts);
  if (!affordable) {
    if (typeof window.showDialogue === 'function') {
      window.showDialogue([
        { name: '旅のひろい屋', text: '実りを交換するには、海賊ゾンビから「野いちご」や「木の実」を集めてきてね！' },
        { name: '旅のひろい屋', text: '島をうろつく海賊ゾンビにぶつかってたおすと手に入るよ。' },
      ]);
    } else if (typeof window.showToast === 'function') {
      window.showToast('野いちごや木の実が足りないよ。海賊ゾンビから手に入れよう！');
    }
    return;
  }

  const modal = ensureHarvestTradeModal();
  renderHarvestTradeModal();
  modal.style.display = 'flex';
}

/** イベントステージの詳しいあそびかた説明ダイアログ */
function showEventGardenHelpDialogue(onComplete?: () => void): void {
  if (typeof window.showDialogue !== 'function') return;
  const defeated = eventGardenProgress.piratesDefeated;
  window.showDialogue([
    { name: '旅のひろい屋', text: '【実りのオアシス 第1章：封じられた源泉】\n海賊ゾンビたちが島の源泉を封じ、実りが少なくなってしまったんだ。元凶はカビカビ船長。まずは中央北の源泉にいる「船長の影」に挑んでほしい！' },
    { name: '旅のひろい屋', text: '①【船長の影（第1章の主役）】\n源泉にいる船長の影には体当たりを3回当てよう。影はぶつかるたびに影にまぎれて逃げるので、追いかけてぶつかるんだ。残り1回になると、影は逃げ回るよ。倒すと、島の右奥に難破船が現れる。影は島に来るたびに戻ってくるから、再戦はいつでもどうぞ。' },
    { name: '旅のひろい屋', text: '②【難破船とやりこみ報酬】\n難破船の中は迷路。奥には、本物のカビカビ船長が待っているよ。倒すと源泉が戻って仲間もできる！ ゾンビ撃退5・15・30・50体、影3・5・10勝、難破船クリア3・5・10回で追加報酬だよ。' },
    { name: '旅のひろい屋', text: `③【海賊ゾンビは寄り道】\n外周のゾンビは体当たりで倒せるよ(現在 ${defeated}体撃退)。実り集め・討伐報酬・今日の目標のための相手で、倒さなくても船長には会えるんだ。` },
    { name: '旅のひろい屋', text: '④【第2章：忘れられた倉庫】\n難破船を1回クリアすると、島の左奥に「忘れられた倉庫」が開くよ。中は期限切れの食べ物でいっぱい。倉庫の主を倒すと、保存食の達人の仲間もできる！ 倉庫クリア3・5・10回でも追加報酬だよ。(おすすめ: ステージ11クリア以上)' },
    { name: '旅のひろい屋', text: '⑤【第3章：おかし工房の市場】\n倉庫を1回クリアすると、島の右側に「おかし工房の市場」が開くよ。甘い香りの迷路の奥で、ねむたげフランスパン元帥が待っているよ。市場クリア3・5・10回でも追加報酬だよ。' },
    { name: '旅のひろい屋', text: '⑥【星くず宇宙ステーション】\n倉庫を1回クリアすると、島の左手前に宇宙ステーションが開くよ。中央管制室の冷凍庫の番人を倒して、星の信号を取り戻そう！ クリア3・5・10回で追加報酬だよ。' },
    { name: '旅のひろい屋', text: '⑦【島の施設】\nぼくと野いちご・木の実を交換したりもできるよ。実りは畑の肥料や料理の材料にもなるし、交換で畑の収穫物や釣りのえさも手に入るよ。南の船か「島にもどる」ボタンでいつでも帰れるんだ。' }
  ], onComplete);
}

/** 旅のひろい屋への話しかけ処理(2026/12/03 変更 cp: 実りの交換をここから直接開けるようにした) */
function talkToForageNpcInGarden(): void {
  if (typeof window.showDialogue !== 'function') return;

  if (typeof window.openConfirmDialog === 'function') {
    window.openConfirmDialog({
      message: '旅のひろい屋「ようこそ実りのオアシス島へ！\n集めた野いちご・木の実は、ぼくと交換できるよ。\n実りは畑の肥料や料理の材料にもなるよ。島の「畑」も見てみてね。\nおまつり屋台通りへ行くこともできるよ。(あそびかたは、南の桟橋の手引き看板で読めるよ)」',
      yesLabel: '実りを交換する',
      noLabel: 'おまつり屋台通りへ',
      onYes: () => {
        if (typeof (window as any).openHarvestTradeModal === 'function') {
          (window as any).openHarvestTradeModal();
        }
      },
      onNo: () => {
        if (typeof (window as any).openFestivalModal === 'function') {
          (window as any).openFestivalModal();
        }
      }
    });
  } else {
    showEventGardenHelpDialogue();
  }
}

/** 難破船(島の奥に打ち上げられた海賊船)。船長の影を倒すと現れる。入口の操作は updateEventStageGarden */
/* ================================================================
   庭の見た目格上げ用の小物ヘルパー(見た目専用)
   ・当たり判定は付けない。歩行・進行・イベントの仕組みには一切関与しない。
   ・作った物は必ず eventGardenDecorations へ登録するか、登録済みのゾーンの
     グループの子にする。leaveEventGardenStage がまとめて片付ける。
   ================================================================ */

/** 地面に貼る色面(小道・まだら模様)。島の上面(y=0)との競合を避けるため少し浮かせ、polygonOffset でも順序を固定する */
function addGardenGroundPatch(scene: any, x: number, z: number, r: number, color: number, y: number = 0.01): void {
  const m = new THREE.Mesh(
    new THREE.CircleGeometry(r, 18),
    new THREE.MeshLambertMaterial({ color, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, y, z);
  scene.add(m);
  eventGardenDecorations.push(m);
}

/** 2点をつなぐ小道(踏み固めた土の帯) */
function addGardenPath(scene: any, x1: number, z1: number, x2: number, z2: number, width: number): void {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len = Math.hypot(dx, dz);
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(len, width),
    new THREE.MeshLambertMaterial({ color: 0xc9ad72, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  );
  m.rotation.x = -Math.PI / 2;
  m.rotation.z = -Math.atan2(dz, dx);
  m.position.set((x1 + x2) / 2, 0.02, (z1 + z2) / 2);
  scene.add(m);
  eventGardenDecorations.push(m);
}

/** 庭のヤシの木(外周の木と同じ作り。池まわりの目印用に、実と傾きを付けられる版) */
function buildGardenPalm(scale: number = 1, lean: number = 0): any {
  const treeGroup = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.44, 2.1, 6),
    new THREE.MeshLambertMaterial({ color: 0x8b5a2b })
  );
  trunk.position.y = 1.05;
  const leaves1 = new THREE.Mesh(
    new THREE.ConeGeometry(1.7, 3.6, 7),
    new THREE.MeshLambertMaterial({ color: 0x2e9e5a })
  );
  leaves1.position.y = 3.5;
  const leaves2 = new THREE.Mesh(
    new THREE.ConeGeometry(1.25, 2.7, 7),
    new THREE.MeshLambertMaterial({ color: 0x3cb86a })
  );
  leaves2.position.y = 5.1;
  treeGroup.add(trunk, leaves1, leaves2);
  // ココナッツ(幹の付け根に小さな実を3つ)
  const nutMat = new THREE.MeshLambertMaterial({ color: 0x6d4c2f });
  [[0.3, 2.15, 0.12], [-0.26, 2.1, 0.2], [0.02, 2.2, -0.3]].forEach(([nx, ny, nz]) => {
    const nut = new THREE.Mesh(new THREE.SphereGeometry(0.17, 6, 5), nutMat);
    nut.position.set(nx!, ny!, nz!);
    treeGroup.add(nut);
  });
  treeGroup.scale.setScalar(scale);
  treeGroup.rotation.z = lean;
  return treeGroup;
}

/** 木の樽(胴＋2本の帯)。ゾーンの小物用にグループで返す */
function buildGardenBarrel(): any {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.46, 0.46, 0.95, 9),
    new THREE.MeshStandardMaterial({ color: 0x9a6a38, roughness: 0.9, flatShading: true })
  );
  body.position.y = 0.48;
  g.add(body);
  const bandMat = new THREE.MeshStandardMaterial({ color: 0x4a4038, roughness: 0.6, metalness: 0.4, flatShading: true });
  [0.22, 0.74].forEach(by => {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.49, 0.49, 0.09, 9), bandMat);
    band.position.y = by;
    g.add(band);
  });
  return g;
}

/** 麻袋(つぶれた球)。倉庫・市場の小物用 */
function buildGardenSack(scale: number = 1): any {
  const sack = new THREE.Mesh(
    new THREE.SphereGeometry(0.52, 8, 6),
    new THREE.MeshStandardMaterial({ color: 0xa88f5f, roughness: 1, flatShading: true })
  );
  sack.scale.set(scale, scale * 0.68, scale);
  sack.position.y = 0.35 * scale;
  // 結び目
  const knot = new THREE.Mesh(
    new THREE.ConeGeometry(0.16, 0.22, 6),
    new THREE.MeshStandardMaterial({ color: 0x8f774e, roughness: 1, flatShading: true })
  );
  knot.position.y = 0.72 * scale;
  const g = new THREE.Group();
  g.add(sack, knot);
  return g;
}

/**
 * 庭全体の地面ディテール: ゾーンをつなぐ小道、地面のまだら模様、池まわりのヤシと小物。
 * 配置は手置きで固定(行くたびに同じ景色)。看板・入口・桟橋・ひろい屋の動線は避けてある。
 */
function buildEventGardenGroundDetails(scene: any): void {
  // 小道: 桟橋→池、池→各ゾーンの看板前
  addGardenPath(scene, 0, 7.3, 0, 3.0, 2.0);          // 桟橋→池
  addGardenPath(scene, 3.3, -3.8, 5.8, -5.9, 1.6);     // 池→難破船
  addGardenPath(scene, -3.3, -3.8, -5.8, -5.9, 1.6);   // 池→倉庫
  addGardenPath(scene, 4.9, -0.9, 6.9, 0.4, 1.6);      // 池→市場
  addGardenPath(scene, -1.6, 9.2, -5.4, 10.7, 1.6);    // 桟橋→ステーション

  // 地面のまだら模様(明・暗の円盤を散らして単調さを消す)
  const LIGHT = 0x84d977;
  const DARK = 0x57b34e;
  const patches: Array<[number, number, number, number]> = [
    [10.5, 3.5, 1.8, LIGHT], [13.5, -1.5, 2.2, DARK], [-11, 2.5, 1.6, LIGHT], [-14.5, -3.5, 2.0, DARK],
    [4.5, 13.5, 1.7, DARK], [-2.5, 15, 2.1, LIGHT], [12.5, 9.5, 1.5, LIGHT], [16.5, 1.5, 1.9, DARK],
    [-16.5, -1, 1.7, LIGHT], [7.5, -13.5, 2.0, LIGHT], [-6.5, -14.5, 1.8, DARK], [2, -16, 1.5, LIGHT],
    [-15, 5.5, 1.6, DARK], [11, 13.5, 1.8, DARK], [-10, -16.5, 1.5, LIGHT], [15, -10.5, 1.7, LIGHT],
    [7.8, -6.4, 1.4, DARK], [-7.8, -6.6, 1.4, LIGHT], [8.6, 2.8, 1.3, DARK], [-8.8, 3.4, 1.3, LIGHT],
  ];
  patches.forEach(([x, z, r, c]) => addGardenGroundPatch(scene, x!, z!, r!, c!));

  // 池まわりのヤシのまとまり(庭の顔)。砂の輪の外側に4本、大きさと傾きをばらす
  const palms: Array<[number, number, number, number]> = [
    [-6.1, -5.6, 1.05, 0.05], [7.1, -3.4, 0.95, -0.04], [-6.9, 1.4, 1.15, 0.03], [4.9, 4.6, 0.9, -0.05],
  ];
  palms.forEach(([x, z, s, lean]) => {
    const palm = buildGardenPalm(s, lean);
    palm.position.set(x!, 0, z!);
    palm.rotation.y = (x! * 1.7 + z! * 2.3) % Math.PI; // 本ごとに少しずつ向きを変える
    scene.add(palm);
    eventGardenDecorations.push(palm);
  });

  // 池の睡蓮(葉3枚＋花1つ)と、砂の輪の小石
  const lilyMat = new THREE.MeshLambertMaterial({ color: 0x2f9e57 });
  [[1.6, -2.8, 0.5], [-1.9, -1.4, 0.42], [0.7, -0.2, 0.36]].forEach(([lx, lz, lr]) => {
    const pad = new THREE.Mesh(new THREE.CircleGeometry(lr!, 10), lilyMat);
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(lx!, 0.045, lz!);
    scene.add(pad);
    eventGardenDecorations.push(pad);
  });
  const lilyFlower = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 6, 5),
    new THREE.MeshBasicMaterial({ color: 0xff9ecb })
  );
  lilyFlower.position.set(1.6, 0.1, -2.8);
  scene.add(lilyFlower);
  eventGardenDecorations.push(lilyFlower);
  const pebbleColors = [0xffffff, 0xf2c9a0, 0xd9d9d9];
  for (let i = 0; i < 6; i++) {
    const a = i * 1.13 + 0.4;
    const pebble = new THREE.Mesh(
      new THREE.SphereGeometry(0.14 + (i % 3) * 0.04, 6, 5),
      new THREE.MeshLambertMaterial({ color: pebbleColors[i % 3] })
    );
    pebble.scale.y = 0.55;
    pebble.position.set(Math.cos(a) * 4.6, 0.05, -2.0 + Math.sin(a) * 4.6);
    scene.add(pebble);
    eventGardenDecorations.push(pebble);
  }

  // 外周寄りの茂み(木と木の間のすき間埋め)
  const bushMat = new THREE.MeshLambertMaterial({ color: 0x2e8b4f });
  [[17.5, 5.5], [-17.5, -5.5], [-11, 14.5], [18, -3]].forEach(([bx, bz]) => {
    const bush = new THREE.Mesh(new THREE.SphereGeometry(0.85, 8, 6), bushMat);
    bush.scale.y = 0.62;
    bush.position.set(bx!, 0.32, bz!);
    scene.add(bush);
    eventGardenDecorations.push(bush);
  });
}

function buildEventWreck(scene: any): void {
  if (eventGardenWreckBuilt || !scene) return;
  eventGardenWreckBuilt = true;
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 0.9, flatShading: true });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x4a3320, roughness: 0.9, flatShading: true });
  // 船体(少しかたむいて、砂に打ち上げられている)
  const hull = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.5, 2.3), woodMat);
  hull.position.set(0, 0.7, 0);
  hull.rotation.z = 0.1;
  g.add(hull);
  const bow = new THREE.Mesh(new THREE.ConeGeometry(1.3, 1.8, 4), woodMat);
  bow.rotation.z = -Math.PI / 2;
  bow.rotation.x = Math.PI / 4;
  bow.position.set(3.2, 0.65, 0);
  g.add(bow);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.12, 2.1), darkWoodMat);
  deck.position.set(0, 1.5, 0);
  deck.rotation.z = 0.1;
  g.add(deck);
  // 板の継ぎ目
  [-1.8, -0.6, 0.6, 1.8].forEach(px => {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.4, 2.32), darkWoodMat);
    plank.position.set(px, 0.7, 0);
    plank.rotation.z = 0.1;
    g.add(plank);
  });
  // マストとやぶれた帆
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.17, 4.4, 7), darkWoodMat);
  mast.position.set(-0.4, 3.6, 0);
  mast.rotation.z = 0.14;
  g.add(mast);
  const sail = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 2.2), new THREE.MeshStandardMaterial({ color: 0xe8dcc0, side: THREE.DoubleSide, roughness: 1 }));
  sail.position.set(-0.5, 3.8, 0.05);
  sail.rotation.z = 0.14;
  g.add(sail);
  // 入口(船体の穴)と緑に光るランタン
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.2, 0.12), new THREE.MeshStandardMaterial({ color: 0x0c1410, roughness: 1 }));
  door.position.set(0, 0.8, 1.2);
  g.add(door);
  const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshBasicMaterial({ color: 0x7dffc6 }));
  lantern.position.set(1.0, 1.7, 1.2);
  g.add(lantern);
  // カビ(青緑の斑点)
  const moldMat = new THREE.MeshStandardMaterial({ color: 0x4fae93, roughness: 1, flatShading: true });
  [[-2.0, 1.0, 1.2], [1.8, 0.4, 1.2], [-1.0, 1.6, 1.0], [2.2, 1.5, 0.6], [-0.6, 0.3, 1.2], [0.8, 1.7, -0.8], [-2.2, 0.5, -1.2]].forEach(([x, y, z], i) => {
    const spot = new THREE.Mesh(new THREE.SphereGeometry(0.26 + (i % 3) * 0.08, 7, 6), moldMat);
    spot.scale.set(1.3, 0.55, 1);
    spot.position.set(x!, y!, z!);
    g.add(spot);
  });
  // 小物(見た目のみ): 樽・折れたマスト・錨・ロープで「難破船」らしさを足す。入口(0, 0.8, 1.2)の前は空ける
  const barrelA = buildGardenBarrel();
  barrelA.position.set(-3.1, 0, 1.7);
  g.add(barrelA);
  const barrelB = buildGardenBarrel();
  barrelB.position.set(-3.85, 0, 0.85);
  barrelB.rotation.y = 0.7;
  g.add(barrelB);
  const barrelTipped = buildGardenBarrel();
  barrelTipped.rotation.z = Math.PI / 2; // 倒れた樽(回転で胴が横倒しになる分、中心を持ち上げる)
  barrelTipped.position.set(-2.6, 0.46, 2.8);
  g.add(barrelTipped);
  // 折れて倒れたマスト(帆の切れ端つき)
  const brokenMast = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 3.0, 7), darkWoodMat);
  brokenMast.rotation.z = Math.PI / 2 - 0.1;
  brokenMast.position.set(2.95, 0.32, 2.1);
  g.add(brokenMast);
  const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.3, 6), darkWoodMat);
  yard.rotation.x = Math.PI / 2;
  yard.position.set(3.9, 0.55, 2.1);
  g.add(yard);
  const sailScrap = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.8), new THREE.MeshStandardMaterial({ color: 0xe8dcc0, side: THREE.DoubleSide, roughness: 1 }));
  sailScrap.rotation.x = -Math.PI / 2 + 0.15;
  sailScrap.position.set(2.4, 0.42, 2.15);
  g.add(sailScrap);
  // 打ち上げられた錨
  const anchorMat = new THREE.MeshStandardMaterial({ color: 0x3a4149, roughness: 0.55, metalness: 0.55, flatShading: true });
  const anchor = new THREE.Group();
  const shank = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.25, 0.14), anchorMat);
  shank.rotation.z = 1.05;
  shank.position.y = 0.22;
  anchor.add(shank);
  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.11, 0.11), anchorMat);
  stock.position.set(-0.42, 0.62, 0);
  stock.rotation.z = 1.05;
  anchor.add(stock);
  [-1, 1].forEach(sd => {
    const fluke = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.5, 5), anchorMat);
    fluke.position.set(0.52, 0.12, sd * 0.22);
    fluke.rotation.z = -0.9;
    fluke.rotation.y = sd * 0.5;
    anchor.add(fluke);
  });
  anchor.position.set(3.55, 0, 1.15);
  anchor.rotation.y = 0.5;
  g.add(anchor);
  // ロープの巻き
  const rope = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.13, 6, 14), new THREE.MeshStandardMaterial({ color: 0xb59a67, roughness: 1, flatShading: true }));
  rope.rotation.x = Math.PI / 2;
  rope.position.set(1.95, 0.1, 2.3);
  g.add(rope);
  g.position.set(EVENT_WRECK_X, 0, EVENT_WRECK_Z);
  g.rotation.y = -Math.PI / 4; // 入口(+z側)が島の中心を向く
  scene.add(g);
  eventGardenDecorations.push(g);
  if (typeof (window as any).buildAltarPlaque === 'function') {
    const sign = (window as any).buildAltarPlaque([
      { text: '難破船', size: 38, color: '#2a3a30' },
      { text: '奥のカビカビ船長を倒そう', size: 22, color: '#2a3a30' },
      { text: getEventEntranceSignStateLine(101), size: 22, color: '#4a6a58' },
      { text: `${interactKeyLabel()} で 乗りこむ`, size: 22, color: '#4a6a58' },
    ], '#e6f3e8', '#4f8a6a', 2.3, 1.05);
    sign.position.set(EVENT_WRECK_X - 3.6, 0.9, EVENT_WRECK_Z + 3.6);
    sign.rotation.y = -Math.PI / 4;
    scene.add(sign);
    eventGardenDecorations.push(sign);
  }
}

/** 曜日ゲート (2026/12/05 追加・Phase 1): ハブの入口を開く瞬間の判定。
 * 閉まっている日は案内を出して入らせない。入場後の追い出しはしない。 */
function guardEventWeekdayEntrance(stageNo: number): boolean {
  if (isEventStageOpenOnWeekday(stageNo)) return true;
  const next = getEventStageNextOpenWeekdayName(stageNo);
  if (typeof showToast === 'function') {
    showToast(`🌙 きょうは閉まっているよ。つぎは${next}に開くよ（日曜は全部開くよ）`, { duration: 3600 });
  }
  if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.cancel === 'function') (window as any).SFX.cancel();
  return false;
}

/** 解放ガード (2026/12/06 追加・解放条件の付け直し): オアシス内の入口も
 * ステージ選択と同じ解放条件(isEventStageUnlocked)を見る。以前は入口側が
 * 解放チェックを見ておらず、建物さえ出ていれば未解放でも入れてしまった。
 * 未解放なら解放ヒントを出して入れない。曜日ゲートより先に判定する
 * (未解放のイベントに曜日の案内を出しても意味がないため)。 */
function guardEventUnlockEntrance(stageNo: number): boolean {
  if (typeof isEventStageUnlocked !== 'function' || isEventStageUnlocked(stageNo)) return true;
  const hint = typeof getEventStageUnlockHint === 'function' ? getEventStageUnlockHint(stageNo) : 'まだ開いていない';
  if (typeof showToast === 'function') {
    showToast(`🔒 まだ開いていないよ。${hint}`, { duration: 3600 });
  }
  if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.cancel === 'function') (window as any).SFX.cancel();
  return false;
}

/** 難破船の入口: 乗りこむと、島を出て迷路(ステージ番号101)が始まる */
function enterEventWreck(): void {
  if (!guardEventUnlockEntrance(101)) return;
  if (!guardEventWeekdayEntrance(101)) return;
  const go = () => {
    leaveEventGardenStage(false);
    if (typeof (window as any).setupStage101Floor1 === 'function') (window as any).setupStage101Floor1();
  };
  if (typeof window.openConfirmDialog === 'function') {
    window.openConfirmDialog({
      message: '難破船に乗りこみますか？（奥にカビカビ船長がいるよ）',
      yesLabel: '乗りこむ',
      noLabel: 'やめておく',
      onYes: go,
    });
  } else {
    go();
  }
}

/** 船バトルの大砲台 (2026/12/06 追加・船バトル Phase A1)。岸に置いた大砲と看板だけの小物 */
function buildEventShipBattleStand(scene: any): void {
  if (eventGardenShipBattleBuilt || !scene) return;
  eventGardenShipBattleBuilt = true;
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 0.9, flatShading: true });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x3a3a44, roughness: 0.5, metalness: 0.5, flatShading: true });
  // 土台
  const base = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.5, 1.6), woodMat);
  base.position.y = 0.25;
  g.add(base);
  // 大砲 (海=南東を向く)
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 1.5, 10), ironMat);
  barrel.rotation.x = Math.PI / 2 - 0.15;
  barrel.rotation.y = Math.PI / 4;
  barrel.position.set(0.25, 0.85, 0.25);
  g.add(barrel);
  [-1, 1].forEach((side) => {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.1, 10), woodMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(side * 0.62, 0.34, -0.1);
    g.add(wheel);
  });
  // 弾置きの樽
  const barrelProp = buildGardenBarrel();
  barrelProp.position.set(-1.3, 0, 0.7);
  g.add(barrelProp);
  g.position.set(EVENT_SHIP_BATTLE_X, 0, EVENT_SHIP_BATTLE_Z);
  g.rotation.y = Math.PI / 4; // 海 (島の外側・南東) を向く
  scene.add(g);
  eventGardenDecorations.push(g);
  if (typeof (window as any).buildAltarPlaque === 'function') {
    const sign = (window as any).buildAltarPlaque([
      { text: '船バトル', size: 40, color: '#5a2e1a' },
      { text: `${interactKeyLabel()} で 大砲勝負！`, size: 24, color: '#8a5a2a' },
    ], '#fdf3e0', '#b5772e', 2.2, 0.7);
    sign.position.set(EVENT_SHIP_BATTLE_X - 1.9, 0.9, EVENT_SHIP_BATTLE_Z - 1.2);
    sign.rotation.y = Math.PI / 4;
    scene.add(sign);
    eventGardenDecorations.push(sign);
  }
}

/** 船バトルの入口 (2026/12/06 追加・Phase A1)。曜日ゲートは101と同じ。
 *  オアシスのシーンはそのまま残し、船バトルは専用オーバーレイで開く
 *  (終われば大砲台の前に戻ってくる)。 */
function enterEventShipBattle(): void {
  if (!(window as any).FEATURE_FLAGS?.shipBattle) return;
  if (!guardEventWeekdayEntrance(101)) return;
  const go = () => {
    if (typeof (window as any).startShipBattleEvent101 === 'function') (window as any).startShipBattleEvent101();
  };
  if (typeof window.openConfirmDialog === 'function') {
    window.openConfirmDialog({
      message: '船バトルに挑戦しますか？（大砲で船長の船と撃ち合うよ）',
      yesLabel: '挑戦する',
      noLabel: 'やめておく',
      onYes: go,
    });
  } else {
    go();
  }
}

/** 忘れられた倉庫(第2章。難破船を1回クリアすると島の左奥に開く)。入口の操作は updateEventStageGarden */
function buildEventWarehouse(scene: any): void {
  if (eventGardenWarehouseBuilt || !scene) return;
  eventGardenWarehouseBuilt = true;
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x8a929c, roughness: 0.9, flatShading: true });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x4a525c, roughness: 0.8, flatShading: true });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x23272d, roughness: 0.7, flatShading: true });
  const body = new THREE.Mesh(new THREE.BoxGeometry(5.0, 2.6, 3.4), wallMat);
  body.position.y = 1.3;
  g.add(body);
  // かたむいた2枚の屋根
  [-1, 1].forEach(sd => {
    const roof = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.15, 2.1), roofMat);
    roof.position.set(0, 3.0, sd * 0.9);
    roof.rotation.x = sd * 0.38;
    g.add(roof);
  });
  // 大きな入口(両開きの扉)と、赤い「期限切れ」の帯
  [-0.45, 0.45].forEach(dx => {
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.0, 0.12), metalMat);
    door.position.set(dx, 1.0, 1.72);
    g.add(door);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.3, 0.06), new THREE.MeshStandardMaterial({ color: 0xcfd8dc, metalness: 0.6, roughness: 0.4 }));
    handle.position.set(dx * 0.35, 1.0, 1.8);
    g.add(handle);
  });
  const band = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.26, 0.14), new THREE.MeshStandardMaterial({ color: 0xc8322a, roughness: 0.7 }));
  band.position.set(0, 2.2, 1.74);
  g.add(band);
  // 外に積まれたダンボール箱
  const crateMat = new THREE.MeshStandardMaterial({ color: 0xb98b5a, roughness: 0.9, flatShading: true });
  [[-2.1, 0.4, 2.0, 0.8, 0.2], [-1.35, 0.3, 2.2, 0.6, -0.15], [-2.0, 1.1, 2.0, 0.6, 0.3], [2.1, 0.35, 2.1, 0.7, -0.2]].forEach(([x, y, z, sz, ry]) => {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(sz!, sz!, sz!), crateMat);
    crate.position.set(x!, y!, z!);
    crate.rotation.y = ry!;
    g.add(crate);
  });
  // 琥珀色のランタン
  const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffc86a }));
  lantern.position.set(1.5, 2.0, 1.85);
  g.add(lantern);
  // 小物(見た目のみ): 麻袋の山・パレット・ドラム缶で「倉庫」らしさを足す。扉(x -0.9〜0.9, z 1.72)の前は空ける
  const sackA = buildGardenSack(1);
  sackA.position.set(2.95, 0, 1.95);
  g.add(sackA);
  const sackB = buildGardenSack(0.85);
  sackB.position.set(3.6, 0, 1.15);
  sackB.rotation.y = 1.1;
  g.add(sackB);
  const sackC = buildGardenSack(0.8);
  sackC.position.set(3.25, 0.62, 1.6); // 山の一番上
  sackC.rotation.y = 2.2;
  g.add(sackC);
  // パレット(板の台)＋載った箱。建物の右脇に置く
  const pallet = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.12, 1.1), new THREE.MeshStandardMaterial({ color: 0x9a7648, roughness: 0.95, flatShading: true }));
  pallet.position.set(2.6, 0.06, -0.9);
  pallet.rotation.y = 0.25;
  g.add(pallet);
  const palletCrate = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.85, 0.85), crateMat);
  palletCrate.position.set(2.6, 0.55, -0.9);
  palletCrate.rotation.y = 0.45;
  g.add(palletCrate);
  // ドラム缶
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.0, 10), new THREE.MeshStandardMaterial({ color: 0x51606e, roughness: 0.5, metalness: 0.5, flatShading: true }));
  drum.position.set(-3.1, 0.5, 0.9);
  g.add(drum);
  // 壁に立てかけた板
  const leanPlank = new THREE.Mesh(new THREE.BoxGeometry(0.7, 2.0, 0.07), new THREE.MeshStandardMaterial({ color: 0x9a7648, roughness: 0.95, flatShading: true }));
  leanPlank.position.set(2.15, 0.95, 1.78);
  leanPlank.rotation.x = -0.18;
  g.add(leanPlank);
  g.position.set(EVENT_WAREHOUSE_X, 0, EVENT_WAREHOUSE_Z);
  g.rotation.y = Math.PI / 4; // 入口(+z側)が島の中心を向く
  scene.add(g);
  eventGardenDecorations.push(g);
  if (typeof (window as any).buildAltarPlaque === 'function') {
    const sign = (window as any).buildAltarPlaque([
      { text: '忘れられた倉庫', size: 36, color: '#2a2e36' },
      { text: '棚卸しラッシュで大佐を倒そう', size: 22, color: '#2a2e36' },
      { text: getEventEntranceSignStateLine(102), size: 22, color: '#5a6470' },
      { text: `${interactKeyLabel()} で 入る`, size: 22, color: '#5a6470' },
    ], '#e8ecf0', '#6a7480', 2.5, 1.05);
    sign.position.set(EVENT_WAREHOUSE_X + 3.6, 0.9, EVENT_WAREHOUSE_Z + 3.6);
    sign.rotation.y = Math.PI / 4;
    scene.add(sign);
    eventGardenDecorations.push(sign);
  }
}

/** 倉庫の入口: 入ると、島を出て迷路(ステージ番号102)が始まる */
function enterEventWarehouse(): void {
  if (!guardEventUnlockEntrance(102)) return;
  if (!guardEventWeekdayEntrance(102)) return;
  const go = () => {
    leaveEventGardenStage(false);
    if (typeof (window as any).setupStage102Floor1 === 'function') (window as any).setupStage102Floor1();
  };
  if (typeof window.openConfirmDialog === 'function') {
    window.openConfirmDialog({
      message: '忘れられた倉庫に入りますか？（奥にたな卸し大佐がいるよ）',
      yesLabel: '入る',
      noLabel: 'やめておく',
      onYes: go,
    });
  } else {
    go();
  }
}

/** おかし工房の市場(イベント103)入口。迷路側の床・装飾はGLBで構成する。 */
function buildEventMarket(scene: any): void {
  if (eventGardenMarketBuilt || !scene) return;
  eventGardenMarketBuilt = true;
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xc47a42, roughness: 0.9, flatShading: true });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x7b3d2b, roughness: 0.85, flatShading: true });
  const signMat = new THREE.MeshStandardMaterial({ color: 0xffd86a, roughness: 0.8, flatShading: true });
  const body = new THREE.Mesh(new THREE.BoxGeometry(4.6, 2.4, 2.8), wallMat);
  body.position.y = 1.2;
  g.add(body);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.18, 3.2), roofMat);
  roof.position.y = 2.55;
  roof.rotation.z = 0.04;
  g.add(roof);
  const doorway = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.7, 0.14), new THREE.MeshStandardMaterial({ color: 0x3c211b, roughness: 1 }));
  doorway.position.set(0, 0.85, 1.43);
  g.add(doorway);
  const sign = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.65, 0.12), signMat);
  sign.position.set(0, 2.05, 1.52);
  g.add(sign);
  // 小物(見た目のみ): お菓子の詰まった樽・木箱・麻袋で「市場」らしさを足す。入口(0, 0.85, 1.43)の前は空ける
  const candyBarrel = buildGardenBarrel();
  candyBarrel.position.set(2.45, 0, 1.85);
  g.add(candyBarrel);
  const candyColors = [0xff7ab8, 0xffe066, 0xffffff, 0x8ce8ff, 0xb388ff];
  candyColors.forEach((c, i) => {
    const candy = new THREE.Mesh(
      new THREE.SphereGeometry(0.17, 7, 6),
      new THREE.MeshStandardMaterial({ color: c, roughness: 0.35, flatShading: true })
    );
    const a = (i / candyColors.length) * Math.PI * 2;
    candy.position.set(2.45 + Math.cos(a) * 0.2, 1.02, 1.85 + Math.sin(a) * 0.2);
    g.add(candy);
  });
  const marketCrate = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 0.8), new THREE.MeshStandardMaterial({ color: 0xb98b5a, roughness: 0.9, flatShading: true }));
  marketCrate.position.set(-2.45, 0.4, 1.8);
  marketCrate.rotation.y = -0.3;
  g.add(marketCrate);
  const marketSack = buildGardenSack(0.9);
  marketSack.position.set(-3.2, 0, 1.35);
  g.add(marketSack);
  g.position.set(EVENT_MARKET_X, 0, EVENT_MARKET_Z);
  g.rotation.y = Math.PI / 2;
  scene.add(g);
  eventGardenDecorations.push(g);
  if (typeof (window as any).buildAltarPlaque === 'function') {
    const plaque = (window as any).buildAltarPlaque([
      { text: 'おかし工房の市場', size: 34, color: '#5d321f' },
      { text: '屋台ラッシュで元帥を倒そう', size: 22, color: '#5d321f' },
      { text: getEventEntranceSignStateLine(103), size: 22, color: '#8d5a2b' },
      { text: `${interactKeyLabel()} で 入る`, size: 22, color: '#8d5a2b' },
    ], '#fff0b8', '#c8843d', 2.9, 1.05);
    plaque.position.set(EVENT_MARKET_X - 2.8, 0.9, EVENT_MARKET_Z + 2.5);
    plaque.rotation.y = Math.PI / 2;
    scene.add(plaque);
    eventGardenDecorations.push(plaque);
  }
}

function enterEventMarket(): void {
  if (!guardEventUnlockEntrance(103)) return;
  if (!guardEventWeekdayEntrance(103)) return;
  const go = () => {
    leaveEventGardenStage(false);
    if (typeof (window as any).setupStage103Floor1 === 'function') (window as any).setupStage103Floor1();
  };
  if (typeof window.openConfirmDialog === 'function') {
    window.openConfirmDialog({
      message: 'おかし工房の市場に入りますか？（屋台で買い物もできるよ）',
      yesLabel: '入る',
      noLabel: 'やめておく',
      onYes: go,
    });
  } else {
    go();
  }
}

/** 星くず宇宙ステーション(イベント104)の入口。倉庫クリア後に開く。 */
function buildEventSpaceStation(scene: any): void {
  if (eventGardenStationBuilt || !scene) return;
  eventGardenStationBuilt = true;
  const g = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(4.8, 2.5, 3.4), new THREE.MeshStandardMaterial({ color: 0x355a7d, roughness: 0.72, metalness: 0.18 }));
  hull.position.y = 1.25;
  g.add(hull);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.0, 0.16, 8, 24), new THREE.MeshStandardMaterial({ color: 0x68d9ff, emissive: 0x164b75, emissiveIntensity: 0.8, roughness: 0.45 }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 2.7;
  g.add(ring);
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.7, 0.14), new THREE.MeshBasicMaterial({ color: 0x8cecff }));
  door.position.set(0, 0.85, 1.75);
  g.add(door);
  // 小物(見た目のみ): アンテナ＋点滅ライト・パラボラ・金属パネルで「宇宙ステーション」らしさを足す。ドア(0, 0.85, 1.75)の前は空ける
  const antennaMat = new THREE.MeshStandardMaterial({ color: 0xb9c9d6, roughness: 0.35, metalness: 0.7, flatShading: true });
  const antenna = new THREE.Group();
  const mastPole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 3.6, 6), antennaMat);
  mastPole.position.y = 1.8;
  antenna.add(mastPole);
  const crossbar = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.07, 0.07), antennaMat);
  crossbar.position.y = 3.05;
  antenna.add(crossbar);
  const dish = new THREE.Mesh(new THREE.ConeGeometry(0.58, 0.3, 10, 1, true), new THREE.MeshStandardMaterial({ color: 0xdfe9f2, roughness: 0.4, metalness: 0.5, side: THREE.DoubleSide, flatShading: true }));
  dish.position.set(0.34, 3.35, 0);
  dish.rotation.z = -0.8;
  antenna.add(dish);
  // 点滅ライト(マテリアルを共有配列に登録し、update で明滅させる)
  const blinkMat = new THREE.MeshBasicMaterial({ color: 0xff6a5e, transparent: true });
  const blinkLight = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), blinkMat);
  blinkLight.position.y = 3.72;
  antenna.add(blinkLight);
  eventGardenBlinkMats.push(blinkMat);
  antenna.position.set(-3.15, 0, -0.7);
  g.add(antenna);
  // ハル脇の点灯ランプ(常時点灯の水色)
  const steadyLight = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ color: 0x8cecff }));
  steadyLight.position.set(2.42, 2.2, 1.2);
  g.add(steadyLight);
  // 立てかけた金属パネルと金属箱
  const panelMat = new THREE.MeshStandardMaterial({ color: 0x9fb4c4, roughness: 0.35, metalness: 0.6, flatShading: true });
  const panelA = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.0, 0.06), panelMat);
  panelA.position.set(2.95, 0.48, 1.35);
  panelA.rotation.x = -0.22;
  panelA.rotation.y = 0.15;
  g.add(panelA);
  const panelB = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.8, 0.06), panelMat);
  panelB.position.set(3.35, 0.38, 0.55);
  panelB.rotation.x = -0.3;
  panelB.rotation.y = -0.2;
  g.add(panelB);
  const metalCrate = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.75, 0.75), new THREE.MeshStandardMaterial({ color: 0x5d7d99, roughness: 0.45, metalness: 0.5, flatShading: true }));
  metalCrate.position.set(2.6, 0.38, -1.25);
  metalCrate.rotation.y = 0.4;
  g.add(metalCrate);
  g.position.set(EVENT_STATION_X, 0, EVENT_STATION_Z);
  g.rotation.y = -Math.PI / 4;
  scene.add(g);
  eventGardenDecorations.push(g);
  if (typeof (window as any).buildAltarPlaque === 'function') {
    const plaque = (window as any).buildAltarPlaque([
      { text: '星くず宇宙ステーション', size: 30, color: '#d9f7ff' },
      { text: 'カプセルを集めて番人を倒そう', size: 21, color: '#d9f7ff' },
      { text: getEventEntranceSignStateLine(104), size: 21, color: '#7edcff' },
      { text: `${interactKeyLabel()} で ドッキング`, size: 21, color: '#7edcff' },
    ], '#16314e', '#4aa9d8', 3.1, 1.08);
    plaque.position.set(EVENT_STATION_X + 3.4, 0.9, EVENT_STATION_Z + 3.2);
    plaque.rotation.y = -Math.PI / 4;
    scene.add(plaque);
    eventGardenDecorations.push(plaque);
  }
}

function enterEventSpaceStation(): void {
  if (!guardEventUnlockEntrance(104)) return;
  if (!guardEventWeekdayEntrance(104)) return;
  const go = () => {
    leaveEventGardenStage(false);
    if (typeof (window as any).setupStage104Floor1 === 'function') (window as any).setupStage104Floor1();
  };
  if (typeof window.openConfirmDialog === 'function') {
    window.openConfirmDialog({
      message: '星くず宇宙ステーションにドッキングしますか？（奥に冷凍庫の番人がいるよ）',
      yesLabel: 'ドッキングする',
      noLabel: 'やめておく',
      onYes: go,
    });
  } else {
    go();
  }
}

/**
 * イベント各章のボスを倒した時の報酬。初回は大きく、2回目以降は小さく、3・5・10回で追加報酬。
 *   難破船(第1章 / カビカビ船長) と 倉庫(第2章 / たな卸し大佐) で、金額の表と、数える項目が別。
 * 戦闘後の流れ(maze-stage14-16.ts の runEventWreckFinale / runEventWarehouseFinale)から呼ばれる。表示用のメッセージを返す。
 */
function grantEventChapterRewards(kind: 'wreck' | 'warehouse' | 'station' | 'market'): { firstClear: boolean; messages: string[] } {
  // 2026/12/04 追加(イベント連動): 全章共通で、クリア報酬に共通素材「まつりの実り」を足す。
  // 初回5こ・周回2こ・マイルストーン(3/5/10回)で+3こ。おまつりの特別屋台と畑の
  // 限定作物(星くずメロン)の肥料に使う素材で、「周回→素材→交換・育成」の循環を作る。
  const tables = {
    wreck: {
      label: '難破船', clearsKey: 'wreckClears', claimedKey: 'claimedWreckMilestones',
      first: { coins: 1200, berries: 6, nuts: 5, festivalFruits: 5 }, repeat: { coins: 400, berries: 2, nuts: 1, festivalFruits: 2 },
      milestones: [
        { count: 3, coins: 600, berries: 4, nuts: 3, festivalFruits: 3 },
        { count: 5, coins: 1200, berries: 6, nuts: 5, festivalFruits: 3 },
        { count: 10, coins: 3000, berries: 12, nuts: 10, festivalFruits: 3 },
      ],
    },
    warehouse: {
      label: '倉庫', clearsKey: 'warehouseClears', claimedKey: 'claimedWarehouseMilestones',
      first: { coins: 1800, berries: 8, nuts: 6, festivalFruits: 5 }, repeat: { coins: 600, berries: 3, nuts: 2, festivalFruits: 2 },
      milestones: [
        { count: 3, coins: 900, berries: 5, nuts: 4, festivalFruits: 3 },
        { count: 5, coins: 1800, berries: 8, nuts: 6, festivalFruits: 3 },
        { count: 10, coins: 4500, berries: 15, nuts: 12, festivalFruits: 3 },
      ],
    },
    // 2026/12/03 追加(cp): 第3章「おかし工房の市場」。倉庫と宇宙ステーションの間の規模。
    market: {
      label: '市場', clearsKey: 'marketClears', claimedKey: 'claimedMarketMilestones',
      first: { coins: 2100, berries: 9, nuts: 7, festivalFruits: 5 }, repeat: { coins: 700, berries: 3, nuts: 2, festivalFruits: 2 },
      milestones: [
        { count: 3, coins: 1050, berries: 5, nuts: 4, festivalFruits: 3 },
        { count: 5, coins: 2100, berries: 9, nuts: 7, festivalFruits: 3 },
        { count: 10, coins: 5250, berries: 18, nuts: 14, festivalFruits: 3 },
      ],
    },
    station: {
      label: '宇宙ステーション', clearsKey: 'stationClears', claimedKey: 'claimedStationMilestones',
      first: { coins: 2400, berries: 10, nuts: 8, festivalFruits: 5 }, repeat: { coins: 800, berries: 4, nuts: 3, festivalFruits: 2 },
      milestones: [
        { count: 3, coins: 1200, berries: 6, nuts: 5, festivalFruits: 3 },
        { count: 5, coins: 2400, berries: 10, nuts: 8, festivalFruits: 3 },
        { count: 10, coins: 6000, berries: 20, nuts: 16, festivalFruits: 3 },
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
    : { berries: 0, nuts: 0, growth: 0, festivalFruits: 0 };
  // 2026/12/04 追加(イベント連動): 旧い getCompostSaveState (まつりの実り未対応)でも落とさない。
  if (typeof (compostState as any).festivalFruits !== 'number') (compostState as any).festivalFruits = 0;
  const base = firstClear ? t.first : t.repeat;
  let coins = scaleCoinForEvent(base.coins);
  compostState.berries += base.berries;
  compostState.nuts += base.nuts;
  (compostState as any).festivalFruits += base.festivalFruits;
  addEventGardenGrowth(compostState, 2);
  const messages: string[] = [`${t.label}クリア！ +${coins}G / 野いちご+${base.berries} / 木の実+${base.nuts} / まつりの実り+${base.festivalFruits}`];
  for (const m of t.milestones) {
    if (progress[t.clearsKey] >= m.count && !progress[t.claimedKey].includes(m.count)) {
      progress[t.claimedKey].push(m.count);
      const milestoneCoins = scaleCoinForEvent(m.coins);
      coins += milestoneCoins;
      compostState.berries += m.berries;
      compostState.nuts += m.nuts;
      (compostState as any).festivalFruits += m.festivalFruits;
      addEventGardenGrowth(compostState, 1);
      messages.push(`★ ${t.label}${m.count}回クリア！ +${milestoneCoins}G / 野いちご+${m.berries} / 木の実+${m.nuts} / まつりの実り+${m.festivalFruits}`);
    }
  }
  if (typeof window.restoreCompostSaveState === 'function') window.restoreCompostSaveState(compostState);
  if (typeof window.coins === 'number') window.coins += coins;
  if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
  if (typeof window.saveGame === 'function') window.saveGame(false);
  updateEventGardenQuestHud();
  return { firstClear, messages };
}

/** 難破船(第1章)のクリア報酬 */
function grantEventWreckClearRewards(): { firstClear: boolean; messages: string[] } {
  return grantEventChapterRewards('wreck');
}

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

/** 桟橋の船を調べて島へ戻る処理 */
function returnToIslandFromGarden(): void {
  if (typeof window.openConfirmDialog === 'function') {
    window.openConfirmDialog({
      message: '船に乗って、自分の島へ戻りますか？',
      yesLabel: '島へ戻る',
      noLabel: 'ここに残る',
      onYes: () => {
        leaveEventGardenStage();
      }
    });
  } else {
    leaveEventGardenStage();
  }
}

/** イベントステージを片付けて島へ帰還する */
function leaveEventGardenStage(toIsland: boolean = true): void {
  eventGardenSceneActive = false;
  // 2026/12/04 修正(バグ): setup 側で素の変数に 'eventGarden' を入れるようにしたので、
  // 離脱時も素の変数を通常ステージ側へ戻す(どの経路で離れても状態が残らないように)。
  currentMapMode = 'stage';
  (window as any).currentMapMode = 'stage';
  closeOasisGuideCard(); // 案内カードを開いたまま場面を離れない
  unmountEventGardenQuestHud();
  eventGardenBoss = null;
  eventGardenChest = null; // 2026/12/03 追加(cw): 宝箱の3Dモデルは装飾と一緒に片付け済み
  eventGardenBossHp = 3;
  // 2026/12/03 変更(cp): 再戦カウンターはセーブに残す。ここで0に戻さない(島を出ても続きから数える)。
  eventGardenBossCooldown = 0;

  // 装飾メッシュ・浮島・海面の片付け
  eventGardenDecorations.forEach(obj => {
    if (window.scene) window.scene.remove(obj);
    obj.traverse?.((child: any) => {
      child.geometry?.dispose?.();
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      mats.forEach((m: any) => m?.dispose?.());
    });
  });
  eventGardenDecorations.length = 0;

  // 雲の片付け
  eventGardenClouds.forEach(c => {
    if (window.scene) window.scene.remove(c);
  });
  eventGardenClouds.length = 0;
  // 点滅ライトのマテリアル参照も落とす(実体は装飾グループと一緒に dispose 済み)
  eventGardenBlinkMats.length = 0;

  // 海賊ゾンビの片付け
  eventGardenFoes.forEach(f => {
    if (window.scene) window.scene.remove(f.g);
  });
  eventGardenFoes.length = 0;

  // パーティクルの片付け
  eventGardenParticles.forEach(p => {
    if (window.scene) window.scene.remove(p.mesh);
  });
  eventGardenParticles.length = 0;

  // 旅のひろい屋をシーンから退避
  const forageNpc = (window as any).forageNpc;
  if (forageNpc && window.scene) {
    window.scene.remove(forageNpc);
    forageNpc.visible = false;
  }

  // 島のオーバーレイを開く(難破船へ向かう時は開かない)
  if (toIsland && typeof (window as any).openIslandOverlay === 'function') {
    (window as any).openIslandOverlay();
  }
}

/** プレイヤーの左右どちらかへ回り込む連携攻撃の待機地点。 */
function getEventGardenFlankPoint(px: number, pz: number, leaderX: number, leaderZ: number, side: number, radius: number = 5.2): { x: number; z: number } {
  const dx = px - leaderX;
  const dz = pz - leaderZ;
  const length = Math.hypot(dx, dz) || 1;
  const nx = dx / length;
  const nz = dz / length;
  // リーダーの進行方向に対して左右へずらし、正面と側面から挟む。
  return { x: px + (-nz * side * radius), z: pz + (nx * side * radius) };
}

/**
 * 実りのオアシス用の敵隊形。
 * 中央の施設・プレイヤー初期位置を避け、外周から違う角度で圧力をかける。
 * 配置パターンは再出現ごとに循環し、同じ3体でも毎回同じ円形にならない。
 */
const EVENT_GARDEN_FORMATIONS = [
  { name: 'ring', angles: [0, 120, 240], radii: [14.8, 15.6, 14.8] },
  { name: 'wedge', angles: [-28, 0, 28], radii: [13.2, 15.0, 13.2] },
  { name: 'flank', angles: [-72, 0, 72], radii: [15.8, 13.0, 15.8] },
  { name: 'stagger', angles: [12, 132, 252], radii: [12.8, 16.2, 14.4] },
  { name: 'ambush', angles: [150, 180, 210], radii: [14.2, 16.0, 14.2] },
];
const EVENT_GARDEN_FOE_MIN_DISTANCE = 2.25;
const EVENT_GARDEN_FOE_MAX_RADIUS = 20.5;

function getEventGardenSpawnPoint(f: EventGardenFoe): { x: number; z: number; formation: string } {
  // spawnCountは配置を決める前の回数。初回の3体は同じ隊形に揃い、
  // 個体が再出現するたびに、その個体だけ次の隊形へ進む。
  const formationIndex = Math.max(0, f.spawnCount || 0) % EVENT_GARDEN_FORMATIONS.length;
  const formation = EVENT_GARDEN_FORMATIONS[formationIndex]!;
  const slot = ((Math.abs(f.seed) % formation.angles.length) + formation.angles.length) % formation.angles.length;
  const rotation = ((Math.max(0, f.spawnCount || 0) * 37) % 360) * Math.PI / 180;
  // 個体差は小さく固定し、同じ個体・同じ再出現回数なら必ず同じ位置になる。
  const jitter = Math.sin((f.seed + 1) * 12.9898 + (f.spawnCount + 1) * 78.233) * 0.035;
  const angle = (formation.angles[slot]! * Math.PI / 180) + rotation + jitter;
  const radius = formation.radii[slot]! + Math.cos((f.seed + 2) * 4.17 + f.spawnCount) * 0.25;
  return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius, formation: formation.name };
}

/** 敵同士の重なりをほどき、円形島の歩行可能な範囲へ戻す。 */
function resolveEventGardenFoeSpacing(foes: EventGardenFoe[], iterations: number = 8): void {
  const active = foes.filter(f => f.alive);
  for (let pass = 0; pass < iterations; pass++) {
    for (let i = 0; i < active.length; i++) {
      const a = active[i]!;
      for (let j = i + 1; j < active.length; j++) {
        const b = active[j]!;
        let dx = b.x - a.x;
        let dz = b.z - a.z;
        let distance = Math.hypot(dx, dz);
        if (distance >= EVENT_GARDEN_FOE_MIN_DISTANCE) continue;
        if (distance < 0.0001) {
          const fallback = ((Math.abs(a.seed * 31 + b.seed * 17) % 360) * Math.PI) / 180;
          dx = Math.cos(fallback);
          dz = Math.sin(fallback);
          distance = 1;
        }
        const push = (EVENT_GARDEN_FOE_MIN_DISTANCE - distance) * 0.5;
        const nx = dx / distance;
        const nz = dz / distance;
        a.x -= nx * push;
        a.z -= nz * push;
        b.x += nx * push;
        b.z += nz * push;
      }
    }
    for (const f of active) {
      const radius = Math.hypot(f.x, f.z);
      if (radius > EVENT_GARDEN_FOE_MAX_RADIUS && radius > 0) {
        const scale = EVENT_GARDEN_FOE_MAX_RADIUS / radius;
        f.x *= scale;
        f.z *= scale;
      }
    }
  }
}

/** 海賊ゾンビ1体をスポーン */
function spawnEventGardenFoe(f: EventGardenFoe, angle?: number): void {
  let x: number, z: number;
  if (typeof angle === 'number') {
    // 初回配置も均等な円形固定ではなく、個体ごとに半径を変える。
    const radius = 13.2 + (Math.abs(f.seed) % 3) * 1.35;
    x = Math.cos(angle) * radius;
    z = Math.sin(angle) * radius;
  } else {
    const point = getEventGardenSpawnPoint(f);
    x = point.x;
    z = point.z;
  }
  f.x = x;
  f.z = z;
  f.spawnCount = (f.spawnCount || 0) + 1;
  f.t = 0;
  f.m = 0;
  f.tm = 1.6 + Math.random() * 1.4;
  f.dashX = 0;
  f.dashZ = 0;
  f.dashTravelled = 0;
  f.dashPattern = 0;
  f.dashSide = 1;
  // 個体のseedから戦闘気質を固定。再スポーンしても同じ性格を保つ。
  f.archetype = Math.abs(f.seed) % 4;
  f.attackRange = [10.5, 8.8, 12.0, 9.6][f.archetype]!;
  f.windupDuration = [0.58, 0.88, 0.42, 1.05][f.archetype]!;
  f.recoveryDuration = [0.82, 1.12, 1.48, 1.72][f.archetype]!;
  f.chaseSpeed = [3.15, 2.55, 3.65, 2.25][f.archetype]!;
  f.coordinationCooldown = 0;
  f.flankX = f.x;
  f.flankZ = f.z;
  f.alive = true;
  // 2026/12/03 追加(cp): 再出現のたびに種類を決め直す。seedと再出現回数から決まるので、同じ個体でも回ごとに変わる。
  // 約1/10でレア(金・報酬多め)、約1/10で実り(緑・実り多め)、それ以外はふつう(紫)。
  const kindRoll = (Math.abs(f.seed) * 7 + f.spawnCount) % 10;
  f.kind = kindRoll === 7 ? 1 : kindRoll === 3 ? 2 : 0;
  f.baseColor = f.kind === 1 ? 0xc9a227 : f.kind === 2 ? 0x3f8f5a : 0x6b3fa0;
  // 2026/12/04 追加(海賊ステージ作り替え): 種類が決まったら、モデルの基本色を種類色へ寄せて
  // おく(レア=金・実り=緑・ふつう=元の色)。予告・突進の点滅が終わると、この色へ戻る。
  if (f.tintMats && f.tintMats.length) {
    const kindTint = f.kind === 1 ? 0xc9a227 : f.kind === 2 ? 0x3f8f5a : null;
    f.tintMats.forEach((entry) => {
      entry.base = kindTint === null ? entry.raw : mixEventGardenHex(entry.raw, kindTint, 0.45);
    });
    applyEventGardenFoeTint(f, null, true);
  }
  // 2026/12/03 追加(cw): 逃げる海賊。種類とは別枠で、約1/4の確率で逃げる個体になる。再出現のたびに決め直す。
  f.flees = (Math.abs(f.seed * 31 + f.spawnCount * 11) % 4 === 0);
  if (f.marker) {
    // 逃げる海賊は水色の◆で見分ける(レア・実りの色を優先する)。
    f.marker.visible = f.kind !== 0 || f.flees;
    if (f.marker.material) f.marker.material.color.setHex(f.kind === 1 ? 0xffd23d : f.kind === 2 ? 0x7dff8a : 0x7dd7ff);
  }
  if (f.flees && !eventGardenFleeIntroShown) {
    eventGardenFleeIntroShown = true;
    if (typeof window.showToast === 'function') window.showToast('水色の◆の海賊は逃げるよ！ 追いかけて倒すと ごほうび多め！');
  }
  if (f.kind === 1 && typeof window.showToast === 'function') {
    window.showToast(`★ レアな${f.typeName || '海賊ゾンビ'}が 現れた！ たおすと ごほうびが 多いよ！`);
  }
  f.g.visible = true;
  f.g.position.set(f.x, 0, f.z);
  f.g.rotation.y = Math.atan2(-f.x, -f.z);
  f.g.userData.spawnCount = f.spawnCount;
}

/** 海賊ゾンビに体当たりして倒したときの処理(2026/12/03 変更 cp: 種類で落とす物が変わる。ジャンプ操作は無いので「踏む」の文言は出さない) */
/** 海賊の討伐マイルストーン(2026/12/03 変更 cp)。一度だけの報酬。
 * 2026/12/03 変更(バグ修正の弾・大2の救済): 救済でも同じ表を使うため、関数内から外へ出した。 */
const PIRATE_MILESTONES: { count: number; berries: number; nuts: number; coins: number; items?: { key: string; n: number; label: string }[] }[] = [
  { count: 5, berries: 2, nuts: 1, coins: 150 },
  { count: 15, berries: 3, nuts: 2, coins: 300, items: [{ key: 'potion', n: 2, label: 'HPポーション' }] },
  { count: 30, berries: 5, nuts: 3, coins: 600, items: [{ key: 'mpPotion', n: 2, label: 'MPポーション' }] },
  { count: 50, berries: 8, nuts: 5, coins: 1000, items: [{ key: 'revive', n: 1, label: 'げんきのかけら' }] },
];

/** 船長の撃破マイルストーン(2026/12/03 変更 cp)。一度だけの報酬。
 * 2026/12/03 変更(バグ修正の弾・大2の救済): 救済でも同じ表を使うため、関数内から外へ出した。 */
const CAPTAIN_MILESTONES: { count: number; coins: number; berries: number; nuts: number; items?: { key: string; n: number; label: string }[] }[] = [
  { count: 3, coins: 500, berries: 3, nuts: 2, items: [{ key: 'potion', n: 3, label: 'HPポーション' }] },
  { count: 5, coins: 1000, berries: 5, nuts: 3, items: [{ key: 'mpPotion', n: 3, label: 'MPポーション' }] },
  { count: 10, coins: 2500, berries: 10, nuts: 8, items: [{ key: 'revive', n: 2, label: 'げんきのかけら' }] },
];

/** 2026/12/03 追加(バグ修正の弾・大2の救済): すでに claimed 済みのマイルストーン報酬のうち、
 * 薬のぶんを一度だけまとめて付与する。バグで playerInventory に書かれていたため、
 * 受け取ったはずの薬がどこにも届いていなかった。呼び出しは save.ts のロード時(一度だけ・フラグ付き)。
 * 戻り値: 何か付与したら true。
 * 薬は consumables に入れる(バトル・どうぐやと同じ)。playerInventory はどこにも定義されていない。 */
function grantEventGardenPotionCompensation(): boolean {
  let granted = false;
  if (typeof eventGardenProgress === 'undefined' || !eventGardenProgress) return false;
  if (typeof consumables === 'undefined' || !consumables) return false;
  for (const m of PIRATE_MILESTONES) {
    if (!eventGardenProgress.claimedMilestones.includes(m.count) || !m.items) continue;
    for (const item of m.items) { (consumables as any)[item.key] = ((consumables as any)[item.key] || 0) + item.n; granted = true; }
  }
  for (const m of CAPTAIN_MILESTONES) {
    if (!eventGardenProgress.claimedBossMilestones.includes(m.count) || !m.items) continue;
    for (const item of m.items) { (consumables as any)[item.key] = ((consumables as any)[item.key] || 0) + item.n; granted = true; }
  }
  return granted;
}
window.grantEventGardenPotionCompensation = grantEventGardenPotionCompensation;

function defeatEventGardenFoe(f: EventGardenFoe): void {
  if (!f.alive) return;
  f.alive = false;
  f.g.visible = false;
  f.t = 7.5; // 7.5秒後に再スポーン

  // パーティクル＆サウンド
  spawnGardenBurst(f.x, 1.2, f.z, 0x9b6fe0);
  spawnGardenBurst(f.x, 1.5, f.z, 0xffd23d);

  if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.hitBig === 'function') {
    (window as any).SFX.hitBig();
  }

  // 報酬: コイン + 野いちご + 木の実。種類で変わる(レアは多め、実りは実り多め)。
  // 2026/12/03 追加(cw): 逃げる海賊はコイン1.5倍・野いちご+1。
  const isRare = f.kind === 1;
  const isHarvest = f.kind === 2;
  const baseCoins = isRare ? 150 + Math.floor(Math.random() * 51) : 50 + Math.floor(Math.random() * 31);
  const earnedCoins = scaleCoinForEvent(Math.round(baseCoins * (f.flees ? 1.5 : 1)));
  if (typeof window.coins === 'number') {
    window.coins += earnedCoins;
    if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
  }

  const compostState = (typeof window.getCompostSaveState === 'function')
    ? window.getCompostSaveState()
    : { berries: 0, nuts: 0, growth: 0 };

  const berryGain = (isRare || isHarvest ? 2 : 1) + (f.flees ? 1 : 0);
  const nutGain = isRare || isHarvest ? 2 : (Math.random() < 0.65 ? 1 : 0);
  compostState.berries += berryGain;
  compostState.nuts += nutGain;
  addEventGardenGrowth(compostState, 1);

  // 章の討伐数はセーブに残し、再訪・再起動後も続きから挑戦できる。
  eventGardenProgress.piratesDefeated += 1;
  // 2026/12/03 追加(cw): 日替わりの討伐目標の進みを数える。
  const dailyGoalMessage = updateEventGardenDailyGoal(compostState);
  // 2026/12/03 変更(cp): 討伐報酬に実り以外(ポーション・げんきのかけら)を混ぜる。コイン・実りだけのときより目新しくする。
  const milestones = PIRATE_MILESTONES;
  let milestoneMessage = '';
  for (const milestone of milestones) {
    if (eventGardenProgress.piratesDefeated >= milestone.count && !eventGardenProgress.claimedMilestones.includes(milestone.count)) {
      eventGardenProgress.claimedMilestones.push(milestone.count);
      compostState.berries += milestone.berries;
      compostState.nuts += milestone.nuts;
      addEventGardenGrowth(compostState, 1);
      const milestoneGetCoins = scaleCoinForEvent(milestone.coins);
      if (typeof window.coins === 'number') window.coins += milestoneGetCoins;
      let itemText = '';
      if (milestone.items && typeof consumables !== 'undefined' && consumables) {
        for (const item of milestone.items) {
          (consumables as any)[item.key] = ((consumables as any)[item.key] || 0) + item.n;
          itemText += ` / ${item.label}+${item.n}`;
        }
      }
      milestoneMessage += `\n★ ${milestone.count}体達成！ +${milestoneGetCoins}G / 野いちご+${milestone.berries} / 木の実+${milestone.nuts}${itemText}`;
    }
  }
  // 2026/12/03 追加(ct・海賊C): レアな海賊は畑の収穫物を持っている。循環の材料がその場で手に入る。
  let cycleBonusText = '';
  if (isRare && typeof (window as any).grantFieldHarvest === 'function') {
    (window as any).grantFieldHarvest('vegetable', 1);
    cycleBonusText = ' / やさい+1';
  }
  if (typeof window.restoreCompostSaveState === 'function') window.restoreCompostSaveState(compostState);
  if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
  if (typeof window.saveGame === 'function') window.saveGame(false);

  // 2026/12/06 変更(海賊刷新): 影の出現は撃退数に連動させない。影は来訪時から源泉にいて
  // (buildEventGardenBoss)、倒した訪問の間だけ姿を消し、次の来訪で戻る(再戦可)。
  // ここでは再戦カウンターを「記録として」数え続けるだけにする(出現条件からは外した。
  // セーブ項目自体は互換のため残す。2026/12/03 の I1 修正=進捗フィールドで数える流儀は維持)。
  if (eventGardenProgress.bossCleared) eventGardenProgress.killsSinceBoss++;
  updateEventGardenQuestHud();

  // 撃破トースト(実際に手に入った数で表示する)
  if (typeof window.showToast === 'function') {
    // 2026/12/04 変更(海賊ステージ作り替え): 名前は種族名(カビパン海賊など)で出す。
    const foeName = f.typeName || '海賊ゾンビ';
    const kindLabel = isRare ? `★ レアな${foeName}` : isHarvest ? `実りの${foeName}` : f.flees ? `逃げる${foeName}` : foeName;
    window.showToast(`${kindLabel}を撃退！ +${earnedCoins}G / 野いちご+${berryGain} / 木の実+${nutGain}${cycleBonusText}`);
    if (milestoneMessage) window.showToast(milestoneMessage);
    if (dailyGoalMessage) window.showToast(dailyGoalMessage);
  }
}

/** 源泉を封じているイベントボス(船長の影)を作る。3回の体当たりで撃破できる。 */
function buildEventGardenBoss(scene: any): any {
  const group = new THREE.Group();
  // 2026/12/04 変更(海賊ステージ作り替え): 箱型の人形をやめ、本物のカビカビ船長のモデルを
  // 影色に染めた「船長の影」にした。色は元の色を濃い紫(影)へ寄せ、目の白・赤だけ元のまま残す。
  // 大きさは旧・影とほぼ同じ(高さ約4.4)。HP玉と看板は従来どおりグループ直付け。
  const captainType = (window as any).ENEMY_TYPES?.[59]; // カビカビ船長
  const shadowMats: any[] = [];
  if (captainType && typeof captainType.build === 'function') {
    const model = captainType.build();
    model.traverse((child: any) => {
      if (!child.isMesh || !child.material || !child.material.color) return;
      const src = child.material;
      if (src.isMeshBasicMaterial) return; // 目(白目・赤い瞳)は元のまま
      const shadow = new THREE.MeshStandardMaterial({
        color: mixEventGardenHex(src.color.getHex(), 0x35204d, 0.72),
        roughness: 0.7,
        flatShading: true,
        metalness: Math.min(0.3, src.metalness || 0),
      });
      child.material = shadow;
      shadowMats.push(shadow);
    });
    const modelBox = new THREE.Box3().setFromObject(model);
    const modelHeight = modelBox.max.y - modelBox.min.y;
    if (modelHeight > 0.1) model.scale.setScalar(4.4 / modelHeight);
    group.add(model);
  }

  const hpOrbs: any[] = [];
  for (let i = 0; i < 3; i++) {
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), new THREE.MeshBasicMaterial({ color: 0xff5a6f }));
    orb.position.set((i - 1) * 0.62, 4.55, 0.1);
    group.add(orb);
    hpOrbs.push(orb);
  }
  if (typeof (window as any).buildAltarPlaque === 'function') {
    const plaque = (window as any).buildAltarPlaque([
      { text: '船長の影', size: 34, color: '#fff4d7' },
      { text: '体当たり × 3', size: 23, color: '#ffcb65' },
    ], '#43204e', '#e0a93c', 2.5, 0.72);
    plaque.position.set(0, 5.25, 0);
    group.add(plaque);
  }
  group.userData.hpOrbs = hpOrbs;
  group.userData.bodyMat = shadowMats[0] || null;
  group.position.set(0, 0, -10.4);
  // 2026/12/06 変更(海賊刷新): 影は撃退数に関係なく、来訪時から源泉にいる。
  // 倒すとその訪問の間だけ消え、次の来訪で HP・体力玉とも戻って再戦できる
  // (setupEventStageGarden が eventGardenBossHp = 3 に戻し、玉は生成時に表示される)。
  group.visible = true;
  scene.add(group);
  return group;
}

function defeatEventGardenBoss(): void {
  if (!eventGardenBoss || !eventGardenBoss.visible) return;
  const firstClear = !eventGardenProgress.bossCleared;
  eventGardenBoss.visible = false;
  eventGardenProgress.bossCleared = true;
  eventGardenProgress.bossWins += 1;
  if (firstClear && (window as any).scene) buildEventWreck((window as any).scene); // 難破船が島の奥に現れる
  if (typeof refreshEventGardenGuideMarker101Mode === 'function') refreshEventGardenGuideMarker101Mode(); // 案内の目印の表示先を影→難破船へ切り替える
  eventGardenProgress.killsSinceBoss = 0;

  const compostState = typeof window.getCompostSaveState === 'function'
    ? window.getCompostSaveState()
    : { berries: 0, nuts: 0, growth: 0 };
  const rewardCoins = scaleCoinForEvent(firstClear ? 900 : 350);
  compostState.berries += firstClear ? 5 : 2;
  compostState.nuts += firstClear ? 4 : 1;
  addEventGardenGrowth(compostState, 2);

  // 2026/12/03 追加(ct・海賊C): 船長の影を倒すと畑の収穫物も手に入る。初回は多め。
  let bossHarvestText = '';
  if (typeof (window as any).grantFieldHarvest === 'function') {
    (window as any).grantFieldHarvest('vegetable', firstClear ? 2 : 1);
    if (firstClear) (window as any).grantFieldHarvest('herb', 1);
    bossHarvestText = firstClear ? ' / やさい+2・ハーブ+1' : ' / やさい+1';
  }

  // クリア後の長期やりこみ: 船長3・5・10勝で一度だけ特別報酬を付与する。
  // 2026/12/03 変更(cp): 実り以外(ポーション・げんきのかけら)も混ぜる。
  const bossWinMilestones = CAPTAIN_MILESTONES;
  let bonusCoins = 0;
  const bonusMessages: string[] = [];
  for (const milestone of bossWinMilestones) {
    if (eventGardenProgress.bossWins >= milestone.count && !eventGardenProgress.claimedBossMilestones.includes(milestone.count)) {
      eventGardenProgress.claimedBossMilestones.push(milestone.count);
      const bossMilestoneCoins = scaleCoinForEvent(milestone.coins);
      bonusCoins += bossMilestoneCoins;
      compostState.berries += milestone.berries;
      compostState.nuts += milestone.nuts;
      addEventGardenGrowth(compostState, 1);
      let itemText = '';
      if (milestone.items && typeof consumables !== 'undefined' && consumables) {
        for (const item of milestone.items) {
          (consumables as any)[item.key] = ((consumables as any)[item.key] || 0) + item.n;
          itemText += ` / ${item.label}+${item.n}`;
        }
      }
      bonusMessages.push(`★ 船長${milestone.count}勝達成！ +${bossMilestoneCoins}G / 野いちご+${milestone.berries} / 木の実+${milestone.nuts}${itemText}`);
    }
  }

  if (typeof window.restoreCompostSaveState === 'function') window.restoreCompostSaveState(compostState);
  if (typeof window.coins === 'number') window.coins += rewardCoins + bonusCoins;
  if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
  if (typeof window.saveGame === 'function') window.saveGame(false);
  updateEventGardenQuestHud();

  spawnGardenBurst(eventGardenBoss.position.x, 2.0, eventGardenBoss.position.z, 0xffd45c);
  spawnGardenBurst(eventGardenBoss.position.x, 3.2, eventGardenBoss.position.z, 0x86e5ff);
  if (typeof (window as any).SFX?.hitBig === 'function') (window as any).SFX.hitBig();

  if (typeof window.showDialogue === 'function') {
    window.showDialogue(firstClear ? [
      { name: '船長の影', text: 'ぐわああっ！……影が、ほどけていく……。' },
      { name: '旅のひろい屋', text: '源泉の光が少しもどった！ でも、まだ完全じゃない。本物の船長は、島の奥に流れついた難破船にいるみたい。' },
      { name: '案内', text: '島の奥に「難破船」が現れた！ 乗りこんで、本物のカビカビ船長を倒そう。(おすすめ: ステージ9クリア以上)' },
    ] : [
      { name: '船長の影', text: 'また負けたぁ！だが、次こそは勝つぞ……！' },
      { name: '旅のひろい屋', text: `再戦ありがとう！ ${rewardCoins}Gと実りを受け取ってね。` },
    ]);
  }
  if (typeof window.showToast === 'function') {
    window.showToast(firstClear
            ? `船長の影を撃破！ 難破船が現れた！ +${rewardCoins}G / 野いちご+5 / 木の実+4${bossHarvestText}`
      : `船長再戦クリア！ +${rewardCoins}G / 野いちご+2 / 木の実+1${bossHarvestText}`);
    bonusMessages.forEach(message => window.showToast(message));
  }
}

/** オアシスの宝箱(2026/12/03 追加 cw)。一定時間ごとに1つだけ現れる。開けると実り・コインが手に入るが、海賊に触れると消える。 */
const EVENT_GARDEN_CHEST_SPOTS: { x: number; z: number }[] = [
  { x: 3.5, z: 0.5 }, { x: 0, z: 9.5 }, { x: -1.8, z: 9.5 },
  { x: 8.5, z: -8.5 }, { x: -8.5, z: -8.5 }, { x: 8.5, z: -0.5 }, { x: -8.5, z: 8.5 },
  { x: 0, z: 8.2 },
];

/** 宝箱の置き場所を決める。NPC・施設・船から離れた開けた場所にする。 */
function pickEventGardenChestPosition(): { x: number; z: number } {
  for (let attempt = 0; attempt < 10; attempt++) {
    const angle = Math.random() * Math.PI * 2;
    const radius = 5.5 + Math.random() * 8.5; // 5.5〜14
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const tooClose = EVENT_GARDEN_CHEST_SPOTS.some(s => Math.hypot(x - s.x, z - s.z) < 3.2);
    if (!tooClose) return { x, z };
  }
  return { x: 0, z: -4 };
}

function buildEventGardenChest(scene: any): any {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.8 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xc9a227, metalness: 0.4, roughness: 0.35 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.65, 0.85), woodMat);
  base.position.y = 0.33;
  const lid = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.35, 0.85), goldMat);
  lid.position.y = 0.82;
  const band = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.12, 0.9), goldMat);
  band.position.y = 0.62;
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), new THREE.MeshBasicMaterial({ color: 0xffd23d }));
  gem.position.y = 1.6;
  gem.name = 'chest-gem';
  group.add(base, lid, band, gem);
  group.visible = false;
  scene.add(group);
  eventGardenDecorations.push(group);
  return group;
}

function spawnEventGardenChest(): void {
  const scene = (window as any).scene;
  if (!scene) return;
  if (!eventGardenChest) eventGardenChest = buildEventGardenChest(scene);
  const pos = pickEventGardenChestPosition();
  eventGardenChest.position.set(pos.x, 0, pos.z);
  eventGardenChest.visible = true;
  eventGardenChest.userData.active = true;
  if (typeof window.showToast === 'function') window.showToast('オアシスに宝箱が現れた！ 海賊に取られる前に開けよう！');
}

function despawnEventGardenChest(reason: 'pirate' | 'opened'): void {
  if (!eventGardenChest || !eventGardenChest.visible) return;
  spawnGardenBurst(eventGardenChest.position.x, 1.2, eventGardenChest.position.z, reason === 'pirate' ? 0x9b6fe0 : 0xffd23d);
  eventGardenChest.visible = false;
  eventGardenChest.userData.active = false;
  eventGardenChestTimer = 45; // 次の宝箱まで45秒
  if (reason === 'pirate' && typeof window.showToast === 'function') {
    window.showToast('海賊ゾンビに宝箱を取られた…！ またそのうち現れるよ。');
  }
}

function openEventGardenChest(): void {
  if (!eventGardenChest || !eventGardenChest.visible) return;
  const coins = scaleCoinForEvent(100 + Math.floor(Math.random() * 201));
  if (typeof window.coins === 'number') window.coins += coins;
  const compostState = (typeof window.getCompostSaveState === 'function')
    ? window.getCompostSaveState()
    : { berries: 0, nuts: 0, growth: 0 };
  compostState.berries += 2;
  compostState.nuts += 1;
  addEventGardenGrowth(compostState, 1);
  let vegText = '';
  if (Math.random() < 0.25 && typeof (window as any).grantFieldHarvest === 'function') {
    (window as any).grantFieldHarvest('vegetable', 1);
    vegText = ' / やさい+1';
  }
  if (typeof window.restoreCompostSaveState === 'function') window.restoreCompostSaveState(compostState);
  if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
  if (typeof window.saveGame === 'function') window.saveGame(false);
  if (typeof window.showToast === 'function') window.showToast(`宝箱を開けた！ +${coins}G / 野いちご+2 / 木の実+1${vegText}`);
  if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.chest === 'function') (window as any).SFX.chest();
  despawnEventGardenChest('opened');
}

function updateEventGardenBoss(dt: number, px: number, pz: number): void {
  if (!eventGardenBoss) return;
  eventGardenBossCooldown = Math.max(0, eventGardenBossCooldown - dt);
  eventGardenBossPromptCooldown = Math.max(0, eventGardenBossPromptCooldown - dt);
  if (!eventGardenBoss.visible) return;

  eventGardenBoss.position.y = Math.sin(eventGardenTime * 2.1) * 0.08;
  eventGardenBoss.rotation.y = Math.sin(eventGardenTime * 0.55) * 0.12;
  eventGardenBoss.children.forEach((child: any, i: number) => {
    if (child.geometry?.type === 'OctahedronGeometry') child.rotation.y += dt * (1.2 + i * 0.12);
  });

  let dx = px - eventGardenBoss.position.x;
  let dz = pz - eventGardenBoss.position.z;
  let distance = Math.hypot(dx, dz);

  // 2026/12/03 追加(cp): 残り1回になると影は逃げ回る。プレイヤーから離れる向きへゆっくり下がる。
  // 1回の呼び出しでの移動は0.6までに抑える(タブを離れたときの大きなdtでも飛びすぎない)。
  if (eventGardenBossHp <= 1 && distance < 5 && distance > 0.01) {
    const fleeStep = Math.min(2.0 * dt, 0.6);
    eventGardenBoss.position.x -= (dx / distance) * fleeStep;
    eventGardenBoss.position.z -= (dz / distance) * fleeStep;
    dx = px - eventGardenBoss.position.x;
    dz = pz - eventGardenBoss.position.z;
    distance = Math.hypot(dx, dz);
  }
  if (distance > 2.15 || eventGardenBossCooldown > 0) return;

  // 2026/12/06 追加(解放条件の付け直し): 影への体当たりは 101 の解放が必須。
  // 以前は無条件で倒せて、その bossCleared が 101 の代替解放になっていたため、
  // ステージ1攻略中でも「影→101→Lv.41 海賊の捕獲」が成立してしまっていた。
  // 未解放のうちは影の表示自体は残し、ぶつかってもヒントを出すだけにする
  // (ヒントは eventGardenBossPromptCooldown で間引く)。
  if (typeof isEventStageUnlocked === 'function' && !isEventStageUnlocked(101)) {
    if (eventGardenBossPromptCooldown <= 0) {
      eventGardenBossPromptCooldown = 4;
      if (typeof window.showToast === 'function') {
        const hint = typeof getEventStageUnlockHint === 'function' ? getEventStageUnlockHint(101) : '';
        window.showToast(`🔒 船長の影は濃い霧に包まれている…（${hint}）`, { duration: 3600 });
      }
      if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.cancel === 'function') (window as any).SFX.cancel();
    }
    return;
  }

  // 2026/11/21 修正: 以前は「ジャンプで上から踏む(プレイヤーの高さ > 0.85)」が条件だったが、
  // このゲームにはジャンプ操作が無く、船長の影は永遠に倒せなかった。海賊ゾンビと同じく、ぶつかるだけで1回当たる。
  // 2026/12/03 変更(cp): 当たるたびに影は別の場所へ逃げる。次に当たるまでの間隔も変わる(1回目→1.05秒、2回目→1.35秒)。
  {
    eventGardenBossHp = Math.max(0, eventGardenBossHp - 1);
    eventGardenBossCooldown = eventGardenBossHp === 2 ? 1.05 : 1.35;
    eventGardenBoss.scale.set(1.12, 0.88, 1.12);
    window.setTimeout(() => { if (eventGardenBoss) eventGardenBoss.scale.set(1, 1, 1); }, 180);
    const hpOrbs = eventGardenBoss.userData.hpOrbs || [];
    hpOrbs.forEach((orb: any, index: number) => { orb.visible = index < eventGardenBossHp; });
    spawnGardenBurst(eventGardenBoss.position.x, 3.5, eventGardenBoss.position.z, 0xff5a6f);
    updateEventGardenQuestHud();
    if (eventGardenBossHp <= 0) {
      defeatEventGardenBoss();
    } else {
      // まだ倒れていないときは、影にまぎれて別の場所へ逃げる。追いかけて次の体当たりを当てよう。
      const escapeAngle = Math.random() * Math.PI * 2;
      const escapeRadius = 9 + Math.random() * 4;
      eventGardenBoss.position.x = Math.cos(escapeAngle) * escapeRadius;
      eventGardenBoss.position.z = Math.sin(escapeAngle) * escapeRadius;
      spawnGardenBurst(eventGardenBoss.position.x, 3.5, eventGardenBoss.position.z, 0x9b6fe0);
      if (typeof window.showToast === 'function') window.showToast('船長の影は 影にまぎれて 逃げた！ 追いかけよう！');
      if (typeof window.showToast === 'function') {
        window.showToast(`ナイスヒット！ 船長の影のHP ${eventGardenBossHp}/3`);
      }
    }
  }
}

/* =========================================================
   開いている入口の目印 (2026/12/06 追加・オアシス案内刷新)
   上陸地点(桟橋)から見える光の柱＋浮かぶ宝石。「今日行ける場所」だけを
   光らせる。常時表示の文字情報は増やさない(視界改善の方針を維持)。
   101の目印は船長の影に追随する(影は体当たりのたびに逃げ回るため)。
   影を倒したあとは、開いている日の難破船に移る。
========================================================= */
const eventGardenMarkerMats: any[] = [];
const eventGardenMarkerGems: any[] = [];
let eventGardenGuideMarker101: any = null;
/** 101の目印の表示先: 0=出さない / 1=船長の影 / 2=難破船。
 *  曜日判定は毎フレーム更新では行わない決まり (日付またぎで追い出さない・
 *  test_event_weekday が固定) なので、判定は setup と難破船出現のときだけ行い、
 *  結果をここに持つ。毎フレーム側は位置の追随だけをする。 */
let eventGardenGuideMarker101Mode = 0;

/** 101の目印の表示先を再判定する (setup と難破船出現時だけ呼ぶ) */
function refreshEventGardenGuideMarker101Mode(): void {
  if (!eventGardenProgress.bossCleared) {
    eventGardenGuideMarker101Mode = 1; // 影はまだ倒していない: いつでも挑戦できる
  } else if (eventGardenWreckBuilt && isEventStageOpenOnWeekday(101)) {
    eventGardenGuideMarker101Mode = 2; // 影を倒したら次の目標は難破船 (開いている日だけ)
  } else {
    eventGardenGuideMarker101Mode = 0;
  }
}

function buildEventGardenOpenMarker(scene: any, x: number, z: number): any {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffd23d, transparent: true, opacity: 0.3,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.8, 11, 12, 1, true), mat);
  pillar.position.y = 5.5;
  g.add(pillar);
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), new THREE.MeshBasicMaterial({ color: 0xffd23d }));
  gem.position.y = 3.4;
  g.add(gem);
  g.position.set(x, 0, z);
  scene.add(g);
  eventGardenDecorations.push(g);
  eventGardenMarkerMats.push(mat);
  eventGardenMarkerGems.push(gem);
  return g;
}

function buildEventGardenGuideMarkers(scene: any): void {
  eventGardenMarkerMats.length = 0;
  eventGardenMarkerGems.length = 0;
  eventGardenGuideMarker101 = null;
  refreshEventGardenGuideMarker101Mode();
  if (!scene) return;
  // 101: 常に用意し、表示先(影／難破船／なし)は保持したモードで update 側が切り替える
  eventGardenGuideMarker101 = buildEventGardenOpenMarker(scene, 0, -10.4);
  const openHere = (no: number) => (typeof isEventStageUnlocked === 'function' ? isEventStageUnlocked(no) : false) && isEventStageOpenOnWeekday(no);
  if (eventGardenWarehouseBuilt && openHere(102)) buildEventGardenOpenMarker(scene, EVENT_WAREHOUSE_X, EVENT_WAREHOUSE_Z);
  if (eventGardenMarketBuilt && openHere(103)) buildEventGardenOpenMarker(scene, EVENT_MARKET_X, EVENT_MARKET_Z);
  if (eventGardenStationBuilt && openHere(104)) buildEventGardenOpenMarker(scene, EVENT_STATION_X, EVENT_STATION_Z);
}

/** イベントステージのセットアップ */
function setupEventStageGarden(): void {
  eventGardenSceneActive = true;
  eventGardenTime = 0;
  eventGardenPromptTarget = null;
  eventGardenKeyWasDown = false;

  // 2026/12/04 修正(バグ): currentStageNo / currentMapMode の実体は maze-render.ts の
  // let 変数(素のグローバル)で、window のプロパティとは別物。以前は window 側だけを
  // 書き換えていたため、実体は「前にいたステージ」の値のまま残り続けていた。
  // その結果 (1)setupMazeFloor が前のステージのテーマで床を作り、前のステージの
  // ランドマークまで庭の中に出てしまう (2)島へ戻る際のリセット(island-stage.ts が
  // 素の変数を見ている)が 'eventGarden' を検出できず、庭の片付けが丸ごと飛ぶ
  // (池・看板・海賊・クエストHUDが次のステージに残り、村の壁と混ざって表示が壊れる)。
  // 他のステージの setup と同じく、素の変数にも同じ値を入れて揃える。
  currentStageNo = 99;
  currentMapMode = 'eventGarden';
  (window as any).currentStageNo = 99;
  (window as any).currentMapMode = 'eventGarden';
  // つかまえる回数も同じ理由で素の変数側を戻す(window 経由では実体に届いていなかった)
  captureUsesLeft = typeof window.MAX_CAPTURE_USES === 'number' ? window.MAX_CAPTURE_USES : 3;

  const minimapWrap = document.getElementById('minimap-wrap');
  if (minimapWrap) minimapWrap.style.display = 'none';

  const bgmPaths = (window as any).BGM_PATHS || {};
  if (typeof (window as any).playBgm === 'function') {
    (window as any).playBgm(bgmPaths.village || bgmPaths.main || '');
  }

  if (typeof (window as any).clearStageObjects === 'function') (window as any).clearStageObjects();
  if (typeof (window as any).setupMazeFloor === 'function') (window as any).setupMazeFloor();

  const scene = (window as any).scene;
  if (!scene) return;

  eventGardenBoss = null;
  eventGardenBossHp = 3;
  // 2026/12/03 変更(cp): 再戦カウンターはセーブに残す。入るときに0に戻さない(続きから数える)。
  eventGardenBossCooldown = 0;
  eventGardenBossPromptCooldown = 0;
  mountEventGardenQuestHud();

  // ① 青空と澄んだフォグ
  scene.background = new THREE.Color(0x9ad8ff);
  if (scene.fog) {
    scene.fog.color.setHex(0xbfe6ff);
    scene.fog.near = 28;
    scene.fog.far = 85;
  }

  // ② コピーライト・ラン 3D 風の「円形浮島」ベース
  // 芝生の大地 (上面)
  const islandGround = new THREE.Mesh(
    new THREE.CylinderGeometry(24, 23, 2, 48),
    new THREE.MeshLambertMaterial({ color: 0x6fcf6a })
  );
  islandGround.position.set(0, -1, 0);
  islandGround.receiveShadow = true;
  scene.add(islandGround);
  eventGardenDecorations.push(islandGround);

  // 浮島底面の岩コーン (下向き)
  const bottomRock = new THREE.Mesh(
    new THREE.ConeGeometry(23, 18, 14),
    new THREE.MeshLambertMaterial({ color: 0x8a7560 })
  );
  bottomRock.position.set(0, -11, 0);
  bottomRock.rotation.x = Math.PI;
  scene.add(bottomRock);
  eventGardenDecorations.push(bottomRock);

  // 広大に広がる青い海面
  const ocean = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400),
    new THREE.MeshLambertMaterial({ color: 0x4aa8e8 })
  );
  ocean.position.set(0, -14, 0);
  ocean.rotation.x = -Math.PI / 2;
  scene.add(ocean);
  eventGardenDecorations.push(ocean);

  // ③ 外周のヤシの木・オアシスツリー (14本)
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + 0.3;
    const r = 19.5 + Math.sin(i * 7) * 1.5;
    const treeGroup = new THREE.Group();
    // 幹
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.35, 0.45, 2, 6),
      new THREE.MeshLambertMaterial({ color: 0x8b5a2b })
    );
    trunk.position.y = 1;
    // 葉(2段)
    const leaves1 = new THREE.Mesh(
      new THREE.ConeGeometry(1.6, 3.5, 7),
      new THREE.MeshLambertMaterial({ color: 0x2e9e5a })
    );
    leaves1.position.y = 3.4;
    const leaves2 = new THREE.Mesh(
      new THREE.ConeGeometry(1.2, 2.6, 7),
      new THREE.MeshLambertMaterial({ color: 0x3cb86a })
    );
    leaves2.position.y = 5.0;
    treeGroup.add(trunk, leaves1, leaves2);
    treeGroup.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    scene.add(treeGroup);
    eventGardenDecorations.push(treeGroup);
  }

  // ④ 地面に散りばめられた80個のカラフルな小花
  const flowerColors = [0xff7ab8, 0xffe066, 0xffffff, 0xb388ff];
  const flowerGeom = new THREE.SphereGeometry(0.15, 6, 5);
  for (let i = 0; i < 80; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * 21;
    const flMat = new THREE.MeshBasicMaterial({ color: flowerColors[i % 4] });
    const fl = new THREE.Mesh(flowerGeom, flMat);
    fl.position.set(Math.cos(a) * r, 0.1, Math.sin(a) * r);
    scene.add(fl);
    eventGardenDecorations.push(fl);
  }

  // ⑤ 空を漂うふわふわ雲 (12個)
  for (let i = 0; i < 12; i++) {
    const cg = new THREE.Group();
    const cMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 });
    for (let j = 0; j < 4; j++) {
      const sp = new THREE.Mesh(new THREE.SphereGeometry(2 + Math.random() * 2, 8, 6), cMat);
      sp.position.set(j * 2.4 - 3, Math.random(), Math.random() * 1.5);
      sp.scale.y = 0.6;
      cg.add(sp);
    }
    cg.position.set(Math.random() * 260 - 130, 16 + Math.random() * 8, -25 - Math.random() * 45);
    cg.userData.v = 0.6 + Math.random() * 0.8;
    scene.add(cg);
    eventGardenClouds.push(cg);
  }

  // ⑥ オアシスの泉 (中央北寄り)
  const pond = new THREE.Mesh(
    new THREE.CircleGeometry(4.2, 28),
    new THREE.MeshStandardMaterial({ color: 0x3aa7d8, roughness: 0.15, transparent: true, opacity: 0.88 })
  );
  pond.rotation.x = -Math.PI / 2;
  pond.position.set(0, 0.03, -2.0);
  scene.add(pond);
  eventGardenDecorations.push(pond);

  const sandRing = new THREE.Mesh(
    new THREE.RingGeometry(4.0, 5.2, 28),
    new THREE.MeshStandardMaterial({ color: 0xd9c298, roughness: 0.9 })
  );
  sandRing.rotation.x = -Math.PI / 2;
  sandRing.position.set(0, 0.025, -2.0);
  scene.add(sandRing);
  eventGardenDecorations.push(sandRing);

  // ⑦ 桟橋と小舟 (手前 z=9.5)
  const dock = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 0.3, 4.5),
    new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.85 })
  );
  dock.position.set(0, 0.12, 9.5);
  scene.add(dock);
  eventGardenDecorations.push(dock);

  const boat = new THREE.Mesh(
    new THREE.ConeGeometry(0.8, 2.0, 4),
    new THREE.MeshStandardMaterial({ color: 0xc87d4a, roughness: 0.7 })
  );
  boat.rotation.x = Math.PI / 2;
  boat.rotation.z = Math.PI;
  boat.position.set(0, 0.2, 12.2);
  scene.add(boat);
  eventGardenDecorations.push(boat);

  // 難破船(船長の影を倒したことがあれば最初から。初回は倒した瞬間に現れる)
  eventGardenWreckBuilt = false;
  const allEventStages = !!(window as any).FEATURE_FLAGS?.allEventStages;
  // 2026/12/06 追加(解放条件の付け直し): 建物の出現にも「解放済み」を必須にし、
  // 案内カード・看板の「🔒 未解放」と実物を一致させる。進行条件(前章クリア)
  // だけを満たして相当ステージが未クリアのうちは、建物自体を出さない
  // (入口の解放ガードと二重に止める)。
  const eventBuildingUnlocked = (no: number) => allEventStages
    || (typeof isEventStageUnlocked === 'function' && isEventStageUnlocked(no));
  if (eventGardenProgress.bossCleared && eventBuildingUnlocked(101)) buildEventWreck(scene);
  if (allEventStages && !eventGardenWreckBuilt) buildEventWreck(scene);
  // 倉庫(第2章): 難破船を1回クリアしていれば開いている
  eventGardenWarehouseBuilt = false;
  if (eventGardenProgress.wreckClears >= 1 && eventBuildingUnlocked(102)) buildEventWarehouse(scene);
  if (allEventStages && !eventGardenWarehouseBuilt) buildEventWarehouse(scene);
  eventGardenMarketBuilt = false;
  if (eventGardenProgress.warehouseClears >= 1 && eventBuildingUnlocked(103)) buildEventMarket(scene);
  if (allEventStages && !eventGardenMarketBuilt) buildEventMarket(scene);
  eventGardenStationBuilt = false;
  if (eventGardenProgress.warehouseClears >= 1 && eventBuildingUnlocked(104)) buildEventSpaceStation(scene);
  if (allEventStages && !eventGardenStationBuilt) buildEventSpaceStation(scene);
  // 船バトルの大砲台 (2026/12/06 追加・Phase A1): フラグ有効＋101解放済みのときだけ置く
  eventGardenShipBattleBuilt = false;
  if (!!(window as any).FEATURE_FLAGS?.shipBattle
    && (allEventStages || (typeof isEventStageUnlocked === 'function' && isEventStageUnlocked(101)))) {
    buildEventShipBattleStand(scene);
  }

  // 看板
  if (typeof (window as any).buildAltarPlaque === 'function') {
    const boatSign = (window as any).buildAltarPlaque([
      { text: '島へもどる船', size: 38, color: '#332211' },
      { text: `${interactKeyLabel()} で 出航`, size: 26, color: '#775533' },
    ], '#fef4dc', '#966030', 2.2, 0.7);
    boatSign.position.set(1.6, 0.9, 9.5);
    boatSign.rotation.y = -Math.PI / 6;
    scene.add(boatSign);
    eventGardenDecorations.push(boatSign);

    const guideSign = (window as any).buildAltarPlaque([
      { text: '📖 あそびかたの手引き', size: 36, color: '#1b4d24' },
      { text: `${interactKeyLabel()} で 読む`, size: 26, color: '#3d7249' },
    ], '#eef9ef', '#3d7249', 2.3, 0.7);
    guideSign.position.set(-1.8, 0.9, 9.5);
    guideSign.rotation.y = Math.PI / 6;
    scene.add(guideSign);
    eventGardenDecorations.push(guideSign);

    // 「きょうの案内」看板 (2026/12/06 追加・オアシス案内刷新): 今日開いている
    // イベントと目的をまとめたカードを開く。手引き(長文)とは役割を分ける。
    const todayGuideSign = (window as any).buildAltarPlaque([
      { text: '🗺 きょうの案内', size: 36, color: '#1b3a5c' },
      { text: `${interactKeyLabel()} で 見る`, size: 26, color: '#3d6a8a' },
    ], '#e9f4fb', '#3d7ea6', 2.3, 0.7);
    todayGuideSign.position.set(EVENT_GUIDE_SIGN_X, 0.9, EVENT_GUIDE_SIGN_Z);
    todayGuideSign.rotation.y = Math.PI / 6;
    scene.add(todayGuideSign);
    eventGardenDecorations.push(todayGuideSign);

    const mainSign = (window as any).buildAltarPlaque([
      { text: '★ 実りのオアシス島 ★', size: 42, color: '#1b4d24' },
      { text: '海賊ゾンビの急襲に注意！', size: 28, color: '#c8362a' },
    ], '#eafbe9', '#428a4e', 3.6, 0.85);
    mainSign.position.set(0, 2.4, -7.5);
    scene.add(mainSign);
    eventGardenDecorations.push(mainSign);
  }


  // ⑧-2 庭全体の地面ディテール(小道・まだら模様・池まわりのヤシと小物。見た目のみ)
  buildEventGardenGroundDetails(scene);

  // ⑨ 旅のひろい屋の配置 (安全地帯の中央東側 x=3.5, z=0.5)
  const forageNpc = (window as any).forageNpc;
  if (forageNpc) {
    forageNpc.position.set(3.5, 0, 0.5);
    scene.add(forageNpc);
    forageNpc.visible = true;
  }

  // ⑩ 海賊の生成 (3体、島外周を徘徊)
  // 2026/12/04 変更(海賊ステージ作り替え): 箱型の「海賊ゾンビ」をやめ、本編の雑魚3種
  // (カビパン海賊・カビみかん砲手・カビハム見張り)と同じモデル・名前にそろえた。
  // 個体ごとに種族を固定し、種類(ふつう/レア/実り)はモデルの色づけと頭上の◆で見分ける。
  eventGardenFoes.length = 0;
  const gardenFoeTypeIdx = [56, 57, 58]; // カビパン海賊・カビみかん砲手・カビハム見張り
  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group();
    const typeDef = (window as any).ENEMY_TYPES?.[gardenFoeTypeIdx[i]!];
    const typeName: string = (typeDef && typeDef.name) || '海賊ゾンビ';
    const tintMats: { mat: any; raw: number; base: number }[] = [];
    if (typeDef && typeof typeDef.build === 'function') {
      const model = typeDef.build();
      // 高さ約2.2にそろえる(旧ゾンビとほぼ同じ背丈・看板と◆の位置も従来どおり)
      const modelBox = new THREE.Box3().setFromObject(model);
      const modelHeight = modelBox.max.y - modelBox.min.y;
      if (modelHeight > 0.1) model.scale.setScalar(2.2 / modelHeight);
      model.traverse((child: any) => {
        if (child.isMesh && child.material && child.material.color) {
          tintMats.push({ mat: child.material, raw: child.material.color.getHex(), base: child.material.color.getHex() });
        }
      });
      g.add(model);
    }

    // 名前タグ(種族名)
    if (typeof (window as any).buildAltarPlaque === 'function') {
      const tag = (window as any).buildAltarPlaque([
        { text: typeName, size: 30, color: '#ffffff' }
      ], '#57308a', '#ff3b3b', 1.8, 0.45);
      tag.position.y = 2.4;
      g.add(tag);
    }

    // 2026/12/03 追加(cp): 種類の目印(頭上の小さな宝石)。種類が決まるたびに色と表示を変える。
    const kindMarker = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.28, 0),
      new THREE.MeshBasicMaterial({ color: 0xffd23d })
    );
    kindMarker.position.y = 3.1;
    kindMarker.visible = false;
    g.add(kindMarker);

    scene.add(g);
    const foe: EventGardenFoe = {
      g,
      x: 0,
      z: 0,
      t: 0,
      seed: i,
      spawnCount: 0,
      m: 0,
      tm: 1.6 + Math.random() * 1.4,
      dashX: 0,
      dashZ: 0,
      dashTravelled: 0,
      dashPattern: 0,
      dashSide: 1,
      archetype: Math.abs(i) % 4,
      attackRange: [10.5, 8.8, 12.0, 9.6][Math.abs(i) % 4]!,
      windupDuration: [0.58, 0.88, 0.42, 1.05][Math.abs(i) % 4]!,
      recoveryDuration: [0.82, 1.12, 1.48, 1.72][Math.abs(i) % 4]!,
      chaseSpeed: [3.15, 2.55, 3.65, 2.25][Math.abs(i) % 4]!,
      coordinationCooldown: 0,
      flankX: 0,
      flankZ: 0,
      // 腕はモデル側に含まれているため、旧ゾンビのような個別の腕パーツは無い(揺れ演出は無し)。
      arms: [],
      alive: true,
      kind: 0,
      flees: false,
      baseColor: 0x6b3fa0,
      marker: kindMarker,
      typeName,
      tintMats,
      lastTint: null,
    };
    eventGardenFoes.push(foe);
    spawnEventGardenFoe(foe);
  }

  // ⑪ 章ボス(船長の影)。来訪時から源泉にいて、倒しても次の来訪で再戦できる。
  eventGardenBoss = buildEventGardenBoss(scene);
  eventGardenDecorations.push(eventGardenBoss);
  // 2026/12/03 追加(cw): 宝箱と逃げる海賊の案内は、入るたびに最初から。
  eventGardenChest = null;
  eventGardenChestTimer = 20;
  eventGardenFleeIntroShown = false;
  updateEventGardenQuestHud();
  // 開いている入口の目印(光の柱)。建物の生成が済んだあとで置く
  buildEventGardenGuideMarkers(scene);

  // プレイヤーの初期位置 (桟橋の上、北向き)
  const player = (window as any).player;
  if (player) {
    player.position.set(0, 0, 8.2);
    player.rotation.y = 0;
  }

  // パーティメンバー
  const fieldPartyModels = (window as any).fieldPartyModels;
  if (Array.isArray(fieldPartyModels)) {
    fieldPartyModels.forEach((m: any, i: number) => {
      m.position.set(-0.9 + i * 0.9, 0, 9.4);
      m.rotation.y = 0;
    });
  }

  // 初回訪問会話
  // 2026/12/06 変更(案内刷新): 船バトル撤廃にあわせ、主役を源泉の船長の影に戻し、
  // 「きょうの案内」看板への誘導を足したため、キーを v6 に上げて既存プレイヤーにも
  // 新しい案内を1回見せる(旧 v5 は船バトル中心の内容だった)。
  if (typeof (window as any).showDialogueOnce === 'function') {
    (window as any).showDialogueOnce('seenEventStageGardenIntro_v6', [
      { name: '案内', text: '【実りのオアシス 第1章：封じられた源泉】\n海賊ゾンビが島の源泉を封じ、オアシスの実りを奪ってしまいました。元凶のカビカビ船長を倒して、源泉を取り戻そう！' },
      { name: '案内', text: '船長への道は、中央北の源泉にいる「船長の影」から。体当たりを3回当てて追い払うと、島の右奥に難破船が現れる。中で本物の船長と戦えるよ。(おすすめ: ステージ9クリア以上)' },
      { name: '案内', text: '外周の海賊ゾンビは、実り集め・討伐報酬・今日の目標のための寄り道。倒さなくても船長には会えるよ。' },
      { name: '案内', text: '難破船を1回クリアすると、島の左奥に第2章「忘れられた倉庫」が開きます(おすすめ: ステージ11クリア以上)。その先の市場・宇宙ステーションも、章を進めると順に開くよ。' },
      { name: '案内', text: 'イベントは曜日で開く日が決まっているよ。桟橋の「きょうの案内」看板で、今日開いている場所と目的をいつでも確認できる。島の施設も活用しよう。旅のひろい屋と野いちご・木の実を交換したりできます。南の船からいつでも帰還できます。' },
    ]);
  }

  // 「今日の案内」カードの自動表示 (1日1回。初回会話が閉じたあとに開く)
  checkOasisGuideCard();
}

/** 毎フレーム更新 */
function updateEventStageGarden(dt: number): void {
  if (!eventGardenSceneActive || (window as any).currentMapMode !== 'eventGarden') return;

  eventGardenTime += dt;
  const player = (window as any).player;
  if (!player) return;

  const px = player.position.x;
  const pz = player.position.z;
  const py = player.position.y || 0;

  // ① 雲の移動
  eventGardenClouds.forEach(c => {
    c.position.x += dt * (c.userData.v || 0.8);
    if (c.position.x > 140) c.position.x = -140;
  });

  // ①-2 宇宙ステーションの点滅ライト(見た目のみ)
  if (eventGardenBlinkMats.length) {
    const blink = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(eventGardenTime * 3.2));
    eventGardenBlinkMats.forEach(m => { if (m) m.opacity = blink; });
  }

  // ①-3 開いている入口の目印(光の柱)の明滅と、宝石の回転・浮遊 (2026/12/06 追加・案内刷新)
  if (eventGardenMarkerMats.length) {
    const pulse = 0.22 + 0.12 * (0.5 + 0.5 * Math.sin(eventGardenTime * 2.4));
    eventGardenMarkerMats.forEach(m => { if (m) m.opacity = pulse; });
    eventGardenMarkerGems.forEach((gem, i) => {
      if (!gem) return;
      gem.rotation.y += dt * 1.8;
      gem.position.y = 3.4 + Math.sin(eventGardenTime * 2 + i * 1.7) * 0.25;
    });
  }
  // 101の目印: 表示先の判定 (曜日を含む) は setup と難破船出現時に済ませてあり、
  // ここでは保持したモードに沿って位置を追随させるだけ (曜日ゲートは呼ばない)
  if (eventGardenGuideMarker101) {
    if (eventGardenGuideMarker101Mode === 1 && eventGardenBoss && eventGardenBoss.visible) {
      eventGardenGuideMarker101.visible = true;
      eventGardenGuideMarker101.position.set(eventGardenBoss.position.x, 0, eventGardenBoss.position.z);
    } else if (eventGardenGuideMarker101Mode === 2) {
      eventGardenGuideMarker101.visible = true;
      eventGardenGuideMarker101.position.set(EVENT_WRECK_X, 0, EVENT_WRECK_Z);
    } else {
      eventGardenGuideMarker101.visible = false;
    }
  }

  // ② パーティクルの更新
  const scene = (window as any).scene;
  for (let i = eventGardenParticles.length - 1; i >= 0; i--) {
    const p = eventGardenParticles[i];
    p.vy -= 22 * dt;
    p.mesh.position.x += p.vx * dt;
    p.mesh.position.y += p.vy * dt;
    p.mesh.position.z += p.vz * dt;
    p.life -= dt * 1.5;
    p.mesh.scale.setScalar(Math.max(0, p.life));
    if (p.life <= 0) {
      if (scene) scene.remove(p.mesh);
      p.mesh.geometry?.dispose?.();
      p.mesh.material?.dispose?.();
      eventGardenParticles.splice(i, 1);
    }
  }

  // ③ 旅のひろい屋のアニメーション
  const forageNpc = (window as any).forageNpc;
  if (forageNpc && forageNpc.visible) {
    forageNpc.position.y = Math.sin(eventGardenTime * 2.2) * 0.03;
  }

  // ④ 海賊ゾンビのAI動作（徘徊 ➔ 赤ブルブルタメ ➔ 急ダッシュ突進！）
  eventGardenFoes.forEach(f => {
    if (!f.alive) {
      f.t -= dt;
      if (f.t <= 0) spawnEventGardenFoe(f);
      return;
    }

    const dx = px - f.x;
    const dz = pz - f.z;
    const dist = Math.hypot(dx, dz);

    // 0: 距離を詰める / 1: 方向を見せて予告 / 2: 狙いを固定した直線突進。
    // 突進中にプレイヤーへ追尾し続けないことで、回避できる攻撃にする。
    const frameDt = Math.min(Math.max(dt, 0), 0.05);
    f.tm -= frameDt;
    f.coordinationCooldown = Math.max(0, (f.coordinationCooldown || 0) - frameDt);
    if (f.m === 0) {
      if (f.flees) {
        // 2026/12/03 追加(cw): 逃げる海賊。近づくとプレイヤーから離れる方向へ逃げ、攻撃の予告はしない。
        // プレイヤーより少し速いが、追いかければ追いつける速さにしておく(PLAYER_SPEED 4.8 に対して最大で約4.2)。
        if (dist < 7 && dist > 0.001) {
          const fleeSpeed = f.chaseSpeed * 1.15;
          const step = fleeSpeed * frameDt;
          f.x -= (dx / dist) * step;
          f.z -= (dz / dist) * step;
          const radius = Math.hypot(f.x, f.z);
          if (radius > EVENT_GARDEN_FOE_MAX_RADIUS && radius > 0) {
            const scale = EVENT_GARDEN_FOE_MAX_RADIUS / radius;
            f.x *= scale;
            f.z *= scale;
          }
        }
        if (f.tm <= 0) f.tm = 0.35;
      } else if (dist <= f.attackRange && f.tm <= 0) {
        const inv = dist > 0.001 ? 1 / dist : 0;
        f.dashX = dx * inv;
        f.dashZ = dz * inv;
        f.dashTravelled = 0;
        // 気質と再出現回数を組み合わせ、同じ個体でも攻撃に小さな変化をつける。
        f.dashPattern = (f.archetype + f.spawnCount - 1) % 3;
        f.dashSide = ((f.seed + f.spawnCount) % 2 === 0) ? 1 : -1;
        f.m = 1;
        f.tm = f.windupDuration;
      } else if (f.tm <= 0) {
        // 遠い間は追跡を続け、攻撃予告を連発しない。
        f.tm = 0.35;
      }
    } else if (f.m === 1 && f.tm <= 0) {
      f.m = 2;
      f.tm = 0.68;
    } else if (f.m === 2 && f.tm <= 0) {
      f.m = 0;
      f.tm = f.recoveryDuration + Math.random() * 0.28;
    } else if (f.m === 3) {
      // 連携役はプレイヤーの側面へ回り込み、到着後に少し遅れて突進する。
      const flankDx = f.flankX - f.x;
      const flankDz = f.flankZ - f.z;
      const flankDist = Math.hypot(flankDx, flankDz);
      const flankStep = Math.min(flankDist, 4.2 * frameDt);
      if (flankDist > 0.001) {
        f.x += (flankDx / flankDist) * flankStep;
        f.z += (flankDz / flankDist) * flankStep;
      }
      if (flankDist <= 0.85 || f.tm <= 0) {
        const aimX = px - f.x;
        const aimZ = pz - f.z;
        const aimLength = Math.hypot(aimX, aimZ) || 1;
        f.dashX = aimX / aimLength;
        f.dashZ = aimZ / aimLength;
        f.dashTravelled = 0;
        f.dashPattern = 0; // 挟み込み役は軌道を読みやすい直線攻撃
        f.m = 1;
        f.tm = Math.max(0.28, f.windupDuration * 0.72);
      }
    }

    // 体色変化 & 震え演出
    // 2026/12/04 変更(海賊ステージ作り替え): 箱ボディ1個ではなく、モデル全体の
    // マテリアルを点滅させる(applyEventGardenFoeTint)。ふつうの状態では種類色に戻る。
    const warningColors = [0xff3030, 0xffb52e, 0xff4d75, 0x9b7cff];
    applyEventGardenFoeTint(f, f.m === 1 ? warningColors[f.archetype]! : f.m === 2 ? 0xff8a30 : f.m === 3 ? 0x35c9d0 : null);
    // m=1 (予告タメ中) はスケールを激しく振動させて威圧
    const shakeAmount = [0.14, 0.09, 0.19, 0.06][f.archetype]!;
    const shakeScale = f.m === 1 ? 1 + Math.sin(eventGardenTime * (f.archetype === 2 ? 43 : 35)) * shakeAmount : 1;
    f.g.scale.set(shakeScale, shakeScale, shakeScale);

    // 通常時は距離に応じて速度を調整し、密着時の押し込みを防ぐ。
    // 2026/12/03 追加(cw): 逃げる海賊はここでは追跡しない(上の逃げの動きだけ)。
    if (f.m === 0 && !f.flees && dist < 18 && dist > 1.65) {
      const chaseSpeed = Math.min(f.chaseSpeed, 1.45 + Math.max(0, 18 - dist) * 0.12);
      const step = Math.min(dist - 1.65, chaseSpeed * frameDt);
      f.x += (dx / dist) * step;
      f.z += (dz / dist) * step;
    } else if (f.m === 2) {
      // 個体ごとに攻撃を変える。蛇行型は横移動で回避しづらいが、軌道を読めば避けられる。
      const maxDistance = (f.dashPattern === 2 ? 4.2 : 5.7) * (f.archetype === 3 ? 0.88 : f.archetype === 2 ? 1.12 : 1);
      const dashSpeed = (f.dashPattern === 2 ? 10.5 : 8.4) * (f.archetype === 0 ? 1.08 : f.archetype === 3 ? 0.86 : f.archetype === 2 ? 1.16 : 0.94);
      const previousProgress = Math.min(1, f.dashTravelled / maxDistance);
      const step = Math.min(dashSpeed * frameDt, Math.max(0, maxDistance - f.dashTravelled));
      f.x += f.dashX * step;
      f.z += f.dashZ * step;
      f.dashTravelled += step;
      if (f.dashPattern === 1) {
        const progress = Math.min(1, f.dashTravelled / maxDistance);
        const previousWave = Math.sin(previousProgress * Math.PI * 2.2) * 0.72;
        const currentWave = Math.sin(progress * Math.PI * 2.2) * 0.72;
        const lateralStep = (currentWave - previousWave) * f.dashSide;
        f.x += -f.dashZ * lateralStep;
        f.z += f.dashX * lateralStep;
      }
    }

    // 腕のゆらゆら揺れ
    f.arms.forEach((a, i) => {
      a.rotation.x = -0.9 + Math.sin(eventGardenTime * 7 + i * 3 + f.seed) * 0.28;
    });
    // 2026/12/03 追加(cp): 種類の目印(頭上の宝石)をくるくる回す。
    if (f.marker && f.marker.visible) f.marker.rotation.y += frameDt * 2.2;

    f.g.position.set(f.x, Math.abs(Math.sin(eventGardenTime * 4 + f.seed)) * 0.18, f.z);
    f.g.rotation.y = f.m === 2 ? Math.atan2(f.dashX, f.dashZ) : f.m === 3 ? Math.atan2(f.flankX - f.x, f.flankZ - f.z) : Math.atan2(dx, dz);

    // 接触判定は移動後の座標で再計算し、突進のすり抜けを抑える。
    const contactDistance = Math.hypot(px - f.x, pz - f.z);
    if (contactDistance < 1.35) {
      // ぶつかると倒せる(ジャンプ操作は無い)。
      defeatEventGardenFoe(f);
    }
    // 2026/12/03 追加(cw): 宝箱に海賊が触れると宝箱が消える(開けられなかった)。
    if (f.alive && eventGardenChest && eventGardenChest.visible) {
      const chestDist = Math.hypot(f.x - eventGardenChest.position.x, f.z - eventGardenChest.position.z);
      if (chestDist < 1.6) despawnEventGardenChest('pirate');
    }
  });

  // ④-b 敵同士の連携攻撃：1体が正面攻撃を予告したら、別の1体が側面へ回り込む。
  // 同時に多数が回り込んで理不尽にならないよう、リーダー1体につき連携役は最大1体。
  const coordinatingLeader = eventGardenFoes.find(f => f.alive && f.m === 1 && f.coordinationCooldown <= 0);
  if (coordinatingLeader) {
    const flankers = eventGardenFoes.filter(f => f.alive && f !== coordinatingLeader && f.m === 0 && f.coordinationCooldown <= 0 && !f.flees);
    flankers.sort((a, b) => Math.hypot(a.x - coordinatingLeader.x, a.z - coordinatingLeader.z) - Math.hypot(b.x - coordinatingLeader.x, b.z - coordinatingLeader.z));
    const flanker = flankers[0];
    if (flanker) {
      const side = ((coordinatingLeader.seed + flanker.seed + flanker.spawnCount) % 2 === 0) ? 1 : -1;
      const flank = getEventGardenFlankPoint(px, pz, coordinatingLeader.x, coordinatingLeader.z, side);
      flanker.flankX = flank.x;
      flanker.flankZ = flank.z;
      flanker.m = 3;
      flanker.tm = 1.45; // 回り込みに時間制限を設け、長時間の足止めを防ぐ
      flanker.coordinationCooldown = 5.0;
      coordinatingLeader.coordinationCooldown = 5.0;
    }
  }

  // ⑤ 敵同士の間隔と島の外周を補正。個別移動の後にまとめて解決することで、
  // 配列の処理順に依存せず、同じフレーム内で互いの位置を参照できる。
  resolveEventGardenFoeSpacing(eventGardenFoes);
  eventGardenFoes.forEach(f => {
    if (!f.alive) return;
    f.g.position.x = f.x;
    f.g.position.z = f.z;
    // 突進中は固定した攻撃方向を維持し、通常時だけプレイヤーへ向き直る。
    // 2026/12/03 追加(cw): 逃げる海賊は逃げる方向(プレイヤーと反対)を向く。
    if (f.m === 2) f.g.rotation.y = Math.atan2(f.dashX, f.dashZ);
    else if (f.m === 3) f.g.rotation.y = Math.atan2(f.flankX - f.x, f.flankZ - f.z);
    else if (f.flees) f.g.rotation.y = Math.atan2(f.x - px, f.z - pz);
    else f.g.rotation.y = Math.atan2(px - f.x, pz - f.z);
  });

  // ⑥ 船長の影：3回の体当たりで決着。
  updateEventGardenBoss(dt, px, pz);

  // ⑥-b 宝箱: 一定時間ごとに現れ、海賊に触れると消える(2026/12/03 追加 cw)。
  if (!eventGardenChest || !eventGardenChest.visible) {
    eventGardenChestTimer -= dt;
    if (eventGardenChestTimer <= 0) spawnEventGardenChest();
  } else {
    const gem = eventGardenChest.getObjectByName?.('chest-gem');
    if (gem) {
      gem.rotation.y += dt * 2.5;
      gem.position.y = 1.6 + Math.sin(eventGardenTime * 3) * 0.12;
    }
    eventGardenChest.position.y = Math.abs(Math.sin(eventGardenTime * 2)) * 0.08;
  }

  // ⑥ NPC・施設とのインタラクト距離チェック
  const distForage   = Math.hypot(px - 3.5, pz - 0.5);
  const distBoat     = Math.hypot(px - 0, pz - 9.5);
  const distHelpSign = Math.hypot(px - (-1.8), pz - 9.5);
  const distGuideSign = Math.hypot(px - EVENT_GUIDE_SIGN_X, pz - EVENT_GUIDE_SIGN_Z);
  // 2026/12/03 追加(cw): 宝箱が現れている間だけ近づける。
  const distChest = (eventGardenChest && eventGardenChest.visible) ? Math.hypot(px - eventGardenChest.position.x, pz - eventGardenChest.position.z) : Infinity;
  const distWreck    = eventGardenWreckBuilt ? Math.hypot(px - EVENT_WRECK_X, pz - EVENT_WRECK_Z) : Infinity;
  const distWarehouse = eventGardenWarehouseBuilt ? Math.hypot(px - EVENT_WAREHOUSE_X, pz - EVENT_WAREHOUSE_Z) : Infinity;
  const distMarket = eventGardenMarketBuilt ? Math.hypot(px - EVENT_MARKET_X, pz - EVENT_MARKET_Z) : Infinity;
  const distStation = eventGardenStationBuilt ? Math.hypot(px - EVENT_STATION_X, pz - EVENT_STATION_Z) : Infinity;
  const distShipBattle = eventGardenShipBattleBuilt ? Math.hypot(px - EVENT_SHIP_BATTLE_X, pz - EVENT_SHIP_BATTLE_Z) : Infinity;

  let target: 'forage' | 'boat' | 'helpSign' | 'guideSign' | 'wreck' | 'warehouse' | 'market' | 'station' | 'shipBattle' | null = null;
  let hintText: string | null = null;

  if (distWreck <= 3.4) {
    target = 'wreck';
    hintText = `${interactKeyLabel()} で 難破船に乗りこむ`;
  } else if (distWarehouse <= 3.4) {
    target = 'warehouse';
    hintText = `${interactKeyLabel()} で 倉庫に入る`;
  } else if (distMarket <= 3.4) {
    target = 'market';
    hintText = `${interactKeyLabel()} で おかし工房に入る`;
  } else if (distStation <= 3.4) {
    target = 'station';
    hintText = `${interactKeyLabel()} で 宇宙ステーションにドッキング`;
  } else if (distShipBattle <= 3.0) {
    target = 'shipBattle';
    hintText = `${interactKeyLabel()} で 船バトルに挑戦`;
  } else if (distGuideSign <= 2.0) {
    target = 'guideSign';
    hintText = `${interactKeyLabel()} で きょうの案内を見る`;
  } else if (distHelpSign <= 2.2) {
    target = 'helpSign';
    hintText = `${interactKeyLabel()} で あそびかたの手引きを読む`;
  } else if (distForage <= 2.2) {
    target = 'forage';
    hintText = `${interactKeyLabel()} で ひろい屋と話す (実り交換)`;
  } else if (distBoat <= 2.2) {
    target = 'boat';
    hintText = `${interactKeyLabel()} で 船に乗る (島へ戻る)`;
  } else if (distChest <= 2.2) {
    target = 'chest';
    hintText = `${interactKeyLabel()} で 宝箱を開ける`;
  }

  eventGardenPromptTarget = target;

  const hintEl = document.getElementById('island-discovery-hint');
  if (hintEl) {
    if (hintText) {
      hintEl.textContent = hintText;
      hintEl.classList.add('show');
      hintEl.style.display = 'block';
    } else {
      hintEl.classList.remove('show');
      hintEl.style.display = 'none';
    }
  }

  // キー入力
  const keys = (window as any).keys || {};
  const isKeyDown = !!(keys['z'] || keys['Z'] || keys['enter'] || keys['Enter'] || keys[' ']);

  if (isKeyDown && !eventGardenKeyWasDown) {
    if ((window as any).dialogueOpen) {
      // 会話中は story.ts 側で処理
    } else if (isOasisGuideCardOpen()) {
      // 案内カード表示中は、背後の施設を誤って開かない
    } else if (target === 'guideSign') {
      openOasisGuideCard();
    } else if (target === 'helpSign') {
      showEventGardenHelpDialogue();
    } else if (target === 'forage') {
      talkToForageNpcInGarden();
    } else if (target === 'wreck') {
      enterEventWreck();
    } else if (target === 'warehouse') {
      enterEventWarehouse();
    } else if (target === 'market') {
      enterEventMarket();
    } else if (target === 'station') {
      enterEventSpaceStation();
    } else if (target === 'shipBattle') {
      enterEventShipBattle();
    } else if (target === 'boat') {
      returnToIslandFromGarden();
    } else if (target === 'chest') {
      openEventGardenChest();
    }
  }
  eventGardenKeyWasDown = isKeyDown;
}

// グローバル公開
(window as any).setupEventStageGarden = setupEventStageGarden;
(window as any).updateEventStageGarden = updateEventStageGarden;
(window as any).leaveEventGardenStage = leaveEventGardenStage;
(window as any).openHarvestTradeModal = openHarvestTradeModal;
(window as any).grantEventWreckClearRewards = grantEventWreckClearRewards;
(window as any).grantEventWarehouseClearRewards = grantEventWarehouseClearRewards;
// 曜日イベント Phase 1: 曜日ゲート・日次お知らせ (island-stage.ts / fishing-tournament.ts から使う)
(window as any).isEventStageOpenOnWeekday = isEventStageOpenOnWeekday;
(window as any).getEventStageNextOpenWeekdayName = getEventStageNextOpenWeekdayName;
(window as any).getEventWeekdayFromDate = getEventWeekdayFromDate;
(window as any).getEventWeekdayNoticeText = getEventWeekdayNoticeText;
(window as any).markEventWeekdayNoticeShown = markEventWeekdayNoticeShown;
(window as any).checkEventWeekdayNotice = checkEventWeekdayNotice;
// オアシス案内刷新: 「今日の案内」カード (到着時の自動表示・看板からの再表示・テスト用)
(window as any).openOasisGuideCard = openOasisGuideCard;
(window as any).closeOasisGuideCard = closeOasisGuideCard;
(window as any).checkOasisGuideCard = checkOasisGuideCard;
(window as any).getOasisGuideEntries = getOasisGuideEntries;
(window as any).getEventEntranceSignStateLine = getEventEntranceSignStateLine;
