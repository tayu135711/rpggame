/*
  見た目と名前の食い違い修正 (2026/12/17 ユーザー指摘) の回帰テスト
  - ココナッツ大将軍/大将軍ココナッツ: アボカド素材姿ではなくヤシの木原型素材姿(2026/12/24置き換え)
  - あおカニ大王(旧ギョロリ大王)/するめん: 素材姿ではなく手組み姿。食べ物の名前へ改名
  - アボカドの精はアボカド素材のまま
  - ニワトリ番長: 素材姿に学ラン襟、進化形に骨
  - 旧名セーブ互換(仲間復元・名前記録の寄せ)
  実行方法: node test/test_appearance_4chars_1217.js
*/
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const mint = read('js/models-mint-monsters.ts');
const food = read('js/models-food-monsters.ts');
const foodGlb = read('js/models-food-glb.ts');
const save = read('js/save.ts');
const types = read('js/models-enemy-types.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
console.log('== 見た目4キャラ修正 2026/12/17 ==');

// 置き換え表の行だけを見る(コメント内の言及は除く)
const mintTable = mint.slice(mint.indexOf('MINT_MONSTER_BY_NAME'), mint.indexOf('const mintMonsterAssets'));
const foodTable = food.slice(food.indexOf('FOOD_MONSTER_BY_NAME'), food.indexOf('const foodMonsterAssets'));
check('ココナッツ大将軍がMint置き換え表に無く、ヤシの木原型素材姿になっている', !mintTable.includes("'ココナッツ大将軍':") && foodGlb.includes("'ココナッツ大将軍':   { build: 'coconutPalm', evolvedBuild: 'coconutPalm' }") && foodGlb.includes('palm-tree.glb'));
check('アボカドの精はアボカド素材のまま', mintTable.includes("'アボカドの精': { build: 'avocado', variant: 'new' }"));
check('あおカニ大王がFood置き換え表に無い(手組み姿へ戻した)', !foodTable.includes("'あおカニ大王':"));
check('するめんがFood置き換え表に無い(手組み姿へ戻した)', !foodTable.includes("'するめん':"));
check('ニワトリ番長はChickenAndEgg素材姿(2026/12/19置き換え)', !foodTable.includes("'ニワトリ番長':") && foodGlb.includes('chicken-egg.glb'));
check('素材ファイルは削除していない(fish/squidle定義が残る)',
  food.includes("fishBlob:") && food.includes("fishBig:") && food.includes("squidle:") &&
  fs.existsSync(path.join(root, 'images/models/food-monsters/fish-blob.glb')) &&
  fs.existsSync(path.join(root, 'images/models/food-monsters/squidle.glb')));

// 改名
check('ENEMY_TYPESの名前があおカニ大王', types.includes("name: 'あおカニ大王'"));
check('進化形が深海のあおカニ大王', types.includes("evolvedName: '深海のあおカニ大王'"));
check('旧名ギョロリ大王が表示定義に残っていない(セーブ移行表を除く)',
  !types.includes('ギョロリ') && !read('js/story.ts').includes('ギョロリ') &&
  !read('js/monster-lore.ts').includes('ギョロリ') && !read('js/knowledge.ts').includes('ギョロリ'));
check('仲間復元の旧名寄せがある', save.includes("'ギョロリ大王': 'あおカニ大王'") && save.includes("'深海のギョロリ大王': '深海のあおカニ大王'"));
check('名前記録(図鑑・撃破回数等)の旧名寄せがある',
  save.includes("'怒りのギョロリ大王': '怒りのあおカニ大王'") &&
  save.includes("'怒りの深海のギョロリ大王': '怒りの深海のあおカニ大王'"));

// ニワトリ番長の番長要素
check('学ラン襟を付ける', food.includes('function addChickenBanchoCollar') && food.includes("if (key === 'chickenBlob') addChickenBanchoCollar(g);"));
check('進化形に浮く骨を付けない(2026/12/20)', !food.includes('addChickenBone'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
