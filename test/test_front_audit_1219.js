/* 厳し目評価(2026/12/19)フロント・島導線・ムキムキマンの回帰テスト */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}`); }
}
const stage = read('js/island-stage.ts');
const shop = read('js/island-shop.ts');
// 未解放の店は見えない間、当たり判定も無効
check('食材合成屋の当たり判定が見た目と連動', stage.includes('!islandShop.visible'));
check('どうぐやの当たり判定が見た目と連動', stage.includes('!islandHouse.visible'));
check('ダイヤショップの当たり判定が見た目と連動', stage.includes('!islandDiamondShop.visible'));
// 桜餅の見送りは会話完了後に既読化
const sendoff = stage.slice(stage.indexOf('sendoff_stage'), stage.indexOf('sendoff_stage') + 700);
check('見送りの既読化は会話完了後', sendoff.indexOf('showDialogue') < sendoff.indexOf('= true'));
// ジャンケン結果は入店時に消える
check('ジャンケン結果を入店時に消す', shop.includes("mukimukiJankenResultHtml = ''; // 2026/12/19"));
const voice = read('js/voice.ts');
const ids = [...voice.matchAll(/mukimuki_[a-z_0-9]+: null/g)].length;
check('ムキムキマンのボイスIDが52件配線されている', ids === 52);
check('つぎの目的に2行目(ごほうび優先・次は解放条件)がある', stage.includes("info.todoLabel.includes('受け取れる')"));
// 2026-12-20 全体バグ点検: つぎの目的の未解放島は試練(10)を除く本線から取る
check('objective next locked from all stages', stage.includes('const nextLocked = stages.find'));
check('stage12 desc has no mojibake', !read('js/config.ts').includes('胞子��'));
check('diamond entry excludes farewell line', shop.includes("DIAMOND_SHOP_LINES.filter((l) => !l.startsWith('また'))"));
const welcome = stage.slice(stage.indexOf('welcomed_stage'), stage.indexOf('welcomed_stage') + 2000);
check('welcome read flag set after dialogue', welcome.indexOf('showDialogue') < welcome.indexOf('= true'));
check('village stage6 clear lines use current boss name', !read('js/village-town.ts').includes('うに大王'));
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
