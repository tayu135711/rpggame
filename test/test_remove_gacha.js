/*
  ガチャ削除 (2026/12/06、kani決定) の回帰テスト
  ガチャ(プレミアムそうび・レア食材・特別星5・回廊の無料ガチャ)をすべて廃止し、
  入手物は宝箱・ボス再戦宝箱・試練報酬箱・店(星4まで)・捕獲・食材合成へ付け替えた。
  ガチャの入口・UI・抽選が復活していないことと、付け替え先が生きていることを確認する。
*/
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

const html = read('index.html');
const shop = read('js/island-shop.ts');
const fusion = read('js/island-fusion.ts');
const config = read('js/config.ts');
const maze = read('js/maze-generate.ts');
const corridor = read('js/island-corridor.ts');
const style = read('css/style.css');
const main = read('js/main.ts');
const stage = read('js/island-stage.ts');

console.log('\n[remove-gacha] ガチャの入口・UI・抽選が無い');
check('ガチャモーダルが無い', !/id="gacha-modal"/.test(html) && !/btn-gacha-pull/.test(html) && !/btn-gacha-close/.test(html));
check('ガチャの実行関数が無い',
  !/function openPremiumEquipGacha/.test(fusion) && !/function executeEquipGachaPull/.test(fusion)
  && !/function buyRareFoodGacha/.test(shop) && !/function openGachaModal/.test(shop));
check('ガチャの価格定数が無い',
  !/GACHA_COST_PREMIUM_EQUIP/.test(config) && !/DIAMOND_RARE_FOOD_GACHA_PRICE/.test(config)
  && !/PREMIUM_GACHA_RARITY/.test(config));
check('ガチャのCSSが無い', !/#gacha-modal/.test(style) && !/#gacha-result/.test(style) && !/#gacha-charge/.test(style));
check('モーダル開閉判定に gacha-modal が残っていない',
  !/flexOpen\('gacha-modal'\)/.test(main) && !/flexOpen\('gacha-modal'\)/.test(stage));
const shopVisible = shop.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
check('プレイヤー向け文言にガチャが残っていない(HTML・ダイヤショップ。コメントは除く)',
  !/そうびガチャ|食材ガチャ/.test(html) && !/そうびガチャ|食材ガチャ/.test(shopVisible));
check('合成屋の看板は「合成」になっている', /buildSignboard\('合成'/.test(read('js/models-scenery.ts')));
check('BGMキーは box に改名されている', /box:\s+'audio\/box\.bin'/.test(config) && !/gachaBox/.test(config));

console.log('\n[remove-gacha] 入手物の付け替え');
check('栄養の余韻つき星4装備はダイヤショップの直接購入(部位選択)',
  /function buyNutritionEquip\(/.test(shop)
  && shop.includes("rarity: 4, specialEffect: 'nutritionEcho'")
  && /btn-buy-nutrition-equip-head/.test(shop)
  && /btn-buy-nutrition-equip-body/.test(shop)
  && /btn-buy-nutrition-equip-feet/.test(shop));
check('栄養装備の価格は旧ガチャと同じ20ダイヤ', /const DIAMOND_NUTRITION_EQUIP_PRICE = 20;/.test(config));
check('栄養の余韻はボスの固定ドロップでも手に入る(ひげ飴の首飾り)',
  maze.includes("specialEffect: 'nutritionEcho'"));
check('星5装備の入手は宝箱側(目玉プール・ボス再戦表)が生きている',
  /const CHEST_SPECIAL_POOL/.test(maze) && /BOSS_STAR5_DROP_TABLE/.test(maze));
check('モンスターは捕獲と食材合成で手に入る(レア度表と合成のレア度計算が残る)',
  /function rollMonsterCaptureRarity/.test(config)
  && /Math\.round\(\(rarityA \+ rarityB\) \/ 2\)/.test(fusion));
check('村のぶきやはステージ帯の上限まで(星5を店に置かない)', read('js/village-town.ts').includes('const r = Math.min(stageCap, Math.max(1, th.rarity))'));

console.log('\n[remove-gacha] ダイヤショップの直接購入とダイヤ経済');
for (const fn of ['buyCatchInsurance', 'buyExpBoost', 'buySweetScent', 'buyNutritionEquip']) {
  check(`${fn} が残っている`, new RegExp(`function ${fn}\\(`).test(shop));
}
// 2026/12/06 宝箱レア度: ウィルオウィスプは金の宝箱入手に移行し、購入関数は廃止された
check('buyWillOWispDecoration は廃止されている(金の宝箱入手に移行)', !/function buyWillOWispDecoration\(/.test(shop));
check('ダイヤ購入はすべて確認を挟む', (shop.match(/confirmDiamondPurchase\(/g) || []).length >= 5);
check('ダイヤ収入(ステージ初クリア・クエスト・ログインボーナス)が残っている',
  /diamonds \+= 1/.test(read('js/island-scene.ts'))
  && /diamonds \+= grant\.amount/.test(read('js/island-todo.ts'))
  && /reward\.kind === 'diamonds'/.test(read('js/login-bonus.ts')));

console.log('\n[remove-gacha] 学びの回廊は確定のコイン報酬');
check('回廊の報酬は正解数に応じた確定コイン(抽選ではない)',
  // 2026/12/16: 報酬を少し良くした(全問正解200・正解数×50)ので期待値も合わせる
  /coins \+= 200/.test(corridor) && /correctCount \* 50/.test(corridor)
  && !/Math\.random/.test(corridor.split('function finishShrineQuiz')[1].split('window.finishShrineQuiz')[0]));
check('回廊の結果表示に装備抽選の名残(equipName)が無い', !/equipName/.test(corridor));

console.log('\n[remove-gacha] セーブ互換');
const save = read('js/save.ts');
check('セーブにガチャ専用項目が無い(所持装備・仲間は通常項目で残る)',
  !/gacha|pity/i.test(save) && /playerEquipInventory/.test(save));

console.log(`\ntest_remove_gacha: ${passed}件 合格 / ${failed}件 不合格`);
process.exit(failed > 0 ? 1 : 0);
