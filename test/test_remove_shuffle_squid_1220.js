/*
  シャッフルさん・いか商人の撤去 (2026/12/20 ユーザー指示) の回帰テスト
  - 2人の名前・モデル・会話がゲーム側ソースに残っていない
  - ダイヤショップ・食材合成屋の店主はどちらもムキムキマンで、店の機能は残っている
  - セーブ互換: 初回紹介フラグとクイズ出題日の記録キーは従来のまま(SAVE_VERSION不変)
  実行方法: node test/test_remove_shuffle_squid_1220.js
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

console.log('== シャッフルさん・いか商人の撤去 ==');

// ゲーム側ソース全体に2人の名前が残っていない(このテストファイル自身は除く)
const gameFiles = [];
for (const dir of ['js', 'src', 'css', 'public', 'docs']) {
  const walk = (d) => {
    for (const e of fs.readdirSync(path.join(root, d), { withFileTypes: true })) {
      const rel = path.join(d, e.name);
      if (e.isDirectory()) walk(rel);
      else if (/\.(ts|js|html|css|md)$/.test(e.name) && !rel.includes('vendor')) gameFiles.push(rel);
    }
  };
  walk(dir);
}
gameFiles.push('index.html', 'README.md', 'LICENSES.md');
const banned = ['シャッフル', 'いか商人', 'イカ商人'];
for (const name of banned) {
  const hits = gameFiles.filter((f) => read(f).includes(name));
  check(`「${name}」がゲーム側ソースに残っていない`, hits.length === 0, hits.join(', '));
}

const trainer = read('js/models-trainer.ts');
check('2人のモデル生成関数が無い',
  !trainer.includes('function buildSquidMerchantNPC') && !trainer.includes('function buildFusionMerchantNPC'));
check('ムキムキマンのモデル生成関数は残っている', trainer.includes('function buildMukimukiManNPC()'));

const shop = read('js/island-shop.ts');
const fusion = read('js/island-fusion.ts');
const story = read('js/story.ts');
const entrance = read('js/story-entrance.ts');
const main = read('js/main.ts');
const index = read('index.html');

check('ダイヤショップの店主モデルはムキムキマン',
  shop.includes('const diamondShopMukimukiNPC = buildMukimukiManNPC();')
  && shop.includes('diamond: diamondShopMukimukiNPC,'));
check('食材合成屋の店主モデルはムキムキマン',
  shop.includes('const fusionShopMukimukiNPC = buildMukimukiManNPC();')
  && shop.includes('fusion: fusionShopMukimukiNPC,'));
check('店主の待機アニメは共通のムキムキマン用で、両店で呼ばれる',
  shop.includes('function updateMukimukiShopIdle(dt: number)')
  && (main.match(/updateMukimukiShopIdle\(dt\)/g) || []).length === 2);
check('顔アイコンの alt がムキムキマン',
  index.includes('id="diamond-shop-npc-portrait-img" alt="ムキムキマン"')
  && index.includes('id="fusion-shop-npc-portrait-img" alt="ムキムキマン"'));
check('顔アイコン生成もムキムキマン',
  shop.includes("setShopNpcPortrait('diamond-shop-npc-portrait-img', 'mukimukiman'")
  && fusion.includes("setShopNpcPortrait('fusion-shop-npc-portrait-img', 'mukimukiman'"));
check('会話の顔アイコン・登場演出にムキムキマンがある',
  story.includes("speaker === 'ムキムキマン'") && entrance.includes("'ムキムキマン':"));

// 店の機能・数値が残っている(価格・判定・報酬は変えない)
check('ダイヤショップを開く入口と品揃え描画が残っている',
  shop.includes('function openDiamondShop()') && shop.includes('function renderDiamondShopList'));
check('食材合成屋を開く入口と合成処理が残っている',
  fusion.includes('function openFusionShop()') && fusion.includes('FUSION_COST_COINS'));
check('会話内クイズはムキムキマンが出し、報酬は えさ+1 のまま',
  shop.includes('function getDiamondShopChatQuizLines()')
  && shop.includes("{ name: 'ムキムキマン', text: `せいかい！")
  && shop.includes('baitCount += 1'));
check('初回のお店説明はムキムキマンが話す',
  story.includes("fusionShopMerchantIntro: [\n    { name: 'ムキムキマン'")
  && story.includes("diamondShopMerchantIntro: [\n    { name: 'ムキムキマン'"));
check('入店挨拶に別れの挨拶が混ざらない(両店)',
  shop.includes("DIAMOND_SHOP_LINES.filter((l) => !l.startsWith('また'))")
  && fusion.includes("FUSION_SHOP_LINES.filter((l) => !l.startsWith('また'))"));

// セーブ互換: フラグ・記録キーは従来の名前のまま読み書きする
check('初回紹介フラグは従来のまま(旧セーブで再表示しない)',
  shop.includes('seenDiamondShopMerchantIntro') && fusion.includes('seenFusionShopMerchantIntro'));
check('クイズ出題日の記録キーは旧セーブ互換のため従来のまま',
  shop.includes('squidChatQuizOfferedDay'));
const save = read('js/config.ts');
check('SAVE_VERSION は上げていない', /const SAVE_VERSION = 8;/.test(save));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
