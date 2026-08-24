/* =========================================================
   freshness.js — 鮮度システム (賞味期限・消費期限) (2026/08/01 追加)
   依存: config.js (FRESHNESS_TABLE, FRESHNESS_STATUS, HOUR_MS/DAY_MS等), party.js (party/box)
   読み込み順: config.js → ... → party.js → freshness.js → island.js → save.js → battle-*.js → main.js

   仕様まとめ (仕様書「8_鮮度システム」「9_食材別鮮度表」より):
   - 仲間モンスターは捕獲した瞬間から劣化がはじまる (freshnessElapsedMs = 0)
   - パーティ在籍中は壁時計時間でそのまま劣化が進む。ボックス(冷蔵庫)预け中は
     完全停止ではなく FRIDGE_DECAY_MULT 倍のスロー劣化になる (2026/08/09 修正)
   - bestBeforeMs を超えると「賞味期限切れ」(EXPIRED)、useByMs を超えると「消費期限切れ」(SPOILED)
   - トレーナー本体・ゲストNPC(タケオ)には適用しない(typeRefがFRESHNESS_TABLEに無いので自動的に対象外)
========================================================= */

/**
 * 型定義 (2026/08/24 フェーズ2で追加)
 * party.ts / models-*.ts 側の「仲間(fighter)」オブジェクトはまだ型付けされていないため、
 * ここでは freshness.ts が実際にアクセスするフィールドだけを最小限に言い表す。
 * 本格的な Fighter 型は party.ts を型付けするタイミングでここへ合流させる想定。
 */
interface FighterLike {
  isTrainer?: boolean;
  isGuestNPC?: boolean;
  typeRef?: { name?: string } | null;
  name?: string;
  freshnessElapsedMs?: number;
  lastFreshnessTick?: number;
  [key: string]: unknown;
}

type FoodCategoryValue = 'dairy' | 'fruit' | 'seafood' | 'meat' | 'bread';

interface FreshnessEffects {
  atkMult: number;
  spdMult: number;
  missChance: number;
  turnFailChance: number;
}

interface FreshnessImpairment {
  failed: boolean;
  missed: boolean;
  reasonText?: string;
  flavorText?: string | null;
}

interface FreshnessTint {
  colorHex: number;
  emissiveHex: number;
  intensity: number;
}

/**
 * このfighterが鮮度システムの対象かどうか(仲間モンスターのみ。トレーナー/ゲストNPCは対象外)
 */
function isFreshnessTarget(fighter: FighterLike | null | undefined): boolean {
  if (!fighter || fighter.isTrainer || fighter.isGuestNPC) return false;
  const name = fighter.typeRef ? fighter.typeRef.name : fighter.name;
  return !!(name && FRESHNESS_TABLE[name]);
}

/**
 * 捕獲した瞬間に呼ぶ。鮮度まわりのフィールドを初期化する(freshness100%からのスタートに相当)
 */
function initFreshness(fighter: FighterLike): void {
  fighter.freshnessElapsedMs = 0;
  fighter.lastFreshnessTick  = Date.now();
}

/**
 * 経過した壁時計時間ぶんだけ freshnessElapsedMs を進める。
 * 【2026/08/09 修正】「ボックス(冷蔵庫)预け中は完全停止」だった仕様を、
 * 「冷蔵庫の中でも現実は少しずつ傷む」に合わせて FRIDGE_DECAY_MULT 倍のスロー劣化へ変更。
 * これにより「とりあえず全部冷蔵庫に避難させればノーリスク」という抜け道を弱めつつ、
 * パーティ在籍中(通常速度、ステージ7では加速)との差は保っている。
 * lastFreshnessTickは、呼ばれるたびに常に現在時刻へ更新しておく(=経過時間を溜め込ませない)。
 */
function tickFreshness(fighter: FighterLike): void {
  if (!isFreshnessTarget(fighter)) return;
  if (typeof fighter.freshnessElapsedMs !== 'number') initFreshness(fighter);
  const now = Date.now();
  const last = fighter.lastFreshnessTick || now;
  const elapsed = Math.max(0, now - last);

  const inParty = (typeof party !== 'undefined') && party.indexOf(fighter) !== -1;
  const inBox   = (typeof box   !== 'undefined') && box.indexOf(fighter)   !== -1;

  let mult = 0; // パーティにもボックスにもいない(戦闘中の一時ゲスト等)場合は進めない
  if (inParty) {
    // 2026/08/05 追加: ステージ7(焼肉の島)は溶岩グリルの熱で「真夏の暑さ」状態になっており、
    // その最中(島に戻っていない間)だけ鮮度劣化がSTAGE7_HEAT_DECAY_MULT倍で進む
    const islandVisible = document.getElementById('island-overlay')?.style.display !== 'none';
    const inStage7Heat = (typeof currentStageNo !== 'undefined' && currentStageNo === 7 && !islandVisible);
    mult = inStage7Heat ? STAGE7_HEAT_DECAY_MULT : 1;
  } else if (inBox) {
    mult = (typeof FRIDGE_DECAY_MULT === 'number') ? FRIDGE_DECAY_MULT : 0;
    // 2026/08/15追加(仕様会議⑪): 腸炎ビブリオは低温に弱い実際の性質を反映して、
    // 魚介系だけ冷蔵庫での劣化軽減効果を特に強くする(通常のさらに半分の速さでしか傷まない)
    if (typeof getFoodCategory === 'function' && getFoodCategory(fighter) === (typeof FOOD_CATEGORY !== 'undefined' ? FOOD_CATEGORY.SEAFOOD : 'seafood')) {
      mult *= 0.5;
    }
  }

  fighter.freshnessElapsedMs = (fighter.freshnessElapsedMs || 0) + elapsed * mult;
  fighter.lastFreshnessTick = now;
}

/** パーティ・ボックス全員ぶんの鮮度をまとめて進める(スタミナのregenStaminaと同じタイミングで呼べばOK) */
function tickAllFreshness(): void {
  party.forEach(tickFreshness);
  if (typeof box !== 'undefined') box.forEach(tickFreshness);
}

/**
 * 鮮度の状態を返す (FRESHNESS_STATUS.FRESH / EXPIRED / SPOILED)
 * 対象外のfighter(トレーナー・タケオ・テーブル未登録種族)は常にFRESHとして扱う
 */
function getFreshnessStatus(fighter: FighterLike): FreshnessStatus {
  if (!isFreshnessTarget(fighter)) return FRESHNESS_STATUS.FRESH;
  tickFreshness(fighter); // 参照する直前に最新化する(表示のたびに呼んでもコスト極小)
  const name = fighter.typeRef ? fighter.typeRef.name : fighter.name;
  const table = FRESHNESS_TABLE[name!];
  const elapsed = fighter.freshnessElapsedMs || 0;
  if (elapsed >= table.useByMs)      return FRESHNESS_STATUS.SPOILED;
  if (elapsed >= table.bestBeforeMs) return FRESHNESS_STATUS.EXPIRED;
  return FRESHNESS_STATUS.FRESH;
}

/** 現在の鮮度状態に応じたATK倍率を返す(通常攻撃・とくぎのダメージ計算に掛ける) */
function getFreshnessAtkMult(fighter: FighterLike): number {
  return getFreshnessEffects(fighter).atkMult;
}

/* =========================================================
   鮮度切れの「質的な」弱体化 (2026/08/15 仕様会議⑪で全面改修)
   旧仕様はATK倍率(-10%/-25%)がサイレントに乗算されるだけで、ログ・通知・演出が
   一切無く、プレイヤーが気づける仕組みがなかった。探索パートの食中毒(stomach.js)は
   トースト+画面揺れ+HPダメージとしっかり恐怖が伝わる作りなのに対し、戦闘の鮮度切れは
   何も起きた感じがしない、という「恐怖表現の質」の差を埋めるための改修。
   数値の強化ではなく、実際の食中毒症状に基づいた質的な弱体化に変更した:
     吐き気・腹痛(肉類)         → 低確率で行動失敗(1ターン棒に振る)
     発熱・視界ぼやけ(魚介)     → 命中率低下(こうげきが それる)
     下痢・脱水(フルーツ)       → すばやさ低下
     じわじわ効くだるさ(乳製品・菓子。カテゴリ不明の個体もこの扱い) → ATK低下(従来路線)
     カビ毒(パン)               → 冷蔵・加熱どちらでも防げない特殊枠。今のところ該当する
                                    捕獲可能モンスターは存在しない(将来の「ステージ16」用に予約)
   賞味期限切れ(EXPIRED)=軽度、消費期限切れ(SPOILED)=重度で症状の強さを段階分けする。
========================================================= */
const FOOD_CATEGORY: Record<'DAIRY' | 'FRUIT' | 'SEAFOOD' | 'MEAT' | 'BREAD', FoodCategoryValue> =
  { DAIRY: 'dairy', FRUIT: 'fruit', SEAFOOD: 'seafood', MEAT: 'meat', BREAD: 'bread' };

// 食べた食材(モチーフ)によって症状の傾向を変えるための対応表。FRESHNESS_TABLEに
// 登録済みの個体のみが鮮度・食中毒システムの対象なので、それと同じ名前をキーにする。
const FOOD_CATEGORY_TABLE: Record<string, FoodCategoryValue> = {
  // ステージ1・2: ケーキ・わがし(乳製品) — リステリア菌イメージ、じわじわ効くATK低下
  'チョコおばけ': FOOD_CATEGORY.DAIRY, 'ホールケーキ王': FOOD_CATEGORY.DAIRY, 'ドーナツリング': FOOD_CATEGORY.DAIRY,
  'いちごタルト姫': FOOD_CATEGORY.DAIRY, '抹茶ロール': FOOD_CATEGORY.DAIRY, 'もりのぬし': FOOD_CATEGORY.DAIRY,
  '大福おばけ': FOOD_CATEGORY.DAIRY, 'たい焼き忍者': FOOD_CATEGORY.DAIRY, 'みたらし団子三兄弟': FOOD_CATEGORY.DAIRY,
  '羊羹将軍': FOOD_CATEGORY.DAIRY,
  // ステージ3: フルーツ — 赤痢菌イメージ、下痢中心ですばやさ低下
  'いちごスライム': FOOD_CATEGORY.FRUIT, 'パイナップル鎧武者': FOOD_CATEGORY.FRUIT,
  'ぶどう妖精トリオ': FOOD_CATEGORY.FRUIT, 'マスクメロン将軍': FOOD_CATEGORY.FRUIT,
  // ステージ4・6: カニ・魚介 — 腸炎ビブリオイメージ、発症が早い(命中率低下)。
  // 実際に低温に弱い菌のため、冷蔵庫保存の劣化軽減効果を魚介だけ特に強くする(tickFreshness側で対応)
  'カニマン': FOOD_CATEGORY.SEAFOOD, 'ケガ二マン': FOOD_CATEGORY.SEAFOOD,
  'さけにぎり坊や': FOOD_CATEGORY.SEAFOOD, 'たこやきボンバー': FOOD_CATEGORY.SEAFOOD,
  'まぐろ一太刀': FOOD_CATEGORY.SEAFOOD, 'えびフライ兵士': FOOD_CATEGORY.SEAFOOD,
  'いくらの大群': FOOD_CATEGORY.SEAFOOD, 'うに大王': FOOD_CATEGORY.SEAFOOD,
  // ステージ7: 焼肉(肉類) — カンピロバクター/大腸菌イメージ、長引く・低確率で行動不能もあり
  'ハンバーグ小僧': FOOD_CATEGORY.MEAT, 'ぎょうざ忍者': FOOD_CATEGORY.MEAT, 'からあげ番長': FOOD_CATEGORY.MEAT,
  'うでぐるぐるソーセージ': FOOD_CATEGORY.MEAT, 'しゃぶしゃぶゆらり': FOOD_CATEGORY.MEAT, '溶岩ステーキ王': FOOD_CATEGORY.MEAT,
  // パン(カビ毒)系は該当モンスターが今のところ存在しない(未実装)。対応表の仕組みだけ用意してある
};

/** このfighterが食べた食材のジャンル(dairy/fruit/seafood/meat/bread)を返す。未登録ならnull */
function getFoodCategory(fighter: FighterLike | null | undefined): FoodCategoryValue | null {
  if (!fighter) return null;
  const name = fighter.typeRef ? fighter.typeRef.name : fighter.name;
  return (name && FOOD_CATEGORY_TABLE[name]) || null;
}

/**
 * 現在の鮮度状態に応じた、質的な弱体化一式を返す。
 * { atkMult, spdMult, missChance(命中率低下=攻撃がそれる確率), turnFailChance(行動失敗確率) }
 */
function getFreshnessEffects(fighter: FighterLike): FreshnessEffects {
  const base: FreshnessEffects = { atkMult: 1, spdMult: 1, missChance: 0, turnFailChance: 0 };
  const status = getFreshnessStatus(fighter);
  if (status === FRESHNESS_STATUS.FRESH) return base;
  const severe   = status === FRESHNESS_STATUS.SPOILED; // 消費期限切れ=重度症状
  const category = getFoodCategory(fighter);

  switch (category) {
    case FOOD_CATEGORY.MEAT: // カンピロバクター/大腸菌: 長引く・行動不能もあり
      return { atkMult: severe ? 0.85 : 0.94, spdMult: 1, missChance: 0, turnFailChance: severe ? 0.28 : 0.10 };
    case FOOD_CATEGORY.SEAFOOD: // 腸炎ビブリオ: 発症が早い(発熱・視界ぼやけ)
      return { atkMult: severe ? 0.85 : 0.94, spdMult: 1, missChance: severe ? 0.32 : 0.14, turnFailChance: 0 };
    case FOOD_CATEGORY.FRUIT: // 赤痢菌: 下痢中心ですばやさ低下
      return { atkMult: severe ? 0.9  : 0.97, spdMult: severe ? 0.6 : 0.85, missChance: 0, turnFailChance: 0 };
    case FOOD_CATEGORY.BREAD: // カビ毒(マイコトキシン): 全身に効く「全部乗せ」の弱体化(現状は該当モンスターなし)
      return { atkMult: severe ? 0.7 : 0.85, spdMult: severe ? 0.7 : 0.85, missChance: severe ? 0.2 : 0.1, turnFailChance: severe ? 0.15 : 0.06 };
    case FOOD_CATEGORY.DAIRY:
    default:
      // カテゴリ未設定の個体も含め、従来通り「じわじわ効くATK低下」を基本にする
      return { atkMult: severe ? FRESHNESS_SPOILED_ATK_MULT : FRESHNESS_EXPIRED_ATK_MULT, spdMult: 1, missChance: 0, turnFailChance: 0 };
  }
}

/**
 * 戦闘中、行動の直前に呼ぶ。鮮度切れの症状で行動が乱れたかどうかを判定して返す。
 * { failed: 行動そのものが失敗(1ターン棒に振る), missed: 攻撃はしたがそれた(ダメージ0),
 *   reasonText, flavorText: 上記どちらでもないが鮮度が落ちている場合の一言(ATK/すばやさ低下の自覚用) }
 * 2026/08/16 修正: 以前はATK低下(乳製品・菓子)とすばやさ低下(フルーツ)のケースだけ
 * 何もログに出ず、数値がサイレントに下がるだけだった(仕様会議⑪の「気づける仕組みがない」
 * 問題が実質再発していた)。flavorTextを追加し、呼び出し側で毎回表示するようにする。
 */
function checkFreshnessImpairment(fighter: FighterLike): FreshnessImpairment {
  const eff = getFreshnessEffects(fighter);
  const status = getFreshnessStatus(fighter);
  if (status === FRESHNESS_STATUS.FRESH) return { failed: false, missed: false, flavorText: null };
  if (eff.turnFailChance > 0 && Math.random() < eff.turnFailChance) {
    return { failed: true, missed: false, reasonText: '食あたりの はきけと はらいたで、うごけない……' };
  }
  if (eff.missChance > 0 && Math.random() < eff.missChance) {
    return { failed: false, missed: true, reasonText: '熱で 目が かすんで、こうげきが それてしまった……' };
  }
  // ここまで来たら、行動自体は成功する(=攻撃・とくぎは通常通り出す)が、
  // ATK低下・すばやさ低下がサイレントに乗っているケース。一言だけ添えて自覚できるようにする。
  const category = (typeof getFoodCategory === 'function') ? getFoodCategory(fighter) : null;
  let flavorText: string | null = null;
  if (category === FOOD_CATEGORY.FRUIT) {
    flavorText = '体が だるくて、うごきが にぶい……';
  } else if (eff.atkMult < 1) {
    flavorText = '体が だるそうで、いつもより ちからが 入らない……';
  }
  return { failed: false, missed: false, flavorText };
}

/**
 * 鮮度が落ちている個体を、バトル用モデルに反映する「見た目の変化」の色を返す。
 * (2026/08/15追加・仕様会議⑪「見た目変化:モデルの色がグレー/まだらになる」)
 * 対象外・新鮮ならnullを返す(=通常の色のまま)。
 */
function getFreshnessTintHex(fighter: FighterLike): FreshnessTint | null {
  const status = getFreshnessStatus(fighter);
  if (status === FRESHNESS_STATUS.SPOILED) return { colorHex: 0x6a6a6a, emissiveHex: 0x2a2a2a, intensity: 0.55 }; // 重度: 濃いグレー
  if (status === FRESHNESS_STATUS.EXPIRED) return { colorHex: 0x9a9a8a, emissiveHex: 0x3a3a30, intensity: 0.3 };  // 軽度: くすんだまだら
  return null;
}

/** バッジ表示用の色を返す(緑=新鮮/黄=賞味期限切れ/赤=消費期限切れ) */
function getFreshnessBadgeColor(fighter: FighterLike): string {
  const status = getFreshnessStatus(fighter);
  if (status === FRESHNESS_STATUS.SPOILED) return '#e04a4a'; // 赤
  if (status === FRESHNESS_STATUS.EXPIRED) return '#e0c02a'; // 黄
  return '#4ac06a'; // 緑
}

/** バッジ表示用の短いラベルを返す(対象外のfighterは空文字) */
function getFreshnessLabel(fighter: FighterLike): string {
  if (!isFreshnessTarget(fighter)) return '';
  const status = getFreshnessStatus(fighter);
  if (status === FRESHNESS_STATUS.SPOILED) return '消費期限切れ';
  if (status === FRESHNESS_STATUS.EXPIRED) return '賞味期限切れ';
  return '新鮮';
}

/**
 * なかまアイコンに重ねる丸バッジのHTML片を返す(対象外のfighterは空文字)。
 * 呼び出し側のアイコンラッパーに position:relative を付けておくこと。
 */
function getFreshnessDotHtml(fighter: FighterLike): string {
  if (!isFreshnessTarget(fighter)) return '';
  const color = getFreshnessBadgeColor(fighter);
  const label = getFreshnessLabel(fighter);
  return `<span class="freshness-dot" title="鮮度: ${label}" style="position:absolute; bottom:-1px; right:-1px; width:9px; height:9px; border-radius:50%; background:${color}; border:1.5px solid var(--ink); box-shadow:0 0 0 1px rgba(255,255,255,0.6);"></span>`;
}

/**
 * パーティ編成画面などで使う、テキスト付きの鮮度バッジHTML片を返す(対象外のfighterは空文字)。
 */
function getFreshnessBadgeHtml(fighter: FighterLike): string {
  if (!isFreshnessTarget(fighter)) return '';
  const color = getFreshnessBadgeColor(fighter);
  const label = getFreshnessLabel(fighter);
  return `<span style="background:${color}; color:#fff; font-size:8px; padding:1px 4px; border:1.5px solid var(--ink); font-weight:800; border-radius:3px; white-space:nowrap;">${label}</span>`;
}

// 他のファイルからも参照できるよう公開
window.isFreshnessTarget       = isFreshnessTarget;
window.initFreshness           = initFreshness;
window.tickFreshness           = tickFreshness;
window.tickAllFreshness        = tickAllFreshness;
window.getFreshnessStatus      = getFreshnessStatus;
window.getFreshnessAtkMult     = getFreshnessAtkMult;
window.getFreshnessEffects     = getFreshnessEffects;
window.checkFreshnessImpairment = checkFreshnessImpairment;
window.getFoodCategory         = getFoodCategory;
window.getFreshnessTintHex     = getFreshnessTintHex;
window.getFreshnessBadgeColor  = getFreshnessBadgeColor;
window.getFreshnessLabel       = getFreshnessLabel;
window.getFreshnessDotHtml     = getFreshnessDotHtml;
window.getFreshnessBadgeHtml   = getFreshnessBadgeHtml;
