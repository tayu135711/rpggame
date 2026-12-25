// 店の品揃えパワーアップ(2026/12/09)のテスト。
// ステージ5・9・13・16の節目で、どうぐや・ダイヤショップの品揃えが段階的に増える。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log(`  [PASS] ${name}`); }
  else { fail++; console.log(`  [FAIL] ${name}${extra !== undefined ? ' :: ' + extra : ''}`); }
}

const cfg = read('js/config.ts');
const shop = read('js/island-shop.ts');
const deco = read('js/island-decoration.ts');
const fishing = read('js/island-fishing.ts');
const maze = read('js/maze-generate.ts');
const battleCmd = read('js/battle-commands.ts');
const battleUi = read('js/battle-ui.ts');
const save = read('js/save.ts');
const css = read('css/style.css');

// --- 節目の定義 ---
check('節目はステージ5・9・13・16', cfg.includes('const SHOP_ASSORTMENT_TIERS = [5, 9, 13, 16];'));
check('到達判定は上位の薬と同じ isStageReachedNo', shop.includes('function currentShopAssortmentTier()') && shop.includes('isStageReachedNo(t)'));
check('星5装備を店に置く行が無い(既存方針)', !shop.includes('星5装備') && !cfg.includes('SHOP_STAR5'));

// --- 家具(節目ごとに2種) ---
const tierFurniture = [...deco.matchAll(/unlockStage: (\d+)/g)].map(m => Number(m[1]));
check('節目の家具は7種(みはらし台は撤去済み)', tierFurniture.length === 7, tierFurniture.length);
check('節目ごとの家具数は 5:2 / 9:2 / 13:1 / 16:2',
  [5, 9, 16].every(t => tierFurniture.filter(x => x === t).length === 2) && tierFurniture.filter(x => x === 13).length === 1);
check('家具の価格は60〜140コイン(既存の店家具の帯)',
  [...deco.matchAll(/price: (\d+),\s+theme: '(?:自然|海)', source: 'shop', starter: false, unlockStage:/g)]
    .every(m => Number(m[1]) >= 60 && Number(m[1]) <= 140));
check('どうぐやは節目に着いてから家具を並べる', shop.includes('(!def.unlockStage || (typeof isStageReachedNo'));
check('金の宝箱の抽選も節目到達後だけ入る', deco.includes('(!d.unlockStage || (typeof isStageReachedNo'));

// --- とくせいえさ(ステージ9) ---
check('とくせいえさは5こ30コイン・レア倍率1.8', cfg.includes('const PREMIUM_BAIT_REFILL_PRICE = 30;') && cfg.includes('const PREMIUM_BAIT_RARE_MULT = 1.8;'));
check('とくせいえさの行はステージ9到達後だけ', shop.includes("isStageReachedNo(9)") && shop.includes('btn-buy-premium-bait'));
check('えさはとくせいを先に使う', fishing.includes('const usePremium = Math.min(premium, rest);')
  // 周AP: 倍率フラグは投げるたび上書き(中断した投げの倍率を持ち越さない)
  && fishing.includes('lastCastPremiumBait = usePremium > 0;'));
check('魚種抽選(桟橋・海上)にレア倍率が上乗せされる',
  (fishing.match(/consumePremiumBaitRareMult\(\)/g) || []).length >= 3);
check('とくせいだけでも釣れる(残量判定が合計を見る)',
  fishing.includes('function hasAnyFishingBait()') && maze.includes('window.hasAnyFishingBait()'));

// --- ゴールド系(ステージ13) ---
check('けいけんブースト・ゴールドは8ダイヤ・5戦・3倍',
  cfg.includes('const DIAMOND_EXP_BOOST_GOLD_PRICE = 8;') && cfg.includes('const EXP_BOOST_GOLD_MULT = 3;') && cfg.includes('const EXP_BOOST_GOLD_BATTLES = 5;'));
check('もういっかい！ゴールドは5ダイヤ・成功率+15ポイント',
  cfg.includes('const DIAMOND_CATCH_INSURANCE_GOLD_PRICE = 5;') && cfg.includes('const CATCH_INSURANCE_GOLD_BONUS = 0.15;'));
check('ゴールド系の行はステージ13到達後だけ', shop.includes('btn-buy-exp-boost-gold') && shop.includes('btn-buy-catch-insurance-gold') && shop.includes('isStageReachedNo(13)'));
check('経験値はゴールドを優先して計算する', battleCmd.includes('const expBoostGoldActive') && battleCmd.includes('EXP_BOOST_GOLD_MULT'));
// 2026/12/24修正(周M): 消費は勝利時ではなく経験値を得た時点(逃走・全滅でも減る)。
// ゴールド優先の消費は battle-commands.ts の resolveExpBoostForBattle が担う。
check('経験値取得時にゴールドの残り戦数を先に減らす', battleCmd.includes('consumables.expBoostGoldBattles--') && battleCmd.includes('resolveExpBoostForBattle'));
check('捕獲の投げなおしに成功率の上乗せが付く',
  battleCmd.includes('rateBonus: number = 0') && battleCmd.includes('chance = Math.min(0.95, chance + rateBonus);'));
check('ゴールド保険は通常保険より先に聞く',
  battleCmd.indexOf('もういっかい！ゴールドを つかいますか？') < battleCmd.indexOf('もういっかい！を つかいますか？'));

// --- 新入荷の印と一言 ---
check('新入荷の印のCSSがある', css.includes('.shop-new-badge'));
check('入店時に新入荷を判定して既読を進める', shop.includes('function markShopAssortmentSeen()') && shop.includes('seenShopAssortmentTier = current;'));
check('どうぐや入店時に桜餅が一言添える', shop.includes('新しい品が入ったよ！「新入荷」の印がついてるから見てみて！'));
check('ダイヤショップ入店時にも一言添える', shop.includes('おっ、新しい品が入ったよ！「新入荷」の印を見てみな！'));
check('既読はセーブに残る(保存・復元・初期化)', save.includes('seenShopAssortmentTier?: number;')
  && save.includes('seenShopAssortmentTier = Math.max(0, Math.floor(numOr(data.seenShopAssortmentTier, 0)));')
  && save.includes('seenShopAssortmentTier = 0;'));
check('新しい消耗品がセーブ往復する(旧セーブは0補完)',
  save.includes('consumables.premiumBait = countOr(c.premiumBait, 0);')
  && save.includes('consumables.expBoostGoldBattles = countOr(c.expBoostGoldBattles, 0);')
  && save.includes('consumables.catchInsuranceGold = countOr(c.catchInsuranceGold, 0);'));
check('新入荷の印は入店中に消えない(入店時の既読で判定する)', shop.includes('shopNewArrivalFloor = seenShopAssortmentTier;'));

// --- つりざおの段階表示に触れていない(戦闘UI担当の範囲) ---
check('つりざおの行の条件表示は変更していない', shop.includes('const nextTier = fishingRodTier + 1;') && !shop.includes('isStageReachedNo(14)'));

console.log(`\n結果: ${pass} 件合格 / ${fail} 件失敗`);
process.exit(fail ? 1 : 0);
